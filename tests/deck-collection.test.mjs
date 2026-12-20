import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine } from './helpers/load-engine.mjs';

const MTG = loadEngine();
const catalog = Object.entries(MTG.DECKS).filter(([, deck]) => !deck.custom).map(([name, deck]) =>
  MTG.deckExplorerRecord(name, deck, MTG.DECK_META[name], MTG.defaultCommanders(deck, MTG.DEFS)));

test('card search matches one normalized name per deck across all pages and respects other filters', () => {
  const sol = MTG.browseDecks(catalog, { searchCards: true, search: 'SOL   ring', deckPage: 2 });
  assert.ok(sol.total > 24);
  assert.equal(sol.page, 2);
  assert.ok(sol.entries.every(deck => sol.cardMatches.get(deck) === 'Sol Ring'));
  const exact = MTG.browseDecks(catalog, { searchCards: true, search: 'eowyn shieldmaiden', color: 'W' });
  assert.ok(exact.matches.some(deck => deck.name === 'Riders of Rohan'));
  assert.ok(exact.matches.every(deck => deck.colors.includes('W')));
  const favorites = MTG.browseDecks(catalog, {
    searchCards: true, search: 'sol ring', favoritesOnly: true, favorites: new Set([sol.matches[0].name]),
  });
  assert.equal(favorites.total, 1);
  assert.equal(MTG.browseDecks(catalog, { searchCards: true, search: 'sol ring command tower' }).total, 0);
});

test('Surprise me exhausts its pool without repeating or ignoring filters', () => {
  const pick = MTG.createDeckPicker();
  const matches = catalog.slice(0, 5);
  const picked = [];
  for (let i = 0; i < matches.length; i++) picked.push(pick(matches, picked.at(-1), () => .5).name);
  assert.deepEqual(new Set(picked), new Set(matches.map(d => d.name)));
  assert.notEqual(pick(matches, picked.at(-1)).name, picked.at(-1));
  assert.equal(pick([], null), undefined);
  assert.equal(pick([matches[0]], matches[0].name), matches[0]);
});

test('every precon exports a complete decklist and samples a separate library without commanders', () => {
  let partners = 0;
  for (const { name, deck, commanders } of catalog) {
    const before = JSON.stringify(deck.cards);
    const { text, shuffle } = MTG.deckCollection(deck, commanders);
    const imported = MTG.parseDeckText(text);
    assert.deepEqual(Array.from(imported.commanders), Array.from(commanders), name);
    const expand = rows => Array.from(rows).flatMap(({ n, name }) => Array(n).fill(name)).sort();
    assert.deepEqual(expand(imported.cards), expand(deck.cards), name);
    const library = shuffle(() => .25);
    assert.equal(library.length, 100 - commanders.length, name);
    assert.deepEqual([...library, ...commanders].sort(), expand(deck.cards), name);
    library.splice(0, 7);
    assert.equal(shuffle(() => .25).length, 100 - commanders.length, name);
    assert.equal(JSON.stringify(deck.cards), before, name);
    if (commanders.length === 2) partners++;
  }
  assert.ok(partners > 0);
});
