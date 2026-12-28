import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine } from './helpers/load-engine.mjs';
import { aiIsolationFingerprint } from './helpers/run-ai-adversarial-games.mjs';

const MTG = loadEngine();

function setup(lives, style = 'balanced', difficulty = 'normal') {
  const game = new MTG.Game({ seed: 1234, paced: false, maxTurns: 100 });
  const [bot, ...rivals] = [30, ...lives].map((life, index) => {
    const player = game.addPlayer('P' + index, MTG.DECKS['Quick Draw'], null, true);
    player.life = life;
    player.controller = new MTG.AIController(player, { style, difficulty });
    return player;
  });
  game.turnPlayer = bot;
  game.turnNo = 18;
  game.phase = 'combat';
  game.step = 'attackers';
  function creature(owner, power, toughness = power, kws = []) {
    const card = new MTG.CardInst({ name: 'Body ' + game.battlefield.length, types: ['Creature'],
      super: [], subtypes: [], cost: '{3}', power: String(power), toughness: String(toughness),
      kws, oracle: '', abilities: [] }, owner);
    card.zone = 'battlefield';
    card.sick = false;
    game.battlefield.push(card);
    return card;
  }
  function finishAvailable() {
    game.recalc();
    game.paced = true;
    game.phase = 'main1';
    const victim = MTG.botLethalAttackReady(game, bot);
    game.paced = false;
    game.phase = 'combat';
    return victim?.idx ?? null;
  }
  async function decide(player, actionWindow) {
    const before = aiIsolationFingerprint(game);
    const result = await MTG.chooseBotAction({ gameState: game, botPlayerId: player.idx, difficulty, seed: 5,
      actionWindow: { player, ...actionWindow }, forceSearch: false });
    assert.equal(aiIsolationFingerprint(game), before, 'planning preserves live state and RNG');
    assert.equal(result.log.fallback, false);
    return result.action.assignments;
  }
  async function attack(forced = []) {
    game.recalc();
    const pairs = await decide(bot, { type: 'attackers', eligible: game.creatures(bot), opponents: rivals, forced });
    assert.equal(new Set(pairs.map(pair => pair.card)).size, pairs.length);
    assert.ok(game.attackGroupLegal(pairs.map(pair => pair.card)));
    for (const pair of pairs) assert.ok(game.legalDeclarationAttackTargets(pair.card).includes(pair.target));
    return pairs;
  }
  async function defend() {
    const defender = rivals[0];
    const attackers = game.creatures(bot);
    for (const card of attackers) { card.attacking = defender; card.tapped = true; }
    game.combat = { attackers };
    game.step = 'blockers';
    game.recalc();
    const pairs = await decide(defender, { type: 'blockers', attackers, potential: game.creatures(defender) });
    assert.ok(game.blockDeclarationLegal(attackers, pairs));
    for (const { blocker, attacker } of pairs) {
      blocker.blocking = attacker.iid;
      attacker.blockedBy.push(blocker);
      attacker.wasBlocked = true;
    }
    game.combat.blockersDeclared = true;
    if (game.battlefield.some(card => card.kw('first strike') || card.kw('double strike'))) {
      await game.combatDamage(bot, 'first');
    }
    await game.combatDamage(bot, 'normal');
    return pairs;
  }
  return { game, bot, rivals, creature, attack, defend, finishAvailable };
}

for (const [style, difficulty] of [['balanced', 'normal'], ['aggressive', 'easy'], ['passive', 'hard']]) {
  test(style + ' finds a 2/4/6 split that finishes three opponents in one combat', async () => {
    const { game, bot, rivals, creature, attack } = setup([2, 4, 6], style, difficulty);
    for (const power of [2, 2, 2, 3, 3]) creature(bot, power);
    const pairs = await attack();
    const damage = rivals.map(rival => pairs.reduce((total, { card, target }) =>
      total + (target === rival ? card.power : 0), 0));
    assert.deepEqual(damage, [2, 4, 6]);
    for (const { card, target } of pairs) { card.attacking = target; card.tapped = true; }
    game.combat = { attackers: pairs.map(pair => pair.card), blockersDeclared: true };
    await game.combatDamage(bot, 'normal');
    assert.ok(game.winner === bot);
  });
}

