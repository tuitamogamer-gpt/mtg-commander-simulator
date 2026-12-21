import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {loadEngine} from './helpers/load-engine.mjs';
import {aiIsolationFingerprint} from './helpers/run-ai-adversarial-games.mjs';
import {assertGameStateInvariants} from './helpers/game-state-invariants.mjs';

const M = loadEngine();
const uiSource = fs.readFileSync(new URL('../src/modules/ui.js', import.meta.url), 'utf8');

// A small DOM for the independent recovery surface. Native card casting,
// payments, human-controller promises and priority are not replaced.
function harness() {
  const listeners = new Map(), frames = [], downloads = [];
  const document = {activeElement: null, addEventListener(type, fn) {listeners.set(type, fn);}};
  class Node {
    constructor(tag) {this.tagName = tag.toUpperCase(); this.children = []; this.attributes = new Map(); this.listeners = new Map(); this.inert = false;}
    appendChild(child) {child.remove(); this.children.push(child); child.parentNode = this; return child;}
    remove() {
      if (this.contains(document.activeElement)) document.activeElement = document.body;
      if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1);
      this.parentNode = null;
    }
    get isConnected() {return this === document.body || !!this.parentNode?.isConnected;}
    setAttribute(key, value) {this.attributes.set(key, String(value));}
    getAttribute(key) {return this.attributes.get(key) ?? null;}
    removeAttribute(key) {this.attributes.delete(key);}
    addEventListener(type, fn) {this.listeners.set(type, fn);}
    contains(node) {return node === this || this.children.some(child => child.contains(node));}
    matches(selector) {
      if (selector.includes(':not(:disabled)') && this.disabled) return false;
      selector = selector.replace(':not(:disabled)', '');
      if (selector.startsWith('[')) {
        const match = /^\[([^=]+)="([^"]+)"\]$/.exec(selector);
        return !!match && this.getAttribute(match[1]) === match[2];
      }
      const parts = selector.split('.'), tag = parts.shift();
      return (!tag || tag.toUpperCase() === this.tagName) && parts.every(cls => String(this.className || '').split(' ').includes(cls));
    }
    descendants() {return this.children.flatMap(child => [child, ...child.descendants()]);}
    querySelectorAll(selector) {
      return this.descendants().filter(node => selector.split(',').some(part => {
        const chain = part.trim().split(' ').reverse();
        if (!node.matches(chain.shift())) return false;
        let parent = node.parentNode;
        return chain.every(ancestor => {
          while (parent && !parent.matches(ancestor)) parent = parent.parentNode;
          if (!parent) return false;
          parent = parent.parentNode; return true;
        });
      }));
    }
    querySelector(selector) {return this.querySelectorAll(selector)[0] || null;}
    focus() {
      for (let node = this; node; node = node.parentNode) if (node.inert) return;
      document.activeElement = this;
    }
    click() {return this.onclick?.();}
  }
  document.body = new Node('body');
  document.activeElement = document.body;
  const arena = document.body.appendChild(new Node('div'));
  document.createElement = tag => new Node(tag);
  document.querySelector = selector => selector === '#game' ? arena : null;
  const UI = {...M};
  vm.runInNewContext(uiSource, {MTG: UI, document, Error, console, setTimeout, clearTimeout, Blob,
    URL: {createObjectURL(blob) {downloads.push(blob); return 'blob:local-test';}, revokeObjectURL() {}},
    requestAnimationFrame: fn => {frames.push(fn);}});
  const ui = Object.assign(Object.create(UI.UI.prototype), {pendings: [], prioMode: 'off', renderArena() {}});
  return {ui, arena, document, frames, downloads, lib: UI, keydown: event => listeners.get('keydown')?.(event)};
}

