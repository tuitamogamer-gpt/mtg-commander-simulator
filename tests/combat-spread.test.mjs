import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { prepareBattlefieldCombat, renderBattlefieldCombat, spreadAttackers } from '../src/modules/battlefield-combat.js';

const fixture = (size = 7) => {
  const [me, ...opponents] = ['You', 'Anne', 'Bo', 'Cora'].map((name, idx) => ({
    name, idx, life: 40, isAI: !!idx,
    get hand() { throw Error('A draft may not inspect hidden cards'); },
  }));
  const eligible = Array.from({ length: size }, (_, iid) => ({
    iid, zone: 'battlefield', power: 3, toughness: 2, kw: key => key === 'vigilance' && iid === 0,
  }));
  const q = { type: 'attackers', eligible, opponents, attackTargets: [...opponents], forced: [] };
  const pd = { q, sel: [], attackPending: [], assigns: new Map() };
  const game = {
    players: [me, ...opponents], creatures: () => [{ tapped: true }, { tapped: false }],
    attackTargetIsFree: (card, target) => target !== opponents[1],
  };
  const ui = {
    me, game, pending: pd,
    arenaLegalAttackTargets(card, draft) {
      assert.equal(draft, pd);
      return card.legal || q.attackTargets;
    },
    registerArenaDropTarget() {},
    resolvePending(result) { this.result = result; },
  };
  return { ui, game, pd, eligible, opponents };
};

test('spread balances unassigned attackers around fixed player and permanent assignments', () => {
  const { ui, pd, eligible, opponents } = fixture(9);
  const walker = { iid: 15 };
  pd.q.attackTargets.push(walker);
  pd.sel.push({ card: eligible[0], target: opponents[0] }, { card: eligible[1], target: walker });
  const picks = spreadAttackers(ui, pd);
  assert.deepEqual(picks.map(pick => pick.card), eligible.slice(2));
  assert.deepEqual(opponents.map(p => [...pd.sel, ...picks].filter(entry => entry.target === p).length), [3, 3, 2]);
  assert.equal(pd.sel.length, 2);
  assert.equal(pd.sel[1].target, walker);
});

test('spread rebalances earlier automatic picks to honour per-creature restrictions', () => {
  const { ui, pd, eligible, opponents: [a, b, c] } = fixture(3);
  eligible[0].legal = [a, b];
  eligible[1].legal = [b, c];
  eligible[2].legal = [a];
  pd.q.forced.push(eligible[2]);
  const picks = spreadAttackers(ui, pd);
  assert.deepEqual(picks.map(pick => pick.target), [b, c, a]);
  assert.equal(pd.sel.length, 0);
});

test('power spread balances the board totals without changing declaration order', () => {
  const { ui, pd, opponents, eligible } = fixture(6);
  [10, 1, 1, 9, 1, 8].forEach((power, i) => { eligible[i].power = power; });
  const totals = picks => opponents.map(target => picks.reduce((sum, pick) =>
    sum + (pick.target === target ? pick.card.power : 0), 0));
  assert.deepEqual(totals(spreadAttackers(ui, pd)), [19, 2, 9]);
  const picks = spreadAttackers(ui, pd, 'power');
  assert.deepEqual(totals(picks), [10, 10, 10]);
  assert.deepEqual(picks.map(pick => pick.card), eligible);
  assert.deepEqual(pd.sel, []);
});

test('power spread respects restricted attackers, fixed picks, and selection even with zero or negative power', () => {
  const { ui, pd, opponents: [a, b, c], eligible } = fixture(8);
  [10, 3, 6, 4, 7, 0, -2, 99].forEach((power, i) => { eligible[i].power = power; });
  pd.sel.push({ card: eligible[0], target: a });
  pd.attackPending.push(...eligible.slice(1, -1));
  eligible[1].legal = [c];
  eligible[2].legal = [b];
  eligible[5].legal = [a, b];
  eligible[6].legal = [b, c];
  const picks = spreadAttackers(ui, pd, 'power');
  assert.deepEqual(picks.map(pick => pick.card), pd.attackPending);
  assert.deepEqual(picks.slice(0, 4).map(pick => pick.target), [c, b, b, c]);
  assert.ok(picks.every(pick => (pick.card.legal || pd.q.opponents).includes(pick.target)));
  assert.equal(pd.sel[0].target, a);
});

test('only selected attackers are spread, excluding lost seats and unavailable targets', () => {
  const { ui, pd, eligible, opponents: [a, b, c] } = fixture();
  c.lost = true;
  const walker = { iid: 25 };
  pd.q.attackTargets.push(walker);
  pd.attackPending.push(...eligible.slice(1, 5));
  eligible[1].legal = [a, b];
  eligible[2].legal = [walker];
  eligible[3].legal = [c];
  eligible[4].zone = 'exile';
  const picks = spreadAttackers(ui, pd);
  assert.deepEqual(picks, [{ card: eligible[1], target: a }]);
  assert.equal(pd.attackPending.length, 4);
});

