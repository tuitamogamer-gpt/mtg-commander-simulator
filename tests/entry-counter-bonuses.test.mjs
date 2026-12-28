import test from 'node:test';
import assert from 'node:assert/strict';
import {loadEngine} from './helpers/load-engine.mjs';

const M=loadEngine();

function table(){
  const g=new M.Game({seed:9183,paced:false}),events=[];
  const seat={decide:async (_g,q)=>{
    if(q.type==='chooseTargets')return q.candidates.filter(c=>c.is('Planeswalker'));
    if(q.type==='priority')return {kind:'pass'};
    if(q.type==='orderTriggers')return q.triggers;
    return q.options?.[0]?.key;
  }};
  const p=g.addPlayer('Pilot',{},seat,false);
  g.addPlayer('Rival',{},seat,false);
  g.turnPlayer=p;g.turnNo=4;g.phase='main1';g.step='main';
  g.priorityRound=async()=>{};
  const entry=g.emitBattlefieldEntry;
  g.emitBattlefieldEntry=async function(name,data,...args){
    if(name==='countersPlaced')events.push({name:data.card.name,kind:data.kind,before:data.before,after:data.after,n:data.n});
    return entry.call(this,name,data,...args);
  };
  function put(name){
    const c=new M.CardInst(typeof name==='string'?M.DEFS[name]:name,p);
    c.zone='hand';p.hand.push(c);return c;
  }
  async function enter(name,options={}){
    const card=put(name);await g.putPermanentOntoBattlefield(card,p,options);return card;
  }
  return {g,p,events,put,enter};
}

for(const doubled of [false,true]){
  test('Semester’s End combines printed loyalty and the additional counter'+(doubled?' before Doubling Season':''),async()=>{
    const {g,p,events,put,enter}=table();
    if(doubled)await enter('Doubling Season');
    const pw=await enter('Garruk Wildspeaker'),factor=doubled?2:1;
    assert.equal(pw.counters.loyalty,3*factor);
    const spell=put("Semester's End");
    p.pool.W=4;
    assert.ok(await g.castSpell(p,spell,{from:'hand'}));await g.resolveTop();
    assert.equal(pw.zone,'exile');
    await g.emit('endStep',{player:p});await g.flushTriggers();await g.resolveTop();
    assert.equal(pw.zone,'battlefield');assert.equal(pw.counters.loyalty,4*factor);
    assert.deepEqual(events,[3,4].map(n=>({name:pw.name,kind:'loyalty',before:0,after:n*factor,n:n*factor})));
    await g.move(pw,'exile');await g.putPermanentOntoBattlefield(pw,p);
    assert.equal(pw.counters.loyalty,3*factor,'bonus belongs to one entry');
  });
}

test('Battle defense and artifact charge counters are placed once per kind',async()=>{
  const {events,enter}=table();
  await enter('Doubling Season');
  const battle=await enter({name:'Fortification',types:['Battle'],cost:'{3}',super:[],subtypes:[],defense:4},
    {additionalCounters:{defense:2}});
  assert.equal(battle.counters.defense,12);
  const artifact=await enter({name:'Capacitor',types:['Artifact'],cost:'{3}',super:[],subtypes:[],etbCounters:{kind:'charge',n:2}},
    {additionalCounters:{charge:1}});
  assert.equal(artifact.counters.charge,6);
  assert.deepEqual(events,[
    {name:battle.name,kind:'defense',before:0,after:12,n:12},
    {name:artifact.name,kind:'charge',before:0,after:6,n:6},
  ]);
});

test('entry replacement previews cannot remove Kaito from combat before his initial loyalty is placed',async()=>{
  const {g,p,put}=table();
  const rival=g.players[1],card=put('Kaito, Bane of Nightmares');
  g.phase='combat';g.step='blockers';
  g.combat={attackers:[],defenders:new Map(),blockersDeclared:true};
  const seen=[];
  const emit=g.emitBattlefieldEntry;
  g.emitBattlefieldEntry=async function(kind,data,...args){
    if(data.card===card && kind==='countersPlaced'){
      seen.push([card.is('Creature'),card.attacking===rival,g.combat.attackers.includes(card)]);
    }
    return emit.call(this,kind,data,...args);
  };
  await g.move(card,'battlefield',{ctrl:p,tapped:true,attacking:rival});
  assert.equal(card.counters.loyalty,4);
  assert.deepEqual(seen,[[true,true,true]]);
  assert.ok(card.attacking===rival && g.combat.defenders.get(card)?.target===rival);
  card.counters.loyalty=0;
  g.recalc();
  assert.equal(card.is('Creature'),false);
  assert.equal(card.attacking,null);
  assert.ok(!g.combat.attackers.includes(card));
  assert.ok(!g.combat.defenders.has(card));
});
