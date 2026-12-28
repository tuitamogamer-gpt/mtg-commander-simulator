import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const U={};
for (const module of ['match-timeline','table-compass','table-replay']) {
  vm.runInNewContext(readFileSync(new URL('../src/modules/'+module+'.js',import.meta.url),'utf8'),{MTG:U});
}
function session(online=false) {
  const privateData=()=>{ throw new Error('private data read'); };
  const players=['Mine','Friend','Third'].map((name,i)=>({
    name,commanders:[{name:'Captain '+i,iid:20+i,zone:'command'}],life:40,poison:0,commanderDamage:{},
    get library(){return privateData();},get hand(){return privateData();},get deck(){return privateData();},
  }));
  const board=[];
  const game={players,turnNo:1,turnPlayer:players[0],onlinePresentation:online,bf:()=>board,get log(){return privateData();}};
  const creature=(owner,name,extras={})=>({name,ctrl:players[owner],is:t=>t==='Creature',
    power:3,toughness:4,kw:k=>k==='trample',iid:232,zoneVersion:5,...extras});
  const observe=(n,owner)=>{game.turnNo=n;game.turnPlayer=players[owner];U.trackTableTurn(game,!online);};
  return {players,board,game,creature,observe,privateData};
}

test('the replay uses the previous player at a turn boundary and never follows a card through zones',()=>{
  const {players,board,game,creature,observe,privateData}=session();
  const card=creature(1,'Raider');
  const hidden=creature(1,'temporary',{faceDown:true});
  Object.defineProperty(hidden,'name',{get:privateData});
  Object.defineProperty(players[2].commanders[0],'name',{get:privateData});
  players[2].commanders[0].zone='library';
  observe(1,0);
  assert.equal(U.sessionReplay(game,players[0]),null);
  board.push(card,hidden);
  players[0].commanderDamage[21]=4;
  players[0].life=36;
  observe(2,1);
  card.power=10;card.tapped=true;card.name='Changed';board.pop();
  players[0].life=27;players[0].poison=3;
  players[0].commanderDamage[21]=13;
  observe(3,1); // extra turn
  board.length=0;
  const replay=U.sessionReplay(game,players[0]);
  const [one,two,three]=replay.frames;
  assert.ok(one.seats[0].active && two.seats[1].active && three.seats[1].active);
  assert.equal(one.seats[0].name,'You');
  assert.equal(one.seats[2].commanders[0],'Commander');
  assert.equal(one.seats[1].army[0].name,'Raider');
  assert.equal(one.seats[1].army[1].name,'Face-down creature');
  assert.equal(one.seats[1].power,6);
  assert.equal(one.seats[0].incoming[0].total,4);
  assert.equal(two.seats[0].incoming[0].total,13);
  assert.equal(two.seats[0].change,-9);
  assert.equal(two.seats[1].power,0);
  assert.equal(two.seats[0].poison,3);
  assert.equal(three.seats[1].creatures,0);
  assert.doesNotMatch(JSON.stringify(replay),/"(?:iid|version|hand|library|deck|log)":/);
  one.seats[1].army[0].keywords.push('fiction');
  one.seats[0].incoming[0].parts[0].amount=999;
  const next=U.sessionReplay(game,players[1]);
  assert.equal(next.frames[0].seats[1].name,'You');
  assert.equal(next.frames[0].seats[1].army[0].keywords.join(','),'trample');
  assert.equal(next.frames[0].seats[0].incoming[0].parts[0].amount,4);
  assert.equal(next.frames.at(-1).seats[1].creatures,0);
  assert.equal(U.tableHistory(game)[1].seats[0].life,27);
});

