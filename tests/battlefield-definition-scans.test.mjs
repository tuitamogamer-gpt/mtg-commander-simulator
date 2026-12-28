import assert from 'node:assert/strict';
import test from 'node:test';
import {loadStartupEngine} from './helpers/load-engine.mjs';

const {MTG:M} = loadStartupEngine();
function table() {
  const game = M.newGame({humanDeck:'Quick Draw',aiDecks:['Temur Roar'],seed:9331,paced:false});
  const player = game.players[0];
  if (!player.library.length) game.buildDeck(player);
  const a=player.library.pop(), b=player.library.pop();
  a.zone=b.zone='battlefield';
  game.battlefield.push(a,b);
  const ids=(...keys)=>Array.from(game.bfWithDef(...keys),c=>c.iid);
  return {game,a,b,player,ids};
}
test('stable printed definitions are read once across keys, refreshed immediately on a write',()=>{
  const {game,a,b,ids}=table();
  a.def={...a.def,firstEffect:true,secondEffect:true};
  b.def={...b.def,thirdEffect:true};
  let reads=0;
  const descriptor=Object.getOwnPropertyDescriptor(a,'def');
  Object.defineProperty(a,'def',{...descriptor,get(){reads++;return descriptor.get.call(this);}});
  assert.deepEqual(ids('firstEffect'),[a.iid]);
  assert.deepEqual(ids('absent'),[]);
  assert.deepEqual(ids('firstEffect','secondEffect','thirdEffect'),[a.iid,b.iid]);
  assert.equal(reads,1);
  const original=a.def;
  a.def={...original,firstEffect:false,thirdEffect:true};
  assert.deepEqual(ids('firstEffect'),[]);
  assert.deepEqual(ids('thirdEffect'),[a.iid,b.iid]);
  assert.equal(reads,3);
  a.def=original;
  assert.deepEqual(ids('thirdEffect'),[b.iid]);
  const empty=game.bfWithDef('none');
  empty.push(a);
  assert.deepEqual(ids('none'),[]);
  game.bfWithDef('thirdEffect').pop();
  assert.deepEqual(ids('thirdEffect'),[b.iid]);
});

test('phasing, simultaneous entry snapshots and moves do not reuse stale sources',async()=>{
  const {game,a,b,ids}=table();
  a.def={...a.def,printedKey:true};
  b.def={...b.def,printedKey:true};
  assert.deepEqual(ids('printedKey'),[a.iid,b.iid]);
  b.phasedOut=true;
  assert.deepEqual(ids('printedKey'),[a.iid]);
  b.phasedOut=false;
  assert.deepEqual(ids('printedKey'),[a.iid,b.iid]);
  game._entryReplacementPhase=true;
  game._battlefieldEntryReplacementSnapshot=[b];
  assert.deepEqual(ids('printedKey'),[b.iid]);
  game._entryReplacementPhase=false;
  assert.deepEqual(ids('printedKey'),[a.iid,b.iid]);
  await game.move(a,'graveyard');
  assert.deepEqual(ids('printedKey'),[b.iid]);
});

test('ad hoc tokens and replacement cards without the invalidating setter read their current definition',()=>{
  const {game,player,ids}=table();
  const token=new M.CardInst({...M.DEFS.Forest,tokenKey:true},player);
  token.zone='battlefield';token.isToken=true;
  game.battlefield.push(token);
  assert.deepEqual(ids('tokenKey'),[token.iid]);
  token.def={...token.def,replacedKey:true};
  assert.deepEqual(ids('replacedKey'),[token.iid]);
  const replacement = new M.CardInst({...M.DEFS.Island,newSourceKey:true},player);
  replacement.zone='battlefield';
  game.battlefield[0]=replacement;
  assert.deepEqual(ids('newSourceKey'),[replacement.iid]);
});