function table() {
  const h = harness();
  const game = new M.Game({seed: 131025, paced: false});
  const me = game.addPlayer('You', {name: 'Decision recovery'}, null, false);
  const rival = game.addPlayer('Opponent', {name: 'Decision recovery'}, {decide: async (_g, q) => {
    if (q.type === 'priority') return {kind: 'pass'};
    if (q.type === 'orderTriggers') return q.triggers;
    throw Error(`Unexpected opponent decision: ${q.type}`);
  }}, true);
  game.turnPlayer = me; game.turnNo = 7; game.phase = 'main1'; game.step = 'main'; game.speedFactor = 0;
  Object.assign(h.ui, {game, me});
  me.controller = h.ui.controllerFor(me);
  const put = (name, zone = 'battlefield', owner = me) => {
    const card = new M.CardInst(M.DEFS[name], owner);
    card.zone = zone; card.sick = false;
    (zone === 'battlefield' ? game.battlefield : owner[zone]).push(card);
    game.recalc(); return card;
  };
  return {...h, game, me, rival, put};
}

async function until(predicate) {
  for (let n = 0; n < 100; n++) {
    if (predicate()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.ok(predicate(), 'expected native engine decision');
}

function retry(ui) {
  return ui.renderRecoveryOverlay.querySelectorAll('button').find(button => button.getAttribute('data-testid') === 'retry-view').click();
}

test('a failed paid Throne choice render keeps its exact decision alive through repeated view retries', async () => {
  const f = table();
  const mana = Array.from({length: 4}, () => f.put('Wastes'));
  const throne = f.put('Roaming Throne', 'hand');
  const failure = Error('Injected type chooser render failure');
  let fail = true, status = 'pending', entries = 0, search;
  f.ui.renderArena = function () {
    if (this.pending?.q.type !== 'chooseOption') return;
    if (fail) throw failure;
    if (!search) {
      const overlay = f.document.createElement('div'); overlay.className = 'overlay';
      const modal = f.document.createElement('section'); modal.className = 'modal';
      search = f.document.createElement('input'); search.type = 'search';
      f.arena.appendChild(overlay).appendChild(modal).appendChild(search);
    }
    search.focus(); // Matches a dialog focus attempt before inert is restored.
  };
  const emit = f.game.emit;
  f.game.emit = function (event, data, ...rest) {
    if (event === 'etb' && data.card === throne) entries++;
    return emit.call(this, event, data, ...rest);
  };
  const cast = f.game.castSpell(f.me, throne, {from: 'hand'}).then(value => {status = 'resolved'; return value;}, error => {status = 'rejected'; throw error;});
  await until(() => f.ui.renderError);
  const pending = f.ui.pending, overlay = f.ui.renderRecoveryOverlay;
  assert.equal(status, 'pending', 'presentation failure does not reject the native cast continuation');
  assert.equal(pending.q.aiHint.kind, 'chooseType');
  assert.equal(throne.zone, 'battlefield');
  assert.equal(throne.meta.cslType, undefined);
  assert.ok(mana.every(card => card.tapped));
  assert.equal(entries, 0, 'the incomplete as-enters choice has not emitted an ETB');
  assert.equal(f.arena.inert, true);
  assert.equal(f.arena.getAttribute('aria-hidden'), 'true');
  assert.equal(overlay.parentNode, f.document.body, 'recovery renders independently of the failed arena');
  assert.equal(overlay.children[0].getAttribute('role'), 'alertdialog');
  assert.equal(f.document.activeElement.getAttribute('data-testid'), 'retry-view');
  const before = aiIsolationFingerprint(f.game);
  assert.equal(retry(f.ui), false);
  assert.equal(f.ui.pending, pending);
  assert.equal(f.ui.renderRecoveryOverlay, overlay);
  assert.equal(aiIsolationFingerprint(f.game), before, 'Retry view does not repeat an engine action or payment');
  fail = false;
  assert.equal(retry(f.ui), true);
  assert.equal(f.ui.pending, pending, 'the same decision is still unanswered after its view recovers');
  assert.equal(status, 'pending');
  assert.equal(overlay.isConnected, false);
  assert.equal(f.arena.inert, false);
  assert.equal(f.arena.getAttribute('aria-hidden'), null);
  assert.equal(f.document.activeElement, search, 'Retry returns focus to the actual waiting type search after restoring inert');
  f.ui.resolvePending('Ninja');
  assert.equal(await cast, true);
  assert.equal(throne.meta.cslType, 'Ninja');
  assert.equal(entries, 1);
  assert.equal(throne.castMeta.manaSpent, 4);
  assert.equal(f.ui.pending, null);
  assert.equal(f.game.stack.length, 0);
  assertGameStateInvariants(f.game, 'one completed paid Throne entry after presentation recovery');
});

test('a failed native reaction view preserves the original reaction and priority continuation', async () => {
  const f = table();
  f.game.turnPlayer = f.rival;
  f.rival.pool.G = 2;
  const spell = f.put('Grizzly Bears', 'hand', f.rival);
  f.ui.prioMode = 'auto';
  let fail = true, status = 'pending', proceed;
  f.ui.renderArena = function () {
    if (!this.react) return;
    if (fail) throw Error('Injected reaction view failure');
    if (!proceed) {
      const bar = f.document.createElement('div'); bar.className = 'promptbar reacting';
      proceed = f.document.createElement('button');
      f.arena.appendChild(bar).appendChild(proceed);
    }
    proceed.focus();
  };
  const cast = f.game.castSpell(f.rival, spell, {from: 'hand'}).then(value => {status = 'resolved'; return value;}, error => {status = 'rejected'; throw error;});
  await until(() => f.ui.renderError);
  const reaction = f.ui.react, before = aiIsolationFingerprint(f.game);
  assert.equal(status, 'pending');
  assert.equal(spell.zone, 'stack');
  assert.equal(retry(f.ui), false);
  assert.equal(f.ui.react, reaction);
  assert.equal(aiIsolationFingerprint(f.game), before);
  fail = false;
  assert.equal(retry(f.ui), true);
  assert.equal(f.ui.react, reaction);
  assert.equal(status, 'pending');
  assert.equal(f.document.activeElement, proceed, 'Retry restores focus to the original reaction controls');
  f.ui.prioMode = 'off';
  f.ui.skipReactWindow();
  assert.equal(await cast, true);
  assert.equal(spell.zone, 'battlefield');
  assert.equal(f.ui.react, null);
  assertGameStateInvariants(f.game, 'native opposing spell after recovered reaction view');
});

test('queued render failures display recovery and block arena shortcuts without answering a decision', async () => {
  const f = table();
  const q = {type: 'chooseOption', options: [{key: 'Ninja', label: 'Ninja'}]};
  let answered = false;
  const decision = f.me.controller.decide(f.game, q).then(value => {answered = true; return value;});
  const pending = f.ui.pending;
  f.ui.renderArena = () => {throw Error('Injected animation-frame render failure');};
  f.ui.queueRender();
  // The immediate decision render can consume an earlier notification. The
  // queued callback is harmless, but this small RAF double still holds it.
  assert.ok(f.frames.length >= 1);
  while (f.frames.length) assert.doesNotThrow(() => f.frames.shift()());
  assert.equal(f.ui.renderQueued, false);
  assert.equal(f.ui.pending, pending);
  assert.equal(answered, false);
  f.ui.initKeys();
  f.keydown({key: 'Enter', target: f.document.body, defaultPrevented: false});
  assert.equal(answered, false);
  assert.equal(f.ui.pending, pending);
  const dialog = f.ui.renderRecoveryOverlay.children[0];
  const summary = dialog.querySelectorAll('summary')[0];
  summary.focus();
  let prevented = false, stopped = false;
  f.ui.renderRecoveryOverlay.listeners.get('keydown')({key: 'Tab', shiftKey: false,
    preventDefault() {prevented = true;}, stopPropagation() {stopped = true;}});
  assert.equal(prevented, true);
  assert.equal(stopped, true);
  assert.equal(f.document.activeElement.getAttribute('data-testid'), 'retry-view');
  f.ui.renderArena = () => {};
  retry(f.ui);
  f.ui.resolvePending('Ninja');
  assert.equal(await decision, 'Ninja');
});

test('fatal engine errors remain fatal when their presentation also fails', () => {
  const f = table();
  const engineError = Error('Native engine action failed');
  f.ui.renderArena = () => {throw Error('Fatal recovery renderer failed');};
  assert.doesNotThrow(() => f.ui.handleFatal(engineError));
  assert.equal(f.ui.fatalError, engineError);
  assert.ok(f.ui.renderRecoveryOverlay.isConnected);
  assert.equal(f.ui.renderRecoveryCopy.textContent.includes('decision is still waiting'), false);
  assert.equal(retry(f.ui), false);
  assert.equal(f.ui.fatalError, engineError, 'Retry view never clears or retries a failed engine action');
  f.ui.renderArena = () => {};
  assert.equal(retry(f.ui), true);
  assert.equal(f.ui.fatalError, engineError);
  assert.equal(f.ui.renderError, null);
});

test('a stopped game offers a debug snapshot and main menu while preserving the engine error', async () => {
  const f = table();
  f.lib.renderGameState = () => ({mode: 'game', players: []});
  f.ui.toast = () => {};
  f.ui.renderArena = () => {
    f.arena.querySelector('.fatalrecoveryov')?.remove();
    f.arena.appendChild(f.ui.renderFatalRecovery(f.game));
  };
  const error = Error('Native engine action failed');
  f.ui.handleFatal(error);
  const buttons = f.arena.querySelectorAll('button');
  assert.deepEqual(buttons.map(button => button.innerHTML),
    ['Download debug snapshot', 'Main menu']);
  assert.match(f.arena.querySelector('.fatalcopy').innerHTML, /Native engine action failed/);
  buttons[0].click();
  assert.equal(JSON.parse(await f.downloads[0].text()).checkpoint.turn, f.game.turnNo);
  assert.equal(f.ui.fatalError, error);
  assert.ok(f.arena.querySelector('.fatalrecovery'));
  let exited = false;
  f.lib.exitToMainMenu = () => {exited = true;};
  f.arena.querySelectorAll('button').at(-1).click();
  assert.equal(exited, true);
});

test('recovery retains the connected field and ordinary redraws do not move keyboard focus', async () => {
  const f = table();
  const overlay = f.document.createElement('div'); overlay.className = 'overlay';
  const modal = f.document.createElement('section'); modal.className = 'modal';
  const first = f.document.createElement('input'), retained = f.document.createElement('input');
  f.arena.appendChild(overlay).appendChild(modal);
  modal.appendChild(first); modal.appendChild(retained);
  const decision = f.me.controller.decide(f.game, {type: 'chooseOption', options: [{key: 'Ninja', label: 'Ninja'}]});
  retained.focus();
  f.ui.renderArena = () => {throw Error('Retained field render failure');};
  f.ui.render();
  f.ui.renderArena = () => {};
  retry(f.ui);
  assert.equal(f.document.activeElement, retained, 'the same connected field wins over the first input');
  first.focus();
  f.ui.render();
  assert.equal(f.document.activeElement, first, 'ordinary redraws do not steal focus');
  f.ui.resolvePending('Ninja');
  await decision;
});

test('recovery preserves an already inert arena and restores its outer dialog focus', () => {
  const f = harness();
  f.arena.inert = true;
  f.arena.setAttribute('aria-hidden', 'true');
  const external = f.document.body.appendChild(f.document.createElement('input'));
  external.focus();
  f.ui.renderArena = () => {throw Error('View failed under an outer dialog');};
  f.ui.render();
  f.ui.renderArena = () => {};
  retry(f.ui);
  assert.equal(f.arena.inert, true);
  assert.equal(f.arena.getAttribute('aria-hidden'), 'true');
  assert.equal(f.document.activeElement, external);
});

test('optional local debug download includes the presentation failure with private card identities redacted', async () => {
  const f = table();
  f.put('Counterspell', 'hand');
  f.put('Demonic Tutor', 'library');
  f.put('Lightning Bolt', 'hand', f.rival);
  f.put('Bloodline Keeper // Lord of Lineage', 'hand');
  f.lib.renderGameState = () => ({mode: 'game', pending: {type: 'chooseOption', prompt: 'Private choices'}, players: []});
  f.ui.toast = () => {};
  const engineError = Error('Independent engine error');
  f.ui.fatalError = engineError;
  f.ui.renderError = new TypeError('Cannot display Counterspell, Demonic Tutor, Lightning Bolt, Bloodline Keeper or Lord of Lineage');
  f.ui.showRenderRecovery(f.ui.renderError);
  assert.doesNotMatch(f.ui.renderRecoveryDetails.textContent, /Counterspell|Demonic Tutor|Lightning Bolt|Bloodline Keeper|Lord of Lineage/);
  f.ui.downloadDebugSnapshot(f.game);
  const bundle = JSON.parse(await f.downloads[0].text());
  assert.equal(bundle.presentationError.kind, 'presentation');
  assert.equal(bundle.presentationError.name, 'TypeError');
  assert.match(bundle.presentationError.message, /Cannot display \[private card\]/);
  assert.doesNotMatch(JSON.stringify(bundle), /Counterspell|Demonic Tutor|Lightning Bolt|Bloodline Keeper|Lord of Lineage|Private choices/);
  assert.equal(f.ui.fatalError, engineError);
  assert.equal(f.game.renderError, undefined, 'the diagnostic belongs only to the explicitly downloaded local file');
});

function liveTable(isHost, storage = new Map()) {
  const f = table();
  const setup = f.document.createElement('section');
  setup.style = {};
  f.arena.style = {};
  f.arena.dataset = {};
  f.document.body.classList = {add() {}};
  f.document.querySelector = selector => selector === '#game' ? f.arena : selector === '#setup' ? setup : null;
  const room = {you: isHost ? 0 : 1, phase: 'running'};
  const responses = [];
  const client = {
    shareUrl: 'local-test', current: () => room, subscribe: () => () => {},
    async dispatch(action) {responses.push(action);}
  };
  const source = fs.readFileSync(new URL('../src/modules/multiplayer-arena.js', import.meta.url), 'utf8');
  const sessionStorage = {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key)};
  vm.runInNewContext(source, {MTG: f.lib, document: f.document, window: {}, queueMicrotask, console, sessionStorage});
  f.me.onlineSeat = 0;
  f.rival.onlineSeat = 1;
  f.rival.isAI = false;
  const session = f.lib.createOnlineArena({client, ui: f.ui, authority: isHost ? f.game : null,
    bridge: {waitUntilRunning: async () => {}}});
  return {...f, session, room, responses};
}

test('host log bursts share one snapshot and public cues still arrive immediately', () => {
  const f = liveTable(true);
  let projections = 0, notices = 0;
  const snapshot = f.lib.onlineGameViewFor;
  f.lib.onlineGameViewFor = (...args) => {projections++; return snapshot(...args);};
  f.ui.showEffectNotice = () => {notices++;};
  f.session.updateLocal();
  f.game.onEvent = event => f.session.publishEvent(event);
  for (let i = 0; i < 8; i++) f.game.lg('Table update ' + i);
  assert.equal(projections, 1, 'only the initial board has been built');
  assert.equal(f.frames.length, 1);
  f.frames.shift()();
  assert.equal(projections, 2);
  assert.equal(f.ui.game.log.at(-1).msg, 'Table update 7');
  f.game.notifyEffect('A counter was added.', {kind: 'counter'});
  assert.equal(notices, 1);
  assert.equal(projections, 3, 'the cue includes its preceding log entry');
  f.frames.shift()();
  assert.equal(notices, 1);
  assert.equal(projections, 3);
});

test('guest skips repeated boards on consecutive decision receipts but refreshes after a revision gap', () => {
  const f = liveTable(false);
  const send = (revision, type) => f.session.update({...f.room, revision, lastEvent: {type, revision},
    gameView: M.onlineGameViewFor(f.game, f.rival)});
  const update = f.session.game.update.bind(f.session.game);
  let projections = 0;
  f.session.game.update = (...args) => {projections++; return update(...args);};
  send(6, 'sync');
  send(7, 'previewAck');
  assert.equal(projections, 1);
  f.me.life = 12;
  send(9, 'decisionResponse');
  assert.equal(projections, 2);
  assert.equal(f.session.game.players.find(p => p.onlineSeat === 0).life, 12);
  send(10, 'sync');
  assert.equal(projections, 3);
});

test('a failed host snapshot can be retried without rejecting an engine event or losing its next decision', async () => {
  const f = liveTable(true);
  const snapshot = f.lib.onlineGameViewFor;
  f.lib.onlineGameViewFor = () => {throw Error('Snapshot unavailable');};
  f.game.onEvent = event => f.session.publishEvent(event);
  f.game.lg('Host played a land.');
  const choice = f.session.decide(f.game, {type: 'chooseOption', options: [{key: 'yes', label: 'Yes'}]}, f.me);
  await until(() => f.ui.renderError);
  assert.match(f.ui.renderError.message, /Snapshot unavailable/);
  assert.equal(retry(f.ui), false);
  f.lib.onlineGameViewFor = snapshot;
  assert.equal(retry(f.ui), true);
  assert.equal(f.ui.game.log.at(-1).msg, 'Host played a land.');
  assert.equal(f.ui.pending.q.type, 'chooseOption');
  f.ui.resolvePending('yes');
  assert.equal(await choice, 'yes');
  assert.equal(f.game.log.filter(entry => entry.msg === 'Host played a land.').length, 1);
});

test('a guest retries the most recent room snapshot and submits the current decision once', async () => {
  const f = liveTable(false);
  const snapshot = M.onlineGameViewFor(f.game, f.rival);
  const update = f.session.game.update.bind(f.session.game);
  f.session.game.update = () => {throw Error('View update unavailable');};
  const question = {type: 'chooseOption', options: [{key: 'yes', label: 'Yes'}]};
  const incoming = id => ({...f.room, gameView: snapshot,
    pendingDecision: M.onlineDecisionDescriptor(f.game, question, f.rival, id)});
  f.session.update(incoming('first'));
  assert.match(f.ui.renderError.message, /View update unavailable/);
  f.session.update(incoming('current'));
  f.session.game.update = update;
  assert.equal(retry(f.ui), true);
  assert.equal(f.ui.pending.q.onlineDecision.id, 'current');
  f.ui.resolvePending('yes');
  await until(() => !f.session.sending);
  assert.equal(f.responses.length, 1);
  assert.equal(f.responses[0].decisionId, 'current');
  assert.equal(f.responses[0].response, 'yes');
});

test('a guest reconnects to the same blockers, staged cards and combat overview', () => {
  const storage = new Map(), before = liveTable(false, storage);
  const attacker = before.put('Beetleback Chief', 'battlefield', before.me);
  const blocker = before.put('Solemn Simulacrum', 'battlefield', before.rival);
  const question = {type: 'blockers', attackers: [attacker], potential: [blocker], attackingPlayer: before.me};
  const room = {...before.room, gameView: M.onlineGameViewFor(before.game, before.rival),
    pendingDecision: M.onlineDecisionDescriptor(before.game, question, before.rival, 'block')};
  before.session.update(room);
  Object.assign(before.ui.pending, {battlefieldCombat: true, boardPeek: false,
    blockPending: [before.session.game.byIid(blocker.iid)]});
  before.ui.render();
  const after = liveTable(false, storage);
  after.session.update(room);
  assert.equal(after.ui.pending.blockPending[0], after.session.game.byIid(blocker.iid));
  assert.equal(after.ui.pending.battlefieldCombat, true);
  assert.equal(after.ui.pending.boardPeek, false);
});

test('a reconnect through JSONB preserves a block assignment only for the same legal choices', () => {
  const storage = new Map(), before = liveTable(false, storage);
  const attacker = before.put('Beetleback Chief', 'battlefield', before.me);
  const blocker = before.put('Solemn Simulacrum', 'battlefield', before.rival);
  const question = {type: 'blockers', attackers: [attacker], potential: [blocker], attackingPlayer: before.me};
  const decision = M.onlineDecisionDescriptor(before.game, question, before.rival, 'block');
  const room = {...before.room, gameView: M.onlineGameViewFor(before.game, before.rival), pendingDecision: decision};
  before.session.update(room);
  before.ui.pending.assigns.set(before.session.game.byIid(blocker.iid), before.session.game.byIid(attacker.iid));
  before.ui.render();
  // The first view can come from the host's broadcast, the next from PostgreSQL.
  const legal = Object.fromEntries(Object.entries(decision.legal).reverse());
  const restored = liveTable(false, storage);
  restored.session.update({...room, pendingDecision: {...decision, legal}});
  assert.equal(restored.ui.pending.assigns.get(restored.session.game.byIid(blocker.iid)), restored.session.game.byIid(attacker.iid));
  const changed = liveTable(false, storage);
  changed.session.update({...room, pendingDecision: {...decision, legal: {...legal, pairs: []}}});
  assert.equal(changed.ui.pending.assigns.size, 0);
});

test('an automatic priority pass waits through a pause and is submitted once after resume', async () => {
  for (const host of [false, true]) {
    const f = liveTable(host), player = host ? f.me : f.rival;
    const q = {type: 'priority', casts: [], acts: []};
    const decision = M.onlineDecisionDescriptor(f.game, q, player, 'auto');
    const running = {...f.room, gameView: M.onlineGameViewFor(f.game, player), pendingDecision: decision};
    const answers = [];
    if (host) {
      f.session.localRequest = {game: f.game, question: q, player};
      f.session.localResolve = answer => answers.push(answer);
      f.session.nextDecision = decision;
    }
    f.session.update(running);
    f.session.update({...running, phase: 'paused'});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(answers.length + f.responses.length, 0);
    f.session.update(running);
    f.session.update(running);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(host ? answers[0]?.kind : f.responses[0]?.response, 'pass');
    assert.equal(answers.length + f.responses.length, 1);
  }
});

test('a rejected guest reaction stays available without automatically sending again', async () => {
  const f = liveTable(false), q = {type: 'priority', casts: [], acts: []};
  const descriptor = M.onlineDecisionDescriptor(f.game, q, f.rival, 'reaction');
  descriptor.ui.autoPass.auto = false;
  f.ui.prioMode = 'auto';
  f.ui.toast = () => {};
  let attempts = 0;
  f.session.client.dispatch = async () => {attempts++; throw Error('Response interrupted');};
  f.session.update({...f.room, gameView: M.onlineGameViewFor(f.game, f.rival), pendingDecision: descriptor});
  assert.ok(f.ui.react);
  f.ui.skipReactWindow();
  await until(() => !f.session.sending);
  f.ui.render();
  assert.equal(f.ui.react?.q.onlineDecision.id, descriptor.id);
  assert.equal(f.ui.pending, null);
  assert.equal(attempts, 1);
});

test('a replacement guest decision cancels a queued automatic response', async () => {
  const f = liveTable(false);
  const room = {...f.room, gameView: M.onlineGameViewFor(f.game, f.rival)};
  const offer = (id, q) => f.session.update({...room,
    pendingDecision: M.onlineDecisionDescriptor(f.game, q, f.rival, id)});
  offer('old', {type: 'priority', casts: [], acts: []});
  offer('new', {type: 'chooseOption', options: [{key: 'yes', label: 'Yes'}]});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.ui.pending.q.onlineDecision.id, 'new');
  assert.equal(f.responses.length, 0);
});

