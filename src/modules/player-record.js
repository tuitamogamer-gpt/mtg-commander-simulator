// Local history contains results, never hands, deck lists or room addresses.
'use strict';
(() => {
  const U = globalThis.MTG || (globalThis.MTG = {});
  const owner = () => globalThis.MTGAccount?.user?.id || 'guest';
  const key = id => 'mtg-pod-record/v1/' + encodeURIComponent(id);
  const clean = value => String(value || '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 96);
  const valid = row => row && typeof row.matchId === 'string' && row.matchId && typeof row.won === 'boolean'
    && typeof row.deck === 'string' && Number.isSafeInteger(row.turns) && row.turns > 0
    && Number.isFinite(row.seconds) && row.seconds >= 0 && Number.isFinite(row.time) && Number.isFinite(new Date(row.time).getTime());
  const read = (id = owner()) => {
    try {
      const saved = JSON.parse(localStorage.getItem(key(id)) || '[]');
      return Array.isArray(saved) ? saved.filter(valid).slice(0, 200) : [];
    } catch { return []; }
  };
  U.localMatchSummary = (records = read()) => {
    const decks = new Map();
    let wins = 0, seconds = 0, turns = 0;
    for (const row of records) {
      const deck = decks.get(row.deck) || { name: row.deck, count: 0, wins: 0 };
      deck.count++; deck.wins += Number(row.won);
      decks.set(row.deck, deck);
      wins += Number(row.won); seconds += row.seconds; turns += row.turns;
    }
    const count = records.length;
    return { count, wins, avgSeconds: count ? seconds / count : 0, avgTurns: count ? turns / count : 0,
      winRate: count ? wins / count : 0, recent: records.slice(0, 8),
      decks: [...decks.values()].sort((a, b) => b.wins - a.wins || a.count - b.count || a.name.localeCompare(b.name)) };
  };
  // Export only the visible result fields. A saved list may have a
  // user-provided name, so keep spreadsheet formulas out of text columns.
  const csv = value => {
    const text = clean(value);
    const prefix = /^\s*[=+@-]/.test(text) ? "'" : '';
    return '"' + prefix + text.replaceAll('"', '""') + '"';
  };
  U.localMatchCSV = () => [
    'finished_utc,deck,difficulty,result,table_turns,visible_seconds',
    ...read().map(row => [new Date(row.time).toISOString(), csv(row.deck), csv(row.difficulty),
      row.won ? 'win' : 'loss', row.turns, row.seconds].join(',')),
  ].join('\r\n') + '\r\n';
  U.clearLocalMatchHistory = () => localStorage.removeItem(key(owner()));

  // One visible-time clock per active table. Save time separately so restoring a
  // checkpoint tomorrow never adds a night to the duration or changes its schema.
  U.trackSoloTime = matchId => {
    let id = owner(), closed = false;
    const timesKey = () => key(id) + '/clocks';
    function clocks() {
      try {
        const list = JSON.parse(localStorage.getItem(timesKey()) || '[]');
        return Array.isArray(list) ? list.filter(x => x && typeof x.id === 'string' && Number.isFinite(x.ms) && x.ms >= 0) : [];
      } catch { return []; }
    }
    let ms = clocks().find(x => x.id === matchId)?.ms || 0;
    let started = document.hidden ? null : performance.now();
    function tick() {
      const now = performance.now();
      if (started !== null) ms += Math.max(0, now - started);
      started = document.hidden ? null : now;
    }
    function remember(done = false) {
      if (closed || owner() !== id) return;
      tick();
      const rest = clocks().filter(x => x.id !== matchId);
      if (!done) rest.unshift({ id: matchId, ms });
      try { localStorage.setItem(timesKey(), JSON.stringify(rest.slice(0, 12))); } catch {}
    }
    const pause = () => { remember(); started = null; };
    const update = () => remember();
    const stop = () => {
      closed = true;
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pagehide', pause);
      window.removeEventListener('pageshow', update);
    };
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', update);
    return {
      bind(next) { if (!closed && id === 'guest' && next && owner() === next) id = next; },
      close() { if (!closed) { remember(); stop(); } },
      finish({ deck, won, turns, difficulty }) {
        if (closed || owner() !== id) return false;
        remember(true);
        stop();
        const rows = read(id);
        if (rows.some(row => row.matchId === matchId)) return false;
        const row = { matchId, deck: clean(deck), won: !!won, turns: Math.max(1, Math.trunc(turns)),
          difficulty: clean(difficulty), seconds: Math.round(ms / 1000), time: Date.now() };
        if (!valid(row)) return false;
        try {
          localStorage.setItem(key(id), JSON.stringify([row, ...rows].slice(0, 200)));
          return true;
        } catch { return false; }
      },
    };
  };
})();
