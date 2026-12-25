// One Arena and one human decision controller for every Live seat, including
// the host. Only the transport differs; rules live in the host engine.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  if (typeof document === 'undefined' || !U.UI) return;
  const decisionEvents = new Set(['decisionRequest', 'decisionResponse', 'decisionPreview', 'previewAck']);
  // A live broadcast and a later PostgreSQL JSONB read can have different
  // property order. Choice lists are ordered, so never sort their elements.
  const legalSignature = legal => JSON.stringify(legal, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
      : value);
  const ref = value => value instanceof U.Player ? `p:${value.idx}` : value?.onlineToken || `c:${value?.iid}`;
  function answerFor(q, answer) {
    if (answer?.kind === 'cancel') return { kind: 'cancel' };
    switch (q.type) {
      case 'main': case 'priority': {
        if (answer.kind === 'pass' || answer.kind === 'done') return answer.kind;
        if (answer.kind === 'land') return `land:${q.lands.indexOf(answer.card)}`;
        if (answer.kind === 'activate') return answer.entry.onlineAction;
        const entry = q.casts.find(entry => entry.card === answer.card && entry.alt === answer.alt && entry.from === answer.from);
        if (!entry) throw new Error('That cast is no longer available.');
        return answer.quickTarget ? { action: entry.onlineAction, quickTarget: ref(answer.quickTarget) } : entry.onlineAction;
      }
      case 'bottomCards': case 'chooseCards': case 'chooseTargets': return answer.map(ref);
      case 'chooseManaSources': return answer.auto ? { auto: true } : { cards: (answer.cards || answer).map(ref) };
      case 'attackers': return answer.map(pair => ({ left: ref(pair.card), right: ref(pair.target) }));
      case 'blockers': return answer.map(pair => ({ left: ref(pair.blocker), right: ref(pair.attacker) }));
      case 'orderTriggers': return answer.map(trigger => `t:${q.triggers.indexOf(trigger)}`);
      case 'scry': return { top: answer.top.map(ref), bottom: answer.bottom.map(ref) };
      default: return answer;
    }
  }

  class LiveArena {
    constructor({ client, ui, authority = null, bridge = null }) {
      this.client = client; this.ui = ui || new U.UI(); this.authority = authority; this.bridge = bridge;
      this.game = new U.OnlineArenaView(); this.game.session = this;
      this.ui.game = this.game; this.ui.liveSession = this;
      this.previewCache = new Map(); this.serial = 0; this.previewSerial = 0; this.eventCursor = null;
      this.room = client.current(); this.you = this.room.you;
      this.selectionKey = `mtgLiveSelection:${client.shareUrl || location.href}:${this.you}`;
      this.installActions();
      window._ui = this.ui;
      if (!authority) window._game = this.game;
      document.querySelector('#setup').style.display = 'none';
      document.querySelector('#game').style.display = 'flex';
      document.body.classList.add('game-active');
      U.audio?.attach(this.game);
      void U.audio?.unlock();
      this.unsubscribe = client.subscribe(view => this.update(view));
    }
    get awaitingMatchResult() {
      // A freshly opened host tab has only the last synced board. Its terminal
      // snapshot is already a read-only recap, even for older unfinished rooms.
      return this.game.gameOver && this.room.phase !== 'finished' && (this.you !== 0 || !!this.authority);
    }
    renderControls() {
      const root = document.querySelector('#game');
      if (!root) return;
      root.dataset.onlineSeat = String(this.you);
      root.dataset.onlineState = this.room?.phase || 'connecting';
      root.dataset.onlineDecision = this.descriptor?.id || '';
      root.setAttribute('aria-busy', String(!!this.sending));
      let status = root.querySelector(':scope > .live-arena-status');
      if (!status) { status = document.createElement('div'); status.className = 'live-arena-status'; status.setAttribute('role', 'status'); root.appendChild(status); }
      const paused = this.room?.phase === 'paused' && (!this.game.gameOver || this.awaitingMatchResult);
      status.textContent = this.room?.protocolMismatch ? 'The room uses another game version. Reload all players and create a new room.'
        : U.serverTable?.(this.room) ? paused ? 'Connection lost · reconnecting…' : this.sending ? 'Sending your action…'
          : this.error || (this.room.phase === 'finished' && !this.game.gameOver && this.room.notice || '')
        : paused && this.room.seats?.every(seat => seat.connected) ? 'Everyone is connected · waiting for the host to resume.'
        : paused ? 'Table paused · waiting for players to reconnect.'
        : this.sending ? 'Sending your action…' : this.error || '';
      status.hidden = !status.textContent;
      if (paused || this.sending || this.game.lastResortPaused) root.querySelectorAll('.promptbar button, .actionstage button, .reactbar button, .modal:not(.fatalrecovery):not(.matchrecap) button:not([data-testid="show-combat-battlefield"])').forEach(button => { button.disabled = true; });
      if (paused || this.sending) root.querySelectorAll('.sheetacts button:not(:last-child)').forEach(button => { button.disabled = true; });
      if (this.manualSending) root.querySelectorAll('.lastresortgrid button, .lastresorttokens button, .lastresortfoot button').forEach(button => { button.disabled = true; });
      this.renderSeatNote(root);
      this.saveSelection();
      const auto = this.autoResponse;
      if (auto && !auto.queued && this.room.phase === 'running' && !this.room.protocolMismatch && !this.game.lastResortPaused) {
        auto.queued = true;
        queueMicrotask(() => {
          auto.queued = false;
          if (this.autoResponse === auto && this.nextDecision === undefined) void this.submit(auto.answer, auto.descriptor);
        });
      }
    }
    // At a server table: who plays this seat now, and the end of the clock.
    renderSeatNote(root) {
      if (!U.serverTable?.(this.room)) return;
      let note = root.querySelector(':scope > .live-seat-note');
      if (!note) { note = document.createElement('div'); note.className = 'live-seat-note'; note.setAttribute('role', 'status'); root.appendChild(note); }
      const id = this.descriptor?.id || null;
      if (id !== this.clockId) {
        this.clockId = id;
        this.clockEnds = id && this.descriptor.clock ? Date.now() + this.descriptor.clock * 1000 : 0;
      }
      const held = this.room.phase === 'running' && !!this.room.seats[this.you]?.botHeld;
      const left = this.clockEnds && !this.sending && this.room.phase === 'running' ? Math.max(0, Math.ceil((this.clockEnds - Date.now()) / 1000)) : null;
      note.classList.toggle('held', held);
      note.hidden = !held && (left === null || left > 30);
      if (held) {
        if (!note.querySelector('button')) {
          note.innerHTML = '<span>A bot is playing your seat.</span><button type="button" class="pbtn primary">Take it back</button>';
          note.querySelector('button').onclick = event => {
            event.currentTarget.disabled = true;
            this.client.dispatch({ type: 'resumeSeat' }).catch(error => { this.ui.toast(error.message); note.replaceChildren(); this.ui.render(); });
          };
        }
      } else if (!note.hidden) note.textContent = `${left} s left, then a bot answers for you.`;
      else note.replaceChildren();
      if (!note.hidden) this.placeSeatNote(root, note);
      clearTimeout(this.clockTimer);
      if (left) this.clockTimer = setTimeout(() => this.renderSeatNote(root), left > 30 ? (left - 30) * 1000 : 1000);
    }
    // Just above the hand, where it covers no life total. A phone's question
    // covers the hand, so there the note takes the place of its heading.
    placeSeatNote(root, note) {
      const box = selector => { const found = root.querySelector(selector)?.getBoundingClientRect(); return found?.height ? found : null; };
      const rail = box('.ct-decision-rail'), hand = box('.handwrap');
      const phone = rail && rail.width > innerWidth * .8;
      let bottom = innerHeight - (phone ? Math.min(rail.top, hand?.top ?? rail.top) : hand?.top ?? innerHeight) + 8;
      if (phone && rail.top < innerHeight / 2) bottom = innerHeight - rail.top - note.offsetHeight - 4;
      note.style.bottom = `${Math.max(8, Math.round(bottom))}px`;
    }
    // Leaving a server table frees the seat; the game goes on without you.
    async leaveTable() {
      if (!U.serverTable?.(this.room) || this.room.phase === 'finished') return;
      await Promise.race([this.client.dispatch({ type: 'leaveSeat' }), new Promise(resolve => setTimeout(resolve, 1500))]).catch(() => {});
    }
    installActions() {
      const ui = this.ui;
      for (const key of ['resolvePending', 'resolvePendingEntry', 'skipReactWindow']) {
        const original = ui[key].bind(ui);
        ui[key] = (...args) => {
          if (this.sending || this.game.lastResortPaused || this.room?.phase !== 'running') return;
          this.lastPending = key === 'resolvePendingEntry' ? args[0] : ui.pending;
          return original(...args);
        };
      }
      ui.runLastResort = (action, opts = {}) => {
        void this.manual(action).then(result => {
          if (opts.closeSheet) ui.sheet = null;
          if (opts.closeZone) ui.zoneBrowse = null;
          ui.lastResortStatus = { ok: true, text: result.message || 'Correction applied.' };
          ui.toast(result.message || 'Correction applied.'); ui.render();
        }).catch(error => { ui.lastResortStatus = { ok: false, text: error.message }; ui.toast(error.message); ui.render(); });
      };
      ui.setLastResortActive = (active, open = true) => {
        ui.lastResortConfirm = false; ui.quickMenuOpen = false;
        void this.manual({ type: 'setPause', value: !!active }).then(() => {
          ui.lastResortActive = !!active; ui.showJudge = !!active && open; ui.render();
        }).catch(error => { ui.toast(error.message); ui.render(); });
      };
    }
    async manual(action) {
      if (this.manualSending) throw new Error('Wait for the current correction to finish.');
      this.manualSending = true;
      let unsubscribe;
      try {
        this.ui.render();
        const previousId = this.room.lastManualAction?.id;
        const result = await this.client.dispatch({ type: 'manualAction', action });
        const completed = await new Promise((resolve, reject) => {
          const check = view => {
            const entry = view?.lastManualAction;
            if (entry?.seat === this.you && entry.id !== previousId) resolve(entry);
            else if (view?.joinError) reject(new Error(view.joinError));
            else if (view?.protocolMismatch) reject(new Error('The room uses a different game version.'));
            else if (view?.phase === 'finished') reject(new Error('The game ended before the host confirmed the correction.'));
            else return false;
            return true;
          };
          if (!check(result)) unsubscribe = this.client.subscribe(check);
        });
        if (!completed.ok) throw new Error(completed.message);
        return completed;
      } finally {
        unsubscribe?.();
        this.manualSending = false;
        this.ui.render();
      }
    }
    update(view) {
      if (!view || view.you !== this.you) return;
      // These room actions only change the pending interaction. If a state was
      // missed in transit, its replacement must still install the full board.
      const sameBoard = this.game.snapshot && Number.isSafeInteger(this.room?.revision) &&
        view.revision === this.room.revision + 1 && view.lastEvent?.revision === view.revision &&
        decisionEvents.has(view.lastEvent.type);
      this.room = view;
      if (view.protocolMismatch) {
        this.snapshotPending = false;
        this.hostBoardDirty = false;
        this.nextDecision = undefined;
        this.error = 'Game versions differ. Reload all players before starting a new room.';
        this.ui.render();
        return;
      }
      if (!sameBoard) this.snapshotPending = !!(this.authority || view.gameView);
      if (view.lastPreview && view.lastPreview.decisionId === this.descriptor?.id) {
        const receipt = view.lastPreview;
        const entry = this.previewCache.get(`${receipt.decisionId}:${JSON.stringify(receipt.response)}`);
        if (entry && entry.id === receipt.id) {
          Object.assign(entry, receipt.result, { pending: false });
          if (this.previewInFlight === entry) this.previewInFlight = null;
        }
      }
      if (!this.authority) this.nextDecision = view.pendingDecision || null;
      this.ui.render();
      this.pumpPreview();
    }
    refreshSnapshot() {
      if (this.authority) this.updateLocal();
      else this.updateSnapshot(this.room.gameView);
      this.snapshotPending = false;
      this.hostBoardDirty = false;
    }
    prepareRender() {
      if (this.snapshotPending || this.hostBoardDirty) this.refreshSnapshot();
      if (this.nextDecision === undefined) return;
      if (this.nextDecision) this.offer(this.nextDecision, false);
      else if (this.descriptor) this.clearDecision();
      this.nextDecision = undefined;
    }
    updateSnapshot(snapshot) {
      if (snapshot.schema !== 'commander-arena/v1') throw new Error('This room requires the current Arena version. Reload all players before starting a new room.');
      this.game.update(snapshot, this.you);
      this.ui.me = this.game.viewer;
      this.ui.lastResortActive = !!snapshot.lastResortPaused;
      const events = snapshot.events || [];
      const incomingReplays = [];
      const firstSnapshot = this.eventCursor === null;
      if (this.eventCursor === null) this.eventCursor = events.at(-1)?.id || 0;
      for (const record of events) {
        if (record.id <= this.eventCursor) continue;
        this.eventCursor = record.id;
        const event = this.game.decode(record.event);
        U.audio?.handle(event, this.game, { replay: false });
        this.ui.showActionEffect?.(event);
        if (event.type === 'combatReplay' && event.replay) incomingReplays.push(event.replay);
        const methods = { effectNotice: 'showEffectNotice', gameEffect: 'showGameEffect', battlefieldArrival: 'showBattlefieldArrival', monarchChanged: 'showMonarchChange' };
        if (event.type === 'turn' && event.p) this.ui.showBanner(event.p === this.ui.me ? 'YOUR TURN' : `Turn ${snapshot.turn}: ${event.p.name}`, event.p === this.ui.me, { player: event.p, turn: snapshot.turn });
        else if (event.type === 'effectNotice') this.ui.showEffectNotice(event.text, event.kind, event);
        else if (methods[event.type]) this.ui[methods[event.type]](event);
      }
      // Keep the latest combat available even after rapid public events have
      // rolled out of the transport's short event buffer. Joining never plays
      // an old combat over the player's first decision.
      // The retained history owns step order: first strike may have rolled out
      // while the normal-damage event remains. Older event-only combats still
      // precede that history, so they cannot replace the latest Replay button.
      const retainedReplays = snapshot.combatReplays || [];
      const retainedIds = new Set(retainedReplays.map(replay => replay.id));
      const replays = [...incomingReplays.filter(replay => !retainedIds.has(replay.id)), ...retainedReplays];
      this.ui.syncCombatReplays?.(replays, { autoplay: !firstSnapshot });
    }
    updateLocal() {
      if (this.authority) this.updateSnapshot(U.onlineGameViewFor(this.authority, this.authority.players.find(p => (p.onlineSeat ?? p.idx) === this.you)));
    }
    publishEvent(event) {
      if (!this.authority) return;
      this.hostBoardDirty = true;
      if (U.recordOnlineEvent(this.authority, event)) {
        // Capture cues at the moment they happen. Plain logs and engine
        // notifications only need the latest board when the next frame paints.
        if (!this.snapshotPending) {
          this.snapshotPending = true;
          try { this.refreshSnapshot(); }
          catch (error) { console.warn('Live snapshot will be retried at render.', error); }
        }
      }
      this.ui.queueRender();
    }
    async decide(game, question, player) {
      await this.bridge.waitUntilRunning();
      this.snapshotPending = true;
      this.localRequest = { game, question, player };
      const descriptor = U.onlineDecisionDescriptor(game, question, player, `local:${++this.serial}`);
      return new Promise(resolve => {
        this.localResolve = resolve;
        this.nextDecision = descriptor;
        this.ui.render();
      });
    }
    offer(descriptor, render = true) {
      if (this.descriptor?.id === descriptor.id) return;
      this.clearDecision();
      this.error = descriptor.error || '';
      const q = this.game.decision(descriptor);
      const saved = this.savedSelection(descriptor);
      const auto = !saved && !descriptor.error ? this.ui.autoAnswer(this.game, q) : undefined;
      this.question = q;
      if (auto !== undefined) this.autoResponse = { answer: auto, descriptor, queued: false };
      else {
        const resolve = answer => this.submit(answer, descriptor);
        if (saved || !this.ui.openReactWindow(this.game, q, resolve, false)) {
          this.ui.focusDecisionView();
          this.ui.pendings = [{ q, resolve, sel: [], assigns: new Map(), mode: null }];
          if (!saved && !descriptor.error) U.audio?.prompt?.(this.game, q, () =>
            this.ui.pending?.q === q && this.room?.phase === 'running' && !this.sending);
          if (saved) {
            Object.assign(this.ui.pending, this.decodeSelection(saved));
            // The board/Details choice is set when the combat draft is initialized.
            // Running initialization again would clear the saved blocker selection.
            if (typeof saved.boardPeek === 'boolean') this.ui.pending.battlefieldCombat = true;
          }
        }
      }
      this.descriptor = descriptor;
      if (render) this.ui.render();
    }
    clearDecision() {
      if (this.descriptor) { try { sessionStorage.removeItem(this.selectionKey); } catch { /* Storage is optional. */ } }
      this.autoResponse = null;
      this.descriptor = null; this.question = null; this.previewCache.clear(); this.game.currentQuestion = null;
      this.previewInFlight = null; this.previewWanted = null;
      if (this.game.snapshot) this.game.update(this.game.snapshot, this.you);
      this.ui.pendings = []; this.ui.react = null; this.lastPending = null;
      this.sending = false;
    }
    encodeSelection(value) {
      if (value instanceof U.CardInst || value instanceof U.Player || value?.onlineToken) return { $ref: ref(value) };
      const trigger = this.question?.triggers?.indexOf(value) ?? -1;
      if (trigger >= 0) return { $trigger: trigger };
      if (value instanceof Map) return { $map: [...value].map(pair => pair.map(item => this.encodeSelection(item))) };
      if (Array.isArray(value)) return value.map(item => this.encodeSelection(item));
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, this.encodeSelection(item)]));
      return value;
    }
    decodeSelection(value) {
      if (!value || typeof value !== 'object') return value;
      if (value.$ref) return this.game.ref(value.$ref);
      if (value.$trigger !== undefined) return this.question.triggers?.[value.$trigger];
      if (value.$map) return new Map(value.$map.map(pair => pair.map(item => this.decodeSelection(item))));
      if (Array.isArray(value)) return value.map(item => this.decodeSelection(item)).filter(item => item != null);
      return Object.fromEntries(Object.entries(value).filter(([key]) => !['__proto__', 'constructor', 'prototype'].includes(key)).map(([key, item]) => [key, this.decodeSelection(item)]));
    }
    saveSelection() {
      const pd = this.ui.pending;
      if (!this.descriptor || !pd || this.sending) return;
      const fields = ['sel', 'assigns', 'mode', 'xVal', 'scryState', 'scryOrder', 'order',
        'attackPending', 'attackTarget', 'blockPending', 'boardPeek', 'manaInit'];
      const state = this.encodeSelection(Object.fromEntries(fields.filter(key => pd[key] !== undefined).map(key => [key, pd[key]])));
      const text = JSON.stringify({ id: this.descriptor.id, legal: this.descriptor.legal, state });
      try { if (sessionStorage.getItem(this.selectionKey) !== text) sessionStorage.setItem(this.selectionKey, text); } catch { /* Private browsing may disable storage. */ }
    }
    savedSelection(descriptor) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(this.selectionKey));
        return saved?.id === descriptor.id && legalSignature(saved.legal) === legalSignature(descriptor.legal) ? saved.state : null;
      } catch { return null; }
    }
    async submit(answer, descriptor = this.descriptor) {
      if (!descriptor || this.descriptor !== descriptor || this.sending || this.game.lastResortPaused ||
          this.room.phase !== 'running' || this.room.protocolMismatch) return;
      const q = this.question;
      this.autoResponse = null;
      this.sending = true; this.error = ''; this.ui.render();
      try {
        const response = answerFor(q, answer);
        const verdict = U.validateOnlineDecisionResponse(descriptor.legal, response);
        if (!verdict.ok) throw new Error(verdict.error);
        if (this.authority) {
          const request = this.localRequest;
          await this.bridge.waitUntilRunning();
          const result = U.hydrateOnlineDecision(request.game, request.question, descriptor, response);
          request.player.manualMana = this.ui.manaMode === 'manual';
          const done = this.localResolve;
          this.clearDecision(); done(result);
        } else {
          await this.client.dispatch({ type: 'decisionResponse', decisionId: descriptor.id, response, manaMode: this.ui.manaMode });
          if (this.descriptor === descriptor && !this.room.pendingDecision) this.clearDecision();
        }
      } catch (error) {
        if (this.descriptor !== descriptor) return;
        this.error = error.message; this.ui.toast(error.message);
        this.sending = false;
        if (this.authority) {
          const request = this.localRequest;
          request.question = U.refreshOnlineQuestion(request.game, request.question, request.player, descriptor);
          const refreshed = U.onlineDecisionDescriptor(request.game, request.question, request.player, `local:${++this.serial}`);
          refreshed.error = error.message; this.nextDecision = refreshed; return;
        }
        if (this.lastPending) this.ui.pendings = [this.lastPending];
        else {
          const resolve = value => this.submit(value, descriptor);
          if (!this.ui.openReactWindow(this.game, q, resolve, false))
            this.ui.pendings = [{ q, resolve, sel: [], assigns: new Map(), mode: null }];
        }
      } finally {
        if (this.descriptor === descriptor) this.sending = false;
        this.ui.render();
      }
    }
    preview(answer) {
      if (!this.descriptor || !this.question) return { valid: false, pending: true };
      const response = answerFor(this.question, answer);
      const key = `${this.descriptor.id}:${JSON.stringify(response)}`;
      let entry = this.previewCache.get(key);
      if (!entry) {
        entry = { pending: true, valid: false, id: `preview:${this.room.revision}:${++this.previewSerial}`, decisionId: this.descriptor.id, response, key };
        this.previewCache.set(key, entry);
        if (this.authority) Object.assign(entry, U.onlineDecisionPreview(this.localRequest.game, this.localRequest.question, this.descriptor, response), { pending: false });
      }
      this.previewWanted = entry;
      if (!this.authority) queueMicrotask(() => this.pumpPreview());
      return entry;
    }
    pumpPreview() {
      const entry = this.previewWanted;
      // A single in-flight preview prevents rapid source/blocker changes from
      // replacing an unanswered request and leaving a cached choice disabled.
      if (this.authority || this.previewInFlight || !entry?.pending || this.sending ||
        this.room.phase !== 'running' || this.descriptor?.id !== entry.decisionId) return;
      this.previewInFlight = entry;
      this.client.dispatch({ type: 'decisionPreview', decisionId: entry.decisionId, previewId: entry.id, response: entry.response }).catch(error => {
        if (this.previewInFlight !== entry) return;
        this.previewInFlight = null;
        this.previewCache.delete(entry.key);
        Object.assign(entry, { pending: false, valid: false, message: error.message });
        this.ui.queueRender();
      });
    }
  }
  U.createOnlineArena = options => new LiveArena(options);
  U.onlineArenaAnswer = answerFor;
})();
