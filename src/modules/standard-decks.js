// Standard lists stay out of MTG.DECKS. They do not load the Oracle batches
// until a player opens Standard and the caller completes the local catalog.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function (M) {
  const presets = [];
  const rows = groups => groups.flatMap(([n, ...names]) => names.map(name => ({ name, n })));
  // A local illustration for the picker can differ from the deck's key card
  // (cover), which the AI protects when sideboarding.
  function preset(key, name, colors, standardArchetype, description, opening, main, board, illustration) {
    const cards = rows(main);
    presets.push({
      id: 'standard-' + key, name, colors: [...colors], format: 'standard',
      standardArchetype, description, opening, illustration, cover: cards[0].name, cards, sideboard: rows(board),
    });
  }

  preset('red-burn', 'Mono-Red Burn', 'R', 'aggro',
    'Get an early attacker through, then save enough burn to finish the game.',
    'Look for two Mountains, a one-drop and a burn spell. Cast your cheap spells after Slickshot hits the table.', [
      [4, 'Hired Claw', 'Ghitu Lavarunner', 'Fanatical Firebrand', 'Slickshot Show-Off',
        'Razorkin Needlehead', 'Boltwave', 'Burst Lightning', 'Lightning Strike', 'Shock'],
      [2, 'Playful Shove', 'Obliterating Bolt'], [20, 'Mountain'],
    ], [
      [3, 'Abrade', 'Torch the Tower', 'Magebane Lizard', 'Case of the Crimson Pulse'],
      [2, 'Sunspine Lynx'], [1, 'Witchstalker Frenzy'],
    ]);

  preset('white-life', 'Mono-White Lifegain', 'W', 'aggro',
    'Turn each new creature into life, counters and cards with Exemplar of Light.',
    'Start with two or three Plains and a life source. Follow Hinterland Sanctifier with a Pridemate or Essence Channeler.', [
      [4, 'Exemplar of Light', 'Hinterland Sanctifier', 'Leonin Vanguard', "Healer's Hawk",
        "Ajani's Pridemate", 'Essence Channeler', 'Lifecreed Duo', 'Sheltered by Ghosts'],
      [3, 'Case of the Uneaten Feast', 'Get Lost'], [22, 'Plains'],
    ], [
      [3, "Elspeth's Smite", 'Seam Rip', 'Enduring Innocence'],
      [2, 'Rest in Peace', 'Aven Interrupter', 'Raise the Past'],
    ]);

  preset('black-demons', 'Mono-Black Demons', 'B', 'midrange',
    'Keep a Demon in play for Unholy Annex and threaten a lethal Slasher hit with Bloodletter.',
    'Aim for three lands with at least two Swamps. Clear a blocker early so Slasher can connect on the Bloodletter turn.', [
      [4, 'Bloodletter of Aclazotz', 'Unstoppable Slasher', 'Deep-Cavern Bat',
        'Preacher of the Schism', 'Unholy Annex // Ritual Chamber', 'Rot-Curse Rakshasa'],
      [3, 'Bitter Triumph', 'Nowhere to Run', 'Shoot the Sheriff'], [2, 'Stab'], [1, 'Duress'],
      [2, 'Soulstone Sanctuary'], [22, 'Swamp'],
    ], [
      [3, 'Duress', "Cruelclaw's Heist", 'Ghost Vacuum'],
      [2, 'Stab', 'Liliana, Dreadhorde General', 'Deadly Cover-Up'],
    ], 'Shoot the Sheriff');

  preset('green-stompy', 'Mono-Green Stompy', 'G', 'midrange',
    'Accelerate into large creatures and keep growing a trampling threat with counters.',
    'Keep two or three Forests and a creature you can play right away. Elves can put Sentinel into play on turn two.', [
      [4, 'Goldvein Hydra', 'Llanowar Elves', 'Pawpatch Recruit', "Innkeeper's Talent",
        'Sentinel of the Nameless City', 'Surrak, Elusive Hunter', 'Scavenging Ooze'],
      [3, 'Primal Might', 'Snakeskin Veil', 'Tyvar, the Pummeler'], [23, 'Forest'],
    ], [
      [3, 'Pick Your Poison', 'Pawpatch Formation', 'Bite Down', 'Vivien Reid'],
      [2, 'Defend the Rider'], [1, 'Snakeskin Veil'],
    ]);

  preset('blue-terror', 'Mono-Blue Terror', 'U', 'tempo',
    'Fill the graveyard with cheap spells to cast large creatures while holding up protection.',
    'Look for two Islands and Opt or Sleight of Hand. A second big creature is a good discard for Chart a Course.', [
      [4, 'Tolarian Terror', 'Eddymurk Crab', 'Opt', 'Sleight of Hand',
        'Into the Flood Maw', 'Phantom Interference', 'Stock Up'],
      [3, 'Spell Pierce', 'Shore Up'], [2, 'Three Steps Ahead', 'Chart a Course', 'Unsummon'], [20, 'Island'],
    ], [
      [3, 'Negate', 'Essence Scatter', 'Unable to Scream', 'Disdainful Stroke'],
      [2, 'Aetherize'], [1, 'Spell Pierce'],
    ]);

  preset('boros-tokens', 'Boros Tokens', 'WR', 'aggro',
    'Go wide with cheap creatures, then turn every token into damage with Warleader’s Call.',
    'Look for white mana on turn one and red by turn two. Play a one-drop, then build a crowd for Arabella.', [
      [4, "Warleader's Call", 'Warden of the Inner Sky', 'Novice Inspector', 'Resolute Reinforcements',
        'Hop to It', 'Searslicer Goblin', 'Lightning Helix'],
      [3, 'Arabella, Abandoned Doll', 'Anim Pakal, Thousandth Moon', 'Heroic Reinforcements'],
      [4, 'Inspiring Vantage', 'Sunbillow Verge', 'Sacred Foundry'], [6, 'Plains'], [5, 'Mountain'],
    ], [
      [3, 'Torch the Tower', 'Abrade', 'Enduring Innocence'],
      [2, 'Raise the Past', 'Get Lost', 'Aven Interrupter'],
    ]);

  preset('orzhov-bats', 'Orzhov Bats', 'WB', 'aggro',
    'Attack in the air to trigger Zoraline and drain life through Starscape Cleric.',
    'Prioritize untapped white mana, a one-drop and black for turn two. Lead with Deep-Cavern Bat before committing Zoraline.', [
      [4, 'Starscape Cleric', 'Deep-Cavern Bat', 'Ruin-Lurker Bat', 'Lifecreed Duo',
        'Essence Channeler', 'Hinterland Sanctifier', 'Sheltered by Ghosts'],
      [3, 'Zoraline, Cosmos Caller', 'Darkstar Augur', 'Bitter Triumph'],
      [4, 'Bleachbone Verge', 'Concealed Courtyard', 'Godless Shrine'], [4, 'Swamp'], [7, 'Plains'],
    ], [
      [4, 'Duress'], [3, "Elspeth's Smite", 'Nowhere to Run', 'Raise the Past'], [2, 'Get Lost'],
    ], 'Bitter Triumph');

  preset('selesnya-rabbits', 'Selesnya Rabbits', 'WG', 'aggro',
    'Build a warren with Hare Apparent, then attack alongside Finneas to strengthen the whole team.',
    'Keep two or three lands with white mana and a pair of Rabbits. Each Hare Apparent makes the next one better.', [
      [4, 'Burrowguard Mentor', 'Pawpatch Recruit', 'Valley Questcaller', 'Hop to It', 'Sheltered by Ghosts'],
      [3, 'Finneas, Ace Archer', 'Harvestrite Host'], [11, 'Hare Apparent'],
      [4, 'Hushwood Verge', 'Temple Garden'], [2, 'Lush Portico'], [8, 'Plains'], [5, 'Forest'],
    ], [
      [3, 'Kutzil, Malamet Exemplar', 'Get Lost', "Elspeth's Smite", 'Pawpatch Formation', 'Raise the Past'],
    ]);

  preset('azorius-auras', 'Azorius Auras', 'WU', 'tempo',
    'Stack Auras on an evasive attacker and protect it with an instant-speed enchantment.',
    'Keep a cheap creature, two lands and an Aura. Leave a white mana open for Shardmage’s Rescue when you can.', [
      [4, 'Optimistic Scavenger', 'Silent Hallcreeper', "Healer's Hawk", 'Gremlin Tamer',
        'Ethereal Armor', 'Sheltered by Ghosts', "Shardmage's Rescue", 'Fae Flight'],
      [3, 'Entity Tracker', 'Unable to Scream'],
      [4, 'Floodfarm Verge', 'Hallowed Fountain'], [7, 'Plains', 'Island'],
    ], [
      [3, 'Negate', 'Get Lost', "Elspeth's Smite", 'Spell Pierce', 'Seam Rip'],
    ]);

  preset('golgari-value', 'Golgari Midrange', 'BG', 'midrange',
    'Trade removal for the best threat and grind out cards with recurring Dreadknights.',
    'Look for both colors, early removal and a creature. An opening Elf lets you play Preacher or Sentinel on turn two.', [
      [4, 'Mosswood Dreadknight // Dread Whispers', 'Llanowar Elves', 'Deep-Cavern Bat',
        'Preacher of the Schism', 'Sentinel of the Nameless City'],
      [2, 'Bristlebud Farmer', 'Nowhere to Run'],
      [3, "Assassin's Trophy", 'Maelstrom Pulse', 'Scavenging Ooze', 'Bitter Triumph'],
      [4, 'Wastewood Verge', 'Blooming Marsh', 'Overgrown Tomb'], [1, 'Restless Cottage'],
      [6, 'Swamp'], [5, 'Forest'],
    ], [
      [4, 'Duress'], [3, 'Stab', 'Pawpatch Formation'], [2, 'Vivien Reid', 'Ghost Vacuum'], [1, 'Nowhere to Run'],
    ], "Assassin's Trophy");

  preset('gruul-landfall', 'Gruul Landfall', 'RG', 'aggro',
    'Save a fetch land for a second landfall trigger and push a huge Hydra past blockers.',
    'Look for an untapped green source, an Elf or Chocobo and a fetch land. Play the fetch land after your landfall threat.', [
      [4, 'Mossborn Hydra', 'Llanowar Elves', "Sazh's Chocobo", 'Traveling Chocobo', 'Snakeskin Veil',
        'Burst Lightning'], [3, 'Bristly Bill, Spine Sower', 'Tannuk, Memorial Ensign', 'Tifa Lockhart'],
      [2, 'Lightning Strike'], [4, 'Stomping Ground', 'Fabled Passage', 'Evolving Wilds'],
      [9, 'Forest'], [4, 'Mountain'],
    ], [
      [3, 'Abrade', 'Torch the Tower', 'Pawpatch Formation', 'Surrak, Elusive Hunter'],
      [2, 'Lightning Strike'], [1, 'Vivien Reid'],
    ], 'Fabled Passage');

  preset('izzet-prowess', 'Izzet Prowess', 'UR', 'tempo',
    'Chain cantrips and removal before attacking to pump Slickshot and the whole team.',
    'Keep a cheap attacker and both colors. Save a cantrip for combat turns so it also boosts your attackers.', [
      [4, 'Slickshot Show-Off', 'Stormcatch Mentor', 'Elusive Otter', 'Opt', 'Sleight of Hand',
        'Burst Lightning', 'Lightning Strike', 'Ancestral Anger'],
      [3, 'Balmor, Battlemage Captain', 'Spell Pierce'], [2, 'Slick Sequence'],
      [4, 'Spirebluff Canal', 'Steam Vents'], [2, 'Riverpyre Verge'], [6, 'Island'], [4, 'Mountain'],
    ], [
      [3, 'Abrade', 'Negate', 'Torch the Tower', 'Stock Up', 'Disdainful Stroke'],
    ]);

  preset('rakdos-sacrifice', 'Rakdos Sacrifice', 'BR', 'midrange',
    'Spend expendable creatures on extra cards while Bloodwitch turns each death into damage.',
    'Pair a one-drop with Disturbing Mirth or Corrupted Conviction. A hand full of sacrifice spells needs something to feed them.', [
      [4, 'Vengeful Bloodwitch', 'Fear of Lost Teeth', 'Nezumi Linkbreaker',
        'Clockwork Percussionist', 'Disturbing Mirth', 'Corrupted Conviction', 'Final Vengeance'],
      [3, 'Sawblade Skinripper', 'Alesha, Who Laughs at Fate', 'Molten Collapse'],
      [4, 'Blazemire Verge', 'Blood Crypt'], [2, 'Raucous Theater'], [7, 'Swamp'], [6, 'Mountain'],
    ], [
      [4, 'Duress'], [3, 'Abrade', 'Torch the Tower', 'Preacher of the Schism'], [2, 'Ghost Vacuum'],
    ]);

  preset('dimir-flash', 'Dimir Flash', 'UB', 'tempo',
    'Connect with evasive creatures and cast Enduring Curiosity just before damage for extra cards.',
    'Look for blue on turn one, a flyer and a two-mana answer. Keep your attacker alive so Kaito can sneak in.', [
      [4, 'Enduring Curiosity', 'Spyglass Siren', 'Spectral Sailor', 'Deep-Cavern Bat',
        'Floodpits Drowner', 'Azure Beastbinder', 'Nowhere to Run'],
      [3, 'Kaito, Bane of Nightmares', 'Phantom Interference', 'Shoot the Sheriff'],
      [4, 'Gloomlake Verge', 'Watery Grave'], [2, 'Undercity Sewers'], [7, 'Island'], [6, 'Swamp'],
    ], [
      [4, 'Duress'], [3, 'Stab', 'Negate', 'Disdainful Stroke'], [2, 'Bitter Triumph'],
    ]);

  preset('simic-frogs', 'Simic Frogs', 'UG', 'midrange',
    'Return cheap Frogs to hand and replay them to draw cards and grow Valley Mightcaller.',
    'Start with green mana and a cheap Frog. Pair Mistbreath Elder with Sunshower Druid or Pond Prophet to reuse their abilities.', [
      [4, 'Valley Mightcaller', 'Sunshower Druid', 'Pond Prophet', 'Dour Port-Mage',
        'Three Tree Scribe', 'Dreamdew Entrancer'],
      [2, 'Mistbreath Elder', 'Splash Portal'],
      [3, 'Clement, the Worrywort', 'Long River Lurker', 'Repulsive Mutation'],
      [4, 'Botanical Sanctum', 'Willowrush Verge', 'Breeding Pool'], [7, 'Forest'], [4, 'Island'],
    ], [
      [3, 'Negate', 'Unable to Scream', 'Pawpatch Formation', 'Snakeskin Veil', 'Essence Scatter'],
    ]);

  preset('azorius-control', 'Azorius Control', 'WU', 'control',
    'Trade answers until Day of Judgment clears the board, then win with flyers and Restless Anchorage.',
    'Aim for three lands, both colors and an early answer. Plan for a second white source by turn four for Day of Judgment.', [
      [3, 'Overlord of the Mistmoors', 'Three Steps Ahead', 'Elspeth, Storm Slayer', 'Deduce'],
      [4, 'No More Lies', 'Get Lost', 'Stock Up', 'Day of Judgment', "Elspeth's Smite"],
      [2, 'Split Up'], [4, 'Floodfarm Verge', 'Hallowed Fountain', 'Meticulous Archive'],
      [2, 'Restless Anchorage'], [6, 'Plains', 'Island'],
    ], [
      [3, 'Negate', 'Disdainful Stroke', 'Beza, the Bounding Spring', 'Seam Rip'],
      [2, 'Rest in Peace'], [1, 'Three Steps Ahead'],
    ], 'Restless Anchorage');

  preset('jeskai-control', 'Jeskai Control', 'WUR', 'control',
    'Buy time with Lightning Helix, sweep small creatures and close with a Dragon.',
    'Check that your first two lands can cast Helix or No More Lies. Use a tapped land on turn one to set up all three colors.', [
      [4, 'Bonehoard Dracosaur', 'Lightning Helix', 'Stock Up', 'Get Lost', 'No More Lies', 'Deduce'],
      [3, 'Day of Judgment', 'Pyroclasm'], [2, 'Lightning Strike', 'Three Steps Ahead'],
      [4, 'Floodfarm Verge', 'Hallowed Fountain', 'Steam Vents', 'Sacred Foundry'],
      [2, 'Meticulous Archive', 'Elegant Parlor', 'Thundering Falls', 'Island'], [1, 'Plains', 'Mountain'],
    ], [
      [3, 'Negate', 'Disdainful Stroke', 'Abrade', "Elspeth's Smite", 'Elspeth, Storm Slayer'],
    ]);

  preset('orzhov-drain', 'Orzhov Drain', 'WB', 'combo',
    'Pair Bloodthirsty Conqueror with Starscape Cleric or Enduring Tenacity to start a lethal drain loop.',
    'Keep three lands and a cheap life source or removal. Establish a drain effect before you spend five mana on the Conqueror.', [
      [4, 'Bloodthirsty Conqueror', 'Enduring Tenacity', 'Starscape Cleric', 'Deep-Cavern Bat',
        'Hinterland Sanctifier', 'Lifecreed Duo', 'Bitter Triumph'],
      [3, 'Marauding Blight-Priest', 'Get Lost'], [1, 'Phyrexian Arena'],
      [4, 'Bleachbone Verge', 'Concealed Courtyard', 'Godless Shrine'], [7, 'Swamp'], [6, 'Plains'],
    ], [
      [4, 'Duress'], [3, 'Stab', 'Nowhere to Run', 'Aven Interrupter'], [2, 'Deadly Cover-Up'],
    ], 'Phyrexian Arena');

  preset('gruul-dragons', 'Gruul Dragons', 'RG', 'ramp',
    'Accelerate into Terror of the Peaks so each new Dragon deals damage as it arrives.',
    'Keep three lands, an Elf or Servant and a Dragon. Make sure you can get two red mana for your five-drops.', [
      [4, 'Terror of the Peaks', 'Llanowar Elves', "Dragonlord's Servant", 'Heaped Harvest',
        'Bonehoard Dracosaur', 'Burst Lightning', 'Lightning Strike'],
      [3, "Dragonhawk, Fate's Tempest", 'Ruby, Daring Tracker'], [1, 'Drakuseth, Maw of Flames'],
      [4, 'Thornspire Verge', 'Stomping Ground'], [2, 'Commercial District'], [9, 'Forest'], [6, 'Mountain'],
    ], [
      [3, 'Abrade', 'Torch the Tower', 'Pawpatch Formation', 'Surrak, Elusive Hunter', 'Vivien Reid'],
    ], "Dragonhawk, Fate's Tempest");

  preset('orzhov-reanimator', 'Orzhov Reanimator', 'WB', 'combo',
    'Discard or mill a huge threat and bring it back cheaply with Rite of the Moth.',
    'Keep three lands and a way to fill the graveyard. Bitter Triumph can discard Valgavoth to set up a turn-four Zombify.', [
      [4, 'Overlord of the Balemurk', 'Overlord of the Mistmoors', 'Bitter Triumph',
        'Rite of the Moth', 'Zombify', 'Festerleech'],
      [3, 'Valgavoth, Terror Eater', 'Vile Entomber', 'Get Lost'], [2, 'Day of Judgment'],
      [4, 'Bleachbone Verge', 'Godless Shrine', 'Shadowy Backstreet'],
      [2, 'Concealed Courtyard'], [7, 'Swamp'], [4, 'Plains'],
    ], [
      [4, 'Duress'], [3, 'Stab', "Elspeth's Smite", 'Preacher of the Schism'], [2, 'Day of Judgment'],
    ]);

  // These two lists, including both sideboards, use printings that are
  // already in the app's local collection. They also work offline.
  preset('dinosaur-ramp', 'Dinosaur Ramp', 'G', 'ramp',
    'Use cheap mana creatures to land a big Dinosaur early. Protect it as you build up to Ghalta.',
    'Two Forests, an Elf or Lorekeeper and a three-mana Dinosaur make a strong start. Ghalta needs creatures in play to cost less.', [
      [4, 'Pugnacious Hammerskull', 'Llanowar Elves', "Ixalli's Lorekeeper", 'Regal Imperiosaur',
        'Hulking Raptor', 'Goldvein Hydra', 'Bite Down', 'Blossoming Defense'],
      [3, 'Ghalta, Primal Hunger'], [2, "Garruk's Uprising"], [23, 'Forest'],
    ], [
      [3, 'Primal Might', 'Scavenging Ooze', 'Thrashing Brontodon', 'Overrun'],
      [2, 'Vivien Reid'], [1, 'Surrak, the Hunt Caller'],
    ]);
  preset('white-angels', 'Angels of Dawn', 'W', 'midrange',
    'Grow your flying attackers with Giada. Gain life and build a second wave of Angels.',
    'Look for two or three Plains and Giada or Youthful Valkyrie. Play Giada first to give your next Angel a counter.', [
      [4, 'Resplendent Angel', 'Youthful Valkyrie', 'Giada, Font of Hope', 'Inspiring Overseer',
        'Angel of Vitality', 'Sheltered by Ghosts'],
      [3, 'Exemplar of Light'], [2, 'Authority of the Consuls', 'Dazzling Angel',
        'Archangel of Tithes', 'Lyra Dawnbringer', 'Valorous Stance'],
      [23, 'Plains'],
    ], [
      [3, 'Exorcise', 'Bovine Intervention', 'Grand Abolisher', 'Angel of Finality'],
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

  // Presets only trade known flexible slots. A card without a role stays in
  // the main deck, so a new list cannot accidentally lose its mana or engine.
  const roles = new Map();
  function role(kind, names) { for (const name of names) roles.set(name, kind); }
  role('early', ['Stab', "Elspeth's Smite", 'Torch the Tower', 'Nowhere to Run', 'Abrade',
    'Seam Rip', 'Obliterating Bolt', 'Playful Shove', 'Pyroclasm']);
  role('burn', ['Lightning Strike', 'Lightning Helix', 'Burst Lightning', 'Shock', 'Slick Sequence']);
  role('tempo', ['Unsummon', 'Into the Flood Maw', 'Unable to Scream', 'Sheltered by Ghosts']);
  role('sweep', ['Day of Judgment', 'Deadly Cover-Up', 'Split Up', 'Aetherize']);
  role('disrupt', ['Negate', 'Duress', 'Spell Pierce', 'Aven Interrupter', "Cruelclaw's Heist", 'Magebane Lizard']);
  role('counter', ['No More Lies', 'Three Steps Ahead', 'Phantom Interference', 'Repulsive Mutation']);
  role('big', ['Disdainful Stroke']);
  role('creature', ['Bite Down', 'Primal Might', 'Essence Scatter', 'Shoot the Sheriff',
    'Final Vengeance', 'Witchstalker Frenzy']);
  role('answer', ['Get Lost', "Assassin's Trophy", 'Banishing Light', 'Exorcise', 'Maelstrom Pulse',
    'Valorous Stance', 'Bitter Triumph', 'Molten Collapse', 'Bovine Intervention']);
  role('narrow', ['Pawpatch Formation', 'Pick Your Poison', 'Reclamation Sage', 'Thrashing Brontodon']);
  role('resilient', ['Surrak, Elusive Hunter', 'Kutzil, Malamet Exemplar', 'Grand Abolisher',
    'Defend the Rider', 'Snakeskin Veil', 'Shore Up', 'Blossoming Defense']);
  role('value', ['Sunspine Lynx', 'Stock Up', 'Vivien Reid', 'Enduring Innocence', 'Raise the Past',
    'Darkstar Augur', 'Harvestrite Host', 'Entity Tracker', 'Kaito, Bane of Nightmares', "Garruk's Uprising",
    'Case of the Crimson Pulse', 'Phyrexian Arena', 'Elspeth, Storm Slayer', 'Liliana, Dreadhorde General']);
  role('pressure', ['Heroic Reinforcements', 'Hop to It', 'Long River Lurker', 'Ghitu Lavarunner',
    'Overrun', 'Surrak, the Hunt Caller', 'Dreamdew Entrancer', 'Drakuseth, Maw of Flames']);
  role('stabilize', ['Beza, the Bounding Spring', 'Authority of the Consuls', 'Archangel of Tithes']);
  role('attrition', ['Scavenging Ooze', 'Preacher of the Schism']);
  role('graveyard', ['Rest in Peace', 'Ghost Vacuum', 'Angel of Finality']);
  role('engine', ['Bloodthirsty Conqueror', 'Enduring Tenacity', 'Starscape Cleric', 'Zombify',
    'Rite of the Moth', 'Vile Entomber', 'Valgavoth, Terror Eater', 'Tolarian Terror', 'Eddymurk Crab']);
  // Columns follow the archetypes array above.
  const scores = {
    early:     [9, 8, 5, 4, 3, 1], sweep:   [9, 6, 7, 5, 3, 0],
    burn:      [8, 7, 6, 4, 5, 5], tempo:   [8, 8, 6, 7, 5, 2],
    disrupt:   [2, 5, 4, 5, 9, 9], big:     [1, 3, 6, 9, 7, 7],
    counter:   [4, 6, 6, 7, 8, 8], narrow:  [3, 5, 5, 4, 4, 2],
    creature:  [7, 7, 8, 8, 5, 1], answer:  [5, 6, 7, 8, 7, 4],
    resilient: [4, 6, 6, 4, 4, 9], value:   [4, 5, 8, 5, 4, 8],
    stabilize: [9, 7, 6, 4, 3, 2], graveyard:[1, 2, 2, 1, 7, 1],
    pressure:  [5, 5, 6, 7, 7, 6], attrition:[8, 6, 7, 4, 4, 5],
    engine:    [8, 8, 8, 8, 8, 8],
  };

  function sideboard(input, opponent) {
    const checked = validate(input);
    if (!checked.ok) throw new Error(checked.errors.join(' '));
    const { deck } = checked;
    const strategy = opponent?.standardArchetype;
    const matchup = archetypes.indexOf(strategy);
    if (matchup < 0 || !deck.sideboard.length) return deck;
    const precon = presets.some(p => p.id === deck.id);
    const colors = opponent.colors || [];
    const creatureHeavy = count(deck.cards.filter(c => M.DEFS[c.name].types.includes('Creature'))) >= 20;
    const rating = name => {
      const def = M.DEFS[name];
      if (def.types.includes('Land')) return null;
      // Reanimator also uses the discard cost to set up Rite of the Moth.
      if (deck.id === 'standard-orzhov-reanimator' && name === 'Bitter Triumph') return null;
      const kind = roles.get(name);
      // Use only the same public colors and strategy shown in the lobby.
      // Creature decks only want a symmetric reset against much bigger boards.
      if (kind === 'sweep' && creatureHeavy && name !== 'Aetherize') return strategy === 'ramp' ? 7 : 3;
      if (kind === 'narrow' && colors.includes('W') && strategy !== 'control' && strategy !== 'ramp') return 7;
      if (kind === 'graveyard' && strategy === 'combo' && colors.length) return colors.includes('B') ? 9 : 2;
      if (name === 'Scavenging Ooze' && strategy === 'combo' && colors.includes('B')) return 8;
      if (name === 'Sheltered by Ghosts' && strategy === 'aggro') return 9;
      if (name === 'Sunspine Lynx' && (colors.length >= 3 || colors.includes('W'))) return 9;
      if (kind) return scores[kind][matchup];
      if (precon) return null;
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
      const limit = incoming ? n : Math.min(score <= 2 ? 4 : 2, n - Number(!roles.has(name)));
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
    // Control mirrors can replace a full suite of sweepers and cheap removal.
    const maxSwaps = precon && strategy === 'control' && deck.standardArchetype === 'control' ? 8 : 5;
    for (let i = 0; i < Math.min(maxSwaps, ins.length, outs.length); i++) {
      if (ins[i].score < (precon ? 6 : 5) || ins[i].score <= outs[i].score) break;
      transfer(deck.sideboard, deck.cards, ins[i].name);
      transfer(deck.cards, deck.sideboard, outs[i].name);
    }
    return deck;
  }

  M.StandardDecks = { presets, parse, validate, exportText, copyLimit, isLegal, isBanned, count, samePool, sideboard };
})(MTG);
