// ===== ai-v2.js =====
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});

// Commander AI Engine V2. Ovaj modul namjerno nema import, fetch, model ili
// storage zavisnost: sva procjena se izvodi iz javnog pogleda na partiju i iz
// legalnih akcija koje je proizveo postojeći rules engine.
(function () {
  const U = MTG;
  const PRIVATE_VIEWS = new WeakMap();
  const EVAL_CACHE = new Map();
  const ROLE_CACHE = new WeakMap();
  const PROFILE_CACHE = new Map();
  // Two duelists may have identical names and different lists, or swap
  // cards between games. Standard profiles belong to the actual list.
  const STANDARD_PROFILES = new WeakMap();
  let nextStandardProfile = 0;
  const STYLE_PROFILE_CACHE = new WeakMap();
  const COLORS = ['W', 'U', 'B', 'R', 'G'];

  // Signature styles are local scoring policies layered over the same legal
  // actions and hidden-information-safe BotPlayerView as every other bot.
  // Named styles are conservative syntheses of public gameplay, not claims
  // that the client reproduces a real person's private decisions.
  const AI_STYLE_SKILLS = Object.freeze({
    ...Object.fromEntries(Object.entries(MTG.COMMAND_ZONE_CREW).map(([key, member]) => [key, member.skill])),
    jimmy: Object.freeze({
      id: 'jimmy-aggro-pressure',
      label: 'Jimmy — Aggressive Pressure',
      archetype: 'Aggressive',
      reserveMana: 1,
      profileMultipliers: Object.freeze({
        lifeSafety: 0.78,
        boardPresence: 1.28,
        cardAdvantage: 0.95,
        manaDevelopment: 1.12,
        interaction: 0.72,
        commanderProgress: 1.45,
        synergyProgress: 1.32,
        graveyardValue: 0.9,
        comboProgress: 1.15,
        recoveryPotential: 0.75,
      }),
      modes: Object.freeze(['BUILD', 'PRESSURE', 'RACE', 'ALPHA']),
      politics: Object.freeze({ temporaryReprieveForPressure: true, protectsOwnWin: true, honorsContracts: true }),
    }),
    rachel: Object.freeze({
      id: 'rachel-balanced-tablecraft',
      label: 'Rachel — Balanced Tablecraft',
      archetype: 'Balanced',
      reserveMana: 1,
      profileMultipliers: Object.freeze({
        lifeSafety: 1.05,
        boardPresence: 1.08,
        cardAdvantage: 1.1,
        manaDevelopment: 1.06,
        interaction: 1.08,
        commanderProgress: 1.08,
        synergyProgress: 1.12,
        graveyardValue: 1,
        comboProgress: 1,
        recoveryPotential: 1.08,
      }),
      modes: Object.freeze(['DEVELOP', 'TABLE_READ', 'COMEBACK', 'FINISH']),
      politics: Object.freeze({ sharedThreatFirst: true, letsGameDevelop: true, defensiveInteraction: true, honorsContracts: true }),
    }),
    post: Object.freeze({
      id: 'post-opportunist-showstopper',
      label: 'Post Malone — Opportunist Showstopper',
      archetype: 'Opportunist',
      reserveMana: 1,
      profileMultipliers: Object.freeze({
        lifeSafety: 0.88,
        boardPresence: 1.02,
        cardAdvantage: 1.28,
        manaDevelopment: 1.08,
        interaction: 1.15,
        commanderProgress: 1.08,
        synergyProgress: 1.24,
        graveyardValue: 1.18,
        comboProgress: 1.35,
        recoveryPotential: 1.2,
      }),
      modes: Object.freeze(['LAY_LOW', 'HEIST', 'GAMBLE', 'SHOWTIME']),
      politics: Object.freeze({ selfPreservationDeals: true, sharedThreatFirst: true, borrowedPower: true, honorsContracts: true }),
    }),
    olivia: Object.freeze({
      id: 'olivia-saboteur-instigator',
      label: 'Olivia — Saboteur Instigator',
      archetype: 'Saboteur',
      reserveMana: 1,
      profileMultipliers: Object.freeze({
        lifeSafety: 0.98,
        boardPresence: 0.94,
        cardAdvantage: 1.22,
        manaDevelopment: 1.04,
        interaction: 1.32,
        commanderProgress: 1.05,
        synergyProgress: 1.18,
        graveyardValue: 1.08,
        comboProgress: 1.14,
        recoveryPotential: 1.12,
      }),
      modes: Object.freeze(['INFILTRATE', 'MISDIRECT', 'DISRUPT', 'AMBUSH']),
      politics: Object.freeze({ breaksOpposingAlliances: true, sharedThreatFirst: true, exactShortDeals: true, honorsContracts: true }),
    }),
    josh: Object.freeze({
      id: 'josh-value-engine',
      label: 'Josh — Defensive Value Engine',
      archetype: 'Defensive',
      reserveMana: 2,
      profileMultipliers: Object.freeze({
        lifeSafety: 1.15,
        boardPresence: 0.92,
        cardAdvantage: 1.35,
        manaDevelopment: 1.18,
        interaction: 1.35,
        commanderProgress: 1.05,
        synergyProgress: 1.18,
        graveyardValue: 1,
        comboProgress: 1,
        recoveryPotential: 1.25,
      }),
      modes: Object.freeze(['SETUP', 'VALUE', 'SHIELDS_UP', 'CLOSE']),
      politics: Object.freeze({ exactShortDeals: true, sharedThreatFirst: true, honorsContracts: true }),
    }),
  });
  MTG.AI_STYLE_SKILLS = AI_STYLE_SKILLS;

  const CARD_ROLES = [
    'land', 'ramp', 'mana-rock', 'card-draw', 'card-selection',
    'single-target-removal', 'artifact-removal', 'enchantment-removal',
    'graveyard-hate', 'counterspell', 'protection', 'combat-trick',
    'board-wipe', 'creature', 'token-maker', 'anthem', 'engine',
    'sacrifice-outlet', 'death-payoff', 'graveyard-enabler', 'recursion',
    'reanimation', 'tutor', 'finisher', 'combo-piece', 'commander-support',
    'stax', 'lifegain', 'direct-damage',
  ];
  const SYNERGY_TAGS = [
    'tokens', 'artifacts', 'enchantments', 'spellslinger', 'graveyard',
    'sacrifice', 'death-triggers', 'counters', 'equipment', 'auras', 'lands',
    'tribal', 'lifegain', 'voltron', 'reanimator',
  ];
  MTG.AI_CARD_ROLES = CARD_ROLES.slice();
  MTG.AI_SYNERGY_TAGS = SYNERGY_TAGS.slice();

  const SEARCH_CONFIG = {
    easy: { beamWidth: 4, maxDepth: 1, maxNodes: 200, targetLimit: 4, tieTolerance: 2.0 },
    normal: { beamWidth: 10, maxDepth: 3, maxNodes: 2500, targetLimit: 8, tieTolerance: 0.55 },
    hard: { beamWidth: 18, maxDepth: 4, maxNodes: 10000, targetLimit: 14, tieTolerance: 0.18 },
  };
  MTG.AI_SEARCH_CONFIG = SEARCH_CONFIG;

  // Beam pretraga pravi cijeli snapshot partije po čvoru, pa joj cijena raste
  // sa svakom kartom na stolu. Kasna partija sa vojskom tokena i punim
  // grobljima je zato znala zamrznuti browser na desetine sekundi. Budžet je
  // izražen u "karta × čvor" jedinicama: mala i srednja tabla dobiju isti broj
  // čvorova kao ranije, a ogromna ih proporcionalno smanji.
  const SIMULATION_WORK_BUDGET = 28000;
  const MIN_SEARCH_NODES = 8;
  // Tvrda kočnica u stvarnom vremenu. Deterministički budžet iznad pokriva
  // sve realne table; ovo je tu da nijedna patološka partija ne može zaključati
  // glavnu nit dok igrač čeka.
  const SEARCH_DEADLINE_MS = { easy: 450, normal: 900, hard: 1400 };
  MTG.AI_SEARCH_DEADLINE_MS = SEARCH_DEADLINE_MS;

  function simulationWorkload(game) {
    // Karta na tabli nosi i izvedeno stanje/attachmente, pa je skuplja od
    // karte u biblioteci ili groblju.
    let cards = (game.battlefield || []).length * 2;
    for (const player of game.players || []) {
      cards += player.hand.length + player.library.length + player.graveyard.length +
        player.exile.length + player.command.length;
    }
    return Math.max(1, cards);
  }
  MTG.aiSimulationWorkload = simulationWorkload;

  function searchConfigForState(game, config) {
    const workload = simulationWorkload(game);
    const allowance = Math.max(MIN_SEARCH_NODES,
      Math.min(config.maxNodes, Math.round(SIMULATION_WORK_BUDGET / workload)));
    if (allowance >= config.maxNodes) return config;
    return Object.assign({}, config, {
      maxNodes: allowance,
      maxDepth: allowance < 24 ? Math.min(config.maxDepth, 2) : config.maxDepth,
    });
  }

  // Jedino mjesto za neuobičajene semantičke dopune. Card skripte i dalje
  // opisuju pravila; ovi podaci služe samo evaluaciji.
  const CARD_ROLE_OVERRIDES = {
    'Aetherize': { addRoles: ['board-wipe'] },
    'Skullclamp': { addRoles: ['engine', 'card-draw', 'death-payoff'], addTags: ['sacrifice', 'death-triggers'] },
    'Blood Artist': { addRoles: ['engine', 'death-payoff', 'combo-piece'], addTags: ['sacrifice', 'death-triggers'] },
    'Viscera Seer': { addRoles: ['sacrifice-outlet', 'card-selection', 'combo-piece'], addTags: ['sacrifice', 'graveyard'] },
    'Ashnod\'s Altar': { addRoles: ['sacrifice-outlet', 'ramp', 'combo-piece'], addTags: ['artifacts', 'sacrifice'] },
    'Darksteel Reactor': { addRoles: ['engine', 'finisher', 'combo-piece'], addTags: ['artifacts', 'counters'] },
    'Bello, Bard of the Brambles': { addRoles: ['engine', 'commander-support', 'finisher'], addTags: ['artifacts', 'enchantments'] },
    'Hazel of the Rootbloom': { addRoles: ['engine', 'commander-support', 'ramp'], addTags: ['tokens', 'sacrifice'] },
    'Stella Lee, Wild Card': { addRoles: ['engine', 'combo-piece', 'commander-support'], addTags: ['spellslinger'] },
    'Felothar the Steadfast': { addRoles: ['engine', 'commander-support'], addTags: ['counters', 'tribal'] },
    'Y\'shtola, Night\'s Blessed': { addRoles: ['engine', 'commander-support', 'death-payoff'], addTags: ['spellslinger', 'lifegain'] },
  };
  MTG.AI_CARD_ROLE_OVERRIDES = CARD_ROLE_OVERRIDES;

  const DECK_PROFILE_HINTS = {
  "Evasive Maneuvers": {
    "archetype": "Tempo and untap",
    "length": "medium",
    "tags": [
      "tempo",
      "tokens",
      "control"
    ],
    "commanderImportance": 1.8
  },
  "Power Hungry": {
    "archetype": "Tokens and sacrifice",
    "length": "medium",
    "tags": [
      "tokens",
      "sacrifice",
      "ramp"
    ],
    "commanderImportance": 1.8
  },
  "Eternal Bargain": {
    "archetype": "Lifegain and control",
    "length": "long",
    "tags": [
      "lifegain",
      "control",
      "draw"
    ],
    "commanderImportance": 1.8
  },
  "Mind Seize": {
    "archetype": "Exiled spells and control",
    "length": "long",
    "tags": [
      "spellslinger",
      "control",
      "draw"
    ],
    "commanderImportance": 1.8
  },
  "Nature of the Beast": {
    "archetype": "Counters and large creatures",
    "length": "medium",
    "tags": [
      "counters",
      "ramp",
      "tokens"
    ],
    "commanderImportance": 1.8
  },
  "Angels: They're Just Like Us but Cooler and with Wings": {
    "archetype": "Angels and lifegain",
    "length": "medium",
    "tags": [
      "lifegain",
      "aggro",
      "reanimator"
    ],
    "commanderImportance": 1.8
  },
  "Enchantress Rubinia": {
    "archetype": "Enchantments and creature control",
    "length": "long",
    "tags": [
      "control",
      "enchantments",
      "draw"
    ],
    "commanderImportance": 1.8
  },
  "Deathdancer Xira": {
    "archetype": "Graveyard value and removal",
    "length": "long",
    "tags": [
      "reanimator",
      "control",
      "draw"
    ],
    "commanderImportance": 1.8
  }
,

  "Goblin Storm": {
    "archetype": "Goblin spells and tokens",
    "length": "short",
    "tags": [
      "tokens",
      "spellslinger",
      "aggro"
    ],
    "commanderImportance": 1.8
  },
  "Hatsune Miku": {
    "archetype": "Tokens and lifegain",
    "length": "medium",
    "tags": [
      "tokens",
      "lifegain",
      "counters"
    ],
    "commanderImportance": 1.8
  },
  "Counterpunch": {
    "archetype": "Counters and sacrifice",
    "length": "medium",
    "tags": [
      "tokens",
      "counters",
      "sacrifice"
    ],
    "commanderImportance": 1.8
  },
  "Mirror Mastery": {
    "archetype": "Creature and spell copies",
    "length": "long",
    "tags": [
      "ramp",
      "spellslinger",
      "tokens"
    ],
    "commanderImportance": 1.8
  },
  "Political Puppets": {
    "archetype": "Donations and control",
    "length": "long",
    "tags": [
      "control",
      "politics",
      "lifegain"
    ],
    "commanderImportance": 1.8
  },
  "Heavenly Inferno": {
    "archetype": "Angels, Demons and Dragons",
    "length": "medium",
    "tags": [
      "aggro",
      "reanimator",
      "flying"
    ],
    "commanderImportance": 1.8
  },
  "Devour for Power": {
    "archetype": "Graveyard creatures",
    "length": "long",
    "tags": [
      "graveyard",
      "reanimator",
      "ramp"
    ],
    "commanderImportance": 1.8
  }
,


  "Lorehold Spirit": {
    "archetype": "Spirits and graveyard recursion",
    "length": "long",
    "tags": [
      "graveyard",
      "tokens",
      "reanimator"
    ],
    "commanderImportance": 1.8
  },
  "Silverquill Influence": {
    "archetype": "Auras and forced combat",
    "length": "long",
    "tags": [
      "enchantments",
      "auras",
      "goad"
    ],
    "commanderImportance": 1.8
  },
  "Witherbloom Pestilence": {
    "archetype": "Pests, sacrifice and lifegain",
    "length": "long",
    "tags": [
      "tokens",
      "sacrifice",
      "lifegain"
    ],
    "commanderImportance": 1.8
  }
,

  "Peace Offering": {
    "archetype": "Shared draws and counters",
    "length": "medium",
    "tags": [
      "draw",
      "counters",
      "enchantments"
    ],
    "commanderImportance": 1.8
  },
  "Miracle Worker": {
    "archetype": "Enchantment miracles",
    "length": "long",
    "tags": [
      "enchantments",
      "graveyard",
      "reanimator"
    ],
    "commanderImportance": 1.8
  },
  "Jump Scare!": {
    "archetype": "Manifest dread and landfall",
    "length": "medium",
    "tags": [
      "landfall",
      "morph",
      "ramp"
    ],
    "commanderImportance": 1.8
  },
  "Death Toll": {
    "archetype": "Delirium and recursion",
    "length": "long",
    "tags": [
      "graveyard",
      "mill",
      "reanimator"
    ],
    "commanderImportance": 1.8
  },
  "20 Ways to Win": {
    "archetype": "Alternate wins and Shrines",
    "length": "long",
    "tags": [
      "enchantments",
      "lifegain",
      "counters"
    ],
    "commanderImportance": 1.8
  },
  "Living Energy": {
    "archetype": "Artifacts and energy",
    "length": "medium",
    "tags": [
      "artifacts",
      "energy",
      "tokens"
    ],
    "commanderImportance": 1.8
  },
  "Eternal Might": {
    "archetype": "Zombies and card flow",
    "length": "long",
    "tags": [
      "tribal",
      "graveyard",
      "tokens"
    ],
    "commanderImportance": 1.8
  },
  "Everyone's Invited!": {
    "archetype": "Five-color creature types",
    "length": "medium",
    "tags": [
      "tribal",
      "ramp",
      "creatures"
    ],
    "commanderImportance": 1.8
  },
  "Counter Blitz": {
    "archetype": "Counters and proliferation",
    "length": "medium",
    "tags": [
      "counters",
      "proliferate",
      "creatures"
    ],
    "commanderImportance": 1.8
  },
  "Revival Trance": {
    "archetype": "Small-creature reanimation",
    "length": "long",
    "tags": [
      "graveyard",
      "reanimator",
      "attack-triggers"
    ],
    "commanderImportance": 1.8
  }
,


  "Scrappy Survivors": {
    "archetype": "Auras, Equipment and Junk",
    "length": "medium",
    "tags": [
      "equipment",
      "enchantments",
      "tokens"
    ],
    "commanderImportance": 1.8
  },
  "Science!": {
    "archetype": "Artifacts and energy",
    "length": "long",
    "tags": [
      "artifacts",
      "energy",
      "graveyard"
    ],
    "commanderImportance": 1.8
  },
  "Mutant Menace": {
    "archetype": "Radiation, milling and counters",
    "length": "long",
    "tags": [
      "mill",
      "counters",
      "graveyard"
    ],
    "commanderImportance": 1.8
  },
  "Hail, Caesar": {
    "archetype": "Attacking tokens and sacrifice",
    "length": "medium",
    "tags": [
      "tokens",
      "sacrifice",
      "attack-triggers"
    ],
    "commanderImportance": 1.8
  },
  "Grand Larceny": {
    "archetype": "Evasive attacks and stolen cards",
    "length": "medium",
    "tags": [
      "evasion",
      "exile",
      "combat-damage"
    ],
    "commanderImportance": 1.8
  },
  "Desert Bloom": {
    "archetype": "Deserts, sacrifice and land recursion",
    "length": "long",
    "tags": [
      "lands",
      "graveyard",
      "tokens"
    ],
    "commanderImportance": 1.8
  },
  "Creative Energy": {
    "archetype": "Energy and creature copies",
    "length": "medium",
    "tags": [
      "energy",
      "tokens",
      "copy"
    ],
    "commanderImportance": 1.8
  },
  "Graveyard Overdrive": {
    "archetype": "Lhurgoyfs and graveyard value",
    "length": "medium",
    "tags": [
      "graveyard",
      "mill",
      "combat-damage"
    ],
    "commanderImportance": 1.8
  },
  "Tricky Terrain": {
    "archetype": "Land types and everything counters",
    "length": "long",
    "tags": [
      "lands",
      "counters",
      "ramp"
    ],
    "commanderImportance": 1.8
  },
  "Eldrazi Incursion": {
    "archetype": "Colorless ramp and Eldrazi copies",
    "length": "long",
    "tags": [
      "eldrazi",
      "ramp",
      "copy"
    ],
    "commanderImportance": 1.8
  }
,
"Paradox Power": {
    "archetype": "Paradox and exile casting",
    "length": "long",
    "tags": [
      "exile",
      "counters",
      "spellslinger"
    ],
    "commanderImportance": 1.7
  },
  "Masters of Evil": {
    "archetype": "Artifact creatures and villainous choices",
    "length": "long",
    "tags": [
      "artifacts",
      "tokens",
      "sacrifice"
    ],
    "commanderImportance": 1.7
  },
  "Blast from the Past": {
    "archetype": "Historic spells and Saga value",
    "length": "long",
    "tags": [
      "legendary",
      "artifacts",
      "value"
    ],
    "commanderImportance": 1.7
  },
  "Veloci-Ramp-Tor": {
    "archetype": "Dinosaurs and discover",
    "length": "medium",
    "tags": [
      "ramp",
      "tribal",
      "combat"
    ],
    "commanderImportance": 1.7
  },
  "Explorers of the Deep": {
    "archetype": "Merfolk, explore, and counters",
    "length": "medium",
    "tags": [
      "tribal",
      "counters",
      "combat"
    ],
    "commanderImportance": 1.7
  },
  "Blood Rites": {
    "archetype": "Vampires, sacrifice, and death triggers",
    "length": "long",
    "tags": [
      "tribal",
      "tokens",
      "sacrifice"
    ],
    "commanderImportance": 1.7
  },
  "Ahoy Mateys": {
    "archetype": "Pirates and graveyard recursion",
    "length": "long",
    "tags": [
      "tribal",
      "graveyard",
      "combat"
    ],
    "commanderImportance": 1.7
  },
  "Raining Cats and Dogs": {
    "archetype": "Cats, Dogs, and creature tokens",
    "length": "medium",
    "tags": [
      "tribal",
      "tokens",
      "combat"
    ],
    "commanderImportance": 1.7
  },
  "Revenant Recon": {
    "archetype": "Surveil and reanimation",
    "length": "long",
    "tags": [
      "graveyard",
      "control",
      "value"
    ],
    "commanderImportance": 1.7
  },
  "Deadly Disguise": {
    "archetype": "Face-down creatures and combat surprises",
    "length": "long",
    "tags": [
      "morph",
      "combat",
      "value"
    ],
    "commanderImportance": 1.7
  },
    "Mind Flayarrrs": {"archetype":"Horrors, mill, and theft","length":"long","tags":["tribal","mill","control"],"commanderImportance":1.5},
    "Party Time": {"archetype":"Full party and creature value","length":"long","tags":["tribal","counters","combat"],"commanderImportance":1.5},
    "Draconic Dissent": {"archetype":"Dragons and forced combat","length":"long","tags":["politics","combat","control"],"commanderImportance":1.5},
    "Exit from Exile": {"archetype":"Exile casting and Wolves","length":"long","tags":["exile","tokens","ramp"],"commanderImportance":1.5},
    "Painbow": {"archetype":"Five-color threats and counters","length":"long","tags":["ramp","counters","value"],"commanderImportance":1.5},
    "Legends' Legacy": {"archetype":"Legends and graveyard value","length":"long","tags":["legendary","graveyard","ramp"],"commanderImportance":1.5},
    "Tyranid Swarm": {"archetype":"Ravenous X creatures","length":"long","tags":["counters","ramp","combat"],"commanderImportance":1.5},
    "The Ruinous Powers": {"archetype":"Life loss and cascade","length":"long","tags":["spellslinger","combat","value"],"commanderImportance":1.5},
    "Enduring Enchantments": {"archetype": "Enchantment reanimation", "length": "long", "tags": ["enchantments", "graveyard", "tokens"], "commanderImportance": 1.5},
    "Eldrazi Unbound": {"archetype": "Colorless ramp and cascade", "length": "long", "tags": ["ramp", "colorless", "cascade"], "commanderImportance": 1.5},
    "Virtue and Valor": {"archetype": "Auras and Roles", "length": "long", "tags": ["auras", "enchantments", "combat"], "commanderImportance": 1.5},
    "Fae Dominion": {"archetype": "Faeries and instant-speed control", "length": "long", "tags": ["tribal", "flying", "control"], "commanderImportance": 1.5},
    "Timey-Wimey": {"archetype": "Suspend and time counters", "length": "long", "tags": ["suspend", "counters", "value"], "commanderImportance": 1.5},
    "Riders of Rohan": {"archetype": "Human cavalry", "length": "medium", "tags": ["tokens", "combat", "tribal"], "commanderImportance": 1.5},
    "The Hosts of Mordor": {"archetype": "Amass and reanimation", "length": "long", "tags": ["graveyard", "reanimator", "tokens"], "commanderImportance": 1.5},
    "Food and Fellowship": {"archetype": "Food and life gain", "length": "medium", "tags": ["tokens", "lifegain", "counters"], "commanderImportance": 1.5},
    "Sliver Swarm": {"archetype": "Sliver tribal", "length": "medium", "tags": ["tribal", "combat", "graveyard"], "commanderImportance": 1.5},
    "Planeswalker Party": {"archetype": "Planeswalker control", "length": "long", "tags": ["planeswalkers", "control", "value"], "commanderImportance": 1.5},
    "Mishra's Burnished Banner": {"archetype": "Artifact Copies", "length": "long", "tags": ["artifacts", "tokens", "sacrifice"], "commanderImportance": 1.5},
    "Urza's Iron Alliance": {"archetype": "Artifact Creature Army", "length": "long", "tags": ["artifacts", "tokens"], "commanderImportance": 1.5},
    "Rebellion Rising": {"archetype": "Attacking Tokens", "length": "medium", "tags": ["tokens", "equipment", "combat"], "commanderImportance": 1.5},
    "Corrupting Influence": {"archetype": "Poison And Corrupted", "length": "medium", "tags": ["poison", "counters", "proliferate"], "commanderImportance": 1.5},
    "Tinker Time": {"archetype": "Differently Named Tokens", "length": "long", "tags": ["artifacts", "tokens", "ramp"], "commanderImportance": 1.5},
    "Growing Threat": {"archetype": "Phyrexians And Incubate", "length": "long", "tags": ["artifacts", "counters", "proliferate"], "commanderImportance": 1.5},
    "Divine Convocation": {"archetype": "Convoke And Creature Tokens", "length": "medium", "tags": ["tokens", "convoke", "spellslinger"], "commanderImportance": 1.5},
    "Cavalry Charge": {"archetype": "Knights And Reanimation", "length": "medium", "tags": ["tribal", "graveyard", "reanimate"], "commanderImportance": 1.5},
    "Call for Backup": {"archetype": "Backup And Combat Counters", "length": "medium", "tags": ["counters", "combat"], "commanderImportance": 1.5},
    "From Cute to Brute": {"archetype": "Five-Color Transformations", "length": "long", "tags": ["ramp", "planeswalkers", "big-creatures"], "commanderImportance": 1.5},
    "Necron Dynasties": {"archetype":"Artifact reanimation and unearth","length":"long","tags":["artifacts","graveyard","reanimate"],"commanderImportance":1.5},
    "Forces of the Imperium": {"archetype":"Vigilant armies and squad","length":"long","tags":["tokens","combat","artifacts"],"commanderImportance":1.5},
    "Vampiric Bloodline": {"archetype": "Vampires and Blood", "length": "long", "tags": ["tribal", "tokens", "combat"], "commanderImportance": 1.5},
    "Spirit Squadron": {"archetype": "Spirits and flying tokens", "length": "long", "tags": ["tribal", "tokens", "combat"], "commanderImportance": 1.5},
    "Buckle Up": {"archetype": "Vehicles and Pilots", "length": "long", "tags": ["artifacts", "combat", "value"], "commanderImportance": 1.5},
    "Upgrades Unleashed": {"archetype": "Modified creatures and counters", "length": "long", "tags": ["counters", "combat", "voltron"], "commanderImportance": 1.5},
    "Heads I Win, Tails You Lose": {"archetype": "Coin flips and partner commanders", "length": "long", "tags": ["value", "combat", "voltron"], "commanderImportance": 1.5},
    "Riveteers Rampage": {"archetype": "Blitz and creature recursion", "length": "long", "tags": ["graveyard", "reanimate", "ramp"], "commanderImportance": 1.5},
    "Obscura Operation": {"archetype": "Connive and evasive attacks", "length": "long", "tags": ["combat", "control", "value"], "commanderImportance": 1.5},
    "Bedecked Brokers": {"archetype": "Counter diversity and shields", "length": "long", "tags": ["counters", "combat", "value"], "commanderImportance": 1.5},
    "Maestros Massacre": {"archetype": "Casualty and spell copies", "length": "long", "tags": ["spellslinger", "sacrifice", "control"], "commanderImportance": 1.5},
    "Cabaretti Cacophony": {"archetype": "Creature tokens and goad", "length": "long", "tags": ["tokens", "combat", "politics"], "commanderImportance": 1.5},

    "Land's Wrath": {"archetype": "Landfall and animated lands", "length": "long", "tags": ["lands", "ramp", "counters"], "commanderImportance": 1.5},
    "Arm for Battle": {"archetype": "Equipment and commander attacks", "length": "long", "tags": ["artifacts", "combat", "voltron"], "commanderImportance": 1.5},
    "Reap the Tides": {"archetype": "Extra lands and sea monsters", "length": "long", "tags": ["lands", "ramp", "combat"], "commanderImportance": 1.5},
    "Phantom Premonition": {"archetype": "Foretell and blink", "length": "long", "tags": ["control", "tokens", "blink"], "commanderImportance": 1.5},
    "Elven Empire": {"archetype": "Elf tokens and life drain", "length": "long", "tags": ["tribal", "tokens", "ramp"], "commanderImportance": 1.5},
    "Undead Unleashed": {"archetype": "Zombie tokens and sacrifice", "length": "long", "tags": ["tribal", "tokens", "sacrifice"], "commanderImportance": 1.5},
    "Dungeons of Death": {"archetype": "Dungeons and reanimation", "length": "long", "tags": ["graveyard", "reanimate", "value"], "commanderImportance": 1.5},
    "Aura of Courage": {"archetype": "Auras and Equipment", "length": "long", "tags": ["voltron", "combat", "ramp"], "commanderImportance": 1.5},
    "Draconic Rage": {"archetype": "Dragons and dice", "length": "long", "tags": ["tribal", "ramp", "combat"], "commanderImportance": 1.5},
    "Planar Portal": {"archetype": "Exile cards and Treasures", "length": "long", "tags": ["ramp", "value", "control"], "commanderImportance": 1.5},

    "Mystic Intellect": {"archetype": "Flashback and spell copies", "length": "long", "tags": ["graveyard", "spellslinger", "control"], "commanderImportance": 1.5},
    "Faceless Menace": {"archetype": "Morph and hidden creatures", "length": "long", "tags": ["control", "ramp", "combat"], "commanderImportance": 1.5},
    "Timeless Wisdom": {"archetype": "Cycling and token value", "length": "long", "tags": ["spellslinger", "tokens", "control"], "commanderImportance": 1.5},
    "Enhanced Evolution": {"archetype": "Mutate and creature recursion", "length": "long", "tags": ["combat", "ramp", "graveyard"], "commanderImportance": 1.5},
    "Ruthless Regiment": {"archetype": "Humans and attack pressure", "length": "long", "tags": ["tribal", "tokens", "combat"], "commanderImportance": 1.5},
    "Arcane Maelstrom": {"archetype": "Instants and spell copies", "length": "long", "tags": ["spellslinger", "control", "combat"], "commanderImportance": 1.5},
    "Symbiotic Swarm": {"archetype": "Graveyard and keyword counters", "length": "long", "tags": ["graveyard", "counters", "combat"], "commanderImportance": 1.5},
    "Sneak Attack": {"archetype": "Rogues and combat milling", "length": "long", "tags": ["tribal", "combat", "graveyard"], "commanderImportance": 1.5},

    "Draconic Domination": {"archetype": "Dragons And Eminence", "length": "long", "tags": ["tribal", "ramp", "combat"], "commanderImportance": 1.5},
    "Vampiric Bloodlust": {"archetype": "Vampire Swarm", "length": "long", "tags": ["tribal", "tokens", "lifegain"], "commanderImportance": 1.5},
    "Feline Ferocity": {"archetype": "Cats And Equipment", "length": "long", "tags": ["tribal", "artifacts", "combat"], "commanderImportance": 1.5},
    "Arcane Wizardry": {"archetype": "Wizards And Copies", "length": "long", "tags": ["tribal", "tokens", "control"], "commanderImportance": 1.5},
    "Exquisite Invention": {"archetype": "Artifact Engines", "length": "long", "tags": ["artifacts", "tokens", "ramp"], "commanderImportance": 1.5},
    "Subjective Reality": {"archetype": "Top-Deck And Blink", "length": "long", "tags": ["control", "spellslinger", "tokens"], "commanderImportance": 1.5},
    "Nature's Vengeance": {"archetype": "Lands And Recursion", "length": "long", "tags": ["ramp", "graveyard", "tokens"], "commanderImportance": 1.5},
    "Adaptive Enchantment": {"archetype": "Auras And Enchantments", "length": "long", "tags": ["enchantments", "ramp", "control"], "commanderImportance": 1.5},
    "Merciless Rage": {"archetype": "Madness And Discard", "length": "long", "tags": ["graveyard", "spellslinger", "sacrifice"], "commanderImportance": 1.5},
    "Primal Genesis": {"archetype": "Populate And Attack", "length": "long", "tags": ["tokens", "ramp", "combat"], "commanderImportance": 1.5},

      "Call the Spirits": {"archetype":"Enchantments, experience and Spirits","length":"long","tags":["enchantments","tokens","counters"],"commanderImportance":1.5},
      "Seize Control": {"archetype":"Cost reduction and copied spells","length":"long","tags":["spellslinger","control"],"commanderImportance":1.5},
      "Plunder the Graves": {"archetype":"Sacrifice and graveyard recursion","length":"long","tags":["graveyard","sacrifice","death-triggers"],"commanderImportance":1.5},
      "Wade into Battle": {"archetype":"Large creatures and double strike","length":"long","tags":["combat","ramp","artifacts"],"commanderImportance":1.5},
      "Swell the Host": {"archetype":"Creature entries and experience counters","length":"long","tags":["counters","tokens","ramp"],"commanderImportance":1.5},
      "Entropic Uprising": {"archetype":"Four-color cascade and wheels","length":"long","tags":["spellslinger","combat","ramp"],"commanderImportance":1.5},
      "Open Hostility": {"archetype":"Combat pressure across opponents","length":"long","tags":["combat","tokens","lifegain"],"commanderImportance":1.5},
      "Stalwart Unity": {"archetype":"Shared draws and protected development","length":"long","tags":["politics","control","ramp"],"commanderImportance":1.5},
      "Breed Lethality": {"archetype":"Growing counters and evasive threats","length":"long","tags":["counters","ramp","combat"],"commanderImportance":1.5},
      "Invent Superiority": {"archetype":"Artifacts, Thopters and recursion","length":"long","tags":["artifacts","graveyard","sacrifice"],"commanderImportance":1.5},
    "Forged in Stone": {"archetype":"Equipment and resilient armies","length":"long","tags":["artifacts","tokens","graveyard"],"commanderImportance":1.5},
    "Peer Through Time": {"archetype":"Mana engines and blue control","length":"long","tags":["control","ramp"],"commanderImportance":1.5},
    "Sworn to Darkness": {"archetype":"Demons, sacrifice and life drain","length":"long","tags":["graveyard","sacrifice","lifegain"],"commanderImportance":1.5},
    "Built from Scratch": {"archetype":"Artifact sacrifice and reanimation","length":"long","tags":["artifacts","graveyard","sacrifice"],"commanderImportance":1.5},
    "Guided by Nature": {"archetype":"Elves, mana and overwhelming combat","length":"long","tags":["tribal","tokens","ramp"],"commanderImportance":1.5},
    "Lorehold Legacies": {"archetype":"Artifact recursion and copies","length":"long","tags":["artifacts","graveyard","tokens"],"commanderImportance":1.55},
    "Prismari Performance": {"archetype":"Big spells and magecraft","length":"long","tags":["spellslinger","tokens"],"commanderImportance":1.4},
    "Quantum Quandrix": {"archetype":"Token copies and counters","length":"long","tags":["tokens","counters"],"commanderImportance":1.5},
    "Silverquill Statement": {"archetype":"Political combat and counters","length":"long","tags":["politics","counters","tokens"],"commanderImportance":1.4},
    "Witherbloom Witchcraft": {"archetype":"Life gain and growing creatures","length":"long","tags":["lifegain","counters","graveyard"],"commanderImportance":1.5},
    'First Flight': {archetype:'Flying midrange and control',length:'long',tags:['tribal'],commanderImportance:1.2},
    'Grave Danger': {archetype:'Zombie graveyard recursion',length:'long',tags:['tribal','graveyard','death-triggers'],commanderImportance:1.45},
    'Chaos Incarnate': {archetype:'Forced combat and attrition',length:'medium',tags:['death-triggers','sacrifice','graveyard'],commanderImportance:1.35},
    'Draconic Destruction': {archetype:'Dragon ramp and combat',length:'medium',tags:['tribal'],commanderImportance:1.45},
    'Token Triumph': {archetype:'Token convoke go-wide',length:'medium',tags:['tokens','lifegain'],commanderImportance:1.35},
    'Abzan Armor': { archetype: 'Toughness midrange', length: 'long', tags: ['counters', 'tribal'], commanderImportance: 1.35 },
    'Animated Army': { archetype: 'Artifact/enchantment animation', length: 'medium', tags: ['artifacts', 'enchantments'], commanderImportance: 1.55 },
    'Avengers Assemble': { archetype: 'Hero counters go-wide', length: 'medium', tags: ['tribal', 'counters', 'tokens'], commanderImportance: 1.25 },
    'Blight Curse': { archetype: 'Wither and -1/-1 counters', length: 'medium', tags: ['counters', 'death-triggers'], commanderImportance: 1.25 },
    'Counter Intelligence': { archetype: 'Charge-counter artifacts', length: 'long', tags: ['artifacts', 'counters'], commanderImportance: 1.35 },
    'Deep Clue Sea': { archetype: 'Clue value and card draw', length: 'long', tags: ['artifacts', 'tokens'], commanderImportance: 1.35 },
    'Blame Game': { archetype: 'Goad, defensive politics and combat damage', length: 'long', tags: ['politics', 'combat', 'control'], commanderImportance: 1.5 },
    'We Are the Borg': {archetype: 'Assimilation, artifact armies and Spacecraft', length: 'long', tags: ['artifacts', 'tokens', 'counters'], commanderImportance: 1.65},
    'Federation Fleet': {archetype: 'Second-card triggers, Officers and Spacecraft', length: 'long', tags: ['artifacts', 'counters', 'tribal'], commanderImportance: 1.7},
    'Landing Party': {archetype: 'Different land names, landfall and free spells', length: 'long', tags: ['lands', 'tokens', 'counters'], commanderImportance: 1.6},
    'Klingon Fury': {archetype: 'Multiple-opponent attacks and hasty Warriors', length: 'medium', tags: ['tribal', 'tokens', 'sacrifice', 'death-triggers'], commanderImportance: 1.55},
    'Odds and Ends': {archetype: 'Topdeck selection and free odd-mana spells', length: 'long', tags: ['control', 'ramp'], commanderImportance: 1.7},
    'Multiverse Reforged': {archetype: 'Tokens, polymorph and legendary finishers', length: 'long', tags: ['tokens', 'ramp', 'control'], commanderImportance: 1.7},
    'Calling All Angels': {archetype: 'Angels, counters and lifegain', length: 'medium', tags: ['tribal', 'counters', 'lifegain'], commanderImportance: 1.65},
    'Keen Engineering': {archetype: 'Artifacts, Thopters and card advantage', length: 'long', tags: ['artifacts', 'tokens', 'control'], commanderImportance: 1.55},
    'Wretched Ranks': {archetype: 'Zombie tokens, sacrifice and recursion', length: 'long', tags: ['tribal', 'tokens', 'sacrifice', 'graveyard', 'death-triggers'], commanderImportance: 1.5},
    'Reign of Dragons': {archetype: 'Dragons, ramp and damage triggers', length: 'medium', tags: ['tribal', 'tokens', 'ramp', 'combat'], commanderImportance: 1.55},
    'Tramplesaurus Rex': {archetype: 'Creature ramp and trampling finishers', length: 'medium', tags: ['ramp', 'combat'], commanderImportance: 1.35},
    'Doom Prevails': { archetype: 'Villain connive control', length: 'long', tags: ['tribal', 'graveyard'], commanderImportance: 1.35 },
    'Elven Council': { archetype: 'Elf voting value', length: 'long', tags: ['tribal', 'tokens'], commanderImportance: 1.15 },
    'Endless Punishment': { archetype: 'Group slug attrition', length: 'medium', tags: ['death-triggers', 'lifegain'], commanderImportance: 1.45 },
    'Family Matters': { archetype: 'Offspring flying tokens', length: 'medium', tags: ['tokens', 'tribal'], commanderImportance: 1.45 },
    'Mardu Surge': { archetype: 'Go-wide token aggro', length: 'short', tags: ['tokens', 'death-triggers'], commanderImportance: 1.25 },
    'Most Wanted': { archetype: 'Outlaw Treasure tempo', length: 'medium', tags: ['tribal', 'artifacts', 'tokens'], commanderImportance: 1.15 },
    'Prismari Artistry': { archetype: 'Spell-copy spellslinger', length: 'medium', tags: ['spellslinger'], commanderImportance: 1.25 },
    'Quick Draw': { archetype: 'Spellslinger combo', length: 'medium', tags: ['spellslinger'], commanderImportance: 1.65 },
    'Squirreled Away': { archetype: 'Token sacrifice engine', length: 'medium', tags: ['tokens', 'sacrifice', 'death-triggers'], commanderImportance: 1.5 },
    'The Fantastic Four': { archetype: 'Noncreature value engine', length: 'long', tags: ['artifacts', 'enchantments', 'spellslinger'], commanderImportance: 1.2 },
    'Turtle Power': { archetype: 'Five-color counters and tokens', length: 'medium', tags: ['counters', 'tokens', 'tribal'], commanderImportance: 1.25 },
    'Wakanda Forever': { archetype: 'Artifact monarch midrange', length: 'long', tags: ['artifacts', 'equipment'], commanderImportance: 1.3 },
    'Scions & Spellcraft': { archetype: 'Esper spellslinger drain', length: 'long', tags: ['spellslinger', 'lifegain'], commanderImportance: 1.45 },
    'Coven Counters': { archetype: 'Coven +1/+1 counters', length: 'medium', tags: ['counters', 'tokens'], commanderImportance: 1.25 },
  };
  MTG.AI_DECK_PROFILE_HINTS = DECK_PROFILE_HINTS;

  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(n) || 0));
  const round = n => Math.round((Number(n) || 0) * 100) / 100;
  const textOf = def => String(def && def.oracle || '').toLowerCase();
  const addIf = (set, yes, value) => { if (yes) set.add(value); };
  const hasAny = (text, patterns) => patterns.some(pattern => pattern.test(text));

  // The smallest X at which an {X} spell still does something. At X=0 most
  // X spells resolve with no effect, 0/0 creatures die and X-loyalty
  // planeswalkers leave at once. Clones, "beneath the top X", fights, team
  // protection and creatures sized by mana spent keep an effect at X=0, as do
  // other permanents with abilities of their own (except counter-fed rocks).
  const X_FLOOR_CACHE = new WeakMap();
  function xEffectFloor(def) {
    if (!def) return 0;
    if (X_FLOOR_CACHE.has(def)) return X_FLOOR_CACHE.get(def);
    const text = textOf(def).split(/\n(?:cycling\b|when you cycle\b)/)[0]
      .replace(/\([^)]*\)/g, '').replace(/"[^"]*"/g, '');
    const types = def.types || [];
    let floor = 0;
    if (/\benter as a copy of\b|\bamount of mana spent\b/.test(text)) floor = 0;
    else if (types.includes('Creature')) floor = Number(def.toughness) > 0 ? 0 : 1;
    else if (types.includes('Planeswalker')) floor = String(def.loyalty).toUpperCase() === 'X' ? 1 : 0;
    else if (types.includes('Instant') || types.includes('Sorcery'))
      floor = /\bbeneath the top x\b|\bfights?\b|\bgains? (?:hexproof|indestructible|protection)\b/.test(text) ? 0 : 1;
    else floor = /\benters with x (?:charge|study) counters\b/.test(text) ? 1 : 0;
    X_FLOOR_CACHE.set(def, floor);
    return floor;
  }

  function inferCardSemantics(def) {
    if (!def) return { roles: [], synergyTags: [] };
    if (ROLE_CACHE.has(def)) return ROLE_CACHE.get(def);
    const roles = new Set();
    const tags = new Set();
    const oracle = textOf(def);
    const types = def.types || [];
    const subtypes = def.subtypes || [];
    const oracleImplementation = def.oracleImplementation || [];
    const attachmentOperations = oracleImplementation.filter(operation => operation.kind === 'attachment-grant');
    const harmfulAttachment = attachmentOperations.some(operation =>
      Number(operation.power || 0) < 0 || Number(operation.toughness || 0) < 0 ||
      operation.skipUntap || operation.cantAttack || operation.cantBlock);
    const is = type => types.includes(type);
    const mv = U.mv ? U.mv(def.cost || '') : 0;

    addIf(roles, is('Land'), 'land');
    addIf(roles, is('Creature'), 'creature');
    addIf(roles, !is('Land') && (def.mana || /add \{[wubrgc]/.test(oracle)), 'mana-rock');
    addIf(roles, /search your library for (?:a|up to .*?) (?:basic )?land|put .* land card .* battlefield|add \{[wubrgc]/.test(oracle), 'ramp');
    addIf(roles, /draw (?:a|one|two|three|four|x|that many|cards)|draws? an additional/.test(oracle), 'card-draw');
    addIf(roles, /scry|surveil|look at the top|reveal the top|connive/.test(oracle), 'card-selection');
    addIf(roles, /destroy target|exile target|return target .* to (?:its owner'?s|their) hand|deals? .* damage to target/.test(oracle), 'single-target-removal');
    // Compiled Oracle -toughness spells are genuine removal even when their
    // reminder-free wording does not match the older destroy/damage regexes.
    // Mixed +power/-toughness cards remain combat tricks as well, but the AI
    // must still value an exact-lethal hostile target outside combat.
    addIf(roles, oracleImplementation.some(operation =>
      operation.kind === 'spell-pump' && Number(operation.toughness) < 0), 'single-target-removal');
    addIf(roles, subtypes.includes('Aura') && harmfulAttachment, 'single-target-removal');
    addIf(roles, /destroy target artifact|exile target artifact/.test(oracle), 'artifact-removal');
    addIf(roles, /destroy target enchantment|exile target enchantment/.test(oracle), 'enchantment-removal');
    addIf(roles, /exile .* graveyard|cards? in graveyards? can'?t|player'?s graveyard/.test(oracle), 'graveyard-hate');
    // "Counter target noncreature spell" and other restricted counters
    // (Negate, Essence Scatter) also require holding up mana.
    addIf(roles, /counter target spell|counter target activated|counter target triggered/.test(oracle) ||
      is('Instant') && /(?:^|\n)counter target (?:[\w,-]+ ){1,8}spell\b/.test(oracle), 'counterspell');
    // “It can't be regenerated” on a removal spell is not a protective effect.
    addIf(roles, /hexproof|indestructible|protection from|\bregenerate\b|phase out|prevent .* damage/.test(oracle), 'protection');
    addIf(roles, is('Instant') && /gets? [+-](?:\d+|x)\b|double strike|first strike|deathtouch|trample|lifelink|indestructible|hexproof|protection from|vigilance|flying|reach|menace/.test(oracle), 'combat-trick');
    addIf(roles, /destroy all|exile all|each creature gets -|all creatures get -|damage to each creature/.test(oracle), 'board-wipe');
    addIf(roles, /create .* token|populate|offspring/.test(oracle), 'token-maker');
    addIf(roles, /creatures you control get|other .* you control get|tokens you control get/.test(oracle), 'anthem');
    addIf(roles, /whenever|at the beginning|the first time|once each turn/.test(oracle), 'engine');
    addIf(roles, /sacrifice (?:a|another) .*:|sacrifice another .*\./.test(oracle) || (def.abilities || []).some(a => a.cost && (a.cost.sacCreature || a.cost.sac)), 'sacrifice-outlet');
    addIf(roles, /whenever .* dies|whenever you sacrifice|creature card is put into .* graveyard/.test(oracle), 'death-payoff');
    addIf(roles, /mill|discard .* card|surveil/.test(oracle), 'graveyard-enabler');
    addIf(roles, /return .* from your graveyard|from a graveyard to your hand/.test(oracle), 'recursion');
    addIf(roles, /from (?:your|a) graveyard (?:onto|to) the battlefield|put target creature card .* battlefield/.test(oracle), 'reanimation');
    addIf(roles, /search your library/.test(oracle) && !/basic land/.test(oracle), 'tutor');
    addIf(roles, /you win the game|target player loses the game|each opponent loses|double strike/.test(oracle) || (is('Creature') && mv >= 7), 'finisher');
    // Station's charge counters are how a Spacecraft is built, not a combo.
    const stationCard = /\bstation \(/.test(oracle) || !!def.stationCreatureAt;
    addIf(roles, /copy target|untap .* permanent|whenever you cast or copy/.test(oracle) ||
      !stationCard && /charge counter/.test(oracle), 'combo-piece');
    addIf(roles, /your commander|commander you control|commander spell/.test(oracle), 'commander-support');
    addIf(roles, /can'?t cast|can'?t attack|can'?t activate|doesn'?t untap|spells cost .* more/.test(oracle), 'stax');
    addIf(roles, /gain .* life|lifelink/.test(oracle), 'lifegain');
    addIf(roles, /deals? .* damage to (?:any target|target|each opponent|each player)/.test(oracle), 'direct-damage');

    addIf(tags, roles.has('token-maker') || /token/.test(oracle), 'tokens');
    addIf(tags, is('Artifact') || /artifact/.test(oracle), 'artifacts');
    addIf(tags, is('Enchantment') || /enchantment/.test(oracle), 'enchantments');
    addIf(tags, /instant or sorcery|noncreature spell|cast or copy|magecraft/.test(oracle), 'spellslinger');
    addIf(tags, roles.has('graveyard-enabler') || roles.has('recursion') || /graveyard/.test(oracle), 'graveyard');
    addIf(tags, roles.has('sacrifice-outlet') || /sacrifice/.test(oracle), 'sacrifice');
    addIf(tags, roles.has('death-payoff') || /dies/.test(oracle), 'death-triggers');
    addIf(tags, /counter|proliferate|adapt|evolve/.test(oracle), 'counters');
    addIf(tags, subtypes.includes('Equipment') || /equip/.test(oracle), 'equipment');
    addIf(tags, subtypes.includes('Aura') || /aura/.test(oracle), 'auras');
    addIf(tags, is('Land') || /landfall|land card|lands you control/.test(oracle), 'lands');
    addIf(tags, /choose a creature type|creatures? you control of the chosen type|elf|squirrel|outlaw|hero|villain|turtle/.test(oracle), 'tribal');
    addIf(tags, roles.has('lifegain') || /life you gained/.test(oracle), 'lifegain');
    addIf(tags, roles.has('commander-support') || tags.has('equipment') || tags.has('auras'), 'voltron');
    addIf(tags, roles.has('reanimation'), 'reanimator');

    const override = CARD_ROLE_OVERRIDES[def.name];
    if (override) {
      for (const role of override.addRoles || []) roles.add(role);
      for (const tag of override.addTags || []) tags.add(tag);
      for (const role of override.removeRoles || []) roles.delete(role);
      for (const tag of override.removeTags || []) tags.delete(tag);
    }
    const result = Object.freeze({
      roles: Object.freeze([...roles].filter(role => CARD_ROLES.includes(role))),
      synergyTags: Object.freeze([...tags].filter(tag => SYNERGY_TAGS.includes(tag))),
    });
    ROLE_CACHE.set(def, result);
    return result;
  }
  MTG.inferCardSemantics = inferCardSemantics;

  // What a permanent does on the board right now. A Spacecraft's tier
  // abilities do nothing below their charge threshold, so an unstationed ship
  // is not an engine yet; and anything that is a creature right now (a
  // stationed ship, a crewed vehicle, an animated land) can attack and block.
  const STATION_TIER = /^(\d+)\+ \|/;
  const STATION_ROLE_CACHE = new Map();
  function boardSemantics(card, def = card && card.def) {
    const sem = inferCardSemantics(def);
    if (!def || !card || card.zone !== 'battlefield') return sem;
    let roles = sem.roles;
    if (def.stationCreatureAt) {
      const charge = Number(card.counters && card.counters.charge || 0);
      const lines = String(def.oracle || '').split('\n');
      const unlocked = lines.filter(line => { const tier = STATION_TIER.exec(line); return !tier || Number(tier[1]) <= charge; });
      const key = def.name + '|' + unlocked.length;
      if (!STATION_ROLE_CACHE.has(key)) STATION_ROLE_CACHE.set(key, inferCardSemantics(Object.assign({}, def,
        { oracle: unlocked.join('\n'), oracleImplementation: [] })).roles);
      roles = STATION_ROLE_CACHE.get(key);
    }
    if (!roles.includes('creature') && typeof card.is === 'function' && card.is('Creature')) roles = roles.concat('creature');
    return roles === sem.roles ? sem : { roles, synergyTags: sem.synergyTags };
  }

  function deckEntries(deck) {
    return (deck && deck.cards || []).flatMap(entry => Array.from({ length: entry.n || 1 }, () => U.DEFS && U.DEFS[entry.name])).filter(Boolean);
  }

  // Keep these weights separate from personalities. A player's chosen AI
  // style still applies on top of the plan for the current sixty cards.
  const STANDARD_PLANS = {
    aggro: { length: 'short', lands: 2, reserve: 0.4,
      weights: { boardPresence: 1.24, lifeSafety: 0.85 }, plays: { creature: 2, 'token-maker': 2, 'direct-damage': 1.5 } },
    tempo: { length: 'short', lands: 2, reserve: 1.1,
      weights: { boardPresence: 1.12, interaction: 1.2 }, plays: { creature: 1.5, protection: 2, counterspell: 2 } },
    midrange: { length: 'medium', lands: 3, reserve: 0.85,
      weights: { boardPresence: 1.1, cardAdvantage: 1.1 }, plays: { creature: 1, engine: 1.5, 'single-target-removal': 1 } },
    control: { length: 'long', lands: 3, reserve: 1.2,
      weights: { interaction: 1.25, lifeSafety: 1.23, cardAdvantage: 1.2 }, plays: { 'card-draw': 1.5, counterspell: 2, 'single-target-removal': 2 } },
    combo: { length: 'medium', lands: 3, reserve: 0.9,
      weights: { comboProgress: 1.55, synergyProgress: 1.2 }, plays: { tutor: 2.5, 'card-selection': 2, 'combo-piece': 3, engine: 1.5 } },
    ramp: { length: 'long', lands: 3, reserve: 0.7,
      weights: { manaDevelopment: 1.4, lifeSafety: 1.12 }, plays: { ramp: 3, 'mana-rock': 3, finisher: 1.5 } },
  };
  function standardPlan(player) {
    if (player?.game?.format !== 'standard') return null;
    const key = player.deck?.standardArchetype;
    return Object.hasOwn(STANDARD_PLANS, key) ? STANDARD_PLANS[key] : STANDARD_PLANS.midrange;
  }

  // The ordinary removal policy holds a Shock that does not kill on its
  // own. In a duel, check for a finish with one or two spells before holding
  // either. Only plan the first cast. Reassess after responses and resolution.
  function standardBurn(card) {
    // These two use the conditional and sequence compilers, respectively.
    if (card.name === 'Burst Lightning') return {n: 2, kicked: 4};
    if (card.name === 'Lightning Helix') return {n: 3};
    const ops = card.def.oracleImplementation;
    const hit = ops?.length === 1 && ops[0];
    if (hit?.kind === 'spell-damage' && Number.isInteger(hit.n) &&
        ['any target', 'each opponent'].includes(hit.what)) return hit;
    return null;
  }

  function standardBurnBlocked(game, rival, card) {
    return game.isProtectedFrom(rival, card) || game.vnDamageLifeProtected?.(rival) ||
      game.untilEffects.some(effect =>
        (effect.who === rival && ['preventToPlayer', 'comeuppance', 'redirectToCreature', 'redirectAllDamage'].includes(effect.kind)) ||
        (effect.who === rival && effect.kind === 'preventNextToPlayer' && (!effect.source || effect.source === card)) ||
        (effect.kind === 'oraclePreventNextAmount' && effect.target === rival && !effect.combat && effect.remaining > 0));
  }

  MTG.standardBurnFinish = function (game, player, casts) {
    if (game.format !== 'standard' || game.stack.length || !casts?.length) return null;
    const rival = player.opponents(game)[0];
    if (!rival || rival.life > 8 || rival.life <= 0 || !game.canLoseGame(rival) || !game.canWinGame(player)) return null;
    const spells = [];
    for (const entry of casts) {
      const {card, from, alt} = entry;
      if (from !== 'hand' || alt) continue;
      const hit = standardBurn(card);
      if (!hit || standardBurnBlocked(game, rival, card)) continue;
      const targeted = hit.what !== 'each opponent';
      if (targeted && !game.spellTargetSpecs(card, {}, player)?.some(spec =>
        game.legalTargets(spec, card, player).includes(rival))) continue;
      const action = {kind: 'cast', card, from, alt, ...(targeted ? {quickTarget: rival} : {})};
      if (hit.n >= rival.life) return action;
      const base = game.spellCost(player, card, {from});
      const context = {card, castOpts: {from}};
      if (hit.kicked) {
        const kicker = U.parseCost(card.def.kicker.cost);
        const cost = {...base, generic: base.generic + kicker.generic, pips: base.pips.concat(kicker.pips)};
        if (game.canPayMana(player, cost, context)) {
          if (hit.kicked >= rival.life) return action;
          // The bot pays kicker when offered. After another spell, only
          // the ordinary two damage may still be affordable.
          spells.push({action, cost, context, amount: hit.kicked});
          spells.push({action, cost: base, context, amount: hit.n, followUpOnly: true});
          continue;
        }
      }
      spells.push({action, cost: base, context, amount: hit.n});
    }
    // Prefer the cheaper spell first. Reserve its actual taps and floating
    // mana so a single red source cannot pay for two independently legal casts.
    spells.sort((a,b) => a.cost.generic - b.cost.generic);
    for (const first of spells) {
      if (first.followUpOnly) continue;
      const partners = spells.filter(second => first.action.card !== second.action.card && first.amount + second.amount >= rival.life);
      if (!partners.length) continue;
      const paid = game.manaSolve(player, first.cost, first.context);
      if (!paid) continue;
      const excludeCards = paid.plan.map(step => step.src?.card).filter(Boolean);
      const reserved = Object.entries(paid.usedPool).flatMap(([color,n]) => Array.from({length:n}, () => [color]));
      for (const second of partners) {
        const cost = {...second.cost, pips: second.cost.pips.concat(reserved)};
        if (game.canPayMana(player, cost, second.context, {excludeCards})) return first.action;
      }
    }
    return null;
  };

  // Bitter Triumph offers the payment and the card as separate decisions.
  // Both should see the same upside of putting a large creature in the yard.
  MTG.standardReanimationDiscard = function (game, player, q) {
    if (game.format !== 'standard') return null;
    const hint = q.aiHint || {};
    if (hint.kind !== 'bitterTriumphCost' &&
        (!['addlDiscard', 'cleanupDiscard'].includes(hint.kind) || q.min !== 1 || q.max !== 1)) return null;
    // Match unrestricted spells such as Zombify and Rite of the Moth. A
    // return to hand or a mana-value-limited spell cannot pay off this plan.
    const spell = player.hand.find(c => c !== hint.card && (c.is('Instant') || c.is('Sorcery')) &&
      /^Return target creature card from your graveyard to the battlefield\b/i.test(c.def.oracle));
    if (!spell) return null;
    const target = (q.from || player.hand).filter(c => c !== hint.card && c.zone === 'hand' &&
      c.owner === player && c.is('Creature') && c.mv >= 6 && c.mv > spell.mv &&
      !hint.keepTargets?.includes(c) && (!hint.canPayRemaining || hint.canPayRemaining([c])))
      .sort((a,b) => b.mv - a.mv || a.iid - b.iid)[0];
    if (!target || player.graveyard.some(c => c.is('Creature') && c.mv >= target.mv)) return null;
    for (const source of game.bf()) {
      if (source.cur.abilitiesDisabled) continue;
      if (source.ctrl !== player && source.def.opponentGraveyardVoid) return null;
      if (source.def.oracleZoneReplacements?.some(rule => U.OracleV8ZoneReplacements.matches(
        game, rule, source, source.ctrl, target, game.snapshot(target, false), 'hand', source.zoneVersion))) return null;
    }
    return target;
  };

  // The generic ability scorer charges for sacrificing a permanent. A Map
  // exists for that payment. Rank it before the reveal using only the board,
  // our hand and library size, then use the same plan to choose its target.
  MTG.standardTokenPlan = function (game, player, source, ability, candidates) {
    if (game.format !== 'standard' || !source?.isToken || !ability?.cost?.sacSelf) return null;
    const effects = ability.oracleOperation?.effects || [];
    const effect = effects.length === 1 ? effects[0] : null;
    if (!player.library.length && (source.hasSub('Clue') || source.hasSub('Blood')) &&
        (ability === U.TOKENS.clue.abilities[0] || ability === U.TOKENS.blood.abilities[0] || effect?.action === 'draw'))
      return {score: -100};
    const map = source.hasSub('Map') && effect?.action === 'explore' && effect.target === 0;
    // Mutagen can come from the token registry or from an inline recipe.
    const mutagen = source.hasSub('Mutagen') && (ability === U.TOKENS.mutagen.abilities[0] ||
      effect?.action === 'counter' && effect.counter === '+1/+1' && effect.target === 0);
    if (!map && !mutagen) return null;
    const legal = candidates || game.legalTargets(ability.targets[0], source, player);
    const allies = legal.filter(c => c !== source && c.ctrl === player && c.is('Creature'));
    if (!allies.length) return {score: -100};
    const ranked = allies.map(card => {
      const counters = game.canPutCountersV18(card, '+1/+1');
      const ready = counters && game.phase === 'main1' && attackReadyNow(game, player, card);
      const clear = ready && player.opponents(game).some(p => game.canAttackTarget(card, p) &&
        !game.creatures(p).some(blocker => game.canBlock(blocker, card)));
      const value = counters ? 1 + (ready ? 5 : 0) + (clear ? 2 : 0) + (card.kw('double strike') ? 2 : 0) +
        (card.kw('lifelink') ? 1 : 0) + (card.kw('trample') || card.kw('flying') ? 1 : 0) : 0;
      return {card, ready, value};
    });
    const best = ranked.sort((a,b) => b.value - a.value || a.card.iid - b.card.iid)[0];
    if (!map) return {target: best.card, score: best.value ? 5 : -100};
    const needsLand = player.landsPlayed < game.landPlayLimit(player) && !player.hand.some(c => c.is('Land'));
    return {target: best.card, score: 3 + (needsLand ? 1 : 0) + (best.ready ? 1 : 0)};
  };

  function buildDeckProfile(deckId, deck, plan = null) {
    const cached = plan ? STANDARD_PROFILES.get(deck) : PROFILE_CACHE.get(deckId);
    if (cached) return cached;
    const hint = plan ? { archetype: deck.standardArchetype || 'midrange', length: plan.length } : DECK_PROFILE_HINTS[deckId] || {};
    const defs = deckEntries(deck);
    const roleCounts = Object.fromEntries(CARD_ROLES.map(role => [role, 0]));
    const tagCounts = Object.fromEntries(SYNERGY_TAGS.map(tag => [tag, 0]));
    let totalMv = 0, nonlands = 0;
    for (const def of defs) {
      const sem = inferCardSemantics(def);
      for (const role of sem.roles) roleCounts[role]++;
      for (const tag of sem.synergyTags) tagCounts[tag]++;
      if (!sem.roles.includes('land')) { nonlands++; totalMv += U.mv(def.cost || ''); }
    }
    for (const tag of hint.tags || []) tagCounts[tag] = (tagCounts[tag] || 0) + 12;
    // A deck without a hand-written theme (every imported list, and a few
    // built-ins) had its synergies read off raw card counts, which surfaces
    // whatever is incidentally common instead of what the deck is about. The
    // commander is the thesis of a Commander deck, so its own synergy tags
    // carry the weight a hint would have given them.
    if (!plan && !hint.tags) {
      const commanderDef = deck && deck.commander && U.DEFS && U.DEFS[deck.commander];
      if (commanderDef) {
        for (const tag of inferCardSemantics(commanderDef).synergyTags || []) {
          tagCounts[tag] = (tagCounts[tag] || 0) + 12;
        }
      }
    }
    const avgMv = nonlands ? totalMv / nonlands : 0;
    const rankedTags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const scoreDef = def => {
      const sem = inferCardSemantics(def);
      return (sem.roles.includes('engine') ? 8 : 0) + (sem.roles.includes('combo-piece') ? 6 : 0) +
        (sem.roles.includes('finisher') ? 5 : 0) + U.mv(def.cost || '') * 0.25 + (def.name === deck.commander ? 10 : 0);
    };
    const uniqueNonlands = [...new Map(defs.filter(def => !inferCardSemantics(def).roles.includes('land')).map(def => [def.name, def])).values()];
    const importantEngines = uniqueNonlands.filter(def => inferCardSemantics(def).roles.includes('engine'))
      .sort((a, b) => scoreDef(b) - scoreDef(a) || a.name.localeCompare(b.name)).slice(0, 8).map(def => def.name);
    const finishers = uniqueNonlands.filter(def => inferCardSemantics(def).roles.includes('finisher'))
      .sort((a, b) => scoreDef(b) - scoreDef(a) || a.name.localeCompare(b.name)).slice(0, 6).map(def => def.name);
    const interactionDensity = (roleCounts['single-target-removal'] + roleCounts.counterspell + roleCounts['board-wipe']) / Math.max(1, defs.length);
    const primarySynergies = rankedTags.filter(([, n]) => n > 0).slice(0, 4).map(([tag]) => tag);
    const commanderImportance = plan ? 0 : round(hint.commanderImportance || 1.2);
    const weights = {
      lifeSafety: round(1 + roleCounts.lifegain / 45),
      boardPresence: round(1 + (roleCounts.creature + roleCounts['token-maker']) / 90),
      cardAdvantage: round(1 + (roleCounts['card-draw'] + roleCounts['card-selection'] * 0.4) / 35),
      manaDevelopment: round(1 + (roleCounts.ramp + roleCounts['mana-rock']) / 40),
      interaction: round(1 + interactionDensity * 2.5),
      commanderProgress: commanderImportance,
      synergyProgress: round(1.05 + rankedTags[0][1] / 70),
      graveyardValue: round(0.8 + (tagCounts.graveyard + tagCounts.reanimator) / 55),
      comboProgress: round(0.75 + roleCounts['combo-piece'] / 28),
      recoveryPotential: round(0.9 + (roleCounts.recursion + roleCounts.reanimation + roleCounts['card-draw']) / 45),
    };
    if (plan) for (const [key, factor] of Object.entries(plan.weights)) weights[key] = round(weights[key] * factor);
    const profile = Object.freeze({
      deckId,
      ...(plan ? { standardProfileId: ++nextStandardProfile } : {}),
      archetype: hint.archetype || (U.DECK_META && U.DECK_META[deckId] && U.DECK_META[deckId].style) || 'Commander midrange',
      preferredGameLength: hint.length || (avgMv > 3.45 ? 'long' : avgMv < 2.75 ? 'short' : 'medium'),
      weights: Object.freeze(weights),
      primarySynergies: Object.freeze(primarySynergies),
      importantEngines: Object.freeze(importantEngines),
      finishers: Object.freeze(finishers.length ? finishers : uniqueNonlands.sort((a, b) => scoreDef(b) - scoreDef(a)).slice(0, 4).map(def => def.name)),
      protectedPieces: Object.freeze([...new Set([deck.commander, ...importantEngines.slice(0, 4)].filter(Boolean))]),
      commanderImportance,
      roleCounts: Object.freeze(roleCounts),
      synergyCounts: Object.freeze(tagCounts),
      interactionDensity: round(interactionDensity),
      averageManaValue: round(avgMv),
    });
    if (plan) STANDARD_PROFILES.set(deck, profile);
    else PROFILE_CACHE.set(deckId, profile);
    return profile;
  }

  MTG.buildDeckAIProfiles = function () {
    const profiles = {};
    for (const [deckId, deck] of Object.entries(U.DECKS || {})) profiles[deckId] = buildDeckProfile(deckId, deck);
    MTG.DECK_AI_PROFILES = Object.freeze(profiles);
    return MTG.DECK_AI_PROFILES;
  };
  MTG.invalidateDeckAIProfile = function (deckId) {
    if (typeof deckId !== 'string' || !deckId) return false;

    const publicProfiles = MTG.DECK_AI_PROFILES;
    const hasPublicProfile = !!publicProfiles && Object.prototype.hasOwnProperty.call(publicProfiles, deckId);
    const publicProfile = hasPublicProfile ? publicProfiles[deckId] : null;
    const cachedProfile = PROFILE_CACHE.get(deckId);
    let removed = PROFILE_CACHE.delete(deckId);

    // Style-specific profiles use the base profile object as their WeakMap key.
    // Dropping those entries keeps a same-name replacement from inheriting the
    // previous deck's style-weighted evaluation.
    for (const profile of [cachedProfile, publicProfile]) {
      if (profile && (typeof profile === 'object' || typeof profile === 'function')) {
        removed = STYLE_PROFILE_CACHE.delete(profile) || removed;
      }
    }

    if (hasPublicProfile) {
      MTG.DECK_AI_PROFILES = Object.freeze(Object.fromEntries(
        Object.entries(publicProfiles).filter(([id]) => id !== deckId),
      ));
      removed = true;
    }
    return removed;
  };
  MTG.getDeckAIProfile = function (deckId) {
    return (MTG.DECK_AI_PROFILES && MTG.DECK_AI_PROFILES[deckId]) ||
      (U.DECKS && U.DECKS[deckId] ? buildDeckProfile(deckId, U.DECKS[deckId]) : null);
  };

  MTG.getAIBaseStyle = style => MTG.AI_STYLES?.[style]?.baseStyle || style;
  MTG.getAIStyleSkill = style => MTG.AI_STYLES?.[style]?.runtimeSkill || AI_STYLE_SKILLS[style] || null;
  function styleSkillFor(player) {
    return player ? MTG.getAIStyleSkill(player.aiStyle) : null;
  }

  function profileForStyle(profile, player) {
    // Mode selection may receive the profile already weighted by chooseBotAction.
    if (!profile || !player?.aiStyle || profile.styleKey === player.aiStyle) return profile;
    const skill = styleSkillFor(player);
    // A core archetype without a skill still tilts the evaluation profile
    // (see CORE_PROFILE_MULTIPLIERS next to applyCoreArchetypeScore).
    const coreBase = MTG.getAIBaseStyle(player.aiStyle);
    const coreMultipliers = !skill && coreBase && CORE_PROFILE_MULTIPLIERS[coreBase] || null;
    if (!skill && !coreMultipliers) return profile;
    let byStyle = STYLE_PROFILE_CACHE.get(profile);
    if (!byStyle) { byStyle = new Map(); STYLE_PROFILE_CACHE.set(profile, byStyle); }
    if (byStyle.has(player.aiStyle)) return byStyle.get(player.aiStyle);
    const multipliers = skill ? (skill.profileMultipliers || {}) : coreMultipliers;
    const weights = Object.fromEntries(Object.entries(profile.weights || {}).map(([key, value]) =>
      [key, round(value * (multipliers[key] || 1))]));
    const styled = Object.freeze(Object.assign({}, profile, {
      weights: Object.freeze(weights),
      styleKey: player.aiStyle,
      styleSkill: skill ? skill.id : `core-${coreBase}`,
    }));
    byStyle.set(player.aiStyle, styled);
    return styled;
  }
  function baseProfileFor(player) {
    const deckId = player && (player.deckName || player.deck && player.deck.name);
    const plan = standardPlan(player);
    return plan && player.deck ? buildDeckProfile(deckId, player.deck, plan) : MTG.getDeckAIProfile(deckId);
  }
  MTG.getBotEvaluationProfile = player => profileForStyle(baseProfileFor(player), player);

  function resolvePlayer(game, id) {
    if (!game) return null;
    if (id && typeof id === 'object' && game.players.includes(id)) return id;
    return game.players.find(player => player.idx === id || player.name === id) || null;
  }

  function publicCard(card, viewer, forceKnown) {
    if (!card) return null;
    // Vlasnik ne zna automatski identitet karte egzilirane licem nadolje.
    // Manifest/cloak je izuzetak: kontrolor smije pogledati vlastitu skrivenu
    // kartu, a `revealedTo` pokriva Klaw/Extract Power dozvole.
    const ownerKnows = !card.faceDown && card.owner === viewer ||
      card.ctrl === viewer && !!(card.meta && card.meta.faceDownDef);
    const revealedTo = card.meta && card.meta.revealedTo;
    const known = !!forceKnown || ownerKnows || !card.faceDown || card.zone === 'graveyard' || card.zone === 'command' ||
      revealedTo === 'all' || Array.isArray(revealedTo) && revealedTo.includes(viewer.idx);
    const def = known ? card.def : null;
    const sem = def ? boardSemantics(card, def) : { roles: [], synergyTags: [] };
    const kw = card.cur && card.cur.kw ? [...card.cur.kw] : (def && def.kws || []);
    return Object.freeze({
      id: card.iid,
      name: known ? card.name : 'Face-down card',
      known,
      zone: card.zone,
      controllerId: card.ctrl && card.ctrl.idx,
      ownerId: card.owner && card.owner.idx,
      tapped: !!card.tapped,
      summoningSick: !!card.sick,
      faceDown: !!card.faceDown,
      commander: !!card.commander,
      ...(card.commander && card.mutateState && known ? { commanderIds: damageSources(card) } : {}),
      ...(known && card.zone === 'battlefield' && card.cur && sem.roles.includes('creature') &&
        (card.is?.('Creature') === false || card.cur.skipCombatDamage || card.ctrl?.game?.canAttackAtAll?.(card) === false)
        ? { noAttack: true } : {}),
      manaValue: known ? card.mv : null,
      power: card.zone === 'battlefield' && card.cur ? card.power : null,
      toughness: card.zone === 'battlefield' && card.cur ? card.toughness : null,
      damage: card.zone === 'battlefield' ? card.damage || 0 : 0,
      counters: card.zone === 'battlefield' ? Object.freeze(Object.assign({}, card.counters || {})) : Object.freeze({}),
      keywords: Object.freeze(known ? kw.slice().sort() : []),
      toxic: known ? (MTG.oracleToxicValueV10?.(card)??(!(card.cur&&card.cur.abilitiesDisabled)?Math.max(0,Number(def&&def.toxic)||0):0)) : 0,
      roles: sem.roles,
      synergyTags: sem.synergyTags,
      attachedTo: card.attachedTo || null,
      protected: !!(card.cur && (card.cur.hexproof || card.cur.shroud || kw.includes('indestructible') || kw.includes('hexproof') || kw.includes('shroud'))),
    });
  }

  function publicStackItem(item, viewer, index) {
    const card = item && (item.card || item.srcCard);
    return Object.freeze({
      index,
      kind: item && item.kind || 'effect',
      name: card ? card.name : item && item.name || 'Stack object',
      controllerId: item && item.ctrl ? item.ctrl.idx : null,
      card: card ? publicCard(card, viewer, true) : null,
      targetIds: Object.freeze((item && item.targets || []).flat().filter(Boolean).map(target =>
        target.iid !== undefined ? `c:${target.iid}` : target.idx !== undefined ? `p:${target.idx}` : 'unknown')),
    });
  }

  function deepFreeze(value, seen = new Set()) {
    if (!value || typeof value !== 'object' || seen.has(value)) return value;
    seen.add(value);
    for (const child of Object.values(value)) deepFreeze(child, seen);
    return Object.freeze(value);
  }

  MTG.createBotPlayerView = function (gameState, botPlayerId, actionWindow) {
    const player = resolvePlayer(gameState, botPlayerId);
    if (!player) throw new Error(`AI V2: nepoznat bot player ${botPlayerId}`);
    const battlefieldCards = gameState.bf();
    const players = gameState.players.map(other => {
      const mine = other === player;
      const row = {
        id: other.idx,
        name: other.name,
        life: other.life,
        startingLife: other.startingLife,
        poison: Math.max(0, Number(other.poison) || 0),
        lost: !!other.lost,
        handCount: other.hand.length,
        libraryCount: other.library.length,
        graveyard: other.graveyard.map(card => publicCard(card, player, true)),
        exile: other.exile.map(card => publicCard(card, player, !card.faceDown)),
        commandZone: other.command.map(card => publicCard(card, player, true)),
        commanderDamage: Object.freeze(Object.assign({}, other.commanderDamage || {})),
        manaPool: mine ? Object.freeze(Object.assign({}, other.pool || {})) : undefined,
        openMana: availableManaEstimate(gameState, other),
        // Standard lists are private. A user can also name a custom deck
        // after a precon, which must not load its Commander profile.
        deckId: gameState.format === 'standard' ? null : other.deckName || other.deck && other.deck.name || null,
        colors: Object.freeze((other.colorIdentity || []).slice()),
      };
      // Sadržaj ruke postoji isključivo za posmatrača. Protivnički row nema
      // ni prazni placeholder koji bi kasnije mogao biti slučajno popunjen.
      if (mine) row.hand = other.hand.map(card => publicCard(card, player, true));
      if (other.library.length && battlefieldCards.some(source => source.ctrl === other && !source.cur?.abilitiesDisabled &&
        (MTG.oracleLibraryFlagV20(source.def.revealAllTop,gameState,source) || mine && MTG.oracleLibraryFlagV20(source.def.revealOwnTop,gameState,source)))) row.visibleLibraryTop = publicCard(other.library.at(-1), player, true);
      const forecastCards=[...(gameState.forecastRevealedCards?.(other)||[]),...(gameState.miracleRevealedCards?.(other)||[])];
      if(!mine&&forecastCards.length)row.revealedHand=forecastCards.map(card=>publicCard(card,player,true));
      return deepFreeze(row);
    });
    const battlefield = battlefieldCards.map(card => publicCard(card, player, card.ctrl === player || !card.faceDown));
    const groups = partnerGroups(gameState);
    // Only expose identities already on the board, in the command zone or
    // named in the public damage history, even with the optional house rule.
    const visibleIds = groups && new Set([
      ...battlefield.flatMap(card => card.commanderIds || [card.id]),
      ...players.flatMap(row => row.commandZone.map(card => card.id).concat(Object.keys(row.commanderDamage).map(Number))),
    ]);
    const view = {
      format: gameState.format,
      ...(groups ? { partnerGroups: groups.map(ids => ids.filter(id => visibleIds.has(id))).filter(ids => ids.length > 1) } : {}),
      perspectivePlayerId: player.idx,
      turnNumber: gameState.turnNo,
      activePlayerId: gameState.turnPlayer && gameState.turnPlayer.idx,
      phase: gameState.phase,
      step: gameState.step || '',
      priorityPlayerId: gameState.priorityState && gameState.priorityState.holder ? gameState.priorityState.holder.idx : null,
      gameOver: !!gameState.gameOver,
      winnerId: gameState.winner ? gameState.winner.idx : null,
      players,
      battlefield,
      stack: gameState.stack.map((item, index) => publicStackItem(item, player, index)),
      monarchId: gameState.monarch ? gameState.monarch.idx : null,
      publicActions: gameState.log.slice(-60).map(entry => Object.freeze({ turn: entry.t, message: String(entry.msg), kind: entry.cls || '' })),
      actionWindow: actionWindow ? Object.freeze({ type: actionWindow.type, prompt: actionWindow.prompt || '', phase: actionWindow.phase || gameState.phase }) : null,
    };
    deepFreeze(view);
    PRIVATE_VIEWS.set(view, { game: gameState, player, actionWindow: actionWindow || null });
    return view;
  };

  function getPlayerRow(view, id) { return view.players.find(player => player.id === id); }
  function controlledPermanents(view, id) { return view.battlefield.filter(card => card.controllerId === id); }

  // The engine records each physical commander's damage independently,
  // including the commander components of a merged creature. Only the loss
  // check groups partners, and only by their original owner's selection.
  function damageSources(card) {
    return card.commanderIds || (card.mutateState
      ? card.mutateState.components.filter(row => row.commander).map(row => row.card.iid)
      : [card.iid ?? card.id]);
  }

  function partnerGroups(game) {
    return game.houseRules?.sumPartnerDamage
      ? game.players.filter(p => p.commanders?.length > 1).map(p => p.commanders.map(card => card.iid))
      : null;
  }

  function commanderPeak(damage, groups) {
    let peak = Math.max(0, ...Object.values(damage || {}));
    if (groups) for (const ids of groups) {
      peak = Math.max(peak, ids.reduce((sum, id) => sum + (damage[id] || 0), 0));
    }
    return peak;
  }

  function addCommanderHit(damage, card, amount) {
    for (const id of damageSources(card)) damage[id] = (damage[id] || 0) + amount;
  }

  function commanderHitLethal(game, defender, card, amount) {
    if (!card.commander || !(amount > 0)) return false;
    const damage = { ...defender.commanderDamage };
    addCommanderHit(damage, card, amount);
    return commanderPeak(damage, partnerGroups(game)) >= 21;
  }

  // Public, unblocked pressure for state evaluation. Keep weighted board
  // strength separate from the actual number and type of damage events.
  function publicLethal(creatures, defender, groups) {
    let life = 0, poison = 0, damage;
    for (const card of creatures) {
      const power = Math.max(0, card.power || 0);
      if (!power || card.noAttack) continue;
      const hits = card.keywords.includes('double strike') ? 2 : 1;
      if (card.keywords.includes('infect')) poison += power * hits;
      else life += power * hits;
      poison += (card.toxic || 0) * hits;
      if (card.commander) {
        damage ||= { ...defender.commanderDamage };
        addCommanderHit(damage, card, power * hits);
      }
    }
    return life > 0 && life >= defender.life || poison > 0 && (defender.poison || 0) + poison >= 10 ||
      !!damage && commanderPeak(damage, groups) >= 21;
  }

  function permanentValue(card, profile) {
    if (!card || !card.known) return card && card.faceDown ? 2.1 : 0;
    let value = Math.max(0, card.power || 0) * 0.8 + Math.max(0, card.toughness || 0) * 0.28 + (card.manaValue || 0) * 0.2;
    if (card.roles.includes('engine')) value += 4.3;
    if (card.roles.includes('card-draw')) value += 2.5;
    if (card.roles.includes('ramp') || card.roles.includes('mana-rock')) value += 1.5;
    if (card.roles.includes('sacrifice-outlet')) value += 3.8;
    if (card.roles.includes('combo-piece')) value += 4.5;
    if (card.roles.includes('finisher')) value += 4;
    if (card.commander) value += 2.5 * (profile && profile.commanderImportance || 1);
    if (card.protected) value *= 1.18;
    if (card.keywords.includes('ward')) value *= 1.08;
    if (card.keywords.includes('double strike')) value += Math.max(1, card.power || 0) * 0.7;
    if (card.keywords.includes('flying') || card.keywords.includes('trample') || card.keywords.includes('menace')) value += 0.8;
    if (card.tapped) value *= 0.94;
    if (card.summoningSick && card.roles.includes('creature')) value *= 0.9;
    const synergyHits = profile ? card.synergyTags.filter(tag => profile.primarySynergies.includes(tag)).length : 0;
    value += synergyHits * 1.3;
    value += Object.values(card.counters || {}).reduce((sum, n) => sum + Math.max(0, n) * 0.25, 0);
    return value;
  }

  MTG.assessPlayerThreat = function (view, observerId, targetPlayerId) {
    const observer = getPlayerRow(view, observerId);
    const target = getPlayerRow(view, targetPlayerId);
    if (!target || target.lost) return { totalScore: -1000, immediateLethal: 0, commanderLethal: 0, boardPower: 0, engineProgress: 0, interactionRisk: 0, recovery: 0 };
    const profile = MTG.getDeckAIProfile(target.deckId);
    const board = controlledPermanents(view, targetPlayerId);
    const creatures = board.filter(card => card.roles.includes('creature'));
    const boardPower = creatures.reduce((sum, card) => sum + Math.max(0, card.power || 0) * (card.keywords.includes('double strike') ? 1.75 : 1), 0);
    const evasivePower = creatures.filter(card => hasAny(card.keywords.join(' '), [/flying/, /trample/, /menace/, /unblockable/]))
      .reduce((sum, card) => sum + Math.max(0, card.power || 0), 0);
    const engineProgress = board.reduce((sum, card) => sum +
      (card.roles.includes('engine') ? 4 : 0) + (card.roles.includes('combo-piece') ? 5 : 0) + (card.roles.includes('tutor') ? 1 : 0) +
      // A permanent that repeats card draw is the engine that quietly wins the
      // game; it is worth more than a trigger that does something else.
      (card.roles.includes('engine') && card.roles.includes('card-draw') ? 2 : 0), 0);
    let commanderLethal = 0;
    if (observer && Object.keys(observer.commanderDamage || {}).length) {
      for (const card of board.concat(target.commandZone)) {
        if (!card.commander) continue;
        for (const id of damageSources(card)) {
          const partners = view.partnerGroups?.find(ids => ids.includes(id));
          const previous = partners ? partners.reduce((sum, iid) => sum + (observer.commanderDamage[iid] || 0), 0)
            : observer.commanderDamage[id] || 0;
          commanderLethal = Math.max(commanderLethal, previous);
        }
      }
    }
    const immediateLethal = observer && publicLethal(creatures, observer, view.partnerGroups) ? 1 : 0;
    const interactionRisk = clamp(target.openMana * 0.8 + target.handCount * 0.35 + (profile && profile.interactionDensity || 0) * 10, 0, 20);
    const recent = view.publicActions.slice(-18).filter(entry => entry.message.includes(target.name));
    const momentum = recent.reduce((score, entry) => score + (/vuče|draw|igra land|plays a land|Treasure|mana/i.test(entry.message) ? 0.8 : 0), 0);
    const recovery = clamp((profile && profile.weights.recoveryPotential || 1) * target.handCount + target.commandZone.length * 1.5, 0, 18);
    const lifeBuffer = target.life * 0.08;
    // A player nobody attacks stays at forty while the rest of the table
    // grinds each other down, and the old model barely noticed: life counted
    // 0.08 per point, so an eleven-point lead was worth under one point of
    // threat. Measured over full games, the winners with no board at all sat
    // BELOW the table's average threat (30.6 vs 36.0) while holding an ~12
    // life lead. Being far ahead on life is itself a public threat.
    const others = view.players.filter(row => row.id !== targetPlayerId && !row.lost);
    const lifeLead = others.length
      ? clamp((target.life - others.reduce((sum, row) => sum + row.life, 0) / others.length) * LIFE_LEAD_WEIGHT,
        -LIFE_LEAD_FLOOR, LIFE_LEAD_CEILING)
      : 0;
    const totalScore = round(immediateLethal * 55 + Math.max(0, commanderLethal - 10) * 1.8 + boardPower * 0.9 + evasivePower * 0.35 +
      engineProgress + interactionRisk + recovery * 0.45 + momentum + lifeBuffer + lifeLead);
    return { totalScore, immediateLethal, commanderLethal: round(commanderLethal), boardPower: round(boardPower), engineProgress: round(engineProgress), interactionRisk: round(interactionRisk), recovery: round(recovery), lifeLead: round(lifeLead) };
  };

  // A twenty-point life lead is about as threatening as a twenty-power board
  // (boardPower is weighted 0.9). The floor keeps the player who is furthest
  // behind from being scored as harmless when they still hold a real board.
  const LIFE_LEAD_WEIGHT = 0.7;
  const LIFE_LEAD_CEILING = 20;
  const LIFE_LEAD_FLOOR = 8;

  function interactionInHand(row) {
    return (row.hand || []).filter(card => card.roles.some(role => ['single-target-removal', 'counterspell', 'board-wipe', 'protection'].includes(role))).length;
  }

  MTG.evaluateState = function (view, perspectivePlayerId, deckProfile) {
    const perspective = getPlayerRow(view, perspectivePlayerId);
    if (!perspective) throw new Error(`AI V2 evaluator: nepoznat player ${perspectivePlayerId}`);
    const standardSelf = view.format === 'standard' && perspectivePlayerId === view.perspectivePlayerId;
    const profile = deckProfile || (standardSelf ? baseProfileFor(PRIVATE_VIEWS.get(view)?.player) : MTG.getDeckAIProfile(perspective.deckId))
      || { weights: {}, primarySynergies: [], importantEngines: [], finishers: [], commanderImportance: 1 };
    // Include changes that affect combat projections without reseeding every
    // recorded game's tie-breakers (the public state hash also seeds the AI).
    const combatKey = view.battlefield.filter(card => card.noAttack || card.commander || card.keywords.includes('double strike'))
      .map(card => [card.id, card.noAttack, card.commander, card.commanderIds, card.keywords.includes('double strike')]);
    const cacheKey = `${stateHash(view)}|p${perspectivePlayerId}|${profile.standardProfileId || profile.deckId || ''}|${profile.styleKey || ''}|${JSON.stringify([combatKey, view.partnerGroups])}`;
    if (EVAL_CACHE.has(cacheKey)) return EVAL_CACHE.get(cacheKey);
    const board = controlledPermanents(view, perspectivePlayerId);
    const boardValue = board.reduce((sum, card) => sum + permanentValue(card, profile), 0);
    const lifeSafety = clamp(perspective.life / (perspective.startingLife || 40) * 25, -20, 35);
    const maxCommanderDamage = commanderPeak(perspective.commanderDamage, view.partnerGroups);
    const commanderDamageSafety = view.format === 'standard' ? 0 : clamp((21 - maxCommanderDamage) * 1.2, -40, 25);
    const poisonDanger = Math.max(0, perspective.poison || 0) * 2.5 + Math.max(0, (perspective.poison || 0) - 6) * 6;
    const cardAdvantage = perspective.handCount * 3.2 + perspective.graveyard.filter(card => card.roles.includes('recursion')).length * 1.3;
    const manaDevelopment = controlledPermanents(view, perspectivePlayerId).filter(card => card.roles.includes('land') || card.roles.includes('mana-rock') || card.roles.includes('ramp')).length * 2 + perspective.openMana * 0.4;
    const availableInteraction = interactionInHand(perspective) * 4 + perspective.openMana * 0.25;
    const commanderInPlay = board.filter(card => card.commander).length;
    const commanderProgress = commanderInPlay * 7 + perspective.commandZone.length * 0.8;
    const synergyProgress = board.reduce((sum, card) => sum + card.synergyTags.filter(tag => profile.primarySynergies.includes(tag)).length, 0) * 2.2;
    const comboProgress = board.filter(card => card.roles.includes('combo-piece')).length * 5 + board.filter(card => profile.importantEngines.includes(card.name)).length * 2;
    const graveyardValue = perspective.graveyard.reduce((sum, card) => sum + (card.roles.includes('recursion') || card.roles.includes('reanimation') ? 2.2 : card.synergyTags.includes('graveyard') ? 0.5 : 0), 0);
    const recoveryPotential = perspective.handCount * 1.2 + perspective.graveyard.filter(card => card.roles.includes('recursion') || card.roles.includes('reanimation')).length * 2 + perspective.commandZone.length * 1.5;
    const opponents = view.players.filter(player => player.id !== perspectivePlayerId && !player.lost);
    const threatFromPlayers = {};
    const vulnerabilityToPlayers = {};
    for (const opponent of view.players) {
      if (opponent.id === perspectivePlayerId) {
        threatFromPlayers[opponent.id] = 0;
        vulnerabilityToPlayers[opponent.id] = 0;
        continue;
      }
      const threat = MTG.assessPlayerThreat(view, perspectivePlayerId, opponent.id);
      threatFromPlayers[opponent.id] = threat.totalScore;
      vulnerabilityToPlayers[opponent.id] = round(threat.immediateLethal * 60 + Math.max(0, threat.boardPower - board.filter(card => card.roles.includes('creature')).reduce((s, c) => s + Math.max(0, c.toughness || 0), 0)) * 0.7);
    }
    const immediateLossRisk = perspective.lost ? 1000 : clamp(Math.max(0, ...Object.values(vulnerabilityToPlayers)), 0, 100);
    const myCreatures = board.filter(card => card.roles.includes('creature'));
    // Eliminating one vulnerable player in a pod is progress, not victory.
    const immediateWinPotential = view.winnerId === perspectivePlayerId ? 1000 : opponents.length === 1 &&
      publicLethal(myCreatures, opponents[0], view.partnerGroups) ? 55 : clamp(comboProgress * 1.4, 0, 50);
    const survival = lifeSafety + commanderDamageSafety - poisonDanger - immediateLossRisk;
    const w = Object.assign({ lifeSafety: 1, boardPresence: 1, cardAdvantage: 1, manaDevelopment: 1, interaction: 1, commanderProgress: 1, synergyProgress: 1, graveyardValue: 1, comboProgress: 1, recoveryPotential: 1 }, profile.weights || {});
    let totalScore = survival * w.lifeSafety + boardValue * w.boardPresence + cardAdvantage * w.cardAdvantage +
      manaDevelopment * w.manaDevelopment + availableInteraction * w.interaction + commanderProgress * w.commanderProgress +
      synergyProgress * w.synergyProgress + graveyardValue * w.graveyardValue + comboProgress * w.comboProgress +
      recoveryPotential * w.recoveryPotential + immediateWinPotential * 8 - immediateLossRisk * 8;
    if (view.gameOver) totalScore = view.winnerId === perspectivePlayerId ? 1000000 : perspective.lost ? -1000000 : -500000;
    const result = deepFreeze({
      totalScore: round(totalScore), survival: round(survival), lifeSafety: round(lifeSafety), commanderDamageSafety: round(commanderDamageSafety), poisonDanger: round(poisonDanger),
      boardValue: round(boardValue), cardAdvantage: round(cardAdvantage), manaDevelopment: round(manaDevelopment), availableInteraction: round(availableInteraction),
      commanderProgress: round(commanderProgress), synergyProgress: round(synergyProgress), comboProgress: round(comboProgress), graveyardValue: round(graveyardValue), recoveryPotential: round(recoveryPotential),
      immediateWinPotential: round(immediateWinPotential), immediateLossRisk: round(immediateLossRisk), threatFromPlayers, vulnerabilityToPlayers,
    });
    if (EVAL_CACHE.size > 2500) EVAL_CACHE.clear();
    EVAL_CACHE.set(cacheKey, result);
    return result;
  };

  // View je zamrznut snapshot, pa je njegov hash konstanta. Bez ovog keša se
  // isti board serijalizovao po nekoliko puta za svaki simulirani čvor
  // (evaluateState, utilityVector, kingmaking, seed) i na tabli sa stotinu
  // tokena je sam hash bio drugi najskuplji dio odluke.
  const STATE_HASH_CACHE = new WeakMap();
  function stateHash(view) {
    if (view && typeof view === 'object') {
      const cached = STATE_HASH_CACHE.get(view);
      if (cached !== undefined) return cached;
    }
    const computed = computeStateHash(view);
    if (view && typeof view === 'object') STATE_HASH_CACHE.set(view, computed);
    return computed;
  }
  function computeStateHash(view) {
    const payload = {
      ...(view.format === 'standard' ? {format: 'standard'} : {}),
      t: view.turnNumber, a: view.activePlayerId, p: view.phase, s: view.step, w: view.winnerId,
      players: view.players.map(player => [player.id, player.life, player.lost, player.handCount, player.libraryCount, player.openMana,
        Object.entries(player.commanderDamage || {}).sort(), player.graveyard.map(card => card.name).sort(), player.commandZone.map(card => [card.id, card.name])]
        .concat(player.poison > 0 ? [['poison', player.poison]] : [])),
      battlefield: view.battlefield.map(card => [card.id, card.name, card.controllerId, card.tapped, card.power, card.toughness, card.damage, Object.entries(card.counters || {}).sort()]
        .concat(card.keywords.includes('infect') || card.toxic > 0
          ? [['poison', card.keywords.includes('infect'), card.toxic || 0]
            .concat(card.keywords.includes('double strike') ? ['double strike'] : [])] : [])).sort((a, b) => a[0] - b[0]),
      stack: view.stack.map(item => [item.kind, item.name, item.controllerId, item.targetIds]),
    };
    const str = JSON.stringify(payload);
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }
  MTG.hashBotPlayerView = stateHash;

  function normalizeDifficulty(value) {
    if (value === 'tough') return 'hard';
    return SEARCH_CONFIG[value] ? value : 'normal';
  }

  function actionLabel(action) {
    if (!action) return 'Nema akcije';
    if (action.kind === 'cast') {
      if (action.alt && action.alt.faceDownCast) return 'Cast a face-down creature spell';
      return `Cast ${action.card.name}${action.alt && action.alt.label ? ` (${action.alt.label})` : ''}`;
    }
    if (action.kind === 'land') return `Play land ${action.card.name}`;
    if (action.kind === 'activate' && action.entry.turnFaceUp && action.entry.card.faceDown) return 'Turn a face-down creature face up';
    if (action.kind === 'activate') return `Activate ${action.entry.card.name}${action.entry.label || action.entry.ability && action.entry.ability.label ? ` — ${action.entry.label || action.entry.ability.label}` : ''}`;
    if (action.kind === 'pass') return 'Pass priority';
    if (action.kind === 'done') return 'End action window';
    if (action.kind === 'declareAttackers') return action.assignments.length ? `Attack: ${action.assignments.map(item => `${item.card.name} → ${item.target.name}`).join(', ')}` : 'No attacks';
    if (action.kind === 'declareBlockers') return action.assignments.length ? `Block: ${action.assignments.map(item => `${item.blocker.name} → ${item.attacker.name}`).join(', ')}` : 'No blocks';
    if (action.kind === 'chooseTargets') return `Targets: ${action.picks.map(target => target.name || target.card && target.card.name || 'stack object').join(', ') || 'none'}`;
    if (action.kind === 'chooseCards') return `Cards: ${action.picks.map(card => card.faceDown ? 'Face-down card' : card.name).join(', ') || 'none'}`;
    if (action.kind === 'chooseOption') return `Choose ${action.option && action.option.label || String(action.value)}`;
    if (action.kind === 'chooseX') return `Choose X=${action.value}`;
    if (action.kind === 'mulligan') return action.value ? 'Mulligan' : 'Keep hand';
    if (action.kind === 'bottomCards') return `Bottom ${action.picks.map(card => card.name).join(', ')}`;
    if (action.kind === 'scry') return `Scry: ${action.value.top.length} top / ${action.value.bottom.length} bottom`;
    if (action.kind === 'orderTriggers') return `Trigger order: ${action.value.map(trigger => trigger.name || 'trigger').join(', ')}`;
    if (action.kind === 'chooseManaSources') return `Pay with ${action.value.map(source => source.card && source.card.name || source.name || 'source').join(', ')}`;
    return action.kind || 'Akcija';
  }

  function actionKey(action) {
    if (!action) return 'none';
    if (action.kind === 'cast') return `cast:${action.card.iid}:${action.from}:${action.alt && (action.alt.name || action.alt.label || action.alt.altCostStr) || ''}`;
    if (action.kind === 'land') return `land:${action.card.iid}`;
    if (action.kind === 'activate') return `activate:${action.entry.card.iid}:${action.entry.idx ?? ''}:${action.entry.equip ? 'equip' : ''}:${action.entry.crew ? 'crew' : ''}:${action.entry.cycling ? 'cycling' : ''}:${action.entry.plot ? 'plot' : ''}:${action.entry.foretell ? 'foretell' : ''}:${action.entry.ninjutsu ? 'ninjutsu' : ''}:${action.entry.suspend ? 'suspend' : ''}:${action.entry.label || ''}`;
    if (action.kind === 'declareAttackers') return `attack:${action.assignments.map(item => `${item.card.iid}>${item.target.idx ?? item.target.iid}`).sort().join('|')}`;
    if (action.kind === 'declareBlockers') return `block:${action.assignments.map(item => `${item.blocker.iid}>${item.attacker.iid}`).sort().join('|')}`;
    if (action.picks) return `${action.kind}:${action.picks.map(item => item.iid ?? item.idx ?? item.name).join(',')}`;
    if (action.kind === 'scry') return `scry:${action.value.top.map(card => card.iid).join(',')}|${action.value.bottom.map(card => card.iid).join(',')}`;
    if (action.kind === 'orderTriggers') return `triggers:${action.value.map(trigger => `${trigger.src && trigger.src.iid || ''}:${trigger.name || trigger.desc || ''}`).join('|')}`;
    if (action.kind === 'chooseManaSources') return `mana:${action.value.map(source => source.card && source.card.iid || source.iid || source.name || '').join(',')}`;
    if (action.value !== undefined) return `${action.kind}:${Array.isArray(action.value) ? action.value.map(value => value && (value.key ?? value.iid ?? value.name) || String(value)).join(',') : String(action.value)}`;
    return action.kind;
  }
  MTG.botActionKey = actionKey;

  function combinations(items, min, max, limit) {
    const out = [];
    const take = [];
    function walk(index) {
      if (out.length >= limit) return;
      // Late games can require discarding most of a very large hand. Avoid
      // traversing subsets that can no longer reach the mandatory minimum.
      if (take.length + items.length - index < min) return;
      if (take.length >= min && take.length <= max) out.push(take.slice());
      if (take.length === max) return;
      for (let i = index; i < items.length && out.length < limit; i++) {
        take.push(items[i]);
        walk(i + 1);
        take.pop();
      }
    }
    walk(0);
    return out;
  }

  function openingBottomChoices(player, n) {
    const amount = Math.max(0, Math.min(player.hand.length, n || 0));
    return combinations(player.hand, amount, amount, 35);
  }

  // Forecast mana without creating a game, drawing cards or invoking dynamic
  // payment callbacks. Each string is one unit of mana with alternative
  // colors. A dual gives one choice, while Sol Ring gives two separate units.
  function openingSource(def, player) {
    const abilities = Array.isArray(def.mana) ? def.mana : [def.mana];
    const slots = [];
    let activation = 0;
    for (const ability of abilities) {
      if (!ability?.cost?.tap || ability.cond || ability.cost.sac || ability.cost.sacCreature) continue;
      if (ability.cost.mana && (ability.cost.mana !== '{1}' || slots.length)) continue;
      if (ability.cost.mana) activation = 1;
      const outputs = Array.isArray(ability.produce) ? ability.produce : ability.possibleProduce || [];
      for (const option of outputs) {
        // Restricted rainbow mana cannot be assumed to pay an arbitrary spell.
        if (option.ANY && /spend this mana only/i.test(def.oracle)) continue;
        const units = option.ANY ? ['WUBRG'] : [...'WUBRGC'].flatMap(color =>
          Array.from({length: Math.min(3, option[color] || 0)}, () => color));
        units.forEach((unit,i) => { slots[i] = (slots[i] || '') + unit; });
      }
    }
    if (!slots.length && !abilities.some(a => a?.cond)) {
      const oracle = def.oracle || '';
      if (/any color in your commander['’]s color identity/i.test(oracle)) {
        if (player.colorIdentity?.length) slots.push(player.colorIdentity.join(''));
      } else if (/search your library for a basic land card[^.]*onto the battlefield/i.test(oracle) &&
        def.types.includes('Land')) {
        // Use only the bot's own deck list. Never inspect the shuffled library.
        const colors = new Set();
        for (const {name} of player.deck?.cards || []) {
          const basic = U.DEFS[name];
          if (basic?.super?.includes('Basic')) for (const color of manaColorsForDevelopment({def:basic})) colors.add(color);
        }
        if (colors.size) slots.push([...colors].join(''));
      } else if (/add one mana of any color that a land an opponent/i.test(oracle)) {
        slots.push('?'); // Uncertain opponent colors can only help with generic costs.
      } else if (/\{T\}: Add \{C\}/.test(oracle)) slots.push('C');
      else if (def.producesColors?.length && !/spend this mana only/i.test(oracle)) slots.push(def.producesColors.join(''));
    }
    if (def.super?.includes('Snow')) for (let i = 0; i < slots.length; i++) slots[i] += 'S';
    return {slots, activation};
  }

  function openingPays(cost, mana, life) {
    // X=0 is rarely a useful opening play. Price at least one unit of X.
    const generic = cost.generic + cost.x;
    if (generic + cost.pips.filter(pip => !pip.includes('PHY')).length > mana.length) return false;
    function pays(index, used, spare, hp) {
      if (index === cost.pips.length) return true;
      const pip = cost.pips[index];
      if (hp > 2 && pip.includes('PHY') && pays(index + 1, used, spare, hp - 2)) return true;
      if (spare >= 2 && pip.includes('TWO') && pays(index + 1, used, spare - 2, hp)) return true;
      if (!spare) return false;
      for (let i = 0; i < mana.length; i++) {
        if (used & (1 << i) || !pip.some(color => mana[i].includes(color))) continue;
        if (pays(index + 1, used | (1 << i), spare - 1, hp)) return true;
      }
      return false;
    }
    return pays(0, 0, mana.length - generic, life);
  }

  function openingBudget(mana, source) {
    if (!source.activation) return [...mana, ...source.slots];
    if (!mana.length) return mana;
    // Use colorless or a color the filter replaces before spending the only
    // source of a third color. Its input is never an extra unit of mana.
    const input = mana.includes('C') ? mana.indexOf('C') :
      Math.max(0, mana.findIndex(unit => source.slots.includes(unit)));
    return [...mana.slice(0,input), ...mana.slice(input + 1), ...source.slots];
  }

  function openingPlan(player, hand) {
    const lands = [], spells = [], modal = [];
    for (const card of hand) {
      const def = card.def;
      const faces = def.oracleFaces?.layout === 'modal_dfc'
        ? def.oracleFaces.faces.map(f => f.def).filter(d => d.types.includes('Land')) : [];
      if (def.types.includes('Land')) lands.push(faces.length ? faces : [def]);
      else if (faces.length) modal.push({def,faces});
      else spells.push(def);
    }
    // A modal card can be the second land or a spell, never both.
    for (const {def,faces} of modal) {
      if (lands.length < 3) lands.push(faces);
      else spells.push(def);
    }
    let mana = [], untapped = 0;
    const delayed = [];
    for (const faces of lands) {
      const def = faces[0];
      const source = openingSource(def, player);
      if (faces.length > 1) source.slots = [faces.flatMap(d => openingSource(d, player).slots).join('')].filter(Boolean);
      if (!source.slots.length) continue;
      const bounce = /return (?:a land|an untapped (\w+)) you control to its owner/i.exec(def.oracle);
      if (bounce || source.activation) { delayed.push({source,bounce}); continue; }
      mana.push(...source.slots);
      if (!def.entersTapped) untapped++;
    }
    for (const {source,bounce} of delayed) {
      if (!mana.length || bounce?.[1] && !lands.some(faces => faces.some(d => d.subtypes.includes(bounce[1])))) continue;
      mana = openingBudget(mana, source);
    }
    const sources = mana.length;
    // Look ahead one accelerator at a time. A rock cannot pay for itself.
    // A second step catches one-land Sol Ring into a two-mana Signet.
    const cast = new Set();
    const choices = spells.filter(def => def.cost).map(def => {
      // A charge-counter rock with no counters is not free acceleration.
      // Budget the first multikicker payment before counting its mana.
      const kicker = def.mana && def.etbCounters?.kind === 'charge' && typeof def.multikicker === 'string'
        ? def.multikicker : '';
      return {def, cost: U.parseCost(def.cost + kicker)};
    });
    const budgets = [mana];
    let acceleration = 0;
    for (let step = 0; step <= 2; step++) {
      let best = null;
      for (const choice of choices) {
        if (cast.has(choice) || !budgets.some(pool => openingPays(choice.cost, pool, player.life))) continue;
        cast.add(choice);
        if (step === 2 || !choice.def.mana) continue;
        const next = openingBudget(mana, openingSource(choice.def, player));
        if (next.length > (best || mana).length) best = next;
      }
      if (!best) break;
      mana = best;
      budgets.push(mana);
      acceleration++;
    }
    const early = [...cast].filter(({def}) => U.mv(def.cost, 1) <= 3 + acceleration);
    const development = early.filter(({def}) => def.mana || /search your library[^.]*land|draw (?:a|two|three) cards?/i.test(def.oracle));
    const commander = player.command.some(c => c.def.cost && U.mv(c.def.cost,1) <= 3 &&
      budgets.some(pool => openingPays(U.parseCost(c.def.cost),pool,player.life)));
    // For five or six cards a third land beats a stranded seven-drop. Two
    // sources plus an extra live spell still compete with three sources.
    const plan = standardPlan(player);
    const target = Math.min(plan?.lands || 3, Math.ceil(hand.length / 2));
    const count = lands.length;
    const depth = (player.colorIdentity || []).reduce((sum, color) =>
      sum + Math.min(2, mana.filter(unit => unit.includes(color)).length), 0);
    let score = -Math.abs(count - target) * 5 - Math.max(0, 2 - sources) * 12
      + (untapped ? 1 : 0) + Math.min(4, mana.length) * 2 + depth * 1.25
      + early.length * 5 + development.length * 2 + acceleration * 3 + (commander ? 3 : 0)
      + choices.reduce((sum, {def}) => sum + Math.max(0, 7 - U.mv(def.cost,1)) * .35, 0);
    const close = choices.some(({cost}) => openingPays(cost, [...mana, '?'], player.life));
    const cheap = plan ? early.filter(({def}) => U.mv(def.cost, 1) <= 2) : [];
    if (plan) {
      for (const {def} of cheap) score += Math.max(0, ...inferCardSemantics(def).roles.map(role => plan.plays[role] || 0));
      if (cheap.length && !untapped) score -= 2;
    }
    return {count, sources, potential:mana.length, early:early.length, cheap:cheap.length, playable:cast.size, commander, close, score};
  }

  function openingRedraw(player, q) {
    // London redraws always deal seven. The price of keeping is the number
    // of cards still to bottom, excluding the free Commander mulligan.
    const size = player.hand.length - (q.mulls || 0);
    if (size <= 4) return false;
    const plan = openingPlan(player, player.hand);
    if (size === 5) return !plan.sources;
    if (!plan.sources) return true;
    if (standardPlan(player)?.length === 'short') {
      // Low curves want live pressure by turn two. On the draw, two
      // chances to hit land two make a hand with three one-drops viable.
      const onDraw = player.game.openingOrder()[0] !== player;
      if (plan.sources === 1 && plan.cheap >= 3 && (onDraw || size < 7)) return false;
      if (size === 7 && (!plan.cheap || plan.count > 4)) return true;
    }
    if (plan.sources === 1) return !(plan.potential >= 3 && plan.playable >= 2);
    if (plan.count > 5) return true;
    if (plan.early || plan.commander && (plan.close || plan.count >= 3 && plan.count <= 4)) return false;
    // Once a redraw costs a card, keeping all the required colors and being
    // one generic mana short is a better risk than digging for perfect tempo.
    return q.free || !(plan.playable || plan.close);
  }

  U.botOpeningRedraw = openingRedraw;
  U.botOpeningBottom = function (player, n) {
    let best = [], top = -Infinity;
    for (const picks of openingBottomChoices(player,n)) {
      const {score} = openingPlan(player, player.hand.filter(c => !picks.includes(c)));
      if (score > top) { top = score; best = picks; }
    }
    return best;
  };

  function combinationsWithRepeats(items, min, max, limit) {
    const out = [], take = [];
    function walk(start) {
      if (out.length >= limit) return;
      if (take.length >= min && take.length <= max) out.push(take.slice());
      if (take.length === max) return;
      for (let i = start; i < items.length && out.length < limit; i++) {
        take.push(items[i]);
        walk(i);
        take.pop();
      }
    }
    walk(0);
    return out;
  }

  // Bounded generic subset enumeration is intentionally approximate and can
  // fill its beam with DFS prefixes before it ever reaches a later singleton.
  // Crew needs one guaranteed resource-minimal payment candidate: zero-power
  // creatures must never be added merely because the useful pilot appears
  // late in stable order. Dynamic programming keeps the best tap-cost row for
  // each exact power total and stops extending a row once Crew is satisfied.
  function minimalCrewPayment(game, player, cards, need, saddleV10=false,teamworkV14=false,evidenceV14=false) {
    const required = Math.max(0, Number(need) || 0);
    if (required === 0) return [];
    let states = new Map([[0, { power: 0, cost: 0, picks: [] }]]);
    for (const card of cards) {
      const contribution = evidenceV14?card.mv:teamworkV14?card.power:saddleV10?MTG.oracleSaddlePowerV10(card):game.vehicleCrewPower(card);
      if (contribution <= 0) continue;
      const tapCost = permanentGameValue(game, card, player) + 0.4;
      const next = new Map(states);
      for (const state of states.values()) {
        if (state.power >= required) continue;
        const power = state.power + contribution;
        const candidate = {
          power,
          cost: state.cost + tapCost,
          picks: state.picks.concat(card),
        };
        const current = next.get(power);
        const candidateKey = candidate.picks.map(pick => pick.iid).join(',');
        const currentKey = current ? current.picks.map(pick => pick.iid).join(',') : '';
        if (!current || candidate.cost < current.cost ||
          (candidate.cost === current.cost && candidateKey.localeCompare(currentKey) < 0)) {
          next.set(power, candidate);
        }
      }
      states = next;
    }
    const viable = [...states.values()].filter(state => state.power >= required);
    viable.sort((a, b) =>
      (a.cost + (a.power - required) * 1.5) - (b.cost + (b.power - required) * 1.5) ||
      a.picks.length - b.picks.length ||
      a.picks.map(card => card.iid).join(',').localeCompare(b.picks.map(card => card.iid).join(',')));
    return viable[0] ? viable[0].picks : null;
  }

  function playerThreatForGame(game, observer, target) {
    const view = MTG.createBotPlayerView(game, observer.idx);
    return MTG.assessPlayerThreat(view, observer.idx, target.idx).totalScore;
  }

  function opponentChoiceScore(game, player, option, q) {
    const target = option && option.player;
    if (!target || target.lost || target === player) return -100;
    const goal = q && q.aiHint && q.aiHint.goal || 'delegate';
    const threat = playerThreatForGame(game, player, target);
    const board = boardValueFor(game, target);
    if (goal === 'threat' || goal === 'harm') return threat + board * 0.22 + ((target.startingLife || 40) - target.life) * 0.08;
    return -(threat + board * 0.18);
  }
  MTG.scoreBotOpponentChoice = opponentChoiceScore;

  function projectedPlayerDamage(card, damage, damageEvents = 1) {
    const infect = card.kw('infect');
    const toxic = MTG.oracleToxicValueV10?.(card)??(!(card.cur&&card.cur.abilitiesDisabled)?Math.max(0,Number(card.def.toxic)||0):0);
    return {
      life: infect ? 0 : damage,
      poison: (infect ? damage : 0) + (damage > 0 ? toxic * damageEvents : 0),
    };
  }

  // Procjena jednog napada UZ svijest o stvarnim blokovima branioca:
  // - "free block" (bloker ubija napadača i preživi) čini napad čistim gubitkom;
  // - trade se vrednuje razlikom vrijednosti;
  // - blokirani napadač bez tramplea NE nanosi štetu igraču;
  // - `priorAttackers` broji ranije prijetnje koje mogu zauzeti blokera.
  // `ctx` is an optional per-declaration cache (threat per defender, defender
  // creatures) so that planning a wide board does not rebuild the full bot
  // view for every attacker × target pair.
  function attackAssignmentAssessment(game, player, card, target, priorAttackers = 0, ctx = null, committedDamage = 0) {
    const defender = MTG.defendingPlayerV92(target);
    const baseHit = Math.max(0, game.dmgAmount ? game.dmgAmount(card, 'normal') : card.power || 0);
    const hit = baseHit * (card.kw('double strike') ? 2 : 1);
    const defenderCreatures = ctx && ctx.creaturesOf ? ctx.creaturesOf(defender) : game.creatures(defender);
    // A body its controller is about to sweep away costs nothing to lose.
    const expendable = !!(ctx && ctx.expendable && ctx.expendable(card));
    const myValue = expendable ? 0 : permanentGameValue(game, card, player);
    const trades = ctx && ctx.blockTradesFor
      ? ctx.blockTradesFor(card, defender)
      : attackBlockTrades(game, player, card, defender, defenderCreatures);
    const allBlockers = trades.blockers;
    // A defender can reserve a profitable single OR joint block for this
    // attacker. Earlier fodder must not make that trade disappear.
    const punishers = allBlockers.filter(blocker => trades.punishers.has(blocker));
    const stoppers = new Set(trades.stops.flatMap(row => row.blockers));
    const ordinary = allBlockers.filter(blocker => !trades.punishers.has(blocker))
      .sort((a, b) => Number(stoppers.has(b)) - Number(stoppers.has(a)));
    // menace: jedan bloker nije dovoljan; swarm: raniji napadači vežu OBIČNE
    // blokere. Punisheri ostaju dostupni bez obzira na broj napadača.
    const capacity = Math.max(0, ordinary.length - Math.max(0, priorAttackers - punishers.length));
    const available = punishers.concat(ordinary.slice(0, capacity));
    const bounds = game.blockerBounds(card);
    const blockable = available.length >= bounds.min && bounds.min <= bounds.max;
    const blockers = blockable ? available : [];
    const { freeBlock, bestTradeLoss } = trades;
    // A wall need not kill the attacker to make blocking free. Unlike a
    // profitable kill, it still consumes a blocker that a swarm can overload.
    const stop = trades.stops.find(row => row.blockers.every(blocker => blockers.includes(blocker)));
    const minBlockerTough = blockers.reduce((minimum, blocker) => Math.min(minimum,
      card.kw('deathtouch') ? 1 : Math.max(1, blocker.toughness - blocker.damage)), Infinity);
    // očekivana šteta koja stvarno prolazi do mete
    let expDamage, damageEvents;
    const strikes = card.kw('double strike') ? 2 : 1;
    if (!blockers.length) {
      expDamage = hit;
      damageEvents = baseHit > 0 ? strikes : 0;
    } else if (card.kw('trample') && Number.isFinite(minBlockerTough)) {
      expDamage = Math.max(0, hit - minBlockerTough);
      damageEvents = (baseHit > minBlockerTough ? 1 : 0) + (strikes === 2 && expDamage > 0 ? 1 : 0);
    } else {
      expDamage = hit * 0.25; // branilac vjerovatno blokira profitabilan blok
      damageEvents = baseHit > 0 ? strikes * 0.25 : 0;
    }
    // A visible losing trade is not a chance to hit the player. In particular,
    // the old 25% chip estimate awarded false life/commander lethals through a
    // deathtouch chump. Trample uses the damage that survives the actual block.
    expDamage = Math.min(expDamage, trades.damage);
    if (stop) expDamage = 0;
    if (expDamage <= 0) damageEvents = 0;
    const projected = projectedPlayerDamage(card, expDamage, damageEvents);
    const poisonLethal = target instanceof U.Player && projected.poison > 0 &&
      (target.poison || 0) + projected.poison >= 10;
    // Šteta preko protivnikovog života (uz rezervu za chump blokove) ne vrijedi
    // gotovo ništa. Bez ovoga je plan sa 100 štete na igrača sa 3 života
    // uvijek pobjeđivao mjeren napad, pa je AI slao cijelu tablu bez razloga.
    const alreadyCommitted = Math.max(0, Number(committedDamage) || 0);
    let damageValue = expDamage;
    if (target instanceof U.Player) {
      const enough = Math.max(0, target.life * 1.5 + 2);
      const useful = Math.max(0, Math.min(expDamage, enough - alreadyCommitted));
      damageValue = useful + Math.max(0, expDamage - useful) * 0.08;
    }
    const alreadyLethal = target instanceof U.Player && alreadyCommitted >= target.life;
    const lifeOrPoison = !alreadyLethal && target instanceof U.Player &&
      (poisonLethal || projected.life > 0 && projected.life >= target.life);
    const commanderFinish = target instanceof U.Player && commanderHitLethal(game, target, card, expDamage);
    const canEliminate = (lifeOrPoison || commanderFinish) && (!game.canLoseGame || game.canLoseGame(target));
    const lethal = lifeOrPoison && canEliminate ? 90 : 0;
    let commander = 0;
    if (card.commander && target instanceof U.Player && expDamage > 0) {
      if (commanderFinish && canEliminate) commander = 120;
      else commander = expDamage * 0.65;
    }
    // Pritisak na vodeću prijetnju vrijedi samo ako napad zaista može nanijeti
    // combat damage. Ranije je i 0/1 Birds of Paradise dobijao isti threat
    // bonus, pa je AI na ranom potezu tapovao izvor mane za doslovno 0 štete.
    const dealsDamage = expDamage > 0;
    // Pritisak je stvaran samo za štetu koja još nešto mijenja. Napad preko
    // smrtonosnog praga ne "pritiska" nikoga.
    const usefulShare = expDamage > 0 ? Math.min(1, damageValue / expDamage) : 0;
    const defenderThreat = ctx && ctx.threatFor ? ctx.threatFor(defender) : playerThreatForGame(game, player, defender);
    // Personas are allowed to disagree with the table. A seat whose identity is
    // to let the leader run and peck at whoever stumbles (focusLeader below
    // zero) gets no pull toward the biggest threat at all — neither half of it,
    // or the flat term alone would still drag it back onto the leader.
    const focusLeader = Number((MTG.AI_STYLES && MTG.AI_STYLES[MTG.getAIBaseStyle(player.aiStyle)] || {}).focusLeader);
    const personaFocus = Number.isFinite(focusLeader) ? clamp(focusLeader / 1.5, 0, 1.2) : 1;
    let threat = dealsDamage ? defenderThreat * 0.13 * usefulShare * (focusLeader < 0 ? 0 : 1) : 0;
    // Threat assessment decides WHO gets hit, not merely that hitting someone
    // is worth a little. Measured before this: the table's biggest threat took
    // 42% of all attacks — barely more than an even split — and was ignored
    // outright in 35 of 81 declarations where it was attackable and clearly
    // ahead. The absolute term above was worth 1.6 points at a median threat
    // spread while a single bad block costs 8, so board risk always won.
    // Comparing a defender with the rest of the table fixes the direction: a
    // runaway draws the whole pod, and the player who is behind is left alone.
    const reference = ctx && ctx.referenceFor ? ctx.referenceFor(defender) : null;
    if (dealsDamage && reference !== null && !freeBlock && personaFocus > 0) {
      // Pressure is only pressure if the attack does something. A body the
      // defender eats for free applies none of it — that is how a 2/2 used to
      // be talked into an untapped 8/8 wall — while a blocked attacker that
      // trades or forces a chump still applies most of it.
      const pressureShare = blockers.length ? 0.6 : 1;
      threat += clamp((defenderThreat - reference) * THREAT_FOCUS_WEIGHT,
        -THREAT_FOCUS_MERCY, THREAT_FOCUS_CEILING) * usefulShare * pressureShare * personaFocus;
    }
    let risk = 0;
    // A punisher is spent on the juiciest attacker first, so a cheap body is
    // deterred less than a real threat: losing a 1/1 to a deathtouch blocker
    // is a fair price for a swarm, losing the 6/6 commander is not.
    const attractiveness = myValue >= 5 ? 1 : myValue >= 3 ? 0.7 : 0.45;
    if (expendable) risk += 0;                                                  // it dies to the sweep either way
    else if (freeBlock) risk += (myValue * 1.05 + 3) * attractiveness;           // poginem, ništa ne dobijem
    else if (bestTradeLoss > 0) risk += (bestTradeLoss * 0.8 + 1) * attractiveness; // nepovoljan trade
    else if (blockers.length) risk += 0.8;                    // chump im poklanja tempo, mala cijena
    const vigilance = card.kw('vigilance');
    let combatBenefit = 0;
    if (stop) {
      // The defender can choose a killing block instead of this wall. Its
      // first strike may leave us with no damage, counters or life gain.
      if (!bestTradeLoss) {
        combatBenefit += stop.lifeGain * (player.life <= 12 ? 1 : 0.6);
        if (card.kw('wither') || card.kw('infect')) combatBenefit += baseHit * 0.6;
      }
      // Attack triggers do not require connecting with the defending player.
      // Collect the real, currently enabled triggers without emitting events.
      const attackTriggers = game.collectTriggers('attacks', { card, player, defender: target, firstThisTurn: true })
        .concat(game.collectTriggers('attackersDeclared', { player, attackers: [card] }))
        .filter(row => row.card.ctrl === player);
      combatBenefit += Math.min(6, attackTriggers.length * 3);
      risk += stop.defenderLifeGain * 0.6;
      if (!combatBenefit) {
        if (vigilance && !freeBlock && !bestTradeLoss && !stop.defenderLifeGain) combatBenefit = 1.2;
        else if (!expendable) risk += 8; // tapping into a wall creates no pressure or useful trade
      }
    }
    // Tijelo koje ne treba za pobjedu je vrjednije kod kuće nego tapnuto.
    if (alreadyLethal && !vigilance) risk += 1.2;
    if (!dealsDamage && !combatBenefit && !expendable) risk += 2.5; // dobrovoljni napad bez štete nema combat korist
    const tapsForMana = !vigilance && !!(card.def.mana && (!card.def.mana.cost || card.def.mana.cost.tap));
    if (tapsForMana) risk += game.turnNo <= 12 ? 3.5 : 1.75; // čuvaj rani mana razvoj za main 2/reakcije
    const swept = ctx && ctx.swept;
    const crackback = vigilance ? 0 : defenderCreatures.filter(creature => !creature.tapped && !(swept && swept(creature)))
      .reduce((sum, creature) => sum + Math.max(0, creature.power || 0), 0) * 0.08;
    const poisonPressure = target instanceof U.Player ? projected.poison * 2.5 : 0;
    // A body that is about to be swept away loses nothing by attacking: when
    // the defender lets it through, it connects, and a block spares nobody.
    // With no damage expected anywhere it goes for the table's biggest threat.
    const nothingToLose = expendable && baseHit > 0 ? 3 + hit * 0.2 + (dealsDamage ? 0 : defenderThreat * 0.01) : 0;
    const score = damageValue * 1.15 + poisonPressure + lethal + commander + threat + combatBenefit + nothingToLose - risk - crackback;
    return {
      score, freeBlock, expectedDamage: expDamage, expectedLifeLoss: projected.life,
      expectedPoison: projected.poison, bestTradeLoss,
      stalled: !!stop, combatBenefit,
      blockable: blockers.length > 0, blockerCount: blockers.length,
      drawsBlock: blockable && hit > 0 && !bestTradeLoss,
      dealsDamage, lethal: lethal > 0, poisonLethal: poisonLethal && canEliminate,
      commanderLethal: commanderFinish && canEliminate,
    };
  }

  function attackAssignmentScore(game, player, card, target, priorAttackers = 0, ctx = null) {
    return attackAssignmentAssessment(game, player, card, target, priorAttackers, ctx).score;
  }

  // A defender chooses blocks after seeing the entire attack. Do not give
  // the next attacker a clear path just because we offered a losing trade,
  // or sent something the defender cannot block. The full combat forecast
  // still checks all-out attacks that force lethal despite losing a creature.
  function assessNextAttack(game, player, card, target, ctx, committed) {
    const defender = MTG.defendingPlayerV92(target);
    const { pressure = 0, damage = 0 } = committed.get(defender) || {};
    const hit = attackAssignmentAssessment(game, player, card, target, pressure, ctx, damage);
    committed.set(defender, {
      pressure: pressure + Number(hit.drawsBlock),
      damage: damage + hit.expectedDamage,
    });
    return hit;
  }

  function scoreAttackPlan(game, player, assignments, ctx) {
    const committed = new Map();
    let score = 0;
    for (const { card, target } of assignments) score += assessNextAttack(game, player, card, target, ctx, committed).score;
    return { assignments, committed, score };
  }

  function beforeOwnAttackers(game, player) {
    return game.turnPlayer === player && (game.phase === 'main1' ||
      game.phase === 'combat' && game.step === 'begin');
  }

  // Value the attack enabled by proactive Crew before spending its pilots.
  // Project only the Vehicle's creature type; its age, tap state and attack
  // restrictions remain unchanged. Never mutate the live permanent here.
  function vehicleAttackValue(game, player, source) {
    if (!beforeOwnAttackers(game, player) || source.tapped ||
      source.sick && !source.kw('haste') || !game.canAttackAtAll(source)) return 0;
    const body = Object.create(source);
    body.cur = { ...source.cur, types: [...new Set([...source.cur.types, 'Creature'])] };
    const targets = game.legalDeclarationAttackTargets(body).filter(target =>
      !game.diplomacyAttackBlocked || !game.diplomacyAttackBlocked(player, target));
    return Math.max(0, ...targets.map(target => attackAssignmentScore(game, player, body, target)));
  }

  // Shared per-declaration cache for the attack planner.
  function attackPlanContext(game, player, view = null) {
    const threats = new Map(), creatures = new Map(), blockTrades = new Map();
    const creaturesOf = defender => {
      if (!creatures.has(defender)) creatures.set(defender, game.creatures(defender));
      return creatures.get(defender);
    };
    const threatFor = defender => {
      if (!threats.has(defender)) threats.set(defender, view
        ? MTG.assessPlayerThreat(view, player.idx, defender.idx).totalScore : playerThreatForGame(game, player, defender));
      return threats.get(defender);
    };
    // Every live opponent is scored once, so a defender can be compared with
    // the rest of the table instead of judged on an absolute number.
    let table = null;
    const tableThreats = () => {
      if (!table) table = player.opponents(game).filter(rival => !rival.lost).map(rival => [rival, threatFor(rival)]);
      return table;
    };
    return {
      threatFor, creaturesOf,
      blockTradesFor: (card, defender) => {
        const key = `${card.iid}>${defender.idx}`;
        if (!blockTrades.has(key)) blockTrades.set(key, attackBlockTrades(game, player, card, defender, creaturesOf(defender)));
        return blockTrades.get(key);
      },
      // The average threat of the OTHER opponents. Above it means this player
      // is the table's problem; below it means someone else is.
      referenceFor: defender => {
        const rows = tableThreats().filter(([rival]) => rival !== defender);
        if (!rows.length) return null;
        return rows.reduce((sum, [, value]) => sum + value, 0) / rows.length;
      },
    };
  }
  MTG.botAttackPlanContext = attackPlanContext;

  // Wide boards (token swarms) are planned for the most relevant bodies only;
  // everything past these limits is treated as interchangeable fodder.
  // How hard the table's threat ranking pulls an attack. At the median spread
  // (~13 points) the leader is worth about a whole extra attacker; a runaway
  // (p90 spread ~80) becomes the only sensible target. The mercy cap keeps the
  // penalty for hitting the weakest player from ever forbidding a lethal swing.
  const THREAT_FOCUS_WEIGHT = 0.55;
  const THREAT_FOCUS_CEILING = 30;
  // Sparing the player who is behind must bias the choice, never veto the
  // attack: at 12 a bot with one good probe attack and no better target simply
  // stayed home. Five is under a typical attack's own score.
  const THREAT_FOCUS_MERCY = 5;
  const WIDE_BOARD_ATTACKERS = 28;
  const WIDE_BOARD_BLOCK_TARGETS = 24;
  const WIDE_BOARD_SHIELDS = 16;
  const MENACE_PARTNER_LIMIT = 6;
  const FORECAST_ATTACKER_LIMIT = 24;
  const WIDE_BOARD_FORECAST_PLANS = 6;
  const WIDE_BOARD_SWARM_SHIELDS = 8;
  const WIDE_BOARD_SWARM_BLOCK_TARGETS = 12;
  const SMALL_COMBAT_LIMIT = 6;
  const LAST_CHANCE_BLOCK_LIMIT = 128;
  const WINNING_ATTACK_SCORE = 1_000_000;
  const EMPTY_LIST = Object.freeze([]);
  // Jedna pretraga blokova pravi hiljade prognoza nad ISTIM nizom napadača;
  // poredak se zato računa jednom po nizu.
  const RANKED_ATTACKERS = new WeakMap();
  function rankedAttackers(attackers) {
    let ranked = RANKED_ATTACKERS.get(attackers);
    if (!ranked) {
      ranked = attackers.slice().sort(byCombatWeight);
      RANKED_ATTACKERS.set(attackers, ranked);
    }
    return ranked;
  }
  function byCombatWeight(a, b) {
    return (Math.max(0, b.power || 0) + Math.max(0, b.toughness || 0) * 0.3) - (Math.max(0, a.power || 0) + Math.max(0, a.toughness || 0) * 0.3) || a.iid - b.iid;
  }
  // The bounded search must still consider the 1/1 carrying the final poison
  // counter or commander hit among a swarm of larger, nonlethal bodies.
  function blockTargets(game, defender, attackers, limit, initial = {}) {
    if (attackers.length <= limit) return attackers;
    const urgent = [], ordinary = [];
    const poison = initial.poison ?? defender.poison ?? 0;
    const damage = initial.commanderDamage ? initial : defender;
    for (const card of rankedAttackers(attackers)) {
      const hits = card.kw('double strike') ? 2 : 1;
      const amount = Math.max(0, card.power || 0) * hits;
      const counters = projectedPlayerDamage(card, amount, hits).poison;
      const lethal = counters > 0 && poison + counters >= 10 || commanderHitLethal(game, damage, card, amount);
      (lethal ? urgent : ordinary).push(card);
    }
    return urgent.concat(ordinary).slice(0, limit);
  }
  function byBlockingWeight(a, b) {
    const weight = card => Math.max(0, card.power) + Math.max(0, card.toughness - card.damage) * 0.6 +
      (card.kw('deathtouch') && card.power > 0 ? 12 : 0) +
      (card.kw('first strike') || card.kw('double strike') ? Math.max(0, card.power) : 0) +
      (damageProtectionSaves(card) ? 6 : 0);
    return weight(b) - weight(a) || a.iid - b.iid;
  }

  const availableToBlock = card => (!card.tapped || card.cur.tappedCanBlockV43) && !card.cur.cantBlock;

  // Only assignments and the set of available blockers change during these
  // forecasts. Pair legality is checked by the engine once per physical pair.
  // A fresh decision gets a fresh map, including after a blink or a new grant.
  function combatPairLookup(check) {
    const pairs = new Map();
    return (first, second) => {
      let row = pairs.get(second);
      if (!row) pairs.set(second, row = new Map());
      if (!row.has(first)) row.set(first, check(first, second));
      return row.get(first);
    };
  }
  const blockPermissions = game => combatPairLookup((blocker, attacker) => game.canBlock(blocker, attacker));
  // Protection is directional. Forecast hits mutate only their own damage
  // model, never the actual cards, rules or controller relationships.
  const damageProtection = game => combatPairLookup((target, source) => game.isProtectedFrom(target, source));

  // A weight-only cut can discard the only creature that can block a flyer,
  // a shadow creature or a skulk attacker. Keep the search width unchanged,
  // but reserve legal answers to the most restricted attackers first. This
  // only selects candidates. The planner still decides the actual blocks.
  function defensiveOptions(game, potential, attackers, limit, canBlock = blockPermissions(game)) {
    const ranked = potential.length > limit ? potential.slice().sort(byBlockingWeight) : potential;
    const blockers = ranked.slice(0, limit);
    // A pair's legality is stable throughout this one declaration. Reuse it
    // across beam branches and greedy rounds, never across game decisions.
    const legal = new Map(attackers.map(attacker =>
      [attacker, new Set(blockers.filter(card => canBlock(card, attacker)))]));
    if (ranked.length <= limit) return { blockers, legal };

    const restricted = attackers.filter(card => legal.get(card).size < limit)
      .sort((a, b) => legal.get(a).size - legal.get(b).size);
    const reserved = new Set();
    for (const attacker of restricted) {
      const { min, max } = game.blockerBounds(attacker);
      if (min > max || reserved.size + min > limit) continue;
      const group = [...legal.get(attacker)].filter(card => !reserved.has(card)).slice(0, min);
      for (let i = limit; group.length < min && i < ranked.length; i++) {
        const card = ranked[i];
        if (!reserved.has(card) && canBlock(card, attacker)) group.push(card);
      }
      // Never sacrifice a slot for half a menace block.
      if (group.length === min) for (const card of group) reserved.add(card);
    }
    let last = blockers.length - 1;
    for (const card of reserved) {
      if (blockers.includes(card)) continue;
      while (reserved.has(blockers[last])) last--;
      blockers[last--] = card;
      for (const attacker of attackers) if (canBlock(card, attacker)) legal.get(attacker).add(card);
    }
    return { blockers, legal };
  }

  // Consider joint blocks atomically: one or two 1/1s can each be a bad block,
  // while three or four together kill a valuable commander. Cheap-damage and
  // durable-first prefixes cover those trades without an exponential subset
  // search. Every candidate still goes through the combat damage forecast.
  function blockGroups(game, attacker, legal, already = 0) {
    const bounds = game.blockerBounds(attacker);
    const need = Math.max(1, bounds.min - already), maximum = Math.min(legal.length, bounds.max - already);
    if (maximum < need) return [];
    const groups = [], seen = new Set();
    const add = group => {
      const key = group.map(card => card.iid).sort((a, b) => a - b).join(',');
      if (!seen.has(key)) { seen.add(key); groups.push(group); }
    };
    for (let i = 0; i < legal.length; i++) {
      const partners = need > 1 ? combinations(legal.slice(i + 1), need - 1, need - 1, MENACE_PARTNER_LIMIT) : [[]];
      for (const partner of partners) add([legal[i], ...partner]);
    }
    if (maximum > need) {
      const efficiency = new Map(legal.map(card => [card, permanentGameValue(game, card, card.ctrl) /
        Math.max(1, card.kw('deathtouch') ? attacker.toughness :
          (game.dmgAmount(card, 'first') || game.dmgAmount(card, 'normal')) * (card.kw('double strike') ? 2 : 1))]));
      const orders = [legal.slice().sort((a, b) => efficiency.get(a) - efficiency.get(b) || a.iid - b.iid),
        legal.slice().sort((a, b) => (b.toughness - b.damage) - (a.toughness - a.damage) || byBlockingWeight(a, b))];
      for (const order of orders) for (let n = need + 1; n <= maximum; n++) add(order.slice(0, n));
    }
    return groups;
  }

  function attackBlockTrades(game, player, attacker, defender, creatures) {
    const blockers = creatures.filter(blocker => game.canBlock(blocker, attacker));
    const result = { blockers, freeBlock: false, bestTradeLoss: 0, damage: Infinity, punishers: new Set(), stops: [] };
    const minimum = game.blockerBounds(attacker).min;
    if (blockers.length < minimum) return result;
    const candidates = blockers.length > WIDE_BOARD_SHIELDS
      ? blockers.slice().sort(byBlockingWeight).slice(0, Math.max(WIDE_BOARD_SHIELDS, minimum)) : blockers;
    const myValue = permanentGameValue(game, attacker, player);
    const values = new Map(candidates.map(card => [card, permanentGameValue(game, card, player)]));
    for (const group of blockGroups(game, attacker, candidates)) {
      const outcome = forecastCombat(game, defender, [attacker], group.map(blocker => ({ blocker, attacker })));
      if (outcome.damage === 0 && !outcome.dead.has(attacker) && !outcome.removed.has(attacker) &&
        group.every(blocker => !outcome.dead.has(blocker) && !outcome.removed.has(blocker))) {
        result.stops.push({ blockers: group, lifeGain: outcome.lifeGain.get(player) || 0,
          defenderLifeGain: outcome.lifeGain.get(defender) || 0 });
      }
      if (!outcome.dead.has(attacker)) continue;
      const paid = group.reduce((sum, card) => sum + (outcome.dead.has(card) ? values.get(card) : 0), 0);
      const loss = myValue - paid;
      // The small preference for our own permanents must not turn an even
      // exchange into a losing trade (for example, two identical Titans).
      if (loss <= Math.max(0.5, myValue * 0.1)) continue;
      result.freeBlock ||= paid === 0;
      result.bestTradeLoss = Math.max(result.bestTradeLoss, loss);
      result.damage = Math.min(result.damage, outcome.damage);
      for (const blocker of group) result.punishers.add(blocker);
    }
    return result;
  }
  // Diplomacy uses the exact same public combat-risk model as the bot planner.
  // This prevents a political promise from calling an attack "available" when
  // the combat AI can already see that a defender will eat the attacker for free.
  MTG.assessAttackAssignment = attackAssignmentAssessment;

  // Bounded, public-board combat forecast. Never resolves scripts or reads an
  // opponent's hand. It ranks declarations; the rules engine still executes
  // all damage, triggers, replacements and legality in the actual game.
  function forecastCombat(game, defender, attackers, assignments, initial = {}) {
    // Blokovi se traže po napadaču. Filtriranje cijele liste unutar petlje po
    // napadačima je pravilo O(napadači × blokeri) posla po prognozi, što je na
    // tabli sa stotinu tokena samo po sebi zamrzavalo deklaraciju napada.
    const blockersByAttacker = new Map();
    for (const item of assignments) {
      const list = blockersByAttacker.get(item.attacker);
      if (list) list.push(item.blocker);
      else blockersByAttacker.set(item.attacker, [item.blocker]);
    }
    // Roj od stotinu 1/1 tokena nijedna strana ionako ne blokira — pretraga
    // blokova ih je već ograničavala. Modeluju se najteža tijela i sve što je
    // stvarno blokirano, a ostatak samo doda svoju štetu braniocu. Bez toga je
    // svaka prognoza gradila mapu stanja za cijelu tablu.
    // A human's block preview takes one explicit assignment. Keep all its
    // lanes, including targets other than the defending player. AI searches
    // still use the bounded model for thousands of alternative assignments.
    const review = initial.review;
    let modeled = attackers, swarm = EMPTY_LIST;
    if (!review && attackers.length > FORECAST_ATTACKER_LIMIT) {
      const ranked = rankedAttackers(attackers);
      modeled = ranked.slice(0, FORECAST_ATTACKER_LIMIT);
      swarm = [];
      for (const card of ranked.slice(FORECAST_ATTACKER_LIMIT)) {
        if (blockersByAttacker.has(card)) modeled.push(card);
        else swarm.push(card);
      }
    }
    const cards = [...new Set([...modeled, ...assignments.map(item => item.blocker)])];
    const state = new Map(cards.map(card => [card, {
      damage: initial.freshTurn ? 0 : Number(card.damage || 0),
      toughness: Math.max(0, card.toughness), dead: false,
      // The live power/toughness already includes existing counters. Track
      // only new forecast counters so a clone never applies them twice.
      counterReduction: 0,
      shield: Number(card.counters && card.counters.shield || 0),
      regen: Number(card.regenShield || 0), removed: false,
    }]));
    if (review) for (const [card, row] of state) {
      row.threshold = game.lethalDamageThreshold(card);
    }
    const result = { life: initial.life ?? defender.life, poison: initial.poison ?? (defender.poison || 0),
      commanderDamage: Object.assign({}, initial.commanderDamage || defender.commanderDamage),
      dead: new Set(), removed: new Set(), lifeGain: new Map(), damage: 0, lethal: false };
    const destinationAllowsPlayerDamage = attacker => {
      const target = attacker.attacking;
      return !target?.combatDestinationRemoved || target.formerPlaneswalker &&
        attacker.cur.trampleOverWalkersV90 && attacker.kw('trample') &&
        target.defendingPlayer === defender && !defender.lost;
    };
    const active = card => !state.get(card).dead && !state.get(card).removed;
    // dmgAmount je najskuplji poziv u prognozi, a unutar jedne prognoze je
    // konstanta po karti — mijenja se samo lokalni counterReduction. Pretraga
    // blokova pravi stotine prognoza nad istom tablom, pa dijeli jednu mapu.
    const baseDamage = initial.baseDamage || new Map();
    const printedDamage = card => {
      let value = baseDamage.get(card);
      if (value === undefined) {
        value = game.dmgAmount(card, 'first') || game.dmgAmount(card, 'normal');
        baseDamage.set(card, value);
      }
      return value;
    };
    // On an ordinary board there is no first damage step. Avoid running
    // an entire second forecast of every candidate with zero damage.
    const strikesFirst = card => card.kw('first strike') || card.kw('double strike');
    const firstStep = !initial.firstStrikeDone && (cards.some(strikesFirst) || swarm.some(strikesFirst));
    for (const step of firstStep ? ['first', 'normal'] : ['normal']) {
      const hits = [], blockedAttackers = new Map();
      const amount = card => {
        const first = card.kw('first strike'), double = card.kw('double strike');
        if (initial.firstStrikeDone ? card.meta._dealtFirstStrike && !double
          : step === 'first' ? !(first || double) : first && !double) return 0;
        const row = state.get(card);
        return Math.max(0, printedDamage(card) - (row ? row.counterReduction : 0));
      };
      for (const card of swarm) {
        const dealt = amount(card);
        if (dealt > 0 && destinationAllowsPlayerDamage(card)) hits.push({ source: card, target: defender, n: dealt });
      }
      for (const attacker of modeled.filter(active)) {
        const assigned = blockersByAttacker.get(attacker) || [];
        const bounds = initial.bounds?.get(attacker) || game.blockerBounds(attacker);
        const legalBlock = initial.declared ? assigned.length > 0
          : assigned.length >= bounds.min && assigned.length <= bounds.max;
        const blockers = legalBlock ? assigned.filter(active).sort((a, b) => review
          ? state.get(a).threshold - state.get(a).damage - state.get(b).threshold + state.get(b).damage
          : state.get(a).toughness - state.get(a).damage - state.get(b).toughness + state.get(b).damage || a.iid - b.iid) : [];
        // The attacker's assignment sorts blockers by remaining toughness.
        // Incoming hits still follow the original declarations. That order
        // matters when a single shield faces more than one blocker.
        const responding = review && legalBlock ? assigned.filter(active) : blockers;
        for (const blocker of responding) {
          if (!blockedAttackers.has(blocker)) blockedAttackers.set(blocker, []);
          blockedAttackers.get(blocker).push(attacker);
        }
        let remaining = amount(attacker);
        for (let index = 0; index < blockers.length; index++) {
          const blocker = blockers[index];
          // An indestructible blocker can already have lethal damage marked
          // after first strike. It absorbs zero more trample damage in that case.
          const needed = Math.max(0, (review ? state.get(blocker).threshold : state.get(blocker).toughness) - state.get(blocker).damage);
          const lethal = attacker.kw('deathtouch') ? Math.min(1, needed) : needed;
          const dealt = index === blockers.length - 1 && !attacker.kw('trample') ? remaining : Math.min(remaining, lethal);
          if (dealt > 0) hits.push({ source: attacker, target: blocker, n: dealt });
          remaining -= dealt;
        }
        if (remaining > 0 && destinationAllowsPlayerDamage(attacker) &&
          ((!legalBlock && !(initial.declared && attacker.wasBlocked)) || attacker.kw('trample'))) {
          if (review) review.destination(attacker, remaining, hits);
          else hits.push({ source: attacker, target: defender, n: remaining });
        }
      }
      for (const [blocker, attacking] of blockedAttackers) {
        const hit = amount(blocker);
        if (!hit) continue;
        const stats = review ? card => ({toughness:state.get(card).threshold, damage:state.get(card).damage}) : card => state.get(card);
        for (const { attacker, n } of game.assignBlockerDamage(blocker, attacking, hit, stats)) {
          hits.push({ source: blocker, target: attacker, n });
        }
      }
      for (const { source, target, n } of hits) {
        if ((review || target !== defender) && (initial.protectedFrom
          ? initial.protectedFrom(target, source) : game.isProtectedFrom(target, source))) continue;
        const targetState = state.get(target);
        if (targetState && targetState.shield > 0) { targetState.shield--; continue; }
        if (review && !review.hit(step, source, target, n, targetState)) continue;
        if (source.kw('lifelink')) result.lifeGain.set(source.ctrl, (result.lifeGain.get(source.ctrl) || 0) + n);
        if (target === defender) {
          result.damage += n;
          const projected = projectedPlayerDamage(source, n, 1);
          result.poison += projected.poison;
          result.life -= projected.life;
          if (source.commander) addCommanderHit(result.commanderDamage, source, n);
        } else if (targetState) {
          if (source.kw('infect') || source.kw('wither')) {
            targetState.toughness -= n;
            if (review) targetState.threshold = Math.max(0, targetState.threshold - n);
            targetState.counterReduction += n;
          }
          else targetState.damage += n;
          if (source.kw('deathtouch')) targetState.deathtouched = true;
        }
      }
      for (const card of cards.filter(active)) {
        const row = state.get(card);
        const destroy = (review
          ? row.damage > 0 && row.damage >= row.threshold && MTG.oracleDamageLethalAllowedV88?.(game, card) !== false
          : row.damage >= row.toughness) || row.deathtouched;
        if (row.toughness <= 0 || (destroy && !card.kw('indestructible') && !row.regen)) {
          row.dead = true; result.dead.add(card);
        } else if (destroy && !card.kw('indestructible') && row.regen) {
          row.regen--; row.removed = true; result.removed.add(card);
        }
      }
      // Lifelink in this damage step is simultaneous with damage, but a later
      // normal-damage lifelink hit cannot rescue first-strike lethal.
      const lifeNow = result.life + (result.lifeGain.get(defender) || 0);
      result.commanderPeak = commanderPeak(result.commanderDamage, initial.partnerGroups ?? partnerGroups(game));
      if (lifeNow <= 0 || result.poison >= 10 || result.commanderPeak >= 21) result.lethal = true;
      if (review) {
        review.step(step, result, lifeNow);
        if (result.lethal) break;
      }
    }
    result.life += result.lifeGain.get(defender) || 0;
    return result;
  }

  MTG.traceBlockDamage = (game, defender, attackers, assignments, review) =>
    forecastCombat(game, defender, attackers, assignments, {review, declared:true});

  function combatDanger(result) {
    const commander = result.commanderPeak ?? commanderPeak(result.commanderDamage);
    return (result.lethal ? 50000 : 0) + Math.max(0, 12 - result.life) * 3 +
      Math.max(0, commander - 15) * 4 + Math.max(0, result.poison - 5) * 8;
  }

  function defenseScore(game, player, outcome, initialLife = player.life) {
    let score = -combatDanger(outcome) - Math.max(0, initialLife - outcome.life) * (initialLife <= 12 ? 2.5 : 0.45);
    for (const card of outcome.dead) score += permanentGameValue(game, card, player) * (card.ctrl === player ? -0.8 : 0.85);
    return score;
  }

  // Greedy trades can spend the only reach creature on a ground attacker,
  // and the tactical search deliberately drops bodies on very wide boards.
  // When that predicts lethal, try a full declaration by matching blockers
  // to attackers. Each augmenting path can relocate earlier blocks while
  // preserving their counts. The forecast still decides whether it helps.
  function coveringBlocks(game, player, attackers, potential, initial, canBlock) {
    const shields = potential.slice().sort(byBlockingWeight);
    const defenders = new Map(attackers.map(card => [card, new Set()]));
    const duties = new Map(shields.map(card => [card, new Set()]));
    const poison = initial.poison ?? player.poison ?? 0;
    const damage = initial.commanderDamage ? initial : player;
    const threats = attackers.map(card => {
      const hits = card.kw('double strike') ? 2 : 1;
      const amount = hits * (game.dmgAmount(card, 'first') || game.dmgAmount(card, 'normal'));
      const counters = projectedPlayerDamage(card, amount, hits).poison;
      const urgent = counters > 0 && poison + counters >= 10 || commanderHitLethal(game, damage, card, amount);
      return { card, amount, urgent, ...game.blockerBounds(card) };
    }).sort((a, b) => b.urgent - a.urgent || b.amount - a.amount || a.card.iid - b.card.iid);
    const assign = (card, blocker) => {
      duties.get(blocker).add(card);
      defenders.get(card).add(blocker);
    };
    const release = (card, blocker) => {
      duties.get(blocker).delete(card);
      defenders.get(card).delete(blocker);
    };
    // Deterministic work bound for huge token piles. Check spare capacity
    // first, so interchangeable tokens need no chain of reassignments.
    let budget = 32768;
    const match = (card, seen = new Set()) => {
      const occupied = [];
      for (const blocker of shields) {
        if (--budget < 0) return false;
        const assigned = duties.get(blocker);
        if (seen.has(blocker) || assigned.has(card) || !canBlock(blocker, card)) continue;
        if (assigned.size < game.blockerCapacity(blocker)) {
          assign(card, blocker);
          return true;
        }
        occupied.push(blocker);
      }
      for (const blocker of occupied) {
        if (seen.has(blocker)) continue;
        seen.add(blocker);
        for (const other of duties.get(blocker)) if (match(other, seen)) {
          release(other, blocker);
          assign(card, blocker);
          return true;
        }
      }
      return false;
    };
    for (const { card, min, max, amount } of threats) {
      if (budget <= 0) break;
      if (!amount || min > max || min > shields.length) continue;
      const group = defenders.get(card);
      while (group.size < min && match(card)) { /* menace requires a full group */ }
      if (group.size < min) for (const blocker of group) release(card, blocker);
    }
    const assignments = [];
    for (const [attacker, group] of defenders) for (const blocker of group) assignments.push({ blocker, attacker });
    return assignments;
  }

  // Covering every attacker is not enough if the wrong blocker takes a
  // trampler. Before calling a small combat lethal, try other complete
  // declarations, including double blocks. Bound work even on a real win.
  function findSurvivingBlocks(game, player, attackers, potential, initial, canBlock) {
    if (attackers.length < 2 || attackers.length > SMALL_COMBAT_LIMIT ||
        potential.length < 2 || potential.length > SMALL_COMBAT_LIMIT) return null;
    const capacity = new Map(potential.map(card => [card, game.blockerCapacity(card)]));
    // Small blockers can cover ordinary attacks. A trampler may require
    // extra toughness or a first-strike kill, so rank those blocks by how
    // much actually gets through before sharing blockers across attackers.
    const choices = attackers.map(attacker => {
      const { min, max } = initial.bounds.get(attacker);
      const trample = attacker.kw('trample');
      const legal = potential.filter(blocker => canBlock(blocker, attacker))
        .sort((a, b) => (a.toughness - a.damage) - (b.toughness - b.damage));
      const limit = trample || legal.some(card => card.kw('lifelink')) ? max : min;
      const groups = combinations(legal, min, Math.min(limit, legal.length), LAST_CHANCE_BLOCK_LIMIT).map(cards => {
        const pairs = cards.map(blocker => ({ blocker, attacker }));
        const damage = trample ? forecastCombat(game, player, [attacker], pairs, initial).damage : 0;
        return { pairs, damage };
      }).sort((a, b) => a.damage - b.damage || a.pairs.length - b.pairs.length);
      const hit = (game.dmgAmount(attacker, 'first') || game.dmgAmount(attacker, 'normal')) *
        (attacker.kw('double strike') ? 2 : 1);
      return { groups, trample, priority: hit / min };
    }).filter(row => row.groups.length).sort((a, b) => b.trample - a.trample || b.priority - a.priority);
    let remaining = LAST_CHANCE_BLOCK_LIMIT;
    const search = (index, assignments) => {
      if (!remaining) return null;
      if (index === choices.length) {
        remaining--;
        const outcome = forecastCombat(game, player, attackers, assignments, initial);
        return !outcome.lethal && game.blockDeclarationLegal(attackers, assignments) ? { assignments, outcome } : null;
      }
      for (const { pairs } of choices[index].groups) {
        if (!remaining) break;
        if (pairs.some(({ blocker }) => !capacity.get(blocker))) continue;
        for (const { blocker } of pairs) capacity.set(blocker, capacity.get(blocker) - 1);
        const defense = search(index + 1, assignments.concat(pairs));
        if (defense) return defense;
        for (const { blocker } of pairs) capacity.set(blocker, capacity.get(blocker) + 1);
      }
      return search(index + 1, assignments);
    };
    return search(0, []);
  }

  // Greedy defense supplements the declaration beam with complete groups,
  // including profitable joint blocks whose individual prefixes lose material.
  function survivalBlocks(game, player, attackers, potential, initial = {},
    scoreOutcome = outcome => defenseScore(game, player, outcome, initial.life ?? player.life)) {
    // Every forecast of this search reads the same unchanged board.
    if (!initial.baseDamage) initial = { ...initial, baseDamage: new Map(), partnerGroups: partnerGroups(game) };
    if (!initial.bounds) initial = { ...initial, bounds: new Map(attackers.map(card => [card, game.blockerBounds(card)])) };
    if (!initial.protectedFrom) initial = { ...initial, protectedFrom: damageProtection(game) };
    let assignments = [];
    let outcome = forecastCombat(game, player, attackers, assignments, initial);
    let score = scoreOutcome(outcome);
    if (!attackers.length || !potential.length) return { assignments, outcome, score };
    // A token wall of 1/1s adds nothing but search cost: the greedy pass keeps
    // the bodies that can actually change a forecast. Without this cap the
    // declaration search grew with the square of the board and locked the tab.
    // Što je tabla šira, to pretraga brže eksplodira (runde × napadači ×
    // blokeri × prognoza). Na roju se zato traži manje, ali stabilno jezgro.
    const wide = attackers.length > FORECAST_ATTACKER_LIMIT || potential.length > WIDE_BOARD_SHIELDS;
    const shieldLimit = wide ? WIDE_BOARD_SWARM_SHIELDS : WIDE_BOARD_SHIELDS;
    const targetLimit = wide ? WIDE_BOARD_SWARM_BLOCK_TARGETS : WIDE_BOARD_BLOCK_TARGETS;
    const blockCandidates = blockTargets(game, player, attackers, targetLimit, initial);
    const canBlock = initial.canBlock || blockPermissions(game);
    const { blockers: available, legal: options } = defensiveOptions(game, potential, blockCandidates, shieldLimit, canBlock);
    let rounds = 0;
    while (available.length && rounds++ < shieldLimit) {
      let best = null;
      for (const attacker of blockCandidates) {
        const eligible = options.get(attacker);
        const legal = available.filter(card => eligible.has(card) && !assignments.some(pair => pair.blocker === card && pair.attacker === attacker));
        const already = assignments.filter(pair => pair.attacker === attacker).length;
        const bounds = initial.bounds.get(attacker);
        if (already >= bounds.max) continue;
        for (const picks of blockGroups(game, attacker, legal, already)) {
          const next = assignments.concat(picks.map(blocker => ({ blocker, attacker })));
          const result = forecastCombat(game, player, attackers, next, initial);
          const value = scoreOutcome(result);
          if (value > score + 0.01 && (!best || value > best.score)) best = { assignments: next, outcome: result, score: value, picks };
        }
      }
      if (!best) break;
      ({ assignments, outcome, score } = best);
      for (const card of best.picks) if (assignments.filter(pair => pair.blocker === card).length >= game.blockerCapacity(card)) available.splice(available.indexOf(card), 1);
    }
    if (outcome.lethal) {
      const cover = coveringBlocks(game, player, attackers, potential, initial, canBlock);
      if (cover.length && game.blockDeclarationLegal(attackers, cover)) {
        const result = forecastCombat(game, player, attackers, cover, initial);
        const value = scoreOutcome(result);
        if (value > score) { assignments = cover; outcome = result; score = value; }
      }
      if (outcome.lethal) {
        const defense = findSurvivingBlocks(game, player, attackers, potential, initial, canBlock);
        if (defense) return { ...defense, score: scoreOutcome(defense.outcome) };
      }
    }
    return { assignments, outcome, score };
  }

  function isStationAbility(entry) {
    return !!(entry.card.def.stationCreatureAt && entry.ability?.cost?.tapCreature);
  }

  function canAttackNextTurn(game, card, target) {
    if (card.cur.cantAttack || card.tapped &&
      (Number(card.counters.stun || 0) > 0 || card.def.doesntUntap || card.cur.cantUntap)) return false;
    // Current-turn legality includes summoning sickness. Forecast the next
    // ordinary untap without changing the live object or its printed rules.
    const ready = Object.create(card);
    ready.sick = false; ready.tapped = false;
    return game.canAttackAtAll(ready) && game.canAttackTarget(ready, target);
  }

  // Evaluate Station as a plan to unlock a printed tier, including all of its
  // tap payments. Extra charge alone is not a payoff. Only public battlefield
  // information enters this forecast; opponents untap before our next turn.
  function stationDefense(game, player, blockers) {
    let position = { life: player.life, poison: player.poison || 0,
      commanderDamage: { ...player.commanderDamage }, freshTurn: true };
    let danger = 0;
    const seat = game.players.indexOf(player);
    const ordered = game.players.slice(seat + 1).concat(game.players.slice(0, seat));
    for (const opponent of ordered.filter(p => !p.lost && p !== player)) {
      const attackers = game.creatures(opponent).filter(card => canAttackNextTurn(game, card, player));
      if (!attackers.length) continue;
      const { outcome } = survivalBlocks(game, player, attackers, blockers, position);
      position = { life: outcome.life, poison: outcome.poison,
        commanderDamage: outcome.commanderDamage, freshTurn: true };
      danger = Math.max(danger, combatDanger(outcome));
      blockers = blockers.filter(card => !outcome.dead.has(card) && !outcome.removed.has(card));
      if (outcome.lethal) break;
    }
    return danger + Math.max(0, player.life - position.life) * (player.life <= 12 ? 3 : 1.2);
  }

  // A tap payment removes a GROUP of blockers until our next untap. Forecast
  // only public, legal attacks in that interval, carrying casualties and life
  // between opponents. In particular, an early opponent's end step is not the
  // last opponent's end step. Cache only within this immutable decision window.
  function tapDefense(game, player) {
    const blockers = game.creatures(player).filter(availableToBlock);
    const relevant = new Set(blockers.filter(card => !card.cur.tappedCanBlockV43));
    const committed = new Map();
    const windows = [];
    const active = game.players.indexOf(game.turnPlayer);
    for (let offset = game.turnPlayer === player ? 1 : 0; offset < game.players.length; offset++) {
      const opponent = game.players[(Math.max(0, active) + offset) % game.players.length];
      if (opponent === player) break;
      if (opponent.lost) continue;
      const current = offset === 0;
      if (current && (game.phase === 'combat'
        ? !game.combat || ['damage', 'endCombat'].includes(game.step)
        : !['untap', 'upkeep', 'draw', 'main1'].includes(game.phase) || opponent.turnState.reachedDeclareAttackers)) continue;
      const declared = current && game.phase === 'combat' && game.combat.blockersDeclared;
      const attackers = current && game.phase === 'combat' && game.combat.attackers.length
        ? game.combat.attackers.filter(card => card.zone === 'battlefield' && card.attacking === player)
        : game.creatures(opponent).filter(card => current
          ? !card.tapped && game.canAttackAtAll(card) && game.canAttackTarget(card, player)
          : canAttackNextTurn(game, card, player));
      if (attackers.length) windows.push({ attackers, current, declared });
    }
    const cache = new Map();
    const baseDamage = new Map();
    const canBlock = blockPermissions(game);
    const protectedFrom = damageProtection(game);
    const score = (taps = [], lifeLoss = 0) => {
      // Tapping a land or a body that cannot block leaves the same defense.
      const removed = new Set(taps.filter(card => relevant.has(card)));
      const key = [...removed].map(card => card.iid).sort((a, b) => a - b).join(',') + ':' + lifeLoss;
      if (cache.has(key)) return cache.get(key);
      let remaining = blockers.filter(card => !removed.has(card) || card.cur.tappedCanBlockV43);
      let position = { life: player.life - lifeLoss, poison: player.poison || 0,
        commanderDamage: { ...player.commanderDamage } };
      let danger = combatDanger({ ...position, lethal: position.life <= 0 });
      for (const window of windows) {
        const initial = { ...position, freshTurn: !window.current, baseDamage, canBlock, protectedFrom };
        // Tapping a declared blocker does not undo its block. Forecast that
        // combat unchanged, but do not reuse a tapped/dead body next turn.
        const plan = window.declared ? null : survivalBlocks(game, player, window.attackers, remaining, initial);
        if (plan && !removed.size && !lifeLoss) {
          for (const {blocker, attacker} of plan.assignments) {
            const weight = Math.max(1, attacker.power) * (attacker.kw('double strike') ? 2 : 1);
            committed.set(blocker, (committed.get(blocker) || 0) + weight);
          }
        }
        const outcome = window.declared ? forecastCombat(game, player, window.attackers,
          window.attackers.flatMap(attacker => (attacker.blockedBy || [])
            .filter(blocker => blocker.zone === 'battlefield').map(blocker => ({ attacker, blocker }))),
          { ...initial, declared: true, firstStrikeDone: game.step === 'firstStrike' })
          : plan.outcome;
        position = outcome;
        danger = Math.max(danger, combatDanger(outcome));
        remaining = remaining.filter(card => !outcome.dead.has(card) && !outcome.removed.has(card));
        if (outcome.lethal) break;
      }
      const value = danger + Math.max(0, player.life - position.life) * (player.life <= 12 ? 3 : 1.2);
      cache.set(key, value);
      return value;
    };
    const baseline = score();
    return { committed, relevant, exposure: (taps, lifeLoss = 0) => {
      if (lifeLoss >= player.life) return 1000000;
      // Paying one life is not itself an incoming attack. Charge its ordinary
      // resource value once; retain any extra combat/poison/commander danger it
      // causes (including a newly lethal attack after the draw).
      const inherentLifePressure = Math.max(0, 12 - player.life + lifeLoss) * 3 - Math.max(0, 12 - player.life) * 3;
      return Math.max(0, score(taps, lifeLoss) - baseline - inherentLifePressure -
        lifeLoss * (player.life <= 12 ? 3 : 1.2)) + lifeLoss * (player.life <= 5 ? 1.35 : 0.55);
    } };
  }

  // Ranking scores every action against one unchanged board, and the mana
  // solver asks for the same creature order for each of them. Build the tap
  // forecast once per ranking; outside a ranking nothing is kept.
  function rankingTapDefense(game, player) {
    const scope = scoringManaMemo && scoringManaMemo.game === game ? scoringManaMemo : null;
    if (!scope) return tapDefense(game, player);
    const forecasts = scope.tapDefense || (scope.tapDefense = new Map());
    let defense = forecasts.get(player);
    if (!defense) { defense = tapDefense(game, player); forecasts.set(player, defense); }
    return defense;
  }

  function routineTapExposure(game, player, source) {
    return !source.is('Creature') || source.tapped ? 0 : rankingTapDefense(game, player).exposure([source]);
  }

  function tapPayment(game, player, pool, count, defense, fixed = []) {
    const picks = [];
    // Bound wide token boards without restricting the engine's legal pool.
    const candidates = pool.filter(card => !fixed.includes(card)).slice().sort((a, b) =>
      permanentGameValue(game, a, player) - permanentGameValue(game, b, player) || a.iid - b.iid)
      .slice(0, Math.max(24, count));
    while (picks.length < count && candidates.length) {
      let best = null, bestScore = Infinity;
      for (const card of candidates) {
        const score = defense.exposure(fixed.concat(picks, card)) + permanentGameValue(game, card, player) * 0.06;
        if (score < bestScore) { best = card; bestScore = score; }
      }
      picks.push(best); candidates.splice(candidates.indexOf(best), 1);
    }
    return picks;
  }

  const tapChoiceKinds = new Set(['tapCost', 'addlTap', 'hazelMana']);
  const routineValueEffects = effects => effects.every(effect =>
    ['draw', 'discard', 'scry', 'surveil', 'lose-life', 'gain-life', 'add-mana'].includes(effect.action) &&
    (effect.who || 'you') === 'you');
  const libraryReorderEffect = ability => {
    const effects = ability?.oracleOperation?.effects || [];
    const effect = effects.length === 1 && effects[0];
    return effect?.action === 'library-select-v8' && (effect.who || 'you') === 'you' &&
      !effect.selections?.length && effect.rest?.destination === 'top' &&
      (Number.isSafeInteger(effect.n) || effect.n === 'X' &&
        typeof ability.cost?.mana === 'string' && ability.cost.mana.includes('{X}')) ? effect : null;
  };

  // An {X} ability that can be paid only with X=0 gives nothing: no counter,
  // card, damage or size for each of zero. It is legal and free, so a bot chose
  // it again at every opportunity. X=0 still matters where X picks a mana
  // value (Steel Hellkite at tokens, Valki, Lazav).
  function abilityAffordsOnlyZeroX(game, player, card, ability) {
    const printed = ability?.cost?.mana;
    if (!printed) return false;
    try {
      const mana = typeof printed === 'function' ? printed(game, card) : printed;
      if (typeof mana !== 'string' || !mana.includes('{X}')) return false;
      if (/\b(?:mana value|MV) X\b/i.test(String(ability.label || ''))) return false;
      const cost = game.abilityManaCost(player, card, mana, {ability});
      return game.maxAffordableX(player, cost, card, {
        forSpell: {card, isAbility: true, ability, cdkCostHasX: !!cost.x},
        excludeCards: ability.cost.tap || ability.cost.sacSelf ? [card] : [],
      }) <= 0;
    } catch (error) { return false; }
  }

  function manaTapPayment(game, player, cost, context, defense, fixed = []) {
    const plan = game.manaSolve(player, cost, context, { excludeCards: fixed })?.plan || [];
    const taps = plan.filter(step => step.src?.extraCost?.tap).map(step => step.src.card);
    for (const step of plan) {
      const info = step.src?.extraCost?.tapPermanents;
      if (!info || !Number.isInteger(info.n)) continue;
      const pool = game.bf().filter(card => card.ctrl === player && !card.tapped &&
        (!info.filter || info.filter(game, card, step.src.card, player)));
      taps.push(...tapPayment(game, player, pool, info.n, defense, fixed.concat(taps)));
    }
    return [...new Set(taps)];
  }

  // Used only for actual AI mana plans, never affordability probes. The mana
  // solver retains its color/restriction/backtracking rules and prefers lands
  // first; this orders equally legal creature sources by defensive usefulness.
  MTG.botManaTapOrder = function (game, player, cards, fixed = []) {
    if (!cards.length) return [];
    const unique = [...new Set(cards)].filter(card => !fixed.includes(card));
    if (unique.length < 2) return unique;
    const defense = rankingTapDefense(game, player);
    // A mass mana grant can make an entire army available. Reforecasting
    // all enemy combats for every prefix and every possible next tap took
    // seconds even when the plan ended up using only lands. Order a large
    // pool by the existing defensive plan. The payment itself still goes
    // through the normal solver and its complete exposure is scored below.
    if (unique.length > 8) {
      const weight = card => defense.relevant.has(card) ? defense.committed.get(card) || 0 : 0;
      return unique.map(card => ({card, weight:weight(card), value:permanentGameValue(game, card, player)}))
        .sort((a,b) => a.weight - b.weight || a.value - b.value || a.card.iid - b.card.iid)
        .map(row => row.card);
    }
    return tapPayment(game, player, unique, unique.length, defense, fixed);
  };

  function sourceDiesInDeclaredCombat(game, source) {
    if (!game.combat?.blockersDeclared || game.step !== 'blockers') return false;
    const attackers = game.combat.attackers.filter(card => card.zone === 'battlefield');
    for (const target of new Set(attackers.map(card => card.attacking))) {
      const defender = MTG.defendingPlayerV92(target);
      if (!defender) continue;
      const group = attackers.filter(card => card.attacking === target);
      const assignments = group.flatMap(attacker => (attacker.blockedBy || [])
        .filter(blocker => blocker.zone === 'battlefield').map(blocker => ({attacker, blocker})));
      if (forecastCombat(game, defender, group, assignments, {declared: true}).dead.has(source)) return true;
    }
    return false;
  }

  MTG.botPureRampSacrificeScore = function (game, source, player) {
    if (pendingCreatureRemoval(game, source)) return 12;
    if (game.combat?.blockersDeclared && game.step === 'blockers' && source.blocking) {
      let exposure = 0;
      const attackers = game.combat.attackers.filter(card => card.zone === 'battlefield');
      for (const target of new Set(attackers.map(card => card.attacking))) {
        if (MTG.defendingPlayerV92(target) !== player) continue;
        const group = attackers.filter(card => card.attacking === target);
        const assignments = group.flatMap(attacker => (attacker.blockedBy || [])
          .filter(blocker => blocker.zone === 'battlefield').map(blocker => ({attacker, blocker})));
        const before = forecastCombat(game, player, group, assignments, {declared: true});
        const after = forecastCombat(game, player, group,
          assignments.filter(row => row.blocker !== source), {declared: true});
        exposure = Math.max(exposure, combatDanger(after) - combatDanger(before) +
          Math.max(0, before.life - after.life) * (player.life <= 12 ? 3 : 1.2));
      }
      return 2.4 - Math.max(0, exposure);
    }
    return 2.4 - routineTapExposure(game, player, source);
  };

  // Action generation and its initial ranking ask for the same Station plan.
  // Reuse it only inside that synchronous prefix, before any action or search
  // can change the board. Payment questions with an explicit pool stay fresh.
  let stationPlanningMemo = null;
  function withStationPlanningMemo(game, evaluate) {
    const previous = stationPlanningMemo;
    stationPlanningMemo = { game, players: new Map() };
    try { return evaluate(); }
    finally { stationPlanningMemo = previous; }
  }

  MTG.stationPlan = function (game, source, player, pool = null) {
    const scope = pool === null && !game.c1719TextActive && !game.c1719TextContext &&
      stationPlanningMemo?.game === game ? stationPlanningMemo : null;
    if (!scope) return calculateStationPlan(game, source, player, pool);
    let sources = scope.players.get(player);
    if (!sources) { sources = new Map(); scope.players.set(player, sources); }
    let pools = sources.get(source);
    if (!pools) { pools = new Map(); sources.set(source, pools); }
    // Ritual previews temporarily change floating mana during scoring.
    // Keep those contexts distinct, including an opponent's mana pool.
    const key = JSON.stringify(game.players.map(p =>
      Object.entries(p.pool || {}).sort(([a], [b]) => a.localeCompare(b))));
    if (pools.has(key)) return pools.get(key);
    const plan = calculateStationPlan(game, source, player, pool);
    pools.set(key, plan);
    return plan;
  };

  function calculateStationPlan(game, source, player, pool) {
    const charge = Number(source.counters.charge || 0);
    const finalTier = source.def.stationCreatureAt;
    const tiers = [...new Set([...String(source.def.oracle || '').matchAll(/^(\d+)\+\s*\|/gm)]
      .map(match => Number(match[1])).concat(finalTier))].sort((a, b) => a - b);
    const target = tiers.find(n => n > charge);
    const candidates = (pool || game.creatures(player)).filter(card => card !== source &&
      card.zone === 'battlefield' && card.ctrl === player && !card.tapped && card.power > 0);
    const idle = { score: -30, picks: [], target: target || null };
    if (!candidates.length) return idle;

    // Kilo's tap trigger is a concrete exception to the cap: proliferate can
    // win immediately even when the Spacecraft needs no more charge.
    const kilo = candidates.find(card => card.name === 'Kilo, Apogee Mind' && !card.cur.abilitiesDisabled);
    const proliferations = game.bf().some(card => card.ctrl === player &&
      card.name === 'Tekuthal, Inquiry Dominus' && !card.cur.abilitiesDisabled) ? 2 : 1;
    if (kilo && game.bf().some(card => card.ctrl === player && card.name === 'Darksteel Reactor' &&
      !card.cur.abilitiesDisabled && card.counters.charge > 0 && card.counters.charge < 20 &&
      card.counters.charge + proliferations >= 20)) return { score: 30, picks: [kilo], target: 'win' };
    if (!target) return idle;

    const need = target - charge;
    const gain = card => card.power + (card === kilo ?
      (charge > 0 ? proliferations : 0) + (card.counters['+1/+1'] > 0 ? proliferations : 0) : 0);
    const tapCosts = new Map();
    const tapCost = card => {
      if (tapCosts.has(card)) return tapCosts.get(card);
      const attackReady = game.phase === 'main1' && (!card.sick || card.kw('haste')) &&
        game.canAttackAtAll(card);
      const lethalAttack = attackReady && player.opponents(game).some(opponent => {
        if (!game.canAttackTarget(card, opponent)) return false;
        const blockers = game.creatures(opponent).filter(availableToBlock);
        return survivalBlocks(game, opponent, [card], blockers).outcome.lethal;
      });
      const cost = 0.6 + Math.max(0, card.power) * (attackReady ? 0.9 : 0.12) +
        Math.max(0, card.toughness) * 0.08 +
        (card.def.mana || (card.def.abilities || []).some(a => a.cost?.tap) ? 1.5 : 0) +
        (lethalAttack ? 100 : 0);
      tapCosts.set(card, cost);
      return cost;
    };
    const ranked = candidates.slice().sort((a, b) => tapCost(a) - tapCost(b) || a.iid - b.iid);
    // Bounded subset search retains cheap combinations and every sufficient
    // singleton, including large pilots on a wide token board.
    let beam = [{ picks: [], gain: 0, cost: 0 }];
    const complete = ranked.filter(card => gain(card) >= need)
      .map(card => ({ picks: [card], gain: gain(card), cost: tapCost(card) }));
    for (const card of ranked.slice(0, 16)) {
      const next = beam.map(plan => ({ picks: [...plan.picks, card],
        gain: plan.gain + gain(card), cost: plan.cost + tapCost(card) }));
      complete.push(...next.filter(plan => plan.gain >= need));
      beam = beam.concat(next.filter(plan => plan.gain < need))
        .sort((a, b) => (a.cost - a.gain * 0.6) - (b.cost - b.gain * 0.6))
        .slice(0, 32);
    }
    const blockers = game.creatures(player).filter(availableToBlock);
    const before = stationDefense(game, player, blockers);
    const plans = complete.length ? complete : game.phase === 'main2'
      ? ranked.map(card => ({ picks: [card], gain: gain(card), cost: tapCost(card) })) : [];
    let best = idle;
    const cheapPlans = plans.sort((a, b) => a.cost - b.cost ||
      Math.max(0, a.gain - need) - Math.max(0, b.gain - need)).slice(0, 12);
    for (const plan of cheapPlans) {
      let remaining = blockers.filter(card => !plan.picks.includes(card) || card.cur.tappedCanBlockV43);
      if (charge + plan.gain >= finalTier && !source.is('Creature') && !source.tapped && !source.cur.cantBlock) {
        // A read-only projected body credits the blocker Station unlocks.
        // Do not recalc/mutate the live board while evaluating an AI choice.
        const body = Object.create(source);
        body.cur = { ...source.cur, types: [...source.cur.types, 'Creature'], kw: new Set(source.cur.kw) };
        const tierText = String(source.def.oracle || '').split(`${finalTier}+ |`)[1] || '';
        for (const keyword of ['flying', 'reach', 'first strike', 'double strike', 'deathtouch', 'indestructible']) {
          if (new RegExp(`\\b${keyword}\\b`, 'i').test(tierText.split('\n')[0])) body.cur.kw.add(keyword);
        }
        remaining = [...remaining, body];
      }
      const after = stationDefense(game, player, remaining);
      const exposure = Math.max(0, after - before);
      if (!remaining.length && blockers.length && after > before) continue;
      const reaches = plan.gain >= need;
      const score = (reaches ? 10 + (target === finalTier ? 4 : 0) : 2 + plan.gain / need * 3) -
        plan.cost - exposure - Math.max(0, plan.gain - need) * 0.12;
      if (score > Math.max(0, best.score)) best = { score, picks: plan.picks, target };
    }
    return best;
  }

  // `swept`: what a sweep held for after this combat removes. Those bodies
  // are neither a loss, a kill, a blocker nor a counterattack.
  function attackPlanSurvival(game, player, assignments, swept, shared) {
    const gone = card => !!(swept && swept(card));
    const opponents = player.opponents(game);
    const dead = new Set(), removed = new Set(), eliminated = new Set();
    let life = player.life;
    // The defender's best greedy blocks decide which of OUR attackers die.
    // That loss is charged to the plan here, where the whole declaration is
    // visible, so a 1/1 deathtouch blocker cannot be "absorbed" by fodder.
    let lostValue = 0, killedValue = 0;
    for (const target of new Set(assignments.map(item => item.target))) {
      const defender = MTG.defendingPlayerV92(target);
      const attackers = assignments.filter(item => item.target === target).map(item => item.card);
      const potential = game.creatures(defender).filter(card => availableToBlock(card) && !dead.has(card));
      const defense = survivalBlocks(game, defender, attackers, potential, shared);
      for (const card of defense.outcome.dead) {
        dead.add(card);
        if (gone(card)) continue;
        if (card.ctrl === player) lostValue += permanentGameValue(game, card, player);
        else killedValue += permanentGameValue(game, card, player);
      }
      for (const card of defense.outcome.removed) removed.add(card);
      life += defense.outcome.lifeGain.get(player) || 0;
      // A planeswalker kill is never a player elimination.
      if (target instanceof U.Player && defense.outcome.lethal && (!game.canLoseGame || game.canLoseGame(defender))) {
        eliminated.add(defender);
      }
    }
    if (opponents.length && eliminated.size === opponents.length && life > 0) return WINNING_ATTACK_SCORE;
    const tradeBalance = killedValue * 0.45 - lostValue * 0.7;
    let blockers = game.creatures(player).filter(card => availableToBlock(card) && !dead.has(card) && !removed.has(card) && !gone(card) &&
      !assignments.some(item => item.card === card && !card.kw('vigilance') && !card.cur.tappedCanBlockV43));
    let position = { life, poison: player.poison || 0, commanderDamage: Object.assign({}, player.commanderDamage), freshTurn: true };
    let danger = 0;
    // Every surviving rival gets a turn before our next untap. Currently
    // tapped/summoning-sick enemy creatures will normally be ready by then.
    const seat = game.players.indexOf(player);
    const ordered = game.players.slice(seat + 1).concat(game.players.slice(0, seat));
    for (const opponent of ordered.filter(row => opponents.includes(row) && !eliminated.has(row))) {
      const attackers = game.creatures(opponent).filter(card => !dead.has(card) && !gone(card) && canAttackNextTurn(game, card, player));
      const defense = survivalBlocks(game, player, attackers, blockers, { ...shared, ...position });
      position = { life: defense.outcome.life, poison: defense.outcome.poison,
        commanderDamage: defense.outcome.commanderDamage, freshTurn: true };
      danger = Math.max(danger, combatDanger(defense.outcome));
      blockers = blockers.filter(card => !defense.outcome.dead.has(card) && !defense.outcome.removed.has(card));
      if (defense.outcome.lethal) break;
    }
    const exposure = Math.max(0, player.life - position.life);
    return eliminated.size * 120 - danger - exposure * (player.life <= 12 ? 2.5 : player.life <= 20 ? 1 : 0.25) + tradeBalance;
  }

  // A beam ranks individual attacks. It can spend a 3/3 on a player at two
  // life and prune the only split that finishes the table. On small boards,
  // also look for disjoint lethal groups with a clear path to each opponent.
  // This contributes a candidate, scored and checked like any other attack.
  function splitFinish(game, player, eligible, targetsFor, forced, ctx) {
    const opponents = player.opponents(game);
    if (opponents.length < 2 || opponents.length > eligible.length || eligible.length > 10 ||
      game.untilEffects.some(effect => effect.kind === 'preventAllCombat')) return null;
    const groups = partnerGroups(game);
    const hits = eligible.map((card, index) => {
      const count = card.kw('double strike') ? 2 : 1;
      const amount = count * (game.dmgAmount(card, 'first') || game.dmgAmount(card, 'normal'));
      return { card, bit: 1 << index, amount, ...projectedPlayerDamage(card, amount, count) };
    }).filter(hit => hit.amount > 0);
    const lanes = [];
    for (const target of opponents) {
      if (game.canLoseGame && !game.canLoseGame(target)) return null;
      const open = hits.filter(({ card }) => {
        if (!targetsFor(card).includes(target) || !game.attackTargetIsFree(card, target)) return false;
        const { min, max } = game.blockerBounds(card);
        return min > max || ctx.creaturesOf(target).filter(b => game.canBlock(b, card)).length < min;
      });
      const lethal = mask => {
        let life = 0, poison = 0, damage;
        for (const hit of open) if (mask & hit.bit) {
          life += hit.life;
          poison += hit.poison;
          if (hit.card.commander) {
            damage ||= { ...target.commanderDamage };
            addCommanderHit(damage, hit.card, hit.amount);
          }
        }
        return life >= target.life || poison + (target.poison || 0) >= 10 ||
          damage && commanderPeak(damage, groups) >= 21;
      };
      const full = open.reduce((mask, hit) => mask | hit.bit, 0);
      if (!full || !lethal(full)) return null;
      // Recurse only through nonlethal prefixes. Ten attackers bound this
      // to 1,023 subsets per opponent, usually far fewer.
      const wins = [];
      const search = (mask, start) => {
        for (let i = start; i < open.length; i++) {
          const next = mask | open[i].bit;
          if (lethal(next)) wins.push(next);
          else search(next, i + 1);
        }
      };
      search(0, 0);
      lanes.push({ target, wins });
    }
    lanes.sort((a, b) => a.wins.length - b.wins.length);
    const assigned = [], tried = new Set();
    const allocate = (index, used) => {
      if (index === lanes.length) return true;
      const key = index * 1024 + used;
      if (tried.has(key)) return false;
      tried.add(key);
      for (const mask of lanes[index].wins) if (!(mask & used)) {
        assigned[index] = mask;
        if (allocate(index + 1, used | mask)) return true;
      }
      return false;
    };
    if (!allocate(0, 0)) return null;
    const assignments = [];
    for (const [index, card] of eligible.entries()) {
      const lane = assigned.findIndex(mask => mask & (1 << index));
      const target = lane >= 0 ? lanes[lane].target : forced.has(card) && targetsFor(card)[0];
      if (!target) continue;
      assignments.push({ card, target });
    }
    return scoreAttackPlan(game, player, assignments, ctx);
  }

  // A busy browser must consider the same declarations as a fast one.
  // Preserve the best quick score, staying home and a concentrated attack
  // against each rival. The last plan in the beam can be the only win.
  function wideAttackShortlist(plans, opponents) {
    const ordered = plans.slice().sort((a, b) => b.score - a.score);
    const wanted = new Set(), keys = new Set();
    const add = plan => {
      if (!plan || wanted.size >= WIDE_BOARD_FORECAST_PLANS) return;
      const key = actionKey({ kind: 'declareAttackers', assignments: plan.assignments });
      if (keys.has(key)) return;
      wanted.add(plan);
      keys.add(key);
    };
    add(ordered[0]);
    add(ordered.find(plan => !plan.assignments.length));
    for (const rival of opponents) {
      let largest;
      for (const plan of ordered) {
        if (plan.assignments.length > (largest?.assignments.length || 0) &&
          plan.assignments.every(item => item.target === rival)) largest = plan;
      }
      add(largest);
    }
    for (const plan of ordered) add(plan);
    return plans.filter(plan => wanted.has(plan));
  }

  function generateAttackPlans(game, player, q, config) {
    const allEligible = (q.eligible || []).slice().sort((a, b) => a.iid - b.iid);
    const forced = new Set(q.forced || []);
    // A token swarm is planned through its heaviest bodies (and every forced
    // attacker); the remaining fodder follows the plan's main target below.
    let eligible = allEligible, fodder = [];
    if (allEligible.length > WIDE_BOARD_ATTACKERS) {
      const ranked = allEligible.slice().sort((a, b) => (forced.has(b) - forced.has(a)) || byCombatWeight(a, b));
      eligible = ranked.slice(0, WIDE_BOARD_ATTACKERS).sort((a, b) => a.iid - b.iid);
      fodder = ranked.slice(WIDE_BOARD_ATTACKERS).sort((a, b) => a.iid - b.iid);
    }
    const ctx = attackPlanContext(game, player);
    // A sweep held for the second main phase: what it takes attacks as if it
    // had nothing to lose, and what it leaves is all that defends afterwards.
    const sweep = sweepAfterCombat(game, player);
    const swept = sweep ? card => sweep.impact.removes(card) : null;
    if (sweep) {
      ctx.swept = swept;
      ctx.expendable = card => card.ctrl === player && swept(card) && !manaBody(card);
    }
    // Legalne mete se ne mijenjaju unutar jedne deklaracije, a fodder petlja ih
    // je računala iznova za svaku kartu u svakom planu.
    const targetCache = new Map();
    const targetsFor = card => {
      if (targetCache.has(card)) return targetCache.get(card);
      const magicTargets = game.legalDeclarationAttackTargets
        ? game.legalDeclarationAttackTargets(card)
        : (game.legalAttackTargets ? game.legalAttackTargets(card) : q.attackTargets || q.opponents || []);
      const list = game.diplomacyAttackTargetsFor
        ? game.diplomacyAttackTargetsFor(card, magicTargets, forced.has(card))
        : magicTargets;
      targetCache.set(card, list);
      return list;
    };
    const safetyCache = new Map();
    const reserveCache = new Map();
    const reserveOptions = new Map();
    const ownCreatures = game.creatures(player);
    const rivalThreats = new Map(player.opponents(game).map(rival => [rival,
      game.creatures(rival).filter(card => !(swept && swept(card)) && !card.cur.cantAttack && game.canAttackAtAll(card) && game.canAttackTarget(card, player))
        .sort((a, b) => b.power - a.power || a.iid - b.iid).slice(0, WIDE_BOARD_SHIELDS)]));
    // Beam pruning uses a cheap shield estimate. Running a complete defensive
    // search for every partial declaration multiplied the cost on wide boards.
    // Full first/normal damage forecasts are reserved for the final candidates.
    const reserve = assignments => {
      const committed = assignments.filter(item => !item.card.kw('vigilance') && !item.card.cur.tappedCanBlockV43);
      const key = committed.map(item => item.card.iid).join(',');
      if (reserveCache.has(key)) return reserveCache.get(key);
      const attacking = new Set(committed.map(item => item.card));
      const shields = ownCreatures.filter(card => availableToBlock(card) && !attacking.has(card) && !(swept && swept(card)))
        .sort((a, b) => b.toughness - a.toughness || a.iid - b.iid).slice(0, WIDE_BOARD_SHIELDS);
      let incoming = 0;
      for (const rival of player.opponents(game)) {
        const available = shields.slice();
        const threats = rivalThreats.get(rival) || [];
        for (const threat of threats) {
          const hit = Math.max(0, game.dmgAmount(threat, 'first') || game.dmgAmount(threat, 'normal')) * (threat.kw('double strike') ? 2 : 1);
          // Shields are already ordered by toughness. Their eligibility
          // against this attacker stays fixed across this declaration.
          if (!reserveOptions.has(threat)) reserveOptions.set(threat,
            new Set(ownCreatures.filter(card => availableToBlock(card) && game.canBlock(card, threat))));
          const legal = available.filter(card => reserveOptions.get(threat).has(card));
          const need = game.blockerBounds(threat).min;
          if (legal.length < need) incoming += hit;
          else {
            const chosen = legal.slice(0, need);
            if (threat.kw('trample')) incoming += Math.max(0, hit - chosen.reduce((sum, card) => sum + (threat.kw('deathtouch') ? 1 : card.toughness), 0));
            for (const card of chosen) available.splice(available.indexOf(card), 1);
          }
        }
      }
      const score = -incoming * (player.life <= 12 ? 8 : 0.35);
      reserveCache.set(key, score);
      return score;
    };
    // Only facts about this unchanged board are shared across plans. Life,
    // damage and the available blockers are recomputed for every forecast.
    const shared = { baseDamage: new Map(), partnerGroups: partnerGroups(game),
      canBlock: blockPermissions(game), protectedFrom: damageProtection(game) };
    const safety = assignments => {
      const key = actionKey({ kind: 'declareAttackers', assignments });
      if (!safetyCache.has(key)) safetyCache.set(key, attackPlanSurvival(game, player, assignments, swept, shared));
      return safetyCache.get(key);
    };
    let beam = [{ assignments: [], score: 0, committed: new Map() }];
    for (const attacker of eligible) {
      const targets = targetsFor(attacker);
      const next = [];
      for (const node of beam) {
        // "Must attack if able" ne zahtijeva nemoguću deklaraciju. Ako ovaj
        // napadač nema nijednu legalnu metu, plan mora ostati validan umjesto
        // da cijeli combat generator ostane bez akcije.
        if (!forced.has(attacker) || !targets.length) next.push({ assignments: node.assignments.slice(), score: node.score, committed: node.committed });
        for (const target of targets) {
          const committed = new Map(node.committed);
          const assessment = assessNextAttack(game, player, attacker, target, ctx, committed);
          next.push({
            assignments: node.assignments.concat({ card: attacker, target }),
            score: node.score + assessment.score,
            committed,
          });
        }
      }
      beam = next.sort((a, b) => (b.score + reserve(b.assignments)) - (a.score + reserve(a.assignments)) || actionKey({ kind: 'declareAttackers', assignments: a.assignments }).localeCompare(actionKey({ kind: 'declareAttackers', assignments: b.assignments })))
        .slice(0, config.beamWidth);
    }
    if (!beam.length) beam = [{ assignments: [], score: 0, committed: new Map() }];
    if (!beam.some(plan => plan.assignments.length === 0) && !forced.size) beam.push({ assignments: [], score: 0, committed: new Map() });
    const split = splitFinish(game, player, eligible, targetsFor, forced, ctx);
    if (split) beam.push(split);
    // Keep concentrated finish attempts even if their nonlethal prefixes were
    // pruned for exposing defense. A safe partial attack must not hide a win.
    for (const target of player.opponents(game)) {
      const assignments = [], open = [], committed = new Map();
      let score = 0, legal = true;
      for (const card of eligible) {
        const targets = targetsFor(card);
        if (targets.includes(target)) {
          const hit = assessNextAttack(game, player, card, target, ctx, committed);
          score += hit.score;
          assignments.push({ card, target });
          if (hit.expectedLifeLoss && !hit.blockable && game.attackTargetIsFree(card, target) &&
            ctx.blockTradesFor(card, target).blockers.length < game.blockerBounds(card).min) {
            open.push({ card, damage: hit.expectedLifeLoss });
          }
        } else if (forced.has(card) && targets.length) { legal = false; break; }
      }
      if (!legal || !assignments.length) continue;
      beam.push({ assignments, score, committed });
      // One opponent can be wide open while the others can hit back. Also
      // consider taking that player out with just the unblocked attackers.
      let needed = target.life;
      const finish = new Set(forced);
      for (const { card, damage } of open.sort((a, b) => b.damage - a.damage)) {
        finish.add(card);
        needed -= damage;
        if (needed <= 0) break;
      }
      if (needed <= 0 && finish.size < assignments.length) {
        beam.push(scoreAttackPlan(game, player, assignments.filter(({ card }) => finish.has(card)), ctx));
      }
    }
    // Fodder joins the plan's main target (the one most of the planned bodies
    // attack) when it may legally attack there; a plan that stays home keeps
    // the fodder home as well. A second copy of each attacking plan without
    // the fodder keeps a measured attack available.
    if (fodder.length) {
      const extended = [];
      for (const plan of beam) {
        if (!plan.assignments.length) { extended.push(plan); continue; }
        const tally = new Map();
        for (const item of plan.assignments) tally.set(item.target, (tally.get(item.target) || 0) + 1);
        const main = [...tally.entries()].sort((a, b) => b[1] - a[1])[0][0];
        const extra = [];
        for (const card of fodder) {
          if (targetsFor(card).includes(main)) extra.push({ card, target: main });
        }
        extended.push(plan);
        // Fodder ima smisla samo dok šteta još nedostaje. Kad je plan već
        // smrtonosan, dodatna tijela ostaju kod kuće kao blokeri.
        const committedOnMain = plan.committed.get(main)?.damage || 0;
        const mainLife = main instanceof U.Player ? main.life : Infinity;
        const fodderWorth = committedOnMain >= mainLife ? -0.4 : 0.9;
        if (extra.length) extended.push({ assignments: plan.assignments.concat(extra), score: plan.score + extra.length * fodderWorth, committed: plan.committed });
      }
      beam = extended;
    }
    let plans = beam.filter(plan => game.attackGroupLegal(plan.assignments.map(item => item.card)));
    if (!plans.length) plans = [{assignments: [], score: 0, committed: new Map()}];
    const promisedTarget = game.diplomacyRequiredAttackTarget && game.diplomacyRequiredAttackTarget(player);
    if (promisedTarget) {
      const canFulfill = eligible.some(attacker => game.canAttackTarget(attacker, promisedTarget) &&
        (!game.diplomacyAttackBlocked || !game.diplomacyAttackBlocked(player, promisedTarget)));
      if (canFulfill) {
        const fulfilling = plans.filter(plan => plan.assignments.some(item =>
          (MTG.defendingPlayerV92(item.target)) === promisedTarget));
        if (fulfilling.length) plans = fulfilling;
      }
    }
    if (allEligible.length > FORECAST_ATTACKER_LIMIT)
      plans = wideAttackShortlist(plans, player.opponents(game));
    return plans.map(plan => {
      let { assignments, score } = plan;
      const survival = safety(assignments);
      // The beam can drop a winning subset before the all-out plan is
      // checked. Keep the most valuable exposed body back first, but only
      // when the reduced declaration is legal and still wins the game.
      if (survival === WINNING_ATTACK_SCORE && assignments.length <= SMALL_COMBAT_LIMIT) {
        const exposed = assignments.filter(({ card, target }) => {
          if (forced.has(card)) return false;
          const trade = ctx.blockTradesFor(card, MTG.defendingPlayerV92(target));
          return trade.freeBlock && trade.damage === 0;
        }).sort((a, b) => permanentGameValue(game, b.card, player) - permanentGameValue(game, a.card, player));
        for (const item of exposed) {
          if (assignments.length === 1) break;
          const fewer = assignments.filter(other => other !== item);
          if (game.attackGroupLegal(fewer.map(other => other.card)) && safety(fewer) === WINNING_ATTACK_SCORE) assignments = fewer;
        }
        if (assignments !== plan.assignments) {
          score = scoreAttackPlan(game, player, assignments, ctx).score;
        }
      }
      return { kind: 'declareAttackers', assignments, _combatScore: score, _survivalScore: survival || 0 };
    });
  }

  function generateBlockPlans(game, player, q, config) {
    const allPotential = (q.potential || []).slice().sort((a, b) => a.iid - b.iid);
    const attackers = (q.attackers || []).slice();
    // Sto blokera je isto što i sto poteza u beamu: cijena raste linearno po
    // kandidatu, a razlika u odbrani ne. Traže se najkorisnija tijela.
    const blockCandidates = blockTargets(game, player, attackers, WIDE_BOARD_BLOCK_TARGETS);
    const { blockers: potential, legal: options } = defensiveOptions(game, allPotential, blockCandidates, WIDE_BOARD_SHIELDS);
    if (allPotential.length > WIDE_BOARD_SHIELDS) potential.sort((a, b) => a.iid - b.iid);
    const initial = { baseDamage: new Map(), partnerGroups: partnerGroups(game),
      bounds: new Map(attackers.map(card => [card, game.blockerBounds(card)])) };
    const score = assignments => defenseScore(game, player, forecastCombat(game, player, attackers, assignments, initial));
    // Ključ plana je determinističan tie-break, ali njegovo građenje iz stotinu
    // dodjela unutar komparatora je samo po sebi bilo skuplje od prognoze.
    const planKey = plan => plan._key !== undefined ? plan._key
      : (plan._key = actionKey({ kind: 'declareBlockers', assignments: plan.assignments }));
    let beam = [{ assignments: [], score: 0 }];
    for (const blocker of potential) {
      const eligible = blockCandidates.filter(attacker => options.get(attacker).has(blocker));
      const next = [];
      for (const node of beam) {
        next.push({ assignments: node.assignments.slice(), score: score(node.assignments) });
        const legal = eligible.filter(attacker => node.assignments.filter(pair => pair.attacker === attacker).length < game.blockerBounds(attacker).max);
        const capacity = Math.min(legal.length, game.blockerCapacity(blocker));
        const groups = capacity === 1 ? legal.map(attacker => [attacker]) : combinations(legal, 1, capacity, Math.max(config.beamWidth * 2, 12));
        if (capacity > 1) groups.push(legal.slice(0, capacity));
        for (const group of groups) {
          const assignments = node.assignments.concat(group.map(attacker => ({blocker, attacker})));
          next.push({assignments, score: score(assignments)});
        }
      }
      beam = next.sort((a, b) => b.score - a.score || planKey(a).localeCompare(planKey(b)))
        .slice(0, config.beamWidth);
    }
    beam.push(survivalBlocks(game, player, attackers, allPotential, initial));
    beam = beam.filter(plan => game.blockDeclarationLegal(attackers, plan.assignments));
    if (!beam.length) beam = [{ assignments: [], score: 0 }];
    return beam.map(plan => ({ kind: 'declareBlockers', assignments: plan.assignments, _combatScore: plan.score }));
  }

  MTG.generateLegalActions = function (playerView, options = {}) {
    const privateData = PRIVATE_VIEWS.get(playerView);
    if (!privateData) throw new Error('AI V2: generateLegalActions zahtijeva createBotPlayerView rezultat.');
    const { game, player } = privateData;
    let q = privateData.actionWindow;
    const difficulty = normalizeDifficulty(options.difficulty);
    const config = SEARCH_CONFIG[difficulty];
    if (!q) {
      if (game.priorityState && game.priorityState.holder === player) {
        q = { type: 'priority', player, casts: game.castableList(player), acts: game.activatableList(player, true), stack: game.stack, phase: game.phase };
      } else if (game.turnPlayer === player && (game.phase === 'main1' || game.phase === 'main2') && !game.stack.length) {
        q = { type: 'main', player, casts: game.castableList(player), acts: game.activatableList(player), lands: game.playableLands(player), phase: game.phase };
      } else q = { type: 'priority', player, casts: [], acts: [], stack: game.stack, phase: game.phase };
    }
    // Keep Kitt Kanto's optional payment and reserved attacker coordinated.
    // Difficulty noise must not replace the payment with the intended target.
    const kitt = MTG.kittKantoAIAction(game, player, q);
    if (kitt) return [kitt];
    const controlDefense = MTG.domineeringWillAIAction(game, player, q);
    if (controlDefense) return [controlDefense];
    if (q.type === 'main' || q.type === 'priority') {
      const finish = MTG.standardBurnFinish(game, player, q.casts);
      if (finish) return [finish];
    }
    if (game.format === 'standard' && q.type === 'chooseTargets' && q.quickTarget instanceof U.Player &&
        q.quickTarget !== player && q.candidates.includes(q.quickTarget) && q.src && standardBurn(q.src))
      return [{kind: 'chooseTargets', picks: [q.quickTarget]}];
    if (game.format === 'standard' && q.type === 'chooseOption' && q.aiHint?.kind === 'kicker' &&
        q.aiHint.card?.name === 'Burst Lightning' && player.opponents(game)[0]?.life > 2) {
      const option = q.options.find(option => option.key === 'yes');
      if (option) return [{kind: 'chooseOption', value: option.key, option}];
    }
    const token = q.type === 'chooseTargets' && MTG.standardTokenPlan(game, player, q.src, q.ability, q.candidates);
    if (token?.target) return [{kind: 'chooseTargets', picks: [token.target]}];
    if (q.type === 'chooseOption' && q.aiHint?.kind === 'reactionMode') {
      const plan = MTG.botReactionModePlan(game, player, q.aiHint.card, q.options);
      const option = q.options.find(option => Number(option.key) === plan.mode);
      return [{kind: 'chooseOption', value: option.key, option}];
    }
    const optional = q.type === 'chooseOption' ? MTG.botOptionalEffectDecision(game, player, q) : null;
    if (optional !== null) {
      // Answer only with an option the question actually offers; a narrowed
      // question (one choice left) falls through to the ordinary ranking.
      const value = optional ? 'yes' : 'no';
      const option = q.options.find(option => option.key === value);
      if (option) return [{kind: 'chooseOption', value, option}];
    }
    const actions = [];
    if (q.type === 'main' || q.type === 'priority') {
      for (const entry of q.casts || []) {
        const action = {kind: 'cast', card: entry.card, alt: entry.alt, from: entry.from};
        if (MTG.botReactionPlan(game, player, action)?.score <= 0) continue;
        // A held removal spell stays visible to the ranking (and its diagnostics)
        // with a waiting penalty, rather than vanishing from the options.
        if (MTG.botShouldHoldInteraction(game, player, action)) action.heldForBetterTarget = true;
        actions.push(action);
      }
      for (const entry of q.acts || []) {
        // Ručne mana-aktivacije postoje da čovjek može birati između utility i
        // mana moda istog permanenta. Botu nisu potrebne: payMana već koristi
        // isti izvor automatski kad stvarno nešto plaća. Njihovo rangiranje kao
        // obične utility aktivacije samo je tapovalo land i otkrivalo da nema
        // instant, iako proizvedena mana nije imala legalnu potrošnju.
        if (entry.manaAbility) continue;
        // Crew ostaje legalno ponovljiv rules-engineu (bitno za priority,
        // trigger i ljudske izbore), ali lokalni AI nema taktičku korist od
        // ponovnog crewovanja već animiranog Vehiclea. Bez ovog AI-only filtera
        // bi svaki novi untapped creature plaćao isti Crew još jednom.
        if (entry.crew && (entry.card.is('Creature') || entry.card.meta.crewedTurn === game.turnNo)) continue;
        if (entry.crew && vehicleAttackValue(game, player, entry.card) <= 0) continue;
        if (isStationAbility(entry) && MTG.stationPlan(game, entry.card, player).score <= 0) continue;
        if (entry.ability?.aiSacrificeKind === 'scry' && MTG.sacrificeScryPlan(game, player).score <= 0) continue;
        if (entry.equip && MTG.skullclampEquipPlan(game, player, entry.card)?.score <= 0) continue;
        // A legal sacrifice is not automatically a useful play. Filtering here
        // also prevents beam search from rewarding unusable temporary stats.
        if (MTG.sacrificePumpPlan(game, player, entry)?.score <= 0) continue;
        if (MTG.botReactionPlan(game, player, {kind: 'activate', entry})?.score <= 0) continue;
        actions.push({ kind: 'activate', entry });
      }
      if (q.type === 'main') {
        for (const card of q.lands || []) actions.push({ kind: 'land', card });
        actions.push({ kind: 'done' });
      } else actions.push({ kind: 'pass' });
    } else if (q.type === 'attackers') {
      actions.push(...generateAttackPlans(game, player, q, config));
    } else if (q.type === 'blockers') {
      actions.push(...generateBlockPlans(game, player, q, config));
    } else if (q.type === 'chooseTargets') {
      // Forecast a target once per ranking, not on every sort comparison.
      const values = new Map((q.candidates || []).map(target => [target, targetValue(game, player, target, q)]));
      let ranked = (q.candidates || []).slice().sort((a, b) => values.get(b) - values.get(a) || targetStableKey(a).localeCompare(targetStableKey(b)));
      const pumpTarget = sacrificePumpTarget(game, player, q);
      if (pumpTarget) ranked = [pumpTarget, ...ranked.filter(target => target !== pumpTarget)];
      if (q.spec && q.spec.distinctCtrl) {
        // najviše jedna meta po kontroloru — zadrži najbolju po svakom
        const perCtrl = new Set();
        ranked = ranked.filter(target => {
          const key = target && target.ctrl ? target.ctrl.idx : Symbol();
          if (perCtrl.has(key)) return false;
          perCtrl.add(key);
          return true;
        });
      }
      // A search-width limit cannot turn a mandatory twenty-target spell into
      // an empty choice. Keep enough distinct legal candidates to pay the
      // announced target count; optional targets remain bounded as before.
      if (!q.spec?.sameGraveyard && !q.spec?.oracleGroupFilterV22) ranked = ranked.slice(0, Math.max(config.targetLimit, q.min || 0));
      if(q.spec?.oracleGroupPickV22){const picks=q.spec.oracleGroupPickV22(game,ranked,q.min||0,q.max??1);if(picks.length>=(q.min||0))actions.push({kind:'chooseTargets',picks});}
      if (q.aiHint && ['proliferate', 'depthshaker'].includes(q.aiHint.goal)) {
        const strategic = ranked.filter(target => values.get(target) > 0).slice(0, q.max || ranked.length);
        actions.push({ kind: 'chooseTargets', picks: strategic });
      }
      const groups = q.spec?.sameGraveyard
        ? [...new Set(ranked.map(card => card.owner))].map(owner => ranked.filter(card => card.owner === owner))
        : [ranked];
      for (const group of groups) {
        const candidates = group.slice(0, Math.max(config.targetLimit, q.min || 0));
        const maxTargets = affordableStriveTargets(game, player, q, Math.min(q.max ?? 1, candidates.length));
        for (const picks of combinations(candidates, q.min || 0, maxTargets, Math.max(config.beamWidth * 2, 12))) if(!q.spec?.oracleGroupFilterV22||q.spec.oracleGroupFilterV22(game,picks,player,q.src))actions.push({ kind: 'chooseTargets', picks });
      }
    } else if (q.type === 'chooseCards') {
      if (q.max === 0) return [{kind: 'chooseCards', picks: []}];
      const reanimate = MTG.standardReanimationDiscard(game, player, q);
      if (reanimate) return [{kind: 'chooseCards', picks: [reanimate]}];
      if (tapChoiceKinds.has(q.aiHint?.kind) && Number.isInteger(q.min)) {
        const defense = tapDefense(game, player);
        const picks = tapPayment(game, player, q.from || [], q.min, defense);
        if (!q.aiHint?.canPayRemaining || q.aiHint.canPayRemaining(picks)) actions.push({ kind: 'chooseCards', picks });
      }
      if (q.aiHint?.kind === 'stationTap' && q.aiHint.src?.def.stationCreatureAt) {
        const plan = MTG.stationPlan(game, q.aiHint.src, player, q.from);
        // Use the payment that made the activation worthwhile. Difficulty
        // noise must not replace it with a needed defender or oversized body.
        if (plan.picks.length) return [{ kind: 'chooseCards', picks: [plan.picks[0]] }];
      }
      const allRanked = (q.from || []).slice().sort((a, b) => choiceCardValue(game, player, b, q) - choiceCardValue(game, player, a, q) || a.iid - b.iid);
      const ranked = allRanked.slice(0, Math.max(config.targetLimit, q.min || 0, q.max || 1));
      if(q.aiHint?.kind==='oracleNameSearch'){const picks=[];for(const card of allRanked)if(picks.length<(q.max??1)&&(!q.aiHint.canPayRemaining||q.aiHint.canPayRemaining([...picks,card])))picks.push(card);actions.push({kind:'chooseCards',picks});}
      if (q.aiHint && q.aiHint.kind === 'genesisWave') {
        const picks = ranked.filter(card => !((card.def.super || []).includes('Legendary') &&
          game.bf().some(existing => existing.ctrl === player && existing.name === card.name)));
        actions.push({ kind: 'chooseCards', picks });
      }
      if (q.aiHint && q.aiHint.kind === 'crew' && Number.isFinite(q.aiHint.need)) {
        const picks = minimalCrewPayment(game, player, ranked, q.aiHint.need,q.aiHint.saddleV10,q.aiHint.teamworkV14,q.aiHint.evidenceV14);
        if (picks && picks.length >= (q.min || 0) && picks.length <= (q.max ?? ranked.length)) actions.push({ kind: 'chooseCards', picks });
      }
      for (const picks of combinations(ranked, q.min || 0, q.max || 1, Math.max(config.beamWidth * 2, 12))) {
        if (!q.aiHint?.canPayRemaining || q.aiHint.canPayRemaining(picks)) actions.push({ kind: 'chooseCards', picks });
      }
      if (typeof q.aiHint?.canPayRemaining === 'function' && !actions.length) {
        const picks = MTG.firstPayableAICardSelection(q, allRanked);
        if (picks) actions.push({kind:'chooseCards',picks});
      }
    } else if (q.type === 'chooseOption') {
      const options=q.aiHint?.kind==='cardName'?[q.options?.find(o=>o.key===(q.aiHint.nameV20||'Forest'))||q.options?.[0]].filter(Boolean):q.options||[];
      for (const option of options) actions.push({ kind: 'chooseOption', value: option.key, option });
    } else if (q.type === 'chooseMulti') {
      const min = q.min ?? q.count ?? 1, max = q.max ?? q.count ?? min;
      const pickSets = q.repeats
        ? combinationsWithRepeats(q.options || [], min, max, Math.max(config.beamWidth * 2, 12))
        : combinations(q.options || [], min, max, Math.max(config.beamWidth * 2, 12));
      for (const picks of pickSets) actions.push({ kind: 'chooseMulti', value: picks.map(option => option.key ?? option), options: picks });
    } else if (q.type === 'chooseX') {
      const min = Number(q.min || 0), max = Number(q.max || min);
      const copyValues = MTG.valkiCopyXValues(game, player, q.card, q.aiHint?.ability, max);
      const legalValues = Array.isArray(q.values) && q.values.length
        ? [...new Set(q.values.map(Number))].filter(value => value >= min && value <= max).sort((a, b) => a - b)
        : null;
      const preferredValues=Array.isArray(q.preferredXValues)&&q.preferredXValues.length
        ? [...new Set(q.preferredXValues.map(Number))].filter(value=>Number.isInteger(value)&&value>=min&&value<=max).sort((a,b)=>a-b)
        : null;
      const inferredThresholds = [];
      if (q.aiHint && q.aiHint.kind === 'oracleXDamage' && q.aiHint.card) {
        const specs = game.spellTargetSpecs(q.aiHint.card, { xVal: max }, player);
        const candidates = specs && specs[0] ? game.legalTargets(specs[0], q.aiHint.card, player) : [];
        for (const target of candidates) {
          if (target instanceof U.CardInst && target.ctrl !== player && target.is('Creature')) {
            inferredThresholds.push(Math.max(1, target.toughness - target.damage));
          } else if (target instanceof U.CardInst && target.ctrl !== player && target.is('Planeswalker')) {
            inferredThresholds.push(Math.max(1, Number(target.counters && target.counters.loyalty) || 0));
          } else if (target instanceof U.Player && target !== player) inferredThresholds.push(target.life);
        }
      } else if (q.aiHint && q.aiHint.kind === 'oracleXDebuff' && q.aiHint.card) {
        const specs = game.spellTargetSpecs(q.aiHint.card, { xVal: max }, player);
        const candidates = specs && specs[0] ? game.legalTargets(specs[0], q.aiHint.card, player) : [];
        for (const target of candidates) {
          if (target instanceof U.CardInst && target.ctrl !== player && target.is('Creature')) {
            inferredThresholds.push(Math.max(1, Number(target.power) || 0));
          }
        }
      }
      const strategic = copyValues || legalValues || preferredValues || [...new Set([min, max, Math.min(max, min + 1), Math.min(max, 3), Math.min(max, 5),
        ...((q.thresholds || []).map(Number)), ...inferredThresholds])]
        .filter(value => value >= min && value <= max).sort((a, b) => a - b);
      for (const value of strategic) actions.push({ kind: 'chooseX', value });
    } else if (q.type === 'mulligan') {
      actions.push({ kind: 'mulligan', value: false }, { kind: 'mulligan', value: true });
    } else if (q.type === 'bottomCards') {
      // Seven choose three is only 35. A beam prefix misses the last pair
      // altogether when the expensive cards were dealt at the end.
      for (const picks of openingBottomChoices(player, q.n)) actions.push({ kind: 'bottomCards', picks });
    } else if (q.type === 'scry') {
      const cards = q.cards || [];
      const keep = cards.filter(card => choiceCardValue(game, player, card, q) >= 2.2);
      actions.push({ kind: 'scry', value: { top: keep, bottom: cards.filter(card => !keep.includes(card)) } });
      const reserveFromSelection = Math.max(0, Number(q.drawReserve || 0) -
        Math.max(0, player.library.length - cards.length));
      if (reserveFromSelection > 0 && reserveFromSelection < cards.length) {
        const reserve = cards.slice().sort((a, b) =>
          choiceCardValue(game, player, b, q) - choiceCardValue(game, player, a, q) || a.iid - b.iid)
          .slice(0, reserveFromSelection);
        actions.push({ kind: 'scry', value: { top: reserve, bottom: cards.filter(card => !reserve.includes(card)) } });
      }
      actions.push({ kind: 'scry', value: { top: cards.slice(), bottom: [] } });
    } else if (q.type === 'orderTriggers') {
      actions.push({ kind: 'orderTriggers', value: (q.triggers || []).slice().sort((a, b) => triggerValue(b) - triggerValue(a)) });
      actions.push({ kind: 'orderTriggers', value: (q.triggers || []).slice() });
    } else if (q.type === 'chooseManaSources') {
      const need = q.count || q.min || 0;
      for (const value of combinations(q.sources || q.candidates || [], need, need || (q.max || 0), Math.max(config.beamWidth, 8))) actions.push({ kind: 'chooseManaSources', value });
    }
    // Card reveal, threat alert, manual resolve i combat review su isključivo
    // ljudski UX checkpointi. Ako ikad stignu botu, bezbjedno potvrdi.
    if (!actions.length) {
      if (q.type === 'chooseTargets') actions.push({ kind: 'chooseTargets', picks: [] });
      else if (q.type === 'chooseCards') actions.push({ kind: 'chooseCards', picks: [] });
      else if (q.type === 'bottomCards') actions.push({ kind: 'bottomCards', picks: [] });
      else if (q.type === 'chooseMulti') actions.push({ kind: 'chooseMulti', value: [], options: [] });
      else if (q.type === 'chooseManaSources') actions.push({ kind: 'chooseManaSources', value: [] });
      else if (q.type === 'chooseX') actions.push({ kind: 'chooseX', value: Number(q.min || 0) });
      else if (q.type === 'chooseOption') actions.push({ kind: 'chooseOption', value: q.options && q.options[0] ? q.options[0].key : null });
      else if (q.type === 'attackers') actions.push({ kind: 'declareAttackers', assignments: [] });
      else if (q.type === 'blockers') actions.push({ kind: 'declareBlockers', assignments: [] });
      else actions.push({ kind: q.type === 'priority' ? 'pass' : 'done' });
    }
    const seen = new Set();
    return actions.filter(action => { const key = actionKey(action); if (seen.has(key)) return false; seen.add(key); return true; });
  };

  function targetStableKey(target) {
    if (target instanceof U.Player) return `p:${target.idx}`;
    if (target instanceof U.CardInst) return `c:${target.iid}`;
    return `s:${target && target.name || ''}:${target && target.ctrl && target.ctrl.idx}`;
  }

  // Evaluate only public, already-reached loss conditions. Removing a
  // Persecutor can end the game; removing an opponent's can also lose it.
  function persecutorExitValue(game, card, perspective) {
    if (!card?.def.c14Persecutor || card.zone !== 'battlefield' || card.phasedOut || card.cur?.abilitiesDisabled) return 0;
    const remaining = game.bf().filter(c => c !== card && c.def.c14Persecutor && !c.cur?.abilitiesDisabled);
    const wouldLose = p => p.life <= 0 || p.poison >= 10 || p.deckedOut || commanderPeak(p.commanderDamage, partnerGroups(game)) >= 21;
    const eliminated = game.alivePlayers().filter(p => p !== card.ctrl && wouldLose(p) && !remaining.some(c => c.ctrl !== p));
    if (eliminated.includes(perspective)) return -1000;
    return eliminated.length ? 100 * eliminated.length + (game.alivePlayers().every(p => p === perspective || eliminated.includes(p)) ? 700 : 0) : 0;
  }
  MTG.persecutorExitValue = persecutorExitValue;

  // A nonland mana source is worth its acceleration (Sol Ring is a prime
  // removal target), not just its printed cost.
  function manaAccelerationValue(game, card) {
    if (card.is('Land') || !card.def.mana?.produce || card.zone !== 'battlefield') return 0;
    let produced = 0;
    try {
      const produce = card.def.mana.produce;
      const option = (typeof produce === 'function' ? produce(game, card, card.ctrl) || [] : produce)[0];
      if (option) produced = Object.values(option).reduce((sum, amount) => sum + (Number(amount) || 0), 0);
    } catch { produced = 0; }
    return Math.min(3, produced) * 2.6;
  }

  function permanentGameValue(game, card, perspective) {
    if (!(card instanceof U.CardInst)) return 0;
    const release = persecutorExitValue(game, card, perspective);
    if (release) return card.ctrl === perspective ? -release : release;
    const profile = card.commander && game.format !== 'standard' ? baseProfileFor(card.ctrl) : null;
    const sem = boardSemantics(card);
    // An unstationed Spacecraft's printed body is a promise, worth what its
    // charge counters have already paid toward it.
    const bodyShare = card.def.stationCreatureAt && !card.is('Creature')
      ? Math.min(1, Number(card.counters && card.counters.charge || 0) / card.def.stationCreatureAt) : 1;
    let value = (Math.max(0, card.power || 0) * 0.8 + Math.max(0, card.toughness || 0) * 0.28) * bodyShare + card.mv * 0.2;
    if (sem.roles.includes('engine')) value += 6;
    if (sem.roles.includes('sacrifice-outlet')) value += 6;
    if (sem.roles.includes('death-payoff')) value += 5;
    if (sem.roles.includes('combo-piece')) value += 7;
    if (sem.roles.includes('finisher')) value += 3.5;
    if (sem.roles.includes('card-draw')) value += 2.2;
    value += manaAccelerationValue(game, card);
    // An opposing Aura holding a permanent it took from the bot (Control
    // Magic) is worth that permanent twice over: removing it takes the host
    // from its controller and gives it back.
    const host = perspective && card.ctrl !== perspective && card.attachedTo && card.hasSub('Aura') ? game.byIid(card.attachedTo) : null;
    if (host && host !== card && host.owner === perspective && host.ctrl === card.ctrl && !host.hasSub('Aura'))
      value += 2 * permanentGameValue(game, host, perspective);
    if (card.commander) value += 3 * (profile && profile.commanderImportance || 1);
    if (card.cur && (card.cur.hexproof || card.cur.shroud || card.kw('indestructible'))) value *= 1.18;
    if (perspective && card.ctrl === perspective) value *= 1.03;
    return value;
  }

  // Resolve announced hard counters from the top down. A counter can itself
  // be answered. "Unless its controller pays" is never a guaranteed answer.
  function hardCounterTarget(object) {
    if (object?.kind !== 'spell' || !/(?:^|\n)counter target (?:[\w, -]+ )?spell\./i.test(object.card?.def.oracle || '')) return null;
    const target = object.targets?.[0];
    return target?.kind === 'spell' && target.card ? target : null;
  }

  function pendingCounters(game) {
    const answered = new Map();
    for (let i = game.stack.length - 1; i > 0; i--) {
      const response = game.stack[i];
      if (answered.has(response)) continue;
      const target = hardCounterTarget(response);
      if (target && !answered.has(target) && !MTG.isUncounterable?.(game, target)) answered.set(target, response);
    }
    return answered;
  }

  // Only public, still-live threats can make a body expendable. In particular
  // a blink can leave the same card on the table with a new zone identity.
  function pendingCreatureRemoval(game, card, diesOnly = false, ignore = null) {
    if (!game.stack.length) return false;
    const answered = pendingCounters(game);
    return game.stack.some(object => object !== ignore && !answered.has(object) &&
      stackThreatsTo(game, card, object).some(threat => {
        if (diesOnly && !['destroy', 'damage', 'shrink'].includes(threat.kind) || !threatRemoves(card, threat)) return false;
        if (!threat.targeted || !object.targetSpecs?.length) return true;
        const checked = game.revalidateTargets(object.targets, object.targetSpecs, object.srcCard || object.card,
          object.ctrl, object.targetIdentities);
        return checked.targets.flat().includes(card);
      }));
  }

  // A delayed blink (Chief Kyle, Balance of Terror, Temporal Tribulation, The
  // Guardian of Forever) puts the bot's own permanent away until "the
  // beginning of the next end step". Once this turn's end step has begun,
  // that is the next player's end step: the permanent sits out a whole turn,
  // the bot's own turn when the bot plays next. A bot blinking its commander
  // there made it look lost. From an end step a blink is only worth it to
  // save a permanent from removal or combat, and a token never returns at
  // all. Anywhere else, null leaves the ordinary target valuation.
  function nextEndStepIsNextTurn(game) {
    return game.phase === 'end' || game.phase === 'cleanup';
  }
  function delayedBlinkValue(game, player, target) {
    if (!(target instanceof U.CardInst) || target.ctrl !== player) return -1000;
    const value = Math.max(0, permanentGameValue(game, target, player));
    if (target.isToken) return -20 - value;
    if (pendingCreatureRemoval(game, target) || sourceDiesInDeclaredCombat(game, target)) return 12 + value;
    return nextEndStepIsNextTurn(game) ? -5 - value * 0.5 : null;
  }
  MTG.delayedBlinkTargetValue = delayedBlinkValue;
  // The best total a delayed-blink spell can reach: each mandatory target,
  // and each optional one worth taking.
  function delayedBlinkPlanValue(game, player, source, specs) {
    let total = 0;
    for (const spec of specs) {
      const min = spec.min !== undefined ? spec.min : spec.upTo ? 0 : spec.count ?? 1;
      const values = game.legalTargets(spec, source, player)
        .map(target => delayedBlinkValue(game, player, target) ?? 0).sort((a, b) => b - a);
      values.slice(0, spec.count ?? 1).forEach((value, index) => { if (index < min || value > 0) total += value; });
    }
    return total;
  }

  MTG.deathReturnTargetValue = function (game, player, card) {
    if (card.ctrl !== player || card.owner !== player || card.isToken ||
      card.meta.togetherForeverTurn === game.turnNo || (card.counters.finality || 0) > 0) return -30;
    let threatened = pendingCreatureRemoval(game, card, true);
    if (!threatened && game.combat?.blockersDeclared && game.step === 'blockers') {
      const attackers = game.combat.attackers.filter(attacker => attacker.zone === 'battlefield');
      for (const target of new Set(attackers.map(attacker => attacker.attacking))) {
        const defender = target instanceof U.Player ? target : target?.ctrl;
        if (!defender) continue;
        const attacking = attackers.filter(attacker => attacker.attacking === target);
        const assignments = attacking.flatMap(attacker => (attacker.blockedBy || [])
          .filter(blocker => blocker.zone === 'battlefield').map(blocker => ({attacker, blocker})));
        if (forecastCombat(game, defender, attacking, assignments).dead.has(card)) threatened = true;
      }
    }
    return threatened ? 5 + permanentGameValue(game, card, player) * 0.6 : -30;
  };

  function skullclampDeathDrawBlocked(game, host) {
    const snap = game.snapshot(host, false);
    if (MTG.OracleV20Permanents?.suppress(game, 'dies', {card: host, snap})) return true;
    // Reuse the rules descriptor matcher, including its card/token and owner
    // qualifications. A creature leaving for exile does not trigger Skullclamp.
    const replaces = (operation, source) => operation.to !== 'graveyard' &&
      MTG.OracleV8ZoneReplacements.matches(game, operation, source, source.ctrl, host, snap, 'battlefield', source.zoneVersion);
    if ((snap.extraZoneReplacements || []).some(operation => replaces(operation, host))) return true;
    if (game.untilEffects.some(effect => effect.kind === 'oracleDeathExile' &&
      (effect.locked?.some(row => row.iid === host.iid && row.version === host.zoneVersion) ||
        effect.scope && (effect.scope === 'all' || host.ctrl.idx !== effect.controller)) ||
      effect.kind === 'zkCosmic' && effect.who === host.ctrl)) return true;
    return game.bf().some(source => {
      if (source.cur?.abilitiesDisabled) return false;
      const def = source.def;
      if ((def.oracleZoneReplacements || []).some(operation => replaces(operation, source))) return true;
      if (def.c1719Slime && source.ctrl !== host.ctrl) return true;
      if (def.afcLorcan && source.ctrl === host.ctrl && host.hasSub('Warlock')) return true;
      // These native replacements affect creature cards, so token fodder
      // still dies normally in front of Kalitas, Valentin or Dauthi Voidwalker.
      return !host.isToken && (def.c1920Rayami ||
        (def.fdcKalitas || def.bomValentin) && source.ctrl !== host.ctrl ||
        def.opponentGraveyardVoid && source.ctrl !== host.owner);
    });
  }

  function skullclampEquipValue(game, player, equipment, host) {
    if (host.ctrl !== player || host.iid === equipment.attachedTo) return -100;
    // Use live toughness: counters, anthems and other attachments can keep a
    // printed 1/1 alive. Zero toughness ignores indestructible and shields.
    const remaining = Number(host.toughness) - 1;
    const dies = remaining <= 0 || Number(host.damage || 0) >= remaining && !damageProtectionSaves(host);
    const value = permanentGameValue(game, host, player);
    if (!dies) return equipment.attachedTo ? -9 : 2.5 + Math.min(2, value * 0.1);
    if (host.commander || host.counters.finality > 0 || host.meta.unearth || skullclampDeathDrawBlocked(game, host) ||
      immediateDrawWouldLose(game, player, 2)) return -100;
    // A draw engine wants disposable bodies, not a valuable mana/death engine.
    // Losing a real card costs more than consuming a token.
    return 12 - value * 1.6 - (host.isToken ? 0 : 2);
  }

  MTG.skullclampEquipPlan = function (game, player, equipment, candidates = null) {
    if (equipment?.name !== 'Skullclamp') return null;
    const legal = candidates || game.legalTargets({what: 'creature',
      filter: (g, target, controller) => target.zone === 'battlefield' && target.ctrl === controller && target.is('Creature'),
    }, equipment, player);
    const ranked = legal.filter(host => host.iid !== equipment.attachedTo)
      .map(card => ({card, score: skullclampEquipValue(game, player, equipment, card)}))
      .sort((a, b) => b.score - a.score || a.card.iid - b.card.iid);
    return ranked[0] || {card: null, score: -100};
  };

  MTG.sacrificeScryValue = function (game, player, card) {
    const value = permanentGameValue(game, card, player);
    const threatened = pendingCreatureRemoval(game, card);
    // Scry 1 alone is worth less than a healthy creature, including a token.
    // Death payoffs can justify cheap fodder, but do not erase a large body.
    let payoff = player.library.length ? 1 : 0;
    const data = {card, snap: game.snapshot(card)};
    if (!(card.counters.finality > 0)) for (const source of game.bf()) {
      if (source.ctrl !== player || source.cur?.abilitiesDisabled ||
        !inferCardSemantics(source.def).roles.includes('death-payoff')) continue;
      for (const trigger of source.def.triggers || []) {
        if (trigger.on === 'dies' && (!trigger.filter || trigger.filter(game, source, data))) payoff += 3;
      }
    }
    const cost = threatened ? 0.25 : 2 + value;
    const combatCost = !threatened && (card.attacking || card.blocking) ? Math.max(1, card.power) : 0;
    return payoff - cost - combatCost;
  };
  MTG.sacrificeScryPlan = function (game, player) {
    const ranked = game.creatures(player).filter(card => game.canSacrifice(card))
      .map(card => ({card, score: MTG.sacrificeScryValue(game, player, card)}))
      .sort((a, b) => b.score - a.score || a.card.iid - b.card.iid);
    return ranked[0] || {card: null, score: -30};
  };

  function sacrificePumpEffect(ability) {
    const cost = ability?.cost;
    if (!cost || !(cost.sac || cost.sacCreature) || cost.sacSelf || (cost.sacN || 1) !== 1) return null;
    if (ability.aiSelfPump) return ability.aiSelfPump;
    const effects = ability.oracleOperation?.effects;
    // Permanent counters and mixed value abilities keep their own evaluation.
    const pumps = target => !!effects?.length && effects.every(effect => effect.action === 'pump' && effect.target === target &&
      Number.isFinite(effect.power || 0) && Number.isFinite(effect.toughness || 0) &&
      (effect.power || 0) >= 0 && (effect.toughness || 0) >= 0);
    // "Sacrifice a Saproling: Target creature gains haste" spends the same kind
    // of resource on one chosen creature (Vitaspore Thallid).
    const targeted = !pumps('self') && pumps(0) && ability.oracleOperation.targets?.length === 1 &&
      ability.oracleOperation.targets[0].what === 'creature' && Array.isArray(ability.targets) && ability.targets.length === 1;
    if (!pumps('self') && !targeted) return null;
    return {power: effects.reduce((n, effect) => n + (effect.power || 0), 0),
      toughness: effects.reduce((n, effect) => n + (effect.toughness || 0), 0),
      keywords: [...new Set(effects.flatMap(effect => effect.keywords || []))], ...(targeted ? {targeted} : {})};
  }

  function pumpDeathPayoff(game, player, card) {
    if (!card.is('Creature') || card.counters.finality > 0) return 0;
    const data = {card, snap: game.snapshot(card)}, opponents = player.opponents(game);
    let value = 0;
    for (const source of game.bf()) {
      if (source.ctrl !== player || source.cur?.abilitiesDisabled) continue;
      for (const trigger of source.def.triggers || []) {
        if (trigger.on !== 'dies' || trigger.filter && !trigger.filter(game, source, data)) continue;
        const text = (String(source.def.oracle || '').split('\n').filter(line => /\b(?:when|whenever)\b.*\bdies\b/i.test(line)).join(' ') + ' ' + trigger.desc).toLowerCase();
        if (/each opponent sacrifices a creature/.test(text)) {
          // Butcher/Grave Pact stops producing value when the opposing boards
          // are empty. A generic "death payoff" bonus would still eat tokens.
          for (const opponent of opponents) {
            const victims = game.creatures(opponent).filter(victim => game.canSacrifice(victim));
            if (victims.length) value += Math.min(...victims.map(victim => permanentGameValue(game, victim, player))) + 0.5;
          }
        } else if (/drain 1|(?:target player|each opponent) loses 1 life/.test(text)) {
          const victims = /each opponent/.test(text) ? opponents : opponents.slice().sort((a, b) => a.life - b.life).slice(0, 1);
          value += victims.reduce((n, victim) => n + (victim.life > 0 && victim.life <= 1 &&
            (!game.canLoseGame || game.canLoseGame(victim)) ? 150 : 0.8), 0) + 0.4;
        } else if (/draw (?:a|one|1) card/.test(text)) {
          if (player.library.length > 1) value += 2.5;
        } else value += 1.2;
      }
    }
    return value;
  }

  function pumpedCreature(source, pump, count) {
    // A shallow read-only projection preserves identity/prototype for the
    // combat evaluator without changing the live card, counters or effects.
    return Object.assign(Object.create(Object.getPrototypeOf(source)), source, {cur: {...source.cur,
      power: source.power + pump.power * count, toughness: source.toughness + pump.toughness * count,
      kw: new Set([...source.cur.kw, ...(pump.keywords || [])])}});
  }

  function pumpCombatValue(game, player, source, pump, count, ability) {
    const projected = pumpedCreature(source, pump, count);
    let benefit = 0;
    // Use the same effect-aware stack assessment as protection spells.
    benefit = reactionStackGain(game, player, new Map([[source, projected]]));
    if (pendingCreatureRemoval(game, source) && !benefit) return 0;
    if (game.untilEffects.some(effect => effect.kind === 'preventAllCombat')) return benefit;
    if (game.phase === 'combat' && game.combat?.blockersDeclared && ['blockers', 'firstStrike'].includes(game.step)) {
      const all = game.combat.attackers.filter(card => card.zone === 'battlefield');
      const attacked = source.attacking || all.find(card => (card.blockedBy || []).includes(source))?.attacking;
      if (!(attacked instanceof U.Player)) return benefit;
      const attackers = all.filter(card => card.attacking === attacked);
      if (!attackers.includes(source) && !attackers.some(card => (card.blockedBy || []).includes(source))) return benefit;
      const assignments = attackers.flatMap(attacker => (attacker.blockedBy || [])
        .filter(blocker => blocker.zone === 'battlefield').map(blocker => ({attacker, blocker})));
      const initial = {declared: true, firstStrikeDone: game.step === 'firstStrike'};
      const before = forecastCombat(game, attacked, attackers, assignments, initial);
      const replace = card => card === source ? projected : card;
      const after = forecastCombat(game, attacked, attackers.map(replace),
        assignments.map(pair => ({attacker: replace(pair.attacker), blocker: replace(pair.blocker)})), initial);
      const value = outcome => {
        const canLose = !game.canLoseGame || game.canLoseGame(attacked);
        let score = (outcome.lethal && canLose ? 150 : 0) * (attacked === player ? -1 : 1);
        score += (attacked.life - outcome.life) * (attacked === player ? -1.5 : 0.7);
        score += (outcome.poison - attacked.poison) * (attacked === player ? -5 : 2);
        if (attacked !== player) score += (outcome.lifeGain.get(player) || 0) * 0.6;
        for (const card of outcome.dead) score += permanentGameValue(game, game.byIid(card.iid) || card, player) * (card.ctrl === player ? -1 : 1);
        return score;
      };
      return benefit + value(after) - value(before);
    }
    // Instant-speed power can wait for declared blocks. Haste/evasion and
    // sorcery-only pumps may need to be paid before the attack instead.
    // Haste only enables the attack of a creature that could not attack yet.
    const enablesAttack = (pump.keywords || []).some(keyword => !source.kw(keyword) &&
      (keyword === 'haste' ? source.sick : ['flying', 'menace', 'fear', 'trample'].includes(keyword)));
    if (!(ability.sorcery || enablesAttack) || game.turnPlayer !== player || source.tapped ||
      projected.sick && !projected.kw('haste') || !game.canAttackAtAll(projected) ||
      !(game.phase === 'main1' || game.phase === 'combat' && game.step === 'begin')) return benefit;
    for (const opponent of player.opponents(game)) {
      if (!game.canAttackTarget(projected, opponent)) continue;
      const before = source.sick && !source.kw('haste') ? null : attackAssignmentAssessment(game, player, source, opponent);
      const after = attackAssignmentAssessment(game, player, projected, opponent);
      const value = result => !result ? 0 : (result.lethal || result.commanderLethal ? 150 : 0) +
        result.expectedDamage * 0.7 - result.bestTradeLoss;
      benefit = Math.max(benefit, value(after) - value(before));
    }
    return benefit;
  }

  MTG.sacrificePumpPlan = function (game, player, entry, candidates = null) {
    const ability = entry?.ability, source = entry?.card, pump = sacrificePumpEffect(ability);
    if (!pump || !source) return null;
    const cost = ability.cost;
    const fodder = (candidates || game.bf()).filter(card => card !== source && card.ctrl === player &&
      card.zone === 'battlefield' && game.canSacrifice(card) && !card.attacking && !card.blocking &&
      (cost.sacCreature ? card.is('Creature') : cost.sac(game, card, source)))
      .map(card => ({card, cost: pendingCreatureRemoval(game, card) ? 0.25 : 2 + permanentGameValue(game, card, player),
        payoff: pumpDeathPayoff(game, player, card)}))
      .sort((a, b) => (a.cost - a.payoff) - (b.cost - b.payoff) || a.card.iid - b.card.iid);
    const best = {score: -100, cards: fodder.slice(0, 1).map(row => row.card), count: 0};
    if (!fodder.length || game.stack.some(object => object.ctrl === player && object.kind === 'ability' &&
      object.srcCard === source)) return best;
    let recipients = [source];
    if (pump.targeted) {
      try {
        recipients = game.legalTargets(ability.targets[0], source, player).filter(card => card instanceof U.CardInst &&
          card.ctrl === player && card.zone === 'battlefield' && card.is('Creature'));
      } catch (error) { return null; }
    }
    const mana = U.parseCost(cost.mana || '');
    // Keywords do not stack, so a keyword-only pump never needs a second activation.
    const stacks = !!(pump.power || pump.toughness);
    for (const recipient of recipients) {
      // Costs are paid after targets are chosen. Sacrificing the recipient
      // itself would leave the ability without a legal target.
      const pool = fodder.filter(row => row.card !== recipient);
      const limit = Math.min(pool.length, cost.tap || ability.oncePerTurn || !stacks ? 1 : 24);
      let price = 0, payoff = 0;
      for (let count = 1; count <= limit; count++) {
        const cards = pool.slice(0, count).map(row => row.card);
        const cumulativeMana = {...mana, generic: (mana.generic || 0) * count,
          pips: Array.from({length: count}, () => mana.pips || []).flat()};
        if (!game.canPayMana(player, cumulativeMana, {card: source, isAbility: true}, {protectedSacrifices: cards})) break;
        price += pool[count - 1].cost + U.mv(cost.mana || '') * 0.5;
        payoff += pool[count - 1].payoff;
        const score = pumpCombatValue(game, player, recipient, pump, count, ability) + payoff - price;
        if (score > best.score) Object.assign(best, {score, cards, count}, pump.targeted ? {target: recipient} : {});
      }
    }
    return best;
  };
  // The planned recipient of a targeted sacrifice pump, so the target prompt
  // that follows the activation picks the creature the plan was valued for.
  function sacrificePumpTarget(game, player, q) {
    const source = q.src;
    if (!(source instanceof U.CardInst) || !q.spec?.aiHint) return null;
    const abilities = (source.cur?.abilitiesDisabled ? [] : source.def.abilities || []).concat(source.cur?.extraAbilities || []);
    const ability = abilities.find(a => Array.isArray(a?.targets) && a.targets.length === 1 && a.targets[0].aiHint === q.spec.aiHint);
    if (!ability || !sacrificePumpEffect(ability)?.targeted) return null;
    const plan = MTG.sacrificePumpPlan(game, player, {card: source, ability});
    return plan?.target && plan.score > 0 && (q.candidates || []).includes(plan.target) ? plan.target : null;
  }
  // Tactical reactions are valued for a visible change in outcome. Merely
  // having mana, a legal recipient or a sacrifice synergy is not a reason to
  // spend a one-shot effect. This is AI policy; human legality stays intact.
  const REACTION_KEYWORDS = new Set(['indestructible', 'hexproof', 'shroud', 'deathtouch',
    'first strike', 'double strike', 'flying', 'haste', 'lifelink', 'menace', 'reach', 'trample', 'vigilance']);
  function reactionEffects(source, ability) {
    if (ability?.aiReactionEffects) return ability.aiReactionEffects;
    if (!ability && source.def.aiReactionEffects) return source.def.aiReactionEffects;
    // Casting a permanent never resolves its activated abilities, so a creature
    // whose only compiled operation is "{G}: +2/+2" is a body to deploy, not a
    // combat trick waiting for a recipient.
    // A cost mechanic such as rebound or flashback (`mechanic-*`) rides along
    // with the spell's one effect and does not make it a different reaction.
    const operations = ability ? [ability.oracleOperation].filter(Boolean)
      : (source.def.oracleImplementation || []).filter(operation =>
        operation.kind !== 'generic-ability' && !String(operation.kind || '').startsWith('mechanic-'));
    if (operations.length !== 1) return null;
    const operation = operations[0];
    if (operation.kind === 'spell-pump') {
      // Only a fixed, non-negative pump is a protection reaction. A debuff
      // ("-X/-0" on an attacker) or an X-sized pump keeps the ordinary
      // evaluator, which values the removal and chooses X.
      const power = Number(operation.power), toughness = Number(operation.toughness);
      if (!(power >= 0) || !(toughness >= 0)) return null;
      return [{action: 'pump', target: 0, power, toughness, keywords: operation.keywords}];
    }
    if (operation.kind === 'spell-fog') return [{action: 'ai-fog', playersOnly: operation.playersOnly}];
    if (!['generic-ability', 'spell-generic'].includes(operation.kind) || operation.modalBody || operation.v4Body ||
      operation.optionalBodyV14 || operation.overloadedBody || operation.cleaveBodyV10) return null;
    const effects = operation.effects || [];
    const temporary = effect => effect.action === 'grant-protection' && effect.choose === 'color' && effect.chooser === 'you' && !effect.filters && !effect.alternatives?.length || (effect.action === 'pump' || effect.action === 'battlefield-group' && effect.operation === 'pump') &&
      Number.isFinite(effect.power ?? 0) && Number.isFinite(effect.toughness ?? 0) &&
      (effect.power || 0) >= 0 && (effect.toughness || 0) >= 0 &&
      (effect.keywords || []).every(keyword => REACTION_KEYWORDS.has(keyword)) &&
      Object.keys(effect).every(key => ['action', 'operation', 'target', 'filters', 'power', 'toughness', 'keywords'].includes(key));
    // Small riders do not justify throwing away the protection. They are
    // still valued below, including life gain that prevents losing the game.
    if (!effects.some(temporary) || !effects.every(effect => temporary(effect) ||
      ['scry', 'gain-life', 'ring-tempts', 'populate'].includes(effect.action))) return null;
    return effects;
  }

  function reactionRecipients(game, player, source, effect, specs, targets) {
    if (effect.action === 'battlefield-group') {
      const filters = effect.filters.map(filter => MTG.OracleV20.helpers.genericTargetSpec(filter).filter);
      return game.bf().filter(card => filters.some(filter => filter(game, card, player, source)));
    }
    if (effect.target === 'self') return source.zone === 'battlefield' ? [source] : [];
    if (targets) return [targets[effect.target]].flat().filter(Boolean);
    const spec = specs?.[effect.target];
    return spec ? game.legalTargets(spec, source, player) : [];
  }

  function stackThreatsTo(game, card, object, wipeImpact) {
    const source = object.card || object.srcCard;
    if (!source) return [];
    const targeted = (object.targets || []).flat().includes(card);
    const operations = object.kind === 'spell' ? source.def.oracleImplementation || [] :
      [object.ctx?.ability?.oracleOperation].filter(Boolean);
    const threats = [];
    for (const operation of operations) for (const effect of operation.effects || []) {
      const group = effect.action === 'battlefield-group';
      if (!(group ? reactionRecipients(game, object.ctrl, source, effect, [], []).includes(card)
        : (object.targets || [])[effect.target] === card || Array.isArray(object.targets?.[effect.target]) && object.targets[effect.target].includes(card))) continue;
      const kind = group ? effect.operation : effect.action;
      if (['destroy', 'exile', 'bounce'].includes(kind)) threats.push({kind, targeted: !group});
      if (kind === 'damage' && Number.isFinite(effect.n)) threats.push({kind, amount: effect.n, targeted: !group});
      if (kind === 'pump' && effect.toughness < 0) threats.push({kind: 'shrink', amount: -effect.toughness, targeted: !group});
    }
    // Native spells and old compiled primitives have no effect descriptors.
    // For abilities use only their own label, never the permanent's ETB or
    // unrelated abilities (e.g. Frontline Medic's sacrifice counters a spell).
    const text = String(object.kind === 'spell' && !source.def.modes ? source.def.oracle :
      object.ctx?.ability?.label || '').toLowerCase();
    if (targeted) {
      if (/destroy target/.test(text)) threats.push({kind: 'destroy', targeted: true});
      if (/exile target/.test(text)) threats.push({kind: 'exile', targeted: true});
      if (/return target.*(?:hand|library)/.test(text)) threats.push({kind: 'bounce', targeted: true});
      if (/gain control of target/.test(text)) threats.push({kind: 'control', targeted: true});
      const damage = /deals? (\d+) damage/.exec(text);
      if (damage) threats.push({kind: 'damage', amount: Number(damage[1]), targeted: true});
      const shrink = /gets? -\d+\/-(\d+)/.exec(text);
      if (shrink) threats.push({kind: 'shrink', amount: Number(shrink[1]), targeted: true});
    }
    if (object.kind === 'spell' && !source.def.modes && (wipeImpact === undefined ? boardWipeImpact(game, object.ctrl, {card: source}) : wipeImpact)?.removes(card)) {
      const damage = /deals? (\d+) damage to each creature/.exec(text);
      if (damage) threats.push({kind: 'damage', amount: Number(damage[1]), targeted: false});
      else if (/destroy all/.test(text)) threats.push({kind: 'destroy', targeted: false});
      else if (/exile all/.test(text)) threats.push({kind: 'exile', targeted: false});
      else {
        const shrink = /all creatures get -\d+\/-(\d+)/.exec(text);
        if (shrink) threats.push({kind: 'shrink', amount: Number(shrink[1]), targeted: false});
      }
    }
    for (const threat of threats) if (threat.kind === 'destroy') threat.noRegen = /can(?:not|'t) be regenerated/.test(text);
    return threats.filter(threat => threat.kind !== 'damage' || !game.isProtectedFrom(card, source));
  }

  function threatRemoves(card, threat) {
    if (threat.kind === 'destroy') return !card.kw('indestructible') && !(card.counters.shield > 0) && (threat.noRegen || !(card.regenShield > 0));
    if (threat.kind === 'damage') return card.is('Creature') && !damageProtectionSaves(card) && threat.amount >= card.toughness - (card.damage || 0);
    if (threat.kind === 'shrink') return card.is('Creature') && diesAfterGlobalPump(card, card.toughness - threat.amount);
    return true;
  }

  function reactionStackGain(game, player, projections) {
    let gain = 0;
    const answered = pendingCounters(game);
    const objects = game.stack.filter(object => !answered.has(object))
      .map(object => ({object, impact: object.kind === 'spell' && object.card && !object.card.def.modes
      ? boardWipeImpact(game, object.ctrl, {card: object.card}) : null}));
    for (const [card, projected] of projections) {
      if (card.ctrl !== player) continue;
      const saved = objects.some(({object, impact}) => stackThreatsTo(game, card, object, impact).some(threat => {
        const hidden = threat.targeted && object.ctrl !== player &&
          (projected.kw('hexproof') || projected.kw('shroud')) &&
          !(card.cur.hexproof || card.cur.shroud || card.kw('hexproof') || card.kw('shroud'));
        const protectedFrom = (threat.targeted || threat.kind === 'damage') &&
          game.isProtectedFrom(projected, object.card || object.srcCard) && !game.isProtectedFrom(card, object.card || object.srcCard);
        return threatRemoves(card, threat) && (hidden || protectedFrom || !threatRemoves(projected, threat));
      }));
      if (saved) gain += permanentGameValue(game, card, player) + 2;
    }
    return gain;
  }

  function reactionCombatGain(game, player, projections, removed = [], fog = null) {
    if (game.phase !== 'combat' || !game.combat?.blockersDeclared ||
      !['blockers', 'firstStrike'].includes(game.step) || game.untilEffects.some(effect => effect.kind === 'preventAllCombat')) return 0;
    let gain = 0;
    const all = game.combat.attackers.filter(card => card.zone === 'battlefield' && card.attacking != null);
    for (const target of new Set(all.map(card => card.attacking))) {
      const defender = MTG.defendingPlayerV92(target);
      if (!defender) continue;
      const attackers = all.filter(card => card.attacking === target);
      const assignments = attackers.flatMap(attacker => (attacker.blockedBy || []).filter(card => card.zone === 'battlefield')
        .map(blocker => ({attacker, blocker})));
      if (!attackers.some(card => card.ctrl === player || projections.has(card)) && defender !== player &&
        !assignments.some(pair => pair.blocker.ctrl === player)) continue;
      const initial = {declared: true, firstStrikeDone: game.step === 'firstStrike'};
      const before = forecastCombat(game, defender, attackers, assignments, initial);
      const replace = card => projections.get(card) || card;
      const after = fog ? {dead: fog.playersOnly ? before.dead : new Set(), life: defender.life,
        poison: defender.poison || 0, lethal: false, lifeGain: new Map()} :
        forecastCombat(game, defender, attackers.filter(card => !removed.includes(card)).map(replace),
          assignments.filter(pair => !removed.includes(pair.attacker) && !removed.includes(pair.blocker))
            .map(pair => ({attacker: replace(pair.attacker), blocker: replace(pair.blocker)})), initial);
      const value = outcome => {
        let score = (outcome.lethal && (!game.canLoseGame || game.canLoseGame(defender)) ? 150 : 0) * (defender === player ? -1 : 1);
        score += (defender.life - outcome.life) * (defender === player ? (defender.life <= 10 ? -2 : -0.5) : 0.7);
        score += (outcome.poison - (defender.poison || 0)) * (defender === player ? -5 : 2);
        score += (outcome.lifeGain.get(player) || 0) * 0.5;
        for (const card of outcome.dead) if (!removed.includes(game.byIid(card.iid) || card))
          score += (permanentGameValue(game, game.byIid(card.iid) || card, player) + 2) * (card.ctrl === player ? -1 : 1);
        return score;
      };
      gain += value(after) - value(before);
    }
    return gain;
  }

  function reactionEffectPlan(game, player, source, ability, effects, specs, fixedTargets = null) {
    const cost = ability?.cost || {};
    const pumps = effects.filter(effect => ['pump', 'battlefield-group', 'grant-protection'].includes(effect.action));
    const colorProtection = pumps.find(effect => effect.action === 'grant-protection');
    const targeted = pumps.filter(effect => typeof effect.target === 'number');
    // Multi-target and variable effects retain their specialized evaluation.
    if (new Set(targeted.map(effect => effect.target)).size > 1 || targeted.some(effect => (specs[effect.target]?.count || 1) > 1)) return null;
    const candidates = targeted.length ? reactionRecipients(game, player, source, targeted[0], specs, fixedTargets) : [null];
    let best = {score: -100, target: null};
    for (const target of candidates) for (const color of colorProtection ? (colorProtection.aiColor ? [colorProtection.aiColor] : ['W', 'U', 'B', 'R', 'G']) : [null]) {
      const projections = new Map();
      for (const effect of pumps) for (const card of reactionRecipients(game, player, source, effect, specs,
        typeof effect.target === 'number' ? {[effect.target]: target} : null)) {
        if (card.ctrl !== player || card.zone !== 'battlefield' || cost.sacSelf && card === source) continue;
        const projected = pumpedCreature(projections.get(card) || card,
          {power: effect.power || 0, toughness: effect.toughness || 0, keywords: effect.keywords || []}, 1);
        if (effect.action === 'grant-protection') projected.cur.protectionFrom = [...(projected.cur.protectionFrom || []),
          (g, source) => !!source.colors?.includes(color)];
        projections.set(card, projected);
      }
      // Do not stack another copy of protection on the same unresolved save.
      const covered = new Set();
      for (const object of game.stack) {
        if (object.ctrl !== player) continue;
        const pendingSource = object.card || object.srcCard;
        if (!pendingSource) continue;
        const pending = pendingSource.def.aiReactionModes && object.mode?.length === 1 ?
          pendingSource.def.modes.list[object.mode[0]].aiReactionEffects :
          reactionEffects(pendingSource, object.kind === 'spell' ? null : object.ctx?.ability);
        for (const effect of pending || []) if (effect.keywords?.length && !effect.power && !effect.toughness) {
          for (const card of reactionRecipients(game, player, pendingSource, effect, object.targetSpecs || [], object.targets || [])) {
            const projected = projections.get(card);
            if (projected && [...REACTION_KEYWORDS].filter(key => projected.kw(key) && !card.kw(key))
              .every(key => effect.keywords.includes(key))) covered.add(card);
          }
        }
      }
      for (const card of covered) projections.delete(card);
      const removed = cost.sacSelf ? [source] : [];
      let gain = reactionStackGain(game, player, projections) + reactionCombatGain(game, player, projections, removed,
        effects.find(effect => effect.action === 'ai-fog'));
      if (!game.combat?.blockersDeclared) for (const [card, projected] of projections) {
        const keywords = [...REACTION_KEYWORDS].filter(key => projected.kw(key) && !card.kw(key));
        if (ability?.sorcery || keywords.some(key => ['haste', 'flying', 'menace', 'trample'].includes(key)))
          gain += pumpCombatValue(game, player, card, {power: projected.power - card.power,
            toughness: projected.toughness - card.toughness, keywords}, 1, ability || {});
      }
      for (const effect of effects) {
        if (effect.action === 'scry' && player.library.length) gain += Math.min(1, Number(effect.n) || 0) * 0.5;
        if (effect.action === 'ring-tempts') gain += 1;
        if (effect.action === 'populate') gain += Math.max(0, ...game.creatures(player).filter(card => card.isToken)
          .map(card => permanentGameValue(game, card, player)));
        if (effect.action === 'gain-life' && effect.who === 'you') gain += Math.min(6, Number(effect.n) || 0) * (player.life <= 5 ? 1.5 : 0.15);
      }
      let price = ability ? U.mv(typeof cost.mana === 'string' ? cost.mana : '') * 0.4 + 0.4 : 2.5 + source.mv * 0.35;
      if (cost.tap) price += routineTapExposure(game, player, source);
      if (cost.sacSelf) price += (pendingCreatureRemoval(game, source) || sourceDiesInDeclaredCombat(game, source) ? 0.25 :
        permanentGameValue(game, source, player) + 2) - pumpDeathPayoff(game, player, source);
      if (cost.life) price += cost.life >= player.life ? 1000 : cost.life * (player.life <= 10 ? 1.5 : 0.3);
      if (cost.discard || cost.sacCreature || cost.sac || cost.returnSelf || cost.exileSelf) return null;
      const score = gain - price;
      if (score > best.score) best = {score, target};
    }
    return best;
  }

  // Cast and target decisions must evaluate the same spell. The highest
  // mana value on the stack need not be counterable or the urgent threat.
  function counterThreat(game, player, object, answered = pendingCounters(game)) {
    const spell = object?.card;
    if (object?.kind !== 'spell' || !spell || object.ctrl === player ||
        answered.has(object) || MTG.isUncounterable?.(game, object)) return null;
    const countering = hardCounterTarget(object);
    if (countering) {
      if (answered.get(countering) !== object) return null;
      // Don't undo a third player's answer to an enemy spell. A counter
      // protecting that spell from another counter is a different case.
      const previous = hardCounterTarget(countering);
      if (countering.ctrl !== player && (!previous || previous.ctrl === player)) return null;
    }
    const text = spell.def.oracle || '';
    const threats = game.bf().filter(card => card.ctrl === player &&
      stackThreatsTo(game, card, object).some(threat => threatRemoves(card, threat)));
    const aimedAtUs = (object.targets || []).flat().includes(player) && /damage|loses? .*life|discards?/i.test(text);
    const damage = aimedAtUs && Number(/deals? (\d+) damage to (?:any target|target (?:player|opponent))/i.exec(text)?.[1]);
    const lethal = damage > 0 && damage >= player.life && (!game.canLoseGame || game.canLoseGame(player)) &&
      !game.isProtectedFrom(player, spell);
    const danger = lethal ? 150 : threats.some(card => card.commander) ? 25 :
      countering?.ctrl === player ? 16 : threats.length ? 8 + Math.min(8, threats.length * 2) : aimedAtUs ? 5 : 0;
    const plan = standardPlan(player);
    const earlyThreat = (plan === STANDARD_PLANS.control || plan === STANDARD_PLANS.tempo) && spell.is('Creature') && spell.power >= 2;
    const important = danger > 0 || spell.commander || spell.mv >= (plan ? 3 : 4) || earlyThreat ||
      inferCardSemantics(spell.def).roles.some(role => ['engine', 'combo-piece', 'finisher', 'ramp', 'counterspell'].includes(role));
    return {value: cardDefinitionValue(spell.def) + danger, important};
  }

  MTG.botShouldHoldInteraction = function (game, player, action) {
    const card = action.card;
    if (action.kind !== 'cast' || !card?.is('Instant') || card.def.modes ||
      game.diplomacyRequiredRemovalTarget?.(player, card)) return false;
    const sem = inferCardSemantics(card.def);
    const specs = game.spellTargetSpecs(card, action.alt || {}, player) || [];
    if (specs.length !== 1) return false;
    const candidates = game.legalTargets(specs[0], card, player);
    if (specs[0].aiHint?.goal === 'counter' && /counter target (?:[\w, -]+ )?spell\b/i.test(card.def.oracle || '')) {
      const answered = pendingCounters(game);
      // A rider scaled by the countered spell's mana value (Mana Drain) pays
      // for itself on any real spell, so only trivial spells are waited out.
      const scaledRider = /counter target spell\.[^]*mana value/i.test(card.def.oracle || '');
      return !candidates.some(object => {
        const threat = counterThreat(game, player, object, answered);
        return threat && (threat.important || scaledRider && Number(game.stackSpellManaValue?.(object) ?? object.card.mv) >= 2);
      });
    }
    // Limit this rule to single-purpose instant removal/burn. Flash bodies,
    // multi-target spells and spells with independent value keep their own AI.
    if (!sem.roles.some(role => ['single-target-removal', 'direct-damage'].includes(role)) ||
      sem.roles.some(role => ['card-draw', 'token-maker', 'ramp', 'protection'].includes(role))) return false;
    const text = card.def.oracle || '';
    const damage = (card.def.oracleImplementation || []).find(operation => operation.kind === 'spell-damage');
    const amount = damage ? Number(damage.n) : Number(/deals? (\d+) damage/.exec(text)?.[1] || 0);
    const removal = /(?:destroy|exile|return) target (?:creature|permanent|artifact|enchantment)/i.test(text);
    if (!removal && !amount) return false;
    const plan = standardPlan(player);
    return !candidates.some(target => {
      if (target instanceof U.Player) {
        if (target === player || game.canLoseGame && !game.canLoseGame(target)) return false;
        if (game.format === 'standard' && amount && standardBurnBlocked(game, target, card)) return false;
        if (amount >= target.life) return true;
        // A burn deck can race over multiple turns. Spend spare mana in
        // the last window before untapping, when no new threat has appeared.
        return plan === STANDARD_PLANS.aggro && amount > 0 && game.turnPlayer === target &&
          game.phase === 'end' && !game.stack.length && !game.isProtectedFrom(target, card) &&
          (target.life <= 10 || player.hand.some(held => held !== card &&
            inferCardSemantics(held.def).roles.includes('direct-damage')));
      }
      if (!(target instanceof U.CardInst) || target.ctrl === player) return false;
      if (pendingCreatureRemoval(game, target)) return false;
      const object = {kind: 'spell', card, srcCard: card, ctrl: player, targets: [target]};
      if (!stackThreatsTo(game, target, object).some(threat => threatRemoves(target, threat))) return false;
      if (target.commander || permanentGameValue(game, target, player) >= 5.5) return true;
      // Remove a real blocker before combat instead of waiting until a
      // non-trampling attacker has already been blocked.
      if (plan?.length === 'short' && game.phase === 'main1' && game.turnPlayer === player &&
          target.is('Creature') && game.creatures(player).some(attacker =>
            attacker.power >= 2 && !attacker.tapped && (!attacker.sick || attacker.kw('haste')) &&
            game.canAttackAtAll(attacker) && game.canAttackTarget(attacker, target.ctrl) && game.canBlock(target, attacker))) return true;
      if (game.phase === 'combat' && ['attackers', 'blockers', 'firstStrike'].includes(game.step)) {
        if (target.blocking && game.turnPlayer === player) return true;
        // Killing a creature that is attacking the bot also removes the card,
        // so any attacker the spell kills is a meaningful target.
        if (target.attacking === player) return true;
      }
      return false;
    });
  };

  MTG.botReactionModePlan = function (game, player, source, allowed = null) {
    let best = {score: -100, mode: 0};
    for (const [index, mode] of source.def.modes.list.entries()) {
      if (allowed && !allowed.some(option => Number(option.key) === index)) continue;
      let plan;
      if (mode.aiReactionEffects) plan = reactionEffectPlan(game, player, source, null, mode.aiReactionEffects, mode.targets || []);
      else if (mode.aiDamage) {
        const targets = game.legalTargets(mode.targets[0], source, player);
        const value = target => target instanceof U.Player ? target !== player && target.life <= mode.aiDamage &&
          (!game.canLoseGame || game.canLoseGame(target)) ? 150 : -100 :
          target.ctrl !== player && target.is('Planeswalker') && !target.kw('indestructible') &&
          target.counters.loyalty <= mode.aiDamage ? permanentGameValue(game, target, player) + 4 : -100;
        const target = targets.slice().sort((a, b) => value(b) - value(a))[0];
        plan = {score: target ? value(target) - 2.5 : -100, target};
      }
      if (plan && plan.score > best.score) best = {...plan, mode: index};
    }
    return best;
  };

  function hasPhyrexianPip(cost) {
    return (cost?.pips || []).some(pip => Array.isArray(pip) ? pip.includes('PHY') : /P/.test(String(pip)));
  }

  function domineeringWillPlan(game, player, source) {
    const hold = {score: -100, targets: []};
    // Without haste this temporary control spell needs an immediate purpose.
    // Wait for actual attackers and use it to improve this player's defense;
    // after blockers are declared newly borrowed creatures cannot join them.
    if (game.phase !== 'combat' || game.step !== 'attackers' || game.combat?.blockersDeclared ||
      game.untilEffects.some(effect => effect.kind === 'preventAllCombat')) return hold;
    const attackers = (game.combat?.attackers || []).filter(card =>
      card.zone === 'battlefield' && !card.phasedOut && card.attacking === player);
    if (!attackers.length) return hold;
    const specs = game.spellTargetSpecs(source, {}, player);
    if (!specs?.[1] || !game.legalTargets(specs[0], source, player).includes(player)) return hold;
    const projections = new Map();
    for (const card of game.legalTargets(specs[1], source, player)) {
      if (card.ctrl === player && (!card.tapped || card.cur.tappedCanBlockV43)) continue;
      const projected = pumpedCreature(card, {power: 0, toughness: 0}, 1);
      projected.ctrl = player; projected.tapped = false;
      if (attackers.some(attacker => game.canBlock(projected, attacker))) projections.set(projected, card);
    }
    const candidates = [...projections.keys()].sort(byBlockingWeight).slice(0, 3);
    if (!candidates.length) return hold;
    const existing = game.creatures(player).filter(card => !card.tapped || card.cur.tappedCanBlockV43);
    const before = survivalBlocks(game, player, attackers, existing);
    const scoreOutcome = outcome => defenseScore(game, player, outcome) + [...outcome.dead]
      // A borrowed opposing creature dying is the opponent's material loss.
      .filter(card => projections.has(card) && projections.get(card).ctrl !== player)
      .reduce((value, card) => value + permanentGameValue(game, projections.get(card), player) * 1.65, 0);
    const after = survivalBlocks(game, player, attackers, existing.concat(candidates), {}, scoreOutcome);
    const targets = [...new Set(after.assignments.map(pair => projections.get(pair.blocker)).filter(Boolean))];
    return targets.length ? {score: after.score - before.score - 3.5, targets} : hold;
  }

  MTG.domineeringWillAIAction = function (game, player, q) {
    if (q.type !== 'chooseTargets' || q.src?.def.name !== 'Domineering Will' || q.ability) return null;
    // Coordinate the two target slots: a generic hostile-player preference
    // must not hand the planned blockers to an opponent.
    if (!q.previousTargets?.length) return {kind: 'chooseTargets', picks: q.candidates.includes(player) ? [player] : q.candidates.slice(0, q.min)};
    const plan = domineeringWillPlan(game, player, q.src);
    return {kind: 'chooseTargets', picks: q.previousTargets[0] === player
      ? plan.targets.filter(card => q.candidates.includes(card)).slice(0, q.max) : []};
  };

  MTG.botReactionPlan = function (game, player, action) {
    const source = action.card || action.entry?.card, ability = action.entry?.ability;
    if (!source || action.kind === 'activate' && (!ability || ability.loyalty !== undefined)) return null;
    if (action.kind === 'cast' && source.def.name === 'Domineering Will') return domineeringWillPlan(game, player, source);
    // A sorcery-speed pump (Monstrous Growth) cannot wait for a combat window,
    // so it keeps the ordinary main-phase evaluation instead of being held.
    if (action.kind === 'cast' && !(source.is('Instant') || source.kw('flash') || (source.def.kws || []).includes('flash'))) return null;
    const effects = reactionEffects(source, ability);
    if (!effects && !source.def.aiPhaseOutProtection && !source.def.aiReactionModes) return null;
    if (!ability) {
      const opts = {...action.alt, from: action.from || source.zone};
      const cost = game.spellCost(player, source, opts);
      const payment = hasPhyrexianPip(cost) ? game.manaSolve(player, cost, {card: source, castOpts: opts, xVal: 0}, {xVal: 0}) : null;
      const life = Number(cost.lifeCost || 0) + (payment?.plan || []).reduce((sum, step) => sum + Number(step.phyrexianLife || 0), 0);
      if (life >= player.life && (!game.canLoseGame || game.canLoseGame(player))) return {score: -100};
    }
    if (!ability && source.def.aiPhaseOutProtection) {
      if (game.stack.some(object => object.ctrl === player && object.card?.def.aiPhaseOutProtection)) return {score: -100};
      let gain = game.bf().filter(card => card.ctrl === player && pendingCreatureRemoval(game, card))
        .reduce((sum, card) => sum + permanentGameValue(game, card, player) + 2, 0);
      gain += reactionCombatGain(game, player, new Map(), [], {playersOnly: false});
      for (const object of game.stack) if ((object.targets || []).flat().includes(player)) {
        const damage = /deals? (\d+) damage/.exec(object.card?.def.oracle || '');
        if (damage) gain += Number(damage[1]) >= player.life ? 150 : Number(damage[1]) * (player.life <= 10 ? 1.5 : 0.3);
      }
      return {score: gain - 3.5};
    }
    if (!ability && source.def.aiReactionModes) return MTG.botReactionModePlan(game, player, source);
    if (!effects) return null;
    // Mana already floating in the pool empties at the end of the step
    // (CR 500.4). An activation that costs only mana the pool already holds
    // cannot wait for a better window, so it keeps the ordinary evaluation
    // instead of being held. A card in hand is still worth more than the
    // floating mana, so casts keep their discipline.
    if (ability && Object.entries(ability.cost || {}).every(([key, value]) => key === 'mana' || !value ||
      key === 'additionalCostV20' && value.kind === 'v87-global') &&
      floatingManaPays(game, player, source, ability, action)) return null;
    const targets = ability?.targets || (!ability && source.def.targets) || [];
    const specs = typeof targets === 'function' ? targets(game, source, action.alt || {}, player) : targets;
    return reactionEffectPlan(game, player, source, ability, effects, specs);
  };

  function floatingManaPays(game, player, source, ability, action) {
    let manaCost;
    try {
      if (ability) manaCost = typeof ability.cost?.mana === 'function' ? ability.cost.mana(game, source, player) : ability.cost?.mana;
      else manaCost = game.spellCost(player, source, {...action.alt, from: action.from || source.zone});
    } catch { return false; }
    const parsed = typeof manaCost === 'string' ? U.parseCost(manaCost) : manaCost;
    if (!parsed || parsed.x) return false;
    const pool = {};
    for (const [color, amount] of Object.entries(player.pool || {})) pool[color] = Math.max(0, Number(amount) || 0);
    let total = Object.values(pool).reduce((sum, amount) => sum + amount, 0);
    if (!total) return false;
    for (const pip of parsed.pips || []) {
      const color = pip.filter(part => part !== 'PHY' && part !== 'TWO').find(option => pool[option] > 0);
      if (!color) return false;
      pool[color] -= 1; total -= 1;
    }
    return total >= (Number(parsed.generic) || 0);
  }

  // The following target prompt must choose the body whose rescue justified
  // spending the card, rather than a more expensive but unthreatened creature.
  function reactionTargetValue(game, player, target, q) {
    const hint = q.aiHint || q.spec?.aiHint;
    if (!hint?.untilEOT || hint.goal !== 'buff' || !(target instanceof U.CardInst)) return null;
    // With mana floating in the bot's own main phase the pump is spent now,
    // not held as a reaction, so its recipient is valued as a pre-combat buff.
    if (game.turnPlayer === player && ['main1', 'main2'].includes(game.phase) &&
      Object.values(player.pool || {}).some(amount => Number(amount) > 0)) return null;
    if (target.ctrl !== player || hint.avoidCostSource && target === q.src) return -1000;
    const effect = hint.protectionColor ? {action: 'grant-protection', target: 0, choose: 'color', chooser: 'you'} :
      {action: 'pump', target: 0, power: hint.power || 0, toughness: hint.toughness || 0, keywords: hint.keywords || []};
    if (effect.power < 0 || effect.toughness < 0) return null;
    const plan = reactionEffectPlan(game, player, q.src, {cost: {}}, [effect], [q.spec], [target]);
    return plan?.score ?? null;
  }

  MTG.botReactionTargetValue = reactionTargetValue;

  // The object currently resolving, so a cost paid during resolution can tell
  // which permanent the effect belongs to (Nim Devourer returns itself and
  // then asks for a sacrifice; giving up the returned Devourer undoes it).
  if (MTG.Game && !MTG.Game.prototype.aiResolvingTracked) {
    const resolveTop = MTG.Game.prototype.resolveTop;
    MTG.Game.prototype.aiResolvingTracked = true;
    MTG.Game.prototype.resolveTop = async function (...args) {
      const top = this.stack[this.stack.length - 1];
      (this.aiResolving || (this.aiResolving = [])).push(top);
      try { return await resolveTop.apply(this, args); } finally { this.aiResolving.pop(); }
    };
  }
  function resolvingSources(game, q) {
    return new Set([q.aiHint?.src, q.src, ...(game.aiResolving || []).flatMap(object => [object?.srcCard, object?.card])]
      .filter(card => card instanceof U.CardInst));
  }

  MTG.botOptionalEffectDecision = function (game, player, q) {
    const hint = q.aiHint;
    // An empty effect list means the trigger's effect is not modeled here
    // (Pestermite's tap-or-untap, a bounce routed through its own prompt), so
    // it is not "worth nothing": the ordinary ranking decides.
    if (hint?.kind !== 'optTrigger' || !hint.effects?.length || !q.options?.some(option => option.key === 'no')) return null;
    const source = hint.src, targets = hint.targets || [];
    const specs = hint.targetSpecs || [];
    const costValue = (cost = {}, candidates = hint.costCandidates || []) => {
      let price = U.mv(cost.mana || '') * 0.6;
      if (cost.life) price += cost.life >= player.life ? 10000 : cost.life * (player.life <= 10 ? 2 : 0.4);
      if (cost.energy) price += cost.energy * 0.6;
      if (cost.sacSelf && source) price += (pendingCreatureRemoval(game, source) ? 0.25 : permanentGameValue(game, source, player) + 2) - pumpDeathPayoff(game, player, source);
      if (cost.discard) price += Math.min(20, ...player.hand.map(card => cardDefinitionValue(card.def) + 1));
      if (cost.zone && ['sacrifice', 'discard', 'exile'].includes(cost.action)) {
        const values = candidates.map(card => cost.action === 'sacrifice' ?
          (pendingCreatureRemoval(game, card) ? 0.25 : permanentGameValue(game, card, player) + 2) - pumpDeathPayoff(game, player, card) :
          cost.action === 'discard' ? cardDefinitionValue(card.def) + 1 : cardDefinitionValue(card.def) * 0.5).sort((a, b) => a - b);
        if (values.length < (cost.n || 1)) return 10000;
        price += values.slice(0, cost.n || 1).reduce((a, b) => a + b, 0);
      }
      return price;
    };
    const effectValue = effects => {
      let value = 0;
      for (const effect of effects) {
        if (['draw', 'scry', 'surveil', 'gain-life'].includes(effect.action) && effect.who === 'you' && Number.isFinite(effect.n)) {
          if (effect.action === 'draw') value += immediateDrawWouldLose(game, player, effect.n) ? -10000 : effect.n * 3.5;
          else if (effect.action === 'gain-life') value += effect.n * (player.life <= 10 ? 1.2 : 0.3);
          else value += player.library.length ? effect.n * 0.8 : 0;
        } else if (effect.action === 'optional-payment') {
          const benefit = effectValue(effect.effects);
          if (benefit === null) return null;
          value += benefit - costValue(effect.payment);
        } else if (effect.action === 'unless-cost') {
          const benefit = effectValue(effect.effects);
          if (benefit === null) return null;
          value += benefit;
        } else if (effect.action === 'pump' || effect.action === 'battlefield-group' && effect.operation === 'pump') {
          const plan = reactionEffectPlan(game, player, source, {cost: {}}, [effect], specs, targets.length ? targets : null);
          if (!plan) return null;
          // A boost to the bot's own creature or a shrink on an opposing one is
          // never a loss, so a free one is taken even outside combat.
          const recipients = targets.length ? [targets[effect.target ?? 0]].flat().filter(Boolean) : [];
          const specHint = specs[effect.target ?? 0]?.aiHint || {};
          const power = Number(effect.power ?? specHint.power), toughness = Number(effect.toughness ?? specHint.toughness);
          // X-sized amounts count as a boost. A mixed "+3/-3" helps only when it
          // kills an opposing creature or leaves the bot's own one alive.
          const mixed = power > 0 && toughness < 0;
          const boost = !(power < 0) && !(toughness < 0);
          const lethal = card => Number(card.toughness || 0) - Number(card.damage || 0) + toughness <= 0;
          // A group boost limited to the bot's own creatures ("Ally creatures you
          // control get +1/+0") is just as harmless.
          const ownGroupBoost = effect.action === 'battlefield-group' && boost && (effect.filters || []).length > 0 &&
            effect.filters.every(filter => filter.controller === 'you');
          const harmless = ownGroupBoost || recipients.length > 0 && recipients.every(card => card instanceof U.CardInst &&
            (mixed ? card.ctrl === player ? !lethal(card) : lethal(card) : boost ? card.ctrl === player : card.ctrl !== player));
          value += harmless ? Math.max(0.1, plan.score + 0.4) : plan.score + 0.4;
        } else if (['destroy', 'exile', 'bounce', 'damage'].includes(effect.action)) {
          const recipients = targets.length ? [targets[effect.target]].flat().filter(Boolean) :
            specs[effect.target] ? game.legalTargets(specs[effect.target], source, player) : [];
          const score = card => {
            // Returning its own creature in response to announced removal
            // saves the card; without a threat it only costs tempo.
            if (effect.action === 'bounce' && card instanceof U.CardInst && card.ctrl === player &&
              !card.isToken && pendingCreatureRemoval(game, card)) return permanentGameValue(game, card, player) + 2;
            const worth = targetValue(game, player, card, {src: source,
              aiHint: {goal: effect.action === 'damage' ? 'damage' : 'removal', amount: effect.n, removalKind: effect.action}});
            // The payment side prices a card the bot gives up; answering it with
            // an opposing card is a trade, not a loss. A token or a bounce is
            // only tempo.
            // Damage that does not kill an opposing creature is small, never a
            // cost (the target ranking prefers kills; this is only yes or no).
            if (effect.action === 'damage' && card instanceof U.CardInst && card.ctrl !== player) return Math.max(0.1, worth);
            if (worth <= 0 || !(card instanceof U.CardInst) || card.ctrl === player || effect.action === 'damage') return worth;
            return worth + (card.isToken || effect.action === 'bounce' ? 0.6 : 2);
          };
          value += targets.length ? recipients.reduce((sum, card) => sum + score(card), 0) : Math.max(0, ...recipients.map(score));
        } else return null; // Unmodeled free choices keep their specialized/default behavior.
      }
      return value;
    };
    const benefit = effectValue(hint.effects);
    const price = costValue(hint.payment);
    if (price >= 10000) return false;
    return benefit === null ? null : benefit > price;
  };

  const SACRIFICE_PUMP_CHOICES = new WeakMap();
  MTG.sacrificePumpChoice = function (game, player, q) {
    if (!q.aiHint?.ability) return null;
    if (!SACRIFICE_PUMP_CHOICES.has(q)) SACRIFICE_PUMP_CHOICES.set(q,
      MTG.sacrificePumpPlan(game, player, {card: q.aiHint.src, ability: q.aiHint.ability}, q.from));
    return SACRIFICE_PUMP_CHOICES.get(q);
  };

  function affordableStriveTargets(game, player, q, maximum) {
    // Strive is paid only when casting the original spell. A spell copy keeps
    // its target count and may retarget even when its controller has no mana.
    if (!q.src?.def.strive || !q.so || q.so.isCopy) return maximum;
    const castOpts = Object.assign({}, q.so.castOpts || {}, { from: q.so.from });
    const base = game.spellCost(player, q.src, castOpts);
    const extra = U.parseCost(q.src.def.strive);
    for (let count = maximum; count >= 0; count--) {
      const additional = Math.max(0, count - 1);
      const cost = Object.assign({}, base, {
        generic: (base.generic || 0) + (extra.generic || 0) * additional,
        pips: (base.pips || []).concat(...Array.from({ length: additional }, () => extra.pips || [])),
      });
      if (game.canPayMana(player, cost, { card: q.src, castOpts, xVal: q.so.x || 0 })) return count;
    }
    return 0;
  }

  function temporaryCopyValue(game, player, target, hint) {
    if (!(target instanceof U.CardInst) || target.ctrl !== player) return -100;
    // Copy the printed/copiable body, not counters, tapped state or temporary
    // animation. In particular, a 0/0 Army does not copy its +1/+1 counters.
    const base = target.isCopyOf || target.def;
    const roles = inferCardSemantics(base).roles;
    const hasEntry = (base.triggers || []).some(trigger => trigger.on === 'etb' &&
      (!trigger.filter || trigger.filter(game, target, { card: target })));
    const entryValue = hasEntry && roles.some(role =>
      ['card-draw', 'single-target-removal', 'ramp', 'token-maker', 'recursion'].includes(role)) ? 5 : 0;
    const legendConflict = (base.super || []).includes('Legendary') &&
      !game.bf().some(card => card.ctrl === player && card.def.ignoreLegendRuleCreatures && !card.cur?.abilitiesDisabled);
    const hasBody = (base.types || []).includes('Creature') && !legendConflict &&
      (Number.isNaN(Number(base.toughness)) || Number(base.toughness) > 0);
    const attacksNow = hasBody && hint.haste && game.turnPlayer === player && game.phase === 'main1' &&
      !(base.kws || []).includes('defender') && !base.cantAttack;
    const value = entryValue + (attacksNow ? 4 + Math.max(0, Number(base.power) || 0) * 1.5 : 0);
    return value > 0 ? value : -100;
  }

  function mandatoryCastTriggerDraws(game, player, card) {
    const isInstantSorcery = card.is('Instant') || card.is('Sorcery');
    const data = {
      player, card, mv: card.mv,
      isInstantSorcery,
      isCreature: card.is('Creature'),
    };
    const battlefield = game.bf();
    let draws = 0;
    for (const source of battlefield.filter(permanent => permanent.ctrl === player &&
      !permanent.cur?.abilitiesDisabled)) {
      const rules = source.def.mandatoryCastDraw
        ? (Array.isArray(source.def.mandatoryCastDraw)
          ? source.def.mandatoryCastDraw : [source.def.mandatoryCastDraw])
        : [];
      for (const rule of rules) {
        const event = rule.event || 'cast';
        if (event === 'castIS' && !isInstantSorcery) continue;
        if (rule.filter && !rule.filter(game, source, data)) continue;
        const nativeDraws = Math.max(0, Number(rule.n) || 0);
        if (!nativeDraws) continue;
        let times = 1;
        const castOrCopyIS = isInstantSorcery &&
          (event === 'cast' || event === 'castIS' || event.startsWith('cast'));
        if (castOrCopyIS) {
          times += battlefield.filter(doubler =>
            doubler.ctrl === source.ctrl && !doubler.cur?.abilitiesDisabled &&
            doubler.def.doublesMagecraft).length;
        }
        for (const doubler of battlefield) {
          if (doubler.ctrl === source.ctrl && !doubler.cur?.abilitiesDisabled && doubler.def.doubleTriggerFilter &&
            doubler.def.doubleTriggerFilter(game, doubler, source, event, data)) times++;
        }
        draws += nativeDraws * times;
      }
    }
    return draws;
  }

  function immediateDrawWouldLose(game, player, draws) {
    if (draws <= 0 || game.canLoseGame && !game.canLoseGame(player)) return false;
    let ordinaryFactor = 1, exceptFirstFactor = 1;
    for (const source of game.bf().filter(card => card.ctrl === player && !card.cur?.abilitiesDisabled)) {
      if (source.def.drawDouble) exceptFirstFactor *= 2;
      for (const operation of source.def.oracleDrawReplacements || []) {
        if (operation.mode !== 'multiply' || operation.n !== 2) continue;
        if (operation.exceptFirst === true) exceptFirstFactor *= 2;
        else ordinaryFactor *= 2;
      }
    }
    const firstDraw = game.phase === 'draw' && game.turnPlayer === player && !player.turnState._firstDrawDone;
    // Only the first physical card bypasses the first-draw doublers; later
    // cards in the same instruction still receive their replacement effects.
    const required = draws * ordinaryFactor * exceptFirstFactor - (firstDraw ? exceptFirstFactor - 1 : 0);
    if (required <= player.library.length) return false;
    return !game.bf().some(source => source.ctrl === player && !source.cur?.abilitiesDisabled &&
      (source.def.oracleDrawReplacements || []).some(operation => operation.mode === 'win-empty'));
  }

  // ---- Spell-heavy playbook ------------------------------------------------
  // A deck built around instants and sorceries loses in a very specific way:
  // it spends every card in its own main phase, so on the three turns in
  // between it holds no answer and blocks with nothing. These helpers let the
  // scorer see what a spellslinger player sees — payoffs on the board that make
  // each spell worth more, and answers in hand that are worth more held.
  // The shapes that actually occur in the catalog: "a noncreature spell",
  // "an instant or sorcery spell", "or copy an instant or sorcery spell",
  // "your second spell each turn", plain "a spell". Not "a creature spell",
  // not "a spell that targets this creature", not artifact/enchantment casts.
  const CAST_PAYOFF_RE = /whenever you cast (?:or copy )?(?:a noncreature spell|an instant or sorcery spell|an instant\b|a sorcery\b|your (?:first|second) spell each turn|a spell(?! that targets| from| with mana value| during))|magecraft/;
  function spellCastPayoffs(game, player) {
    return game.bf().filter(permanent => permanent.ctrl === player &&
      (CAST_PAYOFF_RE.test(textOf(permanent.def)) || permanent.kw('prowess'))).length;
  }
  const HELD_ANSWER_ROLES = ['counterspell', 'single-target-removal', 'direct-damage', 'protection'];
  function isInstantSpeedCard(card) {
    return card.is('Instant') || card.kw('flash') || (card.def.kws || []).includes('flash');
  }
  function heldInstantAnswers(player, except) {
    return (player.hand || []).filter(card => card !== except && isInstantSpeedCard(card) && !card.is('Creature') &&
      (inferCardSemantics(card.def).roles.some(role => HELD_ANSWER_ROLES.includes(role)) ||
        (card.def.oracleImplementation || []).some(operation => operation.kind === 'spell-fog')));
  }
  function cheapestManaValue(cards) {
    return cards.length ? Math.min(...cards.map(card => U.mv(card.def.cost || ''))) : 0;
  }
  // What keeping mana open for the answers in hand is worth. Any held answer
  // earns it, not only decks built around interaction; a counterspell more,
  // since it does nothing unless the mana is already open.
  function answerReserveWeight(profile, held) {
    if (!held.length) return 0;
    const counter = held.some(card => inferCardSemantics(card.def).roles.includes('counterspell')) ? 0.6 : 0;
    return 1 + answerHoldWeight(profile) + counter;
  }
  // The price of a main-phase play that taps below the cheapest held answer:
  // that answer is gone for a whole round of opposing turns. Key plays (the
  // commander, the deck's engines, real threats, early ramp) are still worth
  // it; filler waits or fits around the reserve. A hand about to overflow
  // has to be deployed anyway.
  function answerReservePenalty(player, phase, weight, keyPlay) {
    const penalty = keyPlay ? 1 + 0.5 * weight : (phase === 'main1' ? 5 : 4) + 2.5 * weight;
    const plan = standardPlan(player);
    // Establish the first threat before trying to protect it with tempo.
    const reserve = plan === STANDARD_PLANS.tempo && !player.game.creatures(player).length ? 0.4 : plan?.reserve || 1;
    return reserve * ((player.hand || []).length >= 8 ? penalty / 2 : penalty);
  }
  // When spending mana gives a held answer up: any time on the bot's own
  // turn (an instant in its combat taps the same lands as a main-phase play)
  // and on an opponent's turn before the end step that precedes the bot's
  // untap. A response on the stack, and that last end step, are what the
  // mana was kept for.
  function answerReserveWindow(game, player) {
    if (game.stack.length) return false;
    if (game.turnPlayer === player) return true;
    return !(game.phase === 'end' && game.nextPlayer(game.turnPlayer) === player);
  }
  function abilityManaSpend(game, player, entry) {
    try {
      const raw = entry?.ability?.cost?.mana;
      const mana = typeof raw === 'function' ? raw(game, entry.card, player) : raw;
      const parsed = typeof mana === 'string' ? U.parseCost(mana) : mana;
      return parsed ? (Number(parsed.generic) || 0) + (parsed.pips || []).length : 0;
    } catch { return 0; }
  }
  // How much a deck cares about keeping answers up: interaction density plus a
  // nudge for decks whose theme is casting spells at all.
  function answerHoldWeight(profile) {
    const density = profile && profile.interactionDensity || 0;
    const slinger = profile && profile.primarySynergies && profile.primarySynergies.includes('spellslinger') ? 0.6 : 0;
    return clamp(density * 8 + slinger, 0, 2.2);
  }
  // Is there anything on the table (or coming from a full hand) worth keeping
  // an answer for? Early empty boards are not.
  function tableWorthAnswering(game, player) {
    return player.opponents(game).some(opponent => !opponent.lost && (
      opponent.hand.length >= 2 ||
      game.bf().some(permanent => permanent.ctrl === opponent && !permanent.is('Land') &&
        (permanent.is('Creature') && Math.max(0, permanent.power || 0) >= 3 || permanentGameValue(game, permanent, player) >= 6))));
  }
  function visibleAttackersAgainst(game, player) {
    return player.opponents(game).filter(opponent => !opponent.lost)
      .flatMap(opponent => game.creatures(opponent))
      .filter(creature => Math.max(0, creature.power || 0) >= 2 && !(creature.cur && creature.cur.cantAttack)).length;
  }
  MTG.botSpellCastPayoffs = spellCastPayoffs;
  MTG.botHeldInstantAnswers = heldInstantAnswers;

  function counterRemovalValue(card, player, kind, amount = 1) {
    const harmful = new Set(['-1/-1', '-0/-1', 'stun', 'finality', 'doom', 'bounty']);
    const goodForController = !harmful.has(kind);
    return (card.ctrl === player ? (goodForController ? -1 : 1) : (goodForController ? 1 : -1)) * amount;
  }

  function blightRecipientValue(game, player, card, amount = 1) {
    const value = permanentGameValue(game, card, player);
    const dies = diesAfterGlobalPump(card, Number(card.toughness || 0) - amount);
    const oracle = String(card.def.oracle || '').toLowerCase();
    if (dies) {
      // Persist cannot return a creature that dies with these -1/-1 counters.
      const deathValue = /when(?:ever)? .*dies|when this creature dies|undying/.test(oracle) ? 7 : 0;
      const tokenValue = card.isToken ? 4 : 0;
      return -value + deathValue + tokenValue - 4;
    }
    // A surviving 6/6 becomes a 4/4; its engine text and the rest of its body
    // are not sacrificed. Charge only the lost stats, in the same units as
    // permanentGameValue, instead of the value of the entire permanent.
    const powerLost = Math.min(amount, Math.max(0, Number(card.power) || 0));
    const toughnessLost = Math.min(amount, Math.max(0, Number(card.toughness) || 0));
    return -(powerLost * 0.8 + toughnessLost * 0.28) * (card.ctrl === player ? 1.03 : 1);
  }

  function damageProtectionSaves(card) {
    if (!(card && card.is)) return false;
    if (Number(card.counters && card.counters.shield || 0) > 0) return true;
    return card.is('Creature') && (card.kw('indestructible') || Number(card.regenShield || 0) > 0);
  }

  function sweepBoardImpact(game, player, removes) {
    let mineLoss = 0, theirsLoss = 0;
    const opponents = new Map();
    for (const card of game.bf().filter(removes)) {
      // Even a mana rock or a token costs a card/board slot to replace.
      const value = permanentGameValue(game, card, player) + 1.6;
      if (card.ctrl === player) mineLoss += value;
      else {
        theirsLoss += value;
        opponents.set(card.ctrl, (opponents.get(card.ctrl) || 0) + value);
      }
    }
    // A Commander pod is not one opposing team. Wiping three smaller boards
    // must not look like falling behind a single army three times our size.
    const largestLoss = Math.max(0, ...opponents.values());
    const opponentBenefit = largestLoss + (theirsLoss - largestLoss) * 0.25;
    return { removes, mineLoss, theirsLoss, opponentBenefit, netBenefit: opponentBenefit - mineLoss * 1.25 };
  }

  function wipeCombatLoss(game, player, removes) {
    let blockers = game.creatures(player).filter(card => !removes(card) && availableToBlock(card));
    let position = { life: player.life, poison: player.poison || 0, commanderDamage: { ...player.commanderDamage }, freshTurn: true };
    const seat = game.players.indexOf(player);
    const ordered = game.players.slice(seat + 1).concat(game.players.slice(0, seat));
    for (const opponent of ordered.filter(row => !row.lost && row !== player)) {
      const attackers = game.creatures(opponent).filter(card => !removes(card) && canAttackNextTurn(game, card, player));
      const { outcome } = survivalBlocks(game, player, attackers, blockers, position);
      if (outcome.lethal) return true;
      blockers = blockers.filter(card => !outcome.dead.has(card) && !outcome.removed.has(card));
      position = { life: outcome.life, poison: outcome.poison, commanderDamage: outcome.commanderDamage, freshTurn: true };
    }
    return false;
  }

  function wipePreventsCombatLoss(game, player, impact, threatened) {
    if (typeof impact.preventsCombatLoss === 'boolean') return impact.preventsCombatLoss;
    return impact.theirsLoss > 0 && (threatened ?? wipeCombatLoss(game, player, () => false)) &&
      !wipeCombatLoss(game, player, impact.removes);
  }

  function sweepModeImpact(game, player, matchers, threatened) {
    const impact = sweepBoardImpact(game, player, card => matchers.some(matcher => matcher?.(card)));
    impact.preventsCombatLoss = wipePreventsCombatLoss(game, player, impact, threatened);
    impact.modeScore = impact.netBenefit + (impact.preventsCombatLoss ? 1000 : 0);
    return impact;
  }

  function farewellModeRemoves(option) {
    const type = ['Artifact', 'Creature', 'Enchantment'][Number(option.key)];
    return type ? card => card.is(type) : null;
  }

  // Only model sweeps whose affected set is unambiguous. Restricted or
  // conditional sweep text must not be mistaken for "all creatures" when
  // deciding whether a new permanent would survive our next spell.
  function boardWipeImpact(game, player, action) {
    const source = action.card;
    if (!source || !(source.is('Instant') || source.is('Sorcery'))) return null;
    if (source.name === 'Aetherize') {
      // Aetherize has no targets and is legal outside combat. Its value comes
      // only from creatures currently attacking, never the whole board or a
      // stale combat entry. Reuse wipe preservation for empty/own-only casts.
      const attackers = new Set(game.phase === 'combat' ? (game.combat?.attackers || [])
        .filter(card => card.zone === 'battlefield' && card.is('Creature') && card.attacking != null) : []);
      return sweepBoardImpact(game, player, card => attackers.has(card));
    }
    if (source.def.modes) {
      const modes = source.def.modes;
      const matchers = modes.list.map((option, index) => modes.aiHint?.kind === 'farewellModes'
        ? farewellModeRemoves({ key: index }) : modeSweepRemoves(game, player, { ...option, ...option.aiMeta }));
      // A mixed draw/removal spell is not a mandatory wipe. Keep its ordinary
      // spell evaluator unless all modes are understood (graveyard exile is
      // harmless to the battlefield and can accompany Farewell's modes).
      if (matchers.some((matcher, i) => !matcher && !/exile all graveyards/i.test(modes.list[i].label))) return null;
      const min = modes.pick === 'any' ? (modes.min || 1) : Number(modes.pick);
      const max = modes.pick === 'any' ? matchers.length : min;
      if (!Number.isFinite(min) || matchers.length > 8) return null;
      const threatened = wipeCombatLoss(game, player, () => false);
      let best = null;
      for (let mask = 1; mask < (1 << matchers.length); mask++) {
        const chosen = matchers.filter((_, i) => mask & (1 << i));
        if (chosen.length < min || chosen.length > max) continue;
        const impact = sweepModeImpact(game, player, chosen, threatened);
        if (!best || impact.modeScore > best.modeScore) best = impact;
      }
      return best;
    }
    // Cycling triggers are a different action from casting the spell.
    const oracle = textOf(source.def).split(/\n(?:cycling\b|when you cycle\b)/)[0];
    const effects = [];
    const noRegen = /can(?:not|'t) be regenerated/.test(oracle);
    for (const match of oracle.matchAll(/\b(destroy|exile) all (creatures|artifacts|enchantments|nonland permanents|permanents)( you (?:(?:don't|do not) )?control)?\./g)) {
      const [, kind, what, controllerScope] = match;
      const ownOnly = controllerScope === ' you control';
      const opponentsOnly = !!controllerScope && !ownOnly;
      const type = what.charAt(0).toUpperCase() + what.slice(1, -1);
      effects.push(card => {
        if (ownOnly && card.ctrl !== player) return false;
        if (opponentsOnly && card.ctrl === player) return false;
        if (what === 'nonland permanents' ? card.is('Land') : what !== 'permanents' && !card.is(type)) return false;
        if (kind === 'exile') return true;
        return !card.kw('indestructible') && !(card.counters?.shield > 0) && (noRegen || !(card.regenShield > 0));
      });
    }
    const damage = /\bdeals (\d+) damage to each creature\./.exec(oracle) ||
      /\bdeals (x) damage to each creature, where x is the number of creatures on the battlefield\./.exec(oracle);
    if (damage) {
      const amount = damage[1] === 'x' ? game.bf().filter(card => card.is('Creature')).length : Number(damage[1]);
      effects.push(card => card.is('Creature') && !damageProtectionSaves(card) &&
        !game.isProtectedFrom(card, source) && card.toughness - (card.damage || 0) <= amount);
    }
    const shrink = /\ball creatures get -([0-9]+)\/-([0-9]+) until end of turn\./.exec(oracle);
    if (shrink) effects.push(card => card.is('Creature') && diesAfterGlobalPump(card, card.toughness - Number(shrink[2])));
    if (!effects.length) return null;
    return sweepBoardImpact(game, player, card => effects.some(effect => effect(card)));
  }
  MTG.botBoardWipeImpact = boardWipeImpact;
  MTG.botWipePreventsCombatLoss = wipePreventsCombatLoss;

  function wipeSequencingPenalty(game, player, action, score, plans) {
    if (action.kind !== 'cast' || !action.card.is('Creature')) return 0;
    const exposed = plans.some(plan => plan.action.card !== action.card && plan.impact.removes(action.card));
    // Reassessed after every resolution: once the wipe is gone, the held body
    // regains its full score and can rebuild with the remaining mana.
    return exposed ? Math.max(score + 3, 12 + cardDefinitionValue(action.card.def)) : 0;
  }
  MTG.botWipeSequencingPenalty = wipeSequencingPenalty;

  const WIPE_PLANS = new WeakMap();
  function plannedBoardWipes(view, profile, q) {
    if (WIPE_PLANS.has(view)) return WIPE_PLANS.get(view);
    const plans = [];
    // Scoring the candidates below asks for this list again: it is not ready.
    plans.pending = true;
    WIPE_PLANS.set(view, plans);
    const { game, player } = PRIVATE_VIEWS.get(view);
    if (q?.type === 'main' && game.turnPlayer === player && !game.stack.length) {
      const hold = quickScoreAction(view, { kind: 'done' }, profile, q).total;
      for (const entry of q.casts || []) {
        const action = { kind: 'cast', card: entry.card, alt: entry.alt, from: entry.from };
        const impact = boardWipeImpact(game, player, action);
        if (!impact || impact.theirsLoss < 4 || impact.netBenefit < 3) continue;
        const score = quickScoreAction(view, action, profile, q).total;
        if (score > hold + 2) plans.push({ action, impact, score });
      }
    }
    plans.pending = false;
    return plans;
  }

  // ---- Attack before a sweep ----------------------------------------------
  // A sweep that takes the bot's own attackers with it is cast after combat:
  // what is about to be lost attacks first, for whatever damage it deals, and
  // the sweep follows in the second main phase. A sweep that spares the bot's
  // attackers (one-sided, or its hardest hitters survive it) is still cast
  // first, so that they attack into an empty table.
  const manaBody = card => !card.kw('vigilance') && !!(card.def.mana && (!card.def.mana.cost || card.def.mana.cost.tap));
  const combatHit = (game, card) => Math.max(0, game.dmgAmount ? game.dmgAmount(card, 'normal') : card.power || 0) * (card.kw('double strike') ? 2 : 1);
  function attackReadyNow(game, player, card) {
    if (card.tapped || (card.sick && !card.kw('haste')) || card.cur.cantAttack || !game.canAttackAtAll(card)) return false;
    return player.opponents(game).some(rival => !rival.lost && game.canAttackTarget(card, rival));
  }
  // The attackers a sweep would take, when attacking with them first is the
  // better order. A body that taps for mana is not sent: it pays for the sweep.
  function attackersLostToSweep(game, player, impact) {
    const ready = game.creatures(player).filter(card => attackReadyNow(game, player, card));
    const lost = ready.filter(card => impact.removes(card) && !manaBody(card) && combatHit(game, card) > 0);
    if (!lost.length) return [];
    const total = cards => cards.reduce((sum, card) => sum + combatHit(game, card), 0);
    return total(ready.filter(card => !impact.removes(card))) > total(lost) ? [] : lost;
  }
  MTG.botAttackersLostToSweep = attackersLostToSweep;

  const spendOf = cost => (cost.generic || 0) + (cost.pips || []).length;
  function sweepCost(game, player, action) {
    return game.spellCost(player, action.card, Object.assign({}, action.alt || {}, { from: action.from }));
  }

  // A cost that the table is reducing rises as creatures die in combat. How
  // much more could the sweep cost after `deaths` creatures have left (every
  // attacker and a blocker each, at worst)? "One less for each creature" only
  // rises once fewer creatures remain than its generic cost; any other
  // reduction is assumed to be lost in full.
  function sweepCostRise(game, player, action, deaths) {
    const reduced = Number(action.card.mv || 0) - spendOf(sweepCost(game, player, action));
    if (reduced <= 0) return 0;
    const oracle = textOf(action.card.def);
    if (/\bcosts \{1\} less to cast for each creature on the battlefield\b/.test(oracle)) {
      const generic = Number((/\{(\d+)\}/.exec(action.card.def.cost || '') || [])[1] || 0);
      const creatures = game.bf().filter(card => card.is('Creature')).length;
      return Math.min(reduced, Math.max(0, generic - (creatures - deaths)) - Math.max(0, generic - creatures));
    }
    return Math.min(reduced, deaths);
  }

  // Which creatures a sweep in hand takes, read more loosely than
  // boardWipeImpact: the order of the turn only needs to know which of the
  // bot's own attackers leave. Returns a test for one creature, or null when
  // the text is one-sided, targeted, modal, depends on X, or spares what is
  // tapped (an attacker is tapped by then) — then nothing is assumed.
  const SWEEP_COLORS = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
  function sweepReach(game, player, action) {
    const exact = boardWipeImpact(game, player, action);
    if (exact) return exact.removes;
    const source = action.card;
    if (!source || !(source.is('Instant') || source.is('Sorcery')) || source.def.modes) return null;
    const oracle = textOf(source.def).split(/\n(?:cycling\b|when you cycle\b|flashback\b|overload\b)/)[0];
    const bounce = /\breturn all creatures to their owners' hands\./.test(oracle);
    if (!bounce && !inferCardSemantics(source.def).roles.includes('board-wipe')) return null;
    if (/\byou (?:don't|do not) control\b|\bopponents? controls?\b|\btarget (?:player|opponent)\b|\b(?:un)?tapped creatures?\b|\bchosen\b/.test(oracle)) return null;
    const stays = card => card.kw('indestructible') || card.counters?.shield > 0;
    const all = /\b(destroy|exile) all (other |nontoken |nonartifact |non(?:white|blue|black|red|green) )?creatures(?: with (power|toughness|mana value) (\d+) or (less|greater))?(?=[.,]| and )/.exec(oracle);
    if (all) {
      const [, kind, qualifier = '', stat, amount, side] = all;
      const word = qualifier.trim();
      return card => {
        if (!card.is('Creature') || card === source) return false;
        if (word === 'nontoken' && card.isToken) return false;
        if (word === 'nonartifact' && card.is('Artifact')) return false;
        if (word.startsWith('non') && SWEEP_COLORS[word.slice(3)] && (card.colors || []).includes(SWEEP_COLORS[word.slice(3)])) return false;
        if (stat) {
          const value = stat === 'power' ? card.power : stat === 'toughness' ? card.toughness : Number(card.mv || 0);
          if (side === 'less' ? value > Number(amount) : value < Number(amount)) return false;
        }
        return kind === 'exile' || !stays(card);
      };
    }
    if (bounce) return card => card.is('Creature');
    const damage = /\bdeals (\d+) damage to each (?:other )?creature(?: and each (?:player|planeswalker|opponent))*\./.exec(oracle);
    if (damage) {
      return card => card.is('Creature') && !damageProtectionSaves(card) && !game.isProtectedFrom(card, source) &&
        card.toughness - (card.damage || 0) <= Number(damage[1]);
    }
    return null;
  }
  MTG.botSweepReach = sweepReach;

  // The sweep this main phase holds until after combat, if any.
  const ATTACK_FIRST_PLANS = new WeakMap();
  function attackFirstPlan(view, profile, q) {
    if (ATTACK_FIRST_PLANS.has(view)) return ATTACK_FIRST_PLANS.get(view);
    const { game, player } = PRIVATE_VIEWS.get(view);
    if (q?.type !== 'main' || game.phase !== 'main1' || game.turnPlayer !== player || game.stack.length) {
      ATTACK_FIRST_PLANS.set(view, null);
      return null;
    }
    // While this is worked out, the scores it asks for are the plain ones.
    ATTACK_FIRST_PLANS.set(view, null);
    const plans = plannedBoardWipes(view, profile, q);
    if (plans.pending) { ATTACK_FIRST_PLANS.delete(view); return null; }
    // Every sweep in hand that would take the attackers waits, not only the
    // best one: with two of them the bot cast the other in its place.
    let best = null, hold = null;
    const held = new Set();
    for (const entry of q.casts || []) {
      const action = { kind: 'cast', card: entry.card, alt: entry.alt, from: entry.from };
      const removes = sweepReach(game, player, action);
      if (!removes) continue;
      // The sweep has to be one the bot would cast this turn anyway: planned,
      // or simply scored above ending the phase.
      const planned = plans.find(plan => plan.action.card === entry.card);
      let score = planned ? planned.score : null;
      if (!planned) {
        if (hold === null) hold = quickScoreAction(view, { kind: 'done' }, profile, q).total;
        score = quickScoreAction(view, action, profile, q).total;
        if (score <= hold + 2) continue;
      }
      const lost = attackersLostToSweep(game, player, { removes });
      if (!lost.length) continue;
      if (availableManaEstimate(game, player) - spendOf(sweepCost(game, player, action)) < sweepCostRise(game, player, action, lost.length * 2)) continue;
      held.add(entry.card);
      if (!best || score > best.score) best = { action, impact: { removes }, score, lost, held };
    }
    ATTACK_FIRST_PLANS.set(view, best);
    return best;
  }
  MTG.botAttackFirstPlan = attackFirstPlan;
  // Would this action leave less mana than the held sweep costs?
  function eatsSweepMana(game, player, action, sweep) {
    let spend = 0;
    try {
      spend = action.kind === 'cast' ? spendOf(sweepCost(game, player, action))
        : action.kind === 'activate' ? abilityManaSpend(game, player, action.entry) : 0;
    } catch { spend = 0; }
    if (spend <= 0) return false;
    return availableManaEstimate(game, player) - spend < spendOf(sweepCost(game, player, sweep));
  }
  // Chosen in the first main phase of a live game; read at the declaration of
  // attackers and in combat's priority windows of the same turn. Kept beside
  // the game, never in it: a simulation's copy has none, and a save drops it.
  const SWEEPS_AFTER_COMBAT = new WeakMap();
  function sweepAfterCombat(game, player) {
    const held = SWEEPS_AFTER_COMBAT.get(game);
    if (!held || held.turn !== game.turnNo || held.player !== player.idx || game.turnPlayer !== player) return null;
    const action = held.action;
    if (action.card.zone !== held.zone || action.card.owner !== player && action.card.ctrl !== player) return null;
    let removes = null, payable = false;
    try {
      removes = sweepReach(game, player, action);
      payable = !!removes && game.canPayMana(player, sweepCost(game, player, action), { card: action.card, castOpts: action.alt || {} });
    } catch { payable = false; }
    return payable ? { action, impact: { removes } } : null;
  }
  MTG.botSweepAfterCombat = sweepAfterCombat;

  function diesAfterGlobalPump(card, toughness) {
    if (toughness <= 0) return true;
    const lethalMarked = Number(card.damage || 0) >= toughness ||
      (card.deathtouched && Number(card.damage || 0) > 0);
    return lethalMarked && !damageProtectionSaves(card);
  }

  function globalPumpNetEffect(game, player, operation) {
    const power = Number(operation.power || 0);
    const toughness = Number(operation.toughness || 0);
    let board = 0, combat = 0;
    for (const creature of game.bf().filter(card => card.is('Creature'))) {
      const side = creature.ctrl === player ? 1 : -1;
      const currentToughness = Number(creature.toughness || 0);
      const beforeDies = diesAfterGlobalPump(creature, currentToughness);
      const afterDies = diesAfterGlobalPump(creature, currentToughness + toughness);
      const deathValue = 6 + permanentGameValue(game, creature, player);

      // A toughness reduction can kill through indestructible at zero, while
      // marked damage uses the normal destroy protections. Score the exact
      // controller-relative board swing instead of treating every global
      // negative modifier as a one-sided wipe.
      if (beforeDies !== afterDies) {
        const beforeValue = beforeDies ? 0 : deathValue;
        const afterValue = afterDies ? 0 : deathValue;
        board += side * (afterValue - beforeValue);
      } else if (!afterDies) {
        board += side * (power * 0.45 + toughness * 0.3);
      }
      if (afterDies || !game.combat) continue;

      // In a live combat the same symmetric modifier can help the wrong side:
      // power matters most for attackers, while both stats matter to blockers.
      if (creature.attacking) combat += side * (power * 1.35 + toughness * 0.55);
      if (creature.blocking !== null && creature.blocking !== undefined && creature.blocking !== false) {
        combat += side * (power * 0.9 + toughness * 0.85);
      }
    }
    return { board, combat, total: board + combat };
  }

  function survivesDestroy(card, text) {
    return card instanceof U.CardInst && card.zone === 'battlefield' &&
      !threatRemoves(card, {kind: 'destroy', noRegen: /can(?:not|'t) be regenerated/i.test(text || '')});
  }

  // Price a real removal spell against the current board. Keep optional
  // targets legal, but prefer fresh threats over a second answer to the
  // same permanent. A combat bonus requires the spell to actually remove it.
  function removalValue(game, player, target, src, value, so) {
    if (target.ctrl === player || target.zone !== 'battlefield' || !src?.def) return value;
    if (pendingCreatureRemoval(game, target, false, so)) return Math.min(0, value);
    if (game.phase !== 'combat' || target.attacking !== player || !game.combat?.attackers?.includes(target)) return value;
    const object = {kind: 'spell', card: src, ctrl: player, targets: [target]};
    if (!stackThreatsTo(game, target, object).some(threat => threatRemoves(target, threat))) return value;
    if (game.step === 'attackers' && !game.creatures(player).some(blocker => game.canBlock(blocker, target)) &&
        !game.untilEffects.some(effect => effect.kind === 'preventAllCombat') &&
        (!game.canLoseGame || game.canLoseGame(player)) && forecastCombat(game, player, [target], []).lethal) return value + 150;
    return value + Math.max(0, reactionCombatGain(game, player, new Map(), [target]));
  }

  // ---- What a target choice does -----------------------------------------
  // A destroy does nothing to an indestructible permanent, and damage does
  // not kill an indestructible creature. Compiled Oracle cards name a destroy
  // in their hint (removalKind). Hand-written scripts name it in a prompt or
  // a label, or not at all, so the bot spent Beast Within, Assassin's Trophy
  // and Feed the Swarm on a creature wearing Darksteel Plate, turn after
  // turn. The printed text settles it: every "target …" instruction, whether
  // its object is destroyed or dealt damage, what it may be and whose.
  const PERMANENT_TYPE_WORDS = ['creature', 'artifact', 'enchantment', 'land', 'planeswalker', 'battle'];
  const PERMANENT_SUBTYPE_WORDS = ['equipment', 'aura', 'vehicle', 'saga'];
  const TARGET_NOUNS = [...PERMANENT_TYPE_WORDS, ...PERMANENT_SUBTYPE_WORDS, 'permanent', 'token', 'player', 'opponent', 'spell', 'card', 'ability']
    // "nonland permanent" names a permanent, "noncreature" no creature.
    .map(word => [word, new RegExp(`(?:^|[^a-z-])${word}s?\\b`)]);
  const TARGET_VERB = /\b(destroy|exile|return|sacrifice|untap|tap|put|deal|gain control|counter|attach|copy|fight|regenerate|goad|detain|prevent|choose|shuffle|mill|discard|draw|create|reveal|look|remove|double|transform|flip|phase|exchange|switch)s?\b/gi;
  const OTHER_REMOVAL_WORDS = /\bexile|\breturn|\bbounce|[-−]\d+\/[-−]\d+|\bgain control\b|\bsteal\b|\bshuffle\b|\btuck\b|\bcounter\b/i;
  const CHAPTER_NUMERALS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
  const DEFAULT_TARGET_PROMPT = /^(?:izaberi metu|choose targets?)$/i;
  const instructionCache = new Map();

  function targetInstructions(text) {
    const source = String(text || '');
    const cached = instructionCache.get(source);
    if (cached) return cached;
    const out = [];
    for (const line of source.replace(/\([^()]*\)/g, ' ').split('\n')) {
      // "{T}, Sacrifice a creature: …" and "−3: …" are activated; a colon
      // inside a quoted, granted ability is not this permanent's cost.
      const activated = /^[^"“]*?[^\s"“]:(?:\s|$)/.test(line);
      const chapters = (/^\s*((?:[IVX]+)(?:\s*,\s*[IVX]+)*)\s*—/.exec(line)?.[1] || '').split(/\s*,\s*/).filter(Boolean);
      const sentences = line.split(/[.•]+/).map(part => part.trim()).filter(Boolean);
      sentences.forEach((sentence, index) => {
        const verbs = [...sentence.matchAll(TARGET_VERB)].map(match => ({ at: match.index, verb: match[1].toLowerCase() }));
        const destroyedNext = /^(?:then,? )?destroy (?:it|them|that|those)\b/i.test(sentences[index + 1] || '');
        for (const match of sentence.matchAll(/\btarget\b/gi)) {
          const before = sentence.slice(0, match.index);
          // "a new target", "the target of", "for each target beyond the
          // first", "its targets" choose nothing.
          if (/\b(?:new|the|its|their|that|those|same|legal|each|every|per|first|additional|change (?:the|its)) $/i.test(before) ||
            /^target(?:s|ed|ing)\b/i.test(sentence.slice(match.index))) continue;
          const rest = sentence.slice(match.index + match[0].length);
          const phrase = rest.split(/\btarget\b|,? (?:and(?!\/)|then|unless|if|gets?|gains?|deals?|loses?|can't|has|have|is|are|becomes?|to|from|until)\b/i)[0].toLowerCase();
          const named = TARGET_NOUNS.filter(([, pattern]) => pattern.test(phrase)).map(([word]) => word);
          const own = /\byou (?:don't|do not) control\b|\ban opponent controls\b|\btarget opponent controls\b|\bopponents control\b/.test(phrase) ? false
            : /\byou (?:control|own)\b/.test(phrase) ? true : null;
          // The verb that governs this object is the one before it; "target
          // creature … destroy it" and "Destroy it" as the next sentence count.
          const previous = verbs.filter(verb => verb.at < match.index).pop();
          const later = verbs.find(verb => verb.at > match.index);
          const governing = previous?.verb || later?.verb || '';
          const destroys = governing === 'destroy' || !previous && /\bdestroy (?:it|them|that|those)\b/i.test(rest) || !governing && destroyedNext;
          const kind = destroys ? 'destroy' : previous?.verb === 'deal' && /\bdamage\b/i.test(before) ? 'damage' : 'other';
          out.push({ kind, named, own, activated, chapters });
        }
      });
    }
    if (instructionCache.size > 4000) instructionCache.clear();
    instructionCache.set(source, out);
    return out;
  }

  // May this instruction be the one that offers these candidates?
  function instructionOffers(instruction, candidates, player) {
    const { named, own } = instruction;
    if (named.some(word => word === 'card' || word === 'spell' || word === 'ability')) return false;
    const kinds = named.filter(word => PERMANENT_TYPE_WORDS.includes(word) || PERMANENT_SUBTYPE_WORDS.includes(word));
    const anyPermanent = named.includes('permanent') || named.includes('token');
    if (named.length && !kinds.length && !anyPermanent) return false;
    if (own === true && !candidates.some(card => card.ctrl === player)) return false;
    if (own === false && candidates.every(card => card.ctrl === player)) return false;
    if (!kinds.length || anyPermanent) return true;
    return candidates.every(card => kinds.some(word => PERMANENT_TYPE_WORDS.includes(word)
      ? card.is(word.charAt(0).toUpperCase() + word.slice(1))
      : card.hasSub(word.charAt(0).toUpperCase() + word.slice(1))));
  }

  // 'destroy' when this choice is for a destroy, 'damage' when it is for
  // damage, 'other' when it is for another effect, '' when the cards do not
  // say.
  function choiceRemovalKind(game, player, q) {
    const hint = q.aiHint || q.spec?.aiHint || null;
    if (hint?.removalKind) return hint.removalKind === 'destroy' ? 'destroy' : 'other';
    if (/^destroy/i.test(String(hint?.goal || ''))) return 'destroy';
    let candidates = q.candidates;
    if (!candidates && q.spec && q.src) {
      try { candidates = game.legalTargets(q.spec, q.src, player); } catch (error) { candidates = []; }
    }
    candidates = (candidates || []).filter(card => card instanceof U.CardInst && card.zone === 'battlefield');
    if (!candidates.length) return '';
    const step = Number(q.targetStep || 0), steps = Number(q.targetSteps || 0);
    const decide = instructions => {
      if (!instructions.length) return '';
      // One instruction for each target step: this step is that instruction.
      if (steps && instructions.length === steps && step >= 1 && step <= steps) return instructions[step - 1].kind;
      const offered = instructions.filter(instruction => instructionOffers(instruction, candidates, player));
      if (!offered.length) return '';
      return offered.every(instruction => instruction.kind === offered[0].kind) ? offered[0].kind : '';
    };
    // What the script itself calls this choice: a rules sentence, or a few
    // words such as "Sacrifice: destroy art/ench".
    const label = q.so?.ctx?.ability?.label || q.ability?.label || q.so?.ability?.label || '';
    for (const text of [label, q.effectText].map(value => String(value || '').trim()).filter(Boolean)) {
      // A label cut short for display may have lost an instruction; the
      // printed text below has all of them.
      if (/(?:…|\.\.\.)$/.test(text)) continue;
      if (/\btarget\b/i.test(text)) {
        const kind = decide(targetInstructions(text));
        if (kind) return kind;
        continue;
      }
      const effect = text.includes(':') ? text.slice(text.indexOf(':') + 1) : text;
      const said = [/\bdestroy/i.test(effect) && 'destroy', /\bdamage\b/i.test(effect) && 'damage', OTHER_REMOVAL_WORDS.test(effect) && 'other'].filter(Boolean);
      if (said.length === 1) return said[0];
    }
    const prompt = String(q.prompt || q.spec?.prompt || '');
    if (!DEFAULT_TARGET_PROMPT.test(prompt) && /\bdestroy/i.test(prompt) && !OTHER_REMOVAL_WORDS.test(prompt) && !/\bdamage\b/i.test(prompt)) return 'destroy';
    // The printed text of the source: its chapter, its activated abilities or
    // its other abilities, as the choice comes from one of them.
    let instructions = targetInstructions(q.src?.def?.oracle || q.so?.card?.def?.oracle || '');
    const chapter = CHAPTER_NUMERALS[Number(/(?:poglavlje|chapter)\s*(\d+)/i.exec(String(q.effectText || ''))?.[1] || 0)] || '';
    const activated = q.ability ? true : q.so?.kind === 'spell' ? null : q.effectText ? false : null;
    if (chapter && instructions.some(instruction => instruction.chapters.includes(chapter))) {
      instructions = instructions.filter(instruction => instruction.chapters.includes(chapter));
    } else if (activated !== null && instructions.some(instruction => instruction.activated === activated)) {
      instructions = instructions.filter(instruction => instruction.activated === activated);
    }
    return decide(instructions);
  }

  const choiceKindCache = new WeakMap();
  function choiceKind(game, player, q) {
    if (!q) return '';
    let kind = choiceKindCache.get(q);
    if (kind === undefined) {
      try { kind = choiceRemovalKind(game, player, q); } catch (error) { kind = ''; }
      choiceKindCache.set(q, kind);
    }
    return kind;
  }
  const choiceDestroys = (game, player, q) => choiceKind(game, player, q) === 'destroy';
  MTG.targetChoiceRemovalKind = choiceRemovalKind;
  MTG.targetChoiceDestroys = choiceDestroys;

  // ---- Ward -------------------------------------------------------------
  // Ward nije obična cijena mete: ako ostane neplaćen, spell ili sposobnost
  // biva counterovana. Bot je zbog toga bacao removal za jednu-dvije mane na
  // metu sa Ward {4} i sam sebi ubijao potez.
  function wardOf(target) {
    return target instanceof U.CardInst && target.cur ? target.cur.wardCost : null;
  }

  function wardManaAmount(ward) {
    if (!ward || !ward.mana) return 0;
    const cost = U.parseCost(ward.mana);
    return Math.max(0, cost.generic || 0) + (cost.pips || []).length;
  }

  // Koliko mane ovaj prozor tek treba potrošiti. Mete se biraju PRIJE plaćanja,
  // pa mana koja se vidi na stolu još uvijek uključuje cijenu samog spella.
  function reservedManaFor(game, player, q) {
    const source = q && q.src;
    if (!source || !q.so || q.so.kind !== 'spell') return 0;
    try {
      const cost = game.spellCost(player, source, { from: source.zone });
      return Math.max(0, cost.generic || 0) + (cost.pips || []).length;
    } catch (error) {
      return U.mv(source.def && source.def.cost || '');
    }
  }

  function canPayWard(game, player, ward, reserved) {
    if (!ward) return true;
    if (ward.sacLegendary) {
      return game.bf().some(card => card.ctrl === player && (card.cur.super || []).includes('Legendary') &&
        (card.is('Artifact') || card.is('Creature')));
    }
    if (ward.blight) return game.creatures(player).length > 0;
    if (ward.life) return player.life > Number(ward.life) + 3;
    if (ward.discard) return player.hand.length > 0;
    const need = wardManaAmount(ward);
    if (!need) return true;
    return availableManaEstimate(game, player) - (reserved || 0) >= need;
  }

  // Cijena plaćenog warda u istim jedinicama kao ostatak evaluacije mete.
  function wardPrice(game, player, ward) {
    if (!ward) return 0;
    if (ward.sacLegendary) return 12;
    if (ward.blight) {
      const values = game.creatures(player).map(card => blightRecipientValue(game, player, card, Number(ward.blight)));
      return values.length ? -Math.max(...values) : Number.POSITIVE_INFINITY;
    }
    if (ward.life) return Number(ward.life || 0) * (player.life <= 15 ? 1.6 : 0.6);
    if (ward.discard) return 3.5;
    return wardManaAmount(ward) * 1.4;
  }

  function wardTargetAdjustment(game, player, target, q) {
    const wards = target instanceof U.CardInst && target.cur
      ? [wardOf(target), ...(target.cur.extraWards || [])].filter(Boolean) : [];
    if (!wards.length || target.ctrl === player) return 0;
    if (q && q.so && q.so.kind === 'spell' && (q.so.card || q.src) && MTG.isUncounterable &&
      MTG.isUncounterable(game, Object.assign({ card: q.src, ctrl: player }, q.so))) return 0;
    let reserved = reservedManaFor(game, player, q), price = 0;
    for (const ward of wards) {
      if (!canPayWard(game, player, ward, reserved)) return -1000;
      reserved += wardManaAmount(ward);
      price += wardPrice(game, player, ward);
    }
    return -price;
  }
  MTG.botWardTargetAdjustment = wardTargetAdjustment;

  function blightWardBenefit(game, player, q) {
    const target = q.aiHint.target;
    const original = q.aiHint.stackObject || game.stack.find(object => object.ctrl === player &&
      (object.targets || []).flat().includes(target));
    // Older/direct controller prompts do not carry an original effect. Keep
    // their conservative baseline, never infer removal just from an expensive
    // warded permanent. Real ward prompts carry the public stack object.
    if (!original) return 6;
    if (original.countered) return 0;
    const source = original.card || original.srcCard || original.ctx && original.ctx.src;
    let specs = original.targetSpecs || original.ctx && original.ctx.boundTargetSpecs;
    if (!specs && original.kind === 'spell' && source) {
      specs = game.spellTargetSpecs(source, original.castOpts || {}, player);
    }
    if (!specs || !source) return 0;
    // Ward counters the whole object, not merely its warded target. The
    // original Ool may have left while Decimate's other targets still matter.
    // Reuse resolution's legality check, including captured zone versions, so
    // a blinked permanent is not mistaken for its original targeted object.
    const checked = game.revalidateTargets(original.targets || original.ctx && original.ctx.targets || [],
      specs, source, player, original.targetIdentities || original.ctx && original.ctx.targetIdentities);
    let benefit = 0;
    for (const [index, picks] of checked.targets.entries()) {
      const spec = specs[index];
      if (!spec || !spec.aiHint) continue;
      for (const remaining of (Array.isArray(picks) ? picks : [picks]).filter(Boolean)) {
        benefit += baseTargetValue(game, player, remaining, {
          src: source, so: original, aiHint: spec.aiHint,
        });
      }
    }
    return Math.max(0, benefit);
  }

  function targetValue(game, player, target, q) {
    if (q.aiHint?.goal === 'blink-delayed') {
      const blink = delayedBlinkValue(game, player, target);
      if (blink !== null) return blink;
      const aiHint = {...q.aiHint};
      delete aiHint.goal;
      return targetValue(game, player, target, {...q, aiHint});
    }
    const reaction = reactionTargetValue(game, player, target, q);
    if(q.aiHint?.goal==='frc-polymorph')return target instanceof U.CardInst&&target.ctrl===player
      ?20-permanentGameValue(game,target,player)+(target.isToken?6:0):-1000;
    // Venser copying an opposing Venser makes copies whose own triggers copy
    // it again: an endless chain that froze the table. Any other permanent
    // comes first; the same name stays only for a forced, single-target case.
    if(q.aiHint?.goal==='frc-copy-opposing')return target instanceof U.CardInst&&target.ctrl!==player
      ?(q.src&&target.name===q.src.name?-1000:permanentGameValue(game,target,player)):-1000;
    if(q.aiHint?.goal==='donate-player-v9')return target instanceof U.Player?(target===player?-20:10):-1000;
    if(q.aiHint?.goal==='donate-card-v9')return target instanceof U.CardInst?(target.ctrl===player?20:0)-permanentGameValue(game,target,player):-1000;
    if(q.aiHint?.goal==='exchange-control-v9')return target instanceof U.CardInst?permanentGameValue(game,target,player):-1000;
    if(q.aiHint?.oracleNameGroup){
      const aiHint={...q.aiHint};delete aiHint.oracleNameGroup;
      const value=MTG.OracleV8NameGroups.targetValue(game,player,target,q,card=>baseTargetValue(game,player,card,{...q,aiHint}));
      return value>0?value+wardTargetAdjustment(game,player,target,{...q,aiHint}):value;
    }
    let base = reaction ?? baseTargetValue(game, player, target, q);
    if (base > 0 && target instanceof U.CardInst && !q.ability &&
        /^(?:removal|damage|destroy|exile|bounce)$/.test(q.aiHint?.goal || '')) {
      base = removalValue(game, player, target, q.src, base, q.so);
    }
    // Nema smisla plaćati ward za metu koju ionako ne želimo pogoditi.
    if (base <= 0) return base;
    const value = base + wardTargetAdjustment(game, player, target, q);
    // Reusing an already covered enemy wastes the copy, but remains better
    // than destroying our own creature when no useful fresh target exists.
    return target instanceof U.CardInst && q.aiHint?.copyTargetPolicy === 'spread' &&
      (q.aiHint.copyUsedTargetIids || []).includes(target.iid) ? Math.min(0, value) : value;
  }

  MTG.shouldRetargetSpellCopy = function (game, player, query) {
    const hint = query.aiHint || {}, original = hint.so;
    const source = original && (original.card || original.srcCard);
    const targets = original && (original.targets || original.ctx?.targets) || [];
    const specs = original && (original.targetSpecs || original.card &&
      game.spellTargetSpecs(original.card, original.castOpts || {}, player));
    if (!source || !specs) return false;
    if (!game.targetsStillOk(targets, specs, source, player,
      original.targetIdentities || original.ctx?.targetIdentities || null)) return true;
    // Damage copies must keep adding to the original hit until enough damage
    // is assigned; a nonlethal single hit is not the value of the whole stack.
    if (hint.copyTargetPolicy === 'focus' && original.ctrl === player) return false;
    return specs.some((spec, index) => {
      const current = [targets[index]].flat().filter(Boolean);
      if (!current.length) return false;
      const aiHint = hint.copyTargetHints?.[index] || Object.assign({}, spec.aiHint || {},
        hint.copyTargetPolicy === 'spread' ? { copyTargetPolicy: 'spread', copyUsedTargetIids: hint.copyUsedTargetIids } : {});
      const q = { src: source, so: { ...original, ctrl: player, isCopy: true }, spec, aiHint };
      const lowestCurrent = Math.min(...current.map(target => targetValue(game, player, target, q)));
      return game.legalTargets(spec, source, player).some(target =>
        !current.includes(target) && targetValue(game, player, target, q) > Math.max(0, lowestCurrent) + 0.01);
    });
  };

  function oracleBasePTTargetValue(game, player, target, q) {
    if (!(target instanceof U.CardInst) || typeof q.aiHint?.basePT !== 'function') return -1000;
    const change = q.aiHint.basePT(game, target, player, q.src);
    if (!change || !target.is('Creature') && !change.becomesCreature) return -1000;
    const creature = target.is('Creature'), hostile = target.ctrl !== player;
    const oldPower = Number(target.power) || 0, oldToughness = Number(target.toughness) || 0;
    const power = change.power === undefined ? oldPower : Number(change.power) + oldPower - (Number(target.cur?.basePower) || 0);
    const toughness = change.toughness === undefined ? oldToughness : Number(change.toughness) + oldToughness - (Number(target.cur?.baseToughness) || 0);
    if (!Number.isFinite(power) || !Number.isFinite(toughness)) return -1000;
    const value = permanentGameValue(game, target, player);
    if (diesAfterGlobalPump(target, toughness)) return hostile ? 20 + value * 1.5 : -1000;
    const keywords = (change.keywords || []).filter(keyword => !target.kw(keyword));
    const keywordValue = keywords.reduce((sum, keyword) => sum + ({ flying: 3, trample: 2, haste: target.sick ? 3 : 0,
      vigilance: 2, lifelink: player.life < 15 ? 4 : 2, deathtouch: 3, 'double strike': 5 }[keyword] || 1), 0);
    let improvement = (power - (creature ? oldPower : 0)) * 1.3 +
      (toughness - (creature ? oldToughness : 0)) * 0.6 + keywordValue;
    if (!creature && change.temporary && target.tapped) improvement *= 0.15;
    return hostile ? -improvement : improvement;
  }
  MTG.oracleBasePTTargetValue = oracleBasePTTargetValue;

  function baseTargetValue(game, player, target, q) {
    if(target instanceof U.CardInst&&q.aiHint?.oracleTargetTapped!==undefined&&target.tapped!==q.aiHint.oracleTargetTapped)return -1000;
    if (q && q.aiHint && q.aiHint.avoidCostSource && target === q.src) return -1000;
    const hint = q.aiHint && q.aiHint.goal || '';
    if (q.aiHint?.deathReturn && target instanceof U.CardInst) return MTG.deathReturnTargetValue(game, player, target);
    if (target instanceof U.Player) {
      if(hint==='exchange-life-v18'){
        if(target===player)return 0;
        const delta=target.life-player.life;
        if(q.aiHint.maximumDifference!==undefined&&Math.abs(delta)>q.aiHint.maximumDifference)return 0;
        return delta+(q.aiHint.drawLost?Math.max(0,-delta)*2:0);
      }
      if (hint === 'proliferate') {const poison=target.poison||0,benefit=(target.counters?.energy||0)+(target.counters?.experience||0);return target===player?(poison?(-12-poison*3):(benefit?8:-100)):(poison?8+poison*2:0)-(benefit?8:0);}
      if (hint === 'drawSelf') return target === player ? 100 : -100;
      if (hint === 'discard') {
        if (target === player) return -1000;
        const amount = Math.max(1, Number(q.aiHint && q.aiHint.amount || 1));
        const effective = Math.min(amount, target.hand.length);
        return effective ? 8 * effective + playerThreatForGame(game, player, target) * 0.2 : -1000;
      }
      if (hint === 'marduTokenCount') return game.creatures(target).length * 12 - target.idx * 0.001;
      if (hint === 'lifeSwap') {
        // Tree of Perdition: razmjena život ↔ žilavost. Ima smisla SAMO kad
        // protivnik gubi život (life > toughness) — inače ga liječimo.
        const swapToughness = q.src && Number(q.src.toughness) || 13;
        const delta = target.life - swapToughness;
        return delta <= 0 ? -100 : delta * 2.2;
      }
      const threat = playerThreatForGame(game, player, target);
      // An unhinted "target player draws / gains life / searches" is the bot's
      // own benefit, not a gift to its opponent (Kenrith, Blue Sun's Zenith).
      if (!hint && unhintedPlayerBenefit(q)) return target === player ? 24 : -(threat * 0.45) - 1;
      if (hint === 'damage') {
        if (target === player) return -100;
        const rawAmount = q.aiHint && q.aiHint.amount;
        const amount = rawAmount === 'X' ? Number(q.aiHint && q.aiHint.x || 0) : Number(rawAmount || 0);
        if (amount > 0) {
          const lethal = amount >= target.life && (!game.canLoseGame || game.canLoseGame(target));
          // Actual elimination dominates generic threat ranking. Among lethal
          // choices, retain a small preference for the more dangerous player
          // and avoid wasting excess damage when both kills are equivalent.
          if (lethal) return 220 + threat * 0.2 - Math.max(0, amount - target.life) * 0.5;
          return threat * 0.45 + Math.min(amount, target.life) * 0.8;
        }
      }
      const lethal = target.life <= 7 ? 12 : 0;
      const friendly = target === player ? (/gain|protect|draw/i.test(hint) ? 20 : -30) : 0;
      // A printed "target player" benefit (draw, counters, life) is kept by the
      // bot; only an explicit gift goal hands it to somebody else.
      if (/gift|benefit/i.test(hint) || hint === 'self') return target === player ? 24 : -(threat * 0.45);
      return threat * 0.45 + lethal + friendly;
    }
    if (target instanceof U.CardInst) {
      if (q.aiHint?.kind === 'scionsGraveTarget') {
        return MTG.scionsGraveCastOptions(game, player, target, q.aiHint.free).length
          ? 20 + cardDefinitionValue(target.def) : -1000;
      }
      if (hint === 'counterTransferDonor'||hint === 'counterTransferRecipient')return MTG.OracleV8CounterTransfers.targetValue(player,target,q);
      if (hint === 'oracleBasePT') return oracleBasePTTargetValue(game, player, target, q);
      const value = permanentGameValue(game, target, player);
      const hostile = target.ctrl !== player;
      if (hint === 'buff' && target.is('Land')) {
        const landTypes = (q.src?.def.oracleImplementation || [])
          .filter(operation => operation.kind === 'v8-land-types' && operation.attached === true);
        if (landTypes.length && landTypes.every(operation => operation.retain === true)) {
          const gained = new Set(landTypes.flatMap(operation => operation.types)
            .filter(type => !target.hasSub(type))).size;
          return (hostile ? -1 : 1) * (1 + gained);
        }
      }
      if (q.aiHint && q.aiHint.temporaryCopy) return temporaryCopyValue(game, player, target, q.aiHint);
      if (q.aiHint && q.aiHint.kind === 'equipTarget') {
        if (hostile) return -1000;
        const equipment = q.aiHint.card;
        if (equipment?.name === 'Skullclamp') return skullclampEquipValue(game, player, equipment, target);
        const grants = equipment && equipment.def && equipment.def.oracleImplementation || [];
        const attachment = grants.filter(operation => operation.kind === 'attachment-grant');
        const power = attachment.reduce((sum, operation) => sum + Number(operation.power || 0), 0);
        const toughness = attachment.reduce((sum, operation) => sum + Number(operation.toughness || 0), 0);
        if (Number(target.toughness || 0) - Number(target.damage || 0) + toughness <= 0) return -1000;
        return value + Math.max(0, power) * 1.2 + toughness * 0.8 +
          attachment.reduce((sum, operation) => sum + (operation.keywords || []).length * 1.5, 0);
      }
      if (hint === 'forceAttack') {
        const victim = q.aiHint && q.aiHint.victim;
        if (!victim || target.ctrl === victim) return -100;
        if (target.ctrl === player) return Math.max(0, target.power) * 0.45 + value * 0.08;
        return value + Math.max(0, target.power) * 1.8;
      }
      if (hint === 'blight') return hostile ? -100 : blightRecipientValue(game, player, target, q.aiHint && q.aiHint.n || 1);
      if (hint === 'counterRemoval') {
        return Object.entries(target.counters || {}).reduce((sum, [kind, amount]) =>
          sum + counterRemovalValue(target, player, kind, Math.min(3, amount)), 0) * 5;
      }
      if (hint === 'proliferate') {
        const beneficial = new Set(['+1/+1', 'loyalty', 'charge', 'indestructible', 'shield', 'lore', 'quest', 'acorn', 'soul', 'hour', 'level', 'oil']);
        const harmful = new Set(['-1/-1', '-0/-1', 'stun', 'finality', 'doom', 'bounty']);
        const kinds = Object.keys(target.counters).filter(kind => (target.counters[kind] || 0) > 0);
        const good = kinds.some(kind => beneficial.has(kind));
        const bad = kinds.some(kind => harmful.has(kind));
        if (!hostile) return good && !bad ? 8 + value : -20;
        return bad && !good ? 8 + value : -20;
      }
      if (hint === 'chargeCounter') {
        if (hostile || !target.is('Artifact')) return -100;
        if (target.name === 'Darksteel Reactor') return 120 + (target.counters.charge || 0) * 2;
        if (target.def.stationCreatureAt) return (target.counters.charge || 0) < target.def.stationCreatureAt
          ? 90 - (target.def.stationCreatureAt - (target.counters.charge || 0)) : 10 + value;
        return 12 + (target.counters.charge || 0);
      }
      if (hint === 'depthshaker') {
        if (hostile || game.phase !== 'main1') return -100;
        if (['Darksteel Reactor', 'Lux Artillery', 'Moxite Refinery'].includes(target.name)) return -50;
        return 5 - value * 0.16 - Object.values(target.counters).reduce((sum, n) => sum + Math.max(0, n), 0);
      }
      if (hint === 'mixedPump') {
        const powerDelta = Number(q.aiHint && q.aiHint.power || 0);
        const toughnessDelta = Number(q.aiHint && q.aiHint.toughness || 0);
        const remainingToughness = Number(target.toughness || 0) - Number(target.damage || 0);
        const lethal = remainingToughness + toughnessDelta <= 0;
        if (hostile) {
          // +N/-N tricks are removal only when the toughness reduction actually
          // kills the opposing creature. Otherwise they temporarily make that
          // threat hit harder and should not be treated as ordinary removal.
          return lethal ? 18 + value * 1.5 : -8 - value - Math.max(0, powerDelta) * 1.5;
        }
        if (lethal) return -100;
        const inCombat = !!target.attacking || !!target.blocking;
        return 5 + Math.max(0, powerDelta) * 1.8 + (inCombat ? 8 : 0) + value * 0.08;
      }
      if (hint === 'debuff') {
        if (!hostile) return -100;
        const inCombat = !!target.attacking || !!target.blocking;
        return value + Math.max(0, Number(target.power) || 0) * 1.4 + (inCombat ? 12 : 0);
      }
      if (hint === 'damage') {
        const rawAmount = q.aiHint && q.aiHint.amount;
        const damage = rawAmount === 'X' ? Number(q.aiHint && q.aiHint.x || 0) : Number(rawAmount || 0);
        if (damage > 0) {
          if (!hostile) return -1000-value * 1.8;
          const remaining = target.is('Planeswalker')
            ? Math.max(1, Number(target.counters && target.counters.loyalty) || 0)
            : Math.max(1, Number(target.toughness || 0) - Number(target.damage || 0));
          if (damage >= remaining && damageProtectionSaves(target)) {
            return -10 - value * 0.12;
          }
          return damage >= remaining ? 14 + value * 1.5 - (damage - remaining) * 0.35 : Math.max(-25,value * 0.18 - (remaining - damage));
        }
      }
      if (hint === 'tap') {
        // Tapped permanents remain rules-legal targets, but tapping one again
        // does not change game state. Keep that legality for humans while the
        // local bot prefers an actually usable opposing permanent.
        if (target.tapped) return -1000;
        return hostile ? value : -value * 1.8;
      }
      if(hint==='steal')return hostile?value*2+4:-value-4;
      if (hint === 'untap') {
        if (!target.tapped) return -1000;
        return hostile ? -value : value;
      }
      if (hint === 'buff' && q.aiHint && q.aiHint.untilEOT) {
        // An unhelpful friendly target must still outrank gifting the buff.
        if (hostile) return -1000 - value;
        const power = Number(q.aiHint.power || 0);
        const toughness = Number(q.aiHint.toughness || 0);
        const keywords = (q.aiHint.keywords || []).map(keyword => String(keyword).toLowerCase());
        const addsKeyword = keywords.some(keyword => keyword !== 'haste' && !target.kw(keyword));
        const hasteMatters = keywords.includes('haste') && !target.kw('haste') && target.sick && !target.tapped &&
          game.turnPlayer === player && game.phase === 'main1';
        const statChange = power !== 0 || toughness !== 0;
        const inCombat = !!target.attacking || target.blocking !== null &&
          target.blocking !== undefined && target.blocking !== false;
        const canAttackNow = game.turnPlayer === player && game.phase === 'main1' && !target.tapped &&
          (!target.sick || target.kw('haste') || hasteMatters) && game.canAttackAtAll(target);
        const top = game.stack[game.stack.length - 1];
        const respondingToHostileTarget = top && top.ctrl !== player &&
          (top.targets || []).flat().includes(target);
        if (!statChange && !addsKeyword && !hasteMatters) return -100;
        if (!inCombat && !canAttackNow && !respondingToHostileTarget) return -100;
        if (!statChange && !inCombat && !canAttackNow && !hasteMatters &&
          !keywords.some(keyword => ['indestructible', 'hexproof', 'shroud'].includes(keyword))) return -100;
        const strikeDamage = (canAttackNow || inCombat) && keywords.includes('double strike') &&
          !target.kw('double strike') ? Math.max(0, game.dmgAmount(target, 'normal')) : 0;
        return value + Math.max(0, power) * 1.5 + Math.max(0, toughness) +
          (addsKeyword || hasteMatters ? 2 : 0) + strikeDamage;
      }
      if (hostile && (!hint || /^(?:removal|destroy)/i.test(hint)) &&
        survivesDestroy(target, q.ability?.label || q.src?.def.oracle) && choiceDestroys(game, player, q)) {
        // The target remains rules-legal for human players. For the AI this is
        // a dead effect, so it must lose to any effective target and normally
        // to keeping the destroy spell in hand. The choice may say that it
        // destroys in a hint, in its prompt or label, or only in the printed
        // text (choiceDestroys).
        return -100 - value;
      }
      // Damage does not kill an indestructible creature either. Where the
      // hint states the amount, the lethal case is settled above; where it
      // states none, the creature that cannot die is not the one to burn.
      if (hostile && (!hint || /^(?:removal|damage)/i.test(hint)) && target.is('Creature') &&
        damageProtectionSaves(target) && choiceKind(game, player, q) === 'damage') return -10 - value * 0.12;
      // Tapovanje je za Magma Opus obavezna, neprijateljska interakcija. Bez
      // eksplicitnog svrstavanja u hostile ciljeve evaluator je mogao dati
      // viši zbir vlastitim Veyran/Storm-Kiln metama samo zato što su vrednije.
      // A cost paid with one of your own permanents is spent on the cheapest
      // one; pointing it at the best permanent on the board is never right.
      if (/^sac(Own|rificeOwn)/i.test(hint)) return hostile ? -1000 : -value;
      // A zero-value permanent (a land) still belongs on the opposing side of
      // a hostile effect, so ties never fall to the bot's own permanent.
      if (/removal|damage|destroy|exile|bounce|counter|tap|goad/i.test(hint)) return hostile ? value + 0.25 : -value * 1.8 - 0.25;
      // Protecting a creature that announced removal is about to kill comes first.
      if (hint === 'protect' && !hostile && pendingCreatureRemoval(game, target)) return value + 20;
      if(hint==='copy')return value;
      if (/buff|pump|protect|copy|recur|return|attach|equip|untap/i.test(hint)) return hostile ? -value : value;
      // An Aura or an evasion grant belongs to its controller even when the
      // chosen permanent has no combat value of its own (a land), so the tie
      // between two such permanents never falls to an opponent's.
      if (/evasion|aura/i.test(hint)) return hostile ? -(value + 1) : value + 1;
      // An unhinted target whose rules text only helps it (counters, a pump,
      // protection, an untap, an attachment) belongs on the bot's own side;
      // the value-based default would hand the benefit to an opponent.
      if (!hint && unhintedBenefitTarget(q)) return hostile ? -(value + 1) : value + 1;
      // The mirror case: unhinted removal, damage, shrinking or combat denial
      // goes to an opponent, never to the bot's own more valuable creature.
      if (!hint && unhintedHarmTarget(q)) return hostile ? value + 0.25 : -value * 1.8 - 0.25;
      return hostile ? value * 0.7 : value * 0.5;
    }
    if (target && target.kind) {
      const hostile = target.ctrl && target.ctrl !== player;
      const spell = target.card || target.srcCard;
      if (hint === 'copy-stack') return (spell ? cardDefinitionValue(spell.def) : 2) + (hostile ? 0 : 2);
      // Countering our own spell throws away both cards; it is never chosen
      // while any other legal object is on the Stack.
      if (!hostile && hint === 'counter') return -1000;
      if (hint === 'counter' && target.kind === 'spell') return counterThreat(game, player, target)?.value ?? -100;
      return (spell ? cardDefinitionValue(spell.def) : 2) * (hostile ? 1 : -0.5);
    }
    return 0;
  }

  const TARGET_BENEFIT_TEXT = /(put (?:a|an|one|two|three|x|that many) [^.]*?(?:\+1\/\+1|\+0\/\+1|\+1\/\+0|shield|indestructible) counters? on (?:another )?target|put x counters on (?:another )?target|target [^.]{0,60}?(?:gets \+\d+\/\+\d+|gets \+x\/\+x|gains? (?:hexproof|indestructible|flying|trample|haste|lifelink|vigilance|first strike|double strike|protection|shroud|menace|deathtouch|horsemanship|banding))|regenerate target|double target creature's power)/i;
  const TARGET_HARM_TEXT = /(destroy|exile|deals? [^.]*damage|-\d+\/-\d+|\+\d+\/-\d+|-x|gets -|sacrifice|tap or untap|tap target|return target [^.]* to (?:its|their) owner'?s hand|can't (?:block|attack)|loses (?:all )?(?:abilities|creature types)|petrification|fuse counter|-1\/-1 counter|toughness \d+ or greater)/i;
  // The ability or spell text behind an unhinted target choice.
  function unhintedBenefitTarget(q) {
    const label = q.so?.ctx?.ability?.label || q.ability?.label || q.so?.ability?.label || q.effectText || '';
    const text = label.length > 12 ? label : q.src?.def?.oracle || q.so?.card?.def?.oracle || '';
    if (!text) return false;
    // Moving an Equipment (Magnetic Theft) helps its new creature; moving an
    // Aura (Aura Finesse) helps or hurts the way that Aura does.
    if (/attach target equipment[^.]* to target/i.test(text)) return true;
    if (/attach target aura[^.]* to target/i.test(text)) {
      const aura = [q.previousTargets?.[0]].flat()[0];
      const goal = aura?.def?.auraTarget?.[0]?.aiHint?.goal || '';
      return !!aura && !/removal|debuff|tap|steal|curse/i.test(goal) && !/can't (?:attack|block)|doesn't untap|enchanted [^.]* gets -/i.test(aura.def?.oracle || '');
    }
    return TARGET_BENEFIT_TEXT.test(text) && !TARGET_HARM_TEXT.test(text);
  }

  const TARGET_HARMFUL_TEXT = /(destroy target|exile target|deals? \d+ damage to (?:target|any)|deals? x damage to (?:target|any)|target creature gets -|put an? -1\/-1 counters? on target|tap target creature|target creature can't (?:block|attack))/i;
  function unhintedHarmTarget(q) {
    const label = q.so?.ctx?.ability?.label || q.ability?.label || q.so?.ability?.label || q.effectText || '';
    const text = label.length > 12 ? label : q.src?.def?.oracle || q.so?.card?.def?.oracle || '';
    return !!text && TARGET_HARMFUL_TEXT.test(text) && !TARGET_BENEFIT_TEXT.test(text) &&
      !/target [^.]{0,40}you control|your creatures?/i.test(text);
  }

  const PLAYER_BENEFIT_TEXT = /target player (?:draws?|gains? \d+ life|gains? life|may (?:search|put|draw)|searches|creates?|untaps?|puts? (?:a|an|up to|any number of) [^.]*(?:onto the battlefield|into (?:his|her|their) hand))/i;
  const PLAYER_HARM_TEXT = /target player (?:loses? (?!\d+ life)|discards?|sacrifices?|mills?|exiles?|reveals?|skips?|can't)|damage to target player|target player['’]s (?:library|graveyard|hand)|other than target player|\bgift\b/i;
  function unhintedPlayerBenefit(q) {
    const label = q.so?.ctx?.ability?.label || q.ability?.label || q.so?.ability?.label || q.effectText || '';
    const text = label.length > 12 ? label : q.src?.def?.oracle || q.so?.card?.def?.oracle || '';
    return !!text && PLAYER_BENEFIT_TEXT.test(text) && !PLAYER_HARM_TEXT.test(text);
  }

  function choiceCardValue(game, player, card, q) {
    if(q.aiHint?.exploitSource)return MTG.OracleV8Exploit.value(game,player,q.aiHint.exploitSource,q.aiHint.sourceVersion,card);
    if (!(card instanceof U.CardInst)) return 0;
    const hint = q.aiHint && q.aiHint.kind || '';
    // Processing exile may choose an opponent's face-down card, but it does
    // not grant permission to inspect its identity before that choice.
    if(hint==='oracleNameExile')return card.owner===player?-cardDefinitionValue(card.def):cardDefinitionValue(card.def)+1;
    if (hint === 'oracleProcessExile') return card.faceDown ? 0 : -cardDefinitionValue(card.def);
    const value = cardDefinitionValue(card.def) + (card.commander ? 8 : 0);
    if (hint === 'crew') return -permanentGameValue(game, card, player);
    if (hint === 'ward' && q.aiHint.payment === 'discard') {
      // Ward is paid after the spell is already on the Stack, so declining
      // loses both the spell and its mana. Discard the cheapest card unless
      // every option costs more than the permanent the spell is removing.
      if (card.commander) return -100;
      const worth = q.aiHint.target ? permanentGameValue(game, q.aiHint.target, player) : 0;
      return Math.max(0.5, worth + 3) - value;
    }
    if (hint === 'optionalLoot') {
      if (card.commander) return -100;
      const choices = q.from || player.hand || [];
      const handLands = choices.filter(candidate => candidate.is('Land')).length;
      const landsNeeded = Math.max(1, 3 - game.lands(player).length);
      if (card.is('Land')) return handLands > landsNeeded ? 9 - value * 0.1 : -10;
      const handPressure = choices.length >= 7 ? 4 : 2.25;
      return handPressure - value;
    }
    if (hint === 'wakandaBattlefield') {
      const duplicateLegend = (card.def.super || []).includes('Legendary') &&
        game.bf().some(existing => existing.ctrl === player && existing.name === card.name);
      if (duplicateLegend) return -100;
      const landNeed = card.is('Land') ? Math.max(0, 6 - game.lands(player).length) * 0.9 : 0;
      // The permanent also receives a durable indestructible counter, so even
      // a utility land should beat declining when mana development is useful.
      return value + landNeed + (card.is('Creature') ? 2.4 : 1.7);
    }
    if (hint === 'celestialKeep') {
      return card.ctrl === player ? permanentGameValue(game, card, player) * 1.5 : -permanentGameValue(game, card, player);
    }
    if (hint === 'covenDifferentPowers' || hint === 'bolster') {
      return card.ctrl === player ? permanentGameValue(game, card, player) + (card.counters['+1/+1'] || 0) * 0.8 : -100;
    }
    if (hint === 'hazelMana') return card.is('Creature') ? -1.2 : 0.6;
    if (hint === 'ninjutsuReturn') return -permanentGameValue(game, card, player);
    if (hint === 'moorlandRescuer' || hint === 'wallMourning') return value * 1.25;
    if (hint === 'esixCopy') return permanentGameValue(game, card, player) * 1.6;
    if (hint === 'scionsCopyToken') return permanentGameValue(game, card, player) * 1.7;
    if (hint === 'finaleUntap') {
      if (card.ctrl !== player || !card.tapped) return -20;
      return 5 + (card.def.mana ? 1 : 0) + (card.def.producesColors || []).length * 0.2;
    }
    if (hint === 'bestLand') {
      const colors = player.colorIdentity || [];
      const counts = Object.fromEntries(colors.map(color => [color, 0]));
      for (const land of game.lands(player)) for (const color of land.def.producesColors || []) {
        if (counts[color] !== undefined) counts[color]++;
      }
      return Math.max(0, ...(card.def.producesColors || []).filter(color => counts[color] !== undefined)
        .map(color => 6 - counts[color])) + (card.def.entersTapped ? -0.5 : 0);
    }
    if (hint === 'blight') return blightRecipientValue(game, player, card, q.aiHint && q.aiHint.n || 1);
    if (hint === 'eventidePermanents') {
      return Object.entries(card.counters || {}).reduce((sum, [kind, amount]) =>
        sum + counterRemovalValue(card, player, kind, amount), 0) * 5;
    }
    if (hint === 'counterCost') {
      const bad = (card.counters['-1/-1'] || 0) + (card.counters['-0/-1'] || 0) +
        (card.counters.stun || 0) + (card.counters.finality || 0) + (card.counters.doom || 0);
      return bad * 20 - value;
    }
    if (hint === 'addlTap') return -permanentGameValue(game, card, player);
    if (hint === 'tragicKeep') {
      return q.aiHint && q.aiHint.owner === player
        ? permanentGameValue(game, card, player)
        : -permanentGameValue(game, card, player);
    }
    if (hint === 'fainCounterCost') {
      const bad = (card.counters['-1/-1'] || 0) + (card.counters['-0/-1'] || 0) +
        (card.counters.stun || 0) + (card.counters.finality || 0) +
        (card.counters.doom || 0) + (card.counters.bounty || 0);
      const good = Math.max(0, Object.values(card.counters || {}).reduce((sum, n) => sum + n, 0) - bad);
      return bad * 25 - good * 2.5 - permanentGameValue(game, card, player) * 0.12;
    }
    if (hint === 'aetherbornSources') {
      return (card.counters['+1/+1'] || 0) * 5 - permanentGameValue(game, card, player) * 0.35;
    }
    if (hint === 'mariHit') return value;
    if (hint === 'myrBattlesphere') return 4 - value * 0.03;
    if (hint === 'stationTap') return Math.max(0, card.power) * 4 - value * 0.1;
    if (hint === 'tapCost') return -value * 0.06;
    // Enlist adds the tapped creature's power to the attacker, so the strongest
    // spare body is worth tapping and a commander or a 0-power blocker is not.
    if (hint === 'enlist') return Math.max(0, card.power) * 4 - value * 0.2 - (card.commander ? 14 : 0);
    if(hint==='oraclePermanentChoice'){
      const relevant=q.aiHint.operation==='untap'?card.tapped:!card.tapped;
      if(!relevant)return -1;
      const own=card.ctrl===player,beneficial=q.aiHint.operation==='untap'?own:!own;
      return (beneficial?1:-1)*(8+Math.max(0,value));
    }
    if (hint === 'upkeepCounterCost') return -value;
    if (hint === 'bottomOrder') return -value;
    if (hint === 'reflexiveCost') return -value - ((q.aiHint.keepTargets||[]).includes(card) ? 10000 : 0);
    // Exiling cards for payment spends resources. Preserve a spell/ability's
    // selected targets when other legal fodder exists, without changing the
    // legal cost pool (a player may deliberately pay with their own target).
    // Delve's minimum comes from the remaining payable mana cost. Spend the
    // least valuable legal cards, including when exiling is optional.
    if (hint === 'delve') return -value - ((q.aiHint.keepTargets||[]).includes(card) ? 10000 : 0);
    if (/discard|sacCost|bounceCost|cleanup|bottom/i.test(hint) || /odbaci|discard|sacrifice|žrtv/i.test(q.prompt || '')) {
      if((q.aiHint?.keepTargets||[]).includes(card))return -10000-value;
      // A sacrifice that comes back (The Guardian of Forever) saves the
      // creature removal or combat is about to take, so that one goes.
      if (hint === 'sacCost' && q.aiHint?.ability?.returnsSacrificed && card.zone === 'battlefield' &&
        (delayedBlinkValue(game, player, card) ?? 0) > 0) return 100 + value;
      if (q.aiHint?.sacrificeKind === 'scry') return MTG.sacrificeScryValue(game, player, card);
      const pumpPlan = MTG.sacrificePumpChoice(game, player, q);
      if (pumpPlan) return pumpPlan.cards[0] === card ? 100 : -1000 - value;
      const release = persecutorExitValue(game,card,player);
      if (release && /sac|bounce/i.test(hint + ' ' + (q.prompt || ''))) return release;
      // A permanent given up from the battlefield is worth what it does on the
      // board (its power), not its printed cost: a 20000-power creature is not
      // the cheap sacrifice, and an Altar of the Wretched X that large would
      // also draw the bot out of its library.
      let discardScore = hint === 'sacCost' && card.zone === 'battlefield'
        ? -Math.max(value, permanentGameValue(game, card, player)) : -value;
      // Sacrificing the permanent whose effect is paying (Ravenous Vampire's
      // counter, Nim Devourer's return) wastes the effect while other fodder exists.
      if (card.zone === 'battlefield' && /sac/i.test(hint + ' ' + (q.prompt || '')) &&
        (q.from || []).some(other => other !== card) && resolvingSources(game, q).has(card)) discardScore -= 100000;
      if (MTG.getAIBaseStyle(player.aiStyle) === 'josh') {
        const sem = inferCardSemantics(card.def);
        const lands = game.lands(player).length;
        if (sem.roles.includes('land') && lands >= 6) discardScore += 6;
        if ((sem.roles.includes('ramp') || sem.roles.includes('mana-rock')) && lands >= 7) discardScore += 3;
        if (sem.roles.some(role => ['counterspell', 'single-target-removal', 'protection'].includes(role))) discardScore -= 4;
        if (sem.roles.includes('engine') || sem.roles.includes('card-draw')) discardScore -= 3;
      }
      if (MTG.getAIBaseStyle(player.aiStyle) === 'jimmy') {
        const sem = inferCardSemantics(card.def);
        const lands = game.lands(player).length;
        if (sem.roles.includes('land') && lands >= 5) discardScore += 4;
        if (sem.roles.includes('board-wipe')) discardScore += 5;
        if (sem.roles.includes('counterspell') && !sem.roles.includes('protection')) discardScore += 3;
        if (card.commander || sem.roles.some(role => ['creature', 'finisher', 'anthem', 'combat-trick', 'protection'].includes(role))) discardScore -= 3;
      }
      if (MTG.getAIBaseStyle(player.aiStyle) === 'rachel') {
        const sem = inferCardSemantics(card.def);
        const lands = game.lands(player).length;
        const flexibleRoles = sem.roles.filter(role => ['ramp', 'mana-rock', 'card-draw', 'card-selection',
          'single-target-removal', 'protection', 'creature', 'token-maker', 'engine', 'commander-support'].includes(role));
        if (sem.roles.includes('land') && lands >= 6) discardScore += 5;
        if (sem.roles.includes('counterspell') && !sem.roles.includes('protection')) discardScore += 2;
        if (flexibleRoles.length >= 2) discardScore -= 4;
        if (sem.roles.some(role => ['engine', 'card-draw', 'protection', 'finisher'].includes(role))) discardScore -= 2.5;
      }
      if (MTG.getAIBaseStyle(player.aiStyle) === 'post') {
        const sem = inferCardSemantics(card.def);
        const oracle = textOf(card.def);
        const lands = game.lands(player).length;
        const borrowsPower = /gain control of|cast .* (?:an opponent|opponent's)|play .* (?:an opponent|opponent's)|from an opponent's graveyard|under your control/.test(oracle);
        if (sem.roles.includes('land') && lands >= 6) discardScore += 5;
        if (sem.roles.includes('stax')) discardScore += 7;
        if (sem.roles.includes('board-wipe') && postOpportunistMode(game, player) !== 'GAMBLE') discardScore += 2.5;
        if (sem.roles.some(role => ['engine', 'card-draw', 'combo-piece', 'finisher', 'reanimation'].includes(role)) || borrowsPower) discardScore -= 4;
      }
      if (MTG.getAIBaseStyle(player.aiStyle) === 'olivia') {
        const sem = inferCardSemantics(card.def);
        const lands = game.lands(player).length;
        const sabotage = saboteurCard(card.def);
        if (sem.roles.includes('land') && lands >= 6) discardScore += 5;
        if (sem.roles.includes('board-wipe') && oliviaSaboteurMode(game, player) !== 'DISRUPT') discardScore += 3;
        if (sem.roles.includes('creature') && sem.roles.length === 1 && U.mv(card.def.cost || '') >= 4) discardScore += 2;
        if (sabotage || sem.roles.some(role => ['single-target-removal', 'counterspell', 'card-draw', 'engine', 'protection'].includes(role))) discardScore -= 4;
      }
      return discardScore;
    }
    if (card.ctrl && card.ctrl !== player) return value * 1.2;
    return value;
  }

  function cardDefinitionValue(def) {
    const sem = inferCardSemantics(def);
    let value = U.mv(def && def.cost || '') * 0.65 + (sem.roles.includes('creature') ? 1 : 0);
    if (def && (def.types || []).some(type => ['Artifact', 'Enchantment', 'Planeswalker', 'Battle'].includes(type))) {
      value += 0.8;
    }
    value += Math.min(1.5, (def && def.kws || []).length * 0.3);
    const attachmentValue = (def && def.oracleImplementation || [])
      .filter(operation => operation.kind === 'attachment-grant')
      .reduce((sum, operation) => sum +
        Math.min(3, Math.abs(Number(operation.power || 0)) * 0.28) +
        Math.min(3, Math.abs(Number(operation.toughness || 0)) * 0.28) +
        (operation.keywords || []).length * 0.75 +
        (operation.skipUntap ? 1.6 : 0) +
        (operation.cantAttack ? 1.4 : 0) +
        (operation.cantBlock ? 1.1 : 0), 0);
    if (sem.synergyTags.includes('equipment') || sem.synergyTags.includes('auras')) {
      value += Math.max(1.4, Math.min(6, attachmentValue));
    }
    if (sem.roles.includes('card-draw')) value += 2.3;
    if (sem.roles.includes('single-target-removal')) value += 2.4;
    if (sem.roles.includes('board-wipe')) value += 3.5;
    if (sem.roles.includes('engine')) value += 3.2;
    if (sem.roles.includes('combo-piece')) value += 3.2;
    if (sem.roles.includes('finisher')) value += 3.8;
    if (sem.roles.includes('land')) value = 1.2;
    return value;
  }

  function triggerValue(trigger) {
    const name = String(trigger && (trigger.name || trigger.desc) || '').toLowerCase();
    return (/win|damage|draw|token|counter/.test(name) ? 3 : 0) + (/sacrifice|discard|lose/.test(name) ? -1 : 0);
  }

  // The mana the bot still has this turn for keeping an answer up: its
  // untapped sources plus a land drop it has not made yet. Casting before the
  // land drop must not dodge the reserve that land would then have to keep.
  function reserveManaEstimate(game, player) {
    let mana = availableManaEstimate(game, player);
    if (game.turnPlayer === player && (game.phase === 'main1' || game.phase === 'main2')) {
      // The full playable-land list walks graveyards and exile permissions on
      // every score; the hand is where a land drop almost always comes from.
      try {
        if ((player.landsPlayed || 0) < game.landPlayLimit(player) &&
          (player.hand || []).some(card => card.is('Land') && !card.def.entersTapped)) mana += 1;
      } catch { /* no land drop */ }
    }
    return mana;
  }
  // Ranking a set of actions is synchronous and does not perform any action.
  // Reuse its unrestricted mana estimate only until that ranking returns;
  // never carry it into resolution, another decision, or an awaited search.
  let scoringManaMemo = null;
  function withScoringManaMemo(game, score) {
    const previous = scoringManaMemo;
    scoringManaMemo = { game, players: new Map() };
    try { return score(); }
    finally { scoringManaMemo = previous; }
  }
  function availableManaEstimate(game, player, forSpell = null) {
    const scope = forSpell === null && scoringManaMemo?.game === game ? scoringManaMemo : null;
    if (!scope) return calculateAvailableManaEstimate(game, player, forSpell);
    let pools = scope.players.get(player);
    if (!pools) { pools = new Map(); scope.players.set(player, pools); }
    // Ritual scoring temporarily adds mana while probing follow-up actions.
    // That preview must not read or overwrite the ordinary pool's estimate.
    const poolKey = JSON.stringify(Object.entries(player.pool || {}).sort(([a], [b]) => a.localeCompare(b)));
    if (pools.has(poolKey)) return pools.get(poolKey);
    const value = calculateAvailableManaEstimate(game, player, forSpell);
    pools.set(poolKey, value);
    return value;
  }
  function calculateAvailableManaEstimate(game, player, forSpell = null) {
    try {
      const producers = new Map();
      let available = Object.values(player.pool || {}).reduce((sum, n) => sum + Math.max(0, Number(n) || 0), 0);
      for (const source of game.manaSources(player, forSpell)) {
        const produced = Math.max(0, ...source.produce.map(option =>
          ['W', 'U', 'B', 'R', 'G', 'C'].reduce((sum, color) => sum + Math.max(0, Number(option[color]) || 0), 0) +
          (option.ANY ? Math.max(0, Number(option.n) || 1) : 0)));
        const cost = source.extraCost || {};
        const activation = cost.mana ? U.parseCost(typeof cost.mana === 'function'
          ? cost.mana(game, source.card, player) : cost.mana) : null;
        const net = Math.max(0, produced - (activation ? activation.generic + activation.pips.length : 0));
        if (!source.card) { available += net; continue; }
        let row = producers.get(source.card);
        if (!row) { row = {tap: 0, leaveTapped: 0, leaveUntapped: 0, other: 0}; producers.set(source.card, row); }
        const leaves = cost.sacSelf || cost.exileSelf;
        // Printed, intrinsic and granted tap abilities are choices that spend
        // the same permanent. A non-tap sacrifice can follow an ordinary tap;
        // a tap-and-sacrifice ability consumes both resources together.
        if (leaves) {
          const key = cost.tap ? 'leaveTapped' : 'leaveUntapped';
          row[key] = Math.max(row[key], net);
        } else if (cost.tap) row.tap = Math.max(row.tap, net);
        // Keep independent non-tap activations independent. This is a bounded
        // resource estimate; the mana solver still validates actual payments.
        else row.other += net;
      }
      for (const row of producers.values()) available += row.other + Math.max(row.leaveTapped, row.tap + row.leaveUntapped);
      return available;
    } catch (error) { return game.lands(player).filter(card => !card.tapped).length; }
  }
  MTG.botAvailableManaEstimate = availableManaEstimate;

  // Reuse one immutable decision's threat estimates and trial blocks across
  // style scoring. A new decision (also in a simulation) owns a new view.
  function styleCombat(view) {
    const data = PRIVATE_VIEWS.get(view);
    if (!data) return null;
    return data.styleCombat ||= attackPlanContext(data.game, data.player, view);
  }

  function styleCanFinish(game, player, view, row, ready) {
    const target = resolvePlayer(game, row.id);
    if (!ready.length || !target || game.diplomacyAttackBlocked?.(player, target)) return false;
    const committed = new Map();
    let life = 0, poison = 0, damage;
    for (const card of ready) {
      if (game.canAttackTarget && !game.canAttackTarget(card, target)) continue;
      const attack = assessNextAttack(game, player, card, target, styleCombat(view), committed);
      life += attack.expectedLifeLoss;
      poison += attack.expectedPoison;
      if (card.commander && attack.expectedDamage) {
        damage ||= { ...row.commanderDamage };
        addCommanderHit(damage, card, attack.expectedDamage);
      }
    }
    const lethal = life > 0 && life >= row.life || poison > 0 && (row.poison || 0) + poison >= 10 ||
      !!damage && commanderPeak(damage, view.partnerGroups) >= 21;
    return lethal && (!game.canLoseGame || game.canLoseGame(target));
  }

  function jimmyAggroMode(game, player, view, profile) {
    if (!player || MTG.getAIBaseStyle(player.aiStyle) !== 'jimmy') return null;
    const publicView = view || MTG.createBotPlayerView(game, player.idx);
    const styledProfile = profileForStyle(profile || baseProfileFor(player), player);
    const me = getPlayerRow(publicView, player.idx);
    const board = controlledPermanents(publicView, player.idx);
    const commanderOnline = board.some(card => card.commander);
    const ready = game.creatures(player).filter(card => !card.tapped && (!card.sick || card.kw('haste')) &&
      !card.cur.cantAttack && (!game.canAttackAtAll || game.canAttackAtAll(card)) && Math.max(0, card.power || 0) > 0);
    const opponents = publicView.players.filter(row => row.id !== player.idx && !row.lost);
    const canFinish = opponents.some(row => styleCanFinish(game, player, publicView, row, ready));
    if (canFinish) return 'ALPHA';
    const evaluation = MTG.evaluateState(publicView, player.idx, styledProfile);
    const maxCommanderDamage = commanderPeak(me.commanderDamage, publicView.partnerGroups);
    if (me.life <= 12 || maxCommanderDamage >= 17 || evaluation.immediateLossRisk >= 35) return 'RACE';
    const ownTurns = Number(player.turnsStarted || Math.floor((game.turnNo || 0) / Math.max(1, publicView.players.length)));
    if (ownTurns <= 3 && (!commanderOnline || ready.length < 2)) return 'BUILD';
    return 'PRESSURE';
  }
  MTG.jimmyAggroMode = jimmyAggroMode;

  function joshValueEngineMode(game, player, view, profile) {
    if (!player || MTG.getAIBaseStyle(player.aiStyle) !== 'josh') return null;
    const publicView = view || MTG.createBotPlayerView(game, player.idx);
    const styledProfile = profileForStyle(profile || baseProfileFor(player), player);
    const me = getPlayerRow(publicView, player.idx);
    const board = controlledPermanents(publicView, player.idx);
    const engines = board.filter(card => card.roles.includes('engine') || card.roles.includes('card-draw') || card.roles.includes('combo-piece')).length;
    const ready = board.filter(card => card.roles.includes('creature') && !card.tapped &&
      (!card.summoningSick || card.keywords.includes('haste')));
    const opponents = publicView.players.filter(row => row.id !== player.idx && !row.lost);
    const evaluation = MTG.evaluateState(publicView, player.idx, styledProfile);
    const maxCommanderDamage = commanderPeak(me.commanderDamage, publicView.partnerGroups);
    if (me.life <= 14 || maxCommanderDamage >= 16 || evaluation.immediateLossRisk >= 32) return 'SHIELDS_UP';
    const canFinish = opponents.some(row => publicLethal(ready, row, publicView.partnerGroups));
    const myBoard = board.reduce((sum, card) => sum + permanentValue(card, styledProfile), 0);
    const biggestOppBoard = Math.max(0, ...opponents.map(row => controlledPermanents(publicView, row.id)
      .reduce((sum, card) => sum + permanentValue(card, MTG.getDeckAIProfile(row.deckId)), 0)));
    const ownTurns = Number(player.turnsStarted || Math.floor((game.turnNo || 0) / Math.max(1, publicView.players.length)));
    if (canFinish || (ownTurns >= 5 && engines >= 2 && me.handCount >= 4 && myBoard > biggestOppBoard * 1.18 + 3)) return 'CLOSE';
    if (ownTurns <= 4 && engines < 2) return 'SETUP';
    return 'VALUE';
  }
  MTG.joshValueEngineMode = joshValueEngineMode;

  function rachelBalancedMode(game, player, view, profile) {
    if (!player || MTG.getAIBaseStyle(player.aiStyle) !== 'rachel') return null;
    const publicView = view || MTG.createBotPlayerView(game, player.idx);
    const styledProfile = profileForStyle(profile || baseProfileFor(player), player);
    const me = getPlayerRow(publicView, player.idx);
    const board = controlledPermanents(publicView, player.idx);
    const opponents = publicView.players.filter(row => row.id !== player.idx && !row.lost);
    const ready = game.creatures(player).filter(card => !card.tapped && (!card.sick || card.kw('haste')) &&
      !card.cur.cantAttack && (!game.canAttackAtAll || game.canAttackAtAll(card)) && Math.max(0, card.power || 0) > 0);
    const lethalOpponents = opponents.filter(row => styleCanFinish(game, player, publicView, row, ready));
    // One vulnerable opponent is not automatically "the finish" in a pod.
    // Rachel's public table philosophy leaves room for the game to develop;
    // FINISH means the whole remaining table is closable, or the late engine is
    // clearly ahead and should stop durdling.
    if (opponents.length && lethalOpponents.length === opponents.length) return 'FINISH';
    const evaluation = MTG.evaluateState(publicView, player.idx, styledProfile);
    const maxCommanderDamage = commanderPeak(me.commanderDamage, publicView.partnerGroups);
    const myBoard = board.reduce((sum, card) => sum + permanentValue(card, styledProfile), 0);
    const biggestOppBoard = Math.max(0, ...opponents.map(row => controlledPermanents(publicView, row.id)
      .reduce((sum, card) => sum + permanentValue(card, MTG.getDeckAIProfile(row.deckId)), 0)));
    if (me.life <= 14 || maxCommanderDamage >= 16 || evaluation.immediateLossRisk >= 32 ||
      biggestOppBoard > myBoard * 1.65 + 8) return 'COMEBACK';
    const ownTurns = Number(player.turnsStarted || Math.floor((game.turnNo || 0) / Math.max(1, publicView.players.length)));
    const engines = board.filter(card => card.roles.some(role => ['engine', 'card-draw', 'ramp', 'mana-rock'].includes(role))).length;
    if (ownTurns >= 6 && engines >= 2 && me.handCount >= 3 && myBoard > biggestOppBoard * 1.22 + 4) return 'FINISH';
    if (ownTurns <= 3 && (board.length < 3 || engines < 1)) return 'DEVELOP';
    return 'TABLE_READ';
  }
  MTG.rachelBalancedMode = rachelBalancedMode;

  function postOpportunistMode(game, player, view, profile) {
    if (!player || MTG.getAIBaseStyle(player.aiStyle) !== 'post') return null;
    const publicView = view || MTG.createBotPlayerView(game, player.idx);
    const styledProfile = profileForStyle(profile || baseProfileFor(player), player);
    const me = getPlayerRow(publicView, player.idx);
    const board = controlledPermanents(publicView, player.idx);
    const opponents = publicView.players.filter(row => row.id !== player.idx && !row.lost);
    const ready = game.creatures(player).filter(card => !card.tapped && (!card.sick || card.kw('haste')) &&
      !card.cur.cantAttack && (!game.canAttackAtAll || game.canAttackAtAll(card)) && Math.max(0, card.power || 0) > 0);
    const canPickOff = opponents.some(row => styleCanFinish(game, player, publicView, row, ready));
    if (canPickOff) return 'SHOWTIME';
    const evaluation = MTG.evaluateState(publicView, player.idx, styledProfile);
    const maxCommanderDamage = commanderPeak(me.commanderDamage, publicView.partnerGroups);
    const myBoard = board.reduce((sum, card) => sum + permanentValue(card, styledProfile), 0);
    const biggestOppBoard = Math.max(0, ...opponents.map(row => controlledPermanents(publicView, row.id)
      .reduce((sum, card) => sum + permanentValue(card, MTG.getDeckAIProfile(row.deckId)), 0)));
    if (me.life <= 13 || maxCommanderDamage >= 16 || evaluation.immediateLossRisk >= 34 ||
      biggestOppBoard > myBoard * 1.7 + 8) return 'GAMBLE';
    const ownTurns = Number(player.turnsStarted || Math.floor((game.turnNo || 0) / Math.max(1, publicView.players.length)));
    const engines = board.filter(card => card.roles.some(role => ['engine', 'card-draw', 'combo-piece', 'reanimation'].includes(role))).length;
    if (ownTurns >= 6 && engines >= 2 && me.handCount >= 3 && myBoard > biggestOppBoard * 1.12 + 3) return 'SHOWTIME';
    if (ownTurns <= 3 && engines < 2) return 'LAY_LOW';
    return 'HEIST';
  }
  MTG.postOpportunistMode = postOpportunistMode;

  function oliviaSaboteurMode(game, player, view, profile) {
    if (!player || MTG.getAIBaseStyle(player.aiStyle) !== 'olivia') return null;
    const publicView = view || MTG.createBotPlayerView(game, player.idx);
    const styledProfile = profileForStyle(profile || baseProfileFor(player), player);
    const me = getPlayerRow(publicView, player.idx);
    const board = controlledPermanents(publicView, player.idx);
    const opponents = publicView.players.filter(row => row.id !== player.idx && !row.lost);
    const ready = game.creatures(player).filter(card => !card.tapped && (!card.sick || card.kw('haste')) &&
      !card.cur.cantAttack && (!game.canAttackAtAll || game.canAttackAtAll(card)) && Math.max(0, card.power || 0) > 0);
    const canAmbush = opponents.some(row => styleCanFinish(game, player, publicView, row, ready));
    if (canAmbush) return 'AMBUSH';
    const evaluation = MTG.evaluateState(publicView, player.idx, styledProfile);
    const maxCommanderDamage = commanderPeak(me.commanderDamage, publicView.partnerGroups);
    const myBoard = board.reduce((sum, card) => sum + permanentValue(card, styledProfile), 0);
    const opposingBoards = opponents.map(row => ({
      row,
      value: controlledPermanents(publicView, row.id)
        .reduce((sum, card) => sum + permanentValue(card, MTG.getDeckAIProfile(row.deckId)), 0),
      threat: MTG.assessPlayerThreat(publicView, player.idx, row.id).totalScore,
    })).sort((a, b) => b.threat - a.threat || a.row.id - b.row.id);
    const biggestOppBoard = Math.max(0, ...opposingBoards.map(entry => entry.value));
    const threatGap = opposingBoards.length > 1 ? opposingBoards[0].threat - opposingBoards[1].threat : 0;
    if (me.life <= 13 || maxCommanderDamage >= 16 || evaluation.immediateLossRisk >= 33 ||
      biggestOppBoard > myBoard * 1.55 + 7 || threatGap >= 10) return 'DISRUPT';
    const ownTurns = Number(player.turnsStarted || Math.floor((game.turnNo || 0) / Math.max(1, publicView.players.length)));
    const engines = board.filter(card => card.roles.some(role => ['engine', 'card-draw', 'combo-piece'].includes(role))).length;
    if (ownTurns >= 6 && engines >= 2 && me.handCount >= 3 && myBoard > biggestOppBoard * 1.18 + 4) return 'AMBUSH';
    if (ownTurns <= 3 && engines < 2) return 'INFILTRATE';
    return 'MISDIRECT';
  }
  MTG.oliviaSaboteurMode = oliviaSaboteurMode;

  function crewMode(game, player, view) {
    const member = MTG.COMMAND_ZONE_CREW[MTG.getAIBaseStyle(player.aiStyle)];
    const publicView = view || MTG.createBotPlayerView(game, player.idx);
    const me = getPlayerRow(publicView, player.idx);
    if (game.turnPlayer === player) {
      const ready = game.creatures(player).filter(card => !card.tapped && (!card.sick || card.kw('haste')) &&
        card.power > 0 && game.canAttackAtAll(card));
      if (publicView.players.some(row => row.id !== player.idx && !row.lost &&
        styleCanFinish(game, player, publicView, row, ready))) return 'FINISH';
    }
    if (me.life <= 10 || me.poison >= 7 || commanderPeak(me.commanderDamage, publicView.partnerGroups) >= 17) return 'RECOVER';
    if (game.lands(player).length < 4 && !controlledPermanents(publicView, player.idx).some(card => card.commander)) return 'SETUP';
    return member.plan;
  }
  const STYLE_MODES = new Map([
    ...Object.keys(MTG.COMMAND_ZONE_CREW).map(key => [key, crewMode]),
    ['jimmy', jimmyAggroMode], ['josh', joshValueEngineMode], ['rachel', rachelBalancedMode],
    ['post', postOpportunistMode], ['olivia', oliviaSaboteurMode],
  ]);
  function styleSkillMode(game, player, view, profile) {
    const compute = player && STYLE_MODES.get(MTG.getAIBaseStyle(player.aiStyle));
    if (!compute) return null;
    const data = PRIVATE_VIEWS.get(view);
    if (!data || data.game !== game || data.player !== player) return compute(game, player, view, profile);
    if (data.mode?.style !== player.aiStyle || data.mode?.profile !== profile) {
      data.mode = { style: player.aiStyle, profile, value: compute(game, player, view, profile) };
    }
    return data.mode.value;
  }
  MTG.getAIStyleMode = styleSkillMode;

  function applyJimmyAggroScore(view, action, profile, q, breakdown) {
    const privateData = PRIVATE_VIEWS.get(view);
    const game = privateData.game, player = privateData.player;
    const mode = styleSkillMode(game, player, view, profile);
    const ownBoard = game.bf().filter(card => card.ctrl === player);
    const keyPieceOnline = ownBoard.some(card => card.commander || inferCardSemantics(card.def).roles
      .some(role => ['finisher', 'combo-piece'].includes(role)));
    const top = game.stack[game.stack.length - 1];
    const topTargetsOwn = !!(top && top.ctrl !== player && (top.targets || []).flat()
      .some(target => target === player || target && target.ctrl === player));
    breakdown.pressurePlan = 0;

    if (action.kind === 'cast') {
      const card = action.card;
      const sem = inferCardSemantics(card.def);
      const cost = game.spellCost(player, card, Object.assign({}, action.alt || {}, { from: action.from }));
      const spend = (cost.generic || 0) + (cost.pips || []).length;
      if (card.commander) breakdown.pressurePlan += mode === 'BUILD' ? 8 : 5.5;
      if (sem.roles.includes('creature')) breakdown.pressurePlan += mode === 'BUILD' ? 3.2 : 2;
      if (sem.roles.includes('token-maker')) breakdown.pressurePlan += 3;
      if (sem.roles.includes('anthem')) breakdown.pressurePlan += 3.5;
      if (sem.roles.includes('direct-damage')) breakdown.pressurePlan += mode === 'RACE' || mode === 'ALPHA' ? 6 : 2.5;
      if (sem.roles.includes('combat-trick')) breakdown.pressurePlan += game.phase === 'combat' ? 6 : 1.5;
      if ((sem.roles.includes('ramp') || sem.roles.includes('mana-rock')) && mode === 'BUILD') breakdown.pressurePlan += 2.8;
      if (sem.roles.includes('finisher')) breakdown.pressurePlan += mode === 'ALPHA' ? 8 : mode === 'RACE' ? 5 : 2;
      if (sem.roles.includes('board-wipe')) breakdown.pressurePlan -= mode === 'RACE' ? 4 : 10;
      if (sem.roles.includes('counterspell')) breakdown.pressurePlan += topTargetsOwn && keyPieceOnline ? 8 : -6;
      if (sem.roles.includes('protection')) breakdown.pressurePlan += topTargetsOwn && keyPieceOnline ? 8 : keyPieceOnline ? 3 : 0;
      const heldProtection = (player.hand || []).some(held => held !== card && inferCardSemantics(held.def).roles
        .some(role => ['counterspell', 'protection', 'combat-trick'].includes(role)));
      const available = availableManaEstimate(game, player);
      if (heldProtection && keyPieceOnline && game.turnPlayer === player && game.phase === 'main1' &&
        available - spend < 1 && !card.commander && !sem.roles.includes('finisher')) breakdown.pressurePlan -= 4.5;
    } else if (action.kind === 'activate') {
      const entry = action.entry;
      const sem = inferCardSemantics(entry.card.def);
      const label = String(entry.label || entry.ability && entry.ability.label || '').toLowerCase();
      if (/damage|pump|gets? \+|haste|double strike|extra combat|untap|token/.test(label) ||
        sem.roles.some(role => ['direct-damage', 'anthem', 'combat-trick', 'token-maker'].includes(role))) {
        breakdown.pressurePlan += mode === 'ALPHA' ? 7 : mode === 'RACE' ? 5 : 3;
      }
    } else if (action.kind === 'pass' || action.kind === 'done') {
      const heldProtection = (player.hand || []).some(card => inferCardSemantics(card.def).roles
        .some(role => ['counterspell', 'protection', 'combat-trick'].includes(role)));
      if (heldProtection && keyPieceOnline && availableManaEstimate(game, player) >= 1) breakdown.pressurePlan += 3;
      if (game.turnPlayer === player && game.phase === 'main1' && mode === 'ALPHA') breakdown.pressurePlan -= 2;
    } else if (action.kind === 'declareAttackers') {
      const assignments = action.assignments || [];
      const committed = new Map();
      let damaging = 0;
      for (const item of assignments) {
        const defender = MTG.defendingPlayerV92(item.target);
        if (!defender) continue;
        const assessment = assessNextAttack(game, player, item.card, item.target, styleCombat(view), committed);
        if (assessment.freeBlock || !assessment.dealsDamage) breakdown.pressurePlan -= 8;
        else {
          damaging++;
          breakdown.pressurePlan += mode === 'BUILD' ? 1.8 : mode === 'PRESSURE' ? 4 : mode === 'RACE' ? 6 : 8;
          if (!assessment.blockable) breakdown.pressurePlan += 2.5;
          if (assessment.lethal || assessment.commanderLethal) breakdown.pressurePlan += 28;
          if (game.monarch === defender) breakdown.pressurePlan += 5;
          if (defender.life <= 18) breakdown.pressurePlan += 1.5;
          if (item.card.commander) breakdown.pressurePlan += 2.5;
          if (/combat damage|whenever .* attacks|attacks,|attack with/i.test(item.card.def.oracle || '')) breakdown.pressurePlan += 2.5;
        }
      }
      if (damaging > 1) breakdown.pressurePlan += Math.min(5, damaging * 0.8);
      if (!assignments.length) breakdown.pressurePlan -= mode === 'BUILD' ? 0.5 : mode === 'PRESSURE' ? 2.5 : mode === 'RACE' ? 6 : 12;
    } else if (action.kind === 'declareBlockers') {
      breakdown.pressurePlan -= (action.assignments || []).length * (mode === 'BUILD' ? 0.5 : 2.2);
    } else if (action.kind === 'chooseTargets') {
      const src = q && (q.src || q.data && (q.data.card || q.data.src));
      const sourceSem = src && src.def ? inferCardSemantics(src.def) : { roles: [] };
      const damageGoal = sourceSem.roles.includes('direct-damage') || q && q.aiHint && /damage|harm/i.test(q.aiHint.goal || '');
      for (const target of action.picks || []) {
        if (target instanceof U.Player && target !== player && damageGoal) {
          breakdown.pressurePlan += Math.max(0, (25 - target.life) * 0.32);
          const amount = Number(q && q.aiHint && (q.aiHint.damage || q.aiHint.amount) || 0);
          if (amount && amount >= target.life) breakdown.pressurePlan += 30;
        } else if (target instanceof U.CardInst && target.ctrl !== player && target.is('Creature')) {
          if (!target.tapped && game.creatures(player).some(card => !card.tapped && !card.sick)) breakdown.pressurePlan += 2.5;
        } else if (target instanceof U.CardInst && target.ctrl === player && target.commander &&
          q && q.aiHint && /buff|pump|protect|untap/i.test(q.aiHint.goal || '')) breakdown.pressurePlan += 4;
      }
    }
  }

  function applyRachelBalancedScore(view, action, profile, q, breakdown) {
    const privateData = PRIVATE_VIEWS.get(view);
    const game = privateData.game, player = privateData.player;
    const mode = styleSkillMode(game, player, view, profile);
    const opponents = player.opponents(game).filter(opponent => !opponent.lost);
    const { threatFor } = styleCombat(view);
    const leader = opponents.slice().sort((a, b) => threatFor(b) - threatFor(a) || a.idx - b.idx)[0] || null;
    const ownBoard = game.bf().filter(card => card.ctrl === player);
    const keyPieceOnline = ownBoard.some(card => card.commander || inferCardSemantics(card.def).roles
      .some(role => ['engine', 'card-draw', 'finisher', 'combo-piece'].includes(role)));
    const top = game.stack[game.stack.length - 1];
    const topTargetsOwn = !!(top && top.ctrl !== player && (top.targets || []).flat()
      .some(target => target === player || target && target.ctrl === player));
    breakdown.tableBalance = 0;

    if (action.kind === 'cast') {
      const card = action.card;
      const sem = inferCardSemantics(card.def);
      const cost = game.spellCost(player, card, Object.assign({}, action.alt || {}, { from: action.from }));
      const spend = (cost.generic || 0) + (cost.pips || []).length;
      const flexibleRoles = sem.roles.filter(role => ['ramp', 'mana-rock', 'card-draw', 'card-selection',
        'single-target-removal', 'protection', 'creature', 'token-maker', 'engine', 'commander-support'].includes(role));
      if (flexibleRoles.length >= 2) breakdown.tableBalance += 3 + Math.min(2, flexibleRoles.length - 2);
      if ((sem.roles.includes('ramp') || sem.roles.includes('mana-rock')) && mode === 'DEVELOP') breakdown.tableBalance += 3;
      if (sem.roles.includes('card-draw') || sem.roles.includes('engine')) breakdown.tableBalance += mode === 'FINISH' ? 1.5 : 2.8;
      if (sem.roles.includes('creature')) breakdown.tableBalance += mode === 'DEVELOP' ? 1.8 : 0.8;
      if (card.commander) breakdown.tableBalance += mode === 'DEVELOP' ? 3.5 : 2;
      if (sem.roles.includes('counterspell')) breakdown.tableBalance += topTargetsOwn && keyPieceOnline ? 7 : -4.5;
      if (sem.roles.includes('protection')) breakdown.tableBalance += topTargetsOwn && keyPieceOnline ? 7 : keyPieceOnline ? 2.5 : 0;
      if (sem.roles.includes('single-target-removal')) {
        const best = bestRemovalCandidate(game, player, card, action.alt);
        const promised = game.diplomacyRequiredRemovalTarget && game.diplomacyRequiredRemovalTarget(player, card);
        const hitsLeader = best && best.target && best.target.ctrl === leader;
        if (promised || hitsLeader || best && best.score >= 7) breakdown.tableBalance += mode === 'COMEBACK' ? 6 : 3.5;
        else if (mode !== 'COMEBACK') breakdown.tableBalance -= 5;
      }
      if (sem.roles.includes('board-wipe')) {
        const mine = boardValueFor(game, player);
        const theirs = opponents.reduce((sum, opponent) => sum + boardValueFor(game, opponent), 0);
        if (mode === 'COMEBACK' && theirs > mine * 1.25) breakdown.tableBalance += 8;
        else if (mine >= theirs / Math.max(1, opponents.length)) breakdown.tableBalance -= 8;
      }
      if (sem.roles.includes('finisher')) breakdown.tableBalance += mode === 'FINISH' ? 7 : mode === 'DEVELOP' ? -2.5 : 1;
      const heldInteraction = (player.hand || []).some(held => held !== card && inferCardSemantics(held.def).roles
        .some(role => ['counterspell', 'single-target-removal', 'protection'].includes(role)));
      const available = availableManaEstimate(game, player);
      if (heldInteraction && keyPieceOnline && game.turnPlayer === player && game.phase === 'main1' &&
        available - spend < 1 && !sem.roles.includes('protection')) breakdown.tableBalance -= mode === 'COMEBACK' ? 7 : 3.5;
    } else if (action.kind === 'activate') {
      const entry = action.entry;
      const sem = inferCardSemantics(entry.card.def);
      const label = String(entry.label || entry.ability && entry.ability.label || '').toLowerCase();
      if (sem.roles.some(role => ['engine', 'card-draw', 'ramp', 'token-maker'].includes(role)) ||
        /draw|treasure|token|exile the top|untap|mana/.test(label)) breakdown.tableBalance += mode === 'COMEBACK' ? 2.5 : 3.5;
    } else if (action.kind === 'pass' || action.kind === 'done') {
      const heldDefense = (player.hand || []).some(card => inferCardSemantics(card.def).roles
        .some(role => ['counterspell', 'single-target-removal', 'protection'].includes(role)));
      if (heldDefense && availableManaEstimate(game, player) >= 1 && keyPieceOnline) breakdown.tableBalance += mode === 'COMEBACK' ? 4 : 2;
    } else if (action.kind === 'declareAttackers') {
      const assignments = action.assignments || [];
      const committed = new Map();
      for (const item of assignments) {
        const defender = MTG.defendingPlayerV92(item.target);
        if (!defender) continue;
        const assessment = assessNextAttack(game, player, item.card, item.target, styleCombat(view), committed);
        if (assessment.freeBlock || !assessment.dealsDamage) breakdown.tableBalance -= 6;
        else {
          breakdown.tableBalance += mode === 'FINISH' ? 5 : mode === 'COMEBACK' ? 1 : 2.2;
          if (defender === leader) breakdown.tableBalance += 4;
          if (/combat damage|whenever .* attacks|attacks,|create .*treasure|exile the top|draw a card/i.test(item.card.def.oracle || '')) {
            breakdown.tableBalance += 3.5;
          }
          if ((assessment.lethal || assessment.commanderLethal) && mode === 'FINISH') breakdown.tableBalance += 28;
          else if ((assessment.lethal || assessment.commanderLethal) && defender !== leader && opponents.length > 1) breakdown.tableBalance -= 12;
        }
      }
      const untappedAfter = game.creatures(player).filter(card => !card.tapped && !assignments.some(item => item.card === card)).length;
      const enemyReadyPower = opponents.reduce((sum, opponent) => sum + game.creatures(opponent)
        .filter(card => !card.tapped).reduce((power, card) => power + Math.max(0, card.power || 0), 0), 0);
      if (assignments.length && untappedAfter === 0 && enemyReadyPower >= 4 && mode !== 'FINISH') breakdown.tableBalance -= 5;
      if (!assignments.length && mode === 'FINISH') breakdown.tableBalance -= 10;
    } else if (action.kind === 'declareBlockers') {
      breakdown.tableBalance += (action.assignments || []).length * (mode === 'COMEBACK' ? 2.5 : 0.8);
    } else if (action.kind === 'chooseTargets' && q && q.aiHint && /removal|damage|destroy|exile|bounce|counter|protect/i.test(q.aiHint.goal || '')) {
      for (const target of action.picks || []) {
        if (target instanceof U.CardInst && target.ctrl !== player) {
          const sem = inferCardSemantics(target.def);
          if (target.ctrl === leader) breakdown.tableBalance += 3;
          if (sem.roles.some(role => ['engine', 'combo-piece', 'card-draw', 'finisher'].includes(role))) breakdown.tableBalance += 3;
        } else if (target instanceof U.CardInst && target.ctrl === player &&
          (target.commander || inferCardSemantics(target.def).roles.some(role => ['engine', 'card-draw', 'commander-support'].includes(role)))) {
          breakdown.tableBalance += 3;
        }
      }
    }
  }

  function borrowsOpposingPower(def) {
    const oracle = textOf(def);
    return /gain control of|cast .* (?:an opponent|opponent's)|play .* (?:an opponent|opponent's)|from an opponent's graveyard|under your control/.test(oracle);
  }

  function saboteurCard(def) {
    const oracle = textOf(def);
    return /goad|suspect|monarch|initiative|vote|gain control of|exchange control|change the target|choose new targets|attacks each combat|attacks a player other than you|can't attack you|target creature attacks|from an opponent's graveyard/.test(oracle);
  }

  function applyPostOpportunistScore(view, action, profile, q, breakdown) {
    const privateData = PRIVATE_VIEWS.get(view);
    const game = privateData.game, player = privateData.player;
    const mode = styleSkillMode(game, player, view, profile);
    const opponents = player.opponents(game).filter(opponent => !opponent.lost);
    const { threatFor } = styleCombat(view);
    const leader = opponents.slice().sort((a, b) => threatFor(b) - threatFor(a) || a.idx - b.idx)[0] || null;
    const ownBoard = game.bf().filter(card => card.ctrl === player);
    const top = game.stack[game.stack.length - 1];
    const topIsDangerous = !!(top && top.ctrl !== player && ((top.targets || []).flat()
      .some(target => target === player || target && target.ctrl === player) || top.ctrl === leader));
    breakdown.showstopper = 0;

    if (action.kind === 'cast') {
      const card = action.card;
      const sem = inferCardSemantics(card.def);
      const cost = game.spellCost(player, card, Object.assign({}, action.alt || {}, { from: action.from }));
      const spend = (cost.generic || 0) + (cost.pips || []).length;
      const engine = sem.roles.includes('engine') || sem.roles.includes('card-draw');
      const borrowedPower = borrowsOpposingPower(card.def);
      if (sem.roles.includes('card-draw')) breakdown.showstopper += 4;
      if (sem.roles.includes('engine')) breakdown.showstopper += 3.5;
      if (sem.roles.includes('card-selection')) breakdown.showstopper += 1.5;
      if ((sem.roles.includes('ramp') || sem.roles.includes('mana-rock')) && mode === 'LAY_LOW') breakdown.showstopper += 3;
      if (sem.synergyTags.some(tag => ['auras', 'equipment'].includes(tag))) breakdown.showstopper += 2;
      if (sem.roles.some(role => ['reanimation', 'combo-piece'].includes(role))) breakdown.showstopper += mode === 'SHOWTIME' ? 6 : 2.5;
      if (borrowedPower) breakdown.showstopper += mode === 'HEIST' || mode === 'SHOWTIME' ? 6 : 4;
      if (sem.roles.includes('stax')) breakdown.showstopper -= 9;
      if (sem.roles.includes('counterspell')) breakdown.showstopper += topIsDangerous ? 6 : -4;
      if (sem.roles.includes('single-target-removal')) {
        const best = bestRemovalCandidate(game, player, card, action.alt);
        const promised = game.diplomacyRequiredRemovalTarget && game.diplomacyRequiredRemovalTarget(player, card);
        if (promised || best && (best.target.ctrl === leader || best.score >= 7)) breakdown.showstopper += mode === 'GAMBLE' ? 6 : 3.5;
        else breakdown.showstopper -= 4.5;
      }
      if (sem.roles.includes('board-wipe')) {
        const mine = boardValueFor(game, player);
        const theirs = opponents.reduce((sum, opponent) => sum + boardValueFor(game, opponent), 0);
        if (mode === 'GAMBLE' && theirs > mine * 1.25) breakdown.showstopper += 9;
        else if (mine >= theirs / Math.max(1, opponents.length)) breakdown.showstopper -= 9;
      }
      if (sem.roles.includes('finisher')) breakdown.showstopper += mode === 'SHOWTIME' ? 9 : mode === 'LAY_LOW' && !engine ? -2 : 2;
      const heldInteraction = (player.hand || []).some(held => held !== card && inferCardSemantics(held.def).roles
        .some(role => ['counterspell', 'single-target-removal', 'protection'].includes(role)));
      const available = availableManaEstimate(game, player);
      if (heldInteraction && game.turnPlayer === player && game.phase === 'main1' &&
        available - spend < 1 && mode !== 'SHOWTIME' && !borrowedPower) breakdown.showstopper -= mode === 'GAMBLE' ? 6 : 3;
    } else if (action.kind === 'activate') {
      const entry = action.entry;
      const sem = inferCardSemantics(entry.card.def);
      const label = String(entry.label || entry.ability && entry.ability.label || '').toLowerCase();
      if (sem.roles.some(role => ['engine', 'card-draw', 'combo-piece'].includes(role)) ||
        /draw|treasure|exile the top|untap|gain control|reanimate|return .*graveyard/.test(label)) {
        breakdown.showstopper += mode === 'SHOWTIME' ? 5 : 3.5;
      }
    } else if (action.kind === 'pass' || action.kind === 'done') {
      const heldInteraction = (player.hand || []).some(card => inferCardSemantics(card.def).roles
        .some(role => ['counterspell', 'single-target-removal', 'protection'].includes(role)));
      if (heldInteraction && availableManaEstimate(game, player) >= 1 && mode !== 'SHOWTIME') breakdown.showstopper += mode === 'GAMBLE' ? 4 : 2.5;
    } else if (action.kind === 'declareAttackers') {
      const assignments = action.assignments || [];
      const committed = new Map();
      for (const item of assignments) {
        const defender = MTG.defendingPlayerV92(item.target);
        if (!defender) continue;
        const assessment = assessNextAttack(game, player, item.card, item.target, styleCombat(view), committed);
        if (assessment.freeBlock || !assessment.dealsDamage) breakdown.showstopper -= 7;
        else {
          if (mode === 'LAY_LOW') breakdown.showstopper -= 2.5;
          else breakdown.showstopper += mode === 'SHOWTIME' ? 6 : 2.5;
          if (defender.life <= 18) breakdown.showstopper += Math.max(1, (20 - defender.life) * 0.35);
          if (assessment.lethal || assessment.commanderLethal) breakdown.showstopper += 30;
          if (item.card.owner && item.card.owner !== player) breakdown.showstopper += 5;
          if (/combat damage|whenever .* attacks|attacks,|create .*treasure|exile the top|draw a card/i.test(item.card.def.oracle || '')) breakdown.showstopper += 3;
        }
      }
      if (!assignments.length && mode === 'SHOWTIME') breakdown.showstopper -= 10;
    } else if (action.kind === 'chooseTargets') {
      const source = q && (q.src || q.data && (q.data.card || q.data.src));
      const steals = source && source.def && borrowsOpposingPower(source.def);
      const interactionGoal = q && q.aiHint && /removal|damage|destroy|exile|bounce|counter/i.test(q.aiHint.goal || '');
      for (const target of action.picks || []) {
        if (!(target instanceof U.CardInst) || target.ctrl === player) continue;
        const sem = inferCardSemantics(target.def);
        if (steals) breakdown.showstopper += 2 + permanentGameValue(game, target, player) * 0.35;
        if (interactionGoal && target.ctrl === leader) breakdown.showstopper += 3;
        if (sem.roles.some(role => ['engine', 'combo-piece', 'card-draw', 'finisher'].includes(role))) breakdown.showstopper += 2.5;
      }
    } else if (action.kind === 'chooseX' && mode === 'GAMBLE') {
      const source = q && q.src;
      if (source && /lose.*life|pay.*life/i.test(source.def && source.def.oracle || '')) {
        const x = Number(action.value) || 0;
        if (x < player.life && player.life - x >= 5) breakdown.showstopper += Math.min(4, x * 0.3);
      }
    }
  }

  function applyOliviaSaboteurScore(view, action, profile, q, breakdown) {
    const privateData = PRIVATE_VIEWS.get(view);
    const game = privateData.game, player = privateData.player;
    const mode = styleSkillMode(game, player, view, profile);
    const opponents = player.opponents(game).filter(opponent => !opponent.lost);
    const { threatFor } = styleCombat(view);
    const threatOrder = opponents.slice().sort((a, b) => threatFor(b) - threatFor(a) || a.idx - b.idx);
    const leader = threatOrder[0] || null;
    const ownBoard = game.bf().filter(card => card.ctrl === player);
    const top = game.stack[game.stack.length - 1];
    const topIsDangerous = !!(top && top.ctrl !== player && (top.ctrl === leader || (top.targets || []).flat()
      .some(target => target === player || target && target.ctrl === player)));
    breakdown.instigation = 0;

    if (action.kind === 'cast') {
      const card = action.card;
      const sem = inferCardSemantics(card.def);
      const cost = game.spellCost(player, card, Object.assign({}, action.alt || {}, { from: action.from }));
      const spend = (cost.generic || 0) + (cost.pips || []).length;
      const sabotage = saboteurCard(card.def);
      const oracle = textOf(card.def);
      if (sabotage) breakdown.instigation += mode === 'DISRUPT' ? 7 : mode === 'MISDIRECT' ? 6 : 4;
      if (/goad|suspect|attacks each combat|attacks a player other than you|can't attack you/.test(oracle)) breakdown.instigation += 3.5;
      if (/change the target|choose new targets|gain control of|exchange control/.test(oracle)) breakdown.instigation += 4;
      if (/monarch|initiative|vote/.test(oracle)) breakdown.instigation += 2.5;
      if (sem.roles.includes('card-draw') || sem.roles.includes('engine')) breakdown.instigation += mode === 'INFILTRATE' ? 3.5 : 2;
      if ((sem.roles.includes('ramp') || sem.roles.includes('mana-rock')) && mode === 'INFILTRATE') breakdown.instigation += 2.5;
      if (sem.roles.includes('counterspell')) breakdown.instigation += topIsDangerous ? 7 : -4;
      if (sem.roles.includes('single-target-removal')) {
        const best = bestRemovalCandidate(game, player, card, action.alt);
        const promised = game.diplomacyRequiredRemovalTarget && game.diplomacyRequiredRemovalTarget(player, card);
        if (promised || best && (best.target.ctrl === leader || best.score >= 7)) breakdown.instigation += mode === 'DISRUPT' ? 7 : 4;
        else breakdown.instigation -= 5;
      }
      if (sem.roles.includes('board-wipe')) {
        const mine = boardValueFor(game, player);
        const theirs = opponents.reduce((sum, opponent) => sum + boardValueFor(game, opponent), 0);
        if (mode === 'DISRUPT' && theirs > mine * 1.3) breakdown.instigation += 8;
        else breakdown.instigation -= 8;
      }
      if (sem.roles.includes('finisher')) breakdown.instigation += mode === 'AMBUSH' ? 8 : mode === 'INFILTRATE' ? -3 : 1;
      if (sem.roles.includes('stax') && !sabotage) breakdown.instigation -= 6;
      const heldInteraction = (player.hand || []).some(held => held !== card && inferCardSemantics(held.def).roles
        .some(role => ['counterspell', 'single-target-removal', 'protection'].includes(role)));
      if (heldInteraction && game.turnPlayer === player && game.phase === 'main1' &&
        availableManaEstimate(game, player) - spend < 1 && mode !== 'AMBUSH' && !sabotage) breakdown.instigation -= mode === 'DISRUPT' ? 6 : 3;
    } else if (action.kind === 'activate') {
      const entry = action.entry;
      const sem = inferCardSemantics(entry.card.def);
      const label = String(entry.label || entry.ability && entry.ability.label || '').toLowerCase();
      if (saboteurCard(entry.card.def) || /goad|suspect|monarch|change.*target|gain control|tap target|can't attack you/.test(label)) {
        breakdown.instigation += mode === 'DISRUPT' ? 7 : 5;
      } else if (sem.roles.some(role => ['engine', 'card-draw', 'card-selection'].includes(role))) {
        breakdown.instigation += mode === 'INFILTRATE' ? 3.5 : 2;
      }
    } else if (action.kind === 'pass' || action.kind === 'done') {
      const heldInteraction = (player.hand || []).some(card => inferCardSemantics(card.def).roles
        .some(role => ['counterspell', 'single-target-removal', 'protection'].includes(role)));
      if (heldInteraction && availableManaEstimate(game, player) >= 1 && mode !== 'AMBUSH') {
        breakdown.instigation += mode === 'DISRUPT' ? 4 : 2;
      }
    } else if (action.kind === 'declareAttackers') {
      const assignments = action.assignments || [];
      const committed = new Map();
      const distinctDefenders = new Set();
      for (const item of assignments) {
        const defender = MTG.defendingPlayerV92(item.target);
        if (!defender) continue;
        distinctDefenders.add(defender.idx);
        const assessment = assessNextAttack(game, player, item.card, item.target, styleCombat(view), committed);
        if (assessment.freeBlock || !assessment.dealsDamage) breakdown.instigation -= 8;
        else {
          breakdown.instigation += mode === 'INFILTRATE' ? 1.5 : mode === 'AMBUSH' ? 5.5 : 3;
          if (!assessment.blockable) breakdown.instigation += 2.5;
          if (defender === leader) breakdown.instigation += mode === 'DISRUPT' ? 5 : 2.5;
          if (game.monarch === defender) breakdown.instigation += 5;
          if (/combat damage|whenever .* attacks|attacks,|create .*treasure|exile the top|draw a card/i.test(item.card.def.oracle || '')) {
            breakdown.instigation += 4;
          }
          if (assessment.lethal || assessment.commanderLethal) breakdown.instigation += mode === 'AMBUSH' ? 30 : defender === leader ? 18 : -8;
        }
      }
      if (distinctDefenders.size > 1) breakdown.instigation += Math.min(4, distinctDefenders.size * 1.25);
      const untappedAfter = game.creatures(player).filter(card => !card.tapped && !assignments.some(item => item.card === card)).length;
      if (assignments.length && untappedAfter === 0 && mode !== 'AMBUSH') breakdown.instigation -= 4;
      if (!assignments.length && mode === 'AMBUSH') breakdown.instigation -= 10;
    } else if (action.kind === 'chooseTargets') {
      const source = q && (q.src || q.data && (q.data.card || q.data.src));
      const sourceOracle = textOf(source && source.def);
      const manipulates = /goad|suspect|gain control of|exchange control|change the target|choose new targets|attacks each combat|can't attack you/.test(sourceOracle);
      const interactionGoal = q && q.aiHint && /removal|damage|destroy|exile|bounce|counter|control|goad|suspect/i.test(q.aiHint.goal || '');
      for (const target of action.picks || []) {
        if (target instanceof U.CardInst && target.ctrl !== player) {
          const targetSem = inferCardSemantics(target.def);
          const value = permanentGameValue(game, target, player);
          if (manipulates) breakdown.instigation += 2 + value * 0.3;
          if (target.ctrl === leader && (manipulates || interactionGoal)) breakdown.instigation += 4;
          if (targetSem.roles.some(role => ['engine', 'combo-piece', 'card-draw', 'finisher'].includes(role))) breakdown.instigation += 3;
        } else if (target instanceof U.Player && target !== player) {
          if (target === leader) breakdown.instigation += 4;
          if (game.monarch === target) breakdown.instigation += 3;
        }
      }
    } else if (action.kind === 'chooseOption') {
      const value = String(action.value || action.option && (action.option.value || action.option.key || action.option.label) || '').toLowerCase();
      if (/goad|suspect|monarch|initiative|steal|control|redirect|new target/.test(value)) breakdown.instigation += mode === 'DISRUPT' ? 7 : 5;
    }
  }

  // Core archetypes (Aggressive, Opportunist, Defensive, Saboteur) carry the
  // persona weights declared in MTG.AI_STYLES. Until 2026-09-02 those weights
  // were only read by the legacy fallback controller, so in AI V2 the four
  // styles produced the exact same decisions as Balanced. This policy turns
  // them into real behaviour: appetite for attacking and blocking, who gets
  // hunted, and which kinds of spells the seat likes to cast. Balanced stays
  // neutral; the named signature styles keep their dedicated policies; a
  // custom skill built on a core base inherits this policy.
  const CORE_ARCHETYPES = new Set(['aggressive', 'opportunist', 'passive', 'teaser']);
  const CORE_PROFILE_MULTIPLIERS = Object.freeze({
    aggressive: Object.freeze({ lifeSafety: 0.8, boardPresence: 1.25, interaction: 0.85, commanderProgress: 1.15, recoveryPotential: 0.85 }),
    opportunist: Object.freeze({ lifeSafety: 0.9, boardPresence: 1.1, cardAdvantage: 1.05, interaction: 0.95 }),
    passive: Object.freeze({ lifeSafety: 1.35, boardPresence: 0.9, interaction: 1.25, recoveryPotential: 1.2 }),
    teaser: Object.freeze({ interaction: 1.2, cardAdvantage: 1.05, boardPresence: 0.95 }),
  });
  MTG.CORE_PROFILE_MULTIPLIERS = CORE_PROFILE_MULTIPLIERS;
  function coreArchetypeTraits(player) {
    const base = MTG.getAIBaseStyle(player && player.aiStyle);
    const core = MTG.COMMAND_ZONE_CREW[base]?.core || base;
    return CORE_ARCHETYPES.has(core) ? MTG.AI_STYLES[core] : null;
  }
  function woundedRatio(target) {
    const life = Number(target && target.life);
    return Number.isFinite(life) ? 1 - Math.max(0, Math.min(1, life / (target.startingLife || 40))) : 0;
  }
  function applyCoreArchetypeScore(view, action, profile, q, breakdown) {
    const privateData = PRIVATE_VIEWS.get(view);
    const game = privateData.game, player = privateData.player;
    const traits = coreArchetypeTraits(player);
    if (!traits) return;
    breakdown.archetype = 0;
    const defenderOf = target => MTG.defendingPlayerV92(target);
    const threatOf = defender => defender ? MTG.assessPlayerThreat(view, player.idx, defender.idx).totalScore : 0;
    const opponents = player.opponents(game).filter(o => !o.lost);
    const leader = opponents.length > 1
      ? opponents.map(o => ({ o, t: threatOf(o) })).reduce((best, row) => (!best || row.t > best.t ? row : best), null)
      : null;
    if (action.kind === 'declareAttackers') {
      const assignments = action.assignments || [];
      // Apply risk appetite to holding back as well as attacking. Otherwise
      // an aggressive seat halves the cost of dying only when it attacks.
      const riskScale = traits.atkThr < 0 ? 0.5 : traits.atkThr > 1 ? 1.6 : 1;
      if (breakdown.safety < 0 && breakdown.safety > -50000) breakdown.safety *= riskScale;
      if (!assignments.length) {
        // atkThr > 0 means the seat is happy to stay home; < 0 hates it.
        breakdown.archetype += traits.atkThr * 1.2;
        return;
      }
      let bonus = -traits.atkThr * 0.8 * Math.min(assignments.length, 6);
      for (const item of assignments) {
        const defender = defenderOf(item.target);
        if (!defender) continue;
        bonus += traits.lowLifeHunt * woundedRatio(defender) * 1.3;
        if (leader && defender === leader.o) bonus += traits.focusLeader * 0.9;
      }
      breakdown.archetype += bonus;
    } else if (action.kind === 'declareBlockers') {
      const blocks = (action.assignments || []).length;
      // blockThr > 0: reluctant to block (keeps attackers); < 0: eager.
      breakdown.archetype += -traits.blockThr * 1.0 * Math.min(blocks, 4);
      if (traits.keepBlockers && blocks === 0 && (q && q.attackers || []).length) breakdown.archetype -= 0.8;
    } else if (action.kind === 'cast') {
      const roles = inferCardSemantics(action.card.def).roles;
      const has = role => roles.includes(role);
      let bonus = 0;
      if (has('creature') || has('token-maker')) bonus += traits.castCreature * 2.2;
      if (has('direct-damage') || has('single-target-removal') || has('finisher')) bonus += traits.castDamage * 1.8;
      if (has('protection') || has('lifegain') || has('combat-trick')) bonus += traits.castDefense * 1.8;
      if (has('stax') || has('commander-support') || saboteurCard(action.card.def)) bonus += traits.castPolitics * 1.2;
      if (has('board-wipe')) bonus += traits.wipeBias * 2.2;
      if (has('counterspell')) bonus += traits.counterBias * 2;
      breakdown.archetype += bonus;
    } else if (action.kind === 'chooseTargets') {
      // Player targets for damage, discard or drain: hunt the wounded, or
      // the leader, or (opportunist) anyone but the leader.
      for (const pick of action.picks || []) {
        if (!(pick instanceof U.Player) || pick === player) continue;
        breakdown.archetype += traits.lowLifeHunt * woundedRatio(pick) * 1.2;
        if (leader && pick === leader.o) breakdown.archetype += traits.focusLeader * 0.8;
      }
    }
  }

  function crewCardBonus(member, def) {
    const roles = inferCardSemantics(def).roles;
    const score = roles.reduce((sum, role) => sum + (member.roles[role] || 0), 0);
    return Math.min(8, score + (member.specialty(def, textOf(def)) ? 4 : 0));
  }

  function crewScore(member, view, action, profile, breakdown) {
    const { game, player } = PRIVATE_VIEWS.get(view);
    const mode = styleSkillMode(game, player, view, profile);
    if (action.kind === 'cast') {
      const { def, commander } = action.card;
      const roles = inferCardSemantics(def).roles;
      let score = crewCardBonus(member, def);
      if (mode === 'SETUP' && (commander || roles.includes('ramp') || roles.includes('mana-rock'))) score += 2;
      if (mode === 'RECOVER' && roles.some(role => ['lifegain', 'protection', 'single-target-removal', 'counterspell'].includes(role))) score += 4;
      if (mode === 'FINISH' && roles.some(role => ['finisher', 'combat-trick', 'anthem', 'direct-damage'].includes(role))) score += 4;
      return score;
    }
    if (action.kind === 'activate') {
      // Only boost activations already worth taking in this position.
      if (Object.values(breakdown).reduce((sum, value) => sum + value, 0) <= 0) return 0;
      return Math.max(0, crewCardBonus(member, action.entry.card.def)) * 0.25;
    }
    if (action.kind !== 'declareAttackers') return 0;
    const attacks = action.assignments || [];
    if (mode === 'RECOVER') return attacks.length ? -2 : 2;
    const committed = new Map();
    let score = 0;
    for (const { card, target } of attacks) {
      const defender = MTG.defendingPlayerV92(target);
      if (!defender) continue;
      const hit = assessNextAttack(game, player, card, target, styleCombat(view), committed);
      if (!hit.dealsDamage || hit.freeBlock) continue;
      if (mode === 'FINISH') score += 2;
      if (member.plan === 'AIR_RAID' && !hit.blockable) score += 2;
      if (member.plan === 'EQUIP' && card.attachments?.some(id => game.byIid(id)?.hasSub('Equipment'))) score += 3;
      if (member.plan === 'INFECT' && hit.expectedPoison > 0) score += Math.min(5, 1 + (defender.poison || 0));
    }
    return Math.min(score, 12);
  }

  function applyStyleSkillScore(view, action, profile, q, breakdown) {
    const privateData = PRIVATE_VIEWS.get(view);
    const game = privateData.game, player = privateData.player;
    const skill = styleSkillFor(player);
    applyCoreArchetypeScore(view, action, profile, q, breakdown);
    const crew = MTG.COMMAND_ZONE_CREW[MTG.getAIBaseStyle(player.aiStyle)];
    if (crew) breakdown.crewPlan = crewScore(crew, view, action, profile, breakdown);
    const custom = MTG.AI_STYLES?.[player.aiStyle]?.custom;
    if ((custom || crew) && action.kind === 'cast') {
      if (custom) {
        const roles = inferCardSemantics(action.card.def).roles;
        breakdown.customSkill = roles.reduce((sum, role) => sum + (skill.roleBonuses[role] || 0), 0);
      }
      // Josh already applies its reserve in the inherited value-engine policy.
      if (skill.baseStyle !== 'josh' && skill.reserveMana > 0 && game.turnPlayer === player && game.phase === 'main1') {
        const heldInteraction = player.hand.some(card => card !== action.card && inferCardSemantics(card.def).roles
          .some(role => ['counterspell', 'single-target-removal', 'protection'].includes(role)));
        const cost = game.spellCost(player, action.card, Object.assign({}, action.alt || {}, { from: action.from }));
        const spend = (cost.generic || 0) + (cost.pips || []).length;
        if (heldInteraction && availableManaEstimate(game, player) - spend < skill.reserveMana) {
          breakdown[custom ? 'customSkill' : 'crewPlan'] -= 5.5;
        }
      }
    }
    if (crew) return;
    if (skill && MTG.getAIBaseStyle(player.aiStyle) === 'jimmy') {
      applyJimmyAggroScore(view, action, profile, q, breakdown);
      return;
    }
    if (skill && MTG.getAIBaseStyle(player.aiStyle) === 'rachel') {
      applyRachelBalancedScore(view, action, profile, q, breakdown);
      return;
    }
    if (skill && MTG.getAIBaseStyle(player.aiStyle) === 'post') {
      applyPostOpportunistScore(view, action, profile, q, breakdown);
      return;
    }
    if (skill && MTG.getAIBaseStyle(player.aiStyle) === 'olivia') {
      applyOliviaSaboteurScore(view, action, profile, q, breakdown);
      return;
    }
    if (!skill || MTG.getAIBaseStyle(player.aiStyle) !== 'josh') return;
    const mode = styleSkillMode(game, player, view, profile);
    breakdown.valueEngine = 0;
    if (action.kind === 'cast') {
      const card = action.card;
      const sem = inferCardSemantics(card.def);
      const cost = game.spellCost(player, card, Object.assign({}, action.alt || {}, { from: action.from }));
      const spend = (cost.generic || 0) + (cost.pips || []).length;
      const engineCard = sem.roles.includes('engine') || sem.roles.includes('card-draw');
      if (sem.roles.includes('engine')) breakdown.valueEngine += 4.5;
      if (sem.roles.includes('card-draw')) breakdown.valueEngine += 3;
      if (sem.roles.includes('card-selection')) breakdown.valueEngine += 1.5;
      if ((sem.roles.includes('ramp') || sem.roles.includes('mana-rock')) && mode === 'SETUP') breakdown.valueEngine += 3;
      if (sem.roles.includes('protection')) breakdown.valueEngine += mode === 'SHIELDS_UP' ? 5 : 2;
      if (sem.roles.includes('single-target-removal')) {
        const best = bestRemovalCandidate(game, player, card, action.alt);
        const promised = game.diplomacyRequiredRemovalTarget && game.diplomacyRequiredRemovalTarget(player, card);
        if (!promised && (!best || best.score < 6.5) && mode !== 'SHIELDS_UP') breakdown.valueEngine -= 7;
        else if (mode === 'SHIELDS_UP') breakdown.valueEngine += 4;
      }
      if (sem.roles.includes('counterspell') && mode === 'SHIELDS_UP') breakdown.valueEngine += 4;
      if ((sem.roles.includes('finisher') || sem.roles.includes('combo-piece')) && mode === 'SETUP' && !engineCard) breakdown.valueEngine -= 3;
      if (sem.roles.includes('creature') && !engineCard && !sem.roles.includes('ramp') && mode === 'SETUP') breakdown.valueEngine -= 1.5;
      const heldInteraction = (player.hand || []).some(held => held !== card && inferCardSemantics(held.def).roles
        .some(role => ['counterspell', 'single-target-removal', 'protection'].includes(role)));
      const available = availableManaEstimate(game, player);
      const reserve = Math.min(skill.reserveMana, available);
      if (heldInteraction && game.turnPlayer === player && game.phase === 'main1' && available - spend < reserve) {
        breakdown.valueEngine -= mode === 'SHIELDS_UP' ? 10 : 5.5;
      }
      const instantSpeed = card.is('Instant') || card.kw('flash');
      if (instantSpeed && game.phase === 'end' && game.turnPlayer !== player && !game.stack.length &&
        (engineCard || sem.roles.includes('card-selection') || sem.roles.includes('token-maker'))) breakdown.valueEngine += 3;
      if (mode === 'CLOSE' && sem.roles.includes('finisher')) breakdown.valueEngine += 5;
    } else if (action.kind === 'activate') {
      const entry = action.entry;
      const sem = inferCardSemantics(entry.card.def);
      const label = String(entry.label || entry.ability && entry.ability.label || '').toLowerCase();
      const repeatableValue = sem.roles.includes('engine') || sem.roles.includes('card-draw') ||
        /draw|vuci|karta|token|investigate|clue|treasure|untap/.test(label);
      if (repeatableValue) breakdown.valueEngine += mode === 'SHIELDS_UP' ? 2 : 3.5;
      if (repeatableValue && game.phase === 'end' && game.turnPlayer !== player && !game.stack.length) breakdown.valueEngine += 4;
    } else if (action.kind === 'pass' || action.kind === 'done') {
      const heldInteraction = (player.hand || []).some(card => inferCardSemantics(card.def).roles
        .some(role => ['counterspell', 'single-target-removal', 'protection'].includes(role)));
      if (heldInteraction && game.turnPlayer === player && game.phase === 'main1' && availableManaEstimate(game, player) >= 2) {
        breakdown.valueEngine += mode === 'SHIELDS_UP' ? 8 : 4.5;
      }
    } else if (action.kind === 'declareAttackers') {
      const assignments = action.assignments || [];
      const hitsMonarch = assignments.some(item => {
        const defender = MTG.defendingPlayerV92(item.target);
        return defender && game.monarch === defender;
      });
      if (mode === 'SETUP') breakdown.valueEngine -= assignments.length * 9;
      else if (mode === 'VALUE') breakdown.valueEngine -= assignments.length * 4;
      else if (mode === 'CLOSE') breakdown.valueEngine += assignments.length * 4;
      if (hitsMonarch) breakdown.valueEngine += 8;
      const untappedAfter = game.creatures(player).filter(card => !card.tapped && !assignments.some(item => item.card === card)).length;
      if (assignments.length && untappedAfter === 0 && mode !== 'CLOSE') breakdown.valueEngine -= 3;
    } else if (action.kind === 'declareBlockers') {
      breakdown.valueEngine += (action.assignments || []).length * (mode === 'SHIELDS_UP' ? 2 : 0.7);
    } else if (action.kind === 'chooseTargets' && q && q.aiHint && /removal|damage|destroy|exile|bounce|counter/i.test(q.aiHint.goal || '')) {
      for (const target of action.picks || []) {
        if (!(target instanceof U.CardInst) || target.ctrl === player) continue;
        const sem = inferCardSemantics(target.def);
        if (sem.roles.includes('engine') || sem.roles.includes('combo-piece') || sem.roles.includes('card-draw')) breakdown.valueEngine += 3;
      }
    }
  }

  function estimateInteractionRisk(view, targetId) {
    const row = getPlayerRow(view, targetId);
    if (!row) return 0;
    const profile = MTG.getDeckAIProfile(row.deckId);
    const density = profile && profile.interactionDensity || 0.08;
    const colorFactor = row.colors.includes('U') ? 1.2 : row.colors.some(color => ['W', 'B', 'R'].includes(color)) ? 0.8 : 0.45;
    return clamp(row.openMana * 0.55 + row.handCount * density * 2.2 + colorFactor, 0, 8);
  }
  MTG.estimateBotInteractionRisk = estimateInteractionRisk;

  function boardValueFor(game, player) {
    return game.bf().filter(card => card.ctrl === player).reduce((sum, card) => sum + permanentGameValue(game, card, player), 0);
  }

  function bestRemovalCandidate(game, player, card, alt) {
    let specs;
    try { specs = game.spellTargetSpecs ? game.spellTargetSpecs(card, alt || {}) : (typeof card.def.targets === 'function' ? card.def.targets(game, card, alt || {}) : card.def.targets); }
    catch (error) { return null; }
    let enters = null;
    if ((!specs || !specs.length) && !card.is('Instant') && !card.is('Sorcery')) {
      // A permanent chooses its ETB targets after resolving, not while being
      // cast. Its spell target list is therefore correctly empty, but that
      // must not hide a useful removal trigger from the local cast evaluator.
      specs = [];
      for (const trigger of (card.def.triggers || []).filter(trigger => trigger.on === 'etb')) {
        const removal = (typeof trigger.targets === 'function' ? trigger.targets(game, card, { card }) : trigger.targets || [])
          .filter(spec => ['removal', 'damage', 'bounce', 'debuff'].includes(spec.aiHint?.goal));
        if (removal.length && !specs.length) enters = trigger;
        specs.push(...removal);
      }
    }
    if (!specs || !specs.length) return null;
    const legal = game.legalTargets(specs[0], card, player);
    const candidates = legal.filter(target => target instanceof U.CardInst && (target.ctrl !== player || persecutorExitValue(game,target,player)>0));
    if (!candidates.length) return null;
    const compiledDamage = (card.def.oracleImplementation || []).find(operation =>
      operation.kind === 'spell-damage' && operation.what !== 'each opponent');
    // A destroy removes nothing that is indestructible, whether the card says
    // "destroy" in its hint, its prompt or only in its printed text.
    const destroys = choiceDestroys(game, player, {
      src: card, spec: specs[0], aiHint: specs[0].aiHint, prompt: specs[0].prompt, candidates: legal,
      ...(enters ? { effectText: enters.desc || enters.name || 'enters' } : { so: { kind: 'spell' }, targetStep: 1, targetSteps: specs.length }),
    });
    const best = candidates.map(target => {
      let score = permanentGameValue(game, target, player) * (target.ctrl === player ? -1 : 1);
      if (destroys && survivesDestroy(target, enters?.desc || card.def.oracle)) score = Number.NEGATIVE_INFINITY;
      if (compiledDamage && target.is('Creature') && damageProtectionSaves(target)) {
        // A damage spell cannot claim a lethal-removal bonus against a shield,
        // regeneration shield or indestructible creature. Keep a tiny chip
        // value so special damage payoffs may still reason about it, but make
        // an otherwise dead removal cast lose to holding the card.
        score = Math.min(score * 0.08, 1);
      } else if (compiledDamage && compiledDamage.n !== 'X' && Number.isFinite(Number(compiledDamage.n))) {
        // Three damage at a six-toughness creature removes nothing. The bot
        // used to value the target, not the kill, and spent its burn on
        // exactly the creatures it could not answer.
        const amount = Number(compiledDamage.n);
        const survives = target.is('Creature')
          ? Math.max(0, Number(target.toughness || 0) - Number(target.damage || 0)) > amount
          : target.is('Planeswalker') ? Number(target.counters && target.counters.loyalty || 0) > amount : false;
        if (survives) score = Math.min(score * 0.08, 1);
      }
      if (!enters && score > 0) score = removalValue(game, player, target, card, score);
      // Casting and choosing the target must budget the same Blight payment
      // as the later Ward prompt, including lethal damage on our recipient.
      if (wardOf(target)?.blight) score += wardTargetAdjustment(game, player, target, {
        src: card, so: { kind: 'spell' }, aiHint: specs[0].aiHint,
      });
      return { target, score };
    })
      .sort((a, b) => b.score - a.score || a.target.iid - b.target.iid)[0];
    return best && Number.isFinite(best.score) ? best : null;
  }

  // "Destroy target creature. Scry 1." with only indestructible creatures to
  // aim at destroys nothing; the rider is not worth the card and the mana.
  function destroySpellRemovesNothing(game, player, card, alt) {
    if (!card.is('Instant') && !card.is('Sorcery')) return false;
    let specs;
    try { specs = game.spellTargetSpecs(card, alt || {}, player) || []; } catch (error) { return false; }
    const spec = specs[0];
    if (specs.length !== 1 || spec.upTo || spec.min === 0) return false;
    const legal = game.legalTargets(spec, card, player);
    const hostile = legal.filter(target => target instanceof U.CardInst && target.ctrl !== player);
    if (!hostile.length || hostile.some(target => !survivesDestroy(target, card.def.oracle))) return false;
    return choiceDestroys(game, player, { src: card, spec, aiHint: spec.aiHint, prompt: spec.prompt, candidates: legal,
      so: { kind: 'spell' }, targetStep: 1, targetSteps: 1 });
  }

  // "Destroy target artifact or creature with mana value X": an X is worth
  // what it lets the effect choose. The largest X is not the best one, and an
  // X whose only object is indestructible buys nothing. null when the targets
  // of this choice do not depend on X.
  function xBoundTargetValue(game, player, q, x) {
    if (!Array.isArray(q?.preferredXValues) || !q.preferredXValues.length) return null;
    const card = q.card || q.aiHint?.card, ability = q.aiHint?.ability || null;
    if (!(card instanceof U.CardInst)) return null;
    let specs;
    try {
      specs = ability ? typeof ability.targets === 'function' ? ability.targets(game, card, { player }) : ability.targets
        : game.spellTargetSpecs(card, { xVal: x }, player);
    } catch (error) { return null; }
    if (!Array.isArray(specs) || !specs.some(spec => typeof spec.bindOracleContext === 'function')) return null;
    const bind = (spec, value) => typeof spec.bindOracleContext === 'function'
      ? spec.bindOracleContext({ g: game, src: card, you: player, x: value }) : spec;
    // "X target lands" wants its X large: only where X limits what may be
    // chosen, not how many, does its worth lie in the object chosen.
    if (specs.some(spec => (bind(spec, x).count ?? 1) !== (bind(spec, x + 1).count ?? 1))) return null;
    let total = 0, destroys = false;
    for (const spec of specs) {
      const bound = bind(spec, x);
      const legal = game.legalTargets(bound, card, player);
      const choice = { src: card, spec: bound, aiHint: bound.aiHint, prompt: bound.prompt, candidates: legal,
        ...(ability ? { ability } : { so: { kind: 'spell' } }) };
      if (choiceDestroys(game, player, choice)) destroys = true;
      const best = legal.reduce((value, target) => Math.max(value, targetValue(game, player, target, choice)), -Infinity);
      if (best >= 0) total += best;
      else if (!(bound.upTo || bound.min === 0)) return destroys ? -20 - x * 0.2 : null;
    }
    // Other effects keep the plain rule for X; a destroy is the one that an
    // indestructible permanent turns into nothing.
    return destroys ? total - x * 0.3 : null;
  }

  function publicVoteCount(q, key) {
    const revealed = q && q.aiHint && q.aiHint.revealedVotes || [];
    return revealed.filter(vote => vote.key === key).length;
  }

  function recoveryValue(player, limit) {
    return (player && player.graveyard || []).map(card => cardDefinitionValue(card.def))
      .sort((a, b) => b - a).slice(0, limit).reduce((sum, value) => sum + value, 0);
  }

  function handRefreshValue(player, useKnownCards) {
    if (!player) return 0;
    const count = player.hand.length;
    const quantity = Math.max(0, 7 - count) * 1.35;
    if (!useKnownCards || !count) return quantity;
    const quality = player.hand.reduce((sum, card) => sum + cardDefinitionValue(card.def), 0) / count;
    // Sail dopušta odbijanje wheela, pa dobra puna ruka nikad nije negativna.
    return Math.max(0, quantity + Math.max(0, 2.7 - quality) * Math.min(count, 5) * 0.45);
  }

  function erestorVoteAdjustment(game, voter, optionKey, q) {
    if (!q || !q.aiHint || q.aiHint.secret) return 0;
    const revealed = q.aiHint.revealedVotes || [];
    let score = 0;
    for (const erestor of game.bf().filter(card => card.name === 'Erestor of the Council')) {
      if (!erestor.ctrl || erestor.ctrl === voter) continue;
      const controllerVote = revealed.find(vote => vote.playerId === erestor.ctrl.idx);
      if (!controllerVote) continue;
      // Pokloni sebi Treasure kada se može pratiti Erestorov javni glas, ali
      // uračunaj i scry koji dobija njegov kontrolor ako glasamo drugačije.
      score += controllerVote.key === optionKey ? 2.35 : -0.65;
    }
    return score;
  }

  function tacticalVoteScore(game, voter, option, q) {
    const hint = q && q.aiHint || {};
    const src = hint.src;
    const owner = hint.forWhom || src && src.ctrl;
    const key = String(option && option.key);
    const isOwner = owner === voter;
    const ownerThreat = owner && !isOwner ? clamp(playerThreatForGame(game, voter, owner) / 25, 0.75, 1.45) : 1;
    const ownerUtility = value => isOwner ? value : -value * ownerThreat;
    let score = 0;

    switch (src && src.name) {
      case 'Galadriel, Elven-Queen': {
        const ring = owner && owner.emblems && owner.emblems.find(emblem => emblem.ring);
        const creatures = owner ? game.creatures(owner) : [];
        const dominion = creatures.length ? 4.2 + Math.min(3, ring && ring.level || 0) * 0.75 : 1.2;
        const guidance = owner ? (owner.hand.length <= 3 ? 3.5 : owner.hand.length >= 7 ? 1.8 : 2.7) : 2.7;
        score += ownerUtility(key === 'dominion' ? dominion : guidance);
        break;
      }
      case 'Plea for Power':
        score += ownerUtility(key === 'time' ? 13 : 6.8);
        break;
      case 'Elrond of the White Council': {
        const ownerCreatures = owner ? game.creatures(owner) : [];
        if (key === 'aid') {
          score += ownerUtility(ownerCreatures.length * 1.45 + (ownerCreatures.some(card => card.commander) ? 0.8 : 0));
        } else if (!isOwner) {
          const mine = game.creatures(voter);
          if (mine.length) {
            const cheapestGift = Math.min(...mine.map(card => permanentGameValue(game, card, voter)));
            // Promjena kontrole je i gubitak resursa birača i dobitak vlasnika
            // Elronda. Bez stvorenja Fellowship je zato pravi "prazan" glas.
            score -= cheapestGift * 0.95;
            score -= cheapestGift * 0.65 * ownerThreat;
          }
        }
        break;
      }
      case 'Círdan the Shipwright': {
        const target = game.players.find(player => String(player.idx) === key);
        if (!target) break;
        if (target === voter) {
          score += 3.1; // garantovana karta i zaštita od slučajnog nultog glasa
        } else {
          const threat = clamp(playerThreatForGame(game, voter, target) / 20, 0.65, 1.6);
          score -= 2.4 * threat;
          const bestPermanent = voter.hand.filter(card => card.is('Land') || card.is('Creature') || card.is('Artifact') || card.is('Enchantment') || card.is('Planeswalker'))
            .map(card => cardDefinitionValue(card.def)).sort((a, b) => b - a)[0] || 0;
          // Sa pravom bombom ima smisla riskirati nula glasova i besplatan
          // permanent; inače je samoglas najstabilnija vrijednost.
          score += Math.max(0, bestPermanent - 7.5) * 0.75;
        }
        break;
      }
      case 'Sail into the West': {
        const returnSelf = recoveryValue(voter, 2) * 0.78;
        const embarkSelf = handRefreshValue(voter, true);
        score += key === 'return' ? returnSelf : embarkSelf;
        if (!isOwner && owner) {
          const returnOwner = recoveryValue(owner, 2) * 0.72;
          const embarkOwner = handRefreshValue(owner, false);
          score -= (key === 'return' ? returnOwner : embarkOwner) * 0.72 * ownerThreat;
        }
        break;
      }
      case 'Travel Through Caradhras': {
        const already = publicVoteCount(q, key);
        const passValue = owner ? Math.max(1.4, 4.5 - game.lands(owner).length * 0.28 - already * 0.45) : 3;
        const graveValues = (owner && owner.graveyard || []).map(card => cardDefinitionValue(card.def)).sort((a, b) => b - a);
        const minesValue = graveValues[already] || 0;
        score += ownerUtility(key === 'pass' ? passValue : minesValue);
        break;
      }
      default: {
        const preferred = hint.aiPick && hint.aiPick(voter);
        if (preferred !== undefined) score += key === String(preferred) ? 3 : 0;
        else {
          const label = String(option && option.label || '').toLowerCase();
          if (/draw|vuci|karta|token|counter|mana/.test(label)) score += isOwner ? 1.5 : -1.5;
        }
      }
    }

    score += erestorVoteAdjustment(game, voter, key, q);
    return round(score);
  }
  MTG.scoreBotVoteOption = tacticalVoteScore;
  MTG.pickBotVoteOption = function (game, voter, q) {
    const options = (q && q.options || []).slice();
    if (!options.length) return null;
    const ranked = options.map(option => ({ option, score: tacticalVoteScore(game, voter, option, q) }))
      .sort((a, b) => b.score - a.score || String(a.option.key).localeCompare(String(b.option.key)));
    const view = MTG.createBotPlayerView(game, voter.idx, q);
    return pickWeightedVote(ranked, defaultSeed(game, view, voter.idx)).chosen.option.key;
  };

  // Kad je pobjeda već na stolu, svaka dodatna kopija, token ili "value" potez
  // je samo odugovlačenje. Rezultat se pamti po viewu jer je view zamrznut
  // snapshot jedne odluke.
  const LETHAL_NOW_CACHE = new WeakMap();
  function lethalAttackReady(game, player) {
    // Ovo je pravilo o tempu i doživljaju partije, ne o ispravnosti poteza:
    // kad je pobjeda već na stolu, čovjek ne treba gledati još pet "value"
    // poteza. Zato vrijedi samo u partiji koja se zaista igra pred igračem;
    // headless dokazi i test matrice i dalje bacaju sve što je legalno.
    if (!game.paced) return null;
    if (game.turnPlayer !== player || game.phase !== 'main1') return null;
    if (game.stack.length) return null;
    if (game.untilEffects.some(effect => effect.kind === 'preventAllCombat')) return null;
    if (player.turnState && player.turnState.reachedDeclareAttackers) return null;
    const eligible = game.creatures(player).filter(card => !card.tapped && (!card.sick || card.kw('haste')) &&
      !card.cur.cantAttack && game.canAttackAtAll(card));
    if (!eligible.length) return null;
    const legal = new Map(eligible.map(card => [card, game.legalDeclarationAttackTargets(card)]));
    for (const opponent of player.opponents(game)) {
      if (game.diplomacyAttackBlocked?.(player, opponent) || game.canLoseGame && !game.canLoseGame(opponent)) continue;
      // A declaration requiring an attack tax or a companion is not a
      // guaranteed finish. Leave mana and sequencing choices to the planner.
      const attackers = eligible.filter(card => legal.get(card).includes(opponent) && game.attackTargetIsFree(card, opponent));
      if (!attackers.length || !game.attackGroupLegal(attackers)) continue;
      const blockers = game.creatures(opponent).filter(availableToBlock);
      const defense = survivalBlocks(game, opponent, attackers, blockers);
      if (defense.outcome.lethal) return opponent;
    }
    return null;
  }
  function lethalAttackReadyCached(view, game, player) {
    if (!LETHAL_NOW_CACHE.has(view)) {
      let victim = null;
      try { victim = lethalAttackReady(game, player); } catch (error) { victim = null; }
      LETHAL_NOW_CACHE.set(view, victim);
    }
    return LETHAL_NOW_CACHE.get(view);
  }
  MTG.botLethalAttackReady = lethalAttackReady;

  // ---- Modal spells ------------------------------------------------------
  // Modovi su do sada padali na generički "ima riječ destroy → 2 boda", pa je
  // bot birao prvi ponuđeni mod. Poslije vlastitog wipea je zato ponovo birao
  // "uništi sva stvorenja" nad praznom tablom umjesto artefakata.
  const MODE_SWEEP_TYPES = [
    [/artifacts?[^.]*\benchantments?|enchantments?[^.]*\bartifacts?/i,
      card => !card.is('Land') && (card.is('Artifact') || card.is('Enchantment'))],
    [/\bartifacts?\b/i, card => card.is('Artifact') && !card.is('Land')],
    [/\benchantments?\b/i, card => card.is('Enchantment')],
    [/\bplaneswalkers?\b/i, card => card.is('Planeswalker')],
    [/\bnon-?dragons?\b/i, card => card.is('Creature') && !card.hasSub('Dragon')],
    [/\bdragons?\b/i, card => card.is('Creature') && card.hasSub('Dragon')],
    [/\bcreatures?\b/i, card => card.is('Creature')],
    [/\btokens?\b/i, card => card.isToken],
    [/\blands?\b/i, card => card.is('Land')],
  ];

  function destroyKindMatcher(kind) {
    if (!kind) return null;
    if (kind === 'dragons') return card => card.is('Creature') && card.hasSub('Dragon');
    if (kind === 'nondragons') return card => card.is('Creature') && !card.hasSub('Dragon');
    if (kind === 'creatures') return card => card.is('Creature');
    if (kind === 'artifacts') return card => card.is('Artifact') && !card.is('Land');
    if (kind === 'enchantments') return card => card.is('Enchantment');
    if (kind === 'planeswalkers') return card => card.is('Planeswalker');
    if (kind === 'artifactsEnchantments') return card => !card.is('Land') && (card.is('Artifact') || card.is('Enchantment'));
    return null;
  }

  function modeManaValueFilter(label) {
    const atMost = /(?:mv|mana value)\s*(?:≤|<=|<)\s*(\d+)/i.exec(label) ||
      /(?:mv|mana value)\s*(\d+)\s*or less/i.exec(label);
    if (atMost) { const n = Number(atMost[1]); return card => card.mv <= n; }
    const atLeast = /(?:mv|mana value)\s*(?:≥|>=|>)\s*(\d+)/i.exec(label) ||
      /(?:mv|mana value)\s*(\d+)\s*or greater/i.exec(label);
    if (atLeast) { const n = Number(atLeast[1]); return card => card.mv >= n; }
    return null;
  }

  // Vrijednost masovnog moda = ono što odnosi protivnicima minus ono što odnosi
  // meni. Mod koji ne pogađa ništa vrijedi nula, pa gubi od svakog korisnog.
  function modeSweepRemoves(game, player, option) {
    const label = String(option && option.label || '');
    const meta = option || {};
    // Native modal labels can omit "target" even though the mode carries
    // target specs (e.g. Destroy Evil or Casualties of War).
    if (typeof meta.targets === 'function' || meta.targets?.length) return null;
    let matcher = destroyKindMatcher(meta.destroyKind);
    if (!matcher) {
      const sweepVerb = /\b(destroy|exile|sacrifice|bounce|wipe|return)\b/i.test(label);
      const singleTarget = /\btarget\b/i.test(label);
      const group = /\b(?:all|each|creatures|artifacts|enchantments|planeswalkers|dragons|tokens|lands)\b/i.test(label);
      if (!sweepVerb || singleTarget || !group) return null;
      const entry = MODE_SWEEP_TYPES.find(([pattern]) => pattern.test(label));
      if (!entry) return null;
      matcher = entry[1];
    }
    const mvFilter = modeManaValueFilter(label);
    return permanent => matcher(permanent) && (!mvFilter || mvFilter(permanent)) &&
      !(/\bnontoken\b/i.test(label) && permanent.isToken) &&
      !(/\btokens?\b/i.test(label) && !/\bnontoken\b/i.test(label) && !permanent.isToken) &&
      !(/you (?:don't|do not) control/i.test(label) && permanent.ctrl === player) &&
      !(/destroy/i.test(label) && (permanent.kw('indestructible') || permanent.counters?.shield > 0 ||
        (permanent.regenShield > 0 && !/can(?:not|'t) be regenerated/i.test(label))));
  }

  function modeSweepValue(game, player, option) {
    const removes = modeSweepRemoves(game, player, option);
    return removes ? sweepModeImpact(game, player, [removes]).modeScore : null;
  }
  MTG.botModeSweepValue = modeSweepValue;
  MTG.botChooseSweepModes = function (game, player, q) {
    const options = q.options || [];
    if (!options.length || options.length > 8 || q.repeats) return null;
    const farewell = q.aiHint?.kind === 'farewellModes';
    const matchers = options.map(option => farewell ? farewellModeRemoves(option) : modeSweepRemoves(game, player, option));
    const graveyardMode = option => farewell ? Number(option.key) === 3 : /exile all graveyards/i.test(option.label);
    if (matchers.some((matcher, i) => !matcher && !graveyardMode(options[i]))) return null;
    const min = q.type === 'chooseOption' ? 1 : (q.min ?? 1);
    const max = q.type === 'chooseOption' ? 1 : (q.max ?? 1);
    const threatened = wipeCombatLoss(game, player, () => false);
    let best = null;
    for (let mask = 1; mask < (1 << options.length); mask++) {
      const indices = options.map((_, i) => i).filter(i => mask & (1 << i));
      if (indices.length < min || indices.length > max) continue;
      let score = sweepModeImpact(game, player, indices.map(i => matchers[i]), threatened).modeScore;
      if (indices.some(i => graveyardMode(options[i]))) {
        const own = player.graveyard.reduce((sum, card) => sum + cardDefinitionValue(card.def), 0);
        const enemy = player.opponents(game).reduce((sum, opponent) => sum +
          opponent.graveyard.reduce((s, card) => s + cardDefinitionValue(card.def), 0), 0);
        score += enemy - own * 1.4;
      }
      if (!best || score > best.score) best = { score, keys: indices.map(i => options[i].key) };
    }
    return best?.keys || null;
  };

  function manaColorsForDevelopment(card) {
    const colors = new Set(card.def.producesColors || []);
    const basics = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };
    for (const type of card.cur?.subtypes || card.def.subtypes || []) if (basics[type]) colors.add(basics[type]);
    const abilities = Array.isArray(card.def.mana) ? card.def.mana : [card.def.mana];
    for (const ability of abilities) for (const option of Array.isArray(ability?.produce) ? ability.produce : []) {
      for (const color of ['W', 'U', 'B', 'R', 'G', 'C']) if (option[color] > 0) colors.add(color);
    }
    return colors;
  }

  function landColorDevelopmentValue(game, player, land) {
    // Basic lands used to tie regardless of the spells stranded in hand or
    // the command zone. Count durable sources, including tapped ones, so a
    // second required white pip beats a seventh Forest in a green/white deck.
    const supplied = {};
    for (const card of game.bf()) if (card.ctrl === player && !card.cur?.abilitiesDisabled) {
      for (const color of manaColorsForDevelopment(card)) supplied[color] = (supplied[color] || 0) + 1;
    }
    const needed = Object.fromEntries((player.colorIdentity || []).map(color => [color, 1]));
    for (const card of [...player.hand, ...player.command]) {
      if (card.is('Land')) continue;
      const pips = {};
      for (const pip of U.parseCost(card.def.cost || '').pips || []) {
        if (pip.length === 1) pips[pip[0]] = (pips[pip[0]] || 0) + 1;
      }
      for (const [color, count] of Object.entries(pips)) needed[color] = Math.max(needed[color] || 0, count);
    }
    return Math.max(0, ...[...manaColorsForDevelopment(land)].map(color =>
      needed[color] > (supplied[color] || 0) ? 2.5 : 0));
  }

  // Estimate only printed tap abilities. No speculative zone changes, ETB
  // choices or consumption of mana while comparing the legal land drops.
  function landDropSources(land, player) {
    const abilities = Array.isArray(land.def.mana) ? land.def.mana : [land.def.mana];
    const sources = [];
    for (const m of abilities) {
      if (!m?.cost?.tap || m.cond || m.restrict || Object.keys(m.cost).some(k => k !== 'tap')) continue;
      let produce = m.produce;
      if (!Array.isArray(produce) && /any color in your commander['’]s color identity/i.test(land.def.oracle)) {
        produce = (player.colorIdentity || []).map(color => ({[color]: 1}));
      }
      if (Array.isArray(produce) && produce.length) sources.push({card: land, m, produce, extraCost: m.cost});
    }
    return sources;
  }

  function landDropPlan(game, player, q) {
    const scores = new Map();
    if (new Set(q.lands.map(c => c.def)).size < 2) return scores;
    const inPlay = game.lands(player);
    const options = [];
    for (const land of q.lands) {
      const bounce = /return (?:an?|one) (untapped )?(non-Lair )?(land|Plains|Island|Swamp|Mountain|Forest) you control/i.exec(land.def.oracle);
      if (bounce && !inPlay.some(c => (!bounce[1] || !c.tapped) && (!bounce[2] || !c.hasSub('Lair')) &&
          (bounce[3] === 'land' || c.hasSub(bounce[3])))) {
        // This land would bounce itself or be sacrificed. Check even
        // when every other choice also enters tapped.
        scores.set(land, -4);
        continue;
      }
      options.push({land, sources: landDropSources(land, player), tapped: !!land.def.entersTapped, bounce});
    }
    const ready = options.filter(({land, tapped, sources}) => !tapped && sources.length &&
      (!land.is('Creature') || land.kw('haste')));
    if (!ready.length) return scores;
    const playable = new Set((q.casts || []).filter(entry => !entry.alt?.altCostStr).map(entry => entry.card));
    let best = 0;
    // Only differentiate drops that unlock a new payment. The real solver
    // handles floating mana, repeated pips, restrictions and commander tax.
    for (const card of [...player.command, ...player.hand.slice(0, 12)]) {
      if (playable.has(card) || card.is('Land') || !card.def.cost) continue;
      const castOpts = {from: card.zone};
      const cost = game.spellCost(player, card, castOpts);
      if (cost.x) continue;
      const instant = card.is('Instant') || card.kw('flash');
      const hold = instant && inferCardSemantics(card.def).roles.some(role => HELD_ANSWER_ROLES.includes(role));
      if (!hold && (!game.canCastTiming(player, card, castOpts) ||
          (card.def.castCond && !card.def.castCond(game, player, card, castOpts)))) continue;
      if (!hold && !game.canChooseTargets(game.spellTargetSpecs(card, castOpts, player), card, player,
          {x: 0, so: {x: 0, castOpts}})) continue;
      const context = {card, castOpts};
      const sources = game.manaSources(player, context, {includeRestricted: true});
      const canPay = extra => game.canPayMana(player, cost, context, {
        manaSourcesV66: sources.concat(extra).map(source => ({...source})),
        reservedLife: cost.lifeCost || 0,
      });
      if (canPay([])) continue;
      const value = hold ? 3.6 : 4 + Math.min(1.5, (cost.generic + cost.pips.length) * 0.3);
      for (const opt of ready) {
        if ((scores.get(opt.land) || 0) >= value || !canPay(opt.sources)) continue;
        scores.set(opt.land, value);
        best = Math.max(best, value);
      }
    }
    // A quiet turn is the cheapest time to pay for a tapped dual. Keep
    // the untapped land for the following turn. A bounce land would undo
    // that development and can even return itself on an empty battlefield.
    if (!best) for (const opt of options) {
      if (opt.tapped && !opt.bounce && opt.sources.length) scores.set(opt.land, 1.4);
    }
    return scores;
  }

  // The castable spells in hand that `budget` mana deploys this main phase,
  // picked greedily by value per mana. Instant-speed answers stay held, and X
  // spells are left out because their value depends on the X paid.
  function handDeployment(game, player, q, budget) {
    const cheapest = new Map();
    for (const entry of q.casts || []) {
      const card = entry.card;
      if (entry.from !== 'hand' || card.is('Land')) continue;
      const instant = card.is('Instant') || (card.def.kws || []).includes('flash');
      if (instant && inferCardSemantics(card.def).roles.some(role => HELD_ANSWER_ROLES.includes(role))) continue;
      let cost;
      try { cost = game.spellCost(player, card, Object.assign({}, entry.alt || {}, { from: entry.from })); } catch (error) { continue; }
      if (cost.x) continue;
      const spend = (cost.generic || 0) + (cost.pips || []).length;
      if (!cheapest.has(card) || spend < cheapest.get(card)) cheapest.set(card, spend);
    }
    const options = [...cheapest].map(([card, spend]) => ({ spend, value: cardDefinitionValue(card.def) + Math.min(5, spend * 0.35) }))
      .filter(option => option.value > 0)
      .sort((a, b) => b.value / Math.max(1, b.spend) - a.value / Math.max(1, a.spend) || b.value - a.value);
    let left = budget, value = 0, count = 0;
    for (const option of options) {
      if (option.spend > left) continue;
      left -= option.spend; value += option.value; count++;
    }
    return { value, count };
  }

  // How much more a main phase of hand spells is worth than recasting the
  // commander with the same mana (positive: the hand comes first). Cards above
  // the hand limit are discarded at cleanup unless cast, so casting them saves
  // them. With fewer than two spells to deploy the commander is the play.
  function commanderDevelopmentEdge(game, player, commander, action, profile, q) {
    const available = availableManaEstimate(game, player);
    const alone = handDeployment(game, player, q, available);
    if (alone.count < 2) return 0;
    const cost = game.spellCost(player, commander, Object.assign({}, action.alt || {}, { from: action.from }));
    const spend = (cost.generic || 0) + (cost.pips || []).length;
    const tax = Math.min(spend, 2 * Math.max(0, Number(commander.cmdCasts) || 0));
    const beside = handDeployment(game, player, q, Math.max(0, available - spend));
    const limit = typeof game.maximumHandSize === 'function' ? game.maximumHandSize(player) : 7;
    const overflow = Number.isFinite(limit) ? Math.max(0, player.hand.length - limit) : 0;
    const saved = count => Math.min(count, overflow) * 2.5;
    const commanderValue = cardDefinitionValue(commander.def) + Math.min(5, (spend - tax) * 0.35) +
      2.2 * (profile.commanderImportance || 1);
    return alone.value + saved(alone.count) - (commanderValue + beside.value + saved(beside.count));
  }

  // Recasting an expensive commander can take the whole turn. When the same
  // mana deploys more from hand (a full hand after a wipe, typically), the best
  // hand spell goes first; the commander waits while it would cost those
  // spells. It is not pushed below ending the phase, so a weak hand that would
  // not be cast anyway never turns the commander into doing nothing.
  function developBeforeCommander(game, player, q, candidates, profile) {
    if (q?.type !== 'main' || game.turnPlayer !== player || game.stack.length) return;
    const handCasts = candidates.filter(candidate => candidate.action.kind === 'cast' && candidate.action.from === 'hand' &&
      !candidate.action.card.is('Land') && candidate.quick.total > -100);
    if (!handCasts.length) return;
    const bestHand = Math.max(...handCasts.map(candidate => candidate.quick.total));
    const done = candidates.find(candidate => candidate.action.kind === 'done');
    if (done && bestHand <= done.quick.total) return;
    for (const candidate of candidates) {
      const card = candidate.action.kind === 'cast' && candidate.action.card;
      if (!card || !card.commander || card.zone !== 'command' || candidate.quick.total < bestHand) continue;
      const edge = commanderDevelopmentEdge(game, player, card, candidate.action, profile, q);
      if (edge <= 0) continue;
      const lowered = bestHand - 1 - Math.min(4, edge);
      candidate.quick = { total: round(lowered), breakdown: Object.assign({}, candidate.quick.breakdown,
        { development: round(lowered - candidate.quick.total) }) };
    }
  }

  function quickScoreAction(view, action, profile, q) {
    const privateData = PRIVATE_VIEWS.get(view);
    const game = privateData.game, player = privateData.player;
    const breakdown = { base: 0, timing: 0, threat: 0, synergy: 0, safety: 0, resources: 0, combat: 0, choice: 0 };
    let unfavorableWipe = false;
    const phase = game.phase;
    if (action.kind === 'land') {
      breakdown.base = 6.5;
      breakdown.resources = Math.max(0, 7 - game.lands(player).length) * 0.35;
      breakdown.resources += landColorDevelopmentValue(game, player, action.card);
      if (q?.lands?.length > 1) {
        privateData.landDropPlan ||= landDropPlan(game, player, q);
        breakdown.resources += privateData.landDropPlan.get(action.card) || 0;
      }
      if (action.card.def.entersTapped) breakdown.timing -= phase === 'main1' ? 0.4 : 0.1;
    } else if (action.kind === 'cast') {
      const card = action.card;
      const sem = inferCardSemantics(card.def);
      const oracleOperations = card.def.oracleImplementation || [];
      const resolvingOperations = oracleOperations.filter(operation =>
        operation && operation.kind !== 'cycling' && !String(operation.kind || '').startsWith('mechanic-'));
      const cost = game.spellCost(player, card, Object.assign({}, action.alt || {}, { from: action.from }));
      const spend = (cost.generic || 0) + (cost.pips || []).length;
      const valueEffects = resolvingOperations.flatMap(operation => operation.effects || []);
      const routineSpell = valueEffects.length ? routineValueEffects(valueEffects) : sem.roles.length > 0 &&
        sem.roles.every(role => ['card-draw', 'card-selection', 'ramp', 'mana-rock'].includes(role));
      if (!card.is('Creature') && routineSpell &&
          game.creatures(player).some(creature => !creature.tapped)) {
        const defense = privateData.tapDefense || (privateData.tapDefense = rankingTapDefense(game, player));
        const taps = manaTapPayment(game, player, cost, { card, castOpts: action.alt || {} }, defense);
        breakdown.safety -= defense.exposure(taps);
      }
      // Commander tax is a cost, not value: a recast scores like the first cast.
      const fromCommandZone = card.commander && card.zone === 'command';
      const commanderTax = fromCommandZone ? Math.min(spend, 2 * Math.max(0, Number(card.cmdCasts) || 0)) : 0;
      breakdown.base = cardDefinitionValue(card.def) + Math.min(5, (spend - commanderTax) * 0.35);
      breakdown.synergy = sem.synergyTags.filter(tag => profile.primarySynergies.includes(tag)).length * 2;
      const plan = standardPlan(player);
      if (plan) {
        // Prefer a single relevant role. Counting every tag overvalues
        // modal cards where only one mode can actually be chosen.
        const value = Math.max(0, ...sem.roles.map(role => plan.plays[role] || 0));
        breakdown.standard = plan === STANDARD_PLANS.ramp && game.lands(player).length >= 6 &&
          sem.roles.includes('ramp') ? 0 : value;
      }
      if (card.commander) breakdown.synergy += 2.2 * profile.commanderImportance;
      breakdown.synergy += MTG.WLM?.aiPlanScore(game,player,action) || 0;
      const temporaryCopies = (game.spellTargetSpecs(card, action.alt || {}, player) || [])
        .filter(spec => spec.aiHint && spec.aiHint.temporaryCopy);
      if (temporaryCopies.length) {
        const values = temporaryCopies.flatMap(spec => game.legalTargets(spec, card, player)
          .map(target => temporaryCopyValue(game, player, target, spec.aiHint)));
        const best = Math.max(0, ...values);
        // Zero targets is legal, but generic spellslinger/token bonuses must
        // not turn an empty cast or an immediately lost legend into value.
        if (best <= 0) breakdown.timing -= 100;
        else breakdown.combat += best * 0.3;
      }
      // "X is the number of attacking creatures" / "for each attacking creature"
      // (Galadhrim Ambush, Collective Override): with nothing attacking the
      // spell does nothing, so it waits for a combat. A spell that also
      // prevents the combat damage of creatures without a type (Galadhrim
      // Ambush: non-Elf) is not cast on the bot's own attack of such creatures.
      const castOracle = String(card.def.oracle || '');
      if (/where x is the number of attacking creatures|for each attacking creature/i.test(castOracle)) {
        const attacking = game.phase === 'combat' ? (game.combat?.attackers || []).filter(c => c.zone === 'battlefield' && c.attacking != null) : [];
        const exempt = castOracle.match(/prevent all combat damage that would be dealt this turn by non-([a-z]+) creatures/i)?.[1];
        if (!attacking.length) breakdown.timing -= 100;
        else if (exempt && attacking.some(c => c.ctrl === player && !c.hasSub(exempt[0].toUpperCase() + exempt.slice(1).toLowerCase()))) breakdown.timing -= 100;
      }
      // A delayed blink cast once the end step has begun (an instant at an
      // opponent's end step) keeps its permanents out for the next turn. It
      // is cast there only to save one of them (see delayedBlinkValue).
      if (nextEndStepIsNextTurn(game)) {
        const blinkSpecs = (game.spellTargetSpecs(card, action.alt || {}, player) || [])
          .filter(spec => spec.aiHint?.goal === 'blink-delayed');
        if (blinkSpecs.length && delayedBlinkPlanValue(game, player, card, blinkSpecs) <= 0) breakdown.timing -= 100;
      }
      if (cost.lifeCost) {
        const lifePressure = player.life <= 8 ? 3 : player.life <= 15 ? 1.35 : 0.55;
        breakdown.safety -= Number(cost.lifeCost) * lifePressure;
        if (cost.lifeCost >= player.life) breakdown.safety -= 1000000;
      }
      // Phyrexian symbols are resolved by the mana solver, not represented as
      // cost.lifeCost. Inspect the actual selected payment plan so the bot does
      // not cast a legal spell by paying its final life and immediately lose.
      // Only a Phyrexian symbol can be paid with life, and the full solver
      // costs seconds on a wide board with many sources, once per scored cast.
      const payment = hasPhyrexianPip(cost) ? game.manaSolve(player, cost, { card, castOpts: action.alt || {}, xVal: 0 }, { xVal: 0 }) : null;
      const phyrexianLife = payment && payment.plan
        ? payment.plan.reduce((sum, step) => sum + Math.max(0, Number(step.phyrexianLife) || 0), 0)
        : 0;
      if (phyrexianLife) {
        const lifePressure = player.life <= 8 ? 3 : player.life <= 15 ? 1.35 : 0.55;
        breakdown.safety -= phyrexianLife * lifePressure;
        if (phyrexianLife >= player.life) breakdown.safety -= 1000000;
      }
      if (sem.roles.includes('ramp') && game.turnNo <= 16) breakdown.resources += 3;
      if (sem.roles.includes('card-draw') || sem.roles.includes('card-selection')) breakdown.resources += Math.max(0, 4 - player.hand.length) * 0.7;
      if (resolvingOperations.length && resolvingOperations.every(operation =>
        operation.kind === 'spell-tap' || operation.kind === 'spell-untap')) {
        const targetSpecs = game.spellTargetSpecs(card, action.alt || {}, player) || [];
        const changesState = targetSpecs.some(spec => game.legalTargets(spec, card, player).some(target =>
          target instanceof U.CardInst && (spec.aiHint && spec.aiHint.goal === 'tap' ? !target.tapped : !!target.tapped)));
        if (!changesState) breakdown.timing -= 100;
      }
      if (resolvingOperations.length && resolvingOperations.every(operation => operation.kind === 'spell-discard')) {
        const targetSpecs = game.spellTargetSpecs(card, action.alt || {}, player) || [];
        const canDiscard = targetSpecs.some(spec => game.legalTargets(spec, card, player).some(target =>
          target instanceof U.Player && target !== player && target.hand.length > 0));
        if (!canDiscard) breakdown.timing -= 100;
      }
      if (resolvingOperations.length && resolvingOperations.every(operation =>
        operation.kind === 'spell-pump' && Number(operation.power || 0) >= 0 && Number(operation.toughness || 0) >= 0)) {
        const targetSpecs = game.spellTargetSpecs(card, action.alt || {}, player) || [];
        const hasRelevantTarget = targetSpecs.some(spec => game.legalTargets(spec, card, player).some(target => {
          if (!(target instanceof U.CardInst) || target.ctrl !== player) return false;
          const operation = resolvingOperations[0];
          const keywords = (operation.keywords || []).map(keyword => String(keyword).toLowerCase());
          const hasteMatters = keywords.includes('haste') && target.sick && !target.tapped &&
            game.turnPlayer === player && phase === 'main1';
          const addsUsefulKeyword = hasteMatters || keywords.some(keyword =>
            keyword !== 'haste' && !target.kw(keyword));
          const statChange = Number(operation.power || 0) !== 0 || Number(operation.toughness || 0) !== 0;
          const inCombat = !!target.attacking || target.blocking !== null &&
            target.blocking !== undefined && target.blocking !== false;
          const canAttackNow = game.turnPlayer === player && phase === 'main1' && !target.tapped &&
            (!target.sick || target.kw('haste') || hasteMatters) && !target.cur.cantAttack;
          return (statChange || addsUsefulKeyword) && (inCombat || canAttackNow);
        }));
        const top = game.stack[game.stack.length - 1];
        const threatened = top && top.ctrl !== player ? (top.targets || []).flat().filter(target =>
          target instanceof U.CardInst && target.ctrl === player) : [];
        const reactiveEffect = resolvingOperations.some(operation =>
          Number(operation.power || 0) !== 0 || Number(operation.toughness || 0) > 0 ||
          (operation.keywords || []).some(keyword =>
            ['hexproof', 'indestructible', 'shroud'].includes(String(keyword).toLowerCase())));
        const reactive = reactiveEffect && threatened.length && targetSpecs.some(spec => {
          const legal = game.legalTargets(spec, card, player);
          return threatened.some(target => legal.includes(target));
        });
        if (!hasRelevantTarget && !reactive) breakdown.timing -= 100;
      }
      if (resolvingOperations.length && resolvingOperations.every(operation => operation.kind === 'spell-add-mana')) {
        const savedPool = Object.assign({}, player.pool);
        let usableFollowUp = false;
        try {
          for (const operation of resolvingOperations) {
            for (const [color, amount] of Object.entries(operation.produce || {})) {
              if (color === 'ANY') continue;
              player.pool[color] = (player.pool[color] || 0) + Math.max(0, Number(amount) || 0);
            }
          }
          usableFollowUp = game.castableList(player).some(entry => entry.card !== card) ||
            game.activatableList(player).some(entry => !entry.manaAbility && entry.card !== card &&
              (!entry.ability || !entry.ability.aiScore || entry.ability.aiScore(game, entry.card, player) > 0.2));
        } finally {
          for (const color of Object.keys(player.pool)) player.pool[color] = savedPool[color] || 0;
        }
        if (!usableFollowUp) breakdown.resources -= 100;
      }
      const immediateDraws = resolvingOperations.reduce((sum, operation) => {
        if (operation.kind === 'spell-draw') return sum + Math.max(0, Number(operation.n) || 0);
        if (operation.kind === 'spell-draw-discard') return sum + Math.max(0, Number(operation.draw) || 0);
        if (operation.kind === 'etb-draw') return sum + Math.max(0, Number(operation.n) || 0);
        if (operation.kind === 'etb-loot' && operation.order === 'draw-discard') return sum + 1;
        return sum;
      }, mandatoryCastTriggerDraws(game, player, card) +
        (Number.isSafeInteger(card.def.immediateOwnDraw) && card.def.immediateOwnDraw > 0
          ? card.def.immediateOwnDraw : 0));
      if (immediateDrawWouldLose(game, player, immediateDraws)) breakdown.safety -= 1000000;
      // Tempiranje instanata: reaktivne karte (trick/protection/counter) se
      // drže za tuđe akcije, a value instanti se radije bacaju na kraju tuđeg
      // poteza nego u vlastitoj main fazi sa praznim stackom.
      const instantSpeed = card.is('Instant') || card.kw('flash');
      const relevantHasteNow = resolvingOperations.some(operation =>
        operation.kind === 'spell-pump' &&
        (operation.keywords || []).some(keyword => String(keyword).toLowerCase() === 'haste')) &&
        game.turnPlayer === player && phase === 'main1' &&
        (game.spellTargetSpecs(card, action.alt || {}, player) || []).some(spec =>
          game.legalTargets(spec, card, player).some(target => target instanceof U.CardInst &&
            target.ctrl === player && target.sick && !target.tapped && !target.cur.cantAttack));
      if (instantSpeed && !game.stack.length && game.turnPlayer === player && (phase === 'main1' || phase === 'main2')) {
        if (sem.roles.includes('combat-trick') || sem.roles.includes('protection')) breakdown.timing -= 10;
        else if (sem.roles.includes('single-target-removal')) breakdown.timing -= 2.2;
        else if (!sem.roles.includes('ramp') && !sem.roles.includes('mana-rock') && !relevantHasteNow) breakdown.timing -= 3;
      }
      if (instantSpeed && phase === 'end' && game.turnPlayer !== player && !game.stack.length &&
        (sem.roles.includes('card-draw') || sem.roles.includes('card-selection') || sem.roles.includes('token-maker'))) {
        breakdown.timing += 2.5;
      }
      // Combat tricks need a concrete reason to beat "hold interaction".  A
      // one-mana pump otherwise scored below passing even while one of our
      // creatures was already blocked, so the bot could never demonstrate
      // otherwise-supported Oracle pump cards.  Only reward a live combatant
      // that is legal for the semantic target direction supplied by the card
      // script (friendly buff versus hostile removal/damage).
      const attackingAnyTeamPumps = (card.def.oracleImplementation || []).filter(operation =>
        operation.kind === 'spell-team-pump' && operation.attackingOnly &&
        (operation.controller || 'any') === 'any');
      const compiledGlobalPumps = (card.def.oracleImplementation || []).filter(operation =>
        operation.kind === 'spell-global-pump');
      const controlledStaticPumps = (card.def.oracleImplementation || []).filter(operation =>
        operation.kind === 'controlled-creature-pump-static');
      if (phase === 'combat' && sem.roles.includes('combat-trick') && game.combat &&
        !attackingAnyTeamPumps.length && !compiledGlobalPumps.length) {
        const attackers = game.combat.attackers || [];
        const blockers = game.bf().filter(candidate => candidate.blocking);
        const combatants = [...new Set([...attackers, ...blockers])];
        let relevant = [];
        const specs = game.spellTargetSpecs(card, action.alt || {}, player) || [];
        if (specs.length) {
          const spec = specs[0];
          const goal = spec.aiHint && spec.aiHint.goal || '';
          const legal = game.legalTargets(spec, card, player);
          relevant = combatants.filter(candidate => legal.includes(candidate) &&
            (/buff|pump|protect/.test(goal) ? candidate.ctrl === player
              : /removal|damage|destroy|exile|bounce|debuff/.test(goal) ? candidate.ctrl !== player
                : true));
        } else {
          relevant = combatants.filter(candidate => candidate.ctrl === player);
        }
        if (relevant.length) breakdown.combat += 2.4 + Math.min(2.4, relevant.length * 0.6);
      }
      for (const operation of attackingAnyTeamPumps) {
        const affected = game.bf().filter(candidate => candidate.is('Creature') && !!candidate.attacking);
        const own = affected.filter(candidate => candidate.ctrl === player).length;
        const hostile = affected.length - own;
        // These effects modify every attacker, regardless of controller. Score
        // the printed change from our perspective: a positive pump is useful
        // on our attackers and harmful on hostile ones; a negative pump is the
        // inverse. This also keeps Hydrolash's draw as a rider on a useful
        // hostile debuff instead of treating all team pumps as friendly buffs.
        const perAttacker = Number(operation.power || 0) * 4 +
          Number(operation.toughness || 0) * 2.5 + (operation.keywords || []).length * 3;
        const netEffect = (own - hostile) * perAttacker;
        breakdown.combat += netEffect;
        if (!affected.length || netEffect <= 0) breakdown.timing -= 12;
      }
      if (sem.roles.includes('counterspell')) {
        // The top object may be a trigger, an uncounterable spell or a
        // response to a different spell. Rank actual legal answers instead.
        const opposing = game.stack.filter(object => object.kind === 'spell' && object.ctrl !== player);
        if (!opposing.length) breakdown.timing -= 1000;
        else {
          const spec = game.spellTargetSpecs(card, action.alt || {}, player)?.find(spec => spec.aiHint?.goal === 'counter');
          const legal = spec ? game.legalTargets(spec, card, player) : opposing;
          const answered = pendingCounters(game);
          const best = legal.map(object => ({object, threat: counterThreat(game, player, object, answered)}))
            .filter(row => row.threat).sort((a, b) => b.threat.value - a.threat.value)[0];
          if (!best) breakdown.timing -= 100;
          else breakdown.threat += best.threat.value * 1.6 + playerThreatForGame(game, player, best.object.ctrl) * 0.12;
        }
      }
      if (sem.roles.includes('single-target-removal')) {
        const best = bestRemovalCandidate(game, player, card, action.alt);
        const specs = game.spellTargetSpecs(card, action.alt || {}, player) || [];
        const canBurnOpponent = sem.roles.includes('direct-damage') && specs.some(spec =>
          game.legalTargets(spec, card, player).some(target => target instanceof U.Player && target !== player));
        const removalThreshold = card.is('Instant') || card.is('Sorcery') ? 3.4 : 0;
        if (best && best.score > removalThreshold) breakdown.threat += best.score * 0.85;
        else if (canBurnOpponent) breakdown.threat += 1.2;
        else breakdown.timing -= 10;
        if (!best && destroySpellRemovesNothing(game, player, card, action.alt)) breakdown.timing -= 40;
        const promised = game.diplomacyRequiredRemovalTarget && game.diplomacyRequiredRemovalTarget(player, card);
        if (promised) {
          // A public removal pact should materially change the bot's plan. The
          // target picker is constrained by diplomacy.js; this bonus makes the
          // bot actually cast the announced answer before its deadline.
          breakdown.timing += 28;
          breakdown.threat += 12;
        }
      }
      const compiledDamage = (card.def.oracleImplementation || []).find(operation =>
        operation.kind === 'spell-damage' && operation.n !== 'X' && operation.what !== 'each opponent');
      if (compiledDamage) {
        const amount = Math.max(0, Number(compiledDamage.n) || 0);
        const specs = game.spellTargetSpecs(card, action.alt || {}, player) || [];
        const candidates = specs.flatMap(spec => game.legalTargets(spec, card, player));
        const lethalPermanents = candidates.filter(target => target instanceof U.CardInst && target.ctrl !== player &&
          ((target.is('Creature') && !damageProtectionSaves(target) && target.toughness - target.damage <= amount) ||
            (target.is('Planeswalker') && !damageProtectionSaves(target) && (target.counters.loyalty || 0) <= amount)));
        const lethalPlayers = candidates.filter(target => target instanceof U.Player && target !== player && target.life <= amount);
        if (lethalPermanents.length) {
          const best = Math.max(...lethalPermanents.map(target => permanentGameValue(game, target, player)));
          breakdown.threat += 5 + best * 0.9;
        }
        if (lethalPlayers.length) breakdown.threat += 35;
      }
      // ---- Spell-heavy playbook, cast side ----
      // (1) Cast triggers on the board make every cheap spell worth more, and
      //     worth casting before combat.
      // (2) Instant-speed removal in our own main phase is only worth it
      //     against a real threat; a Bolt on a 2/2 is how a spellslinger runs
      //     out of answers before the table's real threats arrive.
      // (3) A cantrip with nothing to trigger waits for an opponent's end step.
      // (4) A cast that leaves no mana for the answer still in hand costs
      //     that answer for three opposing turns.
      const isSpellCard = card.is('Instant') || card.is('Sorcery');
      const payoffs = isSpellCard ? spellCastPayoffs(game, player) : 0;
      if (payoffs) {
        breakdown.synergy += Math.min(4.5, 1.4 * payoffs);
        if (game.turnPlayer === player && phase === 'main1') breakdown.timing += 1;
      }
      const holdWeight = answerHoldWeight(profile);
      const ownMainEmptyStack = game.turnPlayer === player && !game.stack.length && (phase === 'main1' || phase === 'main2');
      const tableWorth = tableWorthAnswering(game, player);
      const worthAnswering = holdWeight > 0 && tableWorth;
      const instantRemoval = instantSpeed && isSpellCard &&
        (sem.roles.includes('single-target-removal') || sem.roles.includes('direct-damage'));
      const lastWindowBeforeUntap = game.turnPlayer !== player && game.nextPlayer(game.turnPlayer) === player;
      if (instantRemoval && tableWorth && breakdown.threat < 20 &&
        (ownMainEmptyStack || game.turnPlayer !== player && !game.stack.length && phase !== 'combat')) {
        // What would this answer actually remove right now? Damage counts only
        // what it kills; "any target" burn is judged by its best creature kill.
        const best = bestRemovalCandidate(game, player, card, action.alt);
        let bestNow = best ? best.score : 0, bestTarget = best ? best.target : null;
        const damageOperation = (card.def.oracleImplementation || []).find(operation =>
          operation.kind === 'spell-damage' && operation.n !== 'X' && Number.isFinite(Number(operation.n)));
        if (damageOperation) {
          const amount = Number(damageOperation.n);
          for (const spec of game.spellTargetSpecs(card, action.alt || {}, player) || []) {
            for (const target of game.legalTargets(spec, card, player)) {
              if (!(target instanceof U.CardInst) || target.ctrl === player || !target.is('Creature')) continue;
              if (damageProtectionSaves(target) || Number(target.toughness || 0) - Number(target.damage || 0) > amount) continue;
              const value = permanentGameValue(game, target, player);
              if (value > bestNow) { bestNow = value; bestTarget = target; }
            }
          }
        }
        // An engine, a combo piece or a commander works on every turn it
        // stays, so it goes at the first good moment. A plain body matters
        // when it attacks, blocks or is about to untap, so it waits for that.
        const urgent = bestNow >= 12 || !!bestTarget?.commander || !!bestTarget &&
          inferCardSemantics(bestTarget.def).roles.some(role => ['engine', 'combo-piece'].includes(role));
        if (ownMainEmptyStack) {
          if (bestNow < 6.5) breakdown.timing -= 3 + 2 * holdWeight;
          else if (!urgent) breakdown.timing -= 5 + 2 * holdWeight;
        } else if (phase === 'end') {
          // The end step before its own untap is the last window for this
          // mana; so is the end step before the target's controller untaps.
          // A worthwhile target is removed there rather than never.
          const nextUp = game.nextPlayer(game.turnPlayer);
          if (bestNow >= 5.5 && (lastWindowBeforeUntap || bestTarget?.ctrl === nextUp)) breakdown.timing += 2.5 + holdWeight;
        } else if (!urgent) {
          // An opposing upkeep or main phase with nothing to answer is the
          // earliest, least informed moment. Its attack and the end step
          // before the target's controller (or the bot) untaps always follow,
          // so the answer waits for them.
          breakdown.timing -= 30;
        }
      }
      const valueInstant = instantSpeed && isSpellCard && !sem.roles.includes('ramp') &&
        !sem.roles.includes('counterspell') && !sem.roles.includes('single-target-removal') &&
        !sem.roles.includes('direct-damage') && !sem.roles.includes('combat-trick') && !sem.roles.includes('protection') &&
        (sem.roles.includes('card-draw') || sem.roles.includes('card-selection') || sem.roles.includes('token-maker'));
      // A cantrip is held in the main phase only when the mana is being kept
      // open for an answer anyway; otherwise holding it just lets the mana rot
      // once the rest of the turn taps out. On opponents' turns it waits for
      // the end step, and while an answer is still in hand it waits for the
      // last end step before our own untap so the answer keeps its mana.
      const heldAnswers = heldInstantAnswers(player, card);
      const reserveNeed = cheapestManaValue(heldAnswers);
      const availableNow = reserveManaEstimate(game, player);
      // Would this cast leave less mana than the cheapest answer in hand costs?
      const eatsReserve = reserveNeed > 0 && availableNow >= reserveNeed && availableNow - spend < reserveNeed;
      const reserveWeight = answerReserveWeight(profile, heldAnswers);
      if (ownMainEmptyStack && valueInstant && !payoffs && eatsReserve) breakdown.timing -= 3 + holdWeight;
      if (valueInstant && game.turnPlayer !== player && !game.stack.length) {
        if (phase !== 'end') breakdown.timing -= 4 + holdWeight;
        else if (eatsReserve && !lastWindowBeforeUntap) breakdown.timing -= 8 + holdWeight;
      }
      const castsAnswer = instantSpeed && !card.is('Creature') && sem.roles.some(role => HELD_ANSWER_ROLES.includes(role));
      if (eatsReserve && tableWorth && !castsAnswer && answerReserveWindow(game, player)) {
        // The commander, the deck's engines, a real threat and early ramp are
        // worth tapping out for; filler is not. The reserve has to cost about
        // what a held answer is worth, or the bot taps out for a two-drop
        // every turn and is never asked for priority on the turns in between.
        const keyPlay = card.commander || profile.importantEngines.includes(card.name) || breakdown.threat >= 8 ||
          (sem.roles.includes('ramp') || sem.roles.includes('mana-rock')) && game.lands(player).length <= 5;
        breakdown.resources -= answerReservePenalty(player, phase, reserveWeight, keyPlay);
      }
      // A flash body keeps its mana open like an answer and is cast where an
      // opponent sees it last: the end step before the bot's own untap.
      const flashBody = card.is('Creature') && instantSpeed && !instantRemoval && !sem.roles.includes('ramp');
      if (flashBody && game.turnPlayer !== player && !game.stack.length && phase !== 'combat') {
        if (phase === 'end' && lastWindowBeforeUntap) breakdown.timing += 3;
        else breakdown.timing -= 3;
      }
      // Ending the turn is credited for keeping an answer and its mana up (see
      // the pass/done branch). A sorcery-speed cast that still leaves that mana
      // open keeps the same answer up, so it earns the same credit; otherwise a
      // one-mana rock lost to "end turn" with a dozen untapped lands.
      if (ownMainEmptyStack && !instantSpeed) {
        const openAfterCast = availableNow - spend;
        const interactionKept = (player.hand || []).some(held => held !== card && isInstantSpeedCard(held) &&
          inferCardSemantics(held.def).roles.some(role => ['counterspell', 'single-target-removal', 'protection', 'combat-trick'].includes(role)));
        if (interactionKept && openAfterCast > 0) breakdown.timing += phase === 'main1' ? 2.4 : 1.2;
        if (reserveWeight && openAfterCast >= reserveNeed && tableWorth) breakdown.timing += 1.5 + reserveWeight;
      }
      // A deck with almost no creatures still needs a body in front of it.
      if (sem.roles.includes('creature') && !card.is('Instant')) {
        const blockers = game.creatures(player).filter(creature => !(creature.cur && creature.cur.cantBlock)).length;
        const attackers = blockers <= 1 ? visibleAttackersAgainst(game, player) : 0;
        if (attackers >= 2) breakdown.safety += Math.min(4, 1.2 * attackers) * (player.life <= 25 ? 1.5 : 1);
      }
      const compiledFog = (card.def.oracleImplementation || []).find(operation => operation.kind === 'spell-fog');
      if (compiledFog && game.combat) {
        const incoming = (game.combat.attackers || []).filter(attacker => attacker.ctrl !== player &&
          (attacker.attacking === player || attacker.attacking && attacker.attacking.ctrl === player));
        const prevented = incoming.reduce((sum, attacker) => sum + Math.max(0, attacker.power || 0), 0);
        if (incoming.length) breakdown.safety += 7 + Math.min(28, prevented * 0.7);
        else breakdown.timing -= 10;
      }
      if (compiledGlobalPumps.length) {
        const projected = compiledGlobalPumps.reduce((sum, operation) => {
          const effect = globalPumpNetEffect(game, player, operation);
          sum.board += effect.board;
          sum.combat += effect.combat;
          return sum;
        }, { board: 0, combat: 0 });
        const net = projected.board + projected.combat;
        breakdown.threat += projected.board;
        breakdown.combat += projected.combat;
        if (net <= 0) breakdown.timing -= 6 + Math.min(18, Math.abs(net) * 0.45);
      }
      if (controlledStaticPumps.length) {
        const creatures = game.creatures(player).slice();
        if (card.is('Creature')) creatures.push(card);
        let persistentNet = 0;
        for (const operation of controlledStaticPumps) {
          const power = Number(operation.power || 0);
          const toughness = Number(operation.toughness || 0);
          for (const creature of creatures) {
            const currentToughness = Number(creature.toughness || creature.def && creature.def.toughness || 0);
            const beforeDies = diesAfterGlobalPump(creature, currentToughness);
            const afterDies = diesAfterGlobalPump(creature, currentToughness + toughness);
            if (beforeDies !== afterDies) {
              const permanentValue = 6 + permanentGameValue(game, creature, player);
              persistentNet += (afterDies ? -permanentValue : permanentValue);
            } else if (!afterDies) {
              persistentNet += power * 0.6 + toughness * 0.45;
            }
          }
        }
        breakdown.threat += persistentNet;
        if (persistentNet <= 0) breakdown.timing -= 8 + Math.min(24, Math.abs(persistentNet) * 0.6);
      }
      // X is announced while casting; until then the largest payable X is
      // the most this spell can do.
      const paidX = cost.x && !(action.alt && action.alt.free);
      let maxX = 0;
      if (paidX) { try { maxX = game.maxAffordableX(player, cost, card); } catch (error) { maxX = 0; } }
      const oracleText = textOf(card.def);
      // Martial Coup destroys only at X 5 or more; below that it is a token spell.
      const xWipeThreshold = /\bif x is (\d+) or more, destroy all\b/.exec(oracleText);
      if (sem.roles.includes('board-wipe') && !compiledGlobalPumps.length &&
          !(paidX && xWipeThreshold && maxX < Number(xWipeThreshold[1]))) {
        // Wipe se procjenjuje po STVARNOM skupu koji pogađa. Generički Oracle
        // destroy-all može čistiti artefakte ili enchantmente, dok stariji
        // damage wipeovi i dalje pogađaju stvorenja.
        const oracle = oracleText;
        const damageMatch = /(\d+)\s+damage\s+to\s+each\s+creature/.exec(oracle);
        // "X damage to each creature" and "X -1/-1 counters on each creature"
        // kill only what the payable X reaches; X=0 kills nothing.
        const xSweep = paidX && !/\bwhere x is\b/.test(oracle) &&
          /\bx damage to each creature\b|\bput x -1\/-1 counters on each creature\b/.test(oracle);
        const wipeDamage = damageMatch ? Number(damageMatch[1]) : xSweep ? maxX : null;
        const destroyAll = resolvingOperations.find(operation => operation.kind === 'spell-destroy-all');
        const affectedType = destroyAll && destroyAll.what
          ? destroyAll.what.charAt(0).toUpperCase() + destroyAll.what.slice(1).replace(/s$/, '')
          : 'Creature';
        const impact = boardWipeImpact(game, player, action);
        const affected = game.bf().filter(permanent => permanent.is(affectedType));
        const wouldDie = permanent => {
          if (permanent.kw('indestructible') ||
            (permanent.counters && (permanent.counters.shield || 0) > 0)) return false;
          if (Number(permanent.regenShield || 0) > 0 && !(destroyAll && destroyAll.noRegen)) return false;
          if (wipeDamage !== null) {
            return permanent.is('Creature') &&
              (permanent.toughness || 0) - (permanent.damage || 0) <= wipeDamage;
          }
          return true;
        };
        let mineLoss = impact?.mineLoss || 0, theirsLoss = impact?.theirsLoss || 0;
        for (const permanent of impact ? [] : affected) {
          if (!wouldDie(permanent)) continue;
          const value = permanentGameValue(game, permanent, player);
          if (permanent.ctrl === player) mineLoss += value; else theirsLoss += value;
        }
        const netBenefit = impact ? impact.netBenefit : theirsLoss - mineLoss * 1.25;
        breakdown.threat += netBenefit * 0.65;
        const savesFromCombat = impact && netBenefit < 3 && wipePreventsCombatLoss(game, player, impact);
        if (netBenefit < 3) breakdown.timing -= 20;
        if (theirsLoss < 4) breakdown.timing -= 8;               // nema se šta počistiti
        // Low life alone is not a reason to destroy our blockers. Award the
        // emergency reset only when the affected set actually prevents lethal.
        if (savesFromCombat) breakdown.safety += 45;
        unfavorableWipe = !!impact && netBenefit < 3 && !savesFromCombat;
      }
      // X spellovi: vrijednost raste sa stvarno dostupnim X. Bacanje damage/draw
      // X spella dok je X sitno je trošenje karte.
      if (paidX) {
        breakdown.base += Math.min(6, maxX * 0.7) - 1.5;
        if (maxX <= 1 && game.turnNo > 4) breakdown.timing -= 6;
        // A spell that does nothing at the largest payable X only spends the card.
        if (maxX < xEffectFloor(card.def)) breakdown.safety -= 1000;
      }
      const openAfter = availableManaEstimate(game, player) - spend;
      const hasInteraction = (player.hand || []).some(held => held !== card && inferCardSemantics(held.def).roles.some(role => ['counterspell', 'single-target-removal', 'protection'].includes(role)));
      if (hasInteraction && openAfter <= 0 && phase === 'main1') breakdown.resources -= 2.7;
      // Rezervacija za komandera: instant-speed trošenje u vlastitim
      // pre/post-main priority prozorima ne smije pojesti manu za (re)cast
      // komandera iz command zone u nadolazećoj main fazi.
      if (q && q.type === 'priority' && game.turnPlayer === player && !(card.commander && card.zone === 'command')) {
        const inCz = (player.commanders || []).filter(cmd => cmd.zone === 'command');
        if (inCz.length) {
          const needed = Math.min(...inCz.map(cmd => U.mv(cmd.def.cost || '') + 2 * (cmd.cmdCasts || 0)));
          const availableNow = availableManaEstimate(game, player);
          if (availableNow >= needed && openAfter < needed) {
            breakdown.resources -= 6 * (profile.weights && profile.weights.commanderProgress || 1);
          }
        }
      }
      const opponentRisk = Math.max(0, ...view.players.filter(row => row.id !== player.idx && !row.lost).map(row => estimateInteractionRisk(view, row.id)));
      if (sem.roles.includes('finisher') || sem.roles.includes('combo-piece')) breakdown.safety -= opponentRisk * 0.22;
      if (q && q.type === 'priority') {
        const top = game.stack[game.stack.length - 1];
        // Poslije vlastite akcije priority ostaje kod istog igrača. Dodatni
        // spell preko vlastitog stack objekta je skoro uvijek sequencing greška
        // i kod ponovljivih aktivacija može praviti beskrajni priority niz.
        if (top && top.ctrl === player) breakdown.timing -= 45;
        // Vlastiti potez, prazan stack: sve van combata (upkeep/draw/main/end)
        // je sequencing greška — akcije idu kroz main prozor, ne kroz priority.
        if (!top && game.turnPlayer === player && phase !== 'combat') breakdown.timing -= 35;
      }
    } else if (action.kind === 'activate') {
      const entry = action.entry;
      const card = entry.card;
      const ability = entry.ability || (entry.handAbility&&card.def.handAbility?.oracleForecast?card.def.handAbility:null);
      breakdown.base = MTG.standardTokenPlan(game, player, card, ability)?.score ??
        (ability && ability.aiScore ? clamp(ability.aiScore(game, card, player), -30, 30) : 2.4);
      // A sacrifice that returns at the next end step (The Guardian of
      // Forever), activated once the end step has begun, keeps the creature
      // out for the next turn. It is activated there only to save one.
      if (ability?.returnsSacrificed && nextEndStepIsNextTurn(game)) {
        const sac = ability.cost || {};
        const saved = game.bf().some(other => other.ctrl === player && (!(sac.sacOther || sac.sacSelf) || other !== card) &&
          (sac.sacCreature ? other.is('Creature') : typeof sac.sac === 'function' && sac.sac(game, other, card)) &&
          game.canSacrificeCost(other) && (delayedBlinkValue(game, player, other) ?? 0) > 0);
        if (!saved) breakdown.base = -100;
      }
      const effects = ability?.oracleOperation?.effects || [];
      const reorder = libraryReorderEffect(ability);
      if (reorder) {
        // X=0 is legal, but looking at no cards cannot improve this position.
        // Repeatedly arranging the library also needs diminishing value,
        // rather than an unconditional activation bonus (Soothsaying).
        let count = Number(reorder.n) || 0;
        if (reorder.n === 'X' && ability.cost?.mana) {
          const mana = typeof ability.cost.mana === 'function' ? ability.cost.mana(game, card) : ability.cost.mana;
          const cost = game.abilityManaCost(player, card, mana, {ability});
          count = game.maxAffordableX(player, cost, card, {
            forSpell: {card, isAbility: true, ability, cdkCostHasX: !!cost.x},
            excludeCards: ability.cost.tap || ability.cost.sacSelf ? [card] : [],
          });
        }
        if (count <= 0 || !player.library.length) breakdown.safety -= 1000000;
        else if ((game.aiDecisionLog || []).some(decision => decision.turn === game.turnNo &&
          decision.playerId === player.idx && decision.chosen === actionLabel(action))) breakdown.timing -= 35;
      }
      // Helix Pinnacle with every land tapped: "{X}: put X tower counters" for
      // X=0, dozens of times a turn, each one put on the stack and resolved.
      else if (abilityAffordsOnlyZeroX(game, player, card, ability)) breakdown.safety -= 1000000;
      const routineDraw = effects.some(effect => effect.action === 'draw' && effect.who === 'you') &&
        effects.every(effect => ['draw', 'discard', 'scry', 'surveil', 'lose-life'].includes(effect.action) &&
          effect.who === 'you');
      // Price the complete payment, including "tap three untapped Zombies"
      // (which is not a tap-symbol cost). Tactical removal/untapping and crew
      // have their own outcome planners; do not charge them for an attacker
      // they remove or a blocker they create.
      const tapCost = ability?.cost;
      const routineValue = routineValueEffects(effects);
      if (routineValue && !isStationAbility(entry) && (tapCost?.tap || tapCost?.tapPermanents || tapCost?.mana) &&
          tapCost.tapPermanents?.totalPower === undefined) {
        const defense = privateData.tapDefense || (privateData.tapDefense = rankingTapDefense(game, player));
        const taps = tapCost.tap ? [card] : [];
        const info = tapCost.tapPermanents;
        if (info && Number.isInteger(info.n)) {
          const pool = game.bf().filter(candidate => candidate.ctrl === player && !candidate.tapped &&
            !taps.includes(candidate) && (!info.filter || info.filter(game, candidate, card, player)));
          taps.push(...tapPayment(game, player, pool, info.n, defense, taps));
        }
        if (tapCost.mana) {
          const mana = typeof tapCost.mana === 'function' ? tapCost.mana(game, card) : tapCost.mana;
          const cost = game.abilityManaCost(player, card, mana);
          taps.push(...manaTapPayment(game, player, cost, { card, isAbility: true, ability }, defense, taps));
        }
        const lifeLoss = effects.reduce((sum, effect) => effect.action === 'lose-life' && effect.who === 'you'
          ? sum + (Number(effect.n) || 0) : sum, Number(tapCost.life) || 0);
        breakdown.safety -= defense.exposure(taps, lifeLoss);
      }
      // Life is a cost here too (Doom Whisperer: "Pay 2 life: Surveil 2"). The
      // generic base score ignored it, so the bot paid itself down to its last
      // life for card quality. Price it like a spell's life cost, and treat a
      // repeatable look at the library as worth one payment per turn, not a loop.
      const lifeCost = Number(ability?.cost?.life || 0);
      if (lifeCost > 0) {
        const lifePressure = player.life <= 8 ? 3 : player.life <= 15 ? 1.35 : 0.55;
        breakdown.safety -= lifeCost * lifePressure;
        if (lifeCost >= player.life) breakdown.safety -= 1000000;
        const routineQuality = effects.length > 0 && effects.every(effect =>
          ['surveil', 'scry', 'draw', 'mill'].includes(effect.action) && (effect.who || 'you') === 'you');
        if (routineQuality) {
          const label = actionLabel(action);
          const repeats = (game.aiDecisionLog || []).filter(decision =>
            decision.turn === game.turnNo && decision.playerId === player.idx && decision.chosen === label).length;
          breakdown.safety -= repeats * 3;
          if (player.life - lifeCost < 12) breakdown.safety -= 50;
          // One look per turn from a comfortable total is good play.
          else if (!repeats && player.life - lifeCost >= 20) breakdown.resources += 2.2;
        }
      }
      const ownDraws = effects.reduce((sum, effect) => effect.action === 'draw' && effect.who === 'you' &&
        Number.isSafeInteger(effect.n) && effect.n > 0 ? sum + effect.n : sum, 0);
      if (routineDraw && immediateDrawWouldLose(game, player, ownDraws)) breakdown.safety -= 1000000;
      const pureSelfReturn = card.zone === 'battlefield' && card.ctrl === player && effects.length &&
        effects.every(effect => ['bounce', 'move-to-hand'].includes(effect.action) && effect.target === 'self');
      if (pureSelfReturn) {
        const removal = pendingCreatureRemoval(game, card);
        const combatDeath = sourceDiesInDeclaredCombat(game, card);
        // A declared blocker can draw before saving itself. Tapping it does
        // not undo its block, and damage still waits for another priority pass.
        const drawFirst = !removal && combatDeath && (q?.acts || []).some(row =>
          row.card === card && row.ability?.cost?.tap && row.ability.oracleOperation?.effects?.length &&
          row.ability.oracleOperation.effects.every(effect => effect.action === 'draw' && effect.who === 'you'));
        breakdown.base = removal || combatDeath ? drawFirst ? 2.4 : Math.max(breakdown.base, 12) : -100;
      }
      const pumpPlan = MTG.sacrificePumpPlan(game, player, entry);
      if (pumpPlan) breakdown.base = pumpPlan.score > 0 ? pumpPlan.score : -100;
      const copyValues = MTG.valkiCopyXValues(game, player, card, ability);
      if (copyValues) breakdown.base = copyValues.length ? 6 : -100;
      if (entry.turnFaceUp && card.ctrl === player) {
        // The controller knows the underlying card. Value what turning it up
        // actually unlocks, rather than giving every hidden 2/2 the same score.
        // Casting and ETB abilities do not happen when a permanent turns up.
        const original = entry.faceUpDef || card.meta.faceDownDef;
        const extraCounter = entry.faceUpKind === 'megamorph' ? 1 : 0;
        // As-turns-up replacements can add counters or choose a copy before
        // state-based actions (Hooded Hydra, Vesuvan Shapeshifter). Their
        // printed 0/0 is not a prediction of the resulting creature.
        const power = original.asTurnFaceUp ? NaN : Number(original.power);
        const toughness = original.asTurnFaceUp ? NaN : Number(original.toughness);
        if (Number.isFinite(power)) breakdown.combat += (power - 2 + extraCounter) * 1.1;
        if (Number.isFinite(toughness)) {
          breakdown.combat += (toughness - 2 + extraCounter) * 0.55;
          const remaining = card.toughness + toughness - 2 + extraCounter;
          if ((original.types || []).includes('Creature') && (remaining <= 0 ||
            remaining <= card.damage && !(original.kws || []).includes('indestructible') && !card.kw('indestructible'))) breakdown.safety -= 100;
        }
        if (!card.cur?.abilitiesDisabled) {
          breakdown.combat += (original.kws || []).filter(keyword => !card.kw(keyword)).length * 1.2;
          breakdown.resources += (original.mana ? 2 : 0) + (original.abilities || []).length * 1.2 + (original.statics || []).length * 1.5;
          breakdown.synergy += (original.triggers || []).filter(trigger => trigger.on === 'turnedFaceUp').length * 4;
          breakdown.resources += (original.triggers || []).filter(trigger =>
            !['etb', 'cast', 'turnedFaceUp'].includes(trigger.on) && !trigger.zone).length;
        }
        breakdown.resources -= U.mv(entry.faceUpCost || '') * 0.45;
      }
      if(entry.c1719IgnoreArbiter){const search=(q.casts||[]).some(e=>/search (?:your|their|target player's|a) library/i.test(e.card.def.oracle||'')&&(()=>{const cost=game.spellCost(player,e.card,{...e.alt,from:e.from});return game.canPayMana(player,{...cost,generic:cost.generic+2},{card:e.card,castOpts:e.alt||{}});})());breakdown.base=search?25:-100;}
      const selfStatLabel = /^([+-]\d+)\/([+-]\d+)$/.exec(String(
        entry.label || ability && ability.label || '',
      ).trim());
      if (selfStatLabel) {
        const toughnessDelta = Number(selfStatLabel[2]);
        const toughnessLeft = Number(card.toughness || 0) - Number(card.damage || 0);
        // Repeatable firebreathing-style abilities may trade toughness for
        // power. Never let the bot choose an activation whose own resolution
        // would put the source at zero toughness and immediately kill it.
        if (toughnessDelta < 0 && toughnessLeft + toughnessDelta <= 0) {
          breakdown.safety -= 100;
        }
      }
      if (entry.equip || ability?.equip) {
        const clampPlan = entry.equip && MTG.skullclampEquipPlan(game, player, card);
        if (clampPlan) breakdown.base = clampPlan.score;
        breakdown.synergy += profile.primarySynergies.includes('equipment') || profile.primarySynergies.includes('voltron') ? 3 : 1;
        const attachment = (card.def.oracleImplementation || [])
          .filter(operation => operation.kind === 'attachment-grant');
        if (attachment.length && !clampPlan) {
          const toughness = attachment.reduce((sum, operation) => sum + Number(operation.toughness || 0), 0);
          const viable = game.creatures(player).filter(host => host.iid !== card.attachedTo &&
            Number(host.toughness || 0) - Number(host.damage || 0) + toughness > 0);
          if (!viable.length) breakdown.safety -= 100;
        }
        // Premještanje već prikačene opreme između dva jednako dobra
        // hosta ne smije pojesti cijelu main fazu.
        if (card.attachedTo && !clampPlan) breakdown.timing -= 9;
      }
      if (entry.crew) breakdown.combat += phase === 'main1' ? 2.5 : -0.5;
      // Do not crew a Vehicle and then spend its attack on a routine tap
      // ability (e.g. Battlewagon's energy/draw). This also covers the empty
      // beginning-of-combat window; valuable responses can still outweigh
      // the lost attack, and postcombat utility remains available.
      if (ability?.cost?.tap && card.hasSub('Vehicle') && card.is('Creature')) {
        const attackValue = vehicleAttackValue(game, player, card);
        if (attackValue > 0) breakdown.combat -= 6 + attackValue;
      }
      if (entry.cycling) breakdown.resources += player.hand.length < 4 ? 1.5 : 0.4;
      if(entry.cycling)for(const payment of game.cyclingDefinition(player,card,entry)?.oracleAdditionalCosts||[]){
        if(payment.kind==='payLife')breakdown.safety-=player.life<=payment.amount.value?10000:payment.amount.value*(player.life<10?2:0.15);
        if(payment.kind==='sacrifice'&&payment.object?.types?.includes('Land')&&game.lands(player).length<=payment.quantity.min+2)breakdown.resources-=8;
      }
      if (entry.foretell) breakdown.resources += player.hand.length > 3 ? 1.4 : 0.5;
      if (entry.ninjutsu) breakdown.combat += 5;
      // Ne cycluj land dok si kratak sa landovima a land drop je još otvoren
      if (entry.cycling && card.is('Land') && game.turnPlayer === player &&
        player.landsPlayed < game.landPlayLimit(player) && game.lands(player).length < 5) breakdown.resources -= 8;
      const sem = inferCardSemantics(entry.turnFaceUp ? entry.faceUpDef || card.meta.faceDownDef : card.def);
      breakdown.synergy += sem.synergyTags.filter(tag => profile.primarySynergies.includes(tag)).length * 0.7;
      const abilityTargets = typeof ability?.targets === 'function' ? ability.targets(game, card, {player}) || [] : ability?.targets || [];
      // "{T}, Sacrifice a creature: Destroy target creature" at a creature
      // that cannot be destroyed pays the cost for nothing. What an ability
      // would remove counts only where it removes it.
      const firstTarget = abilityTargets[0];
      const firstGoal = String(firstTarget?.aiHint?.goal || '');
      const firstLegal = firstTarget && (!firstGoal || /^(?:removal|destroy)/i.test(firstGoal))
        ? game.legalTargets(firstTarget, card, player) : null;
      const destroyAbility = !!firstLegal && choiceDestroys(game, player, {
        src: card, spec: firstTarget, aiHint: firstTarget.aiHint, prompt: firstTarget.prompt, ability, candidates: firstLegal,
        targetStep: 1, targetSteps: abilityTargets.length });
      const removable = target => target instanceof U.CardInst && target.ctrl !== player &&
        !(destroyAbility && survivesDestroy(target, ability?.label || card.def.oracle));
      if (abilityTargets.some(spec => spec.aiHint && spec.aiHint.goal === 'removal')) {
        const candidates = (firstLegal || game.legalTargets(firstTarget, card, player)).filter(removable);
        const best = Math.max(0, ...candidates.map(target => permanentGameValue(game, target, player)));
        breakdown.threat += best * 0.75;
        if (best < 3) breakdown.timing -= 5;
      }
      // A required destroy with nothing of an opponent's to destroy is held.
      if (destroyAbility && !(firstTarget.upTo || firstTarget.min === 0) && ability?.loyalty === undefined &&
        firstLegal.some(target => target instanceof U.CardInst && target.ctrl !== player) && !firstLegal.some(removable)) breakdown.timing -= 12;
      // Score the actual benefit for each target slot, including timing and
      // redundant keywords. Optional empty targets can still grow loyalty.
      for (const spec of abilityTargets) {
        if (!/^(protect|buff|pump|untap)$/.test(String(spec.aiHint?.goal || ''))) continue;
        const candidates = game.legalTargets(spec, card, player);
        const best = Math.max(0, ...candidates.map(target => targetValue(game, player, target,
          {src: card, spec, aiHint: spec.aiHint})));
        const optional = spec.upTo || spec.min === 0;
        if (!best && !(optional && ability.loyalty > 0)) breakdown.safety -= 60;
        else if (ability.loyalty !== undefined) breakdown.synergy += Math.min(12, best * 0.55);
      }
      if (ability?.loyalty !== undefined) breakdown.resources += ability.loyalty > 0
        ? Math.min(4, ability.loyalty * 0.8) : -Math.min(4, -ability.loyalty * 0.35);
      if (q && q.type === 'priority') {
        const top = game.stack[game.stack.length - 1];
        if (top && top.ctrl === player) breakdown.timing -= 45;
        if (!top && game.turnPlayer === player && phase !== 'combat'&&!ability?.oracleForecast) breakdown.timing -= 35;
      }
    } else if (action.kind === 'pass' || action.kind === 'done') {
      breakdown.base = 0.2;
      const interaction = (player.hand || []).filter(card => {
        const roles = inferCardSemantics(card.def).roles;
        const instantSpeed = card.is('Instant') || (card.def.kws || []).includes('flash');
        return instantSpeed && roles.some(role => ['counterspell', 'single-target-removal', 'protection', 'combat-trick'].includes(role));
      });
      if (interaction.length && availableManaEstimate(game, player) > 0) breakdown.timing += phase === 'main1' ? 2.4 : 1.2;
      // Spell-heavy playbook: ending the turn with an answer and the mana for
      // it is a real play, not a missed one.
      if (game.turnPlayer === player && (phase === 'main1' || phase === 'main2')) {
        const held = heldInstantAnswers(player, null);
        const reserveWeight = answerReserveWeight(profile, held);
        if (reserveWeight && reserveManaEstimate(game, player) >= cheapestManaValue(held) &&
          tableWorthAnswering(game, player)) breakdown.timing += 1.5 + reserveWeight;
      }
      if (q && q.type === 'priority' && game.stack.length) {
        const top = game.stack[game.stack.length - 1];
        if (top.ctrl === player) breakdown.timing += 30;
        if (top.ctrl !== player && top.targets && top.targets.flat().some(target => target && (target === player || target.ctrl === player))) breakdown.safety -= 10;
      }
      if (q && q.type === 'priority' && !game.stack.length && game.turnPlayer === player && phase !== 'combat'&&
        !(q.acts||[]).some(entry=>entry.handAbility&&entry.card.def.handAbility?.oracleForecast&&
          entry.card.def.handAbility.aiScore?.(game,entry.card,player)>0)) breakdown.timing += 25;
    } else if (action.kind === 'declareAttackers' || action.kind === 'declareBlockers') {
      breakdown.combat = action._combatScore || 0;
      breakdown.safety = action._survivalScore || 0;
    } else if (action.kind === 'chooseTargets') {
      breakdown.choice = action.picks.reduce((sum, target) => sum + targetValue(game, player, target, q || {}), 0);
      if(q?.aiHint?.goal==='exchange-control-v9'&&action.picks.length===2){const [first,second]=action.picks;breakdown.choice=first.ctrl===second.ctrl?0:action.picks.reduce((sum,c)=>sum+(c.ctrl===player?-1:1)*permanentGameValue(game,c,player),0)+1;}
    } else if (action.kind === 'bottomCards') {
      breakdown.choice = openingPlan(player, player.hand.filter(card => !action.picks.includes(card))).score;
    } else if (action.kind === 'chooseCards') {
      if(q?.aiHint?.kind==='amplify-v9')breakdown.choice=action.picks.length*10;
      else if(q?.aiHint?.kind==='devour-v9'){
        const count=action.picks.length,n=q.aiHint.n==='devoured'?count:Number(q.aiHint.n),survives=Number(q.aiHint.source.def.toughness)+count*n>0;
        breakdown.choice=(survives?0:-100)+count*n*2-action.picks.reduce((sum,c)=>sum+permanentGameValue(game,c,player),0);
      }
      else if(q?.aiHint?.kind==='champion-v9')breakdown.choice=action.picks.length?20-permanentGameValue(game,action.picks[0],player):-20;
      else if (action.kind === 'chooseCards' && q && q.aiHint && q.aiHint.kind === 'crew') {
        const need = Math.max(0, Number(q.aiHint.need) || 0);
        const power = action.picks.reduce((sum, card) => sum + (q.aiHint.evidenceV14?card.mv:q.aiHint.teamworkV14?card.power:q.aiHint.saddleV10?MTG.oracleSaddlePowerV10(card):game.vehicleCrewPower(card)), 0);
        if (power < need) breakdown.choice = -1000;
        else {
          const tapCost = action.picks.reduce((sum, card) => sum + permanentGameValue(game, card, player), 0);
          const excessPower = Number.isFinite(q.aiHint.need) ? Math.max(0, power - need) : 0;
          breakdown.choice = 20 - tapCost - excessPower * 1.5 - action.picks.length * 0.4;
        }
      } else {
        breakdown.choice = action.picks.reduce((sum, card) => sum + choiceCardValue(game, player, card, q || {}), 0);
      }
      if (tapChoiceKinds.has(q?.aiHint?.kind)) {
        const defense = privateData.tapDefense || (privateData.tapDefense = rankingTapDefense(game, player));
        breakdown.safety -= defense.exposure(action.picks);
      }
    } else if (action.kind === 'chooseOption') {
      const hintKind = q && q.aiHint && q.aiHint.kind;
      if(hintKind==='entryForm'){
        const form=q.aiHint.forms?.[Number(action.value)];
        if(form){
          const keywords=form.keywords||[];
          breakdown.choice=form.power*(keywords.includes('defender')?0:1.2)+form.toughness*0.5+
            (keywords.includes('flying')?2.5:0)+(keywords.includes('vigilance')?1:0);
        }
      } else if(hintKind==='splice-v11'){
        const extra=action.option?.card;
        breakdown.choice=extra?6-MTG.mv(extra.def.oracleSpliceV11.cost)*0.4:0;
        for(const spec of extra?.def.targets||[]){
          const best=Math.max(-20,...game.legalTargets(spec,q.aiHint.card,player).map(target=>targetValue(game,player,target,{src:q.aiHint.card,spec,aiHint:spec.aiHint})));
          breakdown.choice+=best;
        }
      } else if(hintKind==='c13Vault'){
        breakdown.choice=action.value==='no'?10:0;
      } else if(hintKind==='tradeSecrets'){
        breakdown.choice=action.value===(player.hand.length<7&&player.library.length>4?'yes':'no')?10:0;
      } else if(hintKind==='recover-v9'){
        breakdown.choice=action.value===(game.canPayMana(player,MTG.parseCost(q.aiHint.cost))?'yes':'no')?10:0;
      } else if(hintKind==='mutateOrder'){
        const {definition,host}=q.aiHint,def=action.value==='over'?definition:MTG.C1920.snapshotCopy(host);
        breakdown.choice=(Number(def.power)||0)*1.2+(Number(def.toughness)||0);
      } else if(hintKind==='exertAttack'){
        breakdown.choice=action.value===MTG.OracleV8Exert.choose(game,player,q)?10:0;
      } else if(hintKind==='exploit'){
        breakdown.choice=action.value===MTG.OracleV8Exploit.choose(game,player,q)?10:0;
      } else if(hintKind==='tapUntap'){
        const target=q.aiHint.target,desired=target?.ctrl===player?'untap':'tap',unchanged=target?.tapped===(desired==='tap');
        const picked=unchanged&&(q.options||[]).some(row=>row.key==='none')?'none':desired;
        breakdown.choice=action.value===picked?10:0;
      } else if(hintKind==='combatAsUnblocked'){
        const {card,blockers=[],amount=0,defender}=q.aiHint;
        const defendingPlayer=defender instanceof MTG.Player;
        const projected=defendingPlayer&&card&&projectedPlayerDamage(card,amount);
        const lethal=defendingPlayer ? projected && (!game.canLoseGame || game.canLoseGame(defender)) &&
          (projected.life>=defender.life || (defender.poison||0)+projected.poison>=10 || commanderHitLethal(game,defender,card,amount))
          : defender?.is?.('Battle') ? (defender.counters.defense||0)<=amount
          : defender?.is?.('Planeswalker')&&(defender.counters.loyalty||0)<=amount;
        let remaining=amount,removal=0;
        for(const blocker of blockers.slice().sort((a,b)=>(a.toughness-a.damage)-(b.toughness-b.damage))){
          const need=card?.kw('deathtouch')?1:Math.max(0,blocker.toughness-blocker.damage);
          if(remaining>=need&&!blocker.kw('indestructible'))removal+=permanentGameValue(game,blocker,player)*0.35;
          remaining-=Math.min(remaining,need);
        }
        breakdown.choice=action.value==='yes'?(lethal?1000:amount*(card?.kw('infect')?3:0.8)):removal;
      } else if(hintKind==='entryCounterOpponent'){
        breakdown.choice=-20*game.bf().filter(card=>card.ctrl.idx===Number(action.value)&&card.is('Creature')).length;
      } else if(hintKind==='drawReplacementOptional'){
        const accept=q.aiHint.mode==='abundance'?true:q.aiHint.mode==='skip'?!player.library.length:(q.aiHint.source?.counters.study||0)<3&&player.hand.length>2;
        breakdown.choice=action.value===(accept?'yes':'no')?10:0;
      } else if(hintKind==='abundance'){
        const wantLand=game.lands(player).length<4&&player.hand.filter(card=>card.is('Land')).length<2;
        breakdown.choice=action.value===(wantLand?'land':'nonland')?10:0;
      } else if(hintKind==='damagePreventionSource'){
        breakdown.choice=U.OracleV8SourcePrevention.threat(game,player,action.option?.card);
      } else if(hintKind==='damageRedirectionSourceV20'){
        breakdown.choice=U.OracleV20Damage.sourceThreat(game,player,action.option?.card);
      } else if(hintKind==='oracleLibraryChoice'){
        const card=q.aiHint.card,wantTop=card&&(card.mv>=3||card.is?.('Creature'));
        breakdown.choice=action.value===(wantTop?'top':'bottom')?10:0;
      } else if(hintKind==='oracleKeyword'){
        const cards=q.aiHint.cards||[],key=action.value;breakdown.choice=cards.some(card=>card.kw?.(key))?-5:({flying:8,'double strike':9,lifelink:player.life<15?12:5,deathtouch:6,haste:game.phase==='main1'&&cards.some(card=>card.sick)?10:1,vigilance:4,trample:5,menace:4,reach:3}[key]||2);
      } else if(hintKind==='oracleProtection'){
        const quality=action.option?.quality,threats=[...game.bf().filter(card=>card.ctrl!==player),...game.stack.filter(row=>row.ctrl!==player).map(row=>row.card||row.src).filter(Boolean)];
        const matches=card=>quality?.kind==='color'?card.colors?.includes(quality.value):quality?.kind==='type'?card.is?.(quality.value):quality?.kind==='colorless'?card.colors?.length===0:false;
        breakdown.choice=threats.filter(matches).reduce((sum,card)=>sum+1+Math.max(0,card.power||0)+(card.zone==='stack'?15:0),0);
        if (quality?.kind === 'color') breakdown.choice = (q.aiHint.cards || []).reduce((sum, card) => {
          const effect = {action: 'grant-protection', target: 0, choose: 'color', chooser: 'you', aiColor: quality.value};
          const plan = reactionEffectPlan(game, player, card, {cost: {}}, [effect], [{}], [card]);
          return sum + (plan?.score || 0);
        }, 0);
      } else if(hintKind==='oracleUnlessPayment'){
        const cost=action.option?.payment,mana=cost?.mana?U.parseCost(cost.mana):null;
        breakdown.choice=!cost?0:cost.kind==='mana'?12-mana.generic-mana.pips.length:cost.kind==='life'?(player.life>cost.n+5?8-cost.n:-20):cost.kind==='discard'?5-cost.n:cost.kind==='tap'?8-cost.n:3-cost.n;
        if(cost?.kind==='draw'){
          const doublers=game.bf().filter(card=>card.ctrl===player&&card.def.drawDouble).length;
          const extra=cost.n>0&&!player.hand.length&&game.bf().some(card=>card.ctrl===player&&card.def.drawWhileEmptyExtra)?1:0;
          breakdown.choice=player.library.length>=cost.n*Math.pow(2,doublers)+extra?8+cost.n:-1000;
        }
      } else if(hintKind==='oracleMiracleReveal'||hintKind==='oracleMiracleCast'){
        breakdown.choice=action.value==='yes'?(q.aiHint.affordable?Math.max(2,cardDefinitionValue(q.aiHint.card.def)): -10):0;
      } else if (hintKind === 'oracleUpkeepCost') {
        const p=q.aiHint.payment,n=q.aiHint.n,source=q.aiHint.src;
        let value=q.aiHint.sourceLive?Math.max(8,permanentGameValue(game,source,player)):0,price=n;
        if(p.kind==='additional'){
          const cost=p.cost;
          if(cost.kind==='payLife')price=cost.amount.value*n*(player.life<=10?4:0.6);
          else {const pool=cost.kind==='discard'?player.hand:game.bf().filter(card=>card.ctrl===player&&(!cost.object.types||cost.object.types.some(type=>card.is(type))));
            const values=pool.map(card=>cardDefinitionValue(card.def)).sort((a,b)=>a-b);price=values.slice(0,cost.quantity.min*n).reduce((sum,v)=>sum+v,0)*0.65;}
        } else if(p.kind==='draw'){
          const doubled=Math.pow(2,game.bf().filter(card=>card.ctrl===player&&card.def.drawDouble).length),extra=!player.hand.length&&game.bf().some(card=>card.ctrl===player&&card.def.drawWhileEmptyExtra)?1:0;
          price=player.library.length<n*doubled+extra?10000:-4*n;
        } else if(p.kind==='add-mana')price=-n;
        else if(p.kind==='self-counter')price=n*2+(source.toughness<=n?value:0);
        else if(p.kind==='graveyard-bottom')price=n*0.5;
        breakdown.choice=action.value==='yes'?value-price:0;
      } else if (hintKind === 'oracleUpkeepLifeRecipient') {
        const recipient=game.players.find(p=>String(p.idx)===action.value);
        breakdown.choice=recipient?-recipient.life:0;
      } else if (hintKind === 'riot') {
        const card = q.aiHint.card;
        const canAttackNow = card && game.turnPlayer === player && game.phase === 'main1' && !card.tapped;
        breakdown.choice = action.value === (canAttackNow ? 'haste' : 'counter') ? 12 : 0;
      } else if (hintKind === 'payLifeForUntappedLand') {
        const shouldPay = typeof MTG.shouldBotPayLifeForUntappedLand === 'function' &&
          MTG.shouldBotPayLifeForUntappedLand(game, player, q.aiHint.card, q.aiHint.life);
        if (action.value === 'pay') breakdown.choice = shouldPay ? 25 : -100;
        else if (action.value === 'tapped') breakdown.choice = shouldPay ? -5 : 15;
      } else if (hintKind === 'unleash') {
        breakdown.choice = action.value === 'counter' ? 8 : 0;
      } else if (hintKind === 'extort') {
        breakdown.choice = action.value === 'yes' && player.life > 2 ? 8 : 0;
      } else if (hintKind === 'entwine') {
        const extraModes = Math.max(1, Number(q.aiHint.modeCount || 0) - Number(q.aiHint.printedMax || 0));
        const cost = q.aiHint.cost || {};
        let price = 0;
        if (cost.kind === 'mana') {
          const parsed = U.parseCost(cost.mana || '');
          price = parsed.generic + parsed.pips.length * 1.35;
        } else if (cost.kind === 'sacrifice') {
          const lands = game.bf().filter(card => card.ctrl === player && card.is('Land')).length;
          price = Number(cost.n || 0) * (lands <= Number(cost.n || 0) + 2 ? 8 : 2.5);
        }
        breakdown.choice = action.value === 'yes' ? extraModes * 12 - price : 0;
      } else if (hintKind === 'chooseType') {
        const counts = q.aiHint.counts || {};
        const type = String(action.value || '');
        breakdown.choice = Number(counts[type] || action.option && action.option.count || 0) * 3 +
          (type === 'Hero' && player.deck && player.deck.name === 'Avengers Assemble' ? 25 : 0);
      } else if (hintKind === 'oracleColorChange') {
        // Visible board affinity is a deterministic local choice for effects
        // changing a permanent's color; it is not a mana-production choice.
        breakdown.choice = Number(q.aiHint.scores?.[String(action.value || '')] || 0) * 3;
      } else if (hintKind === 'oracleSearchScopes') {
        // Zone choices use public graveyards and our own hand only. No
        // library identities are available until that zone is searched.
        breakdown.choice = Number(q.aiHint.scores?.[String(action.value || '')] || 0);
      } else if (hintKind === 'photonMana') {
        const color = String(action.value || '');
        const cards = [...player.hand, ...player.command];
        const demand = cards.reduce((sum, card) =>
          sum + ((card.def.cost || '').match(new RegExp(`\\{${color}[^}]*\\}`, 'g')) || []).length, 0);
        breakdown.choice = demand * 3 + Math.max(0, 2 - (player.pool[color] || 0));
      } else if (hintKind === 'manaColor') {
        const color = String(action.value || '');
        const cards = [...player.hand, ...player.command];
        const demand = cards.reduce((sum, card) =>
          sum + ((card.def.cost || '').match(new RegExp(`\\{${color}[^}]*\\}`, 'g')) || []).length, 0);
        breakdown.choice = demand * 2.2 + Math.max(0, 2 - (player.pool[color] || 0)) * 0.6;
      } else if (hintKind === 'dredge') {
        breakdown.choice = action.option && action.option.card
          ? choiceCardValue(game, player, action.option.card, q || {}) + Number(action.option.card.def.dredge?.n ?? action.option.card.def.dredge ?? 0) * 0.35
          : 0;
      } else if (hintKind === 'quinjetMode') {
        const handHero = player.hand.filter(card => card.is('Creature') && card.hasSub('Hero'))
          .map(card => cardDefinitionValue(card.def)).sort((a, b) => b - a)[0];
        const graveHero = player.graveyard.filter(card => card.is('Creature') && card.hasSub('Hero'))
          .map(card => cardDefinitionValue(card.def)).sort((a, b) => b - a)[0];
        breakdown.choice = action.value === '0'
          ? (Number.isFinite(handHero) ? handHero + 4 : -100)
          : (Number.isFinite(graveHero) ? graveHero * 0.7 + 2 : -100);
      } else if (hintKind === 'visionMode') {
        const vision = q.aiHint.card;
        const threatened = vision && vision.zone === 'battlefield' && vision.toughness - vision.damage <= 1;
        breakdown.choice = action.value === 'phase' ? (threatened ? 18 : 1) : (threatened ? 2 : 9);
      } else if (hintKind === 'fantasticPay') {
        if (action.value !== 'yes') breakdown.choice = 0;
        else if (q.aiHint.effect === 'thing') {
          const counters = game.bf().filter(card => card.ctrl === player)
            .reduce((sum, card) => sum + Object.values(card.counters || {}).reduce((a, n) => a + Math.max(0, n), 0), 0);
          breakdown.choice = counters > 0 ? counters * 2.4 - 2.5 : -25;
        } else if (q.aiHint.effect === 'torch') {
          const torch = q.aiHint.src || q.data && q.data.card;
          breakdown.choice = Math.max(0, player.opponents(game).length - 1) * Math.max(2, torch && torch.power || 3) - 2;
        } else {
          const attackers = q.data && q.data.attackers || [];
          breakdown.choice = attackers.length ? Math.max(...attackers.map(card => Math.max(0, card.power))) + game.creatures(player).length * 0.8 - 2 : -20;
        }
      } else if (hintKind === 'willieDraw') {
        if (action.value !== 'yes') breakdown.choice = 0;
        else {
          const protectedPlayer = q.aiHint.protectedPlayer;
          const attackPower = game.creatures(player).filter(card => !card.tapped && !card.cur.cantAttack)
            .reduce((sum, card) => sum + Math.max(0, card.power), 0);
          const targetThreat = protectedPlayer ? playerThreatForGame(game, player, protectedPlayer) : 0;
          breakdown.choice = 4.5 + Math.max(0, 5 - player.hand.length) * 0.65 - attackPower * 0.28 - targetThreat * 0.08;
        }
      } else if (hintKind === 'cosmicCopy') {
        if (action.value !== 'yes') breakdown.choice = 0;
        else {
          const spell = q.data && q.data.so && q.data.so.card;
          breakdown.choice = spell ? cardDefinitionValue(spell.def) + 2 : 1;
          if (spell && inferCardSemantics(spell.def).roles.includes('board-wipe')) {
            const mine = boardValueFor(game, player);
            const theirs = player.opponents(game).reduce((sum, opponent) => sum + boardValueFor(game, opponent), 0);
            breakdown.choice += (theirs - mine) * 0.35;
            if (mine > theirs) breakdown.safety -= 16;
          }
        }
      } else if (hintKind === 'fantasticarSacrifice') {
        const tokenPayoffs = game.bf().filter(card => card.ctrl === player && /token/i.test(card.def.oracle || '')).length;
        breakdown.choice = action.value === 'yes' ? 13 + tokenPayoffs * 1.4 : 0;
      } else if (hintKind === 'explore') {
        const card = q.aiHint.card;
        const value = card ? cardDefinitionValue(card.def) : 0;
        breakdown.choice = action.value === 'top' ? value : Math.max(0, 3 - value);
        if (game.format === 'standard' && player.library.length === 1 && action.value === 'gy') breakdown.safety -= 100;
      } else if (hintKind === 'heraldReveal') {
        breakdown.choice = action.value === 'yes'
          ? cardDefinitionValue(q.aiHint.card && q.aiHint.card.def) + 3
          : 0;
      } else if (hintKind === 'vote') {
        breakdown.choice = tacticalVoteScore(game, player, action.option, q);
      } else if (hintKind === 'chooseOpponent') {
        breakdown.choice = opponentChoiceScore(game, player, action.option, q);
      } else if (hintKind === 'abstractPile') {
        breakdown.choice = Number(action.option && action.option.denyValue || 0);
      } else if (hintKind === 'clashPlace') {
        const value = q.aiHint.card ? cardDefinitionValue(q.aiHint.card.def) : 0;
        breakdown.choice = action.value === 'top' ? value : Math.max(0, 3.2 - value);
      } else if (hintKind === 'ward' && q.aiHint && q.aiHint.payment === 'blight') {
        const price = wardPrice(game, player, { blight: q.aiHint.n || 1 });
        const benefit = blightWardBenefit(game, player, q);
        breakdown.choice = action.value === 'yes' ? (Number.isFinite(price) && benefit > 0 ? benefit - price : -100) : 0;
      } else if (hintKind === 'burningCuriosity') {
        const amount = q.aiHint.n || 1;
        const best = game.creatures(player).map(card => blightRecipientValue(game, player, card, amount))
          .sort((a, b) => b - a)[0];
        breakdown.choice = action.value === 'yes' ? (Number.isFinite(best) ? best + 5.5 : -100) : 0;
      } else if (hintKind === 'attackDestination') {
        const target = action.option && action.option.target;
        if (target instanceof U.Player) {
          const tokenPower = Math.max(1, q.aiHint && q.aiHint.token && q.aiHint.token.power || 1);
          breakdown.choice = ((target.startingLife || 40) - target.life) * 0.35 + playerThreatForGame(game, player, target) * 0.16 +
            (target.life <= tokenPower ? 40 : 0);
        } else if (target instanceof U.CardInst) {
          breakdown.choice = permanentGameValue(game, target, player) + Math.max(0, 6 - (target.counters[target.is('Battle') ? 'defense' : 'loyalty'] || 0));
        }
      } else if (hintKind === 'myriadCopy') {
        const source = q.aiHint && q.aiHint.src;
        const superTypes = source ? ((source.cur && source.cur.super) || source.def.super || []) : [];
        const legendary = superTypes.includes('Legendary');
        const hasValue = source && ((source.def.triggers || []).some(trigger => trigger.on === 'etb' || trigger.on === 'lto' || trigger.on === 'dies'));
        breakdown.choice = action.value === 'yes' ? (legendary && !hasValue ? -6 : 6) : 0;
      } else if (hintKind === 'temptingOffer') {
        const caster = q.aiHint && q.aiHint.caster;
        const x = Number(q.aiHint && q.aiHint.x || 0);
        const need = player.life <= 12 ? 1.8 : game.creatures(player).length <= 2 ? 1.2 : 0.75;
        const casterThreat = caster ? playerThreatForGame(game, player, caster) : 20;
        breakdown.choice = action.value === 'yes' ? x * need - x * (0.8 + casterThreat / 45) : 0;
      } else if (hintKind === 'gixDraw') {
        breakdown.choice = action.value === 'yes'
          ? (player.library.length ? 4.2 + Math.max(0, 5 - player.hand.length) * 0.6 - (player.life <= 4 ? 8 : 0.5) : -100)
          : 0;
      } else if (hintKind === 'bitterTriumphCost') {
        const cheapest = player.hand.filter(card => card !== q.aiHint.card)
          .map(card => cardDefinitionValue(card.def)).sort((a, b) => a - b)[0];
        if (action.value === 'discard') breakdown.choice = MTG.standardReanimationDiscard(game, player, q)
          ? 8 : Number.isFinite(cheapest) ? -cheapest : -100;
        else {
          const lifeCost = Number(q.aiHint.life || 3);
          breakdown.choice = -lifeCost * (player.life <= 8 ? 3 : player.life <= 15 ? 1.25 : 0.55);
        }
      } else if (hintKind === 'oracleEndure') {
        const n=Number(q.aiHint.n)||0,source=q.aiHint.source;
        const usefulKeyword=source&&['flying','trample','lifelink','double strike'].some(keyword=>source.kw(keyword));
        breakdown.choice=action.value==='spirit'?3+n*1.8+(game.creatures(player).length<2?2:0):n*(usefulKeyword?2.4:1.6)+1;
      } else if (hintKind === 'fabricate') {
        const tokenEngines = game.bf().filter(card => card.ctrl === player &&
          /token|creature.*enter|leaves the battlefield|dies/i.test(card.def.oracle || '')).length;
        breakdown.choice = action.value === 't' ? 5.5 + tokenEngines * 1.4 : 4.1;
      } else if (hintKind === 'willMardu') {
        if (action.value === '0') {
          breakdown.choice = Math.max(0, ...game.players.filter(target => !target.lost)
            .map(target => game.creatures(target).length)) * 2.6;
        } else {
          const damage = game.creatures(player).length;
          breakdown.choice = Math.max(0, ...game.bf().filter(card => card.is('Creature') && card.ctrl !== player)
            .map(card => card.toughness - card.damage <= damage ? permanentGameValue(game, card, player) : 0));
        }
      } else if (hintKind === 'sunTitanReturn') {
        const card = q.aiHint && q.aiHint.card;
        breakdown.choice = action.value === 'yes' && card ? cardDefinitionValue(card.def) + 2 : 0;
      } else if (hintKind === 'glissaMode') {
        if (action.value === '0') breakdown.choice = 4 + Math.max(0, 5 - player.hand.length) * 0.45;
        if (action.value === '1') {
          const best = Math.max(0, ...game.bf().filter(card => card.is('Enchantment'))
            .map(card => card.ctrl === player ? -permanentGameValue(game, card, player) : permanentGameValue(game, card, player)));
          breakdown.choice = best;
        }
        if (action.value === '2') {
          breakdown.choice = Math.max(0, ...game.bf().map(card => Object.entries(card.counters || {})
            .reduce((sum, [kind, amount]) => sum + counterRemovalValue(card, player, kind, Math.min(3, amount)), 0))) * 2.5;
        }
      } else if (hintKind === 'moveCounterKind') {
        const target = q.aiHint && q.aiHint.target;
        breakdown.choice = target ? -counterRemovalValue(target, player, action.value, 1) * 4 : 0;
      } else if (hintKind === 'tokenReplacementOrder') {
        const name = action.option && action.option.source && action.option.source.name || action.option && action.option.label || '';
        breakdown.choice = name === 'Academy Manufactor' ? 30 :
          name === 'Adrix and Nev, Twincasters' ? 20 : name === 'Esix, Fractal Bloom' ? 5 : 10;
      } else if (hintKind === 'innocuousUntap') {
        const useful = game.lands(player).some(card => card.tapped);
        breakdown.choice = action.value === 'yes' ? (useful ? 10 : -8) : (useful ? -2 : 5);
      } else if (hintKind === 'killerService') {
        const cheapest = game.bf().filter(card => card.ctrl === player && card.isToken)
          .map(card => permanentGameValue(game, card, player)).sort((a, b) => a - b)[0];
        breakdown.choice = action.value === 'yes' ? (Number.isFinite(cheapest) ? 8 - cheapest : -100) : 0;
      } else if (hintKind === 'ransom') {
        const threat = game.bf().filter(card => card.ctrl !== player && card.is('Creature'))
          .map(card => permanentGameValue(game, card, player)).sort((a, b) => b - a)[0] || 0;
        if (action.value === 'goad') breakdown.choice = threat >= 5 ? threat + 2 : 1;
        if (action.value === 'cloak') breakdown.choice = player.library.length
          ? 4 + (profile.primarySynergies.includes('tokens') ? 3 : 0) : -100;
        if (action.value === 'draw') breakdown.choice = 4.5 + Math.max(0, 5 - player.hand.length) * 0.8;
      } else if (hintKind === 'creatureType') {
        breakdown.choice = Number(action.option && action.option.keepValue || 0) * 1.4;
      } else if (hintKind === 'citadelSiege') {
        const own = game.creatures(player);
        const hostile = game.bf().filter(card => card.is('Creature') && card.ctrl !== player);
        const counterSynergy = own.filter(card => (card.counters['+1/+1'] || 0) > 0 ||
          /counter|coven/i.test(card.def.oracle || '')).length;
        const tapValue = hostile.reduce((best, card) => Math.max(best, permanentGameValue(game, card, player)), 0);
        breakdown.choice = action.value === 'khans'
          ? (own.length ? 8 + counterSynergy * 3 : -2)
          : (hostile.length ? 2 + tapValue * 0.35 : -3);
      } else if (hintKind === 'eternalWitness') {
        breakdown.choice = action.value === 'yes' ? cardDefinitionValue(q.aiHint.card.def) + 2 : 0;
      } else if (hintKind === 'enduringScalelord') {
        breakdown.choice = action.value === 'yes' ? 5 : 0;
      } else if (hintKind === 'lifecrafterPay') {
        breakdown.choice = action.value === 'yes' ? 4 + Math.max(0, 5 - player.hand.length) * 0.4 : 0;
      } else if (hintKind === 'typhoidMary') {
        if (action.value === 't') breakdown.choice = 2.8 + (availableManaEstimate(game, player) < 5 ? 0.8 : 0);
        if (action.value === 'd') breakdown.choice = 3.5 + Math.max(0, 5 - player.hand.length) * 0.85;
        if (action.value === 'b') breakdown.choice = player.opponents(game).length * 1.7 + 2 + (player.life <= 12 ? 2.5 : 0);
      } else if (hintKind === 'villainousChoice') {
        if (action.value === 'sac') {
          const candidates = q.aiHint.candidates || [];
          const cheapest = Math.min(...candidates.map(card => permanentGameValue(game, card, player)), Infinity);
          breakdown.choice = Number.isFinite(cheapest) ? -cheapest : -100;
        } else {
          breakdown.choice = -(Number(action.option.lifeCost || 2) * (player.life <= 10 ? 2.5 : 1)) -
            Number(action.option.cardsForOpponent || 0) * 2.6;
        }
      } else if (hintKind === 'partnerSearch' || hintKind === 'rampChoice') {
        breakdown.choice = action.value === 'yes' ? 6 : -1;
      } else if (hintKind === 'scionsHeroLife') {
        const card = q.data && q.data.card;
        const x = card ? U.mv(card.def.cost || '') : 0;
        const lifePenalty = x * (player.life <= 10 ? 2.8 : player.life <= 18 ? 1.2 : 0.55);
        breakdown.choice = action.value === 'yes' && x > 0 && player.life > x
          ? 3.2 + x * 1.45 - lifePenalty
          : action.value === 'yes' ? -100 : 0;
      } else if (hintKind === 'fandanielChoice') {
        if (action.value === 'sac') {
          const cheapest = Math.min(...(q.aiHint.candidates || [])
            .map(card => permanentGameValue(game, card, player)), Infinity);
          breakdown.choice = Number.isFinite(cheapest) ? -cheapest : -100;
        } else {
          const loss = Number(q.aiHint.lifeLoss || 0);
          breakdown.choice = -loss * (player.life <= loss + 5 ? 2.8 : player.life <= 15 ? 1.4 : 0.75);
        }
      } else if (hintKind === 'scionsCastCopy') {
        const card = q.aiHint.card;
        const value = card ? cardDefinitionValue(card.def) : 0;
        const mana = Number(q.aiHint.mana || 3);
        breakdown.choice = action.value === 'yes'
          ? (availableManaEstimate(game, player) >= mana ? value + 2.5 - mana * 0.35 : -100)
          : 0;
      } else if (hintKind === 'uriangerExileTop') {
        const card = q.aiHint.card;
        const value = card ? cardDefinitionValue(card.def) : 0;
        breakdown.choice = action.value === 'yes' ? 2.5 + value * 0.3 : 0;
      } else if (hintKind === 'scionsGraveCast') {
        const candidates = (q.aiHint.targets || []).flat().filter(card => card &&
          MTG.scionsGraveCastOptions(game, player, card, q.aiHint.free).length);
        const best = candidates.map(card => cardDefinitionValue(card.def)).sort((a, b) => b - a)[0] || 0;
        const affordable = candidates.length > 0;
        breakdown.choice = action.value === 'yes' ? (affordable ? best + 2 : -30) : 0;
      } else if (hintKind === 'scionsWipe') {
        // Isti model kao svaki drugi masovni mod: broji se šta zaista nestaje
        // sa table, pa mod nad praznim tipom ne može pobijediti korisnog.
        breakdown.choice = modeSweepValue(game, player, action.option || {}) || 0;
      } else if (hintKind === 'fameFortune') {
        // Fame lends the creature for one turn, so its long-term mana
        // acceleration is not what the caster gains.
        const bestCreature = game.creatures(player).map(card =>
          permanentGameValue(game, card, player) - manaAccelerationValue(game, card) + Math.max(0, card.power) * (card.tapped ? 0.25 : 0.8))
          .sort((a, b) => b - a)[0] || 0;
        // Birač minimizira korist casteru: Fame je privremena krađa njegovog
        // najboljeg stvorenja, Fortune je karta + Treasure za castera.
        breakdown.choice = action.value === 'fame' ? -bestCreature : -7.5;
      } else if (hintKind === 'grenzoMode') {
        const victim = q.data && q.data.player;
        if (action.value === '0') {
          const best = victim ? game.creatures(victim)
            .map(card => permanentGameValue(game, card, player) + Math.max(0, card.power) * 0.4)
            .sort((a, b) => b - a)[0] : null;
          breakdown.choice = Number.isFinite(best) ? best * 0.62 : -100;
        } else {
          // Vrh protivničke biblioteke je skriven; koristi očekivanu vrijednost,
          // bez zavirivanja u stvarnu kartu.
          breakdown.choice = victim && victim.library.length ? 4.8 : -20;
        }
      } else if (hintKind === 'heliodIntervention') {
        const x = Number(q.aiHint && q.aiHint.x || 0);
        if (action.value === '0') {
          const eligible = game.bf().filter(card => card.is('Artifact') || card.is('Enchantment'));
          const values = eligible.map(card => card.ctrl === player
            ? -permanentGameValue(game, card, player) * 1.5
            : permanentGameValue(game, card, player)).sort((a, b) => b - a);
          breakdown.choice = values.length >= x ? values.slice(0, x).reduce((sum, value) => sum + value, 0) : -100;
        } else {
          const urgency = player.life <= 10 ? 1.8 : player.life <= 20 ? 1.1 : 0.55;
          breakdown.choice = 2 * x * urgency;
        }
      } else if (hintKind === 'elvenFarsight') {
        const card = q.aiHint && q.aiHint.card;
        breakdown.choice = action.value === 'yes' && card && card.is('Creature') ? 4 :
          action.value === 'no' && card && !card.is('Creature') ? 2 : -1;
      } else if (hintKind === 'radagastToken') {
        const needsFlyingBlocker = game.bf().some(card => card.ctrl !== player && card.is('Creature') && card.kw('flying') && !card.tapped);
        breakdown.choice = action.value === 'bird' ? (needsFlyingBlocker ? 5 : 3.4) :
          action.value === 'beast' ? (needsFlyingBlocker ? 3.5 : 4.3) : 0;
      } else if (hintKind === 'tmntAlliance') {
        if (action.value === 'counter') {
          breakdown.choice = 3.2 + game.bf().filter(card => card.ctrl === player &&
            ['High Score', 'Humongous Fungus', 'Casey Jones, Back Alley Brute'].includes(card.name)).length * 1.2;
        } else if (action.value === 'food') {
          breakdown.choice = 2.8 + game.bf().filter(card => card.ctrl === player &&
            ['Ninja Pizza', 'Donatello, the Brains', 'Leonardo, the Balance'].includes(card.name)).length * 1.7;
        } else if (action.value === 'scry') {
          breakdown.choice = player.library.length ? (player.hand.length >= 6 ? 2.3 : 1.7) : -2;
        }
      } else if (hintKind === 'commanderZone') {
        // A bounced commander can be cast from hand without commander tax, and
        // one with a pending return (a blink from exile, a graveyard return)
        // comes back without being cast at all.
        const preferred = q.aiHint.toZone === 'hand' || q.aiHint.pendingReturn ||
          q.aiHint.toZone === 'graveyard' && q.aiHint.graveyardReturn ? 'stay' : 'cz';
        breakdown.choice = action.value === preferred ? 40 : -8;
      } else if (hintKind === 'cloudKey') {
        breakdown.choice = action.value === 'Artifact' ? 12 : action.value === 'Creature' ? 3 : 1;
      } else if (hintKind === 'inspiritCounter') {
        const target = q.aiHint && q.aiHint.target;
        const wantsCharge = target && (target.def.stationCreatureAt
          ? (target.counters.charge || 0) < target.def.stationCreatureAt
          : target.name === 'Darksteel Reactor' || target.def.winAtCharge ||
            Object.prototype.hasOwnProperty.call(target.counters || {}, 'charge'));
        breakdown.choice = action.value === (wantsCharge ? 'c' : 'p') ? 12 : -3;
      } else if (hintKind === 'counterCostKind') {
        breakdown.choice = ['-1/-1', '-0/-1', 'stun', 'finality', 'doom', 'bounty'].includes(action.value) ? 10 : 0;
      } else if (hintKind === 'equipPayment') {
        const card = q.aiHint && q.aiHint.card;
        const counters = card ? Object.values(card.counters).reduce((sum, n) => sum + Math.max(0, n), 0) : 0;
        breakdown.choice = action.value === (counters >= 2 ? 'mana' : 'counter') ? 7 : 0;
      } else if (hintKind === 'aggroAmalgam') {
        const source = q.aiHint && q.aiHint.src;
        if (source && action.value === '0') {
          breakdown.choice = (source.counters['+1/+1'] || 0) * 1.8 + Math.max(0, source.power) * 0.35;
        } else if (source && action.value === '1') {
          const candidates = game.bf().filter(card => card.is('Creature') && card.ctrl !== player);
          const best = candidates.map(card => {
            const kills = card.toughness - card.damage <= source.power;
            const survives = source.toughness - source.damage > card.power;
            return (kills ? permanentGameValue(game, card, player) : 0) + (survives ? 2.5 : -permanentGameValue(game, source, player));
          }).sort((a, b) => b - a)[0];
          breakdown.choice = Number.isFinite(best) ? best : -20;
        }
      } else if (hintKind === 'newTargets') {
        const redo = MTG.shouldRetargetSpellCopy(game, player, q);
        breakdown.choice = action.value === (redo ? 'yes' : 'no') ? 30 : -20;
      } else if (hintKind === 'freeCast') {
        const freeCard = q.aiHint.card;
        if (action.value === 'yes' && freeCard) {
          breakdown.choice = cardDefinitionValue(freeCard.def) + 2;
          const sem = inferCardSemantics(freeCard.def);
          if (sem.roles.includes('board-wipe')) {
            const impact = boardWipeImpact(game, player, { kind: 'cast', card: freeCard });
            if (impact) {
              const savesFromCombat = impact.netBenefit < 3 && wipePreventsCombatLoss(game, player, impact);
              breakdown.choice += impact.netBenefit * 0.65 + (savesFromCombat ? 45 : 0);
              unfavorableWipe = impact.netBenefit < 3 && !savesFromCombat;
            } else {
              const mine = boardValueFor(game, player);
              const theirs = player.opponents(game).reduce((sum, opponent) => sum + boardValueFor(game, opponent), 0);
              breakdown.choice += (theirs - mine) * 0.4;
              if (mine > theirs) breakdown.safety -= 14;
            }
          }
        } else if (action.value === 'no') breakdown.choice = 0;
      } else if (hintKind === 'conduitCast') {
        const card = q.aiHint.card;
        const value = card ? cardDefinitionValue(card.def) : 0;
        breakdown.choice = action.value === 'yes' && card ? value + 2.5 : 0;
      } else if (hintKind === 'nyamiTop') {
        const card = q.aiHint.card;
        const duplicateLegend = card && (card.def.super || []).includes('Legendary') &&
          game.bf().some(existing => existing.ctrl === player && existing.name === card.name);
        breakdown.choice = action.value === 'yes' && card && !duplicateLegend
          ? cardDefinitionValue(card.def) + (card.is('Land') && game.lands(player).length < 6 ? 3 : 1.5)
          : action.value === 'yes' ? -100 : 1.5;
      } else if (hintKind === 'wakandaBead') {
        const used = q.aiHint.source && q.aiHint.source.meta && q.aiHint.source.meta._beads || [];
        if (action.value === 'av') breakdown.choice = 4.8 + Math.max(0, 5 - player.hand.length) * 0.8;
        if (action.value === 'comm') breakdown.choice = 7 + (profile.primarySynergies.includes('tokens') ? 2 : 0);
        if (action.value === 'prime') {
          const lifeUrgency = player.life <= 10 ? 12 : player.life <= 20 ? 7 : 3;
          breakdown.choice = lifeUrgency + 3.5 + used.length * 1.2;
        }
      } else {
        const sweep = action.option ? modeSweepValue(game, player, action.option) : null;
        if (sweep !== null) {
          // Masovni mod se mjeri po tabli, ne po riječima u labeli.
          breakdown.choice = sweep * 0.5;
        } else {
          const key = String(action.value).toLowerCase();
          if (/yes|da|keep|accept|use/.test(key)) breakdown.choice = q && q.aiHint && q.aiHint.kind === 'ward' ? 1.5 : 1;
          if (/no|ne|decline/.test(key)) breakdown.choice = q && q.aiHint && q.aiHint.kind === 'ward' ? 0 : -0.2;
          const label = String(action.option && action.option.label || '').toLowerCase();
          if (/draw|vuci|token|counter|destroy|exile|mana/.test(label)) breakdown.choice += 2;
          if (/lose|gubi|sacrifice|žrtvuj|discard|odbaci/.test(label)) breakdown.choice -= 1.5;
        }
      }
    } else if (action.kind === 'chooseMulti') {
      if (q && q.aiHint && q.aiHint.kind === 'collectiveEffort') {
        const selected = new Set((action.options || []).map(option => Number(option.key)));
        if (selected.has(0)) {
          breakdown.choice += Math.max(0, ...game.bf().filter(card => card.is('Creature') && card.power >= 4)
            .map(card => card.ctrl === player ? -permanentGameValue(game, card, player) : permanentGameValue(game, card, player)));
        }
        if (selected.has(1)) {
          breakdown.choice += Math.max(0, ...game.bf().filter(card => card.is('Enchantment'))
            .map(card => card.ctrl === player ? -permanentGameValue(game, card, player) : permanentGameValue(game, card, player)));
        }
        if (selected.has(2)) breakdown.choice += game.creatures(player).length * 2.2;
        const extra = Math.max(0, selected.size - 1);
        const tapCosts = game.creatures(player).filter(card => !card.tapped)
          .map(card => permanentGameValue(game, card, player)).sort((a, b) => a - b).slice(0, extra);
        if (tapCosts.length < extra) breakdown.safety -= 1000;
        else breakdown.choice -= tapCosts.reduce((sum, value) => sum + value * 0.22, 0);
      } else if (q && q.aiHint && q.aiHint.kind === 'farewellModes') {
        // Stable printed mode keys survive translated or abbreviated labels.
        const matchers = (action.options || []).map(farewellModeRemoves).filter(Boolean);
        breakdown.choice += sweepModeImpact(game, player, matchers).modeScore;
        for (const option of action.options || []) {
          const index = Number(option.key);
          if (index === 3) {
            const own = player.graveyard.reduce((sum, card) => sum + cardDefinitionValue(card.def), 0);
            const enemy = player.opponents(game).reduce((sum, opponent) => sum +
              opponent.graveyard.reduce((s, card) => s + cardDefinitionValue(card.def), 0), 0);
            breakdown.choice += enemy - own * 1.4;
            continue;
          }
        }
      } else if (q && q.aiHint && q.aiHint.kind === 'blackMarketConnections') {
        const selected = action.options || [];
        const lifeCost = selected.reduce((sum, option) => sum + Number(option.lifeCost || 0), 0);
        for (const option of selected) {
          if (option.benefit === 'treasure') breakdown.resources += 2.8;
          if (option.benefit === 'draw') breakdown.resources += 3.5 + Math.max(0, 5 - player.hand.length) * 0.65;
          if (option.benefit === 'creature') breakdown.choice += 4.2;
        }
        breakdown.safety -= lifeCost * (player.life <= 10 ? 1.4 : 0.55);
        if (lifeCost >= player.life) breakdown.safety -= 1000;
      } else if (q && q.aiHint && q.aiHint.kind === 'rankleModes') {
        const selected = new Set(action.value || []);
        if (selected.has('disc')) {
          const own = player.hand.map(card => cardDefinitionValue(card.def)).sort((a, b) => a - b)[0] || 0;
          const theirs = player.opponents(game).reduce((sum, opponent) => sum +
            (opponent.hand.map(card => cardDefinitionValue(card.def)).sort((a, b) => a - b)[0] || 0), 0);
          breakdown.choice += theirs * 0.58 - own;
        }
        if (selected.has('draw')) {
          const ownNeed = Math.max(0.8, 5.5 - player.hand.length) * 0.9;
          const opponentBenefit = player.opponents(game).length * 1.5;
          breakdown.choice += ownNeed - opponentBenefit - (player.life <= 8 ? 4 : 0.35);
        }
        if (selected.has('sac')) {
          const sacrificeCost = card => {
            const diesValue = (card.def.triggers || []).some(trigger => trigger.on === 'dies');
            return permanentGameValue(game, card, player) * (card.isToken ? 0.35 : diesValue ? 0.5 : 1);
          };
          const own = game.creatures(player).map(sacrificeCost).sort((a, b) => a - b)[0] || 0;
          const theirs = player.opponents(game).reduce((sum, opponent) => sum +
            (game.creatures(opponent).map(sacrificeCost).sort((a, b) => a - b)[0] || 0), 0);
          breakdown.choice += theirs * 0.8 - own;
        }
      } else {
        const sweepMatchers = (action.options || []).map(option => modeSweepRemoves(game, player, option)).filter(Boolean);
        // Count an artifact creature once even when two selected modes remove
        // it. This is the same union used when deciding whether to cast.
        if (sweepMatchers.length) breakdown.choice += sweepModeImpact(game, player, sweepMatchers).modeScore * 0.5;
        breakdown.choice = (action.options || []).reduce((sum, option) => {
          if (modeSweepRemoves(game, player, option)) return sum;
          return sum + (/draw|token|destroy|exile|counter/i.test(option.label || '') ? 2 : 0.3);
        }, breakdown.choice);
      }
    } else if (action.kind === 'chooseX') {
      if (libraryReorderEffect(q?.aiHint?.ability)) {
        const x = Number(action.value) || 0, useful = Math.min(3, player.library.length);
        breakdown.choice = x > 0 ? Math.min(x, useful) * 1.5 - Math.max(0, x - useful) * 0.7 : -1000;
      } else if(q?.aiHint?.kind==='entryNumber'){
        const number=Number(action.value)||0;
        breakdown.choice=number===2?5:number===3?4:number===1||number===4?3:1;
      } else if(q?.aiHint?.kind==='entryLifePT'){
        const amount=Number(action.value)||0;
        breakdown.choice=10*Math.log1p(amount);
        breakdown.safety-=amount*(player.life<=8?5:player.life<=15?1.2:0.55);
        if(amount>=player.life)breakdown.safety-=1000;
      } else if(q?.aiHint?.kind==='oracleResolutionX'&&q.aiHint.drawMultiplier){
        const draws=action.value*q.aiHint.drawMultiplier+(q.aiHint.drawOffset||0);
        const doublers=game.bf().filter(card=>card.ctrl===player&&card.def.drawDouble).length;
        const extra=draws>0&&!player.hand.length&&game.bf().some(card=>card.ctrl===player&&card.def.drawWhileEmptyExtra)?1:0;
        breakdown.choice=draws*Math.pow(2,doublers)+extra<=player.library.length?action.value*0.7:-1000-draws;
      } else if (q && q.aiHint && q.aiHint.kind === 'oracleXDamage') {
        const x = Number(action.value) || 0;
        const operation = q.aiHint.operation || {};
        const card = q.aiHint.card;
        const castOpts = { xVal: x };
        const specs = card ? game.spellTargetSpecs(card, castOpts, player) : null;
        const candidates = specs && specs[0] ? game.legalTargets(specs[0], card, player) : [];
        const hostilePermanents = candidates.filter(target => target instanceof U.CardInst &&
          target.ctrl !== player && (target.is('Creature') || target.is('Planeswalker')));
        const lethalThreshold = target => target.is('Planeswalker')
          ? Math.max(1, Number(target.counters && target.counters.loyalty) || 0)
          : Math.max(1, target.toughness - target.damage);
        const killable = hostilePermanents.filter(target => !damageProtectionSaves(target) &&
          lethalThreshold(target) <= x);
        let permanentScore = -Infinity;
        if (killable.length) {
          const best = killable.slice().sort((a, b) =>
            permanentGameValue(game, b, player) - permanentGameValue(game, a, player))[0];
          const lethal = lethalThreshold(best);
          permanentScore = permanentGameValue(game, best, player) * 1.6 + 12 - (x - lethal) * 3 - x * 0.12;
        }
        const opponents = candidates.filter(target => target instanceof U.Player && target !== player);
        let playerScore = -Infinity;
        if (opponents.length) {
          const lethalPlayers = opponents.filter(target => target.life <= x);
          if (lethalPlayers.length) {
            const exact = Math.min(...lethalPlayers.map(target => target.life));
            playerScore = 30 + x - Math.max(0, x - exact) * 2;
          } else playerScore = x * 0.8;
        }
        if (permanentScore > -Infinity || playerScore > -Infinity) {
          breakdown.choice = Math.max(permanentScore, playerScore);
        } else {
          // A creature-only X spell with no killable target should prefer the
          // smallest legal X and, through the cast score, normally be held.
          breakdown.choice = -8 - x * 0.2;
        }
      } else if (q && q.aiHint && q.aiHint.kind === 'oracleXDebuff') {
        const x = Number(action.value) || 0;
        const card = q.aiHint.card;
        const specs = card ? game.spellTargetSpecs(card, { xVal: x }, player) : null;
        const candidates = specs && specs[0] ? game.legalTargets(specs[0], card, player) : [];
        const hostileCreatures = candidates.filter(target => target instanceof U.CardInst &&
          target.ctrl !== player && target.is('Creature'));
        if (!hostileCreatures.length) {
          breakdown.choice = -8 - x * 0.25;
        } else {
          breakdown.choice = Math.max(...hostileCreatures.map(target => {
            const power = Math.max(0, Number(target.power) || 0);
            const useful = Math.min(x, power);
            const overpayment = Math.max(0, x - power);
            const combatWeight = target.attacking ? 3.2 : target.blocking ? 2 : 0.7;
            return useful * combatWeight + permanentGameValue(game, target, player) * 0.22 -
              overpayment * 3 - x * 0.08;
          }));
        }
      } else if (q && q.aiHint && q.aiHint.kind === 'toxicDeluge') {
        const x = Number(action.value) || 0;
        for (const creature of game.bf().filter(card => card.is('Creature') && card.toughness <= x)) {
          const value = permanentGameValue(game, creature, player);
          breakdown.choice += creature.ctrl === player ? -value : value;
        }
        // Deluge je life-for-tempo alat: zdravi bot ne smije odbiti čistu
        // razmjenu samo zato što tri života vrijede približno kao jedan 3/3.
        // Na niskom životu ostaje strogo konzervativan.
        breakdown.safety -= x * (player.life <= 8 ? 1.6 : player.life <= 15 ? 0.45 : 0.22);
        if (x >= player.life) breakdown.safety -= 1000;
      } else if (q && ['eventideCounter', 'glissaCounter'].includes(q.aiHint && q.aiHint.kind)) {
        const amount = Number(action.value) || 0;
        breakdown.choice = q.aiHint.target ? counterRemovalValue(q.aiHint.target, player, q.aiHint.counterKind, amount) * 4 : 0;
      } else if (q && q.aiHint && q.aiHint.kind === 'flourishingDefenses') {
        breakdown.choice = (Number(action.value) || 0) * 3;
      } else if (q && q.aiHint && q.aiHint.kind === 'fireCovenant') {
        const x = Number(action.value) || 0;
        const targets = q.aiHint.targets || [];
        let budget = x;
        const ordered = targets.slice().sort((a, b) => permanentGameValue(game, b, player) - permanentGameValue(game, a, player));
        for (const target of ordered) {
          const lethal = Math.max(1, target.toughness - target.damage);
          if (budget >= lethal) { breakdown.choice += permanentGameValue(game, target, player); budget -= lethal; }
        }
        breakdown.safety -= x * (player.life <= 10 ? 1.8 : player.life <= 18 ? 0.8 : 0.35);
        if (x >= player.life) breakdown.safety -= 1000;
      } else if (q && q.aiHint && ['fireCovenantDamage', 'magmaOpusDamage', 'dividedDamage'].includes(q.aiHint.kind)) {
        const x = Number(action.value) || 0;
        const target = q.aiHint.target;
        if (target instanceof MTG.Player) {
          breakdown.choice = target === player ? -x * 3 : x * (target.life <= x ? 4 : 0.8);
        } else {
          const lethal = target ? Math.max(1, target.toughness - target.damage) : 1;
          breakdown.choice = target && x >= lethal ? permanentGameValue(game, target, player) : -Math.abs(lethal - x) * 2;
        }
      } else if (q && q.aiHint && q.aiHint.kind === 'counterDistribution') {
        const x = Number(action.value) || 0;
        const target = q.aiHint.target;
        const others = game.creatures(player).filter(card => card !== target);
        const before = new Set(others.map(card => Number(card.power) || 0));
        const afterPower = target ? (Number(target.power) || 0) + x : x;
        const preservesDistinctPower = before.has(afterPower) ? -3.5 : 3.5;
        breakdown.choice = x * 0.65 + preservesDistinctPower + (target ? permanentGameValue(game, target, player) * 0.08 : 0);
      } else {
        const bound = xBoundTargetValue(game, player, q, Number(action.value) || 0);
        breakdown.choice = bound === null ? action.value * 0.7 : bound;
      }
      const source = q && q.src;
      if (source && /lose.*life|pay.*life/i.test(source.def && source.def.oracle || '')) breakdown.safety -= action.value * 0.5;
      // Announcing X for a spell being cast: an X below its effect floor
      // resolves with nothing (or a 0/0 that dies) while a larger X is legal.
      const xFloor = q && q.card && q.cost && q.cost.x ? xEffectFloor(q.card.def) : 0;
      const largerLegal = Array.isArray(q?.values) && q.values.length
        ? q.values.some(value => Number(value) >= xFloor) : Number(q?.max) >= xFloor;
      if (xFloor && Number(action.value) < xFloor && largerLegal) breakdown.choice -= 50;
    } else if (action.kind === 'mulligan') {
      breakdown.choice = action.value === openingRedraw(player, q || {}) ? 8 : -8;
    } else if (action.kind === 'scry') {
      const selectionValue = action.value.top.reduce((sum, card) => sum + cardDefinitionValue(card.def), 0);
      const replacementValue = action.value.bottom.reduce((sum, card) =>
        sum + Math.max(0, 2.5 - cardDefinitionValue(card.def)), 0);
      const graveyardPayoff = q && q.surveil && action.value.bottom.length && game.bf().some(source =>
        source.ctrl === player && /put into your graveyard|cards? (?:are|is) put into your graveyard/i.test(source.def.oracle || ''))
        ? 3 : 0;
      breakdown.choice = selectionValue + replacementValue + graveyardPayoff;
      if (q && q.drawReserve && player.library.length - action.value.bottom.length < q.drawReserve) {
        breakdown.safety -= 1000000;
      }
    } else if (action.kind === 'orderTriggers') {
      breakdown.choice = action.value.reduce((sum, trigger, index) => sum + triggerValue(trigger) * (index + 1), 0);
    } else if (action.kind === 'chooseManaSources') {
      breakdown.resources = -(action.value || []).reduce((sum, source) => sum + (source.card && inferCardSemantics(source.card.def).roles.includes('engine') ? 2 : 0.2), 0);
    }
    // An activation that taps below the cheapest held answer gives that
    // answer up just like a cast does.
    if (action.kind === 'activate' && answerReserveWindow(game, player)) {
      const held = heldInstantAnswers(player, null), need = cheapestManaValue(held);
      const spend = need > 0 ? abilityManaSpend(game, player, action.entry) : 0;
      const available = spend > 0 ? reserveManaEstimate(game, player) : 0;
      if (spend > 0 && available >= need && available - spend < need && tableWorthAnswering(game, player))
        breakdown.resources -= answerReservePenalty(player, phase, answerReserveWeight(profile, held), false);
    }
    // Siguran smrtonosni napad zatvara main fazu: ništa osim landa (koji ne
    // košta tempo) ne smije pretegnuti nad odlaskom u borbu.
    if ((q && (q.type === 'main' || q.type === 'priority')) &&
      (action.kind === 'cast' || action.kind === 'activate' || action.kind === 'done') &&
      lethalAttackReadyCached(view, game, player)) {
      if (action.kind === 'done') breakdown.timing += 45;
      else breakdown.timing -= 45;
    }
    applyStyleSkillScore(view, action, profile, q, breakdown);
    let total = Object.values(breakdown).reduce((sum, value) => sum + value, 0);
    const reaction = ['cast', 'activate'].includes(action.kind) && MTG.botReactionPlan(game, player, action);
    if (reaction && breakdown.safety > -1000) {
      const tactical = reaction.score > 0 ? reaction.score + (game.stack.at(-1)?.ctrl === player ? 35 : 8) : -100;
      breakdown.reaction = tactical - total;
      total = tactical;
    }
    if (action.heldForBetterTarget) { breakdown.heldForBetterTarget = -60; total -= 60; }
    if (unfavorableWipe && total > -12) {
      // Personality, mana value and generic draw/synergy bonuses must not
      // turn a known losing reset into the default main-phase play.
      breakdown.wipePreservation = -12 - total;
      total = -12;
    }
    if (q?.type === 'main' && action.kind === 'cast' && action.card.is('Creature')) {
      const penalty = wipeSequencingPenalty(game, player, action, total, plannedBoardWipes(view, profile, q));
      if (penalty) { breakdown.sequencing = -penalty; total -= penalty; }
    }
    if ((action.kind === 'cast' || action.kind === 'activate') && game.turnPlayer === player) {
      // Its own attackers go first: the sweep waits for the second main phase,
      // and nothing before it may spend the mana it needs.
      const first = q?.type === 'main' && phase === 'main1' ? attackFirstPlan(view, profile, q) : null;
      const held = first || (q?.type === 'priority' && phase === 'combat' ? sweepAfterCombat(game, player) : null);
      if (first && action.kind === 'cast' && first.held.has(action.card)) {
        breakdown.attackFirst = Math.min(0, -80 - total);
        total = Math.min(total, -80);
      } else if (held && action.card !== held.action.card && eatsSweepMana(game, player, action, held.action)) {
        breakdown.attackFirst = -40;
        total -= 40;
      }
    }
    // A land drop spends neither mana nor tempo, so the bonuses for holding
    // up answers (or a style's patience) never justify skipping it. Every
    // land scores at least 6.1, so the window ends only after the land.
    if (q?.type === 'main' && action.kind === 'done' && q.lands?.length && total > 6) {
      breakdown.pendingLandDrop = 6 - total;
      total = 6;
    }
    return { total: round(total), breakdown: Object.fromEntries(Object.entries(breakdown).map(([key, value]) => [key, round(value)])) };
  }
  MTG.quickScoreBotAction = function (view, action, profile, q) { return quickScoreAction(view, action, profile, q); };

  function cloneGraph(value, seen = new Map(), key = '', parent = null) {
    if (value === null || typeof value !== 'object') return value;
    if (typeof value === 'function') return value;
    if (key === 'def' || key === 'deck' || key === 'faceDownDef') return value;
    // `cur` je izvedeno stanje koje recalc() gradi iz nule za svaku kartu na
    // tabli. Na tabli sa stotinu tokena je njegovo kopiranje bilo skuplje od
    // jednog recalca, pa ga klon dobija kroz recalc u cloneGameForSimulation.
    if (key === 'cur' && parent && parent.zone === 'battlefield' && parent.iid !== undefined) return null;
    if (seen.has(value)) return seen.get(value);
    if (Array.isArray(value)) {
      const out = [];
      seen.set(value, out);
      for (const item of value) out.push(cloneGraph(item, seen));
      return out;
    }
    if (value instanceof Map) {
      const out = new Map(); seen.set(value, out);
      for (const [k, v] of value) out.set(cloneGraph(k, seen), cloneGraph(v, seen));
      return out;
    }
    if (value instanceof Set) {
      const out = new Set(); seen.set(value, out);
      for (const item of value) out.add(cloneGraph(item, seen));
      return out;
    }
    const prototype = Object.getPrototypeOf(value);
    const out = Object.create(prototype);
    seen.set(value, out);
    // Snapshot facades may inherit from a physical CardInst. Their inherited
    // identity and definition must belong to the cloned graph as well.
    if (prototype instanceof MTG.CardInst) Object.setPrototypeOf(out, cloneGraph(prototype, seen));
    for (const ownKey of Reflect.ownKeys(value)) {
      if (ownKey === '_resolutionRecap' || ownKey === '_simulationMaps') continue;
      const descriptor = Object.getOwnPropertyDescriptor(value, ownKey);
      if (!descriptor || !('value' in descriptor)) continue;
      try { out[ownKey] = cloneGraph(descriptor.value, seen, String(ownKey), value); } catch (error) { /* noncritical UI/cache field */ }
    }
    // Native zone-dependent definitions use accessors whose closures belong
    // to the original card. Rebuild them around the cloned card and its
    // unmodified definition instead of dropping them or sharing live state.
    if (value instanceof MTG.CardInst) MTG.cloneCardDefinitionForSimulation?.(value, out);
    if(value instanceof MTG.Game){
      MTG.initializeContinuousEffects(out,cloneGraph(value.untilEffects,seen,'untilEffects',value));
      // Event-cohort deduplication uses transient weak identity caches whose
      // contents cannot be graph-cloned; a prototype-only copy is invalid.
      if(value._oracleTriggerBatches)out._oracleTriggerBatches=new WeakMap();
      if(value._oracleV9BatchEvents)out._oracleV9BatchEvents=new WeakMap();
      if(value.v83TargetGroups)out.v83TargetGroups=new WeakSet();
      if(value.v92ExileBatches)out.v92ExileBatches=new WeakMap();
    }
    return out;
  }

  function fullStateFingerprint(game) {
    return JSON.stringify({
      turnNo: game.turnNo, phase: game.phase, step: game.step,
      players: game.players.map(player => ({ idx: player.idx, life: player.life, poison: player.poison || 0, lost: player.lost,
        pool: player.pool, coloredOnlyPool: player.coloredOnlyPool,
        hand: player.hand.map(card => [card.iid, card.name, card.zone]), library: player.library.map(card => [card.iid, card.name, card.zone]),
        graveyard: player.graveyard.map(card => [card.iid, card.name, card.zone]), exile: player.exile.map(card => [card.iid, card.name, card.zone]), command: player.command.map(card => [card.iid, card.name, card.zone]) })),
      battlefield: game.battlefield.map(card => [card.iid, card.name, card.zone, card.ctrl && card.ctrl.idx, card.tapped, card.damage, card.sick, card.attacking && (card.attacking.idx ?? card.attacking.iid), card.blocking]),
      stack: game.stack.map(item => [item.kind, item.name, item.card && item.card.iid, item.ctrl && item.ctrl.idx]),
    });
  }

  function cloneGameForSimulation(game, seed) {
    // Log i AI dnevnik su čista historija koju simulacija nikad ne čita, ali
    // na dugoj partiji nose stotine unosa i sami po sebi znače mjerljiv dio
    // svakog snapshota. Odvoje se samo za trajanje kloniranja.
    const savedLog = game.log, savedDecisionLog = game.aiDecisionLog;
    let clone;
    const seen = new Map();
    try {
      if (Array.isArray(savedLog)) game.log = [];
      if (Array.isArray(savedDecisionLog)) game.aiDecisionLog = [];
      clone = cloneGraph(game, seen);
    } finally {
      if (Array.isArray(savedLog)) game.log = savedLog;
      if (Array.isArray(savedDecisionLog)) game.aiDecisionLog = savedDecisionLog;
    }
    clone._simulation = true;
    // Live object -> this clone's copy, one map per generation of nesting
    // (see simulationObject below).
    clone._simulationMaps = [...(game._simulationMaps || []), seen];
    // A nested clone already holds the tokens its parent simulation created;
    // restarting the local counter would hand out duplicate ids inside it.
    clone._nextSimulationIid = game._simulation && Number.isFinite(game._nextSimulationIid) ? game._nextSimulationIid : -1;
    clone._nextSimulationTimestamp = game._simulation && Number.isFinite(game._nextSimulationTimestamp)
      ? game._nextSimulationTimestamp : MTG.currentOracleTimestamp();
    // A search snapshot has its own resolution loop. Copying the live async
    // session would suppress priority and leave simulated response spells
    // unresolved, hiding consequences such as the acting player's loss.
    clone._prioritySessionActive = false;
    clone._priorityRestart = null;
    clone.priorityState = null;
    clone._stackResolutionDepth = 0;
    clone.paced = false;
    clone.speedFactor = 0;
    clone.onEvent = () => {};
    clone.uiHooks = {};
    clone._human = undefined;
    clone.rnd = U.mulberry32((Number(seed) || 1) >>> 0);
    for (const player of clone.players) player.game = clone;
    clone.recalc();
    return clone;
  }
  MTG.cloneGameForAISimulation = cloneGameForSimulation;

  // Simulation isolation. A clone copies the game's objects but not its
  // closures, so a delayed "return it at the next end step" still holds the
  // live card and player. When a lookahead resolved such a closure, it moved
  // the live card into the simulation: the card left its real zone, said
  // "battlefield", and was on no real battlefield. Inside a simulation, every
  // live object that reaches a state-changing method stands for its copy.
  MTG.Game.prototype.simulationObject = function (value) {
    if (!this._simulation || !value || typeof value !== 'object') return value;
    for (const map of this._simulationMaps || []) value = map.get(value) || value;
    return value;
  };
  const simulationArgument = (game, value) => Array.isArray(value)
    ? value.map(item => game.simulationObject(item)) : game.simulationObject(value);
  for (const name of ['putPermanentOntoBattlefield', 'addCounters', 'removeCounters', 'gainLife', 'loseLife', 'damageCreature',
    'damagePlayer', 'draw', 'tap', 'untap', 'makeTokens', 'sacrifice', 'destroy', 'discard', 'mill', 'attach', 'exileCard']) {
    const original = MTG.Game.prototype[name];
    if (typeof original !== 'function') continue;
    MTG.Game.prototype[name] = function (...args) {
      return original.apply(this, this._simulation ? args.map(arg => simulationArgument(this, arg)) : args);
    };
  }
  {
    // A move's options may name a controller, an attachment host or an
    // attack target; those are live objects too.
    const move = MTG.Game.prototype.move;
    MTG.Game.prototype.move = function (card, toZone, opts) {
      if (!this._simulation) return move.call(this, card, toZone, opts);
      const local = opts && {...opts};
      if (local) for (const key of ['ctrl', 'attachTo', 'attacking', 'cursedPlayer']) if (local[key]) local[key] = this.simulationObject(local[key]);
      return move.call(this, this.simulationObject(card), toZone, local);
    };
  }

  function prepareSearchInformation(clone, information) {
    const observer = clone.players.find(player => player.idx === information.observerId);
    if (!observer) return;
    const known = new Set(information.knownCardIds || []);
    for (const source of clone.bf()) {
      if (source.cur?.abilitiesDisabled || !(MTG.oracleLibraryFlagV20(source.def.revealAllTop,clone,source) || source.ctrl === observer && MTG.oracleLibraryFlagV20(source.def.revealOwnTop,clone,source))) continue;
      const top = source.ctrl?.library.at(-1);
      if (top) known.add(top.iid);
    }
    const explicitlyKnown = card => known.has(card.iid) || card.meta?.revealedTo === 'all' ||
      Array.isArray(card.meta?.revealedTo) && card.meta.revealedTo.includes(observer.idx);
    for (const player of clone.players) {
      const revealed = new Set([...(clone.forecastRevealedCards?.(player) || []), ...(clone.miracleRevealedCards?.(player) || [])]);
      // A hypothesis may use the unseen card pool, but neither its real order
      // nor its secret hand/library allocation. Canonicalize before shuffling
      // so swapping unknown cards cannot change a seeded search result.
      const slots = [];
      if (player !== observer) player.hand.forEach((card, index) => {
        if (!explicitlyKnown(card) && !revealed.has(card)) slots.push({ zone: 'hand', index, card });
      });
      player.library.forEach((card, index) => {
        if (!explicitlyKnown(card)) slots.push({ zone: 'library', index, card });
      });
      const pool = slots.map(slot => slot.card).sort((a, b) => a.iid - b.iid);
      U.shuffle(pool, U.mulberry32((information.seed ^ Math.imul(player.idx + 1, 2654435761)) >>> 0));
      slots.forEach((slot, index) => {
        player[slot.zone][slot.index] = pool[index];
        pool[index].zone = slot.zone;
      });
    }
  }

  function altIdentity(alt) { return alt && (alt.name || alt.label || alt.altCostStr || (alt.adventure ? 'adventure' : '') || (alt.room && alt.room.name) || '') || ''; }

  function mapActionToClone(action, originalGame, clone) {
    if (!action) return action;
    if (action.kind === 'cast') {
      const card = clone.byIid(action.card.iid);
      const player = card && (card.zone === 'battlefield' ? card.ctrl : card.owner);
      if (!card || !player) return null;
      const entry = clone.castableList(player).find(candidate => candidate.card.iid === card.iid && candidate.from === action.from && altIdentity(candidate.alt) === altIdentity(action.alt));
      return entry ? { kind: 'cast', card: entry.card, alt: entry.alt, from: entry.from, xVal: action.xVal,
        ...(action.quickTarget instanceof U.Player ? {quickTarget: clone.players[action.quickTarget.idx]} : {}) } : null;
    }
    if (action.kind === 'land') {
      const card = clone.byIid(action.card.iid);
      return card ? { kind: 'land', card } : null;
    }
    if (action.kind === 'activate') {
      const card = clone.byIid(action.entry.card.iid);
      if (!card) return null;
      const actor=action.entry.c1719IgnoreArbiter?clone.players[action.entry.c1719ActingPlayer]:card.ctrl;
      const entry = clone.activatableList(actor).find(candidate => candidate.card.iid === card.iid &&
        candidate.idx === action.entry.idx && !!candidate.equip === !!action.entry.equip && !!candidate.crew === !!action.entry.crew &&
        !!candidate.cycling === !!action.entry.cycling && candidate.cyclingId === action.entry.cyclingId && !!candidate.plot === !!action.entry.plot && !!candidate.foretell === !!action.entry.foretell &&
        !!candidate.ninjutsu === !!action.entry.ninjutsu && !!candidate.c1719IgnoreArbiter===!!action.entry.c1719IgnoreArbiter &&
        !!candidate.suspend === !!action.entry.suspend && !!candidate.handAbility === !!action.entry.handAbility && !!candidate.gyAbility === !!action.entry.gyAbility &&
        !!candidate.turnFaceUp === !!action.entry.turnFaceUp &&
        candidate.oracleUnlockRoomV20 === action.entry.oracleUnlockRoomV20 &&
        (!action.entry.turnFaceUp || candidate.faceUpCost === action.entry.faceUpCost && candidate.faceUpKind === action.entry.faceUpKind) &&
        !!candidate.manaAbility === !!action.entry.manaAbility);
      return entry ? { kind: 'activate', entry } : null;
    }
    if (action.kind === 'declareAttackers') return { kind: action.kind, assignments: action.assignments.map(item => ({ card: clone.byIid(item.card.iid), target: item.target instanceof U.Player ? clone.players.find(player => player.idx === item.target.idx) : clone.byIid(item.target.iid) })).filter(item => item.card && item.target) };
    if (action.kind === 'declareBlockers') return { kind: action.kind, assignments: action.assignments.map(item => ({ blocker: clone.byIid(item.blocker.iid), attacker: clone.byIid(item.attacker.iid) })).filter(item => item.blocker && item.attacker) };
    return Object.assign({}, action);
  }

  function unwrapDecisionAction(action) {
    if (!action) return null;
    if (action.kind === 'declareAttackers' || action.kind === 'declareBlockers') return action.assignments;
    if (action.kind === 'chooseTargets' || action.kind === 'chooseCards' || action.kind === 'bottomCards') return action.picks;
    if (action.kind === 'chooseOption' || action.kind === 'chooseX' || action.kind === 'chooseMulti' || action.kind === 'chooseManaSources') return action.value;
    if (action.kind === 'mulligan') return action.value;
    if (action.kind === 'scry' || action.kind === 'orderTriggers') return action.value;
    return action;
  }
  MTG.unwrapBotDecisionAction = unwrapDecisionAction;

  function immediateSimulationController(player, observerIdx, seed) {
    return {
      async decide(game, q) {
        if (MTG.optionalAITriggerBudget(this, game, player, q)) return 'no';
        if (q.type === 'priority' || q.type === 'main') return q.type === 'priority' ? { kind: 'pass' } : { kind: 'done' };
        if (q.type === 'combatReview' || q.type === 'cardReveal' || q.type === 'threatAlert' || q.type === 'manualResolve') return 'ok';
        const view = MTG.createBotPlayerView(game, player.idx, q);
        const profile = baseProfileFor(player);
        const actions = MTG.generateLegalActions(view, { difficulty: 'normal' });
        const ranked = withScoringManaMemo(game, () => actions.map(action => ({ action, quick: quickScoreAction(view, action, profile, q).total })))
          .sort((a, b) => b.quick - a.quick || actionKey(a.action).localeCompare(actionKey(b.action)));
        const answer = unwrapDecisionAction(ranked[0] && ranked[0].action);
        if (answer === 'yes') MTG.optionalAITriggerBudget(this, game, player, q, true);
        return answer;
      },
    };
  }

  function utilityVector(view) {
    const vector = {};
    for (const player of view.players) vector[player.id] = MTG.evaluateState(view, player.id, MTG.getDeckAIProfile(player.deckId)).totalScore;
    return vector;
  }
  MTG.evaluateMaxNUtilityVector = utilityVector;

  function applyProjectedCombat(clone, action) {
    // Combat deklaracije se i dalje validiraju centralnim canAttackTarget/
    // canBlock pravilima. Puna rezolucija ostaje u live combatPhase; ovdje se
    // projektuje samo neposredni, deterministički dio radi rangiranja.
    if (action.kind === 'declareAttackers') {
      for (const item of action.assignments) {
        if (!clone.canAttackTarget || !clone.canAttackTarget(item.card, item.target)) continue;
        item.card.attacking = item.target;
        if (!item.card.kw('vigilance')) item.card.tapped = true;
      }
      return true;
    }
    if (action.kind === 'declareBlockers') {
      for (const item of action.assignments) {
        if (!clone.canBlock(item.blocker, item.attacker)) continue;
        item.blocker.blocking = item.attacker.iid;
        item.attacker.blockedBy = item.attacker.blockedBy || [];
        item.attacker.blockedBy.push(item.blocker);
      }
      return true;
    }
    return false;
  }

  MTG.simulateAction = async function (state, action, simulationContext = {}) {
    // Otisak štiti ŽIVU partiju od skripte koja bi je mutirala mimo klona.
    // Dublji čvorovi već rade nad bacivim snapshotom, a serijalizacija cijele
    // biblioteke i table dvaput po čvoru je na velikoj tabli bila skuplja od
    // same simulirane akcije.
    const guarded = !state._simulation;
    const before = guarded ? fullStateFingerprint(state) : null;
    const actor = resolvePlayer(state, simulationContext.playerId ?? simulationContext.botPlayerId ?? (action.card && action.card.ctrl && action.card.ctrl.idx));
    const seed = Number(simulationContext.seed || 1) >>> 0;
    const clone = cloneGameForSimulation(state, seed);
    // Faithful rules-engine simulation remains the default API. Only search
    // roots sample hidden information; descendants keep that same hypothesis.
    if (!state._simulation && simulationContext.searchInformation) prepareSearchInformation(clone, simulationContext.searchInformation);
    const cloneActor = actor ? clone.players.find(player => player.idx === actor.idx) : null;
    for (const player of clone.players) player.controller = immediateSimulationController(player, cloneActor && cloneActor.idx, seed + player.idx + 1);
    const mapped = mapActionToClone(action, state, clone);
    let applied = false, error = null, usedRulesEngine = false;
    try {
      if (!mapped) throw new Error('Akcija se ne može mapirati u simulirani snapshot.');
      if (['cast', 'activate', 'land'].includes(mapped.kind)) {
        if (!cloneActor) throw new Error('Nedostaje simulirani actor.');
        usedRulesEngine = true;
        applied = await clone.performAction(cloneActor, mapped) !== false;
        await clone.checkSBA();
        await clone.flushTriggers();
      } else if (mapped.kind === 'declareAttackers' || mapped.kind === 'declareBlockers') {
        applied = applyProjectedCombat(clone, mapped);
      } else applied = true;
    } catch (caught) {
      error = caught;
      applied = false;
    }
    if (guarded && before !== fullStateFingerprint(state)) throw new Error('AI simulacija je mutirala live GameState.');
    const view = cloneActor ? MTG.createBotPlayerView(clone, cloneActor.idx) : null;
    return {
      state: clone,
      action: mapped,
      applied,
      error,
      usedRulesEngine,
      // Beam pretraga koristi isti view umjesto da ga gradi po drugi put.
      view,
      utilityVector: view ? utilityVector(view) : {},
      stateHash: view ? stateHash(view) : null,
    };
  };

  function continuationWindow(game, player) {
    if (game.gameOver || player.lost) return null;
    if (game.turnPlayer === player && (game.phase === 'main1' || game.phase === 'main2') && !game.stack.length) {
      return { type: 'main', player, casts: game.castableList(player), acts: game.activatableList(player), lands: game.playableLands(player), phase: game.phase };
    }
    return null;
  }

  function kingmakingPenalty(beforeView, afterView, actorId) {
    const before = utilityVector(beforeView), after = utilityVector(afterView);
    const aliveBefore = beforeView.players.filter(player => !player.lost && player.id !== actorId);
    const aliveAfter = afterView.players.filter(player => !player.lost && player.id !== actorId);
    if (aliveAfter.length >= aliveBefore.length) return 0;
    const leaders = aliveAfter.map(player => after[player.id]).sort((a, b) => b - a);
    if (!leaders.length) return 0;
    const actor = after[actorId];
    const runaway = Math.max(0, leaders[0] - actor - 45);
    return round(runaway * 0.18);
  }

  async function searchActionSequence(game, player, rootCandidate, view, profile, config, seed, stats, searchInformation) {
    const outOfTime = () => stats.deadline > 0 && now() > stats.deadline;
    const first = await MTG.simulateAction(game, rootCandidate.action, { playerId: player.idx, seed, searchInformation });
    stats.nodes++;
    if (!first.applied) return { score: rootCandidate.quick.total - 25, state: game, rootAction: rootCandidate.action, depth: 0, breakdown: Object.assign({}, rootCandidate.quick.breakdown, { simulation: -25 }), simulationError: first.error && first.error.message };
    let firstView = first.view || MTG.createBotPlayerView(first.state, player.idx);
    const baseEval = MTG.evaluateState(view, player.idx, profile).totalScore;
    const firstEval = MTG.evaluateState(firstView, player.idx, profile).totalScore;
    const penalty = kingmakingPenalty(view, firstView, player.idx);
    let beam = [{ state: first.state, view: firstView, score: rootCandidate.quick.total + (firstEval - baseEval) * 0.12 - penalty, rootAction: rootCandidate.action, depth: 1 }];
    let best = beam[0];
    const expansionWidth = Math.min(config.beamWidth, config.maxDepth <= 1 ? 2 : config.beamWidth <= 10 ? 5 : 8);
    for (let depth = 1; depth < config.maxDepth && stats.nodes < config.maxNodes && !outOfTime(); depth++) {
      const next = [];
      for (const node of beam.slice(0, expansionWidth)) {
        const simPlayer = node.state.players.find(candidate => candidate.idx === player.idx);
        const q = continuationWindow(node.state, simPlayer);
        if (!q) { next.push(node); continue; }
        const nodeView = MTG.createBotPlayerView(node.state, simPlayer.idx, q);
        const actions = MTG.generateLegalActions(nodeView, { difficulty: config === SEARCH_CONFIG.hard ? 'hard' : 'normal' })
          .filter(action => action.kind !== 'done' && action.kind !== 'pass');
        const ranked = withScoringManaMemo(node.state, () => actions.map(action => ({ action, quick: quickScoreAction(nodeView, action, profile, q) })))
          .sort((a, b) => b.quick.total - a.quick.total || actionKey(a.action).localeCompare(actionKey(b.action))).slice(0, expansionWidth);
        if (!ranked.length) { next.push(node); continue; }
        for (let i = 0; i < ranked.length && stats.nodes < config.maxNodes && !outOfTime(); i++) {
          const candidate = ranked[i];
          const sim = await MTG.simulateAction(node.state, candidate.action, { playerId: simPlayer.idx, seed: seed + stats.nodes * 101 + i });
          stats.nodes++;
          if (!sim.applied) continue;
          const simView = sim.view || MTG.createBotPlayerView(sim.state, simPlayer.idx);
          const evalDelta = MTG.evaluateState(simView, simPlayer.idx, profile).totalScore - MTG.evaluateState(node.view, simPlayer.idx, profile).totalScore;
          const score = node.score + candidate.quick.total * Math.pow(0.7, depth) + evalDelta * 0.1 - kingmakingPenalty(node.view, simView, simPlayer.idx);
          next.push({ state: sim.state, view: simView, score, rootAction: node.rootAction, depth: depth + 1 });
        }
      }
      if (!next.length) break;
      beam = next.sort((a, b) => b.score - a.score || actionKey(a.rootAction).localeCompare(actionKey(b.rootAction))).slice(0, config.beamWidth);
      if (beam[0].score > best.score) best = beam[0];
      stats.depth = Math.max(stats.depth, depth + 1);
      if (beam[0].state.gameOver) break;
    }
    const simulationDelta = round(best.score - rootCandidate.quick.total);
    return {
      score: round(best.score), state: best.state, rootAction: rootCandidate.action, depth: best.depth,
      breakdown: Object.assign({}, rootCandidate.quick.breakdown, { simulation: simulationDelta, kingmaking: -penalty }),
    };
  }

  function reasonFor(action, breakdown, view, playerId) {
    const positives = Object.entries(breakdown).filter(([, value]) => value > 0.5).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([key]) => key);
    const labels = { base: 'jaka osnovna vrijednost', timing: 'dobar trenutak', threat: 'smanjuje najveću prijetnju', synergy: 'napreduje plan decka', safety: 'štiti od poraza', resources: 'razvija ili čuva resurse', combat: 'najbolji combat ishod', choice: 'najvrjedniji legalan izbor', valueEngine: 'Josh value-engine plan', pressurePlan: 'Jimmy pressure plan', tableBalance: 'Rachel table-balance plan', showstopper: 'Post opportunist-showstopper plan', instigation: 'Olivia saboteur-instigator plan', simulation: 'bolji simulirani nastavak', kingmaking: 'izbjegava kingmaking' };
    labels.crewPlan = 'slijedi strategiju odabranog profila';
    labels.archetype = 'odgovara stilu igre';
    const threats = Object.entries(MTG.evaluateState(view, playerId, MTG.getDeckAIProfile(getPlayerRow(view, playerId).deckId)).threatFromPlayers)
      .filter(([id]) => Number(id) !== playerId).sort((a, b) => b[1] - a[1]);
    const threatText = threats[0] && threats[0][1] > 25 ? ` Najveća javna prijetnja je Player ${threats[0][0]} (${round(threats[0][1])}).` : '';
    return `${actionLabel(action)}: ${positives.map(key => labels[key] || key).join(', ') || 'najbolji legalni fallback'}.${threatText}`;
  }

  function defaultSeed(game, view, playerId) {
    const base = Number(game.opts && game.opts.seed || 42) >>> 0;
    const hash = parseInt(stateHash(view), 36) >>> 0;
    return (base ^ hash ^ Math.imul(playerId + 1, 2654435761)) >>> 0;
  }

  function pickNearTie(ranked, seed, tolerance, easy) {
    if (!ranked.length) return { chosen: null, tieBreak: false };
    const band = ranked.filter(candidate => ranked[0].score - candidate.score <= tolerance);
    if (band.length <= 1) return { chosen: ranked[0], tieBreak: false };
    const rnd = U.mulberry32((Number(seed) || 1) >>> 0);
    const weights = band.map((candidate, index) => Math.max(1, band.length - index + (easy ? 1 : 3)));
    let pick = rnd() * weights.reduce((sum, value) => sum + value, 0);
    for (let i = 0; i < band.length; i++) {
      pick -= weights[i];
      if (pick <= 0) return { chosen: band[i], tieBreak: true };
    }
    return { chosen: band[0], tieBreak: true };
  }

  function pickWeightedVote(ranked, seed) {
    if (ranked.length < 2) return { chosen: ranked[0] || null, tieBreak: false };
    // A council should sometimes split even when every opponent has the same
    // tactical preference. Keep that preference, but give every legal ballot
    // a chance: a small score gap yields roughly 20–30% for the alternative,
    // while a clearly costly two-option vote still gets about 9%. Equal
    // choices are equally likely. Use the normal decision seed so replays do
    // not consume gameplay RNG or change their outcome on reevaluation.
    const weights = ranked.map(candidate => Math.max(0.1, 1 / (1 + Math.max(0, ranked[0].score - candidate.score) * 2)));
    const rnd = U.mulberry32((Number(seed) || 1) >>> 0);
    let pick = rnd() * weights.reduce((sum, weight) => sum + weight, 0);
    for (let i = 0; i < ranked.length; i++) {
      pick -= weights[i];
      if (pick <= 0) return { chosen: ranked[i], tieBreak: true };
    }
    return { chosen: ranked[ranked.length - 1], tieBreak: true };
  }

  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

  MTG.chooseBotAction = async function (params) {
    const started = now();
    const game = params.gameState;
    const player = resolvePlayer(game, params.botPlayerId);
    if (!player) throw new Error('AI V2: botPlayerId nije u GameState.');
    const difficulty = normalizeDifficulty(params.difficulty);
    const config = searchConfigForState(game, SEARCH_CONFIG[difficulty]);
    const q = params.actionWindow || null;
    const view = MTG.createBotPlayerView(game, player.idx, q);
    const baseProfile = baseProfileFor(player) || buildDeckProfile('unknown', player.deck || { cards: [], commander: '' });
    const profile = profileForStyle(baseProfile, player);
    const seed = params.seed === undefined ? defaultSeed(game, view, player.idx) : Number(params.seed) >>> 0;
    const ranking = withStationPlanningMemo(game, () => {
      const legalActions = MTG.generateLegalActions(view, { difficulty });
      const candidates = withScoringManaMemo(game, () => {
        const scored = legalActions.map(action => ({ action, quick: quickScoreAction(view, action, profile, q) }));
        developBeforeCommander(game, player, q, scored, profile);
        return scored;
      });
      return { legalActions, candidates };
    });
    const legalActions = ranking.legalActions;
    const budgetMs = params.budgetMs === undefined ? SEARCH_DEADLINE_MS[difficulty] : Number(params.budgetMs);
    const stats = { nodes: 0, depth: 0, deadline: budgetMs > 0 ? started + budgetMs : 0 };
    let fallback = false;
    let candidates = ranking.candidates;
    candidates.sort((a, b) => b.quick.total - a.quick.total || actionKey(a.action).localeCompare(actionKey(b.action)));
    const searchKinds = new Set(['cast', 'activate', 'land']);
    // Aggregate headless partije služe stability gateu i mogu sadržati desetine
    // hiljada odluka. U njima se koristi isti evaluator/ranking, ali bez
    // rekurzivnih snapshotova. Interaktivna igra (`paced`) i izričiti
    // benchmark/test `forceSearch` koriste puni beam.
    const deepSearch = params.forceSearch === true || (params.forceSearch !== false && !!game.paced);
    const deepWidth = deepSearch ? Math.min(config.beamWidth, difficulty === 'easy' ? 3 : difficulty === 'normal' ? 6 : 9) : 0;
    const searchInformation = deepSearch ? {
      observerId: player.idx, seed,
      // Offered library/foreign-hand actions identify cards the acting player
      // can already see or play. Do not shuffle a known source out of its zone.
      knownCardIds: legalActions.flatMap(action => [action.card, action.entry?.card])
        .filter(card => card && (card.zone === 'library' || card.zone === 'hand' && card.owner !== player)).map(card => card.iid),
    } : null;
    const searched = [];
    for (const candidate of candidates.slice(0, deepWidth)) {
      if (stats.nodes >= config.maxNodes) break;
      if (stats.deadline > 0 && searched.length && now() > stats.deadline) break;
      if (searchKinds.has(candidate.action.kind)) {
        try { searched.push(await searchActionSequence(game, player, candidate, view, profile, config, seed + searched.length * 997, stats, searchInformation)); }
        catch (error) {
          searched.push({ score: candidate.quick.total - 12, rootAction: candidate.action, depth: 0, breakdown: Object.assign({}, candidate.quick.breakdown, { simulation: -12 }), simulationError: error.message });
        }
      } else searched.push({ score: candidate.quick.total, rootAction: candidate.action, depth: 0, breakdown: candidate.quick.breakdown });
    }
    const searchedKeys = new Set(searched.map(entry => actionKey(entry.rootAction)));
    for (const candidate of candidates) {
      if (searchedKeys.has(actionKey(candidate.action))) continue;
      searched.push({ score: candidate.quick.total, rootAction: candidate.action, depth: 0, breakdown: candidate.quick.breakdown });
    }
    searched.sort((a, b) => b.score - a.score || actionKey(a.rootAction).localeCompare(actionKey(b.rootAction)));
    // Izbor moda nije kozmetika: "uništi sva stvorenja" i "uništi sve artefakte"
    // se razlikuju za cijelu partiju, pa se seedovani "malo slabiji potez" ovdje
    // ne primjenjuje. Glasanje ima vlastitu, taktički ponderisanu slučajnost.
    const voteChoice = q?.type === 'chooseOption' && q.aiHint?.kind === 'vote';
    const strictChoice = q && q.aiHint && (['mode', 'modes'].includes(q.aiHint.kind) ||
      q.aiHint.kind === 'ward' && q.aiHint.payment === 'blight') &&
      (q.type === 'chooseOption' || q.type === 'chooseMulti');
    const tieTolerance = strictChoice ? 0 : config.tieTolerance;
    let selection = voteChoice ? pickWeightedVote(searched, seed)
      : pickNearTie(searched, seed, tieTolerance, difficulty === 'easy');
    if (!selection.chosen) {
      fallback = true;
      const safe = legalActions.find(action => action.kind === 'pass' || action.kind === 'done') || legalActions[0];
      selection = { chosen: { score: -999, rootAction: safe, depth: 0, breakdown: { fallback: 1 } }, tieBreak: false };
    }
    const chosen = selection.chosen;
    if (q?.type === 'main' && game.phase === 'main1' && !game._simulation) {
      const first = chosen.rootAction.kind === 'done' ? attackFirstPlan(view, profile, q) : null;
      if (first) SWEEPS_AFTER_COMBAT.set(game, { turn: game.turnNo, player: player.idx, action: first.action, zone: first.action.card.zone });
      else if (chosen.rootAction.kind === 'done') SWEEPS_AFTER_COMBAT.delete(game);
    }
    const elapsed = (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - started;
    const threats = {};
    for (const row of view.players) threats[row.id] = MTG.assessPlayerThreat(view, player.idx, row.id).totalScore;
    // Manifest dread looks at two private library cards. Neither the chosen
    // identity nor the rejected alternative is public while this choice runs.
    const privateManifestChoice = q?.aiHint?.kind === 'manifestDread';
    const publicLabel = action => privateManifestChoice ? 'Choose a card to manifest' : actionLabel(action);
    const publicReason = candidate => privateManifestChoice ? 'Choose one of the two privately viewed cards.'
      : reasonFor(candidate.rootAction, candidate.breakdown, view, player.idx);
    const consideredActions = searched.slice(0, 5).map(candidate => ({
      action: publicLabel(candidate.rootAction), score: round(candidate.score),
      reason: publicReason(candidate),
      scoreBreakdown: candidate.breakdown,
    }));
    const decision = {
      action: chosen.rootAction,
      score: round(chosen.score),
      reason: publicReason(chosen),
      consideredActions,
      log: {
        chosen: publicLabel(chosen.rootAction), alternatives: consideredActions.slice(1), score: round(chosen.score),
        scoreBreakdown: chosen.breakdown, threatScores: threats, analyzedNodes: stats.nodes,
        reachedDepth: Math.max(stats.depth, chosen.depth || 0), tieBreak: selection.tieBreak, seed,
        decisionTimeMs: round(elapsed), fallback, difficulty,
        nodeBudget: config.maxNodes, workload: simulationWorkload(game),
        style: player.aiStyle || 'balanced',
        skill: styleSkillFor(player) && styleSkillFor(player).id || null,
        mode: styleSkillMode(game, player, view, profile),
      },
    };
    game.aiDecisionLog = game.aiDecisionLog || [];
    game.aiDecisionLog.push(Object.assign({ turn: game.turnNo, playerId: player.idx, playerName: player.name }, decision.log));
    if (game.aiDecisionLog.length > 160) game.aiDecisionLog.splice(0, game.aiDecisionLog.length - 160);
    game.note('aiDecision', { player, decision: decision.log });
    return decision;
  };

  MTG.aiV2DecisionForController = async function (game, player, q, difficulty) {
    const decision = await MTG.chooseBotAction({
      gameState: game,
      botPlayerId: player.idx,
      difficulty,
      actionWindow: q,
    });
    return unwrapDecisionAction(decision.action);
  };
})();
