// One attainable objective for each printed deck. Run a real turn on a
// fresh practice board and keep just its public plays for the optional hint.
// --check repeats all turns. --pod=N checks one group without rewriting it.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {loadStartupEngine} from '../tests/helpers/load-engine.mjs';
import {assertGameStateInvariants} from '../tests/helpers/game-state-invariants.mjs';

export function trialCandidates(U,replay,archive,name) {
  const {frames}=replay;
  const seat=frames[0].seats.findIndex(s=>s.name===name);
  const direct=new Set(archive.positions.map(s=>s.turnNo));
  const choices=[];
  for(let i=1;i<frames.length;i++) {
    const before=frames[i-1].seats,after=frames[i].seats,me=before[seat];
    if(!after[seat].active || after[seat].out || me.out || me.lands<2)continue;
    let rewind=0;
    while(i-rewind>0 && !direct.has(i-rewind))rewind++;
    // Pick short routes over long ones. Avoid a long wait and unusually
    // crowded boards for what should be a small, playable exercise.
    if(rewind>6 || rewind===i)continue;
    const crowd=before.reduce((sum,row)=>sum+row.creatures,0);
    const cost=(rewind ? 1+rewind*.7 : 0)+Math.max(0,crowd-15)*.18+Math.max(0,me.lands-8)*.5;
    const add=(kind,score,target=seat)=>{
      const trial=U.turnTrial(replay,name,{kind,target,turn:i+1});
      choices.push({trial,score:score-cost});
    };
    const growth=after[seat].creatures-me.creatures;
    if(growth>0)add('creatures',growth===1 ? 2 : 6+Math.min(growth,6)*.9);
    const ramp=after[seat].lands-me.lands;
    if(ramp>0)add('lands',ramp===1 ? -3 : 7+ramp);
    const life=after[seat].life-me.life;
    if(life>0)add('life',5+Math.min(8,life)*.9);
    for(let j=0;j<before.length;j++){
      if(j===seat || before[j].out)continue;
      if(after[j].out){add('eliminate',12,j);continue;}
      const loss=before[j].life-after[j].life;
      if(loss>0)add('pressure',2.5+Math.min(15,loss)*.58,j);
      const high=row=>Math.max(0,...row.incoming.filter(d=>d.owner===seat).map(d=>d.total));
      const hit=high(after[j])-high(before[j]);
      if(hit>0)add('commander',6+Math.min(hit,10)*.55,j);
    }
  }
  return choices.sort((a,b)=>b.score-a.score).map(row=>row.trial);
}

async function tryTurn(U,replay,positions,trial) {
  const pick=positions.choose(trial.turn-1,trial.seat);
  const game=U.practiceTable(pick);
  if(pick.steps.length)await U.playPracticeTurns(game,pick);
  const player=game.players[trial.seat];
  assert.equal(game.turnPlayer,player);
  assert.equal(player.isAI,false);
  assert.equal(U.turnTrialProgress(game,trial).actual,trial.from);
  // Use the same seat, cards, legal actions and opponents as the player.
  // Leave the human seat flag intact and answer with the local controller.
  const style=pick.state.players[trial.seat].aiStyle;
  player.controller=new U.AIController(player,{difficulty:pick.difficulty,style});
  const moves=[];
  game.onEvent=e=>{
    if(e.player!==player)return;
    if(e.type==='cardPlayed')moves.push([e.kind,e.name || e.card.name]);
    if(e.type==='combat' && e.kind==='attackersDeclared'){
      for(const {card,target} of e.attacks) moves.push(['attack',card.name,target.deckName||target.name]);
    }
  };
  const emit=game.emit;
  game.emit=async function(event,data,...other){
    if(event==='abilityActivated' && data.player===player && !data.isMana && data.card)
      moves.push(['activate',data.card.name]);
    return emit.call(this,event,data,...other);
  };
  await game.runTurn();
  assert.equal(game.turnNo,trial.turn);
  assertGameStateInvariants(game,'Turn trial '+trial.deck);
  assert.ok(!game.aiDecisionLog?.some(r=>r.fallback) && !game.log.some(row=>/AI V2 fallback/i.test(row.msg)));
  const end=U.tableCompassSnapshot(game,null).seats;
  const actual=U.turnTrialProgress(game,trial);
  return {end,actual,moves,winner:game.players.indexOf(game.winner)};
}

export async function proveDeck(U,replay,archive,deck) {
  const positions=U.practicePositions(replay,archive);
  const turns=new Map();
  for(const trial of trialCandidates(U,replay,archive,deck)){
    const {turn,kind,target,goal}=trial;
    if(!turns.has(turn))turns.set(turn,await tryTurn(U,replay,positions,trial));
    const {moves,end,winner}=turns.get(turn);
    const result=U.measureTurnTrial(trial,end,winner);
    // The listed goal itself must have been reached. An alternative win
    // condition is fine in play, but should not certify a different goal.
    if(!result.achieved || !moves.length || (kind==='pressure' ? result.actual>goal : result.actual<goal))continue;
    if(kind!=='eliminate' && result.eliminated)continue;
    return {deck,turn,kind,target,from:trial.from,goal,opponent:trial.opponent,moves};
  }
  throw Error('No playable one-turn objective for '+deck);
}

async function build(){
  const {MTG:U}=loadStartupEngine();
  const arg=process.argv.find(s=>s.startsWith('--pod='));
  const pod=arg ? Number(arg.slice(6)):null;
  const count=U.DAILY_DECKS.length/4;
  assert.ok(!arg || (Number.isInteger(pod) && pod>0 && pod<=count));
  const url=new URL('../assets/menu/turn-trials.json',import.meta.url);
  const check=process.argv.includes('--check') || !!arg;
  const existing=check ? JSON.parse(readFileSync(url)) : null;
  const data=[];
  for(let n=1;n<=count;n++){
    if(pod && n!==pod)continue;
    const num=String(n).padStart(2,'0');
    const replay=U.decodeTableReplay(JSON.parse(readFileSync(new URL('../assets/menu/pods/'+num+'.json',import.meta.url))));
    const archive=JSON.parse(gunzipSync(readFileSync(new URL('../assets/practice/'+num+'.json.gz',import.meta.url))));
    for(let i=(n-1)*4;i<n*4;i++){
      const entry=await proveDeck(U,replay,archive,U.DAILY_DECKS[i][0]);
      if(check)assert.deepEqual(JSON.parse(JSON.stringify(entry)),existing[i]);
      data.push(entry);
      console.log(i+1,entry.deck,'T'+entry.turn,entry.kind,entry.from,'to',entry.goal,entry.moves.length,'moves');
    }
  }
  if(!pod){
    assert.equal(data.length,U.DAILY_DECKS.length);
    if(check)assert.equal(existing.length,data.length);
    else writeFileSync(url,JSON.stringify(data)+'\n');
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await build();
