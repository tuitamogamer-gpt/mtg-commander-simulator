import assert from 'node:assert/strict';
import test from 'node:test';
import {loadStartupEngine} from './helpers/load-engine.mjs';

const {MTG:M} = loadStartupEngine();

function attack() {
  const game = new M.Game({seed:4102,paced:false});
  const [you,foe] = ['You','Rival'].map(name => game.addPlayer(name,{name,cards:[]},
    {decide:async (g,q)=>q.type==='priority'?{kind:'pass'}:q.options?.[0]?.key ?? []},false));
  game.turnNo=9; game.phase='combat'; game.step='blockers'; game.turnPlayer=foe;
  const attackers=[], potential=[], assignments=[];
  game.combat={attackers,defenders:new Map()};
  const q={type:'blockers',player:you,attackers,potential};
  const card=(owner,power,toughness,kws,extra={})=>{
    const d={name:'Lane '+game.battlefield.length,types:['Creature'],subtypes:[],super:[],power,toughness,
      cost:'{4}',kws,abilities:[],oracle:'',...extra};
    const c=new M.CardInst(d,owner);
    c.zone='battlefield'; c.sick=false;
    game.battlefield.push(c);
    return c;
  };
  const send=(p,t,kws=[],extra)=>{
    const c=card(foe,p,t,kws,extra);
    c.attacking=you;
    attackers.push(c);
    return c;
  };
  const block=(a,p,t,kws=[])=>{
    const c=card(you,p,t,kws); potential.push(c);
    assignments.push({blocker:c,attacker:a});
    return c;
  };
  function preview() {
    game.recalc();
    const snapshot=()=>JSON.stringify([you.life,you.poison,you.commanderDamage,foe.life, game.step, game.stack.length,
      game.battlefield.map(c=>[c.iid,c.zone,c.damage,c.counters,c.tapped,c.blocking,c.blockedBy.length,c.meta._dealtFirstStrike])]);
    const before=snapshot();
    const data=M.forecastDefense(game,q,assignments);
    assert.equal(snapshot(),before,'a plan cannot mark damage or assign a blocker');
    return data;
  }
  async function verify(data) {
    for (const {attacker,blocker} of assignments) {
      attacker.blockedBy.push(blocker);
      attacker.wasBlocked=true;
      blocker.blocking ||= attacker.iid;
    }
    // The engine removes casualties from combat.attackers in place. Cards
    // removed from the game with a defeated player are not combat deaths.
    const original = attackers.slice();
    for(const step of data.steps) {
      await game.combatDamage(foe,step.kind);
      assert.equal(step.life,you.life,step.kind+' life');
      assert.equal(step.poison,you.poison || 0,step.kind+' poison');
      assert.deepEqual(Array.from(step.lost),potential.filter(c=>c.zone==='graveyard').map(c=>c.iid),step.kind+' lost blockers');
      assert.deepEqual(Array.from(step.killed),original.filter(c=>c.zone==='graveyard').map(c=>c.iid),step.kind+' lost attackers');
    }
  }
  return {game,foe,you,q,send,block,card,assignments,preview,verify};
}

test('trample follows both strikes including lethal marks on an indestructible blocker',async()=>{
  for (const kws of [[],['indestructible']]) {
    const t=attack(), a=t.send(5,4,['trample','double strike']);
    const b=t.block(a,2,3,kws);
    const forecast=t.preview();
    assert.equal(forecast.rows[a.iid].first,2);
    assert.equal(forecast.rows[a.iid].normal,5);
    assert.equal(forecast.damage,7);
    assert.equal(M.defenseLane(forecast,a,[b]).trampleThrough,7);
    await t.verify(forecast);
  }
});

test('a blocker lost in the first step still leaves an attacker without trample blocked',async()=>{
  const t=attack(), a=t.send(4,2,['double strike']);
  t.block(a,8,1,['lifelink']);
  const forecast=t.preview();
  assert.equal(forecast.damage,0);
  assert.equal(forecast.gain,0);
  assert.equal(forecast.killed.length,0);
  await t.verify(forecast);
});

test('an early deathtouch hit stops trample and one shield absorbs only the first hit',async()=>{
  const t=attack(), a=t.send(11,9,['trample']), other=t.send(3,3,['double strike']);
  t.block(a,1,1,['first strike','deathtouch','lifelink']);
  const guard=t.block(other,1,3);
  guard.counters.shield=1;
  const forecast=t.preview();
  assert.equal(forecast.damage,0);
  assert.equal(forecast.gain,1);
  assert.equal(forecast.steps[0].lost.length,0);
  assert.equal(forecast.killed[0],a.iid);
  assert.equal(forecast.lost[0],guard.iid);
  await t.verify(forecast);
});

test('a shield faces the original blocker order even if a smaller blocker receives damage first',async()=>{
  const t=attack(), a=t.send(4,6);
  a.counters.shield=1;
  t.block(a,3,5,['first strike']);
  t.block(a,2,1,['first strike','lifelink']);
  const forecast=t.preview();
  assert.equal(forecast.gain,2);
  await t.verify(forecast);
});

test('a double-striking multiblocker reassigns its power to surviving attackers at step two',async()=>{
  const t=attack(), a=t.send(4,3), other=t.send(3,3), guard=t.block(a,3,7,['double strike','lifelink']);
  t.assignments.push({attacker:other,blocker:guard});
  const forecast=t.preview();
  assert.equal(forecast.killed.length,2);
  assert.equal(forecast.steps[0].killed.length,1);
  assert.equal(forecast.gain,6);
  await t.verify(forecast);
});

