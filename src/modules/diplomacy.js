// ===== diplomacy.js =====
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  const G = MTG.Game.prototype;
  const UNLOCK_ROUNDS = 3;
  const PROTECTION_TYPES = new Set(['no_attack', 'no_target_player', 'protect_permanent', 'let_resolve', 'amnesty']);
  const COMBAT_TYPES = new Set(['no_attack', 'pressure_player']);
  const ORDINARY_TYPES = new Set(['no_attack', 'no_target_player', 'protect_permanent', 'let_resolve', 'pressure_player']);
  const TURN_TYPES = new Set(['no_target_player', 'protect_permanent', 'remove_permanent',
    'amnesty', 'vassal_pledge']);
  // Ordinary diplomacy trades small, symmetric promises. A player one turn from
  // elimination has nothing small left to trade, so a separate, strictly gated
  // set of much larger promises unlocks for them. Every condition that opens it
  // is public and countable from the board: no bot reads a hand to decide that
  // someone is about to die.
  const LAST_STAND_REQUEST_TYPES = new Set(['amnesty']);
  // Diplomacy constrains choices; it cannot create a sacrifice cost or effect.
  const LAST_STAND_OFFER_TYPES = new Set(['vassal_pledge', 'crusade_pledge']);
  // Promises that stop their actor from attacking someone, and promises that
  // commit their actor to attacking someone. The two families cannot overlap.
  const SHIELD_TYPES = new Set(['no_attack', 'amnesty', 'vassal_pledge']);
  const AGGRESSION_TYPES = new Set(['pressure_player', 'crusade_pledge']);
  const VASSAL_TURNS = 2;
  const CRUSADE_COMBATS = 2;
  const LAST_STAND_PER_ROUND = 2;

  const REASONS = {
    disabled: 'Diplomacy & Politics is disabled for this game.',
    locked: 'Diplomacy unlocks once every active player has started turn 3.',
    headsup: 'Diplomacy ends when only two players remain.',
    activePair: 'These players already have an active agreement.',
    shield: 'A player can benefit from only one combat-immunity agreement at a time.',
    leader: 'The leading threat cannot buy protection from the table.',
    pressure: 'A third player may be pressured only when they are the objective runaway threat.',
    rate: 'You have used both proposals for this table round.',
    pairRate: 'You may make only one proposal to the same bot per table round.',
    unchanged: 'This player already declined a deal and the public board has not meaningfully changed.',
    pending: 'The table already has an unanswered bot proposal.',
    empty: 'A promise must have a visible, meaningful effect on the current game.',
    conflict: 'That promise conflicts with another active agreement.',
    invalid: 'That agreement is no longer legal or measurable.',
    oneSided: 'The exchange is too one-sided.',
    unsafe: 'The deal would help the leading threat too much.',
    unsafeAttack: 'That attack promise is available only while a tactically sound attack exists; a certain free block does not count.',
    notDesperate: 'A last stand opens only while the public board says you are about to be eliminated.',
    lastStandRate: 'You have used both last stands for this table round.',
    lastStandPair: 'You have already begged this player during this table round.',
    lastStandShape: 'A last stand asks for amnesty and offers a two-turn restraint or a two-combat attack pledge.',
    retiredTribute: 'This old sacrifice agreement is void: a deal cannot authorize sacrificing a permanent.',
  };

  function state(game) {
    return game && game.diplomacy && game.diplomacy.enabled ? game.diplomacy : null;
  }

  function player(game, id) {
    return game.players.find(candidate => candidate.idx === Number(id)) || null;
  }

  function defenderOf(target) {
    return MTG.defendingPlayerV92(target);
  }

  function activePlayers(game) {
    return game.players.filter(candidate => !candidate.lost);
  }

  function completedRounds(game) {
    const alive = activePlayers(game);
    if (!alive.length) return 0;
    return Math.min(...alive.map(candidate => candidate.turnsStarted || 0));
  }

  function status(game) {
    const d = state(game);
    if (!d) return { enabled: false, unlocked: false, reason: REASONS.disabled, rounds: 0, unlockRounds: UNLOCK_ROUNDS };
    const alive = activePlayers(game);
    const rounds = completedRounds(game);
    if (alive.length <= 2) return { enabled: true, unlocked: false, reason: REASONS.headsup, rounds, unlockRounds: UNLOCK_ROUNDS };
    if (rounds < UNLOCK_ROUNDS) return { enabled: true, unlocked: false, reason: REASONS.locked, rounds, unlockRounds: UNLOCK_ROUNDS };
    return { enabled: true, unlocked: true, reason: '', rounds, unlockRounds: UNLOCK_ROUNDS };
  }

  function threatRows(game) {
    return (U.threatTable ? U.threatTable(game) : activePlayers(game).map(candidate => ({ p: candidate, score: candidate.life })))
      .filter(row => row.p && !row.p.lost);
  }

  function runawayThreat(game) {
    const rows = threatRows(game);
    if (rows.length < 3) return null;
    const first = rows[0], second = rows[1];
    const gap = first.score - second.score;
    return gap >= Math.max(15, Math.max(1, second.score) * 0.2) ? first : null;
  }

  function publicPermanentValue(game, card) {
    if (!card || card.zone !== 'battlefield') return 0;
    let value = 1 + (card.commander ? 5 : 0) + (card.is('Planeswalker') ? 5 : 0);
    if (card.is('Creature')) value += Math.max(0, card.power || 0) * 0.8 + Math.max(0, card.toughness || 0) * 0.25;
    const oracle = String(card.def && card.def.oracle || '').toLowerCase();
    if (/whenever|at the beginning/.test(oracle)) value += 2;
    if (/draw|create .*token|search your library/.test(oracle)) value += 1.5;
    if (card.def && card.def.mana) value += 0.6;
    return value;
  }

  function visibleAttackPower(game, actor, beneficiary) {
    return game.creatures(actor).filter(card => !card.tapped && (!card.sick || card.kw('haste')) && game.canAttackAtAll(card))
      .reduce((sum, card) => {
        const canReach = !beneficiary || game.canAttackTarget(card, beneficiary);
        return sum + (canReach ? Math.max(0, game.dmgAmount(card, 'normal')) : 0);
      }, 0);
  }

  function pressureAttackOpportunity(game, actor, target) {
    if (!actor || !target || actor === target || actor.lost || target.lost) return { safe: false, attackers: [], expectedDamage: 0, bestScore: -Infinity };
    const attackers = game.creatures(actor).filter(card => {
      const committed = defenderOf(card.attacking) === target;
      return committed || (!card.tapped && !card.cur.cantAttack && (!card.sick || card.kw('haste')) &&
        game.canAttackAtAll(card) && game.canAttackTarget(card, target) &&
        (!game.diplomacyAttackBlocked || !game.diplomacyAttackBlocked(actor, target)));
    })
      .map(card => {
        const committed = defenderOf(card.attacking) === target;
        const assessment = U.assessAttackAssignment
          ? U.assessAttackAssignment(game, actor, card, target, 0)
          : { score: Math.max(0, game.dmgAmount(card, 'normal')), freeBlock: false,
              expectedDamage: Math.max(0, game.dmgAmount(card, 'normal')), dealsDamage: true };
        return { card, assessment, committed };
      })
      // A legal attack is not enough. The deal may bind this player only when
      // the shared combat model says the attack is meaningful and the defender
      // cannot simply kill the attacker with a blocker that survives for free.
      .filter(entry => entry.committed || (!entry.assessment.freeBlock && entry.assessment.dealsDamage &&
        (entry.assessment.score >= 0.75 || entry.assessment.lethal || entry.assessment.commanderLethal)))
      .sort((a, b) => b.assessment.score - a.assessment.score || a.card.iid - b.card.iid);
    return {
      safe: attackers.length > 0,
      attackers: attackers.map(entry => entry.card),
      expectedDamage: attackers.length ? attackers[0].assessment.expectedDamage : 0,
      bestScore: attackers.length ? attackers[0].assessment.score : -Infinity,
      blocked: attackers.length ? attackers[0].assessment.blockable : false,
    };
  }

  function untappedBlockers(game, defender) {
    return game.creatures(defender).filter(card => !card.tapped && !(card.cur && card.cur.cantBlock)).length;
  }

  // Damage the table can push through even if every untapped creature the
  // player controls eats the single biggest attacker it can reach. This is the
  // defender's best case, so clearing their life total means the board really
  // is lethal, not merely large.
  function unblockableIncoming(game, target, opponents = activePlayers(game)) {
    const shots = [];
    for (const opponent of opponents) {
      if (opponent === target) continue;
      if (game.diplomacyAttackBlocked && game.diplomacyAttackBlocked(opponent, target)) continue;
      for (const card of game.creatures(opponent)) {
        if (card.tapped || (card.sick && !card.kw('haste')) || !game.canAttackAtAll(card) || !game.canAttackTarget(card, target)) continue;
        shots.push(Math.max(0, game.dmgAmount(card, 'normal')));
      }
    }
    shots.sort((a, b) => b - a);
    return shots.slice(untappedBlockers(game, target)).reduce((sum, amount) => sum + amount, 0);
  }

  function commanderDamageTaken(game, target) {
    return Object.values(target.commanderDamage || {}).reduce((worst, amount) => Math.max(worst, amount || 0), 0);
  }

  function lastStandSignals(game, actor) {
    const signals = [];
    if (!actor || actor.lost) return signals;
    // The same sentences are shown to the player who is dying and to the player
    // being begged, so they carry their own subject.
    const self = actor.name === 'You';
    const who = self ? 'you' : actor.name;
    const whose = self ? 'your' : `${actor.name}’s`;
    const is = self ? 'are' : 'is';
    const have = self ? 'have' : 'has';
    const lethal = unblockableIncoming(game, actor);
    const lethalBoard = lethal >= actor.life;
    if (lethalBoard) signals.push(`the table can push ${lethal} damage through ${whose} blockers and ${who} ${is} at ${actor.life}`);
    const floor = Math.max(5, Math.round((actor.startingLife || 40) * 0.15));
    // The life total is already in the sentence above; do not say it twice.
    if (!lethalBoard && actor.life <= floor) signals.push(`${who} ${is} at ${actor.life} life`);
    const commander = commanderDamageTaken(game, actor);
    if (commander >= 16) signals.push(`${who} ${have} taken ${commander} commander damage from one commander`);
    if ((actor.poison || 0) >= 7) signals.push(`${who} ${have} ${actor.poison} poison counters`);
    // An empty library is just as fatal, but no promise anyone can make stops
    // the draw, so it never unlocks a last stand.
    return signals;
  }

  function lastStandStatus(game, actor) {
    const d = state(game), st = status(game);
    if (!d) return { eligible: false, reason: REASONS.disabled, signals: [], used: 0, remaining: 0 };
    if (!st.unlocked) return { eligible: false, reason: st.reason, signals: [], used: 0, remaining: 0 };
    if (!actor || actor.lost) return { eligible: false, reason: REASONS.invalid, signals: [], used: 0, remaining: 0 };
    const round = roundKey(game, actor);
    const used = d.lastStandCounts[round] || 0;
    const remaining = Math.max(0, LAST_STAND_PER_ROUND - used);
    const runaway = runawayThreat(game);
    if (runaway && runaway.p === actor)
      return { eligible: false, reason: REASONS.leader, signals: [], used, remaining };
    const signals = lastStandSignals(game, actor);
    if (!signals.length) return { eligible: false, reason: REASONS.notDesperate, signals, used, remaining };
    if (!remaining) return { eligible: false, reason: REASONS.lastStandRate, signals, used, remaining };
    return { eligible: true, reason: '', signals, used, remaining };
  }

  function crusadeTarget(game, actor, beneficiary) {
    const leader = runawayThreat(game);
    if (!leader || leader.p === actor || leader.p === beneficiary) return null;
    return pressureAttackOpportunity(game, actor, leader.p).safe ? leader.p : null;
  }

  function lastStandOptions(game, actor, beneficiary) {
    const gate = lastStandStatus(game, actor);
    if (!gate.eligible || !beneficiary || beneficiary === actor || beneficiary.lost) {
      return { eligible: false, reason: gate.reason || REASONS.invalid, signals: gate.signals, requests: [], offers: [] };
    }
    // The same two limits the proposal itself enforces, so the button and the
    // composer never offer a deal that will be refused on sending.
    if (hasPairContract(game, actor, beneficiary))
      return { eligible: false, reason: REASONS.activePair, signals: gate.signals, requests: [], offers: [] };
    if (state(game).lastStandPairs[`${roundKey(game, actor)}:${beneficiary.idx}`])
      return { eligible: false, reason: REASONS.lastStandPair, signals: gate.signals, requests: [], offers: [] };
    if (state(game).rejectedPairs[pairKey(actor, beneficiary)] === boardSignature(game))
      return { eligible: false, reason: REASONS.unchanged, signals: gate.signals, requests: [], offers: [] };
    // The request is a promise the other player makes, so it is built from
    // their side: they are its actor and the desperate player its beneficiary.
    const requests = [{
      key: `amnesty:${actor.idx}`, type: 'amnesty',
      label: optionLabel(game, beneficiary, actor, 'amnesty'),
    }];
    const offers = [{
      key: `vassal_pledge:${beneficiary.idx}`, type: 'vassal_pledge',
      label: optionLabel(game, actor, beneficiary, 'vassal_pledge'),
    }];
    const crusade = crusadeTarget(game, actor, beneficiary);
    if (crusade) {
      offers.push({
        key: `crusade_pledge:${crusade.idx}`, type: 'crusade_pledge', targetPlayerId: crusade.idx,
        label: optionLabel(game, actor, beneficiary, 'crusade_pledge', crusade),
      });
    }
    let reason = REASONS.invalid;
    const available = offers.filter(option => {
      const check = validateProposal(game, {
        fromId: actor.idx, toId: beneficiary.idx, lastStand: true,
        request: buildClause(game, beneficiary, actor, requests[0].key),
        offer: buildClause(game, actor, beneficiary, option.key),
      }, { botInitiated: true });
      if (!check.ok) reason = check.reason;
      return check.ok;
    });
    return { eligible: available.length > 0, reason: available.length ? '' : reason, signals: gate.signals,
      requests: available.length ? requests : [], offers: available, remaining: gate.remaining };
  }

  function boardSignature(game) {
    return JSON.stringify({
      alive: activePlayers(game).map(candidate => [candidate.idx, candidate.life, candidate.poison || 0,
        Object.entries(candidate.commanderDamage || {}).sort()]),
      battlefield: game.bf().map(card => [card.iid, card.zoneVersion || 0, card.name, card.ctrl && card.ctrl.idx, card.tapped, card.sick,
        card.is('Creature') ? card.power : null, card.is('Creature') ? card.toughness : null,
        Object.entries(card.counters || {}).filter(([, amount]) => amount > 0).sort()]).sort((a, b) => a[0] - b[0]),
      stack: game.stack.map(item => [item.kind, item.name, item.ctrl && item.ctrl.idx]),
    });
  }

  function pairKey(a, b) {
    return [a.idx, b.idx].sort((x, y) => x - y).join(':');
  }

  function roundKey(game, from) {
    return `${completedRounds(game)}:${from.idx}`;
  }

  function stackKey(game, item) {
    const d = state(game);
    if (!item || !d) return '';
    if (!item._diplomacyId) item._diplomacyId = `stack-${d.nextStackId++}`;
    return item._diplomacyId;
  }

  function stackByKey(game, key) {
    return game.stack.find(item => stackKey(game, item) === key) || null;
  }

  function clauseTargetName(game, clause) {
    if (clause.type === 'protect_permanent') return game.byIid(clause.targetCardId)?.name || clause.targetName || 'the named permanent';
    if (clause.type === 'remove_permanent') return game.byIid(clause.targetCardId)?.name || clause.targetName || 'the named threat';
    if (clause.type === 'let_resolve') return stackByKey(game, clause.stackId)?.name || clause.targetName || 'the named stack object';
    if (clause.type === 'pressure_player') return player(game, clause.targetPlayerId)?.name || 'the leading threat';
    if (clause.type === 'crusade_pledge') return player(game, clause.targetPlayerId)?.name || 'the leading threat';
    return player(game, clause.beneficiaryId)?.name || 'that player';
  }

  function clauseLabel(game, clause) {
    const actor = player(game, clause.actorId);
    const beneficiary = player(game, clause.beneficiaryId);
    const actorName = actor ? actor.name : 'A player';
    const beneficiaryName = beneficiary ? beneficiary.name : 'the other player';
    const actorPossessive = actorName === 'You' ? 'your' : `${actorName}’s`;
    if (clause.type === 'no_attack') return `${actorName} will not voluntarily attack ${beneficiaryName} during ${actorPossessive} next combat.`;
    if (clause.type === 'no_target_player') return `${actorName} will not choose ${beneficiaryName} or their permanents as harmful targets through ${actorPossessive} next turn.`;
    if (clause.type === 'protect_permanent') return `${actorName} will not choose ${clauseTargetName(game, clause)} as a harmful target through ${actorPossessive} next turn.`;
    if (clause.type === 'let_resolve') return `${actorName} will not counter or harmfully target ${clauseTargetName(game, clause)} on the stack.`;
    if (clause.type === 'pressure_player') return `${actorName} will make a tactically sound attack on ${clauseTargetName(game, clause)} during ${actorPossessive} next combat, if one remains available; a certain free block never counts as able.`;
    if (clause.type === 'remove_permanent') return `${actorName} will cast ${clause.sourceName || 'the announced removal spell'} targeting ${clauseTargetName(game, clause)} by the end of ${actorPossessive} next turn.`;
    if (clause.type === 'amnesty') return `${actorName} will not attack ${beneficiaryName} and will not choose ${beneficiaryName} or their permanents as harmful targets through ${actorPossessive} next turn.`;
    if (clause.type === 'vassal_pledge') return `${actorName} will not attack ${beneficiaryName} and will not choose ${beneficiaryName} or their permanents as harmful targets through ${actorPossessive} next two turns.`;
    if (clause.type === 'tribute_permanent') return `Retired sacrifice promise for ${clause.targetName || 'a permanent'} (no legal sacrifice effect).`;
    if (clause.type === 'crusade_pledge') return `${actorName} will make a tactically sound attack on ${clauseTargetName(game, clause)} in each of ${actorPossessive} next two combats, whenever one remains available.`;
    if (clause.type === 'choice_vote') {
      const action = clause.state === 'fulfilled' ? 'voted' : 'will vote';
      return `${actorName} ${action} for ${clause.choiceLabel || clause.choiceKey || 'the requested option'} on ${clause.sourceName || 'the public choice'}.`;
    }
    return `${actorName} made a short-term commitment to ${beneficiaryName}.`;
  }

  function optionLabel(game, actor, beneficiary, type, target) {
    if (type === 'no_attack') return `Do not attack ${beneficiary.name} during your next combat`;
    if (type === 'no_target_player') return `Do not harmfully target ${beneficiary.name} or their permanents through your next turn`;
    if (type === 'protect_permanent') return `Do not harmfully target ${target.name} through your next turn`;
    if (type === 'let_resolve') return `Let ${target.name} resolve`;
    if (type === 'pressure_player') return `Make a tactically sound attack on ${target.name} next combat, if one remains available`;
    // The player's own seat is called "You", so a label about them has to read
    // as second person or it turns into "do not attack You".
    const who = beneficiary.name === 'You' ? 'you' : beneficiary.name;
    const whose = beneficiary.name === 'You' ? 'your' : `${beneficiary.name}’s`;
    if (type === 'amnesty') return `No attacks and no harmful targeting of ${who} or ${whose} permanents through your next turn`;
    if (type === 'vassal_pledge') return `No attacks and no harmful targeting of ${who} or ${whose} permanents through your next two turns`;
    if (type === 'crusade_pledge') return `Attack ${target.name} in each of your next two combats, whenever a sound attack exists`;
    return 'Short-term promise';
  }

  function clauseOptions(game, actor, beneficiary) {
    const d = state(game);
    if (!d || !actor || !beneficiary || actor === beneficiary || actor.lost || beneficiary.lost) return [];
    const out = [];
    if (visibleAttackPower(game, actor, beneficiary) > 0) {
      out.push({ key: `no_attack:${beneficiary.idx}`, type: 'no_attack', label: optionLabel(game, actor, beneficiary, 'no_attack') });
    }
    out.push({ key: `no_target_player:${beneficiary.idx}`, type: 'no_target_player', label: optionLabel(game, actor, beneficiary, 'no_target_player') });
    game.bf().filter(card => card.ctrl === beneficiary && !card.is('Land'))
      .sort((a, b) => publicPermanentValue(game, b) - publicPermanentValue(game, a) || a.iid - b.iid)
      .slice(0, 5)
      .forEach(card => out.push({
        key: `protect_permanent:${card.iid}`, type: 'protect_permanent', targetCardId: card.iid,
        label: optionLabel(game, actor, beneficiary, 'protect_permanent', card),
      }));
    game.stack.filter(item => item.ctrl === beneficiary).slice().reverse().forEach(item => out.push({
      key: `let_resolve:${stackKey(game, item)}`, type: 'let_resolve', stackId: stackKey(game, item),
      label: optionLabel(game, actor, beneficiary, 'let_resolve', item),
    }));
    const runaway = runawayThreat(game);
    if (runaway && runaway.p !== actor && runaway.p !== beneficiary && pressureAttackOpportunity(game, actor, runaway.p).safe) {
      out.push({
        key: `pressure_player:${runaway.p.idx}`, type: 'pressure_player', targetPlayerId: runaway.p.idx,
        label: optionLabel(game, actor, beneficiary, 'pressure_player', runaway.p),
      });
    }
    return out;
  }

  function clauseFromKey(game, actor, beneficiary, key) {
    return clauseOptions(game, actor, beneficiary).find(option => option.key === key)
      ? buildClause(game, actor, beneficiary, key) : null;
  }

  function buildClause(game, actor, beneficiary, key) {
    const split = String(key || '').indexOf(':');
    if (split < 1) return null;
    const type = key.slice(0, split), raw = key.slice(split + 1);
    const clause = { type, actorId: actor.idx, beneficiaryId: beneficiary.idx, state: 'proposed' };
    if (type === 'no_attack' || type === 'no_target_player') {
      if (Number(raw) !== beneficiary.idx) return null;
    } else if (type === 'protect_permanent') {
      const card = game.byIid(Number(raw));
      if (!card || card.zone !== 'battlefield' || card.ctrl !== beneficiary) return null;
      clause.targetCardId = card.iid; clause.targetName = card.name; clause.targetControllerId = beneficiary.idx;
      clause.targetZoneVersion = card.zoneVersion || 0;
    } else if (type === 'let_resolve') {
      const item = stackByKey(game, raw);
      if (!item || item.ctrl !== beneficiary) return null;
      clause.stackId = raw; clause.targetName = item.name;
    } else if (type === 'pressure_player') {
      const target = player(game, Number(raw));
      if (!target || target === actor || target === beneficiary || target.lost) return null;
      clause.targetPlayerId = target.idx;
    } else if (type === 'amnesty') {
      if (Number(raw) !== beneficiary.idx) return null;
      clause.turnsSpan = 1;
    } else if (type === 'vassal_pledge') {
      if (Number(raw) !== beneficiary.idx) return null;
      clause.turnsSpan = VASSAL_TURNS;
    } else if (type === 'crusade_pledge') {
      const target = player(game, Number(raw));
      if (!target || target === actor || target === beneficiary || target.lost) return null;
      clause.targetPlayerId = target.idx;
      clause.combatsRemaining = CRUSADE_COMBATS;
    } else return null;
    return clause;
  }

  function activeContracts(game) {
    const d = state(game);
    return d ? d.contracts.filter(contract => contract.status === 'active') : [];
  }

  function activeClauses(game, predicate) {
    return activeContracts(game).flatMap(contract => contract.clauses.map(clause => ({ contract, clause })))
      .filter(entry => entry.clause.state === 'active' && (!predicate || predicate(entry.clause, entry.contract)));
  }

  function hasPairContract(game, a, b) {
    const key = pairKey(a, b);
    return activeContracts(game).some(contract => contract.pairKey === key ||
      (contract.participantIds || []).includes(a.idx) && (contract.participantIds || []).includes(b.idx));
  }

  function promiseConflict(game, clause) {
    return activeClauses(game).some(({ clause: current }) => {
      if (current.actorId !== clause.actorId) return false;
      // One player cannot promise both to spare and to attack the same player.
      if (SHIELD_TYPES.has(current.type) && AGGRESSION_TYPES.has(clause.type) && current.beneficiaryId === clause.targetPlayerId) return true;
      if (AGGRESSION_TYPES.has(current.type) && SHIELD_TYPES.has(clause.type) && current.targetPlayerId === clause.beneficiaryId) return true;
      return false;
    });
  }

  function namedPermanent(game, clause) {
    const card = game.byIid(clause.targetCardId);
    return card && card.zone === 'battlefield' && card.ctrl?.idx === clause.targetControllerId &&
      (clause.targetZoneVersion === undefined || (card.zoneVersion || 0) === clause.targetZoneVersion) ? card : null;
  }

  function validateProposal(game, proposal, opts = {}) {
    const d = state(game), st = status(game);
    if (!d) return { ok: false, reason: REASONS.disabled };
    if (!st.unlocked) return { ok: false, reason: st.reason };
    const from = player(game, proposal.fromId), to = player(game, proposal.toId);
    if (!from || !to || from === to || from.lost || to.lost) return { ok: false, reason: REASONS.invalid };
    if (hasPairContract(game, from, to)) return { ok: false, reason: REASONS.activePair };
    const request = proposal.request, offer = proposal.offer;
    if (!request || !offer || request.actorId !== to.idx || request.beneficiaryId !== from.idx ||
      offer.actorId !== from.idx || offer.beneficiaryId !== to.idx) return { ok: false, reason: REASONS.invalid };
    if (proposal.lastStand) {
      if (!LAST_STAND_REQUEST_TYPES.has(request.type) || !LAST_STAND_OFFER_TYPES.has(offer.type))
        return { ok: false, reason: REASONS.lastStandShape };
      if (!lastStandSignals(game, from).length) return { ok: false, reason: REASONS.notDesperate };
    } else if (![request, offer].every(clause => ORDINARY_TYPES.has(clause.type))) {
      return { ok: false, reason: REASONS.invalid };
    }
    for (const clause of [request, offer]) {
      if (promiseConflict(game, clause)) return { ok: false, reason: REASONS.conflict };
      if (clause.type === 'no_attack' && visibleAttackPower(game, player(game, clause.actorId), player(game, clause.beneficiaryId)) <= 0)
        return { ok: false, reason: REASONS.empty };
      if (clause.type === 'protect_permanent') {
        if (!namedPermanent(game, clause)) return { ok: false, reason: REASONS.invalid };
      }
      if (clause.type === 'let_resolve' && stackByKey(game, clause.stackId)?.ctrl !== player(game, clause.beneficiaryId))
        return { ok: false, reason: REASONS.invalid };
      if (AGGRESSION_TYPES.has(clause.type)) {
        const runaway = runawayThreat(game);
        if (!runaway || runaway.p.idx !== clause.targetPlayerId) return { ok: false, reason: REASONS.pressure };
        const actor = player(game, clause.actorId), target = player(game, clause.targetPlayerId);
        if (!pressureAttackOpportunity(game, actor, target).safe) return { ok: false, reason: REASONS.unsafeAttack };
      }
      if (PROTECTION_TYPES.has(clause.type)) {
        const runaway = runawayThreat(game);
        if (runaway && runaway.p.idx === clause.beneficiaryId) return { ok: false, reason: REASONS.leader };
      }
    }
    for (const clause of [request, offer]) {
      if (!SHIELD_TYPES.has(clause.type)) continue;
      const alreadyShielded = activeClauses(game, current => SHIELD_TYPES.has(current.type) &&
        current.beneficiaryId === clause.beneficiaryId).length;
      if (alreadyShielded) return { ok: false, reason: REASONS.shield };
    }
    if (!opts.botInitiated && !from.isAI) {
      const key = roundKey(game, from);
      if ((d.proposalCounts[key] || 0) >= 2) return { ok: false, reason: REASONS.rate };
      const pairRound = `${key}:${to.idx}`;
      if (d.pairProposalCounts[pairRound]) return { ok: false, reason: REASONS.pairRate };
      const rejected = d.rejectedPairs[pairKey(from, to)];
      if (rejected && rejected === boardSignature(game)) return { ok: false, reason: REASONS.unchanged };
    }
    if (d.proposals.some(item => item.status === 'pending-human' && item !== proposal)) return { ok: false, reason: REASONS.pending };
    return { ok: true, reason: '' };
  }

  function expectedAttackValue(game, actor, target) {
    const opportunity = pressureAttackOpportunity(game, actor, target);
    if (opportunity.safe) return Math.max(0.5,
      opportunity.expectedDamage * (opportunity.blocked ? 0.28 : 0.42) + Math.max(0, opportunity.bestScore) * 0.4);
    return Math.max(0, visibleAttackPower(game, actor, target) * 0.04);
  }

  function targetInteractionValue(game, actor, beneficiary, perspective, includePrivate = true) {
    const publicTargets = game.bf().filter(card => card.ctrl === beneficiary && !card.is('Land'))
      .reduce((best, card) => Math.max(best, publicPermanentValue(game, card)), 0);
    // Privatna ruka smije uticati samo na odluku njenog vlasnika. Kada bot
    // procjenjuje šta drugi bot ili čovjek obećava, koristi samo javnu tablu.
    const ownKnownInteraction = includePrivate && actor === perspective && actor.isAI
      ? actor.hand.filter(card => /destroy target|exile target|counter target|deals? .* damage to target|return target .* hand/i.test(card.def.oracle || '')).length
      : 0;
    return Math.min(7, publicTargets * 0.18 + ownKnownInteraction * 0.7 + 0.8);
  }

  function clauseDelta(game, clause, perspective, opts = {}) {
    const actor = player(game, clause.actorId), beneficiary = player(game, clause.beneficiaryId);
    if (!actor || !beneficiary) return -20;
    let benefit = 0, cost = 0;
    if (clause.type === 'no_attack') {
      const value = expectedAttackValue(game, actor, beneficiary) + 1;
      if (perspective === beneficiary) benefit += value;
      if (perspective === actor) cost += value * 0.8;
    } else if (clause.type === 'no_target_player') {
      const value = targetInteractionValue(game, actor, beneficiary, perspective, !opts.publicOnly);
      if (perspective === beneficiary) benefit += value;
      if (perspective === actor) cost += value * 0.75;
    } else if (clause.type === 'protect_permanent') {
      const card = game.byIid(clause.targetCardId);
      const value = Math.max(1, publicPermanentValue(game, card) * 0.38);
      if (perspective === beneficiary) benefit += value;
      if (perspective === actor) cost += value * 0.6;
    } else if (clause.type === 'let_resolve') {
      const item = stackByKey(game, clause.stackId);
      const value = Math.max(2, item && item.card ? U.mv(item.card.def.cost || '') + (item.card.commander ? 2 : 0) : 3);
      if (perspective === beneficiary) benefit += value;
      if (perspective === actor) cost += value * 0.7;
    } else if (clause.type === 'amnesty' || clause.type === 'vassal_pledge') {
      const turns = clause.type === 'vassal_pledge' ? VASSAL_TURNS : 1;
      const value = (expectedAttackValue(game, actor, beneficiary) +
        targetInteractionValue(game, actor, beneficiary, perspective, !opts.publicOnly) + 1) * turns;
      if (perspective === beneficiary) benefit += value;
      if (perspective === actor) {
        // Calling off a kill is the most expensive promise in the game. A bot
        // that can finish the beneficiary right now must be paid for it.
        const givingUpTheKill = unblockableIncoming(game, beneficiary, [actor]) >= beneficiary.life;
        cost += givingUpTheKill ? Math.max(12, value * 0.8 * 2.2) : value * 0.8;
      }
    } else if (clause.type === 'crusade_pledge') {
      const target = player(game, clause.targetPlayerId);
      const opportunity = pressureAttackOpportunity(game, actor, target);
      const rows = threatRows(game);
      const gap = rows[0] && rows[1] ? rows[0].score - rows[1].score : 0;
      const value = opportunity.safe ? Math.min(9, 2.4 + opportunity.expectedDamage * 0.75 + gap * 0.14) : 0;
      if (perspective === beneficiary) benefit += value;
      if (perspective === actor) {
        const tacticalDiscount = Math.min(1.1, Math.max(0, opportunity.bestScore) * 0.1);
        cost += opportunity.safe ? Math.max(1.4, 2.6 - tacticalDiscount) : 12;
      }
    } else if (clause.type === 'pressure_player') {
      const target = player(game, clause.targetPlayerId);
      const runaway = runawayThreat(game);
      const opportunity = pressureAttackOpportunity(game, actor, target);
      const gap = runaway && threatRows(game)[1] ? runaway.score - threatRows(game)[1].score : 0;
      const value = runaway && target === runaway.p && opportunity.safe
        ? Math.min(6, 1.25 + opportunity.expectedDamage * 0.45 + gap * 0.1) : 0;
      if (perspective === beneficiary) benefit += value;
      if (perspective === actor) {
        const tacticalDiscount = Math.min(0.65, Math.max(0, opportunity.bestScore) * 0.08);
        cost += opportunity.safe ? Math.max(0.7, 1.35 - tacticalDiscount + (opportunity.blocked ? 0.2 : 0)) : 8;
      }
    }
    return benefit - cost;
  }

  function clauseCommitmentScope(game, clause) {
    // Expected board value is only half of reciprocity. A promise may be broad
    // even when its immediate tactical value is low: "do not attack me" binds
    // a whole combat, while "do not target this Sol Ring" protects one object.
    // Keep this public and deterministic so hidden hands never affect the gate.
    if (clause.type === 'no_attack') return 2.5;
    if (clause.type === 'no_target_player') return 3;
    if (clause.type === 'protect_permanent') {
      const card = game.byIid(clause.targetCardId);
      return Math.min(2.5, 0.75 + publicPermanentValue(game, card) * 0.2);
    }
    if (clause.type === 'let_resolve') {
      const item = stackByKey(game, clause.stackId);
      const value = item && item.card ? U.mv(item.card.def.cost || '') + (item.card.commander ? 2 : 0) : 3;
      return Math.min(2.8, 0.75 + Math.max(0, value) * 0.3);
    }
    if (clause.type === 'pressure_player') return 2.3;
    if (clause.type === 'amnesty') return 4.5;
    if (clause.type === 'vassal_pledge') return 4.5 * VASSAL_TURNS;
    if (clause.type === 'crusade_pledge') return 2.3 * CRUSADE_COMBATS;
    return 1;
  }

  function clauseScopeDelta(game, clause, perspective) {
    const actor = player(game, clause.actorId), beneficiary = player(game, clause.beneficiaryId);
    if (!actor || !beneficiary) return -20;
    const scope = clauseCommitmentScope(game, clause);
    if (perspective === beneficiary) return scope;
    if (perspective === actor) return -scope;
    return 0;
  }

  function publicProposalBalance(game, proposal) {
    const impactFor = participant => {
      const clauses = [proposal.request, proposal.offer].filter(Boolean);
      const deltas = clauses
        .map(clause => clauseDelta(game, clause, participant, { publicOnly: true }));
      const scopeDeltas = clauses.map(clause => clauseScopeDelta(game, clause, participant));
      const benefit = deltas.reduce((sum, delta) => sum + Math.max(0, delta), 0);
      const cost = deltas.reduce((sum, delta) => sum + Math.max(0, -delta), 0);
      const scopeBenefit = scopeDeltas.reduce((sum, delta) => sum + Math.max(0, delta), 0);
      const scopeCost = scopeDeltas.reduce((sum, delta) => sum + Math.max(0, -delta), 0);
      return {
        playerId: participant.idx, benefit, cost, net: benefit - cost,
        scopeBenefit, scopeCost, scopeNet: scopeBenefit - scopeCost,
      };
    };
    const from = player(game, proposal.fromId), to = player(game, proposal.toId);
    return { from: impactFor(from), to: impactFor(to) };
  }

  function publicExchangeIsFair(game, proposal, recipient) {
    const balance = proposal.publicBalance || publicProposalBalance(game, proposal);
    const side = recipient.idx === proposal.fromId ? balance.from : balance.to;
    // A bot may negotiate hard, but an unsolicited offer or counteroffer must
    // favor its recipient on both axes: expected public-board value and the
    // breadth/duration of the commitments. This rejects deals such as a full
    // no-attack promise in exchange for protecting one low-value artifact.
    const valueFair = side.benefit >= 0.75 && side.net >= 0 &&
      side.cost <= side.benefit * 1.15 + 0.1;
    const scopeFair = side.scopeBenefit >= 0.75 && side.scopeNet >= -0.1 &&
      side.scopeCost <= side.scopeBenefit * 1.25 + 0.1;
    return valueFair && scopeFair;
  }

  function stableFraction(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) / 4294967295;
  }

  function clauseFingerprint(clause) {
    return [clause.type, clause.actorId, clause.beneficiaryId, clause.targetPlayerId || '',
      clause.targetName || ''].join(':');
  }

  function negotiationStateFingerprint(game) {
    const scores = new Map(threatRows(game).map(row => [row.p.idx, row.score]));
    return JSON.stringify({
      players: activePlayers(game).map(candidate => [candidate.idx, candidate.life, candidate.hand.length,
        scores.get(candidate.idx) || 0]),
      battlefield: game.bf().map(card => [card.name, card.ctrl && card.ctrl.idx, card.tapped,
        card.is('Creature') ? card.power : null, card.is('Creature') ? card.toughness : null,
        Object.entries(card.counters || {}).filter(([, amount]) => amount > 0).sort()])
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      stack: game.stack.map(item => [item.kind, item.name, item.ctrl && item.ctrl.idx]),
    });
  }

  function rapportValue(game, a, b) {
    const d = state(game);
    return d && d.rapport[`${a.idx}:${b.idx}`] || 0;
  }

  function evaluateProposal(game, proposal, bot, opts = {}) {
    const proposer = player(game, proposal.fromId);
    const rapport = rapportValue(game, bot, proposer);
    const rawNet = clauseDelta(game, proposal.request, bot, opts) + clauseDelta(game, proposal.offer, bot, opts);
    const styleCaution = MTG.getAIStyleSkill(bot.aiStyle)?.politics?.caution ?? {
      aggressive: 0.68,
      jimmy: 0.28,
      rachel: 0,
      opportunist: 0.5,
      post: 0,
      olivia: -0.02,
      passive: 0.08,
      josh: -0.06,
      teaser: 0.34,
      balanced: 0.32,
    }[MTG.getAIBaseStyle(bot.aiStyle) || 'balanced'] ?? 0.32;
    const fingerprint = [completedRounds(game), bot.idx, proposal.fromId,
      clauseFingerprint(proposal.request), clauseFingerprint(proposal.offer), negotiationStateFingerprint(game)].join('|');
    // Seedovana sklonost pregovaranju daje personama karakter, ali je potpuno
    // deterministička: isti javni state i ista ponuda uvijek daju isti odgovor.
    const temperament = (stableFraction(fingerprint) - 0.5) * 0.7;
    const pressuresRunaway = [proposal.request, proposal.offer].some(clause => clause.type === 'pressure_player');
    const shared = proposer ? sharedTableThreat(game, bot, proposer) : null;
    // A genuinely shared public threat should make balanced, reciprocal terms
    // easier to accept. The separate value+scope gate still blocks one-sided
    // exchanges before this strategic discount is considered.
    const sharedThreatDiscount = shared ? Math.min(0.4, shared.gap * 0.045) : 0;
    const threshold = 0.28 + styleCaution + temperament - Math.max(-0.25, Math.min(0.35, rapport * 0.16)) -
      (pressuresRunaway ? 0.42 : 0) - sharedThreatDiscount;
    const net = rawNet + Math.max(-0.5, Math.min(0.65, rapport * 0.22));
    const margin = net - threshold;
    const runaway = runawayThreat(game);
    const benefitsLeader = runaway && [proposal.request, proposal.offer].some(clause =>
      clause.beneficiaryId === runaway.p.idx && PROTECTION_TYPES.has(clause.type));
    const math = { rawNet, rapport, styleCaution, temperament, sharedThreatDiscount, threshold, net, margin };
    if (benefitsLeader) return { status: 'rejected', reason: REASONS.unsafe, net, math };
    if (margin >= 0) return {
      status: 'accepted',
      reason: 'The offered value clears this bot’s current risk and opportunity-cost threshold.',
      net, math,
    };
    if (margin >= -0.35) return {
      status: 'countered',
      reason: 'The bot sees some value, but your offer does not fully cover what you are asking it to give up.',
      net, math,
    };
    return { status: 'rejected', reason: REASONS.oneSided, net, math };
  }

  function bumpRapport(game, a, b, amount) {
    const d = state(game);
    if (!d) return;
    const key = `${a.idx}:${b.idx}`;
    d.rapport[key] = Math.max(-2, Math.min(2, (d.rapport[key] || 0) + amount));
  }

  function finishContract(game, contract) {
    if (!contract || contract.status !== 'active' || contract.clauses.some(clause => clause.state === 'active')) return;
    contract.status = contract.clauses.some(clause => clause.state === 'broken') ? 'broken' :
      contract.clauses.some(clause => clause.state === 'void') ? 'completed-with-exception' : 'completed';
    contract.completedTurn = game.turnNo;
    const a = player(game, contract.fromId), b = player(game, contract.toId);
    if (a && b && contract.status === 'completed') {
      bumpRapport(game, a, b, 1); bumpRapport(game, b, a, 1);
    }
    const ending = contract.status === 'completed' ? 'completed.' : contract.status === 'broken' ? 'was broken.' : 'completed with a forced exception.';
    game.lg(`🤝 Agreement #${contract.id} ${ending}`, 'diplomacy');
    state(game).history.push({
      turn: game.turnNo, kind: 'completed', fromId: contract.fromId, toId: contract.toId,
      contractId: contract.id,
      text: `Agreement #${contract.id} ${ending}`,
    });
    game.note('diplomacy', { kind: 'completed', title: contract.title || `Agreement #${contract.id}`, text: `Agreement #${contract.id} ${ending}`, contract });
  }

  function setClauseState(game, contract, clause, nextState, reason) {
    if (!clause || clause.state !== 'active') return;
    clause.state = nextState;
    clause.completedTurn = game.turnNo;
    clause.completionReason = reason || '';
    if (nextState === 'void') game.lg(`⚖️ Agreement exception: ${clauseLabel(game, clause)} (${reason || 'no longer possible'})`, 'diplomacy');
    if (nextState === 'broken') game.lg(`💔 Promise broken: ${clauseLabel(game, clause)} (${reason || 'deadline missed'})`, 'diplomacy');
    finishContract(game, contract);
  }

  function activateProposal(game, proposal) {
    const d = state(game);
    const contract = {
      id: d.nextContractId++, fromId: proposal.fromId, toId: proposal.toId,
      pairKey: pairKey(player(game, proposal.fromId), player(game, proposal.toId)),
      kind: 'bilateral', title: `${player(game, proposal.fromId)?.name || 'A player'} ↔ ${player(game, proposal.toId)?.name || 'another player'}`,
      participantIds: [proposal.fromId, proposal.toId],
      createdTurn: game.turnNo, createdRound: completedRounds(game), status: 'active',
      clauses: [proposal.request, proposal.offer].map(clause => Object.assign({}, clause, {
        state: 'active', createdActorTurns: player(game, clause.actorId).turnsStarted,
      })),
    };
    d.contracts.push(contract);
    proposal.status = 'accepted'; proposal.contractId = contract.id;
    const from = player(game, proposal.fromId), to = player(game, proposal.toId);
    d.history.push({
      turn: game.turnNo, kind: 'accepted', fromId: proposal.fromId, toId: proposal.toId,
      contractId: contract.id,
      text: `${from ? from.name : 'A player'} and ${to ? to.name : 'another player'} accepted Agreement #${contract.id}.`,
    });
    game.lg(`🤝 Agreement #${contract.id}: ${contract.clauses.map(clause => clauseLabel(game, clause)).join(' ')}`, 'diplomacy');
    game.note('diplomacy', { kind: 'agreement', title: `AGREEMENT #${contract.id} ACTIVE`, text: contract.clauses.map(clause => clauseLabel(game, clause)).join(' '), contract });
    return contract;
  }

  function makeProposal(game, from, to, request, offer, source) {
    const d = state(game);
    const proposal = {
      id: d.nextProposalId++, fromId: from.idx, toId: to.idx, request, offer,
      source: source || 'human', status: 'created', createdTurn: game.turnNo,
      createdRound: completedRounds(game),
    };
    proposal.publicBalance = publicProposalBalance(game, proposal);
    return proposal;
  }

  function recordHumanAttempt(game, from, to) {
    const d = state(game), key = roundKey(game, from), pairRound = `${key}:${to.idx}`;
    d.proposalCounts[key] = (d.proposalCounts[key] || 0) + 1;
    d.pairProposalCounts[pairRound] = (d.pairProposalCounts[pairRound] || 0) + 1;
  }

  function reciprocalCounter(game, original, responder, originalSender) {
    const requestOptions = clauseOptions(game, originalSender, responder);
    const offerOptions = clauseOptions(game, responder, originalSender);
    const candidates = [];
    for (const requestOption of requestOptions) {
      for (const offerOption of offerOptions) {
        const request = buildClause(game, originalSender, responder, requestOption.key);
        const offer = buildClause(game, responder, originalSender, offerOption.key);
        if (!request || !offer) continue;
        const unchanged = clauseFingerprint(request) === clauseFingerprint(original.offer) &&
          clauseFingerprint(offer) === clauseFingerprint(original.request);
        if (unchanged) continue;
        const candidate = {
          fromId: responder.idx, toId: originalSender.idx, request, offer,
          source: 'bot-counter', status: 'created', createdTurn: game.turnNo,
          createdRound: completedRounds(game),
        };
        candidate.publicBalance = publicProposalBalance(game, candidate);
        if (!validateProposal(game, candidate, { botInitiated: true }).ok) continue;
        const responderVerdict = evaluateProposal(game, candidate, responder);
        if (responderVerdict.status !== 'accepted') continue;
        if (!publicExchangeIsFair(game, candidate, originalSender)) continue;
        const publicValueForOther = clauseDelta(game, request, originalSender, { publicOnly: true }) +
          clauseDelta(game, offer, originalSender, { publicOnly: true });
        const variety = stableFraction(`${clauseFingerprint(request)}|${clauseFingerprint(offer)}`) * 0.08;
        candidates.push({ request, offer, score: responderVerdict.math.margin + Math.min(1.5, publicValueForOther) * 0.35 + variety });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    if (!candidates.length) return null;
    const chosen = candidates[0];
    const counter = makeProposal(game, responder, originalSender, chosen.request, chosen.offer, 'bot-counter');
    counter.status = originalSender.isAI ? 'created' : 'pending-human';
    counter.isCounteroffer = true;
    counter.originalProposalId = original.id;
    counter.reason = `${responder.name} did not accept the original terms and proposes a different exchange.`;
    return counter;
  }

  function closeAllForHeadsUp(game) {
    for (const contract of activeContracts(game)) {
      for (const clause of contract.clauses) setClauseState(game, contract, clause, 'void', 'only two players remain');
    }
    const d = state(game);
    if (d) for (const proposal of d.proposals) if (proposal.status === 'pending-human') proposal.status = 'expired';
  }

  function refresh(game) {
    const d = state(game);
    if (!d) return;
    d.botLastStandRoundCounts ||= {};
    // Old saves may contain a tribute that used to sacrifice a card directly.
    // Release both unpaid sides of that exchange, without changing any zones
    // or blaming either player for a promise the rules never supported.
    for (const contract of activeContracts(game)) {
      if (contract.clauses.some(clause => clause.type === 'tribute_permanent' && clause.state === 'active')) {
        for (const clause of contract.clauses) setClauseState(game, contract, clause, 'void', REASONS.retiredTribute);
      }
    }
    for (const proposal of d.proposals.filter(item => item.status === 'pending-human')) {
      const clauses = proposal.clauses || [proposal.request, proposal.offer];
      if (clauses.some(clause => clause?.type === 'tribute_permanent')) {
        proposal.status = 'expired'; proposal.reason = REASONS.retiredTribute;
      } else if ([proposal.fromId, proposal.toId].some(id => !player(game, id) || player(game, id).lost)) {
        proposal.status = 'expired'; proposal.reason = REASONS.invalid;
      }
    }
    if (activePlayers(game).length <= 2) { closeAllForHeadsUp(game); return; }
    for (const { contract, clause } of activeClauses(game)) {
      const actor = player(game, clause.actorId), beneficiary = player(game, clause.beneficiaryId);
      if (!actor || !beneficiary || actor.lost || beneficiary.lost) {
        setClauseState(game, contract, clause, 'void', 'a party left the game');
        continue;
      }
      if (clause.type === 'protect_permanent') {
        if (!namedPermanent(game, clause))
          setClauseState(game, contract, clause, 'void', 'the named permanent left or changed controller');
      } else if (clause.type === 'remove_permanent') {
        if (!namedPermanent(game, clause))
          setClauseState(game, contract, clause, 'fulfilled', 'the named threat left the battlefield');
      } else if (AGGRESSION_TYPES.has(clause.type)) {
        if (runawayThreat(game)?.p.idx !== clause.targetPlayerId)
          setClauseState(game, contract, clause, 'void', 'the named player is no longer the runaway threat');
      } else if (clause.type === 'let_resolve' && !stackByKey(game, clause.stackId)) {
        setClauseState(game, contract, clause, 'fulfilled', 'the stack object left the stack');
      }
    }
  }

  function targetOwner(target) {
    if (target instanceof U.Player) return target;
    if (target && target.ctrl) return target.ctrl;
    return null;
  }

  function likelyHostile(spec, src, ctrl, target) {
    if (!target || targetOwner(target) === ctrl) return false;
    if (spec && spec.diplomacyHostile === false) return false;
    if (spec && spec.diplomacyHostile === true) return true;
    const hint = String(spec && spec.aiHint && (spec.aiHint.goal || spec.aiHint.kind) || '');
    const prompt = String(spec && spec.prompt || '');
    const oracle = String(src && src.def && src.def.oracle || '');
    // Classify the chosen effect first. Another mode or cost elsewhere on the
    // source card must not turn an explicitly helpful target into a hostile one.
    for (const text of [`${hint} ${prompt}`, oracle].map(value => value.toLowerCase())) {
      if (/\bdestroy\b|\bexile\b|\bdamage\b|counter target|return target .* hand|\btap target|\bgoad\b|loses? life|\bsacrifice\b|\bdiscard\b|remove .* counter|can't attack|can't block|doesn't untap|\bfight\b|gain control/.test(text)) return true;
      if (/gain(?:s)? (?:\d+ )?life|\bdraws?\b|put .*\+1\/\+1|indestructible|hexproof|protection|\buntap\b|attach|equip|copy target .* you control/.test(text)) return false;
    }
    return true;
  }

  function targetBlockingEntries(game, ctrl, target, src, spec) {
    if (!state(game) || !ctrl || !target || !likelyHostile(spec, src, ctrl, target)) return [];
    const owner = targetOwner(target);
    return activeClauses(game, clause => {
      if (clause.actorId !== ctrl.idx) return false;
      if (clause.type === 'no_target_player' || clause.type === 'amnesty' || clause.type === 'vassal_pledge')
        return owner && owner.idx === clause.beneficiaryId && (target instanceof U.Player || target.zone === 'battlefield');
      if (clause.type === 'protect_permanent') return target === namedPermanent(game, clause);
      if (clause.type === 'let_resolve') return target && !(target instanceof U.Player) && !target.zone && stackKey(game, target) === clause.stackId;
      return false;
    });
  }

  function relation(game, viewer, other) {
    const active = hasPairContract(game, viewer, other);
    if (active) return { key: 'active', label: 'Agreement active' };
    const grudge = (viewer.grudges || {})[other.idx] || 0;
    if (grudge >= 2) return { key: 'wary', label: 'Wary' };
    const rapport = rapportValue(game, viewer, other);
    if (rapport >= 2) return { key: 'reliable', label: 'Reliable' };
    return { key: 'neutral', label: 'Neutral' };
  }

  function sharedTableThreat(game, a, b) {
    const rows = threatRows(game);
    const pairScores = rows.filter(row => row.p === a || row.p === b).map(row => row.score);
    const outsider = rows.find(row => row.p !== a && row.p !== b);
    if (!outsider || pairScores.length !== 2) return null;
    const ceiling = Math.max(...pairScores);
    const gap = outsider.score - ceiling;
    return gap >= Math.max(3.5, Math.max(1, ceiling) * 0.08) ? { p: outsider.p, score: outsider.score, gap } : null;
  }

  // A table deal is offered only around an objective public leader. This keeps
  // three-player politics tactical and short instead of creating permanent teams.
  function objectiveTableThreat(game) {
    const rows = threatRows(game);
    if (rows.length < 4) return null;
    const first = rows[0], second = rows[1];
    const gap = first.score - second.score;
    return gap >= Math.max(3.5, Math.max(1, second.score) * 0.08) ? { p: first.p, score: first.score, gap } : null;
  }

  function removalOracle(card, alt) {
    if (alt && alt.adventure && card.def.adventure) return String(card.def.adventure.oracle || card.def.adventure.text || '');
    return String(card.def.oracle || '');
  }

  function isRemovalSpell(card, alt) {
    return /destroy target|exile target|return target [^.]* to (?:its owner's|their) hand/i.test(removalOracle(card, alt));
  }

  function supportClause(game, supporter, remover, allowCombatShield) {
    if (allowCombatShield && visibleAttackPower(game, supporter, remover) > 0) {
      return { type: 'no_attack', actorId: supporter.idx, beneficiaryId: remover.idx, state: 'proposed' };
    }
    return { type: 'no_target_player', actorId: supporter.idx, beneficiaryId: remover.idx, state: 'proposed' };
  }

  function groupRemovalOptions(game, remover) {
    const d = state(game), st = status(game), threat = objectiveTableThreat(game);
    if (!d || !st.unlocked || !remover || remover.lost || !threat || threat.p === remover) return [];
    const supporters = activePlayers(game).filter(candidate => candidate !== remover && candidate !== threat.p);
    if (supporters.length !== 2) return [];
    const participants = [remover, ...supporters];
    for (let i = 0; i < participants.length; i++) for (let j = i + 1; j < participants.length; j++) {
      if (hasPairContract(game, participants[i], participants[j])) return [];
    }
    const options = [];
    for (const entry of game.castableList(remover)) {
      if (!isRemovalSpell(entry.card, entry.alt)) continue;
      const specs = game.spellTargetSpecs(entry.card, Object.assign({}, entry.alt || {}, { from: entry.from }), remover) || [];
      const targets = specs.flatMap(spec => game.legalTargets(spec, entry.card, remover))
        .filter(target => target && target.zone === 'battlefield' && target.ctrl === threat.p && !target.is('Land'));
      const target = [...new Set(targets)].sort((a, b) => publicPermanentValue(game, b) - publicPermanentValue(game, a) || a.iid - b.iid)[0];
      if (!target) continue;
      const remove = {
        type: 'remove_permanent', actorId: remover.idx, beneficiaryId: supporters[0].idx,
        targetCardId: target.iid, targetName: target.name, targetControllerId: threat.p.idx,
        targetZoneVersion: target.zoneVersion || 0,
        sourceCardId: entry.card.iid, sourceName: entry.card.name, state: 'proposed',
      };
      // Only one supporter grants combat immunity; the second grants targeting
      // restraint. This preserves the existing anti-pillow-fort rule.
      const clauses = [remove, ...supporters.map((candidate, index) => supportClause(game, candidate, remover, index === 0))];
      if (clauses.some(clause => promiseConflict(game, clause) || SHIELD_TYPES.has(clause.type) &&
        activeClauses(game, current => SHIELD_TYPES.has(current.type) && current.beneficiaryId === clause.beneficiaryId).length)) continue;
      options.push({
        key: `${entry.card.iid}:${target.iid}`, title: `Remove ${target.name}`,
        removerId: remover.idx, removerName: remover.name, sourceCardId: entry.card.iid, sourceName: entry.card.name,
        targetCardId: target.iid, targetName: target.name, targetPlayerId: threat.p.idx, targetPlayerName: threat.p.name,
        participantIds: participants.map(candidate => candidate.idx),
        participantNames: participants.map(candidate => candidate.name), supporterIds: supporters.map(candidate => candidate.idx),
        clauses, labels: clauses.map(clause => clauseLabel(game, clause)), score: publicPermanentValue(game, target) + threat.gap,
      });
    }
    return options.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  }

  function makeGroupRemovalProposal(game, option, source) {
    const d = state(game);
    const humanResponder = option.supporterIds.map(id => player(game, id)).find(candidate => candidate && !candidate.isAI);
    return {
      id: d.nextProposalId++, kind: 'group-removal', title: option.title,
      fromId: option.removerId, toId: humanResponder ? humanResponder.idx : option.supporterIds[0],
      participantIds: option.participantIds.slice(), supporterIds: option.supporterIds.slice(),
      optionKey: option.key, clauses: option.clauses.map(clause => Object.assign({}, clause)),
      source: source || 'bot', status: 'created', createdTurn: game.turnNo, createdRound: completedRounds(game),
    };
  }

  function validateGroupRemovalProposal(game, proposal) {
    const remover = player(game, proposal.fromId);
    const current = groupRemovalOptions(game, remover).find(option => option.key === proposal.optionKey);
    if (!current) return { ok: false, reason: REASONS.invalid };
    if (current.participantIds.join(':') !== (proposal.participantIds || []).join(':')) return { ok: false, reason: REASONS.invalid };
    const promisedRemoval = proposal.clauses?.find(clause => clause.type === 'remove_permanent');
    if (!promisedRemoval || !namedPermanent(game, promisedRemoval)) return { ok: false, reason: REASONS.invalid };
    for (const clause of current.clauses) {
      if (promiseConflict(game, clause)) return { ok: false, reason: REASONS.conflict };
      if (SHIELD_TYPES.has(clause.type) && activeClauses(game, existing =>
        SHIELD_TYPES.has(existing.type) && existing.beneficiaryId === clause.beneficiaryId).length)
        return { ok: false, reason: REASONS.shield };
    }
    if (state(game).proposals.some(item => item.status === 'pending-human' && item !== proposal))
      return { ok: false, reason: REASONS.pending };
    return { ok: true, option: current, reason: '' };
  }

  function activateGroupRemovalProposal(game, proposal) {
    const check = validateGroupRemovalProposal(game, proposal);
    if (!check.ok) return null;
    const d = state(game), option = check.option;
    const contract = {
      id: d.nextContractId++, kind: 'group-removal', title: option.title,
      fromId: proposal.fromId, toId: proposal.toId, participantIds: option.participantIds.slice(),
      createdTurn: game.turnNo, createdRound: completedRounds(game), status: 'active',
      clauses: option.clauses.map(clause => Object.assign({}, clause, {
        state: 'active', createdActorTurns: player(game, clause.actorId).turnsStarted,
      })),
    };
    d.contracts.push(contract);
    proposal.status = 'accepted'; proposal.contractId = contract.id;
    const names = option.participantNames.join(', ');
    const terms = contract.clauses.map(clause => clauseLabel(game, clause)).join(' ');
    d.history.push({ turn: game.turnNo, kind: 'accepted', fromId: proposal.fromId, toId: proposal.toId,
      contractId: contract.id, text: `${names} accepted Table Deal #${contract.id}: ${option.title}.` });
    game.lg(`🤝 Table Deal #${contract.id} (${names}): ${terms}`, 'diplomacy');
    game.note('diplomacy', { kind: 'agreement', title: `TABLE DEAL #${contract.id} ACTIVE`, text: terms, contract });
    return contract;
  }

  function announceProposal(game, proposal, directText) {
    const clauses = proposal.kind === 'group-removal' ? proposal.clauses : [proposal.request, proposal.offer];
    const text = directText || clauses.map(clause => clauseLabel(game, clause)).join(' ');
    game.note('diplomacy', { kind: 'proposal', title: proposal.kind === 'group-removal' ? 'NEW TABLE DEAL' : 'NEW POLITICS OFFER', text, proposal });
  }

  function botProposalCandidates(game, from, recipients) {
    const runaway = runawayThreat(game);
    const candidates = [];
    for (const to of recipients) {
      if (state(game).rejectedPairs[pairKey(from, to)] === boardSignature(game)) continue;
      const shared = sharedTableThreat(game, from, to);
      // Bez runaway/shared prijetnje ili stvarnog stack objekta nema razloga za
      // nasumičnu razmjenu imuniteta između botova.
      const hasStackOpportunity = game.stack.some(item => item.ctrl === from || item.ctrl === to);
      if (!runaway && !shared && !hasStackOpportunity) continue;
      if (!runaway && shared && (shared.p === from || shared.p === to)) continue;
      const requests = clauseOptions(game, to, from);
      const offers = clauseOptions(game, from, to);
      for (const requestOption of requests) {
        for (const offerOption of offers) {
          const request = buildClause(game, to, from, requestOption.key);
          const offer = buildClause(game, from, to, offerOption.key);
          if (!request || !offer) continue;
          const pressureCount = Number(request.type === 'pressure_player') + Number(offer.type === 'pressure_player');
          const pressuresLeader = pressureCount > 0;
          if (runaway && !pressuresLeader) continue;
          if (pressureCount > 1) continue;
          if (!runaway && pressuresLeader) continue;
          if (!hasStackOpportunity && !shared && !pressuresLeader) continue;
          const proposal = {
            fromId: from.idx, toId: to.idx, request, offer,
            source: 'bot', status: 'created', createdTurn: game.turnNo,
            createdRound: completedRounds(game),
          };
          proposal.publicBalance = publicProposalBalance(game, proposal);
          if (!validateProposal(game, proposal, { botInitiated: true, pendingHuman: !to.isAI }).ok) continue;
          const initiator = evaluateProposal(game, proposal, from);
          if (initiator.status !== 'accepted') continue;
          const publicRecipient = evaluateProposal(game, proposal, to, { publicOnly: true });
          if (!publicExchangeIsFair(game, proposal, to)) continue;
          // Bot↔bot offers should not consume a table checkpoint on terms the
          // recipient already knows it will reject. Human recipients remain
          // public-only and retain the real accept/decline decision.
          if (to.isAI && evaluateProposal(game, proposal, to).status !== 'accepted') continue;
          const sharedBonus = shared ? Math.min(0.7, shared.gap * 0.04) : 0;
          const variety = stableFraction(`${from.idx}|${to.idx}|${completedRounds(game)}|${clauseFingerprint(request)}|${clauseFingerprint(offer)}`) * 0.12;
          const joshPolitics = MTG.getAIBaseStyle(from.aiStyle) === 'josh'
            ? 0.35 + (pressuresLeader ? 0.2 : 0) + ([request.type, offer.type].includes('no_attack') ? 0.12 : 0)
            : 0;
          const jimmyPolitics = MTG.getAIBaseStyle(from.aiStyle) === 'jimmy'
            ? 0.24 + (pressuresLeader ? 0.42 : 0) +
              (pressuresLeader && [request.type, offer.type].includes('no_attack') ? 0.18 : 0)
            : 0;
          const rachelPolitics = MTG.getAIBaseStyle(from.aiStyle) === 'rachel'
            ? 0.28 + (shared ? 0.22 : 0) + (pressuresLeader ? 0.38 : 0) +
              ([request.type, offer.type].includes('no_attack') ? 0.08 : 0)
            : 0;
          const postPolitics = MTG.getAIBaseStyle(from.aiStyle) === 'post'
            ? 0.3 + (shared ? 0.2 : 0) + (pressuresLeader ? 0.3 : 0) +
              ([request.type, offer.type].includes('no_attack') ? 0.22 : 0)
            : 0;
          const oliviaPolitics = MTG.getAIBaseStyle(from.aiStyle) === 'olivia'
            ? 0.36 + (shared ? 0.28 : 0) + (pressuresLeader ? 0.46 : 0) +
              ([request.type, offer.type].includes('no_attack') ? 0.16 : 0)
            : 0;
          const preferredDeal = MTG.getAIStyleSkill(from.aiStyle)?.politics?.deal;
          const dealBonus = preferredDeal && [request.type, offer.type].includes(preferredDeal) ? 0.35 : 0;
          candidates.push({
            to, request, offer,
            score: initiator.math.margin + Math.max(-0.4, publicRecipient.math.margin) * 0.45 + sharedBonus + variety + joshPolitics + jimmyPolitics + rachelPolitics + postPolitics + oliviaPolitics + dealBonus,
          });
        }
      }
    }
    return candidates.sort((a, b) => b.score - a.score || a.to.idx - b.to.idx);
  }

  function choicePromiseOptions(game, sponsor, voter) {
    return clauseOptions(game, sponsor, voter)
      .filter(option => ['no_attack', 'no_target_player', 'protect_permanent'].includes(option.type))
      .map(option => ({ option, clause: buildClause(game, sponsor, voter, option.key) }))
      .filter(entry => entry.clause && !promiseConflict(game, entry.clause));
  }

  function choicePromiseAccepted(game, proposal, voter, predictedChoice) {
    if (!voter || !voter.isAI) return false;
    const promise = proposal.offer;
    const value = Math.max(0, clauseDelta(game, promise, voter, { publicOnly: true }));
    const scope = Math.max(0, clauseScopeDelta(game, promise, voter));
    const requestedAlready = predictedChoice === proposal.requestedChoiceKey;
    const deviationCost = requestedAlready ? 0.1 : 0.7;
    const rapport = rapportValue(game, voter, player(game, proposal.fromId));
    const core = MTG.getAICoreStyle(voter.aiStyle);
    const styleCaution = core === 'passive' ? 0.08 : core === 'teaser' ? -0.08 : 0;
    return value + scope * 0.12 + rapport * 0.08 >= deviationCost + styleCaution;
  }

  function choiceCampaignStillNeedsVotes(game, desiredKey, predicted, forced) {
    let desired = 0, unknown = 0;
    const other = new Map();
    for (const voter of activePlayers(game)) {
      const forcedEntry = forced.get(voter.idx);
      const key = forcedEntry && typeof forcedEntry === 'object'
        ? forcedEntry.key
        : forcedEntry || predicted.get(voter.idx);
      if (key === desiredKey) desired++;
      else if (key === undefined || key === null) unknown++;
      else other.set(key, (other.get(key) || 0) + 1);
    }
    const strongestOther = Math.max(0, ...other.values()) + unknown;
    return desired <= strongestOther;
  }

  function makeChoiceProposal(game, sponsor, voter, src, option, promise, campaignId) {
    const d = state(game);
    const requestedChoice = {
      type: 'choice_vote', actorId: voter.idx, beneficiaryId: sponsor.idx, state: 'proposed',
      sourceCardId: src && src.iid, sourceName: src && src.name || 'Public vote',
      choiceKey: option.key, choiceLabel: option.label,
    };
    return {
      id: d.nextProposalId++, kind: 'choice-bargain', title: `${src && src.name || 'Council'} · VOTE BARGAIN`,
      campaignId, fromId: sponsor.idx, toId: voter.idx, participantIds: [sponsor.idx, voter.idx],
      request: requestedChoice, offer: promise, requestedChoiceKey: option.key,
      requestedChoiceLabel: option.label, sourceCardId: src && src.iid, sourceName: src && src.name || 'Public vote',
      source: sponsor.isAI ? 'bot-choice-campaign' : 'human-choice-campaign',
      status: 'created', createdTurn: game.turnNo, createdRound: completedRounds(game),
    };
  }

  function activateChoiceProposal(game, proposal) {
    const d = state(game), sponsor = player(game, proposal.fromId), voter = player(game, proposal.toId);
    if (!d || !sponsor || !voter) return null;
    const contract = {
      id: d.nextContractId++, kind: 'choice-bargain', title: `${proposal.sourceName} · ${proposal.requestedChoiceLabel}`,
      fromId: sponsor.idx, toId: voter.idx, pairKey: pairKey(sponsor, voter),
      participantIds: [sponsor.idx, voter.idx], campaignId: proposal.campaignId,
      createdTurn: game.turnNo, createdRound: completedRounds(game), status: 'active',
      clauses: [proposal.request, proposal.offer].map(clause => Object.assign({}, clause, {
        state: 'active', createdActorTurns: player(game, clause.actorId).turnsStarted,
      })),
    };
    d.contracts.push(contract);
    proposal.status = 'accepted'; proposal.contractId = contract.id;
    d.history.push({
      turn: game.turnNo, kind: 'choice-bargain', fromId: sponsor.idx, toId: voter.idx, contractId: contract.id,
      text: `${voter.name} accepted ${sponsor.name}’s vote bargain for ${proposal.requestedChoiceLabel} on ${proposal.sourceName}.`,
    });
    const text = `${voter.name} will vote for ${proposal.requestedChoiceLabel}. ${clauseLabel(game, proposal.offer)}`;
    game.lg(`🗳️ Agreement #${contract.id}: ${text}`, 'diplomacy');
    game.note('diplomacy', { kind: 'agreement', title: `VOTE BARGAIN #${contract.id} ACTIVE`, text, proposal, contract });
    return contract;
  }

  async function reviewChoiceCampaignResult(game, result) {
    if (!game.reviewDiplomacyWithHuman) return;
    await game.reviewDiplomacyWithHuman({
      source: 'choice-campaign', status: result.status, proposal: result.proposal,
      contract: result.contract || null, reason: result.reason || '',
    });
  }

  async function chooseHumanCampaignTarget(game, sponsor, src, option, eligible, predicted, acceptedCount) {
    const choice = await sponsor.controller.decide(game, {
      type: 'chooseOption',
      prompt: `${src.name}: ask one player to vote for ${option.label}`,
      options: [
        ...eligible.map(voter => ({
          key: String(voter.idx),
          label: `${voter.name} · currently leaning ${predicted.get(voter.idx) || 'unknown'}`,
        })),
        { key: 'finish', label: acceptedCount ? 'Finish campaigning' : 'Do not make a vote deal' },
      ],
      diplomacyCampaign: { stage: 'target', source: src, requestedOption: option, acceptedCount },
    });
    return choice === 'finish' ? null : eligible.find(voter => voter.idx === Number(choice)) || null;
  }

  async function runChoiceCampaign(game, sponsor, src, options, predicted) {
    const d = state(game);
    const forced = new Map();
    if (!d || activePlayers(game).length <= 2 || !sponsor || sponsor.lost || !src || !options || options.length < 2) return forced;
    const eligibleAtStart = activePlayers(game).filter(voter => voter !== sponsor && !hasPairContract(game, sponsor, voter) &&
      choicePromiseOptions(game, sponsor, voter).length);
    if (!eligibleAtStart.length) return forced;

    let desiredKey = predicted.get(sponsor.idx);
    if (!sponsor.isAI) {
      desiredKey = await sponsor.controller.decide(game, {
        type: 'chooseOption', prompt: `${src.name}: campaign for a public vote?`,
        options: [...options, { key: '__skip_campaign__', label: 'No campaign · let everyone vote freely' }],
        diplomacyCampaign: { stage: 'choice', source: src },
      });
      if (desiredKey === '__skip_campaign__') return forced;
    }
    const desired = options.find(option => option.key === desiredKey);
    if (!desired) return forced;
    if (sponsor.isAI && !choiceCampaignStillNeedsVotes(game, desired.key, predicted, forced)) return forced;
    // Launching a campaign is also a public commitment by its sponsor: they
    // cannot ask the table for one outcome and then cast the opposite ballot.
    forced.set(sponsor.idx, { key: desired.key, contractId: null, campaignPosition: true });

    const used = new Set();
    const campaignId = d.nextChoiceCampaignId++;
    let acceptedCount = 0, attempts = 0;
    while (acceptedCount < 1 && attempts < activePlayers(game).length - 1) {
      const eligible = activePlayers(game).filter(voter => voter !== sponsor && !used.has(voter.idx) &&
        !hasPairContract(game, sponsor, voter) && choicePromiseOptions(game, sponsor, voter).length);
      if (!eligible.length) break;
      if (sponsor.isAI && !choiceCampaignStillNeedsVotes(game, desired.key, predicted, forced)) break;

      let voter = null, promiseEntry = null;
      if (!sponsor.isAI) {
        voter = await chooseHumanCampaignTarget(game, sponsor, src, desired, eligible, predicted, acceptedCount);
        if (!voter) break;
        const promiseOptions = choicePromiseOptions(game, sponsor, voter);
        const picked = await sponsor.controller.decide(game, {
          type: 'chooseOption', prompt: `${src.name}: what will you promise ${voter.name}?`,
          options: [
            ...promiseOptions.map(entry => ({ key: entry.option.key, label: entry.option.label })),
            { key: '__cancel_promise__', label: 'Cancel this offer' },
          ],
          diplomacyCampaign: { stage: 'promise', source: src, voter, requestedOption: desired },
        });
        promiseEntry = promiseOptions.find(entry => entry.option.key === picked) || null;
        if (!promiseEntry) { used.add(voter.idx); attempts++; continue; }
      } else {
        const ranked = [];
        for (const candidate of eligible) {
          const natural = predicted.get(candidate.idx);
          if (natural === desired.key) continue;
          if (desired.requiresMajority) {
            const secured = new Map(forced);
            secured.set(candidate.idx, { key: desired.key });
            // This campaign can buy only one ballot. Do not pay for a tie
            // when the desired printed result requires strictly more votes.
            if (choiceCampaignStillNeedsVotes(game, desired.key, predicted, secured)) continue;
          }
          for (const entry of choicePromiseOptions(game, sponsor, candidate)) {
            const draft = makeChoiceProposal(game, sponsor, candidate, src, desired, entry.clause, campaignId);
            // Do not consume a public proposal id while ranking hypothetical terms.
            d.nextProposalId--;
            if (!choicePromiseAccepted(game, draft, candidate, natural) && candidate.isAI) continue;
            const sponsorCost = Math.max(0, -clauseDelta(game, entry.clause, sponsor, { publicOnly: true })) +
              Math.max(0, -clauseScopeDelta(game, entry.clause, sponsor)) * 0.12;
            const swing = natural === undefined || natural === null ? 1.15 : 1.5;
            const humanVisibility = candidate.isAI ? 0 : 0.08;
            ranked.push({ voter: candidate, entry, score: swing + humanVisibility - sponsorCost });
          }
        }
        ranked.sort((a, b) => b.score - a.score || a.voter.idx - b.voter.idx || a.entry.option.key.localeCompare(b.entry.option.key));
        if (!ranked.length) break;
        voter = ranked[0].voter; promiseEntry = ranked[0].entry;
      }

      used.add(voter.idx); attempts++;
      const proposal = makeChoiceProposal(game, sponsor, voter, src, desired, promiseEntry.clause, campaignId);
      d.proposals.push(proposal);
      const offerText = `${sponsor.name} offers ${voter.name}: vote for ${desired.label}; in return, ${clauseLabel(game, proposal.offer)}`;
      game.lg(`🕊️ ${offerText}`, 'diplomacy');
      game.note('diplomacy', { kind: 'proposal', title: 'PUBLIC VOTE BARGAIN', text: offerText, proposal });

      let accepted;
      if (voter.isAI) accepted = choicePromiseAccepted(game, proposal, voter, predicted.get(voter.idx));
      else {
        const response = await voter.controller.decide(game, {
          type: 'chooseOption', prompt: `${src.name}: ${sponsor.name} wants your vote`,
          options: [
            { key: 'accept', label: `Accept · vote for ${desired.label}` },
            { key: 'decline', label: 'Decline · keep your vote free' },
          ],
          diplomacyCampaign: { stage: 'response', source: src, sponsor, requestedOption: desired, promiseLabel: clauseLabel(game, proposal.offer) },
        });
        accepted = response === 'accept';
      }

      if (accepted) {
        const contract = activateChoiceProposal(game, proposal);
        if (contract) {
          forced.set(voter.idx, { key: desired.key, contractId: contract.id });
          acceptedCount++;
          await reviewChoiceCampaignResult(game, { status: 'accepted', proposal, contract });
          continue;
        }
      }
      proposal.status = 'declined';
      proposal.reason = `${voter.name} kept their vote free.`;
      d.history.push({ turn: game.turnNo, kind: 'choice-declined', fromId: sponsor.idx, toId: voter.idx,
        text: `${voter.name} declined ${sponsor.name}’s vote bargain on ${src.name}.` });
      game.lg(`🗳️ ${voter.name} declined the vote bargain and keeps their vote free.`, 'diplomacy');
      await reviewChoiceCampaignResult(game, { status: 'declined', proposal, reason: proposal.reason });
    }
    return forced;
  }

  U.initDiplomacy = function (game, enabled) {
    game.diplomacy = {
      enabled: !!enabled, unlockAfterRounds: UNLOCK_ROUNDS,
      contracts: [], proposals: [], history: [], rapport: {},
      proposalCounts: {}, pairProposalCounts: {}, rejectedPairs: {},
      lastStandCounts: {}, lastStandPairs: {}, botLastStandRoundCounts: {},
      botRoundCounts: {}, botPairRounds: {}, botHumanOfferRound: -99,
      nextProposalId: 1, nextContractId: 1, nextStackId: 1, nextChoiceCampaignId: 1,
    };
    return game.diplomacy;
  };

  U.DIPLOMACY_UNLOCK_ROUNDS = UNLOCK_ROUNDS;
  U.diplomacyClauseLabel = clauseLabel;
  U.evaluateDiplomacyProposal = evaluateProposal;

  G.diplomacyStatus = function () { refresh(this); return status(this); };
  G.diplomacyClauseOptions = function (actor, beneficiary) { refresh(this); return clauseOptions(this, actor, beneficiary); };
  // Inspect the exact terms with the same rules as Send, without recording an
  // attempt, predicting a bot's private evaluation, or allocating a proposal.
  G.previewDiplomacy = function (from, to, requestKey, offerKey) {
    refresh(this);
    const request = clauseFromKey(this, to, from, requestKey);
    const offer = clauseFromKey(this, from, to, offerKey);
    if (!from || !to || !request || !offer) return { ok: false, reason: REASONS.invalid, labels: [] };
    const check = validateProposal(this, { fromId: from.idx, toId: to.idx, request, offer });
    return { ...check, labels: [clauseLabel(this, request), clauseLabel(this, offer)] };
  };
  G.diplomacyGroupRemovalOptions = function (actor) { refresh(this); return groupRemovalOptions(this, actor); };
  G.diplomacyRunawayThreat = function () { return runawayThreat(this); };
  G.diplomacyPressureAttackOpportunity = function (actor, target) { refresh(this); return pressureAttackOpportunity(this, actor, target); };
  G.diplomacyStackKey = function (item) { return stackKey(this, item); };
  G.diplomacyCampaignForPublicChoice = function (sponsor, src, options, predicted) {
    return runChoiceCampaign(this, sponsor, src, options, predicted || new Map());
  };
  G.diplomacyRecordPublicChoice = function (contractId, voter, key) {
    const contract = activeContracts(this).find(item => item.id === Number(contractId) && item.kind === 'choice-bargain');
    if (!contract) return false;
    const clause = contract.clauses.find(item => item.type === 'choice_vote' && item.actorId === voter.idx && item.state === 'active');
    if (!clause || clause.choiceKey !== key) return false;
    setClauseState(this, contract, clause, 'fulfilled', `the promised public vote was cast for ${clause.choiceLabel || key}`);
    return true;
  };

  G.proposeDiplomacy = function (from, to, requestKey, offerKey) {
    refresh(this);
    const request = clauseFromKey(this, to, from, requestKey);
    const offer = clauseFromKey(this, from, to, offerKey);
    if (!request || !offer) return { status: 'rejected', reason: REASONS.invalid };
    const proposal = makeProposal(this, from, to, request, offer, from.isAI ? 'bot' : 'human');
    const check = validateProposal(this, proposal);
    if (!check.ok) return { status: 'rejected', reason: check.reason };
    if (from.isAI && !to.isAI && !publicExchangeIsFair(this, proposal, to)) {
      proposal.status = 'rejected'; proposal.reason = REASONS.oneSided;
      return { status: 'rejected', reason: REASONS.oneSided, proposal };
    }
    if (!from.isAI) recordHumanAttempt(this, from, to);
    state(this).proposals.push(proposal);
    if (!to.isAI) {
      proposal.status = 'pending-human';
      this.lg(`🕊️ ${from.name} sent ${to.name} a diplomacy proposal.`, 'diplomacy');
      announceProposal(this, proposal, `${from.name} sent ${to.name} a proposal. ${clauseLabel(this, proposal.request)} ${clauseLabel(this, proposal.offer)}`);
      return { status: proposal.status, proposal };
    }
    announceProposal(this, proposal, `${from.name} offered ${to.name}: ${clauseLabel(this, proposal.request)} ${clauseLabel(this, proposal.offer)}`);
    const verdict = evaluateProposal(this, proposal, to);
    proposal.reason = verdict.reason;
    proposal.math = verdict.math;
    if (verdict.status === 'accepted') return { status: 'accepted', proposal, contract: activateProposal(this, proposal), reason: verdict.reason };
    if (verdict.status === 'countered' && !from.isAI) {
      proposal.status = 'countered';
      const counter = reciprocalCounter(this, proposal, to, from);
      if (counter) {
        state(this).proposals.push(counter);
        this.lg(`🕊️ ${to.name} made ${from.name} a counteroffer.`, 'diplomacy');
        this.note('diplomacy', { text: `${to.name} made a counteroffer.`, proposal: counter });
        return { status: 'countered', proposal: counter, reason: counter.reason };
      }
    }
    proposal.status = 'rejected';
    state(this).rejectedPairs[pairKey(from, to)] = boardSignature(this);
    state(this).history.push({
      turn: this.turnNo, kind: 'rejected', fromId: from.idx, toId: to.idx, reason: verdict.reason,
      text: `${to.name} rejected ${from.name}’s proposal.`,
    });
    return { status: 'rejected', proposal, reason: verdict.reason };
  };

  G.diplomacyLastStandStatus = function (actor) { refresh(this); return lastStandStatus(this, actor); };
  G.diplomacyLastStandOptions = function (actor, beneficiary) { refresh(this); return lastStandOptions(this, actor, beneficiary); };

  // A last stand skips the ordinary proposal budget — a player who is one turn
  // from elimination should not be told to come back next round — but it is
  // limited on its own: twice per table round, once per opponent, and only
  // while the public board still says they are dying.
  G.proposeLastStandDiplomacy = function (from, to, requestKey, offerKey) {
    refresh(this);
    const d = state(this);
    if (!d) return { status: 'rejected', reason: REASONS.disabled };
    const options = lastStandOptions(this, from, to);
    if (!options.eligible) return { status: 'rejected', reason: options.reason };
    if (!options.requests.some(option => option.key === requestKey) ||
      !options.offers.some(option => option.key === offerKey)) return { status: 'rejected', reason: REASONS.lastStandShape };
    const round = roundKey(this, from);
    const pair = `${round}:${to.idx}`;
    if (d.lastStandPairs[pair]) return { status: 'rejected', reason: REASONS.lastStandPair };
    const request = buildClause(this, to, from, requestKey);
    const offer = buildClause(this, from, to, offerKey);
    if (!request || !offer || !LAST_STAND_REQUEST_TYPES.has(request.type) || !LAST_STAND_OFFER_TYPES.has(offer.type))
      return { status: 'rejected', reason: REASONS.lastStandShape };
    const proposal = makeProposal(this, from, to, request, offer, from.isAI ? 'bot-last-stand' : 'last-stand');
    proposal.lastStand = true;
    proposal.signals = options.signals.slice();
    const check = validateProposal(this, proposal, { botInitiated: true });
    if (!check.ok) return { status: 'rejected', reason: check.reason };
    d.lastStandCounts[round] = (d.lastStandCounts[round] || 0) + 1;
    d.lastStandPairs[pair] = true;
    d.proposals.push(proposal);
    this.lg(`🩸 ${from.name} makes a last stand to ${to.name}: ${clauseLabel(this, offer)}`, 'diplomacy');
    announceProposal(this, proposal, `${from.name} is at risk of elimination and offers ${to.name}: ${clauseLabel(this, offer)} In return: ${clauseLabel(this, request)}`);
    if (!to.isAI) {
      proposal.status = 'pending-human';
      proposal.reason = `${from.name} is at risk of elimination (${options.signals.join('; ')}).`;
      return { status: proposal.status, proposal };
    }
    const verdict = evaluateProposal(this, proposal, to);
    proposal.reason = verdict.reason;
    proposal.math = verdict.math;
    if (verdict.status === 'accepted')
      return { status: 'accepted', proposal, contract: activateProposal(this, proposal), reason: verdict.reason };
    proposal.status = 'rejected';
    d.rejectedPairs[pairKey(from, to)] = boardSignature(this);
    d.history.push({
      turn: this.turnNo, kind: 'rejected', fromId: from.idx, toId: to.idx, reason: verdict.reason,
      text: `${to.name} refused a last stand from ${from.name}.`,
    });
    this.lg(`🩸 ${to.name} refused a last stand from ${from.name}.`, 'diplomacy');
    return { status: 'rejected', proposal, reason: verdict.reason };
  };

  G.proposeGroupRemovalDiplomacy = function (from, optionKey) {
    refresh(this);
    const option = groupRemovalOptions(this, from).find(candidate => candidate.key === optionKey);
    if (!option) return { status: 'rejected', reason: REASONS.invalid };
    const d = state(this), key = roundKey(this, from);
    if ((d.proposalCounts[key] || 0) >= 2) return { status: 'rejected', reason: REASONS.rate };
    if (option.supporterIds.some(id => d.pairProposalCounts[`${key}:${id}`]))
      return { status: 'rejected', reason: REASONS.pairRate };
    const proposal = makeGroupRemovalProposal(this, option, from.isAI ? 'bot' : 'human');
    const check = validateGroupRemovalProposal(this, proposal);
    if (!check.ok) return { status: 'rejected', reason: check.reason };
    recordHumanAttempt(this, from, player(this, option.supporterIds[0]));
    for (const id of option.supporterIds) d.pairProposalCounts[`${key}:${id}`] = 1;
    state(this).proposals.push(proposal);
    const responder = player(this, proposal.toId);
    if (responder && !responder.isAI && responder !== from) {
      proposal.status = 'pending-human';
      proposal.reason = `${from.name} proposes a public three-player answer to ${option.targetPlayerName}’s lead.`;
      this.lg(`🕊️ ${from.name} proposed a table deal to ${option.participantNames.join(', ')}.`, 'diplomacy');
      announceProposal(this, proposal);
      return { status: proposal.status, proposal };
    }
    const contract = activateGroupRemovalProposal(this, proposal);
    return contract ? { status: 'accepted', proposal, contract } : { status: 'rejected', proposal, reason: REASONS.invalid };
  };

  G.respondToDiplomacyProposal = function (proposalId, accept, responder) {
    refresh(this);
    const d = state(this);
    const proposal = d && d.proposals.find(item => item.id === Number(proposalId) && item.status === 'pending-human');
    if (!proposal || proposal.toId !== responder.idx) return { status: 'rejected', reason: REASONS.invalid };
    if (!accept) {
      proposal.status = 'declined';
      d.rejectedPairs[pairKey(player(this, proposal.fromId), responder)] = boardSignature(this);
      d.history.push({
        turn: this.turnNo, kind: 'declined', fromId: proposal.fromId, toId: proposal.toId,
        text: `${responder.name} declined ${player(this, proposal.fromId)?.name || 'a player'}’s proposal.`,
      });
      this.lg(`🕊️ ${responder.name} declined the diplomacy proposal.`, 'diplomacy');
      return { status: 'declined', proposal };
    }
    if (proposal.kind === 'group-removal') {
      const check = validateGroupRemovalProposal(this, proposal);
      if (!check.ok) { proposal.status = 'expired'; return { status: 'rejected', reason: check.reason, proposal }; }
      const contract = activateGroupRemovalProposal(this, proposal);
      return contract ? { status: 'accepted', proposal, contract } : { status: 'rejected', reason: REASONS.invalid, proposal };
    }
    const check = validateProposal(this, proposal, { botInitiated: true });
    if (!check.ok) { proposal.status = 'expired'; return { status: 'rejected', reason: check.reason, proposal }; }
    return { status: 'accepted', proposal, contract: activateProposal(this, proposal) };
  };

  G.diplomacyRefresh = function () { refresh(this); };

  G.diplomacyAttackBlocked = function (actor, target) {
    refresh(this);
    const defender = defenderOf(target);
    if (!actor || !defender) return false;
    return activeClauses(this, clause => SHIELD_TYPES.has(clause.type) && clause.actorId === actor.idx && clause.beneficiaryId === defender.idx).length > 0;
  };

  G.diplomacyAttackTargetsFor = function (card, targets, forced) {
    const raw = (targets || []).filter(target => this.canAttackTarget(card, target));
    const allowed = raw.filter(target => !this.diplomacyAttackBlocked(card.ctrl, target));
    return allowed.length || !forced ? allowed : raw;
  };

  G.diplomacyRequiredAttackTarget = function (actor) {
    refresh(this);
    const entry = activeClauses(this, clause => AGGRESSION_TYPES.has(clause.type) && clause.actorId === actor.idx)[0];
    if (!entry) return null;
    const target = player(this, entry.clause.targetPlayerId);
    const opportunity = pressureAttackOpportunity(this, actor, target);
    if (opportunity.safe) return target;
    // A two-combat pledge is conditional in each combat. An unsafe first
    // combat does not erase the promise to make a sound attack in the second.
    if (entry.clause.type === 'crusade_pledge') return null;
    setClauseState(this, entry.contract, entry.clause, 'void', 'no tactically sound attack remained; a certain free block did not count as able');
    return null;
  };

  G.diplomacyVoidAttackPromise = function (actor, target, reason) {
    const defender = defenderOf(target);
    for (const { contract, clause } of activeClauses(this, current => current.actorId === actor.idx &&
      ((SHIELD_TYPES.has(current.type) && defender && current.beneficiaryId === defender.idx) ||
       (AGGRESSION_TYPES.has(current.type) && current.targetPlayerId === (target && target.idx))))) {
      setClauseState(this, contract, clause, 'void', reason || 'a Magic requirement made the promise impossible');
    }
  };

  G.diplomacyAfterCombat = function (actor) {
    refresh(this);
    for (const { contract, clause } of activeClauses(this, current => current.actorId === actor.idx && COMBAT_TYPES.has(current.type)))
      setClauseState(this, contract, clause, 'fulfilled', 'the promised combat ended');
    // A crusade covers two combats: the first one only counts down.
    for (const { contract, clause } of activeClauses(this, current => current.actorId === actor.idx && current.type === 'crusade_pledge')) {
      clause.combatsRemaining = Math.max(0, (clause.combatsRemaining || 1) - 1);
      if (!clause.combatsRemaining) setClauseState(this, contract, clause, 'fulfilled', 'both promised combats ended');
      else this.lg(`⚔️ ${player(this, clause.actorId)?.name || 'A player'} owes ${clause.combatsRemaining} more crusade attack${clause.combatsRemaining === 1 ? '' : 's'} on ${clauseTargetName(this, clause)}.`, 'diplomacy');
    }
  };

  G.diplomacyEndTurn = function (actor) {
    refresh(this);
    // A promise made during the actor's current turn lasts through their next
    // complete turn; one made outside it also ends only after their next turn.
    // `createdActorTurns` prevents cleanup on the creation turn from shortening
    // "through your next turn" to only a few remaining phases.
    for (const { contract, clause } of activeClauses(this, current => current.actorId === actor.idx &&
      TURN_TYPES.has(current.type) && actor.turnsStarted > current.createdActorTurns + ((current.turnsSpan || 1) - 1))) {
      if (clause.type === 'remove_permanent') {
        const target = namedPermanent(this, clause);
        setClauseState(this, contract, clause,
          target && target.zone === 'battlefield' && target.ctrl.idx === clause.targetControllerId ? 'broken' : 'fulfilled',
          target && target.zone === 'battlefield' ? 'the announced removal deadline was missed' : 'the named threat left the battlefield');
      } else setClauseState(this, contract, clause, 'fulfilled', 'the promised turn ended');
    }
    refresh(this);
  };

  G.diplomacyFilterTargets = function (candidates, spec, src, ctrl, opts = {}) {
    refresh(this);
    // Contextual vote bargains may become active before the normal turn-three
    // offer builder unlocks. Once accepted, their concrete promises must still
    // be enforceable; only forced Magic choices may bypass them.
    if (!state(this) || opts.allowForced) return candidates;
    let filtered = candidates.filter(target => !targetBlockingEntries(this, ctrl, target, src, spec).length);
    const removal = activeClauses(this, clause => clause.type === 'remove_permanent' && clause.actorId === ctrl.idx &&
      clause.sourceCardId === (src && src.iid))[0];
    if (removal) {
      const promised = filtered.find(target => target && target.iid === removal.clause.targetCardId);
      if (promised) filtered = [promised];
    }
    return filtered;
  };

  G.diplomacyRequiredRemovalTarget = function (actor, source) {
    refresh(this);
    const entry = activeClauses(this, clause => clause.type === 'remove_permanent' && clause.actorId === actor.idx &&
      (!source || clause.sourceCardId === source.iid))[0];
    return entry ? this.byIid(entry.clause.targetCardId) : null;
  };

  G.diplomacyRecordRemovalAttempt = function (actor, source, targets) {
    const picked = (targets || []).flat().filter(Boolean);
    for (const { contract, clause } of activeClauses(this, current => current.type === 'remove_permanent' &&
      current.actorId === actor.idx && current.sourceCardId === source.iid && picked.some(target => target.iid === current.targetCardId))) {
      setClauseState(this, contract, clause, 'fulfilled', `${source.name} was cast targeting the named threat`);
    }
  };

  G.diplomacyHandleForcedTarget = function (ctrl, target, src, spec) {
    for (const { contract, clause } of targetBlockingEntries(this, ctrl, target, src, spec))
      setClauseState(this, contract, clause, 'void', 'a mandatory Magic target made the promise impossible');
  };

  G.diplomacyView = function (viewer) {
    refresh(this);
    const d = state(this), st = status(this);
    if (!d) return { status: st, activeContracts: [], incoming: [], opponents: [], recent: [], offersRemaining: 0 };
    const key = roundKey(this, viewer);
    return {
      status: st,
      activeContracts: activeContracts(this).map(contract => ({
        id: contract.id, kind: contract.kind || 'bilateral', title: contract.title || `Agreement #${contract.id}`,
        status: contract.status, fromId: contract.fromId, toId: contract.toId,
        participantIds: (contract.participantIds || [contract.fromId, contract.toId]).slice(),
        participantNames: (contract.participantIds || [contract.fromId, contract.toId]).map(id => player(this, id)?.name || 'Player'),
        clauses: contract.clauses.map(clause => ({ state: clause.state, label: clauseLabel(this, clause) })),
      })),
      incoming: d.proposals.filter(proposal => proposal.status === 'pending-human' && proposal.toId === viewer.idx).map(proposal => ({
        id: proposal.id, kind: proposal.kind || 'bilateral', title: proposal.title || 'New offer',
        fromId: proposal.fromId, fromName: player(this, proposal.fromId)?.name || 'Bot',
        participantNames: (proposal.participantIds || [proposal.fromId, proposal.toId]).map(id => player(this, id)?.name || 'Player'),
        clauses: (proposal.clauses || [proposal.request, proposal.offer]).filter(Boolean).map(clause => clauseLabel(this, clause)),
        request: proposal.request ? clauseLabel(this, proposal.request) : '', offer: proposal.offer ? clauseLabel(this, proposal.offer) : '', reason: proposal.reason || '',
        publicBalance: proposal.publicBalance ? Object.assign({}, proposal.publicBalance.to) : null,
        isCounteroffer: !!proposal.isCounteroffer, originalProposalId: proposal.originalProposalId || null,
        lastStand: !!proposal.lastStand, signals: (proposal.signals || []).slice(),
      })),
      opponents: viewer.opponents(this).map(other => ({ id: other.idx, name: other.name, relation: relation(this, viewer, other) })),
      recent: d.history.slice(-6).map(entry => ({
        turn: entry.turn, kind: entry.kind, text: entry.text || entry.reason || 'A negotiation ended.',
      })),
      offersRemaining: Math.max(0, 2 - (d.proposalCounts[key] || 0)),
      lastStand: (() => {
        const gate = lastStandStatus(this, viewer);
        return {
          eligible: gate.eligible, reason: gate.reason, signals: gate.signals.slice(),
          remaining: gate.remaining,
          opponents: gate.eligible ? viewer.opponents(this)
            .filter(other => lastStandOptions(this, viewer, other).eligible &&
              !d.lastStandPairs[`${key}:${other.idx}`] && !hasPairContract(this, viewer, other))
            .map(other => ({ id: other.idx, name: other.name })) : [],
        };
      })(),
      groupRemovalOptions: groupRemovalOptions(this, viewer).map(option => ({
        key: option.key, title: option.title, sourceName: option.sourceName, targetName: option.targetName,
        targetPlayerName: option.targetPlayerName, participantNames: option.participantNames.slice(), labels: option.labels.slice(),
      })),
    };
  };

  // The bot picks the player who is doing the most to kill it and offers the
  // exclusive promise that costs it least of what it still needs.
  async function botLastStand(game, from) {
    if (!lastStandStatus(game, from).eligible) return null;
    const d = state(game);
    const round = roundKey(game, from);
    if ((d.botLastStandRoundCounts[completedRounds(game)] || 0) >= 1) return null;
    const candidates = activePlayers(game)
      .filter(other => other !== from && !d.lastStandPairs[`${round}:${other.idx}`] && !hasPairContract(game, from, other))
      .filter(other => !game.diplomacyAttackBlocked(other, from) &&
        (unblockableIncoming(game, from, [other]) > 0 || pressureAttackOpportunity(game, other, from).safe))
      .map(other => ({ other, pressure: visibleAttackPower(game, other, from) }))
      .sort((a, b) => b.pressure - a.pressure || a.other.idx - b.other.idx);
    for (const { other } of candidates) {
      const options = lastStandOptions(game, from, other);
      if (!options.eligible || !options.requests.length) continue;
      const ranked = options.offers.map(option => {
        const request = buildClause(game, other, from, options.requests[0].key);
        const offer = buildClause(game, from, other, option.key);
        const proposal = { fromId: from.idx, toId: other.idx, request, offer, lastStand: true };
        if (!validateProposal(game, proposal, { botInitiated: true }).ok) return null;
        // Pick the cheapest workable commitment. Do not interrupt the human
        // to watch a bot receive an offer it already knows it cannot accept.
        if (other.isAI && evaluateProposal(game, proposal, other).status !== 'accepted') return null;
        return { option, cost: -clauseDelta(game, offer, from) };
      }).filter(Boolean)
        .filter(entry => Number.isFinite(entry.cost))
        .sort((a, b) => a.cost - b.cost);
      for (const { option } of ranked) {
        const result = game.proposeLastStandDiplomacy(from, other, options.requests[0].key, option.key);
        if (!result.proposal) continue;
        d.botLastStandRoundCounts[completedRounds(game)] = 1;
        if (result.status === 'pending-human') d.botHumanOfferRound = status(game).rounds;
        if (game.reviewDiplomacyWithHuman) await game.reviewDiplomacyWithHuman({
          source: 'bot-last-stand', status: result.status, proposal: result.proposal || null,
          contract: result.contract || null, reason: result.reason || '',
        });
        return result;
      }
    }
    return null;
  }

  G.processDiplomacyCheckpoint = async function (active) {
    refresh(this);
    const d = state(this), st = status(this);
    if (!d || !st.unlocked || !active || !active.isAI || d.proposals.some(proposal => proposal.status === 'pending-human')) return null;
    const round = String(st.rounds);
    const runaway = runawayThreat(this);
    if (runaway && runaway.p === active) return null;
    const from = active;
    // A bot that is about to be eliminated begs before it bargains.
    const lastStand = await botLastStand(this, from);
    if (lastStand) return lastStand;
    if ((d.botRoundCounts[round] || 0) >= 1) return null;
    const group = groupRemovalOptions(this, from)[0];
    if (group) {
      d.botRoundCounts[round] = (d.botRoundCounts[round] || 0) + 1;
      const result = this.proposeGroupRemovalDiplomacy(from, group.key);
      if (result && result.status === 'pending-human') d.botHumanOfferRound = st.rounds;
      if (result && this.reviewDiplomacyWithHuman) await this.reviewDiplomacyWithHuman({
        source: 'bot-checkpoint', status: result.status, proposal: result.proposal,
        contract: result.contract || null, reason: result.reason || '',
      });
      return result;
    }
    const recipients = activePlayers(this).filter(candidate => candidate !== from &&
      candidate !== runaway?.p && !hasPairContract(this, from, candidate) &&
      d.botPairRounds[`${round}:${pairKey(from, candidate)}`] !== true);
    const candidates = botProposalCandidates(this, from, recipients);
    if (!candidates.length) return null;
    // If a human has a meaningful public-board deal available, bots address
    // them directly instead of silently spending every checkpoint on bot-bot deals.
    const humanCandidate = st.rounds - d.botHumanOfferRound >= 2 ? candidates.find(candidate => !candidate.to.isAI) : null;
    const chosen = humanCandidate || candidates[0], to = chosen.to;
    const proposal = makeProposal(this, from, to, chosen.request, chosen.offer, 'bot');
    d.botRoundCounts[round] = (d.botRoundCounts[round] || 0) + 1;
    d.botPairRounds[`${round}:${pairKey(from, to)}`] = true;
    d.proposals.push(proposal);
    if (!to.isAI) {
      proposal.status = 'pending-human';
      d.botHumanOfferRound = st.rounds;
      proposal.reason = `${from.name} sees a short-term table interest. Public threat value and your visible commitment cost were both checked before this offer was sent.`;
      this.lg(`🕊️ ${from.name} sent ${to.name} a diplomacy proposal.`, 'diplomacy');
      announceProposal(this, proposal, `${from.name} is asking you directly. ${clauseLabel(this, proposal.request)} ${clauseLabel(this, proposal.offer)}`);
      const result = { status: proposal.status, proposal };
      if (this.reviewDiplomacyWithHuman) await this.reviewDiplomacyWithHuman({
        source: 'bot-checkpoint', status: result.status, proposal,
      });
      return result;
    }
    this.lg(`🕊️ ${from.name} offered a short agreement to ${to.name}.`, 'diplomacy');
    announceProposal(this, proposal, `${from.name} offered ${to.name}: ${clauseLabel(this, proposal.request)} ${clauseLabel(this, proposal.offer)}`);
    const verdict = evaluateProposal(this, proposal, to);
    proposal.reason = verdict.reason;
    proposal.math = verdict.math;
    if (verdict.status === 'accepted') {
      const result = { status: 'accepted', proposal, contract: activateProposal(this, proposal) };
      if (this.reviewDiplomacyWithHuman) await this.reviewDiplomacyWithHuman({
        source: 'bot-checkpoint', status: result.status, proposal, contract: result.contract,
      });
      return result;
    }
    if (verdict.status === 'countered') {
      proposal.status = 'countered';
      const counter = reciprocalCounter(this, proposal, to, from);
      if (counter) {
        d.proposals.push(counter);
        this.lg(`🕊️ ${to.name} countered ${from.name}’s proposal.`, 'diplomacy');
        const reply = evaluateProposal(this, counter, from);
        counter.reason = reply.reason; counter.math = reply.math;
        if (reply.status === 'accepted') {
          const result = { status: 'accepted', proposal: counter, contract: activateProposal(this, counter) };
          if (this.reviewDiplomacyWithHuman) await this.reviewDiplomacyWithHuman({
            source: 'bot-checkpoint', status: result.status, proposal: counter, contract: result.contract,
          });
          return result;
        }
        counter.status = 'rejected';
      }
    } else proposal.status = 'rejected';
    d.history.push({
      turn: this.turnNo, kind: 'bot-rejected', fromId: from.idx, toId: to.idx, reason: verdict.reason,
      text: `${from.name} and ${to.name} negotiated but did not reach an agreement.`,
    });
    this.lg(`🕊️ ${from.name} and ${to.name} did not reach an agreement.`, 'diplomacy');
    const result = { status: 'rejected', proposal, reason: verdict.reason };
    if (this.reviewDiplomacyWithHuman) await this.reviewDiplomacyWithHuman({
      source: 'bot-checkpoint', status: result.status, proposal, reason: result.reason,
    });
    return result;
  };
})();
