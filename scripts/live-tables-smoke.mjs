// node scripts/live-tables-smoke.mjs https://live.example.com --origin https://www.example.com
// One private game against a bot. The engine finishes it so the worker is freed
// immediately. The room record expires normally. Never print room or seat data.
import { randomUUID } from 'node:crypto';
import { on, once } from 'node:events';
import { WebSocket } from 'ws';

function origin(value) {
  const url = URL.parse(value);
  if (!url || url.origin !== value?.replace(/\/$/, '')) return null;
  const local = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return local || url.protocol === 'https:' ? url.origin : null;
}

const [target, flag, page] = process.argv.slice(2);
const server = origin(target), pageOrigin = origin(page);
if (!server || flag !== '--origin' || !pageOrigin || process.argv.length !== 5) {
  console.error('Usage: node scripts/live-tables-smoke.mjs https://live.example.com --origin https://www.example.com');
  process.exit(2);
}

const room = `smoke-${randomUUID()}`;
let step = 'table discovery and available capacity';
async function discover() {
  const response = await fetch(`${server}/api/ws?tables=1`, {
    headers: { Origin: pageOrigin }, signal: AbortSignal.timeout(10_000), redirect: 'error',
  });
  if (!response.ok || (server !== pageOrigin && response.headers.get('access-control-allow-origin') !== pageOrigin)) throw new Error();
  const data = await response.json();
  if (!data.ok || !data.serverTables || !Array.isArray(data.tables) || data.tables.some(row => row.room === room)) throw new Error();
  return data;
}

async function play() {
  const { playing, max } = await discover();
  if (!(playing < max)) throw new Error();
  step = 'connection from the game page';
  const url = `${server.replace(/^http/, 'ws')}/api/ws?room=${room}&create=1&players=2`;
  const ws = new WebSocket(url, { origin: pageOrigin, handshakeTimeout: 10_000 });
  const messages = on(ws, 'message', { close: ['close'], signal: AbortSignal.timeout(90_000) });
  let view, serial = 0;
  const send = message => ws.send(JSON.stringify(message));
  // State updates can precede their action acknowledgements. Keep the latest
  // view and consume queued frames in order, even during HTTP checks.
  async function wait(ready) {
    if (ready()) return;
    for (;;) {
      const { value, done } = await messages.next();
      if (done) throw new Error();
      const message = JSON.parse(String(value[0]));
      if (message.type === 'error' || message.type === 'actionDeferred') throw new Error();
      if (message.type === 'state') view = message.view;
      if (view?.notice) throw new Error();
      if (ready(message)) return;
    }
  }
  async function act(action) {
    const requestId = String(++serial);
    send({ type: 'action', requestId, action });
    await wait(message => message?.type === 'actionAck' && message.requestId === requestId);
  }
  async function correct(action) {
    const previous = view.lastManualAction?.id;
    await act({ type: 'manualAction', action });
    await wait(() => view.lastManualAction && view.lastManualAction.id !== previous);
    if (!view.lastManualAction.ok) throw new Error();
  }

  try {
    await once(ws, 'open');
    step = 'private server-hosted lobby';
    send({ type: 'join', playerId: `p-${randomUUID()}`, name: 'Smoke',
      table: { public: false, dropIn: false, clock: 0, corrections: true } });
    await wait(() => view?.you === 0);
    if (view.phase !== 'lobby' || view.settings.authority !== 'server' || view.settings.public !== false ||
        view.settings.dropIn !== false || view.seats.length !== 2 || view.seats[1].occupied) throw new Error();
    await act({ type: 'configureSeat', seat: 1, kind: 'bot' });
    await act({ type: 'configure', seat: 1, deckId: 'Abzan Armor', ready: true });
    await act({ type: 'configure', deckId: 'Elven Council', ready: true });
    await discover();
    console.log('PASS  Private table is absent from the public lobby');

    step = 'opening hand and mulligan decision against the bot';
    await act({ type: 'start' });
    await wait(() => view.pendingDecision || view.phase === 'finished');
    const decision = view.pendingDecision;
    const human = view.gameView?.players.find(player => player.seat === 0);
    const bot = view.gameView?.players.find(player => player.seat === 1);
    if (view.phase !== 'running' || decision?.type !== 'mulligan' || decision.legal.kind !== 'boolean' ||
        human?.hand?.length !== 7 || !bot?.isAI || bot.hand !== undefined) throw new Error();
    console.log('PASS  The engine dealt seven cards and asked for a mulligan opposite a bot');

    // Only the engine can finish a server game. Use the table's correction
    // controls on our own seat, then keep the hand to let the rules run.
    step = 'finishing the private game';
    await correct({ type: 'setPause', value: true });
    await correct({ type: 'setLife', playerSeat: 0, value: 0 });
    await correct({ type: 'setPause', value: false });
    await act({ type: 'decisionResponse', decisionId: decision.id, response: false, manaMode: 'auto' });
    await wait(() => view.phase === 'finished');
    if (view.winnerSeat !== 1) throw new Error();
    console.log('PASS  The server accepted the decision and finished the game with the bot winning');
  } finally {
    if (ws.readyState === WebSocket.OPEN && view?.you === 0 && view.phase !== 'finished') {
      send({ type: 'action', action: { type: 'leaveSeat' } });
    }
    ws.close();
    await messages.return();
  }
}

try {
  await play();
} catch {
  // Network and protocol errors can include private request paths or payloads.
  console.error(`FAIL  ${step}`);
  process.exitCode = 1;
}
