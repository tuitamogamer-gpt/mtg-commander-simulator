// The expedition only selects ordinary Solo setups and scores completed games.
// Nothing in the game engine reads renown, quest progress or encounter results.
'use strict';
(() => {
  const U = globalThis.MTG || (globalThis.MTG = {});
  const decks = new Map(U.DAILY_DECKS.map(([name, commander]) => [name, commander]));
  const chapters = ['The Lantern Coast', 'The Sunken Archive', 'The Starfall Citadel'];
  const pod = (seed, deck, difficulty, ...rivals) => ({
    seed: String(seed), deck, difficulty, ai: rivals.length,
    aiDecks: rivals.map(r => r[0]), aiStyles: rivals.map(r => r[1]),
    aiRandomCommanders: false, sumPartnerDamage: false, diplomacyEnabled: false,
  });
  const emberChapters = ['The Cinder Port', 'The Glasswood', 'The Hollow Peak'];
  function missions(book, names, rows) {
    return rows.map((entry, i) => {
      const chapter = Math.floor(i / 4) + 1, boss = i % 4 === 3;
      return { ...entry, book, number: i + 1, chapter, chapterName: names[chapter - 1], boss,
        goal: 'Win the match.', points: boss ? 60 : 30, bonusPoints: 15 };
    });
  }
  const campaign = missions('campaign', chapters, [
    {
      id: 'first-light', title: 'First Light',
      story: 'The harbor lights went out at midnight. Rally the dockhands and take back the watchtower before the next ship runs aground.',
      setup: pod(810151, 'Token Triumph', 'easy', ['Arm for Battle', 'karina']),
      tip: 'Attack with Emmara while the coast is clear. Tapping her makes a Soldier, even if she never deals damage.',
      victory: 'The watchtower shines again. From its roof you spot a red sail caught on the reef.',
      bonus: 'Win with at least 3 creatures.', condition: s => s.creatures >= 3,
    },
    {
      id: 'cloudbreak', title: 'Above the Shoals',
      story: 'From the watchtower you spot a ship trapped on the reef. Fly through the dragons circling its mast and bring the pilot home.',
      setup: pod(810112, 'First Flight', 'easy', ['Draconic Destruction', 'ashlen']),
      tip: 'Keep flying blockers for the Dragons. Once Isperia is in play, each creature attacking you can draw you a card.',
      victory: 'The pilot steps ashore with a waterlogged chart. Only the Saltwind Channel still has enough depth for a crossing.',
      bonus: 'Win with at least 20 life.', condition: s => s.life >= 20,
    },
    {
      id: 'saltwind', title: 'The Saltwind Channel',
      story: 'The pilot knows a hidden route to the lighthouse. A fleet of machines patrols the channel by day and spirits haunt it by night.',
      setup: pod(810193, 'Reap the Tides', 'normal', ['Buckle Up', 'lem'], ['Spirit Squadron', 'murph']),
      tip: 'Keep a land for the turn you cast Aesi. Use the extra land drop to draw before the table can untap.',
      victory: 'The fleet slips through the fog. Far ahead, a single beacon splits into a dozen false lights.',
      bonus: 'Win with at least 9 lands.', condition: s => s.lands >= 9,
    },
    {
      id: 'beacon', title: 'Keeper of the Beacon',
      story: 'A pirate captain has turned the lighthouse lens into a maze of reflections. Break the blockade and point the beam beneath the waves.',
      setup: pod(810114, 'Explorers of the Deep', 'normal', ['Ahoy Mateys', 'jimmy'], ['Quantum Quandrix', 'jon']),
      tip: 'Build a group of Merfolk before casting Hakbal. His explore ability triggers at the beginning of combat, even if you stay back.',
      victory: 'The pilot swings the lens toward the sea. Beneath the tide, stone doors begin to open.',
      bonus: 'Win with your commander on the battlefield.', condition: s => s.commander > 0,
    },
    {
      id: 'bone-gate', title: 'The Bone Gate',
      story: 'The beam reveals a library carved into the seabed. Wake a crew of your own to get past its tireless sentries.',
      setup: pod(810211, 'Grave Danger', 'normal', ['Wretched Ranks', 'gaurav'], ['Power Hungry', 'manson']),
      tip: 'With Gisa and Geralf in play, cast a Zombie from your graveyard each turn to rebuild after combat.',
      victory: 'The last sentry bows. On the other side of the gate, every book in the library opens at once.',
      bonus: 'Win with at least 5 creatures.', condition: s => s.creatures >= 5,
    },
    {
      id: 'ink-trail', title: 'The Vanishing Index',
      story: 'Ink peels away from the books and swims toward a sealed door. Follow the moving script before the last word escapes.',
      setup: pod(810202, 'Scions & Spellcraft', 'normal', ['Mind Flayarrrs', 'sebastian'], ['Virtue and Valor', 'beky']),
      tip: 'Chain inexpensive spells to reach the bonus. A copied spell only counts if you actually cast the copy.',
      victory: 'You catch the last word in a vial. It spells out the name of a room missing from the index.',
      bonus: 'Cast at least 12 spells and win.', condition: s => s.spells >= 12,
    },
    {
      id: 'mirror-vault', title: 'The Mirror Vault',
      story: 'Behind the door lies a broken brass map of the night sky. Three rival expeditions have found the spare parts first.',
      setup: pod(810203, "Urza's Iron Alliance", 'normal', ['Exquisite Invention', 'jamie'], ['Corrupting Influence', 'craig'], ["Legends' Legacy", 'jake']),
      tip: 'Artifact creatures help pay for Urza and make his Constructs larger. Count mana rocks toward the bonus too.',
      victory: 'The final gear clicks into place. The stars on the brass map turn until they match a sky you have never seen.',
      bonus: 'Win with at least 6 artifacts.', condition: s => s.artifacts >= 6,
    },
    {
      id: 'undertow', title: 'The Last Librarian',
      story: 'The map points upward. The librarian calls a council to seal the archive forever. Rally the riders and carry the map to the surface.',
      setup: pod(810204, 'Riders of Rohan', 'normal', ['Elven Council', 'rachel'], ['Plunder the Graves', 'ladee'], ['Blame Game', 'diaz']),
      tip: 'Cast another Human before combat to bring in Éowyn’s riders. Keep a few tokens back for the finish.',
      victory: 'A rider clears the last closing arch with the map. Dawn breaks as the expedition reaches the cliff road.',
      bonus: 'Win with at least 4 tokens.', condition: s => s.tokens >= 4,
    },
    {
      id: 'sky-road', title: 'Stairs of Stone',
      story: 'At dawn the map casts a staircase across the cliffs. Lead a herd up the steps before the defenders can bar the summit.',
      setup: pod(810361, 'Veloci-Ramp-Tor', 'normal', ['Scions & Spellcraft', 'kendra'], ['Food and Fellowship', 'reggie'], ['Abzan Armor', 'wilson']),
      tip: 'Prioritize spells that put lands into play. They get you to your Dinosaurs sooner and survive most creature sweepers.',
      victory: 'The herd crests the summit. At the gates a gloved hand cuts the brass map from its strap.',
      bonus: 'Win with at least 10 lands.', condition: s => s.lands >= 10,
    },
    {
      id: 'turncoat', title: 'Thieves in the Canopy',
      story: 'Someone stole the map at the city gate. Call on the elves who know every rooftop to catch the thieves before they reach the forge.',
      setup: pod(810322, 'Elven Empire', 'normal', ['Chaos Incarnate', 'olivia'], ['Grand Larceny', 'post'], ['Feline Ferocity', 'jordan']),
      tip: 'Send Lathril at a rival with fewer than two blockers. Each point of combat damage she deals to a player creates an Elf.',
      victory: 'The thieves surrender the map. One of them shows you the ash-black door their employer used.',
      bonus: 'Win with at least 7 creatures.', condition: s => s.creatures >= 7,
    },
    {
      id: 'star-furnace', title: 'The Star Furnace',
      story: 'The forge is cold. Rebuild its metal keepers and open a path to the chamber where the city once lit the stars.',
      setup: pod(810333, 'Necron Dynasties', 'hard', ['Counter Intelligence', 'lem'], ['Reign of Dragons', 'ashlen'], ['Limit Break', 'karina']),
      tip: 'Use cheap artifacts to build mana. Spells cast from the graveyard count toward the bonus, but a permanent returned directly does not.',
      victory: 'The furnace wakes. Its first spark rises through a crack into the wardens’ chamber.',
      bonus: 'Cast at least 15 spells and win.', condition: s => s.spells >= 15,
    },
    {
      id: 'constellation', title: 'A Sky Rekindled',
      story: 'Three wardens guard the last spark. Let your dragons carry it back to the heavens and guide every ship on the Lantern Coast home.',
      setup: pod(810314, 'Draconic Domination', 'hard', ['Sultai Arisen', 'josh'], ['Explorers of the Deep', 'rachel'], ['Mardu Surge', 'jimmy']),
      tip: 'The Ur-Dragon discounts your other Dragons from the command zone. Develop your mana before bringing it out for the final attack.',
      victory: 'Above the harbor, the first new star appears. The pilot sets a course for home without a lighthouse.',
      bonus: 'Win with your commander on the battlefield.', condition: s => s.commander > 0,
    },
  ]);
  const ember = missions('ember', emberChapters, U.emberCampaign(pod));
  const challenges = [
    {
      id: 'swift-current', title: 'Before the Tide',
      story: 'The causeway floods at dusk. Equip Wyleth early and race the flying patrol.',
      setup: pod(820131, 'Arm for Battle', 'easy', ['First Flight', 'murph']),
      goal: 'Win before your 13th turn starts.', condition: s => s.ownTurns > 0 && s.ownTurns <= 12,
    },
    {
      id: 'shipwright', title: 'The Shipwright',
      story: 'Build a fleet in a besieged workshop. Keep your mana rocks and Thopters intact for the launch.',
      setup: pod(820102, 'Keen Engineering', 'normal', ['Upgrades Unleashed', 'karina'], ['Buckle Up', 'lem']),
      goal: 'Win with at least 6 artifacts.', condition: s => s.artifacts >= 6,
    },
    {
      id: 'high-water', title: 'High Water',
      story: 'Reclaim the delta one island at a time. Aesi can put extra lands into play and refill your hand.',
      setup: pod(820163, 'Reap the Tides', 'normal', ['Sneak Attack', 'post'], ['Fae Dominion', 'beky']),
      goal: 'Win with at least 12 lands.', condition: s => s.lands >= 12,
    },
    {
      id: 'full-house', title: 'A Hundred Tails',
      story: 'The woodland council needs numbers. Save enough Squirrels, Food and Treasure for the final tally.',
      setup: pod(820134, 'Squirreled Away', 'normal', ['Grave Danger', 'gaurav'], ['Feline Ferocity', 'jordan']),
      goal: 'Win with at least 5 tokens of any kind.', condition: s => s.tokens >= 5,
    },
    {
      id: 'spellfire', title: 'Storm Signal',
      story: 'Send a warning across the bay. Chain cheap spells together and save a finisher for the last signal.',
      setup: pod(820125, 'Quick Draw', 'normal', ['Prismari Performance', 'jamie'], ['Arcane Maelstrom', 'jon']),
      goal: 'Cast at least 15 spells and win.', condition: s => s.spells >= 15,
    },
    {
      id: 'last-light', title: 'The Night Watch',
      story: 'Carry the beacon through the night. Hold back the first wave and use lifegain to recover before dawn.',
      setup: pod(820156, 'Blood Rites', 'hard', ['Vampiric Bloodline', 'manson'], ['Undead Unleashed', 'ladee'], ['Spirit Squadron', 'murph']),
      goal: 'Win with at least 30 life.', condition: s => s.life >= 30,
    },
  ].map(entry => ({ ...entry, boss: false, points: 40, bonusPoints: 0 }));
  const encounters = [...campaign, ...ember, ...challenges];
  const byId = new Map(encounters.map(entry => [entry.id, entry]));
  // Each alternative has its own reproducible deal. The original seeds and
  // unqualified receipt IDs keep existing games and personal records intact.
  const deals = {
    'first-light': [840101, 850101],
    'cloudbreak': [840205, 850201],
    'saltwind': [840304, 850301],
    'beacon': [840401, 850401],
    'bone-gate': [840506, 850502],
    'ink-trail': [840602, 850603],
    'mirror-vault': [840703, 850702],
    'undertow': [840807, 850803],
    'sky-road': [840903, 850902],
    'turncoat': [841003, 851003],
    'star-furnace': [841101, 851101],
    'constellation': [841201, 851201],
    'ember-frost': [841301, 851301],
    'ember-seawall': [841401, 851401],
    'ember-blockade': [841502, 851501],
    'ember-admiral': [841601, 851602],
    'ember-canopy': [841701, 851701],
    'ember-springs': [841801, 851801],
    'ember-forges': [841902, 851902],
    'ember-heart': [842001, 852001],
    'ember-ascent': [842101, 852104],
    'ember-keepers': [842201, 852201],
    'ember-seals': [842302, 852301],
    'ember-regent': [842401, 852402],
  };
  const bySeed = new Map(), byReceipt = new Map();
  const keyFor = (id, level) => level === 'classic' ? id : id + '/' + level;
  for (const entry of encounters) {
    function register(level, setup) {
      const variant = { ...entry, level, setup };
      bySeed.set(setup.seed, variant);
      byReceipt.set(keyFor(entry.id, level), variant);
    }
    register('classic', entry.setup);
    if (entry.book) {
      const [gentle, tough] = deals[entry.id];
      register('story', { ...entry.setup, difficulty: 'easy', seed: String(gentle) });
      register('veteran', { ...entry.setup, difficulty: 'hard', seed: String(tough) });
    }
  }

  // Each column rotates independently. Progress always belongs to the UTC
  // period in which a game finished, even when it began the night before.
  const quest = (id, title, goal, target, credit) => ({ id, title, goal, target, credit });
  const daily = [
    [
      quest('dock', 'Back to Port', 'Finish a Solo match.', 1, () => 1),
      quest('sparks', 'First Sparks', 'Cast 5 spells across Solo matches.', 5, s => s.spells),
      quest('oars', 'All Oars', 'Take 5 turns across Solo matches.', 5, s => s.ownTurns),
    ],
    [
      quest('captain', 'On Deck', 'Finish with your commander in play.', 1, s => Number(s.commander > 0)),
      quest('crew', 'Full Crew', 'Finish with at least 3 creatures.', 1, s => Number(s.creatures >= 3)),
      quest('territory', 'Survey the Coast', 'Finish with at least 7 lands.', 1, s => Number(s.lands >= 7)),
      quest('cargo', 'Priceless Cargo', 'Finish with at least 2 artifacts.', 1, s => Number(s.artifacts >= 2)),
    ],
    [
      quest('victory', 'Raise the Flag', 'Win a Solo match.', 1, s => Number(s.won)),
      quest('daily', 'Daily Crossing', 'Finish a Daily pod.', 1, s => Number(s.daily)),
      quest('venture', 'Into the Wild', 'Finish a campaign or challenge match.', 1, s => Number(!!s.encounter)),
      quest('survivor', 'Home Before Nightfall', 'Win with at least 15 life.', 1, s => Number(s.won && s.life >= 15)),
      quest('voyages', 'Double Duty', 'Finish 2 Solo matches.', 2, () => 1),
    ],
  ];
  const weekly = [
    [
      quest('fleet', 'Fleet Orders', 'Finish 5 Solo matches.', 5, () => 1),
      quest('tome', 'Bound in Ink', 'Cast 50 spells across Solo matches.', 50, s => s.spells),
      quest('watch', 'The Long Watch', 'Take 40 turns across Solo matches.', 40, s => s.ownTurns),
    ],
    [
      quest('triumph', 'Victory Lap', 'Win 3 Solo matches.', 3, s => Number(s.won)),
      quest('trial', 'Chart a Course', 'Clear 2 campaign or challenge matches. Replays count.', 2, s => Number(s.cleared)),
      quest('leader', 'Steady Hand', 'Win 2 matches with your commander in play.', 2, s => Number(s.won && s.commander > 0)),
      quest('tides', 'Changing Tides', 'Finish 3 Daily pods. Replays count.', 3, s => Number(s.daily)),
    ],
  ];
  const dayMs = 86400000;
  const dayOf = now => Math.floor(now / dayMs);
  const weekOf = day => Math.floor((day + 3) / 7); // Monday 00:00 UTC
  const lastDay = dayOf(Date.UTC(9999, 11, 31));
  const validDay = day => Number.isSafeInteger(day) && day >= 0 && day <= lastDay;
  const periods = new Map();
  function quests(day, weeklyPeriod) {
    const period = weeklyPeriod ? weekOf(day) : day;
    const key = (weeklyPeriod ? 'w' : 'd') + period;
    if (!periods.has(key)) {
      const choices = weeklyPeriod ? weekly : daily;
      const points = weeklyPeriod ? [40, 50] : [10, 15, 20];
      periods.set(key, choices.map((pool, i) => ({
        ...pool[period % pool.length], points: points[i], current: 0, done: false,
      })));
    }
    return periods.get(key);
  }

  const key = 'mtgSoloJourney.v1';
  const receipts = new Map(), playedDays = new Set(), results = new Map();
  // A win on either route opens the boss. The most recent route victory
  // decides the story. Beating the regent records a permanent copy of it.
  const routes = new Map(), endings = new Set();
  let lastEnding = null;
  let renown = 0, wins = 0, saved = true;
  function prerequisite(entry) {
    if (!entry.book || entry.number === 1) return '';
    const rows = entry.book === 'ember' ? ember : campaign;
    if (entry.book === 'ember' && entry.boss) return routes.has(entry.chapter) ? '' : 'Win either route in this chapter.';
    // The two alternatives share a common starting encounter.
    const previous = rows[entry.choice ? (entry.chapter - 1) * 4 : entry.number - 2];
    return results.get(previous.id)?.cleared ? '' : 'Clear “' + previous.title + '” to unlock.';
  }
  const locked = entry => !!prerequisite(entry);
  const copySetup = setup => ({ ...setup, aiDecks: setup.aiDecks.slice(), aiStyles: setup.aiStyles.slice() });
  function describe(entry) {
    const { condition, setup, ...details } = entry;
    const result = results.get(entry.id);
    const requires = prerequisite(entry);
    const record = result?.levels.get(entry.level);
    return { ...details, setup: copySetup(setup), locked: !!requires, requires,
      chosen: routes.get(entry.chapter) === entry.id,
      optional: !!entry.choice && routes.has(entry.chapter) && routes.get(entry.chapter) !== entry.id,
      cleared: !!result?.cleared,
      mastered: !!result?.mastered, attempts: result?.attempts || 0, best: record?.best ?? null,
      levelCleared: !!record?.cleared, levelAttempts: record?.attempts || 0,
      last: record ? { ...record.last } : null };
  }
  const isSolo = setup => typeof setup?.deck === 'string' && !!setup.deck.trim() &&
    (!setup.mode || setup.mode === 'solo') && (!setup.format || setup.format === 'commander') &&
    !setup.standardMatch && !setup.diagnosticReplay && !setup.accountReplay && !setup.onlineBridge &&
    !setup.liveSession && !setup.onlinePresentation && !setup.remoteHuman && !setup.remoteHumans?.length;
  const sameList = (expected, actual) => Array.isArray(actual) && actual.length === expected.length &&
    expected.every((item, i) => item === actual[i]);
  function recognize(setup) {
    const entry = bySeed.get(Number.isSafeInteger(setup?.seed) ? String(setup.seed) : setup?.seed);
    if (!entry || locked(entry) || !isSolo(setup)) return null;
    const expected = entry.setup;
    if (['deck', 'difficulty', 'ai', 'aiRandomCommanders', 'sumPartnerDamage', 'diplomacyEnabled']
      .some(field => setup[field] !== expected[field]) || !sameList(expected.aiStyles, setup.aiStyles) ||
      !sameList(expected.aiDecks, setup.aiDecks) || setup.importedDecks?.length || setup.aiCustomSkills?.length ||
      setup.aiCommanders?.length || [expected.deck, ...expected.aiDecks].some(name => !decks.has(name) || U.DECKS?.[name]?.custom)) return null;
    // A checkpoint gains the commander's physical card name. A new pod has
    // no commander override until the game is created.
    if (setup.commanders !== undefined) {
      const deck = U.DECKS?.[setup.deck];
      const names = deck ? U.defaultCommanders(deck, U.DEFS) : [decks.get(setup.deck)];
      if (!sameList(names, setup.commanders) && !sameList(U.canonicalCommanderNames?.(deck, names) || names, setup.commanders)) return null;
    }
    return entry;
  }
  U.soloEncounterSetup = (id, level = 'classic') => {
    const entry = byId.has(id) && byReceipt.get(keyFor(id, level));
    return entry && !locked(entry) ? copySetup(entry.setup) : null;
  };
  U.soloEncounterFor = setup => {
    const entry = recognize(setup);
    return entry ? describe(entry) : null;
  };
  U.soloEncounterProgress = (encounter, won, stats) => {
    const entry = byId.get(encounter?.id);
    const met = !!entry && won === true && entry.condition(stats || {});
    return { cleared: entry?.chapter ? won === true : met, mastered: !!entry?.bonus && met };
  };

  // A receipt has just the match ID, date, result, recognized pod and final
  // counters. Rebuild all rewards from these instead of trusting saved totals.
  const statKeys = ['turns', 'ownTurns', 'life', 'spells', 'creatures', 'lands', 'artifacts', 'commander', 'tokens'];
  const validId = id => typeof id === 'string' && /^[\w.-]{1,128}$/.test(id);
  function apply(row) {
    if (!Array.isArray(row) || row.length !== 5 + statKeys.length) return null;
    const [id, day, won, daily, encounterId, ...values] = row;
    if (!validId(id) || receipts.has(id) || !validDay(day) || typeof won !== 'boolean' ||
        typeof daily !== 'boolean' || values.some((v, i) => !Number.isSafeInteger(v) || v < 0 && statKeys[i] !== 'life')) return null;
    const entry = byReceipt.get(encounterId);
    if (encounterId !== null && (!entry || locked(entry) || daily)) return null;
    const stats = Object.fromEntries(statKeys.map((k, i) => [k, values[i]]));
    const { cleared, mastered } = U.soloEncounterProgress(entry, won, stats);
    const previous = results.get(entry?.id);
    const firstClear = cleared && !previous?.cleared, firstMastery = mastered && !previous?.mastered;
    const previousBest = previous?.levels.get(entry.level)?.best;
    const newBest = cleared && stats.turns > 0 && (!previousBest || stats.turns < previousBest);
    let points = won ? 10 : 5;
    receipts.set(id, row);
    playedDays.add(day);
    if (won) wins++;
    if (entry) {
      const result = previous || { attempts: 0, levels: new Map() };
      const record = result.levels.get(entry.level) || { attempts: 0, best: null };
      record.attempts++;
      record.last = { ...stats, won };
      if (cleared) record.cleared = true;
      if (newBest) record.best = stats.turns;
      result.levels.set(entry.level, record);
      result.attempts++;
      if (firstClear) { result.cleared = true; points += entry.points; }
      if (firstMastery) { result.mastered = true; points += entry.bonusPoints; }
      results.set(entry.id, result);
      if (cleared && entry.choice) routes.set(entry.chapter, entry.id);
      if (cleared && entry.id === 'ember-regent') {
        lastEnding = [1, 2, 3].map(chapter => routes.get(chapter)).join('/');
        endings.add(lastEnding);
      }
    }
    const completed = [];
    const match = { ...stats, won, daily, encounter: entry, cleared };
    for (const q of [...quests(day, false), ...quests(day, true)]) {
      if (q.done) continue;
      q.current = Math.min(q.target, q.current + q.credit(match));
      if (q.current === q.target) {
        q.done = true;
        completed.push(q.title);
        points += q.points;
      }
    }
    renown += points;
    return { duplicate: false, points, completed, firstClear, firstMastery, cleared,
      newBest: !!newBest && !!previousBest, encounter: entry ? describe(entry) : null };
  }
  function load() {
    const rows = U.readPreference(key, []);
    if (Array.isArray(rows)) for (const row of rows) apply(row);
  }
  load();
  globalThis.addEventListener?.('storage', e => { if (e.key === key) load(); });
  U.recordSoloJourney = (setup, won, matchId, stats, now = Date.now()) => {
    if (!isSolo(setup) || !validId(matchId) || typeof won !== 'boolean' || !Number.isSafeInteger(stats?.turns) ||
        !Number.isFinite(now) || !validDay(dayOf(now))) return null;
    load();
    if (receipts.has(matchId)) return { duplicate: true, points: 0, completed: [], firstClear: false,
      firstMastery: false, cleared: false, encounter: null, saved };
    const encounter = recognize(setup);
    const receipt = [matchId, dayOf(now), won, !!U.dailyChallengeDate?.(setup), encounter ? keyFor(encounter.id, encounter.level) : null,
      ...statKeys.map(k => stats[k] === undefined ? 0 : stats[k])];
    const result = apply(receipt);
    if (!result) return null;
    saved = U.writePreference(key, [...receipts.values()]);
    return { ...result, saved };
  };
  // In the journal, only show what would count if play ended on this board.
  // Victories and trial clears are never projected. Only apply() credits them.
  U.soloJourney = (now = Date.now(), currentMatch = null, level = 'classic') => {
    const day = Number.isFinite(now) && validDay(dayOf(now)) ? dayOf(now) : dayOf(Date.now());
    const view = weeklyPeriod => quests(day, weeklyPeriod).map(({ credit, ...q }) => {
      if (currentMatch && !q.done) {
        const amount = credit({ ...currentMatch, won: false, cleared: false });
        q.pending = Number.isSafeInteger(amount) ? Math.max(0, Math.min(q.target - q.current, amount)) : 0;
      }
      return q;
    });
    let streak = 0, bestStreak = 0;
    for (const start of playedDays) {
      if (playedDays.has(start - 1) || start > day) continue;
      let end = start;
      while (end < day && playedDays.has(end + 1)) end++;
      bestStreak = Math.max(bestStreak, end - start + 1);
      if (end >= day - 1) streak = end - start + 1;
    }
    const stage = entry => describe(byReceipt.get(keyFor(entry.id, level)) || byReceipt.get(entry.id));
    return {
      campaign: campaign.map(stage), ember: ember.map(stage), challenges: challenges.map(entry => describe(byReceipt.get(entry.id))),
      endings: [...endings], lastEnding,
      daily: view(false), weekly: view(true), day: new Date(day * dayMs).toISOString().slice(0, 10),
      renown, streak, bestStreak, played: receipts.size, wins, saved,
    };
  };
})();
