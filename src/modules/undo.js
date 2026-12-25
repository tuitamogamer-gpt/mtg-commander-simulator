// Undo for Solo tables. The rules engine is never run backwards: a rewind
// keeps the recorded decisions up to the chosen action, restores the newest
// turn snapshot at or before it and replays the few decisions in between
// through the same path as Continue. The random stream is part of the
// snapshot, so an undone draw or coin flip comes out the same again.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  // A snapshot is a full board. Older ones are thinned out, never the first
  // A snapshot is a full board, so only the opening one and the newest are
  // kept. Between them a rewind replays from the opening: slower, same table.
  const MAX_SNAPSHOTS = 48;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const shortName = card => String(card?.name || 'card').split(' // ')[0];

  // Only choices a player thinks of as "my move" become a stop. Targets,
  // payments and modes belong to the action that asked for them, and passing
  // priority changes nothing worth returning to.
  U.undoLabel = function (game, question, result) {
    const type = question?.type;
    if (type === 'main' || type === 'priority') {
      if (!result) return null;
      if (result.kind === 'cast') return `Cast ${shortName(result.card)}`;
      if (result.kind === 'land') return `Play ${shortName(result.card)}`;
      if (result.kind === 'activate') return `Use ${shortName(result.entry?.card)}`;
      if (type === 'main' && result.kind === 'done') return game?.phase === 'main1' ? 'Go to combat' : 'End turn';
      return null;
    }
    if (type === 'attackers') return result?.length ? `Attack with ${plural(result.length, 'creature')}` : 'No attack';
    if (type === 'blockers') return result?.length ? `Block with ${plural(result.length, 'creature')}` : 'No blocks';
    if (type === 'mulligan') return 'Opening hand';
    return null;
  };

  U.createUndoHistory = function (carried) {
    const marks = (carried?.marks || []).slice();
    const snapshots = (carried?.snapshots || []).slice();
    return {
      marks, snapshots,
      // `index` is the timeline position of the decision itself, so cutting
      // the timeline there asks the same question again.
      mark(index, label, turn) {
        if (!label || marks.some(entry => entry.index === index)) return;
        marks.push({ index, label, turn });
        marks.sort((a, b) => a.index - b.index);
      },
      snapshot(index, state, turn) {
        if (!state || !Number.isInteger(state.randomState)) return;
        const known = snapshots.findIndex(entry => entry.index === index && entry.turn === turn);
        if (known >= 0) snapshots.splice(known, 1);
        snapshots.push({ index, state, turn });
        snapshots.sort((a, b) => a.index - b.index || a.turn - b.turn);
        if (snapshots.length > MAX_SNAPSHOTS) snapshots.splice(1, 1);
      },
      last() { return marks.at(-1) || null; },
      // What survives a rewind to `index`: everything before it.
      plan(index) {
        const from = snapshots.filter(entry => entry.index <= index).at(-1) || null;
        return {
          index,
          state: from?.state || null,
          checkpointTimelineIndex: from ? from.index : undefined,
          history: {
            marks: marks.filter(entry => entry.index < index),
            snapshots: snapshots.filter(entry => entry.index <= index),
          },
        };
      },
    };
  };

  // The save handed to the ordinary resume path. Settings changed after the
  // chosen point are the player's current preference, not part of the move.
  U.buildRewindSave = function (save, plan, settings) {
    const decisions = save.decisions.slice(0, plan.index);
    const rewound = { ...save, decisions, state: plan.state };
    delete rewound.checkpointTimelineIndex;
    if (plan.state) rewound.checkpointTimelineIndex = plan.checkpointTimelineIndex;
    const then = U.accountSaveSettingsAt(rewound, decisions.length);
    const changed = {};
    for (const key of ['manaMode', 'prioMode']) if (settings?.[key] && settings[key] !== then[key]) changed[key] = settings[key];
    if (Object.keys(changed).length) decisions.push({ kind: 'side', action: { type: 'settings', ...changed } });
    rewound.summary = { ...save.summary, decisionCount: decisions.length };
    return rewound;
  };

  if (typeof document === 'undefined' || !U.UI) return;
  const P = U.UI.prototype;
  const node = (tag, cls, text) => {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (text !== undefined) element.textContent = text;
    return element;
  };

  // The engine must be waiting for this player: only then is nothing of the
  // current game still running while its replacement starts.
  P.undoState = function () {
    const undo = this.soloUndo;
    if (!undo) return { supported: false, ready: false, last: null };
    const waiting = !!this.pending || !!this.react;
    const last = undo.history.last();
    const ready = waiting && !!last && !this.game?.gameOver && !this.accountReplay && !this.fatalError;
    return { supported: true, ready, last,
      reason: ready ? '' : !last ? 'Nothing to undo yet' : 'Available when it is your decision' };
  };
  P.undoLast = function () {
    const state = this.undoState();
    if (state.ready) this.soloUndo.rewind(state.last.index, state.last.label);
  };
  P.renderUndoControls = function () {
    const state = this.undoState();
    if (!state.supported) return null;
    const group = node('div', 'ct-undo');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Take back a move');
    const undo = node('button', 'ct-undo-button');
    undo.type = 'button';
    undo.append(node('span', 'ct-undo-arrow', '↶'), node('span', '', 'Take back'));
    undo.disabled = !state.ready;
    undo.title = state.ready ? `Take back: ${state.last.label} (Ctrl+Z)` : state.reason;
    undo.setAttribute('aria-label', undo.title);
    undo.onclick = () => this.undoLast();
    const history = node('button', 'ct-undo-history', 'History');
    history.type = 'button';
    history.disabled = !state.ready;
    history.title = state.ready ? 'Choose the action to rewind to' : state.reason;
    history.onclick = () => { this.quickMenuOpen = 'undo'; this.render(); };
    group.append(undo, history);
    return group;
  };
  P.renderUndoHistory = function () {
    const overlay = node('div', 'quickmenuov');
    const panel = node('div', 'quickmenu undohistory');
    const close = () => { this.quickMenuOpen = false; this.render(); };
    const head = node('div', 'quickmenuhead');
    const title = node('div');
    title.append(node('span', '', 'Solo table'), node('h2', '', 'Rewind to an action'));
    const dismiss = node('button', 'quickmenuclose', '×');
    dismiss.type = 'button';
    dismiss.setAttribute('aria-label', 'Close undo history');
    dismiss.onclick = close;
    head.append(title, dismiss);
    const list = node('div', 'quickmenulist');
    list.append(node('p', 'undohistorynote', 'The table returns to the moment before the action you choose. Draws and other random results stay the same.'));
    const { ready } = this.undoState();
    let turn = null;
    for (const entry of [...(this.soloUndo?.history.marks || [])].reverse()) {
      if (entry.turn !== turn) {
        turn = entry.turn;
        list.append(node('h3', 'quickmenusection', turn ? `Turn ${turn}` : 'Before the first turn'));
      }
      const item = node('button', 'quickmenuitem');
      item.type = 'button';
      item.disabled = !ready;
      item.append(node('span', '', entry.label), node('small', '', 'Rewind to before this'));
      item.onclick = () => { if (this.undoState().ready) this.soloUndo.rewind(entry.index, entry.label); };
      list.append(item);
    }
    panel.append(head, list);
    overlay.append(panel);
    overlay.onclick = event => { if (event.target === overlay) close(); };
    return overlay;
  };

  const menu = P.renderQuickMenu;
  P.renderQuickMenu = function (game) {
    return this.quickMenuOpen === 'undo' ? this.renderUndoHistory() : menu.call(this, game);
  };
  document.addEventListener('keydown', event => {
    if (event.key?.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
    if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const ui = globalThis._ui;
    if (!ui?.soloUndo || !document.body.classList.contains('game-active') || ui.quickMenuOpen) return;
    event.preventDefault();
    ui.undoLast();
  });
})();
