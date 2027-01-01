// A flat table that can be read at a glance: one pile per kind of land,
// a land column that always fits, a tint per seat and, if the player chooses it,
// permanents drawn as artwork.
// Presentation only: every card keeps its own control, handler and label.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  const TINTS = { W: '#e9dcae', U: '#4f9fe0', B: '#9a7cc0', R: '#e0654a', G: '#57b06f', C: '#9fb0bd' };
  const WUBRG = ['W', 'U', 'B', 'R', 'G'];

  // Commander colour identity is public. Two ends of a gradient are enough to
  // tell four seats apart; a five-colour deck keeps its first and last colour.
  U.seatTint = function (player) {
    const names = player?.commanders?.length ? player.commanders : player?.command || [];
    const found = new Set(player?.colorIdentity?.length ? player.colorIdentity
      : names.flatMap(card => U.cardColorIdentity?.(card.def) || []));
    const colors = WUBRG.filter(color => found.has(color));
    return { colors, from: TINTS[colors[0] || 'C'], to: TINTS[colors.at(-1) || 'C'] };
  };

  // Copies are interchangeable only while nothing sets one of them apart.
  U.landPileKey = function (card) {
    const plain = !card.commander && !card.faceDown && !card.attachments?.length && !card.isCopyOf &&
      !Object.values(card.counters || {}).some(Boolean);
    return plain ? `${card.name}|${card.tapped ? 'tapped' : 'untapped'}` : `solo|${card.iid}`;
  };

  // The largest land size at which every pile is visible. The column widens
  // only when the lands would otherwise become too small to recognise.
  U.fitLandColumn = function (count, height, options = {}) {
    const { docks = [124, 152, 184], chrome = 24, gap = 5, most = 56, least = 28, good = 40, ratio = 1.4 } = options;
    let best = null;
    for (const dock of docks) {
      const width = dock - chrome;
      for (let card = most; card >= least; card--) {
        const columns = Math.floor((width + gap) / (card + gap));
        if (columns < 1 || Math.ceil(count / columns) * (Math.ceil(card * ratio) + gap + 2) > height) continue;
        if (!best || card > best.card) best = { dock, card, fits: true };
        break;
      }
      if (best?.card >= good) break;
    }
    return best || { dock: docks.at(-1), card: least, fits: false };
  };

  // Where the illustration sits on the printed card. Most frames share one
  // window; these do not, and a face-down card has no illustration to show.
  U.artFrame = function (card) {
    if (!card || card.faceDown) return 'whole';
    const has = subtype => !!card.hasSub?.(subtype);
    if (card.is?.('Battle') || has('Room') || /\S \/\/ \S/.test(card.name) && card.def?.layout === 'split') return 'whole';
    if (has('Saga')) return 'saga';
    if (has('Class') || has('Case')) return 'class';
    return '';
  };

  if (typeof document === 'undefined' || !U.UI) return;
  const P = U.UI.prototype;
  const desktop = window.matchMedia('(min-width: 901px)');
  U.boardCardStyle = () => U.playerPreferences?.().boardCards === 'artwork' ? 'artwork' : 'card';

  const table = P.renderCommandTable;
  P.renderCommandTable = function (game, root) {
    table.call(this, game, root);
    const roomy = desktop.matches;
    root.classList.toggle('ct-readable', roomy);
    root.classList.toggle('ct-art-cards', roomy && U.boardCardStyle() === 'artwork');
    for (const board of root.querySelectorAll('.opprow, .myboard')) {
      const player = board.matches('.myboard') ? this.me
        : game.players.find(item => String(item.idx) === board.dataset.playerId);
      if (!player) continue;
      const tint = U.seatTint(player);
      board.style.setProperty('--seat-from', tint.from);
      board.style.setProperty('--seat-to', tint.to);
      board.dataset.seatColors = tint.colors.join('') || 'C';
    }
    // Support takes only the columns it needs; creatures get the rest.
    for (const lane of root.querySelectorAll('.boardlane.supportlane')) {
      lane.style.setProperty('--support-columns', String(Math.ceil(lane.querySelectorAll('.boardlanecards > *').length / 2)));
    }
    if (!root.classList.contains('ct-art-cards')) return;
    for (const mini of root.querySelectorAll('.boardlanecards .mini[data-iid]')) {
      const frame = U.artFrame(game.byIid(Number(mini.dataset.iid)));
      if (frame) mini.dataset.artFrame = frame;
    }
  };

  const fit = P.fitBattlefieldLanes;
  P.fitBattlefieldLanes = function (root) {
    const host = root || document.querySelector('#game');
    if (host?.classList.contains('ct-readable')) {
      const plans = [];
      const illustratedLanes = host.querySelector('.sunspire-field')?.offsetWidth;
      for (const strip of host.querySelectorAll('.ct-resource-dock :is(.landstrip, .oppresourcecards)')) {
        const board = strip.closest('.opprow, .myboard');
        if (!board || !strip.clientHeight) continue;
        // Use the actual gutter (which differs across browsers), and reserve
        // more space for permanents on a narrow split-screen battlefield.
        const compact = board.clientWidth < 745;
        // Both edges have 3px padding. Allow a pixel for rounding at
        // fractional zoom and don't count a gap after the final row.
        const chrome = strip.closest('.ct-resource-dock').offsetWidth - strip.clientWidth + 6 + 1;
        const height = strip.clientHeight - 6 + 5;
        const good = compact ? (height>=180 ? 30 : 28) : 40;
        // Sunspire's painted land zone has a fixed width. Use it all without
        // moving the boundary between the three landscapes.
        const sizes = illustratedLanes ? {docks:[strip.closest('.ct-resource-dock').offsetWidth], most:72}
          : {docks:[124,130,156,184], good};
        plans.push([board, U.fitLandColumn(strip.childElementCount, height, {chrome, ...sizes})]);
      }
      for (const [board, plan] of plans) {
        board.style.setProperty('--ct-dock', `${plan.dock}px`);
        board.style.setProperty('--ct-land', `${plan.card}px`);
      }
    }
    return fit.call(this, root);
  };
})();
