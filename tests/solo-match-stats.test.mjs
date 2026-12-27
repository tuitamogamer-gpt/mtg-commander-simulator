import assert from 'node:assert/strict';
import test from 'node:test';
import { loadStartupEngine } from './helpers/load-engine.mjs';

const { MTG, sandbox } = loadStartupEngine();

function table() {
  const game = new MTG.Game({ seed: 374, paced: false });
  const [me, other] = ['You', 'Opponent'].map(name =>
    game.addPlayer(name, { name }, { decide: async () => ({ kind: 'pass' }) }, name !== 'You'));
  game.turnPlayer = me;
  game.turnNo = 7;
  game.phase = 'main1';
  game.step = 'main';
  me.turnsStarted = 4;
  const put = (name, owner = me) => {
    const card = new MTG.CardInst(MTG.DEFS[name], owner);
    card.zone = 'battlefield';
    game.battlefield.push(card);
    return card;
  };
  return { game, me, other, put };
}

test('Solo counts controlled permanents by current types without changing the board or RNG', async () => {
  const { game, me, other, put } = table();
  put('Forest').phasedOut = true;
  put('Forest').ctrl = other;
  put('Sol Ring', other).ctrl = me;
  const animated = put('Forest');
  await game.makeTokens('inkling', me);
  await game.makeTokens('treasure', me, { n: 2 });
  await game.makeTokens('treasure', other);
  game.recalc();
  animated.cur.types = [...animated.cur.types, 'Creature'];
  const before = MTG.gameStateFingerprint(game);
  const random = game.rnd.state;
  const stats = MTG.soloMatchStats(game, me);
  assert.deepEqual({ ...stats }, {
    turns: 7, ownTurns: 4, life: 40, creatures: 2, lands: 1, artifacts: 3,
    commander: 0, tokens: 3, spells: 0,
  });
  assert.deepEqual(MTG.soloMatchStats(game, me), stats);
  assert.equal(MTG.gameStateFingerprint(game), before);
  assert.equal(game.rnd.state, random);
});

test('the commander objective counts both partners but excludes stolen commanders', () => {
  const { game, me, other, put } = table();
  const one = put('Zndrsplt, Eye of Wisdom'), two = put('Okaun, Eye of Chaos');
  const stolen = put('Hazel of the Rootbloom', other);
  for (const card of [one, two, stolen]) card.commander = true;
  stolen.ctrl = me;
  assert.equal(MTG.soloMatchStats(game, me).commander, 2);
  one.ctrl = other;
  two.phasedOut = true;
  assert.equal(MTG.soloMatchStats(game, me).commander, 0);
});

test('cast totals survive turn changes and a JSON checkpoint independently of the match log', async () => {
  const { game, me } = table();
  const ring = new MTG.CardInst(MTG.DEFS['Sol Ring'], me);
  ring.zone = 'hand';
  me.hand.push(ring);
  assert.equal(await game.castSpell(me, ring, { from: 'hand', free: true }), true);
  assert.equal(MTG.soloMatchStats(game, me).spells, 1);
  assert.equal(ring.zone, 'battlefield');
  me.turnState = me.freshTurnState();
  game.log.length = 0;
  const expected = MTG.soloMatchStats(game, me);
  assert.equal(expected.spells, 1);
  assert.equal(expected.artifacts, 1);
  const snapshot = JSON.parse(JSON.stringify(MTG.captureGameState(game)));
  const fresh = table();
  MTG.restoreGameState(fresh.game, snapshot);
  assert.deepEqual(MTG.soloMatchStats(fresh.game, fresh.me), expected);
  delete snapshot.players[me.idx].spellsCastThisGameV64;
  const legacy = table();
  MTG.restoreGameState(legacy.game, snapshot);
  assert.equal(MTG.soloMatchStats(legacy.game, legacy.me).spells, 0);
});

test('elimination keeps negative life and the last board, with one receipt at game over', async t => {
  const { game, me, put } = table();
  sandbox._game = game;
  t.after(() => { delete sandbox._game; });
  const ui = { soloAdventure: true, me, game };
  const setup = { deck: 'Token Triumph' };
  const played = MTG.soloJourney().played;
  put('Forest');
  game.recalc();
  me.life = -3;
  game.onEvent = event => {
    if ((event.type === 'log' && event.cls === 'lose' && me.lost) || event.type === 'gameover') {
      MTG.finishSoloAdventure(ui, game, setup, 'solo-loss-374');
    }
  };
  await game.playerLoses(me, 'life total');
  assert.equal(game.gameOver, true);
  assert.equal(ui.soloResult.stats.life, -3);
  assert.equal(ui.soloResult.stats.lands, 1);
  assert.equal(MTG.soloMatchStats(game, me).lands, 0);
  assert.equal(MTG.soloJourney().played, played + 1);
});
