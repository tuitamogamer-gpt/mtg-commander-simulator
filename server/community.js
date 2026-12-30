import { createHash, createHmac, randomBytes } from 'node:crypto';
import { Redis } from '@upstash/redis';
import { period, events, validTurns } from '../guides/community-model.js';

const prefix = 'mtgpod:practice:v1:';
const instanceSalt = randomBytes(32);
const limit = `
local requests=redis.call('INCR',KEYS[1])
if requests==1 then redis.call('EXPIRE',KEYS[1],60) end
if requests>tonumber(ARGV[1]) then return -1 end
`;
const tick = limit + `
redis.call('HINCRBY',KEYS[2],ARGV[2],1)
redis.call('EXPIREAT',KEYS[2],ARGV[3])
return 1`;

// All seven days and the weekly total expire together. An improved score
// replaces one day, so retries cannot inflate the weekly win count.
const writeScore = limit + `
local member=ARGV[2]
if ARGV[3]=='withdraw' then
  for i=2,9 do redis.call('ZREM',KEYS[i],member) end
  return 0
end
local day=KEYS[3+tonumber(ARGV[3])]
local week=KEYS[2]
local old=tonumber(redis.call('ZSCORE',day,member))
local turns=tonumber(ARGV[4])
if old and old<=turns then return old end
if redis.call('ZCARD',week)>=5000 and redis.call('ZSCORE',week,member)==false then return -2 end
local delta=turns-(old or 10000)
redis.call('ZADD',day,turns,member)
redis.call('ZINCRBY',week,delta,member)
redis.call('EXPIREAT',week,ARGV[5])
redis.call('EXPIREAT',day,ARGV[5])
return turns`;
const readScores = `
return {redis.call('ZRANGE',KEYS[1],0,19,'WITHSCORES'),redis.call('ZRANGE',KEYS[2],0,19,'WITHSCORES')}`;
const colors=['Amber','Jade','Ivory','Onyx','Teal','Azure','Indigo','Gold','Pearl','Copper','Rose','Silver','Crimson','Lilac','Coral','Ruby'];
const symbols=['Owl','Fox','Wolf','Falcon','Hare','Wren','Rook','Bear','Hawk','Finch','Lynx','Kite','Moth','Swan','Crow','Otter'];
function alias(week, secret) {
  const id=createHash('sha256').update(week+'|'+secret).digest('hex');
  return colors[parseInt(id[0],16)]+' '+symbols[parseInt(id[1],16)]+' '+id.slice(2,10).toUpperCase();
}
function ranking(raw, weekly=false) {
  if (!Array.isArray(raw) || raw.length%2) throw Error('Malformed board');
  const rows=[];
  for (let i=0;i<raw.length;i+=2) {
    const name=raw[i], score=Number(raw[i+1]);
    const wins=weekly ? Math.ceil(-score/10000) : 1, turns=weekly ? score+wins*10000 : score;
    if (!/^[A-Za-z]+ [A-Za-z]+ [0-9A-F]{8}$/.test(name) || !Number.isSafeInteger(turns) ||
        !Number.isSafeInteger(wins) || wins<1 || wins>7 || turns<wins || turns>999*wins) throw Error('Malformed score');
    const last=rows.at(-1);
    const rank=last?.wins===wins && last?.turns===turns ? last.rank : rows.length+1;
    rows.push({ rank, name, wins, turns });
  }
  return rows;
}
const scoreKeys = monday => {
  const key=prefix+'{board:'+monday+'}:';
  return [key+'week', ...Array.from({length:7},(_,i)=>key+i)];
};
const metricKey = day => prefix+'{counts:'+day+'}:total';
const ttl = (date,days)=>Date.parse(date)/1000 + days*86400;
export function connectCommunity(env=process.env) {
  const url=env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token=env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || env.COMMUNITY_DISABLED==='1') return null;
  return new Redis({url,token,retry:false,enableAutoPipelining:false});
}

export function createCommunity(redis, rateSecret = process.env.COMMUNITY_RATE_SECRET || instanceSalt) {
  if (!redis) return null;
  const limiter=(scope,ip,stamp) => scope+':rate:'+createHmac('sha256',rateSecret).update(Math.floor(stamp/60000)+'|'+ip).digest('hex').slice(0,24);
  return {
    async board(now) {
      const date=period(now), keys=scoreKeys(date.monday);
      const [daily,weekly]=await redis.eval(readScores,[keys[date.index+1],keys[0]],[]);
      return {today:date.today, monday:date.monday, sunday:date.sunday, daily:ranking(daily), weekly:ranking(weekly,true)};
    },
    async write(body,ip,now) {
      const { today, monday, index } = period(now);
      if (body.action==='count') {
        const key=metricKey(today);
        const status=await redis.eval(tick,[limiter(key,ip,now), key],[180,body.event,ttl(today,91)]);
        return Number(status)===1 ? {ok:true} : {error:'busy'};
      }
      const keys=scoreKeys(monday);
      const name=alias(monday,body.secret), erase=body.action==='withdraw';
      const result=Number(await redis.eval(writeScore,[limiter(keys[0],ip,now), ...keys],
        [24,name,erase?'withdraw':index,erase?0:body.turns,ttl(monday,14)]));
      if(result<0)return {error:result===-2?'full':'busy'};
      if(erase)return {ok:true};
      if(!validTurns(result))throw Error('Invalid score');
      return {ok:true,name,turns:result,today};
    },
    async totals(day) {
      const raw=await redis.hgetall(metricKey(day));
      return Object.fromEntries(events.map(key=>[key,Number(raw?.[key]||0)]));
    },
  };
}
