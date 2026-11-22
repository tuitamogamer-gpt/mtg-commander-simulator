// What the rooms in storage are doing, for a game that seems stuck: one block
// per room with its phase, seats, whose decision the table is waiting for and
// the public state of the game. It never prints a hand, a library, a deck list,
// a seat's reconnect identity or the full invite code. Read-only.
//
// Run on the server beside the room server (it reads the same REDIS_URL):
//   node scripts/live-rooms.mjs [hours]      rooms written in the last hours (default 6)
import { createRequire } from 'node:module';

// Resolved from the working directory, so the script also runs from outside it.
const Redis = createRequire(`${process.cwd()}/`)('ioredis');
const hours = Number(process.argv[2]) || 6;
const url = process.env.REDIS_URL || process.env.KV_URL || process.env.UPSTASH_REDIS_URL;
if (!url) { console.error('REDIS_URL is not configured.'); process.exit(1); }

const redis = new Redis(url, { maxRetriesPerRequest: 2 });
const TTL = 24 * 60 * 60;
const short = value => String(value ?? '').replace(/\s+/g, ' ').slice(0, 160);
try {
  const keys = [];
  let cursor = '0';
  do {
    const [next, found] = await redis.scan(cursor, 'MATCH', 'commander-live:room:*', 'COUNT', 200);
    cursor = next;
    keys.push(...found);
  } while (cursor !== '0');
  const rooms = [];
  for (const key of keys) {
    const ttl = await redis.ttl(key);
    const idleMinutes = Math.round((TTL - ttl) / 60);
    if (idleMinutes > hours * 60) continue;
    rooms.push({ key, idleMinutes, state: JSON.parse(await redis.get(key)) });
  }
  rooms.sort((a, b) => a.idleMinutes - b.idleMinutes);
  console.log(`${keys.length} room(s) in storage; ${rooms.length} written in the last ${hours} h.`);
  for (const { key, idleMinutes, state } of rooms) {
    const code = key.split(':').pop();
    console.log(`\n== room ${code.slice(0, 6)}…  last written ${idleMinutes} min ago  ${Buffer.byteLength(JSON.stringify(state))} bytes`);
    console.log(`phase: ${state.phase}  revision: ${state.revision}  pause: ${JSON.stringify(state.pause ?? null)}`);
    console.log(`last event: ${JSON.stringify(state.lastEvent ?? null)}`);
    for (const seat of state.seats || []) {
      console.log(`  seat ${seat.seat + 1}: ${seat.kind}/${seat.role || '-'} ${seat.playerId ? 'taken' : 'open'} connected=${seat.connected} ready=${seat.ready} deck=${short(seat.deckId)}`);
    }
    const decision = state.pendingDecision;
    console.log(decision
      ? `waiting for a decision: seat ${decision.seat + 1}, type ${decision.type}, id ${short(decision.id)}, prompt ${short(decision.prompt || decision.title || decision.text || '')}`
      : 'waiting for a decision: none');
    if (state.pendingPreview) console.log(`pending preview: seat ${state.pendingPreview.seat + 1} ${short(state.pendingPreview.type || '')}`);
    if (state.lastDecision) console.log(`last answered decision: seat ${state.lastDecision.seat + 1}, id ${short(state.lastDecision.id)}`);
    const receipts = Object.entries(state.actionReceipts || {}).map(([seat, list]) => `seat ${Number(seat) + 1}: ${list.length}`);
    if (receipts.length) console.log(`action receipts kept: ${receipts.join(', ')}`);
    // Seat 1 is the host, whose view is written with every synchronised change.
    const game = Object.values(state.views || {}).find(Boolean);
    if (game) {
      console.log(`game: turn ${game.turn}, phase ${game.phase}${game.step ? `/${game.step}` : ''}, active seat ${game.activeSeat + 1}, priority seat ${game.prioritySeat === null ? '-' : game.prioritySeat + 1}, over=${game.gameOver}, lastResortPaused=${game.lastResortPaused}`);
      for (const player of game.players || []) {
        console.log(`  ${short(player.name)} (seat ${player.seat + 1}${player.isAI ? ', bot' : ''}): life ${player.life}, hand ${player.handCount}, library ${player.libraryCount}, connected=${player.connected}`);
      }
      console.log(`  battlefield: ${(game.battlefield || []).length} card(s); stack: ${(game.stack || []).map(item => short(item.name)).join(', ') || 'empty'}`);
      const log = Array.isArray(game.log) ? game.log : [];
      for (const line of log.slice(-12)) console.log(`  log: ${short(typeof line === 'string' ? line : line.text || line.msg || JSON.stringify(line))}`);
      const known = new Set(['turn', 'phase', 'step', 'lastResortPaused', 'activeSeat', 'prioritySeat', 'gameOver', 'winnerSeat', 'players', 'battlefield', 'stack', 'log']);
      console.log(`  other view fields: ${Object.keys(game).filter(name => !known.has(name)).join(', ') || 'none'}`);
    } else {
      console.log('game: no view stored yet');
    }
  }
} catch (error) {
  console.error('Room report failed:', error.code || error.message);
  process.exitCode = 1;
} finally {
  redis.disconnect();
}
