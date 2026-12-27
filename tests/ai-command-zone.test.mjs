import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEngine } from './helpers/load-engine.mjs';

const MTG = loadEngine();

function add(game, owner, name, zone = 'battlefield') {
  const card = new MTG.CardInst(MTG.DEFS[name], owner);
  card.zone = zone;
  card.ctrl = owner;
  card.sick = false;
  if (zone === 'hand') owner.hand.push(card);
  else game.battlefield.push(card);
  return card;
}

function fixture(style) {
  const game = new MTG.Game({ seed: 71, paced: false });
  const bot = game.addPlayer('Bot', MTG.DECKS['Quick Draw'], null, true);
  const rival = game.addPlayer('Rival', MTG.DECKS['Elven Council'], { decide: async () => null }, false);
  bot.deckName = 'Quick Draw';
  bot.controller = new MTG.AIController(bot, { style, difficulty: 'hard' });
  game.turnPlayer = bot;
  game.turnNo = 8;
  game.phase = 'main1';
  game.step = 'main';
  return { game, bot, rival };
}

// Every pair is castable in the same position. The crew policy and its
// underlying core must actually choose different spells, even with search off.
const decisions = {
  ashlen: ['Inferno Titan', 'Beast Whisperer'],
  beky: ['Swiftfoot Boots', 'Sol Ring'],
  craig: ['Ichor Rats', 'Phyrexian Arena'],
  diaz: ['Bloodthirsty Blade', 'Mind Stone'],
  gaurav: ['Beast Within', 'Lightning Greaves'],
  jake: ['Krenko, Mob Boss', 'Phyrexian Arena'],
  jamie: ['Goblin Bombardment', 'Vampire Nighthawk'],
  jon: ['Rite of Replication', 'Loxodon Warhammer'],
  jordan: ['Aerial Extortionist', 'Giant Adephage'],
  karina: ['Swiftfoot Boots', 'Cultivate'],
  kendra: ['Phyrexian Arena', 'Cultivator of Blades'],
  ladee: ['Sun Titan', 'Avenger of Zendikar'],
  lem: ['Arcane Signet', 'Cultivate'],
  manson: ['Zulaport Cutthroat', 'Solemn Simulacrum'],
  murph: ['Vampire Nighthawk', 'Phyrexian Arena'],
  reggie: ['Vampire Nighthawk', 'Mind Stone'],
  sebastian: ['Propaganda', 'Elvish Archdruid'],
  wilson: ['Dauntless Escort', 'Thragtusk'],
};

for (const [style, [favorite, alternative]] of Object.entries(decisions)) {
  test(style + ' makes a different paid spell choice from its core archetype', async () => {
    const { game, bot, rival } = fixture(style);
    for (const land of ['Plains', 'Swamp', 'Mountain', 'Island', 'Forest']) {
      add(game, bot, land);
      add(game, bot, land);
    }
    add(game, rival, 'Stormcatch Mentor');
    add(game, bot, 'Llanowar Elves');
    add(game, bot, favorite, 'hand');
    add(game, bot, alternative, 'hand');
    game.recalc();
    const casts = game.castableList(bot).filter(entry => entry.from === 'hand');
    assert.equal(new Set(casts.map(entry => entry.card)).size, 2);
    const choose = async key => {
      bot.aiStyle = key;
      const result = await MTG.chooseBotAction({
        gameState: game, botPlayerId: bot.idx, difficulty: 'hard', seed: 4, forceSearch: false,
        actionWindow: { type: 'main', player: bot, casts, acts: [], lands: [], phase: 'main1' },
      });
      assert.equal(result.log.fallback, false);
      assert.equal(result.action.kind, 'cast');
      return result;
    };
    const member = MTG.COMMAND_ZONE_CREW[style];
    const core = await choose(member.core);
    const named = await choose(style);
    assert.equal(core.action.card.name, alternative);
    assert.equal(named.action.card.name, favorite);
    assert.equal(named.log.skill, member.skill.id);
    assert.equal(named.log.mode, member.plan);
    assert.ok(named.log.scoreBreakdown.crewPlan > 0);
    const custom = MTG.registerAISkill({ schema: 'commander-ai-skill/v1', id: 'test-' + style,
      name: 'My ' + style, description: 'Untuned base style', baseStyle: style });
    const inherited = await choose(custom);
    assert.equal(inherited.action.card.name, favorite);
    assert.equal(inherited.log.mode, named.log.mode);
    assert.equal(inherited.log.scoreBreakdown.crewPlan, named.log.scoreBreakdown.crewPlan);
  });
}

test('crew modes respond to danger and public lethal, including blockers', () => {
  const { game, bot, rival } = fixture('murph');
  game.recalc();
  assert.equal(MTG.getAIStyleMode(game, bot), 'SETUP');
  bot.life = 7;
  assert.equal(MTG.getAIStyleMode(game, bot), 'RECOVER');
  rival.life = 3;
  add(game, bot, 'Serra Angel');
  game.recalc();
  assert.equal(MTG.getAIStyleMode(game, bot), 'FINISH');
  add(game, rival, 'Serra Angel');
  game.recalc();
  assert.equal(MTG.getAIStyleMode(game, bot), 'RECOVER');
});

