// Open tables: the public list, opening one, and taking a bot's seat in a
// game that is already running. Only a room server that plays the games
// itself has them (server/table-host.js); elsewhere the menu never offers it.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  if (typeof document === 'undefined') return;
  const U = MTG;
  const esc = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const REFRESH_MS = 5000;
  const NAME_KEY = 'mtgPlayerName', TABLE_KEY = 'mtgTableSetup';

  U.serverTable = view => view?.settings?.authority === 'server';
  U.hostsRoom = view => !!view && view.you !== null && view.you === (view.host === undefined ? 0 : view.host);
  U.clockLabel = seconds => seconds ? `${seconds / 60} min per answer` : 'No time limit';
  U.tableRuleLabels = settings => [U.bracketLabel(settings.bracket), U.clockLabel(settings.clock),
    settings.dropIn ? 'Players can replace bots' : 'No joining mid-game',
    settings.corrections ? 'Manual corrections allowed' : 'No manual corrections'];

  const reports = new WeakMap();
  U.deckBracketProblem = (deckId, bracket) => {
    const deck = U.DECKS?.[deckId];
    if (!deck || !bracket) return '';
    if (!reports.has(deck)) reports.set(deck, U.deckTableReport(deck));
    return U.bracketProblems(reports.get(deck), bracket)[0] || '';
  };
  // A different built-in deck for a bot, inside the table's bracket.
  U.pickTableDeck = (taken, bracket) => {
    const decks = Object.keys(U.DECKS).filter(name => !U.DECKS[name].custom && !taken.includes(name) && !U.deckBracketProblem(name, bracket));
    return decks[Math.floor(Math.random() * decks.length)] || null;
  };

  const openSeats = U.openTableSeats;

  class PublicTables {
    constructor(root) {
      this.root = root;
      this.tables = null;
      this.error = '';
      root.removeAttribute('role');
      root.style.display = 'block';
      document.querySelector('#game').style.display = 'none';
      document.body.classList.remove('game-active');
      const saved = U.readPreference(TABLE_KEY, {}) || {};
      root.innerHTML = `<main class="online-lobby public-tables">
        <header class="online-lobby-head">
          <button type="button" class="online-back"><span aria-hidden="true">←</span> Back</button>
          <div class="online-lobby-title"><span>COMMANDER LIVE</span><h1>Open tables</h1><p>Sit down before the game starts, or take over a bot in one that is already running.</p></div>
          <label class="pt-name"><span>Your name at the table</span><input type="text" maxlength="28" autocomplete="nickname" placeholder="Player"></label>
        </header>
        <p class="online-error pt-error" role="alert" hidden></p>
        <div class="pt-columns">
          <section class="pt-list" aria-label="Open tables" aria-live="polite"></section>
          <form class="pt-new" aria-labelledby="pt-new-title">
            <h2 id="pt-new-title">Open your own table</h2>
            <label class="pt-field"><span>Table name</span><input name="name" type="text" maxlength="40" placeholder="Commander table"></label>
            <label class="pt-field"><span>Bracket</span><select name="bracket"><option value="">Any bracket</option>${U.BRACKETS.map(row => `<option value="${row.n}">${row.n} · ${row.name}</option>`).join('')}</select></label>
            <p class="pt-bracket-note"></p>
            <div class="pt-pair">
              <label class="pt-field"><span>Seats</span><select name="seats"><option>4</option><option>3</option><option>2</option></select></label>
              <label class="pt-field"><span>Time to answer</span><select name="clock">${U.ONLINE_DECISION_CLOCKS.map(value => `<option value="${value}">${value ? `${value / 60} min` : 'No limit'}</option>`).join('')}</select></label>
            </div>
            <label class="pt-check"><input type="checkbox" name="public"><span><b>Show it in this list</b><small>Off: only people with the link can join.</small></span></label>
            <label class="pt-check"><input type="checkbox" name="dropIn"><span><b>Players can replace bots</b><small>Someone can take a bot's seat during the game.</small></span></label>
            <label class="pt-check"><input type="checkbox" name="corrections"><span><b>Allow manual corrections</b><small>Lets any player move cards by hand. Best with friends.</small></span></label>
            <button type="submit" class="online-start">Open table</button>
          </form>
        </div></main>`;
      const form = this.form = root.querySelector('.pt-new');
      const name = this.nameField = root.querySelector('.pt-name input');
      name.value = U.readPreference(NAME_KEY, '') || '';
      name.onchange = () => U.writePreference(NAME_KEY, name.value.trim().slice(0, 28));
      form.elements.name.value = saved.name || '';
      form.elements.bracket.value = saved.bracket || '';
      form.elements.seats.value = String(saved.seats || 4);
      form.elements.clock.value = String(saved.clock ?? 120);
      form.elements.public.checked = saved.public !== false;
      form.elements.dropIn.checked = saved.dropIn !== false;
      form.elements.corrections.checked = saved.corrections === true;
      const note = () => {
        const bracket = U.BRACKETS.find(row => row.n === Number(form.elements.bracket.value));
        root.querySelector('.pt-bracket-note').textContent = bracket
          ? `${bracket.text}${bracket.turns ? ` Games usually reach turn ${bracket.turns}.` : ''}` : 'No deck check. Agree on power level in your table name.';
      };
      form.elements.bracket.onchange = note;
      note();
      form.onsubmit = event => { event.preventDefault(); this.create(); };
      root.querySelector('.online-back').onclick = () => { this.stop(); U.showMainMenu ? U.showMainMenu() : location.assign(location.pathname); };
      this.renderList();
      void this.refresh();
    }

    async refresh() {
      clearTimeout(this.timer);
      if (this.stopped || !this.form.isConnected) return;
      if (!document.hidden) {
        try {
          const answer = await U.fetchPublicTables();
          this.unavailable = !answer;
          this.tables = answer?.tables || [];
          this.busy = answer && answer.playing >= answer.max;
          this.offline = false;
        } catch { this.offline = true; }
        if (this.stopped) return;
        this.renderList();
      }
      this.timer = setTimeout(() => void this.refresh(), REFRESH_MS);
    }

    stop() { this.stopped = true; clearTimeout(this.timer); }

    async enter(roomCode, options) {
      const name = this.nameField.value.trim().slice(0, 28);
      U.writePreference(NAME_KEY, name);
      this.stop();
      await U.openOnlineLobby(null, roomCode, { name, onBack: () => U.openPublicTables(), ...options });
    }

    create() {
      const field = this.form.elements;
      const table = { name: field.name.value.trim(), bracket: Number(field.bracket.value) || null, clock: Number(field.clock.value),
        public: field.public.checked, dropIn: field.dropIn.checked, corrections: field.corrections.checked };
      const seats = Number(field.seats.value);
      U.writePreference(TABLE_KEY, { ...table, seats });
      void this.enter(null, { table, playerCount: seats });
    }

    renderList() {
      const list = this.root.querySelector('.pt-list');
      const key = JSON.stringify([this.tables, this.offline, this.unavailable, this.busy]);
      if (!list || key === this.drawn) return;
      this.drawn = key;
      const focus = list.contains(document.activeElement) ? document.activeElement.dataset.seatKey : null;
      const note = (title, text) => `<div class="pt-empty"><b>${title}</b><p>${text}</p></div>`;
      if (this.offline && !this.tables?.length) list.innerHTML = note('The room server is not answering.', 'This list keeps trying by itself.');
      else if (this.tables === null) list.innerHTML = note('Looking for tables…', '');
      else if (this.unavailable) list.innerHTML = note('Open tables are not available here.', 'You can still create a private room with an invite link from “Play multiplayer”.');
      else if (!this.tables.length) list.innerHTML = note('No open tables right now.', 'Open one: bots fill the empty seats, and others can take their place while you play.');
      else {
        const order = table => openSeats(table).length ? table.phase === 'lobby' ? 0 : 1 : 2;
        list.innerHTML = `${this.offline ? '<p class="pt-stale">The room server is not answering. This list may be out of date.</p>' : ''}${this.busy ? '<p class="pt-stale">Every game slot on the server is in use. A new table can open, but may have to wait to start.</p>' : ''}`
          + [...this.tables].sort((a, b) => order(a) - order(b)).map(table => this.tableMarkup(table)).join('');
      }
      list.querySelectorAll('[data-room]').forEach(button => {
        button.onclick = () => void this.enter(button.dataset.room, {
          playerCount: this.tables.find(table => table.room === button.dataset.room)?.seats.length,
          ...(button.dataset.takeSeat ? { takeSeat: Number(button.dataset.takeSeat) } : {}),
        });
      });
      if (focus) list.querySelector(`[data-seat-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
    }

    tableMarkup(table) {
      const running = table.phase !== 'lobby';
      const free = openSeats(table);
      const seats = table.seats.map(seat => {
        const key = `${table.room}:${seat.seat}`;
        const join = running && free.includes(seat) ? `<button type="button" class="online-choice" data-room="${esc(table.room)}" data-take-seat="${seat.seat}" data-seat-key="${esc(key)}" aria-label="Take over ${esc(seat.name)} with ${esc(seat.deck)} at ${esc(table.name)}">Take over</button>` : '';
        const art = seat.commanders?.[0] ? `<img src="${esc(U.cardImageURL(seat.commanders[0], 'art'))}" alt="" loading="lazy" onerror="MTG.imgFail(this)">` : '<i aria-hidden="true"></i>';
        const who = seat.kind === 'open' ? 'Open seat' : seat.name;
        const detail = [seat.lost ? 'Out of the game' : Number.isFinite(seat.life) ? `${seat.life} life` : '', seat.deck || (seat.kind === 'human' ? 'Choosing a deck' : '')].filter(Boolean).join(' · ');
        return `<li class="${seat.kind}${seat.lost ? ' lost' : ''}">${art}<span><b>${esc(who)}</b><small>${esc(detail)}</small></span>${join}</li>`;
      }).join('');
      const join = !running && free.length ? `<button type="button" class="online-start" data-room="${esc(table.room)}" data-seat-key="${esc(table.room)}">Sit down</button>` : '';
      const state = running ? `Turn ${table.turn || 1}` : free.length ? `${free.length} open ${free.length === 1 ? 'seat' : 'seats'}` : 'Starting soon';
      return `<article class="pt-table${free.length ? '' : ' full'}"><header><div><h2>${esc(table.name)}</h2><p>${esc(U.bracketLabel(table.bracket))} · ${esc(U.clockLabel(table.clock))}${table.corrections ? ' · Manual corrections allowed' : ''}</p></div><span class="pt-state">${esc(state)}</span>${join}</header><ul>${seats}</ul></article>`;
    }
  }

  U.openPublicTables = () => new PublicTables(document.querySelector('#setup'));
})();
