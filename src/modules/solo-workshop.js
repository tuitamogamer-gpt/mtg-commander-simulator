// Local workshop storage, temporary pod lists and Solo bracket selection.
'use strict';
(function (U) {
  const owner = () => globalThis.MTGAccount?.user?.id || 'guest';
  const read = key => U.readPreference(key, null);
  const write = (key, value) => {
    if (!U.writePreference(key, value)) throw new Error('Unable to save on this device. Check browser storage.');
  };
  function checked(record) {
    const v = U.validateImportedDeckRecord(record);
    if (!v.ok) throw new Error(v.errors[0]?.message || 'This list needs another check.');
    return v;
  }
  function recordFor(v, extra = []) {
    const original = U.availableImportedDeckName(v.deck.name);
    let name = original;
    for (let i = 2; extra.some(r => r.name.toLowerCase() === name.toLowerCase()); i++) {
      const suffix = ' (' + i + ')';
      name = U.availableImportedDeckName(original.slice(0, 80 - suffix.length).trimEnd() + suffix);
    }
    return U.createImportedDeckRecord({ ...v, deck: { ...v.deck, name } });
  }

  // An account's device-only lists are kept separate from the synced library.
  // Guests already have a local library, including its size and format checks.
  U.workshopStorage = () => {
    const id = owner();
    const localKey = 'mtgWorkshopLists.v1:' + id;
    const draftKey = 'mtgWorkshopDraft.v1:' + id;
    function guard() {
      if (id !== owner() || globalThis.MTGAccount?.loading) throw new Error('Profile changed. Reopen the deck builder.');
    }
    function records() {
      guard();
      if (id === 'guest') {
        const r = U.readGuestImportedDeckRecords();
        if (!r.ok) throw new Error(r.error);
        return r.records;
      }
      const saved = read(localKey) ?? [];
      if (!Array.isArray(saved)) throw new Error('Unable to read these device decks.');
      return saved;
    }
    // Write the active list and its shelf together. The old single-draft
    // value is still readable, including lists made before versioning.
    function drafts() {
      guard();
      const data = read(draftKey);
      if (!data || typeof data !== 'object') return [];
      const rows = Array.isArray(data.recent) ? data.recent : [{...data, id:'legacy'}];
      return rows.filter(item => item && typeof item.deck?.name === 'string' &&
        Array.isArray(item.deck.cards) && Array.isArray(item.deck.commanders)).slice(0,6);
    }
    function writeDraft(data) {
      const current = drafts();
      const rest = current.filter(d => d.id !== data.id && d.deck.cards.length > 0);
      write(draftKey, {recent:[data, ...rest.slice(0,5)]});
    }
    return {
      guard, records,
      guest: id === 'guest',
      drafts, writeDraft,
      draft() { return drafts()[0] || null; },
      save(validation) {
        const current = records();
        const record = recordFor(validation, current);
        checked(record);
        if (id === 'guest') {
          const saved = U.upsertGuestImportedDeck(record);
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('mtg:deck-library-change'));
          return saved;
        }
        write(localKey, [...current, record]);
        return record;
      },
      remove(record) {
        guard();
        if (id !== 'guest') write(localKey, records().filter(r => r.id !== record.id));
      },
    };
  };

  // Validate the whole table before registering a single seat. The save carries
  // those exact records, without adding bots or practice decks to My Library.
  const temporary = new Map();
  U.releaseWorkshopDecks = function (keep = []) {
    for (const [name, deck] of temporary) {
      if (keep.some(r => r.name === name)) continue;
      if (U.DECKS[name] === deck) {
        delete U.DECKS[name];
        delete U.DECK_META[name];
        U.invalidateDeckAIProfile?.(name);
      }
      temporary.delete(name);
    }
  };
  const sameList = (a,b) => !!a && ['cards','commanders','auxiliaryV87']
    .every(key => JSON.stringify(a[key]) === JSON.stringify(b[key]));
  function stage(validations) {
    const records = [];
    for (const v of validations) {
      const existing = U.importedDeckRecordFor(v.deck.name);
      records.push(sameList(existing,U.createImportedDeckRecord(v)) &&
        !records.some(r => r.name === existing.name) ? existing : recordFor(v, records));
    }
    const checkedLists = records.map(checked);
    for (const v of checkedLists) {
      if (!U.DECKS[v.deck.name]) temporary.set(v.deck.name, U.registerImportedDeck(v));
    }
    return records;
  }
  U.workshopPod = function (validations) {
    if (![1, 4].includes(validations.length)) throw new Error('Choose one deck or a complete draft table.');
    return stage(validations);
  };
  U.reopenWorkshopPod = function (setup) {
    const { workshopRecords } = setup;
    if (!Array.isArray(workshopRecords) || !workshopRecords.length || workshopRecords.length > 4)
      throw new Error('Invalid saved deck selection.');
    const snapshot = U.podSnapshot(setup);
    const seats = [snapshot.deck, ...snapshot.aiDecks.slice(0, snapshot.ai)];
    if (workshopRecords.some(record => !seats.includes(record.name))) throw new Error('This saved pod has unmatched seats.');
    const records = stage(workshopRecords.map(checked));
    const names = new Map(workshopRecords.map((r,i) => [r.name, records[i].name]));
    snapshot.deck = names.get(snapshot.deck) || snapshot.deck;
    snapshot.aiDecks = snapshot.aiDecks.map(n => names.get(n) || n);
    return { snapshot, records };
  };

  const cached = new WeakMap();
  U.soloBracketReport = deck => {
    if (!cached.has(deck)) cached.set(deck, U.deckTableReport(deck));
    return cached.get(deck);
  };
  U.soloFitsBracket = (deck, bracket) => !bracket || !U.bracketProblems(U.soloBracketReport(deck), bracket).length;
  // Match the minimum bracket first, then compare how the two decks are
  // likely to curve out. Keep the leading cost bands separate from finishers.
  const curves = new WeakMap();
  function profile(deck) {
    if (!curves.has(deck)) {
      const {bins,spells,average,lands} = U.deckManaCurve(deck);
      const share = counts => counts.reduce((a,b) => a+b,0) / Math.max(1,spells);
      curves.set(deck, {average,lands,early:share(bins.slice(0,3)),late:share(bins.slice(6))});
    }
    return curves.get(deck);
  }
  function distance(first,second) {
    const a = profile(first), b = profile(second);
    return Math.abs(a.average-b.average) + Math.abs(a.lands-b.lands)*.05 +
      2*Math.abs(a.early-b.early) + Math.abs(a.late-b.late);
  }
  U.matchSoloOpponents = function (state, random = Math.random) {
    const deck = U.DECKS[state.deck];
    const botBracket = U.soloBracketReport(deck).minimum;
    const seats = U.soloBracketSeats({...state,botBracket},random,true);
    return {botBracket, aiDecks:seats.concat(state.aiDecks.slice(state.ai))};
  };
  // An optional ceiling only applies to opponents. Preserve selected seats and
  // resolve random seats before review so both screens show the same lists.
  U.soloBracketSeats = function (state, random = Math.random, matchCurve = false) {
    const seats = state.aiDecks.slice(0, state.ai);
    const used = new Set([state.deck]);
    for (let i = 0; i < state.ai; i++) {
      const deck = U.DECKS[seats[i]];
      if (!deck || used.has(seats[i]) || !U.soloFitsBracket(deck, state.botBracket)) seats[i] = '';
      else used.add(seats[i]);
    }
    for (const name of state.aiDecks.slice(state.ai)) used.add(name);
    const pool = Object.keys(U.DECKS).filter(name => !used.has(name) && !U.DECKS[name].custom &&
      U.soloFitsBracket(U.DECKS[name], state.botBracket));
    U.shuffle(pool, random);
    const delta = name => distance(U.DECKS[state.deck], U.DECKS[name]);
    pool.sort((a,b) => U.soloBracketReport(U.DECKS[a]).minimum - U.soloBracketReport(U.DECKS[b]).minimum ||
      (matchCurve ? delta(b) - delta(a) : 0));
    return seats.map(name => name || pool.pop() || '');
  };
})(globalThis.MTG);
