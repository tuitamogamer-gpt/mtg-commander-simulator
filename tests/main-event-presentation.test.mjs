import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { loadEngine } from './helpers/load-engine.mjs';

const M = loadEngine();
const source = readFileSync(new URL('../src/modules/main.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');

// Mount the same observer that startGame passes to the engine. Keep the real
// card move and match completion. Only the browser and account are doubled.
function soloTable(uiEffects) {
  const outcome = { renders: 0, completions: 0, errors: [] };
  const ui = { ...uiEffects, queueRender() { outcome.renders++; } };
  const g = new M.Game({ seed: 42, paced: false });
  ui.me = g.addPlayer('You', { name: 'Human deck' }, null, false);
  const bot = g.addPlayer('Bot', { name: 'Bot deck' }, null, true);
  g.turnPlayer = ui.me;
  const start = source.indexOf('      onEvent: (e) => {', source.indexOf('  function startGame(state) {'));
  const end = source.indexOf('    });\n    gameRef = g;', start);
  assert.ok(start >= 0 && end > start);
  g.onEvent = vm.runInNewContext('({' + source.slice(start, end) + '}).onEvent', {
    g, gameRef: g, ui, MTG: M, replayingSave: false, state: {},
    console: { error: (_message, error) => outcome.errors.push(error) },
    queueOnlineSync() {}, completeAccountMatch() { outcome.completions++; },
  });
  return { g, ui, bot, outcome };
}

test('a Solo counter notice can fail mid-entry and the creature still finishes entering', async () => {
  const failure = Error('counter overlay failed');
  const { g, ui, outcome } = soloTable({
    showEffectNotice(_text, kind) { if (kind === 'counter') throw failure; },
    showGameEffect() {},
  });
  const creature = new M.CardInst(M.DEFS['Grizzly Bears'], ui.me);
  creature.zone = 'hand'; ui.me.hand.push(creature);
  await g.move(creature, 'battlefield', { additionalCounters: { '+1/+1': 1 } });
  assert.deepEqual(outcome.errors, [failure]);
  assert.ok(g.battlefield.includes(creature));
  assert.equal(creature.power, 3);
  assert.equal(creature.counters['+1/+1'], 1);
  assert.ok(outcome.renders > 0);
});

test('a Solo effect failure on the gameover event still records and displays the result', async () => {
  const failure = Error('victory effect failed');
  let rendersBeforeFailure;
  const { g, ui, bot, outcome } = soloTable({
    showActionEffect(event) {
      if (event.type === 'gameover') {
        rendersBeforeFailure = outcome.renders;
        throw failure;
      }
    },
  });
  await g.playerLoses(bot, 'conceded');
  assert.deepEqual(outcome.errors, [failure]);
  assert.equal(g.winner, ui.me);
  assert.equal(outcome.completions, 1);
  assert.equal(outcome.renders, rendersBeforeFailure + 1);
});

test('Live finishes only after the last review and a successful final board sync', async () => {
  const game = new M.Game({seed: 17});
  const host = game.addPlayer('Host', {name: 'Host'}, null, false);
  const guest = game.addPlayer('Guest', {name: 'Guest'}, null, false);
  // Turn-order indices can differ from the room's seat numbers.
  host.onlineSeat = 1; guest.onlineSeat = 0;
  let releaseSync, completePlay, retrySync, failFinal = true;
  const timers = [], published = [];
  const bridge = {
    current: () => ({phase: 'running'}),
    async syncGame(g) {
      published.push(g.gameOver ? 'final board' : 'playing board');
      if (!g.gameOver) await new Promise(resolve => {releaseSync = resolve;});
      else if (failFinal) {failFinal = false; throw Error('Temporary sync failure');}
    },
    async finish(seat) {published.push(['finish', seat]);},
  };
  const begin = new Promise(resolve => {completePlay = resolve;});
  const env = vm.createContext({state: {onlineBridge: bridge}, gameRef: game, g: game, begin,
    setTimeout: fn => timers.push(fn), console: {error() {}},
    ui: {clearSyncError() {}, setSyncError(_message, retry) {retrySync = retry;}, handleFatal: assert.fail}});
  const start = source.indexOf('    let onlineSyncQueued =');
  const end = source.indexOf("    document.body.classList.add('game-active');", start);
  const onComplete = source.indexOf('    begin.then(() => {', end);
  const endComplete = source.indexOf('    return g;', onComplete);
  assert.ok(start > 0 && end > start && onComplete > end && endComplete > onComplete);
  vm.runInContext(source.slice(start, end) + source.slice(onComplete, endComplete), env);
  const queue = vm.runInContext('queueOnlineSync', env);
  queue();
  const previousSync = timers.shift()();
  game.gameOver = true;
  game.winner = host;
  queue();
  assert.deepEqual(published, ['playing board']);
  releaseSync();
  await previousSync;
  // The winner is known, but an actual final recap can still need a response.
  failFinal = false;
  await timers.shift()();
  assert.deepEqual(published, ['playing board', 'final board']);
  failFinal = true;
  completePlay();
  await begin;
  await timers.shift()();
  assert.equal(typeof retrySync, 'function');
  assert.deepEqual(published, ['playing board', 'final board', 'final board']);
  retrySync();
  await timers.shift()();
  assert.deepEqual(published.slice(-2), ['final board', ['finish', 1]]);
  queue();
  assert.equal(timers.length, 0);
});
