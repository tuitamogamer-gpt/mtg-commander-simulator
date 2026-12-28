// Check every direct save and every run of recorded decisions through the
// same decoder and player handoff used by the browser. This needs no AI
// search. Regenerating and comparing the games is a separate, slower check.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {loadStartupEngine} from '../tests/helpers/load-engine.mjs';
import {assertGameStateInvariants} from '../tests/helpers/game-state-invariants.mjs';

const {MTG:U}=loadStartupEngine();
let direct=0,steps=0,seats=0;
for(let id=0;id<=U.DAILY_DECKS.length/4;id++){
  const code=String(id).padStart(2,'0');
  const path=id?'pods/'+code:'harbor-replay';
  const replay=U.decodeTableReplay(JSON.parse(readFileSync(new URL('../assets/menu/'+path+'.json',import.meta.url))));
  const archive=JSON.parse(gunzipSync(readFileSync(new URL('../assets/practice/'+code+'.json.gz',import.meta.url))));
  const index=U.practicePositions(replay,archive);
  const {frames}=replay;
  for(let i=0;i<4;i++){
    const available=frames.slice(0,-1).filter(f=>!f.seats[i].out).map(f=>f.turn);
    assert.deepEqual(Array.from(index.turns(i)),Array.from(available),'Seat '+i+' of '+code);
    seats+=available.length;
  }
  const check=(game,turn,seat)=>{
    const label='Practice '+id+' after turn '+turn;
    assertGameStateInvariants(game,label);
    assert.equal(game.turnNo,turn,label);
    assert.ok(game.players.every((p,i)=>p.isAI===(i!==seat)),label);
    const board=U.tableCompassSnapshot(game,null);
    for(const [i,row] of board.seats.entries()){
      const stored=frames[turn-1].seats[i];
      for(const key of ['life','out','poison','lands','openLands','creatures','untapped','power']){
        assert.equal(row[key],stored[key],label+' '+i+' '+key);
      }
      const simple=c=>[c.name,c.power,c.toughness,!!c.tapped,...c.keywords];
      assert.equal(JSON.stringify(row.army.map(simple)),JSON.stringify(stored.army.map(simple)),label+' army');
      const total=s=>s.incoming.map(d=>[d.owner,d.total]).sort();
      assert.equal(JSON.stringify(total(row)),JSON.stringify(total(stored)),label+' damage');
    }
    assert.ok(frames[turn].seats[game.turnPlayer.idx].active,label);
  };
  for(const [i,state] of archive.positions.entries()){
    const turn=state.turnNo,end=(archive.positions[i+1]?.turnNo ?? frames.length)-1;
    const choices=frames[end-1].seats.map((s,i)=>s.out?null:i).filter(n=>n!==null);
    const seat=choices[(turn+id)%choices.length];
    const pick=index.choose(end,seat);
    const g=U.practiceTable(pick);
    check(g,turn,seat);
    direct++;
    if(end>turn){
      assert.equal(pick.steps.length,end-turn);
      await U.playPracticeTurns(g,pick);
      check(g,end,seat);
      steps+=pick.steps.length;
    }
  }
  console.log(code,archive.positions.length,'+',archive.steps?.length || 0,'checked');
}
console.log('Verified',direct+steps,'positions,',direct,'direct,',steps,'reconstructed,',seats,'playable seats.');
