// One decision for a run of identical triggers, and one click for divided
// damage. The engine still asks (and saves record) every single answer; the
// interface only remembers the split and gives the later answers itself.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;

  // 5 over 3 → 2 · 2 · 1. Everyone gets at least one when the total allows it.
  U.splitEvenly = (total, count) => Array.from({ length: count }, (_, index) =>
    Math.floor(total / count) + (index < total % count ? 1 : 0));

  // Everything on one target; the others keep the one point each must get.
  U.splitOnto = (total, count, chosen) => Array.from({ length: count }, (_, index) =>
    index === chosen ? total - (count - 1) : 1);

  // Just enough to destroy each creature in turn, the rest on the last target
  // that is still worth it: a player if there is one, else the first creature.
  U.splitLethal = function (total, targets) {
    const needs = targets.map(target => target.toughness === undefined || target.hand ? null
      : Math.max(1, target.toughness - (target.damage || 0)));
    const result = targets.map(() => 1);
    let left = total - targets.length;
    needs.map((need, index) => ({ need, index })).filter(row => row.need !== null).sort((a, b) => a.need - b.need || a.index - b.index)
      .forEach(({ need, index }) => { if (need - 1 <= left) { result[index] += need - 1; left -= need - 1; } });
    const rest = needs.indexOf(null);
    result[rest >= 0 ? rest : 0] += left;
    return result;
  };

  U.canSplitTriggers = q => q?.type === 'chooseTargets' && q.max === 1 && (q.targetSteps || 1) === 1 && !q.cancelable &&
    !!q.triggerBatch && q.triggerBatch.total - q.triggerBatch.index > 1;

  // The answer an earlier split already gave, or undefined to ask as usual.
  // A target that has become illegal is asked about again.
  U.plannedAnswer = function (plan, game, q) {
    if (!plan || plan.game !== game) return undefined;
    if (plan.kind === 'triggers' && q.type === 'chooseTargets' && q.triggerBatch?.id === plan.id) {
      if (!plan.targets.has(q.triggerBatch.index)) return undefined;
      const target = plan.targets.get(q.triggerBatch.index);
      if (target === null) return q.min === 0 ? [] : undefined;
      return q.candidates.includes(target) ? [target] : undefined;
    }
    const allocation = q.type === 'chooseX' && q.allocation;
    if (plan.kind === 'damage' && allocation && allocation.source === plan.source && allocation.total === plan.total &&
      allocation.targets.length === plan.targets.length && allocation.targets.every((target, index) => target === plan.targets[index]) &&
      allocation.assigned.every((entry, index) => entry.n === plan.values[index])) {
      const value = plan.values[allocation.index];
      return value >= q.min && value <= q.max ? value : undefined;
    }
    return undefined;
  };

  if (typeof document === 'undefined' || !U.UI) return;
  const P = U.UI.prototype;
  const node = (tag, className = '', text = '') => {
    const element = document.createElement(tag); element.className = className; element.textContent = text; return element;
  };
  const button = (text, click, className = '') => {
    const control = node('button', `pbtn ${className}`.trim(), text); control.type = 'button'; control.onclick = click; return control;
  };
  const nameOf = target => target?.name || target?.card?.name || 'target';

  const answer = P.autoAnswer;
  P.autoAnswer = function (game, q) {
    const planned = U.plannedAnswer(this.splitPlan, game, q);
    if (planned !== undefined) { q.planned = true; return planned; }
    return answer.call(this, game, q);
  };

  P.targetLimit = pd => U.canSplitTriggers(pd.q) && !pd.oneByOne ? pd.q.triggerBatch.total - pd.q.triggerBatch.index : pd.q.max;

  // Counts follow the selection until the player moves one by hand.
  function counts(pd) {
    const total = pd.q.triggerBatch.total - pd.q.triggerBatch.index;
    const split = pd.split;
    if (!split || split.total !== total || split.values.length !== pd.sel.length || split.targets.some((target, index) => target !== pd.sel[index])) {
      pd.split = { total, targets: pd.sel.slice(), values: U.splitEvenly(total, pd.sel.length) };
    }
    return pd.split.values;
  }
  function move(values, to, step) {
    const others = values.map((value, index) => ({ value, index })).filter(row => row.index !== to);
    const other = step > 0 ? others.filter(row => row.value > 1).sort((a, b) => b.value - a.value)[0] : others[0];
    if (!other || values[to] + step < 1) return;
    values[to] += step; values[other.index] -= step;
  }

  const bar = P.renderPromptBar;
  P.renderPromptBar = function (...args) {
    const result = bar.apply(this, args);
    const pd = this.pending;
    if (!result || !U.canSplitTriggers(pd?.q) || !result.matches?.('.targetprompt')) return result;
    const q = pd.q, total = q.triggerBatch.total - q.triggerBatch.index;
    const live = action => () => { if (this.pending === pd) action(); };
    const actions = result.querySelector('.targetpromptactions');
    const head = result.querySelector('.targetprompthead strong');
    if (!actions) return result;
    const panel = node('div', 'triggersplit'); panel.dataset.testid = 'trigger-split';
    const heading = node('div', 'triggersplithead');
    heading.append(node('b', '', `${total} triggers`), button(pd.oneByOne ? 'Split them all' : 'One at a time',
      live(() => { pd.oneByOne = !pd.oneByOne; if (pd.oneByOne) pd.sel.length = Math.min(1, pd.sel.length); this.render(); }), 'triggersplitmode'));
    panel.append(heading);
    const place = () => { actions.before(panel); return result; };
    if (pd.oneByOne) return place();
    if (head) head.textContent = `${pd.sel.length} target${pd.sel.length === 1 ? '' : 's'} · ${total} triggers`;
    const lock = targets => live(() => {
      // Placed in this order, so the last target's triggers resolve first.
      const start = q.triggerBatch.index;
      this.splitPlan = { kind: 'triggers', game: this.game, id: q.triggerBatch.id,
        targets: new Map(targets.map((target, index) => [start + index, target])) };
      this.resolvePendingEntry(pd, targets[0] === null ? [] : [targets[0]]);
    });
    actions.replaceChildren();
    if (q.min === 0) actions.append(button(`Skip all ${total}`, lock(Array(total).fill(null))));
    if (!pd.sel.length) {
      result.querySelector('.targetprompthint:not(.targetconstraint)')?.replaceChildren('Choose one target for all of them, or several to split them.');
      const wait = button('Choose a target', () => {}, 'primary'); wait.disabled = true; actions.append(wait);
      return place();
    }
    const values = counts(pd);
    result.querySelector('.targetprompthint:not(.targetconstraint)')?.replaceChildren(pd.sel.length > 1
      ? 'The last target resolves first.' : 'Choose more targets to split the triggers.');
    if (pd.sel.length > 1) {
      const rows = node('div', 'triggersplitrows');
      pd.sel.forEach((target, index) => {
        const row = node('div', 'triggersplitrow');
        const less = button('−', live(() => { move(values, index, -1); this.render(); }));
        const more = button('+', live(() => { move(values, index, 1); this.render(); }));
        less.disabled = values[index] <= 1; more.disabled = values[index] >= total - (pd.sel.length - 1);
        less.setAttribute('aria-label', `One trigger fewer for ${nameOf(target)}`);
        more.setAttribute('aria-label', `One trigger more for ${nameOf(target)}`);
        row.append(node('b', '', nameOf(target)), less, node('strong', '', String(values[index])), more);
        rows.append(row);
      });
      panel.append(rows);
      const even = U.splitEvenly(total, pd.sel.length);
      if (even.some((value, index) => value !== values[index])) {
        heading.append(button(`Evenly ${even.join(' · ')}`, live(() => { values.splice(0, values.length, ...even); this.render(); }), 'triggersplitmode'));
      }
    }
    const plan = pd.sel.flatMap((target, index) => Array(values[index]).fill(target));
    actions.append(button(pd.sel.length === 1 ? `All ${total} on ${nameOf(pd.sel[0])} ✓` : `Lock ${values.join(' · ')} ✓`, lock(plan), 'primary'));
    return place();
  };

  // Ready-made splits above the step-by-step damage window.
  P.renderDamageQuickSplits = function (pd) {
    const { allocation } = pd.q, targets = allocation?.targets || [];
    if (allocation?.index !== 0 || targets.length < 2 || allocation.total <= targets.length) return null;
    const row = node('div', 'damagequicksplit'); row.dataset.testid = 'damage-quick-split';
    const seen = new Set();
    const offer = (label, values) => {
      const key = values.join(' · ');
      if (seen.has(key)) return;
      seen.add(key);
      const control = button('', () => {
        if (this.pending !== pd) return;
        this.splitPlan = { kind: 'damage', game: this.game, source: allocation.source, total: allocation.total, targets: targets.slice(), values };
        this.resolvePendingEntry(pd, values[0]);
      });
      control.append(node('b', '', label), node('span', '', key)); row.append(control);
    };
    offer('Evenly', U.splitEvenly(allocation.total, targets.length));
    if ((allocation.resource || 'damage') === 'damage' && targets.some(target => target instanceof U.CardInst && target.is('Creature'))) {
      offer('Lethal first', U.splitLethal(allocation.total, targets));
    }
    targets.slice(0, 4).forEach((target, index) => offer(`Most on ${nameOf(target)}`, U.splitOnto(allocation.total, targets.length, index)));
    return row;
  };
})();
