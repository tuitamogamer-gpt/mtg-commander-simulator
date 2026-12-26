// The editor, suggestions and Solo draft all consume the same local card pool.
// Drafts are plain data. Nothing is registered in DECKS or written to storage here.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function (U) {
  const basics = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest', C: 'Wastes' };
  const chosen = new Set(['The Prismatic Piper', 'Faceless One']);
  const strategies = ['Balanced', 'Creatures', 'Tokens', 'Counters', 'Graveyard', 'Artifacts', 'Spells'];
  const roles = ['Land', 'Ramp', 'Draw', 'Removal', 'Wipe', 'Protection', ...strategies.slice(2), 'Creatures'];
  const goals = {Ramp: 10, Draw: 9, Removal: 8, Wipe: 2, Protection: 3};
  const ceilings = {Ramp: 13, Draw: 14, Removal: 12, Wipe: 3, Protection: 6};
  const text = value => U.deckSearchText(value);
  const count = rows => rows.reduce((sum, row) => sum + row.n, 0);
  // A few older precons refer to one face of a split card. The importer
  // resolves that face to its combined identity, including both colors.
  const canonical = name => U.resolveDeckCardName(name) || name;
  const identities = (commanders, auxiliary) => Object.keys(basics).filter(color => commanders.some(name =>
    (chosen.has(name) ? auxiliary?.colors?.[name] : card(name)?.colors)?.includes(color)));

  // Reuse the bot's analysis and separate lands from ramp and counter placement
  // from counterspells. A card can have multiple jobs, e.g. Mind Stone.
  function classify(def, semantics) {
    const types = def.types, rules = (def.oracle || '').replace(/\([^()]*\)/g, '');
    if (types.includes('Land')) return ['Land'];
    const has = role => semantics.roles.includes(role);
    const tags = [];
    // A Treasure on a death trigger isn't a reliable ramp slot. A cycling
    // reminder isn't a draw spell, and exiling a graveyard card doesn't
    // remove a threat on the battlefield.
    const lands = /\b(?:search your library|put)\b[^.]*land cards?[^.]*onto the battlefield|play (?:an|one|two) additional lands?/i;
    const burst = /\badd (?:\{[WUBRGC]\}){2,}|\badd \{[WUBRGC]\} for each/i;
    if (def.mana || lands.test(rules) || burst.test(rules.replace(/"[^"]*"/g,''))) tags.push('Ramp');
    if (/\bdraw (?:a|an|one|two|three|four|five|six|seven|x|that many|cards)\b|draws? an additional/i.test(rules)) tags.push('Draw');
    const answer = /\b(?:destroy|exile|return) target (?![^.]*?(?:from [^.]*graveyard|you (?:own|control)|card\b|then return))[^.]*\b(?:creature|permanent|planeswalker|artifact|enchantment|land|battle)\b/i;
    const damage = /\bdeals? (?!1 damage)[^.]*?damage to (?:any target|target (?:\w+ )*?(?:creature|planeswalker))\b/i;
    const weaken = /target (?:\w+ )*creature gets? [−+\-]\w+\/[−-]\w+|enchanted creature can['’]t attack/i;
    if (has('counterspell') || answer.test(rules) || damage.test(rules) || weaken.test(rules)) tags.push('Removal');
    const clear = /\b(?:destroy|exile|return) all (?![^.]*?(?:graveyard|cards? from))[^.]*\b(?:creatures|permanents|artifacts|enchantments|planeswalkers)\b/i;
    const sweep = /(?:all creatures get|each creature gets) -|deals? (?!1 damage)[^.]*damage to each creature\b(?! blocking)/i;
    if (clear.test(rules) || sweep.test(rules)) tags.push('Wipe');
    if (/\b(?:gains?|has|have) [^.]*\b(?:indestructible|hexproof|protection from|shroud|ward)\b|\b(?:regenerate target|target [^.]*phases out)\b/i.test(rules)) tags.push('Protection');
    if (has('token-maker') || /tokens? you control|tokens? would be created/i.test(rules)) tags.push('Tokens');
    if (/\bcounters? (?:on|from|of|among)|[+-]\d+\/[+-]\d+ counters?|proliferate|adapt \d|evolve\b/i.test(rules)) tags.push('Counters');
    if (has('recursion') || has('reanimation') || has('graveyard-enabler') || has('death-payoff')) tags.push('Graveyard');
    if (types.includes('Artifact') || /artifacts? you control|artifact spells?/i.test(rules)) tags.push('Artifacts');
    if (types.includes('Instant') || types.includes('Sorcery') || semantics.synergyTags.includes('spellslinger')) tags.push('Spells');
    if (types.includes('Creature')) tags.push('Creatures');
    return tags;
  }

  let catalog, rows, byName;
  function index() {
    if (catalog && catalog === U.CARD_CATALOG) return rows;
    if (!U.oracleCatalogComplete()) throw new Error('Load the full card collection before opening the deck editor.');
    // Frequency in built-in lists is a modest tie-breaker. User decks never
    // influence the ranking of another draft made with the same seed.
    const frequency = new Map(), leads = new Set();
    for (const deck of Object.values(U.DECKS)) {
      if (deck.custom) continue;
      leads.add(deck.commander);
      for (const row of deck.cards) {
        const name = canonical(row.name);
        frequency.set(name, (frequency.get(name) || 0) + 1);
      }
    }
    const cards = [];
    for (const [name, meta] of Object.entries(U.CARD_CATALOG)) {
      const def = U.DEFS[name];
      if (!meta.deckImportEligible || !['certified', 'certified-legacy'].includes(meta.engineStatus)
        || !def || def.attractionLightsV87 || def.stickerSheetV87 || canonical(name) !== name) continue;
      const semantics = U.inferCardSemantics(def);
      cards.push({
        name, def, types: def.types, colors: meta.colorIdentity, mv: U.mv(def.cost || ''),
        basic: def.super?.includes('Basic') || Object.values(basics).includes(name),
        legal: !meta.commanderLegality || meta.commanderLegality === 'legal',
        commander: U.canBeCommander(def), lead: leads.has(name),
        roles: classify(def, semantics), semantics,
        popularity: Math.log2(1 + (frequency.get(name) || 0)),
        key: text(name), kind: text(meta.typeLine),
      });
    }
    catalog = U.CARD_CATALOG;
    rows = cards;
    byName = new Map(rows.map(row => [row.name, row]));
    return rows;
  }
  function card(name) {
    index();
    return byName.get(name) || (Object.hasOwn(U.DEFS, name) ? byName.get(canonical(name)) : undefined);
  }

  function candidates({query, commanders = [], commander, auxiliaryV87, role, type, exclude = [], pool} = {}) {
    const colors = identities(commanders, auxiliaryV87);
    const skip = new Set([...exclude, ...commanders]);
    const words = text(query).split(' ').filter(Boolean);
    const source = pool ? [...new Set(pool.map(card).filter(Boolean))] : index();
    return source.filter(row => {
      if (!row.legal || skip.has(row.name) || row.name === 'Cryptic Spires') return false;
      if (role && !row.roles.includes(role) || type && !row.types.includes(type)) return false;
      if (!words.every(word => row.key.includes(word) || row.kind.includes(word))) return false;
      if (commander) {
        if (!row.commander || chosen.has(row.name)) return false;
        if (!commanders.length) return !U.cmdTag(row.def).isBackground;
        return commanders.length === 1 && U.canPartner(card(commanders[0])?.def, row.def);
      }
      return !commanders.length || row.colors.every(color => colors.includes(color));
    });
  }

  function search(options = {}) {
    const query = text(options.query);
    const weight = row => (row.key === query ? 100 : row.key.startsWith(query) ? 40 : row.key.includes(query) ? 20 : 0)
      + (options.commander && row.lead ? 10 : 0) + row.popularity;
    return candidates(options).sort((a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name))
      .slice(0, options.limit ?? 60);
  }

  function copy(deck, commanders = deck.commanders?.length ? deck.commanders : U.defaultCommanders(deck)) {
    const names = U.canonicalCommanderNames(deck, commanders).map(canonical);
    const counts = new Map();
    for (const row of deck.cards) {
      const name = canonical(row.name);
      counts.set(name, (counts.get(name) || 0) + row.n);
    }
    return {
      name: deck.name, commanders: names.slice(),
      cards: [...counts].map(([name, n]) => ({name, n, section: names.includes(name) ? 'Commander' : 'Main'})),
      ...(deck.auxiliaryV87 ? { auxiliaryV87: U.copyAuxiliaryDeckV87(deck.auxiliaryV87) } : {}),
      ...(deck.reasons ? { reasons: {...deck.reasons} } : {}),
    };
  }

  function validate(deck) {
    const result = U.validateImportedDeck({
      cards: deck.cards, commanders: deck.commanders, auxiliaryV87: deck.auxiliaryV87, ignored: [],
    }, {name: deck.name});
    // The text importer checks quantities during parsing. Editor rows have
    // not passed through the parser, so they must satisfy the same condition.
    if (deck.cards.some(row => !Number.isSafeInteger(row.n) || row.n < 1)) {
      result.errors.push({code: 'invalid-card-line', message: 'Use positive whole numbers for card quantities.'});
      result.ok = false;
      result.deck = null;
    }
    return result;
  }

  function stats(deck) {
    const totals = Object.fromEntries(roles.map(role => [role, 0]));
    for (const row of deck.cards) for (const role of card(row.name)?.roles || []) totals[role] += row.n;
    return {
      total: count(deck.cards), roles: totals, colors: identities(deck.commanders, deck.auxiliaryV87),
      curve: U.deckManaCurve(deck), report: U.deckTableReport(deck),
    };
  }

  // A leader can reward a type it doesn't have itself (Kaalia, for example).
  // Remove names and reminder text before looking for printed type references.
  const plural = {Elf:'Elves', Wolf:'Wolves', Dwarf:'Dwarves', Ally:'Allies', Mouse:'Mice'};
  function supportedTypes(leaders) {
    const rules = leaders.map(({def}) => (def.oracle || '').replaceAll(def.name, '')
      .replace(/\([^()]*\)/g, '')).join(' ');
    const words = new Set(rules.match(/[\p{L}]+(?:-[\p{L}]+)*/gu) || []);
    return (U.RULES_CREATURE_TYPES || []).filter(t =>
      words.has(t) || words.has(plural[t] || t + 's'));
  }

  function preservesCompanion(deck, cards) {
    const name = deck.auxiliaryV87?.companion;
    if (!name) return true;
    const validator = U.OracleV87.companionValidators.get(name);
    return !cards.some(c => c.name === name) && validator?.({...deck, cards}, U.DEFS);
  }

  function rank(deck, options) {
    const {commanders, auxiliaryV87} = deck;
    const {strategy = 'Balanced', seed = 0, bracket = 3, out} = options;
    const random = U.mulberry32(seed);
    const leaders = commanders.map(card).filter(Boolean);
    const colors = identities(commanders, auxiliaryV87);
    const home = new Set();
    for (const precon of Object.values(U.DECKS)) {
      if (!precon.custom && commanders.some(name => precon.commander === name || precon.partner === name)) {
        for (const row of precon.cards) home.add(canonical(row.name));
      }
    }
    const tribes = supportedTypes(leaders);
    const themes = strategies.slice(2).filter(role => leaders.some(leader => {
      if (role === 'Spells') return leader.semantics.synergyTags.includes('spellslinger');
      if (role === 'Graveyard') return /graveyard|mill|surveil/i.test(leader.def.oracle);
      return leader.roles.includes(role);
    }));
    const replaced = out && card(out);
    const needs = {...goals};
    const exclude = new Set([auxiliaryV87?.companion]);
    for (const {name, n} of deck.cards) {
      const current = card(name);
      if (name === out || !current?.basic) exclude.add(name);
      for (const role of current?.roles || []) if (role in goals) needs[role] -= n - Number(name === out);
    }
    for (const notes of Object.values(auxiliaryV87?.draft || {})) {
      for (const field of ['removed', 'exiled', 'exiledCards']) {
        for (const name of notes?.[field] || []) exclude.add(name);
      }
    }
    const choices = candidates({ ...options, commanders, auxiliaryV87, exclude });
    const ranked = [];
    for (const row of choices) {
      const {name, def, roles, mv} = row;
      const land = roles.includes('Land');
      if (!colors.length && /any color in your commander['’]s color identity/i.test(def.oracle)) continue;
      if (!options.pool && !auxiliaryV87?.stickers?.length && /\bstickers?\b/i.test(def.oracle)) continue;
      if (!options.pool && !auxiliaryV87?.attractions?.length && /\bopen (?:an|two) Attractions?\b/i.test(def.oracle)) continue;
      const tribe = tribes.find(type => def.subtypes.includes(type));
      const shared = themes.find(role => roles.includes(role));
      const preferred = roles.includes(strategy);
      const fits = replaced?.roles.find(role => roles.includes(role));
      const fills = roles.find(role => needs[role] > 0);
      let score = random() * 1.8 + Math.min(5, row.popularity);
      if (tribe) score += 6;
      if (home.has(name)) score += 3;
      if (preferred) score += 6;
      if (shared) score += 2.5;
      if (replaced && fills) score += Math.min(2, 3 * needs[fills] / goals[fills]);
      if (U.GAME_CHANGERS.has(name)) score += (bracket - 2) * 3;
      if (land) {
        score += Math.min(3, row.colors.length) * 2;
        if (colors.length > 1 && /any color|any combination of colors/i.test(def.oracle)) score += 5;
      } else {
        score += (mv <= 3 ? 2 : mv <= 5 ? 1 : 0);
        if (row.semantics.roles.includes('engine')) score += 1;
        if (roles.includes('Creatures') && !row.semantics.roles.includes('finisher')) score += .5;
      }
      if (replaced) {
        if (fits) score += fits in goals || land ? 11 : 5;
        if (replaced.mv === mv) score += 1.5;
        if (replaced.roles.includes('Land') !== land) score -= 15;
        score -= Math.min(4, Math.abs(mv - replaced.mv));
      }
      const reason = tribe ? 'Your commander mentions the ' + tribe + ' type.'
        : fits && fits in goals ? 'Keeps ' + fits.toLowerCase() + ' in the same slot.'
          : fills ? jobs[fills]
          : preferred ? 'Supports your ' + strategy.toLowerCase() + ' plan.'
            : shared ? 'Supports ' + shared.toLowerCase() + ' alongside your commander.'
              : home.has(name) ? 'Played with your commander in a built-in deck.'
                : land ? 'Adds a land within your color identity.'
                  : 'Fills a slot at mana value ' + mv + '.';
      ranked.push({row, score, reason});
    }
    return ranked.sort((a, b) => b.score - a.score);
  }

  const problems = (cards, bracket) => Number(bracket) === 5 ? [] : U.bracketProblems(U.deckTableReport({cards}), Number(bracket));
  function suggest(deck, options = {}) {
    const {out, bracket = 3, limit = 8} = options;
    if (!deck.commanders.length || deck.commanders.includes(out) || limit <= 0) return [];
    if (out && !deck.cards.some(row => row.name === out)) return [];
    const remaining = deck.cards.map(row => row.name === out ? {...row, n:row.n-1} : row).filter(row => row.n);
    if (out && (deck.auxiliaryV87?.draft?.[out] || deck.auxiliaryV87?.colors?.[out])) return [];
    if (problems(remaining, bracket).length) return [];
    const previous = out && card(out);
    const result = [];
    for (const {row, reason} of rank(deck, options)) {
      const proposed = [...remaining, {name: row.name, n:1, section:'Main'}];
      if (problems(proposed, bracket).length || !preservesCompanion(deck, proposed)) continue;
      const changes = [];
      if (previous) {
        changes.push('Mana value ' + previous.mv + ' → ' + row.mv);
        for (const role of previous.roles) if (!row.roles.includes(role)) changes.push('−' + role);
        for (const role of row.roles) if (!previous.roles.includes(role)) changes.push('+' + role);
      }
      result.push({...row, reason: [reason, ...changes].join(' · ')});
      if (result.length >= limit) break;
    }
    return result;
  }

  // Count physical cards, including repeated spells and pinned basics.
  // A hybrid symbol contributes a fraction to each of its colors. Give every
  // commander color some weight even if it occurs only on activated abilities.
  function manaNeeds(deck, colors) {
    const symbols = {W:0, U:0, B:0, R:0, G:0, C:0};
    const sources = {...symbols};
    for (const {name, n} of deck.cards) {
      const row = card(name);
      if (row.types.includes('Land')) {
        const produces = deck.auxiliaryV87?.colors?.[name] || row.colors;
        for (const color of produces) sources[color] += n / produces.length;
        if (!produces.length && /add \{C\}/i.test(row.def.oracle)) sources.C += n;
        continue;
      }
      for (const symbol of (row.def.cost || '').match(/\{[^}]+\}/g) || []) {
        const pips = symbol.match(/[WUBRGC]/g) || [];
        for (const color of pips) symbols[color] += n / pips.length;
      }
    }
    const wanted = !colors.length || symbols.C ? [...colors,'C'] : colors;
    return wanted.map(color => ({color, n:0, weight:3 + symbols[color], present:sources[color]}));
  }
  function addBasics(deck, slots, colors) {
    const split = manaNeeds(deck, colors);
    // Preserve at least one target per color for basic-land searches when
    // possible. With very few slots, cover missing mana sources first.
    const missing = split.filter(s => !deck.cards.some(r => r.name === basics[s.color]))
      .sort((a,b) => a.present - b.present || b.weight - a.weight);
    for (const source of missing.slice(0,slots)) source.n++;
    for (let i = missing.length; i < slots; i++) {
      const next = split.reduce((a, b) =>
        (a.n + a.present) / a.weight <= (b.n + b.present) / b.weight ? a : b);
      next.n++;
    }
    for (const {color, n} of split) {
      if (!n) continue;
      const name = basics[color];
      const existing = deck.cards.find(r => r.name === name);
      if (existing) existing.n += n;
      else deck.cards.push({name, n, section: 'Main'});
      deck.reasons[name] = (existing ? 'Kept your copies. ' : '') +
        'Covers ' + (color === 'C' ? 'colorless' : '{' + color + '}') + ' mana costs in this list.';
    }
  }

  const jobs = {
    Ramp: 'Helps cast higher-cost spells sooner.',
    Draw: 'Refills your hand as you spend cards.',
    Removal: 'Answers individual threats.',
    Wipe: 'Helps recover when the board gets crowded.',
    Protection: 'Helps keep a threat on the battlefield.',
  };

  function keepCards(deck, keep, colors, pool, bracket) {
    if (!Array.isArray(keep)) throw new Error('Pin cards from your deck first.');
    const eligible = pool && new Set(pool.map(name => card(name)?.name));
    const pinned = new Map();
    for (const item of keep) {
      if (!item || typeof item.name !== 'string' || !Number.isSafeInteger(item.n) || item.n < 1) {
        throw new Error('Every pinned card needs a name and a positive whole number of copies.');
      }
      const row = card(item.name);
      if (!row?.legal) throw new Error('Unpin ' + item.name + '. It is unavailable for new decks in this catalog.');
      const {name, def, basic} = row;
      if (deck.commanders.includes(name)) throw new Error(name + ' is already in the command zone. Unpin its extra copy.');
      const total = (pinned.get(name) || 0) + item.n;
      if (total > U.deckCopyLimit(def)) throw new Error('Too many copies of ' + name + ' pinned. Keep at most ' + U.deckCopyLimit(def) + '.');
      if (eligible && !basic && (!eligible.has(name) || total > 1)) throw new Error(name + ' is not available in this draft pool.');
      if (!(deck.auxiliaryV87?.colors?.[name] || row.colors).every(c => colors.includes(c))) {
        throw new Error('Unpin ' + name + '. It falls outside your commander’s color identity.');
      }
      pinned.set(name, total);
    }
    for (const [name,n] of pinned) {
      deck.cards.push({name, n, section:'Main'});
      deck.reasons[name] = 'Kept from your pinned cards.';
    }
    const total = count(deck.cards);
    if (total > 100) throw new Error('Commanders and pinned cards total ' + total + '. Unpin ' + (total-100) + ' or more copies.');
    const conflict = problems(deck.cards, bracket);
    if (conflict.length) throw new Error('Unpin a conflicting card or raise the bracket. ' + conflict[0]);
    // Preserve every extra section. A choice tied to an unpinned card cannot
    // be silently discarded or attached to a different card during a rebuild.
    if (deck.auxiliaryV87) {
      const issue = validate(deck).errors.find(e => e.code !== 'deck-size');
      if (issue && ['chosen-colors','draft-card'].includes(issue.code) && issue.card && !pinned.has(issue.card)) {
        throw new Error('Pin ' + issue.card + ' to keep its saved pregame choices.');
      }
      if (issue) throw new Error(issue.message);
    }
  }

  function build(options) {
    const {commanders = [], strategy = 'Balanced', bracket = 3, name, keep = [], auxiliaryV87} = options;
    if (!strategies.includes(strategy)) throw new Error('Choose a listed strategy.');
    if (!U.BRACKETS.some(row => row.n === Number(bracket))) throw new Error('Choose a listed bracket.');
    if (!commanders.length) throw new Error('Choose a commander first.');
    const unavailable = commanders.find(n => !card(n)?.legal);
    if (unavailable) throw new Error(unavailable + ' is unavailable for new decks in this catalog.');
    if (commanders.some(n => chosen.has(n) && auxiliaryV87?.colors?.[n]?.length !== 1)) {
      throw new Error('This commander needs a pregame color choice. Import a list with its chosen color.');
    }
    const deck = {
      name: name || commanders.join(' + ').slice(0, 80), commanders: commanders.slice(),
      cards: commanders.map(name => ({name, n: 1, section: 'Commander'})),
      reasons: Object.fromEntries(commanders.map(name => [name, 'Sets the color identity of your deck.'])),
      ...(auxiliaryV87 ? {auxiliaryV87:U.copyAuxiliaryDeckV87(auxiliaryV87)} : {}),
    };
    const leaders = U.validateCommanders(deck, commanders);
    if (!leaders.ok) throw new Error(leaders.why);
    if (commanders.length === 1 && U.cmdTag(card(commanders[0]).def).isBackground) {
      throw new Error('Choose a commander with Choose a Background first.');
    }
    const conflict = problems(deck.cards, bracket);
    if (conflict.length) throw new Error('Your commander needs a higher bracket. ' + conflict[0]);
    const colors = identities(commanders, deck.auxiliaryV87);
    keepCards(deck, keep, colors, options.pool, bracket);
    const pinned = stats(deck);
    const quantities = pinned.roles;
    const missing = manaNeeds(deck,colors).filter(source => !source.present).length;
    const preferred = commanders.some(n => card(n).mv >= 7) || colors.length >= 4 ? 38 : strategy === 'Spells' ? 36 : 37;
    const landTarget = Math.min(100 - pinned.curve.spells, Math.max(preferred, quantities.Land + missing));
    let spellSlots = 100 - pinned.curve.spells - landTarget;
    let early = pinned.curve.bins.slice(0,3).reduce((a,b) => a+b, 0);
    let late = pinned.curve.bins.slice(5).reduce((a,b) => a+b, 0);
    const ranked = rank(deck, options);
    const lands = ranked.filter(({row}) => row.roles.includes('Land') && !row.basic);
    const spells = ranked.filter(({row}) => !row.roles.includes('Land'));
    const seen = new Set();
    function take(choice, job, fallback = false) {
      const {row, reason} = choice;
      if (seen.has(row.name)) return false;
      // Additional picks can play several roles. Avoid crowding out threats
      // with another mana source unless a restricted pool needs every slot.
      if (!fallback && row.roles.some(role => quantities[role] >= ceilings[role])) return false;
      seen.add(row.name);
      const added = {name: row.name, n: 1, section: 'Main'};
      const proposed = [...deck.cards, added];
      if (problems(proposed, bracket).length || !preservesCompanion(deck, proposed)) return false;
      deck.cards.push(added);
      deck.reasons[row.name] = jobs[job] || reason;
      for (const role of row.roles) quantities[role]++;
      if (!row.roles.includes('Land')) spellSlots--;
      if (row.mv <= 2) early++;
      if (row.mv >= 5) late++;
      return true;
    }
    // A multifunction card can satisfy several targets. These are goals,
    // never permission to add a card the player did not draft.
    const fill = (role, target, predicate) => {
      for (const choice of spells) {
        if (!spellSlots || quantities[role] >= target) break;
        if (choice.row.roles.includes(role) && predicate(choice.row)) take(choice, role);
      }
    };
    fill('Ramp', 5, row => row.mv <= 3 && (row.def.mana?.cost?.tap || /search your library/i.test(row.def.oracle))
      && !/sacrifice [^.]*:|spend this mana only|activate only|max speed/i.test(row.def.oracle));
    fill('Ramp', goals.Ramp, row => row.mv <= 4);
    fill('Draw', 4, row => row.mv <= 4 && !row.roles.includes('Creatures'));
    fill('Draw', goals.Draw, row => row.mv <= 5);
    fill('Removal', 6, row => row.mv <= 3 && row.roles.includes('Spells'));
    fill('Removal', goals.Removal, row => row.mv <= 4);
    fill('Wipe', goals.Wipe, row => row.mv <= 7 && /creatures?|permanents?/i.test(row.def.oracle));
    fill('Protection', 2, row => row.mv <= 3 && row.types.includes('Instant'));
    fill('Protection', goals.Protection, row => row.mv <= 4);
    if (strategy !== 'Balanced') fill(strategy, 20, () => true);
    fill('Creatures', strategy === 'Spells' ? 13 : 23, () => true);
    // Leave room for both early plays and closing threats. A small draft
    // pool can miss a target and still fill the remaining slots freely.
    const creatureCap = strategy === 'Creatures' ? 43 : strategy === 'Spells' ? 20 : 37;
    for (const choice of spells) {
      if (!spellSlots) break;
      const {mv, roles} = choice.row;
      if (roles.includes('Creatures') && quantities.Creatures >= creatureCap) continue;
      if (mv <= 2 && early < 15 || mv >= 5 && mv <= 8 && late < 8) take(choice);
    }
    for (const choice of spells) {
      if (!spellSlots) break;
      const {mv, roles} = choice.row;
      if (roles.includes('Creatures') && quantities.Creatures >= creatureCap) continue;
      if (mv >= 5 && late >= 15 || mv <= 2 && early >= 23) continue;
      take(choice);
    }
    for (const choice of spells) {
      if (!spellSlots) break;
      take(choice, null, true);
    }
    if (spellSlots) throw new Error('The pool needs more distinct spells in these colors and bracket.');

    const pinBasics = deck.cards.filter(c => card(c.name).basic).reduce((n,c) => n+c.n,0);
    const nonbasicTarget = colors.length < 2 ? 4 : Math.min(16, 4 + colors.length * 3);
    const reserve = manaNeeds(deck,colors).filter(s => !s.present).length;
    for (const choice of lands) {
      if (quantities.Land >= landTarget - reserve || quantities.Land - pinBasics >= nonbasicTarget) break;
      const {def, colors: identity} = choice.row;
      if (!def.mana && !/add |search your library for [^.]*land/i.test(def.oracle)) continue;
      if (colors.length === 1 && !identity.length) continue;
      if (colors.length > 1 && !identity.length && !/any color|basic land card/i.test(def.oracle)) continue;
      take(choice);
    }
    addBasics(deck, landTarget - quantities.Land, colors);
    const checked = validate(deck);
    if (!checked.ok) throw new Error(checked.errors[0].message);
    return deck;
  }

  U.deckWorkshop = {roles, strategies, index, card, search, copy, validate, stats, suggest, build};
})(MTG);
