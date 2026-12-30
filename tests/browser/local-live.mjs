// Use the current web build and a private, short-lived process on loopback.
// No firewall changes, real IP addresses, real rooms, real accounts or stores.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';
import { startLocalTable, clearCloudConfig } from '../../scripts/local-live.mjs';
clearCloudConfig(process.env);
const { base, code, stop } = await startLocalTable();
const url = new URL(base);
assert.equal(url.hostname,'127.0.0.1');

async function noSocket(origin,cookie) {
  const ws=new WebSocket('ws://'+url.host+'/api/ws?room=local-table-test',{ origin,headers:cookie?{cookie}:{},handshakeTimeout:3000 });
  return new Promise((resolve,reject)=>{
    ws.once('open',()=>{ws.close();reject(new Error('Unexpected socket opening.'));});
    ws.once('error',()=>resolve());
  });
}
try {
  const first=await fetch(base+'/');
  assert.ok((await first.text()).includes('Join a local table'));
  assert.equal(first.headers.get('x-robots-tag'),'noindex, nofollow');
  assert.match(first.headers.get('content-security-policy'),/img-src 'self' data: blob:;/);
  for(const path of ['/api/account?action=session','/api/ws','/api/community','/guides/','/src/data.js'])
    assert.equal((await fetch(base+path)).status,403);
  await noSocket(base);
  const login=(input,origin=base,path='/')=>fetch(base+path,{
    method:'POST',headers:{origin},body:new URLSearchParams({code:input}),redirect:'manual'
  });
  assert.equal((await login('00000000')).status,403);
  assert.equal((await login(code,'https://example.invalid')).status,403);
  const session=await login(code,base,'/?room=test-local-invite&players=4&token=ignored');
  assert.equal(session.status,303);
  assert.equal(session.headers.get('location'),'/?room=test-local-invite&players=4');
  const header=session.headers.get('set-cookie')||'';
  assert.ok(header.includes('HttpOnly') && header.includes('SameSite=Lax'));
  const cookie=header.split(';')[0];
  await noSocket('https://example.invalid',cookie);
  const read=(path,opts={})=>fetch(base+path,{headers:{cookie},...opts});
  const home=await read('/');
  assert.equal(home.headers.get('cache-control'),'no-store');
  const entry=(await home.text()).match(/src="\.\/(bundle\/public-entry-[^.]+\.js)"/)?.[1];
  assert.ok(entry);
  const shell=await read('/'+entry);
  assert.equal(shell.status,200);
  assert.match(shell.headers.get('cache-control'),/private, max-age=31536000, immutable/);
  await shell.body.cancel();
  assert.equal((await (await read('/api/ws')).json()).storage,'memory');
  assert.equal((await (await read('/api/ws?availability=1')).json()).available,true);
  assert.equal((await (await read('/api/account?action=session&passive=1')).json()).user,null);
  assert.equal((await read('/api/account',{method:'POST'})).status,503);
  assert.equal((await read('/api/community')).status,503);
  for (const file of ['/package.json','/.env','/output/','/server/live-server.js','/scripts/local-live.mjs'])
    assert.equal((await read(file)).status,404);
  console.log('PASS • Loopback guest gate, invite preserved, guest-only app, isolated memory rooms.');
  if(!process.argv.includes('--gate-only')){
    const test=spawn(process.execPath,['tests/browser/commander-live-four-player.mjs','--url',base,
      '--output',process.env.OUTPUT||'output/cycle/live-local'],{
      windowsHide:true,stdio:'inherit',env:{...process.env,TEST_LOCAL_TABLE_CODE:code}
    });
    const [rc]=await once(test,'exit');
    assert.equal(rc,0);
  }
  for(let i=0;i<8;i++)assert.equal((await login('00000000')).status,403);
  assert.equal((await login('00000000')).status,429);
  console.log('PASS • Explicit entry attempts are limited. Closing the temporary table.');
}finally{
  await stop();
}
await assert.rejects(fetch(base+'/',{signal:AbortSignal.timeout(2000)}));
