import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEngine } from './helpers/load-engine.mjs';

const MTG = loadEngine();

function duel() {
  const game = new MTG.Game({ seed: 7598, paced: true });
  game.speedFactor = 0;
  const [a, b] = ['Attacker', 'Defender'].map(name => {
    const player = game.addPlayer(name, { name, cards: [] }, null, true);
    player.controller = new MTG.AIController(player, { difficulty: 'hard', style: 'balanced' });
    return player;
  });
  game.phase = 'main1';
  game.turnNo = 13;
  game.turnPlayer = a;
  function put(owner, power, kws = [], commander = false, zone = 'battlefield') {
    const card = new MTG.CardInst({ name: 'Test creature ' + game._nextCardIid,
      types: ['Creature'], subtypes: [], super: [], power, toughness: 3, cost: '{3}', kws,
      abilities: [], oracle: '' }, owner);
    card.commander = commander;
    if (commander) owner.commanders.push(card);
    card.sick = false;
    card.zone = zone;
    (zone === 'battlefield' ? game.battlefield : owner[zone]).push(card);
    return card;
  }
  const view = () => MTG.createBotPlayerView(game, a.idx);
  const threat = () => MTG.assessPlayerThreat(view(), b.idx, a.idx);
  const win = () => MTG.evaluateState(view(), a.idx).immediateWinPotential;
  return { game, a, b, put, view, threat, win };
}

test('a double-strike grant at unchanged power is lethal by life or commander damage', () => {
  for (const commander of [false, true]) {
    const { game, a, b, put, threat, win } = duel();
    const attacker = put(a, 4, [], commander);
    if (commander) b.commanderDamage[attacker.iid] = 13;
    else b.life = 8;
    game.recalc();
    assert.equal(threat().immediateLethal, 0);
    assert.ok(win() < 55);
    attacker.cur.kw.add('double strike');
    assert.equal(threat().immediateLethal, 1);
    assert.equal(win(), 55, 'the earlier evaluation must not mask the extra damage step');
    attacker.cur.kw.delete('double strike');
    assert.equal(threat().immediateLethal, 0);
    assert.ok(win() < 55);
  }
});

test('past commander damage alone, a defender, and a different partner do not imply lethal', () => {
  const { game, a, b, put, threat, win } = duel();
  const first = put(a, 2, [], true, 'command');
  put(a, 4, [], true);
  b.commanderDamage[first.iid] = 20;
  game.recalc();
  assert.equal(threat().immediateLethal, 0);
  assert.equal(threat().commanderLethal, 20, 'prior pressure is retained');
  assert.ok(win() < 55);
  a.command.pop();
  first.zone = 'battlefield';
  game.battlefield.push(first);
  game.recalc();
  first.cur.kw.add('defender');
  assert.equal(threat().immediateLethal, 0);
  first.cur.kw.delete('defender');
  assert.equal(threat().immediateLethal, 1);
});

test('combined partner damage is optional, counted by owner, and agrees with actual combat', async () => {
  const { game, a, b, put, view, threat, win } = duel();
  const first = put(a, 2, [], true, 'command');
  const second = put(a, 3, [], true);
  b.commanderDamage[first.iid] = 12;
  b.commanderDamage[second.iid] = 6;
  game.recalc();
  const official = view();
  assert.equal(threat().immediateLethal, 0);
  assert.ok(win() < 55);
  assert.equal(MTG.botLethalAttackReady(game, a), null);
  assert.equal(MTG.assessAttackAssignment(game, a, second, b).commanderLethal, false);
  game.houseRules.sumPartnerDamage = true;
  assert.equal(threat().immediateLethal, 1);
  assert.equal(win(), 55);
  assert.ok(MTG.evaluateState(official, a.idx).immediateWinPotential < 55);
  assert.equal(MTG.botLethalAttackReady(game, a), b);
  assert.equal(MTG.assessAttackAssignment(game, a, second, b).commanderLethal, true);
  assert.equal(b.commanderDamage[second.iid], 6, 'forecast preserves live damage');
  second.attacking = b;
  game.combat = { attackers: [second] };
  await game.combatDamage(a, 'normal');
  assert.equal(b.commanderDamage[second.iid], 9);
  assert.equal(b.lost, true);
  assert.equal(game.winner, a);
});

