import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEngine } from './helpers/load-engine.mjs';

const M = loadEngine();
await M.ensureFullCatalog();
const deck = (standardArchetype = 'aggro') => ({
  format: 'standard', name: 'Test mirror', standardArchetype,
  cards: [{ name: 'Plains', n: 56 }, { name: 'Savannah Lions', n: 4 }],
  sideboard: [{ name: 'Island', n: 3 }, { name: 'Negate', n: 2 }],
});

function duel(options = {}, decks = [deck(), deck()]) {
  const game = new M.Game({ seed: 318, maxTurns: 2, paced: false, ...options });
  for (const [index, list] of decks.entries()) {
    const player = game.addPlayer(index ? 'Opponent' : 'You', list, null, true);
    player.controller = new M.AIController(player, { style: 'balanced', difficulty: 'normal' });
    game.buildDeck(player, list, M.DEFS);
  }
  return game;
}

test('Standard mirrors have two independent main decks, legal duplicate copies and private sideboards', async () => {
  const list = Object.freeze({ ...deck(), commander: 'Savannah Lions' });
  const game = duel({}, [list, list]);
  assert.equal(game.format, 'standard');
  assert.throws(() => game.addPlayer('Third', list, null, true), /two players/);
  const ids = new Set();
  for (const player of game.players) {
    assert.equal(player.life, 20);
    assert.equal(player.startingLife, 20);
    assert.equal(player.library.length, 60);
    assert.equal(player.library.filter(c => c.name === 'Savannah Lions').length, 4);
    assert.equal(player.command.length, 0);
    assert.equal(player.commanders.length, 0);
    assert.equal(player.commanderNames.length, 0);
    assert.equal(player.hasCmdInPlayOrCmd(), false);
    assert.equal(player.colorIdentity.length, 0);
    const side = game.outsideCardsV87(player);
    assert.equal(side.length, 5);
    assert.equal(side.filter(c => c.name === 'Negate').length, 2);
    for (const card of [...player.library, ...side]) {
      assert.equal(card.owner, player);
      assert.equal(!!card.commander, false);
      ids.add(card.iid);
    }
  }
  assert.equal(ids.size, 130);
  const [us, them] = game.players;
  await game.move(game.outsideCardsV87(us)[0], 'hand');
  assert.equal(game.outsideCardsV87(us).length, 4);
  assert.equal(game.outsideCardsV87(them).length, 5);
  assert.equal(us.hand.length, 1);
  assert.equal(us.library.length, 60);
  assert.equal(list.sideboard[0].n, 3);
});

test('London mulligans are declared in order, cost a card immediately and stop for players who kept', async () => {
  const game = duel({ format: 'standard', startingPlayerIndex: 1 });
  const [us, them] = game.players;
  const decisions = [], bottoms = [];
  for (const p of game.players) {
    p.isAI = p !== us;
    p.controller = { decide: async (_game, q) => {
      assert.equal(p.hand.length, 7);
      if (q.type === 'mulligan') {
        assert.equal(q.free, false);
        decisions.push([p.idx, q.mulls]);
        return q.mulls < (p === us ? 1 : 2);
      }
      assert.equal(q.type, 'bottomCards');
      assert.equal(q.n, p === us ? 1 : 2);
      bottoms[p.idx] = p.hand.slice(-q.n);
      return bottoms[p.idx];
    } };
  }
  game.runGame = async () => {};
  await game.start();
  assert.deepEqual(decisions, [[1,0], [0,0], [1,1], [0,1], [1,2]]);
  assert.equal(us.hand.length, 6);
  assert.equal(them.hand.length, 5);
  for (const p of game.players) {
    assert.equal(p.hand.length + p.library.length, 60);
    for (const [i, card] of bottoms[p.idx].entries()) {
      assert.equal(card.zone, 'library');
      assert.equal(card, p.library[bottoms[p.idx].length - 1 - i]);
    }
  }
});

for (const first of [0, 1]) {
  test('seat ' + first + ' starts, skips its first draw, then the other player draws normally', async () => {
    const game = duel({ format: 'standard', startingPlayerIndex: first });
    const before = game.players.slice(), turns = [], draws = [];
    game.onEvent = event => {
      if (event.type === 'turn') turns.push(event.p.idx);
      if (event.type === 'phase' && game.phase === 'draw') draws.push(game.turnPlayer.idx);
    };
    await game.start();
    assert.deepEqual(turns, [first, 1 - first]);
    assert.deepEqual(draws, [1 - first]);
    assert.equal(game.players[0], before[0]);
    assert.equal(game.players[1], before[1]);
    assert.equal(game.winner, null, 'a safety cap cannot award a win');
    assert.equal(game._decisionFallbacks || 0, 0);
    assert.equal(game.log.some(entry => entry.msg.includes('AI V2 fallback')), false);
  });
}

test('Commander loss conditions and partner house rules stay off in Standard', async () => {
  const game = duel({ houseRules: { sumPartnerDamage: true } });
  const [us, them] = game.players;
  game.turnPlayer = us;
  const source = us.library.find(card => card.name === 'Savannah Lions');
  source.commander = true; // Even a stale flag or saved history is harmless.
  them.life = 30;
  await game.damagePlayer(source, them, 21, { combat: true });
  assert.equal(them.life, 9);
  assert.equal(them.commanderDamage[source.iid], undefined);
  them.commanderDamage[source.iid] = 21;
  await game.checkSBA();
  assert.equal(them.lost, false);
  await game.damagePlayer(source, them, 9, { combat: true });
  assert.equal(game.winner, us);
});