test('an automatic host answer rejected during validation returns to an interactive decision', async () => {
  const f = liveTable(true);
  let attempts = 0;
  const validate = f.lib.validateOnlineDecisionResponse;
  f.lib.validateOnlineDecisionResponse = (...args) =>
    ++attempts === 1 ? {ok: false, error: 'The choice changed'} : validate(...args);
  f.ui.toast = () => {};
  const answer = f.session.decide(f.game, {type: 'priority', casts: [], acts: []}, f.me);
  await until(() => f.ui.pending);
  assert.equal(f.ui.pending.q.onlineDecision.error, 'The choice changed');
  assert.equal(attempts, 1);
  f.ui.resolvePending({kind: 'pass'});
  assert.equal((await answer).kind, 'pass');
});

test('Live target selection and the host apply the same combined mana value cap', () => {
  const f = liveTable(false);
  const candidates = ['Sakura-Tribe Elder', 'Wall of Omens', 'Llanowar Elves'].map(name => f.put(name, 'graveyard', f.rival));
  const rule = {test: 'total-mana-value', max: 3};
  const q = {type: 'chooseTargets', min: 0, max: 3, candidates, spec: {
    oracleGroupRuleV22: rule, oracleGroupFilterV22: (g, picks) => M.OracleV22Spells.groupFilter(rule, g, picks),
  }};
  const descriptor = M.onlineDecisionDescriptor(f.game, q, f.rival, 'patch-up');
  const wire = JSON.parse(JSON.stringify(descriptor));
  f.session.update({...f.room, gameView: M.onlineGameViewFor(f.game, f.rival), pendingDecision: wire});
  const [elder, wall, elf] = f.ui.pending.q.candidates;
  f.ui.pending.sel.push(elder);
  assert.equal(f.ui.isCandidate(wall), false);
  assert.equal(f.ui.isCandidate(elf), true);
  const ids = cards => cards.map(card => 'c:' + card.iid);
  assert.throws(() => M.hydrateOnlineDecision(f.game, q, descriptor, ids([elder, wall])), /cannot be chosen together/);
  assert.deepEqual(Array.from(M.hydrateOnlineDecision(f.game, q, descriptor, ids([elder, elf]))), [candidates[0], candidates[2]]);
  assert.deepEqual(Array.from(M.hydrateOnlineDecision(f.game, q, descriptor, [])), []);
});

