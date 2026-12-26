import assert from 'node:assert/strict';
import test from 'node:test';
import {loadEngine} from './helpers/load-engine.mjs';
import {aiIsolationFingerprint} from './helpers/run-ai-adversarial-games.mjs';

const M = loadEngine();

function table(difficulty = 'hard', style = 'balanced') {
  const game = new M.Game({seed: 181026, paced: false});
  game.speedFactor = 0;
  game.priorityRound = async () => {};
  const [bot, enemy, third] = ['Bot', 'Enemy', 'Third'].map(name =>
    game.addPlayer(name, {name}, {decide: async () => 'no'}, true));
  bot.controller = new M.AIController(bot, {difficulty, style});
  game.turnPlayer = enemy;
  game.turnNo = 8;
  game.phase = 'main1';
  game.step = 'main';
  Object.assign(bot.pool, {W: 5, U: 5, B: 5, R: 5, G: 5});

  function add(name, owner = enemy, zone = 'battlefield') {
    assert.ok(M.DEFS[name], name);
    const card = new M.CardInst(M.DEFS[name], owner);
    card.zone = zone;
    card.sick = false;
    if (zone === 'battlefield') game.battlefield.push(card);
    else owner[zone].push(card);
    game.recalc();
    return card;
  }

  // Put real spells, selected targets and zone identities on the stack.
  async function announce(name, owner, ...targets) {
    const card = add(name, owner, 'hand');
    const controller = owner.controller;
    owner.controller = {decide: async (_, q) => q.type === 'chooseTargets' ? targets : 'no'};
    try {
      assert.equal(await game.castSpell(owner, card, {from: 'hand', alt: {free: true}}), true, name);
      const object = game.stack.at(-1);
      assert.equal(object.card.iid, card.iid);
      assert.ok(targets.every((target, index) => object.targets[index] === target));
      return object;
    } finally {
      owner.controller = controller;
    }
  }

  function combat(attacker, blockers = []) {
    game.phase = 'combat';
    game.step = 'blockers';
    attacker.attacking = bot;
    attacker.tapped = true;
    attacker.blockedBy = blockers;
    attacker.wasBlocked = !!blockers.length;
    for (const blocker of blockers) blocker.blocking = attacker.iid;
    game.combat = {attackers: [attacker], blockersDeclared: true};
  }

  async function respond(name, expected = null) {
    const card = add(name, bot, 'hand');
    const actionWindow = {type: 'priority', player: bot, phase: game.phase, stack: game.stack,
      lands: [], casts: game.castableList(bot), acts: game.activatableList(bot, true)};
    assert.ok(actionWindow.casts.some(entry => entry.card === card), name + ' is payable and legal');
    const before = aiIsolationFingerprint(game);
    const {action, log} = await M.chooseBotAction({gameState: game, botPlayerId: bot.idx,
      difficulty, seed: 17, budgetMs: 0, actionWindow});
    assert.equal(aiIsolationFingerprint(game), before, 'planning is read-only');
    assert.equal(log.fallback, false);
    if (!expected) {
      assert.equal(action.kind, 'pass');
      assert.equal(card.zone, 'hand');
      return;
    }
    assert.equal(action.kind, 'cast');
    assert.equal(action.card.iid, card.iid);
    assert.equal(await game.castSpell(bot, card, {from: 'hand'}), true);
    const chosen = game.stack.at(-1).targets[0];
    assert.ok(chosen === expected, name + ' chose ' + chosen?.name + ' instead of ' + expected.name);
    await game.resolveTop();
  }
  return {game, bot, enemy, third, add, announce, combat, respond};
}

for (const [difficulty, style] of [['easy', 'aggressive'], ['normal', 'passive'], ['hard', 'balanced']]) {
  test(difficulty + '/' + style + ': stop the lethal 1/1 over an idle Avenger', async () => {
    const f = table(difficulty, style);
    const idle = f.add('Avenger of Zendikar');
    const attacker = f.add('Llanowar Elves');
    f.bot.life = 1;
    f.combat(attacker);
    await f.respond('Swords to Plowshares', attacker);
    assert.equal(attacker.zone, 'exile');
    assert.equal(idle.zone, 'battlefield');
  });
}

test('prevent the last poison counter even at full life', async () => {
  const f = table();
  f.add('Avenger of Zendikar');
  const attacker = f.add('Plague Stinger');
  assert.equal(attacker.kw('infect'), true);
  f.bot.poison = 9;
  f.combat(attacker);
  await f.respond('Swords to Plowshares', attacker);
});

test('burn that can kill either creature stops lethal before trading up', async () => {
  const f = table();
  f.add('Avenger of Zendikar').damage = 3;
  const attacker = f.add('Llanowar Elves');
  f.bot.life = 1;
  f.combat(attacker);
  await f.respond('Lightning Bolt', attacker);
  assert.equal(attacker.zone, 'graveyard');
});

