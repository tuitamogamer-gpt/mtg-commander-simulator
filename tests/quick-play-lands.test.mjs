import test from 'node:test';
import assert from 'node:assert/strict';
import { decisionTable } from './helpers/ui-decision-fixtures.mjs';

function hand() {
  const { ui, game, me, rival, put, root } = decisionTable();
  const card = put('Mountain', 'hand');
  const q = { type: 'main', player: me, phase: 'main1', lands: game.playableLands(me), casts: [], acts: [] };
  ui.pending = { q };
  ui.quickPlayLands = true;
  const offered = () => ui.canQuickPlayLand(game, card, q);
  return { ui, game, me, rival, root, card, q, offered };
}

test('quick-play needs an unambiguous current main-phase land in our hand', () => {
  const { ui, game, me, rival, card, q, offered } = hand();
  assert.equal(offered(), true);
  for (const [obj, key, value] of [
    [ui, 'quickPlayLands', false], [q, 'type', 'priority'], [q, 'player', rival],
    [game, 'turnPlayer', rival], [game, 'phase', 'combat'], [game, 'stack', [{}]],
    [game, 'gameOver', true], [me, 'lost', true], [card, 'zone', 'exile'],
    [q, 'lands', []], [q, 'lands', [card, card]], [q, 'casts', [{ card }]],
    [q, 'acts', [{ card, cycling: true }]], [card, 'oracleFaces', { faces: [] }],
    [card, 'def', { ...card.def, oracleFace: 'front' }],
  ]) {
    const before = obj[key];
    obj[key] = value;
    assert.equal(offered(), false, key);
    obj[key] = before;
  }
  game.phase = q.phase = 'main2';
  assert.equal(offered(), true);
  ui.liveSession = { room: { phase: 'paused' } };
  assert.equal(offered(), false);
  ui.liveSession.room.phase = 'running';
  assert.equal(offered(), true);
  ui.liveSession.sending = true;
  assert.equal(offered(), false);
});

test('the shortcut submits the current action only and rechecks the local land limit', () => {
  const { ui, root, game, me, card, q } = hand();
  const sent = [];
  ui.submitAction = (action, question) => sent.push({ action, question });
  ui.addQuickLandActions(root, game, card, q);
  const play = root.querySelector('.quick-land-play');
  const click = () => play.onclick({ stopPropagation() {} });
  ui.pending.q = { ...q };
  click();
  ui.pending.q = q;
  me.landsPlayed = game.landPlayLimit(me);
  click();
  me.landsPlayed = 0;
  card.zoneVersion++;
  click();
  card.zoneVersion--;
  assert.equal(sent.length, 0);
  click();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].action.kind, 'land');
  assert.equal(sent[0].action.card, card);
  assert.equal(sent[0].question, q);
  play.remove();
  click();
  assert.equal(sent.length, 1);
});
