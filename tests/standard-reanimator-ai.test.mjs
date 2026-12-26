import assert from 'node:assert/strict';
import test from 'node:test';
import {loadEngine} from './helpers/load-engine.mjs';

const M = loadEngine();
await M.ensureFullCatalog();
M.installStandardCards();

function fixture() {
  const deck = M.StandardDecks.presets.find(d => d.id === 'standard-orzhov-reanimator');
  const game = new M.Game({format: 'standard', seed: 32, paced: false});
  const [bot, rival] = ['Bot', 'Rival'].map(name => {
    const player = game.addPlayer(name, deck, null, true);
    player.controller = new M.AIController(player, {difficulty: 'normal'});
    return player;
  });
  game.turnPlayer = bot;
  game.turnNo = 6;
  game.phase = 'main1';
  game.step = 'main';
  function put(name, zone = 'hand', owner = bot) {
    const card = new M.CardInst(M.DEFS[name], owner);
    card.zone = zone;
    (zone === 'battlefield' ? game.battlefield : owner[zone]).push(card);
    game.recalc();
    return card;
  }
  for (const land of ['Swamp', 'Swamp', 'Swamp', 'Swamp', 'Plains', 'Plains']) put(land, 'battlefield');
  const removal = put('Bitter Triumph');
  const threat = put('Valgavoth, Terror Eater');
  const victim = put('Serra Angel', 'battlefield', rival);
  async function cast(spell) {
    assert.equal(await game.castSpell(bot, spell), true);
    await game.flushTriggers();
    while (game.stack.length) await game.resolveTop();
    assert.ok(!game.log.some(entry => entry.msg.includes('AI V2 fallback')));
  }
  return {game, bot, rival, put, removal, threat, victim, cast};
}

for (const name of ['Rite of the Moth', 'Zombify']) {
  test(`Bitter Triumph discards a large creature to return with ${name}`, async () => {
    const {bot, put, removal, threat, victim, cast} = fixture();
    const spell = put(name);
    // With no spare land the ordinary bot would pay life. With a spare
    // land it would normally keep its most expensive creature.
    const spare = name === 'Rite of the Moth' ? put('Plains') : null;
    await cast(removal);
    assert.equal(bot.life, 20);
    assert.equal(victim.zone, 'graveyard');
    assert.equal(threat.zone, 'graveyard');
    assert.equal(spell.zone, 'hand');
    if (spare) assert.equal(spare.zone, 'hand');
    await cast(spell);
    assert.equal(threat.zone, 'battlefield');
    assert.equal(threat.ctrl, bot);
  });
}

test('a return to hand or a graveyard exile effect does not encourage discarding Valgavoth', async () => {
  for (const locked of [false, true]) {
    const {bot, rival, put, removal, threat, cast} = fixture();
    put(locked ? 'Zombify' : 'Raise Dead');
    if (locked) put('Rest in Peace', 'battlefield', rival);
    put('Plains');
    await cast(removal);
    assert.ok(bot.hand.includes(threat));
  }
});

test('the fallback controller follows the same payment plan and respects the offered discard pool', () => {
  const {game, bot, put, removal, threat} = fixture();
  const spell = put('Zombify'), spare = put('Plains');
  assert.equal(bot.controller.chooseOption(game, {
    type: 'chooseOption', aiHint: {kind: 'bitterTriumphCost', card: removal},
    options: [{key: 'life'}, {key: 'discard'}],
  }), 'discard');
  const pick = from => bot.controller.chooseCards(game, {
    type: 'chooseCards', from, min: 1, max: 1, aiHint: {kind: 'addlDiscard', card: removal},
  })[0];
  assert.equal(pick([spare, spell, threat]), threat);
  assert.equal(pick([spare]), spare);
});
