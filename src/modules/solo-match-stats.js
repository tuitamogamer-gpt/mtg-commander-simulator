// Read the same battlefield and match counters used by the rules engine.
// The returned numbers stay independent of later turns or elimination cleanup.
'use strict';
(() => {
  const U = globalThis.MTG || (globalThis.MTG = {});
  const integer = value => Number.isSafeInteger(value) ? value : 0;

  U.soloMatchStats = (game, me) => {
    const stats = {
      turns: integer(game.turnNo),
      ownTurns: integer(me.turnsStarted),
      life: integer(me.life),
      // Older checkpoints without casting history resume with a null counter.
      spells: integer(me.spellsCastThisGameV64),
      creatures: 0, lands: 0, artifacts: 0, commander: 0, tokens: 0,
    };
    for (const card of game.bf()) {
      if (card.ctrl !== me) continue;
      if (card.is('Creature')) stats.creatures++;
      if (card.is('Land')) stats.lands++;
      if (card.is('Artifact')) stats.artifacts++;
      if (card.commander && card.owner === me) stats.commander++;
      if (card.isToken) stats.tokens++;
    }
    return stats;
  };
})();
