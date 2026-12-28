'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});

// A real state snapshot, as opposed to replaying a recorded timeline.
//
// Replaying every human decision onto a fresh engine breaks the moment the
// rules engine or the AI changes, and a long game takes as long to restore as
// it took to play. This module writes the board itself.
//
// Not everything in a live game is data: until-end-of-turn effects, delayed
// triggers and emblems carry closures created by card scripts, and there is no
// general way to serialize a function. So a snapshot is only taken at a moment
// when none of those unsupported effects exist — in practice the start of a turn, which is a
// natural resume point anyway and covers the large majority of turns. When a
// turn begins with a lingering effect the previous snapshot is kept together
// with the recorded decisions needed to resume from that safe boundary.
(function () {
  const U = MTG;
  const FORMAT = 2;

  const assert = (condition, message) => { if (!condition) throw new Error(`Saved state: ${message}`); };

  // Card scratch space is script-owned. Keep only what survives JSON, so a
  // script that parked a closure or a card reference there cannot poison a save.
  function plainMeta(meta) {
    const out = {};
    for (const [key, value] of Object.entries(meta || {})) {
      if (value === null) { out[key] = null; continue; }
      const type = typeof value;
      if (type === 'number' || type === 'string' || type === 'boolean') { out[key] = value; continue; }
      if (type === 'object') {
        try {
          const encoded = JSON.stringify(key==='draftV87' ? MTG.OracleV87?.captureDraft?.(value) ?? value : value);
          if (encoded !== undefined && encoded.length <= (key==='stickersV87'?16000:4000)) out[key] = JSON.parse(encoded);
        } catch (error) { /* circular or card-bearing scratch: not portable */ }
      }
    }
    return out;
  }

  // Native damage observers use a Set of physical source ids. JSON turns
  // that Set into {}, so it needs an explicit wire representation. Older
  // snapshots can recover only the sources corroborated by this turn's
  // shared damage history for this exact battlefield incarnation.
  function damageSourceIds(record, history, card) {
    if (Array.isArray(record.ids) || record.ids instanceof Set)
      return [...record.ids].filter(id => Number.isSafeInteger(id) && id >= 0);
    if (history?.turn !== record.turn) return [];
    const target = `${card.iid}:${card.zoneVersion || 0}`;
    const ids = [];
    for (const [source, targets] of history.bySource || []) {
      if (targets.has(target)) ids.push(Number(source.split(':')[0]));
    }
    return ids;
  }
  const validDamageSourceRecord = record => record && Number.isSafeInteger(record.turn) && record.turn >= 0;

  const playerAuraSpec = def => {
    const targets = def.auraTarget || (def.isPlayerAura && def.targets);
    return def.subtypes?.includes('Aura') && Array.isArray(targets)
      ? targets.find(target => ['player', 'opponent'].includes(target.what)) : undefined;
  };

  function tokenKeyOf(def) {
    for (const [key, candidate] of Object.entries(MTG.TOKENS || {})) if (candidate === def) return key;
    const face = JSON.stringify(tokenFace(def));
    const matches = candidate => {
      // The saved face is restored after the catalog identity. A transformed
      // Incubator therefore compares against the catalog token's back face.
      const restored = def.oracleFace && candidate.oracleFaces
        ? MTG.OracleV8Faces.faceDefinition(candidate.oracleFaces, def.oracleFace) : candidate;
      return restored && JSON.stringify(tokenFace(restored)) === face && sameTokenRules(def, restored);
    };
    if (def.bomTokenKey && MTG.TOKENS[def.bomTokenKey] && matches(MTG.TOKENS[def.bomTokenKey])) return def.bomTokenKey;
    // Scripts also build tokens inline. Match the complete printed face so
    // equal-name tokens with different colors or keywords stay distinct.
    for (const [key, candidate] of Object.entries(MTG.TOKENS || {})) {
      if (matches(candidate)) return key;
    }
    return null;
  }

  // An inline token with no catalog twin can save its printed face only when
  // the snapshot guard confirms it carries no additional unsupported rules.
  function tokenFace(def) {
    return {
      name: def.name,
      cost: def.cost ?? null,
      ...(def.tokenImageName ? {tokenImageName: def.tokenImageName} : {}),
      ...(def.rulesNoName ? {rulesNoName:true} : {}),
      types: (def.types || []).slice(),
      subtypes: (def.subtypes || []).slice(),
      super: (def.super || []).slice(),
      power: def.power,
      toughness: def.toughness,
      colorsOverride: (def.colorsOverride || def.colors || []).slice(),
      kws: (def.kws || []).slice(),
      oracle: String(def.oracle || ''),
    };
  }

  const TOKEN_FACE_FIELDS = new Set(['name', 'cost', 'tokenImageName', 'rulesNoName', 'types', 'subtypes', 'super', 'power', 'toughness', 'colorsOverride', 'colors', 'kws', 'oracle']);
  // Definitions receive casting hooks even for vanilla tokens. Tokens cannot
  // be cast from another zone, so those spell-only hooks have no later effect.
  const TOKEN_CREATION_FIELDS = new Set(['isTokenDef', 'defaultTokenName', 'explicitTokenName', 'bomTokenKey', 'castCond', 'prepareTargets']);
  function sameRuleValue(before, after, seen = new Set()) {
    if (Object.is(before, after)) return true;
    if (!before || !after || typeof before !== 'object' || typeof after !== 'object' || seen.has(before)) return false;
    if (Array.isArray(before) !== Array.isArray(after)) return false;
    if (Array.isArray(before) && before.length !== after.length) return false;
    if (!Array.isArray(before) && (Object.getPrototypeOf(before) !== Object.prototype || Object.getPrototypeOf(after) !== Object.prototype)) return false;
    const keys = Object.keys(before);
    if (keys.length !== Object.keys(after).length) return false;
    seen.add(before);
    const same = keys.every(key => Object.hasOwn(after, key) && sameRuleValue(before[key], after[key], seen));
    seen.delete(before);
    return same;
  }
  function sameTokenRules(before, after) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of keys) {
      if (TOKEN_FACE_FIELDS.has(key) || TOKEN_CREATION_FIELDS.has(key)) continue;
      // Ordinary face-down copies explicitly carry ward:null. Rebuilt vanilla
      // token faces omit it; both initialize to no ward in characteristic layers.
      if (key === 'ward' && before[key] == null && after[key] == null) continue;
      if (!sameRuleValue(before[key], after[key])) return false;
    }
    return true;
  }

  const COPY_FACE_FIELDS = ['name', 'cost', 'tokenImageName', 'types', 'subtypes', 'super', 'power', 'toughness', 'colorsOverride', 'kws', 'oracle'];
  function copyOverrides(def, base) {
    const out = {};
    for (const key of COPY_FACE_FIELDS) if (def[key] !== undefined && JSON.stringify(def[key]) !== JSON.stringify(base[key])) {
      out[key] = JSON.parse(JSON.stringify(def[key]));
    }
    if (base.cdaPower && !def.cdaPower) out.removeCdaPower = true;
    if (base.cdaToughness && !def.cdaToughness) out.removeCdaToughness = true;
    return out;
  }
  function copiedDefinition(entry) {
    const def = Object.assign({}, MTG.DEFS[entry.copyOf]);
    for (const [key, value] of Object.entries(entry.copyOverrides || {})) {
      assert(COPY_FACE_FIELDS.includes(key) || ['removeCdaPower', 'removeCdaToughness'].includes(key), 'invalid copy exception.');
      if (key.startsWith('removeCda')) {
        assert(value === true, 'invalid copy ability exception.');
        delete def[key === 'removeCdaPower' ? 'cdaPower' : 'cdaToughness'];
        delete def.oracleCharacteristicPT;
      } else {
        assert(['types', 'subtypes', 'super', 'colorsOverride', 'kws'].includes(key)
          ? Array.isArray(value) && value.length <= 256 && value.every(item => typeof item === 'string' && item.length <= 128)
          : typeof value === 'string' && value.length <= 10000 || typeof value === 'number' && Number.isFinite(value), 'invalid copy face.');
        def[key] = Array.isArray(value) ? value.slice() : value;
      }
    }
    return def;
  }

  function printedDefinition(card) {
    const face = card.faceDown && !card.isToken ? card.meta.faceDownDef || card.def : card.def;
    let printed = face?.c1719Unflipped || face;
    while (printed?.stickerBaseV87 || printed?.exchangeBaseV87 || printed?.c1719TextBase || printed?.lastVoyageBaseV87)
      printed = printed.stickerBaseV87 || printed.exchangeBaseV87 || printed.c1719TextBase || printed.lastVoyageBaseV87;
    return printed;
  }

  function unsupportedTokenDefinition(card) {
    if (!card.isToken) return false;
    const printed = printedDefinition(card);
    if (tokenKeyOf(printed)) return false;
    // Compare the actual reconstruction route, including data-only rule flags
    // and added closures. Unsupported definitions keep the prior checkpoint
    // and replay native token creation instead of silently dropping abilities.
    if (!printed.rulesNoName && card.isCopyOf && MTG.DEFS[card.isCopyOf.name]) {
      const copyOf = card.isCopyOf.name;
      return !sameTokenRules(printed, copiedDefinition({copyOf, copyOverrides: copyOverrides(printed, MTG.DEFS[copyOf])}));
    }
    const catalog = MTG.DEFS[printed.name];
    return catalog ? JSON.stringify(tokenFace(printed)) !== JSON.stringify(tokenFace(catalog)) || !sameTokenRules(printed, catalog)
      : !sameTokenRules(printed, tokenFace(printed));
  }

  // Every card is written as "what it is" plus "how it sits on the table".
  function captureCard(card, game) {
    const printed = printedDefinition(card);
    // Double-faced cards are catalogued under their "Front // Back" name; the
    // current face is saved separately as oracleFace. Saving the face name
    // made every checkpoint with such a card fail ("not in this build").
    const catalogName = printed?.oracleCanonicalName && MTG.DEFS[printed.oracleCanonicalName]
      ? printed.oracleCanonicalName : printed?.name;
    const identity = { name: catalogName };
    if (card.isToken) {
      identity.token = tokenKeyOf(printed);
      // Catalog copies can rebuild their rules by name. Copies of inline
      // tokens instead carry the same validated face as their original token.
      identity.copyOf = !printed.rulesNoName && card.isCopyOf && MTG.DEFS[card.isCopyOf.name] ? card.isCopyOf.name : null;
      if (identity.copyOf) {
        const overrides = copyOverrides(printed, MTG.DEFS[identity.copyOf]);
        if (Object.keys(overrides).length) identity.copyOverrides = overrides;
      }
      if (!identity.token && !identity.copyOf && !MTG.DEFS[identity.name]) identity.face = tokenFace(printed);
    } else if (card.isCopySpell && card.meta?.preparedBy && MTG.E.preparedSpellDefinitions?.[card.meta.oraclePreparedDefinitionV10||identity.name]) {
      identity.preparedSpell = true;
    } else {
      assert(MTG.DEFS[identity.name], `card ${identity.name || '?'} is not in this build.`);
    }
    // Most cards in a save sit untouched in a library. Only what differs from a
    // fresh card is written, which keeps a full four-player save small enough
    // to live in a profile.
    const entry = {
      ...identity,
      iid: card.iid,
      owner: card.owner ? card.owner.idx : null,
      zone: card.zone,
    };
    if (card.ctrl && card.owner && card.ctrl !== card.owner) entry.ctrl = card.ctrl.idx;
    if (card.tapped) entry.tapped = true;
    if (card.sick) entry.sick = true;
    if (card.damage) entry.damage = Number(card.damage) || 0;
    if (card.deathtouched) entry.deathtouched = true;
    if (card.regenShield) entry.regenShield = Number(card.regenShield) || 0;
    const counters = Object.fromEntries(Object.entries(card.counters || {}).filter(([, value]) => value));
    if (Object.keys(counters).length) entry.counters = counters;
    if (card.attachedTo !== null && card.attachedTo !== undefined) entry.attachedTo = card.attachedTo;
    if ((card.attachments || []).length) entry.attachments = card.attachments.slice();
    if (card.isToken) entry.isToken = true;
    if (card.faceDown) entry.faceDown = true;
    if (card.commander) entry.commander = true;
    if (card.cmdCasts) entry.cmdCasts = Number(card.cmdCasts) || 0;
    if (card.timestamp) entry.timestamp = Number(card.timestamp) || 0;
    if (card.zoneVersion) entry.zoneVersion = Number(card.zoneVersion) || 0;
    if (card.phasedOut) entry.phasedOut = true;
    if (card.attractionBackV87) entry.attractionBackV87 = true;
    if (card.zone === 'battlefield' && card.is('Battle') && card.protector) entry.protectorV92 = card.protector.idx;
    if (card.phasedOut && card.cur) entry.phasedCharacteristics = {
      types: card.cur.types.slice(), subtypes: card.cur.subtypes.slice(), super: card.cur.super.slice(),
      colors: card.cur.colors.slice(), keywords: [...card.cur.kw],
      power: card.power, toughness: card.toughness, basePower: card.cur.basePower, baseToughness: card.cur.baseToughness,
    };
    if (card.oracleFace) entry.oracleFace = card.oracleFace;
    if(card.oraclePrototypeV10)entry.oraclePrototypeV10=true;
    if (card.oracleTransformCount) entry.oracleTransformCount = Number(card.oracleTransformCount) || 0;
    const meta = plainMeta(card.meta);
    const damageFrom = card.meta?._damageFrom;
    delete meta._damageFrom;
    if (validDamageSourceRecord(damageFrom)) meta._damageFrom = {
      turn: damageFrom.turn, ids: damageSourceIds(damageFrom, game.oracleDamageHistory, card),
    };
    // Player-enchanting Auras need the same seat identity after JSON restore.
    // Their live Player reference is circular and plainMeta cannot retain it.
    delete meta.cursedPlayer;
    if (card.zone === 'battlefield' && !card.faceDown && playerAuraSpec(card.def) && card.meta?.cursedPlayer instanceof MTG.Player)
      entry.enchantedPlayer = card.meta.cursedPlayer.idx;
    const expiredGrant = expiredCompiledExilePermission(game, card);
    if (expiredGrant) for (const key of EXILE_GRANT_META_FIELDS) delete meta[key];
    // Play permissions point at the player who received the effect, which may
    // differ from the exiled card's owner. JSON cannot carry that live Player
    // reference, or Infinity used by a permission with no expiry.
    if (!expiredGrant && card.zone === 'exile' && card.meta?.playableBy instanceof MTG.Player) entry.exilePlayPlayer = card.meta.playableBy.idx;
    if (!expiredGrant && card.zone === 'exile' && card.meta?.playableUntil === Infinity) entry.exilePlayForever = true;
    const entryFormV26=MTG.OracleV26Common?.captureForm(card);
    if(entryFormV26){
      entry.oracleEntryFormV26=entryFormV26;
      // Definitions contain compiled functions; restore them from the catalog.
      delete meta.characteristicOriginalDef;delete meta.oracleEntryFormV26;
    }
    if (Object.keys(meta).length) entry.meta = meta;
    return entry;
  }

  // After elimination these objects have left every zone. Keep just enough
  // identity to attribute the damage they dealt, including separate partners.
  // They must never enter a zone or the lookup for playable objects on restore.
  function departedLeaders(player) {
    if (!player.lost) return [];
    return (player.commanders || []).filter(card=>card.zone === 'ceased').map(card=>{
      const def=printedDefinition(card);
      const name=def?.oracleCanonicalName || def?.name;
      if (!Object.hasOwn(MTG.DEFS, name)) return null;
      return { iid:card.iid, name, casts:card.cmdCasts || 0, hidden:!!card.faceDown,
        ...(card.oracleFace ? {face:card.oracleFace} : {}) };
    }).filter(Boolean);
  }

  function capturePlayer(player) {
    const departed=departedLeaders(player);
    return {
      idx: player.idx,
      name: player.name,
      deckName: player.deckName || (player.deck && player.deck.name) || null,
      isAI: !!player.isAI,
      aiStyle: player.aiStyle || null,
      onlineSeat: player.onlineSeat ?? null,
      life: player.life,
      startingLife: player.startingLife,
      poison: Number(player.poison) || 0,
      counters: {energy: Number(player.counters?.energy) || 0, ...(player.counters?.experience ? {experience: player.counters.experience} : {}), ...(player.counters?.rad ? {rad: player.counters.rad} : {}), ...(player.counters?.ticket ? {ticket: player.counters.ticket} : {})},
      lost: !!player.lost,
      landsPlayed: Number(player.landsPlayed) || 0,
      maxLands: Number(player.maxLands) || 1,
      commanderDamage: Object.assign({}, player.commanderDamage || {}),
      auxiliaryV87: player.auxiliaryV87 ? JSON.parse(JSON.stringify(player.auxiliaryV87)) : null,
      oracleDraftV87: MTG.OracleV87?.captureDraft?.(player.oracleDraftV87 || {}) || null,
      availableStickerSheetsV87: (player.availableStickerSheetsV87||[]).slice(),
      companionIidV87: player.companionV87?.iid ?? null,
      v90CompanionTaken: !!player.v90CompanionTaken, v91CompanionTaken: !!player.v91CompanionTaken,
      v91CounterOrder: (player.v91CounterOrder || []).slice(),
      v91CounterOrderKey: player.v91CounterOrderKey || '',
      commanders: (player.commanders || []).map(card => card.iid),
      ...(departed.length ? {departedCommanders:departed} : {}),
      chosenCommanders: player.chosenCommanders ? player.chosenCommanders.slice() : null,
      colorIdentity: (player.colorIdentity || []).slice(),
      ...(player.wlmClaraColor?{wlmClaraColor:player.wlmClaraColor}:{}),
      cityBlessing: !!player.cityBlessing,
      enduringStory: !!player.enduringStory,
      maximumHandSizeReductionV64: player.maximumHandSizeReductionV64||0,
      spellsCastThisGameV64: player.spellsCastThisGameV64??null,
      lcGollumDamaged: !!player.lcGollumDamaged,
      afcDungeon: player.afcDungeon?plainMeta(player.afcDungeon):null, afcDungeonSerial: player.afcDungeonSerial||0, afcCompletedDungeons: player.afcCompletedDungeons||0,
      yidaroCyclesV79: player.yidaroCyclesV79||0,
      completedTombV79: !!player.completedTombV79,
      skipUntapOnce: !!player.skipUntapOnce,
      turnsStarted: Number(player.turnsStarted) || 0,
      ...(player.cantCastUntilTurnStart !== undefined ? {cantCastUntilTurnStart: player.cantCastUntilTurnStart} : {}),
      lastTurnSpellsCast: Number(player.lastTurnSpellsCast) || 0,
      noMaxHandForever: !!player.noMaxHandForever,
      noMaxHandTimestampV74: player.noMaxHandTimestampV74||0,
      maximumHandSizeEffectsV74: (player.maximumHandSizeEffectsV74||[]).map(e=>({n:e.n,timestamp:e.timestamp})),
      bdfApproaches: Number(player.bdfApproaches)||0,
      // A snapshot is taken between turns, so the pool is empty and the turn
      // state is about to be replaced; both are restored for exactness anyway.
      pool: Object.assign({}, player.pool || {}),
      coloredOnlyPool: Object.assign({}, player.coloredOnlyPool || {}),
      persistMana: Object.assign({}, player.persistMana || {}),
      // Turn state is script-visible scratch too: it can hold card and player
      // references. Only the portable part is kept.
      turnState: plainMeta(player.turnState),
      c1719PreviousTurnAttacks:(player.c1719PreviousTurnAttacks||[]).slice(),
      c1719CurrentTurnAttacks:(player.c1719CurrentTurnAttacks||[]).slice(),
    };
  }

  // What in this game state cannot be written down?
  // Only explicitly supported data-only lasting effects are portable. Unknown
  // effect shapes and closures still block a save instead of silently changing
  // the resumed rules state.
  function isPlainGoad(effect) {
    return effect && effect.kind === 'goadCard' && typeof effect.apply !== 'function' &&
      Number.isInteger(effect.iid) && (effect.expires === 'never' || effect.expires === 'untilTurnOf');
  }
  function captureGoad(effect) {
    return {
      kind: 'goadCard', iid: effect.iid, expires: effect.expires,
      notPlayer: effect.notPlayer ? effect.notPlayer.idx : null,
      whoTurn: effect.whoTurn ? effect.whoTurn.idx : null,
    };
  }

  // Every card identity still present in a zone, with its current version.
  function cardVersions(game) {
    const versions = new Map(game.battlefield.map(card => [card.iid, card.zoneVersion]));
    for (const player of game.players) for (const zone of ['library', 'hand', 'graveyard', 'exile', 'command']) {
      for (const card of player[zone]) versions.set(card.iid, card.zoneVersion);
    }
    return versions;
  }
  // These kinds are applied only to the battlefield object with their exact
  // iid and zone version.
  const OBJECT_BOUND_KINDS = new Set(['oracleGrantedOperation', 'oracleSourcePump', 'oracleCombatRestriction',
    'oracleAnimation', 'oracleCharacteristics', 'oracleBasePT', 'oracleLandTypes', 'oracleCopy', 'oracleZoneReplacementV64', 'wlmType', 'cwwFlag']);
  // Zone versions only increase, so once that object has moved on or ceased
  // to exist (a dead token), the entry is history, not state, and must not
  // block every later save in the game. Same for a card-specific attack
  // restriction whose card no longer exists anywhere. An effect with its own
  // apply closure runs on every recalculation and is never assumed inert.
  function isInertEffect(effect, versions) {
    if (!effect || typeof effect.apply === 'function' || !Number.isSafeInteger(effect.iid) || effect.iid <= 0) return false;
    if (effect.kind === 'cantAttackPlayerCard') return !versions.has(effect.iid);
    if (!OBJECT_BOUND_KINDS.has(effect.kind) || effect.expires !== 'object' ||
      !Number.isSafeInteger(effect.zoneVersion) || effect.zoneVersion < 0) return false;
    const current = versions.get(effect.iid);
    return current === undefined || current > effect.zoneVersion;
  }

  // Restoring a save intentionally drops effects tied to objects which can
  // never exist again. Count the same live rules on each side of a replay.
  MTG.activeSaveEffectCount = function (game) {
    if (!game.untilEffects.length) return 0;
    const versions = cardVersions(game);
    return game.untilEffects.reduce((count, effect) => count + Number(!isInertEffect(effect, versions)), 0);
  };

  // The continuous-effect list stamps every new entry with a layer timestamp.
  const validLayerTimestamp = effect => effect.oracleLayerTimestamp === undefined ||
    Number.isSafeInteger(effect.oracleLayerTimestamp) && effect.oracleLayerTimestamp > 0 &&
    effect.oracleLayerTimestamp <= MTG.MAX_RESTORED_TIMESTAMP;

  // Attack restrictions only name seats and card identities.
  const PLAYER_ATTACK_FIELDS = new Set(['kind', 'who', 'notPlayer', 'expires', 'whoTurn', 'afterTurnsStarted', 'oracleLayerTimestamp']);
  const CARD_ATTACK_FIELDS = new Set(['kind', 'iid', 'timestamp', 'notPlayer', 'expires', 'whileCounter', 'oracleLayerTimestamp', 'grantedAbility']);
  function validAttackRestriction(effect, seat) {
    if (!effect || typeof effect !== 'object' || !validLayerTimestamp(effect)) return false;
    if (effect.kind === 'cantAttackPlayer') {
      return Object.keys(effect).every(key => PLAYER_ATTACK_FIELDS.has(key)) &&
        seat(effect.who) && seat(effect.notPlayer) && seat(effect.whoTurn) &&
        (effect.expires === 'untilTurnOf' && effect.afterTurnsStarted === undefined ||
          effect.expires === 'throughTurnOf' && Number.isSafeInteger(effect.afterTurnsStarted) && effect.afterTurnsStarted >= 0);
    }
    return effect.kind === 'cantAttackPlayerCard' && Object.keys(effect).every(key => CARD_ATTACK_FIELDS.has(key)) &&
      Number.isSafeInteger(effect.iid) && effect.iid > 0 && seat(effect.notPlayer) && effect.expires === 'never' &&
      (effect.timestamp === undefined || Number.isSafeInteger(effect.timestamp) && effect.timestamp >= 0 &&
        effect.timestamp <= MTG.MAX_RESTORED_TIMESTAMP) &&
      (effect.grantedAbility === undefined || typeof effect.grantedAbility === 'boolean') &&
      (effect.grantedAbility !== true || effect.oracleLayerTimestamp !== undefined) &&
      (effect.whileCounter === undefined || typeof effect.whileCounter === 'string' && effect.whileCounter.length <= 64);
  }
  const isPlainAttackRestriction = effect => validAttackRestriction(effect, player => player instanceof MTG.Player);
  // Granted restrictions retain their order relative to ability-removal effects.
  // Ordinary attack checks can receive a fresh timestamp when restored.
  function captureAttackRestriction(effect) {
    const out = {};
    for (const [key, value] of Object.entries(effect)) {
      if (key !== 'oracleLayerTimestamp' || effect.grantedAbility === true) out[key] = value instanceof MTG.Player ? value.idx : value;
    }
    return out;
  }
  function currentAttackRestrictions(game, versions = cardVersions(game)) {
    return game.untilEffects.filter(effect => isPlainAttackRestriction(effect) && !isInertEffect(effect, versions));
  }

  // A keyword granted for as long as a permanent stays (token copies that gain
  // haste, Grave Upheaval). Self death replacements are plain descriptors;
  // other granted abilities carry compiled closures and still block a save.
  const GRANTED_KEYWORD_FIELDS = new Set(['kind', 'expires', 'iid', 'zoneVersion', 'timestamp', 'field', 'grants', 'keywords', 'oracleLayerTimestamp']);
  function isPlainGrantedKeywords(effect) {
    return !!effect && effect.kind === 'oracleGrantedOperation' && Object.keys(effect).every(key => GRANTED_KEYWORD_FIELDS.has(key)) &&
      validLayerTimestamp(effect) &&
      effect.expires === 'object' && Number.isSafeInteger(effect.iid) && effect.iid > 0 &&
      Number.isSafeInteger(effect.zoneVersion) && effect.zoneVersion >= 0 &&
      (effect.timestamp === undefined || Number.isSafeInteger(effect.timestamp) && effect.timestamp > 0 &&
        effect.timestamp <= MTG.MAX_RESTORED_TIMESTAMP) &&
      ['extraAbilities', 'extraTriggers', 'extraMana', 'extraZoneReplacements'].includes(effect.field) &&
      Array.isArray(effect.grants) && (effect.grants.length === 0 || effect.field==='extraZoneReplacements' &&
        effect.grants.length<=32 && effect.grants.every(grant=>{
          if(grant?.scope!=='self'||grant.from!=='battlefield'||grant.to!=='exile'||grant.creatureOnly!==true)return false;
          try{return MTG.OracleV8ZoneReplacements.compile(grant)===grant;}catch{return false;}
        })) &&
      Array.isArray(effect.keywords) && effect.keywords.length <= 32 &&
      effect.keywords.every(keyword => typeof keyword === 'string' && keyword.length <= 64);
  }
  const captureGrantedKeywords = effect => ({...effect, grants: effect.grants.map(grant=>({...grant})), keywords: effect.keywords.slice()});
  function currentGrantedKeywords(game) {
    const versions = new Map(game.battlefield.map(card => [card.iid, card.zoneVersion]));
    return game.untilEffects.filter(effect => isPlainGrantedKeywords(effect) && versions.get(effect.iid) === effect.zoneVersion);
  }

  const OBJECT_ZONE_FIELDS=new Set(['kind','iid','zoneVersion','replacement','expires','timestamp','oracleLayerTimestamp']);
  function isPlainObjectZoneReplacement(effect){
    return !!effect&&effect.kind==='oracleZoneReplacementV64'&&Object.keys(effect).every(key=>OBJECT_ZONE_FIELDS.has(key))&&
      effect.replacement==='leave'&&effect.expires==='object'&&Number.isSafeInteger(effect.iid)&&effect.iid>0&&
      Number.isSafeInteger(effect.zoneVersion)&&effect.zoneVersion>=0&&validLayerTimestamp(effect)&&
      (effect.timestamp===undefined||Number.isSafeInteger(effect.timestamp)&&effect.timestamp>0&&effect.timestamp<=MTG.MAX_RESTORED_TIMESTAMP)&&
      (effect.timestamp!==undefined||effect.oracleLayerTimestamp!==undefined);
  }
  function currentObjectZoneReplacements(game){
    const versions=new Map(game.battlefield.map(card=>[card.iid,card.zoneVersion]));
    return game.untilEffects.filter(effect=>isPlainObjectZoneReplacement(effect)&&versions.get(effect.iid)===effect.zoneVersion);
  }

  const BASE_PT_FIELDS = new Set(['kind', 'iid', 'zoneVersion', 'timestamp', 'expires', 'power', 'toughness', 'keywords', 'temporary', 'stickerPTV87']);
  const MAX_BASE_PT_EFFECTS = 4096;
  function isPlainBasePT(effect) {
    return effect && effect.kind === 'oracleBasePT' &&
      Object.keys(effect).every(key => BASE_PT_FIELDS.has(key)) &&
      (effect.stickerPTV87===undefined||typeof effect.stickerPTV87==='string'&&effect.stickerPTV87.length<180) &&
      Number.isSafeInteger(effect.iid) && effect.iid > 0 &&
      Number.isSafeInteger(effect.zoneVersion) && effect.zoneVersion >= 0 &&
      Number.isSafeInteger(effect.timestamp) && effect.timestamp > 0 && effect.timestamp <= MTG.MAX_RESTORED_TIMESTAMP &&
      (effect.expires === 'object' || effect.expires === 'eot') &&
      (effect.temporary === undefined || typeof effect.temporary === 'boolean') &&
      (effect.expires === 'eot') === (effect.temporary === true) &&
      (effect.power !== undefined || effect.toughness !== undefined) &&
      [effect.power, effect.toughness].every(value => value === undefined || Number.isSafeInteger(value)) &&
      (effect.keywords === undefined || Array.isArray(effect.keywords) && effect.keywords.length <= 32 &&
        effect.keywords.every(keyword => typeof keyword === 'string' && keyword.length <= 64));
  }
  function captureBasePT(effect) {
    const out = {
      kind: 'oracleBasePT', iid: effect.iid, zoneVersion: effect.zoneVersion,
      timestamp: effect.timestamp, expires: effect.expires,
    };
    for (const field of ['power', 'toughness', 'temporary', 'stickerPTV87']) if (effect[field] !== undefined) out[field] = effect[field];
    if (effect.keywords !== undefined) out.keywords = effect.keywords.slice();
    return out;
  }
  function currentBasePTEffects(game) {
    const versions = new Map(game.battlefield.map(card => [card.iid, card.zoneVersion]));
    // A blink/death permanently invalidates the old object-version effect.
    // Do not carry these inert historical entries into every later checkpoint.
    return game.untilEffects.filter(effect => isPlainBasePT(effect) && versions.get(effect.iid) === effect.zoneVersion);
  }

  const isPlainLandTypes=effect=>!!MTG.OracleV8LandTypes?.isPortable(effect);
  const captureLandTypes=effect=>MTG.OracleV8LandTypes.portableRecord(effect);
  function currentLandTypeEffects(game){const versions=new Map(game.battlefield.map(card=>[card.iid,card.zoneVersion]));return game.untilEffects.filter(effect=>isPlainLandTypes(effect)&&versions.get(effect.iid)===effect.zoneVersion);}

  // Enduring's return changes only types. Preserve this closed, plain-data
  // animation without admitting other animations or executable closures.
  const ENCHANTMENT_RETURN_FIELDS=new Set(['kind','iid','zoneVersion','timestamp','expires','types','subtypes','keywords','retainTypes','retainAllSubtypes','temporary']);
  function isPlainEnchantmentReturn(effect){return effect&&effect.kind==='oracleAnimation'&&Object.keys(effect).every(key=>ENCHANTMENT_RETURN_FIELDS.has(key))&&
    Number.isSafeInteger(effect.iid)&&effect.iid>0&&Number.isSafeInteger(effect.zoneVersion)&&effect.zoneVersion>=0&&
    Number.isSafeInteger(effect.timestamp)&&effect.timestamp>0&&effect.timestamp<=MTG.MAX_RESTORED_TIMESTAMP&&effect.expires==='object'&&effect.temporary===false&&effect.retainTypes===false&&effect.retainAllSubtypes===false&&
    Array.isArray(effect.types)&&effect.types.length===1&&effect.types[0]==='Enchantment'&&Array.isArray(effect.subtypes)&&effect.subtypes.length===0&&Array.isArray(effect.keywords)&&effect.keywords.length===0;}
  const captureEnchantmentReturn=effect=>({...effect,types:['Enchantment'],subtypes:[],keywords:[]});
  function currentEnchantmentReturns(game){const versions=new Map(game.battlefield.map(card=>[card.iid,card.zoneVersion]));return game.untilEffects.filter(effect=>isPlainEnchantmentReturn(effect)&&versions.get(effect.iid)===effect.zoneVersion);}

  const EXILE_DURATION_FIELDS = new Set(['source','sourceIid','sourceZoneVersion','cards','returnZone','monarchPlayer','monarchExpired']);
  const exileIdentity = value => Number.isSafeInteger(value) && value >= 0;
  function portableExileDuration(row) {
    return row && Object.keys(row).every(key => EXILE_DURATION_FIELDS.has(key)) &&
      Number.isSafeInteger(row.source?.iid ?? row.sourceIid) && (row.source?.iid ?? row.sourceIid) > 0 &&
      exileIdentity(row.sourceZoneVersion) && Array.isArray(row.cards) &&
      row.cards.every(entry => entry && Object.keys(entry).every(key => ['card','zoneVersion'].includes(key)) &&
        Number.isSafeInteger(entry.card?.iid) && entry.card.iid > 0 && exileIdentity(entry.zoneVersion)) &&
      (row.returnZone === undefined || ['battlefield','hand','graveyard','exile','library'].includes(row.returnZone)) &&
      (row.monarchPlayer === undefined || exileIdentity(row.monarchPlayer) && typeof row.monarchExpired === 'boolean');
  }
  function captureExileDuration(row) {
    return {sourceIid: row.source?.iid ?? row.sourceIid, sourceZoneVersion: row.sourceZoneVersion,
      cards: row.cards.map(entry => ({iid: entry.card.iid, zoneVersion: entry.zoneVersion})),
      ...(row.returnZone === undefined ? {} : {returnZone: row.returnZone}),
      ...(row.monarchPlayer === undefined ? {} : {monarchPlayer: row.monarchPlayer, monarchExpired: row.monarchExpired})};
  }
  function currentExileDurations(game) {
    return (game.oracleExileDurations || []).flatMap(row => {
      if (!row || !Array.isArray(row.cards)) return [row];
      const cards = row.cards.filter(entry => entry.card?.zone === 'exile' && entry.card.zoneVersion === entry.zoneVersion);
      return cards.length ? [{...row, cards}] : [];
    });
  }
  const LINKED_EXILE_FIELDS = new Set(['source','sourceIid','sourceZoneVersion','link','lifetime','cards','hideaway']);
  const validLinkLifetime = value => value === 'native' || typeof value === 'string' &&
    /^copy:(0|[1-9]\d*)$/.test(value) && Number.isSafeInteger(Number(value.slice(5)));
  function portableLinkedExile(row) {
    return row && Object.keys(row).every(key => LINKED_EXILE_FIELDS.has(key)) &&
      Number.isSafeInteger(row.sourceIid) && row.sourceIid > 0 && row.source?.iid === row.sourceIid &&
      exileIdentity(row.sourceZoneVersion) && typeof row.link === 'string' && row.link.length > 0 && row.link.length <= 256 &&
      validLinkLifetime(row.lifetime) && (row.hideaway === undefined || typeof row.hideaway === 'boolean') &&
      Array.isArray(row.cards) && row.cards.length <= MAX_BASE_PT_EFFECTS && row.cards.every(entry =>
        entry && Object.keys(entry).every(key => ['card','zoneVersion'].includes(key)) &&
        Number.isSafeInteger(entry.card?.iid) && entry.card.iid > 0 && exileIdentity(entry.zoneVersion));
  }
  function currentLinkedExiles(game) {
    return (game.oracleLinkedExiles || []).flatMap(row => {
      if (!row || !Array.isArray(row.cards)) return [row];
      const cards = row.cards.filter(entry => entry.card?.zone === 'exile' && entry.card.zoneVersion === entry.zoneVersion);
      return cards.length ? [{...row, cards}] : [];
    });
  }
  function captureLinkedExile(row) {
    return {sourceIid: row.sourceIid, sourceZoneVersion: row.sourceZoneVersion, link: row.link, lifetime: row.lifetime,
      cards: row.cards.map(entry => ({iid: entry.card.iid, zoneVersion: entry.zoneVersion})),
      ...(row.hideaway === undefined ? {} : {hideaway: row.hideaway})};
  }
  const validRandomState = value => Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff;
  const validManaAmounts = amounts => amounts && typeof amounts === 'object' && !Array.isArray(amounts) &&
    Object.entries(amounts).every(([color,n]) => ['W','U','B','R','G','C'].includes(color) && Number.isSafeInteger(n) && n >= 0);

  const EXILE_GRANT_META_FIELDS = ['oracleExilePermissionV22', 'playableBy', 'playableUntil', 'playableUntilOwnTurn', 'freePlay', 'anyColor', 'spellsOnly', 'playableCondition'];
  const EXILE_GRANT_FIELDS = new Set(['player', 'source', 'sourceVersion', 'controlEpoch', 'duration', 'turn', 'ownTurn', 'max', 'filter', 'free', 'anyColor', 'used', 'closed']);
  function expiredCompiledExilePermission(game, card) {
    const grant = card.meta?.oracleExilePermissionV22, r = grant?.record;
    if (!r || !(r.player instanceof MTG.Player)) return false;
    if (card.zone !== 'exile' || card.zoneVersion !== grant.version || r.closed || r.max !== null && r.used?.length >= r.max) return true;
    if (r.duration === 'eot') return game.turnNo > r.turn;
    if (r.duration === 'next-turn' || r.duration === 'only-next-turn') return r.player.turnsStarted > r.ownTurn + 1;
    if (r.duration === 'next-turn-start') return r.player.turnsStarted >= r.ownTurn + 1;
    if (r.duration === 'source-control') return r.source?.zone !== 'battlefield' || r.source.zoneVersion !== r.sourceVersion ||
      r.source.ctrl !== r.player || (r.source.meta.oracleDurationControl?.epoch || 0) !== r.controlEpoch;
    return false;
  }
  function unsupportedCompiledExilePermission(game, card) {
    const meta = card.meta || {}, grant = meta.oracleExilePermissionV22;
    if (!grant || expiredCompiledExilePermission(game, card)) return false;
    const r = grant.record;
    // Only an unlimited, unfiltered scalar expiry survives without its live
    // shared grant record. Permanent spell grants are similarly independent
    // of their departed source; permanent-source links replay conservatively.
    if (!r || !(r.player instanceof MTG.Player) || r.player !== meta.playableBy || r.max !== null || r.filter ||
      Reflect.ownKeys(r).some(key => !EXILE_GRANT_FIELDS.has(key)) ||
      !!r.free !== !!meta.freePlay || !!r.anyColor !== !!meta.anyColor) return true;
    if (r.duration === 'eot') return meta.playableUntil !== r.turn || meta.playableUntilOwnTurn !== undefined;
    if (r.duration === 'next-turn') return meta.playableUntilOwnTurn !== r.ownTurn + 1 || meta.playableUntil !== undefined;
    if (r.duration === 'persistent' && r.source?.def?.types?.some(type => type === 'Instant' || type === 'Sorcery'))
      return meta.playableUntil !== Infinity || meta.playableUntilOwnTurn !== undefined;
    return true;
  }
  function unsupportedExilePlayCondition(game, card) {
    const meta = card.meta || {};
    if (expiredCompiledExilePermission(game, card)) return false;
    if (typeof meta.playableCondition !== 'function') return false;
    // Prepared spells rebuild this known source-bound condition below.
    if (card.isCopySpell && meta.preparedBy && MTG.E.preparedSpellDefinitions?.[meta.oraclePreparedDefinitionV10 || card.name]) return false;
    if (meta.playableUntilOwnTurn !== undefined && meta.playableBy instanceof MTG.Player)
      return meta.playableBy.turnsStarted <= meta.playableUntilOwnTurn;
    return meta.playableUntil === undefined || meta.playableUntil >= game.turnNo;
  }

  MTG.gameStateSnapshotBlockers = function (game) {
    const blockers = [];
    if (!game || !Array.isArray(game.players) || !game.players.length) return ['no game'];
    if (game.stack.length) blockers.push(`${game.stack.length} object(s) on the stack`);
    if (game.pendingTriggers.length) blockers.push(`${game.pendingTriggers.length} waiting trigger(s)`);
    if (game.battlefield.some(card => {
      const spec = !card.faceDown && playerAuraSpec(card.def), host = card.meta?.cursedPlayer;
      return spec && (!(host instanceof MTG.Player) || game.players[host.idx] !== host ||
        !card.phasedOut && host.lost || spec.what === 'opponent' && host === card.ctrl);
    })) blockers.push('a player Aura without a valid enchanted player');
    // A physical entry copy needs both its original card definition and its
    // active copy lifetime. Saving just the current catalog name loses both.
    if (game.battlefield.some(card => card.isCopyOf && !card.isToken)) blockers.push('an unsupported non-token copy');
    const unsupportedTokens = game.battlefield.filter(unsupportedTokenDefinition);
    if (unsupportedTokens.some(card => card.isCopyOf)) blockers.push('an unsupported token copy ability');
    if (unsupportedTokens.some(card => !card.isCopyOf)) blockers.push('an unsupported inline token ability');
    if (game.battlefield.some(card => card.meta?.oracleCopyState)) blockers.push('an unsupported temporary-copy history');
    // A mana receipt may contain a frozen executable spending restriction and
    // source-dependent riders. Keeping only its amount would change the game.
    if (game.players.some(player => (player.poolMeta || []).some(row => Number(row.n) > 0))) blockers.push('floating mana with source-dependent rules');
    if (game.players.some(player => player.exile.some(card => unsupportedExilePlayCondition(game, card)))) blockers.push('an unsupported exile play condition');
    if (game.players.some(player => player.exile.some(card => unsupportedCompiledExilePermission(game, card)))) blockers.push('an unsupported compiled exile permission');
    if (currentExileDurations(game).some(row => !portableExileDuration(row)) ||
      currentExileDurations(game).length > MAX_BASE_PT_EFFECTS) blockers.push('an unsupported exile duration');
    if (currentLinkedExiles(game).some(row => !portableLinkedExile(row) || !game.byIid(row.sourceIid)) ||
      currentLinkedExiles(game).length > MAX_BASE_PT_EFFECTS) blockers.push('an unsupported linked exile');
    const versions = cardVersions(game);
    const grantedKeywords = new Set(currentGrantedKeywords(game));
    const objectZoneReplacements=new Set(currentObjectZoneReplacements(game));
    const lasting = game.untilEffects.filter(effect => !isPlainGoad(effect) && !isPlainBasePT(effect) && !isPlainLandTypes(effect) &&
      !isPlainEnchantmentReturn(effect) && !isPlainAttackRestriction(effect) && !grantedKeywords.has(effect) && !objectZoneReplacements.has(effect) && !isInertEffect(effect, versions));
    if (lasting.length) blockers.push(`${lasting.length} lasting effect(s)`);
    if (currentBasePTEffects(game).length > MAX_BASE_PT_EFFECTS) blockers.push('too many base power/toughness effects');
    if (currentLandTypeEffects(game).length > MAX_BASE_PT_EFFECTS) blockers.push('too many land type effects');
    if (currentEnchantmentReturns(game).length > MAX_BASE_PT_EFFECTS) blockers.push('too many enchantment return effects');
    if(objectZoneReplacements.size>MAX_BASE_PT_EFFECTS)blockers.push('too many object zone replacements');
    if (game.delayed.length) blockers.push(`${game.delayed.length} delayed trigger(s)`);
    const emblems = game.players.reduce((sum, player) => sum + (player.emblems || []).length, 0);
    if (emblems) blockers.push(`${emblems} emblem(s)`);
    if ((game._additionalPhases || []).length) blockers.push('a scheduled additional phase');
    if ((game.extraTurns || []).length || game._extraTurnAnchor) blockers.push('a scheduled extra turn');
    if(MTG.C1719?.snapshotBlockers)blockers.push(...MTG.C1719.snapshotBlockers(game));
    if(MTG.CDK?.snapshotBlockers)blockers.push(...MTG.CDK.snapshotBlockers(game));
    if(MTG.VN?.snapshotBlockers)blockers.push(...MTG.VN.snapshotBlockers(game));
    if(MTG.AFC?.snapshotBlockers)blockers.push(...MTG.AFC.snapshotBlockers(game));
    if(MTG.ZK?.snapshotBlockers)blockers.push(...MTG.ZK.snapshotBlockers(game));
    if(MTG.C1920?.snapshotBlockers)blockers.push(...MTG.C1920.snapshotBlockers(game));
    if((game.exchangesV87||[]).some(r=>r.source.zone==='battlefield'&&r.source.zoneVersion===r.sourceVersion))blockers.push('an active text-box exchange');
    if (MTG.C1516?.snapshotBlockers) blockers.push(...MTG.C1516.snapshotBlockers(game));
    if (MTG.POM?.snapshotBlockers) blockers.push(...MTG.POM.snapshotBlockers(game));
    if (MTG.WLM?.snapshotBlockers) blockers.push(...MTG.WLM.snapshotBlockers(game));
    return blockers;
  };

  MTG.canSnapshotGameState = function (game) {
    return MTG.gameStateSnapshotBlockers(game).length === 0;
  };

  MTG.captureGameState = function (game) {
    try { return captureGameStateUnsafe(game); }
    catch (error) {
      // Never let a save attempt end a live game; skip this checkpoint instead.
      if (game && typeof game.lg === 'function') game.lg(`⚠️ This position could not be saved (${error.message}); the previous save is kept.`, 'warn');
      return null;
    }
  };

  // This turn's damage record uses exact iid:zoneVersion pairs. A plain JSON
  // representation preserves the established shared damage-history module's
  // Map/Set semantics across checkpoints, including departed sources.
  function captureDamageHistory(game) {
    const history = game.oracleDamageHistory;
    if (history?.turn !== game.turnNo) return null;
    return { turn: history.turn, bySource: [...history.bySource].map(([source, targets]) => [source, [...targets]]) };
  }
  function validDamageHistory(history, turn) {
    if (history === undefined || history === null) return true;
    const identity = value => typeof value === 'string' && /^(0|[1-9]\d*):(0|[1-9]\d*)$/.test(value) && value.split(':').every(part => Number.isSafeInteger(Number(part)));
    return history.turn === turn && Number.isSafeInteger(turn) && Array.isArray(history.bySource) &&
      history.bySource.every(row => Array.isArray(row) && row.length === 2 && identity(row[0]) && Array.isArray(row[1]) && row[1].every(identity) && new Set(row[1]).size === row[1].length) &&
      new Set(history.bySource.map(row => row[0])).size === history.bySource.length;
  }

  function captureGameStateUnsafe(game) {
    const blockers = MTG.gameStateSnapshotBlockers(game);
    if (blockers.length) return null;
    const cards = [];
    for (const card of game.battlefield) cards.push(captureCard(card, game));
    for (const player of game.players) {
      for (const zone of ['library', 'hand', 'graveyard', 'exile', 'command', 'attractionDeckV87', 'junkyardV87', 'outsideGameV87']) {
        for (const card of player[zone]||[]) cards.push({...captureCard(card, game),...(['attractionDeckV87','junkyardV87','outsideGameV87'].includes(zone)?{auxiliaryZoneV87:zone}:{})});
      }
    }
    return {
      format: FORMAT,
      turnNo: game.turnNo,
      ...(validRandomState(game.rnd?.state) ? {randomState: game.rnd.state} : {}),
      bomDayNight:game.bomDayNight||null,bomPreviousActive:game.bomPreviousActive??null,bomMonarchAtTurnStart:game.bomMonarchAtTurnStart??null,
      c1719TurnDirection:game.c1719TurnDirection||1,
      damageHistory: captureDamageHistory(game),
      phase: game.phase,
      step: game.step,
      turnPlayer: game.turnPlayer ? game.turnPlayer.idx : 0,
      monarch: game.monarch ? game.monarch.idx : null,
      initiative: game.initiative ? game.initiative.idx : null,
      maxTurns: game.maxTurns,
      difficulty: game.difficulty || 'normal',
      houseRules: JSON.parse(JSON.stringify(game.houseRules || {})),
      nextCardIid: game._nextCardIid,
      players: game.players.map(capturePlayer),
      // Agreements are plain data that points at seats and card ids, both of
      // which the restore preserves. Without this a resumed game would forget
      // the targeting, combat and public-vote commitments still in effect.
      diplomacy: game.diplomacy ? JSON.parse(JSON.stringify(game.diplomacy)) : null,
      goads: game.untilEffects.filter(isPlainGoad).map(captureGoad),
      basePTEffects: currentBasePTEffects(game).map(captureBasePT),
      landTypeEffects: currentLandTypeEffects(game).map(captureLandTypes),
      enchantmentReturns: currentEnchantmentReturns(game).map(captureEnchantmentReturn),
      attackRestrictions: currentAttackRestrictions(game).map(captureAttackRestriction),
      grantedKeywords: currentGrantedKeywords(game).map(captureGrantedKeywords),
      objectZoneReplacements: currentObjectZoneReplacements(game).map(effect=>({...effect})),
      exileDurations: currentExileDurations(game).map(captureExileDuration),
      linkedExiles: currentLinkedExiles(game).map(captureLinkedExile),
      cards,
    };
  }

  function definitionFor(entry) {
    if (entry.preparedSpell) {
      const definitions = MTG.E.preparedSpellDefinitions || {};
      const key=entry.meta?.oraclePreparedDefinitionV10||entry.name;
      const def = Object.hasOwn(definitions, key) ? definitions[key] : null;
      assert(def && entry.zone === 'exile' && Number.isSafeInteger(entry.meta?.preparedBy), 'invalid prepared spell.');
      return Object.assign({super: [], subtypes: [], kws: []}, def);
    }
    if (entry.isToken) {
      if (entry.token && MTG.TOKENS && MTG.TOKENS[entry.token]) return MTG.TOKENS[entry.token];
      if (entry.copyOf && MTG.DEFS[entry.copyOf]) return copiedDefinition(entry);
      if (entry.face) return Object.assign({ cost: '', kws: [] }, entry.face);
    }
    const def = MTG.DEFS[entry.name];
    assert(def, `card ${entry.name || '?'} is not in this build.`);
    return def;
  }

  // The game handed in must already have its players, decks and controllers;
  // this replaces the board, not the table.
  MTG.restoreGameState = function (game, snapshot) {
    assert(snapshot && snapshot.format === FORMAT, 'this save was written by a different build.');
    assert(Array.isArray(snapshot.players) && snapshot.players.length === game.players.length,
      'the saved table has a different number of seats.');
    assert(snapshot.players.every(player=>player.counters===undefined||player.counters&&Number.isSafeInteger(player.counters.energy??0)&&(player.counters.energy??0)>=0), 'invalid player energy counters.');
    assert(snapshot.players.every(p=>p.afcDungeon==null||Number.isSafeInteger(p.afcDungeon.id)&&p.afcDungeon.id>0&&!!MTG.AFC?.dungeons[p.afcDungeon.key]?.rooms[p.afcDungeon.room]), 'invalid dungeon progress.');
    assert(snapshot.players.every(p=>Number.isSafeInteger(p.yidaroCyclesV79??0)&&(p.yidaroCyclesV79??0)>=0), 'invalid Yidaro cycling history.');
    assert(snapshot.players.every(p=>p.completedTombV79===undefined||typeof p.completedTombV79==='boolean'), 'invalid Tomb of Annihilation completion history.');
    assert(snapshot.players.every(p => {
      const d = p.afcDungeon;
      if (!d || d.path === undefined) return true; // Older saves only recorded the current room.
      const rooms = MTG.AFC.dungeons[d.key].rooms;
      return Array.isArray(d.path) && d.path.length > 0 && d.path.length <= Object.keys(rooms).length &&
        d.path.at(-1) === d.room && d.path.every((key, i) => !!rooms[key] && (!i || rooms[d.path[i - 1]].next.includes(key)));
    }), 'invalid dungeon path.');
    assert(snapshot.players.every(player=>Number.isSafeInteger(player.counters?.experience??0)&&(player.counters?.experience??0)>=0), 'invalid player experience counters.');
    assert(snapshot.players.every(player=>Number.isSafeInteger(player.counters?.ticket??0)&&(player.counters?.ticket??0)>=0), 'invalid ticket counters.');
    assert(snapshot.players.every(player=>Number.isSafeInteger(player.counters?.rad??0)&&(player.counters?.rad??0)>=0), 'invalid player rad counters.');
    assert(snapshot.players.every(player=>Number.isSafeInteger(player.bdfApproaches??0)&&(player.bdfApproaches??0)>=0), 'invalid Approach casting history.');
    assert(snapshot.players.every(player => player.cantCastUntilTurnStart === undefined ||
      Number.isSafeInteger(player.cantCastUntilTurnStart) && player.cantCastUntilTurnStart >= 0), 'invalid player casting restriction.');
    assert(validDamageHistory(snapshot.damageHistory, snapshot.turnNo), 'invalid damage history.');
    assert(snapshot.randomState === undefined || validRandomState(snapshot.randomState), 'invalid random state.');
    const landTypeEffects=snapshot.landTypeEffects??[];
    const enchantmentReturns=snapshot.enchantmentReturns??[];
    assert(Array.isArray(enchantmentReturns)&&enchantmentReturns.length<=MAX_BASE_PT_EFFECTS&&enchantmentReturns.every(isPlainEnchantmentReturn),'invalid enchantment return effects.');
    assert(Array.isArray(landTypeEffects)&&landTypeEffects.length<=MAX_BASE_PT_EFFECTS&&landTypeEffects.every(isPlainLandTypes),'invalid land type effects.');
    const basePTEffects = snapshot.basePTEffects === undefined ? [] : snapshot.basePTEffects;
    assert(Array.isArray(basePTEffects) && basePTEffects.length <= MAX_BASE_PT_EFFECTS && basePTEffects.every(isPlainBasePT),
      'invalid base power/toughness effects.');
    const attackRestrictions = snapshot.attackRestrictions ?? [];
    const seat = index => Number.isSafeInteger(index) && index >= 0 && index < game.players.length;
    assert(Array.isArray(snapshot.cards) && snapshot.cards.every(card =>
      (card.exilePlayPlayer === undefined || card.zone === 'exile' && seat(card.exilePlayPlayer)) &&
      (card.exilePlayForever === undefined || card.zone === 'exile' && card.exilePlayForever === true)), 'invalid exile play permission.');
    for (const entry of snapshot.cards) {
      let spec;
      if (entry.zone === 'battlefield' && !entry.faceDown) {
        let def = definitionFor(entry);
        if (entry.oracleFace && def.oracleFaces) def = MTG.OracleV8Faces.faceDefinition(def.oracleFaces, entry.oracleFace);
        spec = playerAuraSpec(def);
      }
      if (spec && entry.enchantedPlayer === undefined)
        assert(false, `${entry.name} is missing its enchanted player; this older save cannot restore that attachment.`);
      if (entry.enchantedPlayer !== undefined) {
        const host = entry.enchantedPlayer, controller = entry.ctrl ?? entry.owner;
        assert(spec && seat(host) && seat(controller) && (entry.phasedOut || !snapshot.players[host].lost) &&
          (spec.what !== 'opponent' || host !== controller) && entry.attachedTo == null, 'invalid enchanted player.');
      }
    }
    const exileDurations = snapshot.exileDurations ?? [];
    const savedCards = new Map((snapshot.cards || []).map(card => [card.iid, card]));
    assert(Array.isArray(exileDurations) && exileDurations.length <= MAX_BASE_PT_EFFECTS && exileDurations.every(row =>
      row && Object.keys(row).every(key => ['sourceIid','sourceZoneVersion','cards','returnZone','monarchPlayer','monarchExpired'].includes(key)) &&
      Number.isSafeInteger(row.sourceIid) && row.sourceIid > 0 && exileIdentity(row.sourceZoneVersion) &&
      (row.monarchPlayer === undefined ? savedCards.has(row.sourceIid) : seat(row.monarchPlayer) && typeof row.monarchExpired === 'boolean') &&
      (row.returnZone === undefined || ['battlefield','hand','graveyard','exile','library'].includes(row.returnZone)) &&
      Array.isArray(row.cards) && row.cards.length <= MAX_BASE_PT_EFFECTS && row.cards.every(entry =>
        entry && Object.keys(entry).every(key => ['iid','zoneVersion'].includes(key)) && savedCards.has(entry.iid) && exileIdentity(entry.zoneVersion))), 'invalid exile durations.');
    const linkedExiles = snapshot.linkedExiles ?? [];
    assert(Array.isArray(linkedExiles) && linkedExiles.length <= MAX_BASE_PT_EFFECTS && linkedExiles.every(row =>
      row && Object.keys(row).every(key => ['sourceIid','sourceZoneVersion','link','lifetime','cards','hideaway'].includes(key)) &&
      savedCards.has(row.sourceIid) && exileIdentity(row.sourceZoneVersion) &&
      typeof row.link === 'string' && row.link.length > 0 && row.link.length <= 256 && validLinkLifetime(row.lifetime) &&
      (row.hideaway === undefined || typeof row.hideaway === 'boolean') && Array.isArray(row.cards) && row.cards.length <= MAX_BASE_PT_EFFECTS &&
      row.cards.every(entry => entry && Object.keys(entry).every(key => ['iid','zoneVersion'].includes(key)) &&
        savedCards.get(entry.iid)?.zone === 'exile' && (savedCards.get(entry.iid)?.zoneVersion ?? 0) === entry.zoneVersion && exileIdentity(entry.zoneVersion))),
      'invalid linked exiles.');
    assert(snapshot.players.every(player => [player.pool ?? {},player.coloredOnlyPool ?? {},player.persistMana ?? {}].every(validManaAmounts)), 'invalid saved mana.');
    assert(Array.isArray(attackRestrictions) && attackRestrictions.length <= MAX_BASE_PT_EFFECTS &&
      attackRestrictions.every(effect => validAttackRestriction(effect, seat)), 'invalid attack restrictions.');
    const grantedKeywords = snapshot.grantedKeywords ?? [];
    assert(Array.isArray(grantedKeywords) && grantedKeywords.length <= MAX_BASE_PT_EFFECTS &&
      grantedKeywords.every(isPlainGrantedKeywords), 'invalid granted keywords.');
    const objectZoneReplacements=snapshot.objectZoneReplacements??[];
    assert(Array.isArray(objectZoneReplacements)&&objectZoneReplacements.length<=MAX_BASE_PT_EFFECTS&&
      objectZoneReplacements.every(isPlainObjectZoneReplacement),'invalid object zone replacements.');
    // Leave ample exact-integer headroom for future cards/effects. A malformed
    // save must never poison the process-wide clock near MAX_SAFE_INTEGER.
    assert(Array.isArray(snapshot.cards) && snapshot.cards.every(card => card.timestamp === undefined ||
      Number.isSafeInteger(card.timestamp) && card.timestamp >= 0 && card.timestamp <= MTG.MAX_RESTORED_TIMESTAMP),
      'invalid card timestamps.');

    for(const player of snapshot.players){
      assert(player.noMaxHandTimestampV74===undefined||Number.isSafeInteger(player.noMaxHandTimestampV74)&&player.noMaxHandTimestampV74>=0&&player.noMaxHandTimestampV74<=MTG.MAX_RESTORED_TIMESTAMP,'invalid hand-size timestamp.');
      assert(player.maximumHandSizeEffectsV74===undefined||Array.isArray(player.maximumHandSizeEffectsV74)&&player.maximumHandSizeEffectsV74.every(e=>e&&Number.isSafeInteger(e.n)&&e.n<=0&&Number.isSafeInteger(e.timestamp)&&e.timestamp>=0&&e.timestamp<=MTG.MAX_RESTORED_TIMESTAMP),'invalid hand-size effects.');
    }

    assert(snapshot.c1719TurnDirection===undefined||[1,-1].includes(snapshot.c1719TurnDirection),'invalid turn direction.');
    for(const p of snapshot.players)for(const key of ['c1719PreviousTurnAttacks','c1719CurrentTurnAttacks'])assert(p[key]===undefined||Array.isArray(p[key])&&p[key].every(i=>Number.isInteger(i)&&i>=0&&i<snapshot.players.length),'invalid attack history.');
    game.c1719TurnDirection=snapshot.c1719TurnDirection||1;
    game.c1719Permissions=[];game.c1719GraveGrants=[];
    game.battlefield.length = 0;
    for (const player of game.players) {
      for (const zone of ['library', 'hand', 'graveyard', 'exile', 'command', 'attractionDeckV87', 'junkyardV87', 'outsideGameV87']) player[zone] = [];
      player['outside-game']=player.outsideGameV87;
      player.commanders = [];
      player.emblems = [];
    }
    game.stack.length = 0;
    game.pendingTriggers.length = 0;
    game.untilEffects.length = 0;
    game.delayed.length = 0;
    game.diedThisTurn.length = 0;
    game.oracleDamageHistory = snapshot.damageHistory ? {
      turn: snapshot.damageHistory.turn,
      bySource: new Map(snapshot.damageHistory.bySource.map(([source, targets]) => [source, new Set(targets)])),
    } : undefined;
    game.oracleExileDurations = [];
    game.oracleLinkedExiles = [];
    if (snapshot.diplomacy) game.diplomacy = JSON.parse(JSON.stringify(snapshot.diplomacy));
    for (const goad of snapshot.goads || []) {
      game.untilEffects.push({
        kind: 'goadCard', iid: goad.iid, expires: goad.expires,
        notPlayer: goad.notPlayer === null ? undefined : game.players[goad.notPlayer],
        whoTurn: goad.whoTurn === null ? undefined : game.players[goad.whoTurn],
      });
    }

    const byIid = new Map();
    for (const entry of snapshot.cards) {
      const owner = game.players[entry.owner];
      assert(owner, 'a saved card has no owner seat.');
      const card = new MTG.CardInst(definitionFor(entry), owner);
      card.iid = entry.iid;
      card.ctrl = entry.ctrl === undefined ? owner : (game.players[entry.ctrl] || owner);
      card.zone = entry.zone;
      card.tapped = !!entry.tapped;
      card.sick = !!entry.sick;
      card.damage = Number(entry.damage) || 0;
      card.deathtouched = !!entry.deathtouched;
      card.regenShield = Number(entry.regenShield) || 0;
      card.counters = Object.assign({}, entry.counters);
      card.attachedTo = entry.attachedTo ?? null;
      card.attachments = (entry.attachments || []).slice();
      card.isToken = !!entry.isToken;
      card.attractionBackV87 = !!entry.attractionBackV87;
      card.isCopySpell = !!entry.preparedSpell;
      card.faceDown = !!entry.faceDown;
      card.commander = !!entry.commander;
      card.cmdCasts = Number(entry.cmdCasts) || 0;
      card.timestamp = Number(entry.timestamp) || 0;
      card.zoneVersion = Number(entry.zoneVersion) || 0;
      card.phasedOut = !!entry.phasedOut;
      if (entry.phasedCharacteristics && card.phasedOut) {
        const face = entry.phasedCharacteristics;
        assert(['types', 'subtypes', 'super', 'colors', 'keywords'].every(key => Array.isArray(face[key]) && face[key].length <= 256 &&
          face[key].every(value => typeof value === 'string' && value.length <= 128)) &&
          ['power', 'toughness', 'basePower', 'baseToughness'].every(key => Number.isFinite(face[key])), 'invalid phased characteristics.');
        card.cur = {...face, kw: new Set(face.keywords)};
      }
      if (entry.oracleFace) {
        card.oracleFace = entry.oracleFace;
        // The saved face is the object's current characteristics: a modal
        // land played as its back face or a transformed Incubator token.
        if (card.oracleFaces && card.def.oracleFace !== entry.oracleFace) MTG.OracleV8Faces?.setFace(card, entry.oracleFace);
      }
      if(entry.oraclePrototypeV10){assert(card.def.oraclePrototypeV10&&['battlefield','stack'].includes(card.zone),'invalid prototype state');card.def=MTG.oraclePrototypeDefinitionV10(card.def);card.oraclePrototypeV10=true;}
      card.oracleTransformCount = Number(entry.oracleTransformCount) || 0;
      card.meta = Object.assign({}, entry.meta);
      const damageFrom = entry.meta?._damageFrom;
      delete card.meta._damageFrom;
      if (validDamageSourceRecord(damageFrom)) card.meta._damageFrom = {
        turn: damageFrom.turn, ids: new Set(damageSourceIds(damageFrom, game.oracleDamageHistory, card)),
      };
      delete card.meta.cursedPlayer;
      if (entry.enchantedPlayer !== undefined) card.meta.cursedPlayer = game.players[entry.enchantedPlayer];
      if (entry.exilePlayPlayer !== undefined) card.meta.playableBy = game.players[entry.exilePlayPlayer];
      if (entry.exilePlayForever) card.meta.playableUntil = Infinity;
      if (card.faceDown && card.zone === 'battlefield' && !card.isToken) {
        card.meta.faceDownDef = MTG.DEFS[entry.name];
        card.def = game.faceDownCreatureDef(card.meta.faceDownKind || 'manifest');
      }
      if (entry.isToken && entry.copyOf && MTG.DEFS[entry.copyOf]) card.isCopyOf = card.def;
      if(entry.oracleEntryFormV26){
        assert(MTG.OracleV26Common,'entry forms are not supported by this build.');
        MTG.OracleV26Common.restoreForm(game,card,entry.oracleEntryFormV26);
        if(card.isToken&&card.isCopyOf)card.isCopyOf=card.def;
      }
      if(entry.protectorV92!==undefined){assert(card.zone==='battlefield'&&card.def.types.includes('Battle')&&Number.isSafeInteger(entry.protectorV92)&&!!game.players[entry.protectorV92]&&!snapshot.players[entry.protectorV92].lost&&game.players[entry.protectorV92]!==card.ctrl,'invalid Battle protector');card.protector=game.players[entry.protectorV92];}else if(card.zone==='battlefield'&&card.def.types.includes('Battle'))assert(false,'a saved Battle is missing its protector');
      byIid.set(card.iid, card);
      if (entry.zone === 'battlefield') game.battlefield.push(card);
      else if(entry.auxiliaryZoneV87){assert(['attractionDeckV87','junkyardV87','outsideGameV87'].includes(entry.auxiliaryZoneV87)&&entry.zone===(entry.auxiliaryZoneV87==='outsideGameV87'?'outside-game':'command'),'invalid supplementary deck zone');owner[entry.auxiliaryZoneV87].push(card);}
      else {
        assert(Array.isArray(owner[entry.zone]), `unknown zone ${entry.zone}.`);
        owner[entry.zone].push(card);
      }
    }

    for (const entry of snapshot.cards.filter(entry => entry.preparedSpell)) {
      const card = byIid.get(entry.iid), source = byIid.get(card.meta.preparedBy);
      assert(source?.zone === 'battlefield' && source.meta.prepared && source.meta.preparedCopy === card.iid,
        'a prepared spell has no prepared source.');
      card.meta.playableBy = source.ctrl;
      const version=source.zoneVersion;
      card.meta.playableCondition = (g,p) => source.zone === 'battlefield' && source.zoneVersion===version && !source.phasedOut && source.ctrl===p && source.meta.prepared && source.meta.preparedCopy === card.iid;
    }

    game.oracleExileDurations = exileDurations.map(row => ({
      source: byIid.get(row.sourceIid) || null, sourceIid: row.sourceIid, sourceZoneVersion: row.sourceZoneVersion,
      cards: row.cards.map(entry => ({card: byIid.get(entry.iid), zoneVersion: entry.zoneVersion})),
      ...(row.returnZone === undefined ? {} : {returnZone: row.returnZone}),
      ...(row.monarchPlayer === undefined ? {} : {monarchPlayer: row.monarchPlayer, monarchExpired: row.monarchExpired}),
    }));
    game.oracleLinkedExiles = linkedExiles.map(row => ({
      source: byIid.get(row.sourceIid), sourceIid: row.sourceIid, sourceZoneVersion: row.sourceZoneVersion,
      link: row.link, lifetime: row.lifetime,
      cards: row.cards.map(entry => ({card: byIid.get(entry.iid), zoneVersion: entry.zoneVersion})),
      ...(row.hideaway === undefined ? {} : {hideaway: row.hideaway}),
    }));

    for(const effect of landTypeEffects){const card=byIid.get(effect.iid);if(card?.zone==='battlefield'&&card.zoneVersion===effect.zoneVersion)game.untilEffects.push(captureLandTypes(effect));}
    for(const effect of enchantmentReturns){const card=byIid.get(effect.iid);if(card?.zone==='battlefield'&&card.zoneVersion===effect.zoneVersion)game.untilEffects.push(captureEnchantmentReturn(effect));}

    for (const effect of basePTEffects) {
      const card = byIid.get(effect.iid);
      if (card && card.zone === 'battlefield' && card.zoneVersion === effect.zoneVersion) game.untilEffects.push(captureBasePT(effect));
    }
    for (const effect of attackRestrictions) {
      const restored = {};
      for (const [key, value] of Object.entries(effect)) restored[key] = ['who', 'notPlayer', 'whoTurn'].includes(key) ? game.players[value] : value;
      game.untilEffects.push(restored);
    }
    for (const effect of grantedKeywords) {
      const card = byIid.get(effect.iid);
      if (card?.zone === 'battlefield' && card.zoneVersion === effect.zoneVersion) game.untilEffects.push(captureGrantedKeywords(effect));
    }
    for(const effect of objectZoneReplacements){const card=byIid.get(effect.iid);if(card?.zone==='battlefield'&&card.zoneVersion===effect.zoneVersion)game.untilEffects.push({...effect});}

    const departedIds=new Set();
    for (const [index, saved] of snapshot.players.entries()) {
      const player = game.players[index];
      player.life = saved.life;
      player.startingLife = saved.startingLife;
      player.poison = saved.poison;
      player.counters = {energy: saved.counters?.energy || 0, ...(saved.counters?.experience ? {experience: saved.counters.experience} : {}), ...(saved.counters?.rad ? {rad: saved.counters.rad} : {}), ...(saved.counters?.ticket ? {ticket:saved.counters.ticket} : {})};
      player.lost = saved.lost;
      player.landsPlayed = saved.landsPlayed;
      player.maxLands = saved.maxLands;
      player.commanderDamage = Object.assign({}, saved.commanderDamage);
      assert(!saved.v91CounterOrder || Array.isArray(saved.v91CounterOrder) && saved.v91CounterOrder.length <= 500 && saved.v91CounterOrder.every(iid => Number.isSafeInteger(iid)), 'invalid counter replacement order');
      assert(saved.v91CounterOrderKey === undefined || typeof saved.v91CounterOrderKey === 'string' && saved.v91CounterOrderKey.length <= 10000, 'invalid counter replacement cohort');
      player.v91CounterOrder = (saved.v91CounterOrder || []).slice();
      player.v91CounterOrderKey = saved.v91CounterOrderKey || '';
      player.auxiliaryV87=saved.auxiliaryV87||{};player.oracleDraftV87=structuredClone(saved.oracleDraftV87||saved.auxiliaryV87?.draft||{});player.stickerSheetsV87=(saved.auxiliaryV87?.stickers||[]).slice();player.availableStickerSheetsV87=(saved.availableStickerSheetsV87||[]).slice();player.companionV87=byIid.get(saved.companionIidV87)||null;player.v90CompanionTaken=!!saved.v90CompanionTaken;player.v91CompanionTaken=!!saved.v91CompanionTaken;
      MTG.OracleV87?.restoreDraftReferences?.(game,player);
      const departed=new Map();
      if (saved.departedCommanders !== undefined) {
        assert(saved.lost && Array.isArray(saved.departedCommanders) && saved.departedCommanders.length<=2,
          'invalid departed commanders.');
        for (const entry of saved.departedCommanders) {
          assert(entry && typeof entry.name==='string' && Object.hasOwn(MTG.DEFS,entry.name) &&
            Number.isSafeInteger(entry.iid) && entry.iid>0 && !byIid.has(entry.iid) && !departedIds.has(entry.iid) &&
            saved.commanders?.includes(entry.iid) && Number.isSafeInteger(entry.casts) && entry.casts>=0 &&
            typeof entry.hidden==='boolean' && (entry.face===undefined || ['front','back'].includes(entry.face)),
            'invalid departed commander.');
          const card=new MTG.CardInst(MTG.DEFS[entry.name],player);
          if (entry.face && card.oracleFaces && card.def.oracleFace!==entry.face) MTG.OracleV8Faces.setFace(card,entry.face);
          Object.assign(card,{iid:entry.iid,zone:'ceased',commander:true,cmdCasts:entry.casts,faceDown:entry.hidden});
          departed.set(card.iid,card);
          departedIds.add(card.iid);
        }
      }
      player.commanders = (saved.commanders || []).map(iid => byIid.get(iid) || departed.get(iid)).filter(Boolean);
      player.chosenCommanders = saved.chosenCommanders ? saved.chosenCommanders.slice() : null;
      player.colorIdentity = (saved.colorIdentity || []).slice();
      if(saved.wlmClaraColor)player.wlmClaraColor=saved.wlmClaraColor;
      player.cityBlessing = saved.cityBlessing;
      player.enduringStory = !!saved.enduringStory;
      player.maximumHandSizeReductionV64 = Number.isSafeInteger(saved.maximumHandSizeReductionV64)&&saved.maximumHandSizeReductionV64>=0?saved.maximumHandSizeReductionV64:0;
      // Earlier snapshots did not retain whole-game casting history. Keep
      // that unknown state distinct from a verified zero first-spell count.
      player.spellsCastThisGameV64 = Number.isSafeInteger(saved.spellsCastThisGameV64)&&saved.spellsCastThisGameV64>=0?saved.spellsCastThisGameV64:null;
      player.lcGollumDamaged=!!saved.lcGollumDamaged;
      player.afcDungeon=saved.afcDungeon||null; player.afcDungeonSerial=saved.afcDungeonSerial||0; player.afcCompletedDungeons=saved.afcCompletedDungeons||0;
      player.yidaroCyclesV79=saved.yidaroCyclesV79??0;
      player.completedTombV79=saved.completedTombV79??false;
      player.skipUntapOnce = saved.skipUntapOnce;
      player.turnsStarted = saved.turnsStarted;
      player.cantCastUntilTurnStart = saved.cantCastUntilTurnStart;
      player.lastTurnSpellsCast = saved.lastTurnSpellsCast;
      player.noMaxHandForever = saved.noMaxHandForever;
      player.noMaxHandTimestampV74 = saved.noMaxHandTimestampV74||0;
      player.maximumHandSizeEffectsV74 = (saved.maximumHandSizeEffectsV74||[]).map(e=>({n:e.n,timestamp:e.timestamp}));
      player.bdfApproaches = Number(saved.bdfApproaches)||0;
      player.pool = Object.assign({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }, saved.pool);
      player.coloredOnlyPool = Object.assign({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }, saved.coloredOnlyPool);
      player.persistMana = Object.assign({}, saved.persistMana);
      player.poolMeta = [];
      player.turnState = Object.assign(player.freshTurnState(), saved.turnState || {});
      player.c1719PreviousTurnAttacks=(saved.c1719PreviousTurnAttacks||[]).slice();
      player.c1719CurrentTurnAttacks=(saved.c1719CurrentTurnAttacks||[]).slice();
    }

    game.turnNo = snapshot.turnNo;
    game.phase = snapshot.phase;
    game.step = snapshot.step;
    game.turnPlayer = game.players[snapshot.turnPlayer] || game.players[0];
    game.bomDayNight=snapshot.bomDayNight||null;game.bomPreviousActive=snapshot.bomPreviousActive??null;game.bomMonarchAtTurnStart=snapshot.bomMonarchAtTurnStart??null;
    game.monarch = snapshot.monarch === null ? null : game.players[snapshot.monarch] || null;
    if (snapshot.initiative !== undefined) {
      game.initiative = snapshot.initiative === null ? null : game.players[snapshot.initiative] || null;
    }
    game.maxTurns = snapshot.maxTurns;
    game.houseRules = Object.assign({}, snapshot.houseRules);
    // New cards must never reuse an identity that is already on the table.
    const highest = snapshot.cards.reduce((max, entry) => Math.max(max, Number(entry.iid) || 0), 0);
    game._nextCardIid = Math.max(Number(snapshot.nextCardIid) || 0, highest + 1, ...Array.from(departedIds,id=>id+1));
    // Later layer-setting effects must sort after the saved permanents and
    // effects even when this process started with a fresh timestamp clock.
    const highestTimestamp = game.battlefield.concat(game.untilEffects,game.players.flatMap(p=>[...p.emblems,{timestamp:p.noMaxHandTimestampV74},...(p.maximumHandSizeEffectsV74||[])])).reduce((max, entry) =>
      Math.max(max, ...[entry.timestamp, entry.oracleLayerTimestamp].filter(Number.isSafeInteger)), 0);
    MTG.reserveTimestamp(highestTimestamp);
    // New checkpoints resume the exact stream. Older snapshots retain their
    // established deterministic fallback because they have no stream state.
    const seed = Number(game.opts && game.opts.seed) || 1;
    game.rnd = MTG.mulberry32(snapshot.randomState ?? ((seed ^ (snapshot.turnNo + 1) * 2654435761) >>> 0));
    game.recalc();
    game.diplomacyRefresh?.();
    return game;
  };

  // Continue a restored game without dealing new opening hands.
  MTG.resumeGame = async function (game) {
    assert(game && typeof game.runGame === 'function', 'this game cannot be resumed.');
    game.lg(`▶ Resumed from a saved position — turn ${game.turnNo + 1}, ${game.turnPlayer ? game.turnPlayer.name : ''}.`, 'turn');
    return game.runGame();
  };

  // A compact fingerprint used by tests and by the resume path to prove the
  // restored table is the same table.
  MTG.gameStateFingerprint = function (game) {
    return JSON.stringify({
      turn: game.turnNo, phase: game.phase, step: game.step,
      active: game.turnPlayer ? game.turnPlayer.idx : null,
      monarch: game.monarch ? game.monarch.idx : null,
      players: game.players.map(player => ({
        idx: player.idx, life: player.life, poison: player.poison || 0, energy: player.counters?.energy || 0, experience: player.counters?.experience || 0, rad: player.counters?.rad || 0, lost: !!player.lost, enduringStory: !!player.enduringStory, maximumHandSizeReductionV64: player.maximumHandSizeReductionV64||0, spellsCastThisGameV64: player.spellsCastThisGameV64??null,
        commanderDamage: Object.entries(player.commanderDamage || {}).sort(),
        cantCastUntilTurnStart: player.cantCastUntilTurnStart ?? null,
        yidaroCyclesV79: player.yidaroCyclesV79||0, completedTombV79: !!player.completedTombV79,
        ticketsV87: player.counters?.ticket || 0, stickerSheetsV87: player.availableStickerSheetsV87 || [], companionV87: player.companionV87?.iid ?? null,
        auxiliaryZonesV87: ['attractionDeckV87','junkyardV87','outsideGameV87'].map(zone=>(player[zone]||[]).map(card=>`${card.name}#${card.iid}`).join(',')),
        counterOrderV91: player.v91CounterOrder || [], counterOrderKeyV91: player.v91CounterOrderKey || '',
        zones: ['library', 'hand', 'graveyard', 'exile', 'command'].map(zone =>
          player[zone].map(card => `${card.name}#${card.iid}`).sort().join(',')),
      })),
      battlefield: game.battlefield.map(card => [card.name, card.iid, card.ctrl && card.ctrl.idx,
        card.tapped, card.damage, card.power, card.toughness, card.faceDown, card.phasedOut,
        // A counter kind sitting at zero is not a counter (CR 122.1c), so it is
        // not part of the state a save has to reproduce.
        Object.entries(card.counters || {}).filter(([, value]) => value).sort(),
        card.attachedTo ?? null,card.is('Battle')?card.protector?.idx??null:null,
        ...(!card.faceDown && playerAuraSpec(card.def) ? ['enchantedPlayer', card.meta?.cursedPlayer?.idx ?? null] : [])].join('|')).sort(),
      goads: game.untilEffects.filter(isPlainGoad).map(effect =>
        [effect.iid, effect.expires, effect.notPlayer ? effect.notPlayer.idx : '', effect.whoTurn ? effect.whoTurn.idx : ''].join('|')).sort(),
      basePTEffects: currentBasePTEffects(game).map(captureBasePT),
      landTypeEffects: currentLandTypeEffects(game).map(captureLandTypes),
      agreements: (game.diplomacy && game.diplomacy.contracts || []).map(contract =>
        [contract.id, contract.status, contract.clauses.map(clause => `${clause.type}:${clause.state}`).join(',')].join('|')).sort(),
      enchantmentReturns: currentEnchantmentReturns(game).map(captureEnchantmentReturn),
      attackRestrictions: currentAttackRestrictions(game).map(captureAttackRestriction).map(effect => JSON.stringify(effect)).sort(),
      grantedKeywords: currentGrantedKeywords(game).map(captureGrantedKeywords),
      objectZoneReplacements: currentObjectZoneReplacements(game).map(effect=>({...effect})),
    });
  };
})();