for (const type of ['infect', 'toxic', 'commander']) {
  test('wide-board defense keeps a small ' + type + ' finisher in the block search', async () => {
    const { game, a, b, put } = duel();
    const attackers = Array.from({ length: 24 }, () => put(a, 2));
    const threat = put(a, 1, type === 'infect' ? ['infect'] : [], type === 'commander');
    if (type === 'toxic') threat.def.toxic = 1;
    if (type === 'commander') b.commanderDamage[threat.iid] = 20;
    else b.poison = 9;
    attackers.push(threat);
    const blocker = put(b, 1);
    b.life = 65;
    game.phase = 'combat';
    game.step = 'blockers';
    for (const attacker of attackers) attacker.attacking = b;
    game.combat = { attackers };
    game.recalc();
    const blocks = await b.controller.decide(game, { type: 'blockers', player: b, attackers, potential: [blocker] });
    assert.equal(blocks.length, 1);
    assert.equal(blocks[0].attacker.iid, threat.iid);
    assert.equal(game.aiDecisionLog.at(-1).fallback, false);
    blocker.blocking = threat.iid;
    threat.blockedBy = [blocker];
    threat.wasBlocked = true;
    await game.combatDamage(a, 'normal');
    assert.equal(b.lost, false);
    assert.equal(b.life, 17);
  });
}

test('the AI only shortcuts the first main phase for a legal, unprevented finish', () => {
  const { game, a, b, put } = duel();
  const attacker = put(a, 5);
  b.life = 5;
  game.recalc();
  assert.equal(MTG.botLethalAttackReady(game, a), b);
  game.untilEffects.push({ kind: 'preventAllCombat', expires: 'eot' });
  assert.equal(MTG.botLethalAttackReady(game, a), null);
  game.untilEffects.pop();
  attacker.cur.attackGroupRestrictions = [cards => cards.length > 1];
  assert.equal(MTG.botLethalAttackReady(game, a), null);
  attacker.cur.attackGroupRestrictions = [];
  game.canLoseGame = player => player !== b;
  assert.equal(MTG.botLethalAttackReady(game, a), null);
  const attacks = MTG.generateLegalActions(MTG.createBotPlayerView(game, a.idx,
    { type: 'attackers', player: a, eligible: [attacker], opponents: [b], forced: [] }));
  assert.ok(attacks.some(action => action.assignments.length === 1));
  assert.ok(attacks.every(action => action._survivalScore < 1_000_000));
});

test('a small reach blocker behind sixteen ground creatures still stops a flying finisher', async () => {
  const { game, a, b, put } = duel();
  const attacker = put(a, 5, ['flying']);
  b.life = 5;
  const potential = Array.from({ length: 16 }, () => put(b, 3));
  const reach = put(b, 1, ['reach']);
  potential.push(reach);
  game.recalc();
  game.phase = 'combat';
  game.step = 'blockers';
  attacker.attacking = b;
  game.combat = { attackers: [attacker] };
  const blocks = await b.controller.decide(game, { type: 'blockers', player: b, attackers: [attacker], potential });
  assert.equal(game.aiDecisionLog.at(-1).fallback, false);
  assert.deepEqual(Array.from(blocks, pair => pair.blocker.iid), [reach.iid]);
  assert.ok(game.blockDeclarationLegal([attacker], blocks));
  reach.blocking = attacker.iid;
  attacker.blockedBy = [reach];
  attacker.wasBlocked = true;
  await game.combatDamage(a, 'normal');
  assert.equal(b.life, 5);
  assert.equal(b.lost, false);
});

test('the attack forecast respects a legal pair of small blockers for evasive menace', () => {
  const { game, a, b, put } = duel();
  const attacker = put(a, 5, ['shadow', 'menace']);
  b.life = 5;
  for (let i = 0; i < 18; i++) put(b, 4);
  put(b, 1, ['shadow']);
  game.recalc();
  assert.equal(MTG.botLethalAttackReady(game, a), b, 'one blocker cannot stop menace');
  const second = put(b, 1, ['shadow']);
  game.recalc();
  assert.equal(MTG.botLethalAttackReady(game, a), null, 'joint block prevents lethal');
  const plans = MTG.generateLegalActions(MTG.createBotPlayerView(game, a.idx,
    { type: 'attackers', player: a, eligible: [attacker], opponents: [b], forced: [] }));
  assert.ok(plans.some(plan => plan.assignments.length));
  assert.ok(plans.every(plan => plan._survivalScore < 1_000_000));
  second.tapped = true;
  assert.equal(MTG.botLethalAttackReady(game, a), b, 'block eligibility is reevaluated each decision');
});

