// One public forecast for one blocker declaration. Preview state lives here,
// outside the table. No damage events, choices, triggers or random draws run.
'use strict';
((U) => {
  U.forecastDefense = function (game, question, assignments, viewer) {
    if (game.onlinePresentation) return game.session.preview(assignments).forecast || null;
    const attackers = question.attackers;
    const defender = question.player || U.defendingPlayerV92(attackers[0]?.attacking) ||
      question.potential?.[0]?.ctrl || viewer;
    if (!defender) return null;
    const rows = {}, steps = [];
    const guards = [...new Set(assignments.map(pair => pair.blocker))];
    for (const attacker of attackers) rows[attacker.iid] = {first:0, normal:0, player:0};
    const permanents = new Map();
    const permanent = target => {
      if (!permanents.has(target)) permanents.set(target, {
        remaining:Math.max(0, (target.is?.('Battle') ? target.counters?.defense : target.counters?.loyalty) || 0),
        shields:target.counters?.shield || 0, incoming:0,
      });
      return permanents.get(target);
    };
    const review = {
      destination(source, n, hits) {
        const target = source.attacking;
        const over = source.cur.trampleOverWalkersV90 && source.kw('trample');
        if (!target || target === defender || target.combatDestinationRemoved) {
          hits.push({source, target:defender, n});
        } else if (target.zone === 'battlefield') {
          // Walkers and battles are separate destinations. A removed walker
          // only sends damage on to its controller with trample over walkers.
          const {remaining} = permanent(target);
          const trample = over && target.is?.('Planeswalker');
          if (remaining > 0) hits.push({source, target, n:trample ? Math.min(remaining, n) : n});
          if (trample && n > remaining) hits.push({source, target:defender, n:n-remaining});
        }
      },
      hit(step, source, target, n, targetState) {
        if (target !== defender && targetState) return true;
        const row = rows[source.iid];
        if (!row) return true;
        if (target === defender) row.player += n;
        else {
          const record = permanent(target);
          if (record.shields) { record.shields--; return false; }
          record.incoming += n;
        }
        row[step] += n;
        return true;
      },
      step(kind, result, life) {
        for (const record of permanents.values()) {
          record.remaining = Math.max(0,record.remaining - record.incoming);
          record.incoming = 0;
        }
        const lost = guards.filter(c => result.dead.has(c)).map(c => c.iid);
        const killed = attackers.filter(c => result.dead.has(c)).map(c => c.iid);
        steps.push({kind, life, poison:result.poison, commander:result.commanderPeak,
          damage:result.damage, gain:result.lifeGain.get(defender) || 0, lost, killed});
      },
    };
    const result = U.traceBlockDamage(game, defender, attackers, assignments, review);
    const end = steps.at(-1);
    const partners = !!game.houseRules?.sumPartnerDamage;
    const hits = defender.commanderDamage || {};
    let commander = Math.max(0,...Object.values(hits));
    if (partners) for (const player of game.players) {
      const sum = (player.commanders || []).reduce((n,c) => n + (hits[c.iid] || 0), 0);
      commander = Math.max(commander, sum);
    }
    // Numbers, flags and public combatant ids only. A Live preview never
    // includes a card definition, player object or hidden zone.
    return {defender:defender.idx, partners, before:{life:defender.life,poison:defender.poison || 0,commander},
      steps, rows, lethal:result.lethal, ...end};
  };

  // A forecast is optional. Failing to model a combat interaction must
  // never veto a legal declaration or interrupt the current question.
  U.previewDefense = function (game, question, assignments, viewer) {
    try { return U.forecastDefense(game, question, assignments, viewer); }
    catch { return null; }
  };

  U.defenseLane = function (forecast, attacker, blockers) {
    const row = forecast?.rows?.[attacker.iid];
    if (!row) return null;
    const through = row.first + row.normal;
    return {
      attackerDies:forecast.killed.includes(attacker.iid),
      dying:blockers.filter(card => forecast.lost.includes(card.iid)),
      trampleThrough:blockers.length && attacker.kw('trample') ? through : 0,
      through, playerDamage:row.player,
    };
  };
})(globalThis.MTG ||= {});
