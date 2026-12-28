import test from 'node:test';
import assert from 'node:assert/strict';
import {loadEngine} from './helpers/load-engine.mjs';

const U = loadEngine();
await U.ensureFullCatalog();
U.installStandardCards();
const {StandardGauntlet:G, StandardDecks:D, StandardMatch:M} = U;
const human = D.presets[0];
const create = (bestOf = 1) => G.create({human,bestOf,difficulty:'hard'},U.mulberry32(333));
const copy = data => JSON.parse(JSON.stringify(data));
function reload(run) {
  const loaded = G.restore(copy(run));
  assert.deepEqual(copy(loaded),copy(run));
  return loaded;
}
function finish(run,winner,turns = 11) {
  const m = G.match(run);
  if (m.phase === 'sideboard') M.board(m,m.decks[0]);
  M.begin(m);
  assert.ok(M.finish(m,winner,turns));
  assert.ok(G.record(run,m));
  assert.equal(G.record(run,m),false);
  return m;
}

test('each preset can face five different strategies with stable lists, toss and opening deal', () => {
  for (const deck of D.presets) {
    const run = G.create({human:deck},U.mulberry32(14));
    assert.equal(run.opponents.length,5);
    assert.equal(new Set(run.opponents.map(d => d.standardArchetype)).size,5);
    assert.ok(run.opponents.every(d => d.id !== deck.id && d.opening && D.validate(d).ok));
    assert.equal(run.human.opening,deck.opening);
    assert.equal(run.human.illustration,deck.illustration);
    assert.notEqual(run.human.cards[0],deck.cards[0]);
  }
  const run = create();
  const raw = copy(run);
  delete raw.checkpoint;
  const other = G.restore(raw);
  const duel = G.match(run), again = G.match(other);
  assert.equal(duel.chooser,again.chooser);
  assert.equal(duel.id,again.id);
  assert.equal(duel.difficulty,'hard');
  assert.equal(G.gameSeed(run),G.gameSeed(other));
  assert.ok(Number.isSafeInteger(G.gameSeed(run)) && G.gameSeed(run) > 0);
  assert.deepEqual(run.opponents,create().opponents);
  assert.throws(() => G.create({human,presets:D.presets.slice(0,4)}),/five/);
  assert.throws(() => G.create({human:{...human,cards:[]}}),/60/);
});

test('changing the registered deck in preview preserves every eligible rival and round', () => {
  const original = create();
  const ids = r => r.opponents.map(d=>d.id);
  const keepRivals = original.opponents;
  const before = ids(original);
  for (const deck of D.presets) {
    const next = G.create({human:deck,keepRivals},U.mulberry32(120));
    assert.equal(new Set(next.opponents.map(d=>d.standardArchetype)).size,5);
    next.opponents.forEach((d,i)=>{
      assert.notEqual(d.id,deck.id);
      if (deck.id !== before[i]) assert.equal(d.id,before[i]);
    });
    assert.ok(G.restore(copy(next)));
  }
  assert.deepEqual(ids(original),before);
});

test('losing retries the same rival, a fifth win takes the cup, and old callbacks cannot change it', () => {
  let run = create();
  const first = finish(run,1);
  run = reload(run);
  const retry = G.match(run);
  assert.equal(retry.round,1);
  assert.equal(first.original[1].id,retry.original[1].id);
  assert.notEqual(first.id,retry.id);
  assert.equal(G.record(run,first),false);
  for (let i = 0; i < 5; i++) {
    assert.equal(G.match(run).original[1].id,run.opponents[i].id);
    finish(run,0);
    run = reload(run);
  }
  assert.equal(run.phase,'won');
  assert.equal(run.wins,5);
  assert.equal(run.losses,1);
  assert.ok(run.finishedAt >= run.startedAt);
  assert.throws(() => G.match(run),/over/);
  assert.equal(G.record(run,first),false);
});

