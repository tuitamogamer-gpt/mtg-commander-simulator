import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../src/modules/multiplayer-ui.js',import.meta.url),'utf8');
async function host() {
  let now=80000, listener, timer;
  const nodes=new Map(), actions=[], game={};
  const document={body:{appendChild(){}}, createElement:()=>({
    style:{},setAttribute(){},addEventListener(){},showModal(){},focus(){},close(){},remove(){},
    querySelector(selector){if(!nodes.has(selector))nodes.set(selector,{});return nodes.get(selector);}
  })};
  const context=vm.createContext({
    document,window:{_game:game},MTG:{serverTable:()=>false},
    Date:class extends Date{static now(){return now;}},
    setTimeout(cb,delay){timer={cb,delay};return timer;},
    clearTimeout(t){if(timer===t)timer=null;},
  });
  vm.runInContext(source,context);
  const playing={you:0,phase:'running'};
  const client={platformAutoJoin:true,isHost:true,current:()=>playing,subscribe(f){listener=f;},
    async dispatch(action){actions.push(action.type);return playing;}};
  const lobby=await context.MTG.mountOnlineLobby({root:{},client,onHostStart:()=>game});
  const pause=(time,connected,reason='player-disconnected')=>{
    now=80000+time;
    listener({you:0,phase:'paused',pause:{reason},seats:[{connected:true},{name:'Guest',connected}]});
  };
  pause(0,false);
  return {actions,lobby,pause,nodes,context,
    timer:()=>timer,expire(ms){ now+=ms;const task=timer;timer=null;task?.cb(); }};
}

test('a private seat returning at 14.76 seconds gets the full half-second stability check',async()=>{
  const h=await host();
  h.pause(14760,true);
  assert.equal(h.timer()?.delay,500);
  h.pause(15100,true);
  assert.deepEqual(h.actions,[]);
  h.expire(160);
  assert.deepEqual(h.actions,['resume']);
});

test('late returns, a second disconnect, a stale tab or a host pause never auto-resume',async()=>{
  for (const late of [15000,15001,60000]) {
    const h=await host();
    h.pause(late,true);
    assert.ok(!h.timer());
    assert.equal(h.nodes.get('.online-resume').disabled,false);
    await h.nodes.get('.online-resume').onclick();
    assert.deepEqual(h.actions,['resume']);
  }
  const h=await host();
  h.pause(14990,true);
  h.pause(15010,false);
  h.pause(15020,true);
  h.expire(500);
  assert.deepEqual(h.actions,[]);
  const suspended=await host();
  suspended.pause(14500,true);
  suspended.expire(30000);
  assert.deepEqual(suspended.actions,[]);
  const manual=await host();
  manual.pause(1500,true,'host-paused');
  manual.expire(500);
  assert.deepEqual(manual.actions,[]);
});

test('an early manual click or a changed host engine cancels the pending resume',async()=>{
  const h=await host();
  h.pause(1200,true);
  await h.nodes.get('.online-resume').onclick();
  h.expire(500);
  assert.deepEqual(h.actions,['resume']);
  const replaced=await host();
  replaced.pause(14760,true);
  replaced.context.window._game={};
  replaced.expire(500);
  assert.deepEqual(replaced.actions,[]);
});
