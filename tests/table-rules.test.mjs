// The bracket check of a decklist, and what the room contract refuses at a
// table the server plays. No server or thread is needed for either.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine } from './helpers/load-engine.mjs';

const MTG = loadEngine();
const deck = (...cards) => ({ name: 'Test list', commander: 'Krenko, Mob Boss', cards: cards.map(name => ({ n: 1, name })) });

test('a deck report names the cards that decide the bracket', () => {
  const plain = MTG.deckTableReport(MTG.DECKS['Elven Council']);
  assert.equal(plain.minimum, 2);
  assert.equal(MTG.bracketProblems(plain, 2).length, 0);
  assert.equal(MTG.bracketProblems(plain, 0).length, 0, 'any bracket refuses nothing');

  const seedborn = MTG.deckTableReport(MTG.DECKS['Abzan Armor']);
  assert.ok(seedborn.gameChangers.includes('Seedborn Muse'));
  assert.match(MTG.bracketProblems(seedborn, 2).join(' '), /Game Changer/);

  const defs = {
    'Exquisite Blood': { types: ['Enchantment'], oracle: 'Whenever an opponent loses life, you gain that much life.' },
    'Sanguine Bond': { types: ['Enchantment'], oracle: 'Whenever you gain life, target opponent loses that much life.' },
    'Time Warp': { types: ['Sorcery'], oracle: 'Target player takes an extra turn after this one.' },
    Armageddon: { types: ['Sorcery'], oracle: 'Destroy all lands.' },
  };
  const loop = MTG.deckTableReport(deck('Exquisite Blood', 'Sanguine Bond'), defs);
  assert.equal(loop.combos.length, 1);
  assert.match(MTG.bracketProblems(loop, 2).join(' '), /Two-card combo/);
  assert.equal(MTG.deckTableReport(deck('Exquisite Blood'), defs).combos.length, 0, 'half a combo is not a combo');
  assert.deepEqual([...MTG.deckTableReport(deck('Armageddon'), defs).landDenial], ['Armageddon']);
  assert.deepEqual([...MTG.deckTableReport(deck('Time Warp'), defs).extraTurns], ['Time Warp']);
});

test('a server table keeps its shuffle, its lists and its engine actions to itself', () => {
  const L = MTG.onlineGameLogic;
  const decks = ['Elven Council', 'Doom Prevails', 'Turtle Power'];
  const commanders = [['Galadriel, Elven-Queen'], ['Doctor Doom, King of Latveria'], ['Heroes in a Half Shell']];
  let state = L.setup(['ana'], { playerCount: 3, table: { public: true, name: 'Evening pod', clock: 60, dropIn: true } });
  const act = (who, action) => { const check = L.validateAction(state, action, who); assert.ok(check.ok, check.error); state = L.applyAction(state, action, who); };
  const refused = (who, action) => { const check = L.validateAction(state, action, who); assert.equal(check.ok, false, `${who}: ${action.type}`); return check.error; };
  assert.ok(L.serverRun(state));

  act('iva', { type: 'join', name: 'Iva' });
  act('ana', { type: 'configureSeat', seat: 2, kind: 'bot' });
  act('ana', { type: 'configure', seat: 2, deckId: decks[2], commanderNames: commanders[2], ready: true });
  act('iva', { type: 'configure', deckId: decks[1], commanderNames: commanders[1], name: 'Iva', ready: true });
  act('ana', { type: 'configure', deckId: decks[0], commanderNames: commanders[0], name: 'Ana', ready: true });
  refused('iva', { type: 'start', seed: 4242 });
  refused('zoran', { type: 'takeSeat', seat: 2 });
  act('ana', { type: 'start', seed: 4242 });

  for (const who of ['ana', 'iva', 'zoran']) assert.ok(!JSON.stringify(L.viewFor(state, who)).includes('4242'), `${who} never sees the shuffle`);
  assert.equal(L.viewFor(state, L.ENGINE_PLAYER).settings.seed, 4242);

  for (const who of ['ana', 'iva', 'zoran']) for (const type of ['seatToBot', 'engineReset', 'abortStart', 'finish', 'decisionCancel', 'sync'])
    refused(who, { type, seat: 1, winnerSeat: 0 });
  refused('iva', { type: 'resumeSeat' });
  refused('iva', { type: 'takeSeat', seat: 2 });
  assert.match(refused('zoran', { type: 'takeSeat', seat: 1 }), /taken/);
  act('zoran', { type: 'takeSeat', seat: 2, name: 'Zoran' });
  assert.equal(state.seats[2].kind, 'human');
  act('iva', { type: 'leaveSeat' });
  assert.equal(state.seats[1].kind, 'bot');
  act(L.ENGINE_PLAYER, { type: 'seatToBot', seat: 2 });
  assert.equal(state.seats[2].botHeld, true);
  act('zoran', { type: 'resumeSeat' });
  assert.ok(!state.seats[2].botHeld);
});
