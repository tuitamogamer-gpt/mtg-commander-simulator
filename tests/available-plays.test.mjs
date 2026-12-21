import test from 'node:test';
import assert from 'node:assert/strict';
import {decisionTable, until} from './helpers/ui-decision-fixtures.mjs';

function table() {
  const f = decisionTable();
  const {ui, game, root, document} = f;
  ui.renderArena = function () {
    root.replaceChildren();
    if (this.sheet) root.appendChild(this.renderCardSheet(game));
    else if (this.quickMenuOpen) root.appendChild(this.renderQuickMenu(game));
    else if (this.pending || this.react) root.appendChild(this.renderDecisionModal(game) || this.renderPromptBar(game));
  };
  let keydown;
  document.addEventListener = (type, callback) => { if (type === 'keydown') keydown = callback; };
  document.querySelector = selector => selector === '#game' ? root : root.querySelector(selector);
  ui.initKeys();
  f.key = (key, repeat = false, target = document.body) => keydown({key, target, repeat, preventDefault() {}});
  return f;
}

test('the plays panel inspects and restores a real land decision, then plays once and refreshes available spells', async () => {
  const {ui, game, me, put, root, key} = table();
  const land = put('Mountain', 'hand'), ring = put('Sol Ring', 'hand');
  const phase = game.mainPhase(me);
  await until(() => !!ui.pending);
  const original = ui.pending;
  const trigger = root.querySelector('.plays-open');
  assert.equal(trigger.getAttribute('aria-label'), 'Show 1 play available now');
  trigger.click();
  const stale = root.querySelector('.plays-action');
  root.querySelector('.plays-inspect').click();
  assert.equal(ui.sheet.card, land);
  key('Escape');
  assert.equal(ui.pending, original);
  assert.equal(ui.quickMenuOpen, 'plays');
  stale.click();
  assert.equal(ui.pending, original);
  root.querySelector('.plays-action').click();
  await until(() => ui.pending && ui.pending !== original);
  assert.equal(land.zone, 'battlefield');
  assert.equal(me.landsPlayed, 1);
  assert.ok(ui.pending.q.casts.some(entry => entry.card === ring));
  trigger.click();
  assert.equal(ui.quickMenuOpen, false);
  key('p');
  assert.match(root.querySelector('.plays-inspect').textContent, /Sol Ring/);
  assert.match(root.querySelector('.plays-action').textContent, /Cast/);
  key('p', true);
  assert.equal(ui.quickMenuOpen, 'plays');
  key('P');
  key('Enter', true);
  assert.equal(ui.pending.q.type, 'main');
  root.querySelector('.pbtn.primary').click();
  await phase;
  assert.equal(ring.zone, 'hand');
});

test('a response from the list preserves the exact offered route while the player has priority', async () => {
  const {ui, game, me, put, root, key} = table();
  const card = put('Opt', 'exile');
  const alt = {free: true};
  const q = {type: 'priority', player: me, casts: [{card, from: 'exile', alt}], acts: []};
  ui.prioMode = 'auto';
  let result;
  ui.openReactWindow(game, q, answer => { result = answer; });
  key('p');
  assert.equal(ui.react.q, q);
  root.querySelector('.plays-action').click();
  assert.equal(result.kind, 'cast');
  assert.equal(result.card, card);
  assert.equal(result.alt, alt);
  assert.equal(result.from, 'exile');
  assert.equal(ui.react, null);
  assert.equal(ui.pending, null);
});

test('only the current Live offer and zone version may submit an activation', async () => {
  const {ui, game, me, put, root, key} = table();
  const card = put('Cryptbreaker');
  const entry = {card, onlineAction: 'act:1', label: 'Create a Zombie'};
  const q = {type: 'main', player: me, lands: [], casts: [], acts: [entry]};
  ui.liveSession = {room: {phase: 'running'}, prepareRender() {}, renderControls() {}};
  const answer = me.controller.decide(game, q);
  key('p', false, {tagName: 'INPUT'});
  assert.ok(!ui.quickMenuOpen);
  key('p');
  const act = root.querySelector('.plays-action');
  for (const [obj, key, value] of [
    [ui.liveSession, 'sending', true], [ui.liveSession.room, 'phase', 'paused'],
    [ui.liveSession.room, 'protocolMismatch', true], [game, 'lastResortPaused', true],
    [card, 'zoneVersion', card.zoneVersion + 1], [q, 'acts', []], [ui.pending, 'q', {...q}],
  ]) {
    const was = obj[key];
    obj[key] = value;
    act.click();
    assert.equal(ui.quickMenuOpen, 'plays', key);
    obj[key] = was;
  }
  act.click();
  const action = await answer;
  assert.equal(action.kind, 'activate');
  assert.equal(action.entry, entry);
});

test('a hidden face never contributes artwork or a name to the list', () => {
  const {ui, me, rival, put, root, key} = table();
  const card = put('Sol Ring', 'exile', rival);
  card.faceDown = true;
  ui.pending = {q: {type: 'main', player: me, acts: [{card, label: 'Return Sol Ring'}]}};
  key('p');
  assert.match(root.textContent, /Face-down card/);
  for (const node of root.descendants()) {
    assert.doesNotMatch([node.innerHTML, ...node.attributes.values()].join(' '), /sol[ -]ring/i);
  }
});

test('no plays left is explicit, and holding Space cannot end the next phase', () => {
  const {ui, root, me, key} = table();
  const q = {type: 'main', player: me, acts: [], casts: [], lands: []};
  ui.pending = {q};
  ui.render();
  assert.equal(root.querySelector('.plays-open'), null);
  assert.match(root.textContent, /no plays available/);
  key('p');
  key(' ', true);
  assert.ok(!ui.quickMenuOpen);
  assert.equal(ui.pending.q, q);
});

test('duplicate cast routes retain their own labels, costs and offer identity', async () => {
  const {ui, game, me, put, root, key} = table();
  const card = put('Opt', 'exile');
  const casts = [{card, from: 'exile', alt: {label: 'Alternate option'}}, {card, from: 'exile', alt: {free: true}}];
  const answer = me.controller.decide(game, {type: 'main', player: me, casts, acts: [], lands: []});
  key('p');
  const [first, second] = root.querySelectorAll('.plays-action');
  assert.match(first.textContent, /Alternate option/);
  assert.match(second.textContent, /free/);
  second.click();
  assert.equal((await answer).alt, casts[1].alt);
  assert.equal(ui.pending, null);
});
