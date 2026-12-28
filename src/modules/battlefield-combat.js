// Desktop battlefield and mobile Combat share the same declaration drafts.
// Only explicit confirmation hands a declaration back to the rules engine.
import { defenseControl, syncDefenseSheet } from './defense-plans.js';
import { createMobileCombat, finishMobileCombat } from './mobile-combat.js';
const node = (tag, cls, text) => {
  const item = document.createElement(tag);
  item.className = cls;
  if (text !== undefined) item.textContent = text;
  return item;
};
const button = (label, action, cls = '') => {
  const item = node('button', `pbtn ${cls}`, label);
  item.type = 'button'; item.onclick = action;
  return item;
};
const entityKey = entity => entity.iid != null ? `card-${entity.iid}` : `player-${entity.idx}`;
const combatDecision = pd => ['attackers', 'blockers', 'combatReview'].includes(pd?.q.type);
const inspect = (ui, card) => { ui.sheet = { card }; ui.render(); };
let connectionOwner = null;

// Local to a single pending question. Keep card/player identities, but never
// share editable entries or multi-block arrays with an earlier draft.
const combatDrafts = new WeakMap();
function combatUndo(ui, pd) {
  if (!['attackers', 'blockers'].includes(pd?.q.type)) return null;
  const attacking = pd.q.type === 'attackers';
  const draft = attacking ? {
    sel: pd.sel.map(({card, target}) => ({card, target})),
    attackPending: [...(pd.attackPending || [])], attackTarget: pd.attackTarget,
  } : {
    assigns: new Map([...pd.assigns].map(([card, targets]) => [card, Array.isArray(targets) ? [...targets] : targets])),
    blockPending: [...(pd.blockPending || [])], mode: pd.mode,
  };
  // Changing focus, inspecting a card or opening Details isn't an edit.
  const key = attacking
    ? [...draft.sel.flatMap(entry => [entry.card, entry.target]), null, ...draft.attackPending]
    : [...ui.blockAssignments(pd).flatMap(pair => [pair.blocker, pair.attacker]), null, ...draft.blockPending];
  let history = combatDrafts.get(pd);
  if (history?.question !== pd.q) {
    history = { question: pd.q, past: [] };
    combatDrafts.set(pd, history);
  }
  if (history.key && (key.length !== history.key.length || key.some((item, i) => item !== history.key[i]))) {
    history.past.push(history.current);
    if (history.past.length > 32) history.past.shift();
  }
  history.current = draft;
  history.key = key;
  const undo = button('Undo', () => {
    if (ui.pending !== pd || pd.q !== history.question || !history.past.length) return;
    Object.assign(pd, history.past.pop());
    history.key = null;
    ui.render();
  }, 'ct-quiet-action ct-combat-undo');
  undo.title = attacking ? 'Undo the last attack selection' : 'Undo the last block selection';
  undo.disabled = !history.past.length;
  undo.dataset.testid = 'combat-undo';
  return undo;
}

export function prepareBattlefieldCombat(ui, mobile = false) {
  const pd = ui.pending;
  if (!combatDecision(pd)) return;
  pd.mobileCombatLayout = mobile;
  const viewBefore = ui.mobileView;
  if (!pd.battlefieldCombat) {
    pd.battlefieldCombat = true;
    pd.boardPeek = true;
    pd.blockPending = [];
    ui.commandMobileBoard = 'mine';
    ui.mobileView = 'mine';
  }
  if (mobile) {
    pd.boardPeek = true;
    if (!pd.mobileCombatPrepared) {
      pd.mobileCombatPrepared = true;
      // The view the player had comes back when combat is over (action-effects.js).
      ui.notePhoneCombatView?.(viewBefore);
      ui.mobileView = 'combat';
      ui.utilityDrawerOpen = false;
    }
  }
  if (pd.q.type === 'attackers') {
    const eligible = pd.q.eligible.filter(card => card.zone === 'battlefield');
    pd.sel = pd.sel.filter(entry => eligible.includes(entry.card) && ui.arenaLegalAttackTargets(entry.card, pd).includes(entry.target));
    pd.attackPending = (pd.attackPending || []).filter(card => eligible.includes(card) && !pd.sel.some(entry => entry.card === card));
    if (pd.attackTarget && !eligible.some(card => ui.arenaLegalAttackTargets(card, pd).includes(pd.attackTarget))) pd.attackTarget = null;
  }
}

