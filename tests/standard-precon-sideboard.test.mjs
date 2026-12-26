import assert from 'node:assert/strict';
import test from 'node:test';
import {loadEngine} from './helpers/load-engine.mjs';

const M = loadEngine();
await M.ensureFullCatalog();
M.installStandardCards();
const {presets, sideboard} = M.StandardDecks;
const precon = id => presets.find(deck => deck.id === 'standard-' + id);
const copies = (deck, name) => deck.cards.find(row => row.name === name)?.n || 0;

test('precons keep their mana acceleration and engine cards in all six matchups', () => {
  const core = new Set([
    'Llanowar Elves', "Ixalli's Lorekeeper", "Dragonlord's Servant", 'Heaped Harvest',
    'Slickshot Show-Off', 'Stormcatch Mentor', 'Hinterland Sanctifier', "Ajani's Pridemate",
    'Unstoppable Slasher', 'Unholy Annex // Ritual Chamber', 'Eddymurk Crab',
    'Novice Inspector', 'Zoraline, Cosmos Caller', 'Hare Apparent', 'Ethereal Armor',
    'Traveling Chocobo', 'Disturbing Mirth', 'Corrupted Conviction', 'Spyglass Siren',
    'Pond Prophet', 'Dour Port-Mage', 'Enduring Tenacity', 'Starscape Cleric',
    'Rite of the Moth', 'Zombify', 'Overlord of the Mistmoors', 'Giada, Font of Hope',
  ]);
  for (const deck of presets) {
    for (const standardArchetype of ['aggro', 'tempo', 'midrange', 'ramp', 'combo', 'control']) {
      const post = sideboard(deck, {standardArchetype});
      for (const {name, n} of deck.cards) {
        if (name === deck.cover || core.has(name) ||
            (deck.id === 'standard-orzhov-reanimator' && name === 'Bitter Triumph')) {
          assert.equal(copies(post, name), n, [deck.name, standardArchetype, name].join(' / '));
        }
      }
    }
  }
});

test('control trades creature sweepers for counters in the mirror and keeps them against aggro', () => {
  const azorius = precon('azorius-control');
  const fast = sideboard(azorius, {standardArchetype: 'aggro', colors: ['R']});
  const mirror = sideboard(azorius, {standardArchetype: 'control', colors: ['W','U']});
  assert.equal(copies(fast, 'Day of Judgment'), copies(azorius, 'Day of Judgment'));
  assert.ok(copies(fast, 'Beza, the Bounding Spring') > 0);
  assert.ok(copies(mirror, 'Day of Judgment') + copies(mirror, 'Split Up') <= 1);
  assert.ok(copies(mirror, 'Negate') > copies(fast, 'Negate'));
});

test('public colors inform the Burn plan without disclosing the other list', () => {
  const burn = precon('red-burn');
  const opponent = color => ({
    standardArchetype: 'aggro', colors: [color],
    get cards() { throw Error('private main deck'); },
    get sideboard() { throw Error('private sideboard'); },
  });
  const red = sideboard(burn, opponent('R'));
  const white = sideboard(burn, opponent('W'));
  assert.equal(copies(red, 'Sunspine Lynx'), 0);
  assert.ok(copies(white, 'Sunspine Lynx') > 0);
  assert.ok(copies(red, 'Torch the Tower') > 0);
});

test('Demons split disruption and graveyard hate against black combo', () => {
  const demons = precon('black-demons');
  const black = sideboard(demons, {standardArchetype: 'combo', colors: ['W','B']});
  const blue = sideboard(demons, {standardArchetype: 'combo', colors: ['U','R']});
  assert.ok(copies(black, 'Duress') > copies(demons, 'Duress'));
  assert.ok(copies(black, 'Ghost Vacuum') > 0);
  assert.equal(copies(blue, 'Ghost Vacuum'), 0);
});
