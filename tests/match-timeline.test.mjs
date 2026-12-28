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

test('practice comparisons reveal only completed turns and retain earlier eliminations',()=>{
  const g=game();
  g.players[0].isAI=false;
  const reference=[1,2,3,4].map(turn=>({turn,active:turn%2,seats:[
    {life:40-turn,creatures:0,lands:0,out:false},
    {life:turn>1?0:20,creatures:0,lands:0,out:turn>1}
  ]}));
  const pick={seat:0,turn:2,reference};
  g.turnNo=2;
  g.players[0].life=38;
  g.players[1].life=0;
  g.players[1].lost=true;
  g.onlinePresentation=true;
  U.startPracticeHistory(g,pick);
  assert.equal(U.practiceComparison(g),null);
  g.onlinePresentation=false;
  U.startPracticeHistory(g,pick);
  reference[2].seats[0].life=99;
  g.turnNo=3;
  U.trackTableTurn(g,true);
  g.players[0].life=23;
  const view=U.practiceComparison(g);
  assert.equal(view.turn,2);
  assert.equal(view.seat,0);
  assert.equal(view.frames[1].actual.seats[0].life,23);
  assert.deepEqual(plain(view.frames.map(f=>[f.actual.turn,f.complete,f.record?.turn??null])),[[2,true,2],[3,false,null]]);
  view.frames[0].record.seats[0].life=2;
  g.turnNo=4;
  U.trackTableTurn(g,true);
  g.players[0].life=24;
  assert.deepEqual(plain(U.practiceComparison(g).frames.map(f=>f.record?.seats[0].life??null)),[38,37,null]);
  g.gameOver=true;
  g.winner=g.players[0];
  assert.equal(U.practiceComparison(g).frames.at(-1).record.seats[0].life,36);
  assert.equal(U.tableStandings(g)[1].turn,2);
  assert.equal(U.tableStandings(g)[1].place,2);
  g.turnNo=5;
  assert.equal(U.practiceComparison(g).frames.at(-1).record,null);
});