function chooseDefender(ui, pd, target) {
  if (ui.pending !== pd) return;
  const waiting = pd.attackPending || [];
  for (const card of waiting) {
    if (!ui.arenaLegalAttackTargets(card, pd).includes(target)) continue;
    pd.sel.push({ card, target });
  }
  pd.attackPending = waiting.filter(card => !pd.sel.some(entry => entry.card === card));
  // Creature-first groups finish here; defender-first selection stays armed.
  pd.attackTarget = waiting.length ? null : pd.attackTarget === target ? null : target;
  ui.render();
}

const soloDraft = (ui, game) => !ui.liveSession && !game.onlinePresentation &&
  !ui.diagnosticReplay && !ui.accountReplay && !game.gameOver &&
  game.players.every(player => player === ui.me || player.isAI);

const attackPower = card => Math.max(0, Number(card.power) || 0);
const combinedPower = entries => entries.reduce((sum, entry) => sum + attackPower(entry.card), 0);

// Place restricted attackers first. Among equally flexible attackers start
// with the strongest, then fill the lighter lanes. This balances printed
// totals as modified on the current board, before blocks or attack triggers.
function spreadPower(choices, counts, fixed) {
  const totals = new Map([...counts.keys()].map(p => [p, combinedPower(fixed.filter(row => row.target === p))]));
  const ordered = [...choices.keys()].sort((a, b) =>
    choices.get(a).length - choices.get(b).length || attackPower(b) - attackPower(a));
  const assigned = new Map();
  for (const card of ordered) {
    const target = choices.get(card).reduce((a, b) =>
      totals.get(b) < totals.get(a) || totals.get(b) === totals.get(a) && counts.get(b) < counts.get(a) ? b : a);
    assigned.set(card, target);
    totals.set(target, totals.get(target) + attackPower(card));
    counts.set(target, counts.get(target) + 1);
  }
  // Preserve the player's declaration order even when sorting for planning.
  return [...choices.keys()].map(card => ({ card, target: assigned.get(card) }));
}

// Only add assignments. A creature with no player target (e.g. it can only
// attack a planeswalker) stays available for a manual choice.
export function spreadAttackers(ui, pd, by = 'count') {
  const { eligible, opponents, attackTargets } = pd.q;
  const players = opponents.filter(p => !p.lost && p !== ui.me && (!attackTargets || attackTargets.includes(p)));
  const counts = new Map(players.map(p => [p, pd.sel.filter(entry => entry.target === p).length]));
  const available = new Set(eligible);
  for (const { card } of pd.sel) available.delete(card);
  const pool = pd.attackPending?.length ? pd.attackPending : eligible;
  const choices = new Map(), assigned = new Map();
  for (const card of pool) {
    if (!available.delete(card) || card.zone !== 'battlefield') continue;
    const legal = ui.arenaLegalAttackTargets(card, pd);
    const options = players.filter(p => legal.includes(p));
    if (!options.length) continue;
    choices.set(card, options);
  }
  if (by === 'power') return spreadPower(choices, counts, pd.sel);
  for (const [card, options] of choices) {
    // Find the least busy reachable seat. Earlier automatic picks can move
    // along a chain to make room for a restricted attacker. Manual picks
    // never enter this search. Ties favour direct moves, then seat order.
    const paths = new Map(options.map(target => [target, { card }]));
    let best = options[0];
    for (const from of paths.keys()) {
      if (counts.get(from) < counts.get(best)) best = from;
      if (paths.size === players.length) continue;
      for (const [other, target] of assigned) {
        if (target !== from) continue;
        for (const to of choices.get(other)) if (!paths.has(to)) paths.set(to, { card: other, from });
      }
    }
    counts.set(best, counts.get(best) + 1);
    for (let target = best; target; target = paths.get(target).from) assigned.set(paths.get(target).card, target);
  }
  return [...assigned].map(([card, target]) => ({ card, target }));
}