test('two-player Commander still deals a free mulligan and sets aside a commander', async () => {
  const list = M.DECKS['Draconic Destruction'];
  const game = new M.Game({ seed: 122 });
  const p = game.addPlayer('You', list, null, false);
  game.addPlayer('Other', list, null, true);
  const decisions = [];
  p.controller = { decide: async (_game, q) => {
    decisions.push([q.type, q.free, q.mulls]);
    return q.free;
  } };
  game.buildDeck(p, list, M.DEFS);
  await game.openingHand(p);
  assert.equal(game.format, 'commander');
  assert.equal(p.life, 40);
  assert.equal(p.command.length, 1);
  assert.equal(p.library.length, 92);
  assert.equal(p.hand.length, 7);
  assert.deepEqual(decisions, [['mulligan', true, 0], ['mulligan', false, 0]]);
});

test('Standard bot profiles follow the current list without leaking the other side of a mirror', () => {
  const opponent = { ...deck('control'), cards: [{name: 'Island', n: 56}, {name: 'Negate', n: 4}] };
  const game = duel({}, [deck('aggro'), opponent]);
  const [us, them] = game.players;
  const a = M.getBotEvaluationProfile(us), b = M.getBotEvaluationProfile(them);
  assert.equal(a.archetype, 'aggro');
  assert.equal(b.archetype, 'control');
  assert.equal(a.roleCounts.creature, 4);
  assert.equal(b.roleCounts.counterspell, 4);
  assert.equal(a.commanderImportance, 0);
  assert.equal(b.weights.commanderProgress, 0);
  assert.ok(b.weights.interaction > a.weights.interaction);
  assert.equal(a.preferredGameLength, 'short');
  assert.equal(b.preferredGameLength, 'long');
  const view = M.createBotPlayerView(game, us.idx);
  const evaluation = M.evaluateState(view, us.idx);
  assert.equal(view.players[them.idx].deckId, null);
  assert.equal(view.players[them.idx].hand, undefined);
  assert.ok(!JSON.stringify(view).includes('Negate'));
  assert.equal(evaluation.lifeSafety, 25);
  assert.equal(evaluation.commanderDamageSafety, 0);
  us.life = 10;
  assert.equal(M.evaluateState(M.createBotPlayerView(game, us.idx), us.idx).lifeSafety, 12.5);
  them.deck = { ...opponent, cards: [{name:'Island',n:60}] };
  assert.equal(M.getBotEvaluationProfile(them).roleCounts.counterspell, 0);
});

test('a low-curve bot distinguishes play from draw before keeping one land', async () => {
  for (const first of [0, 1]) {
    const game = duel({ startingPlayerIndex: first });
    const p = game.players[0];
    for (const name of ['Plains', 'Savannah Lions', 'Savannah Lions', 'Savannah Lions', 'Serra Angel', 'Serra Angel', 'Serra Angel']) {
      const card = new M.CardInst(M.DEFS[name], p);
      card.zone = 'hand';
      p.hand.push(card);
    }
    const q = { type: 'mulligan', player: p, free: false, mulls: 0 };
    assert.equal(await p.controller.decide(game, q), first === 0);
    assert.equal(game.log.some(entry => entry.msg.includes('AI V2 fallback')), false);
  }
});

test('Standard aggro can finish a race with burn across turns, while control holds removal', async () => {
  for (const archetype of ['aggro','control']) {
    const game = duel({}, [deck(archetype), deck()]);
    const [us, them] = game.players;
    game.turnPlayer = them;
    game.turnNo = 8;
    game.phase = 'end';
    them.life = 6;
    us.pool.R = 1;
    const shock = new M.CardInst(M.DEFS.Shock, us);
    shock.zone = 'hand';
    us.hand.push(shock);
    const choose = () => M.chooseBotAction({gameState: game, botPlayerId: us.idx, seed: 28, difficulty: 'normal',
      actionWindow: {type: 'priority', player: us, casts: game.castableList(us), acts: [], stack: game.stack, phase: game.phase}});
    assert.equal((await choose()).action.kind, archetype === 'aggro' ? 'cast' : 'pass');
    them.life = 2;
    assert.equal((await choose()).action.card, shock);
  }
});

test('Standard can spend life for immediate mana while reserving enough to survive', async () => {
  for (const life of [10, 7]) {
    const game = duel();
    const p = game.players[0];
    game.turnPlayer = p;
    game.phase = 'main1';
    p.life = life;
    for (const name of ['Sacred Foundry', 'Savannah Lions']) {
      const card = new M.CardInst(M.DEFS[name], p);
      card.zone = 'hand';
      p.hand.push(card);
    }
    const land = p.hand[0];
    await game.playLand(p, land);
    assert.equal(land.zone, 'battlefield');
    assert.equal(land.tapped, life === 7);
    assert.equal(p.life, life === 7 ? 7 : 8);
  }
});

test('aggro spends removal on a blocker only when it can push damage through now', () => {
  const game = duel();
  const [us, them] = game.players;
  game.turnPlayer = us;
  game.phase = 'main1';
  const shock = new M.CardInst(M.DEFS.Shock, us);
  shock.zone = 'hand';
  us.hand.push(shock);
  const attacker = new M.CardInst(M.DEFS['Savannah Lions'], us);
  const blocker = new M.CardInst(M.DEFS['Savannah Lions'], them);
  attacker.zone = blocker.zone = 'battlefield';
  attacker.sick = true;
  game.battlefield.push(attacker, blocker);
  game.recalc();
  const hold = () => M.botShouldHoldInteraction(game, us, {kind: 'cast', card: shock, from: 'hand'});
  assert.equal(hold(), true);
  attacker.sick = false;
  assert.equal(hold(), false);
  blocker.tapped = true;
  assert.equal(hold(), true);
});
