// One Commander table played by the room server instead of a host's browser.
// The rules, the bots and the Live contract are the page's own; this file
// decides who answers for a seat: its player, or a bot covering it.
const REVIEWS = new Set(['threatAlert', 'cardReveal', 'combatReview', 'effectReview', 'manualResolve', 'diplomacyReview']);
// Unanswered questions in a row before a bot keeps the seat for a player who
// is still connected.
const IDLE_LIMIT = 2;

// A seat's deck stops the start. The lobby shows the text and that seat is
// no longer marked ready.
export class TableProblem extends Error {
  constructor(message, seat = null) { super(message); this.seat = seat; }
}

const played = seat => seat?.kind === 'human' && !!seat.occupied && !seat.botHeld;

export async function prepareTable(MTG, view) {
  if (view.seats.some(seat => seat.deckRecord)) await MTG.ensureFullCatalog();
  for (const seat of view.seats) {
    if (seat.deckRecord) {
      const adopted = MTG.adoptImportedDeckRecord(seat.deckRecord);
      if (!adopted.ok) throw new TableProblem(`${seat.name}'s deck cannot be built: ${adopted.error}`, seat.seat);
    }
    const deck = MTG.DECKS[seat.deckId];
    if (!deck) throw new TableProblem(`${seat.name}'s deck is not available on this server. Choose another one.`, seat.seat);
    if (view.settings.bracket) {
      const problems = MTG.bracketProblems(MTG.deckTableReport(deck), view.settings.bracket);
      if (problems.length) throw new TableProblem(`${seat.name}'s deck does not fit ${MTG.bracketLabel(view.settings.bracket)}. ${problems[0]}.`, seat.seat);
    }
  }
}

