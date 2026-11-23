import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { loadEngine } from './helpers/load-engine.mjs';

const M = loadEngine();
const source = readFileSync(new URL('../src/modules/main.js', import.meta.url), 'utf8');

// Mount the same observer that startGame passes to the engine. Keep the real
// card move and match completion. Only the browser and account are doubled.
function soloTable(uiEffects) {
  const outcome = { renders: 0, completions: 0, errors: [] };
  const ui = { ...uiEffects, queueRender() { outcome.renders++; } };
  const g = new M.Game({ seed: 42, paced: false });
  ui.me = g.addPlayer('You', { name: 'Human deck' }, null, false);
  const bot = g.addPlayer('Bot', { name: 'Bot deck' }, null, true);
  g.turnPlayer = ui.me;
  const start = source.indexOf('      onEvent: (e) => {', source.indexOf('    const g = MTG.newGame({'));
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
