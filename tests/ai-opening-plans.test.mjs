import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEngine } from './helpers/load-engine.mjs';

const M = loadEngine();
const expensive = ['Stormtide Leviathan', 'Shipbreaker Kraken', 'Scourge of Fleets', 'Tromokratis'];
const levels = ['easy','normal','hard'];

function opening(names) {
  const game = new M.Game({seed:71, paced:false, maxTurns:40});
  const player = game.addPlayer('Bot', M.DECKS['Reap the Tides'], null, true);
  const opponent = game.addPlayer('Opponent', M.DECKS['Draconic Destruction'], null, true);
  player.colorIdentity = ['G','U'];
  player.deckName = 'Reap the Tides';
  game.turnPlayer = player;
  player.controller = new M.AIController(player);
  function add(name, owner, zone) {
    assert.ok(M.DEFS[name],name);
    const card = new M.CardInst(M.DEFS[name], owner);
    card.ctrl = owner;
    card.zone = zone;
    owner[zone].push(card);
    return card;
  }
  for (const name of names) add(name,player,'hand');
  add('Aesi, Tyrant of Gyre Strait',player,'command');
  async function decide(q, difficulty='normal') {
    const answer = await M.chooseBotAction({
      gameState:game, botPlayerId:player.idx, actionWindow:{player,...q}, difficulty, seed:23,
    });
    return M.unwrapBotDecisionAction(answer.action);
  }
  return {game,player,opponent,add,decide};
}

const free = {type:'mulligan', free:true, mulls:0};
const bottom = n => ({type:'bottomCards',n});

test('an opening needs distinct payable mana, not just two lands and a low mana value', async () => {
  for (const [first, second, spell, redraw] of [
    ['Forest','Forest','Counterspell',true],
    ['Island','Command Tower','Counterspell',false],
    ['Forest','Command Tower','Counterspell',true],
    ['Forest','Island','Growth Spiral',false],
    ['Forest','Forest','Cultivate',true],
    ['Forest','Simic Growth Chamber','Cultivate',false],
    ['Forest','Temple of the False God','Rampant Growth',true],
    ['Forest','Evolving Wilds','Growth Spiral',false],
    ['Forest','Bala Ged Recovery // Bala Ged Sanctuary','Rampant Growth',false],
    ['Forest','Barkchannel Pathway // Tidechannel Pathway','Growth Spiral',false],
  ]) {
    const {game,player,decide} = opening([first,second,spell,...expensive]);
    const label = [first,second,spell].join(' + ');
    assert.equal(await decide(free),redraw,label);
    assert.equal(player.controller.mulligan(game,{...free,player}),redraw,label);
  }
});

test('a zero-counter mana rock cannot bootstrap a one-land hand', async () => {
  const stranded = opening(['Island', 'Everflowing Chalice', 'Arcane Signet', ...expensive]);
  const live = opening(['Island', 'Everflowing Chalice', 'Sol Ring', ...expensive]);
  assert.equal(await stranded.decide(free), true);
  assert.equal(await live.decide(free), false);
});

test('a single land can support Sol Ring into a Signet, but a rock cannot pay for itself', async () => {
  for (const level of levels) {
    const live = opening(['Forest','Sol Ring','Simic Signet','Cultivate','Growth Spiral',...expensive.slice(0,2)]);
    const stranded = opening(['Forest','Simic Signet','Growth Spiral',...expensive]);
    const wrongColor = opening(['Forest','Sol Ring','Counterspell',...expensive]);
    assert.equal(await live.decide(free,level),false);
    assert.equal(await stranded.decide(free,level),true);
    assert.equal(await wrongColor.decide(free,level),true);
  }
});

test('the redraw threshold accounts for paid London mulligans even though seven cards were dealt', async () => {
  const slow = opening(['Forest','Island','Rampaging Baloths',...expensive]);
  assert.equal(await slow.decide(free),true);
  assert.equal(await slow.decide({...free,free:false,mulls:2}),false);
  const near = opening(['Forest','Forest','Cultivate',...expensive]);
  assert.equal(await near.decide({...free,free:false,mulls:0}),false);
  assert.equal(await near.decide({...free,free:false,mulls:1}),false);
  const offColor = opening(['Forest','Forest','Counterspell',...expensive]);
  assert.equal(await offColor.decide({...free,free:false,mulls:0}),true);
  const empty = opening(['Cultivate','Growth Spiral','Rampant Growth',...expensive]);
  assert.equal(await empty.decide({...free,free:false,mulls:2}),true);
  assert.equal(await empty.decide({...free,free:false,mulls:3}),false);
});