test('infection, toxic and life damage remain separate in each step',async()=>{
  const t=attack();
  t.send(2,2,['infect']); t.send(1,1,['double strike'],{toxic:2});
  const forecast=t.preview();
  assert.equal(forecast.damage,4);
  assert.equal(forecast.life,t.you.life-2);
  assert.equal(forecast.poison,6);
  await t.verify(forecast);
});

test('a lethal first strike cannot be rescued by normal-step lifelink',async()=>{
  const t=attack(); t.you.life=3;
  t.send(3,3,['first strike']); const a=t.send(1,1);
  t.block(a,5,4,['lifelink']);
  const forecast=t.preview();
  assert.equal(forecast.steps.length,1);
  assert.ok(forecast.lethal);
  await t.verify(forecast);
  assert.ok(t.you.lost);
});

test('the default commander threshold is per source, with explicit house-rule support',()=>{
  const t=attack(), a=t.send(2,3), b=t.send(1,2);
  a.commander=b.commander=true; t.foe.commanders=[a,b];
  t.you.commanderDamage[a.iid]=15;t.you.commanderDamage[b.iid]=3;
  let forecast=t.preview();
  assert.equal(forecast.commander,17);
  assert.equal(forecast.lethal,false);
  t.game.houseRules={sumPartnerDamage:true};
  forecast=t.preview();
  assert.equal(forecast.before.commander,18);
  assert.equal(forecast.commander,21);
  assert.ok(forecast.lethal);
  assert.equal(t.you.commanderDamage[a.iid],15);
});

test('planeswalker and battle damage are separate from damage to a player',()=>{
  const t=attack(), a=t.send(4,4,['double strike']), b=t.send(6,6,['trample']);
  const walker=t.card(t.you,0,0,[],{types:['Planeswalker']});
  walker.counters.loyalty=3;
  a.attacking=walker;
  const battle=t.card(t.foe,0,0,[],{types:['Battle']});
  battle.counters.defense=3; battle.protector=t.you;
  b.attacking=battle;
  t.send(2,3);
  const forecast=t.preview();
  assert.equal(forecast.rows[a.iid].first,4);
  assert.equal(forecast.rows[a.iid].normal,0);
  assert.equal(forecast.rows[b.iid].normal,6);
  assert.equal(forecast.damage,2);
  assert.equal(forecast.life,t.you.life-2);
  assert.equal(walker.counters.loyalty,3);
  assert.equal(battle.counters.defense,3);
});

test('a wide declaration keeps all destinations and can be previewed with hidden hands inaccessible',()=>{
  const t=attack();
  for(let i=0;i<180;i++)t.send(1,1);
  t.game.recalc();
  for (const p of t.game.players) for (const key of ['library','hand']) {
    Object.defineProperty(p,key,{get(){throw Error('preview read a hidden zone');}});
  }
  const forecast=M.forecastDefense(t.game,t.q,[]);
  assert.equal(Object.keys(forecast.rows).length,180);
  assert.equal(forecast.damage,180);
  assert.ok(forecast.lethal);
  assert.equal(JSON.stringify(forecast).includes('Lane '),false);
  assert.equal(M.forecastDefense({onlinePresentation:true,session:{preview:()=>({forecast})}},t.q,[]),forecast);
});

test('Live validates a declaration before sharing only the public damage projection',()=>{
  const t=attack(), a=t.send(6,4,['trample']), b=t.block(a,2,3);
  t.you.onlineSeat=1;
  t.foe.onlineSeat=0;
  const secret=new M.CardInst(M.DEFS['Island'],t.foe);
  secret.zone='hand';
  t.foe.hand.push(secret);
  const local=t.preview();
  const desc=M.onlineDecisionDescriptor(t.game,t.q,t.you,'block-1');
  assert.equal(desc.error,undefined);
  const attempt = (left,right) => M.onlineDecisionPreview(t.game,t.q,desc,[{left:'c:'+left,right:'c:'+right}]);
  const verdict=attempt(b.iid,a.iid);
  assert.equal(verdict.valid,true,verdict.message);
  assert.deepEqual(verdict.forecast,local);
  assert.equal(verdict.outcomes['c:'+a.iid].trampleThrough,3);
  assert.deepEqual(Array.from(verdict.outcomes['c:'+a.iid].dying),['c:'+b.iid]);
  assert.doesNotMatch(JSON.stringify(verdict),/Island|hand|library|Lane |oracle/);
  const rejected=attempt(secret.iid,a.iid);
  assert.equal(rejected.valid,false);
  assert.equal(rejected.forecast,undefined);
  // Even a real card may have changed zones since this question was asked.
  b.zoneVersion++;
  assert.equal(attempt(b.iid,a.iid).valid,false);
});

test('a missing damage model cannot veto a legal declaration or validate a partial menace block',()=>{
  const t=attack(), a=t.send(6,4,['menace']), b=t.block(a,2,3), c=t.block(a,1,4);
  t.game.recalc();
  const desc=M.onlineDecisionDescriptor(t.game,t.q,t.you,'block-2');
  const attempt = (...cards) => M.onlineDecisionPreview(t.game,t.q,desc,
    cards.map(guard=>({left:'c:'+guard.iid,right:'c:'+a.iid})));
  const trace=M.traceBlockDamage;
  try {
    M.traceBlockDamage=()=>{throw Error('optional estimate unavailable');};
    assert.equal(M.previewDefense(t.game,t.q,t.assignments),null);
    const verdict=attempt(b,c);
    assert.equal(verdict.valid,true,verdict.message);
    assert.equal(verdict.forecast,undefined);
    assert.equal(attempt(b).valid,false);
  } finally {
    M.traceBlockDamage=trace;
  }
});