function spreadButton(ui, game, pd, canSpread, by) {
  const question = pd.q;
  const spread = button(`Spread by ${by}`, () => {
    if (ui.game !== game || ui.pending !== pd || pd.q !== question || !pd.boardPeek || !soloDraft(ui, game)) return;
    const additions = spreadAttackers(ui, pd, by);
    if (!additions.length) return;
    pd.sel.push(...additions);
    const added = new Set(additions.map(entry => entry.card));
    pd.attackPending = (pd.attackPending || []).filter(card => !added.has(card));
    pd.attackTarget = null;
    ui.render();
  }, 'ct-quiet-action ct-combat-spread');
  spread.disabled = !canSpread;
  spread.dataset.testid = by === 'power' ? 'combat-spread-power' : 'combat-spread';
  spread.title = `Spread by ${by} · Balance ${pd.attackPending?.length ? 'selected' : 'unassigned'} attackers among legal opponents. Existing assignments stay in place.`;
  spread.setAttribute('aria-label', spread.title);
  return spread;
}

function attackPreview(game, entries) {
  const vigilance = entries.filter(({ card }) => card.kw('vigilance')).length;
  const taxed = entries.filter(({ card, target }) => !game.attackTargetIsFree(card, target)).length;
  return [`${entries.length - vigilance} would tap`, vigilance && `${vigilance} with vigilance`,
    taxed && `${taxed} taxed`].filter(Boolean).join(' · ');
}

function chooseAttacker(ui, pd, attacker) {
  if (ui.pending !== pd) return;
  const waiting = pd.blockPending || [];
  if (!waiting.length) { pd.mode = pd.mode === attacker ? null : attacker; ui.render(); return; }
  pd.blockPending = [];
  pd.mode = null;
  // A group assignment is a single undo step.
  for (const blocker of waiting) ui.assignBlocker(blocker, attacker, false);
  ui.render();
}

function chooseBlocker(ui, pd, blocker) {
  if (ui.pending !== pd) return;
  if (pd.mode) { ui.assignBlocker(blocker, pd.mode); return; }
  const waiting = pd.blockPending || [];
  if (waiting.includes(blocker)) pd.blockPending = waiting.filter(card => card !== blocker);
  else if (ui.blockTargets(blocker, pd).length) pd.assigns.delete(blocker);
  else pd.blockPending = [...waiting, blocker];
  ui.render();
}

function bindEntity(ui, element, entity, action, selected, label) {
  element.dataset.combatEntity = entityKey(entity);
  if (!action) return;
  element.classList.add('ct-combat-pick');
  element.classList.toggle('ct-combat-selected', selected);
  element.setAttribute('aria-pressed', String(selected));
  element.onclick = event => { event.stopPropagation(); action(); };
  if (element.tagName !== 'BUTTON') ui.makeKeyboardButton(element, label);
  else element.setAttribute('aria-label', label);
  if (entity.iid != null) element.oncontextmenu = event => { event.preventDefault(); inspect(ui, entity); };
}

// A creature may be individually eligible even when the declaration as a
// whole needs more blockers (menace) or has other restrictions.
function blockCoverage(ui, game, pd, attacker, count) {
  const bounds = game.blockerBounds(attacker);
  if (count) return count < bounds.min ? `${count}/${bounds.min} needed` : `${count} assigned`;
  const pool = pd.blockPending?.length ? pd.blockPending : pd.q.potential;
  const eligible = pool.filter(blocker => {
    if (!game.canBlock(blocker, attacker)) return false;
    const capacity = game.blockerCapacity(blocker);
    return capacity === 1 || ui.blockTargets(blocker, pd).length < capacity;
  }).length;
  return pd.blockPending?.length ? `${eligible}/${pool.length} match` : `${eligible} eligible`;
}

