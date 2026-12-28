import test from 'node:test';
import assert from 'node:assert/strict';
import {loadEngine} from './helpers/load-engine.mjs';

const M = loadEngine();
function fixture() {
  const game = new M.Game({seed:11133,paced:false});
  const player = game.addPlayer('Payer',{name:'Payer'},null,true);
  game.addPlayer('Opponent',{name:'Opponent'},null,true);
  game.turnPlayer=player;
  game.turnNo=61;
  game.phase='main1';
  const put = (name,def=M.DEFS[name])=>{
    const card = new M.CardInst(def,player);
    card.ctrl=player; card.zone='battlefield'; card.sick=false;
    game.battlefield.push(card);
    return card;
  };
  const float = (color,n,properties={})=>{
    const source=put(color==='W'?'Plains':'Forest');
    source.tapped=true;
    player.pool[color]+=n;
    if (properties.coloredOnly) player.coloredOnlyPool[color]+=n;
    const entry={source,color,n,...properties};
    player.poolMeta.push(entry);
    return entry;
  };
  return {game,player,put,float};
}

test('the Invent Superiority pod can spend thirteen land receipts without searching converter permutations',async()=>{
  const {game,player,put,float}=fixture();
  for (const color of 'WWWWWWWWGGGGC') float(color,1);
  const filter=put('Sungrass Prairie');
  game.recalc();
  let scans=0;
  const sources=game.manaSources;
  game.manaSources=function(...args){scans++;return sources.apply(this,args);};
  const action={card:filter,isAbility:true};
  const cost=M.parseCost('{5}{W}{G}');
  const answer=game.manaSolve(player,cost,action);
  assert.ok(answer && !answer.plan.length);
  assert.equal(scans,0,'a fully funded fixed payment needs no new mana sources');
  assert.deepEqual({...answer.usedPool},{W:5,U:0,B:0,R:0,G:1,C:1});
  assert.ok(player.poolMeta.every(r=>r.n===1),'a feasibility probe cannot spend anything');
  assert.ok(await game.payMana(player,cost,action));
  assert.equal(filter.tapped,false);
  assert.equal(player.poolMeta.reduce((n,e)=>n+e.n,0),6);
  assert.equal(player.pool.W,3);
  assert.equal(player.pool.G,3);
  assert.equal(player.pool.C,0);
});

test('fixed payments honor receipt restrictions, including source identity and valid costs reserved outside mana',()=>{
  const {game,player,float}=fixture();
  const legal=float('W',2);
  const restricted=float('W',2,{restrict:(_game,action,source)=>action?.allowed===source});
  game.recalc();
  const cost=M.parseCost('{3}{W}');
  assert.equal(game.canPayMana(player,cost,{allowed:legal.source}),false);
  assert.equal(game.canPayMana(player,cost,{allowed:restricted.source}),true);
  assert.equal(game.canPayMana(player,cost,{allowed:restricted.source,isAbility:true}),false);
  assert.equal(game.canPayMana(player,cost,{allowed:restricted.source},{reservedMill:1}),false);
  assert.equal(game.canPayMana(player,cost,{allowed:restricted.source},
    {reservedCounters:[{card:legal.source,n:1,kind:'charge'}]}),false);
  assert.equal(player.pool.W,4);
  assert.equal(restricted.n,2);
});

test('attempts to seed a filter leave sibling receipts intact and a successful plan spends the right source',async()=>{
  const {game,player,put,float}=fixture();
  // Only the second receipt can pay the filter. The first must pay generic.
  const direct=float('G',2,{restrict:(_g,a)=>!a?.isAbility});
  const fuel=float('G',1,{restrictAbilities:true,restrict:(_g,a)=>!!a?.isAbility});
  const filter=put('Azorius Signet');
  game.recalc();
  const payment={card:new M.CardInst(M.DEFS['Birds of Paradise'],player)};
  const cost=M.parseCost('{2}{W}{U}');
  for (let attempt=0;attempt<3;attempt++) {
    const solution=game.manaSolve(player,cost,payment);
    assert.ok(solution);
    assert.equal(solution.plan.length,1);
    assert.equal(solution.plan[0].src.card,filter);
    assert.equal(solution.plan[0].consumePayment.length,1);
    assert.equal(solution.plan[0].consumePayment[0].source,fuel.source);
    assert.equal(direct.n,2);
    assert.equal(fuel.n,1);
    assert.equal(player.pool.G,3);
  }
  assert.ok(await game.payMana(player,cost,payment));
  assert.equal(filter.tapped,true);
  assert.equal(player.poolMeta.length,0);
  assert.equal(player.pool.G,0);
});

test('a generic-first retry can save a colored-only unit for a hybrid symbol',async()=>{
  const {game,player,float}=fixture();
  const flexible=float('W',1);
  const colored=float('U',1,{coloredOnly:true});
  game.recalc();
  const cost=M.parseCost('{1}{W/U}');
  assert.equal(game.canPayMana(player,M.parseCost('{2}'),{}),false);
  assert.equal(game.canPayMana(player,cost,{}),true);
  assert.equal(flexible.n,1); assert.equal(colored.n,1);
  assert.ok(await game.payMana(player,cost,{}));
  assert.equal(player.poolMeta.length,0);
  assert.equal(player.coloredOnlyPool.U,0);
});

test('repeated hybrid charges share the remaining pool only after reserving fixed pips',async()=>{
  const {game,player,float}=fixture();
  float('W',80);float('U',80);float('G',80);
  game.recalc();
  const cost=M.parseCost('{W/U}'.repeat(158)+'{W}{U}');
  const plan=game.manaSolve(player,cost,{});
  assert.deepEqual({...plan.usedPool},{W:80,U:80,G:0,B:0,R:0,C:0});
  assert.equal(game.canPayMana(player,M.parseCost('{W/U}'.repeat(159)+'{W}{U}'),{}),false);
  assert.equal(game.canPayMana(player,cost,{}, {hybridChoices:Array(80).fill('U')}),false);
  assert.equal(player.pool.W,80);
  assert.ok(await game.payMana(player,cost,{}));
  assert.equal(player.pool.G,80);assert.equal(player.pool.W+player.pool.U,0);
});

test('a hybrid shortfall in the pool still allows sources and mixed hybrid backtracking',()=>{
  const {game,player,put}=fixture();
  Object.assign(player.pool,{W:1,U:1});
  game.recalc();
  assert.ok(game.canPayMana(player,M.parseCost('{W/U}{W/B}'),{}));
  assert.ok(!game.canPayMana(player,M.parseCost('{W/U}{W}{U}'),{}));
  put('Island');game.recalc();
  assert.ok(game.canPayMana(player,M.parseCost('{W/U}{W}{U}'),{}));
});
