import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine } from './helpers/load-engine.mjs';

const M = loadEngine();
function setup({life=7, library=10, ashiok=false}={}) {
  const game=new M.Game({seed:31,paced:false});
  const prompt=[];
  let amount=0;
  const player=game.addPlayer('Player',{}, {decide:async (g,q)=>{
    if(q.type==='chooseX'){prompt.push(q);return amount;}
    if(q.type==='chooseOption')return 'counters';
    if(q.type==='priority')return {kind:'pass'};
    throw Error(q.type);
  }},false);
  game.addPlayer('Rival',{},null,true);
  game.turnPlayer=player;game.turnNo=2;game.phase='main1';game.step='main';
  player.life=life;player.pool.B=12;
  function put(name,zone='battlefield'){
    const card=new M.CardInst(M.DEFS[name],player);
    card.zone=zone;card.sick=false;
    if(zone==='battlefield'){
      if(card.is('Planeswalker'))card.counters.loyalty=5;
      game.battlefield.push(card);
    }else player[zone].push(card);
    return card;
  }
  for(let i=0;i<library;i++)put('Swamp','library');
  const first=put('Krumar Initiate'),second=put('Krumar Initiate');
  const walker=ashiok&&put('Ashiok, Wicked Manipulator');
  game.recalc();
  async function activate(card,n) {
    amount=n;
    const offer=game.activatableList(player).find(row=>row.card===card);
    assert.ok(offer);
    const result=await game.activateAbility(player,offer);
    assert.equal(offer.ability.cost.life,undefined,'the printed ability never stores a payment');
    if(result)await game.resolveTop();
    return result;
  }
  return {game,player,first,second,walker,activate,prompt,put};
}

test('two copies can announce different values and pay exactly X life and X plus B mana',async()=>{
  const {player,first,second,activate,prompt}=setup();
  assert.ok(await activate(first,3));
  assert.deepEqual([first.tapped,player.life,player.pool.B,first.counters['+1/+1']],[true,4,8,3]);
  assert.ok(await activate(second,2));
  assert.deepEqual([second.tapped,player.life,player.pool.B,second.counters['+1/+1']],[true,2,5,2]);
  assert.deepEqual(prompt.map(q=>q.max),[7,4]);
});

test('prohibited life payment keeps X=0 available without showing unaffordable amounts',async()=>{
  const {game,player,first,activate,prompt}=setup();
  game.untilEffects.push({kind:'noLifeLossV80',player,expires:'eot'});
  assert.ok(await activate(first,0));
  assert.equal(prompt[0].max,0);
  assert.deepEqual([first.tapped,player.life,player.pool.B],[true,7,11]);
});

test('Ashiok replaces legal payments only, even with a much larger library',async()=>{
  const {game,player,first,activate,prompt}=setup({life:2,ashiok:true});
  assert.equal(game.canPayLife(player,3),false);
  assert.equal(game.maxLifePaymentV92(player),2);
  assert.equal(await game.payLifeV92(player,3),null);
  assert.equal(M.oracleManaLifePaymentAllowedV92(game,player,[],{reservedLife:3}),false);
  assert.equal(await activate(first,3),false);
  assert.equal(prompt[0].max,2);
  assert.deepEqual([player.life,player.pool.B,first.tapped,player.exile.length,game.stack.length],[2,12,false,0,0]);
  const top=player.library.at(-1);
  assert.ok(await activate(first,2));
  assert.deepEqual([player.life,player.pool.B,first.tapped,first.counters['+1/+1'],player.exile.length],[2,9,true,2,2]);
  assert.ok(player.exile.includes(top));
});

test('Ashiok cannot split a single payment and additional costs respect earlier payments',async()=>{
  const {game,player,first,activate}=setup({life:4,library:2,ashiok:true});
  assert.equal(M.oracleManaLifePaymentAllowedV92(game,player,[],{reservedLifeEventsV92:[3,2]}),false);
  assert.equal(M.oracleManaLifePaymentAllowedV92(game,player,[],{reservedLifeEventsV92:[2,3]}),true);
  assert.ok(await activate(first,3));
  assert.deepEqual([player.life,player.library.length,player.exile.length],[1,2,0]);
});
