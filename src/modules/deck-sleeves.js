// Deck sleeves: every deck at the table has its own card back. The chosen card
// back design stays the frame; the deck's color identity tints its stone and
// its commander (partners side by side) fills the central medallion. A sleeve
// follows the card's owner, which is public, and never the concealed card.
// Drawing needs a 2D canvas: without one, and until a sleeve is ready, the
// plain design stands in.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  const COLORS = ['W', 'U', 'B', 'R', 'G'];
  const KEEP = 16;
  const identities = new WeakMap();
  const sleeves = new Map();
  let tableGame = null, drawable;

  // Commanders are public from the first turn; a guest's view may show a
  // face-down commander as a hidden card, which is not a name.
  function identityOf(player) {
    if (!player || typeof player !== 'object') return null;
    if (identities.has(player)) return identities.get(player);
    const inPlay = (player.commanders || []).map(card => card && card.name).filter(name => name && name !== 'Hidden card');
    const recorded = Array.isArray(player.commanderNames) ? player.commanderNames.filter(Boolean) : [];
    const deck = player.deck || U.DECKS?.[player.deckName];
    const names = (recorded.length ? recorded : inPlay.length ? inPlay : deck?.commander ? [deck.commander] : []).slice(0, 2);
    const listed = Array.isArray(player.colorIdentity) && player.colorIdentity.length ? player.colorIdentity : null;
    const colors = new Set(listed || names.flatMap(name => U.cardColorIdentity?.(U.DEFS?.[name]) || []));
    const identity = { names, colors: COLORS.filter(color => colors.has(color)) };
    // Keep it for the game once the deck is built; the sleeve must not change.
    if (recorded.length || inPlay.length) identities.set(player, identity);
    return identity;
  }

  // Two copies of one deck at a table: a later seat takes the next design,
  // so the two sleeves still differ.
  function frameFor(player, identity) {
    const backs = U.CARD_BACKS?.filter(U.cosmeticAvailable) || [], chosen = U.selectedCardBack?.() || backs[0];
    const seats = player.game?.players || [], seat = seats.indexOf(player);
    const signature = identity.names.join(' + ');
    const earlier = seat > 0 ? seats.slice(0, seat).filter(other => identityOf(other)?.names.join(' + ') === signature).length : 0;
    return backs[(backs.indexOf(chosen) + earlier) % backs.length] || chosen;
  }

  U.deckSleeveSpec = player => {
    const identity = identityOf(player);
    if (!identity?.names.length) return null;
    const frame = frameFor(player, identity);
    if (!frame) return null;
    const colors = identity.colors.length ? identity.colors : ['C'];
    return {
      key: `${frame.id}|${colors.join('')}|${identity.names.join(' + ')}`, frame, colors, commanders: identity.names,
      arts: identity.names.map(name => U.cardImageURL?.(name, 'art')).filter(Boolean),
    };
  };

  U.deckBackURL = player => {
    const spec = U.deckSleeveSpec(player);
    if (!spec) return U.cardBackURL?.() || '';
    const sleeve = sleeves.get(spec.key);
    if (sleeve?.url) return sleeve.url;
    if (!sleeve) compose(spec);
    return spec.frame.url;
  };

  // A URL in a custom property is resolved by the stylesheet that uses it, so
  // the plain design's relative path would point into /src/. Absolute URLs
  // work in hosted and packaged builds; blob and data URLs already are.
  const cssBackURL = url => typeof URL === 'function' && typeof document !== 'undefined' && document.baseURI && url &&
    !/^(blob|data):/.test(url) ? new URL(url, document.baseURI).href : url;

  // A surface painted with CSS (library reveal, card flights) takes the
  // owner's sleeve through --card-back-image.
  U.applyDeckSleeve = (node, player) => {
    if (!node || !player || !Number.isInteger(player.idx)) return node;
    node.dataset.sleeveOwner = String(player.idx);
    node.style.setProperty('--card-back-image', `url("${cssBackURL(U.deckBackURL(player))}")`);
    return node;
  };

  // Points every rendered back at its owner's finished sleeve (or the plain
  // design after the design changes, until the new sleeve is drawn).
  U.refreshDeckSleeves = () => {
    if (typeof document === 'undefined') return;
    const players = (tableGame || globalThis._ui?.game)?.players || [];
    for (const node of document.querySelectorAll('[data-sleeve-owner]')) {
      const player = players.find(candidate => String(candidate.idx) === node.dataset.sleeveOwner);
      if (!player) continue;
      const url = U.deckBackURL(player);
      if (node.tagName === 'IMG') { if (node.getAttribute('src') !== url) node.setAttribute('src', url); }
      else node.style.setProperty('--card-back-image', `url("${cssBackURL(url)}")`);
    }
  };

  // Draw every seat's sleeve as soon as the table exists, before the first
  // face-down card needs one.
  U.prepareDeckSleeves = game => {
    tableGame = game || tableGame;
    for (const player of game?.players || []) U.deckBackURL(player);
  };
  U.releaseDeckSleeves = game => {
    if (tableGame === game) tableGame = null;
  };

  const canDraw = () => {
    if (drawable !== undefined) return drawable;
    try {
      drawable = typeof document !== 'undefined' && typeof Image === 'function' && typeof URL?.createObjectURL === 'function' &&
        !!document.createElement('canvas').getContext?.('2d');
    } catch (error) { drawable = false; }
    return drawable;
  };
  const idle = () => new Promise(resolve => typeof requestIdleCallback === 'function'
    ? requestIdleCallback(() => resolve(), { timeout: 400 }) : setTimeout(resolve, 16));

  function compose(spec) {
    const sleeve = {};
    sleeves.set(spec.key, sleeve);
    if (!canDraw()) { sleeve.failed = true; return; }
    idle().then(() => U.drawDeckSleeve(spec)).then(url => {
      sleeve.url = url;
      prune();
      U.refreshDeckSleeves();
    }).catch(() => { sleeve.failed = true; });
  }

  // Sleeves of earlier tables and designs are released; the current seats'
  // sleeves always stay.
  function prune() {
    if (sleeves.size <= KEEP) return;
    const seated = new Set((tableGame?.players || []).map(player => U.deckSleeveSpec(player)?.key));
    for (const [key, sleeve] of sleeves) {
      if (sleeves.size <= KEEP) break;
      if (seated.has(key)) continue;
      if (sleeve.url) URL.revokeObjectURL(sleeve.url);
      sleeves.delete(key);
    }
  }

  // A new design means new sleeves: rendered backs switch at once.
  const select = U.selectCardBack;
  if (typeof select === 'function') U.selectCardBack = id => { const saved = select(id); U.refreshDeckSleeves(); return saved; };

  const renderArena = U.UI?.prototype?.renderArena;
  if (renderArena) {
    U.UI.prototype.renderArena = function (...args) {
      const result = renderArena.apply(this, args);
      if (this.game?.players && (this === globalThis._ui || !globalThis._ui)) U.prepareDeckSleeves(this.game);
      return result;
    };
  }
})();