test('a small skulk blocker is kept even when all stronger blockers can cover another attacker', async () => {
  const { game, a, b, put } = duel();
  const ground = put(a, 3);
  const infector = put(a, 1, ['infect', 'skulk']);
  const attackers = [ground, infector];
  const potential = Array.from({ length: 18 }, () => put(b, 5));
  const small = put(b, 1);
  potential.push(small);
  b.poison = 9;
  game.recalc();
  game.phase = 'combat';
  game.step = 'blockers';
  game.combat = { attackers };
  for (const card of attackers) card.attacking = b;
  const blocks = await b.controller.decide(game, { type: 'blockers', player: b, attackers, potential });
  assert.ok(blocks.some(pair => pair.blocker === small && pair.attacker === infector));
  assert.ok(game.blockDeclarationLegal(attackers, blocks));
  assert.equal(game.aiDecisionLog.at(-1).fallback, false);
});

test('a tapped blocker with an active blocking permission prevents false lethal', () => {
  const { game, a, b, put } = duel();
  const attacker = put(a, 5);
  const blocker = put(b, 1);
  b.life = 5;
  blocker.tapped = true;
  game.recalc();
  assert.equal(MTG.botLethalAttackReady(game, a), b);
  blocker.cur.tappedCanBlockV43 = true;
  assert.ok(game.canBlock(blocker, attacker));
  assert.equal(MTG.botLethalAttackReady(game, a), null);
});

test('block eligibility stays local to the declaration and is reused across beam branches', t => {
  const { game, a, b, put } = duel();
  const attackers = Array.from({ length: 4 }, () => put(a, 3));
  const potential = Array.from({ length: 24 }, () => put(b, 3));
  game.phase = 'combat';
  game.step = 'blockers';
  game.combat = { attackers };
  for (const card of attackers) card.attacking = b;
  game.recalc();
  const canBlock = t.mock.method(game, 'canBlock');
  const plans = () => MTG.generateLegalActions(MTG.createBotPlayerView(game, b.idx,
    { type: 'blockers', player: b, attackers, potential }), { difficulty: 'hard' });
  assert.ok(plans().some(plan => plan.assignments.length));
  assert.ok(canBlock.mock.callCount() <= 4 * potential.length * attackers.length,
    'legality should not be recomputed for every branch of the plan search');
  for (const card of attackers) card.cur.kw.add('flying');
  assert.ok(plans().every(plan => plan.assignments.length === 0), 'a later decision sees the new evasion');
});

test('named AI styles recognize separate poison, life and commander finishes', () => {
  const { game, a, b, put, view } = duel();
  a.deck = MTG.DECKS['Quick Draw'];
  const card = put(a, 1, ['infect'], true);
  game.recalc();
  for (const [style, mode] of Object.entries({ jimmy: 'ALPHA', josh: 'CLOSE', olivia: 'AMBUSH',
    rachel: 'FINISH', post: 'SHOWTIME' })) {
    a.controller = new MTG.AIController(a, { style, difficulty: 'normal' });
    b.life = 1;
    b.poison = 0;
    b.commanderDamage = {};
    assert.notEqual(MTG.getAIStyleMode(game, a, view()), mode, style + ' must not count infect as life loss');
    b.poison = 9;
    assert.equal(MTG.getAIStyleMode(game, a, view()), mode);
    b.poison = 0;
    b.commanderDamage[card.iid] = 20;
    assert.equal(MTG.getAIStyleMode(game, a, view()), mode);
  }
});

test('style scoring reuses the same combat estimates within one decision only', async t => {
  const { game, a, b, put } = duel();
  a.deck = MTG.DECKS['Quick Draw'];
  a.controller = new MTG.AIController(a, { style: 'jimmy', difficulty: 'normal' });
  const eligible = Array.from({ length: 6 }, () => put(a, 2));
  game.recalc();
  game.phase = 'combat';
  game.step = 'attackers';
  const views = t.mock.method(MTG, 'createBotPlayerView');
  const decide = () => MTG.chooseBotAction({ gameState: game, botPlayerId: a.idx, forceSearch: false,
    actionWindow: { type: 'attackers', player: a, eligible, opponents: [b], forced: [] } });
  const first = await decide();
  assert.notEqual(first.log.mode, 'ALPHA');
  assert.ok(views.mock.callCount() <= 3, 'a full table snapshot per candidate would slow down combat');
  const before = views.mock.callCount();
  b.life = 12;
  const next = await decide();
  assert.equal(next.log.mode, 'ALPHA');
  assert.ok(views.mock.callCount() > before);
  assert.equal(next.action.assignments.length, 6);
});
