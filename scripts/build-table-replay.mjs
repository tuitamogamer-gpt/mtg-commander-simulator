// Publish only resolved, public turn summaries of seeded bot games.
// No arguments: the landing page example. --pod=1 to --pod=45: the
// four-deck groups in DAILY_DECKS. --all: rebuild the whole exhibition.
// --practice generates a separate, opt-in archive of verified bot positions.
// Append --check to compare the generated file(s) without writing.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadStartupEngine} from '../tests/helpers/load-engine.mjs';
import {assertGameStateInvariants} from '../tests/helpers/game-state-invariants.mjs';

const check=process.argv.includes('--check');
const practice=process.argv.includes('--practice');
if (process.argv.includes('--all')) {
  // Releasing each game's engine keeps the full rebuild bounded.
  const {DAILY_DECKS}=await import('../src/modules/daily-decks.js').then(()=>globalThis.MTG);
  assert.equal(DAILY_DECKS.length%4,0);
  for (let id=practice?0:1;id<=DAILY_DECKS.length/4;id++) {
    const result=spawnSync(process.execPath,[fileURLToPath(import.meta.url),...(id?['--pod='+id]:[]),...(practice?['--practice']:[]),...(check?['--check']:[])],{stdio:'inherit'});
    if (result.status!==0) throw Error('Replay '+id+' failed');
  }
  process.exit(0);
}
const {MTG:U} = loadStartupEngine();
const recorder=practice ? (await import('./replay-positions.mjs')).practiceRecorder(U) : null;
const requested=process.argv.find(arg=>arg.startsWith('--pod='));
const id=requested ? Number(requested.slice(6)) : 0;
assert.ok(!requested || (Number.isInteger(id) && id>=1 && id*4<=U.DAILY_DECKS.length),'Unknown pod');
const names = id ? U.DAILY_DECKS.slice(id*4-4,id*4).map(row=>row[0])
  : ['Draconic Destruction', 'Elven Council', 'Quick Draw', 'Squirreled Away'];
const indices = names.map(name=>U.DAILY_DECKS.findIndex(row=>row[0]===name));
const code = [1,1,id ? 91000+id : 90526,...indices].join('.');
const pod = U.decodeQuickMatch(code);
assert.ok(pod);
const game = U.newGame({
  ...pod, humanDeck:pod.deck, humanCommanders:U.defaultCommanders(U.DECKS[pod.deck], U.DEFS),
  seed:Number(pod.seed), paced:false, maxTurns:200,
});
recorder?.attach(game);
const seats = game.players.map(p=>indices[names.indexOf(p.deckName)]);
// Resolve the original owners and the printed commander slots once. In a
// later frame a commander may be controlled by an opponent or be a copy.
const owners = new Map();
for (const [owner,p] of game.players.entries()) {
  const declared=U.defaultCommanders(U.DECKS[p.deckName],U.DEFS);
  assert.equal(declared.join(' + '),U.DECK_COMPASS[p.deckName].leaders||U.DAILY_DECKS[seats[owner]][1]);
  assert.equal(declared.length,p.commanders.length,p.deckName);
  for (const card of p.commanders) {
    // Modal double-faced commanders enter the command zone front up.
    // The deck key still names both faces, e.g. Esika // The Prismatic Bridge.
    const slot=declared.findIndex(key=>key===card.name || U.DEFS[key]?.name===card.name);
    assert.ok(slot>=0,card.name+' is not a printed leader of '+p.deckName);
    owners.set(String(card.iid),[owner,slot]);
  }
}
const cards = [], variants = new Map(), frames = [];
function variant(card) {
  const row = [card.name,card.power,card.toughness,Number(card.tapped),card.keywords];
  const key = JSON.stringify(row);
  if (!variants.has(key)) {
    variants.set(key, cards.length);
    cards.push(row);
  }
  return variants.get(key);
}
let error, actor;
function record() {
  if (!game.turnNo) return;
  assertGameStateInvariants(game,'Table replay, turn '+game.turnNo);
  const state=U.tableCompassSnapshot(game,null);
  const damage=player=>Object.entries(player.commanderDamage||{}).filter(([,total])=>total>0)
    .map(([iid,total])=>{
      assert.ok(owners.has(iid),'Missing commander owner at turn '+game.turnNo);
      const [owner,slot]=owners.get(iid);
      return [owner,total,slot];
    }).sort((a,b)=>b[1]-a[1]);
  const rows=state.seats.map((s,i)=>[s.life,Number(s.out),s.poison,s.lands,s.openLands,
    s.army.map(variant),id ? damage(game.players[i]) : s.incoming.map(r=>[r.owner,r.total])]);
  frames.push({turn:game.turnNo,active:actor,rows});
}
game.onTurnCheckpoint=()=>{
  // Between turns, turnPlayer already points at the next player.
  try { if (frames.at(-1)?.turn !== game.turnNo) { record(); recorder?.record(game); } } catch (e) { error ||= e; }
  actor = game.players.indexOf(game.turnPlayer);
};
await game.start();
// A lethal effect can finish the game before the next untap checkpoint.
if (frames.at(-1)?.turn !== game.turnNo) record();
if (error) throw error;
assert.ok(game.gameOver && game.winner && game.turnNo < game.maxTurns);
assert.ok(!game.aiDecisionLog?.some(row=>row.fallback));
assert.ok(seats.every(i=>i>=0));
assert.ok(!game.log.some(row=>/AI V2 fallback/i.test(row.msg)));
assert.equal(game.pendingTriggers.length,0);
assert.ok(game.players.every(p=>p.isAI));
assert.equal(frames.length, game.turnNo);
assert.ok(frames.every((frame,i)=>frame.turn===i+1 && frame.active>=0));
// Only include local thumbnails for public creatures. The visitor does not
// need the full card image index or an external image lookup.
const art = {};
for (const [name] of cards) {
  const path = U.cardImageURL(name,'art').match(/^\.\/assets\/cards\/((?:art\/)?[a-z0-9-]+)\.webp$/);
  if (path) art[name] = path[1];
}
const replay = {...(id ? {version:2,pod:id} : {version:1}),code,seats,
  winner:game.players.indexOf(game.winner),cards,art,frames};
const decoded=U.decodeTableReplay(replay);
const text = JSON.stringify(replay)+'\n';
const directory=new URL('../assets/menu/pods/',import.meta.url);
if (id && !check) mkdirSync(directory,{recursive:true});
const file = id ? new URL(String(id).padStart(2,'0')+'.json',directory)
  : new URL('../assets/menu/harbor-replay.json',import.meta.url);
if (check || practice) assert.equal(readFileSync(file,'utf8').replaceAll('\r\n','\n'),text);
else writeFileSync(file,text);
await recorder?.finish(decoded,check);
console.log('Replay',code,'·',frames.length,'turns ·',cards.length,'creature states ·',Buffer.byteLength(text),'bytes');
