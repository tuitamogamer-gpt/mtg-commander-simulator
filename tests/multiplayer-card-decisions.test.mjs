import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine } from './helpers/load-engine.mjs';
import * as room from '../logic.js';

const M = loadEngine();

test('a Live guest can choose and order cards held aside by Cream of the Crop', async () => {
  const game = new M.Game({ seed: 42, paced: false });
  const host = game.addPlayer('Host', {}, null, false);
  const guest = game.addPlayer('Guest', {}, null, false);
  host.onlineSeat = 0;
  guest.onlineSeat = 1;
  game.turnPlayer = guest;

  const cards = ['Island', 'Forest', 'Swamp', 'Mountain'].map(name => {
    const card = new M.CardInst(M.DEFS[name], guest);
    card.zone = 'library';
    guest.library.push(card);
    return card;
  });
  const model = new M.OnlineArenaView();
  let requests = 0;
  guest.controller = M.remoteControllerFor(guest, {
    async requestDecision({ descriptor }) {
      assert.equal(descriptor.error, undefined, 'the original legal order must be accepted');
      model.update(JSON.parse(JSON.stringify(M.onlineGameViewFor(game, guest))), guest.onlineSeat);
      const question = model.decision(JSON.parse(JSON.stringify(descriptor)));
      assert.equal(question.from.length, requests ? 2 : 3);
      const choices = requests++ ? [cards[3], cards[1]] : [cards[2]];
      return choices.map(card => {
        const visible = question.from.find(option => option.iid === card.iid);
        assert.equal(visible.name, card.name);
        return `c:${visible.iid}`;
      });
    },
  });

  await M.DEFS['Cream of the Crop'].triggers[0].run({ g: game, you: guest, data: { card: { power: 3 } } });
  assert.equal(requests, 2);
  assert.deepEqual(Array.from(guest.library), [cards[3], cards[1], cards[0], cards[2]]);
});

test('refresh retains only the original library choices that are still current', () => {
  const game = new M.Game({ seed: 42, paced: false });
  const player = game.addPlayer('Player', {}, null, false);
  const cards = ['Island', 'Forest', 'Swamp'].map(name => {
    const card = new M.CardInst(M.DEFS[name], player);
    card.zone = 'library';
    return card;
  });
  const [held, moved, missing] = cards;
  player.library.push(missing);
  const question = { type: 'chooseCards', from: cards, min: 1, max: 1 };
  const descriptor = M.onlineDecisionDescriptor(game, question, player, 'order');
  moved.zoneVersion++;
  player.library.pop();
  for (const stale of [moved, missing]) {
    assert.throws(() => M.hydrateOnlineDecision(game, question, descriptor, [`c:${stale.iid}`]), /changed zones/);
  }
  const refreshed = M.refreshOnlineQuestion(game, question, player, descriptor);
  assert.deepEqual(Array.from(refreshed.from), [held]);
});

test('the complete Oracle name choice fits a Live room and returns the chosen name to the host', async () => {
  const game = new M.Game({ seed: 42, paced: false });
  game.addPlayer('Host', {}, null, false).onlineSeat = 0;
  const guest = game.addPlayer('Guest', {}, null, false);
  guest.onlineSeat = 1;
  let state = room.setup(['host', 'guest'], { playerCount: 2 });
  for (const [id, deckId] of [['host', 'Abzan Armor'], ['guest', 'Elven Council']]) {
    state = room.applyAction(state, id, { type: 'configure', deckId });
  }
  state = room.applyAction(state, 'host', { type: 'start', seed: 42 });
  const model = new M.OnlineArenaView();
  guest.controller = M.remoteControllerFor(guest, {
    async requestDecision({ descriptor, question }) {
      const wire = JSON.parse(JSON.stringify(descriptor));
      assert.ok(question.options.length > 35_000);
      assert.ok(JSON.stringify(wire).length < 2_000, 'the entire pinned catalog is one range');
      const request = { type: 'decisionRequest', decision: wire };
      assert.equal(room.validateAction(state, 'host', request).ok, true);
      state = room.applyAction(state, 'host', request);

      model.update(JSON.parse(JSON.stringify(M.onlineGameViewFor(game, guest))), guest.onlineSeat);
      const displayed = model.decision(wire);
      assert.equal(displayed.searchableChoices, true);
      assert.equal(displayed.options.length, question.options.length);
      const selected = displayed.options.find(option => option.label === 'Grizzly Bears');
      const answer = { type: 'decisionResponse', decisionId: descriptor.id, response: selected.key };
      assert.equal(room.validateAction(state, 'guest', answer).ok, true);
      assert.throws(() => M.hydrateOnlineDecision(game, question, descriptor, 1.5), /Choose a name/);
      assert.throws(() => M.hydrateOnlineDecision(game, question, descriptor, question.options.length), /maximum/);
      return selected.key;
    },
  });
  const result = await M.OracleV22Permanents.chooseName(game, { name: 'Pithing Needle' }, guest);
  assert.equal(result, 'Grizzly Bears');
});

