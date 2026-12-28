import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {loadStartupEngine} from './helpers/load-engine.mjs';
import {assertGameStateInvariants} from './helpers/game-state-invariants.mjs';

const {MTG:U,sandbox}=loadStartupEngine();
const numbered=i=>String(i).padStart(2,'0');
const assets=new URL('../assets/',import.meta.url);
const json=value=>JSON.parse(JSON.stringify(value));
function load(id){
  const src=id?'menu/pods/'+numbered(id)+'.json':'menu/harbor-replay.json';
  const replay=U.decodeTableReplay(JSON.parse(readFileSync(new URL(src,assets),'utf8')));
  const bytes=readFileSync(new URL('practice/'+numbered(id)+'.json.gz',assets));
  const raw=gunzipSync(bytes);
  assert.ok(raw.length<=16*1024*1024);
  const data=JSON.parse(raw);
  return {replay,data,bytes,raw,picks:U.practicePositions(replay,data)};
}

test('the practice library covers the showcase and all printed decks, in their original seats',()=>{
  const size=U.DAILY_DECKS.length/4+1;
  const names=new Set();
  const files=readdirSync(new URL('practice/',assets)).filter(s=>s.endsWith('.json.gz'));
  assert.deepEqual(files.sort(),Array.from({length:size},(_,i)=>numbered(i)+'.json.gz'));
  for(let id=0;id<size;id++){
    const {replay,picks,data}=load(id);
    for(const [seat,row] of replay.frames[0].seats.entries()){
      const turns=picks.turns(seat);
      assert.deepEqual(Array.from(turns),Array.from(replay.frames.slice(0,-1).filter(f=>!f.seats[seat].out),f=>f.turn),
        'Every surviving seat is playable after every nonfinal turn in '+id);
      assert.ok(turns.every((n,i)=>n>0 && n<replay.frames.length && !replay.frames[n-1].seats[seat].out && (!i||n>turns[i-1])));
      if(id)names.add(row.name);
      const n=data.positions.filter(p=>!p.players[seat].lost).at(-1).turnNo;
      const pick=picks.choose(n,seat);
      assert.equal(pick.deck,row.name);
      assert.equal(pick.turn,n);
      assert.equal(pick.steps.length,0);
      assert.equal(pick.seed,U.decodeQuickMatch(replay.code).seed);
      const g=U.practiceTable(pick);
      assert.equal(g.rnd.state,pick.state.randomState);
      assert.equal(g.turnPlayer.idx,replay.frames[n].seats.findIndex(s=>s.active));
      assert.equal(g.players[seat].isAI,false);
      assert.equal(g.players[seat].lost,false);
      assert.equal(g.players.filter(p=>p.isAI).length,3);
      assert.deepEqual(Array.from(g.players,p=>p.deckName),Array.from(replay.frames[0].seats,s=>s.name));
      for(const p of g.players){
        assert.equal(p.life,replay.frames[n-1].seats[p.idx].life);
        assert.equal(p.poison,replay.frames[n-1].seats[p.idx].poison);
        assert.equal(p.lost,!!replay.frames[n-1].seats[p.idx].out);
        for(const zone of ['hand','library','exile','graveyard']){
          const expected=pick.state.cards.filter(r=>r.owner===p.idx && r.zone===zone).map(r=>r.iid);
          assert.deepEqual(Array.from(p[zone],c=>c.iid),Array.from(expected));
        }
      }
      assertGameStateInvariants(g,id+' '+row.name);
    }
  }
  assert.equal(names.size,U.DAILY_DECKS.length);
});

