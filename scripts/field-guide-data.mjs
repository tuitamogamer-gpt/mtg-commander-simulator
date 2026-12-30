import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describeList, examine, studyHand } from '../src/field/analysis.js';
import { loadStartupEngine } from '../tests/helpers/load-engine.mjs';

export const slugify = value => value.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f'’]/g,'')
  .replace(/&/g,' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const pairings = [
  [31, 28, 'Dragons or flying tempo?', 'Use the same two rivals for both games. With Draconic Destruction, note when you can attack with two Dragons. With First Flight, count the attacks you can make before the first Dragon lands.'],
  [29, 32, 'A graveyard engine or a token army?', 'Make a plan for the turn after a board wipe. Grave Danger can turn the graveyard into another hand. Token Triumph wants a way to make several bodies from a single card.'],
  [31, 25, 'Two ways to build a Dragon turn', 'With Atarka, reach combat with another Dragon already in play. In Temur Roar, ask what a single large creature can do the turn it enters. Compare the mana you need before the first meaningful attack.'],
  [32, 15, 'Which tokens can you afford to lose?', 'Count your creatures twice, first as attackers and then as resources. A spare Squirrel may be worth more to an engine than it deals in combat. Emmara rewards finding another way to tap her safely.'],
  [14, 27, 'Sequencing a multi-spell turn', 'Write down your first three spells and their targets before casting anything. Compare which spell gets the biggest benefit from being cast second, and which player can still respond.'],
  [124, 125, 'Dinosaurs or Merfolk?', 'Compare what each list does with its first six mana. Can Explorers of the Deep make attacks matter before Veloci-Ramp-Tor gets its first attack trigger? Replay the same matchup from the other seat.'],
  [117, 140, 'Colorless or five-color Eldrazi?', 'For each opener, separate total mana from the colors it can actually pay. Mark the first turn you could cast your commander. Count a missed color separately from a missed land.'],
  [101, 102, 'Two artifact engines', 'Ask which artifacts can trade in combat or go to the graveyard without costing you the next turn. Compare the best copy target for Mishra with the number of artifacts left to grow an Urza Construct.'],
  [29, 80, 'Two takes on Zombies', 'When you attack, identify a Zombie you would trade and a creature you need to protect. Then check how each commander turns a graveyard or a death into another resource.'],
  [136, 139, 'What counts as a useful land?', 'Read the type line and abilities of your first three lands. Desert Bloom cares which lands can leave the battlefield, while Tricky Terrain asks what a land can become or copy.'],
];

function makeTable(U, code) {
  const pod = U.decodeQuickMatch(code);
  return U.newGame({ ...pod, humanDeck:pod.deck, humanCommanders:U.defaultCommanders(U.DECKS[pod.deck], U.DEFS),
    humanController:() => ({}), seed:Number(pod.seed), paced:true, maxTurns:200 });
}

// Use the real engine's first decision. Select a first-seat example to avoid
// another seat's mulligan changing the random stream before the human draw.
export async function firstHand(U, code) {
  const g = makeTable(U, code);
  const p = g.players[0];
  if (p.isAI) return null;
  const done = new Error('Hand recorded');
  let cards;
  p.controller.decide = async (game, question) => {
    assert.equal(question.type, 'mulligan');
    // A double-faced card is shown by its front name at the table, while
    // the source list can use "front // back". Preserve its list identity.
    cards = p.hand.map(c => p.deck.cards.find(row => U.DEFS[row.name] === c.def)?.name
      || p.deck.cards.find(row => U.DEFS[row.name].name === c.name)?.name || c.name);
    throw done;
  };
  try { await g.start(); } catch (err) { if (err !== done) throw err; }
  assert.equal(cards?.length, 7);
  return cards;
}

const codes = JSON.parse(readFileSync(new URL('./field-deals.json', import.meta.url)));
async function opening(U, index, list, cards) {
  const code = codes[list.name];
  assert.equal(U.decodeQuickMatch(code)?.deck, list.name);
  const hand = await firstHand(U, code);
  assert.ok(hand?.every(c => list.library.some(card => card.name === c)), list.name);
  const study = studyHand(hand.map(c => cards.get(c)), list.library);
  return { hand, code, study };
}

export async function fieldGuideData() {
  const { MTG:U } = loadStartupEngine();
  const trials = JSON.parse(readFileSync(new URL('../assets/menu/turn-trials.json', import.meta.url)));
  const cards = new Map(), decks = [];
  for (const [index, [name, face, box]] of U.DAILY_DECKS.entries()) {
    const deck = U.DECKS[name], guide = U.DECK_GUIDES[name], meta = U.DECK_META[name];
    const leaders = U.defaultCommanders(deck, U.DEFS);
    const list = describeList(U, name, leaders, cards);
    const stats = examine(list);
    const original = U.deckManaCurve(deck);
    assert.deepEqual([...original.bins], stats.curve, name);
    assert.ok(Math.abs(original.average - stats.avg) < 1e-9, name);
    assert.equal(original.lands, stats.lands, name);
    const { hand, code, study } = await opening(U, index, list, cards);
    const trial = trials.find(row => row.deck === name);
    const slug = slugify(name);
    const art = U.cardImageURL(leaders[0], 'art') || box;
    assert.ok(art.startsWith('./assets/cards/'), name);
    const keys = guide.keys.map(key => {
      assert.ok(deck.cards.some(row => row.name === key), name + ' / ' + key);
      return cards.get(key);
    });
    assert.ok(trial, name);
    decks.push({ index, name, slug, url:'/decks/'+slug+'/', leaders, art:art.slice(1),
      meta, guide, route:U.DECK_GUIDE_ROUTES[guide.route], keys, stats, hand, study, code, list,
      trial: { turn:trial.turn, opponent:trial.opponent, goal:trial.goal, kind:trial.kind }, replay:Math.floor(index/4)+1,
      play:'/?match='+code, challenge:'/?practice=turns&trial='+encodeURIComponent(name) });
  }
  assert.equal(new Set(decks.map(d => d.slug)).size, 180);
  const pairs = pairings.map(([a,b,question,task]) => ({
    a:decks[a], b:decks[b], question, task, url:'/compare/'+decks[a].slug+'-vs-'+decks[b].slug+'/',
  }));
  return { cards, decks, pairs };
}
