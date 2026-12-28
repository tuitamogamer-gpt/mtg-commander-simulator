// Capture bot-only checkpoints without affecting the game being recorded.
// Restore on separate tables *after* game end to avoid touching any global
// counters that could otherwise perturb the AI or timestamps in this replay.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {assertGameStateInvariants} from '../tests/helpers/game-state-invariants.mjs';

const zones=['library','hand','graveyard','exile','command','attractionDeckV87','junkyardV87','outsideGameV87'];
function orderOf(game) {
  // The ordinary save fingerprint compares sets in zones. Also check the
  // exact order of the cards, the commander identities and face-down flags.
  return JSON.stringify(game.players.map(p=>[p.deckName,p.lost,p.commanders.map(c=>[c.iid,c.name]),
    ...zones.map(zone=>(p[zone]||[]).map(c=>[c.iid,c.name,!!c.faceDown]))]));
}

// The effect clock belongs to the engine process. A second game created
// after recording starts further along that clock. Keep every pre-existing
// timestamp unchanged. New stamps must match their exact offset from the
// shared checkpoint, including ties and order relative to permanents.
export function relativeTiming(fingerprint,clock,permanents) {
  const state=JSON.parse(fingerprint);
  const normalize=(key,value)=>
    (key==='timestamp' || key==='oracleLayerTimestamp') && Number.isSafeInteger(value) && value>clock
      ? {offset:value-clock} : value;
  // The save format sorts restrictions as JSON strings. Normalize their
  // nested clocks as well, then sort again in case digit lengths changed.
  state.attackRestrictions=state.attackRestrictions.map(row=>JSON.stringify(JSON.parse(row),normalize)).sort();
  return JSON.stringify([state,permanents],normalize);
}
const battlefieldTiming=g=>g.battlefield.map(({iid,timestamp,oracleLayerTimestamp})=>({iid,timestamp,oracleLayerTimestamp}));

