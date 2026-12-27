// One full rotation covers every built-in list in a four-bot pod. Each
// worker loads a fresh engine once. The same cases run regardless of worker count.
import fs from 'node:fs';
import path from 'node:path';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { loadStartupEngine } from '../tests/helpers/load-engine.mjs';
import { assertGameStateInvariants } from '../tests/helpers/game-state-invariants.mjs';

const arg = (key, fallback) => process.argv.find(a=>a.startsWith('--'+key+'='))?.split('=').slice(1).join('=') ?? fallback;
const base = Number(arg('seed',268030));
const levels = ['normal','easy','normal','hard','normal'];
const sum = (rows,fn) => rows.reduce((n,row)=>n+fn(row),0);
const percentile = (values,q) => values.length ? values.sort((a,b)=>a-b)[Math.ceil(values.length*q)-1] : 0;

function scenario(id, deckNames, styles) {
  const size = Math.ceil(deckNames.length/4);
  const rotation = Math.floor(id/size);
  const decks = [0,1,2,3].map(k=>deckNames[(id%size + k*size + rotation*(1+7*k))%deckNames.length]);
  const aiStyles = [1,2,3].map(k=>styles[(3*id+k)%styles.length]);
  const seed = base+id;
  const difficulty = levels[id%levels.length];
  return {id,seed,difficulty,decks,aiStyles};
}

async function play(M, id, deckNames, styles) {
  const row = scenario(id, deckNames, styles);
  const {decks,aiStyles,seed,difficulty} = row;
  const times = [];
  const metrics = {decisions:0, fallbacks:0, mulligans:0, lands:0, spells:0, commanderCasts:0,
    attackers:0, blockers:0, checkpoints:0};
  row.metrics = metrics;
  const start = performance.now();
  let game;
  const stats = new Map();
  const trace = process.argv.includes('--trace') ? (...parts)=>parentPort.postMessage({trace:parts}) : null;
  const onEvent = event => {
    if (event.type==='log' && /AI V2 fallback/i.test(event.msg)) {
      metrics.fallbacks++;
      row.warning ||= event.msg;
    }
    if (event.type==='aiDecision') {
      metrics.decisions++;
      const d = event.decision;
      if (d.fallback) metrics.fallbacks++;
      if (d.chosen==='Mulligan') metrics.mulligans++;
      times.push(d.decisionTimeMs);
      if (trace && (metrics.decisions%100===0 || d.decisionTimeMs>1000)) {
        trace(id,game.turnNo,game.phase,metrics.decisions,d.chosen,d.decisionTimeMs);
      }
    }
    if (event.type==='turn') stats.get(event.p).turns++;
    if (event.type==='cardPlayed') {
      const seat = stats.get(event.player);
      if (event.kind==='land') {
        metrics.lands++;
        if (seat.turns<=3) seat.earlyLands++;
      } else if (event.kind==='spell') {
        metrics.spells++;
        if (event.card.commander) metrics.commanderCasts++;
        seat.firstSpell ??= seat.turns;
      }
    }
    if (event.type==='combat' && event.kind==='attackersDeclared') metrics.attackers+=event.count||0;
    if (event.type==='combat' && event.kind==='blockersDeclared') metrics.blockers+=event.blocks.length;
  };
  try {
    game = M.newGame({humanDeck:decks[0],aiDecks:decks.slice(1),aiStyles,
      seed,difficulty,maxTurns:200,paced:false,onEvent});
    for (const p of game.players) {
      if (!p.isAI || !p.controller) throw Error('Expected four active bots');
      stats.set(p,{deck:p.deckName,style:p.aiStyle || 'balanced',turns:0,earlyLands:0,firstSpell:null});
    }
    game.onTurnCheckpoint = () => {
      if (!metrics.checkpoints) {
        for (const p of game.players) Object.assign(stats.get(p),{
          kept:p.hand.length, lands:p.hand.filter(c=>c.is('Land')).length,
        });
      }
      metrics.checkpoints++;
      if (trace) trace(id,'turn',game.turnNo,game.battlefield.length,'permanents',metrics.decisions,'decisions');
      try { assertGameStateInvariants(game,'turn '+game.turnNo); }
      catch (e) { row.error ||= e.message; }
      parentPort.postMessage({turn:game.turnNo,id,decisions:metrics.decisions});
    };
    await game.start();
    assertGameStateInvariants(game,'final');
    row.winner = game.winner?.deckName ?? null;
    row.draw = !!game.isDraw;
    if (!game.gameOver || (!row.winner && !row.draw) || game.turnNo>=game.maxTurns ||
        game.pendingTriggers.length || metrics.fallbacks || !metrics.decisions || !metrics.checkpoints) {
      row.error ||= 'Incomplete game, turn cap, pending triggers or fallback';
    }
  } catch(e) { row.error = String(e.stack || e.message).slice(0,1300); }
  row.turns = game?.turnNo || 0;
  row.seats = [...stats.values()];
  row.ms = Math.round(performance.now()-start);
  row.decisionP95ms = percentile(times,.95);
  return row;
}

