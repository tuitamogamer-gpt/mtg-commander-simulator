import test from 'node:test';
import assert from 'node:assert/strict';
import { decisionTable, until, button, M } from './helpers/ui-decision-fixtures.mjs';
import { assertGameStateInvariants } from './helpers/game-state-invariants.mjs';

const modules = ['trigger-split.js'];

// Five Goblins enter together under Terror of the Peaks: five separate triggers.
async function fiveTriggers(f) {
  const terror = f.put('Terror of the Peaks');
  const goblins = Array.from({ length: 5 }, () => {
    const card = new M.CardInst(M.DEFS['Grizzly Bears'], f.me); card.zone = 'hand'; f.me.hand.push(card); return card;
  });
  for (const card of goblins) await f.game.move(card, 'battlefield', { ctrl: f.me });
  const placed = f.game.flushTriggers();
  await until(() => f.ui.pending?.q.type === 'orderTriggers');
  button(f, 'Confirm order').click();
  await until(() => f.ui.pending?.q.type === 'chooseTargets');
  return { terror, placed };
}
const targetsOnStack = f => [...f.game.stack.map(item => item.targets[0])];

test('identical triggers are split over several targets with one decision', async () => {
  const f = decisionTable({ modules });
  const left = f.put('Colossal Dreadmaw', 'battlefield', f.rival), right = f.put('Colossal Dreadmaw', 'battlefield', f.rival);
  const { placed } = await fiveTriggers(f);
  assert.equal(f.ui.pending.q.triggerBatch.total, 5);
  for (const target of [left, right, f.rival]) f.ui.pickCandidate(target);
  assert.equal(f.ui.pending.sel.length, 3);
  button(f, 'Lock 2 · 2 · 1 ✓').click();
  await placed;
  assert.equal(f.ui.pending, null);
  assert.deepEqual(targetsOnStack(f), [left, left, right, right, f.rival]);
});

test('one target takes every trigger, and a hand-made split keeps the total', async () => {
  const f = decisionTable({ modules });
  const left = f.put('Colossal Dreadmaw', 'battlefield', f.rival);
  const { placed } = await fiveTriggers(f);
  f.ui.pickCandidate(f.rival);
  assert.ok(button(f, `All 5 on ${f.rival.name} ✓`));
  f.ui.pickCandidate(left);
  button(f, 'Lock 3 · 2 ✓');
  f.root.querySelectorAll('button').find(node => node.getAttribute('aria-label') === `One trigger more for ${f.rival.name}`).click();
  button(f, 'Lock 4 · 1 ✓').click();
  await placed;
  assert.deepEqual(targetsOnStack(f), [f.rival, f.rival, f.rival, f.rival, left]);
});

test('one at a time still asks for every trigger', async () => {
  const f = decisionTable({ modules });
  const { placed } = await fiveTriggers(f);
  for (let n = 0; n < 5; n++) {
    await until(() => f.ui.pending?.q.triggerBatch?.index === n);
    f.ui.pending.oneByOne = true;
    f.ui.pickCandidate(f.rival);
    assert.equal(f.ui.pending.sel.length, 1);
    button(f, /^Lock 1 target/).click();
  }
  await placed;
  assert.equal(f.game.stack.length, 5);
});

test('a planned target that is no longer legal is asked about again', () => {
  const f = decisionTable({ modules });
  const game = f.game, a = {}, b = {};
  const plan = { kind: 'triggers', game, id: 7, targets: new Map([[1, a], [2, null]]) };
  const question = (index, candidates, id = 7, min = 1) => ({ type: 'chooseTargets', candidates, min, triggerBatch: { id, index, total: 3 } });
  const planned = f.library.plannedAnswer;
  assert.equal(planned(plan, game, question(1, [a, b]))[0], a);
  assert.equal(planned(plan, game, question(1, [b])), undefined);
  assert.equal(planned(plan, game, question(1, [a], 8)), undefined);
  assert.equal(planned(plan, {}, question(1, [a])), undefined);
  assert.equal(planned(plan, game, question(2, [a])), undefined);
  assert.equal(planned(plan, game, question(2, [a], 7, 0)).length, 0);
});

test('divided damage can be locked with one click', async () => {
  const f = decisionTable({ modules });
  for (const name of ['Mountain', 'Mountain', ...Array(7).fill('Wastes')]) f.put(name);
  const small = f.put('Grizzly Bears', 'battlefield', f.rival), big = f.put('Colossal Dreadmaw', 'battlefield', f.rival);
  const spell = f.put('Rolling Thunder', 'hand');
  const cast = f.game.castSpell(f.me, spell, { from: 'hand' });
  await until(() => f.ui.pending?.q.type === 'chooseX');
  f.ui.pending.xVal = 7; f.ui.render(); button(f, /^Confirm X=7/).click();
  await until(() => f.ui.pending?.q.type === 'chooseTargets');
  f.ui.pending.sel = [small, big, f.rival]; f.ui.render(); button(f, /^Lock/).click();
  await until(() => f.ui.pending?.q.allocation?.index === 0);
  assert.ok(button(f, 'Evenly3 · 2 · 2'));
  button(f, 'Lethal first2 · 1 · 4').click();
  assert.equal(await cast, true);
  assert.equal(big.damage, 1);
  assert.equal(small.zone, 'graveyard');
  assert.equal(f.rival.life, 36);
  assertGameStateInvariants(f.game, 'Rolling Thunder with a ready-made split');
});

test('ready-made splits always add up', () => {
  const { library: { splitEvenly, splitOnto, splitLethal } } = decisionTable({ modules });
  for (let total = 1; total <= 12; total++) for (let count = 1; count <= Math.min(total, 5); count++) {
    const targets = Array.from({ length: count }, (_, index) => index % 2 ? { hand: [] } : { toughness: index + 2, damage: 0 });
    for (const values of [splitEvenly(total, count), splitOnto(total, count, count - 1), splitLethal(total, targets)]) {
      assert.equal(values.reduce((sum, value) => sum + value, 0), total);
      assert.ok(values.every(value => value >= 1));
    }
  }
});
