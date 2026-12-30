'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
// Higgsfield Games multiplayer contract for the existing Commander engine.
// Room state is deliberately JSON-only so the six pure room functions can be
// copied into the generated Higgsfield `app/src/logic.js` without carrying DOM
// state, controllers, or hidden cards across the network boundary.
(function () {
  const PROTOCOL_VERSION = 4;
  const MIN_HUMAN_SEATS = 2;
  const MAX_HUMAN_SEATS = 4;
  const MAX_SYNC_BYTES = 2_000_000;
  const HUMAN_NAMES = ['Host', 'Player 2', 'Player 3', 'Player 4'];
  // A table run by the room server has no host browser: the engine there is a
  // participant of its own. No client can claim this id, because a player id
  // never contains a colon (api/ws.js).
  const ENGINE_PLAYER = 'engine:server';
  const DECISION_CLOCKS = [0, 60, 120, 240];

  const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  const cleanText = (value, max = 80) => String(value || '').trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max);
  const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const byteSize = value => {
    try { return JSON.stringify(value).length; } catch { return Infinity; }
  };
  const cleanPlayerCount = value => {
    const count = Number(value);
    return Number.isInteger(count) && count >= MIN_HUMAN_SEATS && count <= MAX_HUMAN_SEATS
      ? count : MIN_HUMAN_SEATS;
  };

  const serverRun = state => !!state && state.settings?.authority === 'server';
  const isEngine = (state, playerId) => serverRun(state) && String(playerId) === ENGINE_PLAYER;
  // Who sets the table up and starts it. A host-run room is its first seat;
  // a server-run table passes to the next player when that one leaves.
  function hostSeat(state) {
    if (!serverRun(state)) return 0;
    const seated = state.seats.filter(item => item.kind === 'human' && item.playerId);
    return (seated.find(item => item.connected) || seated[0])?.seat ?? null;
  }

  // What a public table says about itself. Anything unknown becomes a default,
  // so the lobby list never carries text or options nobody can read.
  function cleanTable(value) {
    const table = isObject(value) ? value : {};
    const bracket = Number(table.bracket);
    return {
      public: table.public === true,
      name: cleanText(table.name, 40) || 'Commander table',
      bracket: Number.isInteger(bracket) && bracket >= 1 && bracket <= 5 ? bracket : null,
      clock: DECISION_CLOCKS.includes(table.clock) ? table.clock : 120,
      dropIn: table.dropIn !== false,
      // With strangers, moving cards by hand is off unless the table allows it.
      corrections: table.corrections === undefined ? table.public !== true : table.corrections === true,
    };
  }

  // Two players called the same would be told apart by nothing on the board.
  function freeName(state, wanted, exceptSeat, fallback) {
    const base = cleanText(wanted, 28) || fallback;
    const taken = new Set(state.seats.filter(item => item.seat !== exceptSeat).map(item => item.name.toLowerCase()));
    for (let n = 1; ; n++) {
      const name = n === 1 ? base : `${base} ${n}`;
      if (!taken.has(name.toLowerCase())) return name;
    }
  }

  function meta() {
    return {
      id: 'commander-live',
      name: 'Commander Live',
      minPlayers: MIN_HUMAN_SEATS,
      maxPlayers: MAX_HUMAN_SEATS,
      totalSeats: MAX_HUMAN_SEATS,
      protocolVersion: PROTOCOL_VERSION,
    };
  }

  function seatRecord(seat) {
    return {
      seat,
      kind: 'human',
      role: seat === 0 ? 'host' : 'guest',
      playerId: null,
      name: HUMAN_NAMES[seat],
      connected: false,
      ready: false,
      deckId: null,
      // An imported deck exists only in the browser that saved it. The seat
      // carries its list so the host can build that deck locally; the room
      // stays JSON-only and no card definitions cross the network.
      deckRecord: null,
      commanderNames: [],
      aiStyle: null,
    };
  }

  // A real 100-card list is 5-8 KB; this leaves room for long names without
  // letting a seat push junk into the shared room state.
  const MAX_DECK_RECORD_BYTES = 16_000;

  function cleanDeckRecord(value) {
    const validText = (text, max) => typeof text === 'string' && text.length > 0 &&
      text.length <= max && text === text.trim() && !/[\u0000-\u001f\u007f]/.test(text);
    const nameKey = name => name.normalize('NFKC').replace(/[\u2018\u2019\u02bc]/g, "'")
      .replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
    if (!isObject(value) || value.schema !== 'commander-deck/v1' ||
        !validText(value.id, 85) || !/^deck-[a-z0-9-]{8,80}$/.test(value.id) ||
        !validText(value.name, 80) || !Array.isArray(value.commanders) ||
        value.commanders.length < 1 || value.commanders.length > 2 ||
        !value.commanders.every(name => validText(name, 160)) ||
        new Set(value.commanders.map(nameKey)).size !== value.commanders.length ||
        !Array.isArray(value.cards) || value.cards.length < 1 || value.cards.length > 100) return null;
    const seen = new Set();
    const cards = [];
    let total = 0;
    for (const row of value.cards) {
      if (!isObject(row) || !validText(row.name, 160) || !Number.isSafeInteger(row.n) ||
          row.n < 1 || row.n > 100 || !['Commander', 'Main'].includes(row.section)) return null;
      const key = nameKey(row.name);
      if (seen.has(key)) return null;
      seen.add(key);
      total += row.n;
      cards.push({ name: row.name, n: row.n, section: row.section });
    }
    if (total !== 100 || value.commanders.some(name =>
      !cards.some(row => row.name === name && row.n === 1 && row.section === 'Commander')) ||
      cards.some(row => row.section === 'Commander' && !value.commanders.includes(row.name))) return null;
    const record = { schema: value.schema, id: value.id, name: value.name, commanders: value.commanders.slice(), cards };
    if (value.auxiliaryV87 !== undefined) {
      const aux = value.auxiliaryV87;
      const json = (x, depth = 0) => depth <= 5 && (x === null || typeof x === 'boolean' || Number.isSafeInteger(x) || validText(x, 160) || Array.isArray(x) && x.length <= 500 && x.every(v => json(v, depth + 1)) || isObject(x) && Object.keys(x).length <= 150 && Object.entries(x).every(([k, v]) => validText(k, 160) && !['__proto__', 'constructor', 'prototype'].includes(k) && json(v, depth + 1)));
      if (!isObject(aux) || !json(aux)) return null;
      for (const key of ['attractions', 'stickers', 'outsideGame']) if (aux[key] !== undefined && (!Array.isArray(aux[key]) || !aux[key].every(x => validText(x, 160)))) return null;
      if (aux.companion !== undefined && aux.companion !== null && !validText(aux.companion, 160)) return null;
      if (aux.colors !== undefined && (!isObject(aux.colors) || Object.values(aux.colors).some(colors => !Array.isArray(colors) || colors.length > 5 || colors.some(c => !['W', 'U', 'B', 'R', 'G'].includes(c))))) return null;
      if (aux.draft !== undefined && !isObject(aux.draft)) return null;
      record.auxiliaryV87 = JSON.parse(JSON.stringify(aux));
    }
    try {
      const bytes = encodeURIComponent(JSON.stringify(record)).replace(/%[A-F\d]{2}|./g, 'x').length;
      return bytes <= MAX_DECK_RECORD_BYTES ? record : null;
    } catch { return null; }
  }
  function setup(playerIds = [], options = {}) {
    const playerCount = cleanPlayerCount(options.playerCount);
    const ids = Array.isArray(playerIds) ? playerIds.filter(Boolean).slice(0, playerCount) : [];
    const seats = Array.from({ length: playerCount }, (_, seat) => seatRecord(seat));
    ids.forEach((playerId, index) => {
      seats[index].playerId = String(playerId);
      seats[index].connected = true;
      seats[index].name = cleanText((options.playerNames || [])[index] || HUMAN_NAMES[index], 32);
    });
    const views = Object.fromEntries(seats.map(seat => [seat.seat, null]));
    return {
      protocolVersion: PROTOCOL_VERSION,
      phase: 'lobby',
      revision: 0,
      seats,
      settings: {
        playerCount,
        seed: null,
        diplomacyEnabled: false,
        sumPartnerDamage: !!options.sumPartnerDamage,
        ...(options.table ? { authority: 'server', ...cleanTable(options.table) } : {}),
      },
      views,
      pendingDecision: null,
      lastDecision: null,
      pendingPreview: null,
      lastPreview: null,
      pendingManualAction: null,
      lastManualAction: null,
      pause: null,
      winnerSeat: null,
      lastEvent: { type: 'created', revision: 0 },
    };
  }

  function seatFor(state, playerId) {
    return state && Array.isArray(state.seats)
      ? state.seats.find(seat => seat.playerId === String(playerId)) || null
      : null;
  }

  function uniqueDecksReady(state) {
    const ids = state.seats.map(seat => seat.deckId).filter(Boolean);
    return ids.length === state.seats.length && new Set(ids).size === state.seats.length;
  }

  function validateLegalResponse(legal, response) {
    if (!legal || !legal.kind) return { ok: false, error: 'Missing legal response contract.' };
    if (legal.cancelable && response && response.kind === 'cancel') return { ok: true };
    const allowed = new Set((legal.tokens || []).map(String));
    const min = Number.isInteger(legal.min) ? legal.min : 0;
    const max = Number.isInteger(legal.max) ? legal.max : Math.max(min, allowed.size);
    if (legal.kind === 'ack') return response === null || response === true || response === 'ok'
      ? { ok: true } : { ok: false, error: 'Expected acknowledgement.' };
    if (legal.kind === 'boolean') return typeof response === 'boolean'
      ? { ok: true } : { ok: false, error: 'Expected true or false.' };
    if (legal.kind === 'number') {
      if (!Number.isFinite(response)) return { ok: false, error: 'Expected a number.' };
      if (Array.isArray(legal.values) && !legal.values.includes(response)) return { ok: false, error: 'Number is not legal.' };
      if (Number.isFinite(legal.min) && response < legal.min) return { ok: false, error: 'Number is below minimum.' };
      if (Number.isFinite(legal.max) && response > legal.max) return { ok: false, error: 'Number is above maximum.' };
      return { ok: true };
    }
    if (legal.kind === 'token') {
      if (isObject(response)) return allowed.has(response.action) && legal.directTargets?.[response.action]?.includes(response.quickTarget)
        ? { ok: true } : { ok: false, error: 'That action-target pair is not legal.' };
      return allowed.has(String(response)) ? { ok: true } : { ok: false, error: 'Choice is not legal.' };
    }
    if (legal.kind === 'tokens') {
      if (!Array.isArray(response) || response.length < min || response.length > max)
        return { ok: false, error: `Choose between ${min} and ${max}.` };
      if (response.some(token => !allowed.has(String(token)))) return { ok: false, error: 'One or more choices are not legal.' };
      if (!legal.repeats && new Set(response.map(String)).size !== response.length)
        return { ok: false, error: 'Duplicate choices are not legal.' };
      return { ok: true };
    }
    if (legal.kind === 'assignments') {
      if (!Array.isArray(response) || response.length < min || response.length > max)
        return { ok: false, error: `Submit between ${min} and ${max} assignments.` };
      const left = new Set((legal.left || []).map(String));
      const right = new Set((legal.right || []).map(String));
      const pairs = Array.isArray(legal.pairs) ? new Set(legal.pairs.map(String)) : null;
      const usedLeft = new Set();
      const counts = new Map(), usedPairs = new Set();
      for (const item of response) {
        if (!isObject(item) || !left.has(String(item.left)) || !right.has(String(item.right)))
          return { ok: false, error: 'Assignment contains an illegal reference.' };
        if (pairs && !pairs.has(`${item.left}|${item.right}`))
          return { ok: false, error: 'That card cannot be assigned to that target.' };
        const pair = `${item.left}|${item.right}`;
        const count = (counts.get(String(item.left)) || 0) + 1;
        if (usedPairs.has(pair) || count > (legal.capacity?.[item.left] ?? 1)) return { ok: false, error: 'This assignment exceeds the card capacity.' };
        usedPairs.add(pair); counts.set(String(item.left), count);
        usedLeft.add(String(item.left));
      }
      for (const token of legal.required || []) if (!usedLeft.has(String(token)))
        return { ok: false, error: 'A required assignment is missing.' };
      return { ok: true };
    }
    if (legal.kind === 'scry') {
      if (!isObject(response) || !Array.isArray(response.top) || !Array.isArray(response.bottom))
        return { ok: false, error: 'Expected top and bottom card lists.' };
      const all = response.top.concat(response.bottom).map(String);
      if (all.length !== allowed.size || new Set(all).size !== all.length || all.some(token => !allowed.has(token)))
        return { ok: false, error: 'Every scry card must appear exactly once.' };
      return { ok: true };
    }
    if (legal.kind === 'mana') {
      if (isObject(response) && response.auto === true) return { ok: true };
      const cards = isObject(response) ? response.cards : null;
      if (!Array.isArray(cards) || cards.some(token => !allowed.has(String(token))) || new Set(cards.map(String)).size !== cards.length)
        return { ok: false, error: 'Mana selection is not legal.' };
      return { ok: true };
    }
    return { ok: false, error: 'Unknown legal response kind.' };
  }

  function validateAction(state, action, playerId) {
    if (!state || state.protocolVersion !== PROTOCOL_VERSION) return { ok: false, error: 'Unsupported room state.' };
    if (!isObject(action) || !cleanText(action.type, 40)) return { ok: false, error: 'Invalid action.' };
    const type = action.type;
    const seat = seatFor(state, playerId);
    if (isEngine(state, playerId)) return validateEngineAction(state, action);
    if (type === 'takeSeat') {
      if (seat) return { ok: false, error: 'You already have a seat at this table.' };
      if (!serverRun(state) || state.phase !== 'running' || !state.settings.dropIn)
        return { ok: false, error: 'This table is not taking new players.' };
      if (!Number.isInteger(action.seat)) return { ok: false, error: 'This game has already started. Open the list of tables to take over a bot.' };
      const target = state.seats[action.seat];
      if (!target || target.kind !== 'bot') return { ok: false, error: 'That seat is taken. Choose another one.' };
      if (state.table?.seats?.find(item => item.seat === target.seat)?.lost) return { ok: false, error: 'That player is out of the game.' };
      return { ok: true };
    }
    if (type === 'join') {
      if (state.phase !== 'lobby') return { ok: false, error: 'The game already started.' };
      if (seat) return { ok: true };
      if (!state.seats.some(item => item.kind === 'human' && !item.playerId))
        return { ok: false, error: `This ${state.seats.length}-player room is full.` };
      return { ok: true };
    }
    if (type === 'reconnect') {
      if (!seat || seat.kind !== 'human') return { ok: false, error: 'Seat not found.' };
      return { ok: true };
    }
    if (!seat) return { ok: false, error: 'Join the room first.' };
    const isHost = seat.seat === hostSeat(state);
    if (type === 'leaveSeat') {
      if (!serverRun(state) || state.phase === 'finished') return { ok: false, error: 'This seat cannot be given up.' };
      return { ok: true };
    }
    if (type === 'resumeSeat') {
      if (!serverRun(state) || !seat.botHeld) return { ok: false, error: 'You already play this seat.' };
      return { ok: true };
    }
    if (type === 'resizeRoom') {
      if (state.phase !== 'lobby' || !isHost) return { ok: false, error: 'Only the host changes seats in the lobby.' };
      if (!Number.isInteger(action.playerCount) || action.playerCount < 2 || action.playerCount > 4)
        return { ok: false, error: 'Choose two to four total seats.' };
      if (state.seats.slice(action.playerCount).some(item => item.playerId))
        return { ok: false, error: 'An occupied human seat cannot be removed.' };
      return { ok: true };
    }
    if (type === 'configureSeat') {
      const target = state.seats[action.seat];
      if (state.phase !== 'lobby' || !isHost || !Number.isInteger(action.seat) || !target || target.seat === 0 && !serverRun(state) || target.playerId)
        return { ok: false, error: 'Only the host changes unoccupied seats in the lobby.' };
      if (!['human', 'bot'].includes(action.kind)) return { ok: false, error: 'Choose a human or a bot.' };
      return { ok: true };
    }
    if (type === 'configure') {
      const target = action.seat === undefined ? seat : state.seats[action.seat];
      if (state.phase !== 'lobby' || !target || !(target.seat === seat.seat || (isHost && target.kind === 'bot'))) return { ok: false, error: 'Seat cannot be configured now.' };
      if (!cleanText(action.deckId, 120)) return { ok: false, error: 'Choose a deck.' };
      if (action.deckRecord !== undefined && action.deckRecord !== null) {
        const record = cleanDeckRecord(action.deckRecord);
        if (!record) return { ok: false, error: 'That imported decklist could not be read.' };
        if (record.name !== cleanText(action.deckId, 120)) return { ok: false, error: 'The decklist does not match the chosen deck.' };
      }
      if (action.commanderNames !== undefined && (!Array.isArray(action.commanderNames) || action.commanderNames.length > 2))
        return { ok: false, error: 'Choose one commander or a legal partner pair.' };
      return { ok: true };
    }
    if (type === 'configureSettings') {
      if (state.phase !== 'lobby' || !isHost) return { ok: false, error: 'Only the host configures room rules.' };
      if (action.table !== undefined && (!serverRun(state) || !isObject(action.table))) return { ok: false, error: 'This room has no table rules.' };
      if (typeof action.sumPartnerDamage !== 'boolean') return { ok: false, error: 'Invalid Commander damage setting.' };
      return { ok: true };
    }
    if (type === 'start') {
      if (state.phase !== 'lobby' || !isHost) return { ok: false, error: 'Only the host starts the game.' };
      if (!state.seats.every(item => (item.kind === 'bot' || item.playerId) && item.connected && item.ready))
        return { ok: false, error: `All ${state.seats.length} seats must be ready; human players must be connected.` };
      if (!uniqueDecksReady(state)) return { ok: false, error: 'Every seat needs a different deck.' };
      if (!Number.isSafeInteger(action.seed) || action.seed < 0) return { ok: false, error: 'Invalid deterministic seed.' };
      return { ok: true };
    }
    if (type === 'presence') {
      if (typeof action.connected !== 'boolean') return { ok: false, error: 'Invalid presence value.' };
      return { ok: true };
    }
    if (type === 'sync') {
      if (serverRun(state) || seat.seat !== 0 || !['running', 'paused'].includes(state.phase)) return { ok: false, error: 'Only the host can synchronize the game.' };
      if (!isObject(action.views) || byteSize(action.views) > MAX_SYNC_BYTES) return { ok: false, error: 'Invalid or oversized game views.' };
      if (!state.seats.filter(item => item.kind === 'human').every(item => String(item.seat) in action.views)) return { ok: false, error: 'Every human view is required.' };
      return { ok: true };
    }
    if (type === 'decisionRequest') {
      if (serverRun(state) || seat.seat !== 0 || state.phase !== 'running') return { ok: false, error: 'Only the active host can request a decision.' };
      return validateDecisionRequest(state, action);
    }
    if (type === 'decisionResponse') {
      if (state.phase !== 'running') return { ok: false, error: 'The table is paused.' };
      if (action.manaMode !== undefined && !['auto', 'manual'].includes(action.manaMode)) return { ok: false, error: 'Invalid mana preference.' };
      if (!state.pendingDecision || seat.seat !== state.pendingDecision.seat) return { ok: false, error: 'No decision is waiting for this seat.' };
      if (String(action.decisionId) !== state.pendingDecision.id) return { ok: false, error: 'Stale decision response.' };
      return validateLegalResponse(state.pendingDecision.legal, action.response);
    }
    if (type === 'decisionAck') {
      if (serverRun(state) || seat.seat !== 0 || !state.lastDecision || String(action.decisionId) !== state.lastDecision.id)
        return { ok: false, error: 'No matching decision to acknowledge.' };
      return { ok: true };
    }
    if (type === 'decisionPreview') {
      const decision = state.pendingDecision;
      if (state.phase !== 'running' || !decision || decision.seat !== seat.seat || decision.id !== action.decisionId)
        return { ok: false, error: 'That decision is no longer active.' };
      if (!['chooseManaSources', 'blockers'].includes(decision.type) || !cleanText(action.previewId, 100) || byteSize(action.response) > 20_000)
        return { ok: false, error: 'Invalid decision preview.' };
      return validateLegalResponse(decision.legal, action.response);
    }
    if (type === 'previewAck') {
      if (serverRun(state) || seat.seat !== 0 || !state.pendingPreview || state.pendingPreview.id !== action.previewId)
        return { ok: false, error: 'Stale decision preview.' };
      return isObject(action.result) && byteSize(action.result) < 100_000 ? { ok: true } : { ok: false, error: 'Invalid preview result.' };
    }
    if (type === 'manualAction') {
      if (serverRun(state) && !state.settings.corrections) return { ok: false, error: 'This table does not allow manual corrections.' };
      if (state.phase !== 'running' || state.pendingManualAction) return { ok: false, error: 'A Last Resort correction is already pending.' };
      if (!isObject(action.action) || byteSize(action.action) > 4_000) return { ok: false, error: 'Invalid Last Resort correction.' };
      const manual = action.action;
      const manualType = cleanText(manual.type, 40);
      const allowed = new Set(['setPause', 'setLife', 'setMana', 'setTapped', 'setDamage', 'setCounter', 'setController', 'reorder', 'moveCard', 'createToken', 'addPermanent']);
      if (!allowed.has(manualType)) return { ok: false, error: 'Unsupported Last Resort correction.' };
      if (manualType === 'setPause' && typeof manual.value !== 'boolean') return { ok: false, error: 'Invalid Last Resort pause.' };
      const integerFields = ['playerSeat', 'direction', 'count'];
      for (const field of integerFields) if (manual[field] !== undefined && !Number.isInteger(manual[field]))
        return { ok: false, error: `Invalid Last Resort ${field}.` };
      if (manualType === 'setTapped' && typeof manual.value !== 'boolean') return { ok: false, error: 'Invalid tap state.' };
      if (manual.value !== undefined && !['setPause', 'setTapped'].includes(manualType) && !Number.isInteger(manual.value))
        return { ok: false, error: 'Invalid Last Resort value.' };
      if (manual.playerSeat !== undefined && (manual.playerSeat < 0 || manual.playerSeat > 3)) return { ok: false, error: 'Invalid player seat.' };
      if (manual.cardToken !== undefined && !/^c:-?\d+$/.test(String(manual.cardToken))) return { ok: false, error: 'Invalid public card reference.' };
      return { ok: true };
    }
    if (type === 'manualAck') {
      if (serverRun(state) || seat.seat !== 0 || !state.pendingManualAction || String(action.manualId) !== state.pendingManualAction.id)
        return { ok: false, error: 'No matching Last Resort correction to acknowledge.' };
      return { ok: true };
    }
    if (type === 'resume') {
      if (serverRun(state) || seat.seat !== 0 || state.phase !== 'paused' || !state.seats.every(item => item.connected))
        return { ok: false, error: 'Every player must reconnect before the host resumes.' };
      return { ok: true };
    }
    if (type === 'finish') {
      if (serverRun(state) || seat.seat !== 0 || !['running', 'paused'].includes(state.phase)) return { ok: false, error: 'Only the host can finish the game.' };
      if (action.winnerSeat !== null && !state.seats.some(item => item.seat === action.winnerSeat)) return { ok: false, error: 'Invalid winner.' };
      return { ok: true };
    }
    return { ok: false, error: `Unsupported action: ${cleanText(type, 40)}` };
  }

  function validateDecisionRequest(state, action) {
    if (state.pendingDecision || !isObject(action.decision) || cleanText(action.decision.id, 100) === '')
      return { ok: false, error: 'Invalid or overlapping decision.' };
    const target = state.seats[action.decision.seat];
    if (!target || target.kind !== 'human' || !serverRun(state) && target.seat === 0 || !target.connected || target.botHeld || !isObject(action.decision.legal))
      return { ok: false, error: 'Decision must target a connected remote human seat.' };
    if (byteSize(action.decision) > 500_000) return { ok: false, error: 'Decision payload is too large.' };
    return { ok: true };
  }

  // What the engine on the room server may do. It plays no seat, so it has
  // its own list; everything a browser host does arrives here too.
  function validateEngineAction(state, action) {
    const running = state.phase === 'running';
    const target = Number.isInteger(action.seat) ? state.seats[action.seat] : null;
    switch (action.type) {
      case 'sync':
        if (!running) return { ok: false, error: 'The game is not running.' };
        if (!isObject(action.views) || byteSize(action.views) > MAX_SYNC_BYTES) return { ok: false, error: 'Invalid or oversized game views.' };
        if (!state.seats.filter(item => item.kind === 'human').every(item => String(item.seat) in action.views)) return { ok: false, error: 'Every human view is required.' };
        return { ok: true };
      case 'decisionRequest':
        return running ? validateDecisionRequest(state, action) : { ok: false, error: 'The game is not running.' };
      case 'decisionCancel':
        return [state.pendingDecision?.id, state.lastDecision?.id].includes(String(action.decisionId))
          ? { ok: true } : { ok: false, error: 'No matching decision to cancel.' };
      case 'decisionAck':
        return state.lastDecision && String(action.decisionId) === state.lastDecision.id
          ? { ok: true } : { ok: false, error: 'No matching decision to acknowledge.' };
      case 'previewAck':
        if (!state.pendingPreview || state.pendingPreview.id !== action.previewId) return { ok: false, error: 'Stale decision preview.' };
        return isObject(action.result) && byteSize(action.result) < 100_000 ? { ok: true } : { ok: false, error: 'Invalid preview result.' };
      case 'manualAck':
        return state.pendingManualAction && String(action.manualId) === state.pendingManualAction.id
          ? { ok: true } : { ok: false, error: 'No matching Last Resort correction to acknowledge.' };
      // The game starts again from its last saved turn after a restart: a
      // question from the lost process has no one left to receive its answer.
      case 'engineReset':
        return running ? { ok: true } : { ok: false, error: 'The game is not running.' };
      case 'seatToBot':
        if (!target || target.kind !== 'human' || !target.playerId || target.botHeld) return { ok: false, error: 'No player to replace in that seat.' };
        return running || state.phase === 'lobby' ? { ok: true } : { ok: false, error: 'The game is over.' };
      case 'abortStart':
        return running ? { ok: true } : { ok: false, error: 'The game is not running.' };
      case 'finish':
        if (!running) return { ok: false, error: 'The game is not running.' };
        return action.winnerSeat === null || state.seats.some(item => item.seat === action.winnerSeat)
          ? { ok: true } : { ok: false, error: 'Invalid winner.' };
      default: return { ok: false, error: `Unsupported action: ${cleanText(action.type, 40)}` };
    }
  }

  function clearDecisions(next) {
    next.pendingDecision = null; next.lastDecision = null; next.pendingPreview = null; next.lastPreview = null;
  }

  // Seat -> computer player. In the lobby the seat simply opens again.
  function vacateSeat(next, index, keepOwner) {
    const seat = next.seats[index];
    if (next.phase === 'lobby') { next.seats[index] = seatRecord(index); return; }
    if (next.pendingDecision?.seat === index) clearDecisions(next);
    if (next.pendingManualAction?.seat === index) next.pendingManualAction = null;
    if (keepOwner) { seat.botHeld = true; return; }
    Object.assign(seat, { kind: 'bot', role: 'bot', playerId: null, connected: true, botHeld: false, connectionId: null,
      name: freeName(next, `Bot ${index + 1}`, index, `Bot ${index + 1}`), aiStyle: seat.aiStyle || 'balanced' });
    next.views[index] = null;
  }

  function applyAction(state, action, playerId) {
    const verdict = validateAction(state, action, playerId);
    if (!verdict.ok) throw new Error(verdict.error);
    const next = clone(state);
    const type = action.type;
    let seat = seatFor(next, playerId);
    if (type === 'join') {
      if (!seat) {
        seat = next.seats.find(item => item.kind === 'human' && !item.playerId);
        seat.playerId = String(playerId);
        seat.connected = true;
        seat.name = serverRun(next) ? freeName(next, action.name, seat.seat, `Player ${seat.seat + 1}`)
          : cleanText(action.name || HUMAN_NAMES[seat.seat], 32);
      }
    } else if (type === 'takeSeat') {
      seat = next.seats[action.seat];
      Object.assign(seat, { kind: 'human', role: 'guest', playerId: String(playerId), connected: true, ready: true, botHeld: false,
        name: freeName(next, action.name, seat.seat, `Player ${seat.seat + 1}`) });
      next.views[seat.seat] = null;
    } else if (type === 'leaveSeat') {
      vacateSeat(next, seat.seat, false);
    } else if (type === 'seatToBot') {
      vacateSeat(next, action.seat, true);
    } else if (type === 'resumeSeat') {
      seat.botHeld = false;
    } else if (type === 'decisionCancel' || type === 'engineReset') {
      clearDecisions(next);
      if (type === 'engineReset') next.pendingManualAction = null;
    } else if (type === 'abortStart') {
      next.phase = 'lobby';
      next.notice = cleanText(action.message, 300) || 'The game could not start.';
      const blocked = Number.isInteger(action.seat) ? next.seats[action.seat] : null;
      if (blocked) blocked.ready = false;
      clearDecisions(next);
      next.table = null;
      next.views = Object.fromEntries(next.seats.filter(item => item.kind === 'human').map(item => [item.seat, null]));
    } else if (type === 'reconnect') {
      seat.connected = true;
      if (seat.botHeld) seat.botHeld = false;
    } else if (type === 'resizeRoom') {
      next.seats = Array.from({ length: action.playerCount }, (_, index) => next.seats[index] || seatRecord(index));
      next.settings.playerCount = action.playerCount;
      next.views = Object.fromEntries(next.seats.filter(item => item.kind === 'human').map(item => [item.seat, null]));
    } else if (type === 'configureSeat') {
      const target = seatRecord(action.seat);
      if (action.kind === 'bot') Object.assign(target, { kind: 'bot', role: 'bot', name: `Bot ${action.seat + 1}`, connected: true, aiStyle: 'balanced' });
      next.seats[action.seat] = target;
    } else if (type === 'configure') {
      const target = action.seat === undefined ? seat : next.seats[action.seat];
      target.deckId = cleanText(action.deckId, 120);
      target.deckRecord = cleanDeckRecord(action.deckRecord);
      target.commanderNames = (action.commanderNames || []).map(name => cleanText(name, 160)).filter(Boolean).slice(0, 2);
      target.name = serverRun(next) ? freeName(next, action.name || target.name, target.seat, target.name) : cleanText(action.name || target.name, 32);
      target.ready = action.ready !== false;
    } else if (type === 'configureSettings') {
      next.settings.sumPartnerDamage = action.sumPartnerDamage;
      // Public or private is decided when the table opens and stays that way.
      if (action.table) Object.assign(next.settings, cleanTable({ ...next.settings, ...action.table, public: next.settings.public }));
    } else if (type === 'start') {
      next.phase = 'running';
      next.settings.seed = action.seed;
      next.pause = null;
      if (next.notice) next.notice = null;
    } else if (type === 'presence') {
      seat.connected = action.connected;
      // The server keeps a table going; its engine lets a bot cover the seat.
      if (!action.connected && !serverRun(next) && ['running', 'paused'].includes(next.phase)) {
        next.phase = 'paused';
        next.pause = { reason: 'player-disconnected', seat: seat.seat };
      }
    } else if (type === 'sync') {
      next.views = Object.fromEntries(next.seats.filter(item => item.kind === 'human').map(item => [item.seat, clone(action.views[item.seat] ?? action.views[String(item.seat)])]));
      if (action.table) next.table = clone(action.table);
    } else if (type === 'decisionRequest') {
      next.pendingDecision = clone(action.decision);
      next.lastDecision = null;
      next.pendingPreview = null; next.lastPreview = null;
    } else if (type === 'decisionResponse') {
      next.lastDecision = { id: next.pendingDecision.id, response: clone(action.response), seat: seat.seat, manaMode: action.manaMode || 'auto' };
      next.pendingPreview = null; next.lastPreview = null;
      next.pendingDecision = null;
    } else if (type === 'decisionAck') {
      next.lastDecision = null;
    } else if (type === 'decisionPreview') {
      next.pendingPreview = { id: action.previewId, decisionId: action.decisionId, seat: seat.seat, response: clone(action.response) };
      next.lastPreview = null;
    } else if (type === 'previewAck') {
      next.lastPreview = { ...next.pendingPreview, result: clone(action.result) };
      next.pendingPreview = null;
    } else if (type === 'manualAction') {
      next.pendingManualAction = {
        id: `last-resort:${next.revision + 1}:${seat.seat}`,
        seat: seat.seat,
        action: clone(action.action),
      };
      next.lastManualAction = null;
    } else if (type === 'manualAck') {
      next.lastManualAction = {
        id: next.pendingManualAction.id,
        seat: next.pendingManualAction.seat,
        ok: action.ok !== false,
        message: cleanText(action.message || '', 300),
      };
      next.pendingManualAction = null;
    } else if (type === 'resume') {
      next.phase = 'running';
      next.pause = null;
    } else if (type === 'finish') {
      next.phase = 'finished';
      next.winnerSeat = action.winnerSeat ?? null;
      if (action.message) next.notice = cleanText(action.message, 300);
      next.pendingDecision = null;
      next.pendingManualAction = null;
      next.pause = null;
    }
    next.revision += 1;
    next.lastEvent = { type, seat: seat ? seat.seat : null, revision: next.revision };
    return next;
  }

  function isGameOver(state) {
    return !!state && state.phase === 'finished';
  }

  function viewFor(state, playerId) {
    const seat = seatFor(state, playerId);
    const seatIndex = seat ? seat.seat : null;
    const runs = serverRun(state) ? isEngine(state, playerId) : seatIndex === 0;
    return {
      protocolVersion: state.protocolVersion,
      phase: state.phase,
      revision: state.revision,
      you: seatIndex,
      ...(serverRun(state) ? { host: hostSeat(state), notice: state.notice || null, table: clone(state.table) || null } : {}),
      seats: state.seats.map(item => ({
        seat: item.seat, kind: item.kind, role: item.role, name: item.name,
        occupied: !!item.playerId, connected: item.connected, ready: item.ready, deckId: item.deckId,
        // Everyone sees that a seat brought an imported deck; only the host,
        // who has to build it, and its own player receive the list itself.
        deckImported: !!item.deckRecord,
        deckRecord: runs || item.seat === seatIndex ? clone(item.deckRecord) : null,
        commanderNames: item.commanderNames, aiStyle: item.aiStyle,
        ...(item.botHeld ? { botHeld: true } : {}),
      })),
      settings: { ...clone(state.settings), seed: runs ? state.settings.seed : null },
      gameView: seatIndex !== null ? clone(state.views[seatIndex]) : null,
      pendingDecision: state.pendingDecision && state.pendingDecision.seat === seatIndex ? clone(state.pendingDecision) : null,
      pendingPreview: runs ? clone(state.pendingPreview) : null,
      lastPreview: state.lastPreview && state.lastPreview.seat === seatIndex ? clone(state.lastPreview) : null,
      lastDecision: runs ? clone(state.lastDecision) : null,
      pendingManualAction: runs ? clone(state.pendingManualAction) : null,
      lastManualAction: state.lastManualAction && state.lastManualAction.seat === seatIndex ? clone(state.lastManualAction) : null,
      pause: clone(state.pause),
      winnerSeat: state.winnerSeat,
      lastEvent: clone(state.lastEvent),
    };
  }

  function cardToken(card) { return card && Number.isInteger(card.iid) ? `c:${card.iid}` : null; }
  function playerToken(player) { return player && Number.isInteger(player.idx) ? `p:${player.idx}` : null; }
  function refToken(value, game) {
    if (!value) return null;
    if (value instanceof MTG.Player || (Number.isInteger(value.idx) && Array.isArray(value.hand))) return playerToken(value);
    if (Number.isInteger(value.iid)) return cardToken(value);
    const stackIndex = game && Array.isArray(game.stack) ? game.stack.indexOf(value) : -1;
    return stackIndex >= 0 ? (MTG.onlineStackToken ? MTG.onlineStackToken(value) : `s:${stackIndex}`) : null;
  }

  function publicCard(card, viewer) {
    if (!card) return null;
    if (MTG.onlineCardPresentation) return MTG.onlineCardPresentation(card, viewer);
    const owner = card.owner || card.ctrl;
    const meta = card.meta || {};
    // Owning an exiled card does not grant permission to inspect it (CR 406.3).
    // A face-down permanent's controller can look, and explicit permissions
    // cover cards stolen by Klaw, Extract Power, foretell and hideaway.
    const mayLookFaceDown = card.ctrl === viewer && !!meta.faceDownDef ||
      meta.revealedTo === 'all' || Array.isArray(meta.revealedTo) && meta.revealedTo.includes(viewer.idx);
    const hidden = card.zone === 'library' || (card.zone === 'hand' && owner !== viewer) ||
      (card.faceDown && !mayLookFaceDown);
    const publicPermanent = card.zone === 'battlefield' && (!hidden || !!meta.faceDownDef);
    const shownDef = !hidden && card.faceDown && meta.faceDownDef || card.def;
    return {
      token: cardToken(card),
      name: hidden ? 'Hidden card' : shownDef.name,
      zone: card.zone,
      ownerSeat: owner ? owner.onlineSeat ?? owner.idx : null,
      controllerSeat: card.ctrl ? card.ctrl.onlineSeat ?? card.ctrl.idx : null,
      hidden,
      tapped: card.zone === 'battlefield' ? !!card.tapped : undefined,
      faceDown: !!card.faceDown,
      mutateComponents: MTG.Mutate?.present(card,viewer),
      power: publicPermanent ? card.power : undefined,
      toughness: publicPermanent ? card.toughness : undefined,
      counters: (publicPermanent || !hidden) && card.counters ? clone(card.counters) : undefined,
      commander: publicPermanent || !hidden ? !!card.commander : undefined,
      cost: (publicPermanent || !hidden) && card.def ? card.def.cost || '' : undefined,
      types: (publicPermanent || !hidden) && card.def ? (card.def.types || []).slice() : undefined,
    };
  }

  function gameViewFor(game, viewer) {
    if (MTG.onlineArenaView) return MTG.onlineArenaView(game, viewer);
    const players = (game.players || []).map(player => ({
      seat: player.onlineSeat ?? player.idx,
      name: player.name,
      deckId: player.deckName || player.deck && player.deck.name || null,
      isAI: !!player.isAI,
      connected: player.onlineConnected !== false,
      life: player.life,
      poison: player.poison || 0,
      lost: !!player.lost,
      handCount: player.hand.length,
      libraryCount: player.library.length,
      manaPool: clone(player.pool || {}),
      hand: player === viewer ? player.hand.map(card => publicCard(card, viewer)) : undefined,
      graveyard: player.graveyard.map(card => publicCard(card, viewer)),
      exile: player.exile.map(card => publicCard(card, viewer)),
      command: player.command.map(card => publicCard(card, viewer)),
    }));
    return {
      turn: game.turnNo,
      phase: game.phase,
      step: game.step,
      lastResortPaused: !!game.lastResortPaused,
      activeSeat: game.turnPlayer ? game.turnPlayer.onlineSeat ?? game.turnPlayer.idx : null,
      prioritySeat: game.priorityState && game.priorityState.holder
        ? game.priorityState.holder.onlineSeat ?? game.priorityState.holder.idx : null,
      gameOver: !!game.gameOver,
      winnerSeat: game.winner ? game.winner.onlineSeat ?? game.winner.idx : null,
      players,
      battlefield: (game.battlefield || []).filter(card => card.zone === 'battlefield').map(card => publicCard(card, viewer)),
      stack: (game.stack || []).map((item, index) => ({
        token: `s:${index}`,
        name: item.name,
        kind: item.kind,
        controllerSeat: item.ctrl ? item.ctrl.onlineSeat ?? item.ctrl.idx : null,
        targets: (item.targets || item.ctx && item.ctx.targets || []).flat(Infinity).map(target => refToken(target, game)).filter(Boolean),
      })),
    };
  }

  function descriptorRef(value, game, viewer) {
    const token = refToken(value, game);
    if (!token) return null;
    if (token.startsWith('p:')) return { token, kind: 'player', name: value.name, life: value.life, seat: value.onlineSeat ?? value.idx };
    if (token.startsWith('c:')) return Object.assign({ kind: 'card' }, publicCard(value, viewer));
    return { token, kind: 'stack', name: value.name || 'Stack object' };
  }

  function altLabel(entry) {
    const alternate = entry.alt && (entry.alt.label || entry.alt.name);
    if (alternate) return alternate;
    return entry.from && entry.from !== 'hand' ? entry.from : '';
  }

  function decisionDescriptor(game, q, player, id) {
    const type = q.type;
    const descriptor = { id: String(id), seat: player.onlineSeat ?? player.idx, type, prompt: cleanText(q.prompt || '', 500) };
    let legal = { kind: 'ack' };
    if (['threatAlert', 'cardReveal', 'combatReview', 'effectReview', 'manualResolve', 'diplomacyReview'].includes(type)) {
      descriptor.cards = (q.cards || q.attackers || []).map(card => descriptorRef(card, game, player)).filter(Boolean);
    } else if (type === 'mulligan') {
      descriptor.hand = player.hand.map(card => publicCard(card, player));
      descriptor.free = !!q.free;
      descriptor.mulls = q.mulls || 0;
      legal = { kind: 'boolean' };
    } else if (type === 'chooseOption') {
      const cardNames = MTG.packOnlineCardNames?.(q);
      if (cardNames) {
        descriptor.cardNames = cardNames;
        legal = { kind: 'number', min: 0, max: q.options.length - 1 };
      } else {
        descriptor.options = (q.options || []).map(option => ({ token: String(option.key), label: cleanText(option.label, 300) }));
        legal = { kind: 'token', tokens: descriptor.options.map(option => option.token) };
      }
    } else if (type === 'chooseMulti') {
      descriptor.options = (q.options || []).map(option => ({ token: String(option.key), label: cleanText(option.label, 300) }));
      legal = { kind: 'tokens', tokens: descriptor.options.map(option => option.token), min: q.min ?? 1, max: q.max ?? descriptor.options.length, repeats: !!q.repeats };
    } else if (type === 'chooseX') {
      descriptor.min = q.min; descriptor.max = q.max; descriptor.values = q.values || null;
      legal = { kind: 'number', min: q.min, max: q.max, values: Array.isArray(q.values) ? q.values.slice() : undefined };
    } else if (['bottomCards', 'chooseCards', 'chooseTargets'].includes(type)) {
      const values = type === 'bottomCards' ? player.hand : type === 'chooseCards' ? q.from || [] : q.candidates || [];
      descriptor.choices = values.map(value => descriptorRef(value, game, player)).filter(Boolean);
      const count = type === 'bottomCards' ? q.n : null;
      legal = { kind: 'tokens', tokens: descriptor.choices.map(choice => choice.token), min: count ?? q.min ?? 0, max: count ?? q.max ?? descriptor.choices.length, repeats: false };
    } else if (type === 'chooseManaSources') {
      descriptor.choices = (q.candidates || []).map(card => descriptorRef(card, game, player)).filter(Boolean);
      legal = { kind: 'mana', tokens: descriptor.choices.map(choice => choice.token) };
    } else if (type === 'orderTriggers') {
      descriptor.choices = (q.triggers || []).map((trigger, index) => ({ token: `t:${index}`, label: cleanText(trigger.name || trigger.src && trigger.src.name || 'Trigger', 300) }));
      legal = { kind: 'tokens', tokens: descriptor.choices.map(choice => choice.token), min: descriptor.choices.length, max: descriptor.choices.length };
    } else if (type === 'scry') {
      descriptor.choices = (q.cards || []).map(card => descriptorRef(card, game, player)).filter(Boolean);
      legal = { kind: 'scry', tokens: descriptor.choices.map(choice => choice.token) };
    } else if (type === 'attackers') {
      descriptor.left = (q.eligible || []).map(card => descriptorRef(card, game, player)).filter(Boolean);
      descriptor.right = (q.attackTargets || q.opponents || []).map(target => descriptorRef(target, game, player)).filter(Boolean);
      const attackPairs = [];
      for (const card of q.eligible || []) {
        const allowedTargets = game.legalDeclarationAttackTargets
          ? game.legalDeclarationAttackTargets(card) : (q.attackTargets || q.opponents || []);
        for (const target of allowedTargets) {
          const left = cardToken(card), right = refToken(target, game);
          if (left && right) attackPairs.push(`${left}|${right}`);
        }
      }
      legal = {
        kind: 'assignments', left: descriptor.left.map(item => item.token), right: descriptor.right.map(item => item.token),
        pairs: attackPairs, required: (q.forced || []).map(cardToken).filter(Boolean), min: (q.forced || []).length, max: descriptor.left.length,
      };
    } else if (type === 'blockers') {
      descriptor.left = (q.potential || []).map(card => descriptorRef(card, game, player)).filter(Boolean);
      descriptor.right = (q.attackers || []).map(card => descriptorRef(card, game, player)).filter(Boolean);
      const blockPairs = [];
      for (const blocker of q.potential || []) for (const attacker of q.attackers || []) {
        if (game.canBlock && !game.canBlock(blocker, attacker)) continue;
        const left = cardToken(blocker), right = cardToken(attacker);
        if (left && right) blockPairs.push(`${left}|${right}`);
      }
      legal = { kind: 'assignments', left: descriptor.left.map(item => item.token), right: descriptor.right.map(item => item.token), pairs: blockPairs, required: [], min: 0, max: descriptor.left.length };
    } else if (type === 'main' || type === 'priority') {
      const actions = [];
      (q.casts || []).forEach((entry, index) => actions.push({ token: `cast:${index}`, kind: 'cast', label: `Cast ${entry.card.name}${altLabel(entry) ? ` · ${altLabel(entry)}` : ''}`, card: publicCard(entry.card, player) }));
      (q.acts || []).forEach((entry, index) => actions.push({ token: `act:${index}`, kind: 'activate', label: cleanText(entry.label || entry.ability && entry.ability.label || `Activate ${entry.card.name}`, 300), card: publicCard(entry.card, player) }));
      (q.lands || []).forEach((card, index) => actions.push({ token: `land:${index}`, kind: 'land', label: `Play ${card.name}`, card: publicCard(card, player) }));
      actions.push({ token: type === 'priority' ? 'pass' : 'done', kind: type === 'priority' ? 'pass' : 'done', label: type === 'priority' ? 'Pass priority' : 'Continue' });
      descriptor.actions = actions;
      legal = { kind: 'token', tokens: actions.map(action => action.token) };
    }
    descriptor.legal = legal;
    return MTG.completeOnlineDecision ? MTG.completeOnlineDecision(game, q, player, descriptor) : descriptor;
  }

  function tokenValue(token, game, descriptor) {
    const text = String(token);
    if (text.startsWith('c:')) {
      const iid = Number(text.slice(2));
      return descriptor && MTG.onlineDecisionCard ? MTG.onlineDecisionCard(game, descriptor, iid) : game.byIid(iid);
    }
    if (text.startsWith('p:')) return game.players.find(player => player.idx === Number(text.slice(2))) || null;
    if (text.startsWith('s:')) return (MTG.onlineStackToken ? game.stack.find(item => MTG.onlineStackToken(item) === text) : game.stack[Number(text.slice(2))]) || null;
    return null;
  }

  function hydrateDecision(game, q, descriptor, response) {
    const verdict = validateLegalResponse(descriptor.legal, response);
    if (!verdict.ok) throw new Error(verdict.error);
    if (descriptor.legal.cancelable && response?.kind === 'cancel') return { kind: 'cancel' };
    MTG.checkOnlineDecisionObjects?.(game, descriptor, response);
    switch (q.type) {
      case 'threatAlert': case 'cardReveal': case 'combatReview': case 'effectReview': case 'manualResolve': case 'diplomacyReview': return null;
      case 'mulligan': return response;
      case 'chooseOption':
        if (!descriptor.cardNames) return String(response);
        if (!Number.isInteger(response) || !q.options[response]) throw new Error('Choose a name from the offered list.');
        return q.options[response].key;
      case 'chooseMulti': return response.map(String);
      case 'chooseX': return response;
      case 'bottomCards': case 'chooseCards': case 'chooseTargets': {
        const cards = response.map(token => tokenValue(token, game, descriptor)).filter(Boolean);
        if (q.type === 'chooseTargets' && q.spec?.oracleGroupFilterV22 &&
          !q.spec.oracleGroupFilterV22(game, cards, q.src?.ctrl, q.src)) throw new Error('These targets cannot be chosen together.');
        if (q.type === 'chooseCards' && q.oracleGroupRuleV22 &&
          !MTG.OracleV22Spells.groupFilter(q.oracleGroupRuleV22, game, cards)) throw new Error('These cards cannot be chosen together.');
        return cards;
      }
      case 'chooseManaSources': return response.auto ? { auto: true } : { cards: response.cards.map(token => tokenValue(token, game)).filter(Boolean) };
      case 'orderTriggers': return response.map(token => q.triggers[Number(String(token).slice(2))]).filter(Boolean);
      case 'scry': return { top: response.top.map(token => tokenValue(token, game, descriptor)).filter(Boolean), bottom: response.bottom.map(token => tokenValue(token, game, descriptor)).filter(Boolean) };
      case 'attackers': return response.map(item => ({ card: tokenValue(item.left, game), target: tokenValue(item.right, game) })).filter(item => item.card && item.target);
      case 'blockers': return response.map(item => ({ blocker: tokenValue(item.left, game), attacker: tokenValue(item.right, game) })).filter(item => item.blocker && item.attacker);
      case 'main': case 'priority': {
        if (response === 'pass') return { kind: 'pass' };
        if (response === 'done') return { kind: 'done' };
        const [kind, rawIndex] = String(response?.action || response).split(':');
        const index = Number(rawIndex);
        if (kind === 'cast') { const entry = q.casts[index]; return { kind: 'cast', card: entry.card, alt: entry.alt, from: entry.from, ...(response?.quickTarget ? { quickTarget: tokenValue(response.quickTarget, game) } : {}) }; }
        if (kind === 'act') return { kind: 'activate', entry: q.acts[index] };
        if (kind === 'land') return { kind: 'land', card: q.lands[index] };
        return q.type === 'priority' ? { kind: 'pass' } : { kind: 'done' };
      }
      default: return response;
    }
  }

  function remoteControllerFor(player, transport) {
    if (!transport || typeof transport.requestDecision !== 'function') throw new Error('Remote transport must implement requestDecision(payload).');
    let serial = 0;
    return {
      async decide(game, q) {
        let error = '';
        for (;;) {
          const id = `${game.turnNo}:${game.phase}:${player.onlineSeat ?? player.idx}:${++serial}`;
          const descriptor = decisionDescriptor(game, q, player, id);
          if (error) descriptor.error = error;
          const response = await transport.requestDecision({ id, seat: player.onlineSeat ?? player.idx,
            descriptor, question: q, view: gameViewFor(game, player), game });
          try { return hydrateDecision(game, q, descriptor, response); }
          catch (rejected) {
            if (!MTG.refreshOnlineQuestion) throw rejected;
            error = rejected.message;
            q = MTG.refreshOnlineQuestion(game, q, player, descriptor);
          }
        }
      },
    };
  }

  // `server`: the engine runs in the room server (server/table-game.js). No
  // seat is local there, and one missing player never stops the table.
  function onlineHostBridge(roomClient, { server = false } = {}) {
    if (!roomClient || typeof roomClient.dispatch !== 'function' || typeof roomClient.subscribe !== 'function')
      throw new Error('Room client must implement dispatch(action) and subscribe(listener).');
    let latest = typeof roomClient.current === 'function' ? roomClient.current() : null;
    const waiters = new Set();
    let manualHandler = null;
    let manualProcessing = null;
    const manualResults = new Map();
    let activeRequest = null, previewProcessing = null, abandon = null;
    const processPreview = view => {
      const request = view?.pendingPreview;
      if (!request || request.id === previewProcessing || request.decisionId !== activeRequest?.id) return;
      previewProcessing = request.id;
      const result = MTG.onlineDecisionPreview(activeRequest.game, activeRequest.question, activeRequest.descriptor, request.response);
      roomClient.dispatch({ type: 'previewAck', previewId: request.id, result }).catch(error => {
        if (latest?.pendingPreview?.id === request.id) console.error(error);
      }).finally(() => { if (previewProcessing === request.id) previewProcessing = null; });
    };
    const processManualAction = view => {
      const request = view && view.pendingManualAction;
      if (!request || !manualHandler || manualProcessing) return;
      manualProcessing = request.id;
      const result = manualResults.has(request.id) ? Promise.resolve(manualResults.get(request.id)) :
        Promise.resolve().then(() => manualHandler(clone(request))).then(value =>
          ({ ok: true, message: value && value.text || 'Correction applied.' }), error =>
          ({ ok: false, message: error && error.message || 'Correction rejected.' }));
      result.then(value => {
        // Retrying a lost acknowledgement must never create a token, move a
        // card or apply another manual correction for a second time.
        manualResults.set(request.id, value);
        if (manualResults.size > 128) manualResults.delete(manualResults.keys().next().value);
        return roomClient.dispatch({ type: 'manualAck', manualId: request.id, ...value });
      }).catch(error => console.error('Live correction acknowledgement failed:', error))
        .finally(() => {
          manualProcessing = null;
          if (latest?.pendingManualAction?.id !== request.id) processManualAction(latest);
        });
    };
    roomClient.subscribe(view => {
      latest = view;
      if (view?.joinError) {
        for (const waiter of waiters) waiter.reject(new Error(view.joinError));
        waiters.clear();
        return;
      }
      processManualAction(view);
      processPreview(view);
      for (const waiter of [...waiters]) {
        if (!waiter.match(view)) continue;
        waiters.delete(waiter);
        waiter.resolve(view);
      }
    });
    const waitFor = match => {
      if (latest?.joinError) return Promise.reject(new Error(latest.joinError));
      if (latest && match(latest)) return Promise.resolve(latest);
      return new Promise((resolve, reject) => waiters.add({ match, resolve, reject }));
    };
    async function requestFromServer(payload) {
      const handedOver = new Promise((_, reject) => { abandon = reject; });
      handedOver.catch(() => {});
      let waiter = null;
      try {
        await bridge.syncGame(payload.game);
        try { await Promise.race([roomClient.dispatch({ type: 'decisionRequest', decision: payload.descriptor }), handedOver]); }
        catch (error) {
          if (/Decision must target a connected/.test(error?.message || '')) throw Object.assign(error, { handover: 'away' });
          throw error;
        }
        const answered = new Promise((resolve, reject) => {
          waiter = { match: next => next?.lastDecision?.id === payload.id, resolve, reject };
          if (latest && waiter.match(latest)) resolve(latest); else waiters.add(waiter);
        });
        const view = await Promise.race([answered, handedOver]);
        const player = payload.game.players.find(player => player.onlineSeat === payload.seat);
        if (player) player.manualMana = view.lastDecision.manaMode === 'manual';
        const response = clone(view.lastDecision.response);
        await roomClient.dispatch({ type: 'decisionAck', decisionId: payload.id });
        return response;
      } catch (error) {
        // The seat may already have changed hands, which cleared the question.
        if (error?.handover) await roomClient.dispatch({ type: 'decisionCancel', decisionId: payload.id }).catch(() => {});
        throw error;
      } finally {
        if (waiter) waiters.delete(waiter);
        abandon = null; activeRequest = null;
      }
    }
    const bridge = {
      client: roomClient,
      current: () => latest,
      gateController(controller) {
        const gated = Object.create(controller);
        gated.decide = async (game, question) => {
          await bridge.waitUntilRunning();
          const answer = await controller.decide(game, question);
          await bridge.waitUntilRunning();
          return answer;
        };
        return gated;
      },
      waitUntilRunning: () => waitFor(next => next && next.phase === 'running' &&
        (server || next.seats.every(seat => seat.connected))),
      // Take an unanswered question back, because a bot will answer it.
      abandonDecision(reason) { abandon?.(Object.assign(new Error(`Seat handed over: ${reason}.`), { handover: reason })); },
      setManualActionHandler(handler) {
        manualHandler = typeof handler === 'function' ? handler : null;
        processManualAction(latest);
      },
      async syncGame(game) {
        if (server) {
          const table = { turn: game.turnNo, seats: game.players.map(player => ({ seat: player.onlineSeat, life: player.life, lost: !!player.lost })) };
          for (let attempt = 0; ; attempt++) {
            const seats = new Set(latest.seats.filter(seat => seat.kind === 'human').map(seat => seat.seat));
            const views = Object.fromEntries(game.players.filter(player => seats.has(player.onlineSeat)).map(player => [player.onlineSeat, gameViewFor(game, player)]));
            try { await roomClient.dispatch({ type: 'sync', views, table }); return; }
            // Someone took a seat between building the views and storing them.
            catch (error) { if (attempt >= 3 || !/Every human view is required/.test(error?.message || '')) throw error; }
          }
        }
        const humans = game.players.filter(player => !player.isAI).sort((a, b) => a.onlineSeat - b.onlineSeat);
        if (humans.length < 1 || humans.length > MAX_HUMAN_SEATS || humans[0]?.onlineSeat !== 0)
          throw new Error('Online game must contain a human Host and at most four human seats.');
        const views = Object.fromEntries(humans.map(player => [player.onlineSeat, gameViewFor(game, player)]));
        await roomClient.dispatch({ type: 'sync', views });
      },
      async requestDecision(payload) {
        activeRequest = payload;
        if (server) return requestFromServer(payload);
        if (payload.game) await bridge.syncGame(payload.game);
        // A guest disconnect pauses the room while the host engine survives.
        // Keep its pending controller decision alive until the host resumes.
        for (;;) {
          await bridge.waitUntilRunning();
          try {
            await roomClient.dispatch({ type: 'decisionRequest', decision: payload.descriptor });
            break;
          } catch (error) {
            // Presence may change between the ready view and server validation.
            // Retry only an explicitly rejected request while visibly paused;
            // transport errors could have committed and must not be replayed.
            if (latest?.phase !== 'paused' || !/Only the active host can request a decision|Decision must target a connected remote human seat/.test(error?.message || '')) throw error;
          }
        }
        const view = await waitFor(next => next && next.lastDecision && next.lastDecision.id === payload.id);
        const response = clone(view.lastDecision.response);
        const player = payload.game?.players.find(player => (player.onlineSeat ?? player.idx) === payload.seat);
        if (player) player.manualMana = view.lastDecision.manaMode === 'manual';
        await bridge.waitUntilRunning();
        await roomClient.dispatch({ type: 'decisionAck', decisionId: payload.id });
        // Its acknowledgement may have survived a connection replacement while
        // the table paused. Do not let that answer advance the engine yet.
        await bridge.waitUntilRunning();
        activeRequest = null;
        return response;
      },
      async setPresence(connected) {
        await roomClient.dispatch({ type: 'presence', connected: !!connected });
      },
      async finish(winnerSeat) {
        await roomClient.dispatch({ type: 'finish', winnerSeat: winnerSeat ?? null });
      },
    };
    return bridge;
  }

  // Explicit browser canary only (`?onlineSmoke=host|guest|guest3|guest4`). It exercises the
  // real lobby/remote-decision DOM without a network and is never selected by
  // ordinary players or by the deployed room adapter.
  function createOnlineSmokeRoomClient(mode = 'host') {
    const smokePlayers = ['host', 'guest', 'guest-3', 'guest-4'];
    const requestedSeat = mode === 'guest4' ? 3 : mode === 'guest3' ? 2 : mode === 'guest' || mode === 'guest2' ? 1 : 0;
    const guestMode = requestedSeat > 0;
    let state = setup(['host'], { playerCount: 4 });
    state = applyAction(state, { type: 'join', name: 'Player 2' }, 'guest');
    state = applyAction(state, { type: 'join', name: 'Player 3' }, 'guest-3');
    state = applyAction(state, { type: 'join', name: 'Player 4' }, 'guest-4');
    state = applyAction(state, { type: 'configure', deckId: 'Abzan Armor', commanderNames: ['Felothar the Steadfast'], ready: true }, 'host');
    state = applyAction(state, { type: 'configure', deckId: 'Elven Council', commanderNames: ['Galadriel, Elven-Queen'], ready: true }, 'guest');
    state = applyAction(state, { type: 'configure', deckId: 'Doom Prevails', commanderNames: ['Doctor Doom, King of Latveria'], ready: true }, 'guest-3');
    state = applyAction(state, { type: 'configure', deckId: 'Turtle Power', commanderNames: ['Heroes in a Half Shell'], ready: true }, 'guest-4');
    if (guestMode) {
      state = applyAction(state, { type: 'start', seed: 11081 }, 'host');
      const basePlayers = [
        { seat: 0, name: 'Host', deckId: 'Abzan Armor', isAI: false, life: 40, poison: 0, lost: false, handCount: 7, libraryCount: 92 },
        { seat: 1, name: 'Player 2', deckId: 'Elven Council', isAI: false, life: 40, poison: 0, lost: false, handCount: 2, libraryCount: 91 },
        { seat: 2, name: 'Player 3', deckId: 'Doom Prevails', isAI: false, life: 38, poison: 0, lost: false, handCount: 6, libraryCount: 89 },
        { seat: 3, name: 'Player 4', deckId: 'Turtle Power', isAI: false, life: 40, poison: 0, lost: false, handCount: 5, libraryCount: 90 },
      ];
      const gameViewFor = viewerSeat => ({
        turn: 4, phase: 'main1', step: 'main', activeSeat: requestedSeat, prioritySeat: requestedSeat, gameOver: false, winnerSeat: null,
        players: basePlayers.map(player => player.seat === viewerSeat ? { ...player, hand: [
          { token: `c:${viewerSeat}1`, name: 'Sol Ring', zone: 'hand', ownerSeat: viewerSeat, controllerSeat: viewerSeat, hidden: false, cost: '{1}', types: ['Artifact'] },
          { token: `c:${viewerSeat}2`, name: 'Forest', zone: 'hand', ownerSeat: viewerSeat, controllerSeat: viewerSeat, hidden: false, cost: '', types: ['Land'] },
        ] } : { ...player }),
        battlefield: [
          { token: 'c:21', name: 'Heroes in a Half Shell', zone: 'battlefield', ownerSeat: requestedSeat, controllerSeat: requestedSeat, hidden: false, tapped: false, power: 4, toughness: 5, commander: true, counters: {}, types: ['Creature'] },
          { token: 'c:22', name: 'Sol Ring', zone: 'battlefield', ownerSeat: 0, controllerSeat: 0, hidden: false, tapped: true, counters: {}, types: ['Artifact'] },
        ],
        stack: [],
      });
      state = applyAction(state, { type: 'sync', views: {
        0: gameViewFor(0), 1: gameViewFor(1), 2: gameViewFor(2), 3: gameViewFor(3),
      } }, 'host');
      state = applyAction(state, { type: 'decisionRequest', decision: {
        id: 'smoke-decision', seat: requestedSeat, type: 'chooseOption', prompt: 'Choose the Fellowship vote',
        options: [{ token: 'fellowship', label: 'Fellowship' }, { token: 'mordor', label: 'Mordor' }],
        legal: { kind: 'token', tokens: ['fellowship', 'mordor'] },
      } }, 'host');
    }
    const playerId = smokePlayers[requestedSeat];
    const listeners = new Set();
    const current = () => viewFor(state, playerId);
    return {
      isHost: !guestMode,
      platformAutoJoin: true,
      shareUrl: `${location.origin}${location.pathname}?onlineSmoke=guest&players=4`,
      current,
      subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
      async dispatch(action) {
        state = applyAction(state, action, playerId);
        const view = current();
        listeners.forEach(listener => listener(view));
        return view;
      },
    };
  }

  // Adapter shared by the Higgsfield room kernel and the Vercel WebSocket room
  // service. Both expose the same join/action/state protocol to the Commander
  // lobby and host bridge.
  function onlineRoomShareUrl(currentUrl, room, playerCount = null) {
    const share = new URL(currentUrl);
    // Vercel consumes `_vercel_share` before the app loads. The private entry
    // URL therefore carries the same short-lived token as `commander_share`
    // so the lobby can put the official parameter back on the friend link.
    const vercelShare = share.searchParams.get('_vercel_share') || share.searchParams.get('commander_share');
    share.search = '';
    if (vercelShare) share.searchParams.set('_vercel_share', vercelShare);
    share.searchParams.set('room', room);
    const requestedPlayers = Number(playerCount);
    if (Number.isInteger(requestedPlayers) && requestedPlayers >= MIN_HUMAN_SEATS && requestedPlayers <= MAX_HUMAN_SEATS)
      share.searchParams.set('players', String(requestedPlayers));
    share.hash = '';
    return share.toString();
  }

  // A local table on a private HTTP address can use getRandomValues, but
  // browsers may omit randomUUID. Keep the same v4 receipt and seat format.
  function roomUUID() {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, v => v.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }

  function createHiggsfieldRoomClient(options = {}) {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      throw new Error('Higgsfield rooms require a browser WebSocket runtime.');
    }
    const params = new URLSearchParams(location.search);
    const playerCount = cleanPlayerCount(options.playerCount || params.get('players'));
    let room = cleanText(options.roomCode || params.get('room'), 64);
    if (!room) {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      room = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
    }
    params.set('room', room);
    params.set('players', String(playerCount));
    if (params.get('onlineSmoke')) params.delete('onlineSmoke');
    const nextUrl = `${location.pathname}?${params.toString()}`;
    if (location.search !== `?${params.toString()}`) history.replaceState(null, '', nextUrl);

    // A fresh per-room capability replaces the legacy global identifier, which
    // older servers included in public envelopes. Never reuse that old value.
    const identityKey = `commander-live-player-id:v2:${room.toLowerCase()}`;
    let playerId = sessionStorage.getItem(identityKey);
    if (!playerId) {
      playerId = `p-${roomUUID()}`;
      sessionStorage.setItem(identityKey, playerId);
    }
    const shareUrl = onlineRoomShareUrl(location.href, room, playerCount);
    const base = location.pathname.replace(/\/+$/, '');
    const websocketOrigin = `${location.protocol === 'https:' ? 'wss://' : 'ws://'}${location.host}`;
    const isHiggsfield = /(^|\.)higgsfield\.(?:ai|app)$/i.test(location.hostname);
    // Rooms are served by this page's own origin unless the build names a
    // room server on another host (src/live-config.js). The invite link and
    // the seat's identity stay with the page; only the socket moves.
    const liveOrigin = MTG.liveOrigin?.() || '';
    const roomOrigin = liveOrigin ? liveOrigin.replace(/^http/, 'ws') : websocketOrigin;
    const socketUrl = isHiggsfield
      ? `${websocketOrigin}${base}/ws/${encodeURIComponent(room)}`
      : `${roomOrigin}/api/ws?room=${encodeURIComponent(room)}`;
    const listeners = new Set();
    const queue = [];
    let socket = null;
    let latest = null;
    let kernelState = null;
    let inflight = null;
    let open = false;
    let reconnectTimer = null;
    let reconnectQueued = false;
    let stopped = false;
    let actionSerial = 0;
    let actionAcks = false;
    let actionReplay = false;
    // The stream identity survives socket replacement, but deliberately changes
    // on page reload. Server receipts make an uncertain request safe to resend.
    const actionStream = roomUUID();
    let nextSendAt = 0, pumpTimer = null;
    const maxBusyRetries = 6;
    const busyRetryDelay = (message, attempt) => Math.min(2000,
      Math.max(250, Number(message.retryAfterMs) || 1000) * attempt);

    const waitingView = message => {
      const ids = Array.isArray(message.seats) ? message.seats : [];
      const you = ids.indexOf(message.you);
      return {
        protocolVersion: PROTOCOL_VERSION,
        phase: 'lobby',
        revision: -1,
        you: you >= 0 ? you : null,
        seats: Array.from({ length: playerCount }, (_, seat) => ({
          seat, kind: 'human', role: seat === 0 ? 'host' : 'guest', name: HUMAN_NAMES[seat],
          connected: ids.length > seat, ready: false, deckId: null, commanderNames: [], aiStyle: null,
        })),
        settings: { playerCount, seed: null, diplomacyEnabled: false, sumPartnerDamage: false },
        gameView: null,
        pendingDecision: null,
        lastDecision: null,
        pause: null,
        winnerSeat: null,
        lastEvent: { type: 'waiting', revision: -1 },
      };
    };
    // A view can fail to draw while the socket is closing. Other seats' state
    // updates and the pending action's reconnect must still be processed.
    const notifyListener = listener => {
      try { listener(latest); }
      catch (error) { console.error('Live room listener failed:', error); }
    };
    const emit = () => listeners.forEach(notifyListener);
    const pump = () => {
      if (stopped || !open || inflight || !queue.length || !kernelState ||
        kernelState.status !== 'playing' || !kernelState.view) return;
      // An interrupted uncommitted decision may need the host to Resume first.
      // Keep its promise and request ID, while allowing that control past it.
      const index = queue[0].waitForRunning && latest?.phase !== 'running'
        ? queue.findIndex(item => ['resume', 'reconnect'].includes(item.action.type) || item.action.type === 'presence' && item.action.connected === true)
        : 0;
      if (index < 0) return;
      // Shared human priority can complete immediately on every browser.
      // Keep that legitimate traffic below the room's 600 messages/minute
      // limit without dropping or reordering any decisions or snapshots.
      const delay = nextSendAt - Date.now();
      if (delay > 0) {
        if (!pumpTimer) pumpTimer = setTimeout(() => { pumpTimer = null; pump(); }, delay);
        return;
      }
      inflight = queue.splice(index, 1)[0];
      if (inflight.replay && !actionReplay) {
        rejectInflight(new Error('This room cannot safely recover an interrupted action. Keep the host tab open and use a current room server.'));
        return;
      }
      nextSendAt = Date.now() + 125;
      if (!inflight.requestId) {
        inflight.baseRevision = Number.isInteger(latest && latest.revision) ? latest.revision : -1;
        inflight.requestId = `action:v1:${actionStream}:${++actionSerial}`;
      }
      socket.send(JSON.stringify({ type: 'action', requestId: inflight.requestId, action: inflight.action }));
    };
    const rejectInflight = error => {
      if (!inflight) return;
      const current = inflight;
      inflight = null;
      current.reject(error instanceof Error ? error : new Error(String(error)));
      pump();
    };
    const stopWithError = message => {
      const error = new Error(message);
      const room = latest || waitingView({});
      latest = { ...room, phase: room.phase === 'running' ? 'paused' : room.phase, joinError: message };
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pumpTimer) { clearTimeout(pumpTimer); pumpTimer = null; }
      rejectInflight(error);
      while (queue.length) queue.shift().reject(error);
      if (socket) socket.close();
      emit();
    };
    const queueReconnect = () => {
      if (reconnectQueued || !latest || latest.you === null) return;
      const mine = latest.seats && latest.seats.find(seat => seat.seat === latest.you);
      if (!mine || mine.connected !== false) return;
      reconnectQueued = true;
      queue.unshift({
        action: { type: 'reconnect' },
        resolve: () => { reconnectQueued = false; },
        reject: () => { reconnectQueued = false; },
        baseRevision: latest.revision,
      });
    };
    const acceptState = message => {
      if (message.actionAcks) actionAcks = true;
      actionReplay = message.actionReplay === true;
      // Redis notifications and direct replies can arrive out of order.
      if (latest && message.view && message.view.revision < latest.revision) return;
      kernelState = message;
      latest = message.view ? clone(message.view) : waitingView(message);
      if (latest.protocolVersion !== PROTOCOL_VERSION) {
        latest = { ...latest, protocolMismatch: true };
        stopWithError('This room uses a different game version. Reload all players before starting a new room.');
        return;
      }
      emit();
      if (!actionAcks && inflight && message.view && Number.isInteger(message.view.revision) &&
        message.view.revision > inflight.baseRevision &&
        message.view.lastEvent?.type === inflight.action.type && message.view.lastEvent?.seat === message.view.you) {
        const completed = inflight;
        inflight = null;
        completed.resolve(latest);
      }
      queueReconnect();
      pump();
    };
    const connect = () => {
      if (stopped) return;
      // A host rejoining a running game must hear when its room has expired.
      // Creating a replacement lobby would reset the room revision and strand
      // the action still waiting for its acknowledgement in the original room.
      const create = !isHiggsfield && options.create && !latest;
      const connection = new WebSocket(socketUrl + (create ? `&create=1&players=${playerCount}` : ''));
      let joinTimer = null, joinBusyRetries = 0;
      const join = () => connection.send(JSON.stringify({ type: 'join', playerId,
        ...(options.name ? { name: options.name } : {}), ...(create && options.table ? { table: options.table } : {}),
        ...(Number.isInteger(options.takeSeat) ? { takeSeat: options.takeSeat } : {}) }));
      socket = connection;
      connection.onopen = () => {
        if (socket !== connection || stopped) return;
        open = true;
        join();
      };
      connection.onmessage = event => {
        if (socket !== connection || stopped) return;
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        if (message.type === 'actionAck') {
          if (inflight && message.requestId === inflight.requestId) {
            const completed = inflight;
            inflight = null;
            completed.resolve(latest);
            pump();
          }
          return;
        }
        if (message.type === 'actionDeferred') {
          if (actionReplay && ['paused', 'busy'].includes(message.reason) && inflight?.requestId === message.requestId) {
            if (message.reason === 'busy') {
              inflight.busyRetries = (inflight.busyRetries || 0) + 1;
              if (inflight.busyRetries > maxBusyRetries) {
                stopWithError('The live room remained busy after several retries. Reopen the room to reconnect.');
                return;
              }
              nextSendAt = Math.max(nextSendAt, Date.now() + busyRetryDelay(message, inflight.busyRetries));
            }
            const deferred = inflight;
            inflight = null;
            deferred.waitForRunning = message.reason === 'paused';
            queue.unshift(deferred);
            pump();
          }
          return;
        }
        if (message.type === 'error') {
          // An expired worker can leave its short Redis lock until its TTL.
          // This refusal happens before joining, so retry only that handshake
          // on the same connection and keep gameplay queued until its state.
          if (message.code === 'ROOM_BUSY' && !message.requestId && !kernelState) {
            if (joinTimer) return;
            if (++joinBusyRetries > maxBusyRetries) {
              stopWithError('The live room remained busy while reconnecting. Reopen the room to try again.');
              return;
            }
            joinTimer = setTimeout(() => {
              joinTimer = null;
              if (!stopped && socket === connection && open && !kernelState) {
                join();
              }
            }, busyRetryDelay(message, joinBusyRetries));
            return;
          }
          if (!message.requestId && !kernelState) {
            stopWithError(message.error || 'The live room rejected the join request.');
            return;
          }
          if (message.requestId && message.requestId !== inflight?.requestId) return;
          rejectInflight(new Error(message.error || 'The live room rejected the action.'));
          return;
        }
        if (message.type === 'state') {
          if (joinTimer) { clearTimeout(joinTimer); joinTimer = null; }
          joinBusyRetries = 0;
          acceptState(message);
        }
      };
      connection.onclose = event => {
        if (socket !== connection) return;
        if (joinTimer) { clearTimeout(joinTimer); joinTimer = null; }
        open = false;
        kernelState = null;
        if (pumpTimer) { clearTimeout(pumpTimer); pumpTimer = null; }
        const replaced = !stopped && event.code === 4001;
        const activeRoom = latest && !latest.joinError && ['running', 'paused'].includes(latest.phase);
        if (activeRoom) {
          latest = { ...latest, phase: 'paused', pause: { reason: 'connection-lost', seat: latest.you },
            seats: latest.seats.map(seat => seat.seat === latest.you ? { ...seat, connected: false } : seat) };
        }
        if (replaced) {
          stopped = true;
          latest = { ...(latest || waitingView({})), joinError: 'This seat is open in another tab. Continue playing there.' };
        }
        if (activeRoom || replaced) emit();
        if (!stopped && actionReplay && inflight) {
          inflight.replay = true;
          queue.unshift(inflight);
          inflight = null;
        } else rejectInflight(new Error(latest?.joinError || 'Room connection closed before the action was confirmed.'));
        if (stopped) {
          while (queue.length) queue.shift().reject(new Error(latest?.joinError || 'This live connection was closed.'));
        }
        if (!stopped) reconnectTimer = setTimeout(connect, 1500);
      };
      connection.onerror = () => {};
    };
    const disconnectPresence = () => {
      if (!open || !latest || !['running', 'paused'].includes(latest.phase)) return;
      try {
        socket.send(JSON.stringify({ type: 'action', action: { type: 'presence', connected: false } }));
      } catch {}
    };
    window.addEventListener('pagehide', disconnectPresence);
    connect();

    return {
      platformAutoJoin: true,
      get isHost() { return latest ? latest.you !== null && latest.you === (latest.host === undefined ? 0 : latest.host) : !!options.create; },
      playerCount,
      shareUrl,
      current: () => latest,
      subscribe(listener) {
        listeners.add(listener);
        if (latest) notifyListener(listener);
        return () => listeners.delete(listener);
      },
      dispatch(action) {
        if (stopped) return Promise.reject(new Error('This live connection is closed. Reopen the room to connect.'));
        return new Promise((resolve, reject) => {
          queue.push({ action: clone(action), resolve, reject, baseRevision: -1 });
          pump();
        });
      },
      close() {
        stopped = true;
        if (reconnectTimer) clearTimeout(reconnectTimer);
        if (pumpTimer) clearTimeout(pumpTimer);
        window.removeEventListener('pagehide', disconnectPresence);
        rejectInflight(new Error('This live connection was closed.'));
        while (queue.length) queue.shift().reject(new Error('This live connection was closed.'));
        if (socket) socket.close();
      },
    };
  }

  MTG.ONLINE_PROTOCOL_VERSION = PROTOCOL_VERSION;
  MTG.onlineGameLogic = { meta, setup, validateAction, applyAction, isGameOver, viewFor, hostSeat, serverRun, ENGINE_PLAYER };
  MTG.ONLINE_DECISION_CLOCKS = DECISION_CLOCKS;
  MTG.validateOnlineDecisionResponse = validateLegalResponse;
  MTG.onlineDecisionDescriptor = decisionDescriptor;
  MTG.hydrateOnlineDecision = hydrateDecision;
  MTG.onlineGameViewFor = gameViewFor;
  MTG.remoteControllerFor = remoteControllerFor;
  MTG.onlineHostBridge = onlineHostBridge;
  MTG.createOnlineSmokeRoomClient = createOnlineSmokeRoomClient;
  MTG.onlineRoomShareUrl = onlineRoomShareUrl;
  if (typeof location !== 'undefined') {
    MTG.createHiggsfieldRoomClient = createHiggsfieldRoomClient;
  }
})();
