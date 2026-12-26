// Measure the cost of stricter keeps on real Commander hands. The initial
// seven are recorded before the first AI decision so paired runs can verify
// the deal independently of the number of later shuffles.
import assert from 'node:assert/strict';
import {loadStartupEngine} from '../tests/helpers/load-engine.mjs';
import {assertGameStateInvariants} from '../tests/helpers/game-state-invariants.mjs';

const count = Number(process.argv[2] ?? 20);
assert.ok(Number.isSafeInteger(count) && count > 0);
const {MTG: M} = loadStartupEngine();
const names = Object.keys(M.DECKS).filter(name => !M.DECKS[name].custom).sort();
const rows = [];
for (let i = 0; i < names.length * count; i++) {
  const deck = names[i % names.length];
  const seed = 326120 + i;
  const game = new M.Game({seed, paced: false, maxTurns: 20});
  const bot = game.addPlayer('Bot', M.DECKS[deck], null, true);
  game.addPlayer('Opponent', M.DECKS[names[(i + 1) % names.length]], null, true);
  bot.deckName = deck;
  const ai = new M.AIController(bot, {difficulty: 'normal', style: 'balanced'});
  const row = {deck, seed, redraws: 0};
  const namesOfHand = () => Array.from(bot.hand, c => c.name);
  bot.controller = ai;
  const decide = ai.decide.bind(ai);
  ai.decide = async (g, q) => {
    if (q.type === 'mulligan') row.initial ??= namesOfHand();
    const result = await decide(g, q);
    if (q.type === 'mulligan' && result) row.redraws++;
    return result;
  };
  game.buildDeck(bot, M.DECKS[deck], M.DEFS);
  game.turnPlayer = bot;
  await game.openingHand(bot);
  assert.equal(row.initial.length, 7);
  assert.equal(assertGameStateInvariants(game, deck + ' ' + seed).cards, 100);
  assert.ok(!game.log.some(entry => /AI V2 fallback/i.test(entry.msg)));
  assert.equal(bot.hand.length, 7 - Math.max(0, row.redraws - 1));
  row.kept = namesOfHand();
  row.lands = bot.hand.filter(c => c.is('Land')).length;
  rows.push(row);
}
function counts(key) {
  const numbers = Array(8).fill(0);
  for (const row of rows) numbers[key(row)]++;
  return numbers;
}
const summary = {
  decks: names.length, hands: rows.length,
  keptInitial: rows.filter(r => !r.redraws).length,
  redraws: rows.reduce((n, r) => n + r.redraws, 0),
  cardsKept: counts(r => r.kept.length), landsKept: counts(r => r.lands),
};
console.log(JSON.stringify({summary,rows}));