function combatTray(ui, game, root, pd) {
  const attackers = pd.q.attackers || [];
  if (!attackers.length) return;
  const center = root.querySelector('.center');
  const tray = node('section', 'ct-battle-line');
  tray.setAttribute('aria-label', 'Incoming attackers and block assignments');
  const attackPayments = globalThis.MTG.attackTaxPaymentText(pd.q.attackTaxPayments);
  if (attackPayments) {
    const receipt = node('div', 'combat-tax-summary', attackPayments);
    receipt.dataset.testid = 'attack-costs-paid';
    tray.append(receipt);
  }
  const copy = node('div', 'ct-battle-line-label');
  copy.append(node('b', '', pd.q.type === 'blockers' ? 'Incoming attack' : 'Attack declared'),
    node('small', '', `${attackers.length} creature${attackers.length === 1 ? '' : 's'}`));
  tray.append(copy);
  const cards = node('div', 'ct-battle-line-cards');
  const assignments = pd.q.type === 'blockers' ? ui.blockAssignments(pd) : [];
  for (const attacker of attackers) {
    const group = node('div', 'ct-battle-pair');
    const item = button('', () => {}, 'ct-battle-attacker');
    item.dataset.combatAttacker = String(attacker.iid);
    const face = node('span', 'ct-battle-art');
    face.innerHTML = globalThis.MTG.cardArtHTML(attacker);
    const blockers = assignments.filter(pair => pair.attacker === attacker).map(pair => pair.blocker);
    const coverage = pd.q.type === 'blockers' ? blockCoverage(ui, game, pd, attacker, blockers.length) : '';
    const target = attacker.attacking === ui.me ? 'You' : attacker.attacking?.name || 'Defender';
    const text = node('span', 'ct-battle-copy');
    const keywords = ['flying', 'menace', 'trample', 'deathtouch', 'first strike', 'double strike'].filter(key => attacker.kw(key));
    const stats = node('strong', '', `${attacker.power}/${attacker.toughness}`);
    if (coverage) stats.append(node('span', 'ct-battle-coverage', coverage));
    text.append(node('b', '', attacker.name), stats, node('small', '', `→ ${target}`));
    if (keywords.length) text.append(node('small', 'ct-combat-keywords', keywords.join(' · ')));
    item.append(face, text);
    bindEntity(ui, item, attacker, pd.q.type === 'blockers' ? () => chooseAttacker(ui, pd, attacker) : () => inspect(ui, attacker),
      pd.mode === attacker, `${attacker.name}, ${attacker.power}/${attacker.toughness}, attacking ${target}. ${coverage ? coverage + '. Choose blockers.' : 'Inspect attacker.'}`);
    ui.registerArenaDropTarget(item, { kind: 'entity', value: attacker });
    group.append(item);
    if (pd.q.type === 'blockers') {
      const links = node('div', 'ct-battle-blocks');
      for (const blocker of blockers) {
        const remove = button('', () => ui.assignBlocker(blocker, attacker), 'ct-block-link');
        remove.append(node('span', '', blocker.name), ' ×');
        remove.title = `Remove ${blocker.name} from blocking ${attacker.name}`;
        remove.setAttribute('aria-label', remove.title);
        links.append(remove);
      }
      if (!blockers.length) links.append(node('span', 'ct-unblocked', attacker.cur.unblockable ? 'Unblockable' : 'Unblocked'));
      group.append(links);
    }
    cards.append(group);
  }
  tray.append(cards);
  center.replaceChildren(tray);
}

