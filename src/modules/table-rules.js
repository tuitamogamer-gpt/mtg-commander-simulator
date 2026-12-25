// What a table may ask of a deck: the Commander brackets and the cards they
// name. Shared by the lobby in the page and by the engine on the room server,
// which checks every seat again before a game starts.
//
// Source: "Commander Brackets Beta Update", Wizards of the Coast, December 14,
// 2026. A bracket is an expectation, not a rating: this reports what a list
// contains. It cannot see how a deck plays.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  U.BRACKETS = [
    { n: 1, name: 'Exhibition', turns: 9, changers: 0, fast: 0, text: 'Theme first. No Game Changers, two-card combos or mass land denial.' },
    { n: 2, name: 'Battlecruiser', turns: 8, changers: 0, fast: 0, text: 'Longer, incremental games. No Game Changers, two-card combos or mass land denial.' },
    { n: 3, name: 'Clash', turns: 7, changers: 3, fast: 0, text: 'Up to three Game Changers, none of them fast mana. No two-card combos or mass land denial.' },
    { n: 4, name: 'High-Power', turns: 5, changers: 6, fast: 3, combos: true, extraTurns: true, text: 'Up to six Game Changers, three of them fast mana. Combos and extra turns are fine.' },
    { n: 5, name: 'Unlimited', turns: null, changers: Infinity, fast: Infinity, combos: true, extraTurns: true, landDenial: true, text: 'No limits. Everyone brings their strongest deck.' },
  ];
  U.bracketLabel = n => { const bracket = U.BRACKETS.find(row => row.n === n); return bracket ? `Bracket ${n} · ${bracket.name}` : 'Any bracket'; };

  const FAST_MANA = ['Ancient Tomb', 'Chrome Mox', "Gaea's Cradle", 'Gemstone Caverns', 'Grim Monolith', "Lion's Eye Diamond", 'Mana Vault',
    "Mishra's Workshop", 'Mox Amber', 'Mox Diamond', 'Mox Opal', "Serra's Sanctum"];
  U.GAME_CHANGERS = new Set([...FAST_MANA,
    // Disruption
    'Aura Shards', 'Braids, Cabal Minion', 'Cyclonic Rift', 'Drannith Magistrate', 'Farewell', 'Fierce Guardianship', 'Force of Will',
    'Glacial Chasm', 'Grand Arbiter Augustin IV', 'Humility', 'Narset, Parter of Veils', 'Notion Thief', 'Opposition Agent',
    'Orcish Bowmasters', "Teferi's Protection", 'Tergrid, God of Fright', 'The Tabernacle at Pendrell Vale',
    // Tutors
    'Crop Rotation', 'Demonic Consultation', 'Demonic Tutor', 'Enlightened Tutor', 'Entomb', 'Gamble', 'Gifts Ungiven', 'Imperial Seal',
    'Intuition', 'Mystical Tutor', 'Natural Order', 'Survival of the Fittest', 'Tainted Pact', 'Vampiric Tutor', 'Worldly Tutor',
    // Resource advantage
    "Bolas's Citadel", 'Field of the Dead', 'Griselbrand', "Jeska's Will", 'Mana Drain', 'Necropotence', 'Rhystic Study', 'Seedborn Muse',
    'Smothering Tithe', 'Sylvan Primordial', 'The One Ring',
    // Combo pieces
    'Ad Nauseam', 'Displacer Kitten', "Thassa's Oracle", 'Underworld Breach']);
  // Cards that attack many lands without printing "destroy all lands", and
  // the ones that keep them from untapping or making their own mana.
  const LAND_DENIAL = new Set(['Back to Basics', 'Blood Moon', 'Boom // Bust', 'Contamination', 'Hokori, Dust Drinker', 'Infernal Darkness', 'Magus of the Moon',
    'Naked Singularity', 'Rising Waters', 'Ritual of Subdual', 'Ruination', 'Stasis', 'Static Orb', 'Sunder', 'Winter Moon', 'Winter Orb', 'Worldfire']);
  const LAND_DENIAL_TEXT = /destroy all (?:nonbasic )?lands|destroy all [^.]*\band lands\b|each player sacrifices (?:four|five|six|x|all) lands|destroy all permanents\b(?! with)/i;
  const EXTRA_TURN_TEXT = /\btakes? (?:an|two|\w+) extra turns?\b/i;

  const faces = name => [name, ...String(name).split(' // ')];
  const names = deck => {
    const list = new Set([...(deck?.commanders || []), ...(deck?.commander ? [deck.commander] : [])]);
    for (const row of deck?.cards || []) list.add(row.name);
    return [...list];
  };

  // `deck` is an entry of MTG.DECKS or a saved list: both have cards by name.
  U.deckTableReport = function (deck, defs = U.DEFS) {
    const cards = names(deck).map(name => ({ name, def: defs?.[name] })), oracle = card => (card.def?.oracle || '').replace(/\n/g, ' ');
    const report = { gameChangers: [], fastMana: [], extraTurns: [], landDenial: [], combos: [] };
    for (const card of cards) {
      const all = faces(card.name);
      if (all.some(name => U.GAME_CHANGERS.has(name))) report.gameChangers.push(card.name);
      if (all.some(name => FAST_MANA.includes(name))) report.fastMana.push(card.name);
      if (EXTRA_TURN_TEXT.test(oracle(card))) report.extraTurns.push(card.name);
      if (LAND_DENIAL.has(card.name) || LAND_DENIAL_TEXT.test(oracle(card))) report.landDenial.push(card.name);
    }
    const piece = (test, card) => test instanceof RegExp ? test.test(oracle(card)) && !(card.def?.types || []).includes('Planeswalker') : test.includes(card.name);
    for (const combo of U.COMBOS || []) {
      const a = cards.find(card => piece(combo.a, card)), b = cards.find(card => card !== a && piece(combo.b, card));
      if (a && b) report.combos.push([a.name, b.name]);
    }
    report.minimum = U.BRACKETS.slice(1).find(bracket => !U.bracketProblems(report, bracket.n).length)?.n || 5;
    return report;
  };

  // Why a list does not fit a bracket, in words a player can act on.
  U.bracketProblems = function (report, n) {
    const bracket = U.BRACKETS.find(row => row.n === n), out = [];
    if (!bracket) return out;
    const some = list => list.slice(0, 3).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
    if (report.gameChangers.length > bracket.changers) out.push(`${report.gameChangers.length} Game ${report.gameChangers.length === 1 ? 'Changer' : 'Changers'}, ${bracket.changers ? `${bracket.changers} allowed` : 'none allowed'}: ${some(report.gameChangers)}`);
    if (report.fastMana.length > bracket.fast && report.gameChangers.length <= bracket.changers) out.push(`${bracket.fast ? `More than ${bracket.fast} fast mana cards` : 'No fast mana Game Changers here'}: ${some(report.fastMana)}`);
    if (!bracket.combos && report.combos.length) out.push(`Two-card combo: ${report.combos[0].join(' + ')}`);
    if (!bracket.extraTurns && report.extraTurns.length > 1) out.push(`More than one extra-turn card: ${some(report.extraTurns)}`);
    if (!bracket.landDenial && report.landDenial.length) out.push(`Mass land denial: ${some(report.landDenial)}`);
    return out;
  };
})();
