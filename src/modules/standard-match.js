// Local Standard match state. Decks are replaced between games, never registered
// as Commander decks. Neither the bot's hand nor its draws enter match history.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function (U) {
  const copy = value => JSON.parse(JSON.stringify(value));
  function checked(list, original) {
    const result = U.StandardDecks.validate(list);
    if (!result.ok) throw new Error(result.errors.join(' '));
    if (original && !U.StandardDecks.samePool(original, result.deck))
      throw new Error('Only the cards in your original deck and sideboard can be used.');
    return result.deck;
  }

  function create({ human, opponent, bestOf = 1, difficulty = 'normal' }, random = Math.random) {
    const original = [checked(human), checked(opponent)];
    return {
      id: globalThis.crypto?.randomUUID?.() || Date.now() + '-' + random(),
      original, decks: copy(original), difficulty, bestOf: bestOf === 3 ? 3 : 1,
      scores: [0, 0], games: [], chooser: random() < 0.5 ? 0 : 1,
      phase: 'ready', startedAt: Date.now(),
    };
  }

  function begin(match, play = true) {
    if (match.phase !== 'ready') throw new Error('The match is not ready for another game.');
    // The toss winner chooses in game one. The previous loser chooses next.
    // After a drawn game, the same player chooses again. The bot prefers play.
    match.first = match.chooser === 1 || !play ? 1 : 0;
    match.phase = 'playing';
    return match.first;
  }

  function finish(match, winner, turns) {
    if (match.phase !== 'playing') return false;
    if (![null, 0, 1].includes(winner)) throw new Error('Unknown winner.');
    match.games.push({winner, turns, first: match.first});
    if (winner !== null) {
      match.scores[winner]++;
      match.chooser = 1 - winner;
    }
    match.phase = match.bestOf === 1 || match.scores.includes(2) ? 'complete' : 'sideboard';
    return true;
  }

  function board(match, list) {
    if (match.phase !== 'sideboard') throw new Error('Sideboarding is closed.');
    const yours = checked(list, match.original[0]);
    // Give the bot the same public matchup information as on the duel screen.
    // Never give it access to the human's sideboard or next-game changes.
    const opponent = U.StandardDecks.sideboard(copy(match.original[1]), {
      standardArchetype: match.original[0].standardArchetype,
      colors: match.original[0].colors?.slice(),
    });
    match.decks = [yours, checked(opponent, match.original[1])];
    match.phase = 'ready';
  }

  function summary(match) {
    const {bestOf, scores, games, phase, first, chooser, difficulty} = match;
    return {bestOf, scores: scores.slice(), games: games.length, phase, first, chooser, difficulty,
      ...(match.gauntletId && {gauntletRound:match.round}),
      decks: match.original.map(deck => deck.name)};
  }
  function label(match) {
    const number = match.games.length + Number(['playing','ready'].includes(match.phase));
    const format = match.gauntletId ? 'Gauntlet ' + match.round + '/5' : 'Standard';
    return format + ' · ' + (match.bestOf === 1 ? 'Bo1' : `G${number} · ${match.scores.join('–')}`);
  }
  function record(match) {
    if (match.phase !== 'complete') return null;
    const [wins, losses] = match.scores;
    return { id: match.id, finishedAt: Date.now(), bestOf: match.bestOf, difficulty: match.difficulty,
      decks: match.original.map(d => ({ id: d.id, name: d.name })),
      wins, losses, draws: match.games.length - wins - losses,
      result: wins === losses ? 'draw' : wins > losses ? 'win' : 'loss' };
  }
  function stats(history, deckId, bestOf, difficulty) {
    const groups = new Map();
    for (const match of history) {
      if ((deckId && match.decks[0].id !== deckId) || (bestOf && match.bestOf !== bestOf) ||
          (difficulty && match.difficulty !== difficulty)) continue;
      const [human, bot] = match.decks;
      const key = JSON.stringify([human.id || human.name, bot.id || bot.name]);
      if (!groups.has(key)) groups.set(key, { human: human.name, bot: bot.name, matches: 0,
        win: 0, loss: 0, draw: 0, gamesWon: 0, gamesLost: 0, gamesDrawn: 0 });
      const entry = groups.get(key);
      entry.matches++;
      entry[match.result]++;
      entry.gamesWon += match.wins;
      entry.gamesLost += match.losses;
      entry.gamesDrawn += match.draws;
    }
    return [...groups.values()].sort((a,b) => b.matches - a.matches || b.win - a.win);
  }
  U.StandardMatch = {create, begin, finish, board, record, summary, label, stats};
})(MTG);