test('reconnected mana preview waits for the receipt matching its current sources', async () => {
  const f = liveTable(false);
  const forest = f.put('Forest', 'battlefield', f.rival);
  const ring = f.put('Sol Ring', 'battlefield', f.rival);
  const q = {type: 'chooseManaSources', player: f.rival, cost: M.parseCost('{2}'), candidates: [forest, ring], sources: []};
  const descriptor = M.onlineDecisionDescriptor(f.game, q, f.rival, 'payment');
  const state = {...f.room, revision: 23, gameView: M.onlineGameViewFor(f.game, f.rival), pendingDecision: descriptor};
  f.session.update(state);
  const entry = f.session.preview({cards: [f.session.game.byIid(ring.iid)]});
  await until(() => f.responses.some(action => action.type === 'decisionPreview'));
  const request = f.responses.find(action => action.type === 'decisionPreview');
  const receipt = {id: request.previewId, decisionId: descriptor.id, response: request.response, result: {valid: true}};
  f.session.update({...state, revision: 24, lastPreview: {...receipt, id: 'preview:22:1', result: {valid: false}}});
  f.session.update({...state, revision: 25, lastPreview: {...receipt, response: {cards: ['c:' + forest.iid]}, result: {valid: false}}});
  assert.equal(entry.pending, true);
  assert.equal(f.session.previewInFlight, entry);
  f.session.update({...state, revision: 26, lastPreview: receipt});
  assert.equal(entry.pending, false);
  assert.equal(entry.valid, true);
  assert.equal(f.session.previewInFlight, null);
});

