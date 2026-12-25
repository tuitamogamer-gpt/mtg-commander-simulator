// The tables this server plays itself, and the public list of them.
// api/ws.js tells it about every stored change of a room; it answers through
// `dispatch`, as the engine participant of that room.
import { Worker } from 'node:worker_threads';
import { serverRun, hostSeat, viewFor, ENGINE_PLAYER } from '../logic.js';

const INDEX_ROOM = 'public-tables-index';
const saveRoom = room => `save-${room}`;
export const reservedRoom = room => room === INDEX_ROOM || room.startsWith('save-');

export const workerFor = data => new Worker(new URL('./table-worker.js', import.meta.url), {
  workerData: data, resourceLimits: { maxOldGenerationSizeMb: 1536 },
});

export function createTableHost({
  store, dispatch, spawn = workerFor, maxTables = 4, maxPublic = 60, log = console,
  paced = true, awayMs = 60_000, emptyMs = 10 * 60_000, stuckMs = 180_000,
}) {
  const games = new Map();      // room -> { worker, beat, ... }
  const listed = new Map();     // room -> public summary
  const timers = new Map();     // `${room}:${what}` -> timeout
  const views = new Map();      // room -> latest state
  let closing = false, indexed = '', indexing = Promise.resolve();

  const cancel = key => { clearTimeout(timers.get(key)); timers.delete(key); };
  const later = (key, ms, work) => {
    if (timers.has(key) || closing) return;
    const timer = setTimeout(() => { timers.delete(key); void Promise.resolve().then(work).catch(error => log.error('Table task failed:', error.message)); }, ms);
    timer.unref?.();
    timers.set(key, timer);
  };
  const here = state => state.seats.some(seat => seat.kind === 'human' && seat.playerId && seat.connected);

  function summary(room, state) {
    const { settings } = state;
    return {
      room, name: settings.name, bracket: settings.bracket, clock: settings.clock, dropIn: settings.dropIn,
      corrections: settings.corrections, sumPartnerDamage: settings.sumPartnerDamage,
      phase: state.phase, turn: state.table?.turn || 0, host: state.seats[hostSeat(state)]?.name || null,
      seats: state.seats.map(seat => {
        const board = state.table?.seats?.find(row => row.seat === seat.seat);
        return { seat: seat.seat, kind: seat.kind === 'bot' ? 'bot' : seat.playerId ? 'human' : 'open', name: seat.playerId || seat.kind === 'bot' ? seat.name : '',
          deck: seat.deckId, commanders: seat.commanderNames, ...(board ? { life: board.life, lost: board.lost } : {}) };
      }),
    };
  }
  function storeIndex() {
    const rooms = [...listed.keys()].sort(), key = rooms.join();
    if (key === indexed) return;
    indexed = key;
    indexing = indexing.then(() => store.withLock(INDEX_ROOM, lease => store.set(INDEX_ROOM, { rooms }, lease)))
      .catch(error => log.error('The table list was not saved:', error.message));
  }
  const unlist = room => { if (listed.delete(room)) storeIndex(); };

  async function stop(room) {
    const table = games.get(room);
    if (!table) return;
    games.delete(room);
    table.stopped = true;
    await table.saving;
    await table.worker.terminate();
  }

  async function launch(room, state, crashedAt = null) {
    if (games.size >= maxTables) {
      // A table that already had a game waits for room; a new one is told.
      if (state.table) later(`${room}:retry`, 15_000, () => views.has(room) && !games.has(room) && launch(room, views.get(room)));
      else await dispatch(room, { type: 'abortStart', message: 'Every table on this server is busy. Try again in a few minutes.' });
      return;
    }
    const table = { worker: null, beat: Date.now(), saving: Promise.resolve(), turn: null, stopped: false, crashedAt };
    games.set(room, table);
    try {
      const save = state.table ? await store.get(saveRoom(room)) : null;
      if (state.pendingDecision || state.lastDecision || state.pendingManualAction) state = await dispatch(room, { type: 'engineReset' }) || state;
      if (table.stopped || closing) return;
      table.worker = spawn({ view: viewFor(views.get(room) || state, ENGINE_PLAYER), save, paced });
    } catch (error) { games.delete(room); throw error; }
    const over = failure => {
      if (table.stopped) return;
      games.delete(room);
      table.stopped = true;
      void table.worker.terminate();
      void failed(room, table, failure).catch(error => log.error('A failed table could not be closed:', error.message));
    };
    table.over = over;
    table.worker.on('message', message => {
      table.beat = Date.now();
      if (table.stopped) return;
      if (message.type === 'dispatch') {
        dispatch(room, message.action).then(() => table.worker.postMessage({ type: 'result', id: message.id }),
          error => table.worker.postMessage({ type: 'result', id: message.id, error: error.message || String(error) }));
      } else if (message.type === 'checkpoint') {
        table.turn = message.save.turn;
        table.saving = table.saving.then(() => store.withLock(saveRoom(room), lease => store.set(saveRoom(room), message.save, lease)))
          .catch(error => log.error('A turn was not saved:', error.message));
      } else if (message.type === 'done') void stop(room);
      else if (message.type === 'failed') over(message);
    });
    table.worker.on('error', error => over({ message: error.message, stack: error.stack }));
    table.worker.on('exit', code => over({ message: `The table stopped (${code}).` }));
    watch();
  }

  // Say what is wrong with a deck; go back to the last saved turn once after
  // a crash; otherwise end the game honestly instead of leaving it frozen.
  async function failed(room, table, failure) {
    const state = views.get(room);
    if (closing || !state || state.phase !== 'running') return;
    if (failure.problem) { await dispatch(room, { type: 'abortStart', message: failure.message, seat: failure.seat }); return; }
    log.error(`Table ${room.slice(0, 8)} failed:`, failure.stack || failure.message);
    await table.saving;
    if (table.turn !== null && table.turn !== table.crashedAt) return launch(room, views.get(room), table.turn);
    await dispatch(room, { type: 'finish', winnerSeat: null, message: 'The server could not continue this game.' });
  }

  let watcher = null;
  function watch() {
    if (watcher) return;
    watcher = setInterval(() => {
      for (const table of games.values()) if (table.worker && Date.now() - table.beat > stuckMs) table.over({ message: 'The table stopped answering.' });
      if (!games.size) { clearInterval(watcher); watcher = null; }
    }, Math.min(15_000, stuckMs));
    watcher.unref?.();
  }

  function onState(room, state) {
    if (!serverRun(state)) return;
    const known = views.get(room);
    if (known && known.revision > state.revision) return;
    views.set(room, state);
    const table = games.get(room);
    if (table?.worker && !table.stopped) table.worker.postMessage({ type: 'view', view: viewFor(state, ENGINE_PLAYER) });
    if (closing) return;
    const running = state.phase === 'running';
    if (state.phase === 'finished') {
      for (const key of [...timers.keys()]) if (key.startsWith(`${room}:`)) cancel(key);
      unlist(room);
      views.delete(room);
      return;
    }
    for (const seat of state.seats) {
      const key = `${room}:seat${seat.seat}`;
      const away = seat.kind === 'human' && seat.playerId && !seat.connected && !seat.botHeld;
      if (away) later(key, awayMs, () => dispatch(room, { type: 'seatToBot', seat: seat.seat })); else cancel(key);
    }
    if (here(state)) {
      cancel(`${room}:empty`);
      if (running && !table) void launch(room, state).catch(error => log.error('A table did not start:', error.message));
      if (state.settings.public) { listed.set(room, summary(room, state)); storeIndex(); }
    } else {
      // Nobody is here. The list never offers an abandoned table, and its
      // thread is freed after a while; the saved turn waits for a return.
      unlist(room);
      later(`${room}:empty`, running ? emptyMs : awayMs * 2, async () => { views.delete(room); await stop(room); });
    }
  }

  return {
    onState,
    tables: () => [...listed.values()],
    capacity: () => ({ playing: games.size, max: maxTables }),
    refusal: table => table.public && listed.size >= maxPublic ? 'There are too many open tables right now. Join one, or try again later.' : null,
    // After a restart: tables whose players came back, or still wait in a lobby.
    async restore() {
      const index = await store.get(INDEX_ROOM);
      for (const room of index?.rooms || []) {
        const state = await store.get(room);
        if (state) onState(room, state);
      }
    },
    async close() {
      closing = true;
      for (const key of [...timers.keys()]) cancel(key);
      clearInterval(watcher); watcher = null;
      await indexing;
      await Promise.all([...games.keys()].map(stop));
    },
  };
}
