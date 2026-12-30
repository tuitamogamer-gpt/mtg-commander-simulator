import test from 'node:test';
import assert from 'node:assert/strict';
import { clearCloudConfig, privateIPv4, startLocalTable } from '../scripts/local-live.mjs';

test('the optional local table can only bind to loopback or a selected private adapter', async()=>{
  for (const value of ['10.0.0.1','172.16.0.1','172.31.52.8','192.168.0.3'])
    assert.equal(privateIPv4(value),true);
  for (const host of ['::','0.0.0.0','192.169.1.1','172.32.10.10','172.15.1.1','169.254.1.1','localhost','10.2.3.999','127.0.0.2','example.com']){
    assert.equal(privateIPv4(host),false);
    await assert.rejects(startLocalTable({host}),/Public and wildcard addresses are disabled/);
  }
  for (const port of [1,443,80,-1,65536,1.2,'443'])
    await assert.rejects(startLocalTable({port}),/Choose a port/);
});

test('standby CLI removes inherited database, room and analytics settings in its own process',()=>{
  const env={ PATH:'local',PORT:'443' };
  for (const key of ['LIVE_ALLOWED_ORIGINS','COMMANDER_LIVE_STORAGE','COMMANDER_LIVE_ORIGIN','KV_URL','KV_REST_API_TOKEN',
    'DATABASE_URL','DATABASE_URL_UNPOOLED','POSTGRES_URL','PGHOST','REDIS_URL','UPSTASH_REDIS_URL','COMMUNITY_ENABLED'])
    env[key]='disabled';
  clearCloudConfig(env);
  assert.deepEqual(env,{PATH:'local',PORT:'443'});
});
