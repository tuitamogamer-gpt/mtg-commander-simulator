import assert from 'node:assert/strict';
import test from 'node:test';
import {loadEngine} from './helpers/load-engine.mjs';

const M = loadEngine();
await M.ensureFullCatalog();
M.installStandardCards();
const H = M.StandardHands;
const deck = {
  name: 'Practice',
  cards:[{name:'Plains',n:24},{name:'Hare Apparent',n:36}],
  sideboard:[{name:'Forest',n:15}],
};
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, actual + ' != ' + expected);

test('practice is a fresh sample of the current main deck, without sideboard or edits', () => {
  for (const d of M.StandardDecks.presets) {
    const before = JSON.stringify(d);
    const trial = H.create(d, () => .6);
    trial.act('draw-first');
    trial.act('keep');
    for (let i = 0; i < 6; i++) trial.act('draw');
    const {hand,draws,nextTurn} = trial.view();
    assert.equal(nextTurn,null);
    assert.equal(hand.length,7);
    assert.equal(draws.length,5);
    const pool = new Map(d.cards.map(c => [c.name,c.n]));
    for (const name of [...hand,...draws]) {
      assert.ok(pool.get(name) > 0, name);
      pool.set(name,pool.get(name) - 1);
    }
    assert.equal(JSON.stringify(d),before);
    trial.act('reset');
    assert.equal(trial.view().draws.length,0);
    assert.equal(trial.view().kept,false);
    assert.equal(trial.view().play,false);
  }
  assert.throws(() => H.create({cards:[{name:'Plains',n:59}]}),/60 main/);
  assert.throws(() => H.create({cards:[{name:'Plains',n:10001}]}),/10,000/);
  assert.equal(H.view(),null);
});

test('land forecasts use only observed cards, model the skipped draw and preserve past outcomes', () => {
  let calls = 0;
  // Keep two lands, miss on turns 2 and 3, hit on turns 4 and 5.
  const trial = H.create(deck, () => (++calls <= 2 || calls > 9) ? 0 : .999);
  const {unseen,remaining,targets} = trial.view();
  assert.equal(unseen,53);
  assert.equal(remaining,22);
  near(targets[0].odds, 1 - 31/53 * 30/52);
  trial.act('draw-first');
  near(trial.view().targets[0].odds, 1 - 31/53 * 30/52 * 29/51);
  trial.act('play');
  trial.act('draw');
  assert.equal(calls,7);
  trial.act('keep');
  trial.act('draw-first');
  trial.act('mulligan');
  assert.equal(trial.view().nextTurn,2);
  trial.act('draw');
  near(trial.view().targets[0].odds,22/52);
  for (let i = 0; i < 4; i++) trial.act('draw');
  assert.equal(calls,11);
  assert.equal(trial.view().targets[0].odds,0);
  assert.equal(trial.view().targets[0].resolved,true);
  assert.equal(trial.view().remaining,20);
});

test('London mulligans count duplicate copies by index and exclude bottomed lands from unseen draws', () => {
  let i = 0;
  const trial = H.create(deck, () => (i++ % 7 < 2) ? 0 : .999);
  trial.act('mulligan');
  trial.act('bottom:0');
  trial.act('mulligan');
  trial.act('bottom:9');
  trial.act('bottom:1');
  trial.act('keep');
  assert.equal(trial.view().kept,false);
  assert.equal(trial.view().targets[0].odds,null);
  trial.act('bottom:0');
  trial.act('bottom:6');
  assert.equal(trial.view().targets[0].odds,0);
  trial.act('bottom:0');
  trial.act('bottom:5');
  near(trial.view().targets[0].odds,22/53 * 21/52);
  trial.act('keep');
  trial.act('bottom:1');
  const s = trial.view();
  assert.equal(s.kept,true);
  assert.equal(s.mulligans,2);
  assert.equal(s.hand.length,5);
  assert.equal(s.hand.filter(n => n === 'Plains').length,1);
  assert.equal(s.remaining,22);
  assert.equal(s.unseen,53);
  assert.deepEqual([...s.bottom],[1,5]);
  trial.act('reset');
  assert.equal(trial.view().mulligans,0);
  assert.equal(trial.view().hand.length,7);
});

test('practice follows a sideboard edit without applying it to the match', () => {
  const trialList = structuredClone(deck);
  // Move a Forest into the main list without taking a card out. Legal
  // sideboarding may leave more than sixty cards in the main deck.
  trialList.sideboard[0].n--;
  trialList.cards.push({name:'Forest',n:1});
  const before = structuredClone(trialList);
  const trial = H.create(trialList, () => .999);
  const s = trial.view();
  assert.equal(s.seven[0],'Forest');
  assert.equal(s.unseen,54);
  assert.equal(s.remaining,24);
  trial.act('draw-first');
  // Exactly two or three of our next three draws must be lands.
  near(trial.view().targets[0].odds, (24*23*22 + 3*24*23*30) / (54*53*52));
  assert.deepEqual(trialList,before);
});

test('mulligan stops at zero and handles all-land or landless lists', () => {
  const trial = H.create({cards:[{name:'Island',n:60}]});
  assert.ok(trial.view().targets.every(x => x.odds === 1));
  for (let i = 0; i < 8; i++) trial.act('mulligan');
  assert.equal(trial.view().mulligans,7);
  for (let i = 0; i < 7; i++) trial.act('bottom:' + i);
  assert.ok(trial.view().targets.every(x => x.odds === 0));
  trial.act('draw-first');
  trial.act('keep');
  assert.equal(trial.view().hand.length,0);
  assert.ok(trial.view().targets.every(x => x.odds === 1));
  const noLands = H.create({cards:[{name:'Hare Apparent',n:60}]});
  assert.ok(noLands.view().targets.every(x => x.odds === 0));
});