// `client` is the room as the engine sees it: current(), subscribe(), dispatch().
// `save` continues an earlier table from its last saved turn.
export async function createTableGame(MTG, { client, save = null, onCheckpoint = () => {}, paced = true, now = Date.now }) {
  const view = client.current();
  await prepareTable(MTG, view);
  const bridge = MTG.onlineHostBridge(client, { server: true });
  const seatOf = index => client.current().seats.find(seat => seat.seat === index);
  const clock = view.settings.clock || 0;
  let game = null, asked = null, syncTimer = null, syncDirty = false, syncing = null, finished = false;

  // With nobody at the table the bots do not play on alone.
  const someoneHere = () => {
    const here = room => room.phase === 'running' && room.seats.some(seat => played(seat) && seat.connected);
    if (here(client.current())) return null;
    return new Promise(resolve => {
      const stop = client.subscribe(room => { if (here(room)) { queueMicrotask(() => stop()); resolve(); } });
    });
  };

  const settleSeats = () => {
    if (!game) return;
    for (const player of game.players) {
      const seat = seatOf(player.onlineSeat);
      player.isAI = !played(seat);
      if (player.isAI) player.manualMana = false;
      player.onlineConnected = seat.kind === 'bot' || seat.connected;
      if (seat.name) player.name = seat.name;
    }
    game._human = undefined;
  };

  const controllerFor = player => {
    const index = player.onlineSeat;
    const bot = new MTG.AIController(player, { difficulty: 'normal', style: seatOf(index).aiStyle || 'balanced' });
    const remote = MTG.remoteControllerFor(player, {
      requestDecision(payload) {
        payload.descriptor.clock = asked.deadline ? Math.max(1, Math.round((asked.deadline - now()) / 1000)) : undefined;
        return bridge.requestDecision(payload);
      },
    });
    let idle = 0;
    const answerForBot = async (g, question) => {
      if (REVIEWS.has(question.type)) return null;
      if (question.type === 'chooseManaSources') return { auto: true };
      return bot.decide(g, question);
    };
    return {
      async decide(g, question) {
        await someoneHere();
        if (!played(seatOf(index))) return answerForBot(g, question);
        const mine = asked = { seat: index, deadline: clock ? now() + clock * 1000 : 0 };
        const timer = clock ? setTimeout(() => bridge.abandonDecision('idle'), clock * 1000) : null;
        try {
          const answer = await remote.decide(g, question);
          idle = 0;
          return answer;
        } catch (error) {
          if (!error?.handover) throw error;
          // One slow answer is played for them. Not being there twice in a
          // row hands the seat to the bot until they press "take it back".
          if (error.handover === 'idle' && ++idle >= IDLE_LIMIT) {
            idle = 0;
            await client.dispatch({ type: 'seatToBot', seat: index }).catch(() => {});
          }
          return answerForBot(g, question);
        } finally {
          clearTimeout(timer);
          if (asked === mine) asked = null;
        }
      },
    };
  };

  const sync = async () => {
    syncDirty = false;
    try { await bridge.syncGame(game); }
    catch (error) { if (!finished && client.current().phase === 'running') console.error('Table snapshot failed:', error.message); }
  };
  const queueSync = () => {
    syncDirty = true;
    if (syncTimer || syncing || finished || !game) return;
    syncTimer = setTimeout(async () => {
      syncTimer = null;
      syncing = sync();
      await syncing;
      syncing = null;
      if (syncDirty) queueSync();
    }, 200);
  };

  const spec = seat => ({ onlineSeat: seat.seat, deck: seat.deckId, name: seat.name, commanders: seat.commanderNames, controller: controllerFor });
  const [first, ...rest] = view.seats;
  game = MTG.newGame({
    humanDeck: first.deckId, humanName: first.name, humanCommanders: first.commanderNames?.length ? first.commanderNames : undefined,
    humanController: controllerFor, remoteHumans: rest.map(spec), aiDecks: [], aiStyles: [],
    sumPartnerDamage: !!view.settings.sumPartnerDamage, diplomacyEnabled: false,
    seed: String(view.settings.seed), maxTurns: 200, paced,
    onEvent: event => { if (!game) return; MTG.recordOnlineEvent(game, event); queueSync(); },
  });
  settleSeats();

  const watching = client.subscribe(room => {
    settleSeats();
    if (asked && !played(room.seats.find(seat => seat.seat === asked.seat))) bridge.abandonDecision('away');
    queueSyncForNewcomers(room);
  });
  // Someone who just sat down has no board until the next snapshot.
  function queueSyncForNewcomers(room) {
    if (['takeSeat', 'leaveSeat', 'seatToBot', 'resumeSeat', 'connected'].includes(room.lastEvent?.type)) queueSync();
  }

  bridge.setManualActionHandler(async request => {
    const actor = game.players.find(player => player.onlineSeat === request.seat && !player.isAI);
    if (!actor) throw new Error('That seat has no player.');
    const action = request.action || {};
    let result;
    if (action.type === 'setPause') {
      game.setLastResortPaused(!!action.value);
      game.lastResortLog(actor, action.value ? 'opened recovery mode' : 'finished recovery mode');
      result = { ok: true, text: action.value ? 'Last Resort active.' : 'Recovery finished.' };
    } else {
      if (!game.lastResortPaused) throw new Error('Enable Last Resort before sending a correction.');
      result = game.applyLastResortAction(actor, action);
    }
    await bridge.syncGame(game);
    return result;
  });

  game.onTurnCheckpoint = () => {
    const state = MTG.captureGameState(game);
    if (state) onCheckpoint({ version: 1, seed: view.settings.seed, turn: game.turnNo, decks: view.seats.map(seat => seat.deckId), state });
  };

  const fits = save?.version === 1 && save.seed === view.settings.seed && save.state &&
    JSON.stringify(save.decks) === JSON.stringify(view.seats.map(seat => seat.deckId));
  return {
    game, bridge,
    async play() {
      await bridge.syncGame(game);
      if (fits) {
        MTG.restoreGameState(game, save.state);
        settleSeats();
        await MTG.resumeGame(game);
      } else await game.start();
      finished = true;
      clearTimeout(syncTimer);
      await syncing;
      // Everybody gets the last board before the room is closed.
      await bridge.syncGame(game);
      await client.dispatch({ type: 'finish', winnerSeat: game.winner?.onlineSeat ?? null });
      watching();
      return game;
    },
  };
}