test('an eliminated seat cannot be revived or supplied a session, a malformed archive or a mismatched table',()=>{
  const {replay,data,picks}=load(5);
  assert.throws(()=>U.practiceArchivePath({...replay,session:true}));
  assert.throws(()=>U.practiceArchivePath({...replay,pod:-1}));
  assert.throws(()=>U.practicePositions(replay,{...data,code:'unknown'}));
  assert.throws(()=>U.practicePositions(replay,{...data,version:100}));
  assert.throws(()=>picks.choose(0,3));
  assert.throws(()=>picks.choose(27,3));
  assert.throws(()=>picks.choose(25,4));
  assert.throws(()=>picks.choose(25,'3'));
  assert.throws(()=>picks.choose(replay.frames.length,0));
  const bad=json(data);
  bad.positions[0].players[0].isAI=false;
  assert.throws(()=>U.practicePositions(replay,bad));
  const wrong=json(data);
  wrong.positions[0].players[2].life++;
  assert.throws(()=>U.practicePositions(replay,wrong));
  const duplicate=json(data);
  const first=duplicate.positions[0];
  first.cards[0]=first.cards[1];
  assert.throws(()=>U.practicePositions(replay,duplicate).choose(first.turnNo,0));
  const one=picks.choose(25,3),two=picks.choose(25,3);
  one.state.cards[0].name='changed';
  one.state.players[3].life=-20;
  assert.notDeepEqual(json(one),json(two));
  assert.deepEqual(json(two),json(picks.choose(25,3)));
  const game=U.practiceTable(two);
  game.onlinePresentation=true;
  assert.throws(()=>U.restorePracticePosition(game,two));
});

test('scripted effects come from recorded legal decisions on a separate board and stop on any divergence',async()=>{
  const {picks}=load(5);
  const pos=picks.choose(35,1);
  assert.equal(pos.steps.length,2);
  const g=U.practiceTable(pos),original=g.players.map(p=>p._controller);
  const originalLog=json(g.log);
  await U.playPracticeTurns(g,pos);
  assert.equal(g.turnNo,35);
  assert.equal(g.players[1].isAI,false);
  assert.equal(g.players[1].deckName,'Scions & Spellcraft');
  assert.equal(U.practiceProof(g),pos.steps.at(-1).proof);
  assert.deepEqual(json(g.log),originalLog);
  assert.ok(g.players.every((p,i)=>p._controller===original[i]));
  assertGameStateInvariants(g,'Replayed delayed triggers');
  const other=picks.choose(35,0);
  const alternate=U.practiceTable(other);
  await U.playPracticeTurns(alternate,other);
  assert.equal(U.practiceProof(alternate),U.practiceProof(g));
  assert.equal(alternate.players[0].isAI,false);
  const broken=picks.choose(35,0);
  broken.steps[0].answers[0][0]=7;
  const failed=U.practiceTable(broken);
  await assert.rejects(U.playPracticeTurns(failed,broken));
  assert.equal(failed.players[0].isAI,false);
  const canceled=U.practiceTable(pos);
  await assert.rejects(U.playPracticeTurns(canceled,pos,async()=>{throw Error('Interrupted');}),/Interrupted/);
  assert.equal(canceled.turnNo,pos.state.turnNo);
  assert.equal(canceled.players[1].isAI,false);
});

test('the optional archive works with server gzip, raw gzip, interrupted downloads and stale data',async()=>{
  const {replay,bytes,raw}=load(5);
  Object.assign(sandbox,{Blob,DecompressionStream,TextDecoder});
  const expected='./assets/practice/05.json.gz';
  for(const body of [bytes,raw]){
    sandbox.fetch=async url=>{assert.equal(url,expected);return new Response(body);};
    const index=await U.loadPracticePositions(replay);
    assert.equal(index.choose(25,3).deck,'Turtle Power');
  }
  for(const contents of [new Response(null,{status:503}),new Response(bytes.slice(0,30)),new Response('{}')]){
    sandbox.fetch=async()=>contents;
    await assert.rejects(U.loadPracticePositions(replay));
  }
});

test('only permanently expired effect records may be absent from a practice save',async()=>{
  const {picks}=load(22);
  const g=U.practiceTable(picks.choose(38,0));
  const card=g.battlefield.find(c=>c.zoneVersion>=1);
  const granted={kind:'oracleGrantedOperation',expires:'object',iid:card.iid,zoneVersion:card.zoneVersion-1};
  const original=U.practiceProof(g);
  g.untilEffects.push(granted);
  assert.equal(U.practiceProof(g),original);
  granted.zoneVersion=card.zoneVersion;
  assert.notEqual(U.practiceProof(g),original,'active grant still counts');
  granted.zoneVersion--;
  granted.apply=()=>{};
  assert.notEqual(U.practiceProof(g),original,'arbitrary recalculation must never be treated as inert');
  g.untilEffects.pop();
  const pick=picks.choose(39,0);
  const copy=U.practiceTable(pick);
  await U.playPracticeTurns(copy,pick);
  assert.equal(copy.turnNo,39);
  assertGameStateInvariants(copy,'Late permission turn');
});
