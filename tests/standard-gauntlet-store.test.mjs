import test from 'node:test';
import assert from 'node:assert/strict';
import {loadEngine} from './helpers/load-engine.mjs';

const U = loadEngine();
await U.ensureFullCatalog();
U.installStandardCards();
const {StandardGauntletStore:store, StandardGauntlet:G, StandardMatch:M, StandardDecks:D} = U;

// Serialize on write and parse on read so two tabs never share a live run.
function memory(t) {
  const values = new Map();
  const device = {blocked:false};
  t.mock.method(U,'readPreference',(key,fallback) => values.has(key) ? JSON.parse(values.get(key)) : fallback);
  t.mock.method(U,'writePreference',(key,value) => {
    if (device.blocked) return false;
    values.set(key,JSON.stringify(value));
    return true;
  });
  return device;
}
const create = (bestOf = 1, human = D.presets[0]) => G.create({human,bestOf,difficulty:'hard'},U.mulberry32(42));
function game(owner,winner) {
  const m = G.match(store.read(owner).run);
  m.owner = owner;
  if (m.phase === 'sideboard') M.board(m,m.decks[0]);
  M.begin(m);
  assert.ok(M.finish(m,winner,11));
  return m;
}

test('guest and signed-in profiles keep separate registrations, checkpoints and results', t => {
  memory(t);
  store.enter('guest',create(3));
  store.enter('alice',create(1,D.presets[1]));
  const loss = game('guest',1);
  assert.throws(() => store.record({...loss,owner:'alice'}),/another tab/);
  store.record(loss);
  for (let i = 0; i < 2; i++) store.record(game('alice',1));
  const guest = store.read('guest'), alice = store.read('alice');
  assert.equal(guest.run.checkpoint.phase,'sideboard');
  assert.equal(guest.run.checkpoint.scores[1],1);
  assert.equal(guest.history.length,0);
  assert.equal(alice.run.phase,'lost');
  assert.equal(alice.history[0].name,D.presets[1].name);
  assert.equal(store.read('bob').run,null);
  assert.equal(store.read('bob').history.length,0);
});

test('a blocked write leaves the previous run intact and retry archives exactly once', t => {
  const device = memory(t);
  const run = create();
  device.blocked = true;
  assert.throws(() => store.enter('guest',run),/storage/);
  assert.equal(store.read('guest').run,null);
  device.blocked = false;
  store.enter('guest',run);
  const previous = store.record(game('guest',1));
  const final = game('guest',1);
  device.blocked = true;
  assert.throws(() => store.record(final),/storage/);
  assert.throws(() => store.abandon('guest',previous),/storage/);
  assert.equal(store.current('guest',previous).history.length,0);
  device.blocked = false;
  assert.equal(store.record(final).phase,'lost');
  assert.throws(() => store.record(final),/another tab/);
  assert.equal(store.read('guest').history.length,1);
});

test('a stale tab cannot replay a game, abandon a newer checkpoint or overwrite a replacement run', t => {
  memory(t);
  const run = create(3);
  store.enter('guest',run);
  const stale = game('guest',0);
  const checkpoint = store.record(game('guest',1));
  assert.throws(() => store.current('guest',run),/another tab/);
  assert.throws(() => store.abandon('guest',run),/another tab/);
  assert.throws(() => store.enter('guest',create()),/another tab/);
  assert.throws(() => store.record(stale),/another tab/);
  assert.equal(store.current('guest',checkpoint).run.checkpoint.scores[1],1);
  const next = game('guest',1);
  store.abandon('guest',checkpoint);
  assert.equal(store.read('guest').run,null);
  assert.throws(() => store.record(next),/another tab/);
  const replacement = create(3);
  store.enter('guest',replacement);
  assert.throws(() => store.record(stale),/another tab/);
  assert.throws(() => store.abandon('guest',run),/another tab/);
  assert.equal(store.current('guest',replacement).history.length,0);
});

test('the most recent 20 finished runs survive abandoning an unfinished run', t => {
  memory(t);
  for (let i = 0; i < 21; i++) {
    store.enter('guest',create(1,D.presets[i]));
    const winsCup = i === 20;
    for (let j = 0; j < (winsCup ? 5 : 2); j++) store.record(game('guest',winsCup ? 0 : 1));
  }
  const {run,history} = store.read('guest');
  assert.equal(run.phase,'won');
  assert.equal(history.length,20);
  assert.deepEqual(history[0],{name:run.human.name,wins:5,losses:0,bestOf:1,difficulty:'hard',finishedAt:run.finishedAt});
  assert.equal(history.at(-1).name,D.presets[1].name);
  store.enter('guest',create());
  const active = store.record(game('guest',null));
  store.abandon('guest',active);
  assert.equal(store.read('guest').run,null);
  assert.deepEqual(store.read('guest').history,history);
});
