import assert from 'node:assert/strict';
import test from 'node:test';
import { loadStartupEngine } from './helpers/load-engine.mjs';

const { MTG: U } = loadStartupEngine();
const plain = object => JSON.parse(JSON.stringify(object));
const seats = game => [...game.players].sort((a, b) => a.onlineSeat - b.onlineSeat);
const match = (engine, setup) => engine.newGame({ ...setup, seed: Number(setup.seed), humanDeck: setup.deck,
  humanCommanders: setup.commanders, humanController: () => ({ decide: async () => false }), paced: false });

async function openAndRestore(engine, setup, id, level) {
  setup.commanders = engine.defaultCommanders(engine.DECKS[setup.deck], engine.DEFS);
  const game = match(engine, setup);
  // Stop after the engine shuffles, handles mulligans and chooses the first seat.
  game.runGame = async () => {};
  await game.start();
  const [pilot, ...rivals] = seats(game);
  assert.deepEqual(rivals.map(player => player.aiStyle), [...setup.aiStyles]);
  const lands = pilot.hand.filter(card => card.is('Land')).length;
  assert.ok(lands === 3 || lands === 4, id + ' ' + level + ' opening lands');
  const saved = engine.buildAccountSave(game, setup, [], id + '-' + level, engine.captureGameState(game), 0);
  const checkpoint = engine.validateAccountSave(plain(saved));
  const resumed = engine.soloEncounterFor(checkpoint.setup);
  assert.equal(resumed?.id, id);
  assert.equal(resumed.level, level);
  const restored = match(engine, checkpoint.setup);
  engine.restoreGameState(restored, checkpoint.state);
  assert.deepEqual(seats(restored).map(p => p.deckName), [setup.deck, ...setup.aiDecks]);
  assert.deepEqual(seats(restored).slice(1).map(p => p.aiStyle), [...setup.aiStyles]);
  assert.deepEqual(seats(restored)[0].hand.map(c => c.name), pilot.hand.map(c => c.name));
  return checkpoint;
}

test('Ember Crown has twelve distinct missions and two named paths per chapter', () => {
  const { ember, campaign, challenges } = U.soloJourney();
  assert.equal(ember.length, 12);
  const all = [...campaign, ...challenges, ...ember];
  assert.equal(new Set(all.map(e => e.id)).size, all.length);
  assert.equal(new Set(all.map(e => e.setup.seed)).size, all.length);
  assert.equal(new Set(ember.map(e => e.setup.deck)).size, ember.length);
  const previousDecks = new Set([...campaign, ...challenges].flatMap(e => [e.setup.deck, ...e.setup.aiDecks]));
  for (const [i, entry] of ember.entries()) {
    assert.match(entry.id, /^ember-/);
    assert.equal(entry.book, 'ember');
    assert.equal(entry.chapter, Math.floor(i / 4) + 1);
    assert.equal(entry.boss, i % 4 === 3);
    assert.equal(!!entry.choice, i % 4 === 1 || i % 4 === 2);
    for (const field of ['story', 'victory', 'tip', 'bonus']) assert.ok(entry[field]?.length > 15, entry.id + ' ' + field);
    for (const deck of [entry.setup.deck, ...entry.setup.aiDecks]) assert.ok(!previousDecks.has(deck), deck);
  }
  assert.equal(new Set(ember.map(e => e.choice).filter(Boolean)).size, 6);
});

test('each optional feat checks every threshold and still needs a win', () => {
  const minimums = [
    { artifacts: 3, life: 15 }, { artifacts: 4 }, { tokens: 3, commander: 1 }, { commander: 1, creatures: 4 },
    { spells: 10, commander: 1 }, { lands: 8, creatures: 3 }, { artifacts: 5, commander: 1 }, { tokens: 3, creatures: 5 },
    { spells: 12, tokens: 2 }, { life: 25, creatures: 4 }, { lands: 9, commander: 1 }, { commander: 1, creatures: 3, life: 20 },
  ];
  for (const [i, entry] of U.soloJourney().ember.entries()) {
    const stats = minimums[i];
    const progress = (won, fields) => plain(U.soloEncounterProgress(entry, won, fields));
    assert.deepEqual(progress(false, stats), { cleared: false, mastered: false }, entry.id);
    assert.deepEqual(progress(true, stats), { cleared: true, mastered: true }, entry.id);
    for (const [metric, value] of Object.entries(stats)) {
      assert.deepEqual(progress(true, { ...stats, [metric]: value - 1 }), { cleared: true, mastered: false }, entry.id + ' ' + metric);
    }
  }
});

test('every original Ember pod deals a viable opening and survives a JSON board checkpoint with its AI seats intact', async () => {
  const signatureKeys = new Set();
  const names = new Set(U.DAILY_DECKS.map(([deck]) => deck));
  for (const { id } of U.soloJourney().ember) {
    const setup = U.soloEncounterSetup(id);
    assert.ok(setup, id + ' must be playable');
    assert.match(setup.seed, /^\d+$/);
    assert.ok(!U.dailyChallengeDate(setup));
    const decks = [setup.deck, ...setup.aiDecks];
    assert.equal(new Set(decks).size, setup.ai + 1);
    for (const name of decks) assert.ok(names.has(name) && U.DECKS[name] && !U.DECKS[name].custom, name);
    for (const style of setup.aiStyles) {
      assert.ok(U.AI_STYLES[style].signature, style);
      signatureKeys.add(style);
    }
    const checkpoint = await openAndRestore(U, setup, id, 'classic');
    const result = U.recordSoloJourney(checkpoint.setup, true, checkpoint.matchId, { turns: 25, ownTurns: 8 });
    assert.ok(result.cleared && !result.firstMastery, id + ' win alone advances');
  }
  assert.ok(signatureKeys.size >= 18);
  assert.ok(U.soloJourney().ember.every(entry => entry.cleared));
  assert.ok(U.soloJourney().campaign.every(entry => !entry.cleared));
});

test('all 48 Story and Veteran deals start and resume at their intended level across both campaigns', async () => {
  const { MTG: engine } = loadStartupEngine();
  const original = engine.soloJourney();
  const seeds = new Set([...original.campaign, ...original.ember, ...original.challenges].map(e => e.setup.seed));
  for (const [level, difficulty] of [['story', 'easy'], ['veteran', 'hard']]) {
    const view = engine.soloJourney(Date.now(), null, level);
    for (const book of ['campaign', 'ember']) {
      assert.equal(view[book].length, 12);
      for (const [i, entry] of view[book].entries()) {
        const { id } = entry;
        assert.equal(entry.level, level);
        const setup = engine.soloEncounterSetup(id, level);
        assert.deepEqual(setup, entry.setup, id);
        assert.match(setup.seed, /^\d+$/);
        assert.ok(!seeds.has(setup.seed) && !engine.dailyChallengeDate(setup), setup.seed);
        seeds.add(setup.seed);
        assert.deepEqual(plain(setup), { ...plain(original[book][i].setup), seed: setup.seed, difficulty });
        assert.equal(engine.soloEncounterFor(setup).level, level);
        assert.equal(engine.soloEncounterFor({ ...setup, difficulty: 'normal' }), null);
        const checkpoint = await openAndRestore(engine, setup, id, level);
        const result = engine.recordSoloJourney(checkpoint.setup, true, checkpoint.matchId, { turns: 31, ownTurns: 10 });
        assert.equal(result.encounter.level, level);
        assert.ok(result.encounter.levelCleared);
      }
    }
  }
});
