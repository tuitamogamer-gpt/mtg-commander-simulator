// Run with REDIS_SERVER_BIN set to a local redis-server executable. The only
// datastore this test accepts is a new, password-protected loopback process.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rmdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import express from 'express';

if (!process.env.REDIS_SERVER_BIN) throw Error('Set REDIS_SERVER_BIN to a local redis-server executable.');
const executable = resolve(process.env.REDIS_SERVER_BIN);
for (const key of Object.keys(process.env)) {
  if (/^(?:COMMANDER_LIVE_STORAGE|KV_|REDIS_|UPSTASH_|PG|POSTGRES|DATABASE_URL|LIVE_|GAME_URL)/.test(key)) delete process.env[key];
}
const { createRoomStoreFromEnv, createCommanderLiveServer } = await import('../../api/ws.js');
const { createAccountHandler, MemoryAccountStore } = await import('../../api/account.js');
const { createCommunity } = await import('../../server/community.js');
const scratch = await mkdtemp(join(tmpdir(), 'mtg-test-'));
const host = '127.0.0.1';
const sock = createServer().listen(0,host);
await once(sock,'listening');
const port = sock.address().port;
sock.close();
await once(sock,'close');
const password = randomBytes(24).toString('hex');
const child = spawn(executable,['-'],{
  cwd:scratch, windowsHide:true,
  env:Object.fromEntries(['SystemRoot','WINDIR','PATH','Path','TEMP','TMP','HOME','LANG'].filter(k=>process.env[k]).map(k=>[k,process.env[k]])),
});
const done=once(child,'exit');
child.stdin.end('port '+port+'\nbind '+host+'\nprotected-mode yes\nsave ""\nappendonly no\nrequirepass '+password+'\n');
let server,other;
try {
  let ready=false,log='';
  for(const stream of [child.stdout,child.stderr]) stream.on('data',chunk=>{
    log+=chunk;
    ready=/Ready to accept connections/i.test(log);
  });
  for(let i=0;i<200 && !ready && child.exitCode==null;i++) await delay(50);
  if(!ready)throw Error('Redis did not start. Check the executable and the loopback port. Exit code '+child.exitCode);
  const env={ DATABASE_URL:'postgres://example.invalid', REDIS_URL:'redis://:'+password+'@'+host+':'+port, COMMANDER_LIVE_STORAGE:'redis' };
  const store=createRoomStoreFromEnv(env);
  server=createCommanderLiveServer({store});
  const app=server.listeners('request')[0];
  app.use('/api/account', createAccountHandler({store:new MemoryAccountStore(),limiter:null}));
  app.use(express.static(resolve(process.env.WEB_BUILD ? 'dist/web' : '.')));
  server.listen(0,host);await once(server,'listening');
  const base='http://'+host+':'+server.address().port;
  const status=await (await fetch(base+'/api/ws')).json();
  assert.equal(status.ok,true);
  assert.equal(status.storage,'redis');
  other=createRoomStoreFromEnv(env);
  await other.ping();
  const room='local-smoke-12345';
  const broadcast=Promise.withResolvers();
  other.subscribe(id=>{if(id===room)broadcast.resolve(true);});
  const touch=client=>client.withLock(room,async lease=>{
    const value=await client.get(room);
    await client.set(room,{version:(value?.version||0)+1},lease);
  });
  await Promise.all([touch(store),touch(other)]);
  await store.publish(room);
  assert.equal(await Promise.race([broadcast.promise,delay(3500,false,{ref:false})]),true);
  assert.deepEqual(await other.get(room),{version:2});
  const ttl=await store.redis.ttl('commander-live:room:'+room);
  assert.ok(ttl>86000 && ttl<=86400);
  console.log('PASS • Explicit Redis room selection with PostgreSQL configured, cross-worker lock, subscription and expiry.');
  const community=createCommunity({eval:(script,keys,args)=>store.redis.eval(script,keys.length,...keys,...args)});
  const now=Date.now(), secret=randomBytes(16).toString('hex');
  await Promise.all([39,38,43,38].map(turns=>community.write({action:'win',turns,secret},host,now)));
  const {daily,weekly}=await community.board(now);
  assert.deepEqual(daily.map(v=>v.turns),[38]);
  assert.deepEqual(weekly.map(v=>v.wins),[1]);
  await community.write({action:'withdraw',secret},host,now);
  assert.deepEqual((await community.board(now)).weekly,[]);
  assert.deepEqual(await store.get(room),{version:2});
  console.log('PASS • Real Redis Lua, simultaneous updates, withdrawal and independent room state.');
  if(!process.argv.includes('--storage-only')){
    const check=spawn(process.execPath,['tests/browser/commander-live-four-player.mjs','--url',base,
      '--output',process.env.OUTPUT||'output/cycle/live-redis'],{stdio:'inherit',windowsHide:true});
    const [rc]=await once(check,'exit');
    assert.equal(rc,0);
  }
} finally {
  try {
    await other?.close();
    await server?.commanderLive.shutdown();
  } finally {
    if(child.exitCode===null)child.kill();
    await done;
    await rmdir(scratch).catch(()=>{});
  }
}
