// Catalog browsing stays independent of the DOM and of the selected game seat.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  MTG.deckSearchText = value => String(value || '').normalize('NFD')
    .replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  // The lobby also uses browseDecks. Only index a list when a player
  // explicitly switches to card search, and discard it with its deck.
  const cardIndexes = new WeakMap();
  function findCard(deck, query) {
    if (!deck?.cards) return;
    if (!cardIndexes.has(deck)) {
      cardIndexes.set(deck, deck.cards.map(({ name }) => ({ name, key: MTG.deckSearchText(name) })));
    }
    const cards = cardIndexes.get(deck);
    return (cards.find(card => card.key === query) || cards.find(card => card.key.includes(query)))?.name;
  }

  // Exhaust the current matches before repeating, across all results pages.
  MTG.createDeckPicker = () => {
    const seen = new Set();
    return (matches, selected, random = Math.random) => {
      const alternatives = matches.length > 1 ? matches.filter(deck => deck.name !== selected) : matches;
      if (!alternatives.length) return;
      let pool = alternatives.filter(deck => !seen.has(deck.name));
      if (!pool.length) {
        for (const deck of matches) seen.delete(deck.name);
        pool = alternatives;
      }
      const next = pool[Math.floor(random() * pool.length)];
      seen.add(next.name);
      return next;
    };
  };

  MTG.deckExplorerRecord = (name, deck, meta = {}, commanders = [deck.commander]) => {
    const year = ((meta.set || '').match(/\b20\d{2}\b/) || [''])[0];
    return {
      name, commanders, year, deck,
      // Release order: the exact date where the catalog records one, else the year.
      released: deck.releaseDate || (year ? `${year}-00-00` : ''),
      preview: !!deck.preview,
      colors: (meta.colors || deck.colors || []).filter(color => ['W', 'U', 'B', 'R', 'G'].includes(color)),
      strategy: MTG.deckStrategy(meta.style),
      searchText: MTG.deckSearchText([name, ...commanders, meta.set, meta.style, meta.blurb].join(' ')),
    };
  };

  // Chance of the requested land counts in a fresh seven before mulligans.
  // The deck comparison uses two through four by default.
  // The command zone is outside the library, including partner commanders.
  MTG.openingLandOdds = function (library, lands, counts = [2, 3, 4]) {
    if (library < 7) return null;
    const choose = (n, k) => {
      if (k > n) return 0;
      let value = 1;
      for (let i = 1; i <= k; i++) value = value * (n - i + 1) / i;
      return value;
    };
    return counts.reduce((sum, k) => sum + choose(lands, k) * choose(library - lands, 7 - k), 0) / choose(library, 7);
  };

  MTG.compareDecks = (first, second) => {
    const rows = new Map();
    const sides = [first, second].map(({deck, commanders}, side) => {
      const types = new Map();
      let library = 0, libraryLands = 0;
      const {cards} = MTG.deckCollection(deck, commanders);
      for (const {name, n, commander} of cards) {
        const def = MTG.DEFS[name];
        const cardTypes = def.types || [];
        if (!rows.has(name)) rows.set(name, {name, counts: [0, 0]});
        rows.get(name).counts[side] += n;
        for (const type of cardTypes) types.set(type, (types.get(type) || 0) + n);
        if (!commander) {
          library += n;
          if (cardTypes.includes('Land')) libraryLands += n;
        }
      }
      return {curve: MTG.deckManaCurve(deck), types, library, opening: MTG.openingLandOdds(library, libraryLands)};
    });
    // Compare names, keeping each list's physical quantity. A Forest with
    // ten copies on one side and three on the other is one shared name.
    const shared = [], only = [[], []];
    for (const row of [...rows.values()].sort((a, b) => a.name.localeCompare(b.name))) {
      if (row.counts.every(Boolean)) shared.push(row);
      else only[row.counts[0] ? 0 : 1].push(row);
    }
    return {sides, shared, only};
  };

  MTG.browseDecks = (catalog, filters = {}, recents = [], pageSize = 24) => {
    const query = MTG.deckSearchText(filters.search);
    const words = query.split(/\s+/).filter(Boolean);
    const cardMatches = new Map();
    const matchesSearch = entry => {
      if (!filters.searchCards || !query) return words.every(word => entry.searchText.includes(word));
      const card = findCard(entry.deck, query);
      if (card) cardMatches.set(entry, card);
      return !!card;
    };
    // Within one release, later catalog additions come first.
    const added = new Map(catalog.map((entry, index) => [entry, index]));
    const favorites = filters.favorites || new Set();
    const matches = catalog.filter(entry =>
      (!filters.color || filters.color === 'all' || (filters.color === 'C' ? !entry.colors.length : entry.colors.includes(filters.color))) &&
      (!filters.strategy || filters.strategy === 'all' || entry.strategy === filters.strategy) &&
      (!filters.year || filters.year === 'all' || entry.year === filters.year) &&
      (!filters.favoritesOnly || favorites.has(entry.name)) &&
      matchesSearch(entry)
    ).sort((a, b) => {
      if (filters.deckSort === 'newest') return String(b.released || '').localeCompare(String(a.released || '')) ||
        Number(b.year) - Number(a.year) || added.get(b) - added.get(a);
      if (filters.deckSort === 'recent') {
        const rank = name => recents.includes(name) ? recents.indexOf(name) : recents.length;
        return rank(a.name) - rank(b.name) || a.name.localeCompare(b.name);
      }
      return a.name.localeCompare(b.name);
    });
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    const page = Math.max(1, Math.min(pages, Math.floor(Number(filters.deckPage) || 1)));
    const offset = (page - 1) * pageSize;
    return { matches, cardMatches, page, pages, total: matches.length, start: matches.length ? offset + 1 : 0,
      end: Math.min(offset + pageSize, matches.length), entries: matches.slice(offset, offset + pageSize) };
  };
})();