test('a spell that forbids regeneration does not count as a protective answer', () => {
  assert.equal(MTG.inferCardSemantics(MTG.DEFS.Putrefy).roles.includes('protection'), false);
});

test('legacy Random games keep their draw order and new replays include the crew', () => {
  const options = {
    humanDeck: 'Doom Prevails', aiDecks: ['Counter Intelligence', 'Quick Draw', 'Deep Clue Sea'],
    aiStyles: ['random', 'random', 'random'], humanController: () => ({ decide: async () => null }),
    seed: 26082637, paced: false,
  };
  const bots = game => Array.from(game.players).filter(p => p.isAI)
    .sort((a, b) => a.onlineSeat - b.onlineSeat).map(p => p.aiStyle);
  const current = MTG.newGame(options);
  const legacy = MTG.newGame({ ...options, aiStylePoolVersion: 1 });
  assert.deepEqual(bots(legacy), ['teaser', 'rachel', 'passive']);
  assert.ok(bots(current).some(key => MTG.COMMAND_ZONE_CREW[key]));
  assert.equal(legacy.rnd(), current.rnd());
  for (const [game, version] of [[legacy, 1], [current, 2]]) {
    const save = MTG.buildAccountSave(game, { deck: options.humanDeck, ai: 3, ...options }, [], 'match-crew-test-0001');
    assert.equal(MTG.validateAccountSave(save).setup.aiStylePoolVersion, version);
    const bundle = MTG.buildDebugBundle(game, {});
    if (version === 1) delete bundle.reproduction.aiStylePoolVersion;
    const replay = MTG.parseDebugBundle(bundle);
    assert.equal(replay.aiStylePoolVersion, version);
    assert.deepEqual(bots(MTG.newGame({ ...options, aiStylePoolVersion: replay.aiStylePoolVersion })), bots(game));
  }
});

test('Karina pays for Equipment through the Stack and values the equipped attack', async () => {
  const { game, bot, rival } = fixture('karina');
  const creature = add(game, bot, 'Serra Angel');
  const boots = add(game, bot, 'Swiftfoot Boots', 'hand');
  add(game, bot, 'Cultivate', 'hand');
  for (let index = 0; index < 4; index++) add(game, bot, 'Forest');
  game.recalc();
  const move = await bot.controller.decide(game, {
    type: 'main', player: bot, phase: 'main1', casts: game.castableList(bot), acts: [], lands: [],
  });
  assert.equal(move.kind, 'cast');
  assert.equal(move.card, boots);
  assert.ok(await game.castSpell(bot, boots, move));
  assert.equal(game.stack.length, 0);
  assert.equal(boots.zone, 'battlefield');
  assert.equal(game.lands(bot).filter(card => card.tapped).length, 2);
  game.phase = 'combat';
  game.step = 'attackers';
  const attackBonus = async () => {
    const result = await MTG.chooseBotAction({ gameState: game, botPlayerId: bot.idx, seed: 4, forceSearch: false,
      actionWindow: { type: 'attackers', player: bot, eligible: [creature], opponents: [rival], forced: [] } });
    assert.equal(result.log.fallback, false);
    assert.equal(result.action.assignments[0].card, creature);
    return result.log.scoreBreakdown.crewPlan;
  };
  const before = await attackBonus();
  await game.attach(boots, creature);
  assert.ok(await attackBonus() > before);
});

test('the crew and custom variants keep their own thresholds for the same political deal', () => {
  const { game, bot, rival } = fixture('wilson');
  game.addPlayer('Third', MTG.DECKS['Doom Prevails'], null, true);
  for (const player of game.players) player.turnsStarted = 3;
  MTG.initDiplomacy(game, true);
  add(game, rival, 'Inferno Titan');
  add(game, bot, 'Stormcatch Mentor');
  game.recalc();
  const clause = (actor, beneficiary) => ({
    type: 'no_attack', state: 'proposed', actorId: actor.idx, beneficiaryId: beneficiary.idx,
  });
  const offer = { fromId: rival.idx, toId: bot.idx, request: clause(bot, rival), offer: clause(rival, bot) };
  const evaluate = style => {
    bot.aiStyle = style;
    return MTG.evaluateDiplomacyProposal(game, offer, bot).math;
  };
  const custom = MTG.registerAISkill({ schema: 'commander-ai-skill/v1', id: 'crew-deal', name: 'My guard',
    description: 'Same political priorities', baseStyle: 'wilson' });
  const guard = evaluate('wilson');
  assert.equal(evaluate(custom).threshold, guard.threshold);
  assert.ok(evaluate('craig').threshold > guard.threshold);
});
