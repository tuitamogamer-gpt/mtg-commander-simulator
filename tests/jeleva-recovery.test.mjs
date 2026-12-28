import test from 'node:test';
import assert from 'node:assert/strict';
import {M,setup,card,play,event,settle} from './helpers/c21-fixtures.mjs';

const name="Jeleva, Nephalia's Scourge";
const copy=value=>JSON.parse(JSON.stringify(value));

async function fixture(){
  const f=setup();
  const unrelated=card(f,'Lightning Bolt','exile',f.a);
  const bolt=card(f,'Lightning Bolt','library',f.b);
  const source=await play(f,name);
  const state=copy(M.captureGameState(f.game));
  assert.ok(state);
  const link=state.linkedExiles.find(r=>r.sourceIid===source.iid);
  assert.equal(link.cards.length,4*f.game.players.length);
  assert.ok(link.cards.some(c=>c.iid===bolt.iid));
  assert.ok(link.cards.every(c=>c.iid!==unrelated.iid));
  const restored=setup();
  M.restoreGameState(restored.game,state);
  const {game}=restored;
  const jeleva=game.byIid(source.iid);
  const chosen=[];
  restored.decide=(_,q)=>{
    if(q.type==='chooseTargets')return [restored.b];
    if(q.type==='chooseCards'){
      chosen.push(...q.from.map(c=>c.iid));
      return q.from.slice(0,1);
    }
  };
  return {restored,game,jeleva,spell:game.byIid(bolt.iid),chosen,other:game.byIid(unrelated.iid),
    attack:{card:jeleva,player:restored.a,target:restored.b}};
}

test('Jeleva offers exactly the linked instant after saving and loading a Solo game',async()=>{
  const {restored,spell,other,attack,chosen}=await fixture();
  await event(restored,'attacks',attack);
  assert.deepEqual(chosen,[spell.iid]);
  assert.equal(spell.zone,'graveyard');
  assert.equal(restored.b.life,37);
  assert.equal(other.zone,'exile');
});

test('returning the same physical card to exile does not reconnect it to Jeleva',async()=>{
  const {restored,game,spell,attack,chosen}=await fixture();
  await game.move(spell,'hand');
  await game.move(spell,'exile');
  await event(restored,'attacks',attack);
  assert.deepEqual(chosen,[]);
  assert.equal(spell.zone,'exile');
  assert.ok(M.captureGameState(game).linkedExiles.every(row=>row.cards.every(c=>c.iid!==spell.iid)));
});

test('a trigger on the stack uses the earlier source even after the commander changes zones',async()=>{
  const {game,jeleva,spell,attack,chosen}=await fixture();
  await game.emit('attacks',attack);
  await game.flushTriggers();
  assert.ok(game.stack.length);
  await game.move(jeleva,'graveyard');
  await settle(game);
  assert.deepEqual(chosen,[spell.iid]);
  assert.equal(spell.zone,'graveyard');
});

test('a newly returned Jeleva cannot use cards linked to the former one',async()=>{
  const {restored,game,jeleva,spell,attack,chosen}=await fixture();
  await game.move(jeleva,'graveyard');
  await game.putPermanentOntoBattlefield(jeleva,restored.a);
  await settle(game);
  await event(restored,'attacks',attack);
  assert.deepEqual(chosen,[]);
  assert.equal(spell.zone,'exile');
});
