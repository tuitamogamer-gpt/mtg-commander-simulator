import { communityEnabled } from '../server/community-config.js';
import { createCommunity, connectCommunity } from '../server/community.js';
import { period, events, validTurns } from '../guides/community-model.js';

const exact = (obj,keys) => Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
function valid(body,now) {
  if (!body || typeof body!=='object' || Array.isArray(body)) return false;
  if (body.action==='count') return exact(body,['action','event','consent']) && body.consent===true && events.includes(body.event);
  if (typeof body.secret!=='string' || !/^[a-f0-9]{32}$/.test(body.secret)) return false;
  if (body.action==='withdraw') return exact(body,['action','secret','week']) && body.week===period(now).monday;
  return body.action==='win' && exact(body,['action','secret','day','turns']) &&
    body.day===period(now).today && validTurns(body.turns);
}
function sameSite(req) {
  const {origin,host}=req.headers;
  if(!origin || !host || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin'))return false;
  const protocol = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || (req.socket?.encrypted?'https':'http');
  return (protocol==='https' || protocol==='http') && origin===protocol+'://'+host;
}
async function parse(req) {
  const value=req.body;
  const max=512;
  if(Number(req.headers['content-length'])>max)return null;
  if(value && typeof value==='object' && !Buffer.isBuffer(value))return Buffer.byteLength(JSON.stringify(value))<=max ? value : null;
  let raw=value || '';
  if(value===undefined) {
    for await (const chunk of req) {
      raw+=chunk;
      if(Buffer.byteLength(raw)>max)return null;
    }
  }
  if(Buffer.byteLength(raw)>max)return null;
  return JSON.parse(String(raw));
}

// Do not turn an existing account/room integration into a new source of
// Redis traffic until the operator has checked its plan and limits.
export function publicStore(env=process.env) {
  if(!communityEnabled(env))return null;
  return createCommunity(connectCommunity(env),env.COMMUNITY_RATE_SECRET);
}

export function createHandler({ store=publicStore(), clock=Date.now }={}) {
  return async function community(req,res) {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Robots-Tag','noindex, nofollow');
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.setHeader('X-Content-Type-Options','nosniff');
    const send=(code,value)=>{res.statusCode=code;res.end(JSON.stringify(value));};
    const fail=(code,error)=>send(code,{error});
    if(req.method!=='GET' && req.method!=='POST') {
      res.setHeader('Allow','GET, POST');
      return fail(405,'method');
    }
    if(req.url?.includes('?'))return fail(400,'url');
    const now=clock();
    try {
      if(req.method==='GET') {
        if(!store)return fail(503,'offline');
        return send(200,await store.board(now));
      }
      if(!sameSite(req))return fail(403,'origin');
      if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return fail(415,'format');
      const body=await parse(req).catch(()=>null);
      if(!valid(body,now))return fail(400,'entry');
      if(body.action==='count' && (req.headers.dnt==='1' || req.headers['sec-gpc']==='1'))return fail(403,'privacy');
      if(!store)return fail(503,'offline');
      const ip=String(req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
      const result=await store.write(body,ip,now);
      return result.error ? fail(429,result.error) : send(200,result);
    } catch {return fail(503,'offline');}
  };
}
export default createHandler();