test('filtered name choices preserve order, additional names and catalog revision', () => {
  const game = new M.Game({ seed: 42, paced: false });
  const guest = game.addPlayer('Guest', {}, null, false);
  const names = M.OracleV22Permanents.choices('land').slice(0, 60).reverse();
  names.splice(20, 0, 'Custom name outside the pinned catalog');
  const q = { type: 'chooseOption', searchableChoices: true, aiHint: { kind: 'cardName' },
    options: names.map(key => ({ key, label: key })) };
  const descriptor = JSON.parse(JSON.stringify(M.onlineDecisionDescriptor(game, q, guest, 'lands')));
  const model = new M.OnlineArenaView();
  const displayed = model.decision(descriptor);
  assert.deepEqual(Array.from(displayed.options, option => option.label), Array.from(names));
  assert.equal(M.hydrateOnlineDecision(game, q, descriptor, 20), names[20]);
  descriptor.cardNames.revision = 'old-catalog';
  assert.throws(() => model.decision(descriptor), /same game version/);
});

test('a malformed name list leaves the previous Live decision and card references intact', () => {
  const game = new M.Game({ seed: 42, paced: false });
  const guest = game.addPlayer('Guest', {}, null, false);
  const names = M.OracleV22Permanents.choices('any').slice(0, 60);
  const q = { type: 'chooseOption', searchableChoices: true, aiHint: { kind: 'cardName' },
    options: names.map(key => ({ key, label: key })) };
  const descriptor = M.onlineDecisionDescriptor(game, q, guest, 'names');
  const model = new M.OnlineArenaView(), current = model.decision(descriptor);
  const limit = M.OracleV22CardNames.entries.length;
  for (const [choices, max] of [
    [[limit], 0], [[[1, 0]], 1], [[[0.5, 2]], 1], [[{}], 0], [[null], 0],
    [[[1, 2, 3]], 2], [[[0, 2], [2, 3]], 4], [['Duplicate', 'Duplicate'], 1],
    [[[0, limit - 1], [0, limit - 1]], limit * 2 - 1], [[[0, 2]], 3], [[[0, 2]], 1],
  ]) {
    const broken = { ...descriptor, cardNames: { ...descriptor.cardNames, choices },
      legal: { kind: 'number', min: 0, max }, objects: [{ token: 'c:9999', iid: 9999 }] };
    assert.throws(() => model.decision(broken), /Invalid card name choices/);
    assert.equal(model.currentQuestion, current);
    assert.equal(model.byIid(9999), null);
  }
});

test('Live manual mana preview respects the previously chosen hybrid color', async () => {
  const game = new M.Game({seed: 42, paced: false});
  game.addPlayer('Host', {}, null, false).onlineSeat = 0;
  const guest = game.addPlayer('Guest', {}, null, false);
  guest.onlineSeat = 1;
  guest.manualMana = true;
  game.turnPlayer = guest;
  const [forest, island] = ['Forest', 'Island'].map(name => {
    const card = new M.CardInst(M.DEFS[name], guest);
    card.zone = 'battlefield';
    game.battlefield.push(card);
    return card;
  });
  game.recalc();
  const types = [];
  guest.controller = M.remoteControllerFor(guest, {
    async requestDecision({question, descriptor}) {
      types.push(question.type);
      if (question.type === 'chooseOption') return 'G';
      assert.equal(question.type, 'chooseManaSources');
      const preview = card => M.onlineDecisionPreview(game, question, descriptor, {cards: ['c:' + card.iid]}).valid;
      assert.equal(preview(island), false, 'blue cannot pay the announced green cost');
      assert.equal(preview(forest), true);
      return {cards: ['c:' + forest.iid]};
    },
  });
  assert.equal(await game.payMana(guest, M.parseCost('{G/U}'), null), true);
  assert.deepEqual(types, ['chooseOption', 'chooseManaSources']);
  assert.equal(forest.tapped, true);
  assert.equal(island.tapped, false);
});
