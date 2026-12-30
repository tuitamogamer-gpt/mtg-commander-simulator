// Unpaced, seeded all-bot games use the same Commander engine as Solo.
export async function simulate(U, names, seed, { onTurn, capture = false, leaders } = {}) {
  if (!Array.isArray(names) || names.length !== 4 || new Set(names).size !== 4 ||
      !names.every(name => Object.hasOwn(U.DECKS, name)) || !Number.isSafeInteger(seed) || seed < 1)
    throw new Error('Select four different decks and a positive seed.');
  const [deck, ...rivals] = names;
  const g = U.newGame({ humanDeck:deck, humanCommanders:leaders || U.defaultCommanders(U.DECKS[deck], U.DEFS),
    aiDecks:rivals, aiStyles:rivals.map(() => 'balanced'), aiRandomCommanders:false,
    seed, paced:false, difficulty:'normal', maxTurns:200, diplomacyEnabled:false, sumPartnerDamage:false });
  if (g.players.some(p => !p.isAI)) throw new Error('The table needs four AI seats.');
  const frames = [];
  const frame = () => ({ turn:g.turnNo, seats:g.players.map(p => ({
    deck:p.deckName, out:!!p.lost, life:p.life,
    army:g.bf().filter(c => c.ctrl === p && c.is('Creature')).length,
    lands:g.bf().filter(c => c.ctrl === p && c.is('Land')).length,
  })) });
  g.onTurnCheckpoint = () => {
    if (capture && g.turnNo !== frames.at(-1)?.turn) frames.push(frame());
    onTurn?.(g.turnNo);
  };
  await g.start();
  const fallback = !!(g.aiDecisionLog?.some(e => e.fallback) || g.log.some(row => /AI V2 fallback/i.test(row.msg)));
  const limited = !g.gameOver || g.turnNo >= g.maxTurns || !!g.pendingTriggers.length;
  const result = { seed, winner:g.winner?.deckName || null, turns:g.turnNo, limited, fallback };
  if (capture) {
    if (frames.at(-1)?.turn === g.turnNo) frames.pop();
    frames.push(frame());
    result.frames = frames;
  }
  return result;
}
