import test from 'node:test';
import assert from 'node:assert/strict';
import { decisionTable, M } from './helpers/ui-decision-fixtures.mjs';

const table = () => decisionTable({ modules: ['combo-watch.js'] });
const find = f => [...f.library.findCombos(f.game, f.me)];

test('every listed combo names cards the game knows', () => {
  for (const combo of table().library.COMBOS) for (const side of [combo.a, combo.b]) {
    if (Array.isArray(side) || typeof side?.map === 'function') for (const name of side) assert.ok(M.DEFS[name], name);
    else assert.ok(Object.values(M.DEFS).some(def => side.test((def.oracle || '').replace(/\n/g, ' '))), combo.id);
  }
});

test('Sanguine Bond and Exquisite Blood warn on the stack, then on the table', () => {
  const f = table();
  f.put('Exquisite Blood', 'battlefield', f.rival);
  assert.equal(find(f).length, 0);
  const bond = new M.CardInst(M.DEFS['Sanguine Bond'], f.rival);
  f.game.stack.push({ kind: 'spell', ctrl: f.rival, card: bond });
  assert.deepEqual(find(f).map(entry => [entry.combo.id, entry.state]), [['drain', 'arriving']]);
  f.game.stack.length = 0;
  f.put('Sanguine Bond', 'battlefield', f.rival);
  assert.equal(find(f)[0].state, 'complete');
});

test('an opponent\'s hand is never read, my own is', () => {
  const f = table();
  f.put('Exquisite Blood', 'battlefield', f.rival); f.put('Sanguine Bond', 'hand', f.rival);
  assert.equal(find(f).length, 0, 'a hidden card must not leak through a warning');
  f.put('Basalt Monolith'); f.put('Rings of Brighthearth', 'hand');
  assert.deepEqual(find(f).map(entry => [entry.combo.id, entry.state]), [['monolith', 'near']]);
});

test('the halves must share a controller and a face-down card stays hidden', () => {
  const f = table();
  f.put('Exquisite Blood', 'battlefield', f.rival); f.put('Sanguine Bond');
  assert.equal(find(f).length, 0);
  const hidden = f.put('Sanguine Bond', 'battlefield', f.rival); hidden.faceDown = true;
  assert.equal(find(f).length, 0);
});
