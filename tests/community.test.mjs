import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, publicStore } from '../api/community.js';
import { createCommunity, connectCommunity } from '../server/community.js';
import { period, events, validTurns } from '../guides/community-model.js';
import { invitation } from '../src/field/share.js';
import { publicFrames, highlightRange } from '../src/field/reel.js';
import { practiceReport } from '../scripts/practice-report.mjs';

const now=Date.parse('2026-12-31T23:59:59Z');
const secret='9a'.repeat(16);
const win={action:'win',turns:38,secret,day:'2026-12-31'};
const count={action:'count',consent:true,event:'guide_view'};
async function run(body,options={}) {
  const store=Object.hasOwn(options,'store')?options.store:{async board(){return {daily:[],weekly:[]};},async write(){return {ok:true};}};
  const out={headers:{},setHeader(k,v){this.headers[k]=v;},end(raw){this.body=JSON.parse(raw);}};
  const headers={origin:'https://www.mtgpod.xyz',host:'www.mtgpod.xyz','x-forwarded-proto':'https',
    'content-type':'application/json','sec-fetch-site':'same-origin',...options.headers};
  const request={method:options.method||'POST',url:options.url||'/api/community',body,headers};
  await createHandler({store,clock:()=>now})(request,out);
  assert.equal(out.headers['X-Robots-Tag'],'noindex, nofollow');
  assert.equal(out.headers['Cache-Control'],'no-store');
  return out;
}
test('calendar windows reset at Monday UTC and stay stable at New Year',()=>{
  assert.deepEqual(period(now),{today:'2026-12-31',monday:'2026-12-28',sunday:'2027-01-03',index:3});
  assert.equal(period(now+1000).monday,period(now).monday);
  assert.equal(period(Date.parse('2027-01-04')).index,0);
  assert.equal(new Set(events).size,events.length);
  for(const n of [0,1.5,-1,1000,true,NaN,'9'])assert.equal(validTurns(n),false);
});
test('community endpoint accepts only same-origin, exact, bounded, current requests',async()=>{
  for(const body of [win,JSON.stringify(win),Buffer.from(JSON.stringify(win)),count,
    {action:'withdraw',week:'2026-12-28',secret}])assert.equal((await run(body)).statusCode,200);
  for(const body of [null,'no',[],{}, {...win,day:'2027-01-01'},{...win,day:'2026-12-30'},
    {...win,secret:'a'}, {...win,turns:0}, {...win,turns:'11'},{...win,name:'test'},
    {...count,consent:false},{...count,event:'unknown'},{...count,location:'a room'},
    {action:'withdraw',secret,week:'2026-12-21'}, ' '.repeat(512)+JSON.stringify(win)])
    assert.equal((await run(body)).statusCode,400);
  for(const headers of [{origin:null},{origin:'https://other.invalid'},{'sec-fetch-site':'cross-site'},{dnt:'1'},{'sec-gpc':'1'}])
    assert.equal((await run(count,{headers})).statusCode,403);
  assert.equal((await run(count,{headers:{'content-type':'text/plain'}})).statusCode,415);
  assert.equal((await run(null,{method:'PUT'})).statusCode,405);
  assert.equal((await run(null,{method:'GET',url:'/api/community?token=bad'})).statusCode,400);
  assert.equal((await run(null,{method:'GET'})).statusCode,200);
});
test('weekly aliases rotate, scores tie and storage errors never leak a key',async()=>{
  const calls=[];
  const store=createCommunity({async eval(s,keys,args) {
    calls.push({keys,args});
    if(!args.length)return [['Amber Fox 1234A123','40','Gold Rook 40ACDE99','40','Ivory Kite 5678AEEE','52'],
      ['Gold Rook 40ACDE99','-19942','Amber Fox 1234A123','-9960']];
    return args[3];
  }});
  const first=await store.write(win,'test.remote',now);
  assert.equal((await store.write(win,'test.remote',now+86400000)).name,first.name);
  assert.notEqual((await store.write(win,'test.remote',now+7*86400000)).name,first.name);
  assert.ok(!JSON.stringify(calls).includes(secret) && !JSON.stringify(calls).includes('test.remote'));
  const board=await store.board(now);
  assert.deepEqual(board.daily.map(x=>x.rank),[1,1,3]);
  assert.deepEqual(board.weekly.map(x=>[x.wins,x.turns]),[[2,58],[1,40]]);
  for(const config of [{},{COMMUNITY_DISABLED:'1',KV_REST_API_TOKEN:'test',KV_REST_API_URL:'https://invalid.example'}])
    assert.equal(connectCommunity(config),null);
  assert.equal((await run(win,{store:null})).statusCode,503);
  const failure=await run(win,{store:{async write(){throw Error(secret);}}});
  assert.deepEqual(failure.body,{error:'offline'});
  assert.equal((await run(win,{store:{async write(){return {error:'busy'};}}})).statusCode,429);
});
test('existing Redis credentials alone never turn on the public board or event collection',()=>{
  const env={KV_REST_API_URL:'https://example.invalid',KV_REST_API_TOKEN:'local-fixture'};
  assert.equal(publicStore(env),null);
  assert.equal(publicStore({...env,COMMUNITY_ENABLED:'1',COMMUNITY_DISABLED:'1'}),null);
  assert.equal(publicStore({COMMUNITY_ENABLED:'1'}),null);
  assert.equal(typeof publicStore({...env,COMMUNITY_ENABLED:'1'}).write,'function');
});
test('private operator report cannot return arbitrary keys, counters or visitor IDs',async()=>{
  const store=createCommunity({hgetall:async()=>({room:'hidden',player:'hidden',daily_start:'3',visit_day:'2'})});
  const r=await practiceReport(store,3,now);
  assert.equal(r.totals.daily_start,9);
  assert.equal(r.totals.visit_day,6);
  assert.equal(r.rows[0].date,'2026-12-29');
  assert.doesNotMatch(JSON.stringify(r),/hidden/);
  await assert.rejects(practiceReport(store,91));
});
test('share text contains a clean invitation only and no hidden or arbitrary properties',()=>{
  const U={DAILY_DECKS:[['Token Triumph']],decodeQuickMatch:code=>code==='1.0.1509.31.28.29.32'};
  const extras={room:'secret',hand:['secret'],name:'secret',secret:'secret'};
  const daily=invitation({...extras,date:'2026-01-03',won:true,turns:50},U);
  assert.equal(daily.url,'https://www.mtgpod.xyz/?daily=2026-01-03');
  assert.match(daily.text,/Won in 50 turns/);
  assert.equal(daily.text.split('\n').length,3);
  assert.match(invitation({trial:'Token Triumph',won:false},U).url,/\?practice=turns&trial=Token\+Triumph$/);
  assert.match(invitation({code:'1.0.1509.31.28.29.32'},U).url,/\?match=1\.0\.1509/);
  assert.doesNotMatch(daily.text+invitation({...extras,trial:'secret',code:'secret',date:'secret'},U).text,/secret|room=|hand=/);
});
test('Replay Studio exports only numeric public observations surrounding a swing',()=>{
  const seat={life:40,creatures:1,lands:3,out:false,hand:['hidden'],deck:'hidden',name:'hidden'};
  const frames=publicFrames(Array.from({length:17},(_,i)=>({turn:i+1,active:0,action:'hidden',
    seats:[{...seat,life:i<9?40:2},seat]})));
  assert.doesNotMatch(JSON.stringify(frames),/hidden|deck|hand|action/);
  assert.deepEqual(highlightRange(frames),[6,11]);
  assert.deepEqual(highlightRange(frames.slice(0,1)),[0,0]);
});