test('a cheap commander gives a slow but well-colored hand an early play', async () => {
  const {player,decide,add} = opening(['Island','Forest','Forest',...expensive]);
  assert.equal(await decide(free),true);
  player.command.length = 0;
  add('Tatyova, Benthic Druid',player,'command');
  assert.equal(await decide(free),true);
  player.command.length = 0;
  add('Thrasios, Triton Hero',player,'command');
  assert.equal(await decide(free),false);
});

test('a flooded hand bottoms excess Forests, preserving Growth Spiral and both colors', async () => {
  const {game,player,decide} = opening(['Forest','Island','Command Tower','Forest','Forest','Growth Spiral','Rampant Growth']);
  const original = player.hand.slice();
  for (const level of levels) {
    const picks = await decide(bottom(2),level);
    assert.deepEqual(Array.from(picks,c => c.name),['Forest','Forest']);
    assert.equal(new Set(picks).size,2);
    assert.ok(picks.every(c => original.includes(c)));
  }
  assert.deepEqual(player.hand,original);
  assert.deepEqual(Array.from(player.controller.bottomCards(game,{...bottom(2),player}),c => c.name),['Forest','Forest']);
});

test('all 21 pairs and 35 triples are considered even at easy difficulty, including the final pair', async () => {
  const {game,player,decide} = opening(['Forest','Island','Command Tower','Sol Ring','Cultivate','Stormtide Leviathan','Tromokratis']);
  for (const [n,count] of [[2,21],[3,35]]) {
    const view = M.createBotPlayerView(game,player.idx,{...bottom(n),player});
    const moves = M.generateLegalActions(view,{difficulty:'easy'});
    assert.equal(moves.length,count);
    assert.ok(moves.every(m => m.picks.length === n && new Set(m.picks).size === n));
  }
  for (const level of levels) {
    assert.deepEqual(Array.from(await decide(bottom(2),level)),Array.from(player.hand.slice(-2)));
  }
});

test('changing private library order and opposing hands cannot change the opening plan', async () => {
  const {player,opponent,decide,add} = opening(['Forest','Island','Growth Spiral','Cultivate','Rampant Growth','Stormtide Leviathan','Tromokratis']);
  for (const name of ['Forest','Rampant Growth','Command Tower']) add(name,player,'library');
  add('Mountain',opponent,'hand');
  const plan = async () => [await decide(free), Array.from(await decide(bottom(2)),c => c.iid)];
  const previous = await plan();
  player.library.reverse();
  opponent.hand.length = 0;
  add('Sol Ring',opponent,'hand');
  assert.deepEqual(await plan(),previous);
  assert.deepEqual(await plan(),previous);
});

test('every precon completes a seeded engine opening with 100 distinct physical cards and no fallback', async () => {
  const decks = Object.values(M.DECKS).filter(deck => !deck.custom);
  assert.ok(decks.length >= 180);
  for (const [index,deck] of decks.entries()) {
    const game = new M.Game({seed:3000 + index, paced:false, maxTurns:20});
    const player = game.addPlayer('Bot',deck,null,true);
    game.addPlayer('Opponent',M.DECKS['Reap the Tides'],null,true);
    player.deckName = deck.name;
    player.controller = new M.AIController(player);
    game.buildDeck(player,deck,M.DEFS);
    game.turnPlayer = player;
    await game.openingHand(player);
    assert.ok(player.hand.length >= 4 && player.hand.length <= 7,deck.name);
    const cards = [...player.hand,...player.command,...player.library];
    assert.equal(cards.length,100,deck.name);
    assert.equal(new Set(cards).size,100,deck.name);
    for (const zone of ['hand','command','library']) assert.ok(player[zone].every(c => c.zone === zone),deck.name);
    assert.ok(!game.log.some(line => line.msg.includes('AI V2 fallback')),deck.name);
  }
});