test('a projected Live game records only observed turns and resets on rollback',()=>{
  const {players,game,observe}=session(true);
  observe(11,0);players[1].life=33;observe(11,0);
  game._simulation=true;observe(12,1);
  game._simulation=false;players[1].life=8;observe(15,2);
  const replay=U.sessionReplay(game,players[1]);
  assert.equal(replay.frames.map(f=>f.turn).join(','),'11,15');
  assert.equal(replay.frames[0].seats[1].life,33);
  assert.equal(replay.frames[1].seats[1].change,null);
  assert.equal(replay.moments[0][1],'First observation');
  observe(9,0);
  assert.equal(U.hasBoardReplay(game),false);
  assert.equal(U.sessionReplay(game,players[1]),null);
});

test('detailed frames are bounded on a large board while numeric history survives',()=>{
  const {players,board,game,creature,observe}=session();
  observe(1,0);
  for(let i=0;i<128;i++)board.push(creature(1,'Token'));
  for(let i=2;i<=42;i++)observe(i,i%3);
  const detailed=U.sessionReplay(game,players[0]).frames;
  assert.equal(U.tableHistory(game).length,42);
  assert.equal(detailed.at(-1).turn,42);
  assert.equal(detailed[0].turn,10);
  assert.equal(detailed.length,33);
  assert.equal(detailed[0].seats[1].creatures,128);
});

test('a standard game can be watched after completion without commander rows',()=>{
  const {players,game,observe}=session();
  players.pop(); game.format='standard';players.forEach(p=>p.life=20);
  observe(1,1);observe(2,0);players[1].life=0;players[1].lost=true;
  game.winner=players[0];game.gameOver=true;
  U.trackTableTurn(game);
  assert.ok(U.hasBoardReplay(game));
  const replay=U.sessionReplay(game,players[0]);
  assert.ok(replay.finished);
  assert.equal(replay.winner,0);
  assert.equal(replay.frames.length,2);
  assert.ok(replay.frames.every(f=>f.standard && f.seats.every(s=>!s.incoming.length && !s.commanders.length)));
  assert.equal(replay.frames.at(-1).seats[1].change,-20);
});

test('victory is authoritative regardless of life, and simultaneous exits do not invent places',()=>{
  const {game,players,observe}=session();
  observe(1,0);
  players[0].life=1;players[1].life=75;players[2].life=35;
  game.winner=players[0];game.gameOver=true;
  let rows=U.tableStandings(game);
  assert.equal(rows[0].player,game.winner);
  assert.equal(rows[0].place,1);
  assert.equal(rows[1].place,null);
  game.turnNo=2;players[1].lost=players[2].lost=true;
  rows=U.tableStandings(game);
  assert.equal(rows[1].turn,2);
  assert.equal(rows[2].turn,2);
  assert.ok(rows.slice(1).every(r=>r.place===null));
});

test('departures are ordered by observed turn, including commander losses at positive life',()=>{
  const {game,players,observe}=session();
  observe(1,0);observe(2,1);
  players[2].life=54;players[2].lost=true;
  observe(3,0);
  players[1].life=0;players[1].lost=true;
  game.gameOver=true;game.winner=players[0];
  const rows=U.tableStandings(game);
  assert.equal(rows.map(r=>r.player.name).join(','),'Mine,Friend,Third');
  assert.equal(rows.map(r=>r.place).join(','),'1,2,3');
  assert.equal(rows.map(r=>r.turn).join(','),',3,2');
});

test('key turns select net public changes and avoid duplicate or unobserved turns',()=>{
  const {game,players,board,observe,creature}=session(true);
  observe(12,0);
  players[1].life=2;observe(21,1); // unobserved interval
  players[0].life=31;observe(22,1);
  board.push(creature(1,'Token'),creature(1,'Token'));observe(23,2);
  players[2].lost=true;observe(24,0);
  const series=U.sessionReplay(game,players[0]);
  const moments=U.replayMoments(series);
  assert.equal(moments.map(m=>series.frames[m.index].turn).join(','),'22,23,24');
  assert.equal(moments.map(m=>m.label).join(','),'−9 life,+2 creatures,Eliminated');
  assert.equal(moments.map(m=>m.seat).join(','),'0,1,2');
});