function summarize(rows) {
  const clean = rows.filter(r=>!r.error);
  const seats = clean.flatMap(row=>row.seats);
  const early = seats.filter(p=>p.turns>=3);
  const summary = {games:rows.length,finished:clean.length,failures:rows.length-clean.length,
    distinctDecks:new Set(seats.map(p=>p.deck)).size,styles:new Set(seats.map(p=>p.style)).size,
    draws:clean.filter(r=>r.draw).length,turns:sum(clean,r=>r.turns),
    fallbacks:sum(rows,r=>r.metrics?.fallbacks || 0),decisions:sum(clean,r=>r.metrics.decisions),
    spells:sum(clean,r=>r.metrics.spells),lands:sum(clean,r=>r.metrics.lands),
    commanderCasts:sum(clean,r=>r.metrics.commanderCasts),attackers:sum(clean,r=>r.metrics.attackers),
    blockers:sum(clean,r=>r.metrics.blockers),mulligans:sum(clean,r=>r.metrics.mulligans),
    keptCards:sum(seats,p=>p.kept),shortHands:seats.filter(p=>p.kept<5).length,
    zeroLandHands:seats.filter(p=>!p.lands).length,playedThreeTurns:early.length,
    threeLandsByTurnThree:early.filter(p=>p.earlyLands>=3).length,
    spellByTurnThree:early.filter(p=>p.firstSpell!==null && p.firstSpell<=3).length};
  return summary;
}

if (!isMainThread) {
  const M=loadStartupEngine().MTG;
  const decks=Object.keys(M.DECKS).filter(name=>!M.DECKS[name].custom).sort();
  const styles = ['balanced', ...M.AI_SKILL_FORMAT.bases.filter(key => key !== 'balanced')];
  parentPort.on('message',async id=>parentPort.postMessage({result:await play(M,id,decks,styles)}));
  parentPort.postMessage({ready:true, decks, styles});
} else {
  const workers = Number(arg('workers',3));
  const rounds = Number(arg('rounds',1));
  const timeout = Number(arg('timeout',600));
  const out = path.resolve(arg('out','output/ai-decision-league'));
  if (![workers,rounds,base,timeout].every(Number.isSafeInteger) || workers<1 || workers>12 || rounds<1 || base<0 ||
      timeout<1 || timeout>86400) throw Error('Invalid league configuration');
  fs.mkdirSync(out,{recursive:true});
  const rows=[];
  let queue;
  // Only opt in to resume an interrupted rotation on the same engine.
  // A failed game is always replayed, never counted as a pass.
  function pending(decks, styles) {
    const total = Math.ceil(decks.length/4)*rounds;
    const only = arg('only','');
    const ids = only ? [...new Set(only.split(',').map(Number))] : Array.from({length:total},(_,i)=>i);
    if (ids.some(id=>!Number.isSafeInteger(id) || id<0 || id>=total)) throw Error('Invalid game ID');
    if (!process.argv.includes('--resume')) return ids;
    return ids.filter(id=>{
      const file = path.join(out,'game-'+id+'.json');
      if (!fs.existsSync(file)) return true;
      const row = JSON.parse(fs.readFileSync(file,'utf8'));
      if (row.error || !row.metrics?.checkpoints) return true;
      const expected = scenario(id,decks,styles);
      if (Object.keys(expected).some(key=>JSON.stringify(row[key])!==JSON.stringify(expected[key]))) return true;
      rows.push(row);
      return false;
    });
  }
  const save = row => {
    rows.push(row);
    fs.writeFileSync(path.join(out,'game-'+row.id+'.json'),JSON.stringify(row,null,2)+'\n');
    console.log(row.id,'seed',row.seed,row.difficulty,row.turns,'turns',row.metrics?.decisions,'decisions',row.error || 'ok');
  };
  function startWorker() {
    return new Promise((resolve,reject)=>{
      const worker=new Worker(new URL(import.meta.url),{argv:process.argv.slice(2)});
      let timer,current,lastTurn=0,decisions=0,stopping=false;
      const next = () => {
        if (!queue.length) { stopping=true; worker.terminate().then(resolve,reject); return; }
        current=queue.shift();
        lastTurn=0;
        decisions=0;
        timer=setTimeout(async ()=>{
          const id = current;
          stopping=true;
          await worker.terminate();
          save({id,seed:base+id,error:'Exceeded '+timeout+' seconds',turns:lastTurn,metrics:{decisions}});
          resolve(queue.length ? startWorker() : undefined);
        },timeout*1000);
        worker.postMessage(current);
      };
      worker.on('error',reject);
      worker.on('message',message=>{
        if (stopping) return;
        if (message.trace) {
          console.log(...message.trace);
        } else if (message.ready) {
          queue ||= pending(message.decks,message.styles);
          next();
        } else if (message.result) {
          clearTimeout(timer);
          save(message.result);
          next();
        } else {
          lastTurn=message.turn;
          decisions=message.decisions;
        }
      });
    });
  }
  await Promise.all(Array.from({length:workers},startWorker));
  rows.sort((a,b)=>a.id-b.id);
  const summary=summarize(rows);
  fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify({summary,rows},null,2)+'\n');
  console.log(summary);
  if (summary.failures) process.exitCode=1;
}
