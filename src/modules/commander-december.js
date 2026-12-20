'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});

// Native scripts for the two cards made legal in Commander on December 14, 2026.
(function (M) {
  function define(name, script) {
    const marker = M.SCRIPTS[name];
    if (marker?.oracleBatch !== 'manual-commander-2026-12') throw new Error(name + ': missing manual batch');
    Object.assign(marker, script);
  }

  define('Griselbrand', {
    abilities: [{
      label: 'Pay 7 life: Draw seven cards',
      cost: {life: 7},
      run: ctx => ctx.g.draw(ctx.you, 7, ctx.src),
      aiScore: (game, card, player) => player.life > 14 && player.library.length >= 7 && player.hand.length < 5 ? 7 : 0,
    }],
  });

  // Choose exactly one target per opponent who controls a legal permanent.
  // Bind at announcement so copies, protection and the trigger controller use
  // the same target rules as the engine's normal resolution checks.
  const target = M.T.permanent((game, card, player) => card.ctrl !== player && !card.is('Creature'), {
    prompt: 'Choose one noncreature permanent for each opponent',
    distinctCtrl: true, oracleControllerAtSelectionV20: true, oracleTargetActionV20: 'ability',
    aiHint: {goal: 'removal'},
  });
  function bindTargets({g, src, you}) {
    const pool = g.legalTargets(target, src, you);
    const count = new Set(pool.map(card => card.ctrl)).size;
    return {...target, count, min: count};
  }

  async function destroyAndSearch(ctx) {
    const {g, src, you} = ctx;
    const n = await g.destroyMany(ctx.targets.flat().filter(Boolean), {source: src});
    const helpers = M.OracleV20.helpers;
    await M.OracleV8Library.search(ctx, {
      n, upTo: true, filter: {what: 'land', subtype: 'Forest'},
      placements: [{n: 'all', destination: 'battlefield', tapped: true}],
    }, {target: helpers.genericTargetSpec, amount: helpers.genericAmount}, you, you, {});
  }

  define('Sylvan Primordial', {
    triggers: [M.FDC.enterTrigger('Destroy opposing noncreature permanents and find Forests', destroyAndSearch, {
      targets: [{...target, bindOracleContext: bindTargets}],
    })],
  });
})(MTG);
