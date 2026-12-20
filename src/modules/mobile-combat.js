// Phone combat uses the same declaration drafts and confirmation callbacks as
// the battlefield, in a dedicated tab with touch-sized public card controls.
const node = (tag, cls, text) => {
  const item = document.createElement(tag);
  item.className = cls;
  if (text !== undefined) item.textContent = text;
  return item;
};
const button = (label, action, cls = '') => {
  const item = node('button', cls, label);
  item.type = 'button'; item.onclick = action;
  return item;
};
const inspect = (ui, card) => { ui.sheet = { card }; ui.render(); };
// Granted abilities count too: a creature with haste from its Equipment shows it, as the desktop pool does.
const keywords = card => ['haste', 'flying', 'reach', 'menace', 'trample', 'deathtouch', 'first strike', 'double strike', 'lifelink', 'vigilance', 'indestructible', 'infect', 'wither']
  .filter(key => card.kw(key)).join(' · ');
const defenderText = (ui, target) => target?.combatDestinationRemoved === true
  ? `${target.name} · original defender ${target.defendingPlayer.name}`
  : target?.iid != null
    ? target.is('Battle')
      ? `${target.name} · ${target.counters.defense || 0} defense · protected by ${target.protector?.name || 'unassigned'}`
      : `${target.name} · ${target.counters.loyalty || 0} loyalty · ${target.ctrl.name}, ${target.ctrl.life} life`
    : `${target === ui.me ? 'You' : target?.name || 'Defender'} · ${target?.life ?? '—'} life`;
function cardDetails(ui, card, copy, showTapped = false) {
  const abilities = keywords(card);
  if (abilities) copy.append(node('small', 'ct-mobile-combat-keywords', abilities));
  const state = [showTapped ? card.tapped ? 'Tapped' : 'Untapped' : '', card.cur.unblockable ? "Can't be blocked" : '',
    card.cur.cantBlock ? "Can't block" : ''].filter(Boolean);
  if (state.length) copy.append(node('small', 'ct-mobile-combat-card-state', state.join(' · ')));
  const damage = ui.markedDamageState(card);
  if (damage) {
    const marked = node('small', 'ct-mobile-combat-damage', `${damage.amount} damage marked`);
    marked.title = damage.detail;
    // Beside power/toughness, on a line the row already has: damage lands
    // while the live combat is still playing over these rows, and a new line
    // would push every row below it away from its hit.
    const stats = copy.querySelector(':scope > strong');
    if (stats) {
      const line = node('span', 'ct-mobile-combat-stats');
      stats.replaceWith(line);
      line.append(stats, marked);
    } else copy.append(marked);
  }
}
const face = card => {
  const art = node('span', 'ct-mobile-combat-art');
  art.innerHTML = globalThis.MTG.cardArtHTML(card);
  return art;
};

// The blockers each attacker had this turn. The engine forgets a blocker once
// it leaves the battlefield; the row still says what became of it.
const seenBlockers = new WeakMap();
function blockerMemory(game) {
  let memory = seenBlockers.get(game);
  if (!memory || memory.turn !== game.turnNo) seenBlockers.set(game, memory = {turn: game.turnNo, byAttacker: new Map()});
  return memory.byAttacker;
}
function rememberBlockers(game, attacker, blockers) {
  const memory = blockerMemory(game), known = memory.get(attacker.iid) || new Set();
  for (const blocker of blockers) known.add(blocker);
  memory.set(attacker.iid, known);
}
function goneBlockers(game, attacker) {
  const gone = [...(blockerMemory(game).get(attacker.iid) || [])].filter(blocker => blocker.zone !== 'battlefield');
  return gone.length && gone.every(blocker => blocker.zone === 'graveyard')
    ? `blocker${gone.length === 1 ? '' : 's'} died` : 'blocker left combat';
}

