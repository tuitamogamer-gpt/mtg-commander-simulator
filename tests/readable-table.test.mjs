import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadEngine } from './helpers/load-engine.mjs';

const M = loadEngine();
if (!M.fitLandColumn) {
  const vm = await import('node:vm');
  const context = vm.createContext({ MTG: M });
  context.globalThis = context;
  vm.runInContext(await readFile(new URL('../src/modules/readable-table.js', import.meta.url), 'utf8'), context);
}

test('identical lands share a pile and any difference keeps a land apart', () => {
  const g = new M.Game({ seed: 1, paced: false });
  const player = g.addPlayer('A', { name: 'A' }, null, false);
  const land = changes => Object.assign(new M.CardInst(M.DEFS.Forest, player), changes);
  assert.equal(M.landPileKey(land()), M.landPileKey(land()));
  assert.notEqual(M.landPileKey(land({ tapped: true })), M.landPileKey(land()));
  assert.notEqual(M.landPileKey(land({ counters: { charge: 1 } })), M.landPileKey(land()));
  assert.equal(M.landPileKey(land({ counters: { charge: 0 } })), M.landPileKey(land()));
  assert.notEqual(M.landPileKey(land({ attachments: [{}] })), M.landPileKey(land({ attachments: [{}] })));
});

test('the land column shows every pile and widens only when it must', () => {
  assert.equal(M.fitLandColumn(3, 230).dock, 124);
  for (const height of [150, 190, 230]) for (let count = 1; count <= 20; count++) {
    const { dock, card, fits } = M.fitLandColumn(count, height);
    if (!fits) continue;
    const columns = Math.floor((dock - 24 + 5) / (card + 5));
    assert.ok(Math.ceil(count / columns) * (Math.ceil(card * 1.4) + 7) <= height, `${count} piles in ${height}px`);
  }
  assert.equal(M.fitLandColumn(17, 190).fits, true);
});

test('a seat is tinted by its commander colours in WUBRG order', () => {
  assert.deepEqual([...M.seatTint({ colorIdentity: ['G', 'W'] }).colors], ['W', 'G']);
  const colourless = M.seatTint({ colorIdentity: [], commanders: [] });
  assert.equal(colourless.from, colourless.to);
});
