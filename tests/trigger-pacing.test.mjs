import test from 'node:test';
import assert from 'node:assert/strict';
import {priorityGame} from './helpers/load-engine.mjs';

const trigger = (index, total, isAI=true) =>
  ({kind:'trigger', ctrl:{isAI}, ctx:{triggerBatch:{id:1,index,total}}});

test('short and unrelated events keep their timing, long series have a fixed pause budget', () => {
  const {MTG:U}=priorityGame();
  assert.equal(U.triggerPaceMs(trigger(2,5)),620);
  assert.equal(U.triggerPaceMs(trigger(1,5,false)),150);
  assert.equal(U.triggerPaceMs({ctrl:{isAI:true}}),620);
  assert.equal(U.triggerSeries({...trigger(2,90),kind:'spell'}),null);
  for (const index of [Infinity,NaN,-2,.25,100,undefined]) {
    assert.equal(U.triggerSeries(trigger(index,100)),null);
  }
  for (const count of [6,10,11,20,125,250,1025,10_000]) for (const isAI of [false,true]) {
    const base=isAI ? 620 : 150;
    let totalMs=0;
    for (let n=1;n<=count;n++) {
      const item=trigger(count-n,count,isAI);
      const series=U.triggerSeries(item);
      assert.equal(series.position,n);
      assert.equal(series.total,count);
      const delay=U.triggerPaceMs(item);
      if (n===1 || n===count) assert.equal(delay,base);
      totalMs+=delay;
    }
    assert.ok(totalMs<=2*base+480);
    assert.ok(totalMs>=2*base);
  }
});

test('a hundred matching triggers still ask every player and resolve one at a time in stack order',async()=>{
  const {game,players}=priorityGame();
  const controller=players[1];
  controller.isAI=true;
  controller.controller={decide:async(_,q)=>q.triggers};
  const effects=[],pauses=[],windows=[],frames=[];
  for (let i=0;i<100;i++) game.pendingTriggers.push({ctrl:controller,name:'Landfall',run:async()=>{effects.push(i);}});
  game.pace=async ms=>{pauses.push(ms);};
  game.uiHooks.priorityFrame=async current=>{
    frames.push(current.stack.length);
    if (frames.length===11) throw Error('Unrelated renderer failure');
  };
  game.askPriorityAction=async player=>{
    windows.push([game.stack.length,player]);
    return {kind:'pass'};
  };
  await game.flushTriggers();
  assert.equal(game.stack.length,100);
  await game.priorityRound(players[0]);
  assert.deepEqual(effects,Array.from({length:100},(_,i)=>99-i));
  assert.equal(windows.length,4*101);
  assert.equal(frames.length,windows.length);
  windows.forEach(([remaining,player],i)=>{
    assert.equal(remaining,100-Math.floor(i/4));
    assert.equal(frames[i],remaining);
    assert.equal(player,players[i%4]);
  });
  assert.equal(pauses.length,100);
  assert.equal(pauses[0],620);
  assert.equal(pauses.at(-1),620);
  assert.ok(pauses.filter(ms=>ms>0).length<=10);
  assert.equal(game.stack.length,0);
  assert.equal(game.priorityState,null);
});

test('an interrupted series can lose one object, then resume with the correct priority holder',async()=>{
  const {game,players}=priorityGame();
  const order=[];
  for(let i=0;i<12;i++) game.pendingTriggers.push({ctrl:players[0],name:'Replicate',run:async()=>order.push(i)});
  let acted=false, resumed=false;
  game.askPriorityAction=async player=>{
    if(!acted && game.stack.length===7 && player===players[2]) {
      acted=true;return {kind:'answer'};
    }
    if(acted && !resumed) {
      assert.equal(player,players[2]);
      resumed=true;
    }
    return {kind:'pass'};
  };
  game.performAction=async()=>{
    game.stack.pop();
    order.push('answered');
    return true;
  };
  await game.flushTriggers();
  await game.priorityRound(players[0]);
  assert.deepEqual(order,[11,10,9,8,7,'answered',5,4,3,2,1,0]);
  assert.ok(resumed);
  assert.equal(game.stack.length,0);
});

test('simulation has no presentation waits and ending the match in a frame cannot start another decision',async()=>{
  for(const simulated of [true,false]){
    const {game,players}=priorityGame();
    let calls=0,frames=0;
    game._simulation=simulated;
    game.askPriorityAction=async()=>{calls++;return {kind:'pass'};};
    game.uiHooks.priorityFrame=async()=>{frames++;game.gameOver=true;};
    await game.priorityRound(players[0]);
    assert.equal(calls,simulated?4:0);
    assert.equal(frames,simulated?0:1);
    assert.equal(game.priorityState,null);
  }
});