test('an unfinished Standard game deals the same opening after reload, even after sideboarding', async () => {
  const run = create(3);
  async function opening(data) {
    const duel = G.match(data);
    if (duel.phase === 'sideboard') M.board(duel,D.sideboard(duel.original[0],duel.original[1]));
    const game = U.newGame({format:'standard',standardDecks:duel.decks,startingPlayerIndex:M.begin(duel),
      seed:G.gameSeed(data),difficulty:duel.difficulty,aiStyles:['balanced'],paced:false});
    for (const player of game.players) player.controller = {decide:async () => false};
    game.runGame = async () => {};
    await game.start();
    return game.players.map(p => p.hand.map(c => c.name));
  }
  const first = await opening(run);
  assert.ok(first.every(cards => cards.length === 7));
  assert.deepEqual(first,await opening(reload(run)));
  finish(run,1);
  const second = await opening(run);
  assert.notDeepEqual(first,second);
  assert.deepEqual(second,await opening(reload(run)));
});

test('two match losses end a run even at the last rival and drawn matches cost no retries', () => {
  const run = create();
  const seeds = new Set();
  for (const winner of [1,0,0,0,0,...Array(32).fill(null),1]) {
    seeds.add(G.gameSeed(run));
    finish(run,winner);
  }
  assert.equal(seeds.size,38);
  assert.equal(run.phase,'lost');
  assert.equal(run.losses,2);
  assert.equal(run.draws,32);
  assert.equal(run.results.length,16);
  assert.equal(run.results.at(-1).round,5);
  assert.equal(run.results[0].result,'loss');
  reload(run);
});

test('Bo3 stores only the last sideboard, rejects stale results, and resets both lists after the match', () => {
  const source = {...copy(human),id:'custom-1',name:'My burn list'};
  let run = G.create({human:source,bestOf:3});
  source.cards.pop();
  const m = G.match(run);
  m.owner = 'private';
  const seed = G.gameSeed(run);
  M.begin(m);
  assert.equal(G.record(run,m),false);
  M.finish(m,1,0);
  assert.ok(G.record(run,m));
  assert.equal(run.checkpoint.owner,undefined);
  assert.equal(run.losses,0);
  run = reload(run);
  assert.notEqual(seed,G.gameSeed(run));
  const next = G.match(run);
  assert.equal(next.id,m.id);
  assert.equal(next.chooser,0);
  const swapped = copy(next.decks[0]);
  swapped.cards[0].n--;
  swapped.sideboard[0].n--;
  swapped.cards.push({name:swapped.sideboard[0].name,n:1});
  swapped.sideboard.push({name:swapped.cards[0].name,n:1});
  M.board(next,swapped);
  M.begin(next,false);
  assert.equal(run.checkpoint.phase,'sideboard');
  assert.equal(run.checkpoint.games.length,1);
  M.finish(next,null,22);
  assert.ok(G.record(run,next));
  assert.equal(G.record(run,m),false);
  run = reload(run);
  const resume = G.match(run);
  assert.equal(resume.chooser,0);
  assert.equal(resume.first,1);
  assert.equal(D.exportText(resume.decks[0]),D.exportText(swapped));
  finish(run,0);
  finish(run,0);
  run = reload(run);
  assert.equal(run.wins,1);
  assert.equal(run.checkpoint,null);
  const result = run.results[0];
  assert.deepEqual([result.wins,result.losses,result.draws,result.turns],[2,1,1,44]);
  assert.equal(D.exportText(G.match(run).decks[0]),D.exportText(human));
});

test('restore rejects invalid, stale and inconsistent lists, sideboards and scores', () => {
  const run = create(3);
  finish(run,1);
  finish(run,1);
  finish(run,0);
  reload(run);
  for (const mutate of [
    d => d.version++,
    d => d.human.cards[0].name = 'Invalid card',
    d => delete d.human.sideboard,
    d => d.opponents[1] = d.opponents[0],
    d => d.opponents[1].cards[0].n++,
    d => d.opponents[3].id = 'retired',
    d => d.results[0].round++,
    d => d.results[0].losses--,
    d => d.results[0].id = 'other',
    d => d.losses++,
    d => d.phase = 'won',
    d => d.checkpoint.id = 'stale',
    d => d.checkpoint.phase = 'playing',
    d => d.checkpoint.decks[0].id = 'another deck',
    d => d.checkpoint.decks[0].cards[0].n--,
    d => d.checkpoint.games[0].winner = null,
    d => d.checkpoint.scores[0]++,
    d => d.checkpoint.chooser = 0,
  ]) {
    const data = copy(run);
    mutate(data);
    assert.equal(G.restore(data),null,String(mutate));
  }
  for (const invalid of [undefined,null,[],false,{},'bad']) assert.equal(G.restore(invalid),null);
});
