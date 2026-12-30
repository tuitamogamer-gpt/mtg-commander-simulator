'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
// Browser surfaces shared by the local app and the generated Higgsfield Games
// client. The platform adapter only supplies dispatch/subscribe/current and the
// share URL; lobby and decision UX stay part of the Commander project.
(function () {
  if (typeof document === 'undefined') return;
  const esc = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const el = (tag, cls, html) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html !== undefined) node.innerHTML = html;
    return node;
  };
  const artURL = name => MTG.cardImageURL(name, 'art');
  const icon = name => typeof MTG.icon === 'function' ? MTG.icon(name) : '';
  const AUTO_RESUME_WINDOW_MS = 15_000;
  const RECONNECT_SETTLE_MS = 500;
  const actionLabel = type => ({ join: 'Joining the table…', configure: 'Saving deck selection…', configureSeat: 'Updating seat…', resizeRoom: 'Updating seats…', configureSettings: 'Saving table settings…', start: 'Starting the game…', resume: 'Resuming the game…' }[type] || 'Updating the table…');

  function deckCatalog() {
    const entries = MTG.getImportedDeckLibrary?.().entries || [];
    const library = new Map(entries.filter(entry => entry.ready).map(entry => [entry.name, entry]));
    return Object.entries(MTG.DECKS || {}).flatMap(([name, deck]) => {
      const imported = deck.custom && library.get(name);
      if (deck.custom && !imported) return [];
      const commanders = imported ? imported.commanders : MTG.defaultCommanders(deck, MTG.DEFS);
      const meta = MTG.DECK_META?.[name] || {};
      const record = MTG.deckExplorerRecord(name, deck, meta, commanders);
      if (imported && !meta.colors && !deck.colors && MTG.deckColorIdentity) record.colors = MTG.deckColorIdentity(deck, MTG.DEFS);
      return [{ ...record, libraryId: imported?.id,
        edition: imported ? 'My Library' : meta.set || '', style: meta.style || '' }];
    });
  }

  function editableSeat(view, seat) {
    return view?.phase === 'lobby' && seat && (view.you === seat.seat || MTG.hostsRoom(view) && seat.kind === 'bot');
  }

  function commanderArt(names, gallery = false) {
    return names.map(name => `<img class="${MTG.CARD_IMAGE_PATHS?.[name] && !MTG.CARD_ART_PATHS?.[name] ? 'full-card-art' : ''}" src="${esc(artURL(name))}" alt="${gallery ? '' : esc(name)}"${gallery ? ' loading="lazy" decoding="async"' : ''} onerror="MTG.imgFail(this)">`).join('');
  }

  function colorIdentity(colors) {
    const names = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', C: 'Colorless' };
    const pips = colors.length ? colors : ['C'];
    return `<span class="online-deck-option-colors" role="img" aria-label="Color identity: ${pips.map(color => names[color]).join(', ')}">${pips.map(color => `<img src="./assets/mana/${color}.svg" width="16" height="16" alt="">`).join('')}</span>`;
  }

  function configureAction(deckId, extra) {
    return Object.assign({
      type: 'configure', deckId,
      deckRecord: MTG.DECKS?.[deckId]?.custom && MTG.importedDeckRecordFor
        ? MTG.importedDeckRecordFor(deckId) : null,
    }, extra);
  }

  class OnlineLobby {
    constructor({ root, client, initialSelection, onHostStart, onBack }) {
      this.root = root;
      this.client = client;
      this.initial = initialSelection || null;
      this.onHostStart = onHostStart;
      this.onBack = onBack;
      this.view = typeof client.current === 'function' ? client.current() : null;
      this.started = false;
      this.busy = false;
      this.error = '';
      this.busyLabel = '';
      this.inviteFeedback = '';
      this.inviteCopyFailed = false;
      this.copyingInvite = false;
      this.lastResortPlayerSeat = 1;
      this.unsubscribe = client.subscribe(view => {
        this.view = view;
        this.render();
      });
    }

    async mount() {
      if (!this.client.platformAutoJoin) {
        await this.perform({ type: 'join', name: this.initial && this.initial.name || (this.client.isHost ? 'Host' : 'Player 2') });
      }
      if (this.initial && this.client.isHost) {
        await this.perform(configureAction(this.initial.deck, {
          commanderNames: this.initial.commanders || [], name: this.initial.name || 'Host', ready: true,
        }));
        await this.perform({
          type: 'configureSettings', sumPartnerDamage: !!this.initial.sumPartnerDamage,
        });
      }
      this.render();
    }

    async perform(action) {
      if (!this.root || this.busy) return;
      // A manual click and the timer share a single attempt. A rejected
      // resume remains manual until the table has actually run again.
      if (action.type === 'resume') this.autoResumeUntil = 0;
      this.busy = true;
      this.busyLabel = actionLabel(action.type);
      this.error = '';
      this.render();
      try {
        const next = await this.client.dispatch(action);
        if (next) this.view = next;
        return true;
      } catch (error) {
        this.error = error && error.message || String(error);
        return false;
      } finally {
        this.busy = false;
        this.render();
      }
    }

    async leave() {
      if (!this.root) return;
      // A seat at a server table is given up, so someone else can have it.
      if (MTG.serverTable(this.view) && this.view.you !== null && !this.view.joinError && this.view.phase !== 'finished') {
        await Promise.race([this.client.dispatch({ type: 'leaveSeat' }), new Promise(resolve => setTimeout(resolve, 1500))]).catch(() => {});
        if (!this.root) return;
      }
      this.closeDeckChooser(false);
      this.root = null;
      this.renderHostReconnect(null);
      this.unsubscribe?.();
      this.arena?.unsubscribe?.();
      this.client.close?.();
      this.onBack?.();
    }

    renderUnavailable(title, detail) {
      this.closeDeckChooser(false);
      this.renderHostReconnect(null);
      this.root.innerHTML = `<main class="online-lobby unavailable"><section class="online-waiting-game" role="alert"><small>COMMANDER LIVE</small><h1>${esc(title)}</h1><p>${esc(detail)}</p><button type="button" class="online-back">Back to setup</button></section></main>`;
      this.root.querySelector('.online-back').onclick = () => this.leave();
      if (this.started || this.arena) {
        this.root.style.display = 'block';
        const game = document.querySelector('#game');
        if (game) game.style.display = 'none';
        document.body.classList.remove('game-active');
      }
    }

    seatCard(seat, view, conflictingDeck) {
      const mine = view.you === seat.seat;
      const editable = editableSeat(view, seat);
      const ready = seat.connected && seat.ready && !!seat.deckId && !conflictingDeck;
      const status = !seat.connected ? (seat.occupied ? 'Reconnecting' : 'Open seat')
        : conflictingDeck ? 'Deck also selected by another seat'
        : ready ? 'Ready to play' : 'Choose a deck';
      const hosting = MTG.hostsRoom(view), hostSeat = view.host === undefined ? 0 : view.host;
      const misfit = MTG.deckBracketProblem(seat.deckId, view.settings?.bracket);
      const card = el('article', `onlineseat ${seat.kind} ${mine ? 'mine' : ''} ${seat.connected ? 'connected' : 'waiting'} ${ready ? 'ready' : ''}`);
      card.dataset.seat = String(seat.seat);
      card.setAttribute('aria-label', `Seat ${seat.seat + 1}: ${seat.name}${mine ? ', you' : ''}. ${status}.`);
      const deck = MTG.DECKS[seat.deckId];
      const commanders = seat.commanderNames?.length ? seat.commanderNames : deck ? MTG.defaultCommanders(deck, MTG.DEFS) : [];
      card.innerHTML = `
        <div class="onlineseattop"><span class="onlineseatnum">SEAT <b>${String(seat.seat + 1).padStart(2, '0')}</b></span><span class="onlineseatidentity">${mine ? 'You' : seat.kind === 'bot' ? 'AI opponent' : seat.seat === hostSeat ? 'Host' : 'Player'}</span></div>
        <div class="onlineseatart${commanders.length > 1 ? ' partners' : ''}">${commanders.length ? commanderArt(commanders) : `<div class="onlineseatempty">${icon('player')}<span>${seat.kind === 'bot' ? 'Choose an AI deck' : mine ? 'Make this seat yours' : view.settings?.public ? 'A seat for another player' : 'A seat for your friend'}</span></div>`}</div>
        <div class="onlineseatcopy"><small>${seat.kind === 'bot' ? 'AI OPPONENT' : seat.seat === hostSeat ? 'TABLE HOST' : 'HUMAN PLAYER'}</small><b>${esc(seat.name)}</b><span>${seat.deckId ? esc(seat.deckId) : 'No deck selected'}</span>${commanders.length ? `<span class="onlineseatcommander">${esc(commanders.join(' + '))}</span>` : ''}${seat.deckImported ? '<em class="onlineseatimported">From My Library</em>' : ''}</div>
        <div class="onlineseatstatus"><i aria-hidden="true"></i>${esc(status)}</div>`;
      const fields = el('div', 'onlineseatfields');
      if (hosting && seat.seat !== view.you && !seat.occupied && view.phase === 'lobby') {
        const field = el('label', 'online-field', '<span>Who plays here?</span>');
        const kind = el('select', 'online-seat-kind');
        kind.setAttribute('aria-label', `Seat ${seat.seat + 1} type`);
        kind.dataset.liveFocus = `seat-kind-${seat.seat}`;
        kind.innerHTML = `<option value="human"${seat.kind === 'human' ? ' selected' : ''}>Human player</option><option value="bot"${seat.kind === 'bot' ? ' selected' : ''}>AI opponent</option>`;
        kind.disabled = this.busy;
        kind.onchange = () => this.perform({ type: 'configureSeat', seat: seat.seat, kind: kind.value });
        field.appendChild(kind);
        fields.appendChild(field);
      }
      if (editable) {
        const field = el('div', 'online-field', `<span>${mine ? 'Your deck' : 'AI deck'}</span>`);
        const trigger = el('button', 'online-deck-trigger', seat.deckId ? 'Change deck' : 'Choose deck');
        trigger.type = 'button';
        trigger.dataset.seat = seat.seat;
        trigger.dataset.liveFocus = `seat-deck-${seat.seat}`;
        trigger.setAttribute('aria-haspopup', 'dialog');
        trigger.setAttribute('aria-label', `${trigger.textContent} for seat ${seat.seat + 1}, ${seat.name}`);
        trigger.disabled = this.busy;
        trigger.onclick = event => this.openDeckChooser(seat.seat, event);
        field.appendChild(trigger);
        fields.appendChild(field);
      }
      if (fields.children.length) card.appendChild(fields);
      else if (!ready) card.appendChild(el('p', 'onlineseathint', !seat.connected
        ? (seat.occupied ? 'Their seat is saved while they reconnect.' : 'Share the invite link to fill this seat.')
        : 'This player is choosing their deck.'));
      if (misfit) card.appendChild(el('p', 'onlineseatmisfit', esc(`Does not fit ${MTG.bracketLabel(view.settings.bracket)}. ${misfit}.`)));
      return card;
    }

    openDeckChooser(seatId, event) {
      const seat = this.view?.seats?.find(item => item.seat === seatId);
      if (this.busy || this.deckChooser || !editableSeat(this.view, seat)) return;
      const dialog = el('dialog', 'online-deck-dialog', `
        <header class="online-deck-dialog-header"><div><small id="online-deck-seat" class="online-deck-seat"></small><h2 id="online-deck-title" class="online-deck-dialog-title">Choose a deck</h2></div><button type="button" class="online-deck-close">Close</button></header>
        <div class="online-deck-toolbar"><input type="search" class="online-deck-search" aria-label="Search decks, commanders, sets or themes" placeholder="Search decks or commanders" autocomplete="off">
          <div class="online-deck-tabs" role="group" aria-label="Deck collection"><button type="button" data-deck-tab="all">All decks</button><button type="button" data-deck-tab="library">My Library</button></div></div>
        <p class="online-deck-saving" role="status" hidden>Saving deck selection…</p>
        <p class="online-deck-error" role="alert" hidden></p>
        <div class="online-deck-results" role="group" aria-label="Deck choices"></div>
        <p class="online-deck-empty" role="status" hidden></p>`);
      dialog.setAttribute('aria-labelledby', 'online-deck-title');
      dialog.setAttribute('aria-describedby', 'online-deck-seat');
      const search = dialog.querySelector('.online-deck-search');
      const results = dialog.querySelector('.online-deck-results');
      const tabs = dialog.querySelector('.online-deck-tabs');
      const chooser = this.deckChooser = { dialog, seatId, search, results, tab: 'all', error: '', rows: [] };
      const loadCatalog = () => {
        const options = document.createDocumentFragment();
        chooser.rows = MTG.browseDecks(deckCatalog()).matches.map(deck => {
          const button = el('button', 'online-deck-option', `<span class="online-deck-option-art"></span>${colorIdentity(deck.colors)}<span class="online-deck-option-copy"><strong>${esc(deck.name)}</strong><span class="online-deck-option-commanders"></span><small class="online-deck-option-meta">${esc([deck.edition, deck.style].filter(Boolean).join(' · '))}</small><span class="online-deck-option-status"></span></span>`);
          button.type = 'button';
          button.dataset.deckId = deck.name;
          button.onclick = () => this.chooseDeck(deck);
          options.appendChild(button);
          return { deck, button, art: button.querySelector('.online-deck-option-art'),
            leaders: button.querySelector('.online-deck-option-commanders'), status: button.querySelector('.online-deck-option-status'),
            searchText: deck.searchText };
        });
        results.replaceChildren(options);
        this.refreshDeckChooser();
      };
      chooser.libraryChange = loadCatalog;
      window.addEventListener('mtg:deck-library-change', loadCatalog);
      search.oninput = () => { this.refreshDeckChooser(); results.scrollTop = 0; };
      tabs.onclick = event => {
        const button = event.target.closest('[data-deck-tab]');
        if (!button) return;
        chooser.tab = button.dataset.deckTab;
        this.refreshDeckChooser();
        results.scrollTop = 0;
      };
      dialog.querySelector('.online-deck-close').onclick = () => this.closeDeckChooser();
      dialog.oncancel = event => { event.preventDefault(); this.closeDeckChooser(); };
      dialog.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        this.closeDeckChooser();
      });
      this.error = '';
      loadCatalog();
      document.body.appendChild(dialog);
      dialog.showModal();
      // Keep a phone's keyboard closed until the player taps Search.
      const touch = event?.pointerType === 'touch' || event?.detail !== 0 && window.matchMedia('(pointer: coarse)').matches;
      if (!touch) search.focus({ preventScroll: true });
    }

    refreshDeckChooser() {
      const chooser = this.deckChooser;
      if (!chooser) return;
      const { dialog, seatId, rows, search } = chooser;
      const seat = this.view?.seats?.find(item => item.seat === seatId);
      if (!editableSeat(this.view, seat)) return this.closeDeckChooser(false);
      dialog.querySelector('.online-deck-seat').textContent = `Seat ${seatId + 1} · ${seat.name}`;
      dialog.setAttribute('aria-busy', String(this.busy));
      dialog.querySelector('.online-deck-saving').hidden = !this.busy;
      for (const tab of dialog.querySelectorAll('[data-deck-tab]')) {
        tab.setAttribute('aria-pressed', String(tab.dataset.deckTab === chooser.tab));
      }
      const words = MTG.deckSearchText(search.value).split(/\s+/).filter(Boolean);
      let visible = 0;
      for (const row of rows) {
        const { deck, button } = row;
        const selected = seat.deckId === deck.name;
        const taken = this.view.seats.filter(other => other.seat !== seatId && other.deckId === deck.name);
        const assigned = selected ? seat : taken[0];
        const commanders = assigned?.commanderNames?.length ? assigned.commanderNames : deck.commanders;
        const names = commanders.join(' + ');
        if (row.leaders.textContent !== names) {
          row.art.classList.toggle('partners', commanders.length > 1);
          row.art.innerHTML = commanderArt(commanders, true);
          row.leaders.textContent = names;
          row.searchText = deck.searchText + ' ' + MTG.deckSearchText(names);
        }
        button.hidden = chooser.tab === 'library' && !deck.libraryId || !words.every(word => row.searchText.includes(word));
        if (!button.hidden) visible++;
        button.setAttribute('aria-pressed', String(selected));
        const misfit = MTG.deckBracketProblem(deck.name, this.view.settings?.bracket);
        button.disabled = this.busy || taken.length > 0 || !!misfit;
        const owners = taken.map(other => `Seat ${other.seat + 1} · ${other.name}`);
        row.status.textContent = [selected ? 'Selected' : '', ...owners, misfit].filter(Boolean).join(' / ');
        row.status.hidden = !row.status.textContent;
      }
      const empty = dialog.querySelector('.online-deck-empty');
      empty.hidden = visible > 0;
      empty.textContent = words.length ? 'No decks match your search.' : chooser.tab === 'library' ? 'No playable decks in My Library.' : 'No decks available.';
      const error = dialog.querySelector('.online-deck-error');
      error.textContent = chooser.error || this.error;
      error.hidden = !error.textContent;
    }

    async chooseDeck(deck) {
      const chooser = this.deckChooser;
      if (!chooser || this.busy) return;
      const seat = this.view?.seats?.find(item => item.seat === chooser.seatId);
      if (!editableSeat(this.view, seat)) return this.closeDeckChooser(false);
      if (this.view.seats.some(other => other.seat !== seat.seat && other.deckId === deck.name)) return this.refreshDeckChooser();
      if (seat.deckId === deck.name && seat.ready) return this.closeDeckChooser();
      const commanders = seat.deckId === deck.name && seat.commanderNames?.length ? seat.commanderNames : deck.commanders;
      const action = configureAction(deck.name, { commanderNames: commanders, name: seat.name, ready: true, seat: seat.seat });
      if (deck.libraryId && action.deckRecord?.id !== deck.libraryId) {
        chooser.error = 'This deck is no longer available in My Library. Choose another deck.';
        chooser.libraryChange();
        return;
      }
      chooser.error = '';
      const saved = await this.perform(action);
      if (chooser !== this.deckChooser) return;
      if (saved) this.closeDeckChooser();
      else {
        const retry = chooser.rows.find(row => row.deck.name === deck.name)?.button;
        (retry && !retry.disabled && !retry.hidden ? retry : chooser.dialog.querySelector('.online-deck-close')).focus({ preventScroll: true });
      }
    }

    closeDeckChooser(restoreFocus = true) {
      const chooser = this.deckChooser;
      if (!chooser) return;
      this.deckChooser = null;
      window.removeEventListener('mtg:deck-library-change', chooser.libraryChange);
      chooser.dialog.close();
      chooser.dialog.remove();
      if (restoreFocus) {
        const trigger = this.root?.querySelector(`.online-deck-trigger[data-seat="${chooser.seatId}"]`);
        if (trigger?.disabled) this.pendingFocusKey = trigger.dataset.liveFocus;
        else trigger?.focus({ preventScroll: true });
      }
    }

    // Generate only the visible room link, entirely in this browser.
    // Protected previews can carry a separate access token. Never turn it
    // (or an arbitrary handoff URL) into a scannable invite.
    addInviteCode(parent, share) {
      let url;
      try { url = new URL(share); } catch { return; }
      if (!/^https?:$/.test(url.protocol) || url.origin !== location.origin ||
          !['/', '/index.html'].includes(url.pathname) || url.username || url.password || url.hash ||
          url.searchParams.getAll('room').length !== 1 || !/^[\w-]{1,64}$/.test(url.searchParams.get('room')) ||
          [...url.searchParams.keys()].some(k => !['room', 'players'].includes(k)) ||
          url.searchParams.getAll('players').length > 1 ||
          (url.searchParams.has('players') && !/^[234]$/.test(url.searchParams.get('players')))) return;
      const local = document.querySelector('meta[name="mtg-build"][content="local-live"]');
      if (local && url.hostname === '127.0.0.1') return;
      if (this.qrInvite?.url === url.href) {
        parent.appendChild(this.qrInvite.panel);
        return;
      }
      const panel = el('details', 'online-qr');
      const title = el('summary', '', 'Scan to join');
      title.dataset.liveFocus = 'invite-qr';
      const help = el('span', '', local ? 'Connect to the same private network, scan the code and ask the host for the eight digits.' :
        'Scan with a phone camera to open the invite. Only show this code to people you want at the table.');
      const row = el('div', 'online-qr-row');
      row.appendChild(help);
      panel.append(title, row);
      this.qrInvite = { url: url.href, panel };
      parent.appendChild(panel);
      panel.ontoggle = async () => {
        if (!panel.open) return;
        panel.ontoggle = null;
        panel.setAttribute('aria-busy','true');
        try {
          const { qrcode } = await import('../vendor/qrcode-generator.js');
          const code = qrcode(0, 'M');
          code.addData(url.href);
          code.make();
          const grid = code.getModuleCount(), step = 8, padding = 4;
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = (grid + 2 * padding) * step;
          canvas.setAttribute('role', 'img');
          canvas.setAttribute('aria-label', 'QR code for the invite link above');
          const brush = canvas.getContext('2d');
          brush.fillStyle = 'white';
          brush.fillRect(0, 0, canvas.width, canvas.height);
          brush.fillStyle = '#0c1721';
          for (let r = 0; r < grid; r++) for (let c = 0; c < grid; c++) {
            if (code.isDark(r, c)) brush.fillRect((c + padding) * step, (r + padding) * step, step, step);
          }
          row.insertBefore(canvas, help);
        } catch {
          help.textContent = 'The QR code is unavailable. Use the invite link above.';
        } finally {
          panel.removeAttribute('aria-busy');
        }
      };
    }

    async copyInvite(share) {
      if (this.copyingInvite) return;
      this.copyingInvite = true;
      this.inviteFeedback = '';
      this.inviteCopyFailed = false;
      this.render();
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(share);
        this.inviteFeedback = 'Invite copied. Send it to your friends.';
      } catch {
        this.inviteCopyFailed = true;
        this.inviteFeedback = 'Copy is unavailable here. Select and copy the link below.';
      } finally {
        this.copyingInvite = false;
        // Clipboard permission may resolve after Back or a new room was opened.
        // Only update the surface that still belongs to this lobby.
        if (!this.root?.contains(this.lobbySurface)) return;
        this.render();
        if (this.inviteCopyFailed) {
          const field = this.root?.querySelector('.online-invite-manual input');
          field?.focus();
          field?.select();
        }
      }
    }

    // Rules of a table the server plays: the host sets them, everyone reads them.
    tableRules(view) {
      const { settings } = view, section = el('section', 'online-table-rules');
      section.setAttribute('aria-label', 'Table rules');
      if (!MTG.hostsRoom(view)) {
        section.innerHTML = `<p>${MTG.tableRuleLabels(settings).map(esc).join(' · ')}</p>`;
        return section;
      }
      const option = (value, label, selected) => `<option value="${value}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
      section.innerHTML = `
        <label class="pt-field"><span>Bracket</span><select data-rule="bracket" data-live-focus="rule-bracket">${option('', 'Any bracket', !settings.bracket)}${MTG.BRACKETS.map(row => option(row.n, `${row.n} · ${row.name}`, row.n === settings.bracket)).join('')}</select></label>
        <label class="pt-field"><span>Time to answer</span><select data-rule="clock" data-live-focus="rule-clock">${MTG.ONLINE_DECISION_CLOCKS.map(value => option(value, value ? `${value / 60} min` : 'No limit', value === settings.clock)).join('')}</select></label>
        <label class="pt-check"><input type="checkbox" data-rule="dropIn" data-live-focus="rule-dropin"${settings.dropIn ? ' checked' : ''}><span><b>Players can replace bots</b></span></label>
        <label class="pt-check"><input type="checkbox" data-rule="corrections" data-live-focus="rule-corrections"${settings.corrections ? ' checked' : ''}><span><b>Allow manual corrections</b></span></label>`;
      section.querySelectorAll('[data-rule]').forEach(field => {
        field.disabled = this.busy;
        field.onchange = () => {
          const value = field.type === 'checkbox' ? field.checked : field.value === '' ? null : Number(field.value);
          void this.perform({ type: 'configureSettings', sumPartnerDamage: !!settings.sumPartnerDamage, table: { [field.dataset.rule]: value } });
        };
      });
      return section;
    }

    async fillWithBots() {
      for (const { seat } of this.view.seats.filter(item => item.kind === 'human' && !item.occupied)) {
        const deckId = MTG.pickTableDeck(this.view.seats.map(item => item.deckId), this.view.settings.bracket);
        if (!deckId || !await this.perform({ type: 'configureSeat', seat, kind: 'bot' })) return;
        if (!await this.perform(configureAction(deckId, { seat, ready: true, commanderNames: MTG.defaultCommanders(MTG.DECKS[deckId], MTG.DEFS) }))) return;
      }
    }

    renderLobby(view) {
      const hosting = MTG.hostsRoom(view), server = MTG.serverTable(view), listed = server && view.settings.public;
      const shell = el('main', 'online-lobby');
      const share = this.client.shareUrl || location.href;
      const playerCount = view.settings && view.settings.playerCount || view.seats.length;
      const humanCount = view.seats.filter(seat => seat.kind === 'human').length;
      const botCount = playerCount - humanCount;
      const openSeats = view.seats.filter(seat => seat.kind === 'human' && !seat.occupied).length;
      // Two players can pick the same deck before either receives the other's update.
      const conflictingSeats = view.seats.filter(seat => seat.deckId &&
        view.seats.some(other => other.seat !== seat.seat && other.deckId === seat.deckId));
      const misfits = view.seats.filter(seat => MTG.deckBracketProblem(seat.deckId, view.settings?.bracket));
      const readySeats = view.seats.filter(seat => seat.connected && seat.ready && seat.deckId && !conflictingSeats.includes(seat) && !misfits.includes(seat));
      const disconnected = view.seats.filter(seat => !seat.connected);
      const missingDecks = view.seats.filter(seat => seat.connected && (!seat.ready || !seat.deckId));
      const ready = readySeats.length === playerCount;
      const paused = view.phase === 'paused';
      const status = paused ? (disconnected.length ? 'Waiting for players to reconnect' : 'Everyone is connected')
        : ready ? 'Your pod is ready' : `${readySeats.length} of ${playerCount} seats ready`;
      const hint = paused ? (disconnected.length ? `${disconnected.map(seat => seat.name).join(', ')} will return to the same seat.` : 'The host can resume when everyone is ready.')
        : conflictingSeats.length ? `Each seat needs a different deck. Check seats ${conflictingSeats.map(seat => seat.seat + 1).join(', ')}.`
        : misfits.length ? `${misfits.map(seat => seat.name).join(', ')} ${misfits.length === 1 ? 'needs' : 'need'} a deck for ${MTG.bracketLabel(view.settings.bracket)}.`
        : openSeats && server ? 'Wait for players, or fill the empty seats with bots.'
        : openSeats ? `Invite ${openSeats === 1 ? 'a friend' : `${openSeats} friends`}, or fill open seats with AI opponents.`
        : disconnected.length ? `Waiting for ${disconnected.map(seat => seat.name).join(', ')} to reconnect.`
        : missingDecks.length ? `${missingDecks.map(seat => seat.name).join(', ')} ${missingDecks.length === 1 ? 'needs' : 'need'} to choose a deck.`
        : hosting ? 'Start whenever your table is ready.' : 'The host will start the game.';
      shell.dataset.onlineView = 'lobby';
      shell.dataset.playerCount = String(playerCount);
      shell.dataset.you = String(view.you);
      shell.dataset.phase = view.phase;
      shell.setAttribute('aria-busy', String(this.busy));
      shell.innerHTML = `
        <header class="online-lobby-head">
          <button type="button" class="online-back" data-live-focus="back"><span aria-hidden="true">←</span> Back</button>
          <div class="online-lobby-title"><span>COMMANDER LIVE</span><h1>${paused ? 'Your table is paused.' : server ? esc(view.settings.name) : hosting ? 'Gather your pod.' : 'You’re at the table.'}</h1><p>${listed && hosting ? 'Your table is in the public list. Anyone can take an open seat.' : hosting ? 'Invite your friends, choose your decks, and settle in.' : 'Choose your deck below. The host starts when everyone is ready.'}</p><div class="online-pod-summary"><span>${playerCount} seats</span><span>${humanCount} human${humanCount === 1 ? '' : 's'}</span>${botCount ? `<span>${botCount} AI opponent${botCount === 1 ? '' : 's'}</span>` : ''}</div></div>
          <div class="online-room-state${paused ? ' paused' : ''}" role="status"><i aria-hidden="true"></i>${paused ? 'Game paused' : 'Room connected'}</div>
        </header>
        ${view.notice ? `<p class="online-notice" role="alert">${esc(view.notice)}</p>` : ''}
        ${hosting ? `<section class="online-invite" aria-label="Invite friends"><div class="online-invite-copy"><small>${listed ? 'YOUR OPEN TABLE' : 'YOUR PRIVATE TABLE'}</small><strong>${openSeats ? `Invite ${openSeats === 1 ? 'a friend' : 'your friends'}` : 'Everyone has a seat'}</strong><span>${openSeats ? `${openSeats} open human seat${openSeats === 1 ? '' : 's'} · Anyone with this link can join an open seat.` : 'Keep this link handy if a player needs to reconnect.'}</span><b title="${esc(share)}">${esc(share)}</b></div><button type="button" class="online-copy" data-live-focus="invite-copy"${this.copyingInvite ? ' disabled' : ''}>${this.copyingInvite ? 'Copying…' : this.inviteFeedback && !this.inviteCopyFailed ? 'Copy again' : 'Copy invite link'}</button><p class="online-invite-feedback" role="status" aria-live="polite">${esc(this.inviteFeedback)}</p>${this.inviteCopyFailed ? `<label class="online-invite-manual"><span>Invite link — select and copy</span><input type="text" readonly value="${esc(share)}" data-live-focus="invite-manual" spellcheck="false" autocomplete="off"></label>` : ''}</section>` : ''}
        <div class="online-seats-heading"><div><small>THE POD</small><h2>${paused ? 'Your players' : 'Choose your seats'}</h2></div><span>Every seat uses a different deck</span></div>
        <section class="online-seats" aria-label="Commander seats"></section>
        <label class="cmdcheck combatanimationsetup"><input type="checkbox" data-combat-animation-toggle data-live-focus="combat-animation" aria-label="Combat animation"><span><b>Combat animation</b><small>Show card clashes and damage on your screen. Other players keep their own choice.</small><em>On by default · saved on this device</em></span></label>
        <footer class="online-lobby-actions">
          <div class="online-ready-summary" role="status" aria-live="polite"><small>${this.busy ? 'UPDATING TABLE' : 'TABLE STATUS'}</small><b>${esc(this.busy ? this.busyLabel : status)}</b><span>${esc(hint)}</span><div class="online-ready-track" aria-hidden="true">${view.seats.map(seat => `<i class="${readySeats.includes(seat) ? 'ready' : ''}"></i>`).join('')}</div></div>
        </footer>
        <p class="online-host-note">${icon('info')}<span>${server ? 'The server runs this game. If you lose the connection, a bot plays your seat after a minute until you are back.' : view.you === 0 ? 'Keep this host tab open during the game. The table pauses if a player disconnects.' : 'The table pauses if a player disconnects. Reopen your invite link to return to your seat.'}</span></p>`;
      shell.querySelector('.online-back').onclick = () => this.leave();
      if (server) shell.querySelector('.online-seats-heading').before(this.tableRules(view));
      const combatAnimation = shell.querySelector('[data-combat-animation-toggle]');
      combatAnimation.checked = MTG.combatAnimationPreference();
      combatAnimation.closest('.combatanimationsetup').classList.toggle('enabled', combatAnimation.checked);
      combatAnimation.onchange = () => {
        MTG.setCombatAnimationPreference(combatAnimation.checked);
        combatAnimation.closest('.combatanimationsetup').classList.toggle('enabled', combatAnimation.checked);
      };
      const copy = shell.querySelector('.online-copy');
      if (copy) {
        copy.onclick = () => this.copyInvite(share);
        if (this.client.shareUrl) this.addInviteCode(shell.querySelector('.online-invite'), share);
      }
      const seatsRoot = shell.querySelector('.online-seats');
      view.seats.forEach(seat => seatsRoot.appendChild(this.seatCard(seat, view, conflictingSeats.includes(seat))));
      const actions = shell.querySelector('.online-lobby-actions');
      if (hosting) {
        if (view.phase === 'lobby') {
          const resize = el('div', 'online-seat-count');
          if (playerCount < 4) {
            const add = el('button', 'online-choice', '<span aria-hidden="true">+</span> Add seat');
            add.type = 'button';
            add.dataset.liveFocus = 'add-seat';
            add.disabled = this.busy;
            add.onclick = () => this.perform({ type: 'resizeRoom', playerCount: playerCount + 1 });
            resize.appendChild(add);
          }
          if (playerCount > 2 && !view.seats.at(-1).occupied) {
            const remove = el('button', 'online-choice', 'Remove last seat');
            remove.type = 'button';
            remove.dataset.liveFocus = 'remove-seat';
            remove.disabled = this.busy;
            remove.onclick = () => this.perform({ type: 'resizeRoom', playerCount: playerCount - 1 });
            resize.appendChild(remove);
          }
          if (server && openSeats) {
            const fill = el('button', 'online-choice', 'Fill empty seats with bots');
            fill.type = 'button';
            fill.dataset.liveFocus = 'fill-bots';
            fill.disabled = this.busy;
            fill.onclick = () => void this.fillWithBots();
            resize.prepend(fill);
          }
          if (resize.children.length) actions.appendChild(resize);
        }
        const start = el('button', 'online-start', this.busy ? this.busyLabel : paused ? 'Resume live game' : 'Start live game');
        start.type = 'button';
        start.dataset.liveFocus = 'start';
        start.disabled = this.busy || (paused ? disconnected.length > 0 : !ready);
        start.setAttribute('aria-describedby', 'online-start-hint');
        shell.querySelector('.online-ready-summary > span').id = 'online-start-hint';
        start.onclick = () => this.perform(paused ? { type: 'resume' } : { type: 'start', seed: Number.isSafeInteger(this.initial && this.initial.seed) ? this.initial.seed : Math.floor(Math.random() * 1e9) });
        actions.appendChild(start);
      } else {
        actions.appendChild(el('div', 'online-guest-wait', `<i aria-hidden="true"></i><span>${ready ? 'Ready. Waiting for your host.' : 'Your host starts the game.'}</span>`));
      }
      return shell;
    }

    canAutoResume(view) {
      // The 15 seconds apply to the last seat arriving. A timer that was
      // armed in time may finish its half-second stability check. A fresh
      // disconnect cancels it, and a late first arrival stays manual.
      const deadline = this.autoResumeUntil && this.autoResumeUntil +
        (this.autoResumeTimer ? RECONNECT_SETTLE_MS : 0);
      return this.root && this.started && this.hostGame && this.hostGame === window._game &&
        view?.you === 0 && view.phase === 'paused' && view.pause?.reason === 'player-disconnected' &&
        !view.joinError && !view.protocolMismatch && !this.busy && !this.error &&
        view.seats.every(seat => seat.connected) && Date.now() < deadline;
    }

    renderHostReconnect(view) {
      if (this.autoResumeTimer && !this.canAutoResume(view)) {
        clearTimeout(this.autoResumeTimer);
        this.autoResumeTimer = null;
      }
      // The host's lobby is hidden while the full Arena is mounted. Keep the
      // reconnect control in the document's top layer so it remains reachable.
      if (!this.started || view?.you !== 0 || view.phase !== 'paused' || !window._game) {
        this.autoResumeUntil = null;
        if (this.reconnectDialog) {
          this.reconnectDialog.close();
          this.reconnectDialog.remove();
          this.reconnectDialog = null;
        }
        return;
      }
      // A function can close healthy sockets every five minutes. Only the
      // original host engine can resume, and only after every seat is back.
      this.autoResumeUntil ??= Date.now() + AUTO_RESUME_WINDOW_MS;
      if (!this.autoResumeTimer && this.canAutoResume(view)) {
        this.autoResumeTimer = setTimeout(() => {
          const ready = this.canAutoResume(this.view);
          this.autoResumeTimer = null;
          if (ready) void this.perform({ type: 'resume' });
          else this.render();
        }, RECONNECT_SETTLE_MS);
      }
      if (!this.reconnectDialog) {
        const dialog = el('dialog', 'modal online-reconnect-dialog', `<div class="online-reconnect-mark" aria-hidden="true">${icon('info')}</div><small>CONNECTION CHECK</small><h2 id="online-reconnect-title">Your table is paused</h2><p class="online-reconnect-status" role="status" aria-live="polite"></p><p>The current game and player decisions are preserved. Keep this host tab open.</p><div class="btnrow"><button type="button" class="pbtn primary online-resume">Resume live game</button></div><p class="online-reconnect-error" role="alert"></p>`);
        dialog.setAttribute('aria-labelledby', 'online-reconnect-title');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('tabindex', '-1');
        Object.assign(dialog.style, { margin: 'auto', width: 'min(calc(90 * var(--vwu)), 540px)', color: 'inherit', borderRadius: '16px' });
        dialog.addEventListener('cancel', event => event.preventDefault());
        dialog.querySelector('.online-resume').onclick = () => this.perform({ type: 'resume' });
        document.body.appendChild(dialog);
        this.reconnectDialog = dialog;
        dialog.showModal();
        dialog.focus();
      }
      const disconnected = view.seats.filter(seat => !seat.connected);
      this.reconnectDialog.querySelector('.online-reconnect-status').textContent = disconnected.length
        ? `Waiting for ${disconnected.map(seat => seat.name).join(', ')} to reconnect.`
        : this.autoResumeTimer || this.busy ? 'Everyone is connected. Resuming the game…'
        : 'Everyone is connected. Resume when your table is ready.';
      const resume = this.reconnectDialog.querySelector('.online-resume');
      resume.disabled = this.busy || disconnected.length > 0;
      resume.textContent = this.busy ? 'Resuming…' : 'Resume live game';
      this.reconnectDialog.querySelector('.online-reconnect-error').textContent = this.error || '';
    }

    render() {
      if (!this.root) return;
      const view = this.view;
      this.refreshDeckChooser();
      if (view?.protocolMismatch) return this.renderUnavailable('Your game versions differ.', 'Everyone needs to reload the game, then join a new room together.');
      if (view?.joinError) return this.renderUnavailable('The live room could not be joined.', view.joinError);
      const server = MTG.serverTable(view);
      const hostRecap = !server && view?.you === 0 && !this.started && (view.phase === 'finished' || view.gameView?.gameOver);
      if (hostRecap && !view.gameView) return this.renderUnavailable('The game has finished.', 'Return to setup to start a new room.');
      if (server && view.phase === 'finished' && !view.gameView) return this.renderUnavailable('The game has finished.', view.notice || 'Open another table to play again.');
      if (!server && view?.you === 0 && !this.started && !hostRecap) {
        // The room stores seat views, while the authoritative game lives in
        // the original host tab. A fresh engine would overwrite the match.
        if (view.gameView && ['paused', 'running'].includes(view.phase)) {
          return this.renderUnavailable('This match belongs to the original host tab.', 'Return to that tab to continue. If it was closed or reloaded, start a new room.');
        }
        if (view.phase === 'running') {
          this.started = true;
          try { this.hostGame = this.onHostStart(view, this.client); }
          catch (error) { this.startError = error?.message || String(error); }
        }
      }
      if (this.startError) return this.renderUnavailable('The live game could not start.', this.startError);
      if (!view && this.error) return this.renderUnavailable('The table could not open.', this.error);
      this.renderHostReconnect(view);
      if (hostRecap || view && (server || view.you !== 0) && view.phase !== 'lobby') {
        if (this.view.gameView) {
          if (!this.arena) {
            this.root.replaceChildren();
            this.arena = MTG.createOnlineArena({ client: this.client });
          }
        } else {
          const paused = view.phase === 'paused';
          this.root.innerHTML = `<main class="online-lobby"><div class="online-waiting-game"><small>JOINING YOUR GAME</small><h1>${paused ? 'The table is paused.' : 'Setting the table…'}</h1><p role="status">${paused && server ? 'Reconnecting to the room server…' : paused ? 'The host can resume when everyone reconnects.' : 'Your cards and the current turn will appear here.'}</p><button type="button" class="online-back">Back to setup</button></div></main>`;
          this.root.querySelector('.online-back').onclick = () => this.leave();
        }
        return;
      }
      if (this.started && this.view?.you === 0 && window._game) return;
      const focused = this.root.contains(document.activeElement) ? document.activeElement : null;
      const focusKey = focused?.dataset.liveFocus || (document.activeElement === document.body ? this.pendingFocusKey : null);
      this.root.replaceChildren();
      if (!this.view) {
        const loading = el('main', 'online-lobby loading', '<div class="online-waiting-game"><small>COMMANDER LIVE</small><h1>Opening your private table…</h1><p role="status">Connecting your seat. Your invite will be ready in a moment.</p><button type="button" class="online-back">Back to setup</button></div>');
        loading.querySelector('.online-back').onclick = () => this.leave();
        this.root.appendChild(loading);
        return;
      }
      const content = this.renderLobby(this.view);
      if (this.error) {
        const error = el('div', 'online-error', `<strong>That change could not be saved.</strong><span>${esc(this.error)}</span>`);
        error.setAttribute('role', 'alert');
        content.prepend(error);
      }
      this.root.appendChild(content);
      this.lobbySurface = content;
      this.pendingFocusKey = null;
      if (focusKey) {
        const next = Array.from(content.querySelectorAll('[data-live-focus]')).find(node => node.dataset.liveFocus === focusKey);
        if (next && !next.disabled) next.focus({ preventScroll: true });
        else if (next) this.pendingFocusKey = focusKey;
      }
    }

  }

  MTG.mountOnlineLobby = async options => {
    const lobby = new OnlineLobby(options);
    await lobby.mount();
    return lobby;
  };
})();
