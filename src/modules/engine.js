// ===== engine.js =====
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  const COLORS = ['W', 'U', 'B', 'R', 'G'];

  // Audio consumes completed public facts, never mutable card definitions or
  // private identities. The same narrow boundary is applied again in Live.
  const audioKeywords = new Set(['flying', 'vigilance', 'haste', 'menace', 'reach',
    'first-strike', 'double-strike', 'trample', 'lifelink', 'deathtouch', 'infect', 'wither', 'proliferate']);
  const audioNumbers = ['actualDamageToPlayer', 'removedCount', 'counteredSpellManaValue',
    'power', 'toughness', 'lifeBefore', 'lifeAfter', 'lifeGained', 'creatureTokensCreated'];
  U.sanitizeAudioFacts = value => {
    if (!value || typeof value !== 'object') return undefined;
    const result = {};
    if (Array.isArray(value.keywords)) {
      const keywords = [...new Set(value.keywords.filter(keyword => audioKeywords.has(keyword)))];
      if (keywords.length) result.keywords = Object.freeze(keywords);
    }
    for (const key of audioNumbers) if (typeof value[key] === 'number' && Number.isFinite(value[key])) result[key] = value[key];
    return Object.keys(result).length ? Object.freeze(result) : undefined;
  };
  // The beats of a staged board wipe, in real milliseconds at this game speed
  // (Game.stageBoardWipe waits for them; board-wipe.js and game-audio.js play
  // them). The build-up marks the cards, the impact lands, `lead` later the
  // first card goes and the others follow `stagger` apart, each taking
  // `death` to leave; `settle` is for reading the result. A slow game is not
  // four times as long and a fast one still reads.
  U.boardWipeTiming = (count, speed = 1) => {
    const pace = Math.max(.8, Math.min(2.2, Number(speed) || 1)), cards = Math.max(1, Math.floor(count) || 1);
    const span = Math.min(1050, 105 * (cards - 1)) * pace;
    const build = Math.round(600 * pace), lead = Math.round(140 * pace), death = Math.round(340 * pace);
    return {build, lead, stagger: cards > 1 ? Math.round(span / (cards - 1) * 100) / 100 : 0, death,
      cascade: Math.round(lead + span + death), settle: Math.round(700 * pace)};
  };
  const publicAudioSource = card => !!card && !card.faceDown && !['hand', 'library'].includes(card.zone);
  const audioDeathtouch = new WeakSet();
  const damageAudioSource = (src, opts) => opts._damageBatch?.audioSources?.get(src) ?? publicAudioSource(src);

  // Explanations retain only public event-time facts. These plain values can
  // cross an AI snapshot or replay report without sharing live game objects.
  const triggerOriginCard = card => card && ({
    iid: card.iid ?? null, zoneVersion: card.zoneVersion ?? null,
    name: card.zone === 'hand' ? 'Card in hand' : card.zone === 'library' ? 'Card in library'
      : card.faceDown || card.meta?.faceDownDef || card.sourceMeta?.faceDownDef
      ? (card.zone === 'battlefield' && (card.is?.('Creature') || card.types?.includes('Creature')) ? 'Face-down creature' : 'Face-down card')
      : card.name || 'Card',
  });

  // Most keywords need only membership. Each instance of myriad creates
  // a separate trigger, so retain its multiplicity through ordinary keyword
  // grants while preserving the Set API used by characteristic layers.
  class KeywordSet extends Set {
    add(keyword) {
      if (keyword === 'myriad') this.myriadInstances = (this.myriadInstances || 0) + 1;
      return super.add(keyword);
    }
    delete(keyword) {
      if (keyword === 'myriad') this.myriadInstances = 0;
      return super.delete(keyword);
    }
    clear() {
      this.myriadInstances = 0;
      super.clear();
    }
  }

  // CR 603.2h tracks the source controller who performed the optional action.
  // Older saves lack that controller, so retain their used-turn restriction.
  MTG.triggerActionUsed = (record, turn, player, version) => {
    if (typeof record === 'number') return record === turn;
    if (typeof record === 'string') return record === version + ':' + turn;
    if (!record || record.turn !== turn || version !== undefined && record.version !== version) return false;
    return !Array.isArray(record.players) || record.players.includes(player.idx);
  };
  MTG.recordTriggerAction = (record, turn, player, version) => {
    const same = record && typeof record === 'object' && record.turn === turn &&
      (version === undefined || record.version === version);
    return {turn, ...(version === undefined ? {} : {version}),
      players: [...new Set([...(same && Array.isArray(record.players) ? record.players : []), player.idx])]};
  };

  // Native graveyard permissions can overlap. Follow the wrappers actually
  // installed on the definition, not the order of independent scratch fields.
  MTG.nativeGraveyardBaseDefinition = definition => {
    while (definition?._nativeGraveyardGrant) definition = definition._nativeGraveyardGrant.baseDef;
    return definition;
  };
  MTG.removeNativeGraveyardGrant = (card, kind, sourceIid) => {
    const strip = definition => {
      const grant = definition?._nativeGraveyardGrant;
      if (!grant) return definition;
      const baseDef = strip(grant.baseDef);
      if (grant.kind === kind && grant.sourceIid === sourceIid) return baseDef;
      return baseDef === grant.baseDef ? definition : {...definition,
        _nativeGraveyardGrant: {...grant, baseDef}};
    };
    card.def = strip(card.def);
  };

  let IID = 1;
  const continuousOwners = new WeakMap();
  // Resolving continuous effects receive their timestamp when created, even
  // if several instructions run before the next characteristic recalculation.
  class ContinuousEffects extends Array {
    static get [Symbol.species](){return Array;}
    push(...effects){for(const effect of effects)if(effect&&effect.oracleLayerTimestamp===undefined&&!(['oracleAnimation','oracleBasePT','oracleCharacteristics','oracleAbilityLoss','oracleLandTypes'].includes(effect.kind)&&effect.timestamp!==undefined))effect.oracleLayerTimestamp=continuousOwners.get(this).nextOracleTimestamp();return super.push(...effects);}
  }
  // Reinstall storage when making an AI snapshot: copying this accessor would
  // retain its original closure, while dropping it loses all active layers.
  MTG.initializeContinuousEffects = (game, initial = []) => {
    let effects;
    const set = value => {effects=value;Object.setPrototypeOf(effects,ContinuousEffects.prototype);continuousOwners.set(effects,game);};
    set(initial);
    Object.defineProperty(game,'untilEffects',{enumerable:true,configurable:true,get:()=>effects,set});
  };
  MTG.currentOracleTimestamp = () => IID;
  MTG.MAX_RESTORED_TIMESTAMP = 2 ** 48;
  // Save restoration must preserve the ordering of future continuous effects.
  MTG.reserveTimestamp = value => {
    if (Number.isSafeInteger(value) && value >= 0 && value <= MTG.MAX_RESTORED_TIMESTAMP) IID = Math.max(IID, value + 1);
  };

  // ============================================================
  // Card instance
  // ============================================================
  class CardInst {
    constructor(def, owner) {
      // Simulirani snapshot koristi negativne lokalne ID-jeve za novonastale
      // tokene/kopije. Tako AI analiza ne pomjera live IID allocator.
      this.iid = owner && owner.game && owner.game._simulation
        ? owner.game._nextSimulationIid--
        : owner && owner.game
          ? owner.game._nextCardIid++
          : IID++;
      this.def = def;               // merged def+script (immutable)
      this.oracleFaces = def.oracleFaces || null;
      this.oracleFace = this.oracleFaces ? def.oracleFace || 'front' : null;
      this.oracleTransformCount = 0;
      this.owner = owner;           // player
      this.ctrl = owner;            // controller
      this.zone = 'library';
      this.tapped = false;
      this.sick = true;             // summoning sickness
      this.damage = 0;
      this.deathtouched = false;
      this.regenShield = 0;
      this.counters = {};           // {'+1/+1':n,'-1/-1':n,'loyalty':n,...}
      this.attachedTo = null;       // iid
      this.attachments = [];        // iids
      this.isToken = false;
      this._isCopyOf = null;
      this.copyEpoch = 0;
      this.faceDown = false;
      this.meta = {};               // script scratch space (persists while on battlefield)
      this.timestamp = 0;
      // Incremented by every central zone transition. Effects that refer to a
      // particular zone object (such as ninjutsu's revealed hand card) can
      // distinguish it from the new object represented by the same card later.
      this.zoneVersion = 0;
      this.attacking = null;        // player or planeswalker iid during combat
      this.blocking = null;         // attacker iid; true if blocking no attacker; null if not blocking
      this.blockedBy = [];
      this.cur = null;              // derived characteristics (recalc)
      this.commander = false;
      this.cmdCasts = 0;            // koliko puta je OVAJ komander bačen iz CZ (tax je po komanderu)
      this.castMeta = null;         // how it was cast (for blitz etc.)
      this.phasedOut = false;       // ostaje fizički na battlefieldu, ali ne postoji u igri
    }
    get isCopyOf(){return this._isCopyOf;}
    set isCopyOf(value){if(value?.c1719TextBase){if(this.def===value)this.def=value.c1719TextBase;value=value.c1719TextBase;}if(value?.c1719Unflipped){if(this.def===value)this.def=value.c1719Unflipped;value=value.c1719Unflipped;}this._isCopyOf=value;this.copyEpoch=(this.copyEpoch||0)+1;}
    is(type) {
      if(this.zone==='stack'&&this.castMeta?.alt?.bestow)return type==='Enchantment';
      if(this.zone==='stack'&&this.castMeta?.alt?.adventure&&this.def.adventure){
        return String(this.def.adventure.types||'').split(/[\s,]+/).includes(type);
      }
      if(this.zone==='stack'&&this.def.oracleSplit&&this.castMeta){
        const alt=this.castMeta.alt||{};
        return this.def.oracleSplit.faces.some(face=>(alt.splitFuse||face.key===alt.splitHalf)&&face.types.includes(type));
      }
      // `cur` describes only the current battlefield object. Reusing it after
      // a zone change leaks temporary type changes (Crew, animation, copy,
      // Lignify) into the graveyard, hand, exile, and normal spell faces.
      return this.zone === 'battlefield' && this.cur
        ? this.cur.types.includes(type)
        : this.def.types.includes(type);
    }
    hasSub(s) {
      if(this.zone==='stack'&&this.castMeta?.alt?.bestow)return s==='Aura';
      if(this.zone==='stack'&&this.castMeta?.alt?.adventure&&this.def.adventure)return s===(this.castMeta.alt.omen?'Omen':'Adventure');
      // Derived characteristics belong to the battlefield object. Once the
      // card changes zones, printed characteristics (including characteristic-
      // defining abilities such as Changeling) apply again even if `cur` still
      // contains last-known battlefield information until the next recalc.
      const battlefieldDerived = this.zone === 'battlefield' && this.cur;
      const subs = battlefieldDerived ? this.cur.subtypes : this.def.subtypes;
      if (subs.includes(s)) return true;
      // changeling / Maskwood Nexus: "svaki tip stvorenja" vrijedi SAMO za prave
      // tipove stvorenja. Ranije je vraćalo true i za 'Aura'/'Equipment', pa je
      // SBA slao cijelu tvoju tablu u groblje čim Maskwood Nexus uđe.
      // Printed Changeling is a CDA and applies in every zone. Battlefield-only
      // grants (Maskwood Nexus and similar effects) still require a creature.
      const allCreatureTypes = battlefieldDerived
        ? (this.cur.types.includes('Creature') || this.cur.types.includes('Kindred')) && (
          (this.def.changeling && !this.cur.abilitiesDisabled && !this.cur.suppressPrintedChangeling) ||
          this.cur.allCreatureTypesFromOtherEffects ||
          (!this.def.changeling && this.cur.allCreatureTypes)
        )
        : !!this.def.changeling;
      if (allCreatureTypes &&
        MTG.CREATURE_SUBTYPES && MTG.CREATURE_SUBTYPES.has(s)) return true;
      return false;
    }
    kw(k) {
      return this.zone === 'battlefield' && this.cur
        ? this.cur.kw.has(k)
        : (MTG.C1920?.intrinsicKeywords(this.def) || this.def.kws || []).includes(k);
    }
    get name() { return this.zone==='battlefield'&&this.cur?.name || this.def.name; }
    get power() {
      if(this.zone!=='battlefield'&&this.def.oracleCharacteristicPT)return this.def.cdaPower?this.def.cdaPower(this.owner.game,this):Number(this.def.power)||0;
      return this.zone === 'battlefield' ? (this.cur ? this.cur.power : 0) : (Number(this.def.power) || 0);
    }
    get toughness() {
      if(this.zone!=='battlefield'&&this.def.oracleCharacteristicPT)return this.def.cdaToughness?this.def.cdaToughness(this.owner.game,this):Number(this.def.toughness)||0;
      return this.zone === 'battlefield' ? (this.cur ? this.cur.toughness : 0) : (Number(this.def.toughness) || 0);
    }
    get mv() {
      // Tokens normally have no mana cost, but a specified cost (for example
      // Gingerbrute tokens) is a characteristic and contributes to mana value.
      // CR 202.3e: X has the chosen value only while the spell is on the
      // stack. Everywhere else (including after an X permanent resolves), X
      // is 0. Keeping the old cast value on battlefield made effects such as
      // Mycosynth Gardens overcharge for Hangarback Walker and made graveyard
      // mana-value checks see a value the card no longer has.
      const x = this.zone === 'stack' && this.castMeta ? (this.castMeta.x || 0) : 0;
      if(this.zone==='stack'&&this.castMeta?.alt?.adventure&&this.def.adventure)return U.mv(this.def.adventure.cost||this.def.adventure.altCostStr||'',x);
      if (this.zone === 'stack' && this.castMeta && this.def.oracleSplit) {
        const alt = this.castMeta.alt || {};
        const cost = this.def.oracleSplit.faces.filter(face => alt.splitFuse || face.key === alt.splitHalf).map(face => face.cost).join('');
        return U.mv(cost, x);
      }
      return U.mv(this.def.cost || '', x);
    }
    get colors() {
      if (this.zone === 'battlefield' && this.cur && this.cur.colors) return this.cur.colors;
      if(this.zone==='stack'){const effect=this.owner.game?.untilEffects?.filter(e=>e.kind==='oracleAnimation'&&e.stackColorV18&&e.iid===this.iid&&e.zoneVersion===this.zoneVersion).at(-1);if(effect)return effect.colors;}
      const chosen=MTG.WLM?.commanderColor(this);if(chosen)return chosen;
      if (this.zone === 'stack' && this.castMeta && Array.isArray(this.castMeta.spellColors)) {
        return this.castMeta.spellColors;
      }
      if (this.def.colorsOverride) return this.def.colorsOverride;
      return U.colorsOfCost(this.def.cost || '');
    }
    plus1() { return this.counters['+1/+1'] || 0; }
  }
  MTG.CardInst = CardInst;
  // Safety valve for token explosions: Gaea's Cradle + "create X tokens where
  // X is the number of Squirrels you control" doubles the board on every
  // activation and froze a catalog fuzz game at ~1500 Squirrels. A seat keeps
  // at most this many tokens; creation beyond it is skipped and logged once
  // per turn (a table rule, not a Comprehensive Rules effect).
  MTG.TOKEN_LIMIT_PER_PLAYER = 250;
  // Isti razlog kao limit tokena: samo protiv beskonačne petlje, dovoljno
  // visoko da ga stvarna partija sa punom tablom nikad ne dotakne.
  MTG.TRIGGER_LIMIT_PER_TURN = 20000;

  // ============================================================
  // Player
  // ============================================================
  // Oblik odgovora po tipu pitanja. Nepoznati tipovi ostaju netaknuti, a
  // eksplicitni "cancel" iz UI-ja se nikad ne pretvara u prazan izbor.
  let triggerBatchId = 0;
  const LIST_ANSWERS = new Set(['chooseCards', 'chooseTargets', 'chooseMulti', 'bottomCards',
    'orderTriggers', 'attackers', 'blockers']);
  MTG.normalizeDecision = function (question, answer, game, player) {
    const type = question && question.type;
    if (!type) return answer;
    if (LIST_ANSWERS.has(type)) {
      if (Array.isArray(answer)) return answer;
      // { kind: 'cancel' } i slični namjerni odgovori ostaju netaknuti
      if (answer && typeof answer === 'object' && answer.kind) return answer;
      MTG.noteDecisionFallback(game, player, question, 'expected a list');
      return type === 'orderTriggers' ? (question.triggers || []) : [];
    }
    if (type === 'scry') {
      if (answer && Array.isArray(answer.top) && Array.isArray(answer.bottom)) return answer;
      MTG.noteDecisionFallback(game, player, question, 'expected { top, bottom }');
      return { top: (question.cards || []).slice(), bottom: [] };
    }
    if (type === 'chooseX') {
      if (Number.isFinite(answer)) return answer;
      MTG.noteDecisionFallback(game, player, question, 'expected a number');
      return Math.max(0, Number(question.min) || 0);
    }
    return answer;
  };
  MTG.noteDecisionFallback = function (game, player, question, reason) {
    if (!game || game._simulation) return;
    game._decisionFallbacks = (game._decisionFallbacks || 0) + 1;
    const label = question.src && question.src.name || question.card && question.card.name || question.type;
    const key = `${player && player.idx}|${question.type}|${label}`;
    game._decisionFallbackKeys = game._decisionFallbackKeys || new Set();
    if (game._decisionFallbackKeys.has(key)) return;
    game._decisionFallbackKeys.add(key);
    if (typeof game.lg === 'function') {
      game.lg(`⚠️ ${player && player.name || 'A player'} gave no usable answer for ${label} (${reason}); the game continued with a safe default.`, 'warn');
    }
  };

  class Player {
    constructor(name, idx, startingLife = 40) {
      this.name = name; this.idx = idx;
      this.life = startingLife;
      this.startingLife = startingLife;
      this.library = []; this.hand = []; this.graveyard = []; this.exile = []; this.command = [];
      this.pool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
      this.coloredOnlyPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
      this.poolMeta = [];           // restricted/persistent mana entries {color,n,restrict,persist}
      this.landsPlayed = 0;
      this.maxLands = 1;
      this.commanders = [];         // CardInst[] — 1 ili 2 (partneri), bez obzira na zonu
      this.chosenCommanders = null; // string[] — izbor igrača prije buildDeck
      this.commanderDamage = {};    // by commander iid
      this.poison = 0;
      this.counters = {}; // Public player counters, including energy.
      this.lost = false;
      this._controller = null;      // decision maker (see the controller accessor)
      this.isAI = false;
      this.deck = null;
      this.colorIdentity = [];
      this.turnState = this.freshTurnState();
      this.lastTurnSpellsCast = 0;
      this.cityBlessing = false;
      this.enduringStory = false;
      this.maximumHandSizeReductionV64 = 0;
      this.spellsCastThisGameV64 = 0;
      this.emblems = [];
      this.skipUntapOnce = false;
      this.turnsStarted = 0;
    }
    // Jedan izbor koji se vrati u pogrešnom obliku (null umjesto niza) rušio je
    // cijelu partiju iz card skripte — `pick[0]` na null baca i igrač dobije
    // fatal overlay usred poteza. Odgovor se zato normalizuje na jednom mjestu,
    // za svaki kontroler (čovjek, bot, remote), umjesto u 156 poziva.
    get controller() {
      const raw = this._controller;
      if (!raw) return raw;
      if (this._controllerWrapped && this._controllerWrapped.raw === raw) return this._controllerWrapped.wrapper;
      const player = this;
      const wrapper = Object.create(raw);
      wrapper.decide = async (game, question) => {
        let observe, token;
        try {
          observe = game.uiHooks?.decisionWait;
          if (observe) {
            const actor = game.c1516DecisionActor?.(player, question);
            token = observe('begin', game, actor && !actor.lost ? actor : player, question);
          }
        } catch { /* Presentation cannot interrupt a decision. */ }
        try {
          const answer = MTG.normalizeDecision(question, await (game.c1516Decide ? game.c1516Decide(player,question,raw) : raw.decide(game, question)), game, player);
          MTG.ResolutionRecap?.choice(game, player, question, answer);
          return answer;
        } finally {
          try { observe?.('end', game, token); } catch { /* Preserve the answer or original controller error. */ }
        }
      };
      this._controllerWrapped = { raw, wrapper };
      return wrapper;
    }
    set controller(value) {
      this._controller = value;
      this._controllerWrapped = null;
    }

    freshTurnState() {
      return {
        spellsCast: 0, nonCreatureSpells: 0, spellsCastList: [], lifeGained: 0, lifeLost: 0, lifeLossEvents: 0,
        manaSpentOnSpells: 0, expendFired: {}, landsEntered: 0, tokensCreated: 0,
        cardsFromHandLibraryToGraveyard: 0, descended: 0,
        nonlandPermanentsEntered: 0, permanentEntries: [],
        permanentsLeftBattlefield: 0,
        creaturesDiedUnder: 0, drewThisTurn: 0, firstSpellDone: false, secondSpellDone: false,
        gainedLifeFirst: false, attackedMe: [], artifactAbilitiesActivated: 0, targetedAbilitiesActivated: 0, combatDamageHits: [],
        gravePermanentTypesUsed: [],
        // Entry history is rules state, not a battlefield snapshot. Galadriel
        // must still remember an Elf that entered earlier this turn even if it
        // died, was bounced, or entered before Galadriel herself.
        elfEntries: [],
      };
    }
    opponents(g) { return g.players.filter(p => p !== this && !p.lost); }
    hasCmdInPlayOrCmd() { return this.game?.format !== 'standard'; }
    // UKUPNO castova komandera (za Commander's Insignia i sl.)
    get commanderCasts() {
      let n = 0;
      for (const c of this.commanders) n += (c.cmdCasts || 0);
      return n;
    }
    // legacy setter (testovi/skripte): upiši sve na prvog komandera
    set commanderCasts(v) {
      for (let i = 0; i < this.commanders.length; i++) this.commanders[i].cmdCasts = i === 0 ? v : 0;
    }
  }
  MTG.Player = Player;

  // ============================================================
  // Game
  // ============================================================
  class Game {
    constructor(opts) {
      this.opts = opts;
      this.format = opts.format === 'standard' ? 'standard' : 'commander';
      this.startingPlayerIndex = opts.startingPlayerIndex === 1 ? 1 : 0;
      // Card IDs identify objects only inside one game. A process-global
      // allocator made otherwise identical seeded games depend on every game
      // that happened to run before them, because deterministic AI tie-breaks
      // include iid. Keep the fallback global allocator only for ownerless
      // standalone test/card instances.
      this._nextCardIid = 1;
      this.rnd = U.mulberry32(opts.seed ?? 42);
      this.players = [];
      this.battlefield = [];
      this.stack = [];
      this.pendingTriggers = [];
      this.delayed = [];            // delayed triggers
      MTG.initializeContinuousEffects(this);
      this.turn = 0;
      this.turnPlayer = null;
      this.phase = 'setup';
      this.step = '';
      this.log = [];
      this.onEvent = opts.onEvent || (() => {});
      this.gameOver = false;
      this.winner = null;
      // Keep the pre-crown state `undefined` for compatibility with existing
      // rules scripts; `setMonarch` owns every later transition.
      this.monarch = undefined;
      this.monarchSince = null;
      this.combat = null;
      this.turnNo = 0;
      this.extraTurnDepth = 0;
      // Additional phases are queued in the exact order in which they must be
      // played.  `_extraCombats` remains as a small public counter for card/UI
      // diagnostics, while this queue preserves compound instructions such as
      // "an additional combat phase followed by an additional main phase."
      this._additionalPhases = [];
      this._extraCombats = 0;
      this.dieRolls = 0;
      this.uiHooks = opts.uiHooks || {};
      this.diedThisTurn = [];       // card snapshots
      this.maxTurns = opts.maxTurns || 200;
      this.paced = !!opts.paced;    // vizuelno tempiranje AI akcija (samo u browseru)
      this.speedFactor = 1;
      // kućna pravila (default = zvanična pravila)
      this.houseRules = Object.assign({ sumPartnerDamage: false }, opts.houseRules || {});
    }

    // pauza da igrač VIDI svaku AI akciju zasebno — poštuje redoslijed i sekvence
    async pace(ms) {
      await this.waitForLastResort();
      if (!this.paced || this.gameOver || !ms || !(this.speedFactor > 0)) return;
      await new Promise(r => setTimeout(r, Math.round(ms * this.speedFactor)));
      await this.waitForLastResort();
    }

    // A mass removal is staged on the table (board-wipe.js): the build-up, the
    // impact, then the cards go one after another. A paced game waits for it,
    // as a damage step waits for the charge (engine2.js combatPace), and the
    // cards leave together when it is over. Presentation only: simulations,
    // tests and instant games do not wait, and no rule reads these events.
    async stageBoardWipe(cards, mode, source) {
      for (const card of cards) card.meta._boardWipeVisualTurn = this.turnNo;
      const staged = this.paced && !this.gameOver && this.speedFactor > 0;
      const timing = staged ? MTG.boardWipeTiming(cards.length, this.speedFactor) : null;
      // `source` stays what the effect passed (bots read it); the name and the
      // player are what the table says did it.
      const resolving = this.c1516Resolving, by = this.resolvingSource();
      this.note('gameEffect', {kind: 'boardWipe', mode, cards: cards.slice(), count: cards.length, source: source || null,
        src: by || source || null, name: by?.faceDown ? 'A face-down card' : resolving?.name || by?.name || source?.name || null,
        player: resolving?.ctrl || source?.ctrl || null, timing});
      this._boardWipeTiming = timing;
      if (!staged) return;
      // pace() multiplies by the game speed; these are already real times.
      await this.pace(timing.build / this.speedFactor);
      this.note('gameEffect', {kind: 'boardWipeImpact', mode, count: cards.length, timing});
      await this.pace(timing.cascade / this.speedFactor);
    }
    // The table reads the result before the next thing happens on it.
    async settleBoardWipe(timing) {
      if (timing && this.speedFactor > 0) await this.pace(timing.settle / this.speedFactor);
    }

    // Last Resort is an explicit recovery pause, not a rules effect. It stops
    // the engine at the next pacing checkpoint while the human repairs public
    // state, then releases every waiter together when the toolbox is closed.
    setLastResortPaused(paused) {
      const next = !!paused;
      if (this.lastResortPaused === next) return;
      this.lastResortPaused = next;
      if (!next && this._lastResortWaiters) {
        for (const resolve of this._lastResortWaiters.splice(0)) resolve();
      }
      this.note('lastResortPause', { paused: next });
    }

    waitForLastResort() {
      if (!this.lastResortPaused || this.gameOver) return Promise.resolve();
      this._lastResortWaiters = this._lastResortWaiters || [];
      return new Promise(resolve => this._lastResortWaiters.push(resolve));
    }

    lastResortPlayer(seat) {
      const wanted = Number(seat);
      return this.players.find(player => (player.onlineSeat ?? player.idx) === wanted) || null;
    }

    lastResortCardVisibleTo(card, actor) {
      if (!card || !actor) return false;
      if (card.zone === 'library') return false;
      if (card.zone === 'hand' && card.owner !== actor) return false;
      if (card.faceDown && card.ctrl !== actor) return false;
      return ['battlefield', 'graveyard', 'exile', 'command', 'hand'].includes(card.zone);
    }

    lastResortCard(token, actor) {
      const match = /^c:(-?\d+)$/.exec(String(token || ''));
      if (!match) return null;
      const card = this.byIid(Number(match[1]));
      return this.lastResortCardVisibleTo(card, actor) ? card : null;
    }

    lastResortLog(actor, text) {
      this.lg(`\u{1F6E0}\uFE0F LAST RESORT · ${actor.name}: ${text}`, 'warn');
      this.note('lastResortAction', { actor, text });
    }

    lastResortDetach(card) {
      if (card.attachedTo) {
        const host = this.byIid(card.attachedTo);
        if (host) host.attachments = host.attachments.filter(iid => iid !== card.iid);
        card.attachedTo = null;
      }
      for (const iid of (card.attachments || []).slice()) {
        const attachment = this.byIid(iid);
        if (attachment) attachment.attachedTo = null;
      }
      card.attachments = [];
      if (card.meta && card.meta.cursedPlayer) delete card.meta.cursedPlayer;
    }

    lastResortMove(card, toZone, controller) {
      const fromZone = card.zone;
      const leavingBattlefield = fromZone === 'battlefield';
      if (leavingBattlefield) this.lastResortDetach(card);
      this.remove(card);
      card.zoneVersion = (card.zoneVersion || 0) + (fromZone === toZone ? 0 : 1);
      card.attacking = null; card.blocking = null; card.blockedBy = [];
      card.damage = 0; card.deathtouched = false; card.regenShield = 0;
      if (card.isToken && toZone !== 'battlefield') {
        card.zone = 'ceased';
        return 'ceases to exist';
      }
      if (toZone === 'battlefield') {
        card.zone = 'battlefield';
        card.ctrl = controller || card.owner;
        card.faceDown = false;
        this.battlefield.push(card);
      } else {
        card.zone = toZone;
        card.ctrl = card.owner;
        card.tapped = false;
        if (toZone !== 'exile') card.faceDown = false;
        card.owner[toZone].push(card);
      }
      return `${fromZone} \u2192 ${toZone}`;
    }

    applyLastResortAction(actor, action) {
      if (!actor || actor.isAI || !this.players.includes(actor)) throw new Error('Only a human player can use Last Resort.');
      if (!action || typeof action !== 'object') throw new Error('Invalid Last Resort action.');
      const type = String(action.type || '');
      const int = (value, min, max, label) => {
        const number = Number(value);
        if (!Number.isInteger(number) || number < min || number > max) throw new Error(`Invalid ${label}.`);
        return number;
      };
      const player = () => {
        const target = this.lastResortPlayer(action.playerSeat);
        if (!target) throw new Error('Unknown player.');
        return target;
      };
      const publicCard = () => {
        const target = this.lastResortCard(action.cardToken, actor);
        if (!target) throw new Error('That card is hidden or no longer available.');
        return target;
      };
      let text = '';

      if (type === 'setLife') {
        const target = player();
        target.life = int(action.value, -999, 999, 'life total');
        text = `${target.name} life = ${target.life}`;
      } else if (type === 'setMana') {
        const target = player();
        const color = String(action.color || '').toUpperCase();
        if (!Object.prototype.hasOwnProperty.call(target.pool, color)) throw new Error('Invalid mana color.');
        target.pool[color] = int(action.value, 0, 99, 'mana amount');
        text = `${target.name} ${color} mana = ${target.pool[color]}`;
      } else if (type === 'setTapped') {
        const card = publicCard();
        if (card.zone !== 'battlefield') throw new Error('Only a battlefield card can be tapped.');
        card.tapped = !!action.value;
        text = `${card.name} ${card.tapped ? 'tapped' : 'untapped'}`;
      } else if (type === 'setDamage') {
        const card = publicCard();
        if (card.zone !== 'battlefield') throw new Error('Only a battlefield permanent can hold damage.');
        card.damage = int(action.value, 0, 999, 'marked damage');
        text = `${card.name} marked damage = ${card.damage}`;
      } else if (type === 'setCounter') {
        const card = publicCard();
        if (card.zone !== 'battlefield') throw new Error('Only a battlefield permanent can hold counters.');
        const kind = String(action.counter || '').trim().slice(0, 40);
        if (!kind || ['__proto__', 'prototype', 'constructor'].includes(kind)) throw new Error('Invalid counter name.');
        const value = int(action.value, 0, 999, 'counter amount');
        if (value) card.counters[kind] = value;
        else delete card.counters[kind];
        text = `${card.name} ${kind} counters = ${value}`;
      } else if (type === 'setController') {
        const card = publicCard();
        const target = player();
        if (card.zone !== 'battlefield' || target.lost) throw new Error('The controller change is not available.');
        card.ctrl = target;
        text = `${target.name} now controls ${card.name}`;
      } else if (type === 'reorder') {
        const card = publicCard();
        if (card.zone !== 'battlefield') throw new Error('Only battlefield cards can be reordered.');
        const direction = int(action.direction, -1, 1, 'move direction');
        if (!direction) throw new Error('Move direction is required.');
        const peers = this.battlefield.filter(entry => entry.zone === 'battlefield' && entry.ctrl === card.ctrl);
        const peerIndex = peers.indexOf(card);
        const swap = peers[peerIndex + direction];
        if (swap) {
          const a = this.battlefield.indexOf(card); const b = this.battlefield.indexOf(swap);
          [this.battlefield[a], this.battlefield[b]] = [this.battlefield[b], this.battlefield[a]];
        }
        text = `${card.name} moved ${direction < 0 ? 'left' : 'right'} on ${card.ctrl.name}'s battlefield`;
      } else if (type === 'moveCard') {
        const card = publicCard();
        const toZone = String(action.toZone || '');
        if (!['battlefield', 'graveyard', 'exile', 'command', 'hand'].includes(toZone)) throw new Error('Invalid destination zone.');
        const controller = toZone === 'battlefield' ? (this.lastResortPlayer(action.playerSeat) || card.owner) : card.owner;
        const move = this.lastResortMove(card, toZone, controller);
        text = `${card.name}: ${move}`;
      } else if (type === 'createToken') {
        const target = player();
        const count = int(action.count ?? 1, 1, 20, 'token count');
        let def = MTG.TOKENS && MTG.TOKENS[String(action.tokenKey || '')];
        if (!def && action.custom && typeof action.custom === 'object') {
          const name = String(action.custom.name || 'Token').trim().slice(0, 50) || 'Token';
          const power = int(action.custom.power, 0, 999, 'token power');
          const toughness = int(action.custom.toughness, 0, 999, 'token toughness');
          const kws = ['flying', 'vigilance', 'haste', 'trample', 'lifelink', 'deathtouch', 'reach', 'menace']
            .filter(keyword => Array.isArray(action.custom.keywords) && action.custom.keywords.includes(keyword));
          def = { name, cost: null, types: ['Creature'], subtypes: [name], super: [], power: String(power), toughness: String(toughness), oracle: '', kws, isTokenDef: true, colorsOverride: [] };
        }
        if (!def) throw new Error('Unknown token.');
        for (let index = 0; index < count; index++) {
          const token = new CardInst(def, target);
          token.isToken = true; token.zone = 'battlefield'; token.ctrl = target; token.sick = true;
          this.battlefield.push(token);
        }
        text = `${target.name} added ${count}\u00D7 ${def.name} token${count === 1 ? '' : 's'}`;
      } else if (type === 'addPermanent') {
        const target = player();
        const name = String(action.name || '').trim();
        const def = MTG.DEFS && MTG.DEFS[name];
        const permanentTypes = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Land', 'Planeswalker'];
        if (!def || !(def.types || []).some(cardType => permanentTypes.includes(cardType))) throw new Error('Choose a known permanent card.');
        const card = new CardInst(def, target);
        card.zone = 'battlefield'; card.ctrl = target; card.sick = true;
        this.battlefield.push(card);
        text = `${target.name} added ${card.name} to the battlefield`;
      } else throw new Error('Unsupported Last Resort action.');

      this.recalc();
      this.lastResortLog(actor, text);
      return { ok: true, text };
    }

    // ljudski igrač za stolom (za "reflektor" na AI akcije koje ga diraju)
    human() {
      if (this._human === undefined) this._human = this.players.find(p => !p.isAI) || null;
      return this._human;
    }
    // Reviews are controller decisions for every living human seat. Sequential
    // delivery preserves the engine's single blocking decision and APNAP flow.
    reviewHumans() { return this.players.filter(player => !player.isAI && !player.lost && player.controller); }
    hitsHuman(targets) { return this.humanTargets(targets).length > 0; }
    humanTargets(targets) {
      const humans = new Set(this.players.filter(player => !player.isAI && !player.lost));
      return (targets || []).flat().filter(target => target &&
        (humans.has(target) || humans.has(target.ctrl) || target.zone !== 'battlefield' && humans.has(target.owner)));
    }
    async alertHuman(payload) {
      this.note('threat', payload);
      if (!this.paced || this.gameOver) { await this.pace(payload.ms || 1200); return null; }
      const targets = (payload.targets || []).flat();
      for (const player of this.reviewHumans()) {
        if (targets.length && !targets.some(target => target === player || target?.ctrl === player || target?.owner === player)) continue;
        await player.controller.decide(this, { ...payload, type: 'threatAlert', player });
      }
      return null;
    }
    async revealToHuman(payload) {
      if (!this.paced || this.gameOver) return null;
      const cards = (payload.cards || []).filter(card => card && (payload.includeLands || !card.is('Land')));
      if (!cards.length) return null;
      for (const player of this.reviewHumans()) {
        if (payload.kind === 'look' ? player !== payload.ctrl : player === payload.ctrl) continue;
        await player.controller.decide(this, { ...payload, type: 'cardReveal', player, cards });
      }
      return null;
    }
    async reviewCombatWithHuman(payload) {
      const attackers = (payload?.attackers || []).filter(Boolean);
      if (!this.paced || this.gameOver || !attackers.length) return null;
      for (const player of this.reviewHumans()) await player.controller.decide(this, { ...payload, type: 'combatReview', player, attackers });
      return null;
    }
    async reviewGlobalEffectWithHuman(payload) {
      const targets = (payload?.targets || []).filter(player => player && !player.lost);
      if (!this.paced || this.gameOver || !targets.length) return null;
      for (const player of this.reviewHumans()) await player.controller.decide(this, { ...payload, type: 'effectReview', player, targets });
      return null;
    }
    async reviewDiplomacyWithHuman(payload) {
      if (this.gameOver) return null;
      for (const player of this.reviewHumans()) await player.controller.decide(this, { ...payload, type: 'diplomacyReview', player });
      return null;
    }

    // istakni AI akciju usmjerenu na igrača i daj mu vremena da je pročita
    async spotlight(text, opts) {
      opts = opts || {};
      this.lg(text, opts.cls || 'spot');
      this.note('spotlight', { text, kind: opts.kind || 'info' });
      await this.pace(opts.ms || 1200);
    }

    // ------------- logging -------------
    lg(msg, cls) {
      this.log.push({ t: this.turnNo, msg, cls: cls || '' });
      if (this.log.length > 900) this.log.splice(0, 200);
      this.onEvent({ type: 'log', msg, cls });
    }
    note(type, data) {
      const event = Object.assign({ type }, data);
      if (event.audioFacts) event.audioFacts = U.sanitizeAudioFacts(event.audioFacts);
      this.onEvent(event);
    }

    // Jedinstven, uvijek vidljiv kanal za efekte koje je ranije bilo lako
    // propustiti u logu (kopije, counteri, privremeno/dodijeljene sposobnosti).
    notifyEffect(text, data = {}, addToLog = true) {
      if (!text) return;
      if (addToLog) this.lg(text, 'effect');
      this.note('effectNotice', Object.assign({ text }, data));
    }

    // ------------- setup -------------
    addPlayer(name, deck, controller, isAI) {
      // Two seats can also be a Commander duel. Only a format marker
      // selects Standard, including in tests and in local deck previews.
      if (!this.players.length && deck?.format === 'standard') this.format = 'standard';
      if (this.format === 'standard' && this.players.length >= 2) throw new Error('Standard requires exactly two players.');
      const p = new Player(name, this.players.length, this.format === 'standard' ? 20 : 40);
      p.game = this;
      p.controller = controller; p.isAI = isAI; p.deck = deck;
      this.players.push(p);
      return p;
    }

    buildDeck(p, deckData, defs, chosen) {
      // izbor komandera: eksplicitno prosljeđen → p.chosenCommanders → face commander iz deka
      let want = [];
      if (this.format === 'standard') {
        p.chosenCommanders = null;
      } else {
        want = chosen || p.chosenCommanders || (MTG.defaultCommanders
          ? MTG.defaultCommanders(deckData, defs) : [deckData.commander]);
        want = want.filter(Boolean).slice(0, 2);
        const check = MTG.validateCommanders ? MTG.validateCommanders(deckData, want, defs) : { ok: true };
        if (!check.ok) {
          want = MTG.defaultCommanders ? MTG.defaultCommanders(deckData, defs) : [deckData.commander];
          this.lg(`⚠️ Invalid commander selection (${check.why}) — using ${want.join(' + ')}.`, 'warn');
        }
      }
      const need = {};
      for (const n of want) need[n] = (need[n] || 0) + 1;
      const picked = {};
      for (const entry of deckData.cards) {
        for (let i = 0; i < entry.n; i++) {
          const def = defs[entry.name];
          if (!def) throw new Error('No def for ' + entry.name);
          const c = new CardInst(def, p);
          if (need[entry.name] > 0) {
            need[entry.name]--;
            c.commander = true; c.cmdCasts = 0; c.zone = 'command';
            picked[entry.name] = c;
          } else p.library.push(c);
        }
      }
      // poštuj redoslijed izbora
      for (const n of want) if (picked[n]) { p.command.push(picked[n]); p.commanders.push(picked[n]); }
      p.commanderNames = p.commanders.map(c => c.name);
      const cs = new Set();
      for (const commander of p.commanders)
        for (const col of MTG.cardColorIdentity ? MTG.cardColorIdentity(commander.def) : U.colorsOfCost(commander.def.cost || '')) cs.add(col);
      p.colorIdentity = COLORS.filter(c => cs.has(c));
    }

    // The order of play can change between games. Keep the actual seat IDs
    // stable for the UI, the controllers and the saved match.
    openingOrder() {
      return this.startingPlayerIndex === 1 && this.players.length === 2
        ? [this.players[1], this.players[0]] : this.players;
    }

    async start() {
      if (this.format === 'standard' && this.players.length !== 2) throw new Error('Standard requires exactly two players.');
      const order = this.openingOrder();
      for (const p of this.players) {
        U.shuffle(p.library, this.rnd);
      }
      if (this.format === 'standard') await this.dealOpeningHands(order);
      else for (const p of order) await this.openingHand(p);
      await MTG.CDK?.openingPermanents(this);
      this.turnPlayer = order[0];
      this.lg(`The game begins. Turn order: ${order.map(p => p.name).join(' → ')}.`);
      await this.runGame();
    }

    async openingHand(p) {
      return this.dealOpeningHands([p]);
    }

    async dealOpeningHands(order) {
      // London mulligan (CR 103.5). All players still deciding declare in
      // turn order before anyone sees a redraw. A kept hand stays kept.
      let pending = order, mulls = 0, free = this.format !== 'standard';
      while (pending.length) {
        for (const p of pending) {
          while (p.hand.length) { const c = p.hand.pop(); c.zone = 'library'; p.library.push(c); }
          U.shuffle(p.library, this.rnd);
          for (let i = 0; i < 7 && p.library.length; i++) {
            const c = p.library.pop(); c.zone = 'hand'; p.hand.push(c);
          }
        }
        const redraw = [];
        for (const p of pending) {
          const canMull = p.hand.length > 0 && mulls < 7;
          if (canMull && await p.controller.decide(this, { type: 'mulligan', player: p, mulls, free })) {
            this.lg(`${U.playerVerb(p, 'take', 'takes')} a mulligan.`);
            redraw.push(p);
            continue;
          }
          if (mulls > 0) {
            const toBottom = await p.controller.decide(this, { type: 'bottomCards', player: p, n: mulls });
            for (const c of toBottom) {
              p.hand.splice(p.hand.indexOf(c), 1);
              c.zone = 'library';
              p.library.unshift(c);
            }
          }
          this.lg(`${U.playerVerb(p, 'keep', 'keeps')} ${p.hand.length} cards.`);
        }
        pending = redraw;
        if (free) free = false; else mulls++;
      }
    }

    // ------------- helpers -------------
    // A commander's command-zone choice (CR 903.9a) says what staying keeps.
    // An effect that will return this exact object to the battlefield names
    // itself and when; the prompt shows it and bots keep a certain return.
    notePendingCommanderReturn(card, sourceName, when = null, {certain = true} = {}) {
      const entry = card?.commander ? card.meta?.commanderZoneEntry : null;
      if (!entry || entry.zone !== card.zone || entry.version !== card.zoneVersion) return false;
      entry.returnName = sourceName; entry.returnWhen = when; entry.returnCertain = certain;
      return true;
    }

    // "The beginning of the next end step" seen from inside the end step is
    // the next turn's end step (CR 513.1).
    nextEndStepPhrase() {
      return this.phase === 'end' || this.phase === 'cleanup' ? "at the beginning of the next turn's end step" : 'at the beginning of the next end step';
    }

    bf() {
      // Replacement choices for one simultaneous entry event only see the
      // permanents that existed immediately before that event. Trigger/event
      // collection resumes against the complete post-entry battlefield.
      const cards = this._entryReplacementPhase && this._battlefieldEntryReplacementSnapshot
        ? this._battlefieldEntryReplacementSnapshot : this.battlefield;
      return cards.filter(c => c.zone === 'battlefield' && !c.phasedOut);
    }
    creatures(p) { return this.bf().filter(c => c.is('Creature') && (!p || c.ctrl === p)); }
    lands(p) { return this.bf().filter(c => c.is('Land') && (!p || c.ctrl === p)); }
    byIid(iid) {
      const b = this.battlefield.find(c => c.iid === iid && c.zone === 'battlefield');
      if (b) return b;
      for (const p of this.players)
        for (const z of ['hand', 'graveyard', 'exile', 'command', 'library'])
          { const f = p[z].find(c => c.iid === iid); if (f) return f; }
      return null;
    }
    alivePlayers() { return this.players.filter(p => !p.lost); }
    nextPlayer(p) {
      const alive = this.players.filter(x => !x.lost);
      let i = this.players.indexOf(p);
      for (let k = 1; k <= this.players.length; k++) {
        const q = this.players[(i + k*(this.c1719TurnDirection||1)+this.players.length*this.players.length) % this.players.length];
        if (!q.lost) return q;
      }
      return p;
    }
    apnapFrom(p) {
      const out = []; let q = p;
      do { if (!q.lost) out.push(q); q = this.players[(this.players.indexOf(q) + (this.c1719TurnDirection||1)+this.players.length) % this.players.length]; }
      while (q !== p);
      return out;
    }

    devotion(p, colors) {
      let n = 0;
      for (const c of this.bf()) if (c.ctrl === p) n += U.devotionPips(c.def.cost || '', colors);
      return n;
    }

    // ============================================================
    // Zone movement
    // ============================================================
    remove(card) {
      const zones = { battlefield: this.battlefield };
      if (card.zone === 'battlefield') {
        const i = this.battlefield.indexOf(card); if (i >= 0) this.battlefield.splice(i, 1);
      } else if (card.zone === 'stack') {
        // A spell copy references the same physical CardInst as its original,
        // but it is an independent stack object. Moving the physical card must
        // remove only the original spell; copies remain on the stack.
        const i = this.stack.findIndex(s => s.card === card && !s.isCopy);
        if (i >= 0) this.stack.splice(i, 1);
      } else {
        const arr = card.owner[card.zone];
        if (arr) { const i = arr.indexOf(card); if (i >= 0) arr.splice(i, 1); }
      }
    }

    snapshot(card,includeAttachments=true) {
      const derived=card.zone==='battlefield'&&card.cur;
      const activeAttachments=card.attachments.map(id=>this.byIid(id)).filter(source=>source?.zone==='battlefield'&&!source.phasedOut&&source.attachedTo===card.iid);
      return {
        iid: card.iid, timestamp: card.timestamp, name: card.name, rulesNames: MTG.OracleV8NameGroups.names(card), def: card.def, ctrl: card.ctrl, owner: card.owner, copyEpoch:card.copyEpoch||0, copying:!!card.isCopyOf,
        sourceMeta: card.meta,
        oracleFaces: card.oracleFaces, oracleFace: card.oracleFace,
        isToken: card.isToken, power: card.power, toughness: card.toughness,
        stationByToughnessV89: !!card.cur?.stationByToughnessV89,
        toxic: MTG.oracleToxicValueV10?.(card)??Math.max(0,Number(card.def.toxic)||0),
        tapped: !!card.tapped, faceDown: !!card.faceDown, blocking: card.blocking,
        // Departure triggers need the combat relation before zone movement
        // clears it, including every attacker blocked by a multi-blocker.
        combatPartnersV12: [...new Set([...card.blockedBy, ...(card.blocking ? (this.combat?.attackers || this.bf()).filter(attacker=>attacker.blockedBy.includes(card)) : [])])]
          .map(partner=>({iid:partner.iid,zoneVersion:partner.zoneVersion})),
        enchanted: activeAttachments.some(source=>source.hasSub('Aura')),
        equipped: activeAttachments.some(source=>source.hasSub('Equipment')),
        commander: card.commander, attacking: card.attacking, plus1: card.plus1(),
        minus1: card.counters['-1/-1'] || 0,
        counters: Object.assign({}, card.counters),
        types: derived ? card.cur.types.slice() : card.def.types.slice(),
        super: derived ? (card.cur.super||card.def.super||[]).slice() : (card.def.super||[]).slice(),
        subtypes: derived ? card.cur.subtypes.slice() : card.def.subtypes.slice(),
        changeling: derived ? !!(card.cur.types.includes('Creature')||card.cur.types.includes('Kindred'))&&!!(card.def.changeling&&!card.cur.abilitiesDisabled&&!card.cur.suppressPrintedChangeling||card.cur.allCreatureTypesFromOtherEffects||!card.def.changeling&&card.cur.allCreatureTypes) : !!card.def.changeling,
        attachments: card.attachments.slice(), attachedTo:card.attachedTo, attachedHostVersion:card.attachedTo==null?undefined:this.byIid(card.attachedTo)?.zoneVersion, zoneVersion:card.zoneVersion, mv: card.mv, colors: card.colors,
        enteredTurn:card.meta._enteredTurn,attackedTurn:card.meta._attackedTurn,damagedTurnV9:card.meta._lastDamageVisual?.turn,renowned:!!card.meta.renowned,
        // Keywordi u trenutku odlaska. Bez ovoga je snap.flying bio undefined,
        // pa se Luminous Broodmoth okidao i na stvorenja koja su umrla SA
        // letenjem → beskonačna petlja sa Selfless Spiritom.
        kw: derived ? [...card.cur.kw] : [...(card.def.kws||[])],
        extraTriggers: (card.cur?.extraTriggers||[]).slice(),
        extraZoneReplacements: (card.cur?.extraZoneReplacements||[]).slice(),
        attachedSources: includeAttachments?activeAttachments.map(source=>({card:source,ctrl:source.ctrl,snap:this.snapshot(source,false)})):[],
        flying: !!(card.cur && card.cur.kw.has('flying')),
        abilitiesDisabled: !!(card.cur && card.cur.abilitiesDisabled),
      };
    }

    async move(card, toZone, opts = {}) {
      // CR 800.4a/800.4c: a card owned by a player who has left the game no
      // longer exists. A stale reference held by an effect (a delayed return,
      // "each player" mass reanimation) must not bring it back into any zone.
      if (card.owner && card.owner.lost) {
        if (card.zone !== 'ceased') this.remove(card);
        card.zone = 'ceased';
        return card;
      }
      // CR 702.26b: ordinary effects cannot move an object that is phased out.
      // Player departure removes owned objects separately (CR 800.4).
      if (card.zone === 'battlefield' && card.phasedOut) return card;
      const fromZone = card.zone;
      if (toZone === 'battlefield' && fromZone !== 'battlefield' && opts.attachTo &&
          !this.canAttachOracle(card, opts.attachTo, opts.ctrl || card.ctrl)) {
        // A resolving Aura cannot enter enchanting a prohibited object.
        // A non-cast attempted entry leaves the Aura in its original zone.
        return fromZone === 'stack' ? this.move(card, 'graveyard', {...opts, attachTo:null}) : card;
      }
      if(toZone==='battlefield'&&fromZone!=='battlefield'&&MTG.C14){const entry=await MTG.C14.entry(this,card,opts);opts=entry.opts;toZone=entry.toZone||toZone;}
      if(toZone==='battlefield'&&!card.isToken&&this.bf().some(source=>!source.cur?.abilitiesDisabled&&source.def.oracleEntryProhibitionsV19?.some(rule=>rule.zones.includes(fromZone)&&(rule.quality==='creature'?card.is('Creature'):['Artifact','Battle','Creature','Enchantment','Land','Planeswalker'].some(type=>card.is(type))&&(rule.quality!=='nonland permanent'||!card.is('Land'))))))return card;
      const oracleFace = MTG.OracleV8Faces?.moveFace(card, toZone, opts);
      if (oracleFace === false) return card;
      const wasBattlefield = fromZone === 'battlefield';
      const snap = opts.battlefieldSnapshot || (wasBattlefield&&(this._simultaneousLeaveSources||[]).find(entry=>entry.card===card)?.snap) || this.snapshot(card);

      // Prepared pravi stvarnu kopiju karte koja se baca iz egzila. Kao i sve
      // kopije karata, ona prestaje postojati čim napusti stack (resolve,
      // counter ili fizzle) i nikad ne smije završiti u groblju/egzilu/ruci.
      if (card.isCopySpell && fromZone === 'stack' && toZone !== 'stack') {
        this.remove(card);
        card.zone = 'ceased';
        return card;
      }

      // All applicable zone replacements see the same proposed event. The
      // affected player chooses the order (CR 616); changing its destination
      // can make the other replacements inapplicable.
      const zoneReplacement = opts.c1920ZoneReplacement || await MTG.OracleV8ZoneReplacements.apply(this, card, toZone, snap, opts);
      toZone = zoneReplacement.toZone; opts = zoneReplacement.opts;
      const voidReplacement = zoneReplacement.voidReplacement;

      // CR 903.9b: only hand/library use a replacement. Graveyard/exile
      // must actually receive the card before its owner gets the SBA choice.
      if (card.commander && ['hand', 'library'].includes(toZone) && !opts.noCmdReplace) {
        const zoneLabels = { hand: 'Hand', library: 'Library' };
        const keep = await card.owner.controller.decide(this, {
          type: 'chooseOption', prompt: `${card.name}: return it to the command zone?`,
          options: [{ key: 'cz', label: 'Command zone' }, { key: 'stay', label: zoneLabels[toZone] }],
          aiHint: { kind: 'commanderZone', card, toZone, graveyardReturn: false },
        });
        if (keep === 'cz') toZone = 'command';
      }

      // Suspend is status of the particular card object in exile, not a
      // perpetual property of the physical CardInst. Once that object leaves
      // exile, a later return is a new object and is no longer suspended.
      if(fromZone==='exile'&&toZone!=='exile'&&card.meta){delete card.meta.zkForetell;delete card.meta.foretold;delete card.meta.foretoldTurn;delete card.meta.foretoldZoneVersion;delete card.meta.plotted;delete card.meta.plottedTurn;delete card.meta.adventureExiled;}
      if (fromZone === 'exile' && toZone !== 'exile' && card.meta &&
          Object.prototype.hasOwnProperty.call(card.meta, 'suspended')) {
        delete card.meta.suspended;
      }

      if (wasBattlefield && toZone !== 'battlefield') {
        // LKI belongs to the exact battlefield incarnation. Keep every
        // departure by zoneVersion so an older Evolve trigger still finds its
        // entrant after the same physical card blinks more than once.
        if (!card.battlefieldLKI) card.battlefieldLKI = new Map();
        card.battlefieldLKI.set(card.zoneVersion, {
          iid: card.iid, zoneVersion: card.zoneVersion, timestamp: snap.timestamp, def:snap.def, copyEpoch:snap.copyEpoch, copying:snap.copying,
          mutateComponents:snap.mutateComponents,oracleFaces:snap.oracleFaces,oracleFace:snap.oracleFace,attachedTo:snap.attachedTo,attachedHostVersion:snap.attachedHostVersion,
          power: snap.power, toughness: snap.toughness, abilitiesDisabled: !!snap.abilitiesDisabled,
          stationByToughnessV89: !!snap.stationByToughnessV89,
          enteredTurn:snap.enteredTurn,attackedTurn:snap.attackedTurn,damagedTurnV9:snap.damagedTurnV9,renowned:snap.renowned,attachedSources:snap.attachedSources,attachments:snap.attachments,
          name:snap.name,types:snap.types.slice(),subtypes:snap.subtypes.slice(),super:snap.super.slice(),colors:snap.colors.slice(),kw:snap.kw.slice(),
          counters:{...snap.counters},isToken:snap.isToken,commander:snap.commander,mv:snap.mv,ctrl:snap.ctrl,owner:snap.owner,
          changeling:!!snap.changeling,
          tapped: snap.tapped, attacking: !!snap.attacking,
          blocking: snap.blocking !== null && snap.blocking !== undefined && snap.blocking !== false,
          enchanted: snap.enchanted, equipped: snap.equipped,
        });
      }
      if (fromZone !== toZone){
        if(fromZone==='stack'&&toZone==='battlefield')for(const effect of this.untilEffects)if(effect.stackColorV18&&effect.iid===card.iid&&effect.zoneVersion===card.zoneVersion)effect.zoneVersion++;
        card.zoneVersion = (card.zoneVersion || 0) + 1;
      }

      // persist / undying (death replacements to return later — handled post-dies for simplicity)

      // Odlazak sa bojnog polja mora biti vidljiv u logu (destroy, exile,
      // combat/SBA smrti, bounce) — do sada je bio potpuno nijem.
      if (wasBattlefield && toZone !== 'battlefield') {
        if (toZone === 'graveyard' && !card.isToken) card.meta._fromBattlefieldTurn = this.turnNo;
        const verb = toZone === 'graveyard' ? (snap.types.includes('Creature') ? 'dies' : 'is put into the graveyard')
          : toZone === 'exile' ? 'is exiled'
            : toZone === 'command' ? 'returns to the command zone'
              : toZone === 'hand' ? "returns to its owner's hand"
                : toZone === 'library' ? "goes to its owner's library"
                  : 'leaves the battlefield';
        const reason = opts.departureReason ? ` (${opts.departureReason})` : '';
        this.lg(`${card.name} ${verb}${reason}.`);
        const coveredByBoardWipeVisual = card.meta._boardWipeVisualTurn === this.turnNo;
        if (!opts.suppressVisualEffect && !coveredByBoardWipeVisual) {
          // The spell or ability that is resolving, for the removal effect on
          // the table. A state-based death right after it belongs to it too;
          // its own source leaving is not something it removed.
          const resolving = this.c1516Resolving;
          const resolvingSource = resolving && (resolving.card || resolving.srcCard || resolving.ctx?.src) || null;
          const removed = resolving && resolvingSource !== card ? {
            source: resolvingSource, player: resolving.ctrl || null,
            name: resolvingSource?.faceDown ? 'A face-down card' : resolving.name || resolvingSource?.name || null,
          } : null;
          this.note('gameEffect', {
            kind: 'zoneMove', card, cardId: card.iid, cardName: card.name,
            fromZone, toZone, fromPlayer: snap.ctrl, toPlayer: card.owner,
            reason: opts.departureReason || null,
            // destroy and sacrifice both end in the graveyard; only this says which.
            cause: opts.departureCause || null,
            ...removed,
          });
        }
        // The marker belongs only to this simultaneous departure. A card that
        // returns and leaves again in the same turn still deserves its own FX.
        if (coveredByBoardWipeVisual) delete card.meta._boardWipeVisualTurn;
      }

      // Combat membership belongs to this battlefield incarnation. Preserve
      // the departure snapshot above before removing reciprocal block links;
      // a blink must not let the returning object remain a blocker.
      if (wasBattlefield && toZone !== 'battlefield') this.removeFromCombat(card);
      this.remove(card);

      if (wasBattlefield) {
        if(toZone!=='battlefield'&&snap.ctrl?.turnState)snap.ctrl.turnState.permanentsLeftBattlefield=(snap.ctrl.turnState.permanentsLeftBattlefield||0)+1;
        // detach everything
        for (const aid of card.attachments.slice()) {
          const a = this.byIid(aid);
          if (a && !a.phasedOut) {
            // Auras such as Gift of Immortality trigger after both the creature
            // and the Aura have reached the graveyard. Preserve which object
            // the Aura enchanted so its graveyard trigger can use LKI.
            a.meta = a.meta || {};
            a.meta._lastAttachedTo = card.iid;
            const bestowed = MTG.OracleV8Permanents?.isBestowed(a);
            if (bestowed) MTG.OracleV8Permanents.ceaseBestow(this, a);
            else {
              MTG.BOM?.unattached(this,a,card,undefined,snap);
              MTG.OracleV20Permanents?.unattached(this,a,card,undefined,snap);
              a.attachedTo = null;
              // A simultaneous departure already includes its attached Auras;
              // their own move must keep the instruction's destination.
              if (a.hasSub('Aura')&&!opts.deferAuraStateActions&&!(this._simultaneousLeaveSources||[]).some(entry=>entry.card===a)) await this.move(a, 'graveyard');
            }
          }
        }
        card.attachments = [];
        if (card.attachedTo) {
          const host = this.byIid(card.attachedTo);
          if (host) host.attachments = host.attachments.filter(i => i !== card.iid);
          MTG.BOM?.unattached(this,card,host,snap);
          MTG.OracleV20Permanents?.unattached(this,card,host,snap);
          card.attachedTo = null;
        }
        if (MTG.OracleV8Permanents?.isBestowed(card)) MTG.OracleV8Permanents.ceaseBestow(this, card);
      }

      // A graveyard-only Kotis grant belongs to that zone object. Restore its
      // printed definition before entry clears the grant's scratch metadata.
      if (fromZone !== toZone && (card.meta._kotisGrant || card.meta._broodshipGrant)) {
        card.def = MTG.nativeGraveyardBaseDefinition(card.def);
        delete card.meta._kotisGrant;
        delete card.meta._broodshipGrant;
      }
      card.tapped = opts.tapped || false;
      card.damage = 0; card.deathtouched = false; card.regenShield = 0;
      card.attacking = null; card.blocking = null; card.blockedBy = [];
      card.faceDown = false;
      if (toZone !== 'battlefield' && card.meta.faceDownDef) {
        card.def = card.meta.faceDownDef;
        delete card.meta.faceDownDef;
        delete card.meta.faceDownKind;
      }
      if (wasBattlefield && card.meta.characteristicOriginalDef) {
        card.def = card.meta.characteristicOriginalDef;
        card.isCopyOf = null;
        delete card.meta.characteristicOriginalDef;
      }
      if(card.oraclePrototypeV10&&!['battlefield','stack'].includes(toZone)){card.def=MTG.DEFS[card.def.name]||card.def;delete card.oraclePrototypeV10;}
      // Keep departure LKI above; the new object uses the selected entry face,
      // or the front face in every zone other than the Stack/battlefield.
      if (oracleFace) {
        const face = ['battlefield', 'stack'].includes(toZone) ? oracleFace : 'front';
        if (toZone === 'battlefield' && opts.faceDownDef) card.oracleFace = 'front';
        else MTG.OracleV8Faces.setFace(card, face);
        if (fromZone !== toZone) card.oracleTransformCount = 0;
      }
      // card.meta se NAMJERNO ne briše pri odlasku sa bojnog polja: "leaves the
      // battlefield"/"dies" trigeri se tek stavljaju na stack i rezolviraju se
      // KASNIJE (flushTriggers), a mnogi čitaju baš meta izvora — Colfenor's Urn,
      // Skyclave Apparition, Grothama. Brisanjem ovdje su svi tiho otkazivali.
      // Umjesto toga se meta resetuje pri ULASKU na bojno polje (novi objekat).
      if (toZone !== 'battlefield') { if(!((snap.def.wlmMe||snap.def.cslSkullbriar)&&!snap.abilitiesDisabled&&!['hand','library'].includes(toZone)))card.counters = {}; card.sick = true; }

      if (card.isToken && toZone !== 'battlefield') {
        for (const owner of zoneReplacement.shuffleOwners) MTG.shuffle(owner.library, this.rnd);
        if(toZone==='exile')for(const r of zoneReplacement.c1719Slimes||[])if(r.card.zone==='battlefield'&&r.card.zoneVersion===r.version)this.addCounters(r.card,'+1/+1',r.n,false,r.ctrl);
        snap.departureDestinationV20 = toZone;
        card.zone = 'ceased';
        await MTG.ZK.exiled(this,card,fromZone,toZone,snap,opts);
        if (wasBattlefield) {
          if (toZone === 'graveyard') { this.diedThisTurn.push(snap); await this.fireLeaveAndDie(card, snap, true, toZone); }
          else await this.fireLeaveAndDie(card, snap, false, toZone);
        }
        await this.returnOracleExiles();
        return card;
      }

      card.zone = toZone;
      if (toZone === 'battlefield') {
        // This is a new battlefield object. Its prior derived types cannot
        // govern entry replacement checks while the entrant is excluded from
        // the pre-entry battlefield and recalc deliberately leaves it out.
        card.cur = null;
        card.ctrl = opts.ctrl || card.owner;
        card.timestamp = this.nextOracleTimestamp();
        this.battlefield.push(card);
        card.sick = true;
        // "Tapped and attacking" je karakteristika samog ulaska, ne izmjena
        // nakon ETB događaja. ETB filteri zato odmah moraju vidjeti napadača.
        // Initial counters can make the entrant a creature (Kaito). Validate
        // its final entry types after counters and continuous effects below.
        const attackTarget = opts.attacking;
        const attackDefender = MTG.defendingPlayerV92(attackTarget);
        const validAttackTarget = attackTarget instanceof Player
          ? this.players.includes(attackTarget) && !attackTarget.lost
          : attackTarget instanceof CardInst && attackTarget.zone === 'battlefield' && !attackTarget.phasedOut &&
            (attackTarget.is('Planeswalker') || attackTarget.is('Battle')) &&
            (opts.attackingZoneVersion === undefined || attackTarget.zoneVersion === opts.attackingZoneVersion);
        // CR 508.4a: an entrant with an invalid specified destination is
        // never attacking. Existing destinationless attackers remain separate.
        if (validAttackTarget && attackDefender && !attackDefender.lost && attackDefender !== card.ctrl &&
            this.combat && card.ctrl===this.turnPlayer) {
          card.attacking = attackTarget;
          this.combat.hadAttackers = true;
          if (!this.combat.attackers.includes(card)) this.combat.attackers.push(card);
          this.recordCombatDestination(card);
        }
        // CR 400.7: permanent koji uđe na bojno polje je NOV objekat — svjež meta.
        if (fromZone !== 'battlefield') card.meta = {};
        // A resolving permanent-spell copy may need the paid-count choice for
        // an ETB keyword such as squad. This is explicit entry state, never a
        // wholesale copy of the physical card's runtime scratch metadata.
        if (opts.entryMeta) Object.assign(card.meta, opts.entryMeta);
        // Only a spell resolving from the stack carries cast choices into its
        // own entry replacement/trigger processing. Reanimation, blink,
        // Genesis Wave and similar non-cast entries must not reuse X,
        // sunburst colors, compleated life or mana spent by an older object.
        if (fromZone !== 'stack') {
          // Normally a non-stack entry has no cast history. The sole explicit
          // exception is a token created by resolving a permanent-spell copy:
          // its caller supplies an already filtered set of copiable choices.
          card.castMeta = opts.castMeta ? Object.assign({}, opts.castMeta, {
            alt: Object.assign({}, opts.castMeta.alt || {}),
          }) : null;
        }
        card.meta._enteredFromZone = fromZone;
        // An Aura put onto the battlefield without being cast chooses what it
        // enchants immediately before it enters. Establish the attachment
        // before ETB processing so static effects and triggers observe the
        // Aura already attached (CR 303.4f).
        let enteredAttachedTo = null;
        if (opts.attachTo instanceof CardInst && (opts.attachTo.zone === 'battlefield' || card.def.wlmAnimate && opts.attachTo.zone === 'graveyard')) {
          enteredAttachedTo = opts.attachTo;
          if(card.def.asAttach&&!card.cur?.abilitiesDisabled)await card.def.asAttach(this,card,enteredAttachedTo);
          card.attachedTo = enteredAttachedTo.iid;
          if (!enteredAttachedTo.attachments.includes(card.iid)) enteredAttachedTo.attachments.push(card.iid);
          if (card.def.onAttach) card.def.onAttach(this, card, enteredAttachedTo);
        }
        if (opts.cursedPlayer instanceof Player) card.meta.cursedPlayer = opts.cursedPlayer;
        if (opts.faceDownDef) {
          card.meta.faceDownDef = opts.faceDownDef;
          card.meta.faceDownKind = opts.faceDownKind || 'manifest';
          card.faceDown = true;
        }
        card.meta._enteredTurn = this.turnNo;
        card.ctrl.turnState.permanentEntries.push({iid:card.iid,zoneVersion:card.zoneVersion,creature:card.is('Creature'),nonland:!card.is('Land')});
        if(!card.is('Land'))card.ctrl.turnState.nonlandPermanentsEntered++;
        if (card.hasSub && card.hasSub('Elf')) card.ctrl.turnState.elfEntries.push(card.iid);
        await this.handleETB(card, opts);
        if (enteredAttachedTo) await this.emitBattlefieldEntry('attached', { att: card, host: enteredAttachedTo });
        // Commander i zaista veliki nontoken creature ulasci dobijaju centralni
        // vizuelni signal. Event nastaje tek nakon as-enters/counter obrade, pa
        // UI vidi konačan P/T i stvarni battlefield objekat.
        const impactfulCreature = !card.isToken && card.is('Creature') &&
          (card.commander || card.mv >= 6 || card.power >= 6 || card.toughness >= 7);
        if (card.commander || impactfulCreature) {
          const kind = card.commander ? 'commander' : 'powerhouse';
          this.lg(`${card.commander ? '👑' : '✦'} ${U.playerVerb(card.ctrl, 'put', 'puts')} ${card.name} onto the battlefield.`, 'arrival');
          this.note('battlefieldArrival', {
            card, player: card.ctrl, kind,
            power: card.is('Creature') ? card.power : null,
            toughness: card.is('Creature') ? card.toughness : null,
            audioFacts: publicAudioSource(card) && card.is('Creature')
              ? { power: card.power, toughness: card.toughness } : undefined,
          });
        }
        // Permanent koji NIJE bačen (reanimacija, "put onto the battlefield",
        // blink) nikad se ne pojavi na stacku, pa ga igrač inače ne bi vidio.
        // Tokene pokriva makeTokens, landove namjerno preskačemo.
        if (!card.isToken && fromZone !== 'stack' && fromZone !== 'battlefield') {
          await this.revealToHuman({ cards: [card], ctrl: card.ctrl, kind: 'enters' });
        }
      } else if (toZone === 'stack') {
        // A delayed spell can return without another cast. The resolving
        // effect restores its stack object, never a player-owned zone array.
        card.ctrl = opts.ctrl || card.owner;
      } else {
        card.ctrl = card.owner;
        if(toZone==='exile'&&opts.exileFaceDown){card.faceDown=true;card.meta.revealedTo=Array.from(opts.exileLookers||[]);}
        const arr = card.owner[toZone];
        if (opts.toBottom) arr.unshift(card); else arr.push(card);
        // The opportunity belongs to this exact new object, not forever to
        // a physical commander card. Plain metadata also survives save/AI
        // clones. A same-resolution blink leaves this zone before any SBA.
        delete card.meta.commanderZoneEntry;
        if (card.commander && fromZone !== toZone && ['graveyard', 'exile'].includes(toZone)) {
          const returnSource = wasBattlefield && toZone === 'graveyard' && snap.types.includes('Creature') &&
            snap.attachedSources.find(entry => entry.card.def.returnsEnchantedOnDeath && !entry.snap.abilitiesDisabled);
          card.meta.commanderZoneEntry = {zone: toZone, version: card.zoneVersion,
            returnName: returnSource ? returnSource.card.name : null};
        }
        for (const owner of zoneReplacement.shuffleOwners) MTG.shuffle(owner.library, this.rnd);
        if(toZone==='exile')for(const r of zoneReplacement.c1719Slimes||[])if(r.card.zone==='battlefield'&&r.card.zoneVersion===r.version)this.addCounters(r.card,'+1/+1',r.n,false,r.ctrl);
        if(toZone==='exile')for(const row of zoneReplacement.bomValentins||[])this.queueTrigger({src:row.card,ctrl:row.ctrl,sourceZoneVersion:row.snap.zoneVersion,sourceMeta:row.snap.sourceMeta,name:'Valentin: you may pay {2} to create a Pest',run:ctx=>MTG.BOM.valentinPest(ctx)});
        if(toZone==='exile')for(const row of zoneReplacement.fdcKalitas||[])await this.makeTokens(MTG.TOKENS.zombie22,row.ctrl);
        if(toZone==='exile'&&zoneReplacement.c1920Blood)card.counters.blood=(card.counters.blood||0)+1;
        await MTG.ZK.exiled(this,card,fromZone,toZone,snap,opts);
        if (voidReplacement && toZone === 'exile') {
          card.counters.void = (card.counters.void || 0) + 1;
          card.meta.voidExiledBy = voidReplacement.ctrl;
        }
        if (wasBattlefield) {
          if (toZone === 'graveyard') { this.diedThisTurn.push(snap); await this.fireLeaveAndDie(card, snap, true); }
          else await this.fireLeaveAndDie(card, snap, false);
        } else if (toZone === 'graveyard') {
          await this.emit('cardToGraveyard', { card, from: fromZone });
        }
      }
      // "One or more cards are put into your graveyard" needs one event for
      // the complete instruction, while older scripts still consume the
      // per-card cardToGraveyard/LTB events above.  Simultaneous helpers open a
      // batch; an isolated move is a one-card batch of its own.
      if (toZone === 'graveyard' && fromZone !== 'graveyard' && !card.isToken) {
        if(['Artifact','Battle','Creature','Enchantment','Land','Planeswalker'].some(type=>snap.types?.includes(type)))card.owner.turnState.descended++;
        if ((fromZone === 'hand' || fromZone === 'library') && card.owner && card.owner.turnState) {
          card.owner.turnState.cardsFromHandLibraryToGraveyard =
            (card.owner.turnState.cardsFromHandLibraryToGraveyard || 0) + 1;
        }
        const entry = { card, from: fromZone };
        if (this._graveyardEnterBatch) this._graveyardEnterBatch.push(entry);
        else await this.emit('cardsToGraveyard', { cards: [card], froms: [fromZone], from: fromZone });
      }
      if (fromZone === 'graveyard' && toZone !== 'graveyard') {
        await this.emit('cardLeftGraveyard', { card, to: toZone, snap });
        if (this._graveyardLeaveBatch) this._graveyardLeaveBatch.push({ card, to: toZone, snap });
        else await this.emit('cardsLeftGraveyard', { cards: [card], snapshots:[snap], to: toZone });
      }
      if(toZone==='graveyard'&&fromZone!=='graveyard'&&card.zone==='graveyard')await this.emit('c14EnteredGraveyard',{card,version:card.zoneVersion});
      if(toZone==='exile'&&fromZone!=='exile')await MTG.C21Rules?.exile(this,card,fromZone);
      await this.returnOracleExiles();
      this.recalc();
      return card;
    }

    refreshOracleTimestamp(card){card.timestamp=this.nextOracleTimestamp();}
    nextOracleTimestamp(){return this._simulation?++this._nextSimulationTimestamp:++IID;}

    addOracleAnimation(card,effect){
      this.untilEffects.push({...effect,kind:'oracleAnimation',iid:card.iid,zoneVersion:card.zoneVersion,timestamp:this.nextOracleTimestamp(),expires:effect.temporary?'eot':'object'});
      this.recalc();
    }
    addOracleBasePT(card,effect){
      this.untilEffects.push({...effect,kind:'oracleBasePT',iid:card.iid,zoneVersion:card.zoneVersion,timestamp:this.nextOracleTimestamp(),expires:effect.temporary?'eot':'object'});
      this.recalc();
    }
    addOracleCharacteristics(cards,effect){
      const timestamp=this.nextOracleTimestamp();
      for(const card of new Set(cards))if(card.zone==='battlefield')this.untilEffects.push({...effect,kind:'oracleCharacteristics',iid:card.iid,zoneVersion:card.zoneVersion,timestamp,expires:'eot'});
      this.recalc();
    }

    async returnOracleExiles(){
      // CR 610.3: expiration creates an immediate one-shot effect, not a
      // delayed triggered ability. Remove records before nested moves.
      if(this._simultaneousLeaveSources?.length)return;
      const expired=(this.oracleExileDurations||[]).filter(row=>row.monarchPlayer!==undefined?row.monarchExpired:row.source.zone!=='battlefield'||row.source.zoneVersion!==row.sourceZoneVersion);
      this.oracleExileDurations=(this.oracleExileDurations||[]).filter(row=>!expired.includes(row));
      const returning=expired.flatMap(row=>row.cards.map(entry=>({...entry,to:row.returnZone||'battlefield'}))).filter(({card,zoneVersion})=>card.zone==='exile'&&card.zoneVersion===zoneVersion);
      if(returning.length)await this.withBattlefieldEntryBatch(async()=>{for(const {card,to} of returning)if(to==='battlefield')await this.putPermanentOntoBattlefield(card,card.owner);else await this.move(card,to);});
    }

    async withGraveyardEntryBatch(run) {
      const previous = this._graveyardEnterBatch;
      const batch = [];
      this._graveyardEnterBatch = batch;
      let result;
      try {
        result = await run();
      } finally {
        this._graveyardEnterBatch = previous;
      }
      MTG.StateTriggers?.settle(this);
      if (previous) previous.push(...batch);
      else if (batch.length) await this.emit('cardsToGraveyard', {
        cards: batch.map(entry => entry.card),
        froms: batch.map(entry => entry.from),
        from: batch.every(entry => entry.from === batch[0].from) ? batch[0].from : null,
      });
      return result;
    }

    async moveGraveyardBatch(cards, toZone, opts = {}) {
      const unique = [...new Set(cards)].filter(card => card && card.zone === 'graveyard');
      if (!unique.length) return [];
      const previous = this._graveyardLeaveBatch;
      const batch = [];
      this._graveyardLeaveBatch = batch;
      try {
        for (const card of unique) if (card.zone === 'graveyard') await this.move(card, toZone, opts);
      } finally {
        this._graveyardLeaveBatch = previous;
      }
      if (previous) previous.push(...batch);
      else if (batch.length) await this.emit('cardsLeftGraveyard', {
        cards: batch.map(entry => entry.card),
        snapshots: batch.map(entry=>entry.snap),
        destinations: batch.map(entry => entry.to),
        to: batch.every(entry => entry.to === batch[0].to) ? batch[0].to : null,
      });
      return batch.map(entry => entry.card);
    }

    async withBattlefieldEntryBatch(run) {
      const previous = this._battlefieldEntryEvents;
      const previousSnapshot = this._battlefieldEntryReplacementSnapshot;
      const previousLandsEntered = this._entryLandsEnteredSnapshot;
      const batch = [];
      this._battlefieldEntryEvents = batch;
      // Snapshot before the first structural move so earlier array insertion
      // cannot turn one co-entrant into another co-entrant's replacement source.
      if (!previousSnapshot) this._battlefieldEntryReplacementSnapshot = this.bf().slice();
      if (!previousLandsEntered) this._entryLandsEnteredSnapshot = this.players.map(player => player.turnState.landsEntered);
      let result;
      try {
        result = await run();
      } finally {
        this._battlefieldEntryEvents = previous;
        this._battlefieldEntryReplacementSnapshot = previousSnapshot;
        this._entryLandsEnteredSnapshot = previousLandsEntered;
      }
      if (!previous) await MTG.OracleV8PredefinedTokens?.orderSimultaneousRoles(this, batch);
      MTG.StateTriggers?.settle(this);
      if (previous) previous.push(...batch);
      else {
        MTG.oracleV8FinishConditionEntryBatch?.(this,batch);
        const oracleBatch={cards:[],entries:batch.filter(event=>event.name==='etb').map(event=>{
          const card=event.data.card,zoneVersion=event.data.oracleEntryVersion;
          const snap=card.zone==='battlefield'&&card.zoneVersion===zoneVersion?this.snapshot(card,false):card.battlefieldLKI?.get(zoneVersion);
          const cast=event.data.oracleEntryCastV68||{};
          return {card,zoneVersion,controller:snap?.ctrl||event.data.ctrl,isCreature:!!snap?.types.includes('Creature'),isToken:!!snap?.isToken,wasCast:!!cast.wasCast,manaSpent:cast.manaSpent||0};
        })};
        for (const event of batch) {
          if (event.run) await event.run();
          else await this.emit(event.name, {...event.data,oracleBatch});
        }
      }
      return result;
    }

    async emitBattlefieldEntry(name, data) {
      if (this._battlefieldEntryEvents) {
        this._battlefieldEntryEvents.push({ name, data });
        return;
      }
      await this.emit(name, data);
    }

    async deferBattlefieldEntry(run) {
      if (this._battlefieldEntryEvents) {
        this._battlefieldEntryEvents.push({ run });
        return;
      }
      await run();
    }

    async moveBattlefieldBatch(entries) {
      const normalized = (entries || []).map(entry => entry instanceof CardInst
        ? { card: entry, opts: {} }
        : { card: entry && entry.card, opts: entry && entry.opts || {} })
        .filter(entry => entry.card && entry.card.zone !== 'battlefield');
      if (!normalized.length) return [];
      await this.withBattlefieldEntryBatch(async () => {
        for (const entry of normalized) {
          if (entry.card.zone !== 'battlefield') await this.move(entry.card, 'battlefield', entry.opts);
        }
      });
      return normalized.map(entry => entry.card).filter(card => card.zone === 'battlefield');
    }

    async fireLeaveAndDie(card, snap, died, destination = snap.departureDestinationV20 || card.zone) {
      // Prepared spell-kopija postoji samo dok je izvor prepared na bojnom
      // polju. Ako izvor ode prije castanja, kopija iz egzila prestaje postojati.
      if (card.meta && card.meta.preparedCopy) {
        const preparedCopy = this.byIid(card.meta.preparedCopy);
        if (preparedCopy && preparedCopy.zone === 'exile') {
          this.remove(preparedCopy);
          preparedCopy.zone = 'ceased';
        }
        card.meta.prepared = false;
        delete card.meta.preparedCopy;
      }
      this.recalc();
      await this.emit('lto', { card, snap, from:'battlefield', to:destination, died });
      if (died) {
        this.turnPlayer && (snap.ctrl.turnState.creaturesDiedUnder += snap.types.includes('Creature') ? 1 : 0);
        await this.emit('dies', { card, snap, graveyardZoneVersion: card.zoneVersion });
        // Persist/undying su stvarne dies-triggered sposobnosti. Karta ostaje u
        // groblju dok protivnici dobiju priority; vraća se tek na rezoluciji.
        const d = snap.def;
        if (snap.types.includes('Creature') && !MTG.OracleV20Permanents?.suppress(this,'dies',{card,snap}) && (card.zone === 'graveyard'||snap.mutateComponents?.some(r=>r.card.zone==='graveyard'))) {
          // CardInst se namjerno ponovo koristi kroz zone, ali svaka promjena
          // zone predstavlja novi Magic objekat. Persist/Undying smiju vratiti
          // samo objekat koji je ovim dies događajem stigao u groblje, ne istu
          // fizičku kartu nakon graveyard -> druga zona -> graveyard putanje.
          const graveyardZoneVersion = card.zoneVersion;
          const deathData = { card, snap, graveyardZoneVersion };
          const isOriginalGraveyardObject = (source, data) => source === data.card && (MTG.Mutate ? MTG.Mutate.deathObjects(data).length>0 : source.zone === 'graveyard' && source.zoneVersion === data.graveyardZoneVersion);
          const returnDead = (ctx, opts) => MTG.Mutate ? MTG.Mutate.moveDeath(ctx,'battlefield',opts) : ctx.g.move(ctx.src,'battlefield',opts);
          if ((d.undying || snap.kw.includes('undying')) && !snap.abilitiesDisabled && !snap.plus1) {
            this.queueTrigger({
              src: card, ctrl: snap.ctrl, name: 'Undying', data: deathData,
              onlyIf: (g, source, data) => isOriginalGraveyardObject(source, data),
              run: async ctx => {
                if (!isOriginalGraveyardObject(ctx.src, ctx.data)) return;
                ctx.g.lg(`${ctx.src.name} se vraća (undying).`);
                await returnDead(ctx, {
                  ctrl: ctx.data.snap.owner, additionalCounters: { '+1/+1': 1 }, additionalCounterBy: ctx.data.snap.owner,
                });
              },
            });
          }
          if ((d.persist || snap.kw.includes('persist')) && !snap.abilitiesDisabled && !(snap.minus1 > 0)) {
            this.queueTrigger({
              src: card, ctrl: snap.ctrl, name: 'Persist', data: deathData,
              onlyIf: (g, source, data) => isOriginalGraveyardObject(source, data),
              run: async ctx => {
                if (!isOriginalGraveyardObject(ctx.src, ctx.data)) return;
                ctx.g.lg(`${ctx.src.name} se vraća (persist).`);
                await returnDead(ctx, {
                  ctrl: ctx.data.snap.owner,
                  additionalCounters: { '-1/-1': 1 },
                  additionalCounterBy: ctx.data.snap.owner,
                });
              },
            });
          }
        }
      }
    }

    async handleETB(card, opts) {
      if(card.castMeta?.alt?.suspend)card.meta.c14SuspendHaste=card.ctrl.idx;
      if(opts.c14EntryCopy){MTG.OracleV8Copies.applyCopy(this,card,opts.c14EntryCopy);this.recalc();}
      let d = card.def;
      const entryMinusCounters = [];
      const entryPlusCounters = [];
      const entryCounterEvents = [];
      card.meta = card.meta || {};
      const previousEntrySnapshot = this._battlefieldEntryReplacementSnapshot;
      // Structural insertion precedes replacement choices in this engine.
      // A single entrant, just like a simultaneous batch, is not yet an
      // available permanent while those choices and payments are made.
      if (!previousEntrySnapshot) this._battlefieldEntryReplacementSnapshot = this.bf().filter(candidate => candidate !== card);
      this._entryReplacementPhase = (this._entryReplacementPhase || 0) + 1;
      try {
      // Earlier physical insertions in the same simultaneous event may have
      // recalculated existing sources using a co-entrant Aura or control effect.
      // Re-evaluate those sources against the pre-entry battlefield membership
      // before this entrant's replacement choices. The ordinary post-entry
      // recalculation below restores all new continuous effects afterward.
      this.recalc();
      // Copy i drugi as-enters replacementi postavljaju karakteristike prije
      // enters-tapped i enters-with-counters replacementa kopirane karte.
      d = MTG.OracleV8LandTypes.entryDefinition(this,card,d);
      if (opts.entryAnimation) this.addOracleAnimation(card, opts.entryAnimation);
      // A copy may acquire another entry ability. Process each replacement
      // once here, never by recursively calling the copied script (CR 614.5).
      const appliedEntryReplacements = new Set();
      const copyBonus = {};
      while (d.asEnters && !appliedEntryReplacements.has(d.asEnters)) {
        appliedEntryReplacements.add(d.asEnters);
        await d.asEnters(this, card, copyBonus);
        if (card.def !== d) card.cur = null;
        d = MTG.OracleV8LandTypes.entryDefinition(this,card,card.def);
      }
      for(const kind of Object.keys(card.counters))if(card.counters[kind]>0&&!this.canPutCountersV18(card,kind))delete card.counters[kind];
      if (d.entersTapped && !opts.forceUntapped) {
        let t = typeof d.entersTapped === 'function' ? await d.entersTapped(this, card) : d.entersTapped;
        if (t) card.tapped = true;
      }
      if (opts.tapped) card.tapped = true;
      if(opts.afcZombie)MTG.AFC.zombify(this,card,opts.afcDecayed);
      if(opts.cdkExileOnLeave)card.meta.unearth=true;
      if(opts.cdkArtifact)this.addOracleAnimation(card,{types:['Artifact'],retainTypes:true,retainAllSubtypes:true});
      if(opts.afcWarlock){card.meta.addedSubtypes=[...new Set([...(card.meta.addedSubtypes||[]),'Warlock'])];this.recalc();}
      // Global entry-state replacements finish before ETB observers. The
      // affected controller chooses their order when several apply.
      await MTG.oracleV8ApplyEntryState(this, card);
      await MTG.VN?.riotEntry?.(this,card);
      // Entry counters can depend on the characteristics established by an
      // as-enters copy choice (for example, a creature copying a Spacecraft).
      const additionalEntryCounters = {...opts.additionalCounters};
      // CR 707.9e. Additional counters are part of this entry, not of
      // the copiable definition, and disappear if a later copy takes over.
      if (copyBonus.epoch === card.copyEpoch) {
        if (copyBonus.plus) additionalEntryCounters['+1/+1'] = (additionalEntryCounters['+1/+1'] || 0) + copyBonus.plus;
        if (copyBonus.loyalty) card.meta.additionalLoyaltyCounters = (card.meta.additionalLoyaltyCounters || 0) + copyBonus.loyalty;
      }
      for (const [kind, n] of Object.entries(opts.additionalCountersFor?.(this, card) || {})) additionalEntryCounters[kind] = (additionalEntryCounters[kind] || 0) + n;
      if(card.is('Creature'))for(const [kind,n]of Object.entries(opts.oracleCreatureEntryCountersV25||{}))additionalEntryCounters[kind]=(additionalEntryCounters[kind]||0)+n;
      if(card.is('Creature'))for(const handler of MTG.OracleV20?.handlers||[])for(const [kind,n]of Object.entries(handler.entryCounters?.(this,card)||{}))additionalEntryCounters[kind]=(additionalEntryCounters[kind]||0)+n;
      const pomEntryBonus=MTG.POM?.entryCounters(this,card)||0;if(pomEntryBonus)additionalEntryCounters['+1/+1']=(additionalEntryCounters['+1/+1']||0)+pomEntryBonus;
      if(card.castMeta?.cdkBiophagus&&card.is('Creature'))additionalEntryCounters['+1/+1']=(additionalEntryCounters['+1/+1']||0)+card.castMeta.cdkBiophagus;
      if (card.castMeta?.opalPalaceMana && card.commander) {
        additionalEntryCounters['+1/+1'] = (additionalEntryCounters['+1/+1'] || 0) + card.castMeta.opalPalaceMana * (card.cmdCasts || 0);
      }
      if(card.meta.vnAdditionalPlus){additionalEntryCounters['+1/+1']=(additionalEntryCounters['+1/+1']||0)+card.meta.vnAdditionalPlus;delete card.meta.vnAdditionalPlus;}
      if(card.is('Creature'))for(const source of this.bf())if(source!==card&&source.ctrl===card.ctrl&&!source.cur?.abilitiesDisabled&&source.def.c1920Tayam)additionalEntryCounters.vigilance=(additionalEntryCounters.vigilance||0)+1;
      const bloodthirst=MTG.C1719?.bloodthirstCounters(this,card)||0;
      if(bloodthirst)additionalEntryCounters['+1/+1']=(additionalEntryCounters['+1/+1']||0)+bloodthirst;
      const c21EntryBonus = MTG.C21Rules?.entryCounters(this,card) || 0;
      if(c21EntryBonus)additionalEntryCounters['+1/+1']=(additionalEntryCounters['+1/+1']||0)+c21EntryBonus;
      const tributeCounters = await MTG.OracleV8CreatureUpgrades?.entry(this, card) || 0;
      if (tributeCounters) additionalEntryCounters['+1/+1'] = (additionalEntryCounters['+1/+1'] || 0) + tributeCounters;
      if (d.oracleEntryCounters) {
        for (const [kind, n] of Object.entries(await MTG.OracleV8EntryCounters.counters(this, card, d.oracleEntryCounters))) {
          additionalEntryCounters[kind] = (additionalEntryCounters[kind] || 0) + n;
        }
      }
      const entryBonus = MTG.OracleV8EntryCounters?.bonuses(this, card) || 0;
      if (entryBonus) additionalEntryCounters['+1/+1'] = (additionalEntryCounters['+1/+1'] || 0) + entryBonus;
      const entryCounterReplacements = card.is('Creature') ? this.replacers('etbCounters').filter(rule =>
        rule.oracleOperation?.kind === 'v8-replacement' && rule.applies(this, card, rule.src)) : [];
      const extraPlus = entryCounterReplacements.reduce((sum, rule) => sum + rule.n, 0);
      if (extraPlus) additionalEntryCounters['+1/+1'] = (additionalEntryCounters['+1/+1'] || 0) + extraPlus;
      if (d.etbCounters&&this.canPutCountersV18(card,d.etbCounters.kind)) {
        let n = typeof d.etbCounters.n === 'function' ? d.etbCounters.n(this, card) : d.etbCounters.n;
        // Additional entry counters belong to the same event as printed entry
        // counters: Hardened Scales and similar replacements apply once to the
        // combined amount, and observers receive one countersPlaced event.
        const kind = d.etbCounters.kind;
        if (additionalEntryCounters[kind]) {
          n = Math.max(0, n) + Math.max(0, Number(additionalEntryCounters[kind]) || 0);
          delete additionalEntryCounters[kind];
        }
        if(n>0){if(MTG.OracleV91Counters)n=await MTG.OracleV91Counters.amount(this,card,d.etbCounters.kind,n,card.ctrl,{entry:true,effect:true});else{n=MTG.POM?.counterBonus(this,card,n)||n;if(d.etbCounters.kind==='+1/+1')n=this.adjustPlusCounters(card,n);}}
        if (n > 0) {
          card.counters[d.etbCounters.kind] = (card.counters[d.etbCounters.kind] || 0) + n;
          this.notifyEffect(`◆ ${card.name} enters with ${n} ${d.etbCounters.kind} ${U.plural(n, 'counter', 'counters')}.`, {
            kind: 'counter', card, counterKind: d.etbCounters.kind, n,
          });
          this.markCounterPut(card.ctrl, card, n);
          entryCounterEvents.push({ kind: d.etbCounters.kind, n, before: 0, after: n, by: card.ctrl });
          if (d.etbCounters.kind === '-1/-1') entryMinusCounters.push({ n, by: card.ctrl });
          if (d.etbCounters.kind === '+1/+1') entryPlusCounters.push({ n, before: 0, after: n });
        }
      }
      // Collect intrinsic entry counters before applying replacements. A
      // bonus from Semester's End or Dark Intimations must be part of the
      // same placement, including for Doubling Season and counter triggers.
      const walker = d.loyalty != null && card.is('Planeswalker');
      const battle = d.defense != null && card.is('Battle');
      if (walker) {
        const base = d.loyalty === 'X' ? card.castMeta?.x || 0 : parseInt(d.loyalty, 10);
        const oaths = this.bf().filter(s => s !== card && s.ctrl === card.ctrl && s.def.lcOathGideon && !s.cur?.abilitiesDisabled).length;
        const reduction = d.compleated && card.castMeta?.phyrexianLifePaid > 0 ? 2 : 0;
        additionalEntryCounters.loyalty = base + (card.meta.additionalLoyaltyCounters || 0) + oaths
          + (Number(additionalEntryCounters.loyalty) || 0) - reduction;
      }
      if (battle) {
        additionalEntryCounters.defense = parseInt(d.defense, 10) + (Number(additionalEntryCounters.defense) || 0);
      }
      if (Object.keys(additionalEntryCounters).length) {
        for (const [kind, rawN] of Object.entries(additionalEntryCounters)) {
          let n = Math.max(0, Number(rawN) || 0);
          if (!this.canPutCountersV18(card, kind)) continue;
          const intrinsic = (walker && kind === 'loyalty') || (battle && kind === 'defense');
          const by = intrinsic ? card.ctrl : opts.additionalCounterBy || card.ctrl;
          if (n > 0 && MTG.OracleV91Counters) {
            n = await MTG.OracleV91Counters.amount(this, card, kind, n, by, {entry:true, effect:true});
          } else if (n > 0 && !intrinsic) {
            n = MTG.POM?.counterBonus(this, card, n) || n;
            if (kind === '+1/+1') n = this.adjustPlusCounters(card, n);
          }
          if (!n && !intrinsic) continue;
          card.counters[kind] = (card.counters[kind] || 0) + n;
          this.notifyEffect(`◆ ${card.name} enters with ${n} ${intrinsic ? '' : 'additional '}${kind} ${U.plural(n, 'counter', 'counters')}.`, {
            kind: 'counter', card, counterKind: kind, n,
          });
          if (!n) continue;
          this.markCounterPut(by, card, n);
          entryCounterEvents.push({
            kind, n, before: (card.counters[kind] || 0) - n,
            after: card.counters[kind] || 0, by,
          });
          if (kind === '-1/-1') entryMinusCounters.push({ n, by });
          if (kind === '+1/+1') entryPlusCounters.push({
            n, before: (card.counters[kind] || 0) - n, after: card.counters[kind] || 0,
          });
        }
      }
      if (card.castMeta && card.castMeta.grantedSunburstColors > 0&&this.canPutCountersV18(card,card.is('Creature')?'+1/+1':'charge')) {
        const kind = card.is('Creature') ? '+1/+1' : 'charge';
        const before = card.counters[kind] || 0;
        const sunburstCountersV91=MTG.OracleV91Counters?await MTG.OracleV91Counters.amount(this,card,kind,card.castMeta.grantedSunburstColors,card.ctrl,{entry:true,effect:true}):card.castMeta.grantedSunburstColors;
        card.counters[kind] = before + sunburstCountersV91;
        this.notifyEffect(`◆ ${card.name}: sunburst adds ${sunburstCountersV91} ${kind} counters.`, {
          kind: 'counter', card, counterKind: kind, n: sunburstCountersV91,
        });
        entryCounterEvents.push({
          kind, n: sunburstCountersV91,
          before, after: card.counters[kind], by: card.ctrl,
        });
      }
      // additional +1/+1 counters replacements (Grumgully)
      if (card.is('Creature')) {
        for (const r of this.replacers('etbCounters')) {
          if (r.oracleOperation?.kind === 'v8-replacement') continue;
          if (r.run(this, card, r.src)) {
            const nn = typeof r.n === 'function' ? r.n(this, card, r.src) : (r.n || 1);
            if (nn > 0) this.addCounters(card, '+1/+1', nn, true, r.src.ctrl);
          }
        }
        for (const player of this.players) for (const source of player.graveyard) {
          if (!source.def.graveyardEtbCounters) continue;
          const nn = source.def.graveyardEtbCounters(this, source, card) || 0;
          if (nn > 0) this.addCounters(card, '+1/+1', nn, true, source.ctrl);
        }
      }
      } finally {
        this._entryReplacementPhase--;
        if (!this._entryReplacementPhase) delete this._entryReplacementPhase;
        this._battlefieldEntryReplacementSnapshot = previousEntrySnapshot;
      }
      // CR 714.3a: the first lore counter is part of entering, not a
      // counter-adding triggered ability. Chapter triggers wait for the
      // entire simultaneous entry batch to finish.
      if (d.saga&&this.canPutCountersV18(card,'lore')) {
        const before=card.counters.lore||0;
        card.counters.lore=before+1;
        entryCounterEvents.push({kind:'lore',n:1,before,after:before+1,by:card.ctrl});
      }
      this.recalc();
      const evData = { card, ctrl: card.ctrl, oracleEntryVersion: card.zoneVersion,
        oracleEntryCastV68:{wasCast:!!card.castMeta?.wasCast,manaSpent:card.castMeta?.manaSpent||0} };
      MTG.oracleV8RecordConditionEntry?.(this,card);
      // CR 506.3: continuous entry effects can make the would-be attacker
      // a noncreature. Entry triggers must already observe that outcome.
      if(card.attacking&&(!card.is('Creature')||card.is('Battle')||card.ctrl!==this.turnPlayer)){
        card.attacking=null;
        if(this.combat){
          this.combat.attackers=this.combat.attackers.filter(attacker=>attacker!==card);
          this.combat.defenders?.delete(card);
        }
      }
      // Generic counter event preserves the actual kind. Cards such as
      // Captain Marvel must copy shield/charge/etc. counters, not only +1/+1.
      for (const event of entryCounterEvents) {
        await this.emitBattlefieldEntry('countersPlaced', {
          card, kind: event.kind, n: event.n, before: event.before,
          after: event.after, ctrl: card.ctrl, by: event.by, enters: true,
        });
      }
      // "Enters with" counteri su dio samog ulaska, ali permanenti koji ih
      // posmatraju (Auntie Ool, Hapatra, Wickersmith's Tools...) ipak moraju
      // dobiti isti m1Added događaj prije običnih ETB triggera.
      for (const event of entryMinusCounters) {
        await this.emitBattlefieldEntry('m1Added', { card, n: event.n, by: event.by, ctrl: card.ctrl, enters: true });
      }
      for (const event of entryPlusCounters) {
        await this.emitBattlefieldEntry('plusAdded', {
          card, n: event.n, before: event.before, after: event.after,
          ctrl: card.ctrl, enters: true,
        });
      }
      if (card.is('Land')) {
        card.ctrl.turnState.landsEntered++;
        await this.emitBattlefieldEntry('landfall', evData);
      }
      await this.emitBattlefieldEntry('etb', evData);
      if (d.saga) await this.deferBattlefieldEntry(async () => this.queueSagaChapters(card,0,card.counters.lore));
    }

    async sagaChapter(card) {
      if(card.zone==='battlefield'&&card.def.saga)this.addCounters(card,'lore',1,false,card.ctrl);
    }

    queueSagaChapters(card,before,after) {
      if(card.zone!=='battlefield'||!card.def.saga)return;
      for(let chapter=before+1;chapter<=Math.min(after,card.def.saga.length);chapter++){
        const ch=card.def.saga[chapter-1],data={card,player:card.ctrl,chapter};
        if(!ch||ch.filter&&!ch.filter(this,card,data))continue;
        this.queueTrigger({...ch,src:card,ctrl:card.ctrl,data,name:`Poglavlje ${chapter}`,
          sagaChapter:{iid:card.iid,zoneVersion:card.zoneVersion}});
      }
    }

    async advanceSagas(player) {
      // CR 714.3c: a precombat-main turn-based action, before priority.
      for(const card of this.bf().filter(card=>card.ctrl===player&&card.def.saga))await this.sagaChapter(card);
    }

    sagaHasPendingChapter(card) {
      return [...this.pendingTriggers,...(this._placingTriggers||[]),...this.stack,...(this._resolvingSagaChapters||[])].some(item=>
        item.sagaChapter?.iid===card.iid&&item.sagaChapter.zoneVersion===card.zoneVersion);
    }

    // ============================================================
    // Tokens & counters
    // ============================================================
    async makeTokens(spec, ctrl, opts = {}) {
      return this._battlefieldEntryEvents ? this._makeTokenBatch(spec,ctrl,opts) : this.withBattlefieldEntryBatch(()=>this._makeTokenBatch(spec,ctrl,opts));
    }

    canAttachOracle(card, host, controller = card.ctrl) {
      if (card.zone === 'battlefield' && card.attachedTo === host?.iid) return true;
      return !(MTG.OracleV20?.handlers || []).some(handler => handler.canAttach?.(this, card, host, controller) === false);
    }

    legalEntryAttachment(card, host, controller) {
      if (!(host instanceof CardInst) || (host.zone !== 'battlefield' && !(card.def.wlmAnimate && host.zone === 'graveyard')) || host.phasedOut || card === host || card.is('Creature')) return false;
      if (!this.canAttachOracle(card, host, controller)) return false;
      if (this.isProtectedFrom(host, card,{auraAttachment:card.hasSub('Aura'),attachmentCheckV66:true})) return false;
      if (card.hasSub('Aura')) {
        const spec = card.def.auraTarget?.[0] || (card.def.bestowCost ? card.def.bestowTarget?.[0] : null);
        return !!spec && (!spec.filter || spec.filter(this, host, controller, card));
      }
      if (card.hasSub('Equipment')) return host.is('Creature') && (host.cur.abilitiesDisabled || !host.def.oracleCantEquipV20) && (!card.def.oracleAttachmentLegendaryOnlyV60 || card.cur?.abilitiesDisabled || host.cur.super.includes('Legendary'));
      if (card.hasSub('Fortification')) return host.is('Land');
      return false;
    }

    async _makeTokenBatch(spec, ctrl, opts = {}) {
      // spec: token def name from MTG.TOKENS or inline def; opts: {n, tapped, attacking, copyOf}
      // Explicit zero is meaningful for X spells. `opts.n || 1` turned X=0
      // into one token for Grand Crescendo, Martial Coup, Sylvan Offering and
      // every other shared makeTokens caller.
      const n = opts.n === undefined ? 1 : Math.max(0, Number(opts.n) || 0);
      let defs = Array.isArray(spec) ? spec.slice() : [];
      let creationProposalV66=null;
      if (!Array.isArray(spec)) for (let i = 0; i < n; i++) defs.push(spec);
      // token replacements (Academy Manufactor, Chatterfang)
      // CR 111.13: a resolving permanent spell copy becomes a token. It does
      // not create one, so creation replacements cannot modify this event.
      if (!opts.noReplace && !opts.fromSpellCopy) {
        const used = new Set();
        const previousProposal=this._oracleTokenProposalV66,proposal={};creationProposalV66=proposal;this._oracleTokenProposalV66=proposal;
        try{
        while (defs.length) {
          MTG.oracleTokenProposalV66?.(this,ctrl,defs,opts,proposal);
          // A previously inapplicable effect can become applicable after a
          // different replacement changes the proposed tokens (CR 616.1f).
          const pending = this.replacers('createToken').filter(r => r.ctrl === ctrl && !used.has(r.key) && (!r.applies || r.applies(this, defs, ctrl, r.src)));
          for (const effect of this.untilEffects.filter(e => e.kind === 'tokenDouble' && e.who === ctrl && !used.has(e))) {
            pending.push({
              key: effect, ctrl, src: effect.sourceCard || null, label: effect.label || 'Kaya, Geist Hunter',
              run: async (g, current) => current.concat(current.slice()),
            });
          }
          for(const effect of this.untilEffects.filter(e=>e.kind==='c21TokenController'&&e.who!==ctrl&&!e.who.lost&&!used.has(e)))pending.push({key:effect,src:effect.sourceCard,redirectTo:effect.who,run:async(g,defs)=>defs});
          if (!pending.length) break;
          let index = 0;
          if (pending.length > 1 && ctrl.controller && ctrl.controller.decide) {
            const picked = await ctrl.controller.decide(this, {
              type: 'chooseOption',
              prompt: 'Redoslijed replacement efekata za tokene — koji primjenjuješ sljedeći?',
              options: pending.map((entry, i) => ({
                key: String(i), label: entry.src ? entry.src.name : (entry.label || `Replacement ${i + 1}`),
                source: entry.src,
              })),
              aiHint: { kind: 'tokenReplacementOrder', defs: defs.slice(), replacements: pending.slice() },
            });
            const chosen = pending.findIndex((entry, i) => String(i) === String(picked));
            if (chosen < 0) throw new Error('Invalid mandatory token replacement choice');
            index = chosen;
          }
          const r = pending[index];
          used.add(r.key);
          const result = await r.run(this, defs, ctrl, r.src);
          if (!Array.isArray(result)) throw new Error('Invalid token replacement result');
          defs = result;
          if(r.redirectTo)ctrl=r.redirectTo;
        }
        }finally{this._oracleTokenProposalV66=previousProposal;}
      }
      const made = [];
      const limit = MTG.TOKEN_LIMIT_PER_PLAYER;
      if (limit > 0 && defs.length) {
        const owned = this.battlefield.reduce((k, c) => k + (c.isToken && c.ctrl === ctrl ? 1 : 0), 0);
        const room = Math.max(0, limit - owned);
        if (defs.length > room) {
          if (ctrl.turnState.tokenLimitTurn !== this.turnNo) {
            ctrl.turnState.tokenLimitTurn = this.turnNo;
            this.lg(`${ctrl.name} already controls ${owned} tokens — the table limit is ${limit}, so ${defs.length - room} of ${defs.length} new tokens are not created.`, 'token');
          }
          defs = defs.slice(0, room);
        }
      }
      for (const sp of defs) {
        const def = typeof sp === 'string' ? MTG.TOKENS[sp] : sp;
        if (!def) { continue; }
        const isCopy = opts.copyOf && (Array.isArray(spec) ? spec.includes(sp) : sp === spec)||creationProposalV66?.copyDefinitionsV66?.has(def);
        // A permanent spell copy becomes a token without being created again
        // (CR 608.3f), so its stack owner survives a controller change.
        const c = new CardInst(isCopy ? def : MTG.tokenDefinitionForCreation(def), opts.fromSpellCopy && opts.owner ? opts.owner : ctrl);
        c.isToken = true;
        if (isCopy) c.isCopyOf = def;
        c.zone = 'nowhere';
        const attackTarget = typeof opts.chooseAttacking === 'function'
          ? await opts.chooseAttacking(this, c, made.length, opts.attacking)
          : opts.attacking;
        const entry = {
          ctrl, tapped: opts.tapped, attacking: attackTarget,
          // Extra tokens introduced by a replacement are not copies of the
          // resolving spell and do not inherit its Bestow/cast choices.
          castMeta: !opts.copyOf || isCopy ? opts.castMeta : undefined,
          entryMeta: !opts.copyOf || isCopy ? opts.entryMeta : undefined,
          additionalCounters: opts.additionalCounters, additionalCounterBy: opts.additionalCounterBy,
        };
        if (Object.hasOwn(opts, 'attachTo')) {
          const host = opts.attachTo;
          const view = entry.entryMeta?.oracleBestowed
            ? MTG.OracleV8Permanents.bestowCastView(c) : c;
          const legal = this.legalEntryAttachment(view, host, ctrl);
          // CR 303.4i: an Aura token attached to an illegal/undefined object
          // is not created. A replacement producing a non-Aura instead still
          // creates that permanent, unattached (CR 303.4h/301.5e).
          if (view.hasSub('Aura') && !legal) continue;
          if (legal) entry.attachTo = host;
          await this.move(c, 'battlefield', entry);
        } else if (c.hasSub('Aura') && !opts.fromSpellCopy) {
          if (!await this.putPermanentOntoBattlefield(c, ctrl, entry)) continue;
        } else await this.move(c, 'battlefield', entry);
        if(c.meta.v73PreventedLandToken)continue;
        if (opts.haste) c.meta.tempHaste = true;
        made.push(c);
        if (!opts.fromSpellCopy) ctrl.turnState.tokensCreated++;
      }
      if (made.length) {
        const names = {};
        for (const m of made) names[m.name] = (names[m.name] || 0) + 1;
        const label = Object.entries(names).map(([k, v]) => v > 1 ? `${v}× ${k}` : k).join(', ');
        this.lg(opts.fromSpellCopy ? `${label} enters as a token copy.` : `${U.playerVerb(ctrl, 'create', 'creates')} ${label}.`, 'token');
        if (!opts.fromSpellCopy) {
          this.note('gameEffect', {kind: 'tokenCreation', player: ctrl,
            audioFacts: {creatureTokensCreated: made.filter(card => publicAudioSource(card) && card.is('Creature')).length}});
          await this.emit('tokensCreated', { ctrl, tokens: made });
        }
        // "Whenever you create a token" triggers once for each token, even
        // when one instruction creates a batch. Keep the existing batch event
        // for effects that say "one or more" and expose a per-token event for
        // Mirkwood Bats-style triggers.
        if (!opts.fromSpellCopy) for (const token of made) await this.emit('tokenCreated', { ctrl, token, tokens: made });
        // tokeni ne prolaze kroz stack — pokaži ih na sredini i sačekaj Proceed
        await this.revealToHuman({ cards: made, ctrl, kind: 'tokens' });
      }
      this.recalc();
      return made;
    }

    faceDownCreatureDef(kind) {
      const cloaked = kind === 'cloak' || kind === 'disguise';
      return {
        name: 'Face-down creature', rulesNoName: true, cost: null, super: [], types: ['Creature'], subtypes: [],
        power: '2', toughness: '2', colorsOverride: [], kws: [],
        oracle: cloaked
          ? 'Face-down 2/2 creature with ward {2}. Its controller may turn it face up if it is a creature card.'
          : 'Face-down 2/2 creature. Its controller may turn it face up if it is a creature card.',
        ward: cloaked ? { mana: '{2}' } : null,
      };
    }

    async putFaceDown(player, card, kind = 'manifest') {
      if (!player || !card) return null;
      if (card.oracleFaces && card.zone === 'battlefield') return null;
      const originalDef = card.def;
      card.def = this.faceDownCreatureDef(kind);
      await this.move(card, 'battlefield', {
        ctrl: player, faceDownDef: originalDef, faceDownKind: kind,
      });
      this.lg(`${player.name} puts a card face down as a 2/2${kind === 'cloak' ? ' with ward {2}' : ''}.`);
      this.notifyEffect(`🃏 ${player.name}: new face-down 2/2 card.`, { kind: 'faceDown', card, player }, false);
      return card;
    }

    async manifestCard(player, card) {
      return this.putFaceDown(player, card, 'manifest');
    }

    async manifestTop(player) {
      if (!player || !player.library.length) return null;
      return this.manifestCard(player, player.library[player.library.length - 1]);
    }

    // Manifest dread: pogledaj dvije, jednu manifestuj, drugu stavi u groblje.
    async manifestDread(player) {
      if (!player || !player.library.length) return null;
      const seen = player.library.slice(-2).reverse();
      let chosen = seen[0];
      if (seen.length > 1) {
        const pick = await player.controller.decide(this, {
          type: 'chooseCards', from: seen, min: 1, max: 1,
          prompt: 'Manifest dread: choose the card to manifest',
          aiHint: { kind: 'manifestDread' },
        });
        if (pick && seen.includes(pick[0])) chosen = pick[0];
      }
      const other = seen.find(card => card !== chosen) || null;
      const manifested = await this.manifestCard(player, chosen);
      if (other) await this.move(other, 'graveyard');
      this.lg(`${player.name} manifests dread${other ? ' and puts the other card into the graveyard' : ''}.`);
      return manifested;
    }

    async cloakTop(player) {
      if (!player || !player.library.length) return null;
      return this.putFaceDown(player, player.library[player.library.length - 1], 'cloak');
    }

    faceUpCosts(card) {
      const original = card && card.meta && card.meta.faceDownDef;
      if (!original) return [];
      if((MTG.OracleV20?.handlers||[]).some(handler=>handler.canTurnFaceUp?.(this,card.ctrl,card)===false))return [];
      const faceDownKind = card.meta.faceDownKind || 'manifest';
      const intrinsicAbilitiesAvailable = !(card.cur && card.cur.abilitiesDisabled);
      const costs = [];
      // A spell cast face down with Morph or Disguise may be turned face up
      // only through the special action supplied by the method used to cast it.
      // Manifest and cloak instead grant the printed-mana-cost action while
      // still leaving any intrinsic Morph/Disguise special action available.
      if (faceDownKind === 'morph') {
        if (intrinsicAbilitiesAvailable && original.morph) costs.push({ kind: original.megamorph ? 'megamorph' : 'morph', cost: original.morph });
      } else if (faceDownKind === 'disguise') {
        if (intrinsicAbilitiesAvailable && original.disguise) costs.push({ kind: 'disguise', cost: original.disguise });
      } else {
        // A missing mana cost is unpayable, not an implicit {0} cost.
        if ((original.types||[]).includes('Creature') && original.cost) costs.push({ kind: 'mana cost', cost: original.cost });
        if (intrinsicAbilitiesAvailable && original.morph) costs.push({ kind: original.megamorph ? 'megamorph' : 'morph', cost: original.morph });
        if (intrinsicAbilitiesAvailable && original.disguise) costs.push({ kind: 'disguise', cost: original.disguise });
      }
      for(const option of costs)if(option.kind==='morph'&&original.oracleMorphPayment)option.label=original.oracleMorphPayment.label;
      return costs.filter((entry, index, all) => all.findIndex(other => other.cost === entry.cost &&
        (other.kind === 'megamorph') === (entry.kind === 'megamorph')) === index);
    }

    faceUpCost(card) {
      const costs = this.faceUpCosts(card);
      return costs.length ? costs[0].cost : null;
    }

    async turnFaceUp(player, card, chosenCost, chosenKind) {
      if (!card || card.zone !== 'battlefield' || card.ctrl !== player || !card.faceDown) return false;
      const version=card.zoneVersion,validFaceUp=()=>card.zone==='battlefield'&&card.zoneVersion===version&&card.ctrl===player&&card.faceDown&&!card.phasedOut&&
        !(MTG.OracleV20?.handlers||[]).some(handler=>handler.canTurnFaceUp?.(this,player,card)===false);
      if(!validFaceUp())return false;
      const original = card.meta && card.meta.faceDownDef;
      const legalCosts = this.faceUpCosts(card);
      const selected = chosenCost === undefined || chosenCost === null
        ? legalCosts[0]
        : legalCosts.find(entry => entry.cost === chosenCost && (!chosenKind || entry.kind === chosenKind));
      if (!original || !selected) return false;
      const costStr = selected.cost;
      const cost=U.parseCost(costStr);let x=0;
      if(cost.x&&selected.kind!=='mana cost'){
        const max=this.maxAffordableX(player,cost,card);
        x=await player.controller.decide(this,{type:'chooseX',min:0,max,card,prompt:'Choose X for turning this card face up',aiHint:{kind:'chooseX',card}});
        if(!Number.isInteger(x)||x<0||x>max)return false;
      }
      const payment=selected.kind==='morph'&&original.oracleMorphPayment;
      if(payment){
        if(!validFaceUp())return false;
        const record=await MTG.OracleV8MorphCosts.pay(this,player,card,payment);if(!record)return false;
        // Paying a return cost can itself remove this permanent. Its new
        // object is not turned face up and creates no turned-face-up event.
        if(card.zone!=='battlefield'||card.zoneVersion!==record.sourceZoneVersion)return true;
        card.meta.oracleFaceUpPayment=record;
      }else if (!await this.payMana(player, {...cost,generic:cost.generic+cost.x*x,x:0}, { card, isAbility: true, turnFaceUp: true, faceUpKind: selected.kind },{validateExtraV20:validFaceUp})) return false;
      return this._finishFaceUpV65(player, card, original, x, selected.kind === 'megamorph');
    }

    canTurnFaceUpFromEffectV65(actor, card, expectedZoneVersion = card?.zoneVersion) {
      if (!this.players.includes(actor) || !card || card.zone !== 'battlefield' ||
        !this.battlefield.includes(card) || card.zoneVersion !== expectedZoneVersion ||
        card.phasedOut || !card.faceDown) return false;
      const original = card.meta && card.meta.faceDownDef;
      if (!original || (original.types || []).some(type => type === 'Instant' || type === 'Sorcery') ||
        MTG.Mutate?.canTurnFaceUp(card) === false) return false;
      return !(MTG.OracleV20?.handlers || []).some(handler =>
        handler.canTurnFaceUp?.(this, card.ctrl, card) === false);
    }

    async turnFaceUpFromEffectV65(actor, card, expectedZoneVersion = card?.zoneVersion) {
      if (!this.canTurnFaceUpFromEffectV65(actor, card, expectedZoneVersion)) return false;
      const original = card.meta.faceDownDef;
      // The resolving effect decides whether to turn this permanent face up.
      // This transition does not pay a special-action cost or grant permission
      // to cast a spell, and an opponent's permanent retains its controller.
      return this._finishFaceUpV65(actor, card, original);
    }

    async _finishFaceUpV65(player, card, original, x = 0, megamorph = false) {
      if (MTG.Mutate?.prepareFaceUp(this, card) === false) return false;
      original = card.meta.faceDownDef || original;
      card.def = original;
      delete card.meta.faceDownDef;
      delete card.meta.faceDownKind;
      card.faceDown = false;
      MTG.Mutate?.finishFaceUp(card);
      if (megamorph) this.addCounters(card, '+1/+1', 1, false, player);
      if (original.asTurnFaceUp) {
        this.recalc();
        await original.asTurnFaceUp(this, card);
      }
      this.recalc();
      this.lg(`${player.name} turns ${card.name} face up.`, 'effect');
      this.notifyEffect(`🃏 ${card.name} was turned face up.`, { kind: 'faceUp', card, player }, false);
      await this.emit('turnedFaceUp', { card, player, x });
      await this.checkSBA();
      return true;
    }

    async copyPermanentToken(orig, ctrl, opts = {}) {
      const modify = base => {
        const def = Object.assign({}, base);
        if (opts.modPT) {
          def.power = String(opts.modPT[0]); def.toughness = String(opts.modPT[1]);
          // CR 707.9d: a fixed copiable P/T exception excludes the original
          // characteristic-defining ability, including for copies of this copy.
          delete def.cdaPower; delete def.cdaToughness; delete def.oracleCharacteristicPT;
        }
        if (opts.nonlegendary) def.super = (def.super || []).filter(type => type !== 'Legendary');
        if (opts.copyKeywords) def.kws = [...new Set([...(def.kws || []), ...opts.copyKeywords])];
        if (opts.addSubtypes) def.subtypes = [...new Set([...(def.subtypes || []), ...opts.addSubtypes])];
        if (opts.name) {def.name = opts.name; delete def.rulesNoName;}
        return def;
      };
      const def = MTG.OracleV8Faces
        ? MTG.OracleV8Faces.copyTokenDefinition(orig, modify)
        : modify(orig.isCopyOf || orig.def);
      const made = await this.makeTokens(def, ctrl, {
        n: opts.n === undefined ? 1 : opts.n, copyOf: def, tapped: opts.tapped, attacking: opts.attacking,
        chooseAttacking: opts.chooseAttacking, noReplace: opts.noReplace, fromSpellCopy: opts.fromSpellCopy, haste: opts.haste,
        ...(opts.fromSpellCopy ? {owner: opts.owner} : {}),
        castMeta: opts.castMeta, entryMeta: opts.entryMeta,
        ...(Object.hasOwn(opts, 'attachTo') ? {attachTo: opts.attachTo} : {}),
      });
      return made;
    }

    adjustPlusCounters(card, n) {
      // Humongous Fungus (×2), High Score (+1) i sl.
      if (card.zone !== 'battlefield') return n;
      for (const b of this.bf()) {
        if (b.def.plusCountersAdjust && b.ctrl === card.ctrl) n = b.def.plusCountersAdjust(n, this, card, b);
      }
      return n;
    }
    markCounterPut(by, card, n) {
      if (!by || !card || n <= 0 || !(by instanceof Player) || !card.is || !card.is('Creature')) return;
      by.turnState._putCounterThisTurn = (by.turnState._putCounterThisTurn || 0) + n;
    }
    canPutCountersV18(card,kind){
      if(card.zone!=='battlefield')return true;
      if(card.cur?.counterBansV18?.some(ban=>ban==='all'||ban===kind))return false;
      // An incoming object is intentionally excluded from recalc's battlefield
      // snapshot. Its own prohibition and the existing battlefield still apply
      // to replacement counters before the first ETB observer sees it.
      if(this._entryReplacementPhase&&[...new Set([...this.bf(),card])].some(source=>!source.cur?.abilitiesDisabled&&source.def.oracleCounterProhibitsV18?.(this,source,card,kind)))return false;
      return true;
    }
    canPutPlayerCountersV66(player,kind){
      return !(MTG.OracleV20?.handlers||[]).some(handler=>handler.canPutPlayerCounters?.(this,player,kind)===false);
    }
    addCounters(card, kind, n, silent, by) {
      if (n <= 0 || card.zone === 'battlefield' && card.phasedOut) return;
      if(!this.canPutCountersV18(card,kind))return;
      if (kind === '+1/+1' && card.is && card.is('Creature')) n = this.adjustPlusCounters(card, n);
      const before = card.counters[kind] || 0;
      card.counters[kind] = (card.counters[kind] || 0) + n;
      if(n>0&&['flying','haste','double strike','first strike','deathtouch','lifelink','trample','vigilance','menace','reach','hexproof','shroud','indestructible','decayed'].includes(kind))(card.meta.oracleCounterTimestamps||(card.meta.oracleCounterTimestamps={}))[kind]=this.nextOracleTimestamp();
      const counterText = `${card.name}: +${n} ${kind} ${U.plural(n, 'counter', 'counters')}.`;
      if (!silent) this.lg(counterText);
      this.notifyEffect(`◆ ${counterText}`, { kind: 'counter', card, counterKind: kind, n }, !!silent);
      // Every counter kind on the battlefield gets a visual pulse (the UI picks
      // the −1/−1, +1/+1 or generic chip); −1/−1 always did, even off-board.
      if (kind === '-1/-1' || card.zone === 'battlefield') this.note('gameEffect', {
        kind: 'counterChange', counterKind: kind, card, target: card, amount: n,
      });
      this.recalc();
      this.emitSync('countersAdded', { card, kind, n });
      if(kind==='lore')this.queueSagaChapters(card,before,card.counters[kind]);
      // `emit` queues triggers synchronously even though their resolution is
      // asynchronous. Keep the UI notification above and expose the full
      // rules event separately so observers can retain the counter kind.
      const counterBy = by || this.turnPlayer;
      void this.emit('countersPlaced', {
        card, kind, n, before, after: card.counters[kind], ctrl: card.ctrl, by: counterBy,
      });
      // Većina starijih skripti nastala je prije eksplicitnog `by` argumenta.
      // Aktivni igrač je kompatibilni fallback, dok nove/instant putanje
      // prosljeđuju stvarnog igrača koji stavlja counter.
      this.markCounterPut(counterBy, card, n);
      if (kind === '+1/+1' && card.zone === 'battlefield' && card.is && card.is('Creature')) {
        this.emit('plusAdded', { card, n, before, after: card.counters[kind], ctrl: card.ctrl }); // sync queue triggera
      }
    }
    removeCounters(card, kind, n) {
      if (card.zone === 'battlefield' && card.phasedOut) return;
      const before=card.counters[kind]||0;
      card.counters[kind] = Math.max(0, before - Math.max(0,n));
      this.recalc();
      const removed=before-card.counters[kind];
      if(removed>0)this.emit('countersRemoved',{card,kind,n:removed,before,after:card.counters[kind],ctrl:card.ctrl});
    }

    // ============================================================
    // Life / damage / draw
    // ============================================================
    async chooseReplacement(player, candidates, event, n) {
      if (candidates.length === 1) return candidates[0];
      const options = candidates.map((entry, index) => ({
        key: String(index), label: entry.label || entry.src?.name || 'Replacement effect',
        source: entry.src || null,
      }));
      const choice = await player.controller.decide(this, {
        type: 'chooseOption', prompt: 'Choose the next replacement or prevention effect', options,
        aiHint: {kind: 'replacementOrder', event, amount: n},
      });
      const index = options.findIndex(option => option.key === String(choice));
      if (index < 0) throw new Error('Invalid mandatory replacement choice');
      return candidates[index];
    }

    canGainLife(p) {
      if (!p || p.lost) return false;
      if(this.untilEffects.some(e=>e.kind==='lifeGainProhibitionV9'&&e.players.includes(p)))return false;
      for (const c of this.bf()) {
        if (c.cur?.abilitiesDisabled) continue;
        if (c.def.noLifegain === 'all') return false;
        if (c.def.noLifegain === 'opps' && c.ctrl !== p) return false;
      }
      return true;
    }

    async gainLife(p, n, srcCard, opts = {}) {
      if (n <= 0 || !this.canGainLife(p)) return 0;
      const used = new Set();
      while (n > 0) {
        const candidates = this.replacers('lifegain').filter(r => (r.playersV16==='all'||r.opponents||r.playersV16==='opponents'?r.playersV16==='all'||r.ctrl!==p:r.ctrl===p) && !used.has(r.key) && (!r.applies || r.applies(this, n, p, r.src)));
        if (!candidates.length) break;
        const selected = await this.chooseReplacement(p, candidates, 'lifegain', n);
        used.add(selected.key);
        n = await selected.run(this, n, p, selected.src);
        if (!Number.isFinite(n) || n < 0) throw new Error('Invalid life replacement result');
      }
      if (!(n > 0)) return 0;
      const lifeBefore = p.life;
      p.life += n;
      const first = !p.turnState.gainedLifeFirst;
      p.turnState.gainedLifeFirst = true;
      p.turnState.lifeGained += n;
      this.recalc();
      this.note('life', { p });
      this.note('gameEffect', {kind: 'lifeGain', player: p, amount: n,
        audioFacts: {lifeBefore, lifeAfter: p.life, lifeGained: n,
          keywords: opts.lifelink && (opts.audioPublicSource ?? publicAudioSource(srcCard)) ? ['lifelink'] : []}});
      await this.emit('lifeGain', { player: p, n, first, srcCard });
      return n;
    }

    async setMonarch(player, opts = {}) {
      if ((player && player.lost) || this.monarch === player) return false;
      const previous = this.monarch;
      this.monarch = player || null;
      this.monarchSince = player ? {
        turn: this.turnNo,
        phase: this.phase,
        step: this.step || '',
        reason: opts.reason || '',
        sourceName: opts.source && opts.source.name || '',
      } : null;
      const payload = {
        previous,
        player: this.monarch,
        turn: this.turnNo,
        phase: this.phase,
        step: this.step || '',
        reason: opts.reason || '',
        source: opts.source || null,
      };
      if (player) {
        const transfer = previous && previous !== player ? ` — taking the crown from ${previous.name}` : '';
        const cause = payload.source ? ` via ${payload.source.name}` : payload.reason ? ` — ${payload.reason}` : '';
        this.lg(`👑 ${player.name} becomes the MONARCH${transfer}${cause}!`, 'monarch');
      } else this.lg('👑 There is no Monarch.', 'monarch');
      // `emit` is the rules event used by cards such as Palace Jailer.  `note`
      // is the simultaneous presentation event that makes the crown change
      // impossible to miss even when no card triggers from it.
      this.note('monarchChanged', payload);
      await this.emit('monarchChanged', payload);
      // A Palace Jailer duration ends on an actual opponent taking the crown,
      // independently of the Jailer or its later battlefield incarnations.
      for (const row of this.oracleExileDurations || []) {
        if (row.monarchPlayer !== undefined && this.players[row.monarchPlayer]?.opponents(this).includes(player)) row.monarchExpired = true;
      }
      await this.returnOracleExiles();
      return true;
    }

    async becomeMonarch(player, opts = {}) {
      if (!player) return false;
      return this.setMonarch(player, opts);
    }

    async loseLife(p, n, why) {
      if (n <= 0 || p.lost) return 0;
      const replaced=await MTG.oracleLifeLossV86?.(this,p,n,why);
      if(replaced!==undefined)return replaced;
      p.life -= n;
      p.turnState.lifeLost += n;
      p.turnState.lifeLossEvents++;
      this.recalc();
      this.note('life', { p });
      await this.emit('lifeLost', { player: p, n, events: p.turnState.lifeLossEvents });
      return n;
    }

    // Jedna autoritativna putanja za "each opponent" life-loss efekte. Pored
    // zajedničkog Proceed pregleda vraća ukupan izgubljeni život (drain karte
    // ga koriste za lifegain), kao ranije ručno sabrane petlje.
    async loseLifeOpponents(src, controller, n, why) {
      const targets = this.alivePlayers().filter(p => p !== controller);
      if (n <= 0 || !targets.length) return 0;
      await this.reviewGlobalEffectWithHuman({
        effectKind: 'lifeLossAllOpponents', source: src, controller, targets, amount: n,
      });
      let total = 0;
      for (const target of targets) total += await this.loseLife(target, n, why);
      return total;
    }

    // Grupna šteta je simultan događaj. Svaki igrač i dalje prolazi kroz isti
    // damagePlayer replacement/prevention sloj, a SBA se provjerava tek nakon
    // cijele grupe (osim kada pozivalac već upravlja batchom).
    async damageOpponents(src, controller, n, opts = {}) {
      const targets = this.alivePlayers().filter(p => p !== controller);
      if (n <= 0 || !targets.length) return 0;
      await this.reviewGlobalEffectWithHuman({
        effectKind: 'damageAllOpponents', source: src, controller, targets, amount: n,
      });
      return this.damageBatch(targets.map(target=>({src,target,n})),opts);
    }

    damageSourceTrait(src,keyword,opts={}){
      const traits=opts._damageBatch?.traits.get(src);
      return traits?traits.keywords.has(keyword):(!!src?.kw?.(keyword)||!!MTG.OracleV20Damage?.spellKeyword?.(this,src,keyword));
    }
    recordDamageResult(src, target, n, opts) {
      MTG.OracleV8DamageHistory?.record(this,src,target,n,opts);
      if (!opts.damageResults) return;
      // CR 120.10: measure the actual recipient after redirection/prevention,
      // before marked damage, wither counters, loyalty or defense can change.
      const thresholds = [];
      if (target.is?.('Creature')) {
        const remaining = Math.max(0, this.lethalDamageThreshold(target) - target.damage);
        thresholds.push(this.damageSourceTrait(src, 'deathtouch', opts) ? Math.min(1, remaining) : remaining);
      }
      if (target.is?.('Planeswalker')) thresholds.push(Math.max(0, target.counters.loyalty || 0));
      if (target.is?.('Battle')) thresholds.push(Math.max(0, target.counters.defense || 0));
      const lethal = thresholds.length ? Math.min(...thresholds) : null;
      opts.damageResults.push({ target, amount: n, lethal, excess: lethal === null ? 0 : Math.max(0, n - lethal) });
    }
    lethalDamageThreshold(card) {
      return MTG.OracleV74Static?.lethalThreshold(this,card) ?? card.toughness;
    }
    damageAudioFacts(src, target, n, opts = {}, extraKeywords = []) {
      const keywords = damageAudioSource(src, opts) ? [...(opts.audioKeywords || []), ...extraKeywords] : [];
      if (damageAudioSource(src, opts) && opts.audioTrampleTarget === target) keywords.push('trample');
      return {keywords, ...(target instanceof Player ? {actualDamageToPlayer: n} : {})};
    }
    async applyDamageLifelink(src,n,opts={}){
      if(!this.damageSourceTrait(src,'lifelink',opts))return;
      if(opts._damageBatch){const batch=opts._damageBatch;batch.lifelink.set(src,(batch.lifelink.get(src)||0)+n);}
      else await this.gainLife(src.ctrl,n,src,{lifelink:true,audioPublicSource:damageAudioSource(src,opts)});
    }
    async withOracleDamageBatch(run){
      if(this._oracleDamageBatch)return run();
      const hits=[];hits.snapshots=MTG.OracleV8DamageEvents?.batchSnapshots(this);this._oracleDamageBatch=hits;
      let result;try{result=await run();}finally{this._oracleDamageBatch=null;}
      if(MTG.OracleV8DamageEvents)await MTG.OracleV8DamageEvents.emit(this,hits);
      return result;
    }
    async emitOracleDamage(hit){
      if(!hit)return;
      if(this._oracleDamageBatch)this._oracleDamageBatch.push(hit);
      else await MTG.OracleV8DamageEvents.emit(this,[hit]);
    }
    async damageBatch(hits,opts={}){
      const total=await this.withOracleDamageBatch(()=>this._dealDamageBatch(hits,{...opts,deferSBA:true}));
      if(!opts.deferSBA)await this.checkSBA();
      return total;
    }
    async _dealDamageBatch(hits,opts={}){
      // A single instruction damages each recipient once per source. Snapshot
      // amounts and source keywords before wither/counters change the board.
      const grouped=[],batch={traits:new Map(),audioSources:new Map(),lifelink:new Map(),lifeLoss:new Map(),snapshots:new Map(),lifeAtStart:new Map(this.alivePlayers().map(player=>[player,player.life])),monarch:this.monarch,initiative:this.initiative,initiativeControllers:new Set(),lifeProtected:new Set(this.alivePlayers().filter(p=>this.vnDamageLifeProtected?.(p)))};
      for(const hit of hits){
        if(!hit.target||!(hit.n>0))continue;
        const existing=grouped.find(row=>row.src===hit.src&&row.target===hit.target);
        if(existing)existing.n+=hit.n;else grouped.push({...hit});
        const replacementSource=opts._damageReplacementSource?.src===hit.src?opts._damageReplacementSource:null;
        if (!batch.audioSources.has(hit.src)) batch.audioSources.set(hit.src, publicAudioSource(hit.src));
        if(hit.src&&!batch.traits.has(hit.src))batch.traits.set(hit.src,replacementSource?.traits||{controller:hit.src.ctrl,toxic:MTG.oracleToxicValueV10?.(hit.src)??0,keywords:new Set(['lifelink','deathtouch','wither','infect'].filter(keyword=>this.damageSourceTrait(hit.src,keyword)))});
        if(hit.src instanceof CardInst&&!batch.snapshots.has(hit.src))batch.snapshots.set(hit.src,replacementSource?.snapshot||hit.src._oracleDamageSnapshot||this.snapshot(hit.src,false));
      }
      const previous=this._damageEventQueue,events=[];this._damageEventQueue=events;
      let total=0;
      try{
        for(const hit of grouped)total+=await this.damageAny(hit.src,hit.target,hit.n,{...opts,...hit.opts,_damageBatch:batch,deferSBA:true});
        for(const [src,n]of batch.lifelink)await this.gainLife(batch.traits.get(src).controller,n,src,{lifelink:true,audioPublicSource:batch.audioSources.get(src)});
        // CR 120.4c: process the results of simultaneous damage together.
        // A life floor must see the event's prevention/lifelink gains before
        // replacing its total loss, regardless of the order of individual hits.
        for(const player of batch.lifeLoss.size?this.apnapFrom(this.turnPlayer||this.players[0]):[])if(batch.lifeLoss.has(player))await this.loseLife(player,batch.lifeLoss.get(player),'damage');
      }finally{this._damageEventQueue=previous;}
      if(previous)previous.push(...events);else for(const event of events)await this.emit(event.name,event.data);
      if(!opts.deferSBA)await this.checkSBA();
      return total;
    }

    async damageAfterReplacements(src,target,n,opts={}) {
      // Partial redirection divides one damage event. Both branches retain the
      // replacements already applied to that event and deal damage together.
      const source=!opts._damageBatch&&src?{src,traits:{controller:src.ctrl,toxic:MTG.oracleToxicValueV10?.(src)??0,keywords:new Set(['lifelink','deathtouch','wither','infect'].filter(keyword=>this.damageSourceTrait(src,keyword)))},snapshot:src instanceof CardInst?src._oracleDamageSnapshot||this.snapshot(src,false):null}:null;
      const pending=[{target,n,opts}],hits=[];
      let divided=false;
      while(pending.length){
        const branch=pending.shift(),branchOpts={...branch.opts,_damageRedirectBranches:[]};
        const amount=await this.applyDamageReplacements(src,branch.target,branch.n,branchOpts);
        if(amount>0)hits.push({src,target:branchOpts._damageFinalTarget,n:amount});
        if(branchOpts._damageRedirectBranches.length){divided=true;pending.push(...branchOpts._damageRedirectBranches);}
      }
      if(!divided){
        if(hits.length&&hits[0].target===target)return {n:hits[0].n};
        if(hits.length)return this.damageAny(src,hits[0].target,hits[0].n,{...opts,_damageReplacementsDone:true});
        if(!opts.deferSBA)await this.checkSBA();
        return 0;
      }
      if(!opts._damageBatch)return this.damageBatch(hits,{...opts,_damageReplacementsDone:true,_damageReplacementSource:source});
      let dealt=0;for(const hit of hits)dealt+=await this.damageAny(src,hit.target,hit.n,{...opts,_damageReplacementsDone:true,deferSBA:true});
      return dealt;
    }

    async damagePlayer(src, p, n, opts = {}) {
      if (n <= 0 || p.lost) return 0;
      if (!opts._damageReplacementsDone) {
        const replaced=await this.damageAfterReplacements(src,p,n,opts);
        if(typeof replaced==='number')return replaced;
        n=replaced.n;opts={...opts,_damageReplacementsDone:true};
      }
      if (!(n > 0)) { if (!opts.deferSBA) await this.checkSBA(); return 0; }
      const oracleHit=MTG.OracleV8DamageEvents?.capture(this,src,p,n,opts);
      const preservesLife=opts._damageBatch?opts._damageBatch.lifeProtected.has(p):this.vnDamageLifeProtected?.(p);
      this.recordDamageResult(src, p, n, opts);
      this.lg(`${src ? src.name : 'Source'} deals ${n} damage to ${p.name}.`, 'dmg');
      if (this.format !== 'standard' && opts.combat && src && src.commander) {
        for(const iid of src.mutateState?src.mutateState.components.filter(r=>r.commander).map(r=>r.card.iid):[src.iid])p.commanderDamage[iid] = (p.commanderDamage[iid] || 0) + n;
      }
      if (opts.combat && src && src.ctrl && src.ctrl.turnState) {
        // Turn history must retain the source's identity and creature types at
        // damage time, even if it later changes type, leaves or returns.
        const snap = oracleHit?.sourceSnap || src._oracleDamageSnapshot || opts._damageBatch?.snapshots?.get(src) ||
          this._oracleDamageBatch?.snapshots?.get(src) || this.snapshot(src, false);
        src.ctrl.turnState.combatDamageHits.push({
          card: src, ctrl: src.ctrl, player: p, n,
          sourceVersion: snap.zoneVersion, subtypes: snap.subtypes.slice(), changeling: snap.changeling,
        });
      }
      const damagedMonarch = opts._damageBatch ? opts._damageBatch.monarch : this.monarch;
      const combatSource = opts.combat && src ? oracleHit?.sourceSnap || src._oracleDamageSnapshot ||
        opts._damageBatch?.snapshots?.get(src) || this.snapshot(src,false) : null;
      if (opts.combat && damagedMonarch === p && combatSource?.types.includes('Creature')) {
        // CR 725.2: each creature's damage creates a source-less ability
        // controlled by the monarch. Simultaneous hits all observe the crown
        // at damage time. Its recipient uses the damaging creature's current
        // controller, or that incarnation's departure-time LKI (CR 608.2h).
        const damageCard = this.byIid(src.iid) || src;
        this.queueTrigger({ctrl:p,name:'Monarch — combat damage changes the crown',
          data:{damageCard,damageCardZoneVersion:combatSource.zoneVersion,damageController:combatSource.ctrl},run:async ctx=>{
          const {damageCard:card,damageCardZoneVersion:version,damageController} = ctx.data;
          const controller = card.zone==='battlefield'&&card.zoneVersion===version
            ? card.ctrl : card.battlefieldLKI?.get(version)?.ctrl || damageController;
          await ctx.g.becomeMonarch(controller,{reason:'combat damage',source:card});
        }});
      }
      const damagedInitiative=opts._damageBatch?opts._damageBatch.initiative:this.initiative;
      if(opts.combat&&damagedInitiative===p&&combatSource?.types.includes('Creature')){
        // CR 726.2 groups simultaneous creatures by their controller. The
        // source-less ability belongs to the holder at damage time.
        const controller=combatSource.ctrl,controllers=opts._damageBatch?.initiativeControllers;
        if(!controllers?.has(controller)){
          controllers?.add(controller);
          this.queueTrigger({ctrl:p,name:'Take the initiative after combat damage',data:{damageController:controller},run:ctx=>ctx.g.takeInitiative(ctx.data.damageController)});
        }
      }
      p.turnState.damageTaken = (p.turnState.damageTaken || 0) + n;
      const infect = this.damageSourceTrait(src,'infect',opts)||(MTG.OracleV20?.handlers||[]).some(handler=>handler.damageAsInfect?.(this,p,src,opts)===true);
      const toxic = opts.combat && src ? (opts._damageBatch?.traits.get(src)?.toxic ?? MTG.oracleToxicValueV10?.(src) ?? (!(src.cur&&src.cur.abilitiesDisabled)?Math.max(0,Number(src.def?.toxic)||0):0)) : 0;
      if (infect&&this.canPutPlayerCountersV66(p,'poison')) {
        const actual = MTG.OracleV91Counters?await MTG.OracleV91Counters.amount(this,p,'poison',n,opts._damageBatch?.traits.get(src)?.controller||src?.ctrl,{effect:true}):MTG.POM?.playerCounterBonus(this,p,n)||n;
        const before = p.poison || 0;
        p.poison = (p.poison || 0) + actual;
        this.lg(`${p.name} gets ${actual} poison counter${actual === 1 ? '' : 's'} (infect).`, 'dmg');
        await this.emit('playerCountersPlaced', {player:p,kind:'poison',n:actual,before,after:p.poison,by:opts._damageBatch?.traits.get(src)?.controller||src?.ctrl,source:src});
      }
      if (toxic&&this.canPutPlayerCountersV66(p,'poison')) {
        const actual = MTG.OracleV91Counters?await MTG.OracleV91Counters.amount(this,p,'poison',toxic,opts._damageBatch?.traits.get(src)?.controller||src?.ctrl,{effect:true}):MTG.POM?.playerCounterBonus(this,p,toxic)||toxic;
        const before = p.poison || 0;
        p.poison = (p.poison || 0) + actual;
        this.lg(`${p.name} gets ${actual} poison counter${actual === 1 ? '' : 's'} (toxic).`, 'dmg');
        await this.emit('playerCountersPlaced', {player:p,kind:'poison',n:actual,before,after:p.poison,by:opts._damageBatch?.traits.get(src)?.controller||src?.ctrl,source:src});
      }
      await this.applyDamageLifelink(src,n,opts);
      if (!infect&&!preservesLife) {
        if(opts._damageBatch)opts._damageBatch.lifeLoss.set(p,(opts._damageBatch.lifeLoss.get(p)||0)+n);
        else await this.loseLife(p, n, 'damage');
      }
      this.note('gameEffect', {
        kind: 'damage', targetKind: 'player', target: p, targetPlayer: p,
        source: src || null, amount: n, combat: !!opts.combat,
        combatStep: opts.combatStep || null, combatIndex: opts.combatIndex || 0, infect, toxic,
        audioFacts: this.damageAudioFacts(src, p, n, opts, infect ? ['infect'] : []),
      });
      await this.emit('damageToPlayer', { src, player: p, n, combat: !!opts.combat, combatStep: opts.combatStep || null });
      await this.emitOracleDamage(oracleHit);
      if (!opts.deferSBA) await this.checkSBA();
      return n;
    }

    async damageCreature(src, target, n, opts = {}) {
      if (n <= 0 || target.zone !== 'battlefield' || target.phasedOut) return 0;
      if (!opts._damageReplacementsDone) {
        const replaced=await this.damageAfterReplacements(src,target,n,opts);
        if(typeof replaced==='number')return replaced;
        n=replaced.n;opts={...opts,_damageReplacementsDone:true};
      }
      if (!(n > 0)) { if (!opts.deferSBA) await this.checkSBA(); return 0; }
      const oracleHit=MTG.OracleV8DamageEvents?.capture(this,src,target,n,opts);
      this.recordDamageResult(src, target, n, opts);
      // CR 120.3: an animated battle or planeswalker is also a creature.
      // Its one damage event produces every applicable card-type result.
      const creature = target.is('Creature'), battle = target.is('Battle'), walker = target.is('Planeswalker');
      if (battle) this.removeCounters(target, 'defense', Math.min(n, target.counters.defense || 0));
      if (walker) this.removeCounters(target, 'loyalty', n);
      if (!creature && (battle || walker)) {
        this.lg(`${src ? src.name : 'Source'} deals ${n} damage to ${target.name}.`, 'dmg');
        await this.applyDamageLifelink(src,n,opts);
        target.meta._lastDamageVisual = { turn: this.turnNo, sourceId: src && src.iid || 0 };
        this.note('gameEffect', {
          kind: 'damage', targetKind: 'permanent', target, targetCard: target,
          source: src || null, amount: n, combat: !!opts.combat,
          combatStep: opts.combatStep || null, combatIndex: opts.combatIndex || 0,
          audioFacts: this.damageAudioFacts(src, target, n, opts),
        });
        await this.emit('dealtDamage', { src, target, n, combat: !!opts.combat });
      await this.emitOracleDamage(oracleHit);
        if (!opts.deferSBA) await this.checkSBA();
        return n;
      }
      if (src && src.iid !== undefined) {
        if (!target.meta._damageFrom || target.meta._damageFrom.turn !== this.turnNo) {
          target.meta._damageFrom = { turn: this.turnNo, ids: new Set() };
        }
        target.meta._damageFrom.ids.add(src.iid);
      }
      // per-controller iznosi štete ovom stvorenju u OVOM potezu (Grothama LTB draw)
      if (src && src.ctrl) {
        if (!target.meta._damageByCtrl || target.meta._damageByCtrl.turn !== this.turnNo) {
          target.meta._damageByCtrl = { turn: this.turnNo, by: {} };
        }
        target.meta._damageByCtrl.by[src.ctrl.idx] = (target.meta._damageByCtrl.by[src.ctrl.idx] || 0) + n;
      }
      // wither: šteta stvorenjima postaje -1/-1 counteri
      if(opts._oracleDamageRecipients&&target.is('Creature'))opts._oracleDamageRecipients.push({iid:target.iid,version:target.zoneVersion});
      const wither = this.damageSourceTrait(src,'wither',opts) || this.damageSourceTrait(src,'infect',opts) ||
        this.bf().some(x => x.def.allDamageWither);
      if (wither) {
        // Counters are a result of damage, so deathtouch still applies even
        // when the creature has no marked damage (CR 120.3d, 702.2b).
        if (this.damageSourceTrait(src,'deathtouch',opts)) {
          if (!target.deathtouched) audioDeathtouch.delete(target);
          if (damageAudioSource(src, opts)) audioDeathtouch.add(target);
          target.deathtouched = true;
        }
        await this.applyDamageLifelink(src,n,opts);
        this.lg(`${src ? src.name : 'Izvor'} nanosi ${n} štete (wither → -1/-1): ${target.name}.`, 'dmg');
        // Damage triggers see the event before its state-based deaths.
        await this.addM1(target, n, src ? src.ctrl : null, true);
        target.meta._lastDamageVisual = { turn: this.turnNo, sourceId: src && src.iid || 0 };
        this.note('gameEffect', {
          kind: 'damage', targetKind: 'permanent', target, targetCard: target,
          source: src || null, amount: n, combat: !!opts.combat, wither: true,
          infect: this.damageSourceTrait(src,'infect',opts),
          combatStep: opts.combatStep || null, combatIndex: opts.combatIndex || 0,
          audioFacts: this.damageAudioFacts(src, target, n, opts,
            this.damageSourceTrait(src,'infect',opts) ? ['infect'] : ['wither']),
        });
        await this.emit('dealtDamage', { src, target, n, combat: !!opts.combat });
      await this.emitOracleDamage(oracleHit);
        if (!opts.deferSBA) await this.checkSBA();
        return n;
      }
      target.damage += n;
      if (this.damageSourceTrait(src,'deathtouch',opts)) {
        if (!target.deathtouched) audioDeathtouch.delete(target);
        if (damageAudioSource(src, opts)) audioDeathtouch.add(target);
        target.deathtouched = true;
      }
      await this.applyDamageLifelink(src,n,opts);
      this.lg(`${src ? src.name : 'Izvor'} nanosi ${n} štete: ${target.name}.`, 'dmg');
      target.meta._lastDamageVisual = { turn: this.turnNo, sourceId: src && src.iid || 0 };
      this.note('gameEffect', {
        kind: 'damage', targetKind: 'permanent', target, targetCard: target,
        source: src || null, amount: n, combat: !!opts.combat,
        combatStep: opts.combatStep || null, combatIndex: opts.combatIndex || 0,
        audioFacts: this.damageAudioFacts(src, target, n, opts),
      });
      await this.emit('dealtDamage', { src, target, n, combat: !!opts.combat });
      await this.emitOracleDamage(oracleHit);
      if (!opts.deferSBA) await this.checkSBA();
      return n;
    }

    // -1/-1 counteri sa centralnim eventom ('m1Added') za Auntie Ool/Hapatra/Blowfly...
    async addM1(card, n, by, deferSBA, opts = {}) {
      if (n <= 0 || card.zone !== 'battlefield'||!this.canPutCountersV18(card,'-1/-1')) return;
      const placedV91=this.putCountersV91?await this.putCountersV91(card,'-1/-1',n,{by,effect:opts.effect!==false&&!this.v91CounterCost}):(this.addCounters(card,'-1/-1',n,false,by),n);
      await this.emit('m1Added', { card, n:placedV91, by, ctrl: card.ctrl });
      if (!deferSBA) await this.checkSBA();
    }

    async applyDamageReplacements(src, target, n, opts = {}) {
      const data = {src, target, n, combat: !!opts.combat, noncombat: !opts.combat,
        sourceSnapshot: opts._damageBatch?.snapshots?.get(src), batch: opts._damageBatch || this._oracleDamageBatch};
      data.sourceSnapshot=MTG.oracleDamageSourceSnapshotV66?.(this,src,data.sourceSnapshot||src?._oracleDamageSnapshot||(src instanceof CardInst?this.snapshot(src,false):null))||data.sourceSnapshot;
      const protectionSource=data.sourceSnapshot&&src&&(data.sourceSnapshot.colors||[]).join('')!==(src.colors||[]).join('')?
        Object.defineProperty(Object.create(src),'colors',{value:data.sourceSnapshot.colors}):src;
      const used = new Set(opts._appliedRedirects || []);
      const prevented = async (amount, recipient = data.target) => {
        if (!(amount > 0)) return;
        this.note('gameEffect', {kind: 'damagePrevented', target: recipient, amount, source: src});
        await this.emit('damagePrevented', {src, target: recipient,
          ...(recipient instanceof Player ? {player: recipient} : {}), n: amount, combat: data.combat});
      };
      const reflect = async (effect, amount, creaturesOnly = false) => {
        if (!(amount > 0) || !src) return;
        const recipient = effect.reflectToController ? src.ctrl
          : src.is?.('Creature') ? src : creaturesOnly ? null : src.ctrl;
        if (!recipient) return;
        // The effect's controller remains the controller of its damage source
        // even after the physical spell card has returned to its owner's zone.
        const reflectionSource = effect.sourceCard && effect.sourceCard.ctrl !== effect.who
          ? Object.defineProperty(Object.create(effect.sourceCard), 'ctrl', {value: effect.who})
          : effect.sourceCard || null;
        await this.damageAny(reflectionSource, recipient, amount, {combat: false, deferSBA: true});
      };
      while (data.n > 0) {
        const preventionAllowed = !opts.cantBePrevented && MTG.oracleDamageMayPreventV88?.(this,data)!==false && !this.untilEffects.some(e=>e.kind==='noDamagePrevention') && !this.bf().some(card => !card.cur?.abilitiesDisabled && (typeof card.def.damageCantBePrevented==='function'?card.def.damageCantBePrevented(this,card,data):card.def.damageCantBePrevented));
        data.preventionAllowed=preventionAllowed;
        const candidates = [];
        const add = entry => { if (!used.has(entry.key)) candidates.push(entry); };
        for(const handler of MTG.OracleV20?.handlers||[])for(const rule of handler.damageReplacementCandidates?.({g:this,data,opts,prevented})||[])add(rule);
        for(const rule of MTG.OracleV20Damage?.temporaryCandidates(this,data,opts)||[])add(rule);
        for(const permanent of this.bf())if(!permanent.cur?.abilitiesDisabled)for(const [index,rule]of(permanent.def.oracleDamageRedirectionsV19||[]).entries()){
          const host=this.byIid(permanent.attachedTo),from=rule.from==='controller'?permanent.ctrl:host;
          const recipient=rule.to==='self'?permanent:rule.to==='host'?host:host?.ctrl;
          if(MTG.oracleDamageMayRedirectV88?.(this,data)!==false&&data.target===from&&recipient&&recipient!==data.target&&(recipient instanceof Player?!recipient.lost:recipient.zone==='battlefield'&&!recipient.phasedOut))add({key:'redirect-v19:'+permanent.iid+':'+index,src:permanent,label:permanent.name+' — redirect damage',apply:async()=>{data.target=recipient;}});
        }
        for (const r of this.replacers('damage')) {
          if (r.prevent && !preventionAllowed || r.applies && !r.applies(this, data, r.src)) continue;
          add({key: 'permanent:' + r.key, src: r.src, label: r.label, apply: async () => {
            const before = data.n;
            data.n = await r.run(this, data, r.src);
            if (!Number.isFinite(data.n) || data.n < 0) throw new Error('Invalid damage replacement result');
            if (r.prevent || r.oraclePrevention) await prevented(before - data.n);
          }});
        }
        const affectedPlayer = data.target instanceof Player ? data.target : data.target?.ctrl || data.target?.owner;
        for (const effect of this.untilEffects.slice()) {
          const playerTarget = data.target instanceof Player;
          const toAffectedPlayer = effect.who === affectedPlayer;
          if (MTG.oracleDamageMayRedirectV88?.(this,data)!==false && (effect.kind === 'redirectToCreature' && playerTarget || effect.kind === 'redirectAllDamage') && toAffectedPlayer && effect.iid !== data.target.iid) {
            const recipient = this.byIid(effect.iid);
            if (recipient?.zone === 'battlefield' && (effect.zoneVersion === undefined || recipient.zoneVersion === effect.zoneVersion)) {
              add({key: effect, src: effect.sourceCard, label: 'Redirect damage to ' + recipient.name,
                apply: async () => { data.target = recipient; }});
            }
            continue;
          }
          if(effect.kind==='vnNextCombatDamage'&&effect.row.card===src&&effect.row.version===src.zoneVersion&&data.combat&&(!effect.usedEvent||effect.usedEvent===(opts._damageBatch||opts))){
            add({key:effect,src:effect.sourceCard,label:'Impulsive Maneuvers',apply:async()=>{effect.usedEvent=opts._damageBatch||opts;const before=data.n;if(effect.double)data.n*=2;else if(preventionAllowed){data.n=0;await prevented(before);}}});continue;
          }
          if (!preventionAllowed) continue;
          if(effect.kind==='oracleChosenSourcePrevention'&&MTG.OracleV8SourcePrevention.applies(this,effect,data)){
            add({key:effect,src:effect.sourceCard,label:effect.sourceCard.name+' — chosen source',apply:async()=>{
              const amount=await MTG.OracleV8SourcePrevention.prevent(this,effect,data);data.n-=amount;await prevented(amount);
            }});continue;
          }
          let all = false, reflectDamage = false, onlyCreatures = false, consume = false;
          if (effect.kind === 'preventNonElfCombat') all = data.combat && !!src?.is?.('Creature') && !src.hasSub('Elf');
          else if (effect.kind === 'preventAllCombat') all = data.combat;
          else if (effect.kind === 'preventCombatToPlayer') all = toAffectedPlayer && data.combat &&
            (playerTarget || effect.includePlaneswalkers && data.target.is?.('Planeswalker'));
          else if (effect.kind === 'preventToPlayer') {
            all = playerTarget && toAffectedPlayer;
            reflectDamage = !!effect.reflectCreatures; onlyCreatures = true;
          } else if (effect.kind === 'preventToCreature') all = !playerTarget && effect.iid === data.target.iid && (effect.zoneVersion === undefined || effect.zoneVersion === data.target.zoneVersion);
          else if (effect.kind === 'comeuppance') {
            all = toAffectedPlayer && (playerTarget || data.target.is?.('Planeswalker')) && !!src && src.ctrl !== affectedPlayer;
            reflectDamage = true;
          } else if (effect.kind === 'preventNextToPlayer') {
            all = playerTarget && toAffectedPlayer && (!effect.source || effect.source === src && (effect.sourceVersion === undefined || effect.sourceVersion === src.zoneVersion));
            reflectDamage = !!(effect.reflect || effect.reflectToController); consume = true;
          }
          if (all) {
            add({key: effect, src: effect.sourceCard, label: effect.sourceCard?.name || 'Prevent damage to ' + data.target.name, apply: async () => {
              const amount = data.n;
              data.n = 0;
              if (consume) { const index = this.untilEffects.indexOf(effect); if (index >= 0) this.untilEffects.splice(index, 1); }
              await prevented(amount);
              if(effect.c21Inkshield&&amount>0)await this.makeTokens(MTG.C21.inkling,effect.who,{n:amount});
              if (reflectDamage) await reflect(effect, amount, onlyCreatures);
            }});
          } else if (effect.kind === 'oracleDamagePrevention' && effect.run(this, data) < data.n) {
            add({key: effect, label: 'Prevent damage', apply: async () => {
              const before = data.n; data.n = effect.run(this, data); await prevented(before - data.n);
              if(effect.bomGainLife&&before>data.n)await this.gainLife(effect.bomGainLife,before-data.n,effect.sourceCard);
            }});
          } else if (effect.kind === 'oraclePreventNextAmount' && (effect.direction==='by'?effect.target?.iid===data.src?.iid:effect.target===data.target) && effect.zoneVersion === (effect.direction==='by'?data.src:data.target)?.zoneVersion && (!effect.combat||data.combat) && effect.remaining > 0) {
            add({key: effect, label: 'Prevent up to ' + effect.remaining + ' damage', apply: async () => {
              const amount = Math.min(data.n, effect.remaining);
              data.n -= amount; effect.remaining -= amount; await prevented(amount);
            }});
          }
        }
        if(data.target instanceof Player&&preventionAllowed&&this.isProtectedFrom(data.target,protectionSource))add({key:'c21PlayerProtection:'+data.target.idx,apply:async()=>{const amount=data.n;data.n=0;await prevented(amount);}});
        if (!(data.target instanceof Player)) {
          const permanent = data.target;
          if (preventionAllowed && this.isProtectedFrom(permanent, protectionSource)) add({
            key: 'protection:' + permanent.iid + ':' + permanent.zoneVersion, src: permanent, label: permanent.name + ' — protection',
            apply: async () => { const amount = data.n; data.n = 0; await prevented(amount); },
          });
          // CR 122.1c/615.12: one prevention effect regardless of the number
          // of shield counters. Its additional removal still happens when
          // damage cannot be prevented; finite prevention shields are not spent.
          if (permanent.counters?.shield > 0) add({
            key: 'shield:' + permanent.iid + ':' + permanent.zoneVersion, src: permanent, label: permanent.name + ' — shield counter',
            apply: async () => {
              this.removeCounters(permanent, 'shield', 1);
              if (preventionAllowed) { const amount = data.n; data.n = 0; await prevented(amount); }
              await this.emit('shieldRemoved', {card: permanent});
            },
          });
        }
        if (!candidates.length) break;
        const selected = await this.chooseReplacement(affectedPlayer, candidates, 'damage', data.n);
        used.add(selected.key);
        await selected.apply();
        for(const remainder of data.redirectRemainders||[])(opts._damageRedirectBranches||=[]).push({...remainder,opts:{...opts,_damageRedirectBranches:undefined,_appliedRedirects:[...used]}});
        data.redirectRemainders=undefined;
      }
      opts._damageFinalTarget = data.target;
      return data.n;
    }

    async damageAny(src, target, n, opts = {}) {
      if (target instanceof Player) return this.damagePlayer(src, target, n, opts);
      return this.damageCreature(src, target, n, opts);
    }

    async draw(p, n, srcCard, opts = {}) {
      const drawn = await MTG.OracleV8DrawReplacements.draw(this,p,n,srcCard,opts,this.drawOne.bind(this));
      if (drawn) this.lg(`${U.playerVerb(p, 'draw', 'draws')} ${drawn} ${drawn === 1 ? 'card' : 'cards'}.`, 'draw');
      this.note('hand', {p});
      return drawn;
    }

    async drawOne(p, srcCard, opts = {}) {
        if(MTG.OracleV8DrawReplacements.canDraw(this,p,srcCard,opts)===false)return null;
        if(p.turnState.drewThisTurn>=1&&this.bf().some(card=>!card.cur?.abilitiesDisabled&&card.def.oracleRulesV18?.includes('draw-limit')))return null;
        if (!p.library.length) { p.deckedOut = true; if(!opts.deferSBA)await this.checkSBA(); return null; }
        const c = p.library.pop();
        p.hand.push(c); c.zone = 'hand';
        p.turnState.drewThisTurn++;
        if (this.phase === 'draw' && this.turnPlayer === p) p.turnState._firstDrawDone = true;
        await MTG.OracleV8Miracle.onDraw(this,p,c);
        await this.emit('draw', { player: p, card: c, srcCard, nth: p.turnState.drewThisTurn });
        // Miracle is a draw-triggered alternative cast, not a permanent-zone
        // ability. Queue it directly while the freshly drawn card is in hand;
        // it will be put on the stack after the current object finishes
        // resolving, matching the normal trigger/priority path.
        if (this.turnNo > 0 && p.turnState.drewThisTurn === 1 && c.def.miracle && !c.def.oracleMiracle) {
          this.queueTrigger({
            src: c, ctrl: p, name: `Miracle ${c.def.miracle}`, opt: true,
            onlyIf: () => c.zone === 'hand',
            run: async ctx => {
              if (c.zone !== 'hand') return;
              ctx.g.lg(`${U.playerVerb(ctx.you, 'reveal', 'reveals')} ${c.name} for Miracle ${c.def.miracle}.`);
              await ctx.g.castSpell(ctx.you, c, {
                from: 'hand', alt: { altCostStr: c.def.miracle, speed: 'instant', miracle: true },
              });
            },
          });
        }
      return c;
    }

    async mill(p, n) {
      const milled = [];
      await this.withGraveyardEntryBatch(async () => {
        for (let i = 0; i < n && p.library.length; i++) {
          const c = p.library[p.library.length - 1];
          await this.move(c, 'graveyard');
          // Like the discard mark: the table names a milled card "MILLED", also
          // for a Live guest, who cannot see which cards were in the library.
          if (c.zone === 'graveyard' && c.meta) c.meta._milledZoneVersion = c.zoneVersion;
          milled.push(c);
        }
      });
      if (milled.length) {
        this.lg(`${U.playerVerb(p, 'mill', 'mills')} ${milled.length} ${milled.length === 1 ? 'card' : 'cards'}.`);
        await this.emit('cardsMilledV40', {player:p,cards:milled.slice()});
      }
      return milled;
    }

    async discard(p, cards, opts = {}) {
      let landsN = 0;
      const oracleBatch={cards:[]};
      const oracleDiscardCauseV20=!this._sbaRunning&&!this.zkAnnouncing?this.c1516Resolving?.ctrl:null;
      await this.withGraveyardEntryBatch(async () => {
        for (const c of cards) {
          if (c.zone !== 'hand' || !p.hand.includes(c)) continue;
          const wasLand = c.is('Land');
          const madness = this.vnMadnessCost?this.vnMadnessCost(c):c.def.madness;
          let destination = madness ? 'exile' : 'graveyard';
          const library = !opts.noReplacement && this.bf().find(source =>
            source.ctrl === p && source.def.discardToLibraryTop);
          if (library) {
            const choice = await p.controller.decide(this, {
              type: 'chooseOption',
              prompt: `${library.name}: put ${c.name} on top of your library instead of into your graveyard?`,
              options: [{ key: 'top', label: 'Put on top' }, { key: destination, label: madness ? 'Exile for madness' : 'Put in graveyard' }],
              aiHint: { kind: 'discardReplacement', card: c, source: library },
            });
            if (choice === 'top') destination = 'library';
          }
          await this.move(c, destination, {cycling:!!opts.cycling,oracleDiscardCauseV20,oracleDiscardPlayerV20:p});
          if (madness && destination === 'exile' && c.zone === 'exile') {
            const version = c.zoneVersion, owner = c.owner;
            this.queueTrigger({src:c,ctrl:owner,name:`Madness ${madness}`,run:async ctx=>{
              if(c.zone!=='exile'||c.zoneVersion!==version)return;
              const choice=await owner.controller.decide(ctx.g,{type:'chooseOption',prompt:`Cast ${c.name} for madness ${madness}?`,
                options:[{key:'yes',label:`Cast for ${madness}`},{key:'no',label:'Put in graveyard'}],aiHint:{kind:'pay',cost:madness,card:c}});
              if(choice==='yes'){
                const previous=ctx.g._madnessCasting;
                ctx.g._madnessCasting={card:c,player:owner,version,cost:madness};
                try{await ctx.g.castSpell(owner,c,{from:'exile',alt:{madness:true,altCostStr:madness,speed:'instant'}});}
                finally{ctx.g._madnessCasting=previous;}
              }
              if(c.zone==='exile'&&c.zoneVersion===version)await ctx.g.move(c,'graveyard');
            }});
          }
          if(MTG.OracleV8Mayhem)MTG.OracleV8Mayhem.noteDiscard(this,p,c);
          else c.meta._discardedTurn = this.turnNo; // legacy Mayhem definitions
          p.turnState.discardedN = (p.turnState.discardedN || 0) + 1;
          if (wasLand) landsN++;
          oracleBatch.cards.push(c);
          await this.emit('discarded', { player: p, card: c,oracleBatch,oracleDiscardCauseV20 });
        }
      });
      if (landsN) await this.emit('discardedLands', { player: p, n: landsN });
      if (cards.length) this.lg(`${U.playerVerb(p, 'discard', 'discards')} ${cards.length} ${cards.length === 1 ? 'card' : 'cards'}.`);
    }

    // Connive N draws and discards N cards as one instruction, then places a
    // counter for each nonland card discarded (SNC release notes, CR 701.47).
    async connive(card, n = 1) {
      const p = card.ctrl;
      if (!p || p.lost) return;
      if(!Number.isSafeInteger(n)||n<0)throw new Error('Invalid connive amount');
      const version=card.zoneVersion;
      await this.draw(p, n);
      const count=Math.min(n,p.hand.length),from=p.hand.slice();
      const pick=count?await p.controller.decide(this, {
        type: 'chooseCards', from, min: count, max: count, prompt: `Connive (${card.name}): odbaci`, aiHint: { kind: 'addlDiscard' },
      }):[];
      if(!Array.isArray(pick)||pick.length!==count||new Set(pick).size!==count||pick.some(chosen=>!from.includes(chosen)||!p.hand.includes(chosen)))throw new Error('Invalid connive discard');
      const nonland=pick.filter(chosen=>!chosen.is('Land')).length;
      if(pick.length)await this.discard(p, pick);
      if(nonland&&card.zone==='battlefield'&&card.zoneVersion===version)this.addCounters(card,'+1/+1',nonland);
      this.lg(`${card.name} connives.`);
      await this.emit('connive', { card, ctrl: p, n, discardedNonland:nonland });
    }

    canSacrifice(card) {
      return !!card && card.zone === 'battlefield' && !card.phasedOut && !(card.cur && card.cur.cantSacrifice);
    }

    async sacrifice(p, card, opts = {}) {
      if (!this.canSacrifice(card)) {
        if (card && card.zone === 'battlefield') this.lg(`${card.name} ne može biti žrtvovan.`);
        return false;
      }
      this.lg(`${U.playerVerb(p, 'sacrifice', 'sacrifices')} ${card.name}.`, 'sac');
      const snap=this.snapshot(card);
      await this.move(card, 'graveyard', {...opts, departureCause: 'sacrifice'});
      await this.emit('sacrificed', { player: p, card, snap });
      return true;
    }

    async sacrificeMany(p, cards) {
      const unique = [...new Set(cards)].filter(card => this.canSacrifice(card));
      if (!unique.length) return 0;
      // Jedna instrukcija "sacrifice X/them" je simultan događaj. Sačuvaj
      // kontrolore svih izvora kako bi LKI sposobnosti vidjele cijeli batch.
      const previous = this._simultaneousLeaveSources;
      const batch = unique.map(card => ({ card, ctrl: card.ctrl, snap:this.snapshot(card) }));
      this._simultaneousLeaveSources = previous ? previous.concat(batch) : batch;
      try {
        await this.withGraveyardEntryBatch(async () => {
          for (const card of unique) {
            const snapshot=batch.find(entry=>entry.card===card).snap,player=p||snapshot.ctrl;
            this.lg(`${U.playerVerb(player, 'sacrifice', 'sacrifices')} ${card.name}.`, 'sac');
            await this.move(card, 'graveyard', {departureCause: 'sacrifice'});
            await this.emit('sacrificed', { player, card, snap:snapshot });
          }
        });
      } finally {
        this._simultaneousLeaveSources = previous;
        MTG.StateTriggers?.settle(this);
        await this.returnOracleExiles();
      }
      return unique.length;
    }

    hasAutomaticRegenerationV82(card) {
      return card?.zone === 'battlefield' && !card.phasedOut && !card.faceDown &&
        !!card.def.oracleAutoRegenerateV82 && !card.cur?.abilitiesDisabled;
    }

    async destroy(card, opts = {}) {
      if (card.zone !== 'battlefield' || card.phasedOut) return false;
      if (MTG.C1719?.hasArmor(this,card) || this.hasAutomaticRegenerationV82(card)) {
        const version=card.zoneVersion;
        await this.destroyMany([card],opts);
        return card.zone!=='battlefield'||card.zoneVersion!==version;
      }
      if (card.kw('indestructible') && !opts.ignoreIndestructible) {
        this.lg(`${card.name} is indestructible — destroy is prevented.`);
        this.note('gameEffect', { kind: 'keyword', keyword: 'indestructible', state: 'prevented', card, target: card, source: opts.source || null });
        return false;
      }
      if ((card.counters['shield'] || 0) > 0 && !opts.ignoreIndestructible) {
        this.removeCounters(card, 'shield', 1);
        this.lg(`${card.name}: shield counter sprječava uništenje.`);
        await this.emit('shieldRemoved', { card });
        return false;
      }
      if (card.regenShield > 0 && !opts.noRegen && !MTG.oracleCantRegenerateV15?.(this,card)) {
        card.regenShield--;
        card.tapped = true; card.damage = 0; card.deathtouched = false;
        if (this.combat) this.removeFromCombat(card);
        this.lg(`${card.name} se regeneriše.`);
        await MTG.oracleRegeneratedV56?.(this,card);
        return false;
      }
      const destroyedSnapshotV74=this.snapshot(card),destroyedVersionV74=card.zoneVersion;
      await this.move(card, 'graveyard', {deferAuraStateActions:!!opts.deferAuraStateActions, departureCause: 'destroy'});
      if(card.zoneVersion!==destroyedVersionV74)await this.emit('destroyedV74',{card,snap:destroyedSnapshotV74,player:destroyedSnapshotV74.ctrl});
      return true;
    }

    async destroyMany(cards, opts = {}) {
      // "Destroy all" je simultan događaj: ko je indestructible/shielded ili
      // može regenerisati zaključava se prije nego prvi permanent napusti tablu.
      // Inače bi odlazak lorda/Spacecrafta usred petlje promijenio sudbinu
      // permanenata koji su bili zaštićeni u trenutku efekta.
      const unique = [...new Set(cards)].filter(card => card && card.zone === 'battlefield' && !card.phasedOut);
      const doomed = [];
      if (unique.some(card=>MTG.C1719?.hasArmor(this,card) || this.hasAutomaticRegenerationV82(card))) {
        const plan=await MTG.C1719.planDestruction(this,unique,opts);
        doomed.push(...plan.doomed);
        await MTG.C1719.applyDestructionPreventions(this,plan.actions);
      } else for (const card of unique) {
        if (card.kw('indestructible') && !opts.ignoreIndestructible) {
          this.lg(`${card.name} is indestructible — destroy is prevented.`);
          this.note('gameEffect', { kind: 'keyword', keyword: 'indestructible', state: 'prevented', card, target: card, source: opts.source || null });
          continue;
        }
        if ((card.counters['shield'] || 0) > 0 && !opts.ignoreIndestructible) {
          this.removeCounters(card, 'shield', 1);
          this.lg(`${card.name}: shield counter sprječava uništenje.`);
          await this.emit('shieldRemoved', { card });
          continue;
        }
        if (card.regenShield > 0 && !opts.noRegen && !MTG.oracleCantRegenerateV15?.(this,card)) {
          card.regenShield--;
          card.tapped = true; card.damage = 0; card.deathtouched = false;
          if (this.combat) this.removeFromCombat(card);
          this.lg(`${card.name} se regeneriše.`);
          await MTG.oracleRegeneratedV56?.(this,card);
          continue;
        }
        doomed.push(card);
      }
      const audioDepartures = doomed.map(card => ({card, version: card.zoneVersion}));
      const visualBatch = doomed.length >= 3;
      if (visualBatch) await this.stageBoardWipe(doomed, 'destroy', opts.source);
      const previous = this._simultaneousLeaveSources;
      const batch = doomed.map(card => ({ card, ctrl: card.ctrl, snap:this.snapshot(card) }));
      this._simultaneousLeaveSources = previous ? previous.concat(batch) : batch;
      try {
        await this.withGraveyardEntryBatch(async () => {
          for (const card of doomed) if (card.zone === 'battlefield') {
            const entry=batch.find(row=>row.card===card),version=card.zoneVersion;
            await this.move(card, 'graveyard', { suppressVisualEffect: visualBatch, deferAuraStateActions:!!opts.deferAuraStateActions, departureCause: 'destroy' });
            if(card.zoneVersion!==version)await this.emit('destroyedV74',{card,snap:entry.snap,player:entry.ctrl});
          }
        });
      } finally {
        this._simultaneousLeaveSources = previous;
        MTG.StateTriggers?.settle(this);
        await this.returnOracleExiles();
      }
      if (visualBatch) await this.resolveBoardWipe(audioDepartures);
      return doomed.length;
    }

    async exileCard(card) {
      if (card.zone === 'ceased') return;
      await this.move(card, 'exile');
    }

    async exileMany(cards, opts = {}) {
      // "Exile all" je, kao destroy-all, simultan događaj. Zaključavanje svih
      // izvora prije prvog move() čuva LTB/dies semantiku board wipea.
      const unique = [...new Set(cards)].filter(card => card && card.zone === 'battlefield');
      const audioDepartures = unique.map(card => ({card, version: card.zoneVersion}));
      const visualBatch = unique.length >= 3;
      if (visualBatch) await this.stageBoardWipe(unique, 'exile', null);
      const previous = this._simultaneousLeaveSources;
      const batch = unique.map(card => ({ card, ctrl: card.ctrl, snap:this.snapshot(card) }));
      this._simultaneousLeaveSources = previous ? previous.concat(batch) : batch;
      try {
        for (const card of unique) if (card.zone === 'battlefield') await this.move(card, 'exile', { ...opts, suppressVisualEffect: visualBatch });
      } finally {
        this._simultaneousLeaveSources = previous;
        MTG.StateTriggers?.settle(this);
        await this.returnOracleExiles();
      }
      if (visualBatch) await this.resolveBoardWipe(audioDepartures);
      return unique.length;
    }

    async bounceMany(cards) {
      const unique=[...new Set(cards)].filter(card=>card?.zone==='battlefield');
      // Move attached Auras first so moving their hosts cannot put them in
      // the graveyard while the same return-all event also includes them.
      unique.sort((a,b)=>Number(!!b.attachedTo)-Number(!!a.attachedTo));
      // Three or more returned at once (Cyclonic Rift, Evacuation) are staged
      // as the wipe they are. A player returning their own cards is not.
      const departures=unique.map(card=>({card,version:card.zoneVersion}));
      const resolving=this.c1516Resolving;
      const visualBatch=unique.length>=3&&!!resolving&&unique.some(card=>card.ctrl!==resolving.ctrl);
      if(visualBatch)await this.stageBoardWipe(unique,'bounce',null);
      const previous=this._simultaneousLeaveSources;
      const batch=unique.map(card=>({card,ctrl:card.ctrl,snap:this.snapshot(card)}));
      this._simultaneousLeaveSources=previous?previous.concat(batch):batch;
      try{for(const card of unique)if(card.zone==='battlefield')await this.move(card,'hand',{battlefieldSnapshot:batch.find(row=>row.card===card).snap,suppressVisualEffect:visualBatch});}
      finally{this._simultaneousLeaveSources=previous;MTG.StateTriggers?.settle(this);await this.returnOracleExiles();}
      if(visualBatch)await this.resolveBoardWipe(departures);
      return unique.length;
    }

    // The spell or ability that is resolving, as the table names it.
    resolvingSource() {
      const resolving = this.c1516Resolving;
      return resolving && (resolving.card || resolving.srcCard || resolving.ctx?.src) || null;
    }

    // After the cards of a staged wipe have left: how many really did (a
    // replaced move keeps its card), per controller, for the tally and the
    // spoken comment.
    async resolveBoardWipe(departures) {
      const gone = departures.filter(({card, version}) => card.zoneVersion !== version);
      const timing = this._boardWipeTiming || null;
      this._boardWipeTiming = null;
      this.note('gameEffect', {kind: 'boardWipeResolved', count: gone.length, audioFacts: {removedCount: gone.length}});
      await this.settleBoardWipe(timing);
    }

    recordCombatDestination(attacker) {
      const target = attacker.attacking;
      if (!this.combat || !target) return;
      (this.combat.defenders ||= new Map()).set(attacker, {
        target, zoneVersion: target.zoneVersion, controller: target.ctrl, protector: target.protector,
        wasPlaneswalker: !!target.is?.('Planeswalker'), wasBattle: !!target.is?.('Battle'),
        defendingPlayer: MTG.defendingPlayerV92(target),
      });
    }

    removeCombatDestination(attacker) {
      const target = attacker.attacking;
      if (!target || target.combatDestinationRemoved) return;
      const captured = this.combat?.defenders?.get(attacker);
      // CR 506.4c: retain attacking status and the original blocking seat,
      // while ceasing to attack any player, planeswalker, or battle.
      attacker.attacking = Object.freeze({
        combatDestinationRemoved: true, name: 'No attack destination',
        defendingPlayer: captured?.defendingPlayer || MTG.defendingPlayerV92(target),
        formerPlaneswalker: captured?.wasPlaneswalker ?? !!target.is?.('Planeswalker'),
        is: () => false,
      });
    }

    refreshCombatDestinations() {
      if (!this.combat) return;
      for (const attacker of this.combat.attackers) {
        const target = attacker.attacking;
        if (!(target instanceof CardInst || target instanceof Player)) continue;
        let captured = this.combat.defenders?.get(attacker);
        if (!captured || captured.target !== target) {
          this.recordCombatDestination(attacker); captured = this.combat.defenders.get(attacker);
        }
        if (target instanceof Player) continue;
        // CR 506.4e also covers the two possible surviving roles of a
        // permanent that was both a battle and a planeswalker.
        const retainsAttackedType = captured.wasBattle
          ? target.is('Battle') || captured.wasPlaneswalker && target.is('Planeswalker') && target.ctrl === captured.protector
          : captured.wasPlaneswalker && target.is('Planeswalker');
        if (target.zone !== 'battlefield' || target.phasedOut || target.zoneVersion !== captured.zoneVersion ||
            target.ctrl !== captured.controller || captured.wasBattle && target.protector !== captured.protector || !retainsAttackedType) {
          this.removeCombatDestination(attacker);
        }
      }
    }

    removeFromCombat(card, { creatureOnly = false } = {}) {
      const blockers = card.blockedBy.slice();
      if (this.combat) {
        if (!creatureOnly) for (const attacker of this.combat.attackers) {
          if (attacker.attacking === card) this.removeCombatDestination(attacker);
        }
        const ci = this.combat.attackers.indexOf(card);
        if (ci >= 0) this.combat.attackers.splice(ci, 1);
        this.combat.defenders?.delete(card);
        for (const a of this.combat.attackers) a.blockedBy = a.blockedBy.filter(b => b !== card);
      }
      card.attacking = null;
      card.blocking = null;
      card.blockedBy = [];
      card.wasBlocked = false;
      // CR 509.1g: a blocker stays blocking when all its attackers leave
      // combat. Use true rather than a former iid so a returning attacker's
      // new object cannot become its combat partner. Multi-block relations
      // remain authoritative in blockedBy, with one current iid when present.
      for (const blocker of blockers) blocker.blocking = this.combat?.attackers
        .find(attacker => attacker.blockedBy.includes(blocker))?.iid || true;
    }

    tap(card, { deferEvent = false, attackerDeclaration = false } = {}) {
      if (!card || card.zone !== 'battlefield' || card.phasedOut || card.tapped) return false;
      card.tapped = true;
      const firstThisTurn = card.meta._firstTappedTurn !== this.turnNo;
      if (firstThisTurn) {
        card.meta._firstTappedTurn = this.turnNo;
      }
      if (!deferEvent) void this.emit('becameTapped', { card, player: card.ctrl, firstThisTurn, attackerDeclaration });
      return true;
    }

    untap(card, { deferEvent = false } = {}) {
      if (!card || card.zone !== 'battlefield' || card.phasedOut || !card.tapped) return false;
      // A stun counter replaces any untap, including an effect outside the
      // untap step. An object that would not untap never loses a counter.
      if ((card.counters.stun || 0) > 0) {
        this.removeCounters(card, 'stun', 1);
        return false;
      }
      card.tapped = false;
      card.meta.oracleUntapEpoch=(card.meta.oracleUntapEpoch||0)+1;
      MTG.OracleV8Untap?.sourceUntapped(this,card);
      if (!deferEvent) void this.emit('becameUntapped', { card, player: card.ctrl });
      return true;
    }

    phaseOut(card, phaseInFor) {
      return this.phaseOutMany([card], phaseInFor).length > 0;
    }

    phaseOutMany(cards, phaseInFor, { deferRecalc = false } = {}) {
      const selected = new Set(cards.filter(card => card?.zone === 'battlefield' && !card.phasedOut));
      const all = [], visited = new Set();
      // CR 702.26h: selecting an attachment and its host in the same event
      // still phases the attachment indirectly, regardless of target order.
      const roots = [...selected].filter(card => {
        const seen = new Set([card]);
        for (let host = this.byIid(card.attachedTo); host && !seen.has(host); host = this.byIid(host.attachedTo)) {
          if (host.zone !== 'battlefield' || host.phasedOut) break;
          if (selected.has(host)) return false;
          seen.add(host);
        }
        return true;
      });
      const collect = (card, root, player) => {
        if (!card || card.zone !== 'battlefield' || card.phasedOut || visited.has(card)) return;
        visited.add(card); all.push(card); card.meta ||= {};
        // Keep only portable identities: a Player reference is discarded by
        // saved-state JSON and used to strand phased permanents after loading.
        card.meta.phaseInPlayer = player.idx;
        delete card.meta.phaseAfterDepartureReady;
        delete card.meta.phaseInFor;
        if (card !== root) card.meta.phaseIndirect = { iid: root.iid, zoneVersion: root.zoneVersion };
        else delete card.meta.phaseIndirect;
        const host = this.byIid(card.attachedTo);
        if (host) card.meta.phaseAttachment = { iid: host.iid, zoneVersion: host.zoneVersion };
        else delete card.meta.phaseAttachment;
        for (const iid of card.attachments || []) {
          const attachment = this.byIid(iid);
          if (attachment?.attachedTo === card.iid) collect(attachment, root, player);
        }
      };
      for (const root of roots) collect(root, root, phaseInFor || root.ctrl);
      for (const permanent of all) { permanent.meta.oraclePhaseEpoch=(permanent.meta.oraclePhaseEpoch||0)+1; permanent.phasedOut = true; this.removeFromCombat(permanent); }
      if (!all.length) return all;
      for (const root of roots) this.lg(`${root.name} phases out.`);
      if (!deferRecalc) { this.recalc(); this.note('phaseOut', { card: roots[0], cards: all }); }
      return all;
    }

    phaseInCandidates(player) {
      const phased = this.battlefield.filter(c => c.zone === 'battlefield' && c.phasedOut);
      const direct = phased.filter(c => !c.meta.phaseIndirect &&
        (c.meta.phaseAfterDepartureReady || !player.lost &&
          (c.meta.phaseInPlayer === player.idx || c.meta.phaseInFor === player)));
      return phased.filter(c => direct.includes(c) || direct.some(root =>
        c.meta.phaseIndirect?.iid === root.iid && c.meta.phaseIndirect.zoneVersion === root.zoneVersion));
    }

    phaseInFor(player, { returning = this.phaseInCandidates(player), deferRecalc = false } = {}) {
      for (const card of returning) {
        card.phasedOut = false;
        const remembered = card.meta.phaseAttachment;
        if (remembered) {
          const host = this.byIid(remembered.iid);
          // CR 702.26i/j: return attached only to the same battlefield object;
          // a blink is a new object. Neither case emits attachment events.
          if (host?.zone === 'battlefield' && host.zoneVersion === remembered.zoneVersion) {
            card.attachedTo = host.iid;
            if (!host.attachments.includes(card.iid)) host.attachments.push(card.iid);
          } else {
            if (host) host.attachments = host.attachments.filter(iid => iid !== card.iid);
            card.attachedTo = null;
          }
        }
        delete card.meta.phaseInFor;
        delete card.meta.phaseInPlayer;
        delete card.meta.phaseIndirect;
        delete card.meta.phaseAttachment;
        delete card.meta.phaseAfterDepartureReady;
      }
      if (returning.length) {
        this.lg(`${player.name}: ${returning.length} permanenta phases in.`);
        if (!deferRecalc) { this.recalc(); this.note('phaseIn', { player, cards: returning }); for(const card of returning)void this.emit('oraclePhasedInV17',{card,player:card.ctrl}); }
      }
      return returning;
    }

    departedPlayerTurnWouldBegin(player) {
      if (!player?.lost) return;
      // CR 702.26n: eligibility begins at the departed seat's next scheduled
      // turn, not at elimination or at the new controller's next turn. Keep
      // the portable marker until an actual (unskipped) untap occurs.
      for (const card of this.battlefield) if (card.zone === 'battlefield' && card.phasedOut &&
          !card.meta.phaseIndirect && (card.meta.phaseInPlayer === player.idx || card.meta.phaseInFor === player))
        card.meta.phaseAfterDepartureReady = true;
    }

    phaseDuringUntap(player) {
      // CR 702.26a: both sets are fixed before this simultaneous turn action.
      // Newly phased-out permanents must not return in the very same untap,
      // and a directly returning Aura is not newly swept out with its host.
      const returning = this.phaseInCandidates(player);
      const leaving = this.bf().filter(card => card.ctrl === player && card.kw('phasing'));
      const phased = this.phaseOutMany(leaving, undefined, { deferRecalc: true });
      this.phaseInFor(player, { returning, deferRecalc: true });
      if (phased.length || returning.length) {
        this.recalc();
        if (phased.length) this.note('phaseOut', { card: phased[0], cards: phased });
        if (returning.length) {this.note('phaseIn', { player, cards: returning });for(const card of returning)void this.emit('oraclePhasedInV17',{card,player:card.ctrl});}
      }
    }

    // ============================================================
    // Continuous effects — recalc
    // ============================================================
    replacers(event) {
      const out = [];
      for (const c of this.bf()) {
        if (c.cur && c.cur.abilitiesDisabled) continue;
        const reps = c.def.replace;
        if (!reps) continue;
        for (const [index, r] of reps.entries()) {
          if (r.event !== event) continue;
          if (r.cond && !r.cond(this, c)) continue;
          out.push({ ctrl: c.ctrl, src: c, run: r.run, applies: r.applies, oracleOperation: r.oracleOperation, label: r.label,
            key: c.iid + ':' + c.zoneVersion + ':' + index, n: r.n, prevent: !!r.prevent, oraclePrevention:!!r.oraclePrevention, opponents:!!r.opponents, playersV16:r.playersV16, priority: r.priority || 0 });
        }
      }
      out.sort((a, b) => a.priority - b.priority);
      return out;
    }

    grantCityBlessing(player){
      if(player.cityBlessing||this.bf().filter(card=>card.ctrl===player).length<10)return false;
      player.cityBlessing=true;this.lg(player.name+" gains the city's blessing.");this.note('cityBlessing',{player});return true;
    }

    exileForDepartedControl(cards) {
      // CR 800.4a/c is an immediate game rule, including phased permanents.
      // It cannot use an ordinary effect's phased-object exclusion, or wait
      // for a priority/SBA window. Auras left unattached receive normal SBAs.
      const before = this.bf().map(card => ({card, ctrl: card.ctrl, snap: this.snapshot(card)}));
      const visible = [];
      for (const card of cards) {
        if (card.zone !== 'battlefield') continue;
        const snap = this.snapshot(card), wasPhased = card.phasedOut;
        MTG.Mutate?.departed(this,card);
        if (!card.battlefieldLKI) card.battlefieldLKI = new Map();
        card.battlefieldLKI.set(card.zoneVersion, snap);
        this.lastResortDetach(card); this.removeFromCombat(card); this.remove(card);
        card.zoneVersion = (card.zoneVersion || 0) + 1;
        if (card.meta.faceDownDef) card.def = card.meta.faceDownDef;
        if (card.meta.characteristicOriginalDef) card.def = card.meta.characteristicOriginalDef;
        // Match ordinary zone changes: these pointers restore the departing
        // object's printed face once. Retaining a copied faceDownDef would
        // overwrite it again on a later exile-to-graveyard/hand transition.
        delete card.meta.faceDownDef; delete card.meta.faceDownKind;
        delete card.meta.characteristicOriginalDef;
        if (card.oracleFaces) {MTG.OracleV8Faces.setFace(card, 'front'); card.oracleTransformCount = 0;}
        card.isCopyOf = null; card.faceDown = false; card.phasedOut = false;
        card.damage = 0; card.deathtouched = false; card.regenShield = 0;
        card.tapped = false; card.sick = true; card.counters = {}; card.cur = null;
        for (const key of ['phaseInPlayer','phaseInFor','phaseIndirect','phaseAttachment','phaseAfterDepartureReady','oracleExileForDepartedControl']) delete card.meta[key];
        const prepared = this.byIid(card.meta.preparedCopy);
        if (prepared?.zone === 'exile') {this.remove(prepared); prepared.zone = 'ceased';}
        delete card.meta.preparedCopy; card.meta.prepared = false;
        card.zone = card.isToken ? 'ceased' : 'exile'; card.ctrl = card.owner;
        if (!card.isToken) card.owner.exile.push(card);
        if (!wasPhased) {
          snap.ctrl.turnState.permanentsLeftBattlefield = (snap.ctrl.turnState.permanentsLeftBattlefield || 0) + 1;
          visible.push({card, snap});
        }
        this.lg(`${snap.name} is exiled because its default controller left the game.`);
      }
      this.recalc();
      // emit collects/queues triggers synchronously; the resulting abilities
      // still wait for the normal next priority window.
      const prior = this._simultaneousLeaveSources;
      this._simultaneousLeaveSources = before;
      try {for (const row of visible) {
        const pending = this.emit('lto', {...row, from:'battlefield', to:'exile', oracleBatch: before});
        // Observe rejection immediately, then propagate it at the normal
        // awaited rules boundary instead of leaving a detached promise.
        (this._pendingRuleEvents ||= []).push(Promise.resolve(pending).then(() => null, error => ({error})));
      }}
      finally {this._simultaneousLeaveSources = prior;}
    }

    recalc() {
      const bf = this.bf();
      MTG.OracleV8Copies?.recalculate(this);
      MTG.OracleV8Control?.recalculate(this,bf);
      const controlExiles = this.battlefield.filter(card => card.zone === 'battlefield' && card.meta.oracleExileForDepartedControl);
      if (controlExiles.length) {this.exileForDepartedControl(controlExiles); return;}
      // pass 0: base
      for (const c of bf) {
        MTG.C1719?.flipDefinition?.(c);
        MTG.C1719?.textDefinition?.(c);
        const d = c.def;
        if(d.oracleEchoCost&&c.meta.oracleEchoController!==c.ctrl){c.meta.oracleEchoController=c.ctrl;c.meta.oracleEchoPending=true;}
        const cur = {
          types: d.types.slice(), subtypes: d.subtypes.slice(), super: (d.super || []).slice(),
          colors: MTG.WLM?.commanderColor(c) || (d.colorsOverride ? d.colorsOverride.slice() : U.colorsOfCost(d.cost || '')),
          kw: new KeywordSet(d.kws || []),
          power: 0, toughness: 0, basePower: 0, baseToughness: 0,
          cantAttack: false, cantBlock: false, cantUntap: false, blockOnlyFlying: false,
          cantSacrifice: false, mustAttack: false, mustBeBlocked: false, lure: false,
          assignByToughness: false, allCreatureTypes: !!d.changeling,
          allCreatureTypesFromOtherEffects: false, suppressPrintedChangeling: false,
          extraAbilities: [], extraTriggers: [], extraZoneReplacements: [], extraStaticAbilitiesV66: [], wardCost: d.ward || null, extraWards: [], extraMana: [], oracleNumericKeywordsV10: [], oracleHexproofV10: [],
          hexproof: false, shroud: false, cantBeBlockedBy: null, unblockable: false,
          protectionFrom: (d.protectionFrom || []).slice(),
          abilitiesDisabled: false, activationDisabled: false,
          attackTaxes: [], loyalty: c.counters['loyalty'] || 0,
        };
        if (d.power !== undefined) {
          cur.basePower = d.power === '*' ? 0 : parseInt(d.power, 10) || 0;
          cur.baseToughness = d.toughness === '*' ? 0 : parseInt(d.toughness, 10) || 0;
        }
        c.cur = cur;
        MTG.OracleV8Permanents?.applyBestowBase(c, cur);
      }
      // pass 0.5: dinamički tipovi (Spacecraft station-prag i sl.)
      for (const c of bf) {
        if (c.def.dynTypes) {
          for (const t of c.def.dynTypes(this, c) || []) if (!c.cur.types.includes(t)) c.cur.types.push(t);
        }
        // Crew: Vehicle postaje artifact creature do kraja poteza (CR 702.121c);
        // mora prije statics passa da anthemi/pumpe vide stvorenje.
        if (c.meta.crewedTurn === this.turnNo && c.hasSub('Vehicle') && !c.cur.types.includes('Creature')) {
          c.cur.types.push('Creature');
        }
        // Amass permanently adds the named race to the chosen Army. Preserve
        // that on the game object instead of mutating its shared printed def.
        for (const subtype of c.meta.addedSubtypes || []) {
          if (!c.cur.subtypes.includes(subtype)) c.cur.subtypes.push(subtype);
        }
      }
      // pass 1: type-changing + CDA + statics (timestamp order)
      const sorted = bf.slice().sort((a, b) => a.timestamp - b.timestamp);
      const abilityLayers=MTG.OracleV8AbilityLoss?.begin(this,bf,MTG.OracleV8LandTypes?.hasReplacements(this,bf));
      const inAbilityLayer=(timestamp,run)=>abilityLayers?abilityLayers.at(timestamp,run):run();
      const animations=this.untilEffects.filter(effect=>{
        if(!['oracleAnimation','oracleCharacteristics'].includes(effect.kind))return false;
        const card=bf.find(card=>card.iid===effect.iid&&card.zoneVersion===effect.zoneVersion);
        if(!card||effect.closedCounterDurationV60)return false;
        if(effect.requiresCounterV60&&!(card.counters[effect.requiresCounterV60]>0)){
          effect.closedCounterDurationV60=true;
          return false;
        }
        return true;
      });
      // Older printed scripts combine type/ability changes and base P/T in
      // phase 1. Capture their assignments so layer 7b can replay just P/T in
      // timestamp order alongside a resolving animation, without rerunning a
      // script's type changes or removing abilities for a second time.
      const legacyBaseWrites=[],captureBase=animations.some(effect=>effect.kind==='oracleAnimation')||!!abilityLayers?.records.length||sorted.some(card=>(card.def.statics||[]).some(effect=>effect.phase===7));
      let baseWriteTimestamp=null;
      const captureAbilityLoss=!!abilityLayers||sorted.some(card=>(card.def.statics||[]).some(effect=>effect.continuesAfterType));
      if(captureAbilityLoss)for(const card of bf){
        let disabled=card.cur.abilitiesDisabled;
        Object.defineProperty(card.cur,'abilitiesDisabled',{configurable:true,enumerable:true,get:()=>disabled,set:value=>{disabled=value;if(value&&baseWriteTimestamp!==null)card.cur.oracleAbilityLossTimestamp=baseWriteTimestamp;}});
      }

      if(captureBase)for(const card of bf)for(const [key,field]of [['basePower','power'],['baseToughness','toughness']]){
        let value=card.cur[key];
        Object.defineProperty(card.cur,key,{configurable:true,enumerable:true,get:()=>value,set:next=>{
          value=next;
          if(baseWriteTimestamp!==null)legacyBaseWrites.push({kind:'oracleLegacyBase',iid:card.iid,zoneVersion:card.zoneVersion,timestamp:baseWriteTimestamp,[field]:next});
        }});
      }
      for (const c of MTG.OracleV8LandTypes.typeRows(this,sorted.concat(animations,abilityLayers?.records||[],MTG.OracleV8LandTypes.records(this,bf)),bf)) {
        if(c.kind==='oracleLandTypes'){MTG.OracleV8LandTypes.change(bf.find(card=>card.iid===c.iid&&card.zoneVersion===c.zoneVersion),c);continue;}
        if(c.kind==='oracleAbilityLoss'){const card=bf.find(card=>card.iid===c.iid&&card.zoneVersion===c.zoneVersion);MTG.OracleV8AbilityLoss.change(card,c);continue;}
        if(c.kind==='oracleCharacteristics'){
          const card=bf.find(card=>card.iid===c.iid&&card.zoneVersion===c.zoneVersion);
          if(c.colors)card.cur.colors=c.retain?[...new Set(card.cur.colors.concat(c.colors))]:c.colors.slice();
          if(c.creatureType&&(card.cur.types.includes('Creature')||card.cur.types.includes('Kindred'))){
            if(!c.retain){
              card.cur.subtypes=card.cur.subtypes.filter(type=>!MTG.CREATURE_SUBTYPES.has(type));
              card.cur.allCreatureTypes=false;card.cur.allCreatureTypesFromOtherEffects=false;card.cur.suppressPrintedChangeling=true;
            }
            if(!card.cur.subtypes.includes(c.creatureType))card.cur.subtypes.push(c.creatureType);
          }
          continue;
        }
        if(c.kind==='oracleAnimation'){
          const card=bf.find(card=>card.iid===c.iid&&card.zoneVersion===c.zoneVersion);
          card.cur.types=c.retainTypes?[...new Set(card.cur.types.concat(c.types))]:c.types.slice();
          if(c.removeTypesV56)card.cur.types=card.cur.types.filter(type=>!c.removeTypesV56.includes(type));
          if(c.addSuperV20)card.cur.super=[...new Set(card.cur.super.concat(c.addSuperV20))];
          if(c.removeSuperV42)card.cur.super=card.cur.super.filter(type=>!c.removeSuperV42.includes(type));
          card.cur.subtypes=c.retainTypes?[...new Set(card.cur.subtypes.filter(type=>c.retainAllSubtypes||!(c.replaceCreatureSubtypes||c.subtypes.length&&c.types.includes('Artifact'))||!MTG.CREATURE_SUBTYPES.has(type)).concat(c.subtypes))]:c.subtypes.slice();
          if(c.removeSubtypesV60)card.cur.subtypes=card.cur.subtypes.filter(type=>!c.removeSubtypesV60.includes(type));
          if(c.removeTypesV56?.includes('Artifact')&&!card.cur.types.includes('Artifact'))card.cur.subtypes=card.cur.subtypes.filter(type=>!MTG.OracleV8Copies.artifactTypes.has(type));
          if(!c.retainAllSubtypes&&(c.replaceCreatureSubtypes||!c.retainTypes||c.subtypes.length&&c.types.includes('Artifact'))){
            card.cur.allCreatureTypes=false;card.cur.allCreatureTypesFromOtherEffects=false;card.cur.suppressPrintedChangeling=true;
          }
          if(c.allCreatureTypes){card.cur.allCreatureTypes=true;card.cur.allCreatureTypesFromOtherEffects=true;}
          if(c.colors!=null)card.cur.colors=c.retainColors?[...new Set(card.cur.colors.concat(c.colors))]:c.colors.slice();
          inAbilityLayer(c.timestamp,()=>{for(const keyword of c.keywords||[])card.cur.kw.add(keyword);});
          for(const keyword of c.removeKeywords||[])card.cur.kw.delete(keyword);
          continue;
        }
        const st = c.def.statics;
        if (!st || c.cur.oracleLandTypeAbilitiesRemoved) continue;
        for (const s of st) {
          if (s.cond && !s.cond(this, c)) continue;
          if (s.phase === 1 && s.apply) {
            baseWriteTimestamp=c.timestamp;
            try{inAbilityLayer(c.timestamp,()=>s.apply(this, c, bf));}finally{baseWriteTimestamp=null;}
          }
        }
      }
      MTG.OracleV8Soulbond?.observe(this);
      if(captureAbilityLoss)for(const card of bf)Object.defineProperty(card.cur,'abilitiesDisabled',{value:card.cur.abilitiesDisabled,writable:true,configurable:true,enumerable:true});
      // CR 305.6: land types supply abilities in layer four, before any
      // layer-six removal, independently of the type effect's timestamp.
      MTG.OracleV8LandTypes.stripPrinted(bf,abilityLayers);
      inAbilityLayer(-Infinity,()=>MTG.OracleV8LandTypes?.addIntrinsicMana(bf));
      abilityLayers?.apply();
      if(captureBase)for(const card of bf)for(const key of ['basePower','baseToughness'])Object.defineProperty(card.cur,key,{value:card.cur[key],writable:true,configurable:true,enumerable:true});
      // CDA power (Haughty Djinn etc.)
      for (const c of bf) {
        if(c.def.oracleCharacteristicPT&&c.cur.abilitiesDisabled)continue;
        if (c.def.cdaPower) c.cur.basePower = c.def.cdaPower(this, c);
        if (c.def.cdaToughness) c.cur.baseToughness = c.def.cdaToughness(this, c);
      }
      // Power/toughness setting (layer 7b) precedes buffs and counters.
      const baseEffects=sorted.concat(legacyBaseWrites,this.untilEffects.filter(effect=>['oracleBasePT','oracleAnimation','oracleAbilityLoss'].includes(effect.kind))).sort((a,b)=>a.timestamp-b.timestamp);
      for(const effect of baseEffects){
        if(effect.def){for(const staticEffect of effect.def.statics||[])if((!effect.cur.abilitiesDisabled||staticEffect.continuesAfterType)&&staticEffect.phase===7&&(!staticEffect.cond||staticEffect.cond(this,effect)))staticEffect.apply?.(this,effect,bf);continue;}
        const card=bf.find(card=>card.iid===effect.iid&&card.zoneVersion===effect.zoneVersion);
        if(card){
          // Some exchanges set toughness alone; preserve the other characteristic.
          if(effect.c21LoyaltyPT){card.cur.basePower=card.counters.loyalty||0;card.cur.baseToughness=card.counters.loyalty||0;}
          MTG.OracleV20Permanents?.applyDynamicPT(this,card,effect);
          if(effect.power!==undefined)card.cur.basePower=effect.power;
          if(effect.toughness!==undefined)card.cur.baseToughness=effect.toughness;
          // Animation abilities were applied with their timestamp above. A
          // later removal such as Lignify must not be undone by the P/T pass.
          if(!['oracleAnimation','oracleAbilityLoss'].includes(effect.kind))inAbilityLayer(effect.timestamp,()=>{for(const keyword of effect.keywords||[])card.cur.kw.add(keyword);});
        }
      }
      for (const c of bf) { c.cur.power = c.cur.basePower; c.cur.toughness = c.cur.baseToughness; }
      // pass 2: static buffs/grants
      for (const c of sorted) {
        const st = c.def.statics;
        if (!st) continue;
        for (const s of st) {
          if(c.cur.abilitiesDisabled&&!s.continuesAfterType)continue;
          if (s.cond && !s.cond(this, c)) continue;
          if ((!s.phase || s.phase === 2) && s.apply) inAbilityLayer(c.timestamp,()=>s.apply(this, c, bf));
        }
      }
      MTG.OracleV87?.applyStickerLayers(this,bf,inAbilityLayer,'stats');
      // emblems
      for (const p of this.players) for (const e of p.emblems) if (e.apply) inAbilityLayer(e.timestamp,()=>e.apply(this, p, bf));
      // Continuous abilities that function specifically from the graveyard
      // (Wonder and similar cards) are evaluated every recalc, so they also
      // see lands/permanents that entered before the source reached the yard.
      for (const player of this.players) for (const source of player.graveyard) {
        const statics = source.def.graveyardStatics || (source.def.graveyardStatic ? [source.def.graveyardStatic] : []);
        for (const effect of statics) {
          if (effect.cond && !effect.cond(this, source, player)) continue;
          if (effect.apply) inAbilityLayer(source.timestamp,()=>effect.apply(this, source, bf, player));
        }
      }
      MTG.recalculateOracleCipherV13?.(this,bf,inAbilityLayer);
      // equipment/aura grants
      for (const c of bf) {
        if(c.cur.abilitiesDisabled)continue;
        if (c.attachedTo) {
          const host = this.byIid(c.attachedTo);
          const grant = c.cur.attachGrant || c.def.attachGrant;
          if (host && host.zone === 'battlefield' && !host.phasedOut && grant) inAbilityLayer(c.timestamp,()=>grant(this, c, host));
        }
      }
      // pass 3: counters
      for (const c of bf) {
        if(c.hasSub('Equipment')&&(c.counters.hone||0)>0&&c.attachedTo){
          const host=this.byIid(c.attachedTo);
          if(host?.zone==='battlefield'&&!host.phasedOut&&host.is('Creature')&&host.attachments.includes(c.iid))host.cur.power+=c.counters.hone;
        }
        if (c.is('Creature')) {
          for(const [kind,n] of Object.entries(c.counters)){
            const stats=/^([+-]\d+)\/([+-]\d+)$/.exec(kind);
            if(stats){c.cur.power+=Number(stats[1])*n;c.cur.toughness+=Number(stats[2])*n;}
          }
        }
        // Keyword counters modify any permanent that can have the ability, not
        // only creatures.  Wakanda Forever! can put indestructible on an artifact
        // or land, and that counter must still stop destroy effects.
        for (const kwc of ['flying', 'haste', 'double strike', 'first strike', 'deathtouch', 'lifelink',
          'trample', 'vigilance', 'menace', 'reach', 'hexproof', 'shroud', 'indestructible','decayed']) {
          if ((c.counters[kwc] || 0) > 0) inAbilityLayer(c.meta.oracleCounterTimestamps?.[kwc]??c.timestamp,()=>c.cur.kw.add(kwc));
        }
      }
      MTG.OracleV8Untap?.recalculate(this,bf);
      // pass 4: until-EOT effects in timestamp order
      for (const e of this.untilEffects) {
        inAbilityLayer(e.oracleLayerTimestamp??e.timestamp,()=>{
        if(e.kind==='oracleSourcePump'){const card=bf.find(card=>card.iid===e.iid&&card.zoneVersion===e.zoneVersion);if(card){card.cur.power+=e.power;card.cur.toughness+=e.toughness;for(const keyword of e.keywords)card.cur.kw.add(keyword);}}
        if(e.kind==='oracleGrantedOperation'){
          const card=bf.find(card=>card.iid===e.iid&&card.zoneVersion===e.zoneVersion);
          if(card&&(!e.grantConditionV64||MTG.OracleV20.helpers.genericCondition(this,card,e.grantConditionV64,card.ctrl))){card.cur[e.field].push(...e.grants);for(const keyword of e.keywords)card.cur.kw.add(keyword);}
        }
        if(e.kind==='oracleCombatRestriction'){
          const card=bf.find(card=>card.iid===e.iid&&card.zoneVersion===e.zoneVersion);
          if(card)MTG.applyOracleCombatRestriction(this,card,e.restriction,this.players[e.controller]);
        }
        if (e.apply) e.apply(this, bf);
        });
      }
      MTG.OracleV20Permanents?.inheritAbilities(this,bf,inAbilityLayer);
      // CR 613.4d: switching is applied after all power/toughness modifiers,
      // including modifiers created later than the switch.
      for(const effect of this.untilEffects)if(effect.kind==='oraclePTSwitch'){
        const card=bf.find(card=>card.iid===effect.iid&&card.zoneVersion===effect.zoneVersion);
        if(card)[card.cur.power,card.cur.toughness]=[card.cur.toughness,card.cur.power];
      }
      // pass 5: per-card temp flags
      for(const c of sorted)if(!c.cur.abilitiesDisabled)for(const effect of c.def.statics||[])if(effect.phase===5&&(!effect.cond||effect.cond(this,c)))inAbilityLayer(c.timestamp,()=>effect.apply?.(this,c,bf));
      for (const c of bf) {
        if (c.meta.tempHaste || c.meta.oracleHaste) inAbilityLayer(c.meta.oracleHasteTimestamp??c.timestamp,()=>c.cur.kw.add('haste'));
        // Older card scripts used fast boolean flags while the shared keyword
        // path used `cur.kw`. Keep both representations coherent so legality,
        // visible badges and gained-keyword FX always describe the same state.
        if (c.cur.hexproof) inAbilityLayer(Infinity,()=>c.cur.kw.add('hexproof'));
        if (c.cur.shroud) inAbilityLayer(Infinity,()=>c.cur.kw.add('shroud'));
        if (c.meta.suspected) { c.cur.kw.add('menace'); c.cur.cantBlock = true; }
        if (c.cur.kw.has('defender')) {
          // Weathered Sentinels: "can attack players who attacked you last turn
          // as though it didn't have defender" — bez ovoga je recalc svejedno
          // postavljao cantAttack, pa karta nikad nije mogla napasti.
          const revenge = c.def.canAttackRevenge && !c.cur.abilitiesDisabled &&
            c.ctrl.opponents(this).some(player => (player.c1719PreviousTurnAttacks || []).includes(c.ctrl.idx));
          c.cur.cantAttack = c.cur.cantAttack ||
            (!c.meta.canAttackDefender && !c.cur.defenderCanAttack && !revenge);
        }
      }
      // Obavijesti samo kad se NOVA dodijeljena sposobnost/keyword pojavi.
      MTG.OracleV87?.applyStickerLayers(this,bf,inAbilityLayer);
      abilityLayers?.finish();
      for(const c of bf)for(const keyword of c.cur.keywordBansV18||[]){c.cur.kw.delete(keyword);if(keyword==='hexproof')c.cur.hexproof=false;}
      // Recalc se poziva cesto, pa se potpisi pamte na objektu karte da isti
      // stalni efekt ne proizvodi duplikate pri svakom osvjezavanju table.
      for (const c of bf) {
        const baseKeywords = new Set(c.def.kws || []);
        const features = [];
        for (const kw of c.cur.kw) if (!baseKeywords.has(kw)) features.push(`keyword: ${kw}`);
        for (const ability of c.cur.extraAbilities || []) {
          if (ability && ability.label) features.push(`ability: ${ability.label}`);
        }
        const previous = new Set(c.meta._grantedFeatureNotices || []);
        for (const feature of features) {
          if (!previous.has(feature)) {
            this.notifyEffect(`✨ ${c.name} gains ${feature}.`, { kind: 'abilityGrant', card: c, feature });
            if (feature.startsWith('keyword: ')) {
              const keyword = feature.slice(9);
              if (MTG.KEYWORD_VISUALS && MTG.KEYWORD_VISUALS[keyword]) {
                this.note('gameEffect', { kind: 'keyword', keyword, state: 'gained', card: c, target: c });
              }
            }
          }
        }
        c.meta._grantedFeatureNotices = features;
      }
      let newlyBlessed=false;
      for(const player of this.alivePlayers())if(!player.cityBlessing&&bf.some(card=>card.ctrl===player&&card.def.oracleAscend&&!card.cur.abilitiesDisabled))newlyBlessed=this.grantCityBlessing(player)||newlyBlessed;
      // CR 506.4: a creature that loses its type or becomes a battle leaves combat.
      // Check the completed type layers, including devotion and animation,
      // and remove the reciprocal links without unblocking its former foe.
      // A replacement preview temporarily includes a partially constructed
      // entrant. Kaito, for example, has no loyalty yet. Only a real board
      // change can sever combat links or invalidate the attacked permanent.
      if (!this._entryLayerPreview) {
        for (const card of bf) if ((!card.is('Creature') || card.is('Battle')) && (card.attacking || card.blocking !== null)) this.removeFromCombat(card, {creatureOnly: true});
        this.refreshCombatDestinations();
      }
      // dmgAmount se u borbi i u AI prognozama poziva desetine hiljada puta;
      // bez ovog spiska je svaki poziv skenirao cijelu tablu. Pamti se samo
      // članstvo (mijenja ga zone promjena, koja uvijek pokreće recalc), dok
      // se kontrolor čita uživo pri pozivu.
      this._toughnessCombatSources = bf.filter(card => card.def.toughnessCombatAll || card.def.toughnessCombatYours);
      const observesOracleDamage=trigger=>[].concat(trigger.on).some(event=>/^oracleDamage/.test(event));
      this._oracleDamageWatch=bf.some(card=>!card.cur.abilitiesDisabled&&(card.def.triggers||[]).concat(card.cur.extraTriggers||[]).some(observesOracleDamage))||this.players.some(player=>player.emblems.some(emblem=>(emblem.triggers||[]).some(observesOracleDamage)))||
        this.players.some(player=>['graveyard','exile','command','hand','library'].some(zone=>player[zone].some(card=>(card.def.triggers||[]).some(trigger=>trigger.zone===zone&&observesOracleDamage(trigger)))));
      if(newlyBlessed)this.recalc();
      MTG.StateTriggers?.refresh(this);
    }

    // ============================================================
    // Events & triggers
    // ============================================================
    collectTriggers(name, data) {
      const found = [];
      const seen = new Map();
      const consider = (card, zoneOK, ctrlOverride) => {
        const history=['dies','lto','sacrificed','destroyedV74','exploited','zkExiled','permanentUnattachedV20'].includes(name)?(data.card===card?data.snap:(this._simultaneousLeaveSources||[]).find(entry=>entry.card===card)?.snap||(data.snap?.attachedSources||[]).find(entry=>entry.card===card)?.snap):null;
        const disabled=history?history.abilitiesDisabled:card.cur?.abilitiesDisabled;
        const trigs=(disabled?[]:(history?.def || card.def).triggers||[]).concat(history?history.extraTriggers||[]:card.cur?.extraTriggers||[]);
        for (const t of trigs) {
          let cardSeen = seen.get(card);
          if (!cardSeen) { cardSeen = new Set(); seen.set(card, cardSeen); }
          if (cardSeen.has(t)) continue;
          if (t.on !== name) continue;
          const zone = t.zone || 'battlefield';
          if (!zoneOK(zone)) continue;
          const onceStamp=t.oncePerTurn?this.turnNo+':'+(history?.zoneVersion??card.zoneVersion):null;
          if (t.oncePerTurn && card.meta['_once_' + (t.onceKey||t.on)] === onceStamp) continue;
          if(t.oncePerObjectTriggerV53&&card.meta['_onceObjectV53_'+(t.onceKey||t.on)]===(history?.zoneVersion??card.zoneVersion))continue;
          try {
            if (t.filter && !t.filter(this, card, data)) continue;
            if (t.oncePerTurnOnUse && MTG.triggerActionUsed((history?.sourceMeta || card.meta)[t.oncePerTurnOnUse],
              this.turnNo, (typeof t.controller === 'function' ? t.controller(this, card, data) : t.controller) ||
                ctrlOverride || history?.ctrl || card.ctrl, history?.zoneVersion ?? card.zoneVersion)) continue;
          } catch (e) { continue; }
          cardSeen.add(t);
          found.push({ card, t, ctrlOverride, onceStamp, history });
        }
      };
      for (const c of this.bf()) consider(c, z => z === 'battlefield');
      // A cycling trigger belongs to the card cycled even if a discard
      // replacement put that card somewhere other than the graveyard.
      if (name === 'cycled' && data.card) consider(data.card, z => z === 'cycling-source', data.player);
      if (name === 'discarded' && data.card) consider(data.card, z => z === 'event-source-v20', data.player);
      if (name === 'cardLeftGraveyard' && data.card?.zone === 'hand') consider(data.card, z => z === 'hand', data.card.owner);
      // Fizička reprezentacija simultanog leave/dies događaja pomjera karte
      // jednu po jednu. Izvori iz cijelog batcha ipak ostaju dostupni preko LKI.
      if (name === 'dies' || name === 'lto' || name === 'sacrificed' || name === 'destroyedV74' || name === 'zkExiled') {
        for (const entry of (this._simultaneousLeaveSources || [])) {
          consider(entry.card, z => z === 'battlefield', entry.ctrl);
        }
        for(const entry of data.snap?.attachedSources||[])consider(entry.card,z=>z==='battlefield',entry.ctrl);
      }
      // dying/leaving card's own leave-triggers
      if ((name === 'dies' || name === 'lto' || name === 'sacrificed' || name === 'destroyedV74' || name === 'exploited' || name === 'permanentUnattachedV20') && data.card) {
        const dc = data.card;
        if (!this.bf().includes(dc)) {
          // The physical card has already reset to its owner outside the
          // battlefield. Its own leave/dies trigger is controlled by the
          // player who controlled the permanent immediately before it left.
          consider(dc, z => z === 'battlefield' || z === 'self', data.snap && data.snap.ctrl);
        }
      }
      // graveyard/exile/command zone triggers
      for (const p of this.players) {
        for (const c of p.graveyard) consider(c, z => z === 'graveyard');
        for (const c of p.exile) consider(c, z => z === 'exile');
        for (const c of p.command) consider(c, z => z === 'command');
      }
      // "When you cast this spell" — izvor je JOŠ na stacku, pa ga gornje petlje
      // ne vide. Bez ovoga Hydroid Krasis i slični nikad ne okinu.
      for (const so of this.stack) if (so.card) consider(so.card, z => z === 'stack');
      return found;
    }

    async emit(name, data) {
      if(name==='searchedLibrary'&&data?.player)data.player.turnState.oracleSearchedLibraryV57=true;
      MTG.OracleV20Permanents?.record(this,name,data);
      if(name==='blocks'&&data?.attacker&&data?.blocker){
        const remember=(card,other,key)=>{if(card.meta.oracleBlockHistoryV19?.turn!==this.turnNo||card.meta.oracleBlockHistoryV19.version!==card.zoneVersion)card.meta.oracleBlockHistoryV19={turn:this.turnNo,version:card.zoneVersion,blocks:[],blockedBy:[]};const snap=this.snapshot(other,false);card.meta.oracleBlockHistoryV19[key].push({iid:other.iid,version:other.zoneVersion,subtypes:snap.subtypes,super:snap.super,colors:snap.colors,changeling:snap.changeling});};
        remember(data.blocker,data.attacker,'blocks');remember(data.attacker,data.blocker,'blockedBy');
      }
      if(name==='sacrificed'&&data?.player)data.player.turnState.oracleSacrificedV19=(data.player.turnState.oracleSacrificedV19||0)+1;
      if(name==='cardLeftGraveyard'&&data?.card?.owner)data.card.owner.turnState.oracleGraveDeparturesV19=(data.card.owner.turnState.oracleGraveDeparturesV19||0)+1;
      // A blocker may leave before its triggered ability reaches the Stack.
      // Retain the battlefield incarnation at the event, not at resolution.
      if (name === 'becomesBlockedByCreature' && data?.blocker) {
        data = {...data, blockerSnapshot: this.snapshot(data.blocker)};
      }
      if(['dealtDamage','damageToPlayer'].includes(name)&&data?.n>0&&data.src?.meta){
        const source=data.src,record=source.meta.dealtDamageV9;
        if(!record||record.turn!==this.turnNo)source.meta.dealtDamageV9={turn:this.turnNo,players:[]};
        const player=name==='damageToPlayer'?data.player:data.target instanceof Player?data.target:null;
        if(player&&!source.meta.dealtDamageV9.players.includes(player.idx))source.meta.dealtDamageV9.players.push(player.idx);
      }
      MTG.C21Rules?.event(this,name,data||{});
      if(name==='cast')MTG.OracleV8Ripple?.onCast(this,data);
      MTG.StateTriggers?.settle(this);
      MTG.oracleV8RecordConditionEvent?.(this,name,data);
      if(this._damageEventQueue&&['dealtDamage','damageToPlayer','damagePrevented','shieldRemoved','lifeGain','lifeLost','countersPlaced','countersRemoved','plusAdded','m1Added','monarchChanged'].includes(name)){
        this._damageEventQueue.push({name,data});return;
      }
      const oracleBatch=data?.oracleBatch||(['dies','lto','sacrificed','destroyedV74'].includes(name)?this._simultaneousLeaveSources:null);
      if(oracleBatch&&['etb','dies','lto','sacrificed','destroyedV74','discarded'].includes(name)&&data?.card){
        const batches=this._oracleV9BatchEvents||(this._oracleV9BatchEvents=new WeakMap());
        let events=batches.get(oracleBatch);if(!events){events=[];batches.set(oracleBatch,events);}
        events.push({event:name,card:data.card,player:data.player,snap:data.snap||this.snapshot(data.card)});
        // The shared cohort finishes before any pending trigger resolves.
        // Store actual emitted events, including replacement destinations.
        data.oracleBatchEventsV9=events;
      }
      if(['etb','landfall'].includes(name)&&data?.card&&this.bf().some(source=>!source.cur?.abilitiesDisabled&&source.def.oracleEntryTriggerSuppressionV19?.some(type=>data.card.is(type))))return;
      if(MTG.OracleV20Permanents?.suppress(this,name,data))return;
      const found = this.collectTriggers(name, data || {});
      if(name==='upkeep')for(const card of this.bf())if(card.def.oracleEchoCost&&card.ctrl===data.player)card.meta.oracleEchoPending=false;
      for (const { card, t, ctrlOverride, onceStamp, history } of found) {
        if(t.oncePerBatch&&oracleBatch){
          const batches=this._oracleTriggerBatches||(this._oracleTriggerBatches=new WeakMap());
          let sources=batches.get(oracleBatch);if(!sources){sources=new Map();batches.set(oracleBatch,sources);}
          let triggers=sources.get(card);if(!triggers){triggers=new Map();sources.set(card,triggers);}
          const version=(this._simultaneousLeaveSources||[]).find(row=>row.card===card)?.snap.zoneVersion??card.zoneVersion;
          if(t.batchPerPlayer){
            // CR 603.2c: a singular player is a separate occurrence within
            // one event (for example, Gnome lands for different opponents).
            const stamp=version+':'+(data.ctrl||data.player||data.card?.ctrl).idx;
            let stamps=triggers.get(t);if(!stamps){stamps=new Set();triggers.set(t,stamps);}
            if(stamps.has(stamp))continue;
            stamps.add(stamp);
          }else{
            if(triggers.get(t)===version)continue;
            triggers.set(t,version);
          }
        }
        if (t.oncePerTurn) card.meta['_once_' + (t.onceKey||t.on)] = onceStamp;
        if(t.oncePerObjectTriggerV53)card.meta['_onceObjectV53_'+(t.onceKey||t.on)]=history?.zoneVersion??card.zoneVersion;
        const nativeTimes = Math.max(0, Number(typeof t.times === 'function'
          ? t.times(this, card, data || {})
          : (t.times === undefined ? 1 : t.times)) || 0);
        // Veyran doubles every permanent trigger caused by casting/copying an
        // instant or sorcery. Prowess lives on `castNonCreature`, Manaform on
        // `cast`, and other engines use castFirst/castSecond.
        let times = nativeTimes;
        const additional = [];
        const explainAdditional = (source, count) => {
          if (count > 0) additional.push({source: triggerOriginCard(source), count});
        };
        // Leave triggers look back at the battlefield immediately before
        // departure, including doublers that leave in the same instruction.
        // Reuse each view so filters can still distinguish "another" source.
        const triggerViews = new Map();
        const triggerView = (source, snap) => {
          if (!snap) return source;
          if (!triggerViews.has(source)) triggerViews.set(source, {
            ...snap, zone: 'battlefield', phasedOut: false, meta: snap.sourceMeta,
            cur: { abilitiesDisabled: snap.abilitiesDisabled },
            is: type => snap.types.includes(type),
            hasSub: type => snap.subtypes.includes(type) || snap.changeling && MTG.CREATURE_SUBTYPES.has(type),
            kw: keyword => snap.kw.includes(keyword),
          });
          return triggerViews.get(source);
        };
        const observedSource = triggerView(card, history);
        const doublingSources = new Map(this.bf().map(source => [source, {card: source}]));
        if (['dies','lto','sacrificed','destroyedV74','exploited','zkExiled','permanentUnattachedV20'].includes(name)) {
          for (const row of this._simultaneousLeaveSources || []) doublingSources.set(row.card, row);
          if (name === 'zkExiled') for (const row of data.oracleBatch || []) doublingSources.set(row.card, row);
          if (data.card && data.snap) doublingSources.set(data.card, {card: data.card, snap: data.snap});
        }
        const activeDoublers = [...doublingSources.values()].map(row => triggerView(row.card, row.snap))
          .filter(source => !source.cur?.abilitiesDisabled);
        const castOrCopyIS = data && data.isInstantSorcery &&
          (name === 'spellCopied' || name === 'targeted' || name === 'cast' || name.startsWith('cast'));
        const castOrCopyController = data && (data.player || data.ctrl || data.byPlayer);
        if (observedSource.zone==='battlefield' && castOrCopyIS && castOrCopyController === observedSource.ctrl) {
          const sources = activeDoublers.filter(v => v.def.doublesMagecraft && v.ctrl === observedSource.ctrl);
          times += nativeTimes * sources.length;
          for (const source of sources) explainAdditional(source, nativeTimes);
        }
        for (const doubler of activeDoublers) {
          if (observedSource.zone==='battlefield' && doubler.ctrl === observedSource.ctrl && doubler.def.doubleTriggerFilter &&
            doubler.def.doubleTriggerFilter(this, doubler, observedSource, name, data)) {
            times += nativeTimes;
            explainAdditional(doubler, nativeTimes);
          }
        }
        const otherAdditional = nativeTimes * (MTG.OracleV20Permanents?.additionalTriggers(this,card,name,data,history,t) || 0);
        times += otherAdditional;
        explainAdditional(null, otherAdditional);
        // Krang: draw-uzrokovani trigeri tvojih permanenata okidaju dodatni put
        if (observedSource.zone==='battlefield' && name === 'draw') {
          const sources = activeDoublers.filter(v => v.def.doubleDrawTriggers && v.ctrl === observedSource.ctrl);
          times += nativeTimes * sources.length;
          for (const source of sources) explainAdditional(source, nativeTimes);
        }
        // An explicit trigger limit also constrains additional-trigger effects.
        // A trigger for the first occurrence of an event can still be doubled.
        if (t.oncePerTurn && !t.firstTimeEachTurn || t.oncePerObjectTriggerV53) times = Math.min(1, times);
        const total = Math.ceil(times), nativeCount = Math.min(total, Math.ceil(nativeTimes));
        let additionalCount = total - nativeCount;
        const appliedAdditional = additional.flatMap(row => {
          const count = Math.min(additionalCount, Math.ceil(row.count));
          additionalCount -= count;
          return count > 0 ? [{source: row.source, count}] : [];
        });
        for (let i = 0; i < times; i++) {
          let remaining = i - nativeCount;
          const addedBy = appliedAdditional.find(row => {
            if (remaining < 0) return false;
            if (remaining < row.count) return true;
            remaining -= row.count; return false;
          });
          this.queueTrigger({
            src: card,
            triggerOrigin: {
              event: name, turn: this.turnNo, combat: !!data?.combat,
              combatStep: data?.combatStep || data?.step || null,
              source: triggerOriginCard(observedSource), cause: triggerOriginCard(data?.src || data?.card) || null,
              player: data?.player instanceof Player ? {index: data.player.idx, name: data.player.name} : null,
              amount: typeof data?.n === 'number' ? data.n : null,
              nativeCount, index: i + 1, total,
              additional: appliedAdditional, addedBy: addedBy?.source || null,
            },
            ...(history ? {sourceZoneVersion: history.zoneVersion, sourceMeta: history.sourceMeta,
              sourceCopying: history.copying, sourceCopyEpoch: history.copyEpoch,
              sourceAttachedTo: history.attachedTo, sourceAttachedToZoneVersion: history.attachedHostVersion} : {}),
            ctrl: typeof t.controller === 'function'
              ? t.controller(this, card, data || {})
              : (t.controller || ctrlOverride),
            name: t.desc || name, run: t.run, targets: t.targets, modes: t.modes,
            ...(t.backupV82 ? {backupV82:true} : {}),
            prepareTargets: t.prepareTargets,
            opt: t.opt, data, onlyIf: t.onlyIf, aiHint: t.aiHint, oncePerTurnOnUse: t.oncePerTurnOnUse,
          });
        }
      }
      // Emblemi nisu permanenti, ali njihove triggerovane sposobnosti i dalje
      // postoje u komandnoj zoni i moraju pratiti događaje u igri.
      for (const player of this.players) {
        for (const emblem of player.emblems || []) {
          for (const t of emblem.triggers || []) {
            if (t.on !== name || t.filter && !t.filter(this, emblem, data || {}, player)) continue;
            this.queueTrigger({
              src: emblem, ctrl: player, name: t.desc || name, run: t.run,
              targets: t.targets, prepareTargets: t.prepareTargets, opt: t.opt, data: data || {}, onlyIf: t.onlyIf,
            });
          }
        }
      }
      // delayed triggers
      const dl = this.delayed.filter(d => d.on === name && (!d.filter || d.filter(this, data, d)));
      for (const d of dl) {
        if (d.once !== false) this.delayed.splice(this.delayed.indexOf(d), 1);
        this.queueTrigger({ src: d.src, name: d.name || name, run: d.run, ctrl: d.ctrl, data, targets: d.targets, prepareTargets:d.prepareTargets, opt:d.opt,
          sourceZoneVersion:d.sourceZoneVersion,sourceMeta:d.sourceMeta,sourceUntapEpoch:d.sourceUntapEpoch,
          sourceTransformIid:d.sourceTransformIid,sourceTransformCount:d.sourceTransformCount,sourceTransformDelayed:d.sourceTransformDelayed,
          sourceDurationControlEpoch:d.sourceDurationControlEpoch,sourcePhaseEpoch:d.sourcePhaseEpoch,
          sourceCopying:d.sourceCopying,sourceCopyEpoch:d.sourceCopyEpoch });
      }
    }
    emitSync(name, data) { /* fire-and-forget for non-trigger notifications */ this.note(name, data || {}); }

    queueTrigger(tr) {
      // Capture at the event, before another action can blink the source or
      // change its controller. A new zone incarnation receives a new meta
      // object, while linked abilities retain the old object's records.
      if (tr.src instanceof CardInst) {
        if (tr.sourceZoneVersion === undefined) tr.sourceZoneVersion = tr.src.zoneVersion;
        if (tr.sourceMeta === undefined) tr.sourceMeta = tr.src.meta;
        if (tr.sourceCopying === undefined) tr.sourceCopying = !!tr.src.isCopyOf;
        if (tr.sourceCopyEpoch === undefined) tr.sourceCopyEpoch = tr.src.copyEpoch || 0;
        if(tr.sourceUntapEpoch===undefined)tr.sourceUntapEpoch=tr.src.meta.oracleUntapEpoch||0;
        if(tr.sourceDurationControlEpoch===undefined)tr.sourceDurationControlEpoch=tr.src.meta.oracleDurationControl?.epoch||0;
        if(tr.sourcePhaseEpoch===undefined)tr.sourcePhaseEpoch=tr.src.meta.oraclePhaseEpoch||0;
        if (tr.sourceAttachedTo === undefined) tr.sourceAttachedTo = tr.src.attachedTo;
        if (tr.sourceAttachedToZoneVersion === undefined) tr.sourceAttachedToZoneVersion = this.byIid(tr.sourceAttachedTo)?.zoneVersion ?? null;
        if (!tr.ctrl) tr.ctrl = tr.src.ctrl;
      }
      this.pendingTriggers.push(tr);
    }

    async flushRuleEvents() {
      while (this._pendingRuleEvents?.length) {
        const results = await Promise.all(this._pendingRuleEvents.splice(0));
        const failed = results.find(result => result?.error);
        if (failed) throw failed.error;
      }
    }

    async flushTriggers() {
      // CR 603.3/704.4: resolving instructions may create triggers, but
      // neither placing them nor checking SBAs interrupts the resolution.
      if (this._stackResolutionDepth) return 0;
      await this.flushRuleEvents();
      if (!this._sbaRunning) await this.checkSBA();
      MTG.StateTriggers?.settle(this);
      let stacked = 0;
      while (this.pendingTriggers.length) {
        const batch = this.pendingTriggers.splice(0, this.pendingTriggers.length);
        const previousPlacing=this._placingTriggers||[];
        this._placingTriggers=[...previousPlacing,...batch];
        try {
        // APNAP order: aktivni igrač stavlja svoje triggere prvi, zatim ostali.
        // Ako isti igrač kontroliše više simultanih triggera, on bira njihov
        // redoslijed na stacku (lista ide od dna ka vrhu).
        const order = this.apnapFrom(this.turnPlayer || this.players[0]);
        const controllerOf = tr => tr.ctrl || (tr.src && tr.src.ctrl) || this.players[0];
        for (const ctrl of order) {
          let group = batch.filter(tr => controllerOf(tr) === ctrl);
          if (group.length > 1 && ctrl.controller && ctrl.controller.decide) {
            const chosen = await ctrl.controller.decide(this, {
              type: 'orderTriggers', player: ctrl, triggers: group.slice(),
              prompt: 'Poredaj simultane triggere (dno stacka → vrh stacka)',
            });
            if (Array.isArray(chosen) && chosen.length === group.length && chosen.every(tr => group.includes(tr))) {
              group = chosen;
            }
          }
          // Copies of one trigger say how many there are, so their controller
          // can choose all the targets at once. Rules never read this.
          const copies = new Map();
          for (const tr of group) {
            const kind = `${tr.src?.name}|${tr.name}`;
            let matching = copies.get(kind);
            if (!matching) copies.set(kind, matching = []);
            matching.push(tr);
          }
          for (const same of copies.values()) if (same.length > 1) {
            const id = ++triggerBatchId;
            same.forEach((tr, index) => { tr.triggerBatch = { id, index, total: same.length }; });
          }
          for (const tr of group) {
            if (await this.resolveTriggerNow(tr)) stacked++;
            this._placingTriggers=this._placingTriggers.filter(item=>item!==tr);
            if (this.gameOver) return stacked;
          }
        }
        } finally { this._placingTriggers=previousPlacing; }
      }
      return stacked;
    }

    async resolveTriggerNow(tr) {
      // sigurnosni ventil: nijedna trigger petlja ne smije zamrznuti igru
      this._trigsThisTurn = (this._trigsThisTurn || 0) + 1;
      // Ventil protiv beskonačne petlje okidača, ne protiv velikog stola.
      // Stara granica od 800 se na kasnoj tabli dostizala legitimno (jedan
      // board wipe zna okinuti preko deset hiljada okidača), pa su se okidači
      // tiho prestajali dešavati usred poteza.
      if (this._trigsThisTurn > MTG.TRIGGER_LIMIT_PER_TURN) {
        if (this._trigsThisTurn === MTG.TRIGGER_LIMIT_PER_TURN + 1) {
          this.lg(`⚠️ More than ${MTG.TRIGGER_LIMIT_PER_TURN} triggered abilities in a single turn — the safety limit stops the rest so the game can continue.`, 'warn');
        }
        return;
      }
      const ctrl = tr.ctrl || (tr.src ? tr.src.ctrl : this.players[0]);
      if (ctrl.lost) return;
      const ctx = {
        g: this, src: tr.src, you: ctrl, data: tr.data, targets: [],
        ...(tr.triggerOrigin ? {triggerOrigin: tr.triggerOrigin} : {}),
        ...(tr.backupV82 ? {backupV82:true} : {}),
        ...(tr.triggerBatch ? {triggerBatch: tr.triggerBatch} : {}),
        // A triggered ability belongs to the exact source object that created
        // it. CardInst instances are reused across zones, so scripts that need
        // to re-check an intervening-if condition at resolution must also be
        // able to distinguish a permanent that left and later returned.
        sourceZoneVersion: tr.sourceZoneVersion ?? (tr.src instanceof CardInst ? tr.src.zoneVersion : null),
        sourceMeta: tr.sourceMeta ?? tr.src?.meta,
        sourceCopying: tr.sourceCopying,
        sourceCopyEpoch: tr.sourceCopyEpoch,
        oncePerTurnOnUse: tr.oncePerTurnOnUse,
        sourceUntapEpoch:tr.sourceUntapEpoch,sourceDurationControlEpoch:tr.sourceDurationControlEpoch,sourcePhaseEpoch:tr.sourcePhaseEpoch,
        // Attachment-triggered abilities may need last known information if
        // their Aura is removed in response. Snapshot the exact enchanted
        // battlefield object while the trigger is put on the Stack; reading
        // `src.attachedTo` later could instead observe a new object after a
        // leave-and-return sequence.
        sourceAttachedTo: tr.sourceAttachedTo ?? null,
        sourceAttachedToZoneVersion: tr.sourceAttachedToZoneVersion ?? null,
        // Obavezni trigger ne smije izgubiti Magic metu zbog društvenog
        // ugovora. Ako je jedina moguća meta zaštićena dogovorom, Magic pravilo
        // pobjeđuje, a diplomatija bilježi izuzetak bez krivice.
        diplomacyForcedTargeting: true,
      };
      if (tr.onlyIf && !tr.onlyIf(this, tr.src, tr.data, ctx)) return;
      // CR603.5: the ability goes on the Stack before its controller decides
      // whether to perform a may effect. Keeping the choice in ctx also gives
      // each copied trigger its own choice without replacing its run function.
      if(tr.opt)ctx.optionalTrigger={name:tr.name,aiHint:tr.aiHint};
      // Modalni trigger bira mod i mete dok se stavlja na stack, kao spell.
      // Ovo je bitno za "choose one" ETB sposobnosti: protivnici moraju vidjeti
      // i izabrani mod i mete prije nego što dobiju priority.
      let mode = null;
      if (tr.modes && tr.modes.list && tr.modes.list.length) {
        const randomMode=tr.modes.random?Math.floor(this.rnd()*tr.modes.list.length):null;
        const options = tr.modes.list.map((entry, index) => ({ entry, index }))
          .filter(({ entry, index }) => {
            if(entry.cond && !entry.cond(this,tr.src,tr.data||{},ctrl,tr))return false;
            if(randomMode!==null&&index!==randomMode)return false;
            const specs = typeof entry.targets === 'function'
              ? entry.targets(this, tr.src, tr.data || {})
              : entry.targets;
            return !(specs || []).some(spec => !spec.upTo &&
              this.legalTargets(spec, tr.src, ctrl, { allowForced: true }).length < (spec.min ?? spec.count ?? 1));
          })
          .map(({ entry, index }) => Object.assign({
            key: String(index), label: entry.label,
          }, entry.aiMeta || {}));
        if (!options.length) return;
        const picked = randomMode!==null?String(randomMode):await ctrl.controller.decide(this, {
          type: 'chooseOption', prompt: `${tr.src ? tr.src.name : ''}: izaberi mod`,
          options,
          data: tr.data,
          aiHint: Object.assign({ kind: 'mode', src: tr.src }, tr.modes.aiHint || {}),
        });
        const selectedKey=options.some(option=>option.key===picked)?picked:options[0].key;
        mode=Number(selectedKey);
        ctx.mode = mode;
      }
      // Mete mogu zavisiti od trigger podatka (npr. "za svakog protivnika"
      // ili Batrocov X), pa ih računamo kada trigger ide na stack.
      let targetSpecs = typeof tr.targets === 'function'
        ? tr.targets(this, tr.src, tr.data || {})
        : tr.targets;
      if (mode !== null) {
        const selectedTargets = tr.modes.list[mode].targets;
        targetSpecs = typeof selectedTargets === 'function'
          ? selectedTargets(this, tr.src, tr.data || {})
          : selectedTargets || null;
      }
      if (targetSpecs && targetSpecs.length) {
        // The trigger's own text lets a target chooser read what it does.
        if (!ctx.effectText) ctx.effectText = tr.desc || tr.name || '';
        const ok = await this.pickTargets(ctx, targetSpecs, tr.src, ctrl);
        if (!ok) return; // no legal targets → fizzle
        targetSpecs=ctx.boundTargetSpecs||targetSpecs;
      }
      const selectedMode = mode !== null ? tr.modes.list[mode] : null;
      const prepareTargets = selectedMode && selectedMode.prepareTargets || tr.prepareTargets;
      if (typeof prepareTargets === 'function') {
        const prepared = await prepareTargets(ctx);
        if (prepared === false) return;
        targetSpecs=ctx.boundTargetSpecs||targetSpecs;
      }
      ctx.targetIdentities ||= this.captureTargetIdentities(ctx.targets);
      // Crime se počini čim trigger cilja protivnika, njegov permanent, spell
      // ili kartu u njegovom groblju — ne tek na rezoluciji. Spellovi i
      // aktivirane sposobnosti imaju isti obračun u svojim cast/activate
      // putanjama; triggerima je ranije nedostajao.
      {
        const victims = new Set();
        for (const target of (ctx.targets || []).flat().filter(Boolean)) {
          if (target instanceof MTG.Player) {
            if (target !== ctrl) victims.add(target);
            continue;
          }
          const victim = target.zone === 'battlefield' || target.zone === 'stack'
            ? target.ctrl
            : target.owner || target.ctrl;
          if (victim && victim !== ctrl) victims.add(victim);
        }
        if (victims.size) await this.emit('crime', { player: ctrl, victims: [...victims] });
      }
      // put on stack as trigger — allow responses
      const so = {
        kind: 'trigger', name: (tr.src ? tr.src.name + ': ' : '') + (tr.name || 'trigger'),
        ctrl, ctx, run: tr.run || selectedMode?.run, targets: ctx.targets, srcCard: tr.src, targetSpecs: targetSpecs || null, mode,
        targetIdentities: ctx.targetIdentities,
        ...(tr.sagaChapter?{sagaChapter:tr.sagaChapter}:{}),
        ...(tr.siegeDefeatV92?{siegeDefeatV92:tr.siegeDefeatV92}:{}),
        ...(tr.oracleStateTrigger?{oracleStateTrigger:tr.oracleStateTrigger}:{}),
        ...(tr.oracleReflexive?{oracleReflexive:tr.oracleReflexive}:{}),
        damageDivision: ctx.damageDivision
          ? ctx.damageDivision.map(entry => Object.assign({}, entry)) : null,
      };
      MTG.C14?.targetStackObjects.set(ctx,so);
      if(tr.src instanceof CardInst){ctx.sourceTransformIid=tr.sourceTransformIid??tr.src.iid;ctx.sourceTransformCount=tr.sourceTransformCount??(tr.src.oracleTransformCount||0);ctx.sourceTransformDelayed=!!tr.sourceTransformDelayed;}
      this.stack.push(so);
      this.queueWardTriggers(so, ctx);
      this.note('stack', {});
      return true;
    }

    // ============================================================
    // Targeting
    // ============================================================
    isProtectedFrom(target, source, options) {
      if (!(target instanceof CardInst) || !target.cur || !source) return false;
      return (target.cur.protectionFrom || []).some(test =>
        !(options?.auraAttachment && test.auraExceptionSourceV9 === source && test.auraExceptionVersionV9 === source.zoneVersion) &&
        !(options?.attachmentCheckV66 && test.attachmentExceptionsV66?.some(row =>
          source === row.card && source.zoneVersion === row.zoneVersion &&
          target.iid === row.hostIid && target.zoneVersion === row.hostVersion && source.attachedTo === target.iid)) &&
        test(this, source, target));
    }

    legalTargets(spec, src, ctrl, opts = {}) {
      if(spec?.oracleAlternativesV18)return [...new Set(spec.oracleAlternativesV18.flatMap(branch=>this.legalTargets(branch,src,ctrl,opts)))];
      if (spec?.oracleBestow && src?.def?.bestowCost) src = MTG.OracleV8Permanents.bestowCastView(src);
      const out = [];
      const zone = spec.zone || 'battlefield';
      const finish = () => this.diplomacyFilterTargets
        ? this.diplomacyFilterTargets(out, spec, src, ctrl, opts)
        : out;
      const checkProt = (c) => {
        const ignoreHexproof=MTG.oracleIgnoreHexproofV67?.(this,ctrl,c)||MTG.oracleIgnoreHexproofV69?.(this,ctrl,c)||(MTG.OracleV20?.handlers||[]).some(handler=>handler.ignoreHexproof?.(this,ctrl,c)===true);
        if (!(c instanceof CardInst)) {
          // player target
          const p = c;
          if (spec.what === 'opponent' && p === ctrl) return false;
          if(this.isProtectedFrom(p,src,{targetingController:ctrl}))return false;
          for (const b of this.bf()) {
            if (!ignoreHexproof && (typeof b.def.playerHexproof === 'function' ? b.def.playerHexproof(this,b) : b.def.playerHexproof) && (!b.def.oraclePlayerHexproofOwnTurnV40 || this.turnPlayer === p) && !b.cur.abilitiesDisabled && b.ctrl === p && ctrl !== p) return false;
            if (b.def.playerShroudV9 && !b.cur.abilitiesDisabled && b.ctrl === p) return false;
          }
          if(this.untilEffects.some(effect=>effect.kind==='playerShroudV9'&&effect.who===p))return false;
          if (!ignoreHexproof && ctrl !== p && this.untilEffects.some(effect => effect.kind === 'playerHexproof' && effect.who === p)) return false;
          return true;
        }
        if(c.zone==='battlefield'&&c.cur?.oracleTargetRestrictionsV18?.some(test=>test(src,ctrl,{...opts,targetSpec:spec,isSpell:spec.oracleTargetActionV20==='spell'})))return false;
        if (!ignoreHexproof && zone === 'battlefield' && c.zone === 'battlefield' && c.ctrl !== ctrl) {
          if (c.cur.hexproof || c.kw('hexproof')) return false;
          if(c.cur.oracleHexproofV10?.some(test=>test(this,src)))return false;
        }
        if (c.zone === 'battlefield' && (c.cur.shroud || c.kw('shroud'))) return false;
        if (c.zone === 'battlefield' && this.isProtectedFrom(c, src)) return false;
        return true;
      };
      if (spec.what === 'player' || spec.what === 'opponent') {
        for (const p of this.alivePlayers()) {
          if (spec.what === 'opponent' && p === ctrl) continue;
          if (spec.filter && !spec.filter(this, p, ctrl, src)) continue;
          if (!checkProt(p)) continue;
          out.push(p);
        }
        return finish();
      }
      if (spec.what === 'any') { // creature, player, planeswalker, battle
        for (const p of this.alivePlayers()) {
          if (spec.filter && !spec.filter(this, p, ctrl, src)) continue;
          if (checkProt(p)) out.push(p);
        }
        for (const c of this.bf()) {
          if (!(c.is('Creature') || c.is('Planeswalker') || c.is('Battle'))) continue;
          if (spec.filter && !spec.filter(this, c, ctrl, src)) continue;
          if (!checkProt(c)) continue;
          out.push(c);
        }
        return finish();
      }
      if (zone === 'battlefield') {
        for (const c of this.bf()) {
          if (spec.filter && !spec.filter(this, c, ctrl, src)) continue;
          if (!checkProt(c)) continue;
          out.push(c);
        }
      } else if (zone === 'graveyard') {
        const pools = spec.anyGraveyard ? this.players : [ctrl];
        for (const p of pools) for (const c of p.graveyard) {
          if (spec.filter && !spec.filter(this, c, ctrl, src)) continue;
          out.push(c);
        }
      } else if (zone === 'stack') {
        for (const so of this.stack) {
          if (!spec.filter || spec.filter(this, so, ctrl, src)) out.push(so);
        }
      } else if (zone === 'exile') {
        for (const p of this.players) for (const c of p.exile) {
          // Face-down exiled cards have no public characteristics.
          if (c.faceDown || spec.filter && !spec.filter(this, c, ctrl, src)) continue;
          out.push(c);
        }
      }
      return finish();
    }

    captureTargetIdentity(target) {
      if (Array.isArray(target)) return target.map(item => this.captureTargetIdentity(item));
      if (target instanceof CardInst) {
        return { kind: 'card', iid: target.iid, zoneVersion: target.zoneVersion, controllerIdx: target.ctrl?.idx };
      }
      // Players retain identity for the game, while stack objects are already
      // validated by membership in `game.stack`; neither needs a zone stamp.
      return null;
    }

    captureTargetIdentities(targets) {
      return (targets || []).map(target => this.captureTargetIdentity(target));
    }

    cloneTargetIdentities(identities) {
      return (identities || []).map(identity => Array.isArray(identity)
        ? this.cloneTargetIdentities(identity)
        : identity ? Object.assign({}, identity) : null);
    }

    canChooseTargets(specs, src, ctrl, context = {}) {
      if (!specs?.length) return true;
      const ctx = {g: this, src, you: ctrl, ...context};
      const bound = context.bindTargets === false ? specs : specs.map(spec => typeof spec.bindOracleContext === 'function' ? spec.bindOracleContext(ctx) : spec);
      const minimum = spec => spec.min ?? (spec.upTo ? 0 : spec.count ?? 1);
      const sequential = bound.some(spec => spec.differentFromPrevious || spec.differentFromAllPrevious || spec.dependentFilter || spec.oracleGroupFilterV22);
      if (!sequential) return bound.every(spec => {
        const pool = this.legalTargets(spec, src, ctrl);
        if (spec.sameGraveyard) return minimum(spec) === 0 || pool.some(card =>
          pool.filter(candidate => candidate.owner === card.owner).length >= minimum(spec));
        return (spec.distinctCtrl ? new Set(pool.filter(card => card.ctrl).map(card => card.ctrl)).size + pool.filter(card => !card.ctrl).length : pool.length) >= minimum(spec);
      });
      // Separate target instructions may require different objects. Check a
      // complete assignment instead of counting the same sole creature for
      // both instructions (Curtains' Call). Independent large groups use the
      // fast count path above.
      const visit = (index, previous) => {
        if (index === bound.length) return true;
        const spec = bound[index];
        let pool = this.legalTargets(spec, src, ctrl);
        if (spec.dependentFilter) pool = pool.filter(card => spec.dependentFilter(this, card, previous, ctrl, src));
        const excluded = spec.differentFromAllPrevious ? previous.flat().filter(Boolean)
          : spec.differentFromPrevious ? [previous.at(-1)].flat().filter(Boolean) : [];
        pool = pool.filter(card => !excluded.includes(card));
        const min = minimum(spec), max = Math.min(pool.length, spec.count ?? 1);
        if (pool.length < min) return false;
        const choose = (start, picks, count) => {
          if (picks.length === count) return (!spec.oracleGroupFilterV22 || spec.oracleGroupFilterV22(this,picks,ctrl,src)) && visit(index + 1, previous.concat([(spec.count ?? 1) === 1 ? picks[0] : picks]));
          for (let i = start; i <= pool.length - (count - picks.length); i++) {
            if (spec.distinctCtrl && picks.some(card => card.ctrl === pool[i].ctrl)) continue;
            if (spec.sameGraveyard && picks.some(card => card.owner !== pool[i].owner)) continue;
            if (choose(i + 1, picks.concat(pool[i]), count)) return true;
          }
          return false;
        };
        for (let n = min; n <= max; n++) if (choose(0, [], n)) return true;
        return false;
      };
      return visit(0, []);
    }

    async pickTargets(ctx, specs, src, ctrl) {
      ctx.targets = [];
      ctx.targetIdentities = [];
      ctx.wardTargets = [];
      const targetedNow = [];
      const casting=ctx.so?.kind==='spell',castOptions=ctx.so?.castOpts||{},castDefinition=casting?this.castDefinition(src,castOptions):null;
      const castColors=casting?(castOptions.faceDownCast?[]:MTG.C1920?.castColors(this,src,castOptions)||(castDefinition.devoid?[]:src.colors)):null;
      ctx.boundTargetSpecs=specs.map(spec=>({...(typeof spec.bindOracleContext==='function'?spec.bindOracleContext(ctx):spec),oracleTargetActionV20:casting?'spell':'ability',...(casting?{oracleTargetColorsV20:castColors}: {})}));
      for (const [specIndex, spec] of ctx.boundTargetSpecs.entries()) {
        // A copied ability may choose a different opponent when it chooses
        // new targets. Start from the printed filter before binding that choice.
        if(spec.ownByDecisionPlayerV60&&spec.oracleDecisionPlayerBaseFilterV60)spec.filter=spec.oracleDecisionPlayerBaseFilterV60;
        let cands = this.legalTargets(spec, src, ctrl, { allowForced: !!ctx.diplomacyForcedTargeting });
        if (ctx.targetChoiceFilter) cands = cands.filter(candidate => ctx.targetChoiceFilter(candidate, ctx.targets.length));
        if (typeof spec.dependentFilter === 'function') {
          cands = cands.filter(candidate => spec.dependentFilter(this, candidate, ctx.targets, ctrl, src, ctx.targetIdentities));
        }
        if (spec.differentFromPrevious && ctx.targets.length) {
          const previous = ctx.targets[ctx.targets.length - 1];
          const excluded = new Set(Array.isArray(previous) ? previous : [previous]);
          cands = cands.filter(candidate => !excluded.has(candidate));
        }
        if (spec.differentFromAllPrevious && ctx.targets.length) {
          const excluded = new Set(ctx.targets.flat().filter(Boolean));
          cands = cands.filter(candidate => !excluded.has(candidate));
        }
        const min = spec.min !== undefined ? spec.min : (spec.upTo ? 0 : (spec.count ?? 1));
        const max = spec.count === Infinity ? cands.length : spec.count ?? 1;
        if (cands.length < min) return false;
        if (max === 0) { ctx.targets.push([]); ctx.targetIdentities.push([]); continue; }
        const targetHint=spec.aiHint?.goal==='counterTransferRecipient'?{...spec.aiHint,counterTransferSource:spec.aiHint.counterSourceTarget==='self'?src:[ctx.targets[spec.aiHint.counterSourceTarget]].flat()[0]}:spec.aiHint;
        const decisionPlayer=typeof spec.decisionPlayer==='function'?spec.decisionPlayer(this,ctx):spec.chooseByOpponent?await MTG.E.chooseOpponent(this,ctrl,{source:src,prompt:'Choose an opponent to choose '+(spec.prompt||'this target')}):(ctx.decisionPlayer||ctrl);
        if(!decisionPlayer)return false;
        if(spec.ownByDecisionPlayerV60){
          const printedFilter=spec.filter;
          spec.oracleDecisionPlayerBaseFilterV60=printedFilter;
          spec.filter=(game,candidate,controller,source)=>candidate.ctrl===decisionPlayer&&(!printedFilter||printedFilter(game,candidate,controller,source));
          cands=cands.filter(candidate=>candidate.ctrl===decisionPlayer);if(cands.length<min)return false;
        }
        // A physical CardInst may leave and return while the choice prompt
        // is open. Preserve the candidate incarnation before awaiting it.
        const candidateIdentities = new Map(cands.map(target => [target, this.captureTargetIdentity(target)]));
        const decision = await decisionPlayer.controller.decide(this, {
          type: 'chooseTargets', spec, candidates: cands, min: Math.min(min, cands.length), max,
          src, so: ctx.so || null, ability: ctx.ability || null, effectText: ctx.effectText || null, prompt: spec.prompt || 'Izaberi metu',
          targetStep: specIndex + 1, targetSteps: ctx.boundTargetSpecs.length,
          ...(ctx.triggerBatch && decisionPlayer === ctrl ? {triggerBatch: ctx.triggerBatch} : {}),
          previousTargets: ctx.targets.map(target => Array.isArray(target) ? target.slice() : target),
          // A "may" trigger still announces its required targets now. The
          // optional action is offered only when it resolves (CR 603.5); expose
          // that timing so the chooser does not look like a forced effect.
          ...(ctx.optionalTrigger ? { optionalEffect: {
            name: String(ctx.optionalTrigger.name || ctx.effectText || 'Optional effect'),
            choiceTiming: 'resolution',
          } } : {}),
          // Arena-style drag may suggest one exact target, but legality remains
          // authoritative here. A stale/illegal suggestion is simply omitted
          // and the ordinary target prompt continues unchanged.
          quickTarget: max === 1 && cands.includes(ctx.quickTargets?.[specIndex])
            ? ctx.quickTargets[specIndex] : undefined,
          aiHint: ctx.so && ctx.so.x !== undefined
            ? Object.assign({}, targetHint || {}, { x: ctx.so.x })
            : targetHint,
          cancelable: !!ctx.cancelable,
        });
        if (ctx.cancelable && decision && decision.kind === 'cancel') {
          ctx.cancelled = true;
          return false;
        }
        const picked = Array.isArray(decision) ? [...new Set(decision)] : [];
        if (picked.length < min || picked.length > max || picked.some(target => !cands.includes(target) ||
          !this.targetStillOk(target, spec, src, ctrl, ctx.targets, candidateIdentities.get(target),
            ctx.targetIdentities, {allowForced: !!ctx.diplomacyForcedTargeting}))) return false;
        if (ctx.diplomacyForcedTargeting && this.diplomacyHandleForcedTarget) {
          for (const target of picked) this.diplomacyHandleForcedTarget(ctrl, target, src, spec);
        }
        // "for any number of opponents/players ... that player controls" — najviše jedna meta po kontroloru
        if (spec.distinctCtrl) {
          const ctrls = picked.filter(t => t && t.ctrl).map(t => t.ctrl);
          if (new Set(ctrls).size !== ctrls.length) return false;
        }
        if(spec.sameGraveyard&&new Set(picked.map(c=>c.owner)).size>1)return false;
        if(spec.oracleGroupFilterV22&&!spec.oracleGroupFilterV22(this,picked,ctrl,src))return false;
        // Ward nije dodatni target/cast trošak. Ciljani spell ili ability prvo
        // normalno ide na stack; zatim Ward trigger ide iznad njega i tek na
        // svojoj rezoluciji traži plaćanje ili pokušava counterovati original.
        ctx.wardTargets.push(...this.captureWardTargets(picked, ctrl));
        for (const t of picked) if (t && (t.iid !== undefined || t instanceof Player || t.kind === 'spell' && t.card instanceof CardInst) && !targetedNow.includes(t)) targetedNow.push(t);
        if (max === 1) {
          ctx.targets.push(picked[0]);
          ctx.targetIdentities.push(candidateIdentities.get(picked[0]) || null);
        } else {
          ctx.targets.push(picked);
          ctx.targetIdentities.push(picked.map(target => candidateIdentities.get(target)));
        }
      }
      // 'targeted' — karte tipa Black Bolt reaguju kad ih neko cilja. Ranije ga
      // niko nije emitovao pa je okidač bio mrtav. Emituje se TEK kad su sve
      // mete izabrane: usred petlje bi okidač mogao promijeniti stanje table
      // dok se ostale mete još biraju.
      const isSpell = !!(ctx.so && ctx.so.kind === 'spell');
      const isActivatedAbility = !!ctx.isActivatedAbility;
      const isTriggeredAbility = !isSpell && !isActivatedAbility;
      const isInstantSorcery = isSpell && this.isInstantSorcerySpell(ctx.so);
      for (const t of ctx.suppressTargetEvents?[]:targetedNow) await this.emit('targeted', {
        card: t, byPlayer: ctrl, src, isSpell, isInstantSorcery,
        isActivatedAbility, isTriggeredAbility, ability: ctx.ability || null, so: ctx.so || null, targetContext:ctx,
      });
      return true;
    }

    grantWard(recipient, ward) {
      // Native grants preserve the first Ward's public legacy field while
      // every additional instance remains an independently triggered ability.
      const granted = {...ward};
      if (recipient.cur.wardCost) recipient.cur.extraWards.push(granted);
      else recipient.cur.wardCost = granted;
    }

    captureWardTargets(targets, controller) {
      const entries = [];
      for (const target of targets.flat()) {
        if (!(target instanceof CardInst) || target.ctrl === controller || !target.cur) continue;
        if((MTG.OracleV20?.handlers||[]).some(handler=>handler.suppressWard?.(this,target)===true))continue;
        const wards = [target.cur.wardCost, ...(target.cur.extraWards || [])];
        for (const [index, ward] of wards.entries()) if (ward) entries.push({
          target, ward: {...ward}, key: index, ctrl: target.ctrl,
          sourceZoneVersion: target.zoneVersion,
        });
      }
      return entries;
    }

    queueWardTriggers(stackObject, ctx) {
      if (!stackObject || !ctx || !ctx.wardTargets || !ctx.wardTargets.length) return;
      const seen = new Set();
      for (const entry of ctx.wardTargets) {
        const target = entry.target;
        const w = entry.ward;
        const key = target && `${target.iid}:${entry.key ?? 0}`;
        if (!target || seen.has(key)||(MTG.OracleV20?.handlers||[]).some(handler=>handler.suppressWard?.(this,target)===true)) continue;
        seen.add(key);
        this.queueTrigger({
          src: target,
          sourceZoneVersion: entry.sourceZoneVersion,
          ctrl: entry.ctrl || target.ctrl,
          name: w.labelV16?'Ward—'+w.labelV16:w.sacLegendary ? 'Ward—Sacrifice a legendary artifact or creature'
            : w.blight ? `Ward—Blight ${w.blight}` : w.discard ? 'Ward—Discard a card' : `Ward ${w.life ? `${w.life} life` : w.mana}`,
          data: { stackObject, payer: stackObject.ctrl, target, ward: w },
          run: async wardCtx => {
            const original = wardCtx.data.stackObject;
            if (!wardCtx.g.stack.includes(original)) return;
            if (original.kind === 'spell' && MTG.isUncounterable && MTG.isUncounterable(wardCtx.g, original)) {
              wardCtx.g.lg(`${original.name}: Ward cannot counter it.`);
              return;
            }
            const paid = await wardCtx.g.payWard(wardCtx.data.payer, wardCtx.data.target, wardCtx.data.ward, original);
            if (paid) return;
            // Countering removes the object now (CR 701.5), before any
            // other Ward trigger or response can inspect the Stack.
            if (original.kind === 'spell') {
              original.countered = true;
              original.counterSource = wardCtx.data.target;
            }
            await wardCtx.g.counterStackObject(original, {
              source: wardCtx.data.target,
              message: `${original.name}: Ward counters the ${original.kind === 'spell' ? 'spell' : 'ability'}.`,
            });
          },
        });
      }
    }

    async payWard(ctrl, target, wardOverride, stackObject = null) {
      const w = wardOverride || target.cur.wardCost;
      if(w.oraclePaymentV16)return MTG.oraclePayWardV16(this,ctrl,target,w.oraclePaymentV16);
      if (w.sacLegendary) {
        const pool = this.bf().filter(card => card.ctrl === ctrl && this.canSacrifice(card) &&
          (card.cur.super || []).includes('Legendary') && (card.is('Artifact') || card.is('Creature')));
        if (!pool.length) {
          this.lg(`${ctrl.name} cannot pay Ward—sacrifice a legendary artifact or creature.`);
          return false;
        }
        const picked = await ctrl.controller.decide(this, {
          type: 'chooseCards', from: pool, min: 0, max: 1,
          prompt: `Ward — sacrifice a legendary artifact or creature to target ${target.name}?`,
          aiHint: { kind: 'ward', target, payment: 'sacrificeLegendary', cards: pool },
        });
        if (!picked.length) return false;
        return this.sacrifice(ctrl, picked[0]);
      }
      if (w.blight) {
        const pool = this.creatures(ctrl);
        if (!pool.length) { this.lg(`${ctrl.name} cannot pay Ward—Blight (no creatures).`); return false; }
        const yes = await ctrl.controller.decide(this, {
          type: 'chooseOption', prompt: `Ward — put ${w.blight} -1/-1 counters on your creature to target ${target.name}?`,
          options: [{ key: 'yes', label: `Blight ${w.blight}` }, { key: 'no', label: 'Cancel' }],
          aiHint: { kind: 'ward', target, payment: 'blight', n: w.blight, stackObject },
        });
        if (yes !== 'yes') return false;
        const picked = await ctrl.controller.decide(this, {
          type: 'chooseCards', from: pool, min: 1, max: 1, prompt: `Blight ${w.blight}: choose your creature`, aiHint: { kind: 'blight', n: w.blight, source: target },
        });
        if (!picked.length) return false;
        await this.addM1(picked[0],w.blight,ctrl,false,{effect:false});
        return true;
      }
      if (w.life) {
        if(this.canPayLife?!this.canPayLife(ctrl,w.life):ctrl.life<w.life){this.lg(`${ctrl.name} cannot pay Ward—pay ${w.life} life.`);return false;}
        const yes = await ctrl.controller.decide(this, {
          type: 'chooseOption', prompt: `Ward — pay ${w.life} life to target ${target.name}?`,
          options: [{ key: 'yes', label: `Pay ${w.life} life` }, { key: 'no', label: 'Cancel' }],
          aiHint: { kind: 'ward', target },
        });
        if(yes==='yes')return !!await this.payLifeV92(ctrl,w.life,{source:target,reason:'ward'});
        return false;
      }
      if(w.discard){
        const pool=ctrl.hand.slice();
        if(!pool.length){this.lg(`${ctrl.name} cannot pay Ward—discard a card.`);return false;}
        const picked=await ctrl.controller.decide(this,{type:'chooseCards',from:pool,min:0,max:1,
          prompt:`Ward — discard a card to target ${target.name}?`,aiHint:{kind:'ward',target,payment:'discard',cards:pool}});
        const card=Array.isArray(picked)&&picked.length===1&&pool.includes(picked[0])?picked[0]:null;
        if(!card)return false;
        await this.discard(ctrl,[card]);
        return card.zone!=='hand';
      }
      const cost = U.parseCost(w.mana);
      if (!this.canPayMana(ctrl, cost)) { this.lg(`${ctrl.name} cannot pay ward for ${target.name}.`); return false; }
      const yes = await ctrl.controller.decide(this, {
        type: 'chooseOption', prompt: `Ward — pay ${w.mana} to target ${target.name}?`,
        options: [{ key: 'yes', label: `Pay ${w.mana}` }, { key: 'no', label: 'Cancel' }],
        aiHint: { kind: 'ward', target },
      });
      if (yes !== 'yes') return false;
      const ok = await this.payMana(ctrl, cost, null);
      return ok;
    }

    // ============================================================
    // State-based actions
    // ============================================================
    async checkSBA() {
      // A win during resolution ends the game before the next SBA pass.
      if (this.gameOver || this._stackResolutionDepth) return;
      if (this._sbaRunning) { this._sbaAgain = true; return; }
      this._sbaRunning = true;
      try {
        let any = true;
        let guard = 0;
        while (any && guard++ < 30) {
          any = false;
          this.recalc();
          // CR 704.5z: start your engines initializes the designation as an
          // SBA, including when control changes or the ability is restored.
          for(const card of this.bf())if(card.def.oracleStartEnginesV10&&!card.cur.abilitiesDisabled&&card.ctrl.counters.speed===undefined){
            card.ctrl.counters.speed=1;this.note('speed',{player:card.ctrl,value:1});any=true;
          }
          // Determine simultaneous losses before any departing player's
          // permanents remove a "can't lose" effect (CR 704.3). In particular,
          // an opponent protected by Abyssal Persecutor can win when its
          // controller leaves, before another state-based action is checked.
          const playerLosses = [];
          for (const p of this.apnapFrom(this.turnPlayer || this.players[0])) {
            if (p.lost) continue;
            let dead = false, why = '';
            if (p.life <= 0&&!MTG.OracleV20Rules?.survivesZero(this,p)) { dead = true; why = 'life reached 0'; }
            if ((p.poison || 0) >= 10) { dead = true; why = 'ten poison counters'; }
            if (p.deckedOut) { dead = true; why = 'empty library'; }
            // 903.10a: 21 štete od ISTOG komandera. Kućno pravilo može tražiti zbir partnera.
            if (this.format !== 'standard' && this.houseRules && this.houseRules.sumPartnerDamage) {
              const byOwner = {};
              for (const q of this.players) for (const c of q.commanders) byOwner[c.iid] = q.idx;
              const tot = {};
              for (const [iid, dmg] of Object.entries(p.commanderDamage)) {
                const k = byOwner[iid] !== undefined ? 'p' + byOwner[iid] : iid;
                tot[k] = (tot[k] || 0) + dmg;
              }
              for (const k in tot) if (tot[k] >= 21) { dead = true; why = 'commander damage (21+, house rule: combined partner damage)'; }
            } else if (this.format !== 'standard') {
              for (const [iid, dmg] of Object.entries(p.commanderDamage)) {
                if (dmg >= 21) { dead = true; why = 'commander damage (21+)'; }
              }
            }
            if (dead && (!this.canLoseGame || this.canLoseGame(p))) playerLosses.push({player: p, why});
          }
          // Replacement effects apply before the simultaneous departures.
          // A donated Golden Throne must still protect its controller even
          // when its owner is another player leaving in this same event.
          const departures = [];
          for (const loss of playerLosses) {
            if (await this.playerLoses(loss.player, loss.why, {stateBasedLoss: true, prepareLoss: true})) departures.push(loss);
            any = true;
          }
          for (const {player, why} of departures)
            await this.playerLoses(player, why, {stateBasedLoss: true, replacementsChecked: true, deferGameOver: true});
          if (playerLosses.some(({player}) => player.lost)) this.checkGameEndAfterPlayerLoss();
          if (this.gameOver) return;
          if (await this.performPermanentStateBasedActions()) any = true;
        }
      } finally {
        this._sbaRunning = false;
        if (this._sbaAgain) { this._sbaAgain = false; await this.checkSBA(); }
      }
    }

    async performPermanentStateBasedActions() {
      // CR 704.3/704.8: decide the complete pass from one game state, then
      // perform it simultaneously. In particular counter cancellation must
      // not erase Undying/Persist LKI, and a dying lord or death-trigger source
      // must not change later members of this same pass.
      const battlefield = this.bf();
      const moves = new Map(), reasons = new Map(), preventions = [], counterPairs = [], detach = [], ceaseBestow = [];
      const deathtouchChecks = [];
      const armorDestructions = [], armorPreventions = [];
      const commanderMoves = [];
      // CR 903.9a/704.6d: make all owners' choices against the same pass,
      // in APNAP order, before moving any selected commander. Declining
      // consumes this entry's opportunity; a later new entry offers again.
      for (const owner of this.apnapFrom(this.turnPlayer || this.players[0])) {
        for (const card of [...owner.graveyard, ...owner.exile]) {
          const entry = card.meta.commanderZoneEntry;
          if (!card.commander || !entry || entry.zone !== card.zone || entry.version !== card.zoneVersion) continue;
          delete card.meta.commanderZoneEntry;
          const reminder = entry.returnName
            ? ` Keep it in ${entry.zone === 'graveyard' ? 'the graveyard' : 'exile'} to let ${entry.returnName} return it${entry.returnWhen ? ' ' + entry.returnWhen : ''}. Choosing Command zone prevents that return.` : '';
          const choice = await owner.controller.decide(this, {
            type: 'chooseOption', prompt: `${card.name}: return it to the command zone?${reminder}`,
            options: [{key: 'cz', label: 'Command zone'}, {key: 'stay', label: entry.zone === 'graveyard' ? 'Graveyard' : 'Exile'}],
            aiHint: {kind: 'commanderZone', card, toZone: entry.zone, graveyardReturn: entry.zone === 'graveyard' && !!entry.returnName,
              pendingReturn: !!entry.returnName && entry.returnCertain !== false},
          });
          if (choice === 'cz') commanderMoves.push({card, zone: entry.zone, version: entry.version});
        }
      }
      for (const card of battlefield) {
        const pairs = Math.min(card.counters['+1/+1'] || 0, card.counters['-1/-1'] || 0);
        if (pairs) counterPairs.push({card, pairs});
        if (card.is('Creature')) {
          if (card.toughness <= 0) {
            moves.set(card, 'graveyard');
            reasons.set(card, `${card.toughness} toughness`);
          }
          else if (card.damage > 0 && card.damage >= this.lethalDamageThreshold(card) && MTG.oracleDamageLethalAllowedV88?.(this,card)!==false || card.deathtouched) {
            deathtouchChecks.push(card);
            reasons.set(card, card.deathtouched ? 'deathtouch damage' :
              `lethal damage: ${card.damage} marked, ${this.lethalDamageThreshold(card)} required`);
            if (card.kw('indestructible')) {
              // Marked damage remains until cleanup. Deathtouch only checks
              // damage since the previous SBA check (CR 704.5h).
            } else if (MTG.C1719?.hasArmor(this,card) || this.hasAutomaticRegenerationV82(card)) armorDestructions.push(card);
            else if (card.regenShield > 0 && !MTG.oracleCantRegenerateV15?.(this,card)) preventions.push({card});
            else moves.set(card, 'destroy');
          }
        }
        if(card.is('Battle')&&(card.counters.defense||0)<=0&&!MTG.OracleV92Battles?.pending(this,card))moves.set(card,'graveyard');
        if (card.is('Planeswalker') && (card.counters.loyalty || 0) <= 0 && !card.cur.zeroLoyaltySurvivesV45) moves.set(card, 'graveyard');
        const subs = card.cur.subtypes || card.def.subtypes || [];
        if (subs.includes('Aura')) {
          const player = card.meta?.cursedPlayer;
          const host = card.attachedTo ? this.byIid(card.attachedTo) : null;
          const spec = card.meta?.oracleBestowTarget || card.def.auraTarget?.[0];
          const legal = MTG.WLM?.reanimationAuraLegal?.(this,card,host) ?? (player instanceof Player ? !player.lost&&!this.isProtectedFrom(player,card,{attachmentCheckV66:true}) : host && host.zone === 'battlefield' &&
            (!spec?.filter || spec.filter(this, host, card.ctrl, card)) && !card.is('Creature') && !this.isProtectedFrom(host, card,{auraAttachment:true,attachmentCheckV66:true}));
          if (!legal) {
            if (MTG.OracleV8Permanents?.isBestowed(card)) ceaseBestow.push(card);
            else moves.set(card, 'graveyard');
          }
        }
        if(card.attachedTo&&!['Aura','Equipment','Fortification'].some(type=>subs.includes(type)))detach.push(card);
        if (subs.includes('Equipment') && card.attachedTo) {
          const host = this.byIid(card.attachedTo);
          if (card.is('Creature') || !host || host.zone !== 'battlefield' || !host.is('Creature') || (!host.cur.abilitiesDisabled && host.def.oracleCantEquipV20) || (card.def.oracleAttachmentLegendaryOnlyV60&&!card.cur.abilitiesDisabled&&!host.cur.super.includes('Legendary')) || this.isProtectedFrom(host, card,{attachmentCheckV66:true})) detach.push(card);
        }
        if (card.def.saga && (card.counters.lore || 0) >= card.def.saga.length && !this.sagaHasPendingChapter(card) && this.canSacrifice(card)) moves.set(card, 'sacrifice');
      }
      MTG.OracleV8PredefinedTokens?.stateBasedActions(this, battlefield, moves);
      // Legend choices belong to this same pre-action state, including when
      // one of the copies also has lethal damage or zero toughness.
      const legends = new Map();
      for (const card of battlefield) if ((card.cur.super || []).includes('Legendary') && !MTG.oracleIgnoreLegendCardV73?.(this,card) && !(card.isToken && battlefield.some(s => s.ctrl === card.ctrl && (s.def.cdkCadric || card.is('Creature') && s.def.wlmMultiplied) && !s.cur.abilitiesDisabled))) {
        const key = card.ctrl.idx + '|' + card.name;
        if (!legends.has(key)) legends.set(key, []);
        legends.get(key).push(card);
      }
      for (const list of legends.values()) {
        if (list.length < 2) continue;
        if(MTG.OracleV74Static?.ignoreLegend(this,list))continue;
        if(battlefield.some(card=>!card.cur?.abilitiesDisabled&&card.def.oracleRulesV18?.includes('legend')))continue;
        const controller = list[0].ctrl;
        if(this.untilEffects.some(effect=>effect.kind==='oracleLegendRuleOffV60'&&effect.who===controller))continue;
        if(battlefield.some(card=>card.ctrl===controller&&!card.phasedOut&&!card.cur?.abilitiesDisabled&&card.def.oracleControllerLegendRuleOffV60))continue;
        if (list[0].is('Creature') && battlefield.some(card => card.ctrl === controller &&
          card.def.ignoreLegendRuleCreatures && !card.cur.abilitiesDisabled)) continue;
        if(list.every(c=>c.hasSub('Sliver'))&&battlefield.some(c=>c.ctrl===controller&&c.def.lcGravemother&&!c.cur.abilitiesDisabled))continue;
        const worth = card => (card.isToken ? 0 : 1000) + (card.commander ? 500 : 0) +
          (card.counters['+1/+1'] || 0) * 10 + card.attachments.length * 5 + card.toughness;
        list.sort((a, b) => worth(b) - worth(a) || b.timestamp - a.timestamp);
        let keep = list[0];
        if (controller?.controller && !controller.isAI) {
          const picked = await controller.controller.decide(this, {
            type: 'chooseCards', from: list.slice(), min: 1, max: 1,
            prompt: `Legend rule: zadrži jednu kopiju — ${keep.name}`, aiHint: {kind: 'legendKeep'},
          });
          if (picked?.length === 1 && list.includes(picked[0])) keep = picked[0];
        }
        for (const card of list) if (card !== keep) {
          moves.set(card, 'graveyard');
          reasons.set(card, 'legend rule');
        }
      }
      if (armorDestructions.length) {
        const plan=await MTG.C1719.planDestruction(this,armorDestructions.filter(c=>!moves.has(c)),{noShield:true});
        for(const c of plan.doomed)if(!moves.has(c))moves.set(c,'destroy');
        armorPreventions.push(...plan.actions);
      }
      const changes = moves.size || preventions.length || armorPreventions.length || counterPairs.length || detach.length || ceaseBestow.length || commanderMoves.length;
      // An indestructible creature may have only a deathtouch marker to clear;
      // that does not cause another pass or erase its marked damage.
      if (!changes) { for (const card of deathtouchChecks) { card.deathtouched = false; audioDeathtouch.delete(card); } return false; }
      const publicDeathtouch = new Set(deathtouchChecks.filter(card => audioDeathtouch.has(card)));
      const previous = this._simultaneousLeaveSources;
      // Include survivors: leave triggers look back at all pre-event sources,
      // including a survivor whose granted ability disappears with its lord.
      const batch = moves.size ? battlefield.map(card => ({card, ctrl: card.ctrl, snap: this.snapshot(card)})) : null;
      if (batch) this._simultaneousLeaveSources = previous ? previous.concat(batch) : batch;
      try {
        if(armorPreventions.length)await MTG.C1719.applyDestructionPreventions(this,armorPreventions);
        for (const {card, pairs} of counterPairs) {
          card.counters['+1/+1'] -= pairs; card.counters['-1/-1'] -= pairs;
        }
        for (const card of deathtouchChecks) { card.deathtouched = false; audioDeathtouch.delete(card); }
        for (const {card} of preventions) {
          // A distinct SBA that puts this permanent directly into a graveyard
          // is not stopped by its destruction replacement.
          if (moves.has(card)) continue;
          card.damage = 0;
          // CR 122.1c protects against destruction by an effect. A shield
          // cannot replace lethal-damage or deathtouch state-based actions.
          card.regenShield--; card.tapped = true;
          if (this.combat) this.removeFromCombat(card);
          this.lg(`${card.name} se regeneriše.`);
        await MTG.oracleRegeneratedV56?.(this,card);
        }
        for (const card of ceaseBestow) if (!moves.has(card)) MTG.OracleV8Permanents.ceaseBestow(this, card);
        for (const card of detach) {
          const host = this.byIid(card.attachedTo);
          MTG.BOM?.unattached(this,card,host);
          MTG.OracleV20Permanents?.unattached(this,card,host);
          if (host) host.attachments = host.attachments.filter(iid => iid !== card.iid);
          card.attachedTo = null;
        }
        // Three or more creatures that one source damaged, or that shrank to
        // nothing together (Toxic Deluge), die as one staged wipe. The table
        // plays it before they leave. Combat deaths have their own review.
        const damageGroups = new Map(), withered = [];
        for (const [card] of moves) {
          if (!card.is('Creature') || card.meta._boardWipeVisualTurn === this.turnNo) continue;
          const damage = card.meta._lastDamageVisual;
          if (damage?.turn !== this.turnNo) { if (card.toughness <= 0) withered.push(card); continue; }
          const key = damage.sourceId || 0;
          if (!damageGroups.has(key)) damageGroups.set(key, []);
          damageGroups.get(key).push(card);
        }
        const wipeGroups = [...damageGroups].filter(([, cards]) => cards.length >= 3);
        const witherWipe = withered.length >= 3 && !!this.c1516Resolving;
        const wipeCards = [...wipeGroups.flatMap(([, cards]) => cards), ...(witherWipe ? withered : [])];
        if (wipeCards.length) {
          const sourceId = wipeGroups.length === 1 && !witherWipe ? wipeGroups[0][0] : 0;
          await this.stageBoardWipe(wipeCards, wipeGroups.length ? 'damage' : 'wither', sourceId ? this.byIid(sourceId) : null);
        }
        const audioDamageDepartures = new Map([...damageGroups.values()].flat().concat(witherWipe ? withered : []).map(card => [card, card.zoneVersion]));
        await this.withGraveyardEntryBatch(async () => {
          for (const {card, zone, version} of commanderMoves)
            if (card.zone === zone && card.zoneVersion === version) await this.move(card, 'command');
          for (const [card, kind] of moves) {
            if (card.zone !== 'battlefield') continue;
            const entry = batch.find(row => row.card === card);
            if (kind === 'sacrifice') this.lg(`${U.playerVerb(entry.ctrl, 'sacrifice', 'sacrifices')} ${card.name}.`, 'sac');
            const version=card.zoneVersion;
            await this.move(card, 'graveyard', {departureReason: reasons.get(card)});
            if (kind === 'sacrifice') await this.emit('sacrificed', {player: entry.ctrl, card, snap: entry.snap});
            if (card.zoneVersion !== version && reasons.get(card) === 'deathtouch damage' && publicDeathtouch.has(card)) {
              this.note('gameEffect', {kind: 'keywordResolved', audioFacts: {keywords: ['deathtouch']}});
            }
            if (kind === 'destroy'&&card.zoneVersion!==version) await this.emit('destroyedV74', {player: entry.ctrl, card, snap: entry.snap});
          }
        });
        if (wipeCards.length) await this.resolveBoardWipe(wipeCards.map(card => ({card, version: audioDamageDepartures.get(card)})));
      } finally {
        this._simultaneousLeaveSources = previous;
        MTG.StateTriggers?.settle(this);
        if (batch) await this.returnOracleExiles();
      }
      return true;
    }

    async playerLoses(p, why, opts = {}) {
      if (this.gameOver || p.lost || !opts.stateBasedLoss && this.canLoseGame && !this.canLoseGame(p) && !/conced|quit/i.test(why||'')) return;
      if (opts.prepareLoss) return true;
      p.lost = true;
      this.lg(`☠️ ${U.playerVerb(p, 'lose', 'loses')} (${why}).`, 'lose');
      await this.emit('playerLost',{player:p});
      // `this.battlefield` instead of `bf()`: a phased-out permanent must leave
      // the game as well, not stay hidden in the battlefield array forever.
      for (const c of this.battlefield.filter(c => c.owner === p)) {
        // Detach first so a host keeps no dangling attachment id and an Aura
        // or Equipment left behind sees a missing host in the next SBA pass.
        this.lastResortDetach(c);
        this.remove(c); c.zone = 'ceased';
      }
      // CR 800.4a: every other card that player owns leaves the game too —
      // hand, library, graveyard, exile and command zone. Otherwise a later
      // "each player" effect (Living Death, mass reanimation, wheels) can put
      // an eliminated player's cards back onto the battlefield.
      for (const zone of ['hand', 'library', 'graveyard', 'exile', 'command']) {
        const cards = p[zone];
        if (!Array.isArray(cards)) continue;
        for (const c of cards.splice(0)) c.zone = 'ceased';
      }
      MTG.OracleV8Control?.playerLeft(this, p);
      // odgođeni "vrati kontrolu" trigeri ispalog igrača nemaju više smisla
      this.delayed = this.delayed.filter(d => d.ctrl !== p);
      this.untilEffects = this.untilEffects.filter(e => e.who !== p && e.ctrl !== p);
      // CR 725: kruna ne smije ostati kod ispalog igrača
      if (this.monarch === p) {
        const next = (this.turnPlayer && this.turnPlayer !== p && !this.turnPlayer.lost) ? this.turnPlayer : this.nextPlayer(p);
        if (next && !next.lost && next !== p) {
          await this.becomeMonarch(next, { reason: `${p.name} was eliminated` });
        } else await this.setMonarch(null, { reason: `${p.name} was eliminated` });
      }
      this.stack = this.stack.filter(so => {
        // A spell card owned by the eliminated player leaves with them even if
        // someone else controls it; a copy is not a card and stays with its
        // controller.
        const ownedCard = so.card && !so.isCopy && so.card.owner === p;
        if (so.ctrl !== p && !ownedCard) return true;
        if (ownedCard) so.card.zone = 'ceased';
        return false;
      });
      this.recalc();
      await this.flushRuleEvents();
      await this.emit('afcPlayerLost',{player:p});
      if (!opts.deferGameOver) this.checkGameEndAfterPlayerLoss();
    }

    checkGameEndAfterPlayerLoss() {
      if (this.gameOver) return;
      const alive = this.alivePlayers();
      if (alive.length <= 1) {
        this.gameOver = true;
        this.winner = alive[0] || null;
        this.lg(`🏆 ${this.winner ? `${U.playerVerb(this.winner, 'WIN', 'WINS')}!` : 'No winner.'}`, 'win');
        this.note('gameover', { winner: this.winner });
      }
    }
  }
  MTG.Game = Game;

  // Battlefield scans for a printed definition key run inside hot per-card
  // loops (costs, mana, types, and the graveyard and color getters). Which
  // permanents carry a key changes only with the board, so that part of a
  // scan is reused until a zone move, a recalculation, a definition change or
  // a different battlefield array or length. Zone and phasing stay live.
  let boardStamp = 0;
  const boardScans = new WeakMap();
  MTG.boardChanged = () => { boardStamp++; };
  Game.prototype.bfWithDef = function (...keys) {
    const cards = this._entryReplacementPhase && this._battlefieldEntryReplacementSnapshot
      ? this._battlefieldEntryReplacementSnapshot : this.battlefield;
    let scan = boardScans.get(this);
    if (!scan || scan.stamp !== boardStamp || scan.cards !== cards || scan.length !== cards.length) {
      // Cards from a deck have layered definition getters. Read each once
      // per stable board, only where a definition write invalidates the scan.
      const definitions = cards.map(card => card.zone === 'battlefield' && MTG.tracksBoardDefinition?.(card) ? card.def : null);
      scan = { stamp: boardStamp, cards, length: cards.length, rows: new Map(), definitions, refs: cards.slice() };
      boardScans.set(this, scan);
    }
    const single = keys.length === 1;
    const id = single ? keys[0] : keys.join('|');
    let rows = scan.rows.get(id);
    if (!rows) {
      rows = [];
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        if (card.zone !== 'battlefield') continue;
        // A slot may have been replaced in place, even at the same length.
        const def = (scan.refs[i] === card && scan.definitions[i]) || card.def;
        if (single ? def[id] : keys.some(key => def[key])) rows.push(card);
      }
      scan.rows.set(id, rows);
    }
    // Return a fresh array even on a miss. Callers may sort or add records.
    return rows.length ? rows.filter(c => c.zone === 'battlefield' && !c.phasedOut) : [];
  };
  const boardMove = Game.prototype.move;
  Game.prototype.move = function (...args) {
    MTG.boardChanged();
    const moved = boardMove.apply(this, args);
    moved.then(MTG.boardChanged, MTG.boardChanged);
    return moved;
  };
  const boardRecalc = Game.prototype.recalc;
  Game.prototype.recalc = function (...args) { MTG.boardChanged(); return boardRecalc.apply(this, args); };
})();