export function renderBattlefieldCombat(ui, game, root) {
  syncDefenseSheet(ui);
  const pd = ui.pending, active = combatDecision(pd) && pd.boardPeek;
  const undo = combatUndo(ui, pd);
  const mobile = window.matchMedia('(max-width: 900px)').matches;
  const pane = mobile ? createMobileCombat(ui, game, root, active ? pd : null) : null;
  root.classList.toggle('ct-battlefield-combat', !!active && !mobile);
  if (!active) {
    delete root.dataset.combatStep;
    if (undo) root.querySelector('.ct-combat-footer .btnrow .primary')?.before(undo);
    return;
  }
  root.dataset.combatStep = pd.q.type;
  root.querySelector('.ct-combat-ledger')?.remove();
  const rail = root.querySelector('.ct-decision-rail');
  rail.classList.add('ct-combat-dock');
  const prompt = rail.querySelector('.promptbar');
  prompt.replaceChildren();
  prompt.className = 'promptbar ct-combat-prompt';
  const heading = node('div', 'ct-combat-instruction');
  const actions = node('div', 'btnrow ct-combat-actions');
  const details = button('Details', () => { pd.boardPeek = false; ui.render(); }, 'ct-quiet-action');
  details.dataset.testid = 'back-to-combat-overlay';
  if (!mobile) actions.append(details);
  const clear = () => {
    if (ui.pending !== pd) return;
    pd.sel = []; pd.attackPending = []; pd.assigns.clear(); pd.blockPending = []; pd.mode = null; ui.render();
  };
  let statState = '';
  let hint, title, confirm, targets;

  if (pd.q.type === 'attackers') {
    const waiting = pd.attackPending || [];
    const solo = soloDraft(ui, game);
    const legal = new Map();
    const legalFor = card => {
      if (!legal.has(card)) legal.set(card, ui.arenaLegalAttackTargets(card, pd));
      return legal.get(card);
    };
    const totalPower = combinedPower(pd.sel);
    if (pd.sel.length) statState = 'attacking';
    title = pd.sel.length ? `${pd.sel.length} attacker${pd.sel.length === 1 ? '' : 's'} · ${totalPower} power` : 'Choose attackers';
    const preview = solo && pd.sel.length ? attackPreview(game, pd.sel) : '';
    hint = waiting.length ? `${waiting.length} selected · choose a defender`
      : preview || (pd.attackTarget ? `Attacking ${pd.attackTarget.name} · choose creatures`
        : pd.sel.length ? 'Ready · add more or confirm below' : 'Tap creatures, then a defender');
    const offered = pd.q.attackTargets || [...(pd.q.opponents || []),
      ...game.bf().filter(card => card.is('Planeswalker') && card.ctrl !== ui.me)];
    targets = offered.filter(target => pd.q.eligible.some(card => legalFor(card).includes(target)));
    const defenders = node('div', 'ct-defender-choices');
    if (solo && mobile) {
      defenders.classList.add('ct-solo-defenders');
      defenders.dataset.columns = String(Math.min(3, targets.length));
    }
    defenders.setAttribute('aria-label', 'Choose defender');
    for (const target of targets) {
      const assigned = pd.sel.filter(entry => entry.target === target);
      const count = assigned.length;
      const power = combinedPower(assigned);
      const walker = target.iid != null;
      const battle = walker && target.is('Battle');
      const stat = walker ? battle ? `${target.counters.defense || 0} defense` : `${target.counters.loyalty || 0} loyalty` : `${target.life} life`;
      const owner = walker ? battle ? `protected by ${target.protector?.name || 'unassigned'}` : target.ctrl.name : '';
      const type = battle ? 'Battle' : walker ? 'Planeswalker' : '';
      const matching = waiting.filter(card => legalFor(card).includes(target)).length;
      const canAssign = !waiting.length || matching > 0;
      const untapped = solo && !walker ? game.creatures(target).filter(card => !card.tapped).length : null;
      const defense = untapped !== null ? `${untapped} untapped` : '';
      const availability = solo && waiting.length ? `${matching}/${waiting.length} eligible` : '';
      const context = availability || defense;
      const pick = button('', () => chooseDefender(ui, pd, target), `ct-defender-choice${walker ? ' ct-defender-walker' : ''}${count ? ' has-attackers' : ''}`);
      if (context) pick.classList.add('ct-defender-preview');
      const identity = node('span', 'ct-defender-identity');
      const summary = walker ? `◆ ${stat}${battle ? '' : ` · ${owner}`}` : stat;
      const compact = solo && mobile && !walker;
      identity.append(node('b', '', target.name), node('small', '', context && !compact ? `${summary} · ${context}` : summary));
      if (compact) identity.append(node('small', 'ct-defender-untapped', defense));
      if (battle) identity.append(node('small', '', owner));
      const allocation = node('span', 'ct-defender-allocation', count ? `${count} ⚔ · ${power} power`
        : !canAssign ? 'Cannot attack' : compact ? availability || 'Choose' : 'Choose defender');
      pick.append(identity, allocation);
      if (compact && count && availability) pick.append(node('small', 'ct-partial-choice', availability));
      if (solo && !walker) {
        pick.dataset.attackCount = String(count);
        pick.dataset.attackPower = String(power);
      }
      pick.dataset.combatDefender = entityKey(target);
      pick.disabled = !canAssign;
      const extra = [defense && `${defense} creature${untapped === 1 ? '' : 's'}`, availability && `${availability} from selection`].filter(Boolean).join(' · ');
      pick.title = `${target.name} · ${type ? `${type} · ` : ''}${stat}${walker ? ` · ${owner}` : ''}${extra ? ` · ${extra}` : ''}`;
      pick.setAttribute('aria-label', `Attack ${target.name}, ${type ? `${type.toLowerCase()}, ` : ''}${stat}${battle ? `, ${owner}` : ''}. ${count} attacker${count === 1 ? '' : 's'} assigned, ${power} power.${extra ? ` ${extra}.` : ''}${canAssign ? '' : ' Selected creatures cannot attack this defender.'}`);
      pick.setAttribute('aria-pressed', String(pd.attackTarget === target));
      ui.registerArenaDropTarget(pick, { kind: 'entity', value: target });
      defenders.append(pick);
      const elements = mobile ? [] : target.iid != null ? root.querySelectorAll(`.mini[data-iid="${target.iid}"]`)
        : root.querySelectorAll(`.opprow[data-player-id="${target.idx}"] .opphead, .ct-seat[data-focus-player="${target.idx}"]`);
      for (const element of elements) bindEntity(ui, element, target, () => chooseDefender(ui, pd, target), pd.attackTarget === target, `Attack ${target.name}`);
    }
    heading.append(defenders);
    const all = button('All attack', () => {
      if (ui.pending !== pd) return;
      for (const card of pd.q.eligible) {
        if (pd.sel.some(entry => entry.card === card) || pd.attackPending.includes(card)) continue;
        const legal = ui.arenaLegalAttackTargets(card, pd);
        if (pd.attackTarget && legal.includes(pd.attackTarget)) pd.sel.push({ card, target: pd.attackTarget });
        else if (legal.length) pd.attackPending.push(card);
      }
      ui.render();
    }, 'ct-quiet-action');
    all.disabled = !pd.q.eligible.length;
    all.dataset.testid = 'combat-all-attack';
    actions.append(all);
    if (solo && pd.q.opponents?.length > 1) {
      const pool = waiting.length ? waiting : pd.q.eligible;
      const canSpread = pool.some(card => card.zone === 'battlefield' && !pd.sel.some(entry => entry.card === card) &&
        targets.some(target => pd.q.opponents.includes(target) && legalFor(card).includes(target)));
      const pair = node('div', 'ct-spread-pair');
      pair.setAttribute('role', 'group');
      pair.setAttribute('aria-label', waiting.length ? 'Spread selected attackers' : 'Spread unassigned attackers');
      pair.append(spreadButton(ui, game, pd, canSpread, 'count'), spreadButton(ui, game, pd, canSpread, 'power'));
      (mobile ? heading : actions).append(pair);
      actions.classList.add('ct-with-spread');
    }
    const missingForced = (pd.q.forced || []).filter(card => legalFor(card).length && !pd.sel.some(entry => entry.card === card));
    if (missingForced.length) hint = `${hint} · ${missingForced.length} must attack`;
    confirm = button(pd.sel.length ? `Attack (${pd.sel.length})` : 'No attacks', () => {
      if (ui.pending === pd) ui.resolvePending(pd.sel.map(entry => ({ card: entry.card, target: entry.target })));
    }, 'primary');
    confirm.disabled = !!missingForced.length || !!waiting.length;
    if (preview) confirm.title = `${preview}. Power is before blocks and responses.`;
    for (const card of pd.q.eligible) for (const element of root.querySelectorAll(`${mobile ? '.ct-mobile-combat-card' : '.mini'}[data-iid="${card.iid}"]`)) {
      const assigned = pd.sel.find(entry => entry.card === card);
      const selected = !!assigned || waiting.includes(card);
      const state = assigned ? `Attacking ${assigned.target.name}. Remove attacker.`
        : waiting.includes(card) ? 'Selected, choose a defender. Remove selection.' : 'Select attacker.';
      bindEntity(ui, element, card, () => ui.toggleAttacker(card), selected, `${card.name}, ${card.power}/${card.toughness}. ${state}`);
      element.classList.toggle('ct-attack-pending', waiting.includes(card));
    }
  } else if (pd.q.type === 'blockers') {
    const waiting = pd.blockPending || [];
    hint = waiting.length ? `${waiting.length} selected · choose an attacker`
      : pd.mode ? `Blocking ${pd.mode.name} · choose blockers` : mobile ? 'Tap an attacker, then a blocker' : 'Select a blocker, then an attacker';
    const blocks = ui.blockAssignments(pd);
    const covered = new Set(blocks.map(pair => pair.attacker));
    const open = pd.q.attackers.filter(card => !covered.has(card));
    const openPower = open.reduce((sum, card) => sum + Math.max(0, Number(card.power) || 0), 0);
    title = `${open.length} of ${pd.q.attackers.length} unblocked · ${openPower} power`;
    statState = open.length ? 'open' : 'covered';
    const legal = game.blockDeclarationLegal(pd.q.attackers, blocks);
    const forecast = defenseControl(ui, game, pd, legal, blocks);
    if (forecast) {
      if (pane) pane.querySelector('.ct-mobile-combat-life').after(forecast);
      else heading.append(forecast);
    }
    if (!legal) {
      title = `${blocks.length} block${blocks.length === 1 ? '' : 's'} assigned`;
      statState = 'pending';
      const incomplete = pd.q.attackers.find(attacker => {
        const n = blocks.filter(pair => pair.attacker === attacker).length, bounds = game.blockerBounds(attacker);
        return n > 0 && (n < bounds.min || n > bounds.max);
      });
      hint = game.onlinePresentation && game.session.preview(blocks).pending
        ? 'Checking blocks…'
        : mobile ? 'Check your blocking restrictions' : 'Check blocking restrictions in Details';
      if (incomplete) {
        const bounds = game.blockerBounds(incomplete), count = blocks.filter(pair => pair.attacker === incomplete).length;
        hint = `${incomplete.name} needs ${count < bounds.min ? `at least ${bounds.min}` : `at most ${bounds.max}`} blockers`;
      }
    }
    confirm = button(blocks.length ? `Block (${blocks.length})` : 'No blocks', () => {
      if (ui.pending === pd && game.blockDeclarationLegal(pd.q.attackers, ui.blockAssignments(pd))) ui.resolvePending(ui.blockAssignments(pd));
    }, 'primary');
    confirm.disabled = !legal || !!waiting.length;
    for (const card of pd.q.potential) for (const element of root.querySelectorAll(`${mobile ? '.ct-mobile-combat-card' : '.mini'}[data-iid="${card.iid}"]`)) {
      const selected = waiting.includes(card) || ui.blockTargets(card, pd).length > 0;
      bindEntity(ui, element, card, () => chooseBlocker(ui, pd, card), selected, `${card.name}. ${selected ? 'Change blocker' : 'Select blocker'}.`);
      element.classList.toggle('ct-block-pending', waiting.includes(card));
      element.classList.toggle('ct-block-unavailable', !!pd.mode && !game.canBlock(card, pd.mode) && !ui.blockTargets(card, pd).length);
    }
    for (const card of pd.q.attackers) for (const element of mobile ? [] : root.querySelectorAll(`.mini[data-iid="${card.iid}"]`))
      bindEntity(ui, element, card, () => chooseAttacker(ui, pd, card), pd.mode === card, `Block ${card.name}`);
    combatTray(ui, game, root, pd);
  } else {
    const direct = pd.q.attackers.filter(card => card.attacking === ui.me).length;
    title = `${pd.q.attackers.length} attacker${pd.q.attackers.length === 1 ? '' : 's'} · ${direct} attacking you`;
    statState = direct ? 'open' : 'attacking';
    const defending = pd.q.attackers.some(card => globalThis.MTG.defendingPlayerV92(card.attacking) === ui.me);
    hint = mobile && defending ? 'After responses, assign your blockers here in Combat' : 'Responses and blockers come next';
    confirm = button('Continue', () => { if (ui.pending === pd) ui.resolvePendingEntry(pd, null); }, 'primary');
    combatTray(ui, game, root, pd);
  }
  if (undo) actions.append(undo);
  if (pd.q.type !== 'combatReview' && (pd.sel.length || pd.attackPending?.length || pd.assigns.size || pd.blockPending?.length)) {
    const reset = button('Clear', clear, 'ct-quiet-action');
    reset.dataset.testid = 'combat-clear'; actions.append(reset);
  }
  const copy = node('div', 'ct-combat-copy');
  copy.setAttribute('role', 'status');
  if (statState) copy.dataset.combatStat = statState;
  copy.append(node('b', '', title), node('span', '', hint));
  heading.prepend(copy);
  confirm.dataset.testid = 'confirm-combat-battlefield';
  actions.append(confirm);
  prompt.append(heading, actions);
  if (pane) finishMobileCombat(ui, root, pd, pane, heading, actions, prompt, targets);
}