test('the same declaration and diplomacy filters drive manual and spread targets', () => {
  const env = { document: {}, window: {}, MTG: {} };
  runInNewContext(readFileSync(new URL('../src/modules/ui.js', import.meta.url), 'utf8'), env);
  const { ui, pd, game, eligible, opponents: [a, b, c] } = fixture(4);
  ui.arenaLegalAttackTargets = env.MTG.UI.prototype.arenaLegalAttackTargets;
  pd.q.forced.push(eligible[2]);
  game.legalDeclarationAttackTargets = card => card === eligible[0] ? [a, b] : card === eligible[1] ? [b, c] : [b];
  game.diplomacyAttackTargetsFor = (card, targets, forced) => {
    const allowed = targets.filter(player => player !== b);
    return forced && !allowed.length ? targets : allowed;
  };
  for (const by of ['count', 'power']) {
    const picks = spreadAttackers(ui, pd, by);
    assert.deepEqual(picks.map(pick => pick.target), [a, c, b]);
    assert.deepEqual(picks.map(pick => pick.card), eligible.slice(0, 3));
  }
});

// Exercise real button callbacks and combatUndo with only the desktop dock.
function renderDock(t, ui) {
  const elements = [];
  function element() {
    const item = {
      dataset: {}, classList: { add() {}, toggle() {} }, setAttribute() {},
      append() {}, prepend() {}, replaceChildren() {}, querySelectorAll: () => [],
      querySelector: selector => selector === '.ct-decision-rail' || selector === '.promptbar' ? element() : null,
    };
    elements.push(item);
    return item;
  }
  globalThis.document = { createElement: element };
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  ui.render = () => {
    elements.length = 0;
    prepareBattlefieldCombat(ui);
    renderBattlefieldCombat(ui, ui.game, element());
  };
  ui.render();
  return key => elements.find(item => item.dataset.testid === key || item.dataset.combatDefender === key);
}

test('one spread is one Undo, honours manual targets, and only Attack submits the declaration', t => {
  const { ui, pd, eligible, opponents } = fixture(5);
  pd.sel.push({ card: eligible[0], target: opponents[0] });
  pd.attackPending.push(eligible[1], eligible[2]);
  eligible[2].legal = [opponents[2]];
  pd.q.forced.push(eligible[4]);
  const get = renderDock(t, ui);
  const confirm = () => get('confirm-combat-battlefield');
  assert.match(get('combat-spread').title, /selected/);
  assert.match(get('player-1').title, /1 untapped creature · 1\/2 eligible/);
  assert.match(get('player-3').title, /2\/2 eligible/);
  get('combat-spread').onclick();
  assert.deepEqual(pd.sel.map(item => item.target), opponents);
  assert.equal(pd.attackPending.length, 0);
  assert.equal(confirm().disabled, true, 'unselected forced attacker still required');
  assert.match(confirm().title, /2 would tap · 1 with vigilance · 1 taxed/);
  assert.equal(ui.result, undefined);
  assert.equal(get('combat-undo').disabled, false);
  get('combat-undo').onclick();
  assert.deepEqual(pd.sel, [{ card: eligible[0], target: opponents[0] }]);
  assert.deepEqual(pd.attackPending, [eligible[1], eligible[2]]);
  get('combat-spread').onclick();
  get('combat-spread').onclick();
  assert.equal(get('combat-spread').disabled, true);
  assert.equal(confirm().disabled, false);
  assert.equal(ui.result, undefined);
  confirm().onclick();
  assert.deepEqual(ui.result, pd.sel);
});

test('a stale button cannot mutate another decision or a Live game', t => {
  const { ui, pd, game } = fixture();
  const get = renderDock(t, ui);
  const button = get('combat-spread');
  ui.pending = { ...pd };
  button.onclick();
  assert.equal(pd.sel.length, 0);
  ui.pending = pd;
  ui.liveSession = {};
  ui.render();
  assert.equal(get('combat-spread'), undefined);
  assert.equal(get('combat-spread-power'), undefined);
  button.onclick();
  assert.equal(pd.sel.length, 0);
  ui.liveSession = null;
  game.onlinePresentation = true;
  ui.render();
  assert.equal(get('combat-spread'), undefined);
});

test('power spread leaves a defender-first draft intact after one Undo', t => {
  const { ui, pd, opponents, eligible } = fixture(6);
  const first = { card: eligible[0], target: opponents[0] };
  pd.sel.push(first);
  pd.attackTarget = opponents[0];
  const get = renderDock(t, ui);
  get('combat-spread-power').onclick();
  assert.equal(pd.sel.length, 6);
  assert.equal(pd.sel[0].target, first.target);
  assert.equal(pd.attackTarget, null);
  assert.equal(ui.result, undefined);
  get('combat-undo').onclick();
  assert.deepEqual(pd.sel, [first]);
  assert.equal(pd.attackTarget, first.target);
  assert.equal(get('combat-undo').disabled, true);
});
