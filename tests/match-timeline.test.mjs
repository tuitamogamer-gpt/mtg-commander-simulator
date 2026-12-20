import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const U = {};
vm.runInNewContext(readFileSync(new URL('../src/modules/match-timeline.js',import.meta.url),'utf8'),{MTG:U});
function game() {
  const players = ['Alice','Bob'].map(name=>({life:40,name,
    get hand(){throw Error('private zone');}, get library(){throw Error('library');}}));
  const battlefield = [];
  return {players,battlefield,turnNo:1,turnPlayer:players[0],bf(){return battlefield;}};
}
const plain = obj=>JSON.parse(JSON.stringify(obj));
test('turn summaries use public characteristics, count land creatures in both columns and remain detached',()=>{
  const g=game();
  U.trackTableTurn(g,true);
  g.battlefield.push({ctrl:g.players[1], is:t=>['Creature','Land'].includes(t),get name(){throw Error('face-down identity');}});
  g.players[0].life=34;
  g.turnNo=2;g.turnPlayer=g.players[1];U.trackTableTurn(g,true);
  g.players[0].life=41;g.battlefield.length=0;
  const first=U.tableHistory(g);
  assert.equal(first.length,2);
  assert.equal(first[0].active,0);assert.equal(first[1].active,1);
  assert.deepEqual(plain(first[0].seats),[
    {life:34,creatures:0,lands:0,out:false},{life:40,creatures:1,lands:1,out:false}
  ]);
  assert.equal(first[1].seats[0].life,41);
  assert.equal(first[1].seats[1].lands,0);
  first[0].seats[1].life=0;
  assert.equal(U.tableHistory(g)[0].seats[1].life,40);
});
test('a Live snapshot advances only observed turns, ignores simulations and starts fresh on rollback',()=>{
  const g=game();g.onlinePresentation=true;
  g.turnNo=33;U.trackTableTurn(g);
  g.players[1].life=23;U.trackTableTurn(g);
  g.turnNo=34;g._simulation=true;U.trackTableTurn(g);
  g._simulation=false;g.turnNo=36;g.players[1].life=0;g.players[1].lost=true;
  U.trackTableTurn(g);
  assert.deepEqual(plain(U.tableHistory(g).map(p=>[p.turn,p.seats[1].life,p.seats[1].out])),[[33,23,false],[36,0,true]]);
  g.turnNo=31;
  assert.deepEqual(plain(U.tableHistory(g).map(f=>f.turn)),[31]);
  assert.equal(U.tableHistory(game()).length,1);
});
test('long sessions keep a bounded number of observations without repeating the current turn',()=>{
  const g=game();
  for(let i=1;i<=470;i++){g.turnNo=i;U.trackTableTurn(g,true);U.trackTableTurn(g);}
  const history=U.tableHistory(g);assert.equal(history.length,400);
  assert.equal(history[0].turn,71);assert.equal(history.at(-1).turn,470);
});