test('split finishes respect evasion, different damage clocks, required attacks and hidden hands', async () => {
  const { game, bot, rivals: [poisoned, marked, wounded], creature, attack } = setup([40, 40, 4]);
  const ground = creature(bot, 4);
  const infect = creature(bot, 1, 1, ['infect', 'flying']);
  const commander = creature(bot, 1, 1, ['double strike', 'menace']);
  const forced = creature(bot, 0, 2);
  commander.commander = true;
  marked.commanderDamage[commander.iid] = 19;
  poisoned.poison = 9;
  creature(poisoned, 5);
  creature(poisoned, 5);
  creature(marked, 5);
  const secret = new MTG.CardInst(MTG.DEFS['Island'], wounded);
  secret.zone = 'hand';
  wounded.hand.push(secret);
  const first = await attack([forced]);
  assert.ok(first.some(pair => pair.card === forced));
  for (const [card, target] of [[infect, poisoned], [commander, marked], [ground, wounded]]) {
    assert.ok(first.some(pair => pair.card === card && pair.target === target));
  }
  secret.def = MTG.DEFS['Counterspell'];
  const key = assignments => MTG.botActionKey({ kind: 'declareAttackers', assignments });
  assert.equal(key(await attack([forced])), key(first));
});

test('an open opponent can be finished without tapping the whole board in a pod', async () => {
  const { bot, rivals: [open, leader, other], creature, attack } = setup([9, 25, 30]);
  const commander = creature(bot, 5, 7);
  commander.commander = true;
  const flyer = creature(bot, 4, 4, ['flying']);
  creature(bot, 3, 4, ['menace']);
  for (const power of [3, 1, 1, 1, 1, 3, 3, 1, 1, 1]) creature(bot, power);
  for (const power of [2, 6, 2]) creature(leader, power);
  creature(other, 1);
  creature(other, 1, 2);
  const assignments = await attack();
  assert.deepEqual(Array.from(assignments, item => item.card.iid), [commander.iid, flyer.iid]);
  assert.ok(assignments.every(item => item.target === open));
});

test('one reach creature covers the flyer even when it could eat a bigger ground attacker', async () => {
  const { bot, rivals: [rival], creature, attack, defend, finishAvailable } = setup([1]);
  const ground = creature(bot, 4);
  const flyer = creature(bot, 1, 1, ['flying']);
  const reach = creature(rival, 4, 5, ['reach']);
  const wall = creature(rival, 1, 5);
  assert.equal(finishAvailable(), null);
  assert.equal((await attack()).length, 0);
  const pairs = await defend();
  assert.ok(pairs.some(pair => pair.blocker === reach && pair.attacker === flyer));
  assert.ok(pairs.some(pair => pair.blocker === wall && pair.attacker === ground));
  assert.equal(rival.life, 1);
});

test('a joint block on the trampler saves the defender and leaves a free first-strike kill', async () => {
  const { bot, rivals: [rival], creature, attack, defend, finishAvailable } = setup([6], 'karina', 'easy');
  const exposed = creature(bot, 9, 2);
  creature(bot, 5, 2);
  const trampler = creature(bot, 7, 6, ['trample']);
  creature(bot, 1, 5);
  creature(bot, 3, 3, ['menace']);
  creature(rival, 2, 1, ['first strike']);
  creature(rival, 2, 4, ['flying']);
  creature(rival, 7, 1);
  creature(rival, 3, 2);
  assert.equal(finishAvailable(), null);
  assert.ok(!(await attack()).some(item => item.card === exposed));
  const pairs = await defend();
  assert.equal(pairs.filter(pair => pair.attacker === trampler).length, 2);
  assert.equal(rival.life, 1);
});

test('all seventeen blockers participate when the seventeenth block prevents lethal', async () => {
  const { bot, rivals: [rival], creature, attack, defend, finishAvailable } = setup([1]);
  for (let index = 0; index < 17; index++) {
    creature(bot, 2);
    creature(rival, 3);
  }
  assert.equal(finishAvailable(), null);
  assert.equal((await attack()).length, 0);
  const pairs = await defend();
  assert.equal(new Set(pairs.map(pair => pair.attacker)).size, 17);
  assert.equal(rival.lost, false);
  assert.equal(rival.life, 1);
});

for (const spare of [false, true]) {
  test('double-strike trample through an indestructible blocker ' + (spare ? 'requires a second blocker' : 'is lethal'), async () => {
    const { bot, rivals: [rival], creature, defend, finishAvailable } = setup([3]);
    creature(bot, 3, 3, ['trample', 'double strike']);
    creature(rival, 0, 3, ['indestructible']);
    if (spare) creature(rival, 0, 1);
    assert.equal(finishAvailable(), spare ? null : rival.idx);
    const pairs = await defend();
    assert.equal(rival.lost, !spare);
    if (spare) {
      assert.equal(pairs.length, 2);
      assert.equal(rival.life, 1);
    }
  });
}
