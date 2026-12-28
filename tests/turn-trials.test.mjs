import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {loadStartupEngine} from './helpers/load-engine.mjs';
import {proveDeck,trialCandidates} from '../scripts/build-turn-trials.mjs';

const {MTG:U}=loadStartupEngine();
const read=file=>readFileSync(new URL('../assets/'+file,import.meta.url));
const trials=U.decodeTurnTrials(JSON.parse(read('menu/turn-trials.json')));
function group(n){
  const code=String(n).padStart(2,'0');
  const replay=U.decodeTableReplay(JSON.parse(read('menu/pods/'+code+'.json')));
  const archive=JSON.parse(gunzipSync(read('practice/'+code+'.json.gz')));
  return {replay,archive,positions:U.practicePositions(replay,archive)};
}

test('every printed deck gets its own attainable objective on the player’s next turn',()=>{
  const kinds=new Set();
  assert.equal(trials.length,U.DAILY_DECKS.length);
  assert.equal(new Set(trials.map(t=>t.deck)).size,trials.length);
  for(let n=1;n<=trials.length/4;n++){
    const {replay,archive,positions}=group(n);
    for(const row of trials.slice((n-1)*4,n*4)){
      kinds.add(row.kind);
      const pick=U.trialPosition(replay,positions,row);
      const {trial,turn,seat}=pick;
      assert.equal(trial.deck,pick.deck);
      assert.equal(trial.seat,seat);
      assert.equal(trial.turn,turn+1);
      assert.ok(replay.frames[turn].seats[seat].active);
      assert.ok(pick.steps.length<=6);
      assert.match(pick.link,/^1\.\d+\.\d+\.\d+\.(life|creatures|lands)\.(army|outgoing)$/);
      const start=U.measureTurnTrial(trial,replay.frames[turn-1].seats);
      assert.equal(start.achieved,false);
      assert.equal(start.actual,trial.from);
      const end=U.measureTurnTrial(trial,replay.frames[turn].seats);
      assert.equal(end.achieved,true);
      assert.equal(end.actual,trial.goal);
      assert.ok(trialCandidates(U,replay,archive,pick.deck)
        .some(t=>t.turn===trial.turn && t.target===trial.target && t.kind===trial.kind && t.goal===trial.goal));
    }
  }
  assert.deepEqual([...kinds].sort(),['commander','creatures','eliminate','lands','life','pressure']);
});

test('altered local goals, foreign seats and arbitrary moves cannot replace the recorded challenge',()=>{
  const {replay,positions}=group(5),row=trials[17];
  assert.equal(row.deck,'Turtle Power');
  for(const change of [{deck:'Elven Council'},{target:3},{target:-1},{turn:1},{turn:200},{kind:'refund'},
    {goal:2},{from:1},{opponent:'Elven Council'}]){
    assert.throws(()=>U.trialPosition(replay,positions,{...row,...change}));
  }
  assert.throws(()=>U.turnTrial({...replay,session:true},row.deck,row));
  assert.throws(()=>U.decodeTurnTrials(trials.slice(1)));
  for(const change of [{deck:'other'},{kind:'__proto__'},{moves:[]},{moves:[['cast','A']]},
    {target:-1},{opponent:'other'},{turn:4.5},{moves:[['attack','Card']]}]){
    assert.throws(()=>U.decodeTurnTrials(trials.map((r,i)=>i===17?{...r,...change}:r)));
  }
});

test('trial progress keeps partners separate, checks the right opponent and requires survival',()=>{
  const trial={seat:0,target:1,goal:7,kind:'commander'};
  const source={life:30,out:false};
  const victim={life:8,out:false,incoming:[{owner:0,total:4},{owner:0,total:3},{owner:2,total:10}]};
  const seats=[source,victim];
  const result=()=>U.measureTurnTrial(trial,seats);
  assert.equal(result().actual,4);
  assert.equal(result().achieved,false);
  victim.incoming[0].total=7;
  assert.equal(result().achieved,true);
  trial.kind='pressure';
  assert.equal(result().achieved,false);
  assert.equal(U.measureTurnTrial(trial,seats,0).achieved,true);
  victim.life=7;
  assert.equal(result().achieved,true);
  victim.life=24;
  victim.out=true;
  assert.equal(result().achieved,true);
  source.out=true;
  assert.equal(result().achieved,false);
});

test('replaying an achievable line with the local controller in the human seat matches the printed moves',async()=>{
  const {replay,archive}=group(2);
  const proof=await proveDeck(U,replay,archive,'Blight Curse');
  assert.deepEqual(JSON.parse(JSON.stringify(proof)),trials[4]);
  assert.deepEqual(proof.moves,[['land','Swamp'],['spell','Dusk Urchins']]);
});
