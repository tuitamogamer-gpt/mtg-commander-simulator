import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEngine } from './helpers/load-engine.mjs';

const M = loadEngine();
await M.ensureFullCatalog();
M.installStandardCards();

function duel(hand, life, mountains, difficulty = 'normal') {
  const game = new M.Game({format: 'standard', seed: 32, paced: false});
  const [bot, rival] = ['standard-red-burn', 'standard-azorius-control'].map(id => {
    const deck = M.StandardDecks.presets.find(d => d.id === id);
    const player = game.addPlayer(deck.name, deck, null, true);
    player.controller = new M.AIController(player, {difficulty});
    return player;
  });
  game.turnPlayer = bot;
  game.turnNo = 10;
  game.phase = 'main1';
  game.step = 'main';
  rival.life = life;
  function put(name, player = bot, zone = 'battlefield') {
    const card = new M.CardInst(M.DEFS[name], player);
    card.zone = zone;
    card.sick = false;
    (zone === 'battlefield' ? game.battlefield : player[zone]).push(card);
    game.recalc();
    return card;
  }
  for (let i = 0; i < mountains; i++) put('Mountain');
  for (const name of hand) put(name, bot, 'hand');
  const plan = () => M.standardBurnFinish(game, bot, game.castableList(bot));
  return {game, bot, rival, put, plan};
}

for (const difficulty of ['easy', 'normal', 'hard']) {
  test('Standard ' + difficulty + ' finishes the player despite a valuable legal creature target', async () => {
    const {game, bot, rival, put} = duel(['Lightning Strike', 'Shock'], 5, 2, difficulty);
    put('Plains');
    const angel = put('Giada, Font of Hope', rival);
    await game.mainPhase(bot);
    assert.equal(game.winner, bot);
    assert.equal(angel.damage, 0);
    assert.equal(bot.hand.length, 0);
    assert.ok(!game.log.some(entry => entry.msg.includes('AI V2 fallback')));
  });
}

test('Standard casts two instants in the same opposing end step, allowing priority between them', async () => {
  const {game, bot, rival} = duel(['Shock', 'Shock'], 4, 2);
  game.turnPlayer = rival;
  game.phase = game.step = 'end';
  await game.priorityRound(rival);
  assert.equal(game.winner, bot);
  assert.equal(game.log.filter(e => e.msg.includes('Shock deals 2 damage')).length, 2);
});

test('Standard reevaluates after Negate counters the first spell', async () => {
  const {game, bot, rival, put} = duel(['Lightning Strike', 'Shock'], 5, 3);
  put('Island', rival);
  put('Island', rival);
  put('Negate', rival, 'hand');
  await game.mainPhase(bot);
  assert.ok(game.log.some(e => e.msg.includes('Shock is countered')));
  assert.equal(rival.life, 5);
  assert.equal(bot.hand.length, 1);
  assert.equal(bot.hand[0].name, 'Lightning Strike');
});

test('Standard budgets Burst Lightning kicker at each cast, including the cheaper follow-up', async () => {
  const burst = 'Burst Lightning';
  for (const [hand, life, mana] of [[[burst], 4, 5], [[burst, burst], 6, 6], [[burst, 'Lightning Strike'], 5, 5]]) {
    const {game, bot} = duel(hand, life, mana);
    await game.mainPhase(bot);
    assert.equal(game.winner, bot, hand.join(' + '));
    assert.equal(game.log.filter(e => e.msg.includes('Burst Lightning deals 4')).length, life === 5 ? 0 : 1);
  }
  const {game, bot, plan} = duel([burst], 4, 4);
  assert.equal(plan(), null);
  await game.mainPhase(bot);
  assert.equal(bot.hand.length, 1);
});

test('Standard does not reuse a red source, floating mana or an unoffered card', async () => {
  const {game, bot, put, plan} = duel(['Shock', 'Lightning Strike'], 5, 1);
  put('Plains');
  put('Plains');
  assert.equal(game.castableList(bot).length, 2);
  assert.equal(plan(), null);
  bot.pool.R = 1;
  const [first] = game.castableList(bot);
  assert.equal(M.standardBurnFinish(game, bot, [first, first]), null);
  assert.equal(plan().card.name, 'Shock');
  assert.equal(bot.pool.R, 1);
  assert.ok(game.lands(bot).every(card => !card.tapped));
  const floating = duel(['Shock', 'Shock'], 4, 0);
  floating.bot.pool.R = 1;
  assert.equal(floating.plan(), null);
  floating.bot.pool.R++;
  await floating.game.mainPhase(floating.bot);
  assert.equal(floating.game.winner, floating.bot);
});

test('Standard respects player hexproof, prevention and non-targeted Boltwave', async () => {
  const {game, bot, rival, put, plan} = duel(['Shock', 'Boltwave'], 5, 2);
  put('Leyline of Sanctity', rival);
  assert.equal(plan(), null);
  rival.life = 3;
  assert.equal(plan().card.name, 'Boltwave');
  await game.mainPhase(bot);
  assert.equal(game.winner, bot);
  const shield = duel(['Shock'], 2, 1);
  shield.game.untilEffects.push({kind: 'preventToPlayer', who: shield.rival, expires: 'eot'});
  assert.equal(shield.plan(), null);
  await shield.game.mainPhase(shield.bot);
  assert.equal(shield.bot.hand.length, 1);
});

test('the search clone aims at the same player without changing the live position', async () => {
  const {game, bot, rival, put} = duel(['Lightning Helix', 'Shock'], 5, 2);
  put('Plains');
  put('Giada, Font of Hope', rival);
  const {action} = await M.chooseBotAction({gameState: game, botPlayerId: bot.idx, forceSearch: true,
    actionWindow: {type: 'main', player: bot, phase: game.phase, casts: game.castableList(bot), lands: [], acts: []}});
  assert.equal(action.quickTarget, rival);
  const sim = await M.simulateAction(game, action, {playerId: bot.idx});
  assert.equal(sim.applied, true);
  assert.equal(sim.action.quickTarget, sim.state.players[rival.idx]);
  assert.equal(rival.life, 5);
  assert.equal(bot.hand.length, 2);
  await game.mainPhase(bot);
  assert.equal(game.winner, bot);
});
