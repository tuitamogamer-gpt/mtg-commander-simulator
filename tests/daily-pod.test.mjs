import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import '../src/data.js';
import '../src/modules/player-tools.js';
import '../src/modules/daily-decks.js';
import '../src/modules/daily-pod.js';

const U = globalThis.MTG;
test('the rotation covers every precon, each with three distinct opponents and valid art', () => {
  const names = new Set(U.RAW_DATA.decks.map(deck => deck.name));
  const seen = new Set();
  for (const [name, commander, art] of U.DAILY_DECKS) {
    assert.ok(names.has(name));
    assert.ok(commander);
    assert.ok(existsSync(new URL('../' + art, import.meta.url)), art);
  }
  for (let i = 0; i < names.size; i++) {
    const date = new Date(Date.UTC(2026,11,20+i)).toISOString().slice(0,10);
    const pod = U.dailyPod(date);
    assert.deepEqual(U.dailyPod(date), pod);
    assert.equal(new Set([pod.deck, ...pod.aiDecks]).size, 4);
    assert.equal(new Set(pod.aiStyles).size, 3);
    assert.ok(pod.aiDecks.every(name => names.has(name)));
    seen.add(pod.deck);
  }
  assert.deepEqual(seen, names);
  for (const bad of [null, '2026-13-01','2026-02-29','bad date']) assert.throws(() => U.dailyPod(bad));
});

test('a daily result survives a resume and records only the fastest victory', () => {
  let history = {};
  U.readPreference = () => structuredClone(history);
  U.writePreference = (_, next) => { history = structuredClone(next); };
  const day = '2026-12-20';
  const round = U.dailyPod(day);
  U.recordDailyResult({...round, aiDecks: []}, true, 1);
  U.recordDailyResult({...round, difficulty: 'easy'}, true, 1);
  U.recordDailyResult({...round, seed: '42'}, true, 1);
  assert.deepEqual(history, {});
  U.recordDailyResult(round, false, 12);
  assert.equal(history[day].won, false);
  U.recordDailyResult(structuredClone(round), true, 28);
  U.recordDailyResult(round, false, 14);
  U.recordDailyResult(round, true, 30);
  assert.deepEqual(history[day], { won:true, turns:28 });
  U.recordDailyResult(round, true, 18);
  assert.deepEqual(history[day], { won:true, turns:18 });
});
