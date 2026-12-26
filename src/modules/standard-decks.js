// Standard lists stay out of MTG.DECKS. They do not load the Oracle batches
// until a player opens Standard and the caller completes the local catalog.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function (M) {
  const presets = [];
  const rows = groups => groups.flatMap(([n, ...names]) => names.map(name => ({ name, n })));
  function preset(key, name, colors, standardArchetype, description, main, board) {
    const cards = rows(main);
    presets.push({
      id: 'standard-' + key, name, colors: [...colors], format: 'standard',
      standardArchetype, description, cover: cards[0].name, cards, sideboard: rows(board),
    });
  }

  preset('red-burn', 'Mono-Red Burn', 'R', 'aggro',
    'Get an early attacker through, then save enough burn to finish the game.', [
      [4, 'Hired Claw', 'Ghitu Lavarunner', 'Fanatical Firebrand', 'Slickshot Show-Off',
        'Razorkin Needlehead', 'Boltwave', 'Burst Lightning', 'Lightning Strike', 'Shock'],
      [2, 'Sunspine Lynx', 'Obliterating Bolt'], [20, 'Mountain'],
    ], [
      [3, 'Abrade', 'Torch the Tower', 'Magebane Lizard', 'Case of the Crimson Pulse'],
      [2, 'Sunspine Lynx'], [1, 'Witchstalker Frenzy'],
    ]);

  preset('white-life', 'Mono-White Lifegain', 'W', 'aggro',
    'Turn each new creature into life, counters and cards with Exemplar of Light.', [
      [4, 'Exemplar of Light', 'Hinterland Sanctifier', 'Leonin Vanguard', "Healer's Hawk",
        "Ajani's Pridemate", 'Essence Channeler', 'Lifecreed Duo', 'Sheltered by Ghosts'],
      [3, 'Case of the Uneaten Feast', 'Get Lost'], [22, 'Plains'],
    ], [
      [3, "Elspeth's Smite", 'Seam Rip', 'Enduring Innocence'],
      [2, 'Rest in Peace', 'Aven Interrupter', 'Raise the Past'],
    ]);

  preset('black-demons', 'Mono-Black Demons', 'B', 'midrange',
    'Keep a Demon in play for Unholy Annex and threaten a lethal Slasher hit with Bloodletter.', [
      [4, 'Bloodletter of Aclazotz', 'Unstoppable Slasher', 'Deep-Cavern Bat',
        'Preacher of the Schism', 'Unholy Annex // Ritual Chamber', 'Rot-Curse Rakshasa'],
      [3, 'Duress', 'Bitter Triumph', 'Nowhere to Run', 'Shoot the Sheriff'],
      [2, 'Soulstone Sanctuary'], [22, 'Swamp'],
    ], [
      [4, 'Stab'], [3, "Cruelclaw's Heist", 'Ghost Vacuum'],
      [2, 'Liliana, Dreadhorde General', 'Deadly Cover-Up'], [1, 'Duress'],
    ]);

  preset('green-stompy', 'Mono-Green Stompy', 'G', 'midrange',
    'Accelerate into large creatures and keep growing a trampling threat with counters.', [
      [4, 'Goldvein Hydra', 'Llanowar Elves', 'Pawpatch Recruit', "Innkeeper's Talent",
        'Sentinel of the Nameless City', 'Surrak, Elusive Hunter', 'Scavenging Ooze'],
      [3, 'Primal Might', 'Snakeskin Veil', 'Tyvar, the Pummeler'], [23, 'Forest'],
    ], [
      [3, 'Pick Your Poison', 'Pawpatch Formation', 'Bite Down', 'Vivien Reid'],
      [2, 'Defend the Rider'], [1, 'Snakeskin Veil'],
    ]);

  preset('blue-terror', 'Mono-Blue Terror', 'U', 'tempo',
    'Fill the graveyard with cheap spells to cast large creatures while holding up protection.', [
      [4, 'Tolarian Terror', 'Eddymurk Crab', 'Opt', 'Sleight of Hand', 'Unsummon',
        'Into the Flood Maw', 'Phantom Interference', 'Stock Up'],
      [3, 'Spell Pierce', 'Shore Up'], [2, 'Three Steps Ahead'], [20, 'Island'],
    ], [
      [3, 'Negate', 'Essence Scatter', 'Unable to Scream', 'Disdainful Stroke'],
      [2, 'Aetherize'], [1, 'Spell Pierce'],
    ]);

  preset('boros-tokens', 'Boros Tokens', 'WR', 'aggro',
    'Go wide with cheap creatures, then turn every token into damage with Warleader’s Call.', [
      [4, "Warleader's Call", 'Warden of the Inner Sky', 'Novice Inspector', 'Resolute Reinforcements',
        'Hop to It', 'Searslicer Goblin', 'Lightning Helix'],
      [3, 'Arabella, Abandoned Doll', 'Anim Pakal, Thousandth Moon', 'Heroic Reinforcements'],
      [4, 'Inspiring Vantage', 'Sunbillow Verge'], [2, 'Sundown Pass'], [7, 'Plains'], [6, 'Mountain'],
    ], [
      [3, 'Torch the Tower', 'Abrade', 'Enduring Innocence'],
      [2, 'Raise the Past', 'Get Lost', 'Aven Interrupter'],
    ]);

  preset('orzhov-bats', 'Orzhov Bats', 'WB', 'aggro',
    'Attack in the air to trigger Zoraline and drain life through Starscape Cleric.', [
      [4, 'Starscape Cleric', 'Deep-Cavern Bat', 'Ruin-Lurker Bat', 'Lifecreed Duo',
        'Essence Channeler', 'Hinterland Sanctifier', 'Sheltered by Ghosts'],
      [3, 'Zoraline, Cosmos Caller', 'Darkstar Augur', 'Bitter Triumph'],
      [4, 'Bleachbone Verge', 'Concealed Courtyard'], [2, 'Shattered Sanctum'], [7, 'Swamp'], [6, 'Plains'],
    ], [
      [4, 'Duress'], [3, "Elspeth's Smite", 'Nowhere to Run', 'Raise the Past'], [2, 'Get Lost'],
    ]);

  preset('selesnya-rabbits', 'Selesnya Rabbits', 'WG', 'aggro',
    'Build a warren with Hare Apparent, then attack alongside Finneas to strengthen the whole team.', [
      [4, 'Burrowguard Mentor', 'Pawpatch Recruit', 'Valley Questcaller', 'Hop to It', 'Sheltered by Ghosts'],
      [3, 'Finneas, Ace Archer', 'Harvestrite Host'], [11, 'Hare Apparent'],
      [4, 'Hushwood Verge'], [3, 'Overgrown Farmland'], [2, 'Lush Portico'], [9, 'Plains'], [5, 'Forest'],
    ], [
      [3, 'Kutzil, Malamet Exemplar', 'Get Lost', "Elspeth's Smite", 'Pawpatch Formation', 'Raise the Past'],
    ]);

  preset('azorius-auras', 'Azorius Auras', 'WU', 'tempo',
    'Stack Auras on an evasive attacker and protect it with an instant-speed enchantment.', [
      [4, 'Optimistic Scavenger', 'Silent Hallcreeper', "Healer's Hawk", 'Gremlin Tamer',
        'Ethereal Armor', 'Sheltered by Ghosts', "Shardmage's Rescue", 'Fae Flight'],
      [3, 'Entity Tracker', 'Unable to Scream'],
      [4, 'Floodfarm Verge', 'Deserted Beach'], [8, 'Plains'], [6, 'Island'],
    ], [
      [3, 'Negate', 'Get Lost', "Elspeth's Smite", 'Spell Pierce', 'Seam Rip'],
    ]);

  preset('golgari-value', 'Golgari Midrange', 'BG', 'midrange',
    'Trade removal for the best threat and grind out cards with recurring Dreadknights.', [
      [4, 'Mosswood Dreadknight // Dread Whispers', 'Llanowar Elves', 'Deep-Cavern Bat',
        'Preacher of the Schism', 'Sentinel of the Nameless City', 'Desecration Demon'],
      [3, "Assassin's Trophy", 'Maelstrom Pulse', 'Scavenging Ooze', 'Bitter Triumph'],
      [4, 'Wastewood Verge', 'Blooming Marsh'], [3, 'Deathcap Glade'], [1, 'Restless Cottage'],
      [6, 'Swamp', 'Forest'],
    ], [
      [4, 'Duress'], [3, 'Stab', 'Nowhere to Run', 'Pawpatch Formation'], [2, 'Vivien Reid'],
    ]);

  preset('gruul-landfall', 'Gruul Landfall', 'RG', 'aggro',
    'Save a fetch land for a second landfall trigger and push a huge Hydra past blockers.', [
      [4, 'Mossborn Hydra', 'Llanowar Elves', "Sazh's Chocobo", 'Traveling Chocobo', 'Snakeskin Veil',
        'Burst Lightning'], [3, 'Bristly Bill, Spine Sower', 'Tannuk, Memorial Ensign', 'Tifa Lockhart'],
      [2, 'Lightning Strike'], [4, 'Thornspire Verge', 'Fabled Passage', 'Evolving Wilds'],
      [9, 'Forest'], [4, 'Mountain'],
    ], [
      [3, 'Abrade', 'Torch the Tower', 'Pawpatch Formation', 'Surrak, Elusive Hunter'],
      [2, 'Lightning Strike'], [1, 'Vivien Reid'],
    ]);

  preset('izzet-prowess', 'Izzet Prowess', 'UR', 'tempo',
    'Chain cantrips and removal before attacking to pump Slickshot and the whole team.', [
      [4, 'Slickshot Show-Off', 'Stormcatch Mentor', 'Elusive Otter', 'Opt', 'Sleight of Hand',
        'Burst Lightning', 'Lightning Strike', 'Ancestral Anger'],
      [3, 'Balmor, Battlemage Captain', 'Spell Pierce'], [2, 'Slick Sequence'],
      [4, 'Spirebluff Canal', 'Riverpyre Verge'], [6, 'Island', 'Mountain'],
    ], [
      [3, 'Abrade', 'Negate', 'Torch the Tower', 'Stock Up', 'Disdainful Stroke'],
    ]);

  preset('rakdos-sacrifice', 'Rakdos Sacrifice', 'BR', 'midrange',
    'Spend expendable creatures on extra cards while Bloodwitch turns each death into damage.', [
      [4, 'Vengeful Bloodwitch', 'Fear of Lost Teeth', 'Nezumi Linkbreaker',
        'Clockwork Percussionist', 'Disturbing Mirth', 'Corrupted Conviction', 'Final Vengeance'],
      [3, 'Sawblade Skinripper', 'Alesha, Who Laughs at Fate', 'Molten Collapse'],
      [4, 'Blazemire Verge'], [3, 'Haunted Ridge'], [2, 'Raucous Theater'], [8, 'Swamp'], [6, 'Mountain'],
    ], [
      [4, 'Duress'], [3, 'Abrade', 'Torch the Tower', 'Preacher of the Schism'], [2, 'Ghost Vacuum'],
    ]);

  preset('dimir-flash', 'Dimir Flash', 'UB', 'tempo',
    'Connect with evasive creatures and cast Enduring Curiosity just before damage for extra cards.', [
      [4, 'Enduring Curiosity', 'Spyglass Siren', 'Spectral Sailor', 'Deep-Cavern Bat',
        'Floodpits Drowner', 'Azure Beastbinder', 'Nowhere to Run'],
      [3, 'Kaito, Bane of Nightmares', 'Phantom Interference', 'Shoot the Sheriff'],
      [4, 'Gloomlake Verge', 'Shipwreck Marsh'], [2, 'Undercity Sewers'], [8, 'Island'], [5, 'Swamp'],
    ], [
      [4, 'Duress'], [3, 'Stab', 'Negate', 'Disdainful Stroke'], [2, 'Bitter Triumph'],
    ]);

  preset('simic-frogs', 'Simic Frogs', 'UG', 'midrange',
    'Return cheap Frogs to hand and replay them to draw cards and grow Valley Mightcaller.', [
      [4, 'Valley Mightcaller', 'Mistbreath Elder', 'Sunshower Druid', 'Pond Prophet', 'Dour Port-Mage',
        'Three Tree Scribe', 'Dreamdew Entrancer'],
      [3, 'Clement, the Worrywort', 'Long River Lurker', 'Repulsive Mutation'],
      [4, 'Botanical Sanctum', 'Willowrush Verge'], [3, 'Dreamroot Cascade'], [7, 'Forest'], [5, 'Island'],
    ], [
      [3, 'Negate', 'Unable to Scream', 'Pawpatch Formation', 'Snakeskin Veil', 'Essence Scatter'],
    ]);

  preset('azorius-control', 'Azorius Control', 'WU', 'control',
    'Trade answers until Day of Judgment clears the board, then win with flyers and Restless Anchorage.', [
      [3, 'Overlord of the Mistmoors', 'Three Steps Ahead', 'Elspeth, Storm Slayer', 'Deduce'],
      [4, 'No More Lies', 'Get Lost', 'Stock Up', 'Day of Judgment', "Elspeth's Smite"],
      [2, 'Split Up'], [4, 'Floodfarm Verge', 'Deserted Beach', 'Meticulous Archive'],
      [2, 'Restless Anchorage'], [6, 'Plains', 'Island'],
    ], [
      [3, 'Negate', 'Disdainful Stroke', 'Beza, the Bounding Spring', 'Seam Rip'],
      [2, 'Rest in Peace'], [1, 'Three Steps Ahead'],
    ]);

  preset('jeskai-control', 'Jeskai Control', 'WUR', 'control',
    'Buy time with Lightning Helix, sweep small creatures and close with a Dragon.', [
      [4, 'Bonehoard Dracosaur', 'Lightning Helix', 'Stock Up', 'Get Lost', 'No More Lies', 'Deduce'],
      [3, 'Day of Judgment', 'Pyroclasm'], [2, 'Lightning Strike', 'Three Steps Ahead'],
      [4, 'Floodfarm Verge', 'Riverpyre Verge', 'Sunbillow Verge'], [2, 'Meticulous Archive',
        'Elegant Parlor', 'Thundering Falls'], [3, 'Plains', 'Island'], [2, 'Mountain'],
    ], [
      [3, 'Negate', 'Disdainful Stroke', 'Abrade', "Elspeth's Smite", 'Elspeth, Storm Slayer'],
    ]);

  preset('orzhov-drain', 'Orzhov Drain', 'WB', 'combo',
    'Pair Bloodthirsty Conqueror with a Cleric or Enduring Tenacity to start a lethal drain loop.', [
      [4, 'Bloodthirsty Conqueror', 'Enduring Tenacity', 'Starscape Cleric', 'Deep-Cavern Bat',
        'Hinterland Sanctifier', 'Lifecreed Duo', 'Bitter Triumph'],
      [3, 'Marauding Blight-Priest', 'Get Lost'], [2, 'Phyrexian Arena'],
      [4, 'Bleachbone Verge', 'Concealed Courtyard', 'Shattered Sanctum'], [8, 'Swamp'], [4, 'Plains'],
    ], [
      [4, 'Duress'], [3, 'Stab', 'Nowhere to Run', 'Aven Interrupter'], [2, 'Deadly Cover-Up'],
    ]);

  preset('gruul-dragons', 'Gruul Dragons', 'RG', 'ramp',
    'Accelerate into Terror of the Peaks so each new Dragon deals damage as it arrives.', [
      [4, 'Terror of the Peaks', 'Llanowar Elves', "Dragonlord's Servant", 'Heaped Harvest',
        'Bonehoard Dracosaur', 'Burst Lightning', 'Lightning Strike'],
      [3, "Dragonhawk, Fate's Tempest", 'Ruby, Daring Tracker'], [2, 'Drakuseth, Maw of Flames'],
      [4, 'Thornspire Verge', 'Rockfall Vale'], [2, 'Commercial District'], [7, 'Forest', 'Mountain'],
    ], [
      [3, 'Abrade', 'Torch the Tower', 'Pawpatch Formation', 'Surrak, Elusive Hunter', 'Vivien Reid'],
    ]);

  preset('orzhov-reanimator', 'Orzhov Reanimator', 'WB', 'combo',
    'Discard or mill a huge threat and bring it back cheaply with Rite of the Moth.', [
      [4, 'Overlord of the Balemurk', 'Overlord of the Mistmoors', 'Bitter Triumph',
        'Rite of the Moth', 'Zombify', 'Festerleech'],
      [3, 'Valgavoth, Terror Eater', 'Vile Entomber', 'Get Lost'], [2, 'Day of Judgment'],
      [4, 'Bleachbone Verge', 'Shattered Sanctum', 'Shadowy Backstreet'],
      [2, 'Concealed Courtyard'], [7, 'Swamp'], [4, 'Plains'],
    ], [
      [4, 'Duress'], [3, 'Stab', "Elspeth's Smite", 'Preacher of the Schism'], [2, 'Day of Judgment'],
    ]);

  // These two lists, including both sideboards, use printings that are
  // already in the app's local collection. They also work offline.
  preset('dinosaur-ramp', 'Dinosaur Ramp', 'G', 'ramp',
    'Use cheap mana creatures to land a big Dinosaur early. Protect it as you build up to Ghalta.', [
      [4, 'Pugnacious Hammerskull', 'Llanowar Elves', "Ixalli's Lorekeeper", 'Regal Imperiosaur',
        'Hulking Raptor', 'Goldvein Hydra', 'Bite Down', 'Blossoming Defense'],
      [3, 'Ghalta, Primal Hunger'], [2, "Garruk's Uprising"], [23, 'Forest'],
    ], [
      [3, 'Reclamation Sage', 'Scavenging Ooze', 'Thrashing Brontodon', 'Overrun'],
      [2, 'Vivien Reid'], [1, 'Surrak, the Hunt Caller'],
    ]);
  preset('white-angels', 'Angels of Dawn', 'W', 'midrange',
    'Grow your flying attackers with Giada. Gain life and build a second wave of Angels.', [
      [4, 'Resplendent Angel', 'Youthful Valkyrie', 'Giada, Font of Hope', 'Inspiring Overseer',
        'Angel of Vitality', 'Sheltered by Ghosts', 'Authority of the Consuls'],
      [3, 'Exemplar of Light'], [2, 'Archangel of Tithes', 'Lyra Dawnbringer', 'Valorous Stance'],
      [23, 'Plains'],
    ], [
      [3, 'Exorcise', 'Day of Judgment', 'Grand Abolisher', 'Angel of Finality'],
      [2, 'Banishing Light'], [1, 'Valorous Stance'],
    ]);
  const archetypes = ['aggro', 'tempo', 'midrange', 'ramp', 'combo', 'control'];
  const legal = new Set(M.STANDARD_CATALOG.legal);
  const banned = new Set(M.STANDARD_CATALOG.banned);
  const canonical = name => M.resolveDeckCardName(name) || name;
  const isBanned = name => banned.has(canonical(name));
  const isLegal = name => {
    const key = canonical(name);
    const support = M.CARD_CATALOG[key];
    return legal.has(key) && !banned.has(key) && !!M.DEFS[key] &&
      (support?.deckImportEligible === true || support?.standardImportEligible === true);
  };
  function copyLimit(name) {
    const def = M.DEFS[canonical(name)];
    if (!def) return 0;
    // Use the engine's printed exceptions (including unlimited copies and
    // basic lands). A singleton default belongs exclusively to Commander.
    const limit = M.deckCopyLimit(def);
    return limit === 1 && def.oracleDeckCopyLimitV10 === undefined ? 4 : limit;
  }

  const count = list => (list || []).reduce((sum, row) => sum + row.n, 0);
  function parse(text, name) {
    const cards = [], sideboard = [], parseErrors = [];
    let section = 'main', title = '', inAbout = false;
    // Let the existing import grammar strip printing data and foil tags.
    // Split the zones here because the Commander parser ignores "SB:" and
    // expands supplementary counts before Standard has checked their size.
    for (const [index, line] of M.deckTextLines(text).entries()) {
      if (!line) continue;
      const problem = message => parseErrors.push('Line ' + (index + 1) + ' — ' + message);
      if (/^About$/i.test(line)) { inAbout = true; continue; }
      if (inAbout && /^Name\s+/i.test(line)) { title = line.slice(5).trim(); continue; }
      if (/^(Deck|Main|Mainboard)$/i.test(line)) { inAbout = false; section = 'main'; continue; }
      if (/^(Sideboard|Outside game)$/i.test(line)) { section = 'side'; continue; }
      if (/^(Maybeboard|Considering|Tokens?)$/i.test(line)) { section = 'skip'; continue; }
      if (/^(Commander|Companion|Attractions?|Sticker sheets?|Stickers?|Draft notes)$/i.test(line)) {
        problem('Standard accepts only the main deck and sideboard.');
        section = 'skip';
        continue;
      }
      const sb = /^SB:\s*/i.test(line) || /\[Sideboard\]\s*$/i.test(line);
      if (section === 'skip' && !sb) continue;
      const parsed = M.parseDeckText(line.replace(/^SB:\s*/i, ''));
      if (parsed.commanders.length) { problem('Standard has no commander.'); continue; }
      if (!parsed.cards.length) {
        if (parsed.ignored[0]?.reason === 'non-mainboard-section') continue;
        problem(parsed.ignored[0]?.reason === 'deck-link'
          ? 'Paste an exported text decklist instead of a link.' : 'Expected a card name and positive quantity.');
        continue;
      }
      const entry = parsed.cards[0];
      (sb || section === 'side' ? sideboard : cards).push({ n: entry.n, name: entry.name });
    }
    return { format: 'standard', name: name || title || 'My Standard deck', cards, sideboard, parseErrors };
  }

  function exportText(deck) {
    const lines = list => list.map(row => row.n + ' ' + row.name).join('\n');
    return 'Deck\n' + lines(deck.cards) + (deck.sideboard?.length ? '\n\nSideboard\n' + lines(deck.sideboard) : '');
  }

  function profile(cards) {
    let spells = 0, creatures = 0, mana = 0, ramp = 0;
    const colors = new Set();
    for (const {name, n} of cards) {
      const def = M.DEFS[name];
      if (!Object.hasOwn(M.DEFS, name)) continue;
      // Deck badges describe the spells and mana base. An off-color
      // Adventure on an otherwise blue creature does not require a splash.
      if (def.types.includes('Land')) {
        for (const color of M.cardColorIdentity(def)) colors.add(color);
        continue;
      }
      for (const color of M.colorsOfCost(def.cost || '')) colors.add(color);
      if (def.types.includes('Creature')) creatures += n;
      if (def.mana || /search your library[^.]*land[^.]*onto the battlefield/i.test(def.oracle)) ramp += n;
      spells += n;
      mana += M.mv(def.cost || '', 1) * n;
    }
    const average = mana / Math.max(1, spells);
    const standardArchetype = ramp >= 7 && average >= 2.9 ? 'ramp'
      : creatures < 10 ? 'control' : average <= 2.3 ? (creatures >= 20 ? 'aggro' : 'tempo') : 'midrange';
    return { colors: [...'WUBRG'].filter(color => colors.has(color)), standardArchetype };
  }

  function validate(input) {
    const errors = Array.isArray(input?.parseErrors) ? [...input.parseErrors] : [];
    if (input?.commander || input?.commanders?.length || (input?.format && input.format !== 'standard'))
      errors.push('A Standard deck cannot contain a commander or use another format.');
    const quantities = new Map();
    function group(list) {
      const grouped = new Map();
      if (!Array.isArray(list)) { errors.push('Invalid deck section.'); return []; }
      for (const row of list) {
        const raw = typeof row?.name === 'string' && row.name.trim();
        if (!raw || !Number.isSafeInteger(row.n) || row.n <= 0) {
          errors.push('Every card needs a name and a positive whole number of copies.');
          continue;
        }
        if (/^commander$/i.test(row.section)) errors.push('Standard has no commander.');
        const name = canonical(raw);
        grouped.set(name, (grouped.get(name) || 0) + row.n);
        quantities.set(name, (quantities.get(name) || 0) + row.n);
      }
      return Array.from(grouped, ([name, n]) => ({name, n}));
    }
    const cards = group(input?.cards);
    const sideboard = group(input?.sideboard === undefined ? [] : input.sideboard);
    const mainCount = count(cards), sideCount = count(sideboard);
    if (mainCount < 60) errors.push('Standard needs at least 60 main-deck cards. Found ' + mainCount + '.');
    // Protect the local simulator from a corrupt pasted count. Gameplay
    // materializes one CardInst per copy, including unlimited basic lands.
    if (mainCount > 10000) errors.push('This simulator can load at most 10,000 cards per deck.');
    if (sideCount > 15) errors.push('A Standard sideboard can hold up to 15 cards. Found ' + sideCount + '.');
    for (const [name, copies] of quantities) {
      if (banned.has(name)) errors.push(name + ' is banned in Standard.');
      else if (!legal.has(name)) errors.push(name + ' is not legal in Standard.');
      else if (!isLegal(name)) errors.push(name + ' is missing from the local card catalog.');
      else {
        const limit = copyLimit(name);
        if (copies > limit) errors.push(name + ' allows at most ' + limit +
          ' copies across the deck and sideboard. Found ' + copies + '.');
      }
    }
    const data = profile(cards);
    const deck = {
      id: String(input?.id || ''), name: String(input?.name || '').trim() || 'My Standard deck',
      format: 'standard', cards, sideboard, colors: data.colors,
      standardArchetype: archetypes.includes(input?.standardArchetype) ? input.standardArchetype : data.standardArchetype,
      description: String(input?.description || ''), cover: input?.cover || cards[0]?.name || '',
    };
    return {ok: !errors.length, errors, deck, mainCount, sideCount};
  }

  // The number of cards in each zone can change between games. Only the
  // multiset of all registered cards must be identical after sideboarding.
  function samePool(before, after) {
    const balance = new Map();
    for (const [deck, sign] of [[before, 1], [after, -1]]) {
      for (const {name, n} of [...deck.cards, ...(deck.sideboard || [])]) {
        const key = canonical(name);
        balance.set(key, (balance.get(key) || 0) + sign * n);
      }
    }
    return [...balance.values()].every(n => n === 0);
  }

  // Sideboard against the public matchup only. Keep the mana base and key
  // engines intact. A narrow answer should displace a weak card in this
  // pairing, never an equally useful one.
  const roles = new Map();
  function role(kind, names) { for (const name of names) roles.set(name, kind); }
  role('early', ['Stab', "Elspeth's Smite", 'Torch the Tower', 'Nowhere to Run', 'Abrade',
    'Seam Rip', 'Unable to Scream', 'Lightning Strike', 'Obliterating Bolt', 'Bite Down']);
  role('sweep', ['Day of Judgment', 'Deadly Cover-Up', 'Split Up', 'Pyroclasm', 'Aetherize']);
  role('disrupt', ['Negate', 'Duress', 'Spell Pierce', 'Aven Interrupter', "Cruelclaw's Heist", 'Magebane Lizard']);
  role('big', ['Disdainful Stroke', 'Witchstalker Frenzy']);
  role('creature', ['Essence Scatter', 'Shoot the Sheriff', 'Bitter Triumph']);
  role('answer', ['Get Lost', 'Pawpatch Formation', 'Pick Your Poison', "Assassin's Trophy",
    'Banishing Light', 'Reclamation Sage', 'Exorcise', 'Thrashing Brontodon']);
  role('resilient', ['Surrak, Elusive Hunter', 'Kutzil, Malamet Exemplar', 'Enduring Innocence',
    'Raise the Past', 'Defend the Rider', 'Snakeskin Veil', 'Shore Up']);
  role('value', ['Sunspine Lynx', 'Preacher of the Schism', 'Stock Up', 'Vivien Reid',
    'Case of the Crimson Pulse', 'Phyrexian Arena', 'Elspeth, Storm Slayer', 'Liliana, Dreadhorde General']);
  role('stabilize', ['Beza, the Bounding Spring']);
  role('graveyard', ['Rest in Peace', 'Ghost Vacuum', 'Angel of Finality', 'Scavenging Ooze']);
  role('engine', ['Bloodthirsty Conqueror', 'Enduring Tenacity', 'Starscape Cleric', 'Zombify',
    'Rite of the Moth', 'Vile Entomber', 'Valgavoth, Terror Eater', 'Tolarian Terror', 'Eddymurk Crab']);
  // Columns follow the archetypes array above.
  const scores = {
    early:     [9, 8, 5, 4, 3, 1], sweep:   [9, 6, 7, 5, 3, 0],
    disrupt:   [2, 5, 4, 5, 9, 9], big:     [1, 3, 6, 9, 7, 6],
    creature:  [6, 7, 8, 8, 5, 2], answer:  [5, 6, 7, 7, 7, 4],
    resilient: [4, 6, 6, 4, 3, 8], value:   [3, 4, 8, 5, 4, 8],
    stabilize: [9, 6, 6, 3, 3, 2], graveyard:[1, 2, 2, 1, 6, 1],
    engine:    [8, 8, 8, 8, 8, 8],
  };

  function sideboard(input, opponent) {
    const checked = validate(input);
    if (!checked.ok) throw new Error(checked.errors.join(' '));
    const { deck } = checked;
    const matchup = archetypes.indexOf(opponent?.standardArchetype);
    if (matchup < 0 || !deck.sideboard.length) return deck;
    const rating = name => {
      const def = M.DEFS[name];
      if (def.types.includes('Land')) return null;
      const kind = roles.get(name);
      if (kind) return scores[kind][matchup];
      // Imported lists may not contain a single card from the presets.
      const rules = def.oracle || '';
      if (/counter target (?:noncreature )?spell|target opponent reveals their hand/i.test(rules))
        return scores.disrupt[matchup];
      if (/destroy all creatures|exile all creatures/i.test(rules)) return scores.sweep[matchup];
      if (/destroy target creature|exile target creature/i.test(rules)) return scores.creature[matchup];
      if (/draw (?:two|three|four) cards/i.test(rules)) return scores.value[matchup];
      const mv = M.mv(def.cost || '', 1);
      return matchup === 0 && mv > 3 ? 3 : matchup === 5 && mv < 2 ? 4 : 5;
    };
    const options = (rows, incoming) => rows.flatMap(({n, name}) => {
      const score = rating(name);
      if (score === null || (!incoming && (name === deck.cover || roles.get(name) === 'engine'))) return [];
      // Spread cuts across the weakest slots, retaining at least one copy
      // of unclassified cards so a custom combo keeps its pieces.
      const limit = incoming ? n : Math.min(3, n - Number(!roles.has(name)));
      return Array.from({length: limit}, (_, i) => ({name, score: score + i * (incoming ? -0.25 : 0.5)}));
    });
    const ins = options(deck.sideboard, true).sort((a,b) => b.score - a.score);
    const outs = options(deck.cards, false).sort((a,b) => a.score - b.score);
    function transfer(from, to, name) {
      const source = from.find(row => row.name === name);
      if (!--source.n) from.splice(from.indexOf(source), 1);
      const dest = to.find(row => row.name === name);
      if (dest) dest.n++;
      else to.push({name, n: 1});
    }
    for (let i = 0; i < Math.min(5, ins.length, outs.length); i++) {
      if (ins[i].score < 5 || ins[i].score <= outs[i].score) break;
      transfer(deck.sideboard, deck.cards, ins[i].name);
      transfer(deck.cards, deck.sideboard, outs[i].name);
    }
    return deck;
  }

  M.StandardDecks = { presets, parse, validate, exportText, copyLimit, isLegal, isBanned, count, samePool, sideboard };
})(MTG);
