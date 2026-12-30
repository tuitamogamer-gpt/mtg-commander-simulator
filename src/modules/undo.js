// Undo for Solo tables. The rules engine is never run backwards: a rewind
// keeps the recorded decisions up to the chosen action, restores the newest
// turn snapshot at or before it and replays the few decisions in between
// through the same path as Continue. The random stream is part of the
// snapshot, so an undone draw or coin flip comes out the same again.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  // Keep the opening snapshot and the most recent turn boundaries. A return
  // point shares those immutable boards and holds no live game or UI references.
  const MAX_SNAPSHOTS = 48;
  const MAX_REDOS = 12;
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
    if (type === 'mulligan') return result ? 'Mulligan' : 'Keep opening hand';
    return null;
  };

  U.soloMoveHistory = (state, legacyBoard) => {
    if (state.standardMatch || state.mode === 'practice' || state.onlineBridge || state.diagnosticReplay ||
        state.remoteHuman || state.remoteHumans?.length) return null;
    return U.createUndoHistory(state.undoHistory, legacyBoard);
  };

  U.createUndoHistory = function (carried, needsCheckpoint = false) {
    const marks = (carried?.marks || []).slice();
    const snapshots = (carried?.snapshots || []).slice();
    const future = (carried?.future || []).slice(-MAX_REDOS);
    return {
      marks, snapshots,
      // `index` is the timeline position of the decision itself, so cutting
      // the timeline there asks the same question again.
      mark(index, label, turn) {
        if (!label || needsCheckpoint || !Number.isInteger(index) || index < 0 || marks.some(entry => entry.index === index)) return;
        marks.push({ index, label, turn });
        marks.sort((a, b) => a.index - b.index);
      },
      snapshot(index, state, turn) {
        if (!Number.isInteger(index) || index < 0 || !Number.isInteger(state?.randomState)) return;
        needsCheckpoint = false;
        const known = snapshots.findIndex(entry => entry.index === index && entry.turn === turn);
        if (known >= 0) snapshots.splice(known, 1);
        snapshots.push({ index, state, turn });
        snapshots.sort((a, b) => a.index - b.index || a.turn - b.turn);
        if (snapshots.length > MAX_SNAPSHOTS) snapshots.splice(1, 1);
      },
      last() { return marks.at(-1) || null; },
      next() {
        const step = future.at(-1);
        if (!step) return null;
        const { label, turn, count } = step;
        return { label, turn, count, available: future.length };
      },
      branch() { future.length = 0; },
      stopReplay(index) {
        this.branch();
        while (marks.at(-1)?.index >= index) marks.pop();
        while (snapshots.at(-1)?.index > index) snapshots.pop();
      },
      // A jump in History, even across several turns, is one reversible action.
      // Construct the replacement without mutating the current table. A failed
      // validation must leave both directions of navigation available.
      rewind(index, save, settings, priority) {
        const entry = marks.find(mark => mark.index === index);
        if (!entry || !save || index >= save.decisions.length) return null;
        const plan = this.plan(index);
        const step = {
          label: entry.label, turn: save.summary.turn, count: marks.length - plan.history.marks.length,
          save, marks: marks.slice(), snapshots: snapshots.slice(), priority,
        };
        plan.history.future = [...future, step].slice(-MAX_REDOS);
        return {
          save: U.buildRewindSave(save, plan, settings), history: plan.history,
          label: entry.label, priority: save.decisions[index]?.shape?.type === 'priority',
        };
      },
      redo(matchId, settings) {
        const step = future.at(-1);
        if (!step || step.save.matchId !== matchId) return null;
        const { save, marks, snapshots, label, priority } = step;
        const plan = { index: save.decisions.length, state: save.state, checkpointTimelineIndex: save.checkpointTimelineIndex };
        return {
          save: U.buildRewindSave(save, plan, settings),
          history: { marks, snapshots, future: future.slice(0, -1) }, label, priority,
        };
      },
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
    if (plan.state && Number.isInteger(plan.checkpointTimelineIndex)) rewound.checkpointTimelineIndex = plan.checkpointTimelineIndex;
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
  const turnName = turn => turn ? 'Turn ' + turn : 'Opening hand';
  const redoLabel = next => next.count > 1 ? plural(next.count, 'move') : next.label;
  const describeRedo = next => 'Redo ' + redoLabel(next) + ' · ' + turnName(next.turn);

  P.undoState = function () {
    const undo = this.soloUndo;
    if (!undo) return { supported: false, ready: false, canRedo: false };
    const last = undo.history.last(), next = undo.history.next();
    const reason = undo.unavailable();
    return { supported: true, ready: !reason && !!last, canRedo: !reason && !!next, last, next,
      reason: reason || (!last ? 'Nothing to take back yet' : '') };
  };
  P.undoLast = function () {
    const state = this.undoState();
    if (state.ready) this.soloUndo.rewind(state.last.index);
  };
  P.redoLast = function () {
    if (this.undoState().canRedo) this.soloUndo.redo();
  };
  P.renderUndoControls = function (compact = false) {
    const state = this.undoState();
    if (!state.supported || (compact && !state.canRedo && !state.ready)) return null;
    const group = node('div', compact ? 'ct-undo history-inline' : 'ct-undo');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Solo move history');
    const pending = this.pending || this.react;
    const control = (cls, label, hint, enabled, action, arrow) => {
      const btn = node('button', cls);
      btn.type = 'button';
      if (arrow) {
        const glyph = node('span', 'ct-undo-arrow', arrow);
        glyph.setAttribute('aria-hidden', 'true');
        btn.append(glyph);
      }
      btn.append(node('span', '', label));
      btn.disabled = !enabled;
      btn.title = hint;
      btn.setAttribute('aria-label', hint);
      btn.onclick = () => {
        if (btn.isConnected && !btn.disabled && pending && pending === (this.pending || this.react)) action();
      };
      group.append(btn);
    };
    if (!compact || state.ready) {
      control('ct-undo-button', 'Take back', state.ready ? `Take back ${state.last.label} (Ctrl+Z)` : state.reason,
        state.ready, () => this.undoLast(), '↶');
    }
    if (state.next) {
      control('history-redo', 'Redo', describeRedo(state.next) + ' (Ctrl+Shift+Z)', state.canRedo, () => this.redoLast(), '↷');
    }
    control('ct-undo-history', 'History', 'History · review Solo moves', state.ready || state.canRedo,
      () => { this.quickMenuOpen = 'undo'; this.render(); });
    return group;
  };
  P.renderUndoHistory = function () {
    const overlay = node('div', 'quickmenuov');
    const panel = node('section', 'quickmenu undohistory');
    const close = () => {
      if (!overlay.isConnected || this.quickMenuOpen !== 'undo') return;
      this.quickMenuOpen = false;
      this.render();
      const target = document.querySelector('.history-inline .ct-undo-history') || document.querySelector('.ct-undo-history');
      if (target?.offsetWidth && !target.closest('[inert]')) target.focus({ preventScroll: true });
    };
    const head = node('div', 'quickmenuhead');
    const title = node('div');
    title.append(node('span', '', (this.temporary ? 'Playtest' : 'Solo') + ' · ' + turnName(this.game.turnNo)), node('h2', '', 'Move history'));
    const dismiss = node('button', 'quickmenuclose', '×');
    dismiss.type = 'button';
    dismiss.setAttribute('aria-label', 'Close move history');
    dismiss.onclick = close;
    head.append(title, dismiss);
    const list = node('div', 'quickmenulist');
    const { ready, canRedo, next } = this.undoState();
    const pending = this.pending || this.react;
    const current = () => overlay.isConnected && this.quickMenuOpen === 'undo' && pending === (this.pending || this.react);
    if (next) {
      const redo = node('button', 'quickmenuitem history-return');
      redo.type = 'button';
      redo.disabled = !canRedo;
      redo.append(node('span', '', '↷  Redo ' + redoLabel(next)), node('small', '', 'Return to ' + turnName(next.turn).toLowerCase()));
      redo.onclick = () => { if (current()) this.redoLast(); };
      list.append(redo);
    }
    const note = this.temporary ? 'This playtest stays unsaved.' : 'Your save updates too.';
    list.append(node('p', 'undohistorynote', 'Choose a move to go back to the decision before it. ' + note +
      ' A new decision or a reload clears Redo.'));
    const entries = this.soloUndo.history.marks;
    let turn = null;
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i];
      if (entry.turn !== turn) {
        turn = entry.turn;
        list.append(node('h3', 'quickmenusection', turnName(turn)));
      }
      const item = node('button', 'quickmenuitem history-move');
      item.type = 'button';
      item.disabled = !ready;
      const step = node('b', 'history-step', String(i + 1));
      step.setAttribute('aria-hidden', 'true');
      item.append(step, node('span', '', entry.label), node('small', '', 'Take back ' + plural(entries.length - i, 'move')));
      item.onclick = () => {
        if (current() && this.undoState().ready) this.soloUndo.rewind(entry.index);
      };
      list.append(item);
    }
    const foot = node('footer', 'history-foot');
    foot.append(node('span', '', plural(entries.length, 'move') + (next ? ' · ' + next.available + ' to redo' : '')));
    const back = node('button', 'pbtn', 'Back to game');
    back.type = 'button';
    back.onclick = close;
    foot.append(back);
    panel.append(head, list, foot);
    overlay.append(panel);
    overlay.onclick = event => { if (event.target === overlay) close(); };
    return overlay;
  };

  const menu = P.renderQuickMenu;
  P.renderQuickMenu = function (game) {
    return this.quickMenuOpen === 'undo' ? this.renderUndoHistory() : menu.call(this, game);
  };
  document.addEventListener('keydown', event => {
    const key = event.key?.toLowerCase();
    const redo = key === 'z' && event.shiftKey || key === 'y' && !event.shiftKey;
    if (!(event.ctrlKey || event.metaKey) || event.altKey || (key !== 'z' && !redo)) return;
    if (event.defaultPrevented || event.isComposing || event.target?.isContentEditable ||
        event.target?.closest?.('input, textarea, select, [contenteditable="true"], dialog')) return;
    const ui = globalThis._ui;
    if (!ui?.soloUndo || !document.body.classList.contains('game-active') || ui.quickMenuOpen ||
        ui.commandPaletteOpen || ui.sheet || ui.zoneBrowse || ui.playerSheet || ui.dungeonPanel ||
        ui.showLog || ui.showHelp || ui.showStops || ui.showJudge || ui.lastResortConfirm ||
        ui.diplomacyComposer || ui.utilityDrawerOpen || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    if (event.repeat) return;
    if (redo) ui.redoLast();
    else ui.undoLast();
  });
})();