for (const scenario of ['blocked', 'fog', 'attacking another player']) {
  test('do not invent a lethal emergency when ' + scenario, async () => {
    const f = table();
    const idle = f.add('Avenger of Zendikar');
    const attacker = f.add('Llanowar Elves');
    f.bot.life = 1;
    f.combat(attacker, scenario === 'blocked' ? [f.add('Llanowar Elves', f.bot)] : []);
    if (scenario === 'fog') f.game.untilEffects.push({kind: 'preventAllCombat'});
    if (scenario === 'attacking another player') attacker.attacking = f.third;
    await f.respond('Swords to Plowshares', idle);
  });
}

test('hold exile if another player has already answered the only threat', async () => {
  const f = table();
  const threat = f.add('Avenger of Zendikar');
  await f.announce('Murder', f.third, threat);
  await f.respond('Swords to Plowshares');
  await f.game.resolveTop();
  assert.equal(threat.zone, 'graveyard');
});

test('direct a second answer to a fresh threat', async () => {
  const f = table();
  const covered = f.add('Avenger of Zendikar');
  const fresh = f.add('Sun Titan');
  await f.announce('Murder', f.third, covered);
  await f.respond('Swords to Plowshares', fresh);
  assert.equal(fresh.zone, 'exile');
  await f.game.resolveTop();
  assert.equal(covered.zone, 'graveyard');
});

test('a countered removal no longer covers its target', async () => {
  const f = table();
  const threat = f.add('Avenger of Zendikar');
  const removal = await f.announce('Murder', f.third, threat);
  await f.announce('Counterspell', f.enemy, removal);
  await f.respond('Swords to Plowshares', threat);
});

test('the same card after a zone change is not covered by the stale removal', async () => {
  const f = table();
  const threat = f.add('Avenger of Zendikar');
  const removal = await f.announce('Murder', f.third, threat);
  threat.zoneVersion++;
  assert.equal(f.game.targetsStillOk(removal.targets, removal.targetSpecs, removal.card,
    removal.ctrl, removal.targetIdentities), false);
  await f.respond('Swords to Plowshares', threat);
});

for (const [spell, shield, bypass] of [['Murder', 'shield', false], ['Murder', 'regen', false],
  ['Putrefy', 'regen', true], ['Swords to Plowshares', 'shield', true]]) {
  test(spell + (bypass ? ' bypasses ' : ' respects ') + shield, async () => {
    const f = table();
    const protectedCard = f.add('Avenger of Zendikar');
    const other = f.add('Sun Titan');
    if (shield === 'shield') protectedCard.counters.shield = 1;
    else protectedCard.regenShield = 1;
    await f.respond(spell, bypass ? protectedCard : other);
  });
}

test('counter lethal face damage ahead of the more expensive creature spell', async () => {
  const f = table();
  f.bot.life = 3;
  await f.announce('Avenger of Zendikar', f.enemy);
  const lethal = await f.announce('Lightning Bolt', f.third, f.bot);
  await f.respond('Counterspell', lethal);
  assert.equal(lethal.card.zone, 'graveyard');
  assert.equal(f.bot.life, 3);
});

test('save a commander instead of countering an unrelated creature', async () => {
  const f = table();
  const commander = f.add('Zurgo Stormrender', f.bot);
  commander.commander = true;
  await f.announce('Avenger of Zendikar', f.enemy);
  const removal = await f.announce('Swords to Plowshares', f.third, commander);
  await f.respond('Counterspell', removal);
});

test('a legal but uncounterable creature is never preferred over effective interaction', async () => {
  const f = table();
  const body = f.add('Llanowar Elves', f.bot);
  const tyrant = await f.announce('Carnage Tyrant', f.enemy);
  assert.equal(M.isUncounterable(f.game, tyrant), true);
  const removal = await f.announce('Swords to Plowshares', f.third, body);
  await f.respond('Counterspell', removal);
  assert.ok(f.game.stack.includes(tyrant));
});

for (const name of ['Counterspell', 'Negate']) {
  test(name + ' looks below an uncounterable spell but respects its own target restrictions', async () => {
    const f = table();
    const creature = await f.announce('Avenger of Zendikar', f.enemy);
    await f.announce('Volcanic Fallout', f.third);
    await f.respond(name, name === 'Counterspell' ? creature : null);
  });
}

test('let another player counter an opposing threat without duplicating or undoing the answer', async () => {
  const f = table();
  const threat = await f.announce('Avenger of Zendikar', f.enemy);
  await f.announce('Counterspell', f.third, threat);
  await f.respond('Counterspell');
  await f.game.resolveTop();
  assert.equal(threat.card.zone, 'graveyard');
});

test('fight a counter aimed at our own spell', async () => {
  const f = table();
  const mine = await f.announce('Avenger of Zendikar', f.bot);
  const response = await f.announce('Counterspell', f.enemy, mine);
  await f.respond('Counterspell', response);
  assert.ok(f.game.stack.includes(mine));
});
