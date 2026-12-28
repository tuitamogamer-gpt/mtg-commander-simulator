// A run owns its registered lists. Only completed games cross the boundary
// between a live StandardMatch and a saved run.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function (U) {
  const D = U.StandardDecks, M = U.StandardMatch;
  const rounds = 5, lossLimit = 2, retainedDraws = 10;
  const copy = value => JSON.parse(JSON.stringify(value));
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const settings = (bestOf, difficulty) => [1,3].includes(bestOf) && ['easy','normal','hard'].includes(difficulty);
  const phase = run => run.wins === rounds ? 'won' : run.losses === lossLimit ? 'lost' : 'active';
  const attempt = run => run.wins + run.losses + run.draws + 1;
  const matchId = (run, n) => run.id + ':' + n;

  function registered(list) {
    const {ok, deck, errors} = D.validate(list);
    if (!ok) throw new Error(errors.join(' '));
    if (typeof deck.cover !== 'string') throw new Error('Invalid deck cover.');
    for (const key of ['opening','illustration']) {
      if (typeof list[key] === 'string') deck[key] = list[key];
    }
    return deck;
  }

  function create({human, bestOf = 1, difficulty = 'normal', presets = D.presets, keepRivals = []}, random = Math.random) {
    if (!settings(bestOf,difficulty)) throw new Error('Choose a valid match length and difficulty.');
    const player = registered(human);
    // Draw a strategy first so a strategy with many decks does not crowd
    // out a smaller one. Each chosen strategy leaves the pool.
    const groups = new Map();
    for (const deck of presets) {
      if (deck.id === player.id || !D.validate(deck).ok) continue;
      const key = deck.standardArchetype;
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(deck);
    }
    if (groups.size < rounds) throw new Error('The Gauntlet needs five legal opposing strategies.');
    // Switching your deck in the preview should not undo your scouting.
    // Keep all eligible rivals, then fill any vacated spot from unused strategies.
    const field = Array.from({length:rounds}, (_,i) => {
      const rival = keepRivals[i];
      const eligible = groups.get(rival?.standardArchetype)?.find(d => d.id === rival.id);
      if (eligible) groups.delete(eligible.standardArchetype);
      return eligible;
    });
    const choices = [...groups.values()];
    const opponents = field.map(rival => {
      if (rival) return registered(rival);
      const [group] = choices.splice(Math.floor(random() * choices.length),1);
      return registered(group[Math.floor(random() * group.length)]);
    });
    const id = globalThis.crypto?.randomUUID?.() || 'run-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    return {
      version:1, id, seed:Math.floor(random() * 0x100000000), startedAt:Date.now(), finishedAt:null,
      human:player, opponents, bestOf, difficulty, phase:'active', wins:0, losses:0, draws:0,
      results:[], checkpoint:null,
    };
  }

  function fresh(run) {
    const {human, opponents, bestOf, difficulty, wins} = run;
    const n = attempt(run);
    // Restarting an unfinished game cannot reroll the toss or change the
    // match ID, even when the first game had not yet reached a checkpoint.
    const toss = U.mulberry32(run.seed - n)();
    const m = M.create({human, opponent:opponents[wins], bestOf, difficulty}, () => toss);
    return Object.assign(m,{id:matchId(run,n), gauntletId:run.id, round:wins + 1});
  }
  function match(run) {
    if (run.phase !== 'active') throw new Error('This Gauntlet is over.');
    return run.checkpoint ? copy(run.checkpoint) : fresh(run);
  }

  // Only a single-game match can be drawn. Each trimmed draw accounts
  // for exactly one deal in addition to the games we still display.
  function gameSeed(run) {
    const trimmed = Math.max(0,run.draws - retainedDraws);
    const finished = run.results.reduce((n,r) => n + r.wins + r.losses + r.draws,trimmed);
    return (run.seed + finished + (run.checkpoint?.games.length || 0)) % 0xffffffff + 1;
  }

  function sameList(a,b) {
    return a.id === b.id && a.standardArchetype === b.standardArchetype &&
      ['cards','sideboard'].every(key => Array.isArray(b[key]) && a[key].length === b[key].length &&
        a[key].every(({name,n},i) => b[key][i].name === name && b[key][i].n === n));
  }
  const sameGame = (a,b) => a.first === b.first && a.winner === b.winner && a.turns === b.turns;

  // Rebuild scores, choice of starting player and the AI sideboard from
  // public results. A checkpoint never carries a game object or player data.
  function checkedMatch(run,m) {
    if (run.phase !== 'active' || m?.gauntletId !== run.id || m.id !== matchId(run,attempt(run)) ||
        m.round !== run.wins + 1 || m.bestOf !== run.bestOf || m.difficulty !== run.difficulty ||
        !count(m.startedAt) || !Array.isArray(m.games) || !m.games.length) return null;
    const duel = fresh(run);
    duel.startedAt = m.startedAt;
    if (!duel.original.every((d,i) => sameList(d,m.original[i])) ||
        m.decks[0].id !== run.human.id || m.decks[0].standardArchetype !== run.human.standardArchetype) return null;
    for (const [i,g] of m.games.entries()) {
      if (i) M.board(duel, i === m.games.length - 1 ? m.decks[0] : duel.original[0]);
      if (!count(g.turns) || M.begin(duel,g.first === 0) !== g.first) return null;
      M.finish(duel,g.winner,g.turns);
    }
    if (duel.phase !== m.phase || duel.chooser !== m.chooser || duel.first !== m.first ||
        !duel.scores.every((n,i) => n === m.scores[i]) ||
        !duel.decks.every((d,i) => sameList(d,m.decks[i]))) return null;
    return duel;
  }

  function record(run,m) {
    const previous = run.checkpoint?.games || [];
    if (m?.games?.length !== previous.length + 1) return false;
    let duel;
    try { duel = checkedMatch(run,m); } catch { return false; }
    if (!duel || !previous.every((g,i) => sameGame(g,duel.games[i]))) return false;
    const entry = M.record(duel);
    if (!entry) {
      run.checkpoint = duel;
      return true;
    }
    run.checkpoint = null;
    const {id, result, wins, losses, draws} = entry;
    const turns = duel.games.reduce((n,g) => n + g.turns,0);
    run.results.push({id,round:duel.round,result,wins,losses,draws,turns});
    if (result === 'win') run.wins++;
    else if (result === 'loss') run.losses++;
    else {
      run.draws++;
      if (run.draws > retainedDraws) run.results.splice(run.results.findIndex(r => r.result === 'draw'),1);
    }
    run.phase = phase(run);
    if (run.phase !== 'active') run.finishedAt = entry.finishedAt;
    return true;
  }

  // Keep every decisive match. Missing attempt numbers may only be older
  // draws, and only when the full recent draw history is present.
  function history(run,data) {
    if (!Array.isArray(data) || data.length !== run.wins + run.losses + Math.min(run.draws,retainedDraws)) return null;
    const results = [];
    let wins = 0, losses = 0, draws = 0, last = 0;
    for (const r of data) {
      const n = Number(r.id.split(':').at(-1));
      if (!count(n) || r.id !== matchId(run,n) || n <= last || (draws && n !== last + 1) ||
          r.round !== wins + 1 || wins >= rounds || losses >= lossLimit ||
          ![r.wins,r.losses,r.draws,r.turns].every(count)) return null;
      if (run.bestOf === 1 ? r.wins + r.losses + r.draws !== 1 :
          Math.max(r.wins,r.losses) !== 2 || Math.min(r.wins,r.losses) >= 2) return null;
      const result = r.wins > r.losses ? 'win' : r.wins < r.losses ? 'loss' : 'draw';
      if (r.result !== result) return null;
      if (result === 'win') wins++;
      else if (result === 'loss') losses++;
      else draws++;
      last = n;
      results.push({id:r.id,round:r.round,result,wins:r.wins,losses:r.losses,draws:r.draws,turns:r.turns});
    }
    return wins === run.wins && losses === run.losses && draws === Math.min(run.draws,retainedDraws) &&
      last === attempt(run) - 1 ? results : null;
  }

  function restore(data) {
    if (data?.version !== 1 || !settings(data.bestOf,data.difficulty) || typeof data.id !== 'string' ||
        !data.id || !count(data.seed) || data.seed >= 0x100000000 || !count(data.startedAt) ||
        ![data.wins,data.losses,data.draws].every(count) || data.wins > rounds || data.losses > lossLimit ||
        data.phase !== phase(data) || (data.phase === 'active' ? data.finishedAt !== null : !count(data.finishedAt)) ||
        !Array.isArray(data.opponents) || data.opponents.length !== rounds) return null;
    try {
      const {version,id,seed,startedAt,finishedAt,bestOf,difficulty,phase,wins,losses,draws} = data;
      const human = registered(data.human);
      if (!sameList(human,data.human)) return null;
      const opponents = data.opponents.map(d => registered(D.presets.find(p => p.id === d.id)));
      if (opponents.some((d,i) => d.id === human.id || !sameList(d,data.opponents[i])) ||
          new Set(opponents.map(d => d.standardArchetype)).size !== rounds) return null;
      const run = {version,id,seed,startedAt,finishedAt,human,opponents,bestOf,difficulty,phase,wins,losses,draws,checkpoint:null};
      run.results = history(run,data.results);
      if (!run.results) return null;
      if (data.checkpoint != null) {
        run.checkpoint = checkedMatch(run,data.checkpoint);
        if (run.checkpoint?.phase !== 'sideboard') return null;
      }
      return run;
    } catch { return null; }
  }

  U.StandardGauntlet = {create, match, record, restore, gameSeed};
})(MTG);