// When the list changes (a creature dies, a blocker leaves), rows slide to
// their new places instead of jumping under the effects still playing over
// them. Places are kept in the list's own coordinates, so scrolling between
// renders is not a move. A slide cut short by a render carries on from where
// the row was.
const rowPlaces = new WeakMap();
const SLIDE = 280;
function slideRows(ui, game, history) {
  if (!history.isConnected || typeof history.getBoundingClientRect !== 'function') return;
  const box = history.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const previous = rowPlaces.get(ui), same = previous?.game === game && previous.turn === game.turnNo;
  const now = performance.now(), places = new Map(), moves = [];
  for (const row of history.querySelectorAll(':scope > [data-attacker-id], :scope > [data-flip-key], [data-blocker-id]')) {
    const parent = row.dataset.blockerId ? row.closest('[data-attacker-id]') : null;
    const key = row.dataset.blockerId ? `b${row.dataset.blockerId}` : row.dataset.attackerId ? `a${row.dataset.attackerId}` : row.dataset.flipKey;
    const top = row.getBoundingClientRect().top - (parent ? parent.getBoundingClientRect().top : box.top - history.scrollTop);
    const before = same ? previous.places.get(key) : null;
    let dy = 0;
    if (before) {
      const t = Math.min(1, (now - before.at) / SLIDE), left = before.dy * (1 - t) ** 3;
      dy = before.top + left - top;
    }
    const move = Math.abs(dy) > 2 && Math.abs(dy) < 400;
    places.set(key, {top, dy: move ? dy : 0, at: now});
    if (move) moves.push([row, dy]);
  }
  rowPlaces.set(ui, {game, turn: game.turnNo, places});
  if (ui.reducedMotion || document.body.classList.contains('reduced-motion') || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  for (const [row, dy] of moves) row.animate?.([{transform: `translateY(${dy}px)`}, {transform: 'none'}], {duration: SLIDE, easing: 'cubic-bezier(.33, 1, .68, 1)'});
}

// Reuse public card faces for both the editable draft and declared blocks.
// Inspection and removal are separate controls so looking at a card is safe.
function blockerCards(ui, attacker, blockers, pd = null) {
  const list = node('div', 'ct-mobile-combat-blockers');
  list.setAttribute('aria-label', `Blocking ${attacker.name}`);
  for (const blocker of blockers) {
    const row = node('article', 'ct-mobile-combat-unit ct-mobile-combat-blocker');
    row.dataset.blockerId = String(blocker.iid);
    const card = button('', () => inspect(ui, blocker), 'ct-mobile-combat-card');
    card.dataset.iid = String(blocker.iid);
    card.setAttribute('aria-label', `Inspect ${blocker.name}, blocking ${attacker.name}`);
    const copy = node('span', 'ct-mobile-combat-unit-copy');
    copy.append(node('b', '', blocker.name), node('strong', '', `${blocker.power}/${blocker.toughness}`));
    cardDetails(ui, blocker, copy);
    card.append(face(blocker), copy);
    row.append(card);
    if (pd) {
      const remove = button('×', () => {
        if (ui.pending === pd) ui.assignBlocker(blocker, attacker);
      }, 'ct-block-link ct-mobile-combat-remove');
      remove.setAttribute('aria-label', `Remove ${blocker.name} from blocking ${attacker.name}`);
      row.append(remove);
    }
    list.append(row);
  }
  return list;
}

// Public creatures only. Untapped is a board fact, not a promise that a
// creature can block every attacker (or that all blocks are legal together).
function defendingCreatures(ui, game, pd, offered) {
  const section = node('section', 'ct-mobile-combat-defense');
  section.setAttribute('aria-label', 'Defending creatures');
  section.append(node('h3', '', 'Defending creatures'));
  const players = [...new Set(offered.map(target => globalThis.MTG.defendingPlayerV92(target)))];
  const focused = pd.attackTarget || pd.sel.at(-1)?.target;
  const focusedPlayer = globalThis.MTG.defendingPlayerV92(focused);
  pd.mobileDefenseOpen ||= {};
  for (const player of players) {
    const creatures = game.creatures(player);
    const group = node('details', 'ct-mobile-combat-defense-player');
    group.dataset.defensePlayer = String(player.idx);
    group.open = pd.mobileDefenseOpen[player.idx] ?? (player === focusedPlayer);
    group.ontoggle = () => {
      if (group.isConnected && ui.pending === pd) pd.mobileDefenseOpen[player.idx] = group.open;
    };
    const summary = node('summary', '');
    // "1/1 untapped creatures" read like a creature's power and toughness.
    const untapped = creatures.filter(card => !card.tapped).length;
    summary.append(node('b', '', defenderText(ui, player)),
      node('span', '', creatures.length
        ? `${untapped} of ${creatures.length} creature${creatures.length === 1 ? '' : 's'} untapped` : 'No creatures'));
    group.append(summary);
    const list = node('div', 'ct-mobile-combat-defense-cards');
    for (const creature of [...creatures].sort((a, b) => Number(a.tapped) - Number(b.tapped))) {
      const card = button('', () => inspect(ui, creature), 'ct-mobile-combat-card ct-mobile-combat-defense-card');
      card.dataset.defenseCard = String(creature.iid);
      const copy = node('span', 'ct-mobile-combat-unit-copy');
      copy.append(node('b', '', creature.faceDown ? 'Face-down creature' : creature.name), node('strong', '', `${creature.power}/${creature.toughness}`));
      cardDetails(ui, creature, copy, true);
      card.setAttribute('aria-label', `Inspect ${[...copy.children].map(item => item.textContent).join(', ')}`);
      card.append(face(creature), copy);
      list.append(card);
    }
    if (!creatures.length) list.append(node('p', '', 'No creatures on the battlefield.'));
    group.append(list);
    section.append(group);
  }
  return section;
}

export function createMobileCombat(ui, game, root, pd) {
  const pane = node('section', 'ct-mobile-combat');
  pane.setAttribute('aria-label', 'Combat');
  const head = node('header', 'ct-mobile-combat-head');
  const title = pd?.q.type === 'attackers' ? 'Declare attackers' : pd?.q.type === 'blockers' ? 'Assign blockers'
    : pd ? 'Review attack' : game.phase === 'combat' ? 'Combat in progress' : 'Combat';
  head.append(node('h2', '', title));
  const life = node('span', 'ct-mobile-combat-life', `You · ${ui.me.life} life`);
  ui.markLifeHit?.(life, ui.me);
  head.append(life);
  const hasReplay = !!ui.hasCombatReplay?.(game);
  if (hasReplay) {
    const replay = button('Replay last combat', () => ui.replayLastCombat(), 'pbtn ct-mobile-combat-replay');
    replay.dataset.testid = 'replay-last-combat';
    head.append(replay);
  }
  const targets = node('div', 'ct-mobile-combat-targets');
  pane.append(head, targets);
  const roster = node('div', 'ct-mobile-combat-roster');
  roster.tabIndex = 0;
  roster.setAttribute('role', 'region');
  const blockerLabel = pd?.q.chosenByAttacker ? 'Defending blockers' : 'Your blockers';
  roster.setAttribute('aria-label', pd?.q.type === 'blockers' ? blockerLabel : 'Your attackers');
  const cards = pd?.q.type === 'attackers' ? pd.q.eligible.filter(card => card.zone === 'battlefield')
    : pd?.q.type === 'blockers' ? pd.q.potential : [];
  const blocks = pd?.q.type === 'blockers' ? ui.blockAssignments(pd) : [];
  if (pd?.q.type === 'blockers') {
    const assigned = new Set(blocks.map(pair => pair.blocker)).size;
    roster.append(node('h3', 'ct-mobile-combat-roster-title', `${blockerLabel} · ${assigned}/${cards.length} assigned`));
  }
  for (const card of cards) {
    const row = node('article', 'ct-mobile-combat-unit');
    const pick = button('', () => {}, 'ct-mobile-combat-card');
    pick.dataset.iid = String(card.iid);
    const copy = node('span', 'ct-mobile-combat-unit-copy');
    copy.append(node('b', '', card.name), node('strong', '', `${card.power}/${card.toughness}`));
    cardDetails(ui, card, copy);
    const assigned = pd.q.type === 'attackers' ? pd.sel.find(entry => entry.card === card)?.target : null;
    const blocked = blocks.filter(pair => pair.blocker === card).map(pair => pair.attacker.name);
    const waiting = (pd.attackPending || []).includes(card) || (pd.blockPending || []).includes(card);
    const unavailable = pd.q.type === 'attackers' ? pd.attackTarget && !ui.arenaLegalAttackTargets(card, pd).includes(pd.attackTarget)
      : pd.mode && !game.canBlock(card, pd.mode);
    pick.disabled = !!unavailable && !assigned && !blocked.length && !waiting;
    const state = assigned ? `→ ${assigned.name}` : blocked.length ? `Blocks ${blocked.join(', ')}`
      : waiting ? 'Selected · choose a target' : unavailable ? `Cannot ${pd.q.type === 'attackers' ? `attack ${pd.attackTarget.name}` : `block ${pd.mode.name}`}`
        : pd.q.type === 'attackers' && pd.attackTarget ? `Tap to attack ${pd.attackTarget.name}`
        : pd.q.type === 'blockers' && pd.mode ? `Tap to block ${pd.mode.name}` : 'Tap to select';
    copy.append(node('span', 'ct-mobile-combat-assignment', state));
    if ((pd.q.forced || []).includes(card)) copy.append(node('small', 'ct-mobile-combat-required', 'Must attack if able'));
    pick.append(face(card), copy);
    const details = button('Inspect', () => inspect(ui, card), 'ct-mobile-combat-inspect');
    details.setAttribute('aria-label', `Inspect ${card.name}`);
    row.append(pick, details);
    roster.append(row);
  }
  if (pd && pd.q.type !== 'combatReview') {
    if (!cards.length) roster.append(node('p', 'ct-mobile-combat-empty', pd.q.type === 'attackers' ? 'No creatures can attack.' : 'No creatures can block.'));
    pane.append(roster);
  }
  if (!pd) {
    const history = node('div', 'ct-mobile-combat-history');
    // Entry choices can run after an entrant joins combat but before it is
    // available on the battlefield with its final characteristics.
    const battlefield = new Set(game.bf());
    const attackers = game.phase === 'combat' ? (game.combat?.attackers || []).filter(card => battlefield.has(card) && card.attacking) : [];
    if (!attackers.length) {
      history.classList.add('is-empty');
      const mark = node('span', 'ct-mobile-combat-emptymark');
      mark.innerHTML = globalThis.MTG.icon('attack');
      history.append(mark);
      history.append(node('p', 'ct-mobile-combat-empty', game.phase === 'combat'
        ? 'Waiting for attackers. Combat choices will open here when it is your turn to decide.'
        : hasReplay ? 'Replay last combat to review the damage and effects. Your next attack and block choices will appear here.'
        : 'Your attacks, blocks and combat assignments appear here during combat.'));
    }
    for (const attacker of attackers) {
      const group = node('article', 'ct-mobile-combat-matchup');
      group.dataset.attackerId = String(attacker.iid);
      const card = button('', () => inspect(ui, attacker), 'ct-mobile-combat-card');
      card.dataset.iid = String(attacker.iid);
      card.setAttribute('aria-label', `Inspect ${attacker.name}`);
      const copy = node('span', 'ct-mobile-combat-unit-copy');
      const blockers = (attacker.blockedBy || []).filter(blocker => blocker.zone === 'battlefield');
      rememberBlockers(game, attacker, blockers);
      const afterBlocks = ['firstStrike', 'damage', 'endCombat'].includes(game.step)
        || game.step === 'blockers' && (ui.pending?.q.type === 'priority' || ui.react?.q.type === 'priority');
      const assignment = node('span', 'ct-mobile-combat-assignment', `→ ${defenderText(ui, attacker.attacking)}`);
      // Live combat charges here, and damage to that player shows here, when
      // the defending player's seat is not in this view.
      if (attacker.attacking?.iid == null && Number.isInteger(attacker.attacking?.idx)) assignment.dataset.defenderPlayer = String(attacker.attacking.idx);
      copy.append(node('b', '', attacker.name), node('strong', '', `${attacker.power}/${attacker.toughness}`),
        assignment,
        node('small', 'ct-mobile-combat-block-status', blockers.length ? `Blocked by ${blockers.length} creature${blockers.length === 1 ? '' : 's'}`
          : attacker.wasBlocked ? `Blocked · ${goneBlockers(game, attacker)}` : afterBlocks ? 'Unblocked' : 'Awaiting blocks'));
      cardDetails(ui, attacker, copy);
      card.append(face(attacker), copy);
      group.append(card);
      if (blockers.length) group.append(blockerCards(ui, attacker, blockers));
      history.append(group);
    }
    const actions = node('div', 'ct-mobile-combat-links');
    actions.dataset.flipKey = 'links';
    actions.append(button('View battlefield', () => ui.showMobileView('mine'), 'pbtn'),
      button('View hand', () => ui.showMobileView('hand'), 'pbtn'));
    history.append(actions);
    pane.append(history);
    // After this render is in the page, before it is painted.
    queueMicrotask(() => slideRows(ui, game, history));
  }
  root.append(pane);
  return pane;
}

export function finishMobileCombat(ui, root, pd, pane, heading, actions, prompt, offered) {
  const targets = pane.querySelector('.ct-mobile-combat-targets');
  const defenders = heading.querySelector('.ct-defender-choices');
  if (defenders) targets.append(defenders, defendingCreatures(ui, ui.game, pd, offered));
  const incoming = root.querySelector('.ct-battle-line');
  if (incoming) {
    [...incoming.querySelectorAll('.ct-battle-pair')].forEach((pair, index) => {
      const attacker = pd.q.attackers[index];
      const copy = pair.querySelector('.ct-battle-copy');
      copy.querySelector('small').textContent = `→ ${defenderText(ui, attacker.attacking)}`;
      copy.querySelector('.ct-combat-keywords')?.remove();
      cardDetails(ui, attacker, copy);
    });
    if (pd.q.type === 'blockers') [...incoming.querySelectorAll('.ct-battle-pair')].forEach((pair, index) => {
      const attacker = pd.q.attackers[index];
      const row = node('div', 'ct-mobile-combat-incoming');
      const pick = pair.querySelector('.ct-battle-attacker');
      pick.before(row);
      const details = button('Inspect', () => inspect(ui, attacker), 'ct-mobile-combat-inspect');
      details.setAttribute('aria-label', `Inspect ${attacker.name}`);
      row.append(pick, details);
      const assigned = ui.blockAssignments(pd).filter(block => block.attacker === attacker).map(block => block.blocker);
      pick.querySelector('.ct-battle-copy').append(node('small', 'ct-mobile-combat-pick-hint',
        pd.mode === attacker ? 'Choose blockers' : 'Tap to assign blockers'));
      const blocks = blockerCards(ui, attacker, assigned, pd);
      blocks.classList.add('ct-battle-blocks');
      if (!assigned.length) blocks.append(node('span', 'ct-unblocked', attacker.cur.unblockable ? 'Unblockable' : 'No blockers assigned'));
      pair.querySelector('.ct-battle-blocks').replaceWith(blocks);
    });
    targets.append(incoming);
  }
  pane.querySelector('.ct-mobile-combat-head').append(heading);
  if (ui.mobileView === 'combat') prompt.replaceChildren(actions);
  else {
    const copy = node('span', 'ct-mobile-combat-return', pd.q.type === 'attackers' ? 'Assign your attackers in Combat'
      : pd.q.type === 'blockers' ? 'Assign your blockers in Combat' : 'Review the attack in Combat');
    const back = button('Open Combat', () => ui.showMobileView('combat'), 'pbtn primary');
    back.dataset.testid = 'open-mobile-combat';
    prompt.replaceChildren(copy, back);
  }
}
