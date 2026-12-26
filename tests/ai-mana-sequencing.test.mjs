import test from 'node:test';
import assert from 'node:assert/strict';
import { loadStartupEngine } from './helpers/load-engine.mjs';
import { aiIsolationFingerprint } from './helpers/run-ai-adversarial-games.mjs';

const { MTG: M } = loadStartupEngine();

function position(board, hand) {
  const game = new M.Game({ seed: 11, paced: false });
  const bot = game.addPlayer('AI', M.DECKS['Reap the Tides'], null, true);
  const other = game.addPlayer('Other', M.DECKS['Draconic Destruction'], null, true);
  for (const player of [bot, other]) player.controller = new M.AIController(player);
  bot.aiStyle = 'balanced';
  bot.colorIdentity = ['R', 'U', 'G'];
  bot.deckName = bot.deck.name;
  game.turnPlayer = bot;
  game.turnNo = board.length * 4 + 1;
  game.phase = 'main1';
  game.step = 'main';
  for (const [zone, names] of [['battlefield', board], ['hand', hand], ['library', Array(15).fill('Forest')]]) {
    for (const name of names) {
      assert.ok(M.DEFS[name], name);
      const card = new M.CardInst(M.DEFS[name], bot);
      card.zone = zone;
      card.sick = false;
      (zone === 'battlefield' ? game : bot)[zone].push(card);
    }
  }
  game.recalc();
  async function pick(forceSearch, difficulty = 'normal') {
    const before = aiIsolationFingerprint(game);
    const result = await M.chooseBotAction({
      gameState: game, botPlayerId: bot.idx, seed: 12, difficulty, forceSearch, budgetMs: 0,
      actionWindow: { type: 'main', phase: game.phase, player: bot, lands: game.playableLands(bot),
        casts: game.castableList(bot), acts: game.activatableList(bot) },
    });
    assert.equal(aiIsolationFingerprint(game), before, 'planning changed the actual game');
    assert.equal(result.action.kind, 'land');
    return result.action.card;
  }
  return { game, bot, pick };
}

for (const [board, hand, expected, playable] of [
  [[], ['Island', 'Forest', 'Llanowar Elves'], 'Forest', 'Llanowar Elves'],
  [['Island'], ['Mountain', 'Forest', 'Sakura-Tribe Elder'], 'Forest', 'Sakura-Tribe Elder'],
  [['Forest'], ['Mountain', 'Island', 'Coiling Oracle'], 'Island', 'Coiling Oracle'],
  [[], ['Mountain', 'Command Tower', 'Llanowar Elves'], 'Command Tower', 'Llanowar Elves'],
  [['Island'], ['Temple of Mystery', 'Forest', 'Sakura-Tribe Elder'], 'Forest', 'Sakura-Tribe Elder'],
  [[], ['Forest', 'Thornwood Falls', 'Sakura-Tribe Elder'], 'Thornwood Falls'],
  [[], ['Simic Growth Chamber', 'Forest', 'Sakura-Tribe Elder'], 'Forest'],
  [[], ['Simic Growth Chamber', 'Thornwood Falls', 'Growth Spiral'], 'Thornwood Falls'],
  [[], ['Coral Atoll', 'Forest', 'Growth Spiral'], 'Forest'],
  [['Forest'], ['Coral Atoll', 'Simic Guildgate', 'Cultivate'], 'Simic Guildgate'],
  [['Island'], ['Swamp', 'Forest', 'Feed the Swarm', 'Llanowar Elves'], 'Forest', 'Llanowar Elves'],
  [[], ['Dryad Arbor', 'Forest', 'Llanowar Elves'], 'Forest', 'Llanowar Elves'],
  [['Island'], ['Forest', 'Island', 'Counterspell'], 'Island'],
  [['Island'], ['Forest', 'Command Tower', 'Counterspell'], 'Command Tower'],
]) {
  test('quick ranking and search choose ' + expected + ' from ' + hand.join(', '), async () => {
    const { game, bot, pick } = position(board, hand);
    const quick = await pick(false);
    assert.equal(quick.name, expected);
    assert.equal(await pick(true), quick);
    assert.equal(await game.playLand(bot, quick), true);
    if (playable) assert.ok(game.castableList(bot).some(entry => entry.card.name === playable));
    if (hand.includes('Counterspell')) {
      const card = bot.hand.find(c => c.name === 'Counterspell');
      assert.ok(game.canPayMana(bot, game.spellCost(bot, card, {from:'hand'}), {card}));
    }
    if (expected === 'Thornwood Falls') assert.equal(quick.tapped, true);
  });
}

test('a tapped Island cannot supply a pip, and restricted mana is not blanket fixing', async () => {
  const { game, bot, pick } = position(['Island'], ['Secluded Courtyard', 'Forest', 'Llanowar Elves', 'Counterspell']);
  game.battlefield[0].tapped = true;
  for (const difficulty of ['easy', 'normal', 'hard']) assert.equal((await pick(false, difficulty)).name, 'Forest');
  assert.equal(bot.pool.U || 0, 0);
});

test('a mass mana grant preserves the only flying blocker without replaying combat for every payment', t => {
  const {game, bot} = position(['Citanul Hierophants', 'Serra Angel', ...Array(12).fill('Llanowar Elves')], []);
  const flyer = game.battlefield[1];
  const enemy = new M.CardInst(M.DEFS['Serra Angel'], game.players[1]);
  enemy.zone = 'battlefield';
  enemy.sick = false;
  game.battlefield.push(enemy);
  bot.life = 1;
  game.recalc();
  const sources = [...new Set(game.manaSources(bot).map(s => s.card))];
  assert.ok(sources.includes(flyer) && sources.length >= 13);
  const before = aiIsolationFingerprint(game);
  let checks = 0;
  const canBlock = game.canBlock.bind(game);
  game.canBlock = (...args) => { checks++; return canBlock(...args); };
  const order = M.botManaTapOrder(game, bot, sources, [sources[0]]);
  assert.equal(order.length, sources.length - 1);
  assert.ok(!order.includes(sources[0]));
  assert.equal(new Set(order).size, order.length);
  assert.equal(order.at(-1), flyer);
  assert.equal(aiIsolationFingerprint(game), before);
  t.diagnostic('Block legality checks: ' + checks);
  assert.ok(checks > 0 && checks < 200, 'block legality checks: ' + checks);
});