// Draw after the stable arena DOM has been committed. Recompute on scroll and
// resize, and omit clipped endpoints rather than pointing at unrelated cards.
export function queueCombatConnections(ui) {
  if (ui.retired) return;
  if (connectionOwner !== ui) connectionOwner?._combatLinesCleanup?.();
  const root = document.querySelector('#game');
  if (connectionOwner !== ui || ui._combatLinesRoot !== root) {
    ui._combatLinesCleanup?.();
    connectionOwner = ui;
    const refresh = () => queueCombatConnections(ui);
    root?.addEventListener('scroll', refresh, true);
    window.addEventListener('resize', refresh);
    ui._combatLinesRoot = root;
    ui._combatLinesCleanup = () => {
      root?.removeEventListener('scroll', refresh, true);
      window.removeEventListener('resize', refresh);
      cancelAnimationFrame(ui._combatLinesFrame);
      ui._combatLinesCleanup = null;
      ui._combatLinesRoot = null;
      if (connectionOwner === ui) connectionOwner = null;
    };
  }
  cancelAnimationFrame(ui._combatLinesFrame);
  ui._combatLinesFrame = requestAnimationFrame(() => drawConnections(ui));
}
function drawConnections(ui) {
  if (connectionOwner !== ui) return;
  const root = document.querySelector('#game');
  root?.querySelector('.ct-combat-lines')?.remove();
  const pd = ui.pending;
  if (!root || !combatDecision(pd) || !pd.boardPeek || ui.sheet || root.querySelector('.overlay')) return;
  const links = pd.q.type === 'attackers' ? pd.sel.map(entry => [entry.card, entry.target])
    : pd.q.type === 'blockers' ? ui.blockAssignments(pd).map(pair => [pair.blocker, pair.attacker]) : [];
  if (!links.length) return;
  const rect = root.getBoundingClientRect();
  const endpoint = (entity, target) => {
    const nodes = [...root.querySelectorAll(`[data-combat-entity="${entityKey(entity)}"]`)];
    if (target && pd.q.type === 'blockers') nodes.sort((a, b) => Number(b.hasAttribute('data-combat-attacker')) - Number(a.hasAttribute('data-combat-attacker')));
    for (const element of nodes) {
      const r = element.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      let clipped = false;
      for (let parent = element.parentElement; parent && parent !== root; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (style.display === 'contents' || style.overflow === 'visible') continue;
        const box = parent.getBoundingClientRect();
        if (x < box.left || x > box.right || y < box.top || y > box.bottom) { clipped = true; break; }
      }
      if (!clipped) return { x: x - rect.left, y: (target ? r.bottom : r.top) - rect.top };
    }
    return null;
  };
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.classList.add('ct-combat-lines');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
  for (const [source, target] of links) {
    const a = endpoint(source, false), b = endpoint(target, true);
    if (!a || !b) continue;
    const path = document.createElementNS(ns, 'path');
    const middle = (a.y + b.y) / 2;
    path.setAttribute('d', `M ${a.x} ${a.y} C ${a.x} ${middle}, ${b.x} ${middle}, ${b.x} ${b.y}`);
    svg.append(path);
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', b.x); dot.setAttribute('cy', b.y); dot.setAttribute('r', '3'); svg.append(dot);
  }
  root.append(svg);
}