export function practiceRecorder(U) {
  const captured=[];
  const missing=new Map(),clocks=new Map();
  let answers=[], unsupported=false;
  // Observe only this game's real bots. AI search runs on disposable clones
  // and must never contribute a choice to the exhibition.
  function attach(table) {
    for(const player of table.players){
      const decide=player.controller.decide;
      player.controller.decide=async function(game,q){
        const random=game.rnd.state;
        const action=await decide.call(this,game,q);
        if(game!==table || !game.turnNo)return action;
        try{
          const answer=U.recordSaveDecision(q,player,action);
          // Prompts are cosmetic and often contain a card or player name.
          // The save adapter matches the shape and the legal option indices.
          delete answer.shape.prompt;
          if(game.rnd.state!==random)unsupported=true;
          answers.push([player.idx,answer]);
        }catch{
          unsupported=true;
        }
        return action;
      };
    }
  }
  const skipped=new Map();
  const omit=(turn,reason)=>{
    if(!skipped.has(reason))skipped.set(reason,[]);
    skipped.get(reason).push(turn);
  };
  function record(game) {
    if(!game.turnNo || game.gameOver)return;
    assert.ok(game.players.every(p=>p.isAI && !p.deck.custom));
    const state=U.captureGameState(game);
    clocks.set(game.turnNo,U.currentOracleTimestamp());
    const entry={turn:game.turnNo,fingerprint:U.gameStateFingerprint(game),order:orderOf(game),
      timing:battlefieldTiming(game)};
    if(!unsupported && answers.length<=8192) {
      entry.step={turn:game.turnNo,next:game.turnPlayer.idx,answers:structuredClone(answers),proof:U.practiceProof(game)};
    }
    answers=[];
    unsupported=false;
    if(!state){
      entry.reason=U.gameStateSnapshotBlockers(game).join(', ')||'unavailable';
      missing.set(entry.turn,entry);
      return;
    }
    captured.push({...entry,state:JSON.parse(JSON.stringify(state))});
  }
  async function finish(replay,check) {
    const file=new URL('../'+U.practiceArchivePath(replay),import.meta.url);
    const cards=[],byVersion=new Map(),positions=[];
    const archive={version:1,code:replay.code,cards,positions};
    for(const entry of captured){
      const {state,fingerprint,order}=entry;
      const {turnNo:turn}=state;
      if(turn>=replay.frames.length)continue;
      const seat=state.turnPlayer;
      try{
        const single={...archive,cards:state.cards,positions:[{...state,cards:state.cards.map((_,i)=>i)}]};
        const pick=U.practicePositions(replay,single).choose(turn,seat);
        const game=U.practiceTable(pick);
        assertGameStateInvariants(game,'Practice '+turn);
        if(orderOf(game)!==order)throw Error('Card or commander order differs');
        if(U.gameStateFingerprint(game)!==fingerprint)throw Error('Saved board differs');
      }catch(error){
        missing.set(turn,{...entry,reason:error.message.slice(0,160)});
        continue;
      }
      const indices=state.cards.map(card=>{
        const version=JSON.stringify(card);
        if(!byVersion.has(version)){byVersion.set(version,cards.length);cards.push(card);}
        return byVersion.get(version);
      });
      positions.push({...state,cards:indices});
    }
    assert.ok(positions.length,'No portable positions left');
    const saved=U.practicePositions(replay,archive);
    let game,pick,clock;
    for(const [turn,entry] of [...missing].sort(([a],[b])=>a-b)){
      if(turn>=replay.frames.length)continue;
      if(!entry.step){omit(turn,entry.reason);continue;}
      if(game?.turnNo!==turn-1){
        if(!saved.turns(replay.winner).includes(turn-1)){
          omit(turn,'No verified route from a previous save');
          continue;
        }
        pick=saved.choose(turn-1,replay.winner);
        game=U.practiceTable(pick);
        clock=U.currentOracleTimestamp();
      }
      try{
        // Reproduce each missing turn on an actual second board with its
        // original order of cards, triggered abilities, and random stream.
        await U.playPracticeTurns(game,{...pick,steps:[entry.step]});
        assertGameStateInvariants(game,'Practice route '+turn);
        if(orderOf(game)!==entry.order)throw Error('Card or commander order differs');
        const expected=relativeTiming(entry.fingerprint,clocks.get(pick.turn),entry.timing);
        const actual=relativeTiming(U.gameStateFingerprint(game),clock,battlefieldTiming(game));
        if(actual!==expected){
          let offset=0;
          while(actual[offset]===expected[offset])offset++;
          throw Error('Board differs at '+offset+' ('+actual.slice(Math.max(0,offset-20),offset+20)+' vs '+expected.slice(Math.max(0,offset-20),offset+20)+')');
        }
        (archive.steps ||= []).push(entry.step);
      }catch(e){
        omit(turn,entry.reason+' · '+e.message.slice(0,128));
        game=null;
      }
    }
    for(const [reason,turns] of skipped)console.log('Skipped',turns.join(','),reason);
    const index=U.practicePositions(replay,archive);
    for(let seat=0;seat<4;seat++)assert.ok(index.turns(seat).length,'No practice turns for seat '+seat);
    const text=JSON.stringify(archive);
    assert.ok(Buffer.byteLength(text)<=16*1024*1024,'Practice archive too large');
    const bytes=gzipSync(text,{level:9});
    if(check)assert.ok(gunzipSync(readFileSync(file)).toString('utf8')===text,'Stale practice archive '+file.pathname);
    else{
      mkdirSync(new URL('.',file),{recursive:true});
      writeFileSync(file,bytes);
    }
    const count=archive.steps?.length || 0;
    console.log('Practice',positions.length+count,'of',replay.frames.length-1,'·',bytes.length,'bytes', '·',count,'reconstructed');
  }
  return {record,finish,attach};
}
