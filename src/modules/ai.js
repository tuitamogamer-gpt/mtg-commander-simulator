// ===== ai.js =====
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
// Heuristic AI controller
(function () {
  const U = MTG;
  const COLORS = ['W', 'U', 'B', 'R', 'G'];

  function kittAttackTargets(game, card) {
    if (card.tapped || card.sick && !card.kw('haste') || !game.canAttackAtAll(card)) return [];
    return game.legalDeclarationAttackTargets(card).filter(target => game.attackTargetIsFree(card, target));
  }

  function kittTargetValue(game, player, card) {
    const destinations = kittAttackTargets(game, card);
    if (!destinations.length) return -1000;
    const power = Math.max(0, card.power);
    if (card.ctrl !== player) {
      // In a duel, goad does not protect us. Nor does it force payment of an
      // attack tax to reach another player. Do not pay to strengthen that foe.
      const alreadyGoaded = game.goadersOf(card).includes(player) || game.untilEffects.some(effect =>
        effect.notPlayer === player && (effect.kind === 'mustAttack' && effect.who === card.ctrl ||
          effect.kind === 'goadCard' && effect.iid === card.iid &&
          (effect.zoneVersion === undefined || effect.zoneVersion === card.zoneVersion)));
      if (!destinations.some(target => target instanceof U.Player && target !== player) || alreadyGoaded) return -1000;
      return 3 + Math.min(6, power) * 0.5 - (card.kw('lifelink') ? 3 : 0);
    }
    const trample = card.kw('trample') ? 0 : Math.max(0, ...destinations.map(target => {
      const defender = MTG.defendingPlayerV92(target);
      const blockers = game.creatures(defender).filter(blocker => game.canBlock(blocker, card));
      return blockers.length ? Math.min(4, Math.max(0, power + 2 - Math.min(...blockers.map(c => c.toughness)))) : 0;
    }));
    return (2 + trample) * (card.kw('double strike') ? 2 : 1) + (card.kw('lifelink') ? 1 : 0);
  }

  function kittTapCost(game, player, activePlayer, card) {
    if (activePlayer === player) {
      // Summoning sickness permits this tap payment and is cheap on our turn;
      // a creature that can attack loses its entire combat contribution.
      return kittAttackTargets(game, card).length
        ? 1 + Math.max(0, card.power) * (card.kw('double strike') ? 2 : 1) : 0.25;
    }
    // Summoning-sick creatures can still block on an opponent's turn.
    const incoming = game.creatures(activePlayer).filter(attacker =>
      kittAttackTargets(game, attacker).includes(player) && game.canBlock(card, attacker));
    return incoming.length ? 1 + Math.max(0, card.power) * 0.65 + Math.max(0, card.toughness) * 0.35 : 0.25;
  }

  MTG.kittKantoAIAction = function (game, player, q) {
    const hint = q.aiHint || q.spec?.aiHint || {};
    if (q.type === 'chooseTargets' && hint.goal === 'kittKanto') {
      const picks = q.candidates.slice().sort((a, b) =>
        kittTargetValue(game, player, b) - kittTargetValue(game, player, a) || a.iid - b.iid).slice(0, 1);
      return {kind:'chooseTargets', picks};
    }
    if (!(q.type === 'chooseOption' && hint.kind === 'kittKanto') &&
      !(q.type === 'chooseCards' && hint.kind === 'kittKantoTap')) return null;
    const activePlayer = hint.activePlayer;
    const pool = (q.from || game.creatures(player)).filter(card =>
      card.zone === 'battlefield' && card.ctrl === player && card.is('Creature') && !card.tapped);
    const costs = new Map(pool.map(card => [card, kittTapCost(game, player, activePlayer, card)]));
    const sorted = pool.slice().sort((a, b) => costs.get(a) - costs.get(b) || a.iid - b.iid);
    const targets = game.legalTargets(U.T.creature({filter:(g,c)=>c.ctrl===activePlayer}), hint.src, player);
    let best = {score:0, picks:[]};
    for (const target of targets) {
      // Reserve the intended attacker before selecting the two tap costs.
      const picks = sorted.filter(card => card !== target).slice(0, 2);
      if (picks.length !== 2) continue;
      const score = kittTargetValue(game, player, target) - picks.reduce((sum, card) => sum + costs.get(card), 0);
      if (score > best.score) best = {score, picks};
    }
    // Once Yes has been chosen, still satisfy the mandatory payment if a
    // caller forced that choice or the original opportunity disappeared.
    if (q.type === 'chooseCards') return {kind:'chooseCards', picks:best.picks.length ? best.picks : sorted.slice(0, 2)};
    const value = best.score > 0 ? 'yes' : 'no';
    return {kind:'chooseOption', value, option:q.options.find(option => option.key === value)};
  };

  // Valki's X must match a creature still linked to this ability. A legal
  // zero-mana activation with no copy choice makes no progress and can loop.
  // Share the same affordable values between both planners and X selection.
  MTG.valkiCopyXValues = function (game, player, source, ability, maxX = Infinity) {
    if (!ability?.bomValkiCopy) return null;
    const values = [...new Set(MTG.BOM.valkiCopyCards(source).map(card => card.mv))];
    const cost = game.abilityManaCost(player, source, ability.cost.mana, {ability});
    return values.filter(x => x <= maxX && game.canPayMana(player, cost,
      {card: source, isAbility: true, cdkCostHasX: !!cost.x},
      {xVal: x, artifactAbilityAlreadyUsed: source.is('Artifact')}));
  };

  // During an entry replacement the incoming land is structurally inserted,
  // but is not available for real payments yet. Compare the future legal
  // spell/ability windows after it enters tapped or untapped. The hypothetical
  // battlefield view and characteristics are restored before the choice ends.
  function untappedLandOpportunity(g, p, card) {
    if (!g || !p || !card || card.zone !== 'battlefield' || card.ctrl !== p || !card.def.mana) return false;
    const originalTapped = !!card.tapped;
    const originalCur = card.cur;
    const originalEntrySnapshot = g._battlefieldEntryReplacementSnapshot;
    // handleETB deliberately runs before the normal post-move recalc. Supply
    // only the printed characteristics needed by legality probes; this object
    // never escapes the synchronous comparison below.
    if (!card.cur) {
      card.cur = {
        types: (card.def.types || []).slice(),
        subtypes: (card.def.subtypes || []).slice(),
        super: (card.def.super || []).slice(),
        colors: card.def.colorsOverride || U.colorsOfCost(card.def.cost || ''),
        kw: new Set(card.def.kws || []),
        extraAbilities: [],
        extraMana: [],
        abilitiesDisabled: false,
        activationDisabled: false,
        equipCost: card.def.equip,
        power: Number(card.def.power) || 0,
        toughness: Number(card.def.toughness) || 0,
      };
    }
    const castKey = entry => `${entry.card && entry.card.iid}|${entry.from || ''}|${entry.alt &&
      (entry.alt.name || entry.alt.label || entry.alt.altCostStr) || ''}`;
    const abilityKey = entry => `${entry.card && entry.card.iid}|${entry.idx ?? ''}|${entry.label ||
      entry.ability && entry.ability.label || ''}`;
    const legalWindow = () => {
      let casts = [];
      let abilities = [];
      let isManaSource = false;
      // During an as-enters replacement the new permanent intentionally has
      // no derived `cur` object yet. castableList/manaSources support that
      // state, while older activatableList implementations may not; one
      // unavailable probe must not hide a spell that the new land unlocks.
      try { if (typeof g.castableList === 'function') casts = g.castableList(p); } catch (error) { casts = []; }
      try {
        if (typeof g.activatableList === 'function') {
          abilities = g.activatableList(p, true).filter(entry => !entry.manaAbility);
        }
      } catch (error) { abilities = []; }
      try {
        isManaSource = typeof g.manaSources === 'function' &&
          g.manaSources(p, null, { includeRestricted: true }).some(source => source.card === card);
      } catch (error) { isManaSource = false; }
      return {
        casts,
        abilities,
        castKeys: new Set(casts.map(castKey)),
        abilityKeys: new Set(abilities.map(abilityKey)),
        isManaSource,
      };
    };

    try {
      if(g._entryReplacementPhase && originalEntrySnapshot && !originalEntrySnapshot.includes(card)) {
        // Include only this entrant. Other simultaneous entrants still await
        // their replacement choices and cannot finance this land's payment.
        g._battlefieldEntryReplacementSnapshot = [...originalEntrySnapshot,card];
      }
      card.tapped = false;
      const untapped = legalWindow();
      card.tapped = true;
      const tapped = legalWindow();
      if (!untapped.isManaSource || tapped.isManaSource) return false;
      if (untapped.casts.some(entry => !tapped.castKeys.has(castKey(entry)))) return true;
      if (untapped.abilities.some(entry => !tapped.abilityKeys.has(abilityKey(entry)))) return true;
      return false;
    } catch (error) {
      // An optional life payment must fail closed if a custom card exposes a
      // malformed affordability hook.  Entering tapped is always rules-legal.
      return false;
    } finally {
      card.tapped = originalTapped;
      card.cur = originalCur;
      g._battlefieldEntryReplacementSnapshot = originalEntrySnapshot;
    }
  }

  function openCombatPower(g, p) {
    if (!g || typeof g.creatures !== 'function') return 0;
    const byOpponent = new Map();
    for (const creature of g.creatures()) {
      if (!creature.ctrl || creature.ctrl === p || creature.ctrl.lost || creature.tapped ||
          creature.cur && creature.cur.cantAttack) continue;
      byOpponent.set(creature.ctrl, (byOpponent.get(creature.ctrl) || 0) + Math.max(0, Number(creature.power) || 0));
    }
    return Math.max(0, ...byOpponent.values());
  }

  MTG.shouldBotPayLifeForUntappedLand = function (g, p, card, rawLifeCost) {
    const lifeCost = Math.max(0, Number(rawLifeCost) || 0);
    if (!lifeCost || !p || p.life <= lifeCost) return false;
    const lifeAfter = p.life - lifeCost;
    // Keep a quarter of the starting life total in reserve. A duel also
    // needs to survive the opponent's visible attack plus a small burn spell.
    const pressure = openCombatPower(g, p) + 2;
    const safetyFloor = g?.format === 'standard' ? Math.max(5, pressure) : Math.max(10, Math.min(24, pressure));
    if (lifeAfter <= safetyFloor) return false;
    return untappedLandOpportunity(g, p, card);
  };

  // ============================================================
  // THREAT ASSESSMENT — ko je najveća prijetnja za stolom?
  // ============================================================
  MTG.threat = function (g, q, viewer) {
    // objektivni dio
    let board = 0, engines = 0;
    for (const c of g.bf()) {
      if (c.ctrl !== q) continue;
      if (c.is('Creature')) {
        board += Math.max(0, c.power) * 0.9 + Math.max(0, c.toughness) * 0.2;
        if (c.kw('flying') || c.kw('trample') || c.kw('menace')) board += 0.8;
        if (c.kw('double strike')) board += Math.max(0, c.power) * 0.8;
        if (c.commander) board += 3;
      }
      const o = (c.def.oracle || '').toLowerCase();
      if (/whenever|at the beginning/.test(o)) engines += 1.2;
      if (/draw/.test(o)) engines += 0.8;
      if (c.is('Planeswalker')) engines += 4;
      if (c.def.mana && !c.is('Land')) engines += 0.5;
    }
    const resources = q.hand.length * 0.55 + g.lands(q).length * 0.35;
    let winProx = 0;
    // blizina pobjede: veliki život + tabla, poison, charge reaktor, commander damage nekome
    if (q.life >= 45) winProx += 2;
    for (const c of g.bf()) {
      if (c.ctrl === q && c.name === 'Darksteel Reactor') winProx += Math.min(10, (c.counters['charge'] || 0) * 0.6);
    }
    for (const other of g.players) {
      if (other === q || other.lost) continue;
      if ((other.poison || 0) >= 6) winProx += 4;
      for (const [iid, dmg] of Object.entries(other.commanderDamage || {})) {
        const cmd = g.byIid(parseInt(iid, 10));
        if (cmd && cmd.owner === q && dmg >= 12) winProx += (dmg - 10) * 0.5;
      }
      if (other.life <= 8) winProx += 1; // neko je pri kraju — svi koji imaju tablu su opasniji
    }
    if (g.monarch === q) winProx += 1.5;
    let score = board + engines + resources + winProx + q.life * 0.05;
    // subjektivni dio (iz ugla posmatrača)
    if (viewer && viewer !== q) {
      for (const [iid, dmg] of Object.entries(viewer.commanderDamage || {})) {
        const cmd = g.byIid(parseInt(iid, 10));
        if (cmd && cmd.owner === q) score += dmg * 0.35; // njegov commander me već tuče
      }
      const grudge = (viewer.grudges || {})[q.idx] || 0;
      score += Math.min(4, grudge * 0.8); // pamtim ko me napadao
    }
    return score;
  };
  MTG.threatTable = function (g, viewer) {
    return g.alivePlayers()
      .map(q => ({ p: q, score: Math.round(MTG.threat(g, q, viewer) * 10) / 10 }))
      .sort((a, b) => b.score - a.score);
  };

  // ============================================================
  // AI PERSONE — stilovi ponašanja botova
  // ============================================================
  const PERSONAS = {
    aggressive: {
      label: 'Aggressive', icon: '🗡️',
      atkThr: -0.6,        // napada i u lošim razmjenama
      atkRnd: 0.55,        // šansa da napadne i na graničnom skoru
      blockThr: 1.6,       // nerado blokira — čuva napadače
      lowLifeHunt: 2.2,    // juri igrače sa malo života
      focusLeader: 0.8,    // dijelom juri lidera
      castCreature: 0.9, castDamage: 0.9, castDefense: -0.6, castPolitics: 0,
      wipeBias: -1.5,      // ne voli wipe (ubija i njegove)
      counterBias: -0.5,
    },
    jimmy: {
      label: 'Jimmy — Aggressive Pressure', icon: '🔥', archetype: 'Aggressive', skill: 'jimmy-aggro-pressure',
      signature: true, name: 'Jimmy Wong', portrait: './assets/ai-personas/jimmy-wong.webp',
      signatureComments: {
        counter: ['Clear the way. We are ending this.', 'That was the only thing slowing us down.'],
        bigHit: ['No brakes. Keep the damage coming.', 'That is the opening—push through it.'],
        wipe: ['Reset done. Now we rebuild faster.', 'New board, same pressure. Let us go.'],
        monarch: ['The crown belongs at the front.', 'Cards and pressure? I will take both.'],
        copy: ['Twice the spell, twice the show.', 'If one is good, two close the game.'],
        engine: ['The engine is online. Time to attack.', 'Commander down. Pressure starts now.'],
      },
      // Public-game-inspired fallback weights. AI V2 applies commander-first
      // development, combat pressure, win protection and alpha/race modes.
      atkThr: -0.8, atkRnd: 0.5,
      blockThr: 1.8,
      lowLifeHunt: 1.5, focusLeader: 1.35,
      castCreature: 1.15, castDamage: 1.2, castDefense: -0.7, castPolitics: 0.6,
      wipeBias: -1.8, counterBias: -0.45,
    },
    rachel: {
      label: 'Rachel — Balanced Tablecraft', icon: '🧭', archetype: 'Balanced', skill: 'rachel-balanced-tablecraft',
      signature: true, name: 'Rachel Weeks', portrait: './assets/ai-personas/rachel-weeks.webp',
      signatureComments: {
        counter: ['That was the problem. Not anymore.', 'Clean answer. The table can breathe again.'],
        bigHit: ['Clean opening. Take the value.', 'Good combat—pressure without overcommitting.'],
        wipe: ['The table needed a reset.', 'That puts everyone back in the game.'],
        monarch: ['I will take the cards—and the attention.', 'The crown is worth defending for one more draw.'],
        copy: ['One good spell deserves a second look.', 'Flexible value is still value.'],
        engine: ['Engine online. Now let us read the table.', 'Good setup. Stay flexible and watch the leader.'],
      },
      // Public-game-inspired fallback weights. AI V2 balances development,
      // table-aware pressure, defensive interaction and a decisive finish.
      atkThr: 0.65, atkRnd: 0.18,
      blockThr: -0.15,
      lowLifeHunt: 0.35, focusLeader: 1.9,
      keepBlockers: true,
      castCreature: 0.4, castDamage: 0.25, castDefense: 0.55, castPolitics: 1.05,
      wipeBias: 0.45, counterBias: 0.1,
    },
    opportunist: {
      label: 'Opportunist', icon: '🦅',
      // Zamjena za Pregovarača, koji se preklapao sa Uravnoteženim i nije
      // imao putanju do pobjede. Strvinar je mehanički njegova suprotnost:
      // pušta najjačeg da bježi i navaljuje na svakoga ko posrne.
      atkThr: 0.15, atkRnd: 0.4,
      blockThr: 0.9,       // radije čuva napadače nego što blokira
      lowLifeHunt: 3.2,    // definišuća osobina — kljuca ranjene
      focusLeader: -1.2,   // AKTIVNO izbjegava najveću prijetnju
      castCreature: 0.4, castDamage: 1.0, castDefense: -0.2, castPolitics: 0.2,
      wipeBias: -1.2,      // wipe bi mu pobrisao vlastite napadače
      counterBias: -0.2,
    },
    post: {
      label: 'Post Malone — Opportunist Showstopper', icon: '🎤', archetype: 'Opportunist', skill: 'post-opportunist-showstopper',
      signature: true, name: 'Post Malone', portrait: './assets/ai-personas/post-malone.webp',
      signatureComments: {
        counter: ['Not tonight. Kill the track.', 'Cut that one before the chorus.'],
        bigHit: ['That one had a little extra on it.', 'Right place, right time—make it loud.'],
        wipe: ['Big finish. Empty stage.', 'Lights out. We start the next set.'],
        monarch: ['Put the crown under the spotlight.', 'Now that is a headline.'],
        copy: ['Run it back—louder.', 'Same spell, bigger encore.'],
        engine: ['Now this is getting interesting.', 'The headliner just reached the stage.'],
      },
      // Public-game-inspired fallback weights. AI V2 adds low-profile setup,
      // borrowed-power lines, calculated gambles and a decisive showtime.
      atkThr: 0.05, atkRnd: 0.32,
      blockThr: 0.85,
      lowLifeHunt: 3.15, focusLeader: -0.45,
      castCreature: 0.25, castDamage: 0.75, castDefense: 0.05, castPolitics: 0.65,
      wipeBias: -0.35, counterBias: 0.05,
    },
    olivia: {
      label: 'Olivia — Saboteur Instigator', icon: '🃏', archetype: 'Saboteur', skill: 'olivia-saboteur-instigator',
      signature: true, name: 'Olivia Gobert-Hicks', portrait: './assets/ai-personas/olivia-gobert-hicks.webp',
      signatureComments: {
        counter: ['No, no—your plan was funnier unfinished.', 'I liked that spell much better in the graveyard.'],
        bigHit: ['A little chaos keeps the table honest.', 'See? One tiny opening, one enormous problem.'],
        wipe: ['I did not start the panic. I just aimed it.', 'Everyone wanted a new board. Probably.'],
        monarch: ['The crown makes such a useful target.', 'Perfect. Now everyone has to look over here.'],
        copy: ['Why cause one problem when two will do?', 'One complication felt a little too fair.'],
        engine: ['Perfect. Now everyone has a problem.', 'The setup is done. Let the misdirection begin.'],
      },
      // Public-game-inspired fallback weights. AI V2 adds safe probes,
      // threat-aware misdirection, targeted disruption and ambush finishes.
      atkThr: 0.25, atkRnd: 0.22,
      blockThr: 0.45,
      lowLifeHunt: 0.7, focusLeader: 1.75,
      keepBlockers: true,
      castCreature: 0.15, castDamage: 0.45, castDefense: 0.25, castPolitics: 1.85,
      wipeBias: 0.25, counterBias: 0.35,
    },
    passive: {
      label: 'Defensive', icon: '🛡️',
      atkThr: 2.4, atkRnd: 0.05,
      blockThr: -1.2,      // rado blokira
      lowLifeHunt: 0.5, focusLeader: 0.5,
      keepBlockers: true,  // ne šalje sve u napad
      castCreature: 0.2, castDamage: -0.3, castDefense: 1.0, castPolitics: 0.2,
      wipeBias: 1.5, counterBias: 0.6,
    },
    josh: {
      label: 'Josh — Defensive Value', icon: '🧠', archetype: 'Defensive', skill: 'josh-value-engine',
      signature: true, name: 'Josh Lee Kwai', portrait: './assets/ai-personas/josh-lee-kwai.webp',
      signatureComments: {
        counter: ['Right threat, right answer, right time.', 'Hold the interaction until it actually matters.'],
        bigHit: ['That is the window. Take the clean hit.', 'Value first, pressure when the shields are down.'],
        wipe: ['Resources reset. We rebuild with cards in hand.', 'That exchange gets better the longer this game goes.'],
        monarch: ['One card a turn wins very quiet games.', 'The crown is a value engine if you can protect it.'],
        copy: ['Two-for-one? I will take that exchange.', 'That is exactly the kind of value we bank.'],
        engine: ['Value engine online. Now we play the long game.', 'Setup complete. Keep mana open and let it compound.'],
      },
      // Public-game-inspired fallback weights. AI V2 applies the full skill:
      // engine/card advantage, interaction reserve, end-step value and modes.
      atkThr: 2.8, atkRnd: 0.02,
      blockThr: -1.35,
      lowLifeHunt: 0.25, focusLeader: 1.8,
      keepBlockers: true,
      castCreature: -0.1, castDamage: -0.15, castDefense: 1.2, castPolitics: 1.1,
      wipeBias: 1.7, counterBias: 1.0,
    },
    teaser: {
      label: 'Saboteur', icon: '🃏',
      atkThr: 0.2, atkRnd: 0.45,
      blockThr: 0.8,
      lowLifeHunt: 0.8, focusLeader: 1.2,
      chaos: true,         // nasumično mijenja mete, bocka sve pomalo
      castCreature: 0.3, castDamage: 0.3, castDefense: 0, castPolitics: 1.6,
      wipeBias: 0.5, counterBias: 0.2,
    },
    balanced: {
      label: 'Balanced', icon: '⚖️',
      atkThr: 0.6, atkRnd: 0.3, blockThr: 0,
      lowLifeHunt: 1.2, focusLeader: 1.5,
      castCreature: 0, castDamage: 0, castDefense: 0, castPolitics: 0.3,
      wipeBias: 0, counterBias: 0,
    },
  };
  for (const [key, member] of Object.entries(MTG.COMMAND_ZONE_CREW)) {
    const { core, skill, name, description, icon } = member;
    PERSONAS[key] = Object.freeze({
      ...PERSONAS[core], name, description, icon, signature: true,
      label: skill.label, archetype: skill.archetype, skill: skill.id,
      portrait: './assets/ai-personas/' + key + '.svg',
      signatureComments: MTG.AI_CREW_COMMENTS[key],
    });
  }
  MTG.AI_STYLES = PERSONAS;
  const coreByLabel = new Map(Object.entries(PERSONAS)
    .filter(([, style]) => !style.signature).map(([key, style]) => [style.label, key]));
  MTG.getAICoreStyle = key => coreByLabel.get(PERSONAS[key]?.archetype) || key;

  const SIGNATURE_MOMENT_LABELS = {
    counter: 'CLUTCH ANSWER',
    bigHit: 'MOMENTUM SWING',
    wipe: 'TABLE SWING',
    monarch: 'CROWN CLAIMED',
    copy: 'VALUE DOUBLED',
    engine: 'ENGINE ONLINE',
  };
  const SIGNATURE_MOMENT_DELAYS = {
    counter: 1050,
    bigHit: 650,
    wipe: 1380,
    monarch: 500,
    copy: 650,
    engine: 3300,
  };

  function stableSignatureIndex(text, length) {
    let hash = 2166136261;
    for (const char of String(text)) {
      hash ^= char.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return length ? (hash >>> 0) % length : 0;
  }

  // Presentation-only classifier for completed, publicly observable game
  // outcomes. It never consumes the seeded gameplay RNG and never reacts to
  // hidden information or an AI's intention before the result actually lands.
  MTG.signatureReactionForEvent = function signatureReactionForEvent(game, event) {
    if (!game || !event || game.gameOver) return null;
    let actor = null;
    let moment = null;
    let detail = '';

    if (event.type === 'gameEffect' && event.kind === 'counterspell') {
      actor = event.source && event.source.ctrl;
      if (!actor || !event.stackObject || event.stackObject.ctrl === actor) return null;
      moment = 'counter';
      detail = event.stackObject.name || event.card && event.card.name || 'Stack object';
    } else if (event.type === 'gameEffect' && event.kind === 'damage' && event.targetKind === 'player') {
      actor = event.source && event.source.ctrl;
      const target = event.targetPlayer || event.target;
      const amount = Math.max(0, Number(event.amount) || 0);
      const commanderHit = !!(event.combat && event.source && event.source.commander && amount >= 4);
      if (!actor || !target || target === actor || (amount < 6 && !commanderHit)) return null;
      moment = 'bigHit';
      detail = `${amount} damage to ${target.name}`;
    } else if (event.type === 'gameEffect' && event.kind === 'boardWipe') {
      actor = event.source && event.source.ctrl;
      if (!actor) return null;
      const cards = (event.cards || []).filter(Boolean);
      const own = cards.filter(card => card.ctrl === actor).length;
      const opponents = cards.filter(card => card.ctrl && card.ctrl !== actor).length;
      if (opponents < 3 || opponents <= own) return null;
      moment = 'wipe';
      detail = `${opponents} opposing permanents cleared`;
    } else if (event.type === 'monarchChanged') {
      actor = event.player;
      if (!actor) return null;
      moment = 'monarch';
      detail = event.previous ? `Took the crown from ${event.previous.name}` : 'Became the Monarch';
    } else if (event.type === 'effectNotice' && (event.kind === 'spellCopy' || event.kind === 'abilityCopy')) {
      actor = event.player;
      if (!actor) return null;
      moment = 'copy';
      detail = event.spell && event.spell.name || event.ability && event.ability.name || 'Stack object copied';
    } else if (event.type === 'battlefieldArrival' && (event.kind === 'commander' || event.kind === 'powerhouse')) {
      actor = event.player;
      if (!actor) return null;
      moment = 'engine';
      detail = event.card && event.card.name || 'Signature permanent';
    }

    const styleKey = actor && actor.isAI && actor.aiStyle;
    const style = styleKey && PERSONAS[styleKey];
    const variants = style && style.signature && style.signatureComments && style.signatureComments[moment];
    if (!style || !variants || !variants.length || actor.lost) return null;

    const turn = Number.isFinite(game.turnNo) ? game.turnNo : 0;
    const seen = game._signatureReactionSeen || (game._signatureReactionSeen = new Set());
    const seenKey = `${turn}:${actor.idx}:${moment}`;
    if (seen.has(seenKey)) return null;
    seen.add(seenKey);
    if (seen.size > 80) {
      const keep = [...seen].slice(-40);
      seen.clear();
      keep.forEach(key => seen.add(key));
    }

    const sourceName = event.source && event.source.name || event.card && event.card.name || detail;
    const comment = variants[stableSignatureIndex(`${turn}:${actor.idx}:${moment}:${sourceName}`, variants.length)];
    return {
      player: actor,
      playerId: actor.idx,
      tableName: actor.name,
      style: styleKey,
      personaName: style.name,
      archetype: style.archetype,
      portrait: style.portrait,
      moment,
      label: SIGNATURE_MOMENT_LABELS[moment],
      comment,
      detail,
      delay: SIGNATURE_MOMENT_DELAYS[moment] || 500,
      duration: Math.max(1600, Number(game._signatureReactionDuration) || 3200),
    };
  };

  // Optional resource loops can be legal indefinitely (Kodama, a bounce land
  // and a landfall token maker). A local bot must eventually take the legal
  // decline branch. Card draws, a changed hand or damage to an opponent reset
  // the budget, so a progressing finite sequence is not mistaken for a loop.
  function optionalTriggerBudget(controller, game, player, query, accepted = false) {
    const hint = query.aiHint;
    const source = hint?.src || hint?.source;
    if (query.type !== 'chooseOption' || !['optTrigger', 'enduringScalelord', 'mode', 'optional'].includes(hint?.kind) || !source ||
      !query.options?.some(option => option.key === 'yes') || !query.options.some(option => option.key === 'no')) return false;
    if (controller._optionalTriggerBudget?.turn !== game.turnNo) controller._optionalTriggerBudget = { turn: game.turnNo, entries: new Map() };
    const eventCard = query.data?.card;
    const revealed = eventCard?.meta?.revealedTo;
    const knownEvent = eventCard && (revealed === 'all' || Array.isArray(revealed) && revealed.includes(player.idx) ||
      !eventCard.faceDown && (['battlefield','graveyard','exile','stack','command'].includes(eventCard.zone) ||
        eventCard.zone === 'hand' && eventCard.owner === player));
    // Copies of Scalelord trigger one another. Share the budget across them
    // and reduce accepted activations as the number of resulting triggers
    // grows, so a copied army cannot build thousands of optional stack items.
    const scalelord = hint.kind === 'enduringScalelord';
    const key = scalelord ? 'enduringScalelord' :
      `${source.iid}|${source.zoneVersion}|${hint.name || query.prompt}|${knownEvent ? eventCard.name : 'unknown event card'}`;
    const limit = scalelord ? Math.max(1, Math.floor(48 / Math.max(1,
      game.creatures(player).filter(card => card.name === source.name).length - 1))) : 24;
    const progress = JSON.stringify([player.hand.map(card => card.name).sort(), player.library.length,
      game.players.filter(other => other !== player).map(other => [other.life, other.poison, other.lost])]);
    const entries = controller._optionalTriggerBudget.entries;
    // A token copy is a new source with a fresh "once each turn" (Ondu
    // Spiritdancer copying itself under Secret Arcade), so same-named sources
    // also share one budget; otherwise the loop never trips a per-source limit.
    const keys = scalelord ? [key] : [key, `name|${source.name}|${hint.name || query.prompt}|${knownEvent ? eventCard.name : 'unknown event card'}`];
    let spent = false;
    for (const budgetKey of keys) {
      let entry = entries.get(budgetKey);
      if (!entry || entry.progress !== progress) { entry = { progress, accepted: 0 }; entries.set(budgetKey, entry); }
      if (accepted) entry.accepted++;
      if (entry.accepted >= limit) spent = true;
    }
    return spent;
  }
  MTG.optionalAITriggerBudget = optionalTriggerBudget;

  MTG.firstPayableAICardSelection = function (query, cards) {
    const payable = query.aiHint?.canPayRemaining;
    if (typeof payable !== 'function') return null;
    const minimum = query.min ?? 1;
    const visit = (start, picks) => {
      if (!payable(picks)) return null;
      if (picks.length === minimum) return picks;
      for (let index = start; index <= cards.length - (minimum - picks.length); index++) {
        const found = visit(index + 1, picks.concat(cards[index]));
        if (found) return found;
      }
      return null;
    };
    // Remaining mana cannot improve when more sources are reserved for a
    // sacrifice. Pruning failed partial sets avoids exponential dead branches.
    return visit(0, []);
  };

  class AIController {
    constructor(player, opts = {}) {
      this.p = player;
      this.difficulty = opts.difficulty === 'tough' ? 'hard' : (opts.difficulty || 'normal'); // easy | normal | hard
      this.style = PERSONAS[opts.style] ? opts.style : 'balanced';
      this.persona = PERSONAS[this.style];
      player.aiStyle = this.style;
      this.rnd = null;
    }
    r(g) { return g.rnd(); }

    // ---------- evaluation ----------
    cardValue(g, c) {
      // heuristic value of a card (for casting priority / discards)
      const d = c.def;
      let v = U.mv(d.cost || '') * 1.1;
      if (d.aiValue) v += d.aiValue;
      if (c.is('Land')) v = 1;
      if (c.is('Creature')) v += (parseInt(d.power || '0', 10) || 0) * 0.4 + (parseInt(d.toughness || '0', 10) || 0) * 0.25;
      const o = (d.oracle || '').toLowerCase();
      if (/draw (a|two|three|x|cards)/.test(o)) v += 1.6;
      if (/destroy target|exile target|deals? \d+ damage to (any target|target creature)/.test(o)) v += 1.4;
      if (/destroy all|each creature/.test(o)) v += 1.2;
      if (/create .*token/.test(o)) v += 1;
      if (/search your library/.test(o)) v += 1.2;
      if (/add \{|treasure/.test(o)) v += 0.8;
      if (c.commander) v += 3;
      return v;
    }

    permThreat(g, c) {
      // threat score of a permanent on battlefield
      let v = 0;
      if (c.is('Creature')) {
        // Koliko stvorenje STVARNO udara: pod Felotharom (i sličnima) šteta ide
        // po žilavosti, pa je procjena po snazi grubo potcjenjivala takve table
        // i AI ih nije napadao. dmgAmount poštuje assignByToughness.
        let hit = Math.max(0, c.power);
        try { hit = Math.max(hit, g.dmgAmount(c, 'normal')); } catch (e) { /* van borbe */ }
        v += hit * 1.1 + Math.max(0, c.toughness) * 0.3;
        if (c.kw('flying')) v += 1.2;
        if (c.kw('trample')) v += 1;
        if (c.kw('deathtouch')) v += 1;
        if (c.kw('lifelink')) v += 1;
        if (c.kw('double strike')) v += Math.max(0, c.power);
        if (c.commander) v += 4;
        v += (c.counters['+1/+1'] || 0) * 0.3;
      }
      const o = (c.def.oracle || '').toLowerCase();
      if (/whenever|at the beginning/.test(o)) v += 2;
      if (/draw/.test(o)) v += 1.5;
      if (c.is('Planeswalker')) v += 6;
      if (c.def.mana) v += 0.8;
      if (c.hasSub('Equipment')) v += 0.5;
      return v;
    }

    blightRecipientScore(g, card, n = 1) {
      const value = this.permThreat(g, card);
      const dies = card.toughness <= n;
      const oracle = (card.def.oracle || '').toLowerCase();
      const deathValue = /when(?:ever)? .*dies|when this creature dies|persist|undying/.test(oracle) ? 5 : 0;
      const tokenValue = card.isToken ? 3 : 0;
      const alreadyBlighted = (card.counters['-1/-1'] || 0) > 0 ? 1.5 : 0;
      return -value + deathValue + tokenValue + alreadyBlighted - (dies && !deathValue && !tokenValue ? 12 : 0);
    }

    counterRemovalScore(card, kind, n = 1) {
      const harmful = new Set(['-1/-1', '-0/-1', 'stun', 'finality', 'doom', 'bounty']);
      const goodForController = !harmful.has(kind);
      return (card.ctrl === this.p ? (goodForController ? -1 : 1) : (goodForController ? 1 : -1)) * n;
    }

    playerThreat(g, q) {
      return MTG.threat(g, q, this.p);
    }

    biggestThreatOpp(g) {
      const opps = this.p.opponents(g);
      if (!opps.length) return null;
      return opps.slice().sort((a, b) => this.playerThreat(g, b) - this.playerThreat(g, a))[0];
    }

    // ---------- main decide ----------
    async decide(g, q) {
      if (optionalTriggerBudget(this, g, this.p, q)) return 'no';
      if (MTG.chooseBotAction) {
        try {
          const prioritySessionKey = q.type === 'priority'
            ? `${g._prioritySessionId || 0}|${this.p.idx}` : null;
          const emptyPriorityKey = q.type === 'priority' && !g.stack.length
            ? `${g.turnNo}|${g.phase}|${g.step}|${this.p.idx}` : null;
          // The AI action generator always excludes manual mana activations.
          // With nothing else offered, pass is its only possible choice; skip
          // the full action ranking for each token trigger.
          if (q.type === 'priority' && !(q.casts || []).length &&
              !(q.acts || []).some(entry => !entry.manaAbility)) {
            if (this._v2PrioritySessionUsed === prioritySessionKey ||
                emptyPriorityKey && this._v2EmptyPriorityUsed === emptyPriorityKey) return {kind: 'pass'};
            const action = {kind: 'pass'}, reason = 'No non-mana response is available.';
            const log = {chosen: 'Pass priority', alternatives: [], score: 0,
              scoreBreakdown: {forcedPass: 0}, threatScores: {}, analyzedNodes: 0,
              reachedDepth: 0, tieBreak: false, seed: null, decisionTimeMs: 0,
              fallback: false, difficulty: this.difficulty, style: this.p.aiStyle || 'balanced',
              skill: MTG.getAIStyleSkill?.(this.p.aiStyle)?.id || null,
              mode: MTG.getAIStyleMode?.(g, this.p) ?? null, forcedPass: true};
            this.lastV2Decision = {action, score: 0, reason,
              consideredActions: [{action: log.chosen, score: 0, reason, scoreBreakdown: log.scoreBreakdown}], log};
            // Keep the history slot: repeat-activation policies inspect this
            // bounded ring, so removing passes would retain old actions longer.
            const history = g.aiDecisionLog ||= [];
            history.push({turn: g.turnNo, playerId: this.p.idx, playerName: this.p.name, ...log});
            if (history.length > 160) history.splice(0, history.length - 160);
            g.note('aiDecision', {player: this.p, decision: log});
            return action;
          }
          // A new threat or the next useful pump can warrant another action
          // within this priority session. The tactical plans reject redundant
          // unresolved protection and repeated activations without a gain.
          const usefulReaction = q.type === 'priority' && (
            !g.stack.length && (q.acts || []).some(entry => MTG.sacrificePumpPlan(g, this.p, entry)?.score > 0) ||
            (q.acts || []).some(entry => MTG.botReactionPlan(g, this.p, {kind: 'activate', entry})?.score > 0) ||
            (q.casts || []).some(entry => MTG.botReactionPlan(g, this.p, {kind: 'cast', ...entry})?.score > 0) ||
            this._v2PrioritySessionUsed === prioritySessionKey && MTG.standardBurnFinish(g, this.p, q.casts));
          if (prioritySessionKey && this._v2PrioritySessionUsed === prioritySessionKey && !usefulReaction) return { kind: 'pass' };
          if (emptyPriorityKey && this._v2EmptyPriorityUsed === emptyPriorityKey && !usefulReaction) return { kind: 'pass' };
          this.lastV2Decision = await MTG.chooseBotAction({
            gameState: g,
            botPlayerId: this.p.idx,
            difficulty: this.difficulty,
            actionWindow: q,
          });
          const answer = MTG.unwrapBotDecisionAction(this.lastV2Decision.action);
          if (answer === 'yes') optionalTriggerBudget(this, g, this.p, q, true);
          if (answer && answer.kind !== 'pass') {
            if (emptyPriorityKey) this._v2EmptyPriorityUsed = emptyPriorityKey;
            if (prioritySessionKey) this._v2PrioritySessionUsed = prioritySessionKey;
          }
          return answer;
        } catch (error) {
          // Stari kontroler je samo sigurnosni fallback i nikad ne zaobilazi
          // legalne liste koje mu je rules engine već dao.
          g.lg(`⚠️ AI V2 fallback (${this.p.name}): ${error.message}`, 'warn');
        }
      }
      switch (q.type) {
        case 'mulligan': return this.mulligan(g, q);
        case 'bottomCards': return this.bottomCards(g, q);
        case 'main': return this.mainAction(g, q);
        case 'priority': return this.priorityAction(g, q);
        case 'attackers': return this.attackers(g, q);
        case 'blockers': return this.blockers(g, q);
        case 'chooseTargets': return this.chooseTargets(g, q);
        case 'chooseCards': return this.chooseCards(g, q);
        case 'chooseOption': {
          const answer = this.chooseOption(g, q);
          if (answer === 'yes') optionalTriggerBudget(this, g, this.p, q, true);
          return answer;
        }
        case 'chooseMulti': return this.chooseMulti(g, q);
        case 'chooseX': return this.chooseX(g, q);
        case 'scry': return this.scry(g, q);
        case 'orderTriggers': return q.triggers.slice();
        default: return null;
      }
    }

    mulligan(g, q) {
      if (U.botOpeningRedraw) return U.botOpeningRedraw(q.player, q);
      const lands = q.player.hand.filter(c => c.is('Land')).length;
      if (q.player.hand.length - (q.mulls || 0) <= 5) return false;
      if (lands >= 2 && lands <= 5) return false;
      const cheap = q.player.hand.filter(c => !c.is('Land') && U.mv(c.def.cost || '') <= 2).length;
      if (lands === 1 && cheap >= 3 && q.player.hand.length <= 7 && !q.free) return false;
      return true;
    }

    bottomCards(g, q) {
      const p = q.player;
      if (U.botOpeningBottom) return U.botOpeningBottom(p, q.n);
      const sorted = p.hand.slice().sort((a, b) => this.cardValue(g, a) - this.cardValue(g, b));
      // keep ~3 lands
      const lands = p.hand.filter(c => c.is('Land'));
      const out = [];
      for (const c of sorted) {
        if (out.length >= q.n) break;
        if (c.is('Land') && lands.filter(l => !out.includes(l)).length <= 3) continue;
        out.push(c);
      }
      let i = 0;
      while (out.length < q.n && i < sorted.length) { if (!out.includes(sorted[i])) out.push(sorted[i]); i++; }
      return out.slice(0, q.n);
    }

    mainAction(g, q) {
      const p = q.player;
      // 1. play a land
      if (q.lands.length) {
        const untappedFirst = q.lands.slice().sort((a, b) => {
          const at = typeof a.def.entersTapped === 'function' ? 1 : (a.def.entersTapped ? 1 : 0);
          const bt = typeof b.def.entersTapped === 'function' ? 1 : (b.def.entersTapped ? 1 : 0);
          const av = (a.def.producesColors || []).length + (at ? -0.5 : 0.5);
          const bv = (b.def.producesColors || []).length + (bt ? -0.5 : 0.5);
          return bv - av;
        });
        return { kind: 'land', card: untappedFirst[0] };
      }
      // 2. score castables
      const scored = [];
      const wipes = [];
      if (MTG.botBoardWipeImpact) for (const e of q.casts) {
        const action = { kind: 'cast', card: e.card, alt: e.alt, from: e.from };
        const impact = MTG.botBoardWipeImpact(g, p, action);
        if (impact && impact.theirsLoss >= 4 && impact.netBenefit >= 3 && this.castScore(g, e) > 2) {
          wipes.push({ action, impact });
        }
      }
      for (const e of q.casts) {
        let v = this.castScore(g, e);
        // A sweep that takes this bot's own attackers waits for the second
        // main phase: they attack first (ai-v2.js, attackersLostToSweep).
        if (g.phase === 'main1' && wipes.some(wipe => wipe.action.card === e.card &&
          MTG.botAttackersLostToSweep?.(g, p, wipe.impact).length)) v = -1;
        v -= MTG.botWipeSequencingPenalty?.(g, p, { kind: 'cast', card: e.card }, v, wipes) || 0;
        if (v > 0) scored.push({ act: { kind: 'cast', card: e.card, alt: e.alt, from: e.from }, v });
      }
      for (const e of q.acts) {
        const v = this.activationScore(g, e);
        if (v > 0) scored.push({ act: { kind: 'activate', entry: e }, v });
      }
      if (!scored.length) return { kind: 'done' };
      scored.sort((a, b) => b.v - a.v);
      // small chance of suboptimal play on normal difficulty
      if (this.difficulty === 'normal' && scored.length > 1 && this.r(g) < 0.12) return scored[1].act;
      return scored[0].act;
    }

    castScore(g, e) {
      if (MTG.botShouldHoldInteraction(g, this.p, {kind: 'cast', ...e})) return -1;
      const reaction = MTG.botReactionPlan(g, this.p, {kind: 'cast', ...e});
      if (reaction) return reaction.score > 0 ? reaction.score : -1;
      const c = e.card, p = this.p;
      const P = this.persona;
      let v = this.cardValue(g, c);
      const phase = g.phase;
      const myCreatures = g.creatures(p).length;
      const oppCreatures = g.bf().filter(x => x.is('Creature') && x.ctrl !== p).length;
      const o = (c.def.oracle || '').toLowerCase();
      // persona sklonosti
      if (c.is('Creature')) v += P.castCreature;
      if (/deals? \d+ damage|destroy target creature|exile target creature/.test(o)) v += P.castDamage;
      if (/gain.*life|hexproof|indestructible|prevent|defender|counter target/.test(o)) v += P.castDefense;
      if (/goad|vote|each opponent may|gain control|tempting|monarch|suspect/.test(o)) v += P.castPolitics;
      // hold instants for opponents' turns (unless sorcery-speed window only or big value)
      if ((c.is('Instant') || c.kw('flash')) && !e.alt) {
        if (/counter target spell/.test(o)) return -1; // never main-phase counterspells
        if (/destroy target|exile target|damage/.test(o) && this.r(g) < 0.7) v -= 2.5;
      }
      // Share the effect-aware multiplayer evaluation with the main planner.
      const wipeImpact = MTG.botBoardWipeImpact?.(g, p, { kind: 'cast', card: c, alt: e.alt, from: e.from });
      if (wipeImpact) {
        const savesFromCombat = wipeImpact.netBenefit < 3 && MTG.botWipePreventsCombatLoss?.(g, p, wipeImpact);
        if (wipeImpact.netBenefit < 3 && !savesFromCombat) return -1;
        v += Math.max(0, wipeImpact.netBenefit) * 0.3 + P.wipeBias + (savesFromCombat ? 12 : 0);
      } else if (/destroy all creatures|deals? \d+ damage to each creature|13 damage/.test(o)) {
        const myPow = g.creatures(p).reduce((s, x) => s + x.power, 0);
        const oppPow = g.bf().filter(x => x.is('Creature') && x.ctrl !== p).reduce((s, x) => s + x.power, 0);
        if (oppPow < myPow + 6 - P.wipeBias * 2 || oppCreatures < 3) return -1;
        v += (oppPow - myPow) * 0.3 + P.wipeBias;
      }
      // removal needs a target worth it
      if (c.def.targets) {
        const specs = typeof c.def.targets === 'function' ? c.def.targets(g, c, e.alt || {}) : c.def.targets;
        let ok = true;
        for (const spec of specs) {
          const cands = g.legalTargets(spec, c, p);
          if (!cands.length && !spec.upTo) ok = false;
          if (spec.aiHint && spec.aiHint.goal === 'removal') {
            const best = Math.max(0, ...cands.filter(x => x instanceof MTG.CardInst && x.ctrl !== p).map(x => this.permThreat(g, x)));
            if (best < 4) v -= 3; else v += Math.min(4, best * 0.35);
          }
        }
        if (!ok) return -1;
      }
      // ramp early
      if (/search your library.*land|add \{/.test(o) && g.turnNo < 14) v += 2.2;
      if (c.def.mana && g.turnNo < 12) v += 1.6;
      // commander priority
      if (c.commander) v += 2.5;
      // curve: prefer spending most mana
      v += Math.min(U.mv(c.def.cost || ''), 6) * 0.25;
      // don't dump hand into empty board vs punisher? keep simple.
      return v;
    }

    activationScore(g, e) {
      const c = e.card;
      if (e.cycling) {
        // cycle lands/extra when flooded
        const lands = g.lands(this.p).length;
        if (c.is('Land') && lands >= 5) return 3;
        if (this.p.hand.length > 5 && this.r(g) < 0.3) return 1.5;
        return 0;
      }
      if (e.plot) return this.p.hand.length > 4 ? 1.2 : 0;
      if (e.foretell) return this.p.hand.length > 3 ? 1.4 : 0.6;
      if (e.ninjutsu) {
        const weakest = Math.min(...(e.ninjutsuAttackers || []).map(card => this.cardValue(g, card)));
        return Number.isFinite(weakest) ? Math.max(1.2, this.cardValue(g, c) - weakest + 2) : 0;
      }
      if (e.suspend) return 1.5;
      if (e.equip) {
        const clampPlan = MTG.skullclampEquipPlan(g, this.p, c);
        if (clampPlan) return clampPlan.score;
        const cands = g.creatures(this.p).filter(x => x.iid !== c.attachedTo);
        if (!cands.length) return 0;
        return c.attachedTo ? 0 : 2.5;
      }
      if (e.crew) {
        return g.phase === 'main1' && !c.is('Creature') ? 2.2 : 0;
      }
      const a = e.ability;
      if (!a) return 0;
      const token = MTG.standardTokenPlan(g, this.p, c, a);
      if (token) return token.score;
      const reaction = MTG.botReactionPlan(g, this.p, {kind: 'activate', entry: e});
      if (reaction) return reaction.score;
      const pumpPlan = MTG.sacrificePumpPlan(g, this.p, e);
      if (pumpPlan) return pumpPlan.score;
      const copyValues = MTG.valkiCopyXValues(g, this.p, c, a);
      if (copyValues) return copyValues.length ? 6 : -100;
      if (a.aiScore) return a.aiScore(g, c, this.p);
      if (a.loyalty !== undefined) return 3;
      const label = (a.label || '').toLowerCase();
      if (/mana|boja/.test(label)) return 0; // manu rješava solver
      // Utility zemlje i slično su ranije padale na default 0.8 i nikad nisu
      // bile odigrane jer ih je svako bacanje karte nadglasalo.
      let v;
      if (/vuci|draw|karta/.test(label)) v = 3.2;
      else if (/nađi|naci|traži|trazi|search|tutor|basic|forest|plains|island|swamp|mountain/.test(label)) v = 2.6;
      else if (/uništi|unisti|šteta|steta|fight|gubi|lose|destroy|damage|exile|egzil/.test(label)) v = 2.4;
      else if (/token|vjeverica|squirrel|treasure|food|clue|human|spirit|soldier|wolf|\d\/\d/.test(label)) v = 2.3;
      else if (/monstrosity|level|counter|\+1\/\+1/.test(label)) v = 2.0;
      else if (/neblokiran|unblockable|double strike|deathtouch|lifelink|trample|flying|haste|vigilance|indestructible|hexproof|menace|\+\d/.test(label)) {
        // borbeni bonusi vrijede samo prije borbe
        v = g.phase === 'main1' ? 2.1 : 0.5;
      } else v = 0.9;
      // U drugoj glavnoj fazi neiskorištena mana ionako propada, pa su
      // aktivirane sposobnosti tada osjetno vrjednije od čekanja.
      if (g.phase === 'main2') v += 1.6;
      return v;
    }

    priorityAction(g, q) {
      const p = q.player;
      // respond only with instants/abilities when valuable
      const stackTop = g.stack[g.stack.length - 1];
      for (const e of q.casts) {
        if (MTG.botShouldHoldInteraction(g, p, {kind: 'cast', ...e})) continue;
        const reaction = MTG.botReactionPlan(g, p, {kind: 'cast', ...e});
        if (reaction) {
          if (reaction.score > 0) return {kind: 'cast', ...e};
          continue;
        }
        const c = e.card;
        const o = (c.def.oracle || '').toLowerCase();
        if (/counter target spell/.test(o) && stackTop && stackTop.kind === 'spell' && stackTop.ctrl !== p) {
          if (MTG.isUncounterable && MTG.isUncounterable(g, stackTop)) continue;
          const casterThreat = this.playerThreat(g, stackTop.ctrl);
          const isLeader = MTG.threatTable(g, p)[0] && MTG.threatTable(g, p)[0].p === stackTop.ctrl;
          const threat = U.mv(stackTop.card.def.cost || '') + (stackTop.card.commander ? 2 : 0) + (isLeader ? 1 : 0) + this.persona.counterBias;
          if (threat >= 4 || stackTop.targets.flat().some(t => t instanceof MTG.CardInst && t.ctrl === p)) {
            return { kind: 'cast', card: c, alt: e.alt, from: e.from };
          }
        }
        // removal in response: only vs commander-ish big stuff entering? keep simple: EOT before my turn
        if (g.phase === 'end' && g.nextPlayer(g.turnPlayer) === p && !g.stack.length) {
          if (/draw|scry|create|treasure/.test(o) && (c.is('Instant') || c.kw('flash'))) {
            if (this.r(g) < 0.8) return { kind: 'cast', card: c, alt: e.alt, from: e.from };
          }
          if (/destroy target|exile target/.test(o)) {
            const best = this.bestRemovalTarget(g, c);
            if (best && best.v >= 6) return { kind: 'cast', card: c, alt: e.alt, from: e.from };
          }
        }
      }
      // AKTIVIRANE SPOSOBNOSTI na prioritetu. Ranije se gledao samo q.casts, pa
      // bot nikad nije koristio ništa aktivirano dok nešto stoji na stacku —
      // uključujući Stella Lee (kopiraj svoj spell), što je gasilo cijeli deck.
      for (const e of (q.acts || [])) {
        const a = e.ability;
        const reaction = MTG.botReactionPlan(g, p, {kind: 'activate', entry: e});
        if (reaction) {
          if (reaction.score > 0) return {kind: 'activate', entry: e};
          continue;
        }
        if (MTG.sacrificePumpPlan(g, p, e)?.score > 0) return {kind: 'activate', entry: e};
        if (!a || !a.targets) continue;
        const targetSpecs=typeof a.targets==='function'?a.targets(g,e.card,{player:p}):a.targets;
        const wantsSpell = targetSpecs.some(s => s.what === 'spell' || s.zone === 'stack');
        if (!wantsSpell) continue;
        // kopiraj/kontriraj cilja spell na stacku — biraj po tome ko ga kontroliše
        const mine = targetSpecs.some(s => (s.aiHint && /copy/i.test(s.aiHint.goal || '')));
        const cands = g.legalTargets(targetSpecs[0], e.card, p)
          .filter(so => mine ? so.ctrl === p : so.ctrl !== p);
        if (!cands.length) continue;
        const pick = cands[cands.length - 1];   // vrh stacka
        return { kind: 'activate', entry: e, targets: [pick] };
      }
      return { kind: 'pass' };
    }

    // izbor protivnika-mete po personi (drain/damage/discard efekti)
    pickOppPlayer(g, oppPlayers) {
      const P = this.persona;
      if (P.chaos && this.r(g) < 0.5) return oppPlayers[Math.floor(this.r(g) * oppPlayers.length)];
      const leader = oppPlayers.slice().sort((a, b) => this.playerThreat(g, b) - this.playerThreat(g, a))[0];
      const lowest = oppPlayers.slice().sort((a, b) => a.life - b.life)[0];
      if (MTG.getAIBaseStyle(this.style) === 'aggressive' || MTG.getAIBaseStyle(this.style) === 'opportunist') return lowest; // dokrajči ranjene
      if (MTG.getAIBaseStyle(this.style) === 'passive') return leader;                // gađa prijetnju
      return this.r(g) < 0.6 ? leader : lowest;
    }

    bestRemovalTarget(g, card) {
      const specs = typeof card.def.targets === 'function' ? card.def.targets(g, card, {}) : card.def.targets;
      if (!specs) return null;
      const cands = g.legalTargets(specs[0], card, this.p).filter(x => x instanceof MTG.CardInst && x.ctrl !== this.p);
      if (!cands.length) return null;
      const best = cands.sort((a, b) => this.permThreat(g, b) - this.permThreat(g, a))[0];
      return { card: best, v: this.permThreat(g, best) };
    }

    attackers(g, q) {
      const p = this.p;
      const P = this.persona;
      const out = [];
      const pressure = new Map();
      const oppsByThreat = q.opponents.slice().sort((a, b) => this.playerThreat(g, b) - this.playerThreat(g, a));
      const leader = oppsByThreat[0];
      const grudges = p.grudges || {};
      // provokator: svaki combat bira "žrtvu dana" nasumično (težinski po threatu)
      let teaseTarget = null;
      if (P.chaos && q.opponents.length) {
        const weighted = [];
        for (const o of q.opponents) {
          const w = Math.max(1, Math.round(this.playerThreat(g, o)));
          for (let i = 0; i < w; i++) weighted.push(o);
        }
        teaseTarget = weighted[Math.floor(this.r(g) * weighted.length)];
      }
      // pasivan: koliko napadača smije poslati (čuva blokere)
      const myCreN = q.eligible.length;
      let atkBudget = Infinity;
      if (P.keepBlockers) atkBudget = Math.max(1, Math.ceil(myCreN / 2));

      for (const c of q.eligible) {
        const forced = q.forced.includes(c);
        let bestTarget = null, bestScore = -99, drawsBlock = false;
        for (const o of q.opponents) {
          // pregovarač: ne dira one koji ga nisu dirali i nisu lider (osim lethala)
          const isGrudge = (grudges[o.idx] || 0) > 0;
          const myDmg = g.dmgAmount(c, 'normal');
          const assessment = MTG.assessAttackAssignment?.(g, p, c, o, pressure.get(o) || 0);
          const blockers = assessment ? null : g.creatures(o).filter(b => g.canBlock(b, c));
          let score = 0;
          if (assessment) {
            score = assessment.score;
          } else if (!blockers.length) {
            score = myDmg * 1.2;
            if (o.life <= myDmg) score += 50;
          } else {
            const canKillMe = blockers.some(b => g.dmgAmount(b, 'normal') >= c.cur.toughness - c.damage || b.kw('deathtouch'));
            const iKillThem = blockers.some(b => myDmg >= b.cur.toughness - b.damage);
            score = myDmg * 0.5 - (canKillMe ? this.permThreat(g, c) * 0.7 : 0) + (iKillThem ? 1 : 0);
            if (c.kw('indestructible')) score += 2;
            if (myDmg >= 6 && c.kw('trample')) score += 2;
          }
          // persona modifikatori mete
          if (o === leader) score += P.focusLeader;
          if (o.life <= 12) score += P.lowLifeHunt;
          if (isGrudge) score += 0.8;
          if (teaseTarget && o === teaseTarget) score += 2.5;
          if (score > bestScore) { bestScore = score; bestTarget = o; drawsBlock = assessment?.drawsBlock; }
        }
        const threshold = (this.difficulty === 'tough' ? 0.6 : 0) + P.atkThr;
        if (forced || bestScore > threshold || (bestScore > 0 && this.r(g) < P.atkRnd)) {
          if (!forced && out.length >= atkBudget) continue;
          if (bestTarget || forced) out.push({ card: c, target: bestTarget || leader || q.opponents[0] });
          if (drawsBlock) pressure.set(bestTarget, (pressure.get(bestTarget) || 0) + 1);
        }
      }
      // provokator: ako ništa ne napada a ima sitne evazivce, bocni bar jednim
      if (P.chaos && !out.length && q.eligible.length && teaseTarget) {
        const small = q.eligible.filter(c => !q.forced.includes(c) && (c.kw('flying') || c.cur.unblockable || c.power <= 2) &&
          (!MTG.assessAttackAssignment || MTG.assessAttackAssignment(g, p, c, teaseTarget).score > 0))
          .sort((a, b) => a.power - b.power)[0];
        if (small && this.r(g) < 0.6) out.push({ card: small, target: teaseTarget });
      }
      return out;
    }

    blockers(g, q) {
      const p = this.p;
      const out = [];
      const used = new Set();
      const incoming = q.attackers.slice().sort((a, b) => g.dmgAmount(b, 'normal') - g.dmgAmount(a, 'normal'));
      const totalIncoming = incoming.reduce((s, a) => s + g.dmgAmount(a, 'normal'), 0);
      const lethalDanger = totalIncoming >= p.life;
      for (const a of incoming) {
        const dmg = g.dmgAmount(a, 'normal');
        const cands = q.potential.filter(b => out.filter(pair => pair.blocker === b).length < g.blockerCapacity(b) && g.canBlock(b, a));
        if (!cands.length) continue;
        // best block: kill attacker & survive > kill attacker & trade > chump if lethal danger
        let best = null, bestV = 0;
        for (const b of cands) {
          const bDmg = g.dmgAmount(b, 'normal');
          const iKill = bDmg >= a.cur.toughness - a.damage || b.kw('deathtouch');
          const iDie = dmg >= b.cur.toughness || a.kw('deathtouch');
          let v = 0;
          if (iKill && !iDie) v = 10 + this.permThreat(g, a);
          else if (iKill && iDie) v = this.permThreat(g, a) - this.permThreat(g, b) + 3;
          else if (!iDie) v = dmg * 0.6; // wall block
          else if (lethalDanger) v = dmg - this.permThreat(g, b) * 0.4;
          else v = -1;
          if (a.kw('trample')) v -= 1;
          if (v > bestV) { bestV = v; best = b; }
        }
        const thr = (lethalDanger ? -3 : (p.life < 15 ? 0.5 : 1.5)) + this.persona.blockThr;
        if (best && bestV > thr) {
          const minimum = g.blockerBounds(a).min;
          if (minimum > 1) {
            const others = cands.filter(b => b !== best).sort((x, y) => this.permThreat(g, x) - this.permThreat(g, y)).slice(0, minimum - 1);
            if (others.length === minimum - 1) for (const blocker of [best, ...others]) { out.push({blocker, attacker: a}); used.add(blocker); }
          } else {
            out.push({ blocker: best, attacker: a });
            used.add(best);
          }
        }
      }
      return g.blockDeclarationLegal(q.attackers, out) ? out : [];
    }

    chooseTargets(g, q) {
      const kitt = MTG.kittKantoAIAction(g, this.p, q);
      if (kitt) return kitt.picks;
      const controlDefense = MTG.domineeringWillAIAction(g, this.p, q);
      if (controlDefense) return controlDefense.picks;
      const token = MTG.standardTokenPlan(g, this.p, q.src, q.ability, q.candidates);
      if (token?.target) return [token.target];
      if (q.aiHint?.kind === 'equipTarget') {
        const clampPlan = MTG.skullclampEquipPlan(g, this.p, q.aiHint.card, q.candidates);
        if (clampPlan?.card) return [clampPlan.card];
      }
      const goal = q.aiHint && q.aiHint.goal || (q.spec && q.spec.aiHint && q.spec.aiHint.goal) || 'generic';
      let cands = q.candidates.slice();
      const reactions = cands.map(card => ({card, score: MTG.botReactionTargetValue(g, this.p, card, q)}));
      if (reactions.length && reactions.every(row => row.score !== null)) return reactions
        .sort((a, b) => b.score - a.score || a.card.iid - b.card.iid)
        .slice(0, q.max || q.min || 1).map(row => row.card);
      if(goal==='exchange-life-v18'){
        const players=cands.filter(p=>p instanceof MTG.Player),hint=q.spec?.aiHint||q.aiHint||{};
        if(hint.withYou)return players.filter(p=>p!==this.p).sort((a,b)=>b.life-a.life).slice(0,1);
        return players.sort((a,b)=>a.life-b.life).filter((p,i,list)=>i===0||i===list.length-1).slice(0,2);
      }
      if(goal==='donate-player-v9')return cands.filter(p=>p!==this.p).slice(0,1);
      // Copying an opposing permanent of the source's own name repeats the
      // source's trigger without end (Venser, Fervent Forger).
      if(goal==='frc-copy-opposing'){
        const fresh=cands.filter(c=>!(q.src&&c.name===q.src.name));
        return (fresh.length?fresh:cands).sort((a,b)=>this.permThreat(g,b)-this.permThreat(g,a)||a.iid-b.iid).slice(0,1);
      }
      if(goal==='donate-card-v9')return cands.sort((a,b)=>(a.ctrl===this.p?0:100)+this.permThreat(g,a)-(b.ctrl===this.p?0:100)-this.permThreat(g,b)).slice(0,1);
      if(goal==='exchange-control-v9'){
        const own=cands.filter(c=>c.ctrl===this.p).sort((a,b)=>this.permThreat(g,a)-this.permThreat(g,b))[0],other=cands.filter(c=>c.ctrl!==this.p).sort((a,b)=>this.permThreat(g,b)-this.permThreat(g,a))[0];return own&&other?[own,other]:cands.slice(0,2);
      }
      if (q.aiHint && q.aiHint.avoidCostSource && q.src) {
        const survivingTargets = cands.filter(target => target !== q.src);
        if (survivingTargets.length >= (q.min === undefined ? 1 : q.min)) cands = survivingTargets;
      }
      const avoidedCopyTargets = q.aiHint && q.aiHint.copyTargetPolicy === 'spread'
        ? new Set(q.aiHint.copyUsedTargetIids || []) : null;
      if (avoidedCopyTargets && avoidedCopyTargets.size) {
        const unused = cands.filter(target =>
          !(target instanceof MTG.CardInst) || !avoidedCopyTargets.has(target.iid));
        const hostile = /removal|destroy|exile|bounce|tap/.test(goal) && goal !== 'untap';
        const useful = unused.filter(target => !(target instanceof MTG.CardInst) ||
          (hostile ? target.ctrl !== this.p && !(q.aiHint.removalKind === 'destroy' && target.kw('indestructible'))
            : goal === 'untap' ? target.ctrl === this.p : true));
        const min = q.min !== undefined ? q.min : 1;
        if (useful.length >= min) cands = useful;
      }
      if (q.spec && q.spec.distinctCtrl) {
        // najviše jedna meta po kontroloru — zadrži najprijeteću po svakom
        const seenCtrl = new Set();
        cands = cands.slice().sort((a, b) =>
          (b instanceof MTG.CardInst ? this.permThreat(g, b) : 0) - (a instanceof MTG.CardInst ? this.permThreat(g, a) : 0)
        ).filter(x => {
          if (!(x instanceof MTG.CardInst) || !x.ctrl) return true;
          if (seenCtrl.has(x.ctrl)) return false;
          seenCtrl.add(x.ctrl);
          return true;
        });
      }
      const p = this.p;
      const min = q.min !== undefined ? q.min : 1;
      const max = q.max || 1;
      const pick = sorted => {
        if(q.spec?.oracleGroupPickV22)return q.spec.oracleGroupPickV22(g,sorted,min,max);
        if (q.spec?.sameGraveyard) {
          const groups = new Map();
          for (const card of sorted) {
            if (!groups.has(card.owner)) groups.set(card.owner, []);
            groups.get(card.owner).push(card);
          }
          sorted = [...groups.values()].find(group => group.length >= min) || [];
        }
        return sorted.slice(0, Math.max(min, Math.min(max, sorted.length)));
      };
      if (q.aiHint?.deathReturn) return pick(cands.slice().sort((a, b) =>
        MTG.deathReturnTargetValue(g, p, b) - MTG.deathReturnTargetValue(g, p, a)));
      if(q.aiHint?.oracleNameGroup){
        const beneficial=/buff|protect|recur/.test(goal),destroy=q.aiHint.oracleNameGroup.effect.action==='destroy';
        const score=card=>destroy&&card.kw('indestructible')?0:Math.max(1,this.permThreat(g,card))*((card.ctrl===p)===beneficial?1:-1);
        const ranked=cands.map(card=>({card,value:MTG.OracleV8NameGroups.targetValue(g,p,card,q,score)})).sort((a,b)=>b.value-a.value||a.card.iid-b.card.iid);
        return ranked.filter((row,index)=>index<min||row.value>0).slice(0,max).map(row=>row.card);
      }
      const byThreatDesc = cands.filter(x => x instanceof MTG.CardInst).sort((a, b) => this.permThreat(g, b) - this.permThreat(g, a));
      const enemyPerms = byThreatDesc.filter(x => x.ctrl !== p);
      const myPerms = byThreatDesc.filter(x => x.ctrl === p);
      const oppPlayers = cands.filter(x => x instanceof MTG.Player && x !== p);
      switch (goal) {
        case 'counterTransferDonor': case 'counterTransferRecipient': return cands.slice().sort((a,b)=>MTG.OracleV8CounterTransfers.targetValue(p,b,q)-MTG.OracleV8CounterTransfers.targetValue(p,a,q)||a.iid-b.iid).slice(0,Math.max(min,Math.min(max,cands.length)));
        case 'oracleBasePT': {
          const scored = cands.map(card => ({card, value: MTG.oracleBasePTTargetValue(g, p, card, q)}))
            .sort((a,b) => b.value - a.value || a.card.iid - b.card.iid);
          return scored.filter((row,index) => index < min || row.value > 0).slice(0,max).map(row => row.card);
        }
        case 'blink-delayed': {
          // Your permanent returns at the next end step. From an end step that
          // is the next turn's, so only a save is worth it (ai-v2.js,
          // delayedBlinkValue); elsewhere the most valuable one goes.
          const value = card => MTG.delayedBlinkTargetValue?.(g, p, card) ?? 1 + Math.max(0, this.permThreat(g, card)) * 0.01;
          const scored = cands.map(card => ({card, value: value(card)}))
            .sort((a,b) => b.value - a.value || a.card.iid - b.card.iid);
          return scored.filter((row,index) => index < min || row.value > 0).slice(0,max).map(row => row.card);
        }
        case 'blight': {
          const n = q.aiHint && q.aiHint.n || 1;
          const mine = myPerms.slice().sort((a, b) => this.blightRecipientScore(g, b, n) - this.blightRecipientScore(g, a, n));
          return mine.length ? [mine[0]] : pick(cands);
        }
        case 'counterRemoval': {
          const scored = byThreatDesc.slice().map(card => ({
            card,
            score: Object.entries(card.counters || {}).reduce((sum, [kind, amount]) =>
              sum + this.counterRemovalScore(card, kind, amount), 0),
          })).sort((a, b) => b.score - a.score || this.permThreat(g, b.card) - this.permThreat(g, a.card));
          return scored.length ? [scored[0].card] : pick(cands);
        }
        case 'removal': case 'removalLand': {
          // A destroy does nothing to an indestructible permanent. The choice
          // says that it destroys in its hint, its label or only its printed
          // text (ai-v2.js, choiceDestroys).
          const effective = MTG.targetChoiceDestroys?.(g, p, q)
            ? enemyPerms.filter(card => !card.kw('indestructible')) : enemyPerms;
          if (effective.length) return pick(effective);
          if (min === 0) return [];
          if (enemyPerms.length) return pick(enemyPerms);
          return pick(byThreatDesc.length ? byThreatDesc : cands);
        }
        case 'damage': {
          const n = (q.aiHint && q.aiHint.n) || 3;
          const killable = enemyPerms.filter(c => c.is('Creature') && c.cur.toughness - c.damage <= n);
          if (killable.length && this.permThreat(g, killable[0]) > 3) return [killable[0]];
          if (oppPlayers.length) return [this.pickOppPlayer(g, oppPlayers)];
          if (enemyPerms.length) return [enemyPerms[0]];
          return pick(cands);
        }
        case 'buff': case 'copy': case 'copyBestToken': case 'octavia': {
          if (goal === 'octavia') {
            const smallMine = myPerms.filter(c => c.is('Creature')).sort((a, b) => a.power - b.power);
            if (smallMine.length) return [smallMine[0]];
          }
          if (myPerms.length) {
            const sorted = myPerms.sort((a, b) => this.permThreat(g, b) - this.permThreat(g, a));
            return [sorted[0]];
          }
          return pick(cands);
        }
        case 'tap': {
          const untappedEnemies = enemyPerms.filter(card => !card.tapped);
          if (untappedEnemies.length) return pick(untappedEnemies);
          if (min === 0) return [];
          const untapped = byThreatDesc.filter(card => !card.tapped);
          return pick(untapped.length ? untapped : byThreatDesc);
        }
        case 'untap': {
          const tappedMine = myPerms.filter(card => card.tapped);
          if (tappedMine.length) return pick(tappedMine);
          if (min === 0) return [];
          const tapped = byThreatDesc.filter(card => card.tapped);
          return pick(tapped.length ? tapped : byThreatDesc);
        }
        case 'magmaOpusDamage': {
          const chosen = [];
          let left = 4;
          const killable = enemyPerms.filter(card => card.is('Creature') || card.is('Planeswalker'))
            .sort((a, b) => this.permThreat(g, b) - this.permThreat(g, a));
          for (const card of killable) {
            const need = Math.max(1, card.toughness - card.damage);
            if (need <= left && chosen.length < max) { chosen.push(card); left -= need; }
          }
          if (chosen.length) return chosen;
          if (oppPlayers.length) return [this.pickOppPlayer(g, oppPlayers)];
          return min ? pick(cands) : [];
        }
        case 'chargeCounter': {
          const score = card => {
            if (card.name === 'Darksteel Reactor') return 100 + (card.counters.charge || 0);
            if (card.def.stationCreatureAt) return (card.counters.charge || 0) < card.def.stationCreatureAt
              ? 80 - (card.def.stationCreatureAt - (card.counters.charge || 0)) : 10 + this.permThreat(g, card);
            if (card.is('Artifact')) return 10 + (card.counters.charge || 0);
            return 0;
          };
          const mine = myPerms.slice().sort((a, b) => score(b) - score(a));
          return mine.length ? [mine[0]] : (min ? pick(cands) : []);
        }
        case 'proliferate': {
          const beneficial = new Set(['+1/+1', 'loyalty', 'charge', 'indestructible', 'shield', 'lore', 'quest', 'acorn', 'soul', 'hour', 'level', 'oil']);
          const harmful = new Set(['-1/-1', '-0/-1', 'stun', 'finality', 'doom', 'bounty']);
          return cands.filter(subject => {
            if (subject instanceof MTG.Player) return subject===p?!(subject.poison||0)&&((subject.counters?.energy||0)>0||(subject.counters?.experience||0)>0):(subject.poison||0)>0;
            const kinds = Object.keys(subject.counters).filter(kind => (subject.counters[kind] || 0) > 0);
            const good = kinds.some(kind => beneficial.has(kind));
            const bad = kinds.some(kind => harmful.has(kind));
            return subject.ctrl === p ? good && !bad : bad && !good;
          }).slice(0, max);
        }
        case 'protect': case 'fightMine': {
          if (myPerms.length) return [myPerms[0]];
          return pick(cands);
        }
        case 'counter': {
          return pick(cands);
        }
        case 'drain': case 'maxHand': case 'lordOfPain': {
          if (goal === 'lordOfPain') {
            const caster = q.aiHint.caster;
            const others = oppPlayers.filter(x => x !== caster);
            const poolx = (others.length ? others : oppPlayers);
            if (poolx.length) return [poolx.sort((a, b) => a.life - b.life)[0]];
          }
          if (goal === 'maxHand' && oppPlayers.length) return [oppPlayers.sort((a, b) => b.hand.length - a.hand.length)[0]];
          if (oppPlayers.length) return [this.pickOppPlayer(g, oppPlayers)];
          return pick(cands);
        }
        case 'gyHate': {
          if (oppPlayers.length) return [oppPlayers.sort((a, b) => b.graveyard.length - a.graveyard.length)[0]];
          return pick(cands);
        }
        case 'drawSelf': {
          const me = cands.find(x => x === p);
          if (me) return [me];
          return pick(cands);
        }
        case 'discard': {
          const opponentsWithCards = oppPlayers.filter(player => player.hand.length > 0)
            .sort((a, b) => b.hand.length - a.hand.length || this.playerThreat(g, b) - this.playerThreat(g, a));
          if (opponentsWithCards.length) return [opponentsWithCards[0]];
          return pick(oppPlayers.length ? oppPlayers : cands);
        }
        case 'gift': {
          const me = cands.find(x => x === p);
          if (me) return [me];
          if (oppPlayers.length) return [oppPlayers.slice().sort((a, b) => this.playerThreat(g, a) - this.playerThreat(g, b)
            || a.idx - b.idx)[0]];
          return pick(cands);
        }
        case 'bounce': {
          if (enemyPerms.length) return pick(enemyPerms);
          return min ? pick(cands) : [];
        }
        case 'aura': {
          // enchant own land preferably a basic
          const mine = myPerms.filter(c => c.is('Land'));
          if (mine.length) return [mine.sort((a, b) => ((a.def.super || []).includes('Basic') ? -1 : 1))[0]];
          return pick(cands);
        }
        case 'evasion': case 'animateLand': case 'steal': case 'fightTaunter': case 'reanimate': case 'bestGyCast': case 'lifegainMax': {
          if (goal === 'steal' && enemyPerms.length) return [enemyPerms[0]];
          if (goal === 'fightTaunter' && enemyPerms.length) return [enemyPerms[0]];
          if (goal === 'lifegainMax' && myPerms.length) return [myPerms.sort((a, b) => b.power - a.power)[0]];
          if (goal === 'animateLand' && myPerms.length) return [myPerms.filter(c => !c.tapped)[0] || myPerms[0]];
          if (goal === 'evasion' && myPerms.length) return [myPerms[0]];
          if (goal === 'reanimate' || goal === 'bestGyCast') {
            const sorted = cands.slice().sort((a, b) => this.cardValue(g, b) - this.cardValue(g, a));
            return [sorted[0]];
          }
          return pick(cands);
        }
        case 'copySpell': {
          return pick(cands);
        }
        case 'shadrixTarget': {
          const mode = q.aiHint.mode;
          if (mode === 'draw' || mode === 'counters' || mode === 'token') {
            const me = cands.find(x => x === p);
            if (me && (mode !== 'token' || true)) return [me];
          }
          return pick(cands);
        }
        default: {
          if (min === 0 && !enemyPerms.length && !oppPlayers.length && !myPerms.length) return [];
          // An unhinted destroy is aimed at what it can destroy.
          const effective = enemyPerms.length && (goal === 'generic' || goal === 'destroy') && MTG.targetChoiceDestroys?.(g, p, q)
            ? enemyPerms.filter(card => !card.kw('indestructible')) : enemyPerms;
          if (effective.length) return pick(effective);
          if (enemyPerms.length && min === 0) return [];
          if (enemyPerms.length) return pick(enemyPerms);
          return pick(cands);
        }
      }
    }

    chooseCards(g, q) {
      const kitt = MTG.kittKantoAIAction(g, this.p, q);
      if (kitt) return kitt.picks;
      if (q.max === 0) return [];
      if(q.aiHint?.kind==='amplify-v9')return q.from.slice(0,q.max);
      if(q.aiHint?.kind==='devour-v9'){
        const sorted=q.from.slice().sort((a,b)=>this.permThreat(g,a)-this.permThreat(g,b));
        const cheap=sorted.filter(c=>c.isToken||this.permThreat(g,c)<2).slice(0,q.max);
        return cheap.length?cheap:Number(q.aiHint.source.def.toughness)<=0?sorted.slice(0,1):[];
      }
      if(q.aiHint?.kind==='champion-v9')return q.from.slice().sort((a,b)=>this.permThreat(g,a)-this.permThreat(g,b)).slice(0,1);
      if(q.aiHint?.exploitSource)return (q.from||[]).slice().sort((a,b)=>MTG.OracleV8Exploit.value(g,this.p,q.aiHint.exploitSource,q.aiHint.sourceVersion,b)-MTG.OracleV8Exploit.value(g,this.p,q.aiHint.exploitSource,q.aiHint.sourceVersion,a)||a.iid-b.iid).slice(0,q.min||1);
      const kind = q.aiHint && q.aiHint.kind || 'generic';
      const from = q.from || [];
      const min = q.min !== undefined ? q.min : 1;
      const max = q.max !== undefined ? q.max : 1;
      const byValAsc = from.slice().sort((a, b) => this.cardValue(g, a) - this.cardValue(g, b));
      const byValDesc = byValAsc.slice().reverse();
      const byThreatAsc = from.slice().sort((a, b) => this.permThreat(g, a) - this.permThreat(g, b));
      if(kind==='oracleAdditionalReveal'&&typeof q.aiHint?.canPayRemaining==='function')return MTG.firstPayableAICardSelection(q,byThreatAsc)||[];
      switch (kind) {
        case 'searchBasic': {
          // pick basic matching missing colors
          const p = this.p;
          const need = p.colorIdentity.filter(col => !g.lands(p).some(l => (l.def.producesColors || []).includes(col)));
          let pickc = from.find(c => need.some(col => (c.def.producesColors || []).includes(col)));
          if (!pickc) {
            const counts = {};
            for (const l of g.lands(p)) for (const col of (l.def.producesColors || [])) counts[col] = (counts[col] || 0) + 1;
            pickc = from.slice().sort((a, b) => {
              const ac = Math.min(...(a.def.producesColors || ['Z']).map(col => counts[col] || 0));
              const bc = Math.min(...(b.def.producesColors || ['Z']).map(col => counts[col] || 0));
              return ac - bc;
            })[0];
          }
          return pickc ? [pickc] : (from.length ? [from[0]] : []);
        }
        case 'cleanupDiscard': case 'addlDiscard': case 'ninjutsuReturn': {
          const reanimate = MTG.standardReanimationDiscard(g, this.p, q);
          if (reanimate) return [reanimate];
          return byValAsc.slice(0, Math.max(min, 0));
        }
        case 'optionalLoot': {
          const landCards = from.filter(card => card.is('Land'));
          const landsNeeded = Math.max(1, 3 - g.lands(this.p).length);
          if(q.aiHint.redraw){
            const lands=byValAsc.filter(card=>card.is('Land')).slice(0,Math.max(0,landCards.length-landsNeeded));
            const spells=byValAsc.filter(card=>!card.commander&&!card.is('Land')&&this.cardValue(g,card)<2.25);
            return [...lands,...spells].slice(0,max);
          }
          const redundantLand = byValAsc.find(card => card.is('Land') && landCards.length > landsNeeded);
          if (redundantLand) return [redundantLand];
          const lowValue = byValAsc.find(card => !card.commander && !card.is('Land') && this.cardValue(g, card) < 2.25);
          return lowValue ? [lowValue] : [];
        }
        case 'bottomOrder': return byValAsc.slice(0, 1);
        case 'bounceCost': return byValAsc.slice(0, Math.max(min,1));
        case 'delve': {
          // Delve je SNIŽENJE cijene — min je 0, pa je "uzmi min" značilo da bot
          // nikad ne egzilira ništa i onda ne može platiti (Treasure Cruise je
          // ovako bio potpuno neigriv). Uzimamo koliko treba, najmanje vrijedne prvo.
          return byValAsc.slice(0, Math.max(min, max || 0));
        }
        case 'sacCost': case 'addlSac': case 'addlTap': case 'eliminateSacrifice': case 'forcedSac': case 'sacToken': case 'sacX': case 'braidsSac': {
          const pumpPlan = MTG.sacrificePumpChoice(g, this.p, q);
          const sorted = pumpPlan ? from.slice().sort((a, b) =>
            Number(b === pumpPlan.cards[0]) - Number(a === pumpPlan.cards[0]) || this.permThreat(g, a) - this.permThreat(g, b))
            : q.aiHint?.sacrificeKind === 'scry'
            ? from.slice().sort((a, b) => MTG.sacrificeScryValue(g, this.p, b) - MTG.sacrificeScryValue(g, this.p, a))
            // A sacrifice that comes back (The Guardian of Forever) goes to
            // the creature it saves from removal or combat.
            : q.aiHint?.ability?.returnsSacrificed && MTG.delayedBlinkTargetValue
            ? byThreatAsc.slice().sort((a, b) => Number((MTG.delayedBlinkTargetValue(g, this.p, b) ?? 0) > 0) -
              Number((MTG.delayedBlinkTargetValue(g, this.p, a) ?? 0) > 0))
            : byThreatAsc;
          if (typeof q.aiHint?.canPayRemaining === 'function') {
            const preferred = kind === 'sacX' ? sorted.filter(card => card.isToken).slice(0, Math.max(min, 2)) : sorted.slice(0, Math.max(min, 1));
            if (preferred.length >= min && preferred.length <= max && q.aiHint.canPayRemaining(preferred)) return preferred;
            return MTG.firstPayableAICardSelection(q, sorted) || [];
          }
          if (kind === 'sacX') {
            // sacrifice tokens only, small number
            const toks = sorted.filter(c => c.isToken);
            return toks.slice(0, Math.min(2, toks.length)) .length ? toks.slice(0, Math.min(2, toks.length)) : sorted.slice(0, 1);
          }
          if (kind === 'braidsSac') {
            const tok = sorted.find(c => c.isToken);
            if (tok) return [tok];
            const land = sorted.find(c => c.is('Land') && g.lands(this.p).length > 6);
            if (land) return [land];
            return [sorted[0]];
          }
          return sorted.slice(0, Math.max(min, 1));
        }
        case 'braidsRespond': case 'mogis': {
          const cheap = byThreatAsc.filter(c => this.permThreat(g, c) < 3);
          if (cheap.length) return [cheap[0]];
          return this.p.life < 10 && byThreatAsc.length ? [byThreatAsc[0]] : [];
        }
        case 'oracleNameSearch': {const picks=[];for(const card of byValDesc)if(picks.length<max&&(!q.aiHint.canPayRemaining||q.aiHint.canPayRemaining([...picks,card])))picks.push(card);return picks;}
        case 'oracleNameExile': return byValDesc.filter(card=>card.owner!==this.p).slice(0,max);
        case 'bestCard': case 'reunion': case 'reanimate': {
          return byValDesc.slice(0, Math.max(min, Math.min(max, 1) || 1)).slice(0, max);
        }
        case 'wakandaBattlefield': {
          const legal = byValDesc.filter(card => !((card.def.super || []).includes('Legendary') &&
            g.bf().some(existing => existing.ctrl === this.p && existing.name === card.name)));
          return legal.length ? [legal[0]] : [];
        }
        case 'brudicladToken': {
          const score = card => this.permThreat(g, card) + (card.def.mana ? 1.5 : 0);
          const sorted = from.slice().sort((a, b) => score(b) - score(a));
          return sorted.length ? [sorted[0]] : [];
        }
        case 'esixCopy': {
          const sorted = from.slice().sort((a, b) => this.permThreat(g, b) - this.permThreat(g, a));
          return sorted.length && this.permThreat(g, sorted[0]) >= 2 ? [sorted[0]] : [];
        }
        case 'finaleUntap': {
          return from.filter(card => card.ctrl === this.p && card.tapped)
            .sort((a, b) => this.cardValue(g, b) - this.cardValue(g, a)).slice(0, max);
        }
        case 'danceFreeCasts': {
          return byValDesc.filter(card => this.cardValue(g, card) > 1.5).slice(0, max);
        }
        case 'digBottomOrder': return byValAsc.slice(0, max);
        case 'castFreeUpTo': return byValDesc.slice(0, max);
        case 'hideaway': {
          return [byValDesc[0]];
        }
        case 'crew': {
          // tap least valuable untapped creatures
          if (!Number.isFinite(q.aiHint.need)) return byThreatAsc.slice(0, min);
          const need = q.aiHint.need || 1;
          const sorted = byThreatAsc;
          const out = [];
          let pow = 0;
          for (const c of sorted) { const contribution=q.aiHint.evidenceV14?c.mv:q.aiHint.teamworkV14?c.power:q.aiHint.saddleV10?MTG.oracleSaddlePowerV10(c):game.vehicleCrewPower(c);if(contribution<=0)continue;out.push(c); pow += contribution; if (pow >= need) break; }
          return pow >= need ? out : [];
        }
        case 'slaughterKeep': {
          const sorted = byThreatAsc.slice().reverse();
          const out = [];
          let total = 0;
          for (const c of sorted) { const pw = Math.max(0, c.power); if (total + pw <= 4) { out.push(c); total += pw; } }
          return out;
        }
        case 'hazelMana': {
          // preferiraj non-creature tokene (Food/Treasure/Clue) — ne skidaj vlastite napadače/blokere
          const nonCreature = from.filter(c => !c.is('Creature'));
          const toks = nonCreature.length ? nonCreature : from;
          return toks.slice(0, Math.min(3, toks.length));
        }
        case 'bounceLandChoice': {
          const self = q.aiHint.self;
          const tappedBasic = from.find(c => c !== self && (c.def.super || []).includes('Basic') && c.tapped);
          if (tappedBasic) return [tappedBasic];
          const anyBasic = from.find(c => c !== self && (c.def.super || []).includes('Basic'));
          if (anyBasic) return [anyBasic];
          return [from.find(c => c !== self) || from[0]];
        }
        case 'shellGame': {
          const sorted = from.slice().sort((a, b) => this.permThreat(g, b) - this.permThreat(g, a));
          const notMine = sorted.filter(c => c.ctrl !== this.p);
          return [notMine[0] || sorted[sorted.length - 1]];
        }
        case 'bestLand': {
          const colors = this.p.colorIdentity || [];
          const counts = Object.fromEntries(colors.map(color => [color, 0]));
          for (const land of g.lands(this.p)) {
            for (const color of land.def.producesColors || []) if (counts[color] !== undefined) counts[color]++;
          }
          const score = card => Math.max(0, ...(card.def.producesColors || [])
            .filter(color => counts[color] !== undefined).map(color => 6 - counts[color])) +
            (card.def.entersTapped ? -0.5 : 0) + (card.def.mana ? 0.2 : 0);
          return from.length ? [from.slice().sort((a, b) => score(b) - score(a) || a.iid - b.iid)[0]] : [];
        }
        case 'blight': {
          const n = q.aiHint && q.aiHint.n || 1;
          const sorted = from.slice().sort((a, b) => this.blightRecipientScore(g, b, n) - this.blightRecipientScore(g, a, n));
          return [sorted[0]];
        }
        case 'eventidePermanents': {
          return from.filter(card => Object.entries(card.counters || {}).some(([counterKind, amount]) =>
            amount > 0 && this.counterRemovalScore(card, counterKind, amount) > 0)).slice(0, max);
        }
        case 'stationTap': {
          if (q.aiHint.src?.def.stationCreatureAt && MTG.stationPlan) {
            const plan = MTG.stationPlan(g, q.aiHint.src, this.p, from);
            if (plan.picks.length) return [plan.picks[0]];
          }
          // tapuj NAJJAČE slobodno stvorenje koje nije potrebno za napad (najviše charge-a)
          const sorted = from.slice().sort((a, b) => Math.max(0, b.power) - Math.max(0, a.power));
          return [sorted[0]];
        }
        case 'myrBattlesphere': return from.slice(0, max);
        case 'counterCost': {
          const bad = card => (card.counters['-1/-1'] || 0) + (card.counters.stun || 0) +
            (card.counters.finality || 0) + (card.counters.doom || 0);
          const sorted = from.slice().sort((a, b) => bad(b) - bad(a) || this.permThreat(g, a) - this.permThreat(g, b));
          return sorted.length ? [sorted[0]] : [];
        }
        case 'removalPick': case 'stealPick': case 'goadPick': {
          const sorted = from.slice().sort((a, b) => this.permThreat(g, b) - this.permThreat(g, a));
          return sorted.length && (min > 0 || this.permThreat(g, sorted[0]) >= 3) ? [sorted[0]] : (min > 0 && sorted.length ? [sorted[0]] : []);
        }
        case 'buffPick': case 'fightMine': {
          const sorted = from.slice().sort((a, b) => Math.max(0, b.power) - Math.max(0, a.power));
          return sorted.length ? [sorted[0]] : [];
        }
        case 'rampPick': case 'piperPick': {
          return byValDesc.slice(0, Math.max(min, 1)).slice(0, Math.max(max, 1));
        }
        case 'revealLand': return from.length ? [from[0]] : [];
        case 'genesisWave': {
          return from.filter(card => !((card.def.super || []).includes('Legendary') &&
            g.bf().some(existing => existing.ctrl === this.p && existing.name === card.name)));
        }
        case 'gyHate': {
          const notMine = from.filter(c => c.owner !== this.p);
          const sorted = notMine.sort((a, b) => this.cardValue(g, b) - this.cardValue(g, a));
          return sorted.length ? [sorted[0]] : (min > 0 && from.length ? [from[0]] : []);
        }
        default: {
          if (min === 0) {
            // optional: take best if valuable
            if (from.length && this.cardValue(g, byValDesc[0]) > 3) return [byValDesc[0]];
            return [];
          }
          return byValDesc.slice(0, Math.max(min, 1)).slice(0, max);
        }
      }
    }

    chooseOption(g, q) {
      const kitt = MTG.kittKantoAIAction(g, this.p, q);
      if (kitt) return kitt.value;
      const sweepModes = MTG.botChooseSweepModes?.(g, this.p, { ...q, type: 'chooseOption' });
      if (sweepModes) return sweepModes[0];
      const kind = q.aiHint && q.aiHint.kind || '';
      const keys = q.options.map(o => o.key);
      switch (kind) {
        case 'splice-v11': return q.options.find(option=>option.card)?.key||'done';
        case 'recover-v9': return g.canPayMana(this.p,MTG.parseCost(q.aiHint.cost))?'yes':'no';
        case 'commanderZone': return q.aiHint.toZone === 'hand' || q.aiHint.pendingReturn ? 'stay' : 'cz';
        case 'exertAttack': return MTG.OracleV8Exert.choose(g,this.p,q);
        case 'exploit': return MTG.OracleV8Exploit.choose(g,this.p,q);
        case 'tapUntap': { const target=q.aiHint.target,desired=target?.ctrl===this.p?'untap':'tap';return target?.tapped===(desired==='tap')&&keys.includes('none')?'none':desired; }
        case 'entryCounterOpponent': return q.options.slice().sort((a,b)=>g.bf().filter(card=>card.ctrl.idx===Number(a.key)&&card.is('Creature')).length-g.bf().filter(card=>card.ctrl.idx===Number(b.key)&&card.is('Creature')).length)[0]?.key;
        case 'damagePreventionSource': return q.options.slice().sort((a,b)=>MTG.OracleV8SourcePrevention.threat(g,this.p,b.card)-MTG.OracleV8SourcePrevention.threat(g,this.p,a.card))[0]?.key;
        case 'damageRedirectionSourceV20': return q.options.slice().sort((a,b)=>MTG.OracleV20Damage.sourceThreat(g,this.p,b.card)-MTG.OracleV20Damage.sourceThreat(g,this.p,a.card))[0]?.key;
        case 'dredge': {
          const offered = q.options.filter(option => option.card);
          if (!offered.length) return keys[0];
          return offered.slice().sort((a, b) =>
            this.cardValue(g, b.card) - this.cardValue(g, a.card) ||
            Number(b.card.def.dredge || 0) - Number(a.card.def.dredge || 0))[0].key;
        }
        case 'vote': {
          if (MTG.pickBotVoteOption) return MTG.pickBotVoteOption(g, this.p, q);
          const preferred = q.aiHint && q.aiHint.aiPick && q.aiHint.aiPick(this.p);
          return keys.includes(preferred) ? preferred : keys[0];
        }
        case 'chooseOpponent': {
          const offered = q.options.filter(option => option.player && !option.player.lost);
          if (!offered.length) return keys[0];
          const goal = q.aiHint && q.aiHint.goal || 'delegate';
          if (goal === 'threat' || goal === 'harm') {
            const picked = this.pickOppPlayer(g, offered.map(option => option.player));
            return offered.find(option => option.player === picked).key;
          }
          // Kada nekome poklanja resurs/kopiju ili mu prepušta odluku, bot bira
          // najmanje opasnog javno procijenjenog protivnika.
          return offered.slice().sort((a, b) => this.playerThreat(g, a.player) - this.playerThreat(g, b.player)
            || a.player.idx - b.player.idx)[0].key;
        }
        case 'abstractPile': {
          return q.options.slice().sort((a, b) => (b.denyValue || 0) - (a.denyValue || 0))[0].key;
        }
        case 'clashPlace': {
          const card = q.aiHint && q.aiHint.card;
          return card && this.cardValue(g, card) >= 3 ? 'top' : 'bottom';
        }
        case 'manaColor': {
          // pick color we have least of / most needed: pick from hand costs
          const needs = {};
          for (const c of this.p.hand) for (const col of U.colorsOfCost(c.def.cost || '')) needs[col] = (needs[col] || 0) + 1;
          const best = keys.filter(k => COLORS.includes(k)).sort((a, b) => (needs[b] || 0) - (needs[a] || 0))[0];
          return best || keys[0];
        }
        case 'ward': {
          if (q.aiHint && q.aiHint.payment === 'blight') {
            const n = q.aiHint.n || 1;
            const best = g.creatures(this.p).map(card => this.blightRecipientScore(g, card, n)).sort((a, b) => b - a)[0];
            return Number.isFinite(best) && best > -9 ? 'yes' : 'no';
          }
          return this.p.life > 10 ? 'yes' : 'no';
        }
        case 'burningCuriosity': {
          const n = q.aiHint && q.aiHint.n || 1;
          const best = g.creatures(this.p).map(card => this.blightRecipientScore(g, card, n)).sort((a, b) => b - a)[0];
          return Number.isFinite(best) && best > -7 && keys.includes('yes') ? 'yes' : 'no';
        }
        case 'attackDestination': {
          const offered = q.options.filter(option => option.target);
          const players = offered.filter(option => option.target instanceof U.Player)
            .sort((a, b) => this.playerThreat(g, b.target) - this.playerThreat(g, a.target)
              || a.target.life - b.target.life || a.target.idx - b.target.idx);
          if (players.length) return players[0].key;
          return offered[0] ? offered[0].key : keys[0];
        }
        case 'myriadCopy': return keys.includes('yes') ? 'yes' : keys[0];
        case 'riot': {
          const card = q.aiHint && q.aiHint.card;
          const canAttackNow = card && g.turnPlayer === this.p && g.phase === 'main1' && !card.tapped;
          return canAttackNow && keys.includes('haste') ? 'haste' : (keys.includes('counter') ? 'counter' : keys[0]);
        }
        case 'payLifeForUntappedLand': {
          const card = q.aiHint && q.aiHint.card;
          const life = q.aiHint && q.aiHint.life;
          const pay = MTG.shouldBotPayLifeForUntappedLand(g, this.p, card, life);
          return pay && keys.includes('pay') ? 'pay'
            : (keys.includes('tapped') ? 'tapped' : keys[0]);
        }
        case 'unleash': return keys.includes('counter') ? 'counter' : keys[0];
        case 'extort': return this.p.life > 2 && keys.includes('yes') ? 'yes' : (keys.includes('no') ? 'no' : keys[0]);
        case 'temptingOffer': {
          const caster = q.aiHint && q.aiHint.caster;
          const accept = this.p.life <= 12 || g.creatures(this.p).length <= 2 || !caster || this.playerThreat(g, caster) < 28;
          return accept && keys.includes('yes') ? 'yes' : (keys.includes('no') ? 'no' : keys[0]);
        }
        case 'gixDraw': return this.p.life > 4 && this.p.library.length && keys.includes('yes') ? 'yes' : (keys.includes('no') ? 'no' : keys[0]);
        case 'bitterTriumphCost': {
          if (keys.includes('discard') && MTG.standardReanimationDiscard(g, this.p, q)) return 'discard';
          const hasDiscard = this.p.hand.some(card => card !== (q.aiHint && q.aiHint.card));
          if (hasDiscard && (this.p.life <= 14 || !keys.includes('life')) && keys.includes('discard')) return 'discard';
          return keys.includes('life') ? 'life' : keys[0];
        }
        case 'oracleEndure': {
          return g.creatures(this.p).length<2&&keys.includes('spirit')?'spirit':keys.includes('counters')?'counters':keys[0];
        }
        case 'fabricate': {
          const tokenEngine = g.bf().some(card => card.ctrl === this.p && /token|dies|leaves the battlefield/i.test(card.def.oracle || ''));
          return tokenEngine && keys.includes('t') ? 't' : (keys.includes('c') ? 'c' : keys[0]);
        }
        case 'willMardu': {
          const maxOppCreatures = Math.max(0, ...g.players.filter(player => player !== this.p && !player.lost)
            .map(player => g.creatures(player).length));
          return maxOppCreatures >= 3 && keys.includes('0') ? '0' : (keys.includes('1') ? '1' : keys[0]);
        }
        case 'sunTitanReturn': return keys.includes('yes') ? 'yes' : keys[0];
        case 'glissaMode': {
          const enchantment = g.bf().filter(card => card.is('Enchantment') && card.ctrl !== this.p)
            .sort((a, b) => this.permThreat(g, b) - this.permThreat(g, a))[0];
          if (enchantment && this.permThreat(g, enchantment) >= 3 && keys.includes('1')) return '1';
          const counterValue = g.bf().reduce((best, card) => Math.max(best,
            Object.entries(card.counters || {}).reduce((sum, [counterKind, amount]) =>
              sum + this.counterRemovalScore(card, counterKind, Math.min(3, amount)), 0)), 0);
          if (counterValue > 0 && keys.includes('2')) return '2';
          return keys.includes('0') ? '0' : keys[0];
        }
        case 'moveCounterKind': {
          const target = q.aiHint && q.aiHint.target;
          if (target) {
            const best = keys.slice().sort((a, b) => this.counterRemovalScore(target, a) - this.counterRemovalScore(target, b))[0];
            if (best) return best;
          }
          return keys[0];
        }
        case 'tokenReplacementOrder': {
          const rank = option => {
            const name = option.source && option.source.name || option.label || '';
            if (name === 'Academy Manufactor') return 30;
            if (name === 'Adrix and Nev, Twincasters') return 20;
            if (name === 'Esix, Fractal Bloom') return 5;
            return 10;
          };
          return q.options.slice().sort((a, b) => rank(b) - rank(a))[0].key;
        }
        case 'innocuousUntap': {
          const useful = g.lands(this.p).some(card => card.tapped);
          return useful && keys.includes('yes') ? 'yes' : (keys.includes('no') ? 'no' : keys[0]);
        }
        case 'killerService': {
          const cheap = g.bf().some(card => card.ctrl === this.p && card.isToken && this.permThreat(g, card) < 4);
          return cheap && keys.includes('yes') ? 'yes' : (keys.includes('no') ? 'no' : keys[0]);
        }
        case 'ransom': {
          const threat = g.bf().filter(card => card.ctrl !== this.p && card.is('Creature'))
            .sort((a, b) => this.permThreat(g, b) - this.permThreat(g, a))[0];
          if (threat && this.permThreat(g, threat) >= 5 && keys.includes('goad')) return 'goad';
          const profile = MTG.getDeckAIProfile && MTG.getDeckAIProfile(this.p.deckName || this.p.deck && this.p.deck.name);
          if (this.p.library.length && profile && profile.primarySynergies.includes('tokens') && keys.includes('cloak')) return 'cloak';
          return keys.includes('draw') ? 'draw' : keys[0];
        }
        case 'reactionMode': {
          const plan = MTG.botReactionModePlan(g, this.p, q.aiHint.card, q.options);
          return q.options.find(option => Number(option.key) === plan.mode).key;
        }
        case 'optTrigger': return MTG.botOptionalEffectDecision(g, this.p, q) === false ? 'no' : 'yes';
        case 'inspiritCounter': {
          const target = q.aiHint && q.aiHint.target;
          const wantsCharge = target && (target.def.stationCreatureAt
            ? (target.counters.charge || 0) < target.def.stationCreatureAt
            : target.name === 'Darksteel Reactor' || target.def.winAtCharge ||
              Object.prototype.hasOwnProperty.call(target.counters || {}, 'charge'));
          return wantsCharge && keys.includes('c') ? 'c' : (keys.includes('p') ? 'p' : keys[0]);
        }
        case 'cloudKey': return keys.includes('Artifact') ? 'Artifact' : keys[0];
        case 'counterCostKind': {
          const bad = ['-1/-1', '-0/-1', 'stun', 'finality', 'doom', 'bounty'];
          return bad.find(key => keys.includes(key)) || keys[0];
        }
        case 'equipPayment': {
          const card = q.aiHint && q.aiHint.card;
          const counters = card ? Object.values(card.counters).reduce((sum, n) => sum + Math.max(0, n), 0) : 0;
          return counters >= 2 && keys.includes('mana') ? 'mana' : (keys.includes('counter') ? 'counter' : keys[0]);
        }
        case 'partnerSearch': case 'rampChoice': return keys.includes('yes') ? 'yes' : keys[0];
        case 'elvenFarsight': {
          const card = q.aiHint && q.aiHint.card;
          return card && card.is('Creature') && keys.includes('yes') ? 'yes' : (keys.includes('no') ? 'no' : keys[0]);
        }
        case 'radagastToken': {
          const needsFlyingBlocker = g.bf().some(card => card.ctrl !== this.p && card.is('Creature') && card.kw('flying') && !card.tapped);
          return needsFlyingBlocker && keys.includes('bird') ? 'bird' : (keys.includes('beast') ? 'beast' : keys[0]);
        }
        case 'tmntAlliance': {
          const hasFoodEngine = g.bf().some(card => card.ctrl === this.p &&
            ['Ninja Pizza', 'Donatello, the Brains', 'Leonardo, the Balance'].includes(card.name));
          if (hasFoodEngine && keys.includes('food')) return 'food';
          if (keys.includes('counter')) return 'counter';
          if (keys.includes('food')) return 'food';
          return keys[0];
        }
        case 'aggroAmalgam': {
          const source = q.aiHint && q.aiHint.src;
          const counters = source && (source.counters['+1/+1'] || 0);
          const killable = source && g.bf().some(card => card.is('Creature') && card.ctrl !== this.p &&
            card.toughness - card.damage <= source.power && card.power < source.toughness);
          if (killable && keys.includes('1')) return '1';
          return counters > 0 && keys.includes('0') ? '0' : keys[0];
        }
        case 'demonstrate': {
          const card = q.aiHint && q.aiHint.card;
          if (card && card.name === 'Replication Technique') {
            const mine = g.bf().filter(permanent => permanent.ctrl === this.p && !permanent.is('Land'));
            return mine.some(permanent => this.permThreat(g, permanent) >= 4) && keys.includes('yes') ? 'yes' : 'no';
          }
          return keys.includes('yes') ? 'yes' : keys[0];
        }
        case 'danceContinue': return (q.aiHint && q.aiHint.total || 0) < 10 && keys.includes('yes') ? 'yes' : 'no';
        case 'prismariCharm': {
          const killable = g.bf().some(permanent => permanent.ctrl !== this.p && permanent.is('Creature') && permanent.toughness - permanent.damage <= 1);
          if (killable && keys.includes('1')) return '1';
          const threat = g.bf().some(permanent => permanent.ctrl !== this.p && !permanent.is('Land') && this.permThreat(g, permanent) >= 4);
          if (threat && keys.includes('2')) return '2';
          return keys.includes('0') ? '0' : keys[0];
        }
        case 'freeCast': {
          const card = q.aiHint.card;
          const impact = card && MTG.botBoardWipeImpact?.(g, this.p, { kind: 'cast', card });
          if (impact && impact.netBenefit < 3 && !MTG.botWipePreventsCombatLoss?.(g, this.p, impact)) return 'no';
          return 'yes';
        }
        case 'conduitCast': return keys.includes('yes') ? 'yes' : keys[0];
        case 'nyamiTop': {
          const card = q.aiHint && q.aiHint.card;
          const duplicateLegend = card && (card.def.super || []).includes('Legendary') &&
            g.bf().some(existing => existing.ctrl === this.p && existing.name === card.name);
          return card && !duplicateLegend && keys.includes('yes') ? 'yes' : (keys.includes('no') ? 'no' : keys[0]);
        }
        case 'wakandaBead': {
          if (this.p.life <= 20 && keys.includes('prime')) return 'prime';
          if (this.p.hand.length <= 3 && keys.includes('av')) return 'av';
          if (keys.includes('comm')) return 'comm';
          return keys[0];
        }
        case 'tataruDraw': return 'yes';
        case 'kicker': return 'yes';
        case 'offspring': return 'yes';
        case 'newTargets': {
          if (MTG.shouldRetargetSpellCopy) return MTG.shouldRetargetSpellCopy(g, this.p, q) ? 'yes' : 'no';
          const so = q.aiHint && q.aiHint.so;
          if (q.aiHint && q.aiHint.copyTargetPolicy === 'spread' &&
              q.aiHint.hasUnusedTarget && keys.includes('yes')) return 'yes';
          if (so) {
            const specs = so.targetSpecs || g.spellTargetSpecs(so.card, so.castOpts || {}, this.p);
            if (!g.targetsStillOk(so.targets || [], specs, so.card, this.p) && keys.includes('yes')) return 'yes';
          }
          return keys.includes('no') ? 'no' : keys[0];
        }
        case 'gearhulk': {
          const caster = q.aiHint.caster;
          // let them draw if we're healthy, else take mill+damage? Opposite: mill+dmg hurts us. Draw3 helps them.
          return this.p.life > 20 ? 'burn' : 'draw';
        }
        case 'siege': return 'khans';
        case 'provisioner': return g.turnNo < 8 ? 'treasure' : 'food';
        case 'tectonic': return 'dmg';
        case 'adversary': return q.aiHint.times < 1 ? 'yes' : 'no';
        case 'frugivore': return this.p.graveyard.length > 6 ? 'yes' : 'no';
        case 'explore': {
          const card = q.aiHint.card;
          if (g.format === 'standard' && this.p.library.length === 1) return 'top';
          return this.cardValue(g, card) > 3.5 ? 'top' : 'gy';
        }
        case 'ponder': {
          const top = q.aiHint.top || [];
          const good = top.filter(c => this.cardValue(g, c) > 3).length;
          return good >= 2 ? 'keep' : 'shuffle';
        }
        case 'mirrorCopy': return keys[0];
        case 'starAthlete': {
          const card = q.aiHint.card;
          if (card && this.permThreat(g, card) < 4 && this.p.life > 12) return keys.find(k => k === 'sac') || keys[0];
          return keys.find(k => k === 'dmg') || keys[0];
        }
        case 'mode': {
          const card = q.aiHint && q.aiHint.card;
          if (card && card.name === 'Prismari Charm') {
            const killable = g.bf().some(permanent => permanent.ctrl !== this.p && permanent.is('Creature') && permanent.toughness - permanent.damage <= 1);
            if (killable && keys.includes('1')) return '1';
            const threat = g.bf().some(permanent => permanent.ctrl !== this.p && !permanent.is('Land') && this.permThreat(g, permanent) >= 4);
            if (threat && keys.includes('2')) return '2';
            if (keys.includes('0')) return '0';
          }
          if (card && card.name === 'Abrade') {
            const artifact = g.bf().filter(permanent => permanent.ctrl !== this.p && permanent.is('Artifact'))
              .sort((a, b) => this.permThreat(g, b) - this.permThreat(g, a))[0];
            const creature = g.bf().filter(permanent => permanent.ctrl !== this.p && permanent.is('Creature') && permanent.toughness - permanent.damage <= 3)
              .sort((a, b) => this.permThreat(g, b) - this.permThreat(g, a))[0];
            if (artifact && (!creature || this.permThreat(g, artifact) > this.permThreat(g, creature)) && keys.includes('1')) return '1';
            if (creature && keys.includes('0')) return '0';
          }
          return keys[Math.floor(this.r(g) * keys.length)];
        }
        case 'modes': case 'shadrix': case 'rootcast': {
          return keys[Math.floor(this.r(g) * keys.length)];
        }
        default: {
          if (keys.includes('cz')) return 'cz'; // commander back to command zone
          if (keys.includes('yes')) return 'yes';
          return keys[0];
        }
      }
    }

    chooseMulti(g, q) {
      const min = q.min ?? 1, max = Math.min(q.max ?? 1, q.options.length);
      const sweepModes = MTG.botChooseSweepModes?.(g, this.p, q);
      if (sweepModes) return sweepModes;
      const keys = q.options.map(o => o.key);
      if (q.aiHint && q.aiHint.kind === 'prismariCommand') {
        const scores = new Map(keys.map(key => [key, 0]));
        if (scores.has('0')) {
          const killable = g.bf().filter(card => card.ctrl !== this.p && card.is('Creature') && card.toughness - card.damage <= 2);
          scores.set('0', killable.length ? 6 : 1.5);
        }
        if (scores.has('1')) scores.set('1', this.p.hand.length <= 3 ? 5 : 3);
        if (scores.has('2')) scores.set('2', g.turnNo < 14 ? 5 : 2.5);
        if (scores.has('3')) {
          const artifact = g.bf().filter(card => card.ctrl !== this.p && card.is('Artifact'))
            .sort((a, b) => this.permThreat(g, b) - this.permThreat(g, a))[0];
          scores.set('3', artifact ? 4 + this.permThreat(g, artifact) : 0);
        }
        return keys.slice().sort((a, b) => scores.get(b) - scores.get(a)).slice(0, max);
      }
      if (q.aiHint && q.aiHint.kind === 'farewellModes') {
        const zoneScore = kind => {
          if (kind === 3) {
            const own = this.p.graveyard.reduce((sum, card) => sum + this.cardValue(g, card), 0);
            const enemy = g.players.filter(player => player !== this.p)
              .reduce((sum, player) => sum + player.graveyard.reduce((s, card) => s + this.cardValue(g, card), 0), 0);
            return enemy - own * 1.4;
          }
          const type = ['Artifact', 'Creature', 'Enchantment'][kind];
          return g.bf().filter(card => card.is(type)).reduce((sum, card) =>
            sum + (card.ctrl === this.p ? -this.permThreat(g, card) * 1.4 : this.permThreat(g, card)), 0);
        };
        const ranked = keys.map(key => ({ key, score: zoneScore(Number(key)) }))
          .filter(entry => entry.score > 0.5).sort((a, b) => b.score - a.score);
        return (ranked.length ? ranked : keys.map(key => ({ key, score: zoneScore(Number(key)) }))
          .sort((a, b) => b.score - a.score).slice(0, 1)).slice(0, max).map(entry => entry.key);
      }
      const n = Math.max(min, Math.min(max, 2));
      const out = [];
      const pool = keys.slice();
      while (out.length < n && pool.length) {
        const i = Math.floor(this.r(g) * pool.length);
        out.push(pool[i]);
        if (!q.repeats) pool.splice(i, 1);
      }
      return out;
    }

    chooseX(g, q) {
      const copyValues = MTG.valkiCopyXValues(g, this.p, q.card, q.aiHint?.ability, q.max);
      if (copyValues) return copyValues.length ? Math.max(...copyValues) : q.min || 0;
      if (Array.isArray(q.values) && q.values.length) {
        return [...new Set(q.values.map(Number).filter(Number.isFinite))].sort((a, b) => a - b).at(-1);
      }
      const kind = q.aiHint && q.aiHint.kind;
      if (kind === 'flourishingDefenses') return q.max;
      if (kind === 'eventideCounter' || kind === 'glissaCounter') {
        const hint = q.aiHint || {};
        return hint.target && this.counterRemovalScore(hint.target, hint.counterKind, q.max) > 0 ? q.max : 0;
      }
      if (kind === 'fireCovenant') {
        const targets = q.aiHint && q.aiHint.targets || [];
        const lethal = targets.reduce((sum, card) => sum + Math.max(1, card.toughness - card.damage), 0);
        return Math.max(q.min, Math.min(q.max, Math.max(0, this.p.life - 1), lethal));
      }
      if (kind === 'fireCovenantDamage') {
        const target = q.aiHint && q.aiHint.target;
        return target ? Math.max(q.min, Math.min(q.max, Math.max(1, target.toughness - target.damage))) : q.min;
      }
      if (kind === 'magmaOpusDamage' || kind === 'dividedDamage') {
        const target = q.aiHint && q.aiHint.target;
        return target instanceof MTG.CardInst
          ? Math.max(q.min, Math.min(q.max, Math.max(1, target.toughness - target.damage)))
          : q.min;
      }
      if (kind === 'expelN') {
        // destroy as much of opponents' board as possible while keeping mine
        const myMax = Math.max(0, ...g.creatures(this.p).map(c => c.power), 0);
        const oppPowers = g.bf().filter(c => c.is('Creature') && c.ctrl !== this.p).map(c => c.power);
        if (!oppPowers.length) return 10;
        const target = Math.min(...oppPowers);
        return Math.max(Math.min(10, myMax + 1), Math.min(10, target));
      }
      // default: max X but keep a bit of mana — never by dropping X to 0
      return Math.max(q.min, Math.min(q.max, Math.max(1, q.max - (this.r(g) < 0.3 ? 1 : 0))));
    }

    scry(g, q) {
      const top = [], bottom = [];
      for (const c of q.cards) {
        const lands = g.lands(this.p).length;
        if (c.is('Land') && lands >= 6) bottom.push(c);
        else if (this.cardValue(g, c) < 2.2 && !c.is('Land')) bottom.push(c);
        else top.push(c);
      }
      const reserve = Math.max(0, Number(q.drawReserve) || 0);
      while (reserve && this.p.library.length - bottom.length < reserve && bottom.length) {
        bottom.sort((a, b) => this.cardValue(g, b) - this.cardValue(g, a));
        top.push(bottom.shift());
      }
      if (q.surveil) return { top, bottom };
      return { top, bottom };
    }
  }
  MTG.AIController = AIController;
})();
