import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { createCommanderLiveServer, createMemoryRoomStore, roomStorageKind } from '../api/ws.js';

test('Live backend selection is explicit and does not touch account or production variables', () => {
  const env = { DATABASE_URL:'postgres://example.invalid', REDIS_URL:'redis://example.invalid' };
  assert.equal(roomStorageKind(env),'postgres');
  assert.equal(roomStorageKind({ ...env, COMMANDER_LIVE_STORAGE:'redis' }),'redis');
  assert.equal(roomStorageKind({ REDIS_URL:env.REDIS_URL, COMMANDER_LIVE_STORAGE:'postgres' }),'missing');
  assert.equal(roomStorageKind({ DATABASE_URL:env.DATABASE_URL, COMMANDER_LIVE_STORAGE:'redis' }),'missing');
  assert.equal(roomStorageKind({ UPSTASH_REDIS_URL:env.REDIS_URL }),'redis');
  assert.equal(roomStorageKind({}),'missing');
  assert.throws(() => roomStorageKind({ ...env, COMMANDER_LIVE_STORAGE:'fail-over' }));
  assert.deepEqual(Object.keys(env),['DATABASE_URL','REDIS_URL']);
});

test('landing status coalesces failures while operational health still probes storage', async t => {
  let calls=0, healthy=false;
  const store=createMemoryRoomStore();
  store.ping=async()=>{calls++; if (!healthy) throw Error('Internal detail never sent to the player'); return 'PONG';};
  const server=createCommanderLiveServer({store});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.commanderLive.shutdown());
  const base='http://127.0.0.1:'+server.address().port+'/api/ws';
  const probe=(query='')=>fetch(base+query);
  const discovery=await probe('?tables=1');
  assert.equal(discovery.status,200);
  assert.equal(calls,0);
  const replies=await Promise.all([1,2,3].map(()=>probe('?availability=1')));
  for (const reply of replies) {
    assert.equal(reply.status,200);
    assert.equal(reply.headers.get('cache-control'),'no-store');
    assert.deepEqual(await reply.json(),{service:'commander-live',available:false});
  }
  assert.equal(calls,1);
  const health=await probe();
  assert.equal(health.status,503);
  assert.doesNotMatch(await health.text(),/Internal detail/);
  healthy=true;
  const recovered=await probe();
  assert.equal(recovered.status,200);
  assert.equal((await recovered.json()).ok,true);
  assert.equal(calls,3);
});

test('a service report distinguishes guest boot, discovery, real storage, fallback and public proof',async()=>{
  const {checkServices}=await import('../scripts/check-services.mjs');
  const paths=[];
  const host='https://www.mtgpod.xyz';
  const rows=await checkServices(host,async(url,init)=>{
    assert.equal(init.method,'GET');
    assert.equal(init.credentials,'omit');
    assert.equal(init.redirect,'manual');
    const path=url.slice(host.length);
    paths.push(path);
    if(path==='/')return new Response('<link rel="canonical" href="'+host+'/"><meta name="google-site-verification" content="test-token">');
    if(path==='/sitemap.xml')return new Response('<loc>'+host+'/</loc>');
    if(path.endsWith('passive=1'))return Response.json({ok:true,user:null,profile:null,save:null});
    if(path.endsWith('tables=1'))return Response.json({ok:true,serverTables:false});
    if(path.endsWith('availability=1'))return Response.json({service:'commander-live',available:false});
    if(path==='/api/community')return Response.json({daily:[],weekly:[]});
    return new Response('Private error detail',{status:503});
  });
  assert.deepEqual(rows.filter(r=>!r.ok).map(r=>r.service),['Account storage','Live storage']);
  assert.equal(rows.find(r=>r.service==='Live prompt').detail,'Solo fallback');
  assert.equal(rows[0].detail,'HTML proof present');
  assert.doesNotMatch(JSON.stringify(rows),/test-token|Private error/);
  assert.equal(paths.length,8);
  await assert.rejects(checkServices('https://other.example'));
});
