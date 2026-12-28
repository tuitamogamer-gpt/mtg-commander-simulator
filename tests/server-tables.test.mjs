// Tables the room server plays itself: public list, taking over a bot, a
// player who leaves, and going on after a restart. Real WebSockets and a real
// engine thread; only the room storage is in memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createCommanderLiveServer, createMemoryRoomStore } from '../api/ws.js';
import { createTableHost } from '../server/table-host.js';
import { livePlayer } from './helpers/live-player.mjs';

const quiet = { log() {}, error() {} };
async function listen(t, options = {}, store = createMemoryRoomStore()) {
  const server = createCommanderLiveServer({ store, createTables: base => createTableHost({ log: quiet, ...base, ...options }) });
  await server.commanderLive.tables.restore();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let stopped = null;
  const stop = () => stopped ||= server.commanderLive.shutdown({ timeoutMs: 1000 });
  t.after(stop);
  return { server, store, stop, port: server.address().port };
}
const list = async port => (await fetch(`http://127.0.0.1:${port}/api/ws?tables=1`)).json();
const code = () => `table-${randomUUID()}`;
const DECKS = ['Elven Council', 'Abzan Armor', 'Reign of Dragons', 'Wretched Ranks'];

test('a private room server answers menu discovery without advertising public seats', async t => {
  const server = createCommanderLiveServer({ store: createMemoryRoomStore() });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => server.commanderLive.shutdown({ timeoutMs:1000 }));
  const url = `http://127.0.0.1:${server.address().port}/api/ws`;
  const discovery = await fetch(url+'?tables=1');
  assert.equal(discovery.status,200);
  assert.equal(discovery.headers.get('cache-control'),'no-store');
  assert.deepEqual(await discovery.json(),{ok:true,serverTables:false});
  assert.equal((await (await fetch(url)).json()).serverTables,false);
});

async function openTable(port, table = {}, bots = 3) {
  const room = code(), host = livePlayer(port, room, { create: true, players: bots + 1 });
  await host.join({ name: 'Ana', table: { public: true, name: 'Evening pod', clock: 0, ...table } });
  for (let seat = 1; seat <= bots; seat++) {
    await host.act({ type: 'configureSeat', seat, kind: 'bot' });
    await host.act({ type: 'configure', seat, deckId: DECKS[seat], ready: true });
  }
  await host.act({ type: 'configure', deckId: DECKS[0], ready: true });
  return { room, host };
}

test('a public table is listed, played by the server, and a newcomer takes over a bot', { timeout: 110_000 }, async t => {
  const { port, store } = await listen(t, { paced: false });
  const { room, host } = await openTable(port);
  const lobby = await list(port);
  assert.equal(lobby.serverTables,true);
  assert.equal(lobby.tables.length, 1);
  assert.deepEqual([lobby.tables[0].name, lobby.tables[0].host, lobby.tables[0].phase], ['Evening pod', 'Ana', 'lobby']);
  assert.ok(!JSON.stringify(lobby).includes(host.playerId), 'a listed table never shows a seat\'s key');

  // The host stops at their first main phase, so the table stands still while
  // the newcomer sits down.
  let hold = true;
  host.play(question => !hold || question.type !== 'main');
  await host.act({ type: 'start', seed: 1 });
  await host.until(view => view.pendingDecision?.type === 'main', 60_000);
  assert.equal(host.view.settings.seed, null, 'nobody at the table learns the shuffle');
  assert.notEqual((await store.get(room)).settings.seed, 1, 'nor chooses it');

  const guest = livePlayer(port, room);
  guest.play();
  await guest.join({ name: 'Ana', takeSeat: 2 });
  assert.equal(guest.view.you, 2);
  assert.equal(guest.view.seats[2].name, 'Ana 2', 'two players never share a name');
  await guest.until(view => view.gameView);
  const mine = guest.view.gameView.players.find(player => player.seat === 2);
  assert.deepEqual([mine.isAI, mine.name], [false, 'Ana 2']);
  assert.ok(Array.isArray(mine.hand), 'the newcomer sees the hand they took over');
  assert.equal(guest.view.gameView.players.find(player => player.seat === 0).hand, undefined);
  const late = livePlayer(port, room);
  await assert.rejects(late.join({ name: 'Iva', takeSeat: 2 }), /taken/);

  hold = false;
  await host.act({ type: 'decisionResponse', decisionId: host.view.pendingDecision.id, response: 'done', manaMode: 'auto' });
  await guest.until(() => guest.questions.some(question => question.type === 'main'), 45_000);
  // They leave: the seat is a bot again and open to the next person.
  await guest.act({ type: 'leaveSeat' });
  await host.until(view => view.seats[2].kind === 'bot');
  assert.equal((await list(port)).tables[0].seats[2].kind, 'bot');
  const turn = host.view.table.turn;
  await host.until(view => view.table.turn > turn + 1 || view.phase === 'finished', 45_000);
  assert.deepEqual([...host.errors, ...guest.errors], []);
});

