import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEngine } from './helpers/load-engine.mjs';

const M = loadEngine();
const records = Object.entries(M.DECKS).filter(([, deck]) => !deck.custom).map(([name, deck]) =>
  M.deckExplorerRecord(name, deck, M.DECK_META[name], M.defaultCommanders(deck, M.DEFS)));

test('pairwise comparison preserves all 100 cards in each deck and its spotlight curve', () => {
  let partners = 0;
  for (const [i, a] of records.entries()) {
    const b = records[(i + 1) % records.length];
    const before = JSON.stringify([a.deck.cards, b.deck.cards]);
    const {shared, only, sides} = M.compareDecks(a, b);
    for (const [index, record] of [a, b].entries()) {
      const rows = [...shared, ...only[index]];
      const counts = new Map(rows.map(row => [row.name, row.counts[index]]));
      assert.equal(counts.size, rows.length);
      assert.equal(rows.reduce((sum, row) => sum + row.counts[index], 0), 100);
      assert.ok(only[index].every(row => row.counts[1 - index] === 0));
      assert.ok(shared.every(row => row.counts.every(n => n > 0)));
      const names = rows.flatMap(row => Array(row.counts[index]).fill(row.name)).sort();
      const expected = Array.from(record.deck.cards).flatMap(row => Array(row.n).fill(row.name)).sort();
      assert.deepEqual(names, expected, record.name);
      const side = sides[index];
      assert.deepEqual(side.curve, M.deckManaCurve(record.deck));
      assert.equal(side.library, 100 - record.commanders.length);
      assert.ok(side.opening >= 0 && side.opening <= 1);
      for (const [type, n] of side.types) assert.equal(n, names.filter(name => M.DEFS[name].types.includes(type)).length);
      if (record.commanders.length === 2) partners++;
    }
    assert.equal(JSON.stringify([a.deck.cards, b.deck.cards]), before);
  }
  assert.ok(partners > 0);
});

test('shared means a shared name even when copies differ, and one card can have multiple types', () => {
  const deck = cards => ({commanders: [], deck: {cards: cards.map(([name, n]) => ({name, n}))}});
  const a = deck([['Forest', 4], ['Forest', 2], ['Sol Ring', 1]]);
  const b = deck([['Forest', 1], ['Darksteel Citadel', 6]]);
  const {shared, sides} = M.compareDecks(a, b);
  assert.equal(shared.length, 1);
  assert.equal(shared[0].name, 'Forest');
  assert.deepEqual(Array.from(shared[0].counts), [6, 1]);
  assert.equal(sides[1].types.get('Artifact'), 6);
  assert.equal(sides[1].types.get('Land'), 7);
  assert.equal(sides[1].curve.spells, 0);
  assert.equal(sides[1].opening, 0);
});

test('opening odds count physical cards after removing commander copies, without replacement', () => {
  // Eight cards left in the library. With two lands, both are present iff
  // the one undrawn card is one of the six spells.
  const deck = {cards: [{name: 'Forest', n: 3}, {name: 'Sol Ring', n: 7}]};
  const a = {deck, commanders: ['Forest', 'Sol Ring']};
  const b = {deck, commanders: ['Sol Ring', 'Sol Ring']};
  const {sides} = M.compareDecks(a, b);
  assert.equal(sides[0].library, 8);
  assert.equal(sides[0].opening, 6 / 8);
  assert.equal(sides[1].opening, 1);
});
