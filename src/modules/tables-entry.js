// The menu's card for open tables. Light on purpose: the main menu loads it
// before the rules engine, and it only appears when a room server that plays
// games itself answers.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  // Asked only where the answer can be yes: a separate room server, or this
  // machine during development.
  function tablesAddress() {
    if (globalThis.document?.querySelector?.('meta[name="mtg-build"]')?.content === 'local-live') return null;
    const origin = U.liveOrigin?.() || '';
    if (origin) return `${origin}/api/ws?tables=1`;
    return location.port && ['localhost', '127.0.0.1'].includes(location.hostname) ? '/api/ws?tables=1' : null;
  }
  U.fetchPublicTables = async () => {
    const address = tablesAddress();
    if (!address) return null;
    const response = await fetch(address, { cache: 'no-store', credentials: 'omit' });
    if (response.status === 404 || !/json/.test(response.headers.get('content-type') || '')) return null;
    if (!response.ok) throw new Error('The room server did not answer.');
    const body = await response.json();
    return body?.ok && body.serverTables !== false && Array.isArray(body.tables) ? body : null;
  };

  // Seats a newcomer may take: empty ones before the start, a bot's after it.
  U.openTableSeats = table => table.seats.filter(seat => table.phase === 'lobby' ? seat.kind === 'open' : table.dropIn && seat.kind === 'bot' && !seat.lost);

  U.addPublicTablesEntry = async page => {
    const modes = page.querySelector('.lobby-modes');
    const answer = await U.fetchPublicTables().catch(() => null);
    if (!answer || !modes || !page.isConnected || modes.querySelector('.open-tables')) return;
    const waiting = answer.tables.filter(table => U.openTableSeats(table).length).length;
    const entry = document.createElement('button');
    entry.type = 'button';
    entry.className = 'lobby-mode open-tables';
    entry.innerHTML = `<img class="mode-art" src="./assets/menu/orrery.webp" alt="">${U.landingIcon('pod')}<b>Open tables</b><small>${waiting ? `${waiting} ${waiting === 1 ? 'table has' : 'tables have'} a seat for you` : 'Open one, others can join'}</small>${U.landingArrow}`;
    // On the light menu the game itself still has to load (public-entry.js).
    entry.onclick = () => U.openPublicTables ? U.openPublicTables() : U.loadPublicTables?.();
    modes.prepend(entry);
    modes.classList.add('with-tables');
  };
})();
