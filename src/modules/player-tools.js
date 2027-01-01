// Player preferences and presentation helpers. No game state is persisted here.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  U.readPreference = (key, fallback) => {
    try { return JSON.parse(globalThis.localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  };
  U.writePreference = (key, value) => {
    try { globalThis.localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { return false; }
  };
  const choose = (value, values, fallback) => values.includes(value) ? value : fallback;
  // Each illustrated table has a matching frame. The settings stay independent.
  const illustrated = [
    { id: 'briar', label: 'Jade Drake', detail: 'Forest jade · amber light' },
    { id: 'cinder', label: 'Cinderbird', detail: 'Burnished copper · phoenix fire' },
    { id: 'tide', label: 'Moonray', detail: 'Moon silver · sapphire tides' },
    { id: 'harbor', label: 'Astral Harbor', detail: 'Brass compass · lanterns on midnight water' },
    { id: 'sunspire', label: 'Sunspire', detail: 'Sunlit ruins · three illustrated battlefield zones' },
  ];
  const firstTable = illustrated[0].id;
  U.CARD_BACKS = Object.freeze([
    { id: 'obsidian', label: 'Obsidian', detail: 'Emerald stone · antique brass', url: './assets/cardbacks/obsidian.webp' },
    { id: 'astral', label: 'Astral', detail: 'Midnight indigo · silver starlight', url: './assets/cardbacks/astral.webp' },
    { id: 'ember', label: 'Ember', detail: 'Black basalt · warm copper', url: './assets/cardbacks/ember.webp' },
    ...illustrated.map(item => ({ ...item, url: `./assets/cardbacks/${item.id}.webp` })),
    { id: 'sunwheel', label: 'Sunwheel', detail: 'Gold rays on black enamel', url: './assets/cardbacks/sunwheel.svg', reward: true },
  ].map(item => Object.freeze(item)));
  U.cosmeticAvailable = item => !item.reward || !!U.soloRewardUnlocked?.(item.id);
  U.ARENA_BACKGROUNDS = Object.freeze([
    { id: 'observatory', label: 'Starfall Court', group: 'Scenes', detail: 'A brass astrolabe in a sunken observatory' },
    { id: 'table', label: 'Commander table', group: 'Scenes', detail: 'The familiar stone battlefield' },
    { id: 'war-room', label: 'War room', group: 'Scenes', detail: 'Warm light over a waiting table' },
    { id: 'moonlit-grove', label: 'Moonlit grove', group: 'Scenes', detail: 'Ancient ruins beneath a silver moon' },
    { id: 'molten-forge', label: 'Molten forge', group: 'Scenes', detail: 'Basalt peaks and rivers of ember' },
    { id: 'astral-sanctum', label: 'Astral sanctum', group: 'Scenes', detail: 'A quiet citadel among the stars' },
    { id: 'white', label: 'White', group: 'Mana colors', mana: 'W', detail: 'Soft ivory and sunlit gold' },
    { id: 'blue', label: 'Blue', group: 'Mana colors', mana: 'U', detail: 'Deep currents and glacial light' },
    { id: 'black', label: 'Black', group: 'Mana colors', mana: 'B', detail: 'Obsidian and violet shadows' },
    { id: 'red', label: 'Red', group: 'Mana colors', mana: 'R', detail: 'Crimson stone and glowing embers' },
    { id: 'green', label: 'Green', group: 'Mana colors', mana: 'G', detail: 'Emerald shade and mossy light' },
    { id: 'colorless', label: 'Colorless', group: 'Mana colors', mana: 'C', detail: 'Cool slate with a silver glow' },
  ].map(item => Object.freeze(item)));
  U.normalizeArenaDim = value => typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(75, Math.round(value / 5) * 5)) : 30;
  U.PLAYMATS = Object.freeze([
    { id: 'felt', label: 'Midnight felt', detail: 'A quiet woven surface with a soft blue glow' },
    ...illustrated.map(item => ({ ...item, sleeve: item.id })),
    { id: 'aurora', label: 'Aurora', detail: 'Northern lights over a mountain lake', shared: true, reward: true },
    { id: 'grove', label: 'Moonlit grove', detail: 'Silver light and ancient woodland' },
    { id: 'astral', label: 'Astral sanctum', detail: 'Distant stars and violet stone' },
    { id: 'ember', label: 'Ember forge', detail: 'Warm embers beneath dark basalt' },
    { id: 'none', label: 'No playmat', detail: 'A plain surface for maximum clarity' },
  ].map(item => Object.freeze(item)));
  U.playmatPreset = id => U.PLAYMATS.find(item => item.id === id && U.cosmeticAvailable(item)) || U.PLAYMATS[0];
  // The shared boards have a dark, empty center. Classic motifs repeat
  // under each seat, where a lower ceiling keeps small text readable.
  U.playmatLimit = id => {
    const mat = U.playmatPreset(id);
    return mat.sleeve || mat.shared ? 100 : 35;
  };
  U.normalizePlaymatStrength = (value, id) => typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(U.playmatLimit(id), Math.round(value / 5) * 5))
    : U.playmatLimit(id) === 100 ? 90 : 20;
  let sessionArt;
  U.playerPreferences = () => {
    const raw = { ...U.readPreference('mtgPlayerPreferences', {}), ...sessionArt };
    const playmat = U.playmatPreset(raw.playmat ?? firstTable).id;
    return {
      deckView: choose(raw.deckView, ['gallery', 'compact'], 'gallery'),
      // Newest first is the default. The key changed with it (formerly
      // deckSort): older versions stored their automatic 'name' with any setting.
      deckOrder: choose(raw.deckOrder, ['name', 'recent', 'newest'], 'newest'),
      handSort: choose(raw.handSort, ['draw', 'mana', 'type', 'name'], 'draw'),
      handSize: choose(raw.handSize, ['standard', 'large'], 'standard'),
      comboAlerts: raw.comboAlerts !== false,
      // The whole card is the default. The first version stored its automatic
      // 'art' with any setting, so the player's own choice is 'artwork'.
      boardCards: choose(raw.boardCards, ['card', 'artwork'], 'card'),
      quickPlayLands: raw.quickPlayLands === true,
      contrast: raw.contrast === true,
      combatAnimationEnabled: raw.combatAnimationEnabled !== false,
      speed: choose(raw.speed, ['normal', 'slow', 'fast', 'turbo'], 'normal'),
      arenaBackground: choose(raw.arenaBackground ?? 'observatory', U.ARENA_BACKGROUNDS.map(item => item.id), 'table'),
      arenaDim: U.normalizeArenaDim(raw.arenaDim),
      playmat,
      playmatStrength: U.normalizePlaymatStrength(raw.playmatStrength, playmat),
      cardBack: choose(raw.cardBack ?? firstTable, U.CARD_BACKS.filter(U.cosmeticAvailable).map(item => item.id), 'obsidian'),
      foil: raw.foil === 'prism' && U.soloRewardUnlocked?.('prism') ? 'prism' : 'none',
    };
  };
  U.savePlayerPreferences = changes => {
    const next = { ...U.playerPreferences(), ...changes };
    const saved = U.writePreference('mtgPlayerPreferences', next);
    if (saved) sessionArt = undefined;
    else if ('playmat' in changes || 'foil' in changes) {
      sessionArt = { playmat: next.playmat, playmatStrength: next.playmatStrength, foil: next.foil, cardBack: sessionCardBack || next.cardBack };
    }
    return saved;
  };
  let sessionCombatAnimation;
  U.combatAnimationPreference = () => sessionCombatAnimation ?? U.playerPreferences().combatAnimationEnabled;
  U.setCombatAnimationPreference = enabled => {
    // Keep this browser's choice even when private browsing blocks storage.
    sessionCombatAnimation = enabled !== false;
    return U.savePlayerPreferences({ combatAnimationEnabled: sessionCombatAnimation });
  };
  let sessionCardBack;
  U.selectedCardBack = () => {
    const id = sessionCardBack || U.playerPreferences().cardBack;
    return U.CARD_BACKS.find(item => item.id === id && U.cosmeticAvailable(item)) || U.CARD_BACKS[0];
  };
  U.cardBackURL = () => U.selectedCardBack().url;
  U.applyCardBack = () => {
    if (typeof document === 'undefined') return;
    // Custom-property URLs can be resolved by the consuming stylesheet. An
    // absolute URL also works in the packaged app and avoids /src/assets/.
    const url = typeof URL === 'function' && document.baseURI ? new URL(U.cardBackURL(), document.baseURI).href : U.cardBackURL();
    document.documentElement?.style?.setProperty('--card-back-image', `url("${url}")`);
  };
  U.selectCardBack = id => {
    sessionCardBack = U.CARD_BACKS.find(item => item.id === id && U.cosmeticAvailable(item))?.id || 'obsidian';
    const saved = U.savePlayerPreferences({ cardBack: sessionCardBack });
    U.applyCardBack();
    return saved;
  };
  // The preview stages both choices without changing the live preferences.
  // Commit the pair with one write, including the current artwork strength.
  U.applyTableDesign = (mat, back, strength) => {
    const design = U.PLAYMATS.find(p=>p.id===mat && p.sleeve===mat);
    const frame = U.CARD_BACKS.find(b=>b.id===back && !b.reward);
    if (!design || !frame) throw Error('Unknown table design');
    sessionCardBack = frame.id;
    const saved = U.savePlayerPreferences({playmat:design.id,playmatStrength:U.normalizePlaymatStrength(strength,mat),cardBack:frame.id});
    U.applyCardBack();
    U.refreshDeckSleeves?.();
    return saved;
  };
  U.applyCardBack();
  U.recentDecks = () => {
    const raw = U.readPreference('mtgRecentDecks', []);
    return Array.isArray(raw) ? [...new Set(raw.filter(name => typeof name === 'string' && name.length < 160))].slice(0, 6) : [];
  };
  U.rememberDeck = name => {
    // Only built-ins appear in the shared-device recent shelf.
    if (!U.DECKS[name] || U.DECKS[name].custom) return;
    U.writePreference('mtgRecentDecks', [name, ...U.recentDecks().filter(item => item !== name)].slice(0, 6));
  };
  U.renderRecentShelf = (page, openDeck) => {
    page.querySelector('.returningplayer')?.remove();
    const names = U.recentDecks().filter(name => !U.DECKS || (U.DECKS[name] && !U.DECKS[name].custom)).slice(0, 3);
    if (!names.length) return;
    const shelf = document.createElement('section');
    shelf.className = 'returningplayer';
    shelf.setAttribute('aria-label', 'Recently played decks');
    const label = document.createElement('div');
    const title = document.createElement('b'); title.textContent = 'Recently played';
    const hint = document.createElement('span'); hint.textContent = 'Start a new game with a familiar deck.';
    label.append(title, hint); shelf.appendChild(label);
    for (const name of names) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = `${name} ↗`;
      button.onclick = () => openDeck(name);
      shelf.appendChild(button);
    }
    page.querySelector('.lobby-intro, .mainmenu-hero')?.after(shelf);
  };
  const podKey = () => `mtgSavedPods:${globalThis.MTGAccount?.user?.id || 'guest'}`;
  U.savedPods = () => {
    const raw = U.readPreference(podKey(), []);
    return Array.isArray(raw) ? raw.filter(pod => pod && typeof pod.name === 'string' && pod.setup && typeof pod.setup.deck === 'string').slice(0, 6) : [];
  };
  U.podSnapshot = state => ({
    botBracket: [2,3,4,5].includes(state.botBracket) ? state.botBracket : 0,
    deck: state.deck, commanders: Array.isArray(state.commanders) ? state.commanders.filter(name => typeof name === 'string').slice(0, 2) : [],
    ai: Math.max(1, Math.min(3, Math.trunc(Number(state.ai)) || 3)),
    aiDecks: Array.from({ length: 3 }, (_, i) => Array.isArray(state.aiDecks) && typeof state.aiDecks[i] === 'string' ? state.aiDecks[i].slice(0, 160) : ''),
    aiStyles: Array.from({ length: 3 }, (_, i) => Array.isArray(state.aiStyles) && typeof state.aiStyles[i] === 'string' ? state.aiStyles[i].slice(0, 160) : 'random'),
    difficulty: choose(state.difficulty, ['easy', 'normal', 'hard'], 'normal'),
    aiRandomCommanders: state.aiRandomCommanders === true,
    sumPartnerDamage: state.sumPartnerDamage === true,
    diplomacyEnabled: state.diplomacyEnabled === true,
  });
  U.savePod = (name, state) => {
    const label = String(name || '').trim().slice(0, 48);
    if (!label || !state.deck) return false;
    const existing = U.savedPods();
    if (existing.length >= 6 && !existing.some(pod => pod.name === label)) return false;
    const setup = U.podSnapshot(state);
    const seats = [setup.deck, ...setup.aiDecks.slice(0,setup.ai)];
    const local = state.workshopRecords?.filter(record => seats.includes(record.name));
    if (local?.length) setup.workshopRecords = local;
    return U.writePreference(podKey(), [{ name: label, setup },
      ...existing.filter(pod => pod.name !== label)]);
  };
  U.removePod = name => U.writePreference(podKey(), U.savedPods().filter(pod => pod.name !== name));

  U.deckManaCurve = deck => {
    const bins = Array(8).fill(0);
    let total = 0, spells = 0, lands = 0;
    for (const row of deck.cards || []) {
      const def = U.DEFS[row.name];
      if (!def) continue;
      const n = Number(row.n) || 1;
      if (def.types?.includes('Land')) { lands += n; continue; }
      const mv = Math.max(0, U.mv(def.cost || ''));
      bins[Math.min(7, Math.floor(mv))] += n;
      total += mv * n; spells += n;
    }
    return { bins, lands, spells, average: spells ? total / spells : 0 };
  };
  U.sortHandForDisplay = (cards, mode) => {
    const copy = cards.slice();
    const typeOrder = ['Land', 'Creature', 'Artifact', 'Enchantment', 'Planeswalker', 'Battle', 'Instant', 'Sorcery'];
    const rank = card => { const i = typeOrder.findIndex(type => card.def.types?.includes(type)); return i < 0 ? 99 : i; };
    const mana = card => card.def.types?.includes('Land') ? -1 : Number(card.mv ?? U.mv(card.def.cost || ''));
    if (mode === 'name') copy.sort((a, b) => a.name.localeCompare(b.name));
    if (mode === 'mana') copy.sort((a, b) => mana(a) - mana(b) || a.name.localeCompare(b.name));
    if (mode === 'type') copy.sort((a, b) => rank(a) - rank(b) || mana(a) - mana(b) || a.name.localeCompare(b.name));
    return copy;
  };
  // Start from the viewer's visible zones. A stack entry can reference the
  // source of an ability in a private zone. Only index spells on the stack.
  U.searchableCards = (game, viewer, question) => {
    // Reuse exactly the actions offered by the waiting decision. Looking up
    // a card should never run the rules engine or change a mana choice.
    const plays = new Map();
    for (const entry of question?.acts || []) plays.set(entry.card, 'Activate');
    for (const entry of question?.casts || []) plays.set(entry.card, 'Cast');
    for (const card of question?.lands || []) plays.set(card, 'Play land');
    const results = [], seen = new Set();
    const add = (card, scope, zone, owner) => {
      if (!card || seen.has(card) || card.hidden || card.presentation?.hidden || card.phasedOut) return;
      const board = scope === 'board';
      if (card.zone && card.zone !== (board ? 'battlefield' : scope)) return;
      if (card.faceDown && (!viewer || card.ctrl !== viewer)) return;
      if (scope === 'exile' && (card.meta?.foretold || card.meta?.faceDown) && (!viewer || card.owner !== viewer)) return;
      seen.add(card);
      const player = owner || card.ctrl || card.owner;
      const current = board && card.cur;
      const types = current?.types || card.def?.types || [];
      const subtypes = current?.subtypes || card.def?.subtypes || [];
      const keywords = current?.kw || card.def?.kws || [];
      const creature = board && types.includes('Creature');
      const state = board ? (card.tapped ? 'tapped' : 'untapped') : '';
      const token = !!card.isToken;
      results.push({
        card, scope, zone, owner, seat: game.players.indexOf(player), playerName: player?.name || '',
        version: card.zoneVersion, state, token, play: plays.get(card), power: creature ? card.power : null,
        toughness: creature ? card.toughness : null, mana: card.mv,
        text: [card.name, zone, player?.name, ...types, ...subtypes, ...keywords, state, token ? 'token' : ''].join(' ').toLowerCase(),
      });
    };
    for (const card of viewer?.hand || []) add(card, 'hand', 'Your hand', viewer);
    for (const card of game.bf()) add(card, 'board', 'Battlefield');
    for (const player of game.players) {
      for (const card of player.command || []) add(card, 'command', 'Command zone', player);
      for (const card of player.graveyard || []) add(card, 'graveyard', 'Graveyard', player);
      for (const card of player.exile || []) add(card, 'exile', 'Exile', player);
    }
    for (const item of game.stack) {
      if (item.card?.zone === 'stack' && !item.castOpts?.faceDownCast) add(item.card, 'stack', 'Stack', item.ctrl);
    }
    return results;
  };

  U.sameSearchCard = (item, prior) => item.card === prior.card && item.scope === prior.scope &&
    item.seat === prior.seat && item.version === prior.version;
  U.searchText = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  U.filterSearchCards = (items, {scope, seat, state, sort}, words) => {
    const matches = items.filter(item => {
      if (scope !== 'all' && scope !== 'cards' && item.scope !== scope) return false;
      if (seat >= 0 && item.seat !== seat) return false;
      if (state === 'playable' && !item.play || state === 'tokens' && !item.token) return false;
      if ((state === 'tapped' || state === 'untapped') && item.state !== state) return false;
      const text = U.searchText(item.text);
      return words.every(word => word === 'tapped' || word === 'untapped' ? word === item.state : text.includes(word));
    });
    const byName = (a, b) => a.card.name.localeCompare(b.card.name);
    if (sort === 'name') matches.sort(byName);
    if (sort === 'mana') matches.sort((a, b) => a.mana - b.mana || byName(a, b));
    if (sort === 'power') matches.sort((a, b) => (b.power ?? -Infinity) - (a.power ?? -Infinity) || byName(a, b));
    return matches;
  };
})();
