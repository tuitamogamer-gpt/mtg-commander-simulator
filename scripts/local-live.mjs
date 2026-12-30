// An explicit one-evening table for players on a trusted network. This
// process never runs inside the hosted service or migrates a cloud room.
import { createServer } from 'node:http';
import { isIPv4 } from 'node:net';
import { randomBytes, randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { once } from 'node:events';
import { createInterface } from 'node:readline/promises';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import { liveOriginOfConfig } from './build-live-config.mjs';

const root = fileURLToPath(new URL('../dist/web/',import.meta.url));
const local = '127.0.0.1';
export function privateIPv4(host) {
  if (!isIPv4(host)) return false;
  const [a,b]=host.split('.').map(Number);
  return a===10 || a===172 && b>=16 && b<=31 || a===192 && b===168;
}
export function interfaces() {
  return [...new Set(Object.values(networkInterfaces()).flat()
    .filter(n=>!n.internal && privateIPv4(n.address)).map(n=>n.address))];
}
async function pickNetwork() {
  const list=[local,...interfaces()];
  const prompt=createInterface({input:process.stdin,output:process.stdout});
  try {
    console.log('MTG Pod · Local Live\nUse trusted home Wi-Fi only. This temporary server uses HTTP.\nNo cloud accounts or saved rooms. No port forwarding.');
    console.log('1. This computer only');
    for (const [i,ip] of list.slice(1).entries()) console.log((i+2)+'. Private network   '+ip);
    const answer=(await prompt.question('Choose a number, or press Enter to cancel. ')).trim();
    if (!/^[1-9]\d*$/.test(answer) || !list[Number(answer)-1]) return null;
    return list[Number(answer)-1];
  } finally { prompt.close(); }
}

function login(note='') {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Join a local table · MTG Pod</title><link rel="icon" href="data:,"><meta name="robots" content="noindex,nofollow">
<style>
*{box-sizing:border-box}body{margin:0;background:#081622;color:#f7eedc;font:17px/1.5 system-ui,sans-serif;min-height:100svh;display:grid;place-content:center;padding:20px}
main{max-width:425px}header{display:flex;align-items:center;gap:10px;color:#ebc988;font-weight:700;letter-spacing:.045em}
svg{width:38px;height:38px}h1{font:500 clamp(34px,8vw,48px)/1.06 Georgia,serif;letter-spacing:-.03em;margin:24px 0 18px}
p{margin:0 0 21px;color:#c3d3d9}input,button{display:block;width:100%;border-radius:9px;font:inherit;min-height:51px;padding:10px 14px}
label,button{font-weight:700}input{margin:7px 0 15px;min-width:0;letter-spacing:.24em;color:white;background:#132b39;border:1px solid #57808c;font-size:22px}
button{border:none;background:#efcd8d;color:#07151f;cursor:pointer}
input:focus-visible,button:focus-visible{outline:3px solid #72d8cd;outline-offset:3px}
footer{margin-top:22px;border-top:1px solid #39505a;padding-top:18px;color:#afc2cb;font-size:14px}
[role=alert]{color:#ffd5c1;margin:5px 0 12px}
</style></head><body><main><header>
<svg viewBox="0 0 40 40" aria-hidden="true" stroke="currentColor" fill="none" stroke-width="2"><path d="M20 2 36 11v18L20 38 4 29V11ZM4 11l16 9 16-9M20 20v18M12 7l16 9v9l-8 5"/></svg>
MTG POD · LOCAL LIVE</header>
<h1>Join a local table</h1><p>Ask the host for the eight digits on their computer. If you followed an invite, you’ll return to that room.</p>
<form method="post" autocomplete="off">
<label for="code">Table code</label>
<input id="code" name="code" type="text" required inputmode="numeric" pattern="[0-9]{8}" minlength="8" maxlength="8" autocomplete="off" spellcheck="false" autofocus>
${note?'<p role="alert">'+note+'</p>':''}
<button>Enter MTG Pod →</button></form>
<footer>Guest play on a trusted network only. This local connection uses plain HTTP. Never enter an account password. The room ends when the host stops the server.</footer>
</main></body></html>`;
}

// Use an isolated process for this mode. Import the hosted adapter only after
// ignoring inherited database references. No .env is read or modified.
export function clearCloudConfig(env) {
  for (const key of Object.keys(env)) {
    if (/^(?:COMMANDER_LIVE_|LIVE_|KV_|UPSTASH_|REDIS_|PG|DATABASE_URL|POSTGRES|COMMUNITY_)/i.test(key)) delete env[key];
  }
}
export async function startLocalTable({host=local,port=0}={}) {
  if (host!==local && (!privateIPv4(host) || !interfaces().includes(host)))
    throw Error('Choose an IPv4 address on this computer from --list. Public and wildcard addresses are disabled.');
  if (!Number.isInteger(port) || port<0 || port>65535 || port>0 && port<1024) throw Error('Choose a port between 1024 and 65535.');
  const read = name=>readFile(join(root,name),'utf8');
  const main = await read('index.html');
  if (!main.includes('name="mtg-community" content="paused"') ||
      liveOriginOfConfig((await read('src/live-config.js')).replaceAll('\r\n','\n'))!=='')
    throw Error('Rebuild with npm run build:web using the default same-origin Live and paused community settings.');
  if (Object.keys(process.env).some(k=>/^(?:LIVE_ALLOWED_ORIGINS|COMMANDER_LIVE_STORAGE|REDIS_URL|UPSTASH_REDIS_URL|KV_URL|PGURL|DATABASE_URL|POSTGRES_URL)/i.test(k)))
    throw Error('Use the local-live command in its own process.');
  const { createCommanderLiveServer, createMemoryRoomStore }=await import('../api/ws.js');
  const rooms=createCommanderLiveServer({store:createMemoryRoomStore(),allowedOrigins:[],maxClients:16});
  const upstream=rooms.listeners('request')[0];
  const app=express();
  const server=createServer(app);
  const code=String(randomInt(10000000,100000000));
  const ticket=randomBytes(32).toString('hex');
  const attempts=new Map();
  const address=()=>host+':'+server.address().port;
  const url=()=>'http://'+address();
  const cookie=()=> 'mtg-local-'+server.address().port;
  const authorized=req=>String(req.headers.cookie||'').split(';').some(pair=>pair.trim()===cookie()+'='+ticket);
  const expected=req=>req.headers.host===address() && !req.headers['x-forwarded-host'] &&
    (req.socket.remoteAddress===local || host!==local && privateIPv4(req.socket.remoteAddress));
  const landing=main.replace('</head>','<meta name="mtg-build" content="local-live">'+
    '<style>.mainmenu-account{display:none!important}</style></head>');
  const home=location=>{
    const here=new URL(location,url()), next=new URL('/',url());
    for(const key of ['room','players','open']){
      const v=here.searchParams.get(key);
      if(v && /^[a-z0-9_-]{1,64}$/i.test(v))next.searchParams.set(key,v);
    }
    return next.pathname+next.search;
  };
  app.disable('x-powered-by');
  app.use((req,res,next)=>{
    res.set({'X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff',
      'Referrer-Policy':'same-origin','Cache-Control':'no-store','X-Frame-Options':'DENY',
      'Content-Security-Policy':"base-uri 'self'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws://"+address()});
    if (!expected(req) || !req.url.startsWith('/') || req.url.startsWith('//')) return res.sendStatus(403);
    if (req.path==='/robots.txt') return res.type('text').send('User-agent: *\nDisallow: /\n');
    if (authorized(req)) {
      // Rejoining should reuse the public, content-hashed client. Admission,
      // game HTML, API responses and room URLs remain uncached.
      if (/^\/(?:bundle|assets\/cards)\//.test(req.path))
        res.set('Cache-Control','private, max-age=31536000, immutable');
      return next();
    }
    if (req.path!=='/' && req.path!=='/index.html') return res.sendStatus(403);
    if (req.method==='GET') return res.type('html').send(login());
    if (req.method!=='POST' || req.headers.origin!==url() || !req.is('application/x-www-form-urlencoded')) return res.sendStatus(403);
    const now=Date.now();
    for(const [key,item] of attempts)if(now>=item.end)attempts.delete(key);
    const ip=req.socket.remoteAddress;
    const row=attempts.get(ip)||{count:0,end:now+60000};
    if (++row.count>8) return res.status(429).type('html').send(login('Please wait one minute and try again.'));
    attempts.set(ip,row);
    express.urlencoded({extended:false,limit:64,parameterLimit:1})(req,res,error=>{
      if(error || req.body?.code!==code)return res.status(403).type('html').send(login('Check the digits on the host computer and try again.'));
      attempts.delete(ip);
      res.cookie(cookie(),ticket,{httpOnly:true,sameSite:'lax',path:'/'});
      res.redirect(303,home(req.url));
    });
  });
  app.get(['/','/index.html'],(_req,res)=>res.type('html').send(landing));
  app.get('/api/ws',upstream);
  app.get('/api/account',(req,res,next)=>req.query.action==='session'
    ? res.json({ok:true,user:null,profile:null,save:null,decks:[]}) : next());
  app.use('/api',(_req,res)=>res.status(503).json({error:'Only guest play and private local rooms are available.'}));
  app.use(express.static(root,{dotfiles:'deny',index:'index.html'}));
  app.use((_req,res)=>res.sendStatus(404));

  // The socket handshake goes through the same host and ticket checks as HTTP.
  // The underlying room engine never listens on another port.
  server.on('upgrade',(req,socket,head)=>{
    if(!expected(req) || !authorized(req) || req.headers.origin!==url() ||
       req.url.split('?')[0]!=='/api/ws')return socket.destroy();
    rooms.emit('upgrade',req,socket,head);
  });
  server.maxConnections=120;
  server.listen(port,host);
  try { await once(server,'listening'); }
  catch(error) { await rooms.commanderLive.shutdown(); throw error; }
  let closing;
  const stop=()=>closing ||= (async()=>{
    const closed=new Promise(resolve=>server.close(resolve));
    server.closeAllConnections();
    await rooms.commanderLive.shutdown();
    await closed;
  })();
  return {base:url(),code,stop};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    clearCloudConfig(process.env);
    const args=process.argv.slice(2);
    if(args.length===1 && args[0]==='--list'){
      const ips=interfaces();
      console.log(ips.length?'Available private network addresses\n'+ips.join('\n'):'No private IPv4 address found. Check the Wi-Fi connection.');
    }else{
      if (args.length===1 && args[0]==='--choose') {
        const selected=await pickNetwork();
        if (!selected) process.exit(0);
        args.length=0;
        if (selected!==local) args.push('--lan='+selected);
      }
      if(args.some(v=>!/^--(lan=[0-9.]+|port=[0-9]{4,5})$/.test(v))) throw Error('Usage: node scripts/local-live.mjs [--list or --choose] [--lan=PRIVATE_IP] [--port=8787]');
      const value=key=>args.find(v=>v.startsWith('--'+key+'='))?.split('=')[1];
      const run=await startLocalTable({host:value('lan')||local,port:Number(value('port')||8787)});
      console.log('MTG Pod · temporary local table\nOpen '+run.base+'\nTable code  '+run.code);
      console.log(value('lan') ? 'Trusted LAN only. HTTP is unencrypted. Never forward this port to the internet.' : 'This computer only. Run with --list for Wi-Fi options.');
      console.log('Keep this window and the host game open. Press Ctrl+C to close all rooms.');
      for(const event of ['SIGINT','SIGTERM']) process.once(event,()=>void run.stop());
    }
  }catch(err){console.error('Local Live could not start.',err.code==='ENOENT'?'Run npm run build:web first.':err.message);process.exitCode=1;}
}