test('a deck outside the table\'s bracket sends everyone back to the lobby with the reason', { timeout: 60_000 }, async t => {
  const { port } = await listen(t, { paced: false });
  const { host } = await openTable(port, { bracket: 2 }, 1);
  await host.act({ type: 'configure', seat: 1, deckId: 'Reign of Dragons', ready: true });
  await host.act({ type: 'configure', deckId: 'Deep Clue Sea', ready: true });
  await host.act({ type: 'start', seed: 1 });
  const lobby = await host.until(view => view.phase === 'lobby' && view.notice);
  assert.match(lobby.notice, /Ana's deck does not fit Bracket 2 · Battlecruiser.*Farewell/);
  assert.equal(lobby.seats[0].ready, false);
  await host.act({ type: 'configure', deckId: DECKS[0], ready: true });
  host.play();
  await host.act({ type: 'start', seed: 1 });
  assert.equal((await host.until(view => view.gameView)).notice, null);
});

test('a bot covers a player who lost the connection, and gives the seat back', { timeout: 90_000 }, async t => {
  const { port } = await listen(t, { paced: false, awayMs: 300 });
  const { room, host } = await openTable(port);
  host.play();
  await host.act({ type: 'start', seed: 1 });
  await host.until(view => view.gameView);
  const guest = livePlayer(port, room);
  await guest.join({ name: 'Iva', takeSeat: 1 });
  // The guest answers nothing, so the table waits for them; then they vanish.
  await guest.until(view => view.pendingDecision);
  await guest.close();
  await host.until(view => view.seats[1].botHeld);
  assert.equal(host.view.seats[1].kind, 'human', 'the seat is still theirs');
  const turn = host.view.table.turn;
  await host.until(view => view.table.turn > turn, 40_000);
  const back = livePlayer(port, room, { playerId: guest.playerId });
  back.play();
  await back.join({ name: 'Iva' });
  assert.equal(back.view.you, 1);
  assert.ok(!back.view.seats[1].botHeld);
  await back.until(() => back.questions.length > 0, 40_000);
});

test('a silent player\'s turn is played for them, and the seat waits for "take it back"', { timeout: 90_000 }, async t => {
  const { port, store } = await listen(t, { paced: false });
  const { room, host } = await openTable(port, { clock: 60 });
  // The shortest clock on offer is a minute; the test does not wait for it.
  const lobby = await store.get(room);
  await store.withLock(room, lease => store.set(room, { ...lobby, settings: { ...lobby.settings, clock: 0.3 } }, lease));
  await host.act({ type: 'start', seed: 1 });
  const held = await host.until(view => view.seats[0].botHeld, 40_000);
  assert.equal(held.phase, 'running');
  host.play();
  await host.act({ type: 'resumeSeat' });
  await host.until(() => host.questions.length > 0, 40_000);
  assert.ok(!host.view.seats[0].botHeld);
});

test('a table goes on from its last turn after its thread dies and after a server restart', { timeout: 110_000 }, async t => {
  const workers = [];
  const { workerFor } = await import('../server/table-host.js');
  const spawn = data => { const worker = workerFor(data); workers.push({ worker, save: data.save }); return worker; };
  const first = await listen(t, { paced: false, spawn });
  const { room, host } = await openTable(first.port);
  host.play();
  await host.act({ type: 'start', seed: 1 });
  await host.until(view => view.table?.turn >= 3, 45_000);
  await workers[0].worker.terminate();
  await host.until(() => workers.length === 2);
  assert.ok(workers[1].save?.turn >= 2, 'the new thread starts from a saved turn');
  const again = workers[1].save.turn;
  await host.until(view => view.table.turn > again + 1 || view.phase === 'finished', 45_000);
  assert.equal(host.view.phase, 'running');

  const turn = host.view.table.turn;
  await first.stop();
  const second = await listen(t, { paced: false, spawn }, first.store);
  assert.deepEqual((await list(second.port)).tables, [], 'nobody is back yet');
  const back = livePlayer(second.port, room, { playerId: host.playerId });
  back.play();
  await back.join({ name: 'Ana' });
  await back.until(() => workers.length === 3);
  assert.ok(workers[2].save.turn >= turn - 1);
  await back.until(view => view.table.turn > turn || view.phase === 'finished', 45_000);
});
