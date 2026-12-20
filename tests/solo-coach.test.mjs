import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStartupEngine } from './helpers/load-engine.mjs';

const { MTG: M } = loadStartupEngine();
const coach = M.SoloCoach;

test('all starter decks use actual commander and hand counts without reading the shuffled library', () => {
  const unseen = () => { throw new Error('Read hidden information'); };
  for (const deck of Object.values(M.DECKS)) {
    const g = new M.Game({ seed: 11081 });
    const player = g.addPlayer('You', deck, null, false);
    g.buildDeck(player, deck, M.DEFS);
    M.shuffle(player.library, g.rnd);
    player.hand = player.library.splice(-7);
    const size = player.library.length;
    const lands = player.library.filter(c => c.is('Land')).length;
    const before = g.rnd.state;
    Object.defineProperty(player, 'library', { get: unseen });
    const report = coach.opening(player, { free: true });
    assert.equal(report.left, lands, deck.name);
    assert.equal(report.unknown, size);
    assert.equal(report.odds[0], Math.round(100 * lands / size));
    assert.equal(report.odds[1], Math.round(100 * (1 - (size - lands) * (size - lands - 1) / (size * (size - 1)))));
    assert.ok(report.odds[2] >= report.odds[1] && report.odds[2] <= 100);
    assert.equal(g.rnd.state, before);
  }
});

test('coach appears only for the local player in an active Solo game', () => {
  const me = {}, opponent = { isAI: true };
  const game = { players: [me, opponent] };
  const ui = { game, me };
  M.activeAccountMatch = { setup: {} };
  try {
    assert.equal(coach.available(ui), true);
    for (const key of ['liveSession', 'accountReplay', 'diagnosticReplay', 'lastResortActive']) {
      assert.equal(coach.available({ ...ui, [key]: true }), false);
    }
    opponent.isAI = false;
    assert.equal(coach.available(ui), false);
    opponent.isAI = true;
    game.onlinePresentation = true;
    assert.equal(coach.available(ui), false);
    delete game.onlinePresentation;
    M.activeAccountMatch.setup = null;
    assert.equal(coach.available(ui), false);
  } finally { delete M.activeAccountMatch; }
});

test('card suggestions keep the original legal objects, skip concealed identities and group identical lands', () => {
  const me = { hand: [] };
  const land = { name: 'Island', zone: 'hand', owner: me, def: M.DEFS.Island };
  const hidden = { get name() { throw Error('Concealed card'); }, get def() { throw Error('Concealed card'); } };
  const q = { type: 'main', lands: [land, { ...land }, Object.create(hidden, { zone: { value: 'library' } })],
    casts: [{ card: Object.create(hidden, { zone: { value: 'hand' } }) }, { card: Object.create(hidden, { faceDown: { value: true } }) }] };
  const items = coach.plays({ me }, q);
  assert.equal(items.length, 1);
  assert.equal(items[0].card, land);
  assert.equal(q.lands.length, 3);
});