test('a guest waits through disconnection for its manual receipt and releases the wait on terminal room state', async () => {
  const previous = {id: 'm0', seat: 1, ok: true};
  const confirmed = {id: 'm1', seat: 1, ok: true, message: 'Correction applied.'};
  for (const [terminal, expected] of [
    [{joinError: 'This room expired.'}, /This room expired/],
    [{protocolMismatch: true}, /different game version/],
    [{phase: 'finished'}, /game ended/],
    [{phase: 'finished', lastManualAction: confirmed}, null],
  ]) {
    const f = liveTable(false);
    Object.assign(f.room, {lastManualAction: previous});
    let listener, unsubscribed = false;
    f.session.client.subscribe = fn => {
      listener = fn;
      fn(f.room);
      return () => { unsubscribed = true; };
    };
    const correction = f.session.manual({type: 'setPause', value: true});
    await until(() => listener);
    listener({...f.room, phase: 'paused'});
    await Promise.resolve();
    assert.equal(f.session.manualSending, true, 'a transient disconnect preserves the correction');
    listener({...f.room, ...terminal});
    if (expected) await assert.rejects(correction, expected);
    else assert.equal(await correction, confirmed, 'a confirmed correction wins over a later game finish');
    assert.equal(unsubscribed, true);
    assert.equal(f.session.manualSending, false);
    assert.equal(f.responses.length, 1, 'a correction is submitted only once');
  }
});
