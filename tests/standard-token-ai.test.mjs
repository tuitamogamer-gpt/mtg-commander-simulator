import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEngine } from './helpers/load-engine.mjs';

const M = loadEngine();
await M.ensureFullCatalog();
M.installStandardCards();

function duel(difficulty = 'normal') {
  const game = new M.Game({format: 'standard', seed: 32, paced: false});
  const [bot, rival] = ['Bot', 'Rival'].map(name => {
    const player = game.addPlayer(name, {name, format: 'standard', standardArchetype: 'midrange', cards: []}, null, true);
    player.controller = new M.AIController(player, {difficulty});
    return player;
  });
  game.turnPlayer = bot;
  game.turnNo = 4;
  game.phase = 'main1';
  game.step = 'main';
  const put = (name, zone = 'battlefield', owner = bot) => {
    const card = new M.CardInst(M.DEFS[name], owner);
    card.zone = zone;
    card.sick = false;
    (zone === 'battlefield' ? game.battlefield : owner[zone]).push(card);
    game.recalc();
    return card;
  };
  const enter = async name => {
    const card = put(name, 'hand');
    await game.move(card, 'battlefield');
    await game.flushTriggers();
    while (game.stack.length) await game.resolveTop();
    return card;
  };
  const main = () => ({
    type: 'main', player: bot, phase: game.phase, lands: [], casts: [], acts: game.activatableList(bot, false),
  });
  return {game, bot, rival, put, enter, main};
}

for (const difficulty of ['easy', 'normal', 'hard']) {
  test(`Standard ${difficulty} activates a Map from Cartographer's Companion and explores with a ready attacker`, async () => {
    const {game, bot, put, enter, main} = duel(difficulty);
    const land = put('Plains');
    const attacker = put('Savannah Lions');
    const angel = put('Serra Angel');
    angel.sick = true;
    const top = put('Serra Angel', 'library');
    await enter("Cartographer's Companion");
    const map = game.bf().find(card => card.hasSub('Map'));
    assert.ok(map?.isToken);
    const action = await bot.controller.decide(game, main());
    assert.equal(action.kind, 'activate');
    assert.equal(action.entry.card, map);
    assert.equal(await game.activateAbility(bot, action.entry), true);
    while (game.stack.length) await game.resolveTop();
    assert.ok(land.tapped);
    assert.equal(game.bf().includes(map), false);
    assert.equal(attacker.counters['+1/+1'], 1);
    assert.equal(angel.counters['+1/+1'], undefined);
    assert.equal(bot.library.at(-1), top);
    assert.equal(game.log.some(entry => entry.msg.includes('AI V2 fallback')), false);
  });
}

test('Map exploration takes a revealed land and the fallback planner agrees on the attacker', async () => {
  const {game, bot, put, main} = duel();
  put('Plains');
  const angel = put('Serra Angel');
  angel.tapped = true;
  const attacker = put('Savannah Lions');
  put('Negate', 'library');
  const top = put('Forest', 'library');
  const [map] = await game.makeTokens('map', bot);
  const {entry} = bot.controller.mainAction(game, main());
  assert.equal(entry.card, map);
  const spec = entry.ability.targets[0];
  const candidates = game.legalTargets(spec, map, bot);
  const [target] = bot.controller.chooseTargets(game, {type: 'chooseTargets', src: map, spec,
    ability: entry.ability, aiHint: spec.aiHint, candidates, min: 1, max: 1});
  assert.equal(target, attacker);
  assert.equal(await game.activateAbility(bot, entry), true);
  while (game.stack.length) await game.resolveTop();
  assert.equal(bot.hand[0], top);
  assert.equal(attacker.counters['+1/+1'], undefined);
});

test('a Map can explore with a newly cast creature and keep the last nonland for the next draw', async () => {
  const {game, bot, put, enter, main} = duel();
  const last = put('Ornithopter', 'library');
  const explorer = await enter("Cartographer's Companion");
  assert.equal(main().acts.length, 0, 'the bot cannot activate a Map without mana');
  put('Plains');
  await game.mainPhase(bot);
  assert.equal(explorer.counters['+1/+1'], 1);
  assert.equal(bot.library.at(-1), last);
  assert.equal(bot.controller.chooseOption(game, {
    type: 'chooseOption', aiHint: {kind: 'explore', card: last}, options: [{key: 'top'}, {key: 'gy'}],
  }), 'top');
});

test('a Standard bot spends its inline Mutagen before combat on its own attacker', async () => {
  const {game, rival, put, enter, bot} = duel();
  put('Island');
  const target = put('Savannah Lions');
  const opposing = put('Serra Angel', 'battlefield', rival);
  await enter('Crustacean Commando');
  await game.mainPhase(bot);
  assert.equal(target.counters['+1/+1'], 1);
  assert.equal(opposing.counters['+1/+1'], undefined);
  assert.equal(game.bf().some(card => card.hasSub('Mutagen')), false);
});

test('Map and Mutagen stay on the board with only opposing creatures to help', async () => {
  const {game, bot, rival, put, main} = duel();
  put('Plains');
  put('Serra Angel', 'battlefield', rival);
  await game.makeTokens('map', bot);
  await game.makeTokens('mutagen', bot);
  const q = main();
  assert.ok(q.acts.some(e => e.card.hasSub('Mutagen')));
  assert.ok(!q.acts.some(e => e.card.hasSub('Map')));
  assert.equal((await bot.controller.decide(game, q)).kind, 'done');
  assert.equal(bot.controller.mainAction(game, q).kind, 'done');
});

for (const token of ['clue', 'blood']) {
  test(`a Standard bot avoids drawing from an empty library with a ${token} token`, async () => {
    const {game, bot, put, main} = duel();
    put('Island');
    put('Island');
    if (token === 'blood') put('Island', 'hand');
    const [card] = await game.makeTokens(token, bot);
    const q = main();
    assert.ok(q.acts.some(e => e.card === card));
    assert.equal((await bot.controller.decide(game, q)).kind, 'done');
    assert.equal(bot.controller.mainAction(game, q).kind, 'done');
  });
}
