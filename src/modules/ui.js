// ===== ui.js =====
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
// Desktop-only Commander UI (browser only)
(function () {
  if (typeof document === 'undefined') return;
  const U = MTG;
  const COLORS = ['W', 'U', 'B', 'R', 'G'];
  const COLHEX = { W: '#e8e3c8', U: '#4a90d9', B: '#7a5f8a', R: '#d95a4a', G: '#5aa860', C: '#9a9a9a' };
  const MANA_SYM = { W: '☀', U: '💧', B: '💀', R: '🔥', G: '🌳', C: '◇' };
  const MANA_NAMES = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green', C: 'colorless' };
  function groupChoiceHint(rule) {
    switch (rule.test) {
      case 'total-mana-value': return `The selected cards must have total mana value ${esc(rule.max)} or less.`;
      case 'different-names': return 'Choose cards with different names.';
      case 'different-mana-values': return 'Choose cards with different mana values.';
      case 'same-controller': return 'Choose cards controlled by the same player.';
      case 'no-shared-creature-type': return 'Choose creatures that share no creature types.';
      case 'shared-creature-type': return 'The selected creature cards must share a creature type.';
    }
  }
  const decisionWaits = new WeakMap();
  const decisionWaitViews = new WeakMap();

  const $ = (sel) => document.querySelector(sel);
  const el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) { e.innerHTML = html; U.localizeTree(e); }
    return e;
  };
  const esc = (s) => U.uiText(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const escAttr = s => esc(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  function imgURL(name) {
    return MTG.cardImageURL(name);
  }
  const failedTokenArt = new Set();
  U.tokenArtFailed = image => {
    const fallback = image.nextElementSibling;
    if (!fallback?.classList.contains('tokenface')) return U.imgFail(image);
    failedTokenArt.add(image.getAttribute('src'));
    image.hidden = true;
    fallback.hidden = false;
  };

  // Tokens with no printed artwork get a public characteristics card. Keep
  // this as HTML, so arbitrary names and changing stats never need image URLs.
  U.cardArtHTML = function (card, imageClass = '', hidden = false) {
    hidden = hidden || !!card?.faceDown;
    const name = hidden ? 'Face-down card' : (typeof card === 'string' ? card : card?.name) || '?';
    const def = card?.def || card || {};
    const token = !hidden && !card?.faceDown && (card?.isToken || def.isTokenDef);
    // A concealed card wears its owner's deck sleeve (deck-sleeves.js). The
    // owner is public; nothing about the card itself picks the back.
    const owner = hidden && card && typeof card === 'object' ? card.owner : null;
    const sleeve = Number.isInteger(owner?.idx) ? ` data-sleeve-owner="${owner.idx}"` : '';
    const url = hidden ? (U.deckBackURL?.(owner) || U.cardBackURL?.() || U.BLANK_PX) : imgURL(token && def.tokenImageName || name);
    const image = `<img loading="lazy" class="${escAttr(imageClass)}${hidden ? ' cardback-art' : ''}" src="${escAttr(url)}" alt="${escAttr(name)}"${sleeve} ${token ? 'data-token-art onerror="MTG.tokenArtFailed(this)"' : 'onerror="MTG.imgFail(this)"'}>`;
    if (!token) return image;
    const current = card.zone === 'battlefield' ? card.cur : null;
    const types = current?.types || def.types || [];
    const subtypes = current?.subtypes || def.subtypes || [];
    const colors = (card.colors || def.colorsOverride || []).filter(color => COLORS.includes(color));
    const colorNames = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
    const colorLabel = colors.length ? colors.map(color => colorNames[color]).join(' / ') : 'Colorless';
    const keywords = [...(current?.kw || def.kws || [])].map(keyword => U.KEYWORD_VISUALS?.[keyword]?.label || U.cap(keyword));
    if (current?.unblockable) keywords.push("Can't be blocked");
    const type = subtypes.join(' ') || types.join(' ') || 'Token';
    const pt = types.includes('Creature') ? `${card.power ?? def.power ?? 0}/${card.toughness ?? def.toughness ?? 0}` : '';
    const printedRules = def.oracle || '';
    const rules = [keywords.filter(keyword => !printedRules.toLowerCase().includes(keyword.toLowerCase())).join(' · '), printedRules].filter(Boolean).join('\n');
    const description = [name, colorLabel, 'Token ' + types.join(' '), subtypes.join(' '), pt, rules].filter(Boolean).join('. ');
    const icon = subtypes.includes('Equipment') ? 'attack' : types.includes('Creature') ? 'shield' : types.includes('Artifact') ? 'mana' : 'effects';
    const missing = url === U.CARD_IMAGE_PLACEHOLDER || failedTokenArt.has(url);
    const fallback = `<span class="tokenface ${escAttr(imageClass)}" ${missing ? '' : 'hidden'} role="img" aria-label="${escAttr(description)}" style="--token-start:${COLHEX[colors[0] || 'C']};--token-end:${COLHEX[colors.at(-1) || 'C']}">
      <span class="tokenface-label">TOKEN<span class="tokenface-colors"> · ${esc(colorLabel)}</span></span>
      <strong class="tokenface-name">${esc(name)}</strong>
      <span class="tokenface-mark">${U.icon(icon)}</span>
      <strong class="tokenface-type">${esc(type)}</strong>
      <span class="tokenface-rules">${esc(rules)}</span>
      <span class="tokenface-stats">${esc(pt)}</span>
    </span>`;
    return (missing ? '' : image) + fallback;
  };
  const cardArtHTML = U.cardArtHTML;
  const LOCAL_MANA = new Set(['W', 'U', 'B', 'R', 'G', 'C', 'X', 'T']);
  const MANA_PATH = './assets/mana/';
  function manaGlyph(code, extraClass = '') {
    const safe = String(code || '').toUpperCase();
    if (LOCAL_MANA.has(safe)) {
      return `<img class="msym mana-glyph ${extraClass}" src="${MANA_PATH}${safe}.svg" alt="{${safe}}" title="{${safe}}">`;
    }
    if (/^\d+$/.test(safe)) {
      return `<span class="msym mana-glyph mana-generic ${extraClass}" role="img" aria-label="${safe} generic mana" title="{${safe}}">${safe}</span>`;
    }
    if (safe.includes('/')) {
      const [left, right] = safe.split('/');
      const leftCol = COLHEX[left] || '#b9b4a6';
      const rightCol = COLHEX[right] || (right === 'P' ? '#7f5a72' : '#78756d');
      return `<span class="msym mana-glyph mana-combo ${extraClass}" role="img" aria-label="{${esc(safe)}}" title="{${esc(safe)}}" ` +
        `style="--mana-left:${leftCol};--mana-right:${rightCol}"><b>${esc(left)}</b><i>/</i><b>${esc(right)}</b></span>`;
    }
    return `<span class="msym mana-glyph mana-generic ${extraClass}" role="img" aria-label="{${esc(safe)}}">${esc(safe)}</span>`;
  }

  // Potpuno lokalni mana set. Troškovi ostaju čitljivi i bez mreže, uključujući
  // generičku, X, hibridnu i phyrexian manu.
  function costHTML(cost) {
    if (!cost) return '';
    return cost.replace(/\{([^}]+)\}/g, (m, t) => manaGlyph(t));
  }
  U.manaCostHTML = costHTML;

  function costAtX(cost, x = 0) {
    return { ...cost, x: 0, xReduction: 0,
      generic: Math.max(0, (cost.generic || 0) + (cost.x || 0) * x - (cost.xReduction || 0)) };
  }

  // The engine records only completed attack payments. Keep this public
  // receipt available to the battlefield, phone combat view and review modal.
  U.attackTaxPaymentText = function (payments) {
    if (!payments?.length) return '';
    const cost = { generic: 0, x: 0, pips: [] };
    const sources = new Set();
    for (const payment of payments) {
      cost.generic += payment.cost?.generic || 0;
      cost.pips.push(...(payment.cost?.pips || []));
      for (const source of payment.sources || []) sources.add(source);
    }
    return `Attack costs paid: ${U.costStr(cost)}${sources.size ? ' · ' + [...sources].join(' + ') : ''}`;
  };

  function manualManaSourceText(source) {
    const cost = source.extraCost || {};
    const parts = [];
    if (cost.tap) parts.push('tap');
    if (cost.sacSelf) parts.push('sacrifice');
    if (cost.life) parts.push(`-${cost.life} life`);
    if (cost.mana) parts.push(typeof cost.mana === 'string' ? cost.mana : 'pay mana');
    const optionText = option => option.ANY
      ? `${option.n || 1} of any color`
      : Object.entries(option).filter(([key]) => key !== 'n')
        .map(([color, amount]) => `${amount}×${MANA_SYM[color] || color}`).join(' + ');
    const produces = (source.produce || []).map(optionText).join(' or ');
    const via = source.m && source.m.viaConvoke ? 'convoke/improvise · ' : '';
    return `${via}${parts.length ? parts.join(' + ') + ' → ' : ''}${produces}`;
  }

  class UI {
    constructor() {
      this.game = null;
      this.me = null;
      this.pending = null;   // {q, resolve, state}
      const preferences = MTG.playerPreferences?.() || { handSort: 'draw', handSize: 'standard', speed: 'normal' };
      this.handSort = preferences.handSort;
      this.handSize = preferences.handSize;
      this.quickPlayLands = preferences.quickPlayLands === true;
      this.speed = preferences.speed;
      this.combatAnimationEnabled = MTG.combatAnimationPreference?.() ?? (preferences.combatAnimationEnabled !== false);
      this.arenaBackground = preferences.arenaBackground || 'table';
      this.playmat = preferences.playmat || 'felt';
      this.foil = preferences.foil || 'none';
      this.playmatStrength = preferences.playmatStrength ?? 20;
      this.arenaDim = preferences.arenaDim ?? 30;
      document.body?.classList?.toggle('high-contrast', !!preferences.contrast);
      this.sheet = null;     // card sheet data
      this.playerSheet = null;
      this.zoneBrowse = null;
      this.showLog = false;
      // An eliminated seat may dismiss its exit overlay and keep watching; a
      // new UI instance always starts with the overlay armed again.
      this.eliminationDismissed = false;
      this.leavingAsLoss = false;
      // desktop paneli — pamte se između partija; kad su oba ugašena
      // sidebar nestaje i tabla dobija punu širinu ekrana
      this.showThreat = localStorage.getItem('mtgThreat') !== '0';
      this.showSideLog = localStorage.getItem('mtgSideLog') !== '0';
      this.sidebarTab = 'table';
      this.utilityDrawerOpen = false;
      this.quickMenuOpen = false;
      this.lastResortActive = false;
      this.lastResortConfirm = false;
      this.lastResortPlayerSeat = 0;
      this.lastResortStatus = null;
      this.syncError = null;
      this.fatalError = null;
      this.renderError = null;
      this.reducedMotion = localStorage.getItem('mtgReducedMotion') === '1';
      if (document.body && document.body.classList) document.body.classList.toggle('reduced-motion', this.reducedMotion);
      // Optional, sticky second input path. It never owns rules state: every
      // successful drop is translated into the same controller answer used by
      // the existing click UI.
      this.arenaDragEnabled = localStorage.getItem('mtgArenaDrag') === '1';
      this.arenaDragState = null;
      this.mobileView = 'mine';
      this.diplomacyComposer = null;
      // THE STACK kao popup na sredini — sam iskoči kad nešto stane na stack
      this.stackPopup = localStorage.getItem('mtgStackPop') !== '0';
      this.stackPopDismissed = 0;   // dužina stacka na kojoj je igrač zatvorio popup
      this.stackPopPos = null;      // {x,y} ako ga je odvukao sa sredine
      // podesive AI table (pamti se između partija)
      this.oppHeight = parseInt(localStorage.getItem('mtgOppH') || '42', 10);
      this.oppScale = parseFloat(localStorage.getItem('mtgOppS') || '1');
      const savedStopProfile = localStorage.getItem('mtgStopProfile');
      this.prioMode = [...MTG.PRIO_MODES.map(mode => mode.key), 'auto', 'smart', 'fast'].includes(savedStopProfile)
        ? savedStopProfile : MTG.DEFAULT_PRIO_MODE;
      this.manaMode = localStorage.getItem('mtgManaMode') === 'manual' ? 'manual' : 'auto';
      this.holdNext = false;     // ručni "stani na sljedećem prioritetu"
      this.react = null;         // otvoren prozor za reakciju
      this.actionStageDismissed = new WeakSet();
      this.attackPicker = null;  // legacy state; attack allocation lives in the single combat modal
      this.showStops = false;
      this.renderQueued = false;
      this.imgCache = {};
      this.personaReactionQueue = [];
      this.activePersonaReaction = null;
      this.personaReactionDelayTimer = null;
      this.personaReactionTimer = null;
      this.personaReactionNode = null;
    }

    lastResortSeat(player) { return player ? (player.onlineSeat ?? player.idx) : null; }

    runLastResort(action, opts = {}) {
      try {
        const result = this.game.applyLastResortAction(this.me, action);
        MTG.captureAccountSideAction?.({ type: 'lastResort', action });
        const returnToToolbox = !!(opts.closeSheet && this.sheet && this.sheet.lastResort && this.lastResortActive);
        if (opts.closeSheet) this.sheet = null;
        if (opts.closeZone) this.zoneBrowse = null;
        if (returnToToolbox) this.showJudge = true;
        this.lastResortStatus = { ok: true, text: result.text };
        this.toast(`\u{1F6E0}\uFE0F ${result.text}`);
        this.queueRender();
        return result;
      } catch (error) {
        this.lastResortStatus = { ok: false, text: error.message };
        this.toast(`Last Resort: ${error.message}`);
        return null;
      }
    }

    setLastResortActive(active, openToolbox = true) {
      const next = !!active;
      this.lastResortActive = next;
      this.lastResortConfirm = false;
      if (next) this.lastResortStatus = null;
      this.quickMenuOpen = false;
      this.manualPick = null;
      if (this.game && this.game.setLastResortPaused) this.game.setLastResortPaused(next);
      this.showJudge = next && openToolbox;
      this.toast(next
        ? '\u{1F6E0}\uFE0F Last Resort active. The engine is paused at a safe checkpoint.'
        : '\u25B6 Last Resort closed. The game can continue.');
      this.render();
    }

    makeKeyboardButton(node, label) {
      if (!node || typeof node.onclick !== 'function') return node;
      node.setAttribute('role', 'button');
      node.setAttribute('tabindex', '0');
      node.setAttribute('aria-label', label);
      node.title = label;
      node.onkeydown = event => {
        if (event.target !== node) return;
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        node.click();
      };
      return node;
    }

    // Inspection is presentation-only. Its dismissal must restore the exact
    // waiting question without confirming it or clearing unrelated panels.
    closeCardInspection(options = {}) {
      const sheet = this.sheet;
      if (!sheet) return;
      this.sheet = null;
      if (sheet.lastResort && this.lastResortActive) this.showJudge = true;
      if (sheet.returnZone) this.zoneBrowse = sheet.returnZone;
      if (sheet.playsQuestion && this.actionQuestion() === sheet.playsQuestion) this.quickMenuOpen = 'plays';
      this.render();
      if (sheet.playsQuestion) requestAnimationFrame(() => {
        if (this.actionQuestion() === sheet.playsQuestion) document.querySelector(`[data-inspect-play="${sheet.playIndex}"]`)?.focus();
      });
      if (sheet.returnZoneCard) requestAnimationFrame(() => {
        [...(document.querySelectorAll?.('[data-zone-card]') || [])]
          .find(node => node.dataset.zoneCard === sheet.returnZoneCard)?.focus({preventScroll: true});
      });
      if (sheet.returnReveal) requestAnimationFrame(() => {
        const candidates = document.querySelectorAll?.('[data-reveal-card]') || [];
        const target = options.focusNext ? null : [...candidates].find(node => node.dataset.revealCard === sheet.returnReveal);
        (target || document.querySelector('.libraryrevealnext, .reveal .pbtn.primary'))?.focus({preventScroll: true});
      });
    }

    registerArenaDropTarget(node, target) {
      if (!(this.arenaDragEnabled || this.pending?.battlefieldCombat && this.pending.boardPeek) || !node || !target) return node;
      node._arenaDropTarget = target;
      node.dataset.arenaDrop = '';
      node.dataset.arenaDropKind = target.kind;
      return node;
    }

    arenaCastDragSource(entry) {
      if (!entry || !entry.card || !this.game) return null;
      const g = this.game, card = entry.card;
      const source = { kind: 'cast', card, entry, directTargets: [] };
      if (g.onlinePresentation) { source.directTargets = entry.onlineTargets || []; return source; }
      try {
        const castOpts = { ...(entry.alt || {}) };
        if (entry.from !== undefined && castOpts.from === undefined) castOpts.from = entry.from;
        const definition = g.castDefinition(card, castOpts);
        const cost = g.spellCost(this.me, card, castOpts);
        const specs = g.spellTargetSpecs(card, castOpts, this.me);
        // A single fixed target can be carried through the cast as a verified
        // suggestion. X-dependent and modal target graphs still open the
        // ordinary choices after the drop.
        if (Array.isArray(specs) && specs.length === 1 && !definition.modes && !cost.x) {
          const spec = specs[0];
          const max = spec.count === Infinity ? Infinity : (spec.count ?? 1);
          if (max === 1 && typeof spec.bindOracleContext !== 'function' &&
            typeof spec.dependentFilter !== 'function') {
            source.directTargets = g.legalTargets(spec, card, this.me);
          }
        }
      } catch (error) {
        // A preview is never authority. If a card needs context that is only
        // created during casting, the drop still starts the normal cast flow.
        source.directTargets = [];
      }
      return source;
    }

    arenaLegalAttackTargets(card, pd = this.pending) {
      if (!pd || pd.q.type !== 'attackers' || !pd.q.eligible.includes(card)) return [];
      const g = this.game;
      const raw = g.legalDeclarationAttackTargets
        ? g.legalDeclarationAttackTargets(card)
        : (g.legalAttackTargets ? g.legalAttackTargets(card) : pd.q.attackTargets || pd.q.opponents || []);
      return g.diplomacyAttackTargetsFor
        ? g.diplomacyAttackTargetsFor(card, raw, (pd.q.forced || []).includes(card))
        : raw;
    }

    arenaCanDrop(source, target) {
      const pd = this.pending, q = pd && pd.q;
      if (!source || !target || !q) return false;
      if (source.kind === 'land') {
        return (q.type === 'main' || q.type === 'priority') &&
          (q.lands || []).includes(source.card) && target.kind === 'land-zone';
      }
      if (source.kind === 'cast') {
        const current = (q.casts || []).find(entry => entry === source.entry ||
          entry.card === source.card && entry.alt === source.entry.alt && entry.from === source.entry.from);
        if (!current || !['main', 'priority'].includes(q.type)) return false;
        if (target.kind === 'cast-zone') return true;
        return target.kind === 'entity' && source.directTargets.includes(target.value);
      }
      if (source.kind === 'attacker') {
        return q.type === 'attackers' && q.eligible.includes(source.card) &&
          target.kind === 'entity' && this.arenaLegalAttackTargets(source.card, pd).includes(target.value);
      }
      if (source.kind === 'blocker') {
        const attacker = target.kind === 'entity' ? target.value : null;
        if (q.type !== 'blockers' || !q.potential.includes(source.card) || !q.attackers.includes(attacker)) return false;
        const assigned = this.blockTargets(source.card, pd);
        if (assigned.includes(attacker)) return true;
        if (!this.game.canBlock(source.card, attacker)) return false;
        if (this.game.blockerCapacity(source.card) > 1 && assigned.length >= this.game.blockerCapacity(source.card)) return false;
        return this.blockAssignments(pd).filter(pair => pair.attacker === attacker).length < this.game.blockerBounds(attacker).max;
      }
      return false;
    }

    arenaDropAt(clientX, clientY, source) {
      let node = document.elementFromPoint(clientX, clientY);
      while (node && node !== document.documentElement) {
        const target = node._arenaDropTarget;
        if (target) {
          if (this.arenaCanDrop(source, target)) return { node, target, valid: true };
          // A card/player/Stack object under the pointer is an intentional
          // semantic target. Do not silently reinterpret an illegal target as
          // empty battlefield space behind it.
          if (target.kind === 'entity') return { node, target, valid: false };
        }
        node = node.parentElement;
      }
      return null;
    }

    arenaSourceLabel(source) {
      if (source.kind === 'land') return 'PLAY LAND';
      if (source.kind === 'attacker') return 'ASSIGN ATTACKER';
      if (source.kind === 'blocker') return 'ASSIGN BLOCKER';
      return 'CAST SPELL';
    }

    // A pointer-transparent guide. Both the card and the pointer are measured
    // in viewport pixels, so the SVG keeps its aim at any table zoom.
    arenaDragGuide(node, zoom) {
      const rect = node.getBoundingClientRect();
      const sx = rect.left + rect.width / 2, sy = rect.top + rect.height / 2;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'arena-drag-guide');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('viewBox', `0 0 ${innerWidth} ${innerHeight}`);
      svg.style.width = `${innerWidth / zoom}px`;
      svg.style.height = `${innerHeight / zoom}px`;
      svg.innerHTML = '<path/><path/><g><circle r="13"/><path d="M-12 -7 L0 0 L-12 7 L-8 0 Z"/></g>';
      const [shadow, line, tip] = svg.children;
      document.body.appendChild(svg);
      return {
        move(x, y, hit) {
          const dx = x - sx, dy = y - sy, length = Math.hypot(dx, dy);
          svg.style.visibility = length < 35 ? 'hidden' : 'visible';
          if (length < 35) return;
          const bend = Math.min(.22, 84 / length) * Math.max(-1, Math.min(1, dx / 100));
          const cx = sx + dx / 2 + dy * bend, cy = sy + dy / 2 - dx * bend;
          const path = `M${sx} ${sy} Q${cx} ${cy} ${x} ${y}`;
          shadow.setAttribute('d', path);
          line.setAttribute('d', path);
          tip.setAttribute('transform', `translate(${x} ${y}) rotate(${Math.atan2(y - cy, x - cx) * 180 / Math.PI})`);
          svg.dataset.state = !hit ? 'aim' : hit.valid ? 'ready' : 'invalid';
        },
        remove() { svg.remove(); },
      };
    }

    enableArenaDrag(node, source) {
      const combatDrag = this.pending?.battlefieldCombat && this.pending.boardPeek && ['attacker', 'blocker'].includes(source?.kind);
      if (!(this.arenaDragEnabled || combatDrag) || !node || !source || !source.card) return node;
      node.classList.add('arena-draggable');
      node.dataset.arenaSource = source.kind;
      node.addEventListener('click', event => {
        if (!this._arenaSuppressClickUntil || Date.now() > this._arenaSuppressClickUntil) return;
        const point = this._arenaSuppressClickPoint;
        if (!event.detail || !point || Math.hypot(event.clientX - point.x, event.clientY - point.y) > 16) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      }, true);
      node.addEventListener('pointerdown', down => {
        if (down.button !== 0 || down.isPrimary === false || this.arenaDragState) return;
        const pointerId = down.pointerId;
        const startX = down.clientX, startY = down.clientY;
        let lastX = startX, lastY = startY, active = false, ghost = null, hover = null;
        let holdTimer = null, guide = null, zoom = 1;

        const clearHighlights = () => {
          document.querySelectorAll('.arena-drop-ready, .arena-drop-over')
            .forEach(target => target.classList.remove('arena-drop-ready', 'arena-drop-over'));
        };
        const positionGhost = (x, y) => {
          if (!ghost) return;
          ghost.style.setProperty('--drag-x', `${x / zoom}px`);
          ghost.style.top = `${y / zoom}px`;
          ghost.classList.toggle('near-right', x > innerWidth - 250 * zoom);
          ghost.classList.toggle('near-top', y < 105 * zoom);
          const hit = this.arenaDropAt(x, y, source);
          guide.move(x, y, hit);
          if (hover && hover !== hit?.node) hover.classList.remove('arena-drop-over');
          hover = hit && hit.valid ? hit.node : null;
          if (hover) hover.classList.add('arena-drop-over');
          ghost.classList.toggle('invalid', !!hit && !hit.valid);
        };
        const activate = () => {
          if (active || this.arenaDragState) return;
          active = true;
          this.arenaDragState = { source, node };
          this._arenaSuppressHoverUntil = Date.now() + 1000;
          this.hideCardPreview?.();
          node.classList.add('arena-dragging-source');
          document.body.classList.add('arena-direct-dragging');
          zoom = this.viewportZoom(document.body);
          guide = this.arenaDragGuide(node, zoom);
          ghost = el('div', 'arena-drag-ghost');
          ghost.setAttribute('aria-hidden', 'true');
          const label = source.card.faceDown ? 'Face-down card' : source.card.name.split(' // ')[0];
          ghost.innerHTML = `${cardArtHTML(source.card)}<span><small>${this.arenaSourceLabel(source)}</small><b>${esc(label)}</b></span>`;
          document.body.appendChild(ghost);
          document.querySelectorAll('[data-arena-drop]').forEach(targetNode => {
            if (this.arenaCanDrop(source, targetNode._arenaDropTarget)) targetNode.classList.add('arena-drop-ready');
          });
          positionGhost(lastX, lastY);
        };
        const cleanup = () => {
          if (holdTimer) clearTimeout(holdTimer);
          window.removeEventListener('pointermove', move, true);
          window.removeEventListener('pointerup', up, true);
          window.removeEventListener('pointercancel', cancel, true);
          window.removeEventListener('blur', cleanup);
          clearHighlights();
          node.classList.remove('arena-dragging-source');
          document.body.classList.remove('arena-direct-dragging');
          if (ghost) ghost.remove();
          guide?.remove();
          if (this.arenaDragState && this.arenaDragState.node === node) this.arenaDragState = null;
        };
        const move = event => {
          if (event.pointerId !== pointerId) return;
          lastX = event.clientX; lastY = event.clientY;
          const distance = Math.hypot(lastX - startX, lastY - startY);
          if (!active && down.pointerType !== 'touch' && distance >= 7) activate();
          if (!active && down.pointerType === 'touch' && distance > 12) { cleanup(); return; }
          if (!active) return;
          if (event.cancelable) event.preventDefault();
          positionGhost(lastX, lastY);
        };
        const up = event => {
          if (event.pointerId !== pointerId) return;
          const hit = active ? this.arenaDropAt(event.clientX, event.clientY, source) : null;
          if (active) {
            this._arenaSuppressClickUntil = Date.now() + 350;
            this._arenaSuppressClickPoint = { x: event.clientX, y: event.clientY };
            this._arenaSuppressHoverUntil = Date.now() + 650;
            const suppressCompatibilityClick = click => {
              document.removeEventListener('click', suppressCompatibilityClick, true);
              // Only the synthetic click at the drop point belongs to this
              // gesture. A quick click on Clear/Confirm must still work.
              if (!click.detail || Math.hypot(click.clientX - event.clientX, click.clientY - event.clientY) > 16) return;
              click.preventDefault();
              click.stopImmediatePropagation();
            };
            document.addEventListener('click', suppressCompatibilityClick, true);
            setTimeout(() => document.removeEventListener('click', suppressCompatibilityClick, true), 350);
            event.preventDefault();
            event.stopPropagation();
          }
          cleanup();
          // A card you dropped continues from where you let go (motion.js).
          if (hit && hit.valid) U.noteCardDrop?.(source.card.iid, event.clientX, event.clientY);
          if (hit && hit.valid) this.performArenaDrop(source, hit.target);
          else if (active) this.toast('That is not a legal drop. Nothing changed.');
        };
        const cancel = event => { if (event.pointerId === pointerId) cleanup(); };
        window.addEventListener('pointermove', move, true);
        window.addEventListener('pointerup', up, true);
        window.addEventListener('pointercancel', cancel, true);
        window.addEventListener('blur', cleanup);
        if (down.pointerType === 'touch') holdTimer = setTimeout(activate, 180);
      });
      return node;
    }

    performArenaDrop(source, target) {
      if (!this.arenaCanDrop(source, target)) {
        this.toast('That is no longer a legal drop. Nothing changed.');
        return;
      }
      if (source.kind === 'land') {
        this.toast(`Played ${source.card.name} by drag.`);
        this.resolvePending({ kind: 'land', card: source.card });
        return;
      }
      if (source.kind === 'cast') {
        const quickTarget = target.kind === 'entity' ? target.value : null;
        this.toast(quickTarget
          ? `Casting ${source.card.name} → ${quickTarget.name || quickTarget.card?.name || 'Stack target'}.`
          : `Casting ${source.card.name} by drag.`);
        this.resolvePending({
          kind: 'cast', card: source.card, alt: source.entry.alt, from: source.entry.from,
          ...(quickTarget ? { quickTarget } : {}),
        });
        return;
      }
      if (source.kind === 'attacker') {
        this.assignAttackerTo(source.card, target.value);
        return;
      }
      if (source.kind === 'blocker') this.assignBlocker(source.card, target.value);
    }

    // Jedno mjesto koje imenuje aktivaciju: card sheet i priority prozor moraju
    // pisati isto (Ninjutsu, Cycling, Plot, sposobnost iz groblja/ruke…).
    activationLabel(entry) {
      if (!entry) return 'Activate';
      const card = entry.card, def = card && card.def || {};
      if (entry.turnFaceUp || entry.manaAbility) return entry.label || 'Activate';
      if (entry.handAbility) return (entry.handAbilityOverride || def.handAbility)?.label || 'Ability from your hand';
      if (entry.gyAbility) return ((entry.gyAbilityOverride || def.gyAbility) || {}).label || 'Ability from your graveyard';
      if (entry.cycling) return entry.label || 'Cycling';
      if (entry.plot) return `Plot ${U.costStr(U.parseCost(def.plot))}`;
      if (entry.foretell) return 'Foretell ' + (entry.foretellCost || '{2}');
      if (entry.ninjutsu) return `${def.c1719CommanderNinjutsu || card?.zone === 'command' ? 'Commander ninjutsu' : 'Ninjutsu'} ${entry.ninjutsuCost || ''}`.trim();
      if (entry.suspend) return `Suspend ${U.costStr(U.parseCost(def.suspend.cost))} — exile with ${def.suspend.n} time counters`;
      if (entry.equip !== undefined) return `Equip ${U.costStr(U.parseCost(def.equip))}`;
      if (entry.crew) {
        const crew = this.game.vehicleCrewCost(card);
        return crew === undefined ? 'Crew' : `Crew ${crew}`;
      }
      return entry.label || (entry.ability && entry.ability.label) || 'Activate';
    }

    // The engine's action list remains authoritative. Explain common reasons
    // for an unavailable token action without enabling it here.
    tokenActivationHint(card, ability) {
      const g=this.game, p=this.me, cost=ability.cost || {};
      if (g.format!=='standard' || !card.isToken || card.isCopyOf) return '';
      if (card.cur.abilitiesDisabled || card.cur.activationDisabled) return 'abilities disabled';
      if (ability.sorcery && (g.turnPlayer!==p || !['main1','main2'].includes(g.phase))) return 'use during your main phase';
      if (ability.sorcery && g.stack.length) return 'wait for the stack to clear';
      if (cost.tap && card.tapped) return 'already tapped';
      if (cost.tap && card.is('Creature') && card.sick && !card.kw('haste')) return 'summoning sickness';
      if (cost.sacSelf && !g.canSacrificeCost(card)) return 'cannot be sacrificed';
      if (ability.targets?.length===1 && !ability.targets[0].upTo && ability.targets[0].min!==0 &&
          !g.legalTargets(ability.targets[0],card,p).length)
        return card.hasSub('Map') ? 'needs a creature you control that can be targeted' : 'no legal target';
      if (typeof cost.mana==='string' &&
          !g.canPayMana(p,g.abilityManaCost(p,card,cost.mana,{ability}),{card,isAbility:true,ability}))
        return 'not enough mana';
      return '';
    }

    // ---------- controller protocol ----------
    get pending() { return this.pendings && this.pendings.length ? this.pendings[this.pendings.length - 1] : null; }
    set pending(v) {
      this.pendings = this.pendings || [];
      if (v === null) this.pendings.pop();
      else this.pendings.push(v);
    }

    actionQuestion() {
      const pending = this.pending;
      if (pending) return ['main', 'priority'].includes(pending.q.type) ? pending.q : null;
      return this.react?.q?.type === 'priority' ? this.react.q : null;
    }

    // Both the card sheet and the list of plays describe the same route.
    // Price a spell for its caster, who may be playing an opponent's card.
    castLabel(g, entry) {
      const { card, alt, from } = entry;
      const cost = entry.onlineCost || g.spellCost(this.me, card, { ...alt, from: alt?.from ?? from });
      let label = alt ? (alt.adventure ? `Adventure: ${alt.name} ${U.costStr(U.parseCost(alt.cost || ''))}` : (alt.label || 'Alternative cost')) : `Cast ${U.costStr(cost)}`;
      if (from === 'library') label = `Cast from top ${U.costStr(cost)}`;
      if (from === 'command') label += ' (commander)';
      if (from === 'graveyard') label += ' (from graveyard)';
      if (from === 'exile') label = alt?.foretell
        ? `Play from exile · Foretell ${U.costStr(cost)}${alt.zkForetellGranted ? ' (Ethereal Valkyrie)' : ''}`
        : 'Play from exile' + (alt?.free ? ' (free)' : alt?.label ? ` · ${alt.label}` : '');
      if (card.meta?.preparedBy) label = `Cast prepared · ${card.name} ${U.costStr(cost)}`;
      return label;
    }

    submitAction(action, expectedQuestion = this.actionQuestion()) {
      if (!expectedQuestion || this.actionQuestion() !== expectedQuestion) return;
      this.sheet = null;
      if (!this.pending) this.takeReactWindow();
      this.resolvePending(action);
    }

    controllerFor(p) {
      const ui = this;
      if (p.game && this.game === p.game) this.bindDecisionWaits(p.game);
      const controller = {
        decide(g, q) {
          return new Promise(resolve => {
            // auto-handling for smoothness
            const auto = ui.autoAnswer(g, q);
            if (auto !== undefined) { resolve(auto); return; }
            // "auto" mod: ne blokiraj — daj kratak prozor sa dugmetom REAGUJ
            if (ui.openReactWindow(g, q, resolve)) return;
            ui.focusDecisionView();
            ui.pendings = ui.pendings || [];
            ui.pendings.push({ q, resolve, sel: [], assigns: new Map(), mode: null });
            ui.render();
            if (!ui.accountReplay) MTG.audio?.prompt?.(g, q, () => !ui.accountReplay && ui.pending?.q === q);
            ui.scrollPromptIntoView();
          });
        },
      };
      MTG.C1516?.uiControllers.set(controller,ui);
      MTG.C1516?.uiControllers.set(p,ui);
      return controller;
    }

    autoAnswer(g, q) {
      if (q.type === 'threatAlert') return undefined;   // uvijek pauziraj i pokaži kartu
      if (this.arenaDragEnabled && q.type === 'chooseTargets' && q.max === 1 &&
        q.quickTarget && (q.candidates || []).includes(q.quickTarget)) return [q.quickTarget];
      // "Accept all": jedan klik pusti cijelu bujicu tokena i kopija koja
      // slijedi u istom potezu (Leitmotif Composer i slični prave po jedan
      // reveal na svaki spell). Vrijedi samo za taj potez.
      if (q.type === 'cardReveal' && !q.libraryReveal && this.acceptAllReveals === g.turnNo) return null;
      if (q.type === 'priority') {
        // ručni HOLD: staje tačno jednom, u bilo kom modu
        if (this.holdNext) { this.holdNext = false; this._forceStop = true; return undefined; }
        const mode = this.prioMode || MTG.DEFAULT_PRIO_MODE;
        if (q.autoPass ? q.autoPass[mode] : MTG.autoPassPolicy(mode, g, q, this.me)) return { kind: 'pass' };
      }
      return undefined;
    }

    focusDecisionView() {
      this.mobileView = 'mine';
      this.utilityDrawerOpen = false;
      // A Live decision may arrive between two clicks inside Settings.
      // Leave the player's controls open and reveal the unanswered question
      // when they return. Action menus still belong to the previous question.
      if (this.liveSession && [true, 'audio', 'backgrounds', 'playmats', 'cardbacks'].includes(this.quickMenuOpen)) return;
      if (this.quickMenuOpen !== 'report' || !this.problemReportDraft) this.quickMenuOpen = false;
    }

    // ---------- prozor za reakciju (auto mod) ----------
    // BEZ odbrojavanja: prozor se otvara samo kad zaista imaš šta odigrati, i
    // čeka tebe. Igra nastavlja tek kad klikneš REAGUJ ili Pusti.
    openReactWindow(g, q, resolve, render = true) {
      if (q.type !== 'priority') return false;
      if (this._forceStop) { this._forceStop = false; return false; }   // ručni HOLD → pravi prompt
      if (!['end', 'combat', 'auto', 'smart'].includes(this.prioMode || MTG.DEFAULT_PRIO_MODE)) return false;
      // sigurnosno: ako je nekim čudom već otvoren prozor, zatvori ga (pusti dalje)
      if (this.react) this.skipReactWindow();
      this.focusDecisionView();
      this.react = { q, resolve };
      if (render) this.render();
      return true;
    }
    takeReactWindow() {
      const w = this.react;
      if (!w) return;
      this.react = null;
      this.focusDecisionView();
      this.pendings = this.pendings || [];
      this.pendings.push({ q: w.q, resolve: w.resolve, sel: [], assigns: new Map(), mode: null });
      this.render();
    }
    skipReactWindow() {
      const w = this.react;
      if (!w) return;
      this.react = null;
      w.resolve({ kind: 'pass' });
      this.render();
    }

    resolvePending(val) {
      const pd = this.pendings && this.pendings.pop();
      if (!pd) return;
      this.sheet = null;
      this.attackPicker = null;
      pd.resolve(val);
      this.render();
    }

    // razriješi TAČNO ODREĐENU odluku (ne nužno onu na vrhu niza)
    resolvePendingEntry(pd, val) {
      if (!pd) return;
      const i = (this.pendings || []).indexOf(pd);
      if (i < 0) return;
      this.pendings.splice(i, 1);
      this.sheet = null;
      this.attackPicker = null;
      pd.resolve(val);
      this.render();
    }

    scrollPromptIntoView() { }

    bindDecisionWaits(game) {
      if (!game || game._simulation || game.onlinePresentation || decisionWaitViews.get(game) === this) return;
      decisionWaitViews.set(game, this);
      game.uiHooks = game.uiHooks || {};
      if (typeof document !== 'undefined' && typeof performance !== 'undefined' && !game.uiHooks.priorityFrame) {
        let lastFrame = performance.now();
        game.uiHooks.priorityFrame = current => {
          if (current !== game || decisionWaitViews.get(game)?.game !== game || document.hidden) return;
          const now = performance.now();
          if (now - lastFrame < 72) return;
          // A task boundary lets input and paint through, without blocking
          // the game on a future animation frame in a background tab.
          return new Promise(resolve => setTimeout(() => { lastFrame = performance.now(); resolve(); }, 0));
        };
      }
      game.uiHooks.decisionWait = (phase, currentGame, playerOrToken, question) => {
        if (currentGame !== game || currentGame._simulation) return;
        const waits = decisionWaits.get(game) || [];
        let token;
        if (phase === 'begin') {
          if (this.game !== game) return;
          token = {player: playerOrToken, question};
          waits.push(token); decisionWaits.set(game, waits);
        } else {
          const index = waits.indexOf(playerOrToken);
          if (index >= 0) waits.splice(index, 1);
          if (!waits.length) decisionWaits.delete(game);
        }
        // This observer has no rules authority. A view failure must leave the
        // same answer/error and the exact engine continuation intact.
        if (this.game === game && (typeof window === 'undefined' || !window._ui || window._ui === this)) {
          try { this.queueRender(); } catch { /* The normal view can be retried. */ }
        }
        return token;
      };
    }

    decisionWaitDescription(question) {
      const q = question || {};
      if (q.type === 'chooseOption' && ['chooseType', 'creatureType'].includes(q.aiHint?.kind)) return 'Choose a creature type.';
      if (q.type === 'chooseCards' && q.aiHint?.kind === 'ninjutsuReturn') return 'Choose an unblocked attacker to return.';
      if (q.type === 'chooseX' && q.allocation?.kind === 'damage') return 'Assign damage to the selected targets.';
      if (q.type === 'effectReview' && q.effectKind === 'resolutionRecap') return 'Review the result, then Proceed.';
      if (q.type === 'cardReveal' && q.libraryReveal) return q.revealStage === 'start'
        ? 'Reveal the next card from the library.' : 'Review the revealed card, then continue.';
      return ({
        main: 'Choose your next main-phase action.', priority: 'Choose a response or Proceed.',
        mulligan: 'Keep your opening hand or mulligan.', bottomCards: 'Choose cards to put on the bottom.',
        chooseTargets: 'Choose targets and confirm.', choosePlayer: 'Choose a player.',
        chooseCards: 'Choose cards and confirm.', chooseOption: 'Choose an option.',
        chooseMulti: 'Choose the options to use.', chooseX: 'Choose a number.',
        chooseManaSources: 'Choose mana sources for this payment.',
        attackers: 'Choose attackers and defenders, then confirm.', blockers: 'Choose blockers, then confirm.',
        orderTriggers: 'Choose the order of triggered abilities.', scry: 'Choose which cards stay on top.',
        cardReveal: 'Review the shown cards, then Proceed.', combatReview: 'Review the declared attack, then Proceed.',
        effectReview: 'Review the announced effect, then Proceed.', threatAlert: 'Review the announced action, then Proceed.',
        diplomacyReview: 'Review the offer, then make your choice.', manualResolve: 'Finish the manual effect, then confirm.',
      })[q.type] || 'A player decision is waiting.';
    }

    waitStatus(game = this.game) {
      const state = (kind, title, detail = '', player = null, questionType = null) => ({
        kind, title, detail, playerId: player?.idx ?? null, playerName: player?.name || null, questionType,
      });
      if (!game) return state('idle', 'No game is open.');
      if (game.gameOver && !this.liveSession?.awaitingMatchResult) return state('complete', 'The game is over.');
      if (this.fatalError) return state('paused', 'The game has stopped.', 'Download a debug snapshot or return to the main menu.');
      if (game.lastResortPaused) return state('paused', 'Last Resort is paused.', 'Close Last Resort to continue.');
      // A turn-control effect temporarily makes ui.me the subject seat. The
      // registered local human and routed chooser still own the decision.
      const viewer = game.players?.find(player => !player.isAI && MTG.C1516?.uiControllers.get(player) === this) || this.me;
      const chooser = question => game.players?.find(player => player.idx === question.c1516ControlledBy && !player.lost) || viewer;
      if (this.pending) return state('human', 'Waiting for you', this.decisionWaitDescription(this.pending.q), chooser(this.pending.q), this.pending.q.type);
      if (this.react) return state('human', 'Waiting for you', 'Choose whether to respond or Proceed.', chooser(this.react.q), 'priority');
      if (this.liveSession?.awaitingMatchResult) return state('resolution', 'Waiting for final reviews', 'The result will appear when the host finishes the match.');
      if (this.accountReplay) return state('replay', 'Restoring your saved game', `${this.accountReplay.current} / ${this.accountReplay.total} recorded actions.`);
      const resolving = game.c1516Resolving;
      const source = resolving?.card || resolving?.srcCard || resolving?.ctx?.src;
      const resolutionName = source?.faceDown ? 'a face-down spell or ability'
        : resolving?.name || game._resolutionRecap?.name || 'the current effect';
      const resolution = game._stackResolutionDepth || resolving ? `Resolving ${resolutionName}.` : '';
      const wait = decisionWaits.get(game)?.at(-1);
      if (wait && wait.player !== viewer) return state('player', `Waiting for ${wait.player.name}`,
        `${this.decisionWaitDescription(wait.question)}${resolution ? ` ${resolution}` : ''}`, wait.player, wait.question.type);
      if (wait) return state('applying', 'Applying your choice', resolution, viewer, wait.question.type);
      if (resolution) return state('resolution', resolutionName ? `Resolving ${resolutionName}` : 'Resolving an effect');
      if (game._placingTriggers?.length) return state('triggers', 'Putting triggered abilities on the stack.');
      const holder = game.priorityState?.holder;
      if (holder) return state('priority', `${holder === this.me ? 'You have' : `${holder.name} has`} priority.`, '', holder, 'priority');
      return state('between', 'Between decisions', `${game.turnPlayer?.name ? `${game.turnPlayer.name} · ` : ''}${this.phaseName(game)}`);
    }

    renderWaitStatus(game, detail = false) {
      const status = this.waitStatus(game);
      const node = el('div', 'waitownership', `<strong>${esc(status.title)}</strong>${detail && status.detail ? `<span>${esc(status.detail)}</span>` : ''}`);
      node.dataset.testid = 'wait-status'; node.dataset.waitKind = status.kind;
      node.setAttribute('role', 'status'); node.setAttribute('aria-live', 'polite'); node.setAttribute('aria-atomic', 'true');
      return node;
    }

    // ---------- rendering ----------
    // Only a run of untargeted, matching triggers can fold into the wait
    // bar. Inspecting the stack still builds the complete list in order.
    automaticTriggerStack(g) {
      if (!g || g.gameOver || this.pending || this.react || this.holdNext || this.liveSession) return false;
      const top = g.stack?.at(-1);
      if (!MTG.triggerSeries?.(top) || !top.ctx.triggerBatch.id) return false;
      return g.stack.every(so => so.kind === 'trigger' && so.ctrl === top.ctrl && !so.isCopy &&
        so.name === top.name && so.ctx?.triggerBatch?.id === top.ctx.triggerBatch.id &&
        !so.ctx.targets?.length && !so.targets?.length && so.mode === top.mode);
    }

    // Refresh the position in place during automatic passes, so a busy
    // stack cannot force hundreds of identical card/layout rebuilds. Only
    // coalesce queued paints, never a direct interaction or decision.
    updateTriggerProgress() {
      const view = this._triggerSeriesDisplay, g = this.game;
      if (!view || this.pending || this.react || this.holdNext || this.liveSession ||
          this.quickMenuOpen || this.sheet ||
          g !== view.game || !view.meter.isConnected || performance.now() - view.paintedAt >= 340 ||
          !view.folded || !this.automaticTriggerStack(g)) return false;
      const top = g.stack.at(-1);
      if (top?.ctx?.triggerBatch?.id !== view.id || top.ctrl !== view.ctrl) return false;
      const series = MTG.triggerSeries(top);
      if (!series || series.total !== view.meter.max || series.position === series.total) return false;
      if (view.meter.value !== series.position) {
        view.meter.value = series.position;
        view.label.textContent = `Trigger ${series.position} / ${series.total}`;
        const title = document.querySelector('#game .ct-stack-title');
        const counter = document.querySelector('#game .utilitybutton[data-utility="table"] > b');
        const tab = document.querySelector('#game .mobileviewtab[data-view="stack"] > span');
        if (title) title.textContent = `Stack · ${g.stack.length}`;
        if (counter) counter.textContent = String(g.stack.length);
        if (tab) tab.textContent = `STACK ${g.stack.length}`;
        if (this.utilityDrawerOpen || this.mobileView === 'stack') {
          const list = document.querySelector('#game .sidebar .stacklist');
          if (list && this.sidebarTab === 'table') {
            if (list.childElementCount < g.stack.length) return false;
            while (list.childElementCount > g.stack.length) list.firstElementChild.remove();
            const count = document.querySelector('#game .sidebar .stackpanel .sidecount');
            if (count) count.textContent = String(g.stack.length);
          }
        }
      }
      return true;
    }

    queueRender() {
      if (this.renderQueued) return;
      this.renderQueued = true;
      const ticket = this._queuedRender = { game: this.game };
      requestAnimationFrame(() => {
        // A synchronous interaction already painted the newest state. Its
        // older frame must not rebuild the controls again on pointer-up.
        if (this._queuedRender !== ticket) return;
        this.renderQueued = false;
        this._queuedRender = null;
        if (this.game !== ticket.game) return;
        if (typeof window !== 'undefined' && window._ui && window._ui !== this) return;
        if (!this.updateTriggerProgress()) this.render();
      });
    }

    // When an interactive subtree changes, keep its decoded art. Stable
    // regions stay connected; this pool belongs only to the replaced region
    // so image reuse cannot pull a picture out of an unchanged card.
    captureRenderedImages(root) {
      const pool = new Map();
      for (const image of root.querySelectorAll('img[src]')) {
        const key = image.getAttribute('src');
        if (!key) continue;
        if (!pool.has(key)) pool.set(key, []);
        pool.get(key).push(image);
      }
      return pool;
    }

    reuseRenderedImages(root, pool) {
      if (!pool || !pool.size) return;
      for (const fresh of Array.from(root.querySelectorAll('img[src]'))) {
        const key = fresh.getAttribute('src');
        const matches = key && pool.get(key);
        const existing = matches && matches.shift();
        if (!existing) continue;
        for (const attr of Array.from(existing.attributes)) {
          if (!fresh.hasAttribute(attr.name)) existing.removeAttribute(attr.name);
        }
        for (const attr of Array.from(fresh.attributes)) {
          if (existing.getAttribute(attr.name) !== attr.value) existing.setAttribute(attr.name, attr.value);
        }
        existing.onerror = fresh.onerror;
        existing.onload = fresh.onload;
        fresh.replaceWith(existing);
      }
    }

    stackObjectTargets(so) {
      const groups = so && (so.targets || so.ctx && so.ctx.targets) || [];
      return (Array.isArray(groups) ? groups : [groups]).flat(Infinity).filter(Boolean);
    }

    stackObjectSource(so) {
      return so && (so.card || so.srcCard || so.ctx && so.ctx.src) || null;
    }

    stackDisplayName(so) {
      if (!so) return 'Effect';
      const source = this.stackObjectSource(so);
      const base = source && source.name || so.name || 'Effect';
      return so.isCopy ? `${base} — COPY #${so.copyIndex || '?'}` : (so.name || base);
    }

    stackTargetSummary(so) {
      const targets = this.stackObjectTargets(so);
      if (!targets.length) return 'No targets';
      return targets.map(target => {
        if (target instanceof MTG.Player) return target === this.me ? 'You' : target.name;
        if (target && target.kind && target.card) return `${target.card.name} on stack`;
        if (target instanceof MTG.CardInst && target.faceDown && !this.canLookFaceDown(target)) return 'Face-down permanent';
        return target.name || target.card && target.card.name || 'Stack object';
      }).join(' · ');
    }

    stackTargetAmount(so, target) {
      const division = so && (so.damageDivision || so.ctx && so.ctx.damageDivision) || [];
      const damage = division.find(entry => target instanceof MTG.Player
        ? entry.playerIdx === target.idx
        : entry.iid === target.iid);
      if (damage) return `${damage.n} DAMAGE`;
      const counters = so && (so.counterDistribution || so.ctx && so.ctx.counterDistribution) || [];
      const counter = counters.find(entry => entry.iid === target.iid);
      return counter ? `${counter.n} COUNTER${counter.n === 1 ? '' : 'S'}` : '';
    }

    poisonCount(p) {
      const amount = Number(p && p.poison);
      return Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
    }

    // Presentation-only life band: tints a low public life total.
    lifeBandClass(p) {
      const life = Number(p && p.life);
      if (!Number.isFinite(life) || life > 10) return '';
      return life <= 5 ? ' life-low life-critical' : ' life-low';
    }

    poisonBadge(p) {
      const amount = this.poisonCount(p);
      if (!amount) return '';
      const danger = amount >= 8;
      const remaining = Math.max(0, 10 - amount);
      const detail = `${amount} poison counter${amount === 1 ? '' : 's'}. 10 poison counters = loss.` +
        (danger && remaining ? ` ${remaining} more to the loss threshold.` : '');
      return `<span class="poisonbadge${danger ? ' danger' : ''}${amount >= 10 ? ' lethal' : ''}" role="img" aria-label="${detail}" title="${detail}">` +
        `<span aria-hidden="true">☠</span><b>${amount}<i>/10</i></b><small>POISON</small></span>`;
    }

    energyBadge(p) {
      const n=p?.counters?.energy||0;
      return n?`<span class="poisonbadge energybadge" role="img" aria-label="${n} energy counters" title="${n} energy counters"><span aria-hidden="true">ϟ</span><b>${n}</b><small>ENERGY</small></span>`:'';
    }

    experienceBadge(p) {
      const n=p?.counters?.experience||0;
      return n?`<span class="poisonbadge energybadge experiencebadge" role="img" aria-label="${n} experience counters" title="${n} experience counters"><span aria-hidden="true">✦</span><b>${n}</b><small>EXPERIENCE</small></span>`:'';
    }

    radBadge(p) {
      const n = Number(p?.counters?.rad);
      return Number.isFinite(n) && n > 0 ? `<span class="poisonbadge radbadge" role="img" aria-label="${n} rad counters" title="At your precombat main phase, mill this many cards. Lose 1 life and remove 1 rad counter for each nonland milled."><span aria-hidden="true">☢</span><b>${n}</b><small>RAD</small></span>` : '';
    }

    dungeonButton(p, always = false) {
      if (!always && !p.afcDungeon && !p.afcCompletedDungeons && !U.deckDungeonCards(MTG.DECKS[p.deckName]).length) return null;
      const room = p.afcDungeon && MTG.AFC?.dungeons[p.afcDungeon.key]?.rooms[p.afcDungeon.room];
      const button = el('button', 'dungeonbadge', `🗺 <span>${esc(room?.name || 'Dungeons')}</span>`);
      button.type = 'button';
      button.setAttribute('aria-label', `Open ${p === this.me ? 'your' : p.name + "'s"} dungeon map${room ? ': ' + room.name : ''}`);
      button.title = 'View all dungeon rooms, paths, and progress';
      button.onclick = event => { event.stopPropagation(); this.dungeonPanel = { player: p }; this.render(); };
      return button;
    }

    renderDungeonPanel() {
      const panel = this.dungeonPanel;
      if (!panel) return null;
      const overlay = el('div', 'overlay dungeonoverlay');
      const modal = el('div', 'modal dungeonmodal');
      modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', `${panel.player.name}: dungeon maps and progress`);
      const header = el('div', 'dungeonpanelhead', `<div><small>ROOMS &amp; ROUTES</small><h2>${esc(panel.player === this.me ? 'Your dungeons' : panel.player.name + "'s dungeons")}</h2></div>`);
      const close = el('button', 'pbtn', 'Close'); close.type = 'button';
      const dismiss = () => { this.dungeonPanel = null; this.render(); };
      close.onclick = dismiss; header.appendChild(close); modal.appendChild(header);
      modal.appendChild(U.renderDungeonExplorer({ player: panel.player, selectedKey: panel.key, onTab: key => { panel.key = key; },
        rulesOpen: panel.rulesOpen, onRules: open => { panel.rulesOpen = open; } }));
      overlay.appendChild(modal);
      overlay.onclick = event => { if (event.target === overlay) dismiss(); };
      return overlay;
    }

    // Public, currently relevant player state that would otherwise be easy to
    // lose in the game log. Keep this presentation-only: it reads the same
    // card/player metadata used by the rules engine and never exposes secret
    // choices such as Stalking Leonin's hidden opponent.
    playerStatusEffects(g, p) {
      if (g.onlinePresentation) return p.presentation.statusEffects || [];
      const effects = [];
      const seen = new Set();
      const add = effect => {
        if (!effect || seen.has(effect.key)) return;
        seen.add(effect.key);
        effects.push(effect);
      };
      const colorName = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', C: 'Colorless' };
      const words = value => String(value || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());

      if(p.counters?.ticket)add({key:'tickets-v87',kind:'counter',icon:'🎟',label:'Ticket counters',detail:`${p.counters.ticket} tickets available for ability and power/toughness stickers.`,duration:'Tickets remain until spent.'});
      if((p.availableStickerSheetsV87||[]).length)add({key:'stickers-v87',kind:'choice',icon:'★',label:'Available sticker sheets',detail:p.availableStickerSheetsV87.join(' · '),duration:'Three sheets selected at random before the game.'});
      if(p.companionV87)add({key:'companion-v87',kind:'choice',icon:'✦',label:'Companion: '+p.companionV87.name,detail:'Pay {3} as a sorcery to put your companion into your hand.',duration:'One special action per game.'});
      if(p.counters?.energy)add({key:'energy',kind:'counter',icon:'ϟ',label:'Energy counters',detail:`${p.counters.energy} energy available to spend.`,duration:'Counters remain until an effect removes them.'});
      if(p.counters?.experience)add({key:'experience',kind:'counter',icon:'✦',label:'Experience counters',detail:`${p.counters.experience} experience counters.`,duration:'Remain when your commander leaves the battlefield.'});
      if(p.counters?.rad > 0)add({key:'rad',kind:'counter',icon:'☢',label:'Rad counters',detail:`${p.counters.rad} rad counters. At the beginning of your precombat main phase, mill that many cards. For each nonland milled, lose 1 life and remove 1 rad counter.`,duration:'Counters remain until radiation or another effect removes them.'});
      const poison = this.poisonCount(p);
      if (poison) add({
        key: 'poison', kind: 'counter', icon: '☠', label: 'Poison counters',
        detail: `${poison}/10 poison counters. 10 poison counters = loss.` +
          (poison < 10 ? ` ${10 - poison} more to the loss threshold.` : ''),
        duration: 'Counters remain until an effect removes them.',
      });
      if (g.monarch === p) add({
        key: 'monarch', kind: 'role', icon: '♛', label: 'Monarch',
        detail: g.monarchSince && g.monarchSince.turn !== undefined
          ? `Held since turn ${g.monarchSince.turn}` : 'Current table role',
        duration: 'Until another player takes the crown',
      });
      if(g.initiative===p)add({key:'initiative',kind:'role',icon:'⚑',label:'Initiative',detail:'Venture into Undercity at the beginning of your upkeep.',duration:'An opponent takes it by dealing combat damage to you.'});
      if (p.afcDungeon) {
        const dungeon=MTG.AFC?.dungeons[p.afcDungeon.key],room=dungeon?.rooms[p.afcDungeon.room];
        if(dungeon&&room)add({key:'dungeon',kind:'role',icon:'🗝',label:dungeon.name,detail:'Current room: '+room.name+'. '+(U.dungeonGuide(p.afcDungeon.key)?.effects[p.afcDungeon.room]||'')+' Next: '+(room.next.map(key=>dungeon.rooms[key].name).join(' or ')||'final room — completion pending')+'.',duration:'Open the dungeon map to see every route.'});
      }
      if(p.afcCompletedDungeons)add({key:'completed-dungeons',kind:'role',icon:'✓',label:'Completed dungeons',detail:String(p.afcCompletedDungeons)+' dungeon(s) completed.',duration:'For the rest of the game'});
      if (p.cityBlessing) add({
        key: 'city-blessing', kind: 'role', icon: '☀', label: "City's Blessing",
        detail: 'This player has ascended.', duration: 'For the rest of the game',
      });
      if (p.noMaxHandForever) add({
        key: 'no-max-hand', kind: 'effect', icon: '∞', label: 'No maximum hand size',
        detail: 'A lasting player effect is active.', duration: 'For the rest of the game',
      });

      for (const [index, emblem] of (p.emblems || []).entries()) {
        const ring = !!emblem.ring;
        add({
          key: `emblem:${index}:${emblem.name || (ring ? 'ring' : 'emblem')}`,
          kind: 'emblem', icon: ring ? '💍' : '◆',
          label: ring ? `The Ring — Level ${emblem.level || 0}` : (emblem.name || 'Emblem'),
          detail: ring ? 'Ring abilities remain active and cumulative.' : 'An emblem effect is active.',
          duration: 'For the rest of the game',
        });
      }

      const battlefield = typeof g.bf === 'function' ? g.bf() : (g.battlefield || []);
      for (const card of battlefield.filter(candidate => candidate && candidate.ctrl === p && !candidate.phasedOut)) {
        const meta = card.meta || {};
        const source = card.name || 'Permanent';
        const sourceKey = card.iid === undefined ? source : card.iid;
        const addChoice = (key, label, value, detail) => {
          if (value === undefined || value === null || value === '') return;
          add({
            key: `choice:${sourceKey}:${key}`, kind: 'choice', icon: '✦',
            label, detail: detail || String(value), source,
            duration: 'While this permanent remains on the battlefield',
          });
        };
        addChoice('creature-type', 'Chosen creature type', MTG.oracleChosenSubtypeV16?.(card) || meta.chosenType);
        const chosenColor = meta.oracleChosenColor || meta.chosenColor;
        addChoice('color', 'Chosen color', chosenColor, colorName[chosenColor] || words(chosenColor));
        addChoice('thriving-color', 'Chosen color', meta.thrivingColor, colorName[meta.thrivingColor] || words(meta.thrivingColor));
        addChoice('siege-mode', 'Chosen mode', meta.siegeMode, words(meta.siegeMode));
        if (Number.isFinite(meta.level)) addChoice('class-level', 'Class level', meta.level, `Level ${meta.level}`);
        if (Array.isArray(meta.unlocked) && meta.unlocked.length) {
          addChoice('unlocked-rooms', meta.unlocked.length === 1 ? 'Unlocked room' : 'Unlocked rooms',
            meta.unlocked.join('|'), meta.unlocked.map(words).join(' · '));
        }
      }

      const playerEffectLabels = {
        chooseBlocksFor: 'Chooses how opponents block',
        mustAttack: 'Must attack if able',
        cantAttackPlayer: 'Attack restriction',
        preventToPlayer: 'All damage prevented',
        preventCombatToPlayer: 'Combat damage prevented',
        preventNextToPlayer: 'Next damage prevented and reflected',
        redirectAllDamage: 'Damage redirected',
        comeuppance: 'Comeuppance shield',
        tokenDouble: 'Token creation doubled',
      };
      for (const [index, effect] of (g.untilEffects || []).entries()) {
        if (!effect || effect.who !== p || !playerEffectLabels[effect.kind]) continue;
        const source = effect.sourceCard || (effect.srcIid && typeof g.byIid === 'function' ? g.byIid(effect.srcIid) : null);
        add({
          key: `temporary:${index}:${effect.kind}`, kind: 'temporary', icon: '⛨',
          label: playerEffectLabels[effect.kind],
          detail: source && source.name ? `Source: ${source.name}` : 'A public player effect is active.',
          source: source && source.name || undefined,
          duration: effect.expires === 'eot' ? 'Until end of turn' : 'Until its stated condition ends',
        });
      }

      if (g.diplomacy && g.diplomacy.enabled && typeof g.diplomacyView === 'function') {
        const view = g.diplomacyView(p);
        for (const contract of (view.activeContracts || [])) add({
          key: `agreement:${contract.id}`, kind: 'agreement', icon: '🤝',
          label: `Agreement #${contract.id}`,
          detail: (contract.clauses || []).filter(clause => clause.state === 'active').map(clause => clause.label).join(' · ') || 'Public agreement active',
          duration: 'Until the listed clauses expire or are completed',
        });
      }
      return effects;
    }

    renderStackTargetFlow(so, opts = {}) {
      if (!so) return null;
      const compact = !!opts.compact;
      const includeSource = opts.includeSource !== false;
      const targets = this.stackObjectTargets(so);
      const maxTargets = opts.maxTargets || (compact ? 4 : 12);
      const shown = targets.slice(0, maxTargets);
      const flow = el('div', 'stacktargetflow' + (compact ? ' compact' : '') + (so.isCopy ? ' copy' : ''));
      flow.dataset.copyIndex = so.isCopy ? String(so.copyIndex || '') : '';

      if (includeSource) {
        const source = this.stackObjectSource(so);
        const sourceCard = source && source.card || source;
        const sourceBox = el('div', 'stackflowsource');
        if (sourceCard && sourceCard.name) {
          if (!sourceCard.faceDown) sourceBox.dataset.cname = sourceCard.name;
          sourceBox.insertAdjacentHTML('beforeend', cardArtHTML(sourceCard));
          if (so.kind === 'spell' && !so.isCopy && so.card === sourceCard) sourceBox.dataset.stackIid = String(sourceCard.iid);
        }
        const copyLabel = so.isCopy ? `SPELL COPY #${so.copyIndex || '?'}` : (so.kind || 'effect').toUpperCase();
        const sourceText = el('div');
        sourceText.innerHTML = `<small>${esc(copyLabel)}</small><b>${esc(sourceCard && sourceCard.name || so.name || 'Effect')}</b>`;
        if (so.copySource && so.copySource.name) sourceText.innerHTML += `<em>Created by ${esc(so.copySource.name)}</em>`;
        else if (so.isCopy && so.copyRoot) sourceText.innerHTML += `<em>Copied from the original spell</em>`;
        sourceBox.appendChild(sourceText);
        flow.appendChild(sourceBox);
        flow.appendChild(el('div', 'stackflowarrow', '<span></span><b>targets</b>'));
      }

      const targetWrap = el('div', 'stackflowtargets');
      if (!shown.length) {
        targetWrap.appendChild(el('div', 'stackflownone', 'NO TARGETS'));
      }
      shown.forEach((target, index) => {
        const stackTarget = target && target.kind && target.card ? target.card : null;
        const targetCard = stackTarget || (target instanceof MTG.CardInst ? target : null);
        const hidden = targetCard && targetCard.faceDown && !this.canLookFaceDown(targetCard);
        const name = target instanceof MTG.Player
          ? (target === this.me ? 'YOU' : target.name)
          : hidden ? 'Face-down permanent' : targetCard && targetCard.name || target.name || 'Stack object';
        const targetBox = el('div', 'stackflowtarget' + (target === this.me ? ' human' : '') + (hidden ? ' hidden' : ''));
        targetBox.dataset.targetName = name;
        targetBox.appendChild(el('span', 'stackflowtargetn', String(index + 1)));
        if (target instanceof MTG.Player) {
          targetBox.appendChild(el('div', 'stackflowplayer', `<b>${String(target.idx + 1).padStart(2, '0')}</b><span>PLAYER</span>`));
        } else if (targetCard) {
          targetBox.insertAdjacentHTML('beforeend', cardArtHTML(targetCard.faceDown && !hidden ? this.visibleFaceDownDef(targetCard) : targetCard, '', hidden));
        } else targetBox.appendChild(el('div', 'stackflowplayer', '<b>◇</b><span>STACK</span>'));
        const info = el('div', 'stackflowtargetinfo');
        const amount = this.stackTargetAmount(so, target);
        const owner = target instanceof MTG.Player
          ? `${target.life} LIFE`
          : target && target.ctrl ? target.ctrl.name : target && target.kind ? 'ON THE STACK' : '';
        info.innerHTML = `<b>${esc(name)}</b><small>${esc(amount || owner || 'LOCKED TARGET')}</small>`;
        targetBox.appendChild(info);
        targetWrap.appendChild(targetBox);
      });
      if (targets.length > shown.length) targetWrap.appendChild(el('div', 'stackflowmore', `+${targets.length - shown.length}`));
      flow.appendChild(targetWrap);
      return flow;
    }

    clearGameOverTransients() {
      U.clearSpellStage?.();
      this.clearPersonaReactions();
      document.querySelectorAll([
        '.battlefieldarrival', '.turnbanner', '.monarchannouncement',
        '.diplomacyannouncement', '.effectnoticestack', '.spellcopynoticestack', '.effectcalloutlayer',
        '.gamefxlayer', '.personareaction', '.spotbar', '.toastmsg',
      ].join(',')).forEach(node => node.remove());
    }

    render() {
      if (this.retired) return;
      if (this._dockedPreview) this.hideCardPreview?.();
      this.renderQueued = false;
      this._queuedRender = null;
      this._triggerSeriesDisplay = null;
      try {
        this.liveSession?.prepareRender();
        U.trackTableTurn?.(this.game);
        if (this.game) this.bindDecisionWaits(this.game);
        this.renderArena();
        this.liveSession?.renderControls();
        U.syncTableCompass?.(this);
        this.syncCommandPalette?.();
        this.clearRenderRecovery();
        return true;
      } catch (error) {
        // A failed view must not reject the human decision promise or unwind
        // an engine action that is already waiting for that exact decision.
        this.renderError = error;
        try { this.showRenderRecovery(error); }
        catch (recoveryError) { console.error('Could not display view recovery', recoveryError); }
        return false;
      }
    }

    showRenderRecovery(error) {
      if (!document.body || !document.createElement) return;
      const message = this.renderRecoveryDiagnostics(this.game, error)?.message || 'Unknown view error';
      const waiting = !this.fatalError && !!(this.pending || this.react);
      const copy = this.fatalError
        ? 'The game has stopped. Retry the view to see the error, or download a debug snapshot.'
        : waiting ? 'Your decision is still waiting. Retry the view, then make your choice.'
          : 'Retry the view to see the current table.';
      if (this.renderRecoveryOverlay?.isConnected) {
        this.renderRecoveryCopy.textContent = copy;
        this.renderRecoveryDetails.textContent = message;
        return;
      }
      // Use plain DOM here: card rendering, localization and the normal
      // dialog helpers may themselves be the source of the presentation error.
      const node = (tag, cls, text) => {
        const element = document.createElement(tag);
        if (cls) element.className = cls;
        if (text !== undefined) element.textContent = text;
        return element;
      };
      const overlay = node('div', 'overlay dark renderrecoveryov');
      overlay.setAttribute('data-testid', 'view-recovery');
      const dialog = node('section', 'modal renderrecovery');
      dialog.setAttribute('role', 'alertdialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-label', 'Table view recovery');
      dialog.appendChild(node('h2', 'mtitle', 'The table view could not be shown'));
      this.renderRecoveryCopy = node('p', 'renderrecoverycopy', copy);
      this.renderRecoveryCopy.id = 'view-recovery-description';
      dialog.setAttribute('aria-describedby', this.renderRecoveryCopy.id);
      dialog.appendChild(this.renderRecoveryCopy);
      const actions = node('div', 'renderrecoveryactions');
      const retry = node('button', 'pbtn primary', 'Retry view');
      retry.type = 'button';
      retry.setAttribute('data-testid', 'retry-view');
      retry.onclick = () => this.render();
      actions.appendChild(retry);
      if (this.game) {
        const debug = node('button', 'pbtn', 'Download debug snapshot');
        debug.type = 'button';
        debug.onclick = () => {
          try { this.downloadDebugSnapshot(this.game); }
          catch (downloadError) { this.showRenderRecovery(downloadError); }
        };
        actions.appendChild(debug);
      }
      dialog.appendChild(actions);
      const details = node('details', 'renderrecoverydetails');
      details.appendChild(node('summary', '', 'Error details'));
      this.renderRecoveryDetails = node('pre', '', message);
      details.appendChild(this.renderRecoveryDetails);
      dialog.appendChild(details);
      overlay.appendChild(dialog);
      overlay.addEventListener('keydown', event => {
        // Recovery owns keyboard input; stale arena shortcuts cannot answer
        // the engine decision while its view is unavailable.
        event.stopPropagation();
        if (event.key !== 'Tab') return;
        const controls = [...dialog.querySelectorAll('button, summary')];
        const first = controls[0], last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      });
      const arena = document.querySelector('#game');
      if (arena) {
        this.renderRecoveryArena = {node: arena, inert: arena.inert, ariaHidden: arena.getAttribute('aria-hidden'),
          focus: document.activeElement, question: this.pending?.q || this.react?.q};
        arena.inert = true;
        arena.setAttribute('aria-hidden', 'true');
      }
      this.renderRecoveryOverlay = overlay;
      document.body.appendChild(overlay);
      retry.focus({preventScroll: true});
    }

    clearRenderRecovery() {
      const overlay = this.renderRecoveryOverlay;
      const restoreFocus = overlay?.isConnected && (overlay.contains(document.activeElement) || document.activeElement === document.body);
      overlay?.remove();
      const arena = this.renderRecoveryArena;
      if (arena) {
        arena.node.inert = arena.inert;
        if (arena.ariaHidden === null) arena.node.removeAttribute('aria-hidden');
        else arena.node.setAttribute('aria-hidden', arena.ariaHidden);
      }
      this.renderRecoveryOverlay = null;
      this.renderRecoveryArena = null;
      this.renderRecoveryCopy = null;
      this.renderRecoveryDetails = null;
      this.renderError = null;
      if (restoreFocus && arena?.node.isConnected) this.restoreRenderRecoveryFocus(arena);
    }

    restoreRenderRecoveryFocus(arena) {
      const root = arena.node, previous = arena.focus;
      if (root.inert) {
        // An existing outer dialog may have made the arena inert before the
        // failure. Keep it inert and return focus to that dialog if possible.
        if (previous?.isConnected && !root.contains(previous)) previous.focus?.({preventScroll: true});
        return;
      }
      const question = this.pending?.q || this.react?.q;
      const surface = this.fatalError ? root.querySelector('.fatalrecovery')
        : this.pending ? root.querySelector('.overlay .modal, .overlay .sheet, .reveal') || root.querySelector('.promptbar')
          : this.react ? root.querySelector('.actionstage, .promptbar.reacting') : null;
      const retained = previous?.isConnected && !previous.disabled && question === arena.question &&
        surface?.contains(previous) ? previous : null;
      const target = retained || surface?.querySelector('input:not(:disabled), textarea:not(:disabled), select:not(:disabled)') ||
        surface?.querySelector('button:not(:disabled), [tabindex="0"]');
      target?.focus({preventScroll: true});
    }

    renderRecoveryDiagnostics(g, error = this.renderError) {
      if (!error) return null;
      const names = new Set();
      const hide = card => {
        for (const definition of [card, card?.meta?.faceDownDef, card?.meta?.characteristicOriginalDef,
          ...(card?.oracleFaces?.faces || []).map(face => face.def)])
          if (definition?.name) names.add(definition.name);
      };
      for (const player of (g?.players || [])) for (const zone of ['hand', 'library', 'exile'])
        for (const card of (player[zone] || [])) hide(card);
      for (const card of (g?.battlefield || [])) if (card.faceDown) hide(card);
      let message = String(error.message || error);
      for (const name of [...names].sort((a, b) => b.length - a.length)) message = message.split(name).join('[private card]');
      return {kind: 'presentation', name: ['Error', 'TypeError', 'ReferenceError', 'RangeError', 'SyntaxError'].includes(error.name)
        ? error.name : 'Error', message: message.slice(0, 2000), decisionType: this.pending?.q.type || this.react?.q.type || null};
    }

    renderArena() {
      const g = this.game;
      if (!g) return;
      if (this.fatalError || g.gameOver) this.closeCommandPalette?.();
      if (this.sheet?.searchItem && !U.searchableCards(g, this.me).some(item => U.sameSearchCard(item, this.sheet.searchItem))) {
        this.sheet = null;
      }
      const liveRoot = $('#game');
      if (!liveRoot) return;
      // Remove only our temporary accessibility attributes before comparing
      // retained arena nodes. The new owner is applied in this same render.
      U.clearDialogOwnership?.(liveRoot);
      // Compose offscreen, including Command Table, before touching the arena.
      const root = liveRoot.cloneNode(false);
      // Završni rezultat je jedina blokirajuća informacija nakon kraja meča.
      // Commander intro, Monarch banner ili activity notice sa pobjedničkog
      // poteza ne smiju ga još nekoliko sekundi prekrivati iznad #game roota.
      if (g.gameOver) this.clearGameOverTransients();
      // set of my cards with available activations (for ⚙ badges)
      this.actable = new Set();
      const actionQ = this.actionQuestion();
      if (actionQ) {
        for (const a of (actionQ.acts || [])) this.actable.add(a.card.iid);
      }
      root.dataset.phase = g.phase || 'idle';
      root.classList.toggle('standard-table', !!this.standardMatch);
      root.classList.toggle('human-turn', g.turnPlayer === this.me);
      root.classList.toggle('ai-turn', !!(g.turnPlayer && g.turnPlayer.isAI));
      root.classList.toggle('combat-phase', g.phase === 'combat');
      root.classList.toggle('last-resort-active', this.lastResortActive);
      root.classList.toggle('arena-drag-enabled', this.arenaDragEnabled);
      root.dataset.handSize = this.handSize;
      root.classList.toggle('prism-hand', this.foil === 'prism' && !this.liveSession && !g.onlinePresentation);
      this.applyArenaBackground?.(root);
      root.classList.toggle('sidebar-open', this.utilityDrawerOpen);
      root.dataset.mobileView = this.mobileView;
      root.style.setProperty('--arena-turn-accent', g.turnPlayer === this.me ? '#d3974c' : '#778f63');
      // V3 koristi utility drawer: battlefield uvijek dobija punu širinu.
      root.classList.toggle('nosidebar', !this.utilityDrawerOpen);
      root.appendChild(this.renderTopbar(g));
      const systemStatus = this.renderSystemStatus();
      if (systemStatus) root.appendChild(systemStatus);
      // action ticker — zadnji log
      const last = g.log.length ? g.log[g.log.length - 1] : null;
      if (last) {
        const tick = el('div', 'ticker', `» ${esc(last.msg)}`);
        tick.onclick = () => { this.showLog = true; this.render(); };
        if (this.hasCombatReplay?.(g)) {
          const replay = el('button', 'duel-replay-open', '↺ Replay combat');
          replay.type = 'button';
          replay.title = 'Review the most recent combat';
          replay.onclick = event => { event.stopPropagation(); this.replayLastCombat(); };
          tick.prepend(replay);
        }
        root.appendChild(tick);
      }
      root.appendChild(this.renderMobileViewTabs(g));
      root.appendChild(this.renderOpponents(g));
      root.appendChild(this.renderCenter(g));
      root.appendChild(this.renderMyBoard(g));
      root.appendChild(this.renderPromptBar(g));
      const handView = this.renderHand(g);
      root.classList.toggle('empty-hand', handView.classList.contains('is-empty'));
      root.appendChild(handView);
      root.appendChild(this.renderSidebar(g));
      root.appendChild(this.renderUtilityRail(g));
      this.initHoverPreview();
      this.initKeys();
      // Only the top inspection surface is interactive. The engine question
      // remains pending underneath and reappears when this surface closes.
      const inspection = this.dungeonPanel ? this.renderDungeonPanel()
        : this.sheet ? this.renderCardSheet(g)
        : this.zoneBrowse ? this.renderZoneBrowser(g)
        : this.playerSheet ? this.renderPlayerSheet(g)
        : this.lastResortConfirm ? this.renderLastResortConfirm()
        : this.quickMenuOpen ? this.renderQuickMenu(g)
        : this.showStops ? this.renderStopSettings(g)
        : this.showJudge ? this.renderJudge(g)
        : this.showHelp ? this.renderHelp(g)
        : this.showLog ? this.renderLog(g) : null;
      if (inspection) root.appendChild(inspection);
      const reveal = inspection ? null : this.renderRevealPopup(g);
      if (reveal) root.appendChild(reveal);
      const diplomacyModal = inspection ? null : this.renderDiplomacyModal(g);
      const modal = inspection ? null : diplomacyModal || this.renderAttackersModal(g) || this.renderBlockersModal(g) || this.renderDecisionModal(g);
      // stack popup stoji na sredini, pa se sklanja kad je otvoren bilo koji drugi
      // overlay — inače bi se preklapali baš na istom mjestu
      const blocked = !!modal || !!reveal || !!this.sheet || !!this.playerSheet || !!this.zoneBrowse ||
        this.showLog || this.showHelp || this.showJudge || this.showStops || this.quickMenuOpen || this.lastResortConfirm || this.dungeonPanel;
      const stage = blocked ? null : this.renderActionStage(g);
      if (stage) root.appendChild(stage);
      const sp = blocked ? null : this.renderStackPopup(g);
      if (sp && !stage) root.appendChild(sp);
      if (modal) {
        // Opening and combat decisions can cover the rail. Keep history in
        // reach without turning a secondary control into the default answer.
        if (this.soloUndo && (this.undoState().canRedo || ['mulligan','bottomCards'].includes(this.pending?.q.type))) {
          const footer = modal.querySelector('.decision-footer');
          const history = footer && this.renderUndoControls(true);
          if (history) footer.before(history);
        }
        root.appendChild(modal);
      }
      // Game-over overlay se sklanja dok je otvoren log/zona/sheet — inače je
      // prekrivao "View log" i igra je izgledala zamrznuto na kraju partije.
      const gameOverHidden = !!inspection || this.showLog || this.sheet || this.playerSheet || this.zoneBrowse ||
        g._resolutionRecap || this.pending?.q.effectKind === 'resolutionRecap' || this.liveSession?.awaitingMatchResult;
      if (g.gameOver && !gameOverHidden) root.appendChild(this.renderGameOver(g));
      // An eliminated seat is not a finished match: the remaining players keep
      // going, so the human gets an explicit way out instead of being stuck.
      else if (!g.gameOver && this.me && this.me.lost && !gameOverHidden && !this.eliminationDismissed) {
        root.appendChild(this.renderEliminated(g));
      }
      if (this.fatalError) root.appendChild(this.renderFatalRecovery(g));
      this.renderCommandTable?.(g, root);
      if (this.turnTrial) U.markTrialTarget(this,g,root);
      U.renderSoloInsignia?.(this, g, root);
      U.localizeTree(root);
      U.iconizeLead?.(root, '.promptbar .ptext, .promptbar .pbtn, .actionstagetarget, .stackpoptargetsummary, .sitargets, .stackinlinegoal, .threattargets, .sidetitle');
      // Entrance motion belongs
      // to a surface's first appearance only: a dialog, prompt bar or popup
      // that shows the same content as in the previous rebuild is marked
      // settled and keeps still instead of fading in again.
      const settledKeys = new Set();
      root.querySelectorAll('.overlay, .quickmenuov, .modal, .sheet, .promptbar, .stackpop, .actionstage').forEach(node => {
        const heading = node.querySelector('h1, h2, h3, .mtitle, .sheettitle, .ptext, .stagetitle');
        const key = `${node.className}|${node.dataset.seriesId || ((heading || node).textContent || '').trim().slice(0, 96)}`;
        if (this.settledKeys && this.settledKeys.has(key)) node.classList.add('settled');
        settledKeys.add(key);
      });
      this.settledKeys = settledKeys;
      // Keep the phase stable on retained nodes; changing the inherited delay
      // on every render would jump their running animations.
      if (!this._arenaRenderContext) root.style.setProperty('--fx-phase', `-${Math.round(performance.now() % 3600000)}ms`);
      const context = [g, this.me, this.pending, this.pending?.q, this.react, this.react?.q, this.arenaDragEnabled, this.handSort, this.sheet?.card, this.playerSheet, this.zoneBrowse, this.showJudge, this.lastResortPlayerSeat, this.manualPick, ...(this.pendings || [])];
      const previous = this._arenaRenderContext;
      const surfaces = [g, this.me, this.pending, this.pending?.q, this.react, this.arenaDragEnabled, this.handSort, this.showJudge, this.lastResortPlayerSeat];
      // What the table shows now; playMotion below moves it to what it becomes.
      this.captureMotion?.(liveRoot);
      U.commitArenaRender(liveRoot, root, {
        sameGame: !!previous && previous[0] === g && previous[1] === this.me,
        retain: !!previous && previous.length === context.length && context.every((value, index) => previous[index] === value),
        retainSurfaces: !!this._arenaSurfaceContext && surfaces.every((value, index) => this._arenaSurfaceContext[index] === value),
        live: !!this.liveSession,
        captureImages: node => this.captureRenderedImages(node),
        reuseImages: (node, images) => this.reuseRenderedImages(node, images),
      });
      const seriesView = this._triggerSeriesDisplay;
      if (seriesView && !seriesView.meter.isConnected) {
        const track = liveRoot.querySelector('.trigger-series');
        if (track) {
          seriesView.meter = track.querySelector('progress');
          seriesView.label = track.querySelector('span');
        } else this._triggerSeriesDisplay = null;
      }
      this._arenaRenderContext = context;
      this._arenaSurfaceContext = surfaces;
      liveRoot.querySelectorAll('.overlay, .quickmenuov, .revealwrap, .logpanel').forEach(overlay => {
        if (this.quickMenuOpen === 'report' && this.problemReportDraft && overlay._problemReportDraft !== this.problemReportDraft) return;
        const dialog = overlay.matches('.logpanel') ? overlay : overlay.querySelector('.modal, .sheet, .quickmenu, .reveal');
        if (dialog) U.enhanceDialog(overlay, dialog, {
          initialFocus: overlay.matches('.revealwrap') || dialog.dataset.decisionType === 'mulligan'
            ? dialog.querySelector('.pbtn.primary') : undefined,
        });
      });
      U.syncDialogOwnership?.(liveRoot);
      this.fitBattlefieldLanes(liveRoot);
      this.initLaneFit();
      this.syncZoneEffects(g);
      this.playMotion?.(liveRoot);
    }

    // Cards that change zone without crossing the battlefield (impulse exile
    // from the library, discard, mill, graveyard hate, returns to hand) used to
    // leave no trace beyond a log line. Every render compares each player's
    // hand, graveyard and exile with the previous render and flies the new
    // arrivals from their old zone to the new one as card ghosts.
    syncZoneEffects(g) {
      const prev = this._zoneSnapshot;
      const snapshot = {
        game: g,
        battlefield: new Set(g.bf().map(card => card.iid)),
        stack: new Set(g.stack.map(so => so.card && so.card.iid).filter(Boolean)),
        players: new Map(),
      };
      for (const p of g.players) {
        snapshot.players.set(p, {
          hand: new Set(p.hand.map(card => card.iid)),
          graveyard: new Set(p.graveyard.map(card => card.iid)),
          exile: new Set(p.exile.map(card => card.iid)),
          library: new Set(p.library.map(card => card.iid)),
        });
      }
      this._zoneSnapshot = snapshot;
      if (!prev || prev.game !== g || g.gameOver) return;
      const zoneOf = iid => {
        for (const zones of prev.players.values()) {
          for (const zone of ['hand', 'graveyard', 'exile', 'library']) if (zones[zone] && zones[zone].has(iid)) return zone;
        }
        if (prev.battlefield.has(iid)) return 'battlefield';
        if (prev.stack.has(iid)) return 'stack';
        // In no zone at the last render: a spell that was resolving, or a card
        // in the command zone. It was not in a library, so it is not "milled".
        return 'limbo';
      };
      const groups = new Map();
      for (const p of g.players) {
        const was = prev.players.get(p);
        if (!was) continue;
        for (const zone of ['exile', 'graveyard', 'hand']) {
          for (const card of p[zone]) {
            if (was[zone].has(card.iid)) continue;
            const label = this.zoneFlightLabel(zoneOf(card.iid), zone, card);
            if (!label) continue;
            // A discard leaves the hand, even if the card was drawn since the
            // last render. A Live guest cannot see a library: a mill is known
            // from the engine's mark alone.
            const from = label === 'DISCARDED' ? 'hand' : label === 'MILLED' ? 'library' : zoneOf(card.iid);
            const key = `${p.idx}|${from}|${zone}|${label}`;
            if (!groups.has(key)) groups.set(key, { player: p, from, to: zone, label, cards: [] });
            groups.get(key).cards.push(card);
          }
        }
      }
      let delay = 0;
      for (const group of [...groups.values()].slice(0, 6)) {
        this.showZoneFlight(group, delay);
        delay += 160;
      }
    }

    zoneFlightLabel(from, to, card) {
      if (from === to || from === 'battlefield') return null;   // battlefield exits animate from the engine event
      if (card.isToken || card.isCopySpell) return null;
      if (to === 'exile') return card.meta && card.meta.playableBy ? 'EXILED · MAY PLAY' : 'EXILED';
      if (to === 'graveyard') {
        // Two renders can be several moves apart. A land played and sacrificed,
        // or a spell cast and resolved, also goes from hand to graveyard: only
        // the engine's own discard mark makes it a discard.
        if (this.cardWasDiscarded(card)) return 'DISCARDED';
        if (from === 'library' || this.cardWasMilled(card)) return 'MILLED';
        return null;   // a spell resolving from the stack is routine
      }
      if (to === 'hand') return from === 'graveyard' || from === 'exile' ? 'RETURNED TO HAND' : null;
      return null;
    }

    // The engine marks a discarded card with the zone version it got in the
    // graveyard. A later move changes the version, so an old mark never counts.
    cardWasDiscarded(card) {
      const meta = card && card.meta;
      if (!meta || meta._discardedTurn === undefined) return false;
      if (meta._discardedZoneVersion !== undefined) return meta._discardedZoneVersion === card.zoneVersion;
      return meta._discardedTurn === this.game?.turnNo;
    }

    cardWasMilled(card) {
      const meta = card && card.meta;
      return !!meta && meta._milledZoneVersion !== undefined && meta._milledZoneVersion === card.zoneVersion;
    }

    // A zone's place on screen for a card flight. A phone view may hide the
    // zone (another player's seat, your piles behind Combat or Stack): then the
    // player's visible stand-in is used. Null when the player is not on screen.
    zoneFlightAnchor(player, zone) {
      const boxed = node => {
        if (!node) return false;
        const r = node.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
      };
      const node = this.zoneAnchor(player, zone);
      if (boxed(node)) return node;
      const standIn = this.gameEffectPlayerAnchor(player);
      return boxed(standIn) ? standIn : null;
    }

    zoneAnchor(player, zone) {
      if (player === this.me) {
        if (zone === 'hand') return document.querySelector('#game .handwrap, #game .hand');
        if (zone === 'library') return document.querySelector('#game .meinfo .zbtn[data-z="library-top"]');
        if (zone === 'graveyard' || zone === 'exile') return document.querySelector(`#game .meinfo .zbtn[data-z="${zone}"]`);
        if (zone === 'stack' || zone === 'limbo') return document.querySelector('#game .center .stack, #game .stackpop, #game .center');
        return document.querySelector('#game .meinfo');
      }
      const root = document.querySelector(`#game [data-player-id="${player.idx}"]`);
      if (!root) return null;
      if (zone === 'stack' || zone === 'limbo') return document.querySelector('#game .center .stack, #game .stackpop') || root;
      return root.querySelector('.oppmeta') || root.querySelector('.opplife') || root;
    }

    showZoneFlight(group, delay = 0) {
      const { player, from, to, label, cards } = group;
      const layer = this.gameEffectLayer();
      const vp = this.fxViewport();
      const sourceNode = this.zoneFlightAnchor(player, from), destNode = this.zoneFlightAnchor(player, to);
      // Neither end is on screen: a hidden box would put the flight in the
      // screen's corner. The log and the zone counts still carry the move.
      if (!sourceNode && !destNode) return;
      const source = this.fxRect(sourceNode || destNode);
      const dest = this.fxRect(destNode || sourceNode);
      const sx = source ? source.left + source.width / 2 : vp.width / 2;
      const sy = source ? source.top + source.height / 2 : vp.height / 2;
      let ex = dest ? dest.left + dest.width / 2 : sx;
      let ey = dest ? dest.top + dest.height / 2 : sy - 120;
      // Opponent zones share one anchor: drop the ghost into their board strip
      // so the flight still reads as movement.
      if (Math.hypot(ex - sx, ey - sy) < 40) { ex = sx; ey = sy + (player === this.me ? -90 : 90); }
      const shown = cards.slice(0, 3);
      const nameOf = card => card.faceDown ? 'Face-down card' : card.name;
      const fx = el('div', `gamefx-flight to-${to} from-${from}${player === this.me ? ' mine' : ''}`);
      fx.style.left = `${sx}px`;
      fx.style.top = `${sy}px`;
      fx.style.setProperty('--fx-x', `${ex - sx}px`);
      fx.style.setProperty('--fx-y', `${ey - sy}px`);
      fx.style.setProperty('--fx-delay', `${delay}ms`);
      const fan = el('div', 'gamefx-flightcards');
      shown.forEach((card, index) => {
        const item = el('div', 'gamefx-flightcard' + (card.faceDown ? ' facedown' : ''));
        item.style.setProperty('--fan', String(index - (shown.length - 1) / 2));
        if (!card.faceDown) {
          item.insertAdjacentHTML('beforeend', cardArtHTML(card));
        } else U.applyDeckSleeve?.(item, card.owner || player);
        fan.appendChild(item);
      });
      fx.appendChild(fan);
      const names = shown.map(nameOf).join(', ') + (cards.length > shown.length ? ` +${cards.length - shown.length}` : '');
      fx.appendChild(el('div', 'gamefx-flightbadge',
        `<small>${esc(player.name)} · ${esc(label)}${cards.length > 1 ? ` ×${cards.length}` : ''}</small><b>${esc(names)}</b>`));
      layer.appendChild(fx);
      // Keep the name badge on screen: an anchor near the edge would cut it.
      const half = fx.offsetWidth / 2 + 6;
      if (half > 6 && half * 2 <= vp.width) {
        const clamp = x => Math.max(half, Math.min(vp.width - half, x));
        const startX = clamp(sx), endX = clamp(ex);
        fx.style.left = `${startX}px`;
        fx.style.setProperty('--fx-x', `${endX - startX}px`);
      }
      setTimeout(() => fx.remove(), 1600 + delay);
      setTimeout(() => { if (layer && !layer.children.length) layer.remove(); }, 1660 + delay);
    }

    // Copies used to be a small corner notice; the burst puts the copied card
    // in the middle of the table, fans the copies out and names who made them.
    showSpellCopyBurst(event) {
      const spell = event && event.spell;
      if (!spell) return;
      const source = this.stackObjectSource(spell);
      const name = source && source.name || spell.name || 'Spell';
      const byCard = spell.copySource && spell.copySource.name;
      const by = byCard || (spell.ctrl && spell.ctrl.name) || '';
      const state = this._copyBurst;
      if (state && state.name === name && state.node.isConnected) {
        // A second copy of the same spell in the same moment counts up instead of stacking bursts.
        state.count++;
        const small = state.node.querySelector('.gamefx-copylabel small');
        if (small) small.textContent = `SPELL COPIED · ×${state.count}`;
        clearTimeout(state.timer);
        state.timer = setTimeout(() => { state.node.remove(); this._copyBurst = null; }, 1500);
        return;
      }
      const layer = this.gameEffectLayer();
      const vp = this.fxViewport();
      const fx = el('div', 'gamefx-copyburst' + (spell.ctrl === this.me ? ' mine' : ''));
      fx.style.left = `${vp.width / 2}px`;
      fx.style.top = `${Math.max(150, Math.min(vp.height * 0.42, vp.height - 210))}px`;
      const fan = el('div', 'gamefx-copyfan');
      for (let i = 0; i < 3; i++) {
        const item = el('div', 'gamefx-copycard');
        item.style.setProperty('--i', String(i));
        const img = el('img');
        img.src = imgURL(name);
        img.onerror = event => MTG.imgFail(event.currentTarget);
        item.appendChild(img);
        fan.appendChild(item);
      }
      fx.appendChild(fan);
      fx.appendChild(el('div', 'gamefx-copylabel',
        `<small>SPELL COPIED${spell.copyIndex ? ` · COPY #${esc(spell.copyIndex)}` : ''}</small><b>${esc(name)}</b>` +
        (by ? `<em>${esc(byCard ? `created by ${by}` : `copied by ${by}`)}</em>` : '')));
      layer.appendChild(fx);
      const sourceNode = spell.copySource ? this.gameEffectCardAnchor(spell.copySource) : null;
      if (sourceNode) {
        sourceNode.classList.add('fx-copy-source');
        setTimeout(() => sourceNode.classList.remove('fx-copy-source'), 1400);
      }
      const timer = setTimeout(() => { fx.remove(); if (this._copyBurst && this._copyBurst.node === fx) this._copyBurst = null; }, 1700);
      this._copyBurst = { name, count: 1, node: fx, timer };
      setTimeout(() => { if (layer && !layer.children.length) layer.remove(); }, 1760);
    }

    // Battlefield lanes shrink to fit instead of cutting cards off at the edge.
    // Each lane is measured unscaled (its content against the box its clipping
    // ancestors leave visible), then gets the largest CSS zoom at which every
    // card fits in one or more wrapped rows. Below FIT_MIN the lane scrolls.
    fitBattlefieldLanes(root) {
      const host = root || $('#game');
      if (!host || typeof getComputedStyle !== 'function') return;
      if (!window.matchMedia || !window.matchMedia('(min-width: 768px)').matches) return;
      const lanes = [...host.querySelectorAll('.boardlanecards, .oppresourcecards, .manaartifactstrip')];
      if (!lanes.length) return;
      const FIT_MIN = 0.5, STEP = 0.025;
      try {
        for (const lane of lanes) lane.style.zoom = '';
        const plans = [];
        for (const lane of lanes) {
          const kids = [...lane.children].filter(kid => kid.offsetWidth > 0 && kid.offsetHeight > 0);
          if (!kids.length) continue;
          const cs = getComputedStyle(lane);
          const gapX = parseFloat(cs.columnGap) || 0, gapY = parseFloat(cs.rowGap) || 0;
          const cw = Math.max(...kids.map(kid => kid.offsetWidth));
          const ch = Math.max(...kids.map(kid => kid.offsetHeight));
          // Visible box: the lane's rect cut down by every overflow-clipping ancestor.
          const box = lane.getBoundingClientRect();
          let left = box.left, top = box.top, right = box.right, bottom = box.bottom;
          for (let a = lane.parentElement; a && a !== document.body; a = a.parentElement) {
            const o = getComputedStyle(a);
            if (!/hidden|auto|scroll|clip/.test(o.overflow + o.overflowX + o.overflowY)) continue;
            const r = a.getBoundingClientRect();
            left = Math.max(left, r.left); top = Math.max(top, r.top);
            right = Math.min(right, r.right); bottom = Math.min(bottom, r.bottom);
          }
          // Rects are viewport pixels; offsets are lane pixels (body zoom).
          const z0 = this.viewportZoom(lane);
          const W = Math.max(0, right - left) / z0, H = Math.max(0, bottom - top) / z0 - 2;
          if (W <= 0 || H <= 0) continue;
          const n = kids.length;
          let best = null;
          for (let z = 1; z >= FIT_MIN - 1e-9 && best == null; z = Math.round((z - STEP) * 1000) / 1000) {
            const perRow = Math.max(1, Math.floor((W / z + gapX) / (cw + gapX)));
            const rows = Math.ceil(n / perRow);
            if (rows * ch + (rows - 1) * gapY <= H / z) best = z;
          }
          plans.push([lane, best == null ? FIT_MIN : best, H]);
        }
        // Apply after measuring so the layout is read once and written once.
        // Creature and support lanes share one zoom per board so a player's
        // cards stay the same size; the small mana strips scale on their own.
        const boards = new Map();
        const boardOf = lane => lane.classList.contains('boardlanecards') ? (lane.closest('.opprow, .myboard') || host) : lane;
        for (const [lane, z] of plans) {
          const board = boardOf(lane);
          boards.set(board, Math.min(boards.has(board) ? boards.get(board) : 1, z));
        }
        for (const [lane, , H] of plans) {
          const z = boards.get(boardOf(lane));
          lane.style.zoom = z < 0.999 ? String(z) : '';
          // At the floor the rows still overflow: pin the lane to its visible
          // height so the rest scrolls inside it instead of being clipped.
          lane.style.maxHeight = z <= FIT_MIN + 1e-9 ? `${Math.floor(H / z)}px` : '';
        }
      } catch (err) {
        // A layout that cannot be measured (headless tests) keeps the unscaled lanes.
      }
    }

    // The Standard lobby reuses #game, document and window across games.
    listenOnTable(target, type, listener) {
      target.addEventListener(type, listener);
      (this._tableListeners ||= []).push(() => target.removeEventListener(type, listener));
    }

    disposeStandardTable() { this.disposeTable(); }

    // A rewind also replaces the UI while retaining the same document.
    disposeTable() {
      this.retired = true;
      this.soloUndo = null;
      this.closeCommandPalette?.();
      U.closeTableCompass?.(this);
      for (const remove of this._tableListeners || []) remove();
      this._tableListeners = [];
      this._combatLinesCleanup?.();
      this.releaseActionEffects?.();
      U.releaseDeckSleeves?.(this.game);
      if (this._laneFitFrame != null) cancelAnimationFrame(this._laneFitFrame);
      document.getElementById('hoverprev')?.remove();
    }

    initLaneFit() {
      if (this._laneFitInit || typeof window === 'undefined' || !window.addEventListener) return;
      this._laneFitInit = true;
      this.listenOnTable(window, 'resize', () => {
        if (this._laneFitFrame != null) return;
        this._laneFitFrame = requestAnimationFrame(() => { this._laneFitFrame = null; this.fitBattlefieldLanes(); });
      });
    }

    renderSystemStatus() {
      if (!this.syncError) return null;
      const status = el('section', 'systemstatus syncerror');
      status.setAttribute('role', 'alert');
      status.innerHTML = `<span>${U.icon('info')}</span><div><small>LIVE SYNC</small><b>${esc(this.syncError.message)}</b></div>`;
      if (this.syncError.retry) {
        const retry = el('button', 'pbtn', 'Retry sync');
        retry.onclick = () => this.syncError.retry();
        status.appendChild(retry);
      }
      return status;
    }

    setSyncError(message, retry) {
      this.syncError = { message: String(message || 'Live sync is unavailable.'), retry };
      this.render();
    }

    clearSyncError() {
      if (!this.syncError) return;
      this.syncError = null;
      this.render();
    }

    handleFatal(error) {
      this.fatalError = error instanceof Error ? error : new Error(String(error || 'Unknown game error'));
      this.render();
    }

    // Centralni action stage: svaka protivnička nonland karta na stacku dobija
    // puni prikaz i eksplicitni Proceed. Ovo je pregled akcije, odvojen od
    // stop-preseta: čak i profil "samo end step" ne smije sakriti odigranu kartu.
    renderActionStage(g) {
      const pending = this.pending && this.pending.q.type === 'priority' ? this.pending : null;
      const reaction = !pending && this.react && this.react.q.type === 'priority' ? this.react : null;
      const entry = pending || reaction;
      if (!entry) return null;
      const top = g.stack[g.stack.length - 1];
      if (!top || top.ctrl === this.me || this.actionStageDismissed.has(top)) return null;
      const source = top.card || top.srcCard || (top.ctx && top.ctx.src);
      if (!source || source.is && source.is('Land')) return null;

      const q = entry.q;
      const canAct = ((q.casts || []).length + (q.acts || []).length) > 0;
      const kind = top.isCopy
        ? `Spell copy #${top.copyIndex || '?'} on the stack`
        : top.kind === 'spell' ? 'Card on the stack' : top.kind === 'trigger' ? 'Trigger on the stack' : 'Ability on the stack';
      const targetGroups = top.targets || top.ctx && top.ctx.targets || [];
      const targets = targetGroups.flat().filter(Boolean);
      const damageDivision = top.damageDivision || top.ctx && top.ctx.damageDivision || [];
      const dividedTargets = damageDivision.length
        ? (Array.isArray(targetGroups[0]) ? targetGroups[0].filter(Boolean) : targets.slice(0, damageDivision.length))
        : [];
      const damageFor = target => damageDivision.find(entry =>
        target instanceof MTG.Player ? entry.playerIdx === target.idx : entry.iid === target.iid);
      const targetText = targets.length
        ? targets.map((t, index) => {
          const assignment = index < dividedTargets.length ? damageFor(t) : null;
          const name = t instanceof MTG.Player ? t.name : `${t.name}${t.ctrl ? ` (${t.ctrl.name})` : ''}`;
          return assignment ? `${name} — ${assignment.n} damage` : name;
        }).join(', ')
        : 'no target';
      const def = source.def || {};
      const wrap = el('div', 'actionstagewrap');
      const stage = el('div', 'actionstage');
      const art = el('div', 'actionstageart');
      if (!source.faceDown) art.dataset.cname = source.name;
      // Where this spell is shown while it is on the Stack (motion.js).
      if (top.kind === 'spell' && !top.isCopy && top.card) art.dataset.stackIid = String(top.card.iid);
      art.innerHTML = `${cardArtHTML(source)}`;
      stage.appendChild(art);
      const info = el('div', 'actionstageinfo');
      info.appendChild(this.renderWaitStatus(g));
      info.appendChild(el('div', 'actionstageeyebrow', `${esc(kind)} · ${esc(top.ctrl ? top.ctrl.name : '')}`));
      info.appendChild(el('div', 'actionstagename', esc(this.stackDisplayName(top))));
      if (top.isCopy) {
        const copyCause = top.copySource && top.copySource.name
          ? `Created by ${top.copySource.name}`
          : 'Created from the original spell';
        const targetMode = top.targetMode === 'new'
          ? 'NEW TARGETS CHOSEN'
          : top.targetMode === 'forced' ? 'FORCED TARGET' : 'SAME TARGETS RETAINED';
        info.appendChild(el('div', 'actionstagecopyline', `<b>${esc(copyCause)}</b><span>${esc(targetMode)}</span>`));
      }
      info.appendChild(el('div', 'actionstagetype', `${costHTML(def.cost || '')}<span>${esc([...(def.super || []), ...(def.types || [])].join(' '))}${(def.subtypes || []).length ? ' - ' + esc(def.subtypes.join(' ')) : ''}</span>`));
      const creatureSpell = top.kind === 'spell' && source.is && source.is('Creature') &&
        !(top.castOpts && top.castOpts.adventure);
      if (creatureSpell) {
        info.appendChild(el('div', 'actionstagerules',
          `<b>CREATURE SPELL — NOT ON THE BATTLEFIELD YET</b>` +
          `<span>Normal “target creature” removal cannot select it on the Stack. Counter it now, or press Proceed; after it resolves, removal can target it when you receive priority.</span>`));
      }
      // A spell without targets has no map to lock: say so in two words.
      info.appendChild(el('div', 'actionstagetarget', targets.length
        ? `🎯 LOCKED TARGET MAP · ${targets.length} target${targets.length === 1 ? '' : 's'} · ${esc(targetText)}`
        : '🎯 NO TARGETS'));
      const targetFlow = this.renderStackTargetFlow(top);
      if (targetFlow) info.appendChild(targetFlow);
      if (damageDivision.length) {
        const split = el('div', 'actionstagedivision');
        dividedTargets.forEach((target, index) => {
          const assignment = damageFor(target);
          if (!assignment) return;
          split.appendChild(el('div', 'actionstagedamagetarget',
            `<span>${index + 1}</span><b>${esc(target.name)}</b><strong>${assignment.n}<small>damage</small></strong>`));
        });
        info.appendChild(split);
      }
      info.appendChild(el('div', 'actionstageoracle', esc(def.oracle || top.name || '').replace(/\n/g, '<br>')));
      info.appendChild(el('div', 'actionstagestack', `STACK ${g.stack.length} · this action resolves ${g.stack.length === 1 ? 'next' : 'before ' + (g.stack.length - 1) + ' older actions'}`));
      const buttons = el('div', 'actionstagebuttons');
      if (canAct) {
        const respond = el('button', 'pbtn actionrespond', '⚡ Open responses');
        respond.onclick = () => {
          if (reaction ? this.react !== reaction || this.pending : this.pending !== pending) return;
          this.actionStageDismissed.add(top);
          if (reaction) this.takeReactWindow(); else this.render();
        };
        buttons.appendChild(respond);
      }
      const proceed = el('button', 'pbtn primary', 'Proceed ▶');
      proceed.onclick = () => {
        if (reaction ? this.react !== reaction || this.pending : this.pending !== pending) return;
        this.actionStageDismissed.add(top);
        if (reaction) this.skipReactWindow();
        else this.resolvePendingEntry(pending, { kind: 'pass' });
      };
      buttons.appendChild(proceed);
      info.appendChild(buttons);
      stage.appendChild(info);
      wrap.appendChild(stage);
      return wrap;
    }

    // ---------- Karte/tokeni koji ne prolaze kroz stack ----------
    // Isti centar ekrana kao stack popup: vidiš šta je protivnik dobio i sam
    // klikneš Proceed. Landove engine uopšte ne šalje ovamo.
    renderRevealPopup(g) {
      // Traži reveal bilo gdje u nizu odluka, ne samo na vrhu — da ga druga
      // odluka ne može zakloniti i ostaviti igru da visi.
      const list = this.pendings || [];
      let pd = null;
      for (let i = list.length - 1; i >= 0; i--) if (list[i].q.type === 'cardReveal') { pd = list[i]; break; }
      if (!pd) return null;
      if (pd.q.libraryReveal) return this.renderLibraryRevealPopup(pd);
      const cards = pd.q.cards || [];
      if (!cards.length) return null;
      const who = pd.q.ctrl ? pd.q.ctrl.name : '';
      const wrap = el('div', 'stackpopwrap revealwrap');
      const pop = el('div', 'stackpop reveal' + (pd.q.kind === 'clash' ? ' revealclash' : ''));
      const head = el('div', 'stackpophead');
      // Reveals and looks are not battlefield entries: the title says what the
      // popup shows, and a script may name the source ("Gandalf: opponents reveal").
      const title = pd.q.title
        || (pd.q.kind === 'tokens' ? 'Tokens'
          : pd.q.kind === 'clash' ? 'Clash · revealed together'
          : pd.q.kind === 'reveal' ? 'Revealed'
            : pd.q.kind === 'look' ? 'Look'
              : 'Enters the battlefield');
      head.appendChild(el('div', 'stackpoptitle', esc(title)));
      head.appendChild(el('div', 'stackpopn', String(cards.length)));
      pop.appendChild(head);

      const body = el('div', 'stackpopbody');
      // grupiši iste (npr. 8× Soldier) da lista ostane čitljiva
      const groups = new Map();
      for (const c of cards) {
        const k = pd.q.kind === 'clash' ? c.iid : c.name;
        if (!groups.has(k)) groups.set(k, { card: c, n: 0 });
        groups.get(k).n++;
      }
      for (const { card, n } of groups.values()) {
        const it = el('div', 'stackpopitem');
        it.insertAdjacentHTML('beforeend', cardArtHTML(card));
        const info = el('div', 'stackpopinfo');
        info.appendChild(el('div', 'stackpopname', esc(card.name)));
        const pt = card.cur && card.is('Creature') ? ` · ${card.cur.power}/${card.cur.toughness}` : '';
        // Revealed cards may come from several libraries: name each card's owner.
        const from = (['reveal', 'look', 'clash'].includes(pd.q.kind)) && card.owner && card.owner.name ? card.owner.name : who;
        info.appendChild(el('div', 'stackpopsub', esc(from) + (pd.q.kind === 'clash' ? ' · Mana value ' + card.mv : pt)));
        it.appendChild(info);
        if (n > 1) it.appendChild(el('div', 'stackpopidx', '×' + n));
        it.dataset.revealCard = String(card.iid);
        it.onclick = () => {
          if (!(this.pendings || []).includes(pd)) return;
          this.sheet = {card, returnReveal: String(card.iid)}; this.render();
        };
        this.makeKeyboardButton(it, `Inspect ${card.name}`);
        body.appendChild(it);
      }
      pop.appendChild(body);
      if (pd.q.kind === 'clash') pop.appendChild(el('div', 'clashresult', esc(pd.q.clashSummary || 'Compare the revealed mana values.')));
      const foot = el('div', 'stackpopfoot');
      const btn = el('button', 'pbtn primary wide', 'Proceed ▶');
      btn.onclick = () => this.resolvePendingEntry(pd, null);
      foot.appendChild(btn);
      // Veliki stack kopija/tokena inače traži jedan Proceed po svakoj kopiji.
      const acceptAll = el('button', 'pbtn wide revealacceptall', 'Accept all this turn ⏩');
      acceptAll.title = 'Stop asking about tokens and copies entering play for the rest of this turn.';
      acceptAll.onclick = () => {
        if (!(this.pendings || []).includes(pd)) return;
        this.acceptAllReveals = g.turnNo;
        for (const entry of (this.pendings || []).slice()) {
          if (entry.q.type === 'cardReveal' && !entry.q.libraryReveal) this.resolvePendingEntry(entry, null);
        }
      };
      foot.appendChild(acceptAll);
      pop.appendChild(foot);
      wrap.appendChild(pop);
      return wrap;
    }

    // Each question is an engine checkpoint. Only cards already revealed by
    // that checkpoint reach the view; the next card is never preloaded here.
    renderLibraryRevealPopup(pd) {
      const q = pd.q, cards = q.cards || [], starting = q.revealStage === 'start';
      const current = starting ? null : q.card || cards[cards.length - 1];
      const owner = (starting ? q.libraryOwner : current?.owner || q.libraryOwner)?.name || q.ctrl?.name || 'Player';
      const exiling = q.revealAction === 'exile';
      const wrap = el('div', 'stackpopwrap revealwrap libraryrevealwrap');
      const pop = el('section', 'stackpop reveal libraryreveal');
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-modal', 'true');
      pop.setAttribute('aria-label', q.title || 'Library reveal');
      const head = el('div', 'libraryrevealhead');
      head.appendChild(el('div', 'libraryrevealkicker', exiling ? 'Library → Exile' : 'From the library'));
      head.appendChild(el('h2', 'libraryrevealtitle', esc(q.title || 'Library reveal')));
      head.appendChild(el('div', 'libraryrevealowner', esc(owner) + ' · ' + (starting ? (exiling ? 'Top card' : 'Ready to reveal') : `Card ${cards.length}`)));
      pop.appendChild(head);
      const body = el('div', 'libraryrevealbody');
      const stage = el('div', 'libraryrevealstage' + (starting ? ' is-ready' : ''));
      if (current) {
        const art = el('button', 'libraryrevealcard');
        art.type = 'button';
        art.dataset.revealCard = String(current.iid);
        art.setAttribute('aria-label', 'Inspect ' + current.name);
        art.insertAdjacentHTML('beforeend', cardArtHTML(current).replace('loading="lazy"', 'loading="eager"'));
        // A redraw can happen while an image loads or another UI panel opens.
        // Retain elapsed time rather than replaying the entrance on every render.
        pd.libraryRevealStartedAt ??= Date.now();
        const elapsed = Math.max(0, Date.now() - pd.libraryRevealStartedAt);
        if (elapsed < 480) {
          art.classList.add('is-revealing');
          art.style.animationDelay = `-${elapsed}ms`;
        }
        art.onclick = () => {
          if (!(this.pendings || []).includes(pd)) return;
          this.sheet = {card: current, returnReveal: String(current.iid)}; this.render();
        };
        stage.appendChild(art);
      } else {
        const back = el('div', 'libraryrevealback cardback-surface');
        U.applyDeckSleeve?.(back, q.libraryOwner || q.ctrl);
        back.setAttribute('role', 'img');
        back.setAttribute('aria-label', exiling ? 'Unrevealed top card' : 'Unrevealed card');
        stage.appendChild(back);
      }
      body.appendChild(stage);
      const caption = el('div', 'libraryrevealcaption');
      caption.setAttribute('aria-live', 'polite');
      caption.appendChild(el('h3', '', esc(current?.name || 'Ready to reveal')));
      caption.appendChild(el('p', '', esc(q.prompt || (starting
        ? (exiling ? `Exile the top card of ${owner}'s library.` : `Reveal cards from ${owner}'s library.`) : 'Review this card, then continue.'))));
      body.appendChild(caption);
      if (cards.length) {
        const history = el('div', 'libraryrevealhistory');
        history.setAttribute('role', 'list');
        history.setAttribute('aria-label', 'Cards revealed in order');
        cards.forEach((card, index) => {
          const item = el('div', 'libraryrevealhistoryitem');
          item.setAttribute('role', 'listitem');
          const inspect = el('button', 'libraryrevealhistorycard' + (card === current && index === cards.length - 1 ? ' is-current' : ''));
          inspect.type = 'button';
          inspect.dataset.revealCard = String(card.iid);
          inspect.setAttribute('aria-label', `${index + 1}. ${card.name}${card.owner?.name ? ' — ' + card.owner.name : ''}`);
          inspect.title = `${index + 1}. ${card.name}${card.owner?.name ? ' · ' + card.owner.name : ''}`;
          inspect.insertAdjacentHTML('beforeend', cardArtHTML(card));
          inspect.appendChild(el('span', '', String(index + 1)));
          inspect.onclick = () => {
            if (!(this.pendings || []).includes(pd)) return;
            this.sheet = {card, returnReveal: String(card.iid)}; this.render();
          };
          item.appendChild(inspect); history.appendChild(item);
        });
        body.appendChild(history);
      }
      pop.appendChild(body);
      const foot = el('div', 'stackpopfoot libraryrevealfoot');
      const next = el('button', 'pbtn primary wide libraryrevealnext', starting
        ? (exiling ? 'Exile top card' : 'Reveal cards') : 'Continue ▶');
      next.type = 'button';
      next.onclick = () => this.resolvePendingEntry(pd, null);
      foot.appendChild(next);
      pop.appendChild(foot); wrap.appendChild(pop);
      return wrap;
    }

    // ---------- THE STACK: popup na sredini ekrana ----------
    // Iskače sam čim nešto stane na stack i nestaje kad se stack isprazni.
    // Wrapper ne hvata klikove, pa tabla ispod ostaje upotrebljiva.
    renderStackPopup(g) {
      if (!this.stackPopup || !g.stack.length || g.gameOver || this.automaticTriggerStack(g)) return null;
      if (this.stackPopDismissed === g.stack.length) return null;
      if (this.stackPopDismissed && this.stackPopDismissed !== g.stack.length) this.stackPopDismissed = 0;

      const wrap = el('div', 'stackpopwrap');
      const pop = el('div', 'stackpop');
      if (this.stackPopPos) {
        pop.style.position = 'fixed';
        pop.style.left = this.stackPopPos.x + 'px';
        pop.style.top = this.stackPopPos.y + 'px';
      }
      const head = el('div', 'stackpophead');
      head.appendChild(el('div', 'stackpoptitle', 'The Stack'));
      head.appendChild(el('div', 'stackpopn', String(g.stack.length)));
      const x = el('button', 'stackpopx', '✕');
      x.title = 'Hide until the stack changes';
      x.onclick = (e) => { e.stopPropagation(); this.stackPopDismissed = g.stack.length; this.render(); };
      head.appendChild(x);
      pop.appendChild(head);

      const body = el('div', 'stackpopbody');
      const items = g.stack.slice().reverse();   // vrh stacka prvi — prvi se i rješava
      items.forEach((so, i) => {
        const it = el('div', 'stackpopitem' + (so.ctrl === this.me ? ' mine' : '') + (i === 0 ? ' next' : '') + (so.isCopy ? ' copy' : ''));
        const main = el('div', 'stackpopmain');
        const nm = this.stackDisplayName(so);
        const kind = so.kind === 'trigger' ? 'trigger' : so.kind === 'ability' ? 'ability' : 'spell';
        if (so.card) {
          main.insertAdjacentHTML('beforeend', cardArtHTML(so.card));
          if (kind === 'spell' && !so.isCopy) it.dataset.stackIid = String(so.card.iid);
        }
        const info = el('div', 'stackpopinfo');
        info.appendChild(el('div', 'stackpopname', esc(nm)));
        info.appendChild(el('div', 'stackpopsub', `${esc(so.ctrl ? so.ctrl.name : '')} · ${so.isCopy ? `copy #${so.copyIndex || '?'} · ` : ''}${kind}`));
        info.appendChild(el('div', 'stackpoptargetsummary', `🎯 ${esc(this.stackTargetSummary(so))}`));
        main.appendChild(info);
        main.appendChild(el('div', 'stackpopidx', i === 0 ? 'NEXT' : '#' + (items.length - i)));
        it.appendChild(main);
        const targetFlow = this.renderStackTargetFlow(so, { compact: true, includeSource: false, maxTargets: 3 });
        if (targetFlow) it.appendChild(targetFlow);
        let stackItemLabel = `${nm}. Open stack card details.`;
        if (this.markSelectedTarget(it, so)) stackItemLabel = `${nm}. Selected target. Remove this target.`;
        else if (this.isCandidate(so)) {
          it.classList.add('targetable');
          it.onclick = () => this.pickCandidate(so);
          stackItemLabel = `${nm}. Select this spell as a target.`;
        } else if (so.card) it.onclick = () => { this.sheet = { card: so.card, stack: true }; this.render(); };
        this.makeKeyboardButton(it, stackItemLabel);
        body.appendChild(it);
      });
      pop.appendChild(body);
      pop.appendChild(el('div', 'stackpopfoot', 'resolves from top to bottom'));

      // povlačenje popupa (da ne smeta ako stoji preko nečega)
      const onDown = (ev) => {
        if (ev.target.closest('.stackpopx')) return;
        const r = pop.getBoundingClientRect();
        const z = this.viewportZoom(pop);   // viewport px → zoomovani px za left/top
        const sx = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
        const sy = (ev.touches ? ev.touches[0].clientY : ev.clientY) - r.top;
        pop.classList.add('dragging');
        const move = (e2) => {
          const cx = e2.touches ? e2.touches[0].clientX : e2.clientX;
          const cy = e2.touches ? e2.touches[0].clientY : e2.clientY;
          const nx = Math.max(4, Math.min(window.innerWidth - r.width - 4, cx - sx)) / z;
          const ny = Math.max(4, Math.min(window.innerHeight - r.height - 4, cy - sy)) / z;
          this.stackPopPos = { x: nx, y: ny };
          pop.style.position = 'fixed'; pop.style.left = nx + 'px'; pop.style.top = ny + 'px';
          if (e2.cancelable) e2.preventDefault();
        };
        const up = () => {
          pop.classList.remove('dragging');
          window.removeEventListener('mousemove', move);
          window.removeEventListener('mouseup', up);
          window.removeEventListener('touchmove', move);
          window.removeEventListener('touchend', up);
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
        window.addEventListener('touchmove', move, { passive: false });
        window.addEventListener('touchend', up);
      };
      head.addEventListener('mousedown', onDown);
      head.addEventListener('touchstart', onDown, { passive: true });

      wrap.appendChild(pop);
      return wrap;
    }

    // ---------- desktop sidebar: threat panel + tok igre ----------
    renderSidebar(g) {
      const side = el('div', 'sidebar');
      const sidebarAccessible = this.utilityDrawerOpen || this.mobileView === 'stack';
      side.setAttribute('aria-hidden', sidebarAccessible ? 'false' : 'true');
      side.inert = !sidebarAccessible;
      const diplomacyEnabled = !!(g.diplomacy && g.diplomacy.enabled);
      const drawerTitle = this.sidebarTab === 'diplomacy' && diplomacyEnabled
        ? 'Diplomacy & Politics' : this.sidebarTab === 'log' ? 'Game log' : 'Table details';
      const drawerHead = el('div', 'utilitydrawerhead', `<div><span>Arena utility</span><b>${esc(drawerTitle)}</b></div>`);
      if (sidebarAccessible && this.automaticTriggerStack(g)) {
        side.dataset.seriesId = drawerHead.dataset.seriesId = String(g.stack.at(-1).ctx.triggerBatch.id);
      }
      const close = el('button', 'utilitydrawerclose', '×');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close table details');
      close.onclick = () => {
        this.utilityDrawerOpen = false;
        if (this.mobileView === 'stack') this.mobileView = 'mine';
        this.render();
      };
      drawerHead.appendChild(close);
      side.appendChild(drawerHead);
      if (this.sidebarTab === 'diplomacy' && diplomacyEnabled) {
        side.appendChild(this.renderDiplomacyPanel(g));
        return side;
      }
      if (this.sidebarTab === 'log') {
        side.appendChild(this.renderSidebarLog(g));
        return side;
      }
      // THE STACK — šta trenutno čeka na rezoluciju
      {
        const sp = el('div', 'stackpanel');
        const head = el('div', 'sidehead');
        head.appendChild(el('div', 'sidetitle', 'The Stack'));
        head.appendChild(el('div', 'sidecount', String(g.stack.length)));
        sp.appendChild(head);
        const body = el('div', 'stacklist');
        if (!g.stack.length) {
          body.classList.add('empty');
          body.innerHTML = '<div class="stackempty"><span>◇</span>the stack is empty</div>';
        } else {
          const items = !sidebarAccessible && this.automaticTriggerStack(g) ? [g.stack.at(-1)] : g.stack.slice().reverse();
          for (const so of items) {
            const it = el('div', 'stackitem' + (so.ctrl === this.me ? ' mine' : '') + (so.isCopy ? ' copy' : ''));
            it.innerHTML = `<div class="siname">${esc(this.stackDisplayName(so))}</div>` +
              `<div class="sisub">${esc(so.ctrl ? so.ctrl.name : '')}${so.isCopy ? ` · COPY #${esc(so.copyIndex || '?')}` : so.kind ? ' · ' + esc(so.kind) : ''}</div>` +
              `<div class="sitargets">🎯 ${esc(this.stackTargetSummary(so))}</div>`;
            const stackName = this.stackDisplayName(so);
            let stackItemLabel = `${stackName}. Open stack card details.`;
            if (this.markSelectedTarget(it, so)) stackItemLabel = `${stackName}. Selected target. Remove this target.`;
            else if (this.isCandidate(so)) {
              it.classList.add('targetable');
              it.onclick = () => this.pickCandidate(so);
              stackItemLabel = `${stackName}. Select this spell as a target.`;
            } else if (so.card) it.onclick = () => { this.sheet = { card: so.card, stack: true }; this.render(); };
            this.makeKeyboardButton(it, stackItemLabel);
            body.appendChild(it);
          }
        }
        sp.appendChild(body);
        side.appendChild(sp);
      }
      // COMMANDER DAMAGE — matrica igrač × komander
      if (g.format !== 'standard') {
        const cd = el('div', 'cmddmgpanel');
        cd.appendChild(el('div', 'sidetitle', 'Commander damage'));
        const cmds = [];
        for (const p of g.players) for (const c of (p.commanders || [])) cmds.push({ p, c });
        if (!cmds.length) cd.appendChild(el('div', 'sidenote', 'No commanders at the table.'));
        else {
          const tbl = el('div', 'cdgrid');
          tbl.style.gridTemplateColumns = `minmax(0,1fr) repeat(${cmds.length}, 30px)`;
          tbl.appendChild(el('div', 'cdh', ''));
          // A column is a commander: its art, with its name and owner for
          // readers. Four letters of a name ("TEMM") said neither.
          for (const { p, c } of cmds) {
            const head = el('div', 'cdh cdart', `<img src="${imgURL(c.name, true)}" alt="" onerror="MTG.imgFail(this)"><span class="cdartname">${esc(c.name.split(/[ ,]/)[0].slice(0, 4))}</span>`);
            head.title = `${c.name} · ${p.name}`;
            head.setAttribute('aria-label', `${c.name}, ${p.name}'s commander`);
            tbl.appendChild(head);
          }
          for (const p of g.players) {
            tbl.appendChild(el('div', 'cdname' + (p === this.me ? ' me' : '') + (p.lost ? ' lost' : ''), esc(p.name)));
            for (const { c } of cmds) {
              const n = (p.commanderDamage || {})[c.iid] || 0;
              tbl.appendChild(el('div', 'cdv' + (n >= 21 ? ' lethal' : n >= 12 ? ' warn' : n ? '' : ' zero'), n ? String(n) : '·'));
            }
          }
          cd.appendChild(tbl);
        }
        side.appendChild(cd);
      }
      // THREAT
      if (diplomacyEnabled || this.showThreat || this.utilityDrawerOpen) {
      const tp = el('div', 'threatpanel');
      tp.appendChild(el('div', 'sidetitle', '🎯 Threat: who is most dangerous?'));
      const table = g.onlinePresentation ? (g.snapshot.threat || []).map(row => ({ p: g.players.find(player => player.onlineSeat === row.seat), score: row.score })) : MTG.threatTable ? MTG.threatTable(g) : [];
      const max = Math.max(1, ...table.map(t => t.score));
      const min = Math.min(...table.map(t => t.score), max);
      table.forEach((t, i) => {
        const styleMeta = t.p.isAI && t.p.aiStyle && MTG.AI_STYLES && MTG.AI_STYLES[t.p.aiStyle];
        const row = el('div', 'threatrow' + (t.p === this.me ? ' me' : '') + (i === 0 ? ' top' : ''));
        const pct = max === min ? 60 : Math.round(12 + 88 * (t.score - min) / (max - min));
        const grudgeMe = this.me && t.p.isAI && ((t.p.grudges || {})[this.me.idx] || 0) >= 2;
        row.innerHTML = `
          <span class="trank" data-rank="${i + 1}">${i + 1}</span>
          <span class="tname">${esc(t.p.name)}${styleMeta ? ` <span class="persona" title="${escAttr(styleMeta.label)}">${styleMeta.icon}</span>` : ''}${grudgeMe ? ' <span class="persona" title="Remembers your attacks and holds a grudge!">💢</span>' : ''}</span>
          <span class="tbarwrap"><span class="tbar" style="width:${pct}%"></span></span>
          <span class="tscore">${t.score}</span>`;
        row.onclick = () => { this.playerSheet = t.p; this.render(); };
        tp.appendChild(row);
      });
      tp.appendChild(el('div', 'sidenote', 'Bots use this estimate and personal grudge memory of past attackers.'));
      side.appendChild(tp);
      }
      return side;
    }

    renderSidebarLog(g) {
      const lp = el('div', 'sidelog diplomacylog');
      lp.appendChild(el('div', 'sidetitle', 'GAME LOG'));
      const timeline = el('button', 'trends-link', 'Match timeline');
      timeline.type = 'button';
      timeline.onclick = () => U.openMatchTimeline(this);
      lp.appendChild(timeline);
      const list = el('div', 'sideloglist');
      for (const entry of g.log.slice(-120)) list.appendChild(el('div', 'll k-' + (entry.cls || entry.kind || 'x'), esc(entry.msg)));
      lp.appendChild(list);
      requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });
      return lp;
    }

    beginDiplomacyOffer(g, to) {
      const st = g.diplomacyStatus ? g.diplomacyStatus() : { unlocked: false, reason: 'Diplomacy is unavailable.' };
      if (!st.unlocked) { this.toast(st.reason); return; }
      const requests = g.diplomacyClauseOptions(to, this.me);
      const offers = g.diplomacyClauseOptions(this.me, to);
      if (!requests.length || !offers.length) {
        this.toast('There is no meaningful, measurable exchange available with this player right now.');
        return;
      }
      this.diplomacyComposer = { toId: to.idx, requestKey: requests[0].key, offerKey: offers[0].key };
      this.sidebarTab = 'diplomacy';
      this.render();
    }

    beginLastStandOffer(g, to) {
      const options = g.diplomacyLastStandOptions(this.me, to);
      if (!options.eligible) { this.toast(options.reason || 'A last stand is not available right now.'); return; }
      this.diplomacyComposer = {
        mode: 'last-stand', toId: to.idx,
        requestKey: options.requests[0].key, offerKey: options.offers[0].key,
      };
      this.sidebarTab = 'diplomacy';
      this.render();
    }

    beginGroupRemovalOffer(g) {
      const options = g.diplomacyGroupRemovalOptions ? g.diplomacyGroupRemovalOptions(this.me) : [];
      if (!options.length) { this.toast('No legal table-removal deal is available right now.'); return; }
      this.diplomacyComposer = { mode: 'group-removal', optionKey: options[0].key };
      this.sidebarTab = 'diplomacy';
      this.render();
    }

    diplomacyMotionOnce(node, key) {
      this.diplomacyMotionSeen ||= new Set();
      if (this.diplomacyMotionSeen.has(key)) return;
      // A decision can render more than once before the browser paints. Only
      // spend the animation on the node that actually reaches the screen.
      requestAnimationFrame(() => {
        if (!node.isConnected || this.diplomacyMotionSeen.has(key)) return;
        this.diplomacyMotionSeen.add(key);
        if (this.diplomacyMotionSeen.size > 80) this.diplomacyMotionSeen.delete(this.diplomacyMotionSeen.values().next().value);
        node.classList.add('dipanimate');
      });
    }

    diplomacyQuickStarts(requests, offers) {
      const kinds = [
        ['no_attack', '⚔', 'Combat truce', 'Ask to be spared during their next combat.'],
        ['no_target_player', '◇', 'Hands off', 'Trade a turn of protection from harmful targeting.'],
        ['protect_permanent', '▣', 'Protect a card', 'Name the permanent you want left alone.'],
        ['let_resolve', '✦', 'Let it resolve', 'Negotiate over a spell or ability on the stack.'],
        ['pressure_player', '↗', 'Pressure the leader', 'Ask for a sound attack on the runaway threat.'],
      ];
      return kinds.flatMap(([type, icon, title, description]) => {
        const request = requests.find(option => option.type === type);
        const offer = offers.find(option => option.type === type) || offers.find(option => option.type === 'no_target_player') || offers[0];
        return request && offer ? [{ type, icon, title, description, requestKey: request.key, offerKey: offer.key }] : [];
      });
    }

    // A player's face for Politics: their commander's art, which is public.
    politicsFace(player, cls = '') {
      const commander = player && (player.commanders?.length ? player.commanders : player.command || [])[0];
      const face = el('span', `polface${cls ? ' ' + cls : ''}`);
      const image = document.createElement('img');
      image.alt = ''; image.loading = 'lazy';
      image.src = commander ? MTG.cardImageURL(commander.name, 'art') : MTG.BLANK_PX;
      image.onerror = event => MTG.imgFail(event.currentTarget);
      face.appendChild(image);
      face.setAttribute('aria-hidden', 'true');
      return face;
    }

    // A section of the Politics drawer: a heading with an optional count, then its rows.
    politicsSection(panel, title, note) {
      const section = el('section', 'polsection');
      section.appendChild(el('h3', 'dipsectiontitle', `<span>${esc(title)}</span>${note ? `<i>${esc(note)}</i>` : ''}`));
      panel.appendChild(section);
      return section;
    }

    // The Politics drawer, in the order a player needs it: whether deals are
    // open, what waits for an answer, who can be offered a deal, what is in
    // force, then history and the rules. The drawer's own head carries the
    // title, so nothing here repeats it.
    renderDiplomacyPanel(g) {
      const panel = el('div', 'diplomacypanel politics');
      const view = g.diplomacyView(this.me);
      const playerOf = id => g.players.find(player => player.idx === id);
      const offers = view.offersRemaining;

      const status = el('div', `polstatus ${view.status.unlocked ? view.incoming.length ? 'needs' : 'open' : 'locked'}`);
      if (view.status.unlocked) {
        status.innerHTML = `<span class="polstatusmark" aria-hidden="true">${U.icon('deals')}</span><div>` +
          `<b>${view.incoming.length ? `${view.incoming.length} offer${view.incoming.length === 1 ? '' : 's'} waiting for you` : 'Negotiations are open'}</b>` +
          `<small>${offers ? `${offers} offer${offers === 1 ? '' : 's'} left this round` : 'No offers left this round'} · deals are short, public and binding</small></div>`;
      } else {
        const progress = Math.min(view.status.unlockRounds, view.status.rounds);
        status.classList.add('diplomacylock');
        status.innerHTML = `<span class="polstatusmark" aria-hidden="true">${U.icon('lock')}</span><div>` +
          `<b>Negotiations locked</b><small>${esc(view.status.reason)}</small>` +
          `<div class="dipprogress" role="progressbar" aria-valuemin="0" aria-valuemax="${view.status.unlockRounds}" aria-valuenow="${progress}"><i style="width:${Math.round(100 * progress / view.status.unlockRounds)}%"></i></div>` +
          `<small>Every active player has started turn ${progress} / ${view.status.unlockRounds}</small></div>`;
      }
      panel.appendChild(status);

      if (view.incoming.length) {
        const section = this.politicsSection(panel, 'Needs your answer', String(view.incoming.length));
        for (const proposal of view.incoming) {
          const card = el('article', 'poloffer dipincoming' + (proposal.isCounteroffer ? ' counteroffer' : '') + (proposal.lastStand ? ' laststand' : ''));
          this.diplomacyMotionOnce(card, `incoming:${proposal.id}`);
          const head = el('header', 'polofferhead');
          head.appendChild(this.politicsFace(playerOf(proposal.fromId)));
          head.appendChild(el('div', '', proposal.lastStand
            ? `<b>${esc(proposal.fromName)} asks for amnesty</b><small class="diproute">${esc(proposal.signals.join(' · ')) || 'They are at risk of elimination.'}</small>`
            : proposal.kind === 'group-removal'
            ? `<b>${esc(proposal.fromName)} proposes a table deal</b><small class="diproute">${esc(proposal.participantNames.join(' · '))}</small>`
            : proposal.isCounteroffer
            ? `<b>${esc(proposal.fromName)} countered your offer</b><small class="diproute">Your terms were not accepted. This is a new proposal.</small>`
            : `<b>${esc(proposal.fromName)} offers you a deal</b><small class="diproute">You decide: accept or decline.</small>`));
          card.appendChild(head);
          const terms = el('dl', 'polterms');
          if (proposal.kind === 'group-removal') {
            proposal.clauses.forEach((clause, index) => terms.appendChild(el('div', '', `<dt>Term ${index + 1}</dt><dd>${esc(clause)}</dd>`)));
          } else {
            terms.appendChild(el('div', 'get', `<dt>You get</dt><dd>${esc(proposal.offer)}</dd>`));
            terms.appendChild(el('div', 'give', `<dt>You give</dt><dd>${esc(proposal.request)}</dd>`));
          }
          card.appendChild(terms);
          if (proposal.publicBalance) {
            const balanceNote = proposal.lastStand ? 'Weigh the offered commitment against the attacks and targets you give up.' : 'Public board value and promise breadth must both favor you.';
            card.appendChild(el('div', 'dipvaluecheck', `<b>RECIPROCITY CHECK</b><span>Expected value: receive ${proposal.publicBalance.benefit.toFixed(1)} · commit ${proposal.publicBalance.cost.toFixed(1)}</span><span>Commitment scope: receive ${proposal.publicBalance.scopeBenefit.toFixed(1)} · commit ${proposal.publicBalance.scopeCost.toFixed(1)}</span><small>${balanceNote}</small>`));
          }
          if (proposal.reason) card.appendChild(el('small', 'polnote', esc(proposal.reason)));
          const row = el('div', 'dipactions');
          const accept = el('button', 'pbtn primary', proposal.isCounteroffer ? 'Accept counteroffer' : 'Accept offer');
          accept.onclick = () => {
            const result = g.respondToDiplomacyProposal(proposal.id, true, this.me);
            MTG.captureAccountSideAction?.({ type: 'diplomacyResponse', proposalId: proposal.id, accept: true });
            this.toast(result.status === 'accepted' ? '🤝 Agreement accepted and active.' : result.reason || 'The proposal expired.');
            this.render();
          };
          const decline = el('button', 'pbtn', 'Decline');
          decline.onclick = () => {
            g.respondToDiplomacyProposal(proposal.id, false, this.me);
            MTG.captureAccountSideAction?.({ type: 'diplomacyResponse', proposalId: proposal.id, accept: false });
            this.toast('Proposal declined.');
            this.render();
          };
          row.appendChild(accept); row.appendChild(decline); card.appendChild(row); section.appendChild(card);
        }
      }

      // Who you can deal with: one row per player, with their standing and one action.
      {
        const section = this.politicsSection(panel, 'Players', view.status.unlocked ? `${offers} offer${offers === 1 ? '' : 's'} left` : '');
        const list = el('div', 'polplayers');
        for (const row of view.opponents) {
          const other = playerOf(row.id);
          const item = el('div', 'polplayer dipplayer relation-' + row.relation.key);
          item.appendChild(this.politicsFace(other));
          item.appendChild(el('div', 'polplayercopy', `<b>${esc(row.name)}</b><small>${esc(row.relation.label)}</small>`));
          const make = el('button', 'pbtn polofferbtn', 'Offer deal');
          make.setAttribute('aria-label', `Offer ${row.name} a deal`);
          make.disabled = !view.status.unlocked || !offers || !other || other.lost;
          if (make.disabled) make.title = !view.status.unlocked ? view.status.reason : !offers ? 'No offers left this round.' : `${row.name} is out of the game.`;
          make.onclick = () => this.beginDiplomacyOffer(g, other);
          item.appendChild(make); list.appendChild(item);
        }
        section.appendChild(list);
      }

      {
        const section = this.politicsSection(panel, 'Agreements', view.activeContracts.length ? String(view.activeContracts.length) : '');
        if (!view.activeContracts.length) section.appendChild(el('p', 'polempty dipempty', 'No agreements are in force.'));
        for (const contract of view.activeContracts) {
          const item = el('article', 'polpact dipcontract');
          this.diplomacyMotionOnce(item, `contract:${contract.id}`);
          item.appendChild(el('header', '', `<b>${esc(contract.title)}</b><em>${contract.kind === 'group-removal' ? 'Table deal' : 'Agreement'} #${contract.id}</em>`));
          item.appendChild(el('small', 'diproute', esc(contract.participantNames.join(' · '))));
          const clauses = el('ul', 'polclauses');
          for (const clause of contract.clauses) clauses.appendChild(el('li', 'state-' + clause.state, `<i aria-hidden="true"></i><span>${esc(clause.label)}</span><em>${clause.state === 'active' ? 'In force' : 'Kept'}</em>`));
          item.appendChild(clauses);
          section.appendChild(item);
        }
      }

      if (view.groupRemovalOptions && view.groupRemovalOptions.length) {
        const section = this.politicsSection(panel, 'Table deal available');
        const group = el('article', 'polpact dipgroupdeal');
        const option = view.groupRemovalOptions[0];
        group.innerHTML = `<header><b>Coordinate removal of ${esc(option.targetName)}</b></header>` +
          `<small class="diproute">${esc(option.participantNames.join(' · '))} · public, three players, one turn</small>` +
          `<p>You announce ${esc(option.sourceName)}; the other two players promise short protection in return.</p>`;
        const makeGroup = el('button', 'pbtn primary', 'Propose table deal');
        makeGroup.disabled = !offers;
        makeGroup.onclick = () => this.beginGroupRemovalOffer(g);
        group.appendChild(makeGroup); section.appendChild(group);
      }

      const lastStand = view.lastStand || { eligible: false, opponents: [] };
      if (lastStand.eligible && lastStand.opponents.length) {
        const section = this.politicsSection(panel, 'Last stand');
        const box = el('article', 'polpact diplaststand');
        box.innerHTML = `<header><b>You are at risk of elimination</b></header>` +
          `<small class="diproute">${esc(lastStand.signals.join(' · '))}</small>` +
          `<p>Ask for amnesty in return for two turns of restraint or two combats against the runaway threat. These use your separate Last Stand allowance.</p>` +
          `<small>${lastStand.remaining} last stand${lastStand.remaining === 1 ? '' : 's'} left this round · one per player</small>`;
        const row = el('div', 'dipactions');
        for (const opponent of lastStand.opponents) {
          const other = playerOf(opponent.id);
          const beg = el('button', 'pbtn primary', `Ask ${opponent.name}`);
          beg.disabled = !other || other.lost;
          beg.onclick = () => this.beginLastStandOffer(g, other);
          row.appendChild(beg);
        }
        box.appendChild(row);
        section.appendChild(box);
      } else if (lastStand.reason && lastStand.signals && lastStand.signals.length) {
        const section = this.politicsSection(panel, 'Last stand');
        section.appendChild(el('p', 'polempty dipempty', esc(lastStand.reason)));
      }

      if (view.recent.length) {
        const section = this.politicsSection(panel, 'Recent at the table');
        const recent = el('ol', 'polrecent diprecent');
        for (const event of view.recent.slice().reverse()) {
          recent.appendChild(el('li', `kind-${event.kind}`, `<span>T${event.turn || '—'}</span><p>${esc(event.text)}</p>`));
        }
        section.appendChild(recent);
      }

      const guide = el('details', 'polguide dipguide');
      guide.open = !!this.diplomacyGuideOpen;
      guide.ontoggle = () => { if (guide.isConnected) this.diplomacyGuideOpen = guide.open; };
      guide.appendChild(el('summary', '', 'How deals work'));
      guide.appendChild(el('div', 'dipguidebody',
        '<p><b>Buy breathing room</b> Trade a combat truce, protection from harmful targeting, or protection for a named permanent.</p>' +
        '<p><b>Change the table</b> Let a stack object resolve, pressure a runaway threat, or coordinate a three-player removal deal when a legal answer is available.</p>' +
        '<p><b>Use the moment</b> Last Stand opens near elimination. Vote bargains appear during supported public choices.</p>' +
        '<p class="diprules">Ordinary deals last one combat or one turn. Last Stand can require a two-turn or two-combat pledge. No alliances, open-ended favors, secret-vote deals, or concessions. Forced Magic actions override agreements without blame.</p>' +
        '<small>Available terms follow the current board. A proposal never guarantees acceptance or makes a spell free.</small>'));
      panel.appendChild(guide);
      return panel;
    }

    // The head of a Politics dialog: the faces of who deals with whom, a
    // short label and the title.
    politicsHead(players, kicker, title) {
      const head = el('div', 'polhead');
      const route = el('div', 'polroute');
      players.filter(Boolean).forEach((player, index) => {
        if (index) route.appendChild(el('i', '', '→'));
        route.appendChild(this.politicsFace(player, player === this.me ? 'me' : ''));
      });
      route.setAttribute('aria-hidden', 'true');
      const copy = el('div', 'polheadcopy');
      copy.appendChild(el('div', 'combatkicker', kicker));
      copy.appendChild(el('div', 'mtitle', title));
      head.appendChild(route); head.appendChild(copy);
      return head;
    }

    // The foot of a Politics dialog: one quiet line of what pressing means,
    // then the actions, the main one last.
    politicsActions(note, ...buttons) {
      const actions = el('div', 'btnrow polactions');
      if (note) actions.appendChild(el('small', 'polfootnote', note));
      for (const button of buttons) actions.appendChild(button);
      return actions;
    }

    renderDiplomacyModal(g) {
      const composer = this.diplomacyComposer;
      if (!composer || !g.diplomacy || !g.diplomacy.enabled || !this.me) return null;
      if (composer.mode === 'group-removal') {
        const options = g.diplomacyGroupRemovalOptions(this.me);
        if (!options.length) { this.diplomacyComposer = null; return null; }
        if (!options.some(option => option.key === composer.optionKey)) composer.optionKey = options[0].key;
        const selected = options.find(option => option.key === composer.optionKey);
        const ov = el('div', 'overlay dark diplomacyov');
        const modal = el('div', 'modal diplomacymodal politics'); ov.appendChild(modal);
        ov.onclick = event => { if (event.target === ov) { this.diplomacyComposer = null; this.render(); } };
        modal.appendChild(this.politicsHead([this.me], 'Table deal · three players', `Coordinate removal of ${esc(selected.targetName)}`));
        modal.appendChild(el('div', 'dippreamble', `With ${esc(selected.participantNames.join(' · '))}. ${esc(selected.targetPlayerName)}, the leading threat, is not part of it.`));
        const label = el('label', 'dipfield');
        label.innerHTML = '<span>Removal plan<small>Only answers you can legally cast and pay for now</small></span>';
        const select = el('select', 'styleselect');
        for (const option of options) {
          const node = el('option', '', `${esc(option.sourceName)} → ${esc(option.targetName)}`);
          node.value = option.key; node.selected = option.key === selected.key; select.appendChild(node);
        }
        select.onchange = () => { composer.optionKey = select.value; this.render(); };
        label.appendChild(select); modal.appendChild(label);
        const preview = el('div', 'dipreview dippreview'); preview.appendChild(el('b', '', 'The deal'));
        selected.labels.forEach((term, index) => preview.appendChild(el('p', '', `<span>Term ${index + 1}</span>${esc(term)}`)));
        modal.appendChild(preview);
        modal.appendChild(el('div', 'dipwarning', 'The spell is not free and the target is not removed automatically. You must legally cast and pay for the announced spell targeting the named permanent. Opponents may still respond or counter it; failing to cast it before the deadline is recorded as a broken promise.'));
        const send = el('button', 'pbtn primary', 'Propose to the table');
        send.onclick = async () => {
          send.disabled = true;
          const result = g.proposeGroupRemovalDiplomacy(this.me, composer.optionKey);
          MTG.captureAccountSideAction?.({ type: 'groupDiplomacy', optionKey: composer.optionKey });
          this.diplomacyComposer = null;
          this.toast(result.status === 'accepted' ? `🤝 Table Deal #${result.contract.id} is active.` : result.reason || 'No table deal was reached.');
          this.sidebarTab = 'diplomacy'; this.render();
          if (g.reviewDiplomacyWithHuman) await g.reviewDiplomacyWithHuman({
            source: 'human-offer', status: result.status, proposal: result.proposal || null,
            contract: result.contract || null, reason: result.reason || '',
          });
          this.render();
        };
        const cancel = el('button', 'pbtn', 'Cancel'); cancel.onclick = () => { this.diplomacyComposer = null; this.render(); };
        modal.appendChild(this.politicsActions('', cancel, send));
        return ov;
      }
      if (composer.mode === 'last-stand') {
        const target = g.players.find(player => player.idx === composer.toId && !player.lost);
        const options = target ? g.diplomacyLastStandOptions(this.me, target) : { eligible: false };
        if (!options.eligible) { this.diplomacyComposer = null; return null; }
        if (!options.requests.some(option => option.key === composer.requestKey)) composer.requestKey = options.requests[0].key;
        if (!options.offers.some(option => option.key === composer.offerKey)) composer.offerKey = options.offers[0].key;
        const ov = el('div', 'overlay dark diplomacyov');
        const modal = el('div', 'modal diplomacymodal politics laststandmodal');
        ov.appendChild(modal);
        ov.onclick = event => { if (event.target === ov) { this.diplomacyComposer = null; this.render(); } };
        modal.appendChild(this.politicsHead([this.me, target], 'Last stand', `Ask ${esc(target.name)} for time to recover`));
        modal.appendChild(el('div', 'dippreamble', `Public danger signals: ${esc(options.signals.join('; '))}. Amnesty restrains this player’s future attacks and harmful targeting; other players and effects already on the stack still apply.`));

        const fields = el('div', 'dipfields');
        const field = (title, sub, list, value, onChange) => {
          const label = el('label', 'dipfield');
          label.innerHTML = `<span>${esc(title)}<small>${esc(sub)}</small></span>`;
          const select = el('select', 'styleselect');
          for (const option of list) {
            const node = el('option', '', option.label);
            node.value = option.key;
            node.selected = option.key === value;
            select.appendChild(node);
          }
          select.onchange = () => onChange(select.value);
          label.appendChild(select);
          return label;
        };
        fields.appendChild(field(`You ask ${target.name} for`, 'Amnesty is the only thing a last stand may ask for',
          options.requests, composer.requestKey, value => { composer.requestKey = value; this.render(); }));
        fields.appendChild(field('You promise', 'Only in a last stand: far bigger than a normal deal',
          options.offers, composer.offerKey, value => { composer.offerKey = value; this.render(); }));
        modal.appendChild(fields);

        const request = options.requests.find(option => option.key === composer.requestKey);
        const offer = options.offers.find(option => option.key === composer.offerKey);
        modal.appendChild(el('div', 'dipreview', `<b>The deal</b><p><span>${esc(target.name)}</span>${esc(request.label)}</p><p><span>You</span>${esc(offer.label)}</p>`));

        const send = el('button', 'pbtn primary', 'Make your last stand');
        send.dataset.testid = 'send-last-stand';
        send.onclick = async () => {
          send.disabled = true;
          const result = g.proposeLastStandDiplomacy(this.me, target, composer.requestKey, composer.offerKey);
          MTG.captureAccountSideAction?.({
            type: 'diplomacyLastStand', toSeat: this.lastResortSeat(target),
            requestKey: composer.requestKey, offerKey: composer.offerKey,
          });
          this.diplomacyComposer = null;
          if (result.status === 'accepted') this.toast(`🤝 ${target.name} accepted. Agreement #${result.contract.id} is active.`);
          else this.toast(`${target.name} refused: ${result.reason || 'No deal.'}`);
          this.sidebarTab = 'diplomacy';
          this.render();
          if (g.reviewDiplomacyWithHuman) await g.reviewDiplomacyWithHuman({
            source: 'human-last-stand', status: result.status, proposal: result.proposal || null,
            contract: result.contract || null, reason: result.reason || '',
          });
          this.render();
        };
        const cancel = el('button', 'pbtn', 'Cancel');
        cancel.onclick = () => { this.diplomacyComposer = null; this.render(); };
        modal.appendChild(this.politicsActions('The bot weighs what it gives up against your promise and may decline. Costs still apply.', cancel, send));
        return ov;
      }
      const to = g.players.find(player => player.idx === composer.toId && !player.lost);
      if (!to) { this.diplomacyComposer = null; return null; }
      const requests = g.diplomacyClauseOptions(to, this.me);
      const offers = g.diplomacyClauseOptions(this.me, to);
      if (!requests.length || !offers.length) { this.diplomacyComposer = null; return null; }
      if (!requests.some(option => option.key === composer.requestKey)) composer.requestKey = requests[0].key;
      if (!offers.some(option => option.key === composer.offerKey)) composer.offerKey = offers[0].key;

      const ov = el('div', 'overlay dark diplomacyov');
      const modal = el('div', 'modal diplomacymodal politics');
      ov.appendChild(modal);
      ov.onclick = event => { if (event.target === ov) { this.diplomacyComposer = null; this.render(); } };
      const allowance = g.diplomacyView(this.me).offersRemaining;
      modal.appendChild(this.politicsHead([this.me, to], `New offer · ${allowance} left this round`, `Offer ${esc(to.name)} a deal`));

      const starts = el('div', 'dipquickstarts');
      starts.setAttribute('role', 'group');
      starts.setAttribute('aria-label', 'Start with a deal');
      let chosen = null;
      for (const preset of this.diplomacyQuickStarts(requests, offers)) {
        const selected = composer.requestKey === preset.requestKey && composer.offerKey === preset.offerKey;
        const quick = el('button', 'dipquickstart' + (selected ? ' selected' : ''), `<span aria-hidden="true">${preset.icon}</span><b>${esc(preset.title)}</b><small>${esc(preset.description)}</small>`);
        quick.type = 'button';
        quick.dataset.testid = `diplomacy-preset-${preset.type}`;
        quick.setAttribute('aria-pressed', String(selected));
        quick.title = preset.description;
        quick.onclick = () => {
          composer.requestKey = preset.requestKey; composer.offerKey = preset.offerKey;
          this.render();
        };
        starts.appendChild(quick);
        if (selected) chosen = preset;
      }
      modal.appendChild(starts);
      // The chosen starting point says what it does; the exact terms follow.
      modal.appendChild(el('p', 'polstarthint', esc(chosen ? chosen.description : 'Pick a starting point, or set the exact terms yourself.')));

      const field = (title, sub, options, value, onChange) => {
        const label = el('label', 'dipfield');
        label.innerHTML = `<span>${esc(title)}<small>${esc(sub)}</small></span>`;
        const select = el('select', 'styleselect');
        for (const option of options) {
          const node = el('option', '', esc(option.label)); node.value = option.key; node.selected = option.key === value; select.appendChild(node);
        }
        select.onchange = () => onChange(select.value);
        label.appendChild(select);
        return label;
      };

      const fields = el('div', 'dipfields');
      fields.appendChild(field(`You ask ${to.name} to`, 'Their promise, if they accept', requests, composer.requestKey, value => { composer.requestKey = value; this.render(); }));
      fields.appendChild(field('You promise', 'Your promise, if they accept', offers, composer.offerKey, value => { composer.offerKey = value; this.render(); }));
      modal.appendChild(fields);

      const request = requests.find(option => option.key === composer.requestKey);
      const offer = offers.find(option => option.key === composer.offerKey);
      const preview = g.previewDiplomacy ? g.previewDiplomacy(this.me, to, composer.requestKey, composer.offerKey) : { ok: true, labels: [request.label, offer.label] };
      const review = el('div', 'dipreview', `<b>The deal</b><p><span>${esc(to.name)}</span>${esc(preview.labels[0] || request.label)}</p><p><span>You</span>${esc(preview.labels[1] || offer.label)}</p>`);
      review.setAttribute('aria-live', 'polite');
      modal.appendChild(review);
      const availability = el('div', `dipavailability ${preview.ok ? 'ready' : 'blocked'}`, `${preview.ok ? '✓ Ready to send. Whether they accept is up to them.' : esc(preview.reason)}`);
      availability.setAttribute('role', 'status');
      modal.appendChild(availability);

      const send = el('button', 'pbtn primary', 'Send offer');
      send.dataset.testid = 'send-diplomacy-offer';
      send.disabled = !preview.ok;
      if (!preview.ok) send.title = preview.reason;
      send.onclick = async () => {
        send.disabled = true;
        const result = g.proposeDiplomacy(this.me, to, composer.requestKey, composer.offerKey);
        MTG.captureAccountSideAction?.({
          type: 'diplomacyOffer',
          toSeat: this.lastResortSeat(to),
          requestKey: composer.requestKey,
          offerKey: composer.offerKey,
        });
        this.diplomacyComposer = null;
        if (result.status === 'accepted') this.toast(`🤝 ${to.name} accepted. Agreement #${result.contract.id} is active.`);
        else if (result.status === 'countered') this.toast(`↩ Your offer was not accepted. ${to.name} sent a counteroffer for you to review.`);
        else this.toast(`Proposal rejected: ${result.reason || 'No deal.'}`);
        this.sidebarTab = 'diplomacy';
        this.render();
        if (g.reviewDiplomacyWithHuman) await g.reviewDiplomacyWithHuman({
          source: 'human-offer', status: result.status, proposal: result.proposal || null,
          contract: result.contract || null, reason: result.reason || '',
        });
        this.render();
      };
      const cancel = el('button', 'pbtn', 'Cancel');
      cancel.onclick = () => { this.diplomacyComposer = null; this.render(); };
      // The bot weighs board value, threat, opportunity cost, personality and
      // recent reliability on its own; sending is not acceptance.
      modal.appendChild(this.politicsActions('The bot decides on its own. Accepted terms bind voluntary choices; forced Magic actions stay legal.', cancel, send));
      return ov;
    }

    // tastatura: Space/Enter = glavno dugme, Esc = zatvori panele
    initKeys() {
      if (this._keysInit) return;
      this._keysInit = true;
      this.listenOnTable(document, 'keydown', ev => {
        if ((typeof window !== 'undefined' && window._ui !== this) || ev.defaultPrevented || this.commandPaletteOpen || this.renderRecoveryOverlay?.isConnected) return;
        if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
          ev.preventDefault(); this.openCommandPalette(); return;
        }
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(ev.target.tagName)) return;
        if (ev.target.isContentEditable || ev.metaKey || ev.ctrlKey || ev.altKey) return;
        // One press advances one decision. A new prompt can arrive before
        // keyup, even when the first press was on a focused control.
        if (ev.repeat && [' ', 'Enter', 'p', 'P', 'r', 'R'].includes(ev.key)) {
          ev.preventDefault(); return;
        }
        if (ev.key === 'v' || ev.key === 'V') {
          if (ev.repeat || this.sheet || this.playerSheet || this.zoneBrowse || this.showLog || this.showHelp ||
              this.showJudge || this.showStops || this.quickMenuOpen || this.utilityDrawerOpen ||
              this.diplomacyComposer || this.dungeonPanel || this.lastResortConfirm) return;
          ev.preventDefault();
          U.openTableCompass(this);
          return;
        }
        if (ev.key === 'p' || ev.key === 'P') {
          if (this.quickMenuOpen === 'plays') {
            this.quickMenuOpen = false;
            this.render();
            ev.preventDefault();
          } else if (!this.utilityDrawerOpen && this.openPlays(this.actionQuestion())) ev.preventDefault();
          return;
        }
        if (ev.key === '/' || ev.key === '?') {
          ev.preventDefault();
          if (ev.key === '/') this.openCommandPalette();
          else { this.clearInspectionViews?.(); this.showHelp = true; this.render(); }
          return;
        }
        if (ev.key === 'Escape') {
          if (this.dungeonPanel) { ev.preventDefault(); this.dungeonPanel = null; this.render(); return; }
          if (this.sheet) { ev.preventDefault(); this.closeCardInspection({focusNext: true}); return; }
          if (this.playerSheet || this.zoneBrowse || this.showLog || this.showHelp || this.showJudge ||
            this.showStops || this.diplomacyComposer || this.quickMenuOpen || this.lastResortConfirm || this.utilityDrawerOpen) {
            this.sheet = null; this.playerSheet = null; this.zoneBrowse = null;
            this.showLog = false; this.showHelp = false; this.showJudge = false; this.showStops = false;
            this.diplomacyComposer = null;
            this.quickMenuOpen = false; this.lastResortConfirm = false; this.utilityDrawerOpen = false;
            if (this.mobileView === 'stack') this.mobileView = 'mine';
            this.render();
            ev.preventDefault();
          }
          return;
        }
        // Drawer i Game Menu imaju vlastite fokusirane kontrole. Dok su otvoreni,
        // Enter/Space ne smiju aktivirati skriveni gameplay prompt ispod njih.
        if (this.dungeonPanel || ev.target.closest?.('.dungeonexplorer')) return;
        if ((this.quickMenuOpen || this.lastResortConfirm || this.utilityDrawerOpen) && (ev.key === ' ' || ev.key === 'Enter')) return;
        // A focused control owns Enter/Space. Letting the same key bubble into
        // the global shortcut layer can open a sheet and immediately activate
        // its primary action (for example: open a hand card and cast it at once).
        if ((ev.key === ' ' || ev.key === 'Enter') && ev.target.closest &&
          ev.target.closest('button, [role="button"], a[href], input, textarea, select, [contenteditable="true"]')) return;
        // Reading an information panel does not answer the gameplay question
        // behind it. Its focused controls and Escape still own their keys.
        if ((ev.key === ' ' || ev.key === 'Enter') &&
          (this.sheet || this.playerSheet || this.zoneBrowse || this.showLog || this.showHelp ||
            this.showJudge || this.showStops || this.diplomacyComposer)) return;
        // Arrow keys belong to the visible information surface; they must not
        // change an X choice that is temporarily hidden behind it.
        if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') &&
          (this.sheet || this.playerSheet || this.zoneBrowse || this.showLog || this.showHelp ||
            this.showJudge || this.showStops || this.diplomacyComposer || this.quickMenuOpen ||
            this.lastResortConfirm || this.utilityDrawerOpen)) return;
        // R = reaguj / armiraj HOLD; Space u prozoru reakcije = pusti dalje
        if (ev.key === 'r' || ev.key === 'R') {
          if (this.quickMenuOpen === 'plays') return;
          if (this.react) { this.takeReactWindow(); ev.preventDefault(); return; }
          if (!this.pending) {
            this.holdNext = !this.holdNext;
            this.toast(this.holdNext ? '🖐️ HOLD: armed for the next priority window.' : 'HOLD canceled.');
            this.render(); ev.preventDefault();
          }
          return;
        }
        if (this.pending && this.pending.q.type === 'chooseX' && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) {
          const pd = this.pending, q = pd.q;
          const values = Array.isArray(q.values) && q.values.length ? q.values : null;
          const current = pd.xVal === undefined ? q.min : pd.xVal;
          if (values) {
            const currentIndex = Math.max(0, values.indexOf(current));
            pd.xVal = values[Math.max(0, Math.min(values.length - 1,
              currentIndex + (ev.key === 'ArrowRight' ? 1 : -1)))];
          } else {
            pd.xVal = Math.max(q.min, Math.min(q.max, current + (ev.key === 'ArrowRight' ? 1 : -1)));
          }
          this.render(); ev.preventDefault(); return;
        }
        if (ev.key === ' ' || ev.key === 'Enter') {
          const visibleProceed = document.querySelector('.actionstage .pbtn.primary, .reveal .pbtn.primary');
          if (visibleProceed && !visibleProceed.disabled) {
            visibleProceed.click(); ev.preventDefault(); return;
          }
        }
        if (this.react && (ev.key === ' ' || ev.key === 'Enter')) {
          this.skipReactWindow(); ev.preventDefault(); return;
        }
        if (ev.key === ' ' || ev.key === 'Enter') {
          const modal = document.querySelector('.overlay .modal, .overlay .sheet');
          if (modal) {
            let btn = modal.querySelector('.pbtn.primary:not(:disabled)');
            if (btn) { btn.click(); ev.preventDefault(); return; }
            // Desktop tastatura: ako odluka prvo traži izbor karte, Space/Enter
            // bira prvu još neizabranu. Sljedeći pritisak potvrđuje. Za modale
            // sa običnim opcijama bira prvu dostupnu opciju.
            const card = modal.querySelector('.cardgrid .bigcard:not(.selected)');
            if (card && typeof card.onclick === 'function') { card.click(); ev.preventDefault(); return; }
            btn = modal.querySelector('.pbtn:not(:disabled)');
            if (btn) { btn.click(); ev.preventDefault(); }
            return;
          }
          const bar = document.querySelector('.promptbar');
          if (!bar) return;
          let btn = bar.querySelector('.pbtn.primary');
          if (!btn) {
            const all = bar.querySelectorAll('.pbtn:not(:disabled)');
            if (all.length === 1) btn = all[0];
          }
          if (btn && !btn.disabled) { btn.click(); ev.preventDefault(); }
        }
      });
    }

    // Efektivni CSS zoom jednog čvora. Na širokim ekranima je body { zoom: var(--ui-zoom) },
    // a koordinate miša i getBoundingClientRect() ostaju u viewport pikselima dok se
    // left/top fiksno pozicioniranih elemenata unutar body-ja množe zoomom. Sve što se
    // pozicionira iz JS-a mora viewport koordinate podijeliti ovim faktorom.
    viewportZoom(node) {
      const n = node || document.body;
      if (n && typeof n.currentCSSZoom === 'number' && n.currentCSSZoom > 0) return n.currentCSSZoom;
      const w = n ? n.offsetWidth : 0;
      const z = w ? n.getBoundingClientRect().width / w : 0;
      return z > 0 ? z : 1;
    }

    // hover-preview velikih karata (samo desktop / miš)
    initHoverPreview() {
      if (this._hoverInit) return;
      this._hoverInit = true;
      if (!window.matchMedia || !window.matchMedia('(pointer:fine)').matches) return;
      const gameEl = $('#game');
      let prev = document.getElementById('hoverprev');
      if (!prev) { prev = document.createElement('div'); prev.id = 'hoverprev'; document.body.appendChild(prev); }
      let curName = null, zoom = 1;
      // Sve u viewport pikselima: preview je unutar zoomovanog body-ja, pa su mu
      // stvarne dimenzije offset × zoom, a left/top se upisuju podijeljeni zoomom.
      // The preview belongs to the card, not to the pointer, and it never
      // covers the cards you are reading along. Cards in a row (a lane, your
      // hand, the dock) show it above them, or below when there is no room
      // above; cards in a column (lands and mana) and in the decision panel
      // show it beside them.
      const place = card => {
        // Use the empty preview space beside a duel when available. Drawers,
        // short screens and a stack review keep the usual floating preview.
        const slot = gameEl.classList.contains('sunspire-duel') &&
          !card.closest('.overlay, .sidebar, .quickmenuov, .revealwrap') &&
          gameEl.querySelector('.sunspire-pair')?.getBoundingClientRect();
        const docked = slot && slot.height >= 270 && slot.width >= 192;
        this._dockedPreview = prev.classList.toggle('sunspire-peek', !!docked);
        if (docked) {
          const width = Math.min(slot.width - 8, (slot.height - 12) / 1.4, 352 * zoom);
          prev.style.setProperty('--peek-width', width / zoom + 'px');
          prev.style.left = (slot.x + (slot.width - width) / 2) / zoom + 'px';
          prev.style.top = (slot.y + (slot.height - width * 1.4) / 2) / zoom + 'px';
          prev.style.transformOrigin = '50% 50%';
          return;
        }
        const r = card.getBoundingClientRect();
        const w = (prev.offsetWidth || 300) * zoom, h = Math.max(prev.offsetHeight, 418) * zoom;
        const gap = 14 * zoom, margin = 8;
        const row = !!card.closest('.boardlanecards, .hand, .ct-commander-dock') && !card.closest('.resourcezone, .oppresourcelane, .ct-resource-dock');
        let x, y, origin;
        if (row && r.top - gap - margin >= h) {
          x = r.left + r.width / 2 - w / 2; y = r.top - gap - h; origin = '50% 100%';
        } else if (row && window.innerHeight - r.bottom - gap - margin >= h) {
          x = r.left + r.width / 2 - w / 2; y = r.bottom + gap; origin = '50% 0';
        } else {
          const right = r.right + gap + w <= window.innerWidth - margin;
          x = right ? r.right + gap : r.left - gap - w; y = r.top + r.height / 2 - h / 2; origin = right ? '0 50%' : '100% 50%';
        }
        x = Math.max(margin, Math.min(window.innerWidth - w - margin, x));
        y = Math.max(margin, Math.min(window.innerHeight - h - margin, y));
        prev.style.left = (x / zoom) + 'px'; prev.style.top = (y / zoom) + 'px';
        prev.style.transformOrigin = origin;
      };
      const hide = this.hideCardPreview = () => {
        this._dockedPreview = false;
        prev.classList.remove('sunspire-peek');
        prev.style.display = 'none';
        curName = null;
      };
      this.listenOnTable(gameEl, 'mouseover', ev => {
        if (this.arenaDragState || Date.now() < (this._arenaSuppressHoverUntil || 0)) { hide(); return; }
        const m = ev.target.closest ? ev.target.closest('.mini,[data-cname]') : null;
        const nm = m && m.dataset ? m.dataset.cname : null;
        if (!nm) { hide(); return; }
        const shown = prev.style.display === 'block';
        if (nm !== curName) {
          curName = nm;
          prev.innerHTML = `<img src="${imgURL(nm, true)}" onerror="MTG.imgFail(this)">`;
        }
        prev.style.display = 'block';
        zoom = this.viewportZoom(prev);
        place(m);
        // It grows out of its card when it appears; between two cards it only
        // changes place. A short wait keeps a pointer crossing the table quiet.
        const still = this.reducedMotion || document.body.classList.contains('reduced-motion') ||
          window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!shown && !still && prev.animate) prev.animate([{ opacity: 0, transform: 'scale(.955)' }, { opacity: 1, transform: 'none' }],
          { duration: 150, delay: 55, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'backwards' });
      });
      this.listenOnTable(gameEl, 'mousemove', () => {
        if (this.arenaDragState || Date.now() < (this._arenaSuppressHoverUntil || 0)) hide();
      });
      this.listenOnTable(gameEl, 'mouseleave', hide);
    }

    phaseName(g) {
      const map = { untap: 'Untap', upkeep: 'Upkeep', draw: 'Draw', main1: 'Main 1', combat: 'Combat', main2: 'Main 2', end: 'End', cleanup: 'Cleanup' };
      let s = map[g.phase] || g.phase;
      if (g.phase === 'combat' && g.step) {
        const smap = { begin: '', attackers: 'attackers', blockers: 'blockers', firstStrike: 'first strike', damage: 'damage', endCombat: '' };
        s += ' ' + (smap[g.step] || '');
      }
      return s;
    }

    openUtility(tab) {
      this.sidebarTab = tab || 'table';
      this.utilityDrawerOpen = true;
      this.quickMenuOpen = false;
      // The Politics drawer shows the whole negotiation: its notice would only cover it.
      if (this.sidebarTab === 'diplomacy') document.querySelector('.diplomacyannouncement')?.remove();
      this.render();
    }

    showMobileView(view) {
      if (!['mine', 'table', 'hand', 'combat', 'stack'].includes(view)) return;
      this.mobileView = view;
      this.utilityDrawerOpen = view === 'stack';
      if (view === 'mine') this.commandMobileBoard = 'mine';
      if (view === 'stack') this.sidebarTab = 'table';
      this.render();
      document.querySelector(`.mobileviewtab[data-view="${view}"]`)?.focus({ preventScroll: true });
    }

    renderMobileViewTabs(g) {
      const tabs = el('nav', 'mobileviewtabs');
      tabs.setAttribute('aria-label', 'Arena view');
      const diplomacyView = g.diplomacy && g.diplomacy.enabled && g.diplomacyView ? g.diplomacyView(this.me) : null;
      const incoming = diplomacyView ? diplomacyView.incoming.length : 0;
      const items = [['mine', 'player', 'MINE'], ['table', 'playmat', 'TABLE'], ['combat', 'attack', 'COMBAT'], ['stack', 'stack', `STACK ${g.stack.length || ''}`]];
      if (diplomacyView) items.push(['diplomacy', 'deals', `POLITICS${incoming ? ` ${incoming}` : ''}`]);
      for (const [key, icon, label] of items) {
        const isPolitics = key === 'diplomacy';
        const isOn = isPolitics
          ? this.utilityDrawerOpen && this.sidebarTab === 'diplomacy'
          : this.mobileView === key;
        const button = el('button', 'mobileviewtab' + (isOn ? ' on' : '') + (isPolitics ? ' politics' : ''), `${U.icon(icon)}<span>${esc(label.trim())}</span>`);
        button.type = 'button';
        button.dataset.view = key;
        button.setAttribute('aria-pressed', String(isOn));
        button.onclick = () => {
          if (isPolitics) { this.openUtility('diplomacy'); return; }
          this.showMobileView(key);
        };
        if (isPolitics && incoming) button.title = `${incoming} unanswered diplomacy proposal${incoming === 1 ? '' : 's'}`;
        tabs.appendChild(button);
      }
      return tabs;
    }

    renderUtilityRail(g) {
      const rail = el('nav', 'utilityrail');
      rail.setAttribute('aria-label', 'Arena utilities');
      const add = (key, icon, label, count, title) => {
        const button = el('button', 'utilitybutton' + (this.utilityDrawerOpen && this.sidebarTab === key ? ' on' : ''),
          `<span class="utilityicon" aria-hidden="true">${U.icon(icon)}</span><span class="utilitylabel">${esc(label)}</span>${count ? `<b>${esc(count)}</b>` : ''}`);
        button.type = 'button';
        button.title = title;
        button.dataset.utility = key;
        button.setAttribute('aria-label', title);
        button.onclick = () => {
          if (this.utilityDrawerOpen && this.sidebarTab === key) {
            this.utilityDrawerOpen = false;
            this.render();
          } else this.openUtility(key);
        };
        rail.appendChild(button);
      };
      add('table', 'stack', 'Stack', g.stack.length, 'Open the stack and table information');
      add('log', 'log', 'Log', 0, 'Open the game log');
      if (g.diplomacy && g.diplomacy.enabled) {
        const view = g.diplomacyView ? g.diplomacyView(this.me) : null;
        const incoming = view ? view.incoming.length : 0;
        const active = view ? view.activeContracts.length : 0;
        add('diplomacy', 'deals', 'Deals', incoming || active || '•', 'Open Diplomacy & Politics');
      }
      return rail;
    }

    renderArenaHeader(g) {
      const bar = el('header', 'topbar arenaheader');
      const left = el('div', 'phasewrap');
      if (this.standardMatch) left.appendChild(el('b', 'std-score', U.StandardMatch.label(this.standardMatch)));
      left.appendChild(el('div', 'phase', `<b>Turn ${g.turnNo}</b><span>${esc(g.turnPlayer ? g.turnPlayer.name : '')}</span><em>${esc(this.phaseName(g))}</em>`));
      const steps = [['untap', 'UT', 'Untap'], ['upkeep', 'UK', 'Upkeep'], ['draw', 'DR', 'Draw'], ['main1', 'M1', 'Main 1'], ['combat', 'COMBAT', 'Combat'], ['main2', 'M2', 'Main 2'], ['end', 'END', 'End']];
      const cur = g.phase === 'cleanup' ? 'end' : g.phase;
      const curIndex = steps.findIndex(([key]) => key === cur);
      const stepper = el('div', 'stepper');
      stepper.setAttribute('aria-label', 'Turn structure');
      steps.forEach(([key, short, full], index) => {
        const step = el('span', 'step' + (cur === key ? ' on' : '') + (curIndex > index ? ' done' : ''),
          `<span class="step-short" aria-hidden="true">${short}</span><span class="step-long">${full}</span>`);
        step.dataset.step = key;
        step.title = full;
        if (cur === key) step.setAttribute('aria-current', 'step');
        stepper.appendChild(step);
      });
      left.appendChild(stepper);
      if(this.turnTrial)U.addTrialControl(this,g,left);
      bar.appendChild(left);

      if (g.monarch) {
        const since = g.monarchSince || {};
        const holder = g.monarch === this.me ? 'YOU' : g.monarch.name;
        const crown = el('button', 'monarchstatus' + (g.monarch === this.me ? ' mine' : ''));
        crown.type = 'button';
        crown.title = `${g.monarch.name} is the Monarch${since.turn !== undefined ? ` since turn ${since.turn}` : ''}.`;
        crown.innerHTML = `<span aria-hidden="true">${U.icon('crown')}</span><div><small>MONARCH</small><b>${esc(holder)}</b></div>`;
        crown.onclick = () => { this.playerSheet = g.monarch; this.render(); };
        bar.appendChild(crown);
      }

      if (g.diplomacy && g.diplomacy.enabled && g.diplomacyView) {
        const view = g.diplomacyView(this.me);
        const incoming = view.incoming.length;
        const active = view.activeContracts.length;
        const politics = el('button', 'politicsstatus' + (incoming ? ' incoming' : '') + (view.status.unlocked ? ' ready' : ' locked'));
        politics.type = 'button';
        politics.title = view.status.unlocked
          ? `${active} active agreement${active === 1 ? '' : 's'} · ${incoming} proposal${incoming === 1 ? '' : 's'} awaiting you`
          : view.status.reason;
        politics.setAttribute('aria-label', `Diplomacy & Politics: ${politics.title}`);
        politics.innerHTML = `<span aria-hidden="true">${U.icon('deals')}</span><div><small>POLITICS</small><b>${incoming ? `${incoming} OFFER${incoming === 1 ? '' : 'S'}` : active ? `${active} ACTIVE` : view.status.unlocked ? 'OPEN' : `OPENS TURN ${view.status.unlockRounds}`}</b></div>`;
        politics.onclick = () => this.openUtility('diplomacy');
        bar.appendChild(politics);
      }

      const buttons = el('div', 'topbtns');
      if (!g.gameOver && U.openTableCompass) {
        const compass = el('button', 'tbtn hudaction tc-open', `${U.compassIcon}<span>Compass</span>`);
        compass.type = 'button';
        compass.title = 'Table compass (V)';
        compass.setAttribute('aria-label', 'Table compass');
        compass.setAttribute('aria-haspopup', 'dialog');
        compass.setAttribute('aria-keyshortcuts', 'V');
        compass.onclick = () => U.openTableCompass(this);
        buttons.appendChild(compass);
      }
      const search = el('button', 'tbtn hudaction commandbutton', '<span aria-hidden="true">⌕</span><span>FIND</span><kbd>⌘K</kbd>');
      search.type = 'button';
      search.title = 'Find a card or command (⌘K / Ctrl+K or /)';
      search.setAttribute('aria-label', 'Find a card or command');
      search.onclick = () => this.openCommandPalette();
      buttons.appendChild(search);
      U.SoloCoach?.addControl(this, buttons);
      const hold = el('button', 'tbtn hudaction' + (this.holdNext ? ' armed' : ''), `${U.icon('hold')}<span>HOLD</span>`);
      hold.type = 'button';
      hold.title = this.holdNext
        ? 'HOLD armed. The game stops at the next priority window. Press again to cancel.'
        : 'Stop at the next priority window so you can react.';
      hold.onclick = () => {
        if (this.react) { this.takeReactWindow(); return; }
        this.holdNext = !this.holdNext;
        this.toast(this.holdNext ? '🖐️ HOLD: stopping at the next priority window.' : 'HOLD cancelled.');
        this.render();
      };
      buttons.appendChild(hold);

      const mana = el('button', 'tbtn hudaction manamode' + (this.manaMode === 'manual' ? ' on' : ''), `${U.icon('mana')}<span>MANA</span>`);
      mana.type = 'button';
      mana.title = this.manaMode === 'manual'
        ? 'Manual mana is active. Press for automatic mana.'
        : 'Automatic mana is active. Press to choose sources manually.';
      mana.onclick = () => {
        this.manaMode = this.manaMode === 'manual' ? 'auto' : 'manual';
        localStorage.setItem('mtgManaMode', this.manaMode);
        if (this.me) this.me.manualMana = this.manaMode === 'manual';
        MTG.captureAccountSideAction?.({ type: 'settings', manaMode: this.manaMode });
        this.toast(this.manaMode === 'manual' ? '🖐 Manual mana enabled.' : '✨ Automatic mana enabled.');
        this.render();
      };
      buttons.appendChild(mana);

      if (this.lastResortActive) {
        const recovery = el('button', 'tbtn hudaction lastresortbutton on', '\u{1F6E0}\uFE0F<span>LAST RESORT</span>');
        recovery.type = 'button';
        recovery.title = 'Game paused for manual public-state recovery';
        recovery.setAttribute('aria-label', 'Open active Last Resort recovery controls');
        recovery.onclick = () => { this.showJudge = true; this.render(); };
        buttons.appendChild(recovery);
      }

      const menu = el('button', 'tbtn hudaction menubutton', `${U.icon('menu')}<span>MENU</span>`);
      menu.type = 'button';
      menu.title = 'Game controls and display settings';
      menu.onclick = () => { this.quickMenuOpen = true; this.render(); };
      buttons.appendChild(menu);
      bar.appendChild(buttons);
      return bar;
    }

    renderQuickMenu(g) {
      if (!this.quickMenuOpen) return null;
      if (this.quickMenuOpen === 'plays') return this.renderPlays(g);
      if (this.quickMenuOpen === 'coach') return U.SoloCoach.panel(this);
      if (this.quickMenuOpen === 'report') return this.renderProblemReport(g);
      if (this.quickMenuOpen === 'backgrounds') return this.renderArenaBackgrounds();
      if (this.quickMenuOpen === 'playmats') return this.renderPlaymats();
      if (this.quickMenuOpen === 'audio') return this.renderAudioSettings();
      const overlay = el('div', 'quickmenuov');
      const panel = el('div', 'quickmenu');
      const head = el('div', 'quickmenuhead', '<div><span>Game menu</span><h2>Arena controls</h2></div>');
      const close = el('button', 'quickmenuclose', '×');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close game menu');
      close.onclick = () => { this.quickMenuOpen = false; this.render(); };
      head.appendChild(close);
      panel.appendChild(head);
      const list = el('div', 'quickmenulist');
      const section = title => list.appendChild(el('h3', 'quickmenusection', title));
      const action = (label, meta, run) => {
        const button = el('button', 'quickmenuitem', `<span>${esc(label)}</span><small>${esc(meta)}</small>`);
        button.type = 'button';
        button.onclick = run;
        list.appendChild(button);
        return button;
      };
      if (this.turnPractice) {
        section('Practice · No saves or rewards');
        const retry = action('Retry from turn '+this.turnPractice.turn,
          this.pending || this.react ? 'Restore the same hands and draw order' : 'Available at your next decision', () => {
            if ((this.pending || this.react) && confirm('Restart this practice position? Your current line of play will be lost.'))
              MTG.rematchLastGame();
          });
        retry.disabled=!(this.pending || this.react);
        retry.classList.add('practice-retry');
        action('Back to recording','Leave practice and review the original turn',()=>{
          if(confirm('Leave practice and open the recording?'))location.assign('?replay='+encodeURIComponent(this.turnPractice.link));
        }).classList.add('practice-exit');
      }
      section('Pace & decisions');
      if (this.soloUndo) {
        const history = this.undoState();
        const summary = history.canRedo ? 'Redo or return to an earlier move'
          : history.ready ? 'Take back a move' : history.reason;
        const open = action('Move history', summary, () => {
          if (this.soloUndo && (this.undoState().ready || this.undoState().canRedo)) {
            this.quickMenuOpen = 'undo';
            this.render();
          }
        });
        open.disabled = !history.ready && !history.canRedo;
      }
      if (this.hasCombatReplay?.(g)) action('Replay last combat', 'Review the recorded strikes, blockers and damage', () => {
        this.quickMenuOpen = false;
        this.render();
        this.replayLastCombat();
      });
      action('Dungeons & routes', 'All rooms, effects, and your current progress', () => {
        this.quickMenuOpen = false; this.dungeonPanel = { player: this.me }; this.render();
      });
      this.speed = this.speed || 'normal';
      action('AI turn speed', MTG.SPEEDS[this.speed][2], () => {
        const order = ['normal', 'slow', 'fast', 'turbo'];
        this.speed = order[(order.indexOf(this.speed) + 1) % order.length];
        MTG.savePlayerPreferences({ speed: this.speed });
        this.applySpeed();
        this.render();
      });
      const mode = MTG.PRIO_MODES.find(item => item.key === (this.prioMode || MTG.DEFAULT_PRIO_MODE)) || MTG.PRIO_MODES[0];
      action('Priority stops', mode.label, () => { this.quickMenuOpen = false; this.showStops = true; this.render(); });
      section('Display & accessibility');
      const combatAnimation = action('Combat animation', this.combatAnimationEnabled !== false ? 'On' : 'Off · Replay last combat remains available', () => {
        this.combatAnimationEnabled = this.combatAnimationEnabled === false;
        MTG.setCombatAnimationPreference(this.combatAnimationEnabled);
        this.render();
      });
      combatAnimation.dataset.testid = 'combat-animation-toggle';
      combatAnimation.setAttribute('role', 'switch');
      combatAnimation.setAttribute('aria-checked', String(this.combatAnimationEnabled !== false));
      action('Music & sound', MTG.audio?.preferences.muted ? 'Muted' : 'Fantasy lo-fi · volume & effects', () => {
        this.quickMenuOpen = 'audio'; this.render();
      }).classList.add('audiosettingsopen');
      action('Arena background', U.ARENA_BACKGROUNDS.find(item => item.id === this.arenaBackground)?.label || 'Commander table', () => {
        this.quickMenuOpen = 'backgrounds'; this.render();
      }).classList.add('arenabackgroundopen');
      action('Playmats', U.PLAYMATS.find(item => item.id === this.playmat)?.label || 'Midnight felt', () => {
        this.quickMenuOpen = 'playmats'; this.render();
      }).classList.add('playmatsopen');
      action('Hand card size', this.handSize === 'large' ? 'Large' : 'Standard', () => {
        this.handSize = this.handSize === 'large' ? 'standard' : 'large';
        MTG.savePlayerPreferences({ handSize: this.handSize });
        this.render();
      });
      action('High contrast', document.body.classList.contains('high-contrast') ? 'On' : 'Off', () => {
        const contrast = !document.body.classList.contains('high-contrast');
        document.body.classList.toggle('high-contrast', contrast);
        MTG.savePlayerPreferences({ contrast });
        this.render();
      });
      action('Arena drag controls', this.arenaDragEnabled ? 'On' : 'Off', () => {
        this.arenaDragEnabled = !this.arenaDragEnabled;
        localStorage.setItem('mtgArenaDrag', this.arenaDragEnabled ? '1' : '0');
        this.render();
      });
      action('Centered stack preview', this.stackPopup ? 'On' : 'Off', () => {
        this.stackPopup = !this.stackPopup;
        this.stackPopDismissed = 0;
        localStorage.setItem('mtgStackPop', this.stackPopup ? '1' : '0');
        this.render();
      });
      action('Reduced motion', this.reducedMotion ? 'On' : 'Off', () => {
        this.reducedMotion = !this.reducedMotion;
        localStorage.setItem('mtgReducedMotion', this.reducedMotion ? '1' : '0');
        document.body.classList.toggle('reduced-motion', this.reducedMotion);
        this.render();
      });
      action('Opponent card size', `${Math.round(this.oppScale * 100)}%`, () => {
        const sizes = [0.8, 1, 1.2, 1.4];
        const current = sizes.findIndex(size => Math.abs(size - this.oppScale) < 0.01);
        this.oppScale = sizes[(current + 1 + sizes.length) % sizes.length];
        localStorage.setItem('mtgOppS', String(this.oppScale));
        this.render();
      });
      action('Opponent area height', `${this.oppHeight}%`, () => {
        const heights = [30, 36, 42, 50];
        const current = heights.indexOf(this.oppHeight);
        this.oppHeight = heights[(current + 1 + heights.length) % heights.length];
        localStorage.setItem('mtgOppH', String(this.oppHeight));
        this.render();
      });
      section('Table & profile');
      // A keyboard shortcut means nothing under a finger.
      const fingerOnly = !!window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches;
      action('Find a card or command', fingerOnly ? 'Your hand and public cards' : '⌘K / Ctrl+K · your hand and public cards', () => {
        this.quickMenuOpen = false; this.render(); this.openCommandPalette();
      });
      if (!g.gameOver) action('Table compass', (fingerOnly ? '' : 'V · ') + 'Compare players and browse the battlefield', () => {
        this.quickMenuOpen = false; this.render(); U.openTableCompass(this);
      });
      action('Table information', 'Stack, damage and threat', () => this.openUtility('table'));
      action('Game log', `${g.log.length} events`, () => this.openUtility('log'));
      action('Match timeline', 'Life, creatures and lands by turn', () => U.openMatchTimeline(this));
      if (this.soloAdventure && !this.accountReplay)
        action('Solo journal', this.soloEncounter?.title || 'Quests & cosmetics', () => U.openSoloAdventure(this, 'quests'));
      const account = globalThis.MTGAccount;
      const soloSaveAvailable = !!MTG.activeAccountMatch?.setup;
      if ((soloSaveAvailable || this.deviceSlot) && account && !g.gameOver && U.openPositions)
        action('Save position', 'Keep a separate named copy on this device', () => {
          this.quickMenuOpen = false;
          this.render();
          void U.openPositions({ game: g, ui: this });
        });
      if (soloSaveAvailable && account?.user) {
        action('Save & exit', this.accountSaveStatus?.text || 'Autosave this Solo table to your profile', async () => {
          this.quickMenuOpen = false;
          this.accountSaveStatus = { state: 'saving', text: 'Saving…' };
          this.render();
          const saved = await MTG.flushAccountSave?.({ notify: false });
          if (saved && typeof MTG.exitToMainMenu === 'function') MTG.exitToMainMenu();
        });
      } else if (soloSaveAvailable && account) {
        action('Sign in to save', 'Cloud checkpoint and lifetime stats', () => {
          this.quickMenuOpen = false;
          this.render();
          account.open('login');
        });
      }
      if (this.standardMatch && !g.gameOver) action('Concede game', 'Give this game to your opponent', async () => {
        if (!confirm('Concede this game to the AI?')) return;
        this.quickMenuOpen = false;
        await U.concedeStandardGame(this);
      });
      if (!this.standardMatch && account?.user) action('Profile & stats', `${account.profile?.lifetimeScore || 0} lifetime points`, () => {
        this.quickMenuOpen = false;
        this.render();
        account.open('profile');
      });
      section('Help & recovery');
      action('Report a problem', 'Describe what happened and attach a Solo replay', () => this.openProblemReport(g));
      action('Support & diagnostics', 'Download share-safe debug snapshot', () => this.downloadDebugSnapshot(g));
      const noCorrections = U.serverTable?.(this.liveSession?.room) && !this.liveSession.room.settings.corrections;
      if (!noCorrections && (MTG.DECKS[this.me?.deckName]?.custom || this.pending?.q.type === 'manualResolve')) {
        const canUseJudge = () => ['main', 'manualResolve'].includes(this.pending?.q.type);
        const judge = action('Judge', 'Manual card actions', () => {
          if (!canUseJudge()) return;
          this.quickMenuOpen = false;
          if (this.liveSession) { this.setLastResortActive(true, true); return; }
          this.showJudge = true;
          this.render();
        });
        judge.disabled = !canUseJudge();
        if (judge.disabled) judge.title = 'Available during your main phase or a manual card resolution.';
      }
      const lastResort = action('Last Resort', this.lastResortActive ? 'ACTIVE \u00B7 paused recovery' : 'Emergency public-board recovery', () => {
        this.quickMenuOpen = false;
        if (this.lastResortActive) this.showJudge = true;
        else this.lastResortConfirm = true;
        this.render();
      });
      lastResort.classList.add('lastresortmenu');
      if (noCorrections) lastResort.remove();
      if (this.lastResortActive) lastResort.classList.add('active');
      if (g.diplomacy && g.diplomacy.enabled) action('Diplomacy & Politics', 'Deals and proposals', () => this.openUtility('diplomacy'));
      action('Help & shortcuts', 'Rules and controls', () => { this.quickMenuOpen = false; this.showHelp = true; this.render(); });
      if (this.me?.lost && !g.gameOver && !this.turnPractice) {
        action('I lost', 'Record the loss and return to your profile', () => {
          this.quickMenuOpen = false;
          this.render();
          void this.leaveAsLoss(null);
        });
      }
      action('Main menu', soloSaveAvailable && account?.user ? 'Leave after the latest autosave' : this.deviceSlot ? 'Return to your saved games' : 'Leave the current game', async () => {
        const serverTable = U.serverTable?.(this.liveSession?.room) && !g.gameOver;
        const warning = serverTable ? 'Leave this table? A bot takes over your seat, and another player can have it.'
          : this.deviceSlot && !g.gameOver
          ? this.accountSaveStatus?.state === 'error' ? 'Device saving failed. Leave and lose your unsaved actions?' : 'Leave this game? Your latest device position stays in Saved games.'
          : soloSaveAvailable && account?.user
          ? 'Leave this game? Your latest recorded action will be saved to your profile first.'
          : 'Leave this game? The current game will be lost.';
        if (!confirm(warning)) return;
        if (soloSaveAvailable && account?.user) {
          this.quickMenuOpen = false;
          this.accountSaveStatus = { state: 'saving', text: 'Saving…' };
          this.render();
          if (!await MTG.flushAccountSave?.({ notify: false })) return;
        }
        if (serverTable) await this.liveSession.leaveTable();
        if (typeof MTG.exitToMainMenu === 'function') MTG.exitToMainMenu();
        else if (typeof MTG.showMainMenu === 'function') MTG.showMainMenu();
        else location.reload();
      });
      panel.appendChild(list);
      overlay.appendChild(panel);
      overlay.onclick = event => {
        if (event.target === overlay) { this.quickMenuOpen = false; this.render(); }
      };
      return overlay;
    }

    renderLastResortConfirm() {
      if (!this.lastResortConfirm) return null;
      const ov = el('div', 'overlay dark lastresortconfirm');
      ov.onclick = event => {
        if (event.target === ov) { this.lastResortConfirm = false; this.render(); }
      };
      const modal = el('div', 'modal lastresortwarning');
      modal.setAttribute('role', 'alertdialog');
      modal.innerHTML = `
        <div class="lastresortmark" aria-hidden="true">\u{1F6E0}\uFE0F</div>
        <div class="mtitle">Enable Last Resort?</div>
        <p>This is an emergency recovery tool. It pauses the game at the next safe engine checkpoint and lets you directly correct public state without firing normal card triggers.</p>
        <ul>
          <li>You can change life, mana, counters, controllers, public zones, tokens, permanents and battlefield order.</li>
          <li>You cannot inspect another player or bot hand, library, or face-down card identity.</li>
          <li>Every correction is recorded in the public game log.</li>
        </ul>`;
      const row = el('div', 'btnrow');
      const cancel = el('button', 'pbtn', 'Cancel');
      cancel.onclick = () => { this.lastResortConfirm = false; this.render(); };
      const enable = el('button', 'pbtn danger', 'Enable & pause game');
      enable.dataset.testid = 'enable-last-resort';
      enable.onclick = () => this.setLastResortActive(true);
      row.append(cancel, enable);
      modal.appendChild(row);
      ov.appendChild(modal);
      return ov;
    }

    captureProblemReport(g) {
      let save = null;
      try { save = MTG.captureActiveSoloSave?.(g) || null; } catch {}
      return MTG.buildProblemReport(g, MTG.renderGameState(), {
        save, presentationError: this.renderRecoveryDiagnostics(g),
      });
    }

    openProblemReport(g) {
      if (typeof window !== 'undefined' && window._ui !== this) return;
      try {
        const captured = this.captureProblemReport(g);
        this.problemReportDraft = { captured, description: '', includeReplay: !!captured.replay };
        this.quickMenuOpen = 'report';
        this.render();
      } catch (error) { this.toast(`Report could not be prepared: ${error.message}`); }
    }

    downloadProblemReport(report) {
      const body = JSON.stringify(report, null, 2) + '\n';
      const blob = new Blob([body], { type: 'application/json' });
      if (blob.size > MTG.PROBLEM_REPORT_DOWNLOAD_MAX_BYTES) throw new Error('This report is larger than 8 MB. Download public diagnostics without the Solo replay.');
      const href = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = href;
      link.download = `commander-problem-${report.createdAt.replace(/[^\dT]/g, '-')}.json`;
      document.body.appendChild(link);
      try { link.click(); } finally { link.remove(); setTimeout(() => URL.revokeObjectURL(href), 1000); }
    }

    renderProblemReport(g) {
      const draft = this.problemReportDraft;
      if (!draft) { this.quickMenuOpen = false; return null; }
      const overlay = el('div', 'quickmenuov overlay dark');
      overlay._problemReportDraft = draft;
      const isCurrent = () => this.problemReportDraft === draft && this.quickMenuOpen === 'report' &&
        (typeof window === 'undefined' || window._ui === this);
      const panel = el('section', 'modal problemreport');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-label', 'Report a problem');
      const captured = draft.captured;
      panel.innerHTML = `<h2 class="mtitle">Report a problem</h2>
        <p>Captured at turn ${Number(captured.diagnostics.checkpoint.turn) || 0}. Describe what you expected and what happened.</p>
        <label for="problem-description">What happened?</label>
        <textarea id="problem-description" data-testid="problem-description" maxlength="2000" rows="4" placeholder="For example: I returned an attacker for Yuriko, but she did not enter."></textarea>
        <p class="problemreportprivacy">The downloaded file can be attached to your support message. Nothing is sent automatically.</p>`;
      const description = panel.querySelector('textarea');
      description.value = draft.description;
      description.oninput = () => { if (isCurrent()) draft.description = description.value; };
      if (captured.replay) {
        const label = el('label', 'problemreportreplay');
        const input = document.createElement('input'); input.type = 'checkbox'; input.checked = draft.includeReplay;
        input.onchange = () => { if (isCurrent()) draft.includeReplay = input.checked; };
        label.append(input, document.createTextNode('Include Solo replay — all saved cards and recorded choices'));
        panel.appendChild(label);
      } else panel.appendChild(el('p', 'problemreportprivacy', esc(captured.replayUnavailable)));
      const status = el('p', 'problemreportstatus'); status.setAttribute('role', 'status');
      const row = el('div', 'btnrow');
      const close = el('button', 'pbtn', 'Cancel');
      close.onclick = () => {
        if (!isCurrent()) return;
        this.quickMenuOpen = false; this.problemReportDraft = null; this.render();
      };
      const download = el('button', 'pbtn primary', 'Download report');
      download.onclick = () => {
        if (!isCurrent()) return;
        try {
          this.downloadProblemReport(MTG.problemReportForDownload(captured, draft.description, draft.includeReplay));
          this.quickMenuOpen = false; this.problemReportDraft = null;
          this.toast('Report downloaded. Attach the file when describing this problem.');
          this.render();
        } catch (error) { status.textContent = error.message; }
      };
      row.append(close, download); panel.append(status, row); overlay.appendChild(panel);
      overlay.onclick = event => { if (event.target === overlay) close.click(); };
      overlay.addEventListener('keydown', event => {
        // Typing, shortcuts and Escape belong to this editor, never to the
        // waiting gameplay decision underneath it. Native controls and the
        // dialog's Tab trap still handle their own keys before this bubbles.
        event.stopPropagation();
        if (event.key === 'Escape') { event.preventDefault(); close.click(); }
      });
      return overlay;
    }

    downloadDebugSnapshot(g) {
      const bundle = MTG.buildDebugBundle(g, MTG.renderGameState());
      const presentationError = this.renderRecoveryDiagnostics(g);
      if (presentationError) bundle.presentationError = presentationError;
      const blob = new Blob([JSON.stringify(bundle, null, 2) + '\n'], { type: 'application/json' });
      const href = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = href;
      link.download = MTG.debugBundleFilename(g);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 0);
      this.quickMenuOpen = false;
      this.toast(`Debug snapshot downloaded · seed ${bundle.reproduction.seed} · turn ${bundle.checkpoint.turn}.`);
      this.render();
    }

    renderTopbar(g) { return this.renderArenaHeader(g); }

    visibleOpponentSeats(g) {
      const seats = [];
      let seatNo = 0;
      const viewerIndex = g.players.indexOf(this.me);
      for (let offset = 1; offset < g.players.length; offset++) {
        const player = g.players[(viewerIndex + offset) % g.players.length];
        seatNo++;
        if (!player.lost) seats.push({ player, seatNo });
      }
      return seats;
    }

    zoneCounter(player, zone, options = {}) {
      const labels = { hand: 'Hand', library: 'Library', 'library-top': 'Library', graveyard: 'Graveyard', exile: 'Exile', command: 'Command', junkyardV87:'Attraction junkyard', outsideGameV87:'Outside game' };
      const key = zone === 'library-top' ? 'library' : zone;
      const count = player[key]?.length || 0;
      const label = labels[zone] || zone;
      const publicZone = ['graveyard', 'exile', 'command', 'junkyardV87'].includes(zone)||zone==='outsideGameV87'&&player===this.me;
      const interactive = publicZone || !!options.onClick;
      const control = el(interactive ? 'button' : 'span', 'zonecounter zone-' + key + (interactive ? ' zbtn' : ''),
        `${U.icon(key === 'hand' ? 'cards' : key === 'command' ? 'crown' : key)}<span class="zonecounterlabel">${label}</span><b>${count}</b>`);
      control.dataset.z = zone;
      control.title = `${player === this.me ? 'Your' : player.name + "'s"} ${label.toLowerCase()}: ${count} card${count === 1 ? '' : 's'}`;
      control.setAttribute('aria-label', `${player.name}: ${label}, ${count} card${count === 1 ? '' : 's'}${interactive ? '. Open to inspect.' : ''}`);
      if (interactive) {
        control.type = 'button';
        control.onclick = event => {
          event.stopPropagation();
          if (options.onClick) options.onClick();
          else {
            if (options.returnPlayer) this.playerSheet = null;
            this.zoneBrowse = { player, zone, returnPlayer: options.returnPlayer }; this.render();
          }
        };
        this.markTargetZone(control, player, zone);
      }
      return control;
    }

    libraryTopSources(g, player) {
      if (g.onlinePresentation) return (player.presentation.libraryTopSources || []).map(id => g.ref(id)).filter(Boolean);
      return [...new Set([...g.bf().filter(source => !source.cur?.abilitiesDisabled && (MTG.oracleLibraryFlagV20(source.def.oracleRevealAllLibrariesV17,g,source) || source.ctrl === player &&
        (MTG.oracleLibraryFlagV20(source.def.revealAllTop,g,source) || player === this.me && MTG.oracleLibraryFlagV20(source.def.revealOwnTop,g,source)))),...(player===this.me?MTG.oracleLibraryTopSourcesV67?.(g,player)||[]:[]),...(MTG.oracleLibraryTopSourcesV73?.(g,player)||[])])];
    }

    visibleLibraryTop(g, player) {
      return this.libraryTopSources(g, player).length ? player.library[player.library.length - 1] || null : null;
    }

    renderOpponents(g) {
      this.collapsed = this.collapsed || new Set();
      const outer = el('div', 'oppsouter');
      const activeAiTurn = !!(g.turnPlayer && g.turnPlayer.isAI && g.turnPlayer !== this.me);
      const wrap = el('div', 'oppswrap' + (activeAiTurn ? ' active-ai-turn' : ''));
      const visibleSeats = this.visibleOpponentSeats(g);
      wrap.dataset.opponentCount = String(visibleSeats.length);
      // podesivo: visina zone (povlačenjem) i veličina karata (− / +)
      wrap.style.setProperty('--opp-h', `calc(${this.oppHeight} * var(--dvhu))`);
      wrap.style.setProperty('--opp-scale', String(this.oppScale));
      for (const { player: p, seatNo } of visibleSeats) {
        const meta = MTG.DECK_META[p.deckName] || {};
        const isActiveAi = activeAiTurn && g.turnPlayer === p;
        const isMonarch = g.monarch === p;
        const statusEffects = this.playerStatusEffects(g, p);
        const row = el('div', `opprow seat-${seatNo}` + (g.turnPlayer === p ? ' active' : '') +
          (isActiveAi ? ' activeai' : '') + (isMonarch ? ' monarch' : '') + (statusEffects.length ? ' has-effects' : ''));
        row.dataset.seat = String(seatNo).padStart(2, '0');
        row.dataset.playerId = String(p.idx);
        if (isMonarch) row.title = `${p.name} is the Monarch`;
        row.style.setProperty('--seat-accent', COLHEX[(meta.colors || [])[0]] || '#778f63');
        if (isActiveAi) row.style.setProperty('--opp-scale', String(Math.min(2, this.oppScale * 1.2)));
        const isCandidate = this.isCandidate(p);
        const isSelectedTarget = this.selectedTargetIndex(p) >= 0;
        const proliferateChoice = !!(this.pending && this.pending.q && this.pending.q.spec && this.pending.q.spec.what === 'proliferate');
        const collapsed = this.collapsed.has(p.idx);
        // header
        const head = el('div', 'opphead' + (isCandidate ? ' targetable' : ''));
        this.registerArenaDropTarget(head, { kind: 'entity', value: p });
        head.title = isCandidate ? `Choose ${p.name} ${proliferateChoice ? 'for proliferate' : 'as the target'}`
          : collapsed ? `Expand ${p.name}'s battlefield` : `Collapse ${p.name}'s battlefield`;
        const cmdList = (p.commanders && p.commanders.length) ? p.commanders : p.command;
        const cmdState = cmdList.map(c => ({ battlefield: 'Battlefield', command: 'CZ', graveyard: 'Graveyard', exile: 'Exile', hand: 'Hand', library: 'Library', stack: 'Stack' })[c.zone] || c.zone)
          .join(' / ') || '-';
        const cmdTitle = cmdList.map(c => `${c.name} (${c.zone})`).join(' · ');
        const styleMeta = p.isAI && p.aiStyle && MTG.AI_STYLES && MTG.AI_STYLES[p.aiStyle];
        head.innerHTML = `
          <span class="chev">${collapsed ? '▸' : '▾'}</span>
          <span class="seatindex">${String(seatNo).padStart(2, '0')}</span>
          <span class="oppname">${isMonarch ? `<i class="seatcrown" aria-label="Monarch">${U.icon('crown')}</i> ` : ''}${U.icon('player', 'oppidentityicon')} ${esc(p.name)}</span>
          ${isActiveAi ? '<span class="activeaitag">ACTIVE TURN</span>' : ''}
          ${styleMeta ? `<span class="personachip${styleMeta.portrait ? ' hasportrait' : ''}" title="Style: ${escAttr(styleMeta.label)}">${styleMeta.portrait ? `<img src="${styleMeta.portrait}" alt="" onerror="MTG.imgFail(this)">` : styleMeta.icon} ${esc(styleMeta.label)}</span>` : ''}
          <span class="playerlifetotals"><span class="opplife${this.lifeBandClass(p)}" role="button" tabindex="0" aria-label="${esc(p.name)}: ${p.life} life. Open player details." title="Open ${esc(p.name)} details">${U.icon('life')}<b>${p.life}</b></span>${this.poisonBadge(p)}${this.energyBadge(p)}${this.experienceBadge(p)}${this.radBadge(p)}</span>
          <span class="oppmeta">${statusEffects.length ? ` <button type="button" class="playereffectsbadge" title="${esc(statusEffects.map(effect => `${effect.label}: ${effect.detail}`).join(' · '))}"><span>${U.icon('effects')}</span><b>${statusEffects.length}</b><small>EFFECTS</small></button>` : ''}</span>
          ${this.standardMatch ? '' : `<span class="oppcmd" title="${esc(cmdTitle)}">${U.icon('crown')}${esc(cmdState)}</span>`}
          <button class="tbtn small" type="button" aria-label="Open ${esc(p.name)} player details" title="Open ${esc(p.name)} player details">${U.icon('info')}</button>`;
        head.querySelector('.tbtn.small').onclick = (e) => { e.stopPropagation(); this.playerSheet = p; this.render(); };
        const dungeonButton = this.dungeonButton(p);
        if (dungeonButton) head.appendChild(dungeonButton);
        const libraryTop = this.visibleLibraryTop(g, p);
        if (libraryTop) {
          const topCard = el('button', 'zbtn');
          Object.assign(topCard.style, { display: 'block', maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
          topCard.type = 'button';
          topCard.dataset.testid = 'opponent-library-top';
          topCard.dataset.cname = libraryTop.name;
          topCard.dataset.iid = String(libraryTop.iid);
          topCard.textContent = `Top: ${libraryTop.name}`;
          topCard.title = `${p.name}'s publicly revealed library top: ${libraryTop.name}`;
          topCard.setAttribute('aria-label', `${p.name}'s revealed library top: ${libraryTop.name}. Open card details.`);
          topCard.onclick = e => { e.stopPropagation(); this.sheet = { card: libraryTop }; this.render(); };
          head.querySelector('.oppmeta').appendChild(topCard);
        }
        const effectsBadge = head.querySelector('.playereffectsbadge');
        if (effectsBadge) effectsBadge.onclick = (e) => { e.stopPropagation(); this.playerSheet = p; this.render(); };
        // EDHLAB-style: life tap = detalji (commander dmg itd.), ostatak = collapse
        head.querySelector('.opplife').onclick = (e) => {
          if (isCandidate || isSelectedTarget) return; // pusti glavni handler
          e.stopPropagation(); this.playerSheet = p; this.render();
        };
        head.querySelector('.opplife').onkeydown = (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault(); e.currentTarget.click();
        };
        head.onclick = () => {
          if (isSelectedTarget) { this.removeTargetCandidate(p); return; }
          if (isCandidate) { this.pickCandidate(p); return; }
          if (this.collapsed.has(p.idx)) this.collapsed.delete(p.idx); else this.collapsed.add(p.idx);
          this.render();
        };
        if (isSelectedTarget) this.markSelectedTarget(head, p);
        row.appendChild(head);
        const zones = el('div', 'ct-player-zones');
        zones.setAttribute('aria-label', `${p.name}: card zones`);
        for (const zone of ['hand', 'library', 'graveyard', 'exile']) zones.appendChild(this.zoneCounter(p, zone));
        row.appendChild(zones);
        if (isActiveAi) row.appendChild(this.renderTurnTimeline(g, p));
        // board strip (always visible unless collapsed)
        if (!collapsed) {
          const strip = el('div', 'oppstrip battlefieldstrip');
          const groups = this.battlefieldGroups(g, p);
          const boardMain = el('div', 'oppboardmain');
          const creatures = this.permanentLane(g, 'CREATURES', groups.creatures, { sm: true, className: 'creaturelane' });
          const support = this.permanentLane(g, 'ENCHANTMENTS · SUPPORT', groups.support, { sm: true, className: 'supportlane' });
          if (creatures) boardMain.appendChild(creatures);
          if (support) boardMain.appendChild(support);
          if (boardMain.children.length) strip.appendChild(boardMain);

          // Lands and noncreature mana artifacts share one resource lane.
          const lands = g.lands(p).filter(land => !land.is('Creature'));
          const untapped = lands.filter(l => !l.tapped).length;
          const resources = el('section', 'oppresourcelane');
          resources.appendChild(el('div', 'boardlanelabel', 'LANDS · MANA'));
          const resourceCards = el('div', 'oppresourcecards');
          for (const entry of this.groupPerms(groups.manaArtifacts)) {
            resourceCards.appendChild(this.permanentPile(g, entry.card, { sm: true, stackN: entry.n }));
          }
          if (lands.length) {
            const lc = el('div', 'oppLands', `🌍<br>${untapped}/${lands.length}`);
            // Which lands this count stands for (motion.js flies a land to it).
            lc.dataset.landIids = lands.map(land => land.iid).join(' ');
            lc.title = 'Lands (untapped/total)';
            lc.onclick = () => { this.playerSheet = p; this.render(); };
            resourceCards.appendChild(lc);
          }
          if (resourceCards.children.length) {
            resources.appendChild(resourceCards);
            strip.appendChild(resources);
          }
          if (!groups.all.length && !lands.length) strip.appendChild(el('div', 'emptystrip', 'empty battlefield'));
          row.appendChild(strip);
        }
        wrap.appendChild(row);
      }
      outer.appendChild(wrap);

      // --- kontrole veličine AI tabli ---
      const bar = el('div', 'oppsizebar');
      const setScale = (v) => {
        this.oppScale = Math.max(0.6, Math.min(2, Math.round(v * 20) / 20));
        localStorage.setItem('mtgOppS', String(this.oppScale));
        $('#game .oppswrap')?.style.setProperty('--opp-scale', String(this.oppScale));
        val.textContent = Math.round(this.oppScale * 100) + '%';
        this.fitBattlefieldLanes();
      };
      const minus = el('button', 'zbtn', '−');
      minus.title = 'Smaller opponent cards';
      minus.onclick = () => setScale(this.oppScale - 0.1);
      const plus = el('button', 'zbtn', '+');
      plus.title = 'Larger opponent cards';
      plus.onclick = () => setScale(this.oppScale + 0.1);
      const val = el('div', 'zval', Math.round(this.oppScale * 100) + '%');
      const reset = el('button', 'zbtn', '↺');
      reset.title = 'Reset to default (100%, 42% height)';
      reset.onclick = () => {
        setScale(1);
        this.oppHeight = 42;
        localStorage.setItem('mtgOppH', '42');
        $('#game .oppswrap')?.style.setProperty('--opp-h', 'calc(42 * var(--dvhu))');
        this.fitBattlefieldLanes();
      };
      bar.appendChild(el('div', '', 'Opponents'));
      bar.appendChild(el('div', 'zspacer'));
      bar.appendChild(minus); bar.appendChild(val); bar.appendChild(plus); bar.appendChild(reset);
      outer.appendChild(bar);

      // --- hvatište: povlačenjem se mijenja visina zone protivnika ---
      const grip = el('div', 'oppresize');
      grip.title = 'Drag to change the opponents battlefield height';
      const startDrag = (ev) => {
        const startY = ev.touches ? ev.touches[0].clientY : ev.clientY;
        const startH = this.oppHeight;
        grip.classList.add('drag');
        const move = (e2) => {
          const cy = e2.touches ? e2.touches[0].clientY : e2.clientY;
          const dvh = ((cy - startY) / window.innerHeight) * 100;
          this.oppHeight = Math.max(14, Math.min(74, Math.round(startH + dvh)));
          $('#game .oppswrap')?.style.setProperty('--opp-h', `calc(${this.oppHeight} * var(--dvhu))`);
          this.fitBattlefieldLanes();
          if (e2.cancelable) e2.preventDefault();
        };
        const up = () => {
          grip.classList.remove('drag');
          localStorage.setItem('mtgOppH', String(this.oppHeight));
          window.removeEventListener('mousemove', move);
          window.removeEventListener('mouseup', up);
          window.removeEventListener('touchmove', move);
          window.removeEventListener('touchend', up);
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
        window.addEventListener('touchmove', move, { passive: false });
        window.addEventListener('touchend', up);
      };
      grip.addEventListener('mousedown', startDrag);
      grip.addEventListener('touchstart', startDrag, { passive: true });
      outer.appendChild(grip);
      return outer;
    }

    renderTurnTimeline(g, player) {
      const timeline = el('section', 'turntimeline');
      timeline.setAttribute('aria-label', `${player.name} public turn activity`);
      const recent = g.log.filter(entry => entry.t === g.turnNo).slice(-3);
      timeline.innerHTML = `
        <div class="turntimelinehead"><span>${U.icon('player')}</span><div><small>PUBLIC BOT TURN</small><b>${esc(player.name)} · ${esc(this.phaseName(g))}</b></div></div>
        <ol>${(recent.length ? recent : [{ msg: `${player.name} is considering legal actions.` }]).map((entry, index, rows) =>
          `<li${index === rows.length - 1 ? ' class="current"' : ''}><i></i><span>${esc(entry.msg)}</span></li>`).join('')}</ol>`;
      return timeline;
    }

    renderCenter(g) {
      const wrap = el('div', 'center');
      this.registerArenaDropTarget(wrap, { kind: 'cast-zone' });
      if (g.combat && g.combat.attackers && g.combat.attackers.length) {
        const map = el('div', 'combatmap');
        map.appendChild(el('div', 'combatmaptitle', `Combat · ${esc(this.phaseName(g))}`));
        const lanes = new Map();
        // Tapped-and-attacking entrants are registered before their entry
        // choices finish. Preview only the currently available battlefield.
        const battlefield = new Set(g.bf());
        for (const attacker of g.combat.attackers) {
          if (!battlefield.has(attacker)) continue;
          const target = attacker.attacking;
          if (!target) continue;
          if (!lanes.has(target)) lanes.set(target, []);
          lanes.get(target).push(attacker);
        }
        for (const [target, attackers] of lanes) {
          const targetOwner = MTG.defendingPlayerV92(target);
          const lane = el('div', 'combatlane' + (target === this.me || targetOwner === this.me ? ' tome' : ''));
          const cards = el('div', 'combatattackers');
          let rawDamage = 0;
          for (const attacker of attackers) {
            rawDamage += g.dmgAmount(attacker, 'normal');
            const item = el('div', 'combatunit');
            this.registerArenaDropTarget(item, { kind: 'entity', value: attacker });
            const blocked = attacker.blockedBy && attacker.blockedBy.length;
            item.innerHTML = `${cardArtHTML(attacker)}
              <span><b>${esc(attacker.name)}</b><small>${attacker.power}/${attacker.toughness}${blocked ? ` · blocked by ${esc(attacker.blockedBy.map(b => b.name).join(', '))}` : ''}</small></span>`;
            item.onclick = () => { this.sheet = { card: attacker }; this.render(); };
            cards.appendChild(item);
          }
          lane.appendChild(cards);
          lane.appendChild(el('div', 'combatarrow', '<span></span>'));
          const destinationRemoved = target.combatDestinationRemoved === true;
          const targetDetail = destinationRemoved
            ? `No attack destination · original defender ${targetOwner.name}`
            : target instanceof MTG.Player
            ? `${target.life} life`
            : target.is('Battle')?`Battle · ${target.counters.defense||0} defense · protected by ${target.protector?.name||'unassigned'}`:`Planeswalker · ${target.counters.loyalty || 0} loyalty · ${targetOwner.name}`;
          lane.appendChild(el('div', 'combatdefender', `<b>${esc(target.name)}</b><span>${esc(targetDetail)} · ${attackers.length} attacker${attackers.length === 1 ? '' : 's'}${destinationRemoved ? '' : ` · up to ${rawDamage} damage`}</span>`));
          map.appendChild(lane);
        }
        wrap.appendChild(map);
      }
      if (g.stack.length) {
        const st = el('div', 'stack');
        st.appendChild(el('div', 'stacktitle', `STACK (${g.stack.length})`));
        const first = this.automaticTriggerStack(g) ? g.stack.length - 1 : 0;
        for (let i = g.stack.length - 1; i >= first; i--) {
          const so = g.stack[i];
          const item = el('div', 'stackitem' + (i === g.stack.length - 1 ? ' top' : '') + (so.isCopy ? ' copy' : ''));
          this.registerArenaDropTarget(item, { kind: 'entity', value: so });
          item.innerHTML = `<b>${esc(this.stackDisplayName(so))}</b><span class="who">${esc(so.ctrl.name)}</span><small class="stackinlinegoal">🎯 ${esc(this.stackTargetSummary(so))}</small>`;
          const targetFlow = this.renderStackTargetFlow(so, { compact: true, includeSource: true, maxTargets: 4 });
          if (targetFlow) item.appendChild(targetFlow);
          if (this.markSelectedTarget(item, so)) { /* selected stack target remains removable */ }
          else if (this.isCandidate(so)) { item.classList.add('targetable'); item.onclick = () => this.pickCandidate(so); }
          else if (so.card) item.onclick = () => { this.sheet = { card: so.card, stack: true }; this.render(); };
          st.appendChild(item);
        }
        wrap.appendChild(st);
      }
      return wrap;
    }

    // EDHLAB-style stacking of identical cards (tokens etc.)
    groupPerms(perms) {
      const pd = this.pending;
      const expand = pd && ['attackers', 'blockers', 'chooseTargets'].includes(pd.q.type);
      if (expand) return perms.map(c => ({ card: c, n: 1 }));
      const groups = new Map();
      const out = [];
      for (const c of perms) {
        const key = c.commander || c.attachments.length || c.attacking || c.blocking || c.meta.prepared || c.meta.cursedPlayer
          ? 'solo' + c.iid
          : `${c.name}|${c.tapped}|${c.sick}|${c.is('Creature') ? c.power + '/' + c.toughness : ''}|${JSON.stringify(c.counters)}|${c.damage || 0}|${!!c.deathtouched}|${c.isToken}`;
        if (groups.has(key)) groups.get(key).n++;
        else { const entry = { card: c, n: 1 }; groups.set(key, entry); out.push(entry); }
      }
      return out;
    }

    attachedHost(g, card) {
      if (!card || !card.attachedTo) return null;
      const host = g.byIid(card.attachedTo);
      return host && host.zone === 'battlefield' && !host.phasedOut ? host : null;
    }

    attachedCards(g, host) {
      return (host.attachments || []).map(iid => g.byIid(iid)).filter(card =>
        card && card.zone === 'battlefield' && !card.phasedOut && card.attachedTo === host.iid);
    }

    attachedCard(g, card, host, opts = {}) {
      const equipment = card.hasSub('Equipment');
      const item = el('div', 'attachedcard' + (opts.sm ? ' sm' : '') +
        (card.tapped ? ' tapped' : '') + (equipment ? ' equipment' : ' aura'));
      this.registerArenaDropTarget(item, { kind: 'entity', value: card });
      item.dataset.cname = card.name;
      item.dataset.iid = String(card.iid);
      item.title = `${card.name}: ${equipment ? 'equipped' : 'attached'} to ${host.name}`;
      item.innerHTML = `${cardArtHTML(card)}
        <span><small>${equipment ? 'EQUIPMENT' : 'AURA'}</small><b>${esc(card.name.split(' // ')[0])}</b></span>`;
      if (this.actable && this.actable.has(card.iid)) item.classList.add('actable');
      if (this.markSelectedTarget(item, card)) {
        return item;
      } else if (this.isCandidate(card)) {
        item.classList.add('targetable');
        item.onclick = () => this.pickCandidate(card);
      } else {
        item.onclick = () => { this.sheet = { card }; this.render(); };
      }
      return item;
    }

    permanentPile(g, card, opts = {}) {
      const attachments = this.attachedCards(g, card);
      if (!attachments.length) return this.miniCard(g, card, opts);
      const pile = el('div', 'permanentpile' + (opts.sm ? ' sm' : '') + ' equipped');
      pile.dataset.host = card.name;
      pile.appendChild(this.miniCard(g, card, opts));
      const tray = el('div', 'attachmenttray');
      for (const attached of attachments) tray.appendChild(this.attachedCard(g, attached, card, opts));
      pile.appendChild(tray);
      return pile;
    }

    landGroups(g, p) {
      const groups = {};
      for (const l of g.lands(p).filter(land => !land.is('Creature'))) {
        const key = l.name;
        (groups[key] = groups[key] || []).push(l);
      }
      return groups;
    }

    isManaArtifact(card) {
      if (!card || !card.is('Artifact') || card.is('Creature')) return false;
      const ownMana = card.def && card.def.mana;
      const grantedMana = card.cur && card.cur.extraMana;
      return !!ownMana || !!(grantedMana && grantedMana.length);
    }

    battlefieldGroups(g, p) {
      // Animated lands are creatures on the battlefield right now. Render
      // them as individual combat permanents instead of hiding them inside
      // the summarized land/resource counter.
      const all = g.bf().filter(card => card.ctrl === p && (!card.is('Land') || card.is('Creature')));
      const visible = all.filter(card => !this.attachedHost(g, card));
      const creatures = visible.filter(card => card.is('Creature'));
      const manaArtifacts = visible.filter(card => this.isManaArtifact(card));
      const enchantments = visible.filter(card =>
        !card.is('Creature') && !this.isManaArtifact(card) && card.is('Enchantment'));
      const otherSupport = visible.filter(card =>
        !card.is('Creature') && !this.isManaArtifact(card) && !card.is('Enchantment'));
      return { all, creatures, manaArtifacts, support: enchantments.concat(otherSupport) };
    }

    permanentLane(g, label, cards, opts = {}) {
      if (!cards.length) return null;
      const lane = el('section', `boardlane ${opts.className || ''}`.trim());
      lane.appendChild(el('div', 'boardlanelabel', label));
      const cardWrap = el('div', 'boardlanecards');
      for (const entry of this.groupPerms(cards)) {
        cardWrap.appendChild(this.permanentPile(g, entry.card, { sm: !!opts.sm, stackN: entry.n }));
      }
      lane.appendChild(cardWrap);
      return lane;
    }

    renderMyBoard(g) {
      const me = this.me;
      const wrap = el('div', 'myboard');
      this.registerArenaDropTarget(wrap, { kind: 'cast-zone' });
      const battlefield = this.battlefieldGroups(g, me);
      const row1 = el('div', 'cardrow mybattlefieldmain');
      const creatures = this.permanentLane(g, 'CREATURES', battlefield.creatures, { className: 'creaturelane' });
      const support = this.permanentLane(g, 'ENCHANTMENTS · SUPPORT', battlefield.support, { className: 'supportlane' });
      if (creatures) row1.appendChild(creatures);
      if (support) row1.appendChild(support);
      if (!battlefield.all.length) row1.appendChild(el('div', 'emptyrow', 'Your battlefield is empty'));
      if (row1.children.length) wrap.appendChild(row1);
      // lands & info row
      const row2 = el('div', 'landrow');
      const resourceZone = el('section', 'resourcezone');
      this.registerArenaDropTarget(resourceZone, { kind: 'land-zone' });
      resourceZone.appendChild(el('div', 'boardlanelabel', 'LANDS · MANA'));
      const landStrip = el('div', 'landstrip');
      const groups = this.landGroups(g, me);
      // A target is one permanent, even when equal-name lands usually share a
      // compact chip. Keep each legal/selected copy reachable during targeting.
      const landEntries = Object.entries(groups).flatMap(([name, lands]) =>
        this.pending?.q.type === 'chooseTargets' && lands.some(card => this.isCandidate(card) || this.selectedTargetIndex(card) >= 0)
          ? lands.map(card => [name, [card]]) : [[name, lands]]);
      for (const [name, lands] of landEntries) {
        const untapped = lands.filter(l => !l.tapped).length;
        const lc = el('div', 'landstack' + (untapped === 0 ? ' tapped' : ''));
        lc.dataset.iid = String(lands[0].iid);
        lc.dataset.landIids = lands.map(land => land.iid).join(' ');
        this.registerArenaDropTarget(lc, { kind: 'entity', value: lands[0] });
        const cols = (lands[0].def.producesColors || []).map(c => `<span class="dot" style="background:${COLHEX[c]}"></span>`).join('');
        lc.innerHTML = `<div class="lname">${esc(name)}</div><div>${cols}</div><div class="lcount">${untapped}/${lands.length}</div>`;
        const selectedLand = lands.find(l => this.selectedTargetIndex(l) >= 0);
        const cand = lands.find(l => this.isCandidate(l));
        if (selectedLand) this.markSelectedTarget(lc, selectedLand);
        else if (cand) { lc.classList.add('targetable'); lc.onclick = () => this.pickCandidate(cand); }
        else lc.onclick = () => { this.sheet = { card: lands[0] }; this.render(); };
        landStrip.appendChild(lc);
      }
      if (landStrip.children.length) resourceZone.appendChild(landStrip);
      if (battlefield.manaArtifacts.length) {
        const manaArtifacts = el('div', 'manaartifactstrip');
        for (const entry of this.groupPerms(battlefield.manaArtifacts)) {
          manaArtifacts.appendChild(this.permanentPile(g, entry.card, { sm: true, stackN: entry.n }));
        }
        resourceZone.appendChild(manaArtifacts);
      }
      const arenaLandReady = this.arenaDragEnabled && this.pending &&
        ['main', 'priority'].includes(this.pending.q.type) && (this.pending.q.lands || []).length > 0;
      if (arenaLandReady && resourceZone.children.length === 1) {
        resourceZone.appendChild(el('div', 'arenalandempty', 'Drop a land here'));
      }
      if (resourceZone.children.length > 1) row2.appendChild(resourceZone);
      // mana pool
      const pool = me.pool;
      const poolStr = Object.entries(pool).filter(([k, v]) => v > 0)
        .map(([k, v]) => `<span class="manapoolchip">${manaGlyph(k, 'poolglyph')}<b>${v}</b></span>`).join('');
      const libraryTopSources = this.libraryTopSources(g, me);
      const maySeeLibraryTop = libraryTopSources.length > 0;
      const libraryTop = maySeeLibraryTop ? me.library[me.library.length - 1] : null;
      const pendingMain = this.actionQuestion();
      const libraryTopPlayableNow = !!(libraryTop && pendingMain && (
        (pendingMain.lands || []).includes(libraryTop) ||
        (pendingMain.casts || []).some(entry => entry.card === libraryTop)
      ));
      const libraryTopPermitted = g.onlinePresentation ? !!me.presentation.libraryTopPermitted : !!(libraryTop && (MTG.C1920?.elshaTop(g,me,libraryTop)||libraryTopSources.some(source => {
        if (typeof source.def.playTop !== 'function') return false;
        try { return source.def.playTop(g, source, libraryTop, me); } catch { return false; }
      })));
      const info = el('div', 'meinfo');
      info.dataset.playerId = String(me.idx);
      if (g.monarch === me) info.classList.add('monarch');
      const statusEffects = this.playerStatusEffects(g, me);
      if (statusEffects.length) info.classList.add('has-effects');
      info.innerHTML = `<div class="seatyou"><span>04</span><small>YOU</small></div><div class="playerlifetotals"><div class="melife${this.lifeBandClass(me)}" role="button" tabindex="0" aria-label="You: ${me.life} life. Open player details." title="Open your player details">${me.life}<small>life</small></div>${this.poisonBadge(me)}${this.energyBadge(me)}${this.experienceBadge(me)}${this.radBadge(me)}</div>
        ${g.monarch === me ? `<div class="memonarch"><span>${U.icon('crown')}</span><b>MONARCH</b></div>` : ''}
        ${statusEffects.length ? `<button type="button" class="playereffectsbadge mine" title="${esc(statusEffects.map(effect => `${effect.label}: ${effect.detail}`).join(' · '))}"><span>${U.icon('effects')}</span><b>${statusEffects.length}</b><small>EFFECTS</small></button>` : ''}
        <div class="manapool">${poolStr}</div>
        <div class="zbtns"></div>`;
      const zones = info.querySelector('.zbtns');
      zones.appendChild(this.zoneCounter(me, 'hand'));
      zones.appendChild(this.zoneCounter(me, 'library-top', libraryTop ? { onClick: () => {
        this.sheet = { card: libraryTop }; this.render();
      } } : {}));
      for (const zone of ['graveyard', 'exile']) zones.appendChild(this.zoneCounter(me, zone));
      const effectsBadge = info.querySelector('.playereffectsbadge');
      const dungeonButton = this.dungeonButton(me);
      if (dungeonButton) info.appendChild(dungeonButton);
      if (effectsBadge) effectsBadge.onclick = () => { this.playerSheet = me; this.render(); };
      const myLife = info.querySelector('.melife');
      this.registerArenaDropTarget(myLife, { kind: 'entity', value: me });
      if (this.markSelectedTarget(myLife, me)) {
        // selected player target can be removed directly
      } else if (this.isCandidate(me)) {
        myLife.classList.add('targetable');
        const proliferateChoice = !!(this.pending && this.pending.q && this.pending.q.spec && this.pending.q.spec.what === 'proliferate');
        myLife.title = `Choose ${me.name} ${proliferateChoice ? 'for proliferate' : 'as the target'}`;
        myLife.onclick = () => this.pickCandidate(me);
      } else {
        myLife.onclick = () => { this.playerSheet = me; this.render(); };
      }
      myLife.onkeydown = (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault(); e.currentTarget.click();
      };
      const playerRail = el('div', 'playerrail' + (libraryTop ? ' has-library-top' : ''));
      if (libraryTop) {
        const sourceNames = libraryTopSources.map(source => source.name).filter((name, index, list) => list.indexOf(name) === index);
        const landPlayUsed = libraryTop.is('Land') && me.landsPlayed >= g.landPlayLimit(me);
        const status = libraryTopPlayableNow ? 'PLAY NOW'
          : libraryTopPermitted && landPlayUsed ? 'LAND PLAY USED'
            : libraryTopPermitted ? 'PLAYABLE FROM TOP'
              : libraryTopSources.some(source => source.def.revealAllTop) ? 'TOP CARD REVEALED' : 'VISIBLE TO YOU';
        const topCard = el('button', 'librarytoppeek' + (libraryTopPlayableNow ? ' playable' : '') + (landPlayUsed ? ' used' : ''));
        topCard.type = 'button';
        topCard.dataset.testid = 'library-top-peek';
        topCard.dataset.cname = libraryTop.name;
        topCard.dataset.iid = String(libraryTop.iid);
        topCard.title = `${libraryTop.name} · ${status.toLowerCase()} · via ${sourceNames.join(', ')}`;
        topCard.setAttribute('aria-label', `Top of library: ${libraryTop.name}. ${status}. Visible via ${sourceNames.join(', ')}. Open card details.`);
        topCard.innerHTML = `
          <img loading="lazy" src="${imgURL(libraryTop.name)}" alt="" aria-hidden="true" onerror="MTG.imgFail(this)">
          <span><small>LIBRARY TOP</small><b>${esc(libraryTop.name.split(' // ')[0])}</b><em>${esc(status)}</em><i>via ${esc(sourceNames.join(', '))}</i></span>`;
        topCard.onclick = () => { this.sheet = { card: libraryTop }; this.render(); };
        playerRail.appendChild(topCard);
      }
      playerRail.appendChild(info);
      row2.appendChild(playerRail);
      wrap.appendChild(row2);
      // COMMAND ZONE — always visible when commander is there.
      // The Ring emblem stoji uz komandera i ostaje vidljiv i kad je
      // komander na bojnom polju (tj. kad je command zona prazna).
      const ringEm = (me.emblems || []).find(e => e.ring);
      if (me.command.length || ringEm) {
        const czRow = el('div', 'czrow');
        for (const cmd of me.command) {
          const cz = el('div', 'czcard');
          cz.dataset.iid = String(cmd.iid);
          cz.dataset.cname = cmd.name;
          const actionQ = this.actionQuestion();
          const castEntry = actionQ?.casts?.find(e => e.card === cmd);
          const ninjutsuEntry = actionQ?.acts?.find(e => e.card === cmd && e.ninjutsu);
          const cost = this.game.spellCost(me, cmd, {});
          cz.innerHTML = `
            ${cardArtHTML(cmd)}
            <div class="czinfo">
              <div class="czlabel">${U.icon('crown')} COMMAND ZONE</div>
              <div class="czname">${esc(cmd.name.split(',')[0])}</div>
              <div class="czcost">${ninjutsuEntry ? `Ninjutsu: ${costHTML(ninjutsuEntry.ninjutsuCost)}` : `Cost: ${costHTML(U.costStr(cost))}${cmd.cmdCasts ? ` <span class="tax">(tax +${2 * cmd.cmdCasts})</span>` : ''}`}</div>
            </div>
            ${ninjutsuEntry ? '<div class="czgo">NINJUTSU ▶</div>' : castEntry ? '<div class="czgo">CAST ▶</div>' : ''}`;
          if (castEntry || ninjutsuEntry) cz.classList.add('castable');
          if (ninjutsuEntry) cz.dataset.action = 'ninjutsu';
          cz.onclick = () => { this.sheet = { card: cmd }; this.render(); };
          this.makeKeyboardButton(cz, `${cmd.name}. Open commander actions.`);
          czRow.appendChild(cz);
        }
        if (ringEm) czRow.appendChild(this.ringCard(me, ringEm));
        wrap.appendChild(czRow);
      }
      return wrap;
    }

    // The Ring — emblem uz komandera. Prikazuje nivo i koje su od četiri
    // sposobnosti već stečene (kumulativno se dobijaju odozgo nadolje).
    ringAbilities() {
      return [
        "Your Ring-bearer is legendary and can't be blocked by creatures with greater power.",
        'Whenever your Ring-bearer attacks, draw a card, then discard a card.',
        'Whenever a creature blocks your Ring-bearer, that blocking creature’s controller sacrifices it at end of combat.',
        'Whenever your Ring-bearer deals combat damage to a player, each opponent loses 3 life.',
      ];
    }

    ringChoiceGuide(q) {
      const {level, currentBearer} = q.ringChoice;
      const current = q.from.find(card => card.iid === currentBearer);
      const guide = el('section', 'ringchoiceguide');
      guide.setAttribute('aria-label', 'Ring abilities for this choice');
      guide.innerHTML = `<h3>The Ring · Level ${level}/4</h3>` +
        '<p>Choose one creature you control. You can keep the same bearer. This choice does not target.</p>' +
        `<ol>${this.ringAbilities().map((text, index) => `<li class="${index < level ? 'active' : 'locked'}"><b>${index < level ? 'ACTIVE' : 'FUTURE LEVEL'}</b><span>${esc(text)}</span></li>`).join('')}</ol>` +
        `<p>${current ? `Current bearer: <b>${esc(current.name)}</b>. ` : ''}Your Ring keeps its abilities when its bearer leaves. The bearer loses its status if another player gains control of it.</p>`;
      return guide;
    }

    ringCard(me, em) {
      const bearer = this.game.bf().find(c => c.ctrl === me && c.meta.ringBearer);
      const abil = this.ringAbilities();
      const d = el('div', 'czcard ringcard');
      d.innerHTML = `
        <div class="ringart">${U.icon('ring')}</div>
        <div class="czinfo">
          <div class="czlabel">THE RING · LEVEL ${em.level}/4</div>
          <div class="czname">${bearer ? esc(bearer.name.split(',')[0]) : '<span class="ringnone">no Ring-bearer</span>'}</div>
          <div class="ringpips">${abil.map((_, i) => `<span class="ringpip${i < em.level ? ' on' : ''}"></span>`).join('')}</div>
        </div>`;
      d.onclick = () => {
        this.sheet = {
          custom: {
            title: `💍 The Ring: level ${em.level}/4`,
            body: abil.map((t, i) => `<div class="ringab${i < em.level ? ' on' : ''}">${i < em.level ? '✓' : '○'} ${t}</div>`).join('')
              + `<div class="ringab on" style="margin-top:8px">Ring-bearer: <b>${bearer ? esc(bearer.name) : '-'}</b></div>`,
          },
        };
        this.render();
      };
      return this.makeKeyboardButton(d, `The Ring, level ${em.level} of 4. Open Ring details.`);
    }

    canLookFaceDown(c) {
      if (!c || !c.faceDown || !this.me) return !c || !c.faceDown;
      const meta = c.meta || {};
      return !!(c.ctrl === this.me && meta.faceDownDef) || meta.revealedTo === 'all' ||
        Array.isArray(meta.revealedTo) && meta.revealedTo.includes(this.me.idx) ||
        !!MTG.oracleMayLookFaceDownV60?.(this.game,this.me,c);
    }

    visibleFaceDownDef(c) {
      if (!this.canLookFaceDown(c)) return null;
      return c.meta && c.meta.faceDownDef || c.def;
    }

    deathReturnState(c) {
      return c?.zone === 'battlefield' && c.meta?.togetherForeverTurn === this.game?.turnNo
        && c.meta?.togetherForeverTurn !== undefined
        ? "Together Forever: when this creature dies this turn, return its card to its owner's hand." : '';
    }

    keywordBadgesHTML(c) {
      if (!c || !MTG.KEYWORD_VISUALS) return '';
      const badges = [];
      const deathReturn = this.deathReturnState(c);
      if (deathReturn) badges.push(`<span class="keywordbadge tone-gold" data-effect="together-forever" title="${esc(deathReturn)}" aria-label="${esc(deathReturn)}">${U.icon('cards')}</span>`);
      for (const [keyword, visual] of Object.entries(MTG.KEYWORD_VISUALS)) {
        // A face-down object's identity stays hidden, but cloak/disguise Ward
        // is public rules information and must remain visible to opponents.
        if (c.faceDown && visual.derived !== 'ward') continue;
        if (!MTG.cardHasVisualAbility(c, keyword, visual)) continue;
        const counterN = c.counters && c.counters[keyword] || 0;
        const wards = visual.derived === 'ward' && c.cur
          ? [c.cur.wardCost, ...(c.cur.extraWards || [])].filter(Boolean) : [];
        const wardDetail = wards.map(ward => ward.labelV16 || ward.mana || (ward.life ? `pay ${ward.life} life` : ward.blight ? `Blight ${ward.blight}` : '')).filter(Boolean).join(', ');
        const title = `${visual.label}${wardDetail ? ` — ${wardDetail}` : ''}${counterN ? ` — ${counterN} ${keyword} counter${counterN === 1 ? '' : 's'}` : ''}`;
        badges.push(`<span class="keywordbadge tone-${visual.tone}" data-keyword="${esc(keyword)}" title="${esc(title)}" aria-label="${esc(title)}">${U.icon(visual.icon)}${counterN > 1 ? `<b>${counterN}</b>` : ''}</span>`);
      }
      return badges.length ? `<div class="keywordrack${badges.length > 3 ? ' dense' : ''}" data-ability-count="${badges.length}" aria-label="Visible keyword abilities">${badges.join('')}</div>` : '';
    }

    markedDamageState(c) {
      const amount = Number(c && c.damage);
      if (!c || c.zone !== 'battlefield' || !c.is('Creature') || !Number.isFinite(amount) || amount <= 0) return null;
      const remaining = Math.max(0, c.toughness - amount);
      const threshold = c.deathtouched ? 'Deathtouch damage is marked.'
        : remaining === 0 ? 'Lethal damage is marked.'
          : `${remaining} more damage to reach lethal damage at current toughness.`;
      const detail = `${amount} damage marked. ${threshold}${c.kw('indestructible') ? ' Indestructible prevents destruction from damage.' : ''} Damage does not reduce toughness. Marked damage clears during cleanup.`;
      return { amount, detail };
    }

    preparedSpellFor(g, source) {
      if (source.zone !== 'battlefield' || !source.meta?.prepared) return null;
      const spell = g.byIid?.(source.meta.preparedCopy);
      return spell?.zone === 'exile' && spell.meta?.preparedBy === source.iid ? spell : null;
    }

    preparedCastEntries(source, spell) {
      const q = this.actionQuestion();
      return source.ctrl === this.me && spell && q
        ? (q.casts || []).filter(entry => entry.card === spell) : [];
    }

    renderPreparedSpell(g, source, spell) {
      const panel = el('section', 'preparedspell');
      panel.setAttribute('aria-label', 'Prepared spell');
      panel.innerHTML = `<div class="preparedspellhead"><b>PREPARED</b><strong>${esc(spell.name)} ${costHTML(spell.def.cost || '')}</strong></div>` +
        `<div class="preparedspellrules">${esc(spell.def.oracle || '').replace(/\n/g, '<br>')}</div>` +
        '<p class="preparedspellhint">Casting this spell uses this creature’s preparation. The creature stays on the battlefield.</p>';
      if (source.ctrl !== this.me) return panel;
      const entries = this.preparedCastEntries(source, spell);
      const question = this.actionQuestion();
      for (const entry of entries) {
        const cost = g.spellCost(this.me, spell, { ...entry.alt, from: entry.from });
        const button = el('button', 'pbtn primary wide preparedcast',
          `Cast prepared · ${esc(spell.name)} ${esc(U.costStr(cost))}${entry.alt?.label ? ' · ' + esc(entry.alt.label) : ''}`);
        button.onclick = () => {
          this.submitAction({ kind: 'cast', card: entry.card, alt: entry.alt, from: entry.from }, question);
        };
        panel.appendChild(button);
      }
      if (!entries.length) {
        const button = el('button', 'pbtn wide disabled preparedcast', `Cast prepared · ${esc(spell.name)} — unavailable now`);
        button.disabled = true;
        panel.appendChild(button);
        panel.appendChild(el('p', 'preparedspellhint', spell.is('Sorcery')
          ? 'Requires priority, enough mana and legal targets. Sorceries normally need your main phase and an empty Stack.'
          : 'Requires priority, enough mana and legal targets.'));
      }
      return panel;
    }

    miniCard(g, c, opts = {}) {
      const threatened = this.threatTargets && this.threatTargets.has(c.iid);
      const shownFaceDownDef = this.visibleFaceDownDef(c);
      const mayLookFaceDown = !!shownFaceDownDef;
      const faceName = mayLookFaceDown ? shownFaceDownDef.name : c.name;
      const landCreature = c.is('Land') && c.is('Creature');
      const d = el('div', 'mini' + (opts.sm ? ' sm' : '') + (c.tapped ? ' tapped' : '') + (c.sick && c.is('Creature') && !c.kw('haste') ? ' sick' : '') + (threatened ? ' threatened' : '') + (c.faceDown ? ' facedown' : '') + (landCreature ? ' landcreature' : ''));
      d.dataset.iid = String(c.iid);
      this.registerArenaDropTarget(d, { kind: 'entity', value: c });
      const colors = c.colors.length ? c.colors : ['C'];
      const grad = colors.length > 1
        ? `linear-gradient(135deg, ${colors.map(x => COLHEX[x]).join(',')})`
        : COLHEX[colors[0]];
      d.style.setProperty('--frame', grad);
      const pd = this.pending;
      const badges = [];
      if (c.commander) badges.push(U.icon('crown'));
      if (c.meta.ringBearer) badges.push(U.icon('ring'));
      if (c.attacking) badges.push(U.icon('attack'));
      if (c.blocking) badges.push(U.icon('shield'));
      if (this.actable && this.actable.has(c.iid)) { badges.push(U.icon('effects')); d.classList.add('actable'); }
      if (c.commander) d.classList.add('cmdr');
      const pt = c.is('Creature') ? `<div class="pt">${c.power}/${c.toughness}</div>` : (c.is('Planeswalker') ? `<div class="pt">◆${c.counters['loyalty'] || 0}</div>` : c.is('Battle')?`<div class="pt">◆${c.counters.defense||0}</div>`:'');
      const markedDamage = this.markedDamageState(c);
      const combatStats = markedDamage
        ? `<div class="markeddamagestats"><span class="markeddamage" data-damage="${markedDamage.amount}" title="${escAttr(markedDamage.detail)}" aria-label="${escAttr(markedDamage.detail)}">${markedDamage.amount} DMG</span>${pt}</div>`
        : pt;
      if (markedDamage) d.classList.add('has-marked-damage');
      const cnt = (c.counters['+1/+1'] || 0) ? `<div class="cnt">+${c.counters['+1/+1']}</div>` : '';
      const minusN = c.counters['-1/-1'] || 0;
      const minusCounter = minusN
        ? `<div class="m1counter" title="${minusN} minus one/minus one counter${minusN === 1 ? '' : 's'}">${U.icon('minus-counter')}<b>−1/−1</b><span>×${minusN}</span></div>` : '';
      // Ostali counteri (charge, soul, lore, stun…) su ranije bili nevidljivi —
      // nisi mogao vidjeti koliko charge-a ima Inspirit. Charge ide prvi jer je
      // vezan za win condition i station pragove.
      const CNT_ICON = { charge: '⚡', soul: '💀', page: '📖', hour: '⏳', stun: '💫',
        shield: '🛡️', vow: '💍', loot: '🎁', stash: '📦', quest: '❖', lore: '📜' };
      const other = Object.entries(c.counters)
        .filter(([k, v]) => v > 0 && k !== '+1/+1' && k !== '-1/-1' && k !== 'loyalty' && k !== 'flying' && !MTG.KEYWORD_VISUALS[k])
        .sort((a, b) => (a[0] === 'charge' ? -1 : b[0] === 'charge' ? 1 : b[1] - a[1]));
      const oc = other.length
        ? `<div class="cnt2" title="${esc(other.map(([k, v]) => v + ' ' + k).join(', '))}">${
          other.slice(0, 2).map(([k, v]) => `${CNT_ICON[k] || '◆'}${v}`).join(' ')}</div>`
        : '';
      // Vehicle koji je posadu dobio ovaj potez — da se vidi da je stvorenje
      const crewed = (c.hasSub('Vehicle') && c.meta.crewedTurn === g.turnNo)
        ? '<div class="crewtag" title="Crewed this turn">CREW</div>' : '';
      const att = c.attachments.length ? `<div class="att">🔗${c.attachments.length}</div>` : '';
      const enchantedPlayer = c.zone === 'battlefield' && !c.faceDown ? c.meta.cursedPlayer : null;
      const enchantPlayerTag = enchantedPlayer
        ? `<div class="enchantplayertag" title="${escAttr('Enchants: ' + enchantedPlayer.name)}">Enchants: ${esc(enchantedPlayer.name)}</div>` : '';
      const merged = c.mutateState ? MTG.Mutate.present(c,this.me) : c.meta.mutateComponents || [];
      const mutateTag = merged.length ? `<div class="mutatetag" title="${escAttr(merged.map(r=>r.name).join(' + '))}">MUTATE · ${merged.length}</div>` : '';
      const tok = c.isToken ? `<div class="toktag">TOKEN</div>` : '';
      const landCreatureTag = landCreature ? '<div class="landcreaturetag">LAND CREATURE</div>' : '';
      const fd = c.faceDown ? `<div class="facedowntag">${mayLookFaceDown ? 'FACE-DOWN · ' + esc(faceName.split(' // ')[0]) : 'FACE-DOWN'}</div>` : '';
      const actionQ = this.actionQuestion();
      const faceUpActions = c.faceDown && c.ctrl === this.me && actionQ
        ? (actionQ.acts || []).filter(entry => entry.card === c && entry.turnFaceUp) : [];
      const faceUpTag = faceUpActions.length ? '<div class="faceupready">TURN FACE UP</div>' : '';
      const prepared = this.preparedSpellFor(g, c);
      const preparedCastable = this.preparedCastEntries(c, prepared).length > 0;
      const preparedTag = prepared ? `<div class="preparedtag${preparedCastable ? ' ready' : ''}">PREPARED${preparedCastable ? ' · CAST' : ''}</div>` : '';
      if (prepared) d.classList.add('prepared');
      if (preparedCastable) d.classList.add('prepared-castable');
      const stackN = opts.stackN && opts.stackN > 1 ? `<div class="stackn">×${opts.stackN}</div>` : '';
      const keywordBadges = this.keywordBadgesHTML(c);
      if (opts.stackN > 1) d.classList.add('stacked');
      d.innerHTML = `
        ${cardArtHTML(c.faceDown && mayLookFaceDown ? shownFaceDownDef : c, '', c.faceDown && !mayLookFaceDown)}
        <div class="mname">${esc(c.faceDown ? 'Face-down creature' : c.name.split(' // ')[0])}</div>
        ${combatStats}${cnt}${minusCounter}${oc}${crewed}${att}${tok}${landCreatureTag}${fd}${faceUpTag}${stackN}${keywordBadges}${mutateTag}${preparedTag}${enchantPlayerTag}
        ${badges.length ? `<div class="badge">${badges.join('')}</div>` : ''}`;
      d.dataset.cname = mayLookFaceDown ? faceName : c.name;
      let accessibleName = c.faceDown && !mayLookFaceDown
        ? 'Face-down permanent'
        : `${faceName}${landCreature ? `. Land creature ${c.power}/${c.toughness}` : ''}`;
      if (markedDamage) accessibleName += `. ${markedDamage.detail}`;
      if (enchantedPlayer) accessibleName += `. Enchants: ${enchantedPlayer.name}`;
      if (faceUpActions.length) accessibleName += '. Turn face up available';
      if (prepared) accessibleName += `. Prepared: ${prepared.name}.${preparedCastable ? ' Cast available.' : ''}`;
      if (this.deathReturnState(c)) accessibleName += `. ${this.deathReturnState(c)}`;
      // interactions
      if (this.markSelectedTarget(d, c)) {
        const proliferate = pd && pd.q.spec && pd.q.spec.what === 'proliferate';
        return this.makeKeyboardButton(d, `${accessibleName}. Selected ${proliferate ? 'for proliferate' : 'target'}. Remove this ${proliferate ? 'choice' : 'target'}.`);
      }
      if (this.isCandidate(c)) {
        d.classList.add('targetable');
        d.onclick = () => this.pickCandidate(c);
        const proliferate = pd && pd.q.spec && pd.q.spec.what === 'proliferate';
        return this.makeKeyboardButton(d, `${accessibleName}. Select this card ${proliferate ? 'for proliferate' : 'as a target'}.`);
      }
      if (pd && !pd.mobileCombatLayout && pd.q.type === 'attackers' && c.ctrl === this.me) {
        const sel = pd.sel.find(s => s.card === c);
        const awaitingDefender = pd.attackPending?.includes(c);
        if (pd.q.eligible.includes(c)) {
          d.classList.add('eligible');
          if (sel) {
            d.classList.add('attacking');
            const tname = sel.target instanceof MTG.Player ? sel.target.name : sel.target.name;
            d.appendChild(el('div', 'atkchip', `⚔ ${esc(tname)}`));
          } else if (awaitingDefender) {
            d.classList.add('attacking');
            d.appendChild(el('div', 'atkchip', 'Choose defender'));
          }
          d.onclick = () => this.toggleAttacker(c);
          if (pd.boardPeek) this.enableArenaDrag(d, { kind: 'attacker', card: c });
          return this.makeKeyboardButton(d, `${accessibleName}. ${sel || awaitingDefender ? 'Remove this attacker.' : 'Assign this creature as an attacker.'}`);
        }
      }
      if (pd && !pd.mobileCombatLayout && pd.q.type === 'blockers') {
        if (pd.q.potential.includes(c)) {
          d.classList.add('eligible');
          const assigned = this.blockTargets(c, pd);
          if (assigned.length) {
            d.classList.add('blocking');
            d.appendChild(el('div', 'atkchip', `🛡 ${esc(assigned.map(card => card.name).join(', '))}`));
          }
          d.onclick = () => this.assignBlocker(c);
          if (pd.boardPeek) this.enableArenaDrag(d, { kind: 'blocker', card: c });
          return this.makeKeyboardButton(d, `${accessibleName}. ${assigned.length ? 'Change this blocker assignment.' : 'Assign this creature as a blocker.'}`);
        }
      }
      d.onclick = () => { this.sheet = { card: c }; this.render(); };
      return this.makeKeyboardButton(d, `${accessibleName}. Open card details.`);
    }

    canQuickPlayLand(g, card, q) {
      const me = this.me;
      if (!this.quickPlayLands || this.game !== g || !q || this.pending?.q !== q || q.type !== 'main' ||
          me !== g.turnPlayer || (q.player && q.player !== me) || me.lost || g.gameOver || g.lastResortPaused ||
          this.accountReplay || g.stack.length ||
          !['main1', 'main2'].includes(g.phase) || (q.phase && q.phase !== g.phase)) return false;
      const live = this.liveSession;
      if (live && (live.sending || live.room?.phase !== 'running' || live.room.protocolMismatch)) return false;
      // Never guess a face, cost or alternative hand ability. Only offer a
      // shortcut for the same unambiguous land action as the card sheet.
      if (card.zone !== 'hand' || card.owner !== me || !me.hand.includes(card) || !card.is('Land') ||
          card.faceDown || card.oracleFaces || card.def.oracleFaces || card.def.oracleFace ||
          card.name.includes(' // ') || card.def.backFace ||
          card.def.adventure || card.def.modal || card.def.plotFace) return false;
      return q.lands?.filter(land => land === card).length === 1 &&
        !q.casts?.some(entry => entry.card === card) && !q.acts?.some(entry => entry.card === card);
    }

    addQuickLandActions(node, g, card, question) {
      const version = card.zoneVersion;
      const actions = el('span', 'quick-land-actions');
      const inspect = el('button', 'quick-land-inspect');
      inspect.type = 'button';
      inspect.title = `Inspect ${card.name}`;
      inspect.setAttribute('aria-label', inspect.title);
      inspect.onclick = node.onclick;
      node.onclick = null;
      const play = el('button', 'quick-land-play', 'Play');
      play.type = 'button';
      play.title = `Play ${card.name} now`;
      play.setAttribute('aria-label', play.title);
      // Keep the art draggable and the explicit play target independent.
      play.onpointerdown = event => event.stopPropagation();
      play.onclick = event => {
        event.stopPropagation();
        if (!play.isConnected || card.zoneVersion !== version || this.sheet || this.quickMenuOpen ||
            this.arenaDragState || !this.canQuickPlayLand(g, card, question)) return;
        // A local effect can change the remaining land drops. Live clients
        // only have the host's offered actions and projected public data.
        if (!g.onlinePresentation && !g.playableLands(this.me).includes(card)) return;
        this.submitAction({ kind: 'land', card }, question);
      };
      actions.appendChild(inspect);
      actions.appendChild(play);
      node.appendChild(actions);
    }

    renderHand(g) {
      const me = this.me;
      const wrap = el('div', 'handwrap');
      const zones = el('aside', 'handzones');
      zones.setAttribute('aria-label', 'Revealed and exiled cards');
      const row = el('div', 'hand');
      // Move focus in visual order, including playable cards from other zones.
      row.onkeydown = event => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
            !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        const card = event.target.closest('.hcard');
        if (!card) return;
        const next = event.key === 'Home' ? row.firstElementChild : event.key === 'End' ? row.lastElementChild :
          event.key === 'ArrowLeft' ? card.previousElementSibling : card.nextElementSibling;
        event.preventDefault();
        event.stopPropagation();
        if (next) {
          (next.querySelector('.quick-land-inspect') || next).focus({ preventScroll: true });
          next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      };
      // A mouse wheel can reach the end of an oversized hand. Leave trackpad,
      // zoom gestures and the phone's vertically scrolling full-hand view alone.
      row.onwheel = event => {
        if (event.ctrlKey || event.shiftKey || event.deltaX || row.scrollWidth <= row.clientWidth ||
            row.scrollHeight > row.clientHeight + 1) return;
        const before = row.scrollLeft;
        const unit = event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? row.clientWidth : 1;
        row.scrollLeft += event.deltaY * unit;
        if (row.scrollLeft !== before) event.preventDefault();
      };
      const pd = this.pending;
      const actionQ = this.actionQuestion();
      const castable = new Map();
      const suspendReady = new Set();
      if (actionQ) {
        for (const e of (actionQ.casts || [])) {
          if (!castable.has(e.card)) castable.set(e.card, []);
          castable.get(e.card).push(e);
        }
        for (const l of (actionQ.lands || [])) castable.set(l, castable.get(l) || []);
        for (const a of (actionQ.acts || [])) {
          if ((a.cycling || a.plot || a.foretell || a.suspend || a.ninjutsu || a.handAbility) && a.card.zone === 'hand') {
            if (!castable.has(a.card)) castable.set(a.card, []);
            if (a.suspend) suspendReady.add(a.card);
          }
        }
      }
      const miracleCards=g.miracleRevealedCards?.()||[],publicHands=g.revealedHandCardsV17?.()||[],forecastCards=[...new Set([...(g.forecastRevealedCards?.()||[]),...miracleCards,...publicHands])];
      if(forecastCards.length){
        const tray=el('div','exiletray forecasttray');
        tray.appendChild(el('div','exiletraytitle',publicHands.length?'Revealed hands':miracleCards.length?'Revealed cards — Miracle / Forecast':'Forecast — revealed until upkeep ends'));
        const list=el('div','exiletraylist');
        for(const card of forecastCards){
          const item=el('button','exiletraycard');item.dataset.cname=card.name;item.dataset.iid=String(card.iid);
          item.title=`${card.name} — revealed in ${card.owner.name}'s hand`;
          item.innerHTML=`${cardArtHTML(card)}<span><b>${esc(card.name)}</b><small>${esc(card.owner.name)} · ${publicHands.includes(card)?'Revealed hand':miracleCards.includes(card)?'Miracle':'Forecast'}</small></span>`;
          item.onclick=()=>{this.sheet={card};this.render();};list.appendChild(item);
        }
        tray.appendChild(list);zones.appendChild(tray);
      }
      // 🌀 IMPULSE / PLOT: karte u egzilu koje trenutno smiješ igrati moraju
      // biti stalno vidljive — inače igrač ne zna ŠTA je egzilirano i da li
      // to još može baciti. Zelene su kad su bacive baš sada.
      // Phones show them (and other cards playable from outside the hand) as
      // full cards at the front of the hand row instead: the thumbnail tray
      // beside the hand left only clipped names on a narrow screen.
      const phoneHand = typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 900px)').matches;
      const exilePlayable = [];
      for (const owner of g.players) {
        for (const c of owner.exile) {
          const meta = c.meta || {};
          // Prepared copies are offered on their source permanent, not in the hand dock.
          if (meta.preparedBy) continue;
          if ((meta.playableBy === me && g.hasExilePlayPermission(me, c)) ||
            (owner === me && (meta.plotted || meta.foretold))) exilePlayable.push(c);
        }
      }
      if (exilePlayable.length && !phoneHand) {
        const tray = el('div', 'exiletray');
        tray.appendChild(el('div', 'exiletraytitle', `${U.icon('exile')} Exiled — you may play:`));
        const list = el('div', 'exiletraylist');
        for (const c of exilePlayable) {
          const meta = c.meta || {};
          const now = castable.has(c);
          const until = meta.plotted ? 'plotted — cast in your main phase'
            : meta.foretold ? 'foretold — cast on a later turn'
            : meta.playableUntilOwnTurn !== undefined ? 'until the end of your turn'
              : meta.playableUntil !== undefined && meta.playableUntil <= g.turnNo ? 'until end of THIS turn'
                : 'for a limited time';
          const item = el('button', 'exiletraycard' + (now ? ' castable' : ''));
          item.dataset.cname = c.name;
          item.dataset.iid = String(c.iid);
          item.title = `${c.name}: playable from exile ${until}${meta.freePlay ? ' · FREE' : ''}`;
          item.innerHTML = `
            ${cardArtHTML(c)}
            <span><b>${esc(c.name.split(' // ')[0])}</b><small>${meta.freePlay ? 'free · ' : ''}${esc(until)}</small></span>
            ${now ? '<i class="exgo">PLAY ▶</i>' : ''}`;
          item.onclick = () => { this.sheet = { card: c }; this.render(); };
          list.appendChild(item);
        }
        tray.appendChild(list);
        zones.appendChild(tray);
      }
      // Suspend is not a normal "play from exile" permission: the game owns
      // its upkeep counters and casts it automatically after the last one.
      // Keep those cards beside the hand at all times so they never disappear
      // behind the generic Exile count.
      const suspended = me.exile.filter(c => c.meta && Object.prototype.hasOwnProperty.call(c.meta, 'suspended'));
      if (suspended.length) {
        const tray = el('section', 'suspendtray');
        tray.setAttribute('aria-label', 'Your suspended cards');
        tray.innerHTML = '<div class="suspendtrayhead"><b>⏳ SUSPENDED</b><small>YOUR UPKEEP −1 · AT 0 AUTO-CAST FREE</small></div>';
        const list = el('div', 'suspendtraylist');
        for (const c of suspended) {
          const count = Math.max(0, Number(c.meta.suspended) || 0);
          const removePending = g.stack.some(item => item.src === c && /Suspend: remove a time counter/.test(item.name || ''));
          const castPending = g.stack.some(item => item.src === c && /Suspend: cast/.test(item.name || ''));
          const status = castPending ? 'automatic cast trigger is on the Stack'
            : removePending ? 'upkeep counter trigger is on the Stack'
              : count > 0 ? 'next counter comes off at your upkeep'
                : 'no counters · remains here only if it could not be cast';
          const item = el('button', 'suspendtraycard' + (castPending ? ' casting' : ''));
          item.dataset.cname = c.name;
          item.dataset.iid = String(c.iid);
          item.title = `${c.name}: ${count} time counter${count === 1 ? '' : 's'} · ${status}`;
          item.innerHTML = `
            ${cardArtHTML(c)}
            <span><b>${esc(c.name.split(' // ')[0])}</b><small>${esc(status)}</small></span>
            <i class="suspendcounter" aria-label="${count} time counters">${count}</i>`;
          item.onclick = () => { this.sheet = { card: c }; this.render(); };
          list.appendChild(item);
        }
        tray.appendChild(list);
        zones.appendChild(tray);
      }
      if (phoneHand) for (const [c, info] of this.offZoneHandCards(g, actionQ, exilePlayable)) {
        row.appendChild(this.renderOffZoneHandCard(g, c, info, castable.has(c)));
      }
      const visibleHand = MTG.sortHandForDisplay(me.hand, this.handSort);
      const fan = visibleHand.length > 1 && visibleHand.length <= 10 && !row.childElementCount;
      if (fan) {
        row.classList.add('is-fanned');
        row.style.setProperty('--hand-count', String(visibleHand.length));
      }
      for (const [index, c] of visibleHand.entries()) {
        const canSuspendNow = suspendReady.has(c);
        const d = el('div', 'hcard' + (canSuspendNow ? ' suspendready' : '') + (this.threatTargets && this.threatTargets.has(c.iid) ? ' threatened' : ''));
        // Signed distance from center in half-card steps. Sorting is visual only.
        if (fan) d.style.setProperty('--hand-position', String(2 * index + 1 - visibleHand.length));
        const colors = c.colors.length ? c.colors : ['C'];
        d.style.setProperty('--frame', colors.length > 1 ? `linear-gradient(135deg, ${colors.map(x => COLHEX[x]).join(',')})` : COLHEX[colors[0]]);
        const suspendTag = c.def.suspend
          ? `<div class="handsuspendtag${canSuspendNow ? ' ready' : ''}"><span>SUSPEND</span>${costHTML(c.def.suspend.cost)}<b>· ${c.def.suspend.n}</b></div>`
          : '';
        d.innerHTML = `
          ${cardArtHTML(c)}
          ${this.foil === 'prism' && !c.faceDown && !this.liveSession && !g.onlinePresentation ? '<span class="solo-prism" aria-hidden="true"></span>' : ''}
          <div class="hcost">${costHTML(c.def.cost || '')}</div>
          ${suspendTag}
          <div class="mname">${esc(c.name.split(' // ')[0])}</div>`;
        d.dataset.cname = c.name;
        d.dataset.iid = String(c.iid);
        let arenaSource = null;
        if (this.arenaDragEnabled && pd && ['main', 'priority'].includes(pd.q.type)) {
          const castEntries = (pd.q.casts || []).filter(entry => entry.card === c);
          const landOffered = (pd.q.lands || []).includes(c);
          // A drag is immediate only when it identifies one actual game
          // action. Cards with multiple spell faces/cost routes keep the
          // existing sheet so the player can choose deliberately.
          if (castEntries.length + (landOffered ? 1 : 0) === 1) {
            arenaSource = landOffered
              ? { kind: 'land', card: c }
              : this.arenaCastDragSource(castEntries[0]);
          }
        }
        if (arenaSource) {
          this.enableArenaDrag(d, arenaSource);
          d.dataset.testid = 'arena-drag-source';
          d.appendChild(el('span', 'arenadragbadge', '↗ DRAG'));
        }
        if (this.markSelectedTarget(d, c)) {
          // selected target can be removed directly
        } else if (this.isCandidate(c)) {
          d.classList.add('targetable');
          d.onclick = () => this.pickCandidate(c);
        } else {
          if (castable.has(c)) d.classList.add('castable');
          d.onclick = () => { this.sheet = { card: c }; this.render(); };
        }
        if (d.classList.contains('castable') && this.canQuickPlayLand(g, c, actionQ)) {
          this.addQuickLandActions(d, g, c, actionQ);
          row.appendChild(d);
          continue;
        }
        const handAction = d.classList.contains('targetable')
          ? 'Legal target. Select this card.'
          : canSuspendNow
            ? `Suspend available now for ${c.def.suspend.cost} with ${c.def.suspend.n} time counters. Open card actions.`
          : d.classList.contains('castable')
            ? `Playable now.${arenaSource ? ' Drag to play immediately, or open card actions.' : ' Open card actions.'}`
            : 'Open card details.';
        d.setAttribute('role', 'button');
        d.setAttribute('tabindex', '0');
        d.setAttribute('aria-label', `${c.name}. ${handAction}`);
        d.title = `${c.name} · ${handAction}`;
        d.onkeydown = event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          event.stopPropagation();
          d.click();
        };
        row.appendChild(d);
      }
      const offZoneShown = !!row.querySelector('.offzonecard');
      if (!me.hand.length && !offZoneShown) {
        row.classList.add('is-empty');
        row.appendChild(el('div', 'emptyrow', `${U.icon('cards')}<span><b>Empty hand</b><small>Your battlefield and priority controls remain active.</small></span>`));
      }
      if (zones.childElementCount) wrap.appendChild(zones);
      wrap.appendChild(row);
      if (me.hand.length) wrap.appendChild(this.renderHandTools());
      if (!me.hand.length && !offZoneShown && !wrap.querySelector('.exiletray, .suspendtray')) wrap.classList.add('is-empty');
      return wrap;
    }

    // Cards the player may play from exile, a graveyard or the top of the
    // library, in the order: exile permissions first, then other offers.
    // Commander and prepared copies have their own surfaces; a permanent on
    // the battlefield is never shown as a hand card.
    offZoneHandCards(g, actionQ, exilePlayable) {
      const cards = new Map();
      for (const c of exilePlayable) cards.set(c, { zone: 'exile' });
      for (const entry of MTG.offZoneCasts ? MTG.offZoneCasts(actionQ?.casts) : []) {
        const zone = entry.from || entry.card.zone;
        if (entry.card.meta?.preparedBy || zone === 'battlefield' || entry.card.zone === 'battlefield') continue;
        const info = cards.get(entry.card);
        if (info) info.entry = info.entry || entry;
        else cards.set(entry.card, { zone, entry });
      }
      for (const land of actionQ?.lands || []) {
        if (land.zone !== 'hand' && land.zone !== 'battlefield' && !cards.has(land)) cards.set(land, { zone: land.zone });
      }
      return cards;
    }

    renderOffZoneHandCard(g, c, info, playableNow) {
      const me = this.me, meta = c.meta || {}, zone = info.zone;
      const zoneLabel = { exile: 'Exile', graveyard: 'Graveyard', library: 'Library top' }[zone] || zone;
      let note = zone === 'exile'
        ? meta.plotted ? 'Plotted'
          : meta.foretold ? 'Foretold'
          : meta.adventureExiled ? 'On an adventure'
          : meta.playableUntilOwnTurn !== undefined ? 'Until end of your turn'
          : meta.playableUntil !== undefined && meta.playableUntil <= g.turnNo ? 'This turn only'
          : meta.playableUntil !== undefined ? 'Limited time' : ''
        : zone === 'graveyard' ? info.entry?.alt?.label || ''
        : '';
      if (meta.freePlay || info.entry?.alt?.free) note = note ? `Free · ${note}` : 'Free';
      if (c.owner !== me) note = note ? `${c.owner.name}'s · ${note}` : `${c.owner.name}'s card`;
      const d = el('div', 'hcard offzonecard' + (playableNow ? ' castable' : ''));
      const colors = c.colors.length ? c.colors : ['C'];
      d.style.setProperty('--frame', colors.length > 1 ? `linear-gradient(135deg, ${colors.map(x => COLHEX[x]).join(',')})` : COLHEX[colors[0]]);
      d.innerHTML = `
        ${cardArtHTML(c)}
        <div class="hcost">${costHTML(c.def.cost || '')}</div>
        <div class="offzoneribbon">${U.icon(zone === 'library' ? 'library' : zone === 'graveyard' ? 'graveyard' : 'exile')}<span>${esc(zoneLabel.toUpperCase())}</span></div>
        ${note ? `<div class="offzonenote">${esc(note)}</div>` : ''}
        <div class="mname">${esc(c.name.split(' // ')[0])}</div>`;
      d.dataset.cname = c.name;
      d.dataset.iid = String(c.iid);
      d.dataset.zone = zone;
      const where = `${c.owner === me ? 'Your' : `${c.owner.name}'s`} ${zone === 'library' ? 'library top' : zone}`;
      const label = `${c.name}. ${where}${note ? `, ${note}` : ''}. ${playableNow ? 'Playable now. Open card actions.' : 'Open card details.'}`;
      d.setAttribute('role', 'button');
      d.setAttribute('tabindex', '0');
      d.setAttribute('aria-label', label);
      d.title = label;
      d.onclick = () => { this.sheet = { card: c }; this.render(); };
      d.onkeydown = event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        d.click();
      };
      return d;
    }

    // The list is a view of the waiting controller's exact offers, including
    // alternative costs and off-zone entries. Never infer plays from a card
    // definition or enumerate a private zone on a Live client.
    playCount(q) {
      return (q?.lands?.length || 0) + (q?.casts?.length || 0) + (q?.acts?.length || 0);
    }

    playsAvailable(q) {
      const g = this.game, live = this.liveSession;
      return !!g && !!q && this.actionQuestion() === q && (!q.player || q.player === this.me) &&
        !g.gameOver && !this.me.lost && !g.lastResortPaused && !this.accountReplay && !this.fatalError &&
        !this.arenaDragState && !this.manualPick && !this.lastResortConfirm && !this.dungeonPanel &&
        !this.sheet && !this.zoneBrowse && !this.playerSheet && !this.showLog && !this.showHelp &&
        !this.showJudge && !this.showStops && !this.commandPaletteOpen && !this.diplomacyComposer &&
        (!live || !live.sending && live.room?.phase === 'running' && !live.room.protocolMismatch);
    }

    openPlays(q) {
      if (this.quickMenuOpen || !this.playsAvailable(q) || !this.playCount(q)) return false;
      this.quickMenuOpen = 'plays';
      this.render();
      return true;
    }

    playPrompt(q, hint) {
      const count = this.playCount(q);
      if (!count || q.player && q.player !== this.me) return el('div', 'ptext', hint);
      const text = el('div', 'ptext plays-prompt ' + (q.type === 'main' ? 'plays-main' : 'plays-priority'));
      text.appendChild(el('span', 'plays-hint', hint));
      const label = `${count} ${count === 1 ? 'play' : 'plays'}`;
      const open = el('button', 'plays-open', `${U.icon('cards')}${label}<kbd aria-hidden="true">P</kbd>`);
      open.type = 'button';
      open.setAttribute('aria-label', `Show ${label} available now`);
      open.setAttribute('aria-keyshortcuts', 'P');
      open.setAttribute('aria-haspopup', 'dialog');
      open.onclick = () => { if (open.isConnected) this.openPlays(q); };
      text.appendChild(open);
      return text;
    }

    renderPlays(g) {
      const q = this.actionQuestion();
      if (!this.playCount(q)) { this.quickMenuOpen = false; return null; }
      const overlay = el('div', 'quickmenuov plays-overlay');
      const panel = el('section', 'quickmenu plays-panel');
      panel.dataset.decisionType = 'plays';
      const head = el('header', 'plays-head', `<div><span>${q.type === 'main' ? 'Main phase' : 'Response window'}</span><h2>Available plays</h2></div>`);
      const close = el('button', 'quickmenuclose', '×');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close available plays');
      const current = () => overlay.isConnected && this.game === g && this.quickMenuOpen === 'plays' && this.actionQuestion() === q;
      close.onclick = () => { if (current()) { this.quickMenuOpen = false; this.render(); } };
      overlay.onclick = event => { if (event.target === overlay) close.click(); };
      head.appendChild(close);
      panel.appendChild(head);
      panel.appendChild(el('p', 'plays-note', 'Select a card to inspect it, or use the action beside it to play.'));
      const list = el('div', 'plays-list');
      const canAct = this.playsAvailable(q);
      let index = 0;
      for (const [key, title] of [['lands', 'Land drops'], ['casts', 'Spells'], ['acts', 'Abilities']]) {
        if (!q[key]?.length) continue;
        list.appendChild(el('h3', 'plays-group', `${title} <span>${q[key].length}</span>`));
        for (const entry of q[key]) {
          const card = key === 'lands' ? entry : entry.card;
          const version = card.zoneVersion, zone = card.zone, playIndex = index++;
          const visible = !card.presentation?.hidden && this.canLookFaceDown(card);
          const face = visible && card.faceDown ? this.visibleFaceDownDef(card) : card;
          const name = visible ? face.name : 'Face-down card';
          const row = el('div', 'plays-row');
          const location = zone === 'command' ? 'Command zone' : U.cap(zone || 'Card');
          const owner = card.owner && card.owner !== this.me ? ' · ' + card.owner.name : '';
          const inspect = el('button', 'plays-inspect', `${cardArtHTML(face, '', !visible)}<span><b>${esc(name)}</b><small>${esc(location + owner)}</small></span>`);
          inspect.type = 'button';
          inspect.dataset.inspectPlay = String(playIndex);
          inspect.setAttribute('aria-label', 'Inspect ' + name);
          inspect.disabled = !canAct;
          const offered = () => current() && this.playsAvailable(q) && card.zoneVersion === version &&
            card.zone === zone && q[key]?.includes(entry);
          inspect.onclick = () => {
            if (!offered()) return;
            this.quickMenuOpen = false;
            this.sheet = { card, playsQuestion: q, playIndex };
            this.render();
          };
          row.appendChild(inspect);
          const label = key === 'lands' ? 'Play land' : key === 'casts'
            ? (visible ? this.castLabel(g, entry) : 'Cast') : (visible ? this.activationLabel(entry) : 'Activate');
          const action = el('button', 'plays-action', esc(label));
          action.type = 'button';
          action.disabled = !canAct;
          action.setAttribute('aria-label', `${name} · ${label}`);
          action.onclick = () => {
            if (!offered()) return;
            if (key === 'lands' && !g.onlinePresentation && !g.playableLands(this.me).includes(card)) return;
            this.quickMenuOpen = false;
            this.submitAction(key === 'lands' ? { kind: 'land', card } : key === 'casts'
              ? { kind: 'cast', card, alt: entry.alt, from: entry.from }
              : { kind: 'activate', entry }, q);
          };
          row.appendChild(action);
          list.appendChild(row);
        }
      }
      panel.appendChild(list);
      overlay.appendChild(panel);
      return overlay;
    }

    // ---------- prompt bar ----------
    renderPromptBar(g) {
      const bar = el('div', 'promptbar');
      const pd = this.pending;
      bar.appendChild(this.renderWaitStatus(g, !pd && !this.react));
      if (!pd) {
        // prozor za reakciju — ne blokira, samo ponudi
        if (this.react) {
          const w = this.react;
          const top = g.stack[g.stack.length - 1];
          bar.classList.add('reacting');
          const rq = this.react.q || {};
          const canAct = ((rq.casts || []).length + (rq.acts || []).length) > 0;
          // Posljednji end step prije mog poteza dobija svoj tekst i dugme —
          // to nije "odgovor na spell", nego zadnja prilika da nešto odigram.
          const preTurn = !top && MTG.isLastEndStepBeforeMyTurn(g, this.me);
          if (preTurn) {
            bar.appendChild(el('div', 'ptext',
              `🌙 End step: <b>${esc(g.turnPlayer ? g.turnPlayer.name : '')}</b>. Last chance before your turn.`));
          } else if (!top && g.phase === 'combat' && canAct) {
            const stepLabel = g.step === 'attackers' ? 'attackers have been declared' :
              g.step === 'blockers' ? 'blockers have been declared' :
                g.step === 'firstStrike' ? 'first-strike damage is complete' : 'combat is in progress';
            bar.appendChild(el('div', 'ptext',
              `⚡ <b>Combat response</b>: ${stepLabel}. You have ${(rq.casts || []).length + (rq.acts || []).length} legal option${((rq.casts || []).length + (rq.acts || []).length) === 1 ? '' : 's'}.`));
          } else {
            const who = top && top.ctrl ? top.ctrl.name : 'opponent';
            const what = top ? (top.name || (top.card && top.card.name) || 'something') : 'action';
            bar.appendChild(el('div', 'ptext', canAct
              ? `⚡ <b>${esc(who)}</b>: ${esc(what)}. Do you want to respond?`
              : `⚡ <b>${esc(who)}</b>: ${esc(what)}. You have no response.`));
          }
          const directActions = (rq.acts || []).filter(entry =>
            entry.ninjutsu || entry.handAbility || entry.gyAbility || entry.cycling || entry.turnFaceUp || entry.crew || entry.card.zone === 'command');
          if (directActions.length) {
            const abilityRow = el('div', 'btnrow priorityabilities');
            for (const entry of directActions.slice(0, 4)) {
              const abilityButton = el('button', 'pbtn primary abilitybtn' + (entry.ninjutsu ? ' ninjutsuaction' : ''),
                `${esc(entry.card.name)} — ${esc(this.activationLabel(entry))}`);
              abilityButton.onclick = () => {
                if (this.react !== w || this.pending) return;
                this.submitAction({ kind: 'activate', entry }, rq);
              };
              abilityRow.appendChild(abilityButton);
            }
            bar.appendChild(abilityRow);
          }
          const row = el('div', 'btnrow');
          if (canAct) {
            const yes = el('button', 'pbtn primary', preTurn ? '🎴 PLAY SOMETHING' : '⚡ RESPOND');
            yes.onclick = () => { if (this.react === w && !this.pending) this.takeReactWindow(); };
            row.appendChild(yes);
          }
          // Kad nemam čime da odgovorim, jedino dugme je Proceed — ali igra i
          // dalje čeka mene, bez odbrojavanja.
          const no = el('button', 'pbtn' + (canAct ? '' : ' primary'),
            preTurn ? 'Continue to my turn ▶' : 'Proceed ▶');
          no.onclick = () => { if (this.react === w && !this.pending) this.skipReactWindow(); };
          row.appendChild(no);
          bar.appendChild(row);
          return bar;
        }
        if (this.holdNext && !g.gameOver) bar.appendChild(el('div', 'ptext dim', '🖐️ HOLD armed. Stopping at the next priority window.'));
        else if (!g.gameOver && g.stack?.length) {
          const top = g.stack.at(-1), series = MTG.triggerSeries?.(top);
          if (series) {
            const { position, total } = series;
            const source = top.srcCard?.faceDown ? 'Triggered ability' : top.srcCard?.name || top.name || 'Triggered ability';
            const track = el('div', 'trigger-series');
            const meter = el('progress', '');
            meter.max = total; meter.value = position;
            meter.setAttribute('aria-label', source + ' trigger position');
            const label = el('span', '', `Trigger ${position} / ${total}`);
            const folded = this.automaticTriggerStack(g);
            track.append(el('b', '', esc(source)), label, meter);
            if (folded) {
              track.dataset.seriesId = bar.dataset.seriesId = String(top.ctx.triggerBatch.id);
              const view = el('button', 'trigger-series-open', 'View stack');
              view.type = 'button';
              view.onclick = () => {
                if (this.game === g && !this.pending && !this.react && g.stack.length) this.openUtility('table');
              };
              track.appendChild(view);
            }
            bar.appendChild(track);
            this._triggerSeriesDisplay = {
              id: top.ctx.triggerBatch.id, game: g, ctrl: top.ctrl, meter, label, folded, paintedAt: performance.now(),
            };
          }
        }
        return bar;
      }
      const q = pd.q;
      const btn = (label, fn, cls) => {
        const b = el('button', 'pbtn ' + (cls || ''), label);
        b.onclick = (...args) => { if (this.pending === pd) return fn(...args); };
        return b;
      };
      if (this.manualPick) {
        bar.appendChild(el('div', 'ptext', `🎯 <b>${esc(this.manualPick.label)}</b>: choose a target`));
        bar.appendChild(btn('Cancel', () => { this.manualPick = null; this.render(); }, 'danger'));
        return bar;
      }
      // ponude van ruke (groblje/egzil) — inače bi bile nevidljive
      const offZoneRow = () => {
        // A phone's Mine and Hand views show these cards in the hand row
        // (renderOffZoneHandCard); the prompt does not repeat them as names.
        const inHandRow = typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 900px)').matches &&
          ['mine', 'hand'].includes(this.mobileView);
        const list = MTG.offZoneCasts ? MTG.offZoneCasts(q.casts).filter(entry => !entry.card.meta?.preparedBy &&
          !(inHandRow && entry.card.zone !== 'battlefield' && (entry.from || entry.card.zone) !== 'battlefield')) : [];
        if (!list.length) return null;
        const row = el('div', 'btnrow offzone');
        const ZONE = { graveyard: '🪦', exile: '🌀', battlefield: '🎴' };
        for (const e of list.slice(0, 4)) {
          const zi = ZONE[e.card.zone] || '•';
          const owner = e.card.owner !== this.me ? `, owned by ${e.card.owner.name}` : '';
          const alt = e.alt && e.alt.label ? ` · ${e.alt.label}` : (e.alt && e.alt.free ? ' · free' : '');
          const b = btn(`${zi} ${esc(e.card.name.split(' // ')[0])}${esc(alt)}${esc(owner)}`, () => {
            this.resolvePending({ kind: 'cast', card: e.card, alt: e.alt, from: e.from });
          });
          b.title = `Play from zone: ${e.card.zone}`;
          row.appendChild(b);
        }
        return row;
      };
      if (q.type === 'threatAlert') {
        bar.appendChild(el('div', 'ptext', '⏸️ Paused. Review what the bot is sending at you.'));
        return bar;
      }
      if (q.type === 'diplomacyReview') {
        const incoming = q.proposal && q.proposal.status === 'pending-human' && q.proposal.toId === this.me?.idx;
        bar.classList.add('diplomacypausebar');
        bar.appendChild(el('div', 'ptext', incoming
          ? '⏸️ Politics paused. Accept or decline the offer before the game can continue.'
          : '⏸️ Politics paused. Review the full negotiation, then press Proceed.'));
        return bar;
      }
      switch (q.type) {
        case 'manualResolve': {
          bar.appendChild(el('div', 'ptext', `⚒️ <b>${esc(q.card.name)}</b>: perform the effect manually, then confirm`));
          const row = el('div', 'btnrow');
          row.appendChild(btn('⚒️ Open Judge panel', () => { if (this.liveSession) this.setLastResortActive(true, true); else { this.showJudge = true; this.render(); } }, 'primary'));
          row.appendChild(btn('Done ✔', () => this.resolvePending(true)));
          bar.appendChild(row);
          break;
        }
        case 'main': {
          const additionalMain = g.phase === 'main2' && g.step === 'additional';
          const name = additionalMain ? '◆ Additional main phase' : g.phase === 'main1' ? '🎴 Main phase 1' : '🎴 Main phase 2';
          const instruction = !this.playCount(q) ? 'no plays available'
            : this.arenaDragEnabled ? 'drag to play or select a card for details' : 'choose a card to act';
          let hint = `${name}: ${instruction}`;
          if ((q.casts || []).some(entry => entry.card.meta?.preparedBy)) hint += ' · Choose a prepared creature to cast its spell';
          bar.appendChild(this.playPrompt(q, hint));
          const oz = offZoneRow();
          if (oz) bar.appendChild(oz);
          const faceUpActions = (q.acts || []).filter(entry => entry.turnFaceUp);
          if (faceUpActions.length) {
            const actions = el('div', 'btnrow faceupactions');
            for (const entry of faceUpActions) {
              const button = btn(`🃏 ${esc(this.activationLabel(entry))}`,
                () => this.resolvePending({ kind: 'activate', entry }), 'abilitybtn');
              button.title = 'Pay this cost to turn the creature face up. This does not use the Stack.';
              actions.appendChild(button);
            }
            bar.appendChild(actions);
          }
          for(const entry of q.acts||[])if(entry.c14Emblem)bar.appendChild(btn('◆ '+esc(entry.card.name)+' — '+esc(this.activationLabel(entry)),()=>this.resolvePending({kind:'activate',entry}),'abilitybtn'));
          const row = el('div', 'btnrow');
          row.appendChild(btn(additionalMain ? 'Continue to next phase ▶'
            : g.phase === 'main1' ? 'Continue to combat ▶' : 'End turn ▶',
          () => this.resolvePending({ kind: 'done' }), 'primary'));
          bar.appendChild(row);
          break;
        }
        case 'priority': {
          const top = g.stack[g.stack.length - 1];
          let label;
          if (top) {
            label = `⚡ On the stack: <b>${esc(top.name)}</b> <span class="who">(${esc(top.ctrl.name)})</span>. Respond?`;
          } else if (g.phase === 'combat' && g.step === 'attackers') {
            const atk = (g.combat && g.combat.attackers) || [];
            const dmg = atk.filter(a => a.attacking === this.me).reduce((s, a) => s + g.dmgAmount(a, 'normal'), 0);
            label = `⚔️ <b>Attackers declared</b> (${atk.length}). ${dmg} damage is coming at you. This is your instant window.`;
          } else if (g.phase === 'combat' && g.step === 'blockers') {
            label = '🛡️ <b>Blockers declared</b>. Last chance for a trick before damage.';
          } else if (g.phase === 'combat' && g.step === 'firstStrike') {
            label = '⚔️ <b>First-strike damage complete</b>. You may respond before normal combat damage.';
          } else if (MTG.isLastEndStepBeforeMyTurn(g, this.me)) {
            label = `🌙 <b>End step</b> (${esc(g.turnPlayer.name)}). Last chance before your turn.`;
          } else if (g.phase === 'end') {
            label = `🌙 <b>End step</b> (${esc(g.turnPlayer.name)}). A good time to cast an instant.`;
          } else {
            label = '⚡ Priority: you may respond.';
          }
          const actN = (q.acts || []).length;
          bar.appendChild(this.playPrompt(q, label));
          // Sposobnost sa table u priority prozoru nije bila nigdje ponuđena:
          // igrač je vidio samo "klikni kartu u ruci", pa se npr. Stella Lee
          // (tap: kopiraj vlastiti instant sa stacka) nije mogla ni naći.
          if (actN) {
            const abilityRow = el('div', 'btnrow priorityabilities');
            for (const entry of q.acts) {
              const name = entry.card.name;
              const abilityLabel = this.activationLabel(entry);
              const abilityButton = btn(`⚙️ ${esc(name)} — ${esc(abilityLabel)}`,
                () => this.resolvePending({ kind: 'activate', entry }));
              abilityButton.classList.add('abilitybtn');
              abilityRow.appendChild(abilityButton);
            }
            bar.appendChild(abilityRow);
          }
          const creatureSpell = top && top.kind === 'spell' && top.card && top.card.is('Creature') &&
            !(top.castOpts && top.castOpts.adventure);
          if (creatureSpell) {
            bar.appendChild(el('div', 'priorityruleshint',
              `<b>Rules:</b> ${esc(top.name)} is still a creature <i>spell</i> on the Stack, not a creature on the battlefield. ` +
              `Counter it now, or let it resolve; normal “target creature” removal can target it only after it enters the battlefield and you receive priority.`));
          }
          const oz2 = offZoneRow();
          if (oz2) bar.appendChild(oz2);
          const row = el('div', 'btnrow');
          row.appendChild(btn(MTG.isLastEndStepBeforeMyTurn(g, this.me) ? 'Continue to my turn ▶' : 'Proceed ▶',
            () => this.resolvePending({ kind: 'pass' }), 'primary'));
          const disableStops = btn('🔕 Turn off stops', () => {
            this.prioMode = 'off';
            MTG.captureAccountSideAction?.({ type: 'settings', prioMode: this.prioMode });
            this.toast('Optional stops off. Use Hold to pause at the next priority window.');
            this.resolvePending({ kind: 'pass' });
          });
          disableStops.title = 'Pass now and skip optional response windows. Required reviews still pause.';
          row.appendChild(disableStops);
          bar.appendChild(row);
          break;
        }
        case 'attackers': {
          const n = pd.sel.length;
          if (pd.boardPeek) {
            bar.classList.add('combatboardpeek');
            bar.appendChild(el('div', 'ptext', this.arenaDragEnabled
              ? `🗺 Battlefield view · drag a glowing creature onto a player, planeswalker, or battle. ${n} attacker${n === 1 ? '' : 's'} assigned.`
              : `🗺 Battlefield view · ${n} attacker${n === 1 ? '' : 's'} still assigned.`));
            if (pd.attackPending?.length) bar.appendChild(el('div', 'ptext',
              `${pd.attackPending.length} selected creature${pd.attackPending.length === 1 ? '' : 's'} need a defender. Return to Attack Overview to choose.`));
            const row = el('div', 'btnrow');
            const back = btn('⚔ Back to Attack Overview', () => { pd.boardPeek = false; this.render(); });
            back.dataset.testid = 'back-to-combat-overlay';
            row.appendChild(back);
            if (n || pd.attackPending?.length) row.appendChild(btn('Clear assignments', () => { pd.sel = []; pd.attackPending = []; this.render(); }));
            const selectedCards = new Set(pd.sel.map(entry => entry.card));
            const missingForced = (q.forced || []).some(card =>
              this.arenaLegalAttackTargets(card, pd).length && !selectedCards.has(card));
            const confirm = btn(n ? `Confirm attack (${n}) ✓` : 'No attacks ▶', () =>
              this.resolvePending(pd.sel.map(entry => ({ card: entry.card, target: entry.target }))), 'primary');
            confirm.disabled = missingForced || !!pd.attackPending?.length;
            confirm.dataset.testid = 'confirm-combat-battlefield';
            row.appendChild(confirm);
            bar.appendChild(row);
          } else bar.appendChild(el('div', 'ptext', `⚔️ Assign attackers in the open combat table (${n} selected).`));
          break;
        }
        case 'blockers': {
          bar.appendChild(el('div', 'ptext', this.arenaDragEnabled && pd.boardPeek
            ? '🛡️ Blocks: drag a glowing blocker directly onto an incoming attacker, or choose an attacker, then your blocker.'
            : '🛡️ Blocks: choose an attacker above, then your blocker.'));
          const atkRow = el('div', 'atkrow');
          for (const a of q.attackers) {
            const chip = el('div', 'atkchipbig' + (pd.mode === a ? ' selchip' : ''), `⚔ ${esc(a.name)} ${a.power}/${a.toughness}${a.kw('flying') ? '✈' : ''}${a.kw('menace') ? '👿' : ''}${a.kw('trample') ? '💢' : ''}`);
            chip.onclick = () => { pd.mode = pd.mode === a ? null : a; this.render(); };
            atkRow.appendChild(chip);
          }
          bar.appendChild(atkRow);
          const blocks = this.blockAssignments(pd);
          const brow = el('div', 'btnrow');
          const back = btn('🛡 Back to Block Overview', () => { pd.boardPeek = false; this.render(); });
          back.dataset.testid = 'back-to-combat-overlay';
          brow.appendChild(back);
          const confirm = btn(blocks.length ? `Confirm blocks (${blocks.length})` : 'No blocks ▶', () => this.resolvePending(blocks), 'primary');
          confirm.disabled = !g.blockDeclarationLegal(q.attackers, blocks);
          brow.appendChild(confirm);
          bar.appendChild(brow);
          break;
        }
        case 'combatReview': {
          if (pd.boardPeek) {
            bar.classList.add('combatboardpeek');
            bar.appendChild(el('div', 'ptext', '🗺 Battlefield view · the declared combat is paused for your review.'));
            const row = el('div', 'btnrow');
            const back = btn('⚔ Back to Combat Review', () => { pd.boardPeek = false; this.render(); });
            back.dataset.testid = 'back-to-combat-overlay';
            row.appendChild(back);
            row.appendChild(btn('Proceed ▶', () => this.resolvePendingEntry(pd, null), 'primary'));
            bar.appendChild(row);
          } else bar.appendChild(el('div', 'ptext', '⚔ Review all declared attackers before combat continues.'));
          break;
        }
        case 'chooseTargets': {
          const min = q.min, max = q.max;
          const proliferate = !!(q.spec && q.spec.what === 'proliferate');
          bar.classList.add('targetprompt');
          if (proliferate) bar.classList.add('proliferateprompt');
          bar.dataset.testid = 'target-selection';
          if (proliferate) bar.dataset.testid = 'proliferate-selection';
          const source = q.src || q.card;
          bar.appendChild(el('div', 'targetprompthead',
            `<span>${proliferate ? U.icon('proliferate') : '🎯'} ${esc(source?.name || (proliferate ? 'Proliferate' : 'Choose targets'))}</span>` +
            `<strong>${pd.sel.length} / ${max} selected</strong>`));
          const body = el('div', 'targetpromptbody');
          const instruction = el('div', 'targetinstruction');
          instruction.setAttribute('role', 'status');
          instruction.setAttribute('aria-live', 'polite');
          instruction.appendChild(el('small', 'targetstep', q.targetSteps > 1
            ? `TARGET ${q.targetStep} OF ${q.targetSteps}` : 'CURRENT CHOICE'));
          if (min > 0 && q.optionalEffect?.choiceTiming === 'resolution') {
            const optional = el('div', 'targetprompthint targetconstraint targetoptional',
              'Choose a target now. You can choose No when this ability resolves to decline the effect.');
            optional.dataset.testid = 'optional-target-explanation';
            instruction.appendChild(optional);
          }
          // A triggered ability's generic "choose target" says nothing about
          // what the choice does; its effect text does.
          const genericPrompt = !q.prompt || /^(izaberi metu|choose (a )?target)$/i.test(String(q.prompt).trim());
          instruction.appendChild(el('div', 'targetinstructiontext', esc(proliferate
            ? 'Choose any number of players and permanents with counters.'
            : genericPrompt && q.effectText ? q.effectText : q.prompt || 'Choose a target')));
          body.appendChild(instruction);
          // "The beginning of the next end step" chosen inside the end step is
          // the next turn's end step: say so before a blink exiles anything.
          if (!proliferate && (g.phase === 'end' || g.phase === 'cleanup') && /beginning of the next end step/i.test(source?.def?.oracle || '')) {
            body.appendChild(el('div', 'targetprompthint targetconstraint targettiming',
              'This is already the end step, so a card exiled now returns at the beginning of the next turn\'s end step, not this one.'));
          }
          if (q.spec?.sameGraveyard) body.appendChild(el('div', 'targetprompthint targetconstraint',
            'Choose all cards from one graveyard. Clear your selection to switch graveyards.'));
          if (q.spec?.oracleGroupRuleV22) body.appendChild(el('div', 'targetprompthint targetconstraint', groupChoiceHint(q.spec.oracleGroupRuleV22)));
          if (q.previousTargets?.some(target => [target].flat().filter(Boolean).length)) {
            const previous = el('div', 'targetprevious');
            q.previousTargets.forEach((targets, index) => {
              const names = [targets].flat().filter(Boolean).map(target => target.name || target.card?.name || 'Stack object');
              previous.appendChild(el('div', '', `<b>Target ${index + 1}:</b> ${esc(names.join(', ') || 'None')}`));
            });
            body.appendChild(previous);
          }
          body.appendChild(el('div', 'targetprompthint',
            proliferate
              ? 'This is a choice, not targeting — hexproof, shroud and ward do not apply. Every chosen player or permanent gets one additional counter of every kind already there.'
              : pd.sel.length < min
              ? `Choose ${min - pd.sel.length} more target${min - pd.sel.length === 1 ? '' : 's'}. Glowing cards and players are legal.${q.cancelable ? ' No mana or other cost has been paid yet.' : ''}`
              : `Review the numbered targets, then confirm.${q.cancelable ? ' You can still abort with no mana spent.' : ''} Choose a selected target again, or ×, to remove it.`));
          const picked = el('div', 'targetpickchips');
          pd.sel.forEach((target, index) => {
            const additions = proliferate
              ? (target instanceof MTG.Player
                ? [...((target.poison||0)>0?['+1 poison']:[]),...Object.keys(target.counters||{}).filter(kind=>target.counters[kind]>0).map(kind=>'+1 '+kind)].join(' · ')||'no counters'
                : Object.entries(target.counters || {}).filter(([, n]) => n > 0).map(([kind]) => `+1 ${kind}`).join(' · '))
              : '';
            const chip = el('button', `targetpickchip${proliferate ? ' proliferatechoice' : ''}`,
              `<span>${index + 1}</span><b>${esc(target.name || target.card && target.card.name || 'Stack object')}</b>${additions ? `<small>${esc(additions)}</small>` : ''}<i>×</i>`);
            chip.type = 'button';
            chip.title = `Remove ${proliferate ? 'proliferate choice' : 'target'} ${index + 1}`;
            chip.onclick = () => { if (this.pending === pd) this.removeTargetCandidate(target); };
            picked.appendChild(chip);
          });
          if (!pd.sel.length) picked.appendChild(el('div', 'targetpickempty', proliferate
            ? 'No players or permanents selected — proliferating zero is legal.'
            : 'No targets selected yet'));
          body.appendChild(picked);
          bar.appendChild(body);
          const zones = this.targetChoiceZones();
          // A player is also offered as a labelled control: the desktop review
          // panel sits over the lane heads' life totals, and a phone shows only
          // one board, so the glowing total is not always reachable.
          const playerTargets = (q.candidates || []).filter(candidate => candidate instanceof MTG.Player && !pd.sel.includes(candidate));
          if (zones.length || playerTargets.length) {
            const links = el('div', 'targetzonelinks');
            for (const target of playerTargets) {
              const pick = btn(`${target === this.me ? 'Target you' : `Target ${esc(target.name)}`} <span>${target.life} life</span>`, () => {
                if (this.pending === pd) this.pickCandidate(target);
              }, 'targetzoneopen targetplayerpick');
              pick.dataset.targetPlayer = String(target.idx);
              links.appendChild(pick);
            }
            for (const { player, zone, cards } of zones) {
              const label = player === this.me ? `your ${zone}` : `${player.name}'s ${zone}`;
              const open = btn(`Open ${esc(label)} <span>${cards.length} legal</span>`, () => {
                if (this.pending !== pd) return;
                this.zoneBrowse = { player, zone }; this.render();
              }, 'targetzoneopen');
              open.dataset.targetZone = zone;
              open.dataset.targetPlayer = String(player.idx);
              links.appendChild(open);
            }
            bar.appendChild(links);
          }
          const actions = el('div', 'btnrow targetpromptactions');
          if (q.cancelable) actions.appendChild(btn('Abort cast ↩', () => {
            if (this.pending === pd) this.resolvePendingEntry(pd, { kind: 'cancel' });
          }, 'danger'));
          const confirm = btn(
            pd.sel.length < min ? `Choose ${min - pd.sel.length} target${min - pd.sel.length === 1 ? '' : 's'}`
              : proliferate
              ? (pd.sel.length ? `Confirm proliferate (${pd.sel.length}) ✓` : 'Confirm proliferate with no selections ✓')
              : q.targetStep < q.targetSteps ? 'Confirm & next →'
              : pd.sel.length
              ? `${q.cancelable ? 'Lock & cast with' : 'Lock'} ${pd.sel.length} target${pd.sel.length === 1 ? '' : 's'} ✓`
              : (q.cancelable ? 'Cast with no targets ✓' : 'Choose no targets ✓'),
            () => { if (this.pending === pd) this.resolvePendingEntry(pd, pd.sel.slice()); }, 'primary');
          confirm.disabled = pd.sel.length < min;
          actions.appendChild(confirm);
          if (pd.sel.length) picked.appendChild(btn('Clear', () => { if (this.pending === pd) { pd.sel = []; this.render(); } }, 'targetclear'));
          bar.appendChild(actions);
          break;
        }
        case 'cardReveal': {
          if (q.libraryReveal) {
            const current = q.revealStage === 'start' ? null : q.card || (q.cards || []).at(-1);
            const owner = q.libraryOwner?.name || current?.owner?.name || q.ctrl?.name || 'Player';
            bar.appendChild(el('div', 'ptext', `<b>${esc(q.title || 'Library reveal')}</b> · ${esc(owner)}: ` +
              (current ? `${esc(current.name)}. Review the card, then continue.` : q.revealAction === 'exile' ? 'Exile the top card when ready.' : 'Reveal cards when ready.')));
            break;
          }
          // Tokeni/permanenti koji ulaze bez stacka: popup u sredini ekrana
          // ima Proceed, a prompt bar kaže šta je ušlo i kome pripada.
          const who = q.ctrl ? q.ctrl.name : 'Opponent';
          const names = new Map();
          for (const c of q.cards || []) names.set(c.name, (names.get(c.name) || 0) + 1);
          const list = [...names].map(([n, k]) => k > 1 ? `${k}× ${n}` : n).join(', ');
          if (q.kind === 'clash') {
            bar.appendChild(el('div', 'ptext', `Clash: ${esc((q.cards || []).map(card => card.owner.name + ' — ' + card.name + ' (mana value ' + card.mv + ')').join('; '))}. ${esc(q.clashSummary || '')}`));
            break;
          }
          if (q.kind === 'reveal' || q.kind === 'look') {
            const owners = [...new Set((q.cards || []).map(c => c.owner && c.owner.name).filter(Boolean))];
            const source = q.title ? `<b>${esc(q.title)}</b>` : `<b>${esc(owners.length ? owners.join(', ') : who)}</b> ${q.kind === 'look' ? 'looks at' : 'reveals'}`;
            bar.appendChild(el('div', 'ptext', `👁 ${source}: ${esc(list)}. Review the cards, then Proceed.`));
            break;
          }
          const verb = q.kind === 'tokens' ? 'creates' : 'puts onto the battlefield';
          bar.appendChild(el('div', 'ptext',
            `👁 <b>${esc(who)}</b> ${verb}: ${esc(list)}. Review the cards, then Proceed.`));
          break;
        }
        default: {
          bar.appendChild(el('div', 'ptext', esc(q.prompt || 'Review the panel in the centre of the table, then continue.')));
        }
      }
      return bar;
    }

    // ---------- decision modals ----------
    // ---------- PRIJETNJA: bot je uperio spell/sposobnost u mene ----------
    renderThreatAlert(g, q) {
      const k = q.kind || { icon: '🎯', label: 'Targeting you', cls: 'target', hint: '' };
      const d = q.spellFace || q.card.def || {};
      const ov = el('div', 'overlay dark threatov');
      const m = el('div', 'modal threatmodal ' + k.cls);
      ov.appendChild(m);

      m.appendChild(el('div', 'threathead',
        `<span class="threatkind">${k.icon} ${esc(k.label)}</span>
         <span class="threatby">${esc(q.by.name)} ${q.source === 'ability' ? 'activates' : 'casts'} this at you</span>`));

      const body = el('div', 'threatbody');
      body.innerHTML = `
        ${cardArtHTML(q.card, 'threatart')}
        <div class="threatinfo">
          <div class="threatname">${esc(q.spellFace?.name || q.card.name)}${q.abilityLabel ? ` <span class="threatab">: ${esc(q.abilityLabel)}</span>` : ''}</div>
          <div class="threatcost">${costHTML(d.cost || '')} <span class="threattype">${esc([(d.super || []).join(' '), (d.types || []).join(' ')].filter(Boolean).join(' '))}${(d.subtypes || []).length ? ' - ' + esc(d.subtypes.join(' ')) : ''}</span></div>
          <div class="threattargets">🎯 Target: <b>${(q.names || []).map(n => esc(n)).join(', ')}</b></div>
          <div class="threatoracle">${esc(d.oracle || '').replace(/\n/g, '<br>')}</div>
          ${k.hint ? `<div class="threathint">💡 ${esc(k.hint)}</div>` : ''}
        </div>`;
      m.appendChild(body);

      const targetObject = q.stackObject || {
        kind: q.source === 'ability' ? 'ability' : 'spell',
        card: q.card, srcCard: q.card, ctrl: q.by,
        name: q.card.name, targets: q.allTargets || q.targets || [],
      };
      const targetMap = el('div', 'threattargetmap');
      targetMap.appendChild(el('div', 'threattargetmaphead',
        `LOCKED TARGET MAP · ${this.stackObjectTargets(targetObject).length} TARGET${this.stackObjectTargets(targetObject).length === 1 ? '' : 'S'}`));
      const targetFlow = this.renderStackTargetFlow(targetObject, { includeSource: false });
      if (targetFlow) targetMap.appendChild(targetFlow);
      m.appendChild(targetMap);

      const canAnswer = this.myInstantCount(g) > 0;
      const row = el('div', 'btnrow');
      const ok = el('button', 'pbtn primary', 'Got it ▶');
      ok.onclick = () => { this.threatTargets = null; this.resolvePending(null); };
      const hold = el('button', 'pbtn' + (canAnswer ? ' hot' : ''),
        canAnswer ? '⚡ I will respond (HOLD)' : '⚡ HOLD (no response in hand)');
      hold.onclick = () => {
        this.holdNext = true;
        this.threatTargets = null;
        this.toast('🖐️ HOLD armed. The game stops when you receive priority.');
        this.resolvePending(null);
      };
      row.appendChild(ok); row.appendChild(hold);
      m.appendChild(row);
      m.appendChild(el('div', 'threatfoot',
        canAnswer
          ? 'You have cards that can be cast in response. “I will respond” stops at the next priority window.'
          : 'You have no instant-speed response in hand, but HOLD still works for abilities and other actions.'));

      // označi mete na tabli dok je modal otvoren
      this.threatTargets = new Set((q.targets || []).filter(t => t && t.iid).map(t => t.iid));
      return ov;
    }

    myInstantCount(g) {
      if (!this.me) return 0;
      try {
        return g.castableList(this.me).filter(e => {
          const c = e.card;
          return c.is('Instant') || c.kw('flash') || (e.alt && e.alt.flash);
        }).length;
      } catch (e) { return 0; }
    }

    renderDecisionModal(g) {
      const pd = this.pending;
      if (!pd) return null;
      const q = pd.q;
      if (q.type === 'threatAlert') return this.renderThreatAlert(g, q);
      if (q.type === 'diplomacyReview') return this.renderDiplomacyReviewModal(g, q, pd);
      if (q.type === 'combatReview' && pd.boardPeek) return null;
      const types = ['mulligan', 'bottomCards', 'chooseCards', 'chooseOption', 'chooseMulti', 'chooseX', 'scry', 'orderTriggers', 'combatReview', 'effectReview', 'chooseManaSources'];
      if (!types.includes(q.type)) return null;
      const ov = el('div', 'overlay');
      const m = el('div', 'modal');
      m.dataset.decisionType = q.type;
      ov.appendChild(m);
      m.appendChild(this.renderWaitStatus(g));
      const answer = value => { if (this.pending === pd) this.resolvePendingEntry(pd, value); };
      // Each view belongs to one engine question. Late handlers from a
      // replaced dialog must not answer or edit the next pending decision.
      for (const type of ['click', 'input', 'change', 'keydown']) ov.addEventListener(type, event => {
        if (this.pending !== pd) { event.preventDefault(); event.stopImmediatePropagation(); }
      }, true);
      const btn = (label, fn, cls) => {
        const b = el('button', 'pbtn ' + (cls || ''), label);
        b.onclick = (...args) => { if (this.pending === pd) return fn(...args); };
        return b;
      };

      if (q.type === 'effectReview') {
        if (q.effectKind === 'resolutionRecap') {
          const recap = q.recap;
          const major = recap.impact?.level === 'major';
          ov.classList.add('resolutionrecapoverlay');
          ov.classList.add(major ? 'recapmajor' : 'recapminor');
          m.classList.add('wide', 'resolutionrecap');
          m.dataset.testid = 'resolution-recap';
          m.dataset.impact = major ? 'major' : 'minor';
          // A minor result is placed beside the permanents or board it changed
          // (effect-anchors.js); without a visible anchor it keeps its corner.
          if (!major && recap.anchor) {
            m.dataset.anchorIids = (recap.anchor.iids || []).join(',');
            if (recap.anchor.playerIdx != null) m.dataset.anchorPlayer = String(recap.anchor.playerIdx);
          }
          m.setAttribute('role', 'dialog');
          m.setAttribute('aria-modal', 'true');
          m.setAttribute('aria-labelledby', 'resolution-recap-title');
          const header = el('header', 'resolutionrecaphead');
          header.appendChild(el('div', 'resolutionrecapkicker', major ? 'TABLE HIGHLIGHT · RESOLVED' :
            `${esc(recap.impact?.headline || 'The outcome').toUpperCase()} · RESOLVED`));
          const hero = el('div', 'resolutionrecaphero');
          if (recap.source) hero.insertAdjacentHTML('beforeend', cardArtHTML(recap.source));
          const title = el('div', 'resolutionrecaptitle');
          title.innerHTML = (major ? `<p class="resolutionrecapimpact">${esc(recap.impact.headline)}</p>` : '') +
            `<h2 id="resolution-recap-title">${esc(recap.source?.name || recap.name)}</h2><p>${esc(recap.controllerName)}${recap.combat ? ' · Combat damage step' : ''}</p>`;
          hero.appendChild(title);
          header.appendChild(hero);
          if (major && recap.impact.stats.length) {
            const stats = el('div', 'resolutionrecapstats');
            for (const stat of recap.impact.stats) stats.appendChild(el('div', '', `<strong>${esc(stat.value)}</strong><span>${esc(stat.label)}</span>`));
            header.appendChild(stats);
          }
          m.appendChild(header);
          const body = el('div', 'resolutionrecapbody');
          if (recap.summary) body.appendChild(el('p', 'resolutionrecapsummary', esc(recap.summary)));
          const rows = (label, entries, container = body) => {
            if (!entries?.length) return;
            const section = el('section', 'resolutionrecapsection');
            section.appendChild(el('h3', '', esc(label)));
            const grouped = new Map();
            for (const entry of entries) {
              if (!grouped.has(entry.text)) grouped.set(entry.text, {...entry, count: 0});
              grouped.get(entry.text).count++;
            }
            for (const entry of grouped.values()) {
              const row = el('div', 'resolutionrecaprow');
              if (entry.card) row.insertAdjacentHTML('beforeend', cardArtHTML(entry.card));
              row.appendChild(el('p', '', `${entry.count > 1 ? `<b>×${entry.count}</b> ` : ''}${esc(entry.text)}`));
              section.appendChild(row);
            }
            container.appendChild(section);
          };
          const playerRows = (recap.players || []).map(player => ({text: `${player.name}: ` + [
            player.before !== player.after ? `life ${player.before} → ${player.after}` : '',
            player.poisonBefore !== player.poisonAfter ? `poison ${player.poisonBefore} → ${player.poisonAfter}` : '',
            player.handBefore !== player.handAfter ? `cards in hand ${player.handBefore} → ${player.handAfter}` : '',
            player.eliminated ? 'eliminated' : '',
          ].filter(Boolean).join(' · ') + '.'}));
          const groups = [
            ['Search results', recap.searches], ['Resolution', recap.details],
            ['Players', playerRows], ['Battlefield', recap.changes],
            [`Damage dealt${recap.totalDamage ? ' · ' + recap.totalDamage + ' total' : ''}`, recap.damage.map(row => ({text: row.text}))],
            ['Prevention', recap.prevented.map(row => ({text: row.text}))],
          ].filter(([, entries]) => entries?.length);
          // Every recap leads with a few concrete outcomes. Even a large
          // effect keeps its card-by-card accounting behind one disclosure.
          if (recap.highlights?.length) rows('What changed', recap.highlights.slice(0, 3));
          else if (groups.length) rows(groups[0][0], groups[0][1].slice(0, 3));
          const remaining = recap.stack.length + recap.queued.length;
          const finalLiveReview = recap.gameOver && this.liveSession?.awaitingMatchResult;
          if (recap.gameOver) body.appendChild(el('p', 'resolutionrecappending', finalLiveReview
            ? 'The result will appear once everyone finishes their review.' : 'The match has ended. Continue to the result.'));
          else if (remaining) body.appendChild(el('p', 'resolutionrecappending',
            `${remaining} effect${remaining === 1 ? '' : 's'} still on the way · this result is complete.`));
          const disclosure = el('details', 'resolutionrecapdetails');
          disclosure.open = !!pd.recapDetailsOpen;
          disclosure.ontoggle = () => {pd.recapDetailsOpen = disclosure.open;};
          disclosure.appendChild(el('summary', '', 'Full breakdown &amp; stack'));
          const detailBody = el('div', 'resolutionrecapdetailbody');
          disclosure.appendChild(detailBody);
          body.appendChild(disclosure);
          for (const [label, entries] of groups) rows(label, entries, detailBody);
          const next = el('section', 'resolutionrecapnext');
          next.appendChild(el('h3', '', 'What happens next'));
          next.appendChild(el('p', '', recap.combat
            ? 'Combat damage was dealt together. Lethal damage and other state-based actions have been checked.'
            : 'The top spell or ability finished resolving. Its effects and state-based actions have been applied.'));
          if (recap.gameOver) next.appendChild(el('p', '', finalLiveReview
            ? 'Choose Proceed to finish your review.' : 'The match has ended. Proceed to the match result.'));
          else if (recap.stack.length || recap.queued.length) {
            next.appendChild(el('p', '', 'Triggered abilities and other stack objects still need to resolve. After Proceed, players receive priority.'));
            rows('Stack · next to resolve first', recap.stack.map(name => ({text: name})), detailBody);
            rows('Triggered abilities waiting for the stack', recap.queued.map(name => ({text: name})), detailBody);
          } else next.appendChild(el('p', '', 'The stack is empty. Proceed to return to the next decision.'));
          detailBody.appendChild(next);
          m.appendChild(body);
          const footer = el('footer', 'resolutionrecapfoot');
          if (!finalLiveReview) footer.appendChild(el('span', '', 'Caught up? Keep playing.'));
          footer.appendChild(btn('Proceed ▶', () => this.resolvePendingEntry(pd, null), `${major ? 'primary ' : ''}resolutionrecapproceed`));
          m.appendChild(footer);
          return ov;
        }
        const damage = q.effectKind === 'damageAllOpponents';
        const source = q.source;
        const targets = (q.targets || []).filter(player => player && !player.lost);
        m.classList.add('wide', 'effectreviewmodal', damage ? 'damage' : 'lifeloss');
        m.dataset.testid = 'global-effect-review';
        m.appendChild(el('div', 'effectreviewkicker', damage
          ? '🔥 GLOBAL DAMAGE · ALL OPPONENTS'
          : '☠ GLOBAL LIFE LOSS · ALL OPPONENTS'));
        const hero = el('div', 'effectreviewhero');
        if (source && source.name) {
          hero.innerHTML = `${cardArtHTML(source)}` +
            `<div><small>EFFECT SOURCE</small><b>${esc(source.name)}</b><span>${esc(q.controller ? q.controller.name : '')}</span></div>`;
        } else {
          hero.innerHTML = '<div><small>EFFECT SOURCE</small><b>Global effect</b></div>';
        }
        hero.appendChild(el('div', 'effectreviewamount',
          `<strong>${Number(q.amount) || 0}</strong><span>${damage ? 'damage each' : 'life each'}</span>`));
        m.appendChild(hero);
        const victims = el('div', 'effectreviewtargets');
        for (const player of targets) {
          const hit = el('div', 'effectreviewtarget' + (player === this.me ? ' human' : ''));
          hit.innerHTML = `<span>${player === this.me ? 'YOU' : 'OPPONENT'}</span>` +
            `<b>${esc(player.name)}</b><strong>${player.life} ❯ ${Math.max(0, player.life - (Number(q.amount) || 0))}</strong>`;
          victims.appendChild(hit);
        }
        m.appendChild(victims);
        m.appendChild(el('div', 'effectreviewnote', damage
          ? 'The announced damage is shown here. Prevention and replacement effects apply after you confirm.'
          : 'The effect applies to all opponents after you confirm.'));
        m.appendChild(btn('Proceed ▶', () => this.resolvePendingEntry(pd, null), 'primary wide effectproceed'));
        return ov;
      }

      if (q.type === 'chooseManaSources') {
        if (!pd.manaInit) {
          pd.sel = (q.suggested || []).slice();
          pd.manaInit = true;
        }
        m.classList.add('wide', 'manapickmodal');
        m.appendChild(el('div', 'mtitle', `🖐 ${esc(q.prompt || 'Choose mana sources')}`));
        m.appendChild(el('div', 'manapickcost', `Cost${q.cost.x ? ` for X=${q.opts?.xVal || 0}` : ''}: ${costHTML(U.costStr(costAtX(q.cost, q.opts?.xVal || 0)))}`));
        const poolText = Object.entries(q.player.pool || {}).filter(([, n]) => n > 0)
          .map(([color, n]) => `${MANA_SYM[color] || color}${n}`).join(' ');
        m.appendChild(el('div', 'manapickhint', poolText
          ? `Mana in your pool (${poolText}) is spent before selected sources. Choose the exact permanents for the rest.`
          : 'Choose the exact lands, mana rocks, Treasure, or convoke/improvise sources you want to use.'));
        const byCard = new Map();
        for (const source of q.sources || []) {
          if (!byCard.has(source.card)) byCard.set(source.card, []);
          byCard.get(source.card).push(source);
        }
        const list = el('div', 'manasourcelist');
        for (const card of q.candidates || []) {
          const selected = pd.sel.includes(card);
          const row = el('button', 'manasourcerow' + (selected ? ' selected' : ''));
          row.type = 'button';
          row.setAttribute('aria-pressed', String(selected));
          const labels = (byCard.get(card) || []).map(source => manualManaSourceText(source)).join(' · ');
          row.innerHTML = `<span class="manacheck">${selected ? '✓' : ''}</span>` +
            `${cardArtHTML(card)}` +
            `<span><b>${esc(card.name)}</b><small>${esc(labels)}${card.tapped ? ' · TAPPED' : ''}</small></span>`;
          row.onclick = () => {
            if (this.pending !== pd) return;
            if (selected) pd.sel.splice(pd.sel.indexOf(card), 1); else pd.sel.push(card);
            this.render();
          };
          list.appendChild(row);
        }
        m.appendChild(list);
        const preview = g.onlinePresentation ? g.session.preview({ cards: pd.sel }) : null;
        const valid = preview ? preview.valid : g.manualManaSelectionSolution(q.player, q.cost, q.forSpell, pd.sel, q.opts || {});
        const validity = el('div', 'manavalid ' + (preview?.pending ? 'pending' : valid ? 'ok' : 'bad'), preview?.pending
          ? 'Checking selected mana sources…' : valid
          ? `✓ This selection pays the cost with ${pd.sel.length} source${pd.sel.length === 1 ? '' : 's'}.`
          : 'Select sources that can pay the complete cost.');
        validity.setAttribute('role', 'status'); validity.setAttribute('aria-live', 'polite');
        m.appendChild(validity);
        const actions = el('div', 'btnrow decision-footer');
        const confirm = btn('Tap selected sources ✓', () => this.resolvePendingEntry(pd, { cards: pd.sel.slice() }), 'primary');
        confirm.disabled = !valid;
        actions.appendChild(confirm);
        actions.appendChild(btn('Use automatic mana this time', () => this.resolvePendingEntry(pd, { auto: true })));
        m.appendChild(actions);
        return ov;
      }

      if (q.type === 'combatReview') {
        const attackers = (q.attackers || []).filter(c => c && c.zone === 'battlefield');
        const attacker = q.attackingPlayer || (attackers[0] && attackers[0].ctrl);
        const attackingMe = attacker === this.me;
        const atMe = attackers.filter(c => MTG.defendingPlayerV92(c.attacking) === this.me);
        const lanes = new Map();
        for (const card of attackers) {
          const target = card.attacking;
          if (!target) continue;
          if (!lanes.has(target)) lanes.set(target, []);
          lanes.get(target).push(card);
        }
        m.classList.add('wide', 'combatreviewmodal');
        m.appendChild(el('div', 'combatkicker', 'COMBAT · ATTACKERS DECLARED'));
        m.appendChild(el('div', 'combatreviewhead',
          `<div><b>${esc(U.playerVerb(attacker || {name: 'Player'}, 'attack', 'attacks'))}</b> with ${attackers.length} creature${attackers.length === 1 ? '' : 's'}.</div>` +
          `<span class="${atMe.length ? 'danger' : 'safe'}">${attackingMe ? 'YOU ARE ATTACKING' : atMe.length ? `${atMe.length} ATTACKING YOU / YOUR WALKER` : 'YOU ARE NOT DEFENDING'}</span>`));
        const body = el('div', 'combatreviewlanes');
        for (const [target, cards] of lanes) {
          const rawDamage = cards.reduce((sum, card) => sum + g.dmgAmount(card, 'normal'), 0);
          const targetOwner = MTG.defendingPlayerV92(target);
          const lane = el('div', 'combatreviewlane' + (target === this.me || targetOwner === this.me ? ' tome' : ''));
          const laneHead = el('div', 'combatreviewtarget');
          const targetMeta = target.combatDestinationRemoved === true
            ? `NO ATTACK DESTINATION · ORIGINAL DEFENDER ${targetOwner.name}`
            : target instanceof MTG.Player
            ? `${target.life} life`
            : target.is('Battle')
            ? `BATTLE · ${target.counters.defense || 0} DEFENSE · PROTECTED BY ${target.protector?.name || 'unassigned'}`
            : `PLANESWALKER · ${target.counters.loyalty || 0} LOYALTY · ${targetOwner.name}`;
          laneHead.innerHTML = `<div><small>${esc(targetMeta)}</small><b>${esc(target.name)}</b></div>` +
            `<div class="combatestimate"><strong>${rawDamage}</strong><span>possible damage</span></div>`;
          lane.appendChild(laneHead);
          const grid = el('div', 'combatreviewcards');
          for (const card of cards) {
            const unit = el('button', 'combatreviewcard');
            const kws = ['flying', 'trample', 'menace', 'first strike', 'double strike', 'deathtouch']
              .filter(k => card.kw(k)).join(' · ');
            unit.innerHTML = `${cardArtHTML(card)}` +
              `<span><b>${esc(card.name)}</b><strong>${card.power}/${card.toughness}</strong>${kws ? `<small>${esc(kws)}</small>` : ''}</span>`;
            unit.onclick = () => { this.sheet = { card }; this.render(); };
            grid.appendChild(unit);
          }
          lane.appendChild(grid);
          body.appendChild(lane);
        }
        m.appendChild(body);
        const attackPayments = U.attackTaxPaymentText(q.attackTaxPayments);
        if (attackPayments) m.appendChild(el('div', 'combat-tax-summary', esc(attackPayments)));
        m.appendChild(el('div', 'combatreviewnote', attackingMe
          ? 'Your attackers and their defenders are shown above. After Proceed, attack triggers, priority, and blocker selection follow.'
          : atMe.length
          ? 'Review the attackers. After Proceed, attack triggers, priority, and blocker selection follow.'
          : 'This attack is not aimed at you, but combat remains visible and under your control.'));
        const actions = el('div', 'btnrow combatreviewactions');
        const peek = btn('🗺 Show Battlefield', () => { pd.boardPeek = true; this.render(); });
        peek.dataset.testid = 'show-combat-battlefield';
        actions.appendChild(peek);
        actions.appendChild(btn('Proceed ▶', () => this.resolvePendingEntry(pd, null), 'primary combatproceed'));
        m.appendChild(actions);
        return ov;
      }

      if (q.type === 'orderTriggers') {
        pd.order = pd.order || q.triggers.slice();
        m.classList.add('triggerordermodal');
        m.appendChild(el('div', 'mtitle', esc(q.prompt)));
        m.appendChild(el('div', 'orderhint', 'The first row goes on the bottom; the last row resolves first.'));
        const list = el('div', 'triggerorder');
        pd.order.forEach((tr, index) => {
          const row = el('div', 'triggerorderrow');
          row.appendChild(el('div', 'triggerordern', String(index + 1)));
          const origin = tr.triggerOrigin, explanation = [];
          if (origin?.event === 'damageToPlayer' && origin.combat && origin.cause && origin.player) {
            const step = origin.combatStep === 'first' ? ' during first-strike damage' : origin.combatStep === 'normal' ? ' during normal damage' : '';
            explanation.push(`${origin.cause.name} dealt ${origin.amount} combat damage to ${origin.player.name}${step}.`);
          } else if (origin?.event === 'etb' && origin.cause) {
            explanation.push(`${origin.cause.name} entered the battlefield.`);
          }
          if (origin?.total > 1) explanation.push(`Trigger ${origin.index} of ${origin.total} from this event.`);
          if (origin && origin.index > origin.nativeCount) explanation.push(origin.addedBy
            ? `Additional trigger from ${origin.addedBy.name}.`
            : 'Additional trigger from another trigger effect.');
          const sourceName = origin?.source?.name || (tr.src?.faceDown ? 'Face-down card' : tr.src?.name || 'Trigger');
          row.appendChild(el('div', 'triggerordertext', `<b>${esc(sourceName)}</b><span>${esc(tr.name || 'trigger')}</span>` +
            (explanation.length ? `<span class="triggerorigin">${explanation.map(esc).join(' ')}</span>` : '')));
          const controls = el('div', 'triggerordercontrols');
          const up = btn('↑', () => {
            if (index > 0) [pd.order[index - 1], pd.order[index]] = [pd.order[index], pd.order[index - 1]];
            this.render();
          });
          const down = btn('↓', () => {
            if (index < pd.order.length - 1) [pd.order[index + 1], pd.order[index]] = [pd.order[index], pd.order[index + 1]];
            this.render();
          });
          up.disabled = index === 0; down.disabled = index === pd.order.length - 1;
          up.title = `Move ${sourceName}: ${tr.name || 'trigger'} toward the bottom; resolves later`;
          down.title = `Move ${sourceName}: ${tr.name || 'trigger'} toward the top; resolves earlier`;
          up.setAttribute('aria-label', up.title); down.setAttribute('aria-label', down.title);
          controls.appendChild(up); controls.appendChild(down); row.appendChild(controls); list.appendChild(row);
        });
        m.appendChild(list);
        m.appendChild(btn('Confirm order', () => this.resolvePending(pd.order.slice()), 'primary wide decision-footer'));
        return ov;
      }

      if (q.type === 'mulligan') {
        ov.classList.add('opening-table');
        // The modal redraw key includes its classes. Deal again only on a new draw.
        m.classList.add(q.free ? 'opening-first' : 'opening-redraw-' + (q.mulls || 0));
        const keep = Math.max(0, q.player.hand.length - (q.mulls || 0));
        m.appendChild(el('div', 'mtitle', 'Opening hand'));
        if (this.soloEncounter) {
          const { title, goal, bonus } = this.soloEncounter;
          m.appendChild(el('div', 'sa-opening', esc(title + ' · ' + (bonus ? 'Bonus · ' + bonus : goal))));
        }
        if (this.standardMatch) m.appendChild(el('div', 'std-opening', U.StandardMatch.label(this.standardMatch)
          + (this.standardMatch.first ? ' · You draw first' : ' · You play first')));
        m.appendChild(el('div', 'opening-choice', q.free ? 'Your first mulligan is free.' :
          `Keep ${keep} now or mulligan to ${Math.max(0, keep - 1)}.`));
        m.appendChild(this.cardGrid(g, q.player.hand, null));
        U.SoloCoach?.addOpening(this, m);
        const row = el('div', 'btnrow decision-footer');
        row.appendChild(btn('Keep ✓', () => this.resolvePending(false), 'primary'));
        row.appendChild(btn('Mulligan ↺', () => this.resolvePending(true), 'danger'));
        m.appendChild(row);
        return ov;
      }
      if (q.type === 'bottomCards') {
        ov.classList.add('opening-table');
        m.classList.add('cardselectionmodal');
        const keep = Math.max(0, q.player.hand.length - q.n);
        m.appendChild(el('div', 'mtitle', `Keep ${keep} card${keep === 1 ? '' : 's'}`));
        m.appendChild(el('div', 'opening-choice', `Choose ${q.n} to put on the bottom of your library.`));
        m.appendChild(this.cardGrid(g, q.player.hand, { min: q.n, max: q.n }));
        const summary = el('div', 'selectionreview', `<b>${pd.sel.length} / ${q.n} selected</b><span>${pd.sel.length ? pd.sel.map(card => esc(card.name)).join(' · ') : 'Select the exact cards, then confirm.'}</span>`);
        summary.setAttribute('role', 'status');
        const row = el('div', 'btnrow decision-footer selectionfooter');
        row.appendChild(summary);
        const b = btn(`Confirm bottom cards (${pd.sel.length}/${q.n}) ✓`, () => { if (pd.sel.length === q.n) this.resolvePending(pd.sel.slice()); }, 'primary');
        b.disabled = pd.sel.length !== q.n;
        row.appendChild(b);
        m.appendChild(row);
        return ov;
      }
      if (q.type === 'chooseCards') {
        m.classList.add('cardselectionmodal');
        m.appendChild(el('div', 'mtitle', esc(q.prompt || 'Choose cards')));
        if (q.ringChoice) m.appendChild(this.ringChoiceGuide(q));
        if (q.oracleGroupRuleV22) m.appendChild(el('p', 'targetprompthint', groupChoiceHint(q.oracleGroupRuleV22)));
        m.appendChild(this.cardGrid(g, q.from, { min: q.min, max: q.max }));
        const selectedCount = Number.isFinite(q.max) ? `${pd.sel.length} of ${q.max} selected` : `${pd.sel.length} selected`;
        const summary = el('div', 'selectionreview', `<b>${selectedCount}</b><span>${pd.sel.length < q.min ? `Choose ${q.min - pd.sel.length} more.` : pd.sel.length ? pd.sel.map(card => esc(card.name)).join(' · ') : 'You can choose none.'}</span>`);
        summary.setAttribute('role', 'status');
        const row = el('div', 'btnrow decision-footer selectionfooter');
        row.appendChild(summary);
        const allowed = pd.sel.length >= q.min && pd.sel.length <= q.max &&
          (!q.oracleGroupRuleV22 || MTG.OracleV22Spells.groupFilter(q.oracleGroupRuleV22, g, pd.sel));
        const confirm = btn(`Confirm ✓ (${pd.sel.length})`, () => {
          if (allowed) this.resolvePending(pd.sel.slice());
        }, 'primary');
        confirm.disabled = !allowed;
        row.appendChild(confirm);
        if (q.min === 0) row.appendChild(btn('None', () => this.resolvePending([])));
        // Sigurnosni izlaz: ako ponuda NE MOŽE zadovoljiti minimum (manje
        // karata nego što se traži), prozor ne smije zarobiti igru — vrati
        // prazan izbor, a pozivalac tretira nedovoljan izbor kao odustajanje.
        if (q.min > 0 && (q.from || []).length < q.min) {
          m.appendChild(el('div', 'sidenote', `⚠ Only ${(q.from || []).length} available — the requirement of ${q.min} cannot be met.`));
          row.appendChild(btn('Cancel ✕', () => this.resolvePending([]), 'danger'));
        }
        m.appendChild(row);
        return ov;
      }
      if (q.type === 'chooseOption') {
        if (q.mutateChoice) {
          m.classList.add('mutate-order-modal');
          m.appendChild(this.renderMutateOrder(q));
          return ov;
        }
        if (q.dungeonChoice) {
          m.classList.add('dungeonmodal');
          m.appendChild(el('div', 'mtitle', esc(q.prompt || 'Choose your dungeon route')));
          m.appendChild(U.renderDungeonExplorer({ player: this.me, choice: q.dungeonChoice, options: q.options,
            selectedKey: pd.dungeonKey, selectedRoom: pd.dungeonRoom,
            onTab: key => { pd.dungeonKey = key; }, onRoom: key => { pd.dungeonRoom = key; },
            rulesOpen: pd.dungeonRulesOpen, onRules: open => { pd.dungeonRulesOpen = open; },
            onChoose: answer }));
          return ov;
        }
        if (q.diplomacyCampaign) {
          const campaign = q.diplomacyCampaign;
          const source = campaign.source;
          const stage = campaign.stage || 'choice';
          const stageTitle = stage === 'choice' ? 'CHOOSE YOUR POSITION'
            : stage === 'target' ? 'CHOOSE A VOTER'
              : stage === 'promise' ? 'PUT A PROMISE ON THE TABLE'
                : 'A PUBLIC VOTE BARGAIN';
          m.classList.add('wide', 'votecampaignmodal', `stage-${stage}`);
          m.dataset.testid = `vote-campaign-${stage}`;
          m.appendChild(el('div', 'votecampaignkicker', `🕊 DIPLOMACY & POLITICS · ${stageTitle}`));
          const hero = el('div', 'votecampaignhero');
          if (source && source.name) {
            hero.innerHTML = `${cardArtHTML(source)}` +
              `<div><small>PUBLIC COUNCIL EFFECT</small><b>${esc(source.name)}</b><span>${esc(campaign.requestedOption && campaign.requestedOption.label || 'Every public vote remains visible to the table.')}</span></div>`;
          } else hero.innerHTML = '<div><small>PUBLIC COUNCIL EFFECT</small><b>Vote bargain</b></div>';
          m.appendChild(hero);
          const detail = stage === 'choice'
            ? 'Campaign for one result, or let the table vote freely. Your ballot plus one secured vote wins a tie, backed by one enforceable promise.'
            : stage === 'target'
              ? `Ask one player to join your ${esc(campaign.requestedOption && campaign.requestedOption.label || '')} vote. Their current public lean is shown; you can stop after any accepted deal.`
              : stage === 'promise'
                ? `Choose exactly what you will owe ${esc(campaign.voter && campaign.voter.name || 'that voter')}. The promise remains in Active Agreements until its deadline.`
                : `<b>${esc(campaign.sponsor && campaign.sponsor.name || 'A player')}</b> asks for <b>${esc(campaign.requestedOption && campaign.requestedOption.label || 'your vote')}</b>.<br>${esc(campaign.promiseLabel || '')}`;
          m.appendChild(el('div', 'votecampaigndetail', detail));
          const list = el('div', 'votecampaignoptions');
          for (const option of q.options) {
            const decline = option.key === 'decline' || option.key === '__skip_campaign__' || option.key === '__cancel_promise__' || option.key === 'finish';
            const accept = option.key === 'accept';
            const button = btn(esc(option.label), () => this.resolvePending(option.key),
              `wide votecampaignoption${accept ? ' accept' : ''}${decline ? ' decline' : ''}`);
            button.dataset.choiceKey = String(option.key);
            list.appendChild(button);
          }
          m.appendChild(list);
          m.appendChild(el('div', 'votecampaignfoot',
            stage === 'response'
              ? 'Accepting locks this one public vote. The offered promise is enforced by the same Diplomacy rules as every other agreement.'
              : 'No hidden cards or private information are used. Secret ballots never open this feature.'));
          return ov;
        }
        m.appendChild(el('div', 'mtitle', esc(q.prompt || 'Choose')));
        const decisionCards = this.renderDecisionCards(q);
        if (decisionCards) {
          m.classList.add('cardchoicemodal');
          m.appendChild(decisionCards);
        }
        const creatureTypes = ['chooseType', 'creatureType'].includes(q.aiHint?.kind) &&
          q.options.every(option => MTG.CREATURE_SUBTYPES.has(option.key));
        if (q.searchableChoices || creatureTypes && q.options.length > 50) {
          const input = el('input', 'choice-search-input');
          input.type = 'search'; input.autocomplete = 'off';
          input.placeholder = creatureTypes ? 'Search creature types' : 'Search card names';
          input.setAttribute('aria-label', creatureTypes ? 'Creature type' : 'Card name');
          input.value = pd.choiceSearch || '';
          const list = el('div', 'searchchoices');
          const status = el('p', 'choice-search-status');
          status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
          const matching = () => {
            const value = input.value.trim().toLowerCase();
            return q.options.filter(option => String(option.label ?? option.key).toLowerCase().includes(value));
          };
          const choose = option => {
            if (this.pending === pd) this.resolvePendingEntry(pd, option.key);
          };
          const renderChoices = () => {
            list.replaceChildren();
            const matches = matching(), visible = matches.slice(0, 50);
            const noun = creatureTypes ? (matches.length === 1 ? 'creature type' : 'creature types')
              : (matches.length === 1 ? 'card name' : 'card names');
            status.textContent = matches.length
              ? `${matches.length} matching ${noun}.${matches.length > visible.length ? ' Showing the first 50; search to narrow the list.' : ''}`
              : `No ${creatureTypes ? 'creature types' : 'card names'} match your search.`;
            for (const option of visible) {
              const optionButton = btn(esc(option.label), () => choose(option), 'wide');
              optionButton.dataset.choiceKey = String(option.key);
              list.appendChild(optionButton);
            }
          };
          input.addEventListener('input', () => { pd.choiceSearch = input.value; renderChoices(); });
          input.addEventListener('keydown', event => {
            const matches = matching();
            if (event.key === 'Enter' && matches.length === 1) { event.preventDefault(); choose(matches[0]); }
          });
          m.appendChild(input); m.appendChild(status); m.appendChild(list);
          renderChoices();
          return ov;
        }
        for (const o of q.options) {
          const visualOption = this.renderVisualChoiceOption(o, () => answer(o.key));
          if (visualOption) {
            m.classList.add('cardchoicemodal');
            m.appendChild(visualOption);
          } else {
            const mana = Object.entries(o.mana || {}).filter(([color, n]) => MANA_NAMES[color] && Number.isInteger(n) && n > 0);
            const label = mana.length
              ? mana.map(([color, n]) => `${manaGlyph(color)} ${n} ${MANA_NAMES[color]} mana`).join(' + ')
              : esc(o.label);
            const optionButton = btn(label, () => this.resolvePending(o.key), 'wide' + (mana.length ? ' manacolorchoice' : ''));
            if (mana.length) optionButton.setAttribute('aria-label', 'Add ' + mana.map(([color, n]) => `${n} ${MANA_NAMES[color]} mana`).join(' + '));
            optionButton.dataset.choiceKey = String(o.key);
            m.appendChild(optionButton);
          }
        }
        return ov;
      }
      if (q.type === 'chooseMulti') {
        m.appendChild(el('div', 'mtitle', esc(q.prompt || 'Choose')));
        const chosen = pd.sel;
        for (const o of q.options) {
          const n = chosen.filter(k => k === o.key).length;
          const b = btn(`${esc(o.label)}${n ? ' ✓' + (n > 1 ? n : '') : ''}`, () => {
            if (q.repeats || !chosen.includes(o.key)) chosen.push(o.key);
            else chosen.splice(chosen.indexOf(o.key), 1);
            if (chosen.length > q.max) chosen.shift();
            this.render();
          }, 'wide' + (n ? ' selected' : ''));
          if (!q.repeats) b.setAttribute('aria-pressed', String(n > 0));
          else b.setAttribute('aria-label', `${o.label}; chosen ${n} time${n === 1 ? '' : 's'}`);
          m.appendChild(b);
        }
        const selectedLabels = chosen.map(key => q.options.find(option => option.key === key)?.label || key);
        m.appendChild(el('div', 'selectionreview', `<b>${chosen.length} selected</b><span>${selectedLabels.length ? selectedLabels.map(esc).join(' · ') : 'No options selected.'}</span>`));
        const confirm = btn(`Confirm (${chosen.length}) ✓`, () => {
          if (chosen.length >= (q.min ?? 1) && chosen.length <= (q.max ?? Infinity)) this.resolvePending(chosen.slice());
        }, 'primary wide decision-footer');
        confirm.disabled = chosen.length < (q.min ?? 1) || chosen.length > q.max;
        m.appendChild(confirm);
        return ov;
      }
      if (q.type === 'chooseX') {
        const legalValues = Array.isArray(q.values) && q.values.length
          ? [...new Set(q.values.map(Number).filter(Number.isFinite))].sort((a, b) => a - b)
          : null;
        const suggested = Number.isFinite(q.suggested) ? q.suggested : q.min;
        if (pd.xVal === undefined) {
          pd.xVal = legalValues
            ? (legalValues.includes(suggested) ? suggested : legalValues[0])
            : Math.max(q.min, Math.min(q.max, suggested));
        }
        if (q.allocation && q.allocation.kind === 'damage') {
          const allocation = q.allocation;
          const targets = allocation.targets || [];
          const assigned = allocation.assigned || [];
          const current = targets[allocation.index];
          const assignedBefore = assigned.reduce((sum, entry) => sum + (Number(entry.n) || 0), 0);
          const previewAssigned = assignedBefore + pd.xVal;
          m.classList.add('wide', 'damageallocationmodal');
          m.dataset.testid = 'damage-allocation';
          const source = allocation.source || q.src || q.card;
          m.appendChild(el('div', 'damageallocationkicker', '🔥 DIVIDED DAMAGE · LOCK TARGETS'));
          const hero = el('div', 'damageallocationhero');
          hero.innerHTML = source && source.name
            ? `${cardArtHTML(source)}` +
              `<div><small>EFFECT SOURCE</small><b>${esc(source.name)}</b><span>${targets.length} target${targets.length === 1 ? '' : 's'} selected</span></div>`
            : '<div><small>EFFECT SOURCE</small><b>Damage effect</b></div>';
          hero.appendChild(el('div', 'damageallocationtotal',
            `<strong>${allocation.total}</strong><span>damage total</span>`));
          m.appendChild(hero);
          m.appendChild(el('div', 'damageallocationprogress',
            `<span style="width:${allocation.total ? Math.min(100, previewAssigned / allocation.total * 100) : 0}%"></span>`));
          const quick = this.renderDamageQuickSplits?.(pd);
          if (quick) m.appendChild(quick);
          const list = el('div', 'damageallocationlist');
          targets.forEach((target, index) => {
            const prior = assigned[index];
            const isCurrent = index === allocation.index;
            const row = el('div', 'damageallocationrow' + (isCurrent ? ' current' : prior ? ' locked' : ' pending'));
            const targetVisual = target instanceof MTG.Player
              ? `<div class="damageplayericon">${esc((MTG.DECK_META[target.deckName] || {}).icon || '♟')}</div>`
              : `${cardArtHTML(target)}`;
            const targetMeta = target instanceof MTG.Player
              ? `${target.life} life · player`
              : target.is && target.is('Creature') ? `${target.power}/${target.toughness} · ${esc(target.ctrl && target.ctrl.name || '')}` : esc(target.ctrl && target.ctrl.name || 'permanent');
            const shown = prior ? prior.n : isCurrent ? pd.xVal : null;
            row.innerHTML = `<span class="damagetargetnumber">${index + 1}</span>${targetVisual}` +
              `<div class="damagetargetinfo"><b>${esc(target.name)}</b><small>${targetMeta}</small></div>` +
              `<div class="damageamount${shown === null ? ' waiting' : ''}"><strong>${shown === null ? '—' : shown}</strong><span>${shown === 1 ? 'damage' : 'damage'}</span></div>`;
            if (isCurrent) {
              const controls = el('div', 'damagecontrols');
              const minus = btn('−', () => { pd.xVal = Math.max(q.min, pd.xVal - 1); this.render(); });
              const plus = btn('+', () => { pd.xVal = Math.min(q.max, pd.xVal + 1); this.render(); });
              minus.disabled = pd.xVal <= q.min;
              plus.disabled = pd.xVal >= q.max;
              minus.setAttribute('aria-label', `Decrease damage to ${target.name}`);
              plus.setAttribute('aria-label', `Increase damage to ${target.name}`);
              controls.appendChild(minus); controls.appendChild(plus);
              row.appendChild(controls);
            }
            list.appendChild(row);
          });
          m.appendChild(list);
          const remainingAfter = allocation.left - pd.xVal;
          m.appendChild(el('div', 'damageallocationsummary',
            `<span><b>${previewAssigned}/${allocation.total}</b> assigned in this preview</span>` +
            `<span><b>${remainingAfter}</b> left for ${Math.max(0, targets.length - allocation.index - 1)} target${targets.length - allocation.index - 1 === 1 ? '' : 's'}</span>`));
          m.appendChild(el('div', 'damageallocationnote',
            allocation.index === targets.length - 1
              ? 'This is the complete damage split. Confirm to lock it on the stack.'
              : 'Every selected target must receive at least 1 damage. The remaining amount stays reserved for later targets.'));
          const label = allocation.index === targets.length - 1
            ? `Lock complete split · ${allocation.total} damage ✓`
            : `Assign ${pd.xVal} to target ${allocation.index + 1} ▶`;
          m.appendChild(btn(label, () => this.resolvePending(pd.xVal), 'primary wide damageconfirm'));
          return ov;
        }
        m.appendChild(el('div', 'mtitle', esc(q.prompt || 'Choose X') +
          (legalValues ? ` (legal: ${legalValues.join(', ')})` : ` (${q.min}-${q.max})`)));
        const xrow = el('div', 'xrow');
        const stepX = delta => {
          if (legalValues) {
            const index = Math.max(0, legalValues.indexOf(pd.xVal));
            pd.xVal = legalValues[Math.max(0, Math.min(legalValues.length - 1, index + delta))];
          } else pd.xVal = Math.max(q.min, Math.min(q.max, pd.xVal + delta));
          delete pd.xDraft;
          this.render();
        };
        const minus = btn('−', () => stepX(-1));
        const plus = btn('+', () => stepX(1));
        minus.disabled = legalValues ? pd.xVal === legalValues[0] : pd.xVal <= q.min;
        plus.disabled = legalValues ? pd.xVal === legalValues[legalValues.length - 1] : pd.xVal >= q.max;
        minus.setAttribute('aria-label', 'Decrease X'); plus.setAttribute('aria-label', 'Increase X');
        const input = el('input', 'xval xinput');
        input.type = 'number'; input.inputMode = 'numeric'; input.step = '1';
        input.min = String(legalValues ? legalValues[0] : q.min);
        input.max = String(legalValues ? legalValues.at(-1) : q.max);
        input.value = pd.xDraft ?? String(pd.xVal);
        input.setAttribute('aria-label', 'Value of X');
        input.setAttribute('aria-describedby', 'x-value-validation');
        xrow.appendChild(minus);
        xrow.appendChild(input);
        xrow.appendChild(plus);
        m.appendChild(xrow);
        const validation = el('p', 'xvalidation');
        validation.id = 'x-value-validation'; validation.setAttribute('role', 'status');
        m.appendChild(validation);
        let costLine, costHint;
        if (q.cost?.x) {
          const summary = el('div', 'xcostsummary');
          summary.setAttribute('aria-live', 'polite');
          costLine = el('div', 'manapickcost'); summary.appendChild(costLine);
          if (q.cost.x > 1) { costHint = el('div', 'manapickhint'); summary.appendChild(costHint); }
          if (q.reason) summary.appendChild(el('div', 'manapickhint', esc(q.reason)));
          m.appendChild(summary);
        }
        const confirm = btn(`Confirm X=${pd.xVal} ✓`, () => {
          if (validateX()) this.resolvePending(pd.xVal);
        }, 'primary wide decision-footer');
        const validateX = () => {
          if (this.pending !== pd) return false;
          const draft = String(input.value).trim(), value = Number(draft);
          const valid = draft !== '' && Number.isSafeInteger(value) &&
            (legalValues ? legalValues.includes(value) : value >= q.min && value <= q.max);
          confirm.disabled = !valid; input.setAttribute('aria-invalid', String(!valid));
          validation.textContent = valid ? 'Type a value, or use − and +.' : legalValues
            ? `Choose one of these values: ${legalValues.join(', ')}.` : `Enter a whole number from ${q.min} to ${q.max}.`;
          if (valid) {
            pd.xVal = value;
            confirm.textContent = `Confirm X=${value} ✓`;
            minus.disabled = value === Number(input.min); plus.disabled = value === Number(input.max);
            if (costLine) costLine.innerHTML = `Mana cost for X=${value}: ${costHTML(U.costStr(costAtX(q.cost, value)))}`;
            if (costHint) costHint.textContent = `All ${q.cost.x} X symbols use the same value. ${q.cost.x} × ${value} = ${q.cost.x * value} mana before cost adjustments. The generic cost can be paid with any combination of mana colors.`;
          }
          return valid;
        };
        input.oninput = () => { if (this.pending !== pd) return; pd.xDraft = input.value; validateX(); };
        input.onkeydown = event => {
          if (event.key === 'Enter') { event.preventDefault(); if (validateX()) confirm.click(); }
        };
        m.appendChild(confirm); validateX();
        return ov;
      }
      if (q.type === 'scry') {
        m.classList.add('scrydecision');
        const surveil = !!q.surveil;
        const otherZone = surveil ? 'GRAVEYARD' : 'BOTTOM';
        pd.scryState = pd.scryState || q.cards.map(() => 'top');
        pd.scryOrder = pd.scryOrder || q.cards.slice();
        m.appendChild(el('div', 'mtitle', esc(q.prompt || `${surveil ? 'Surveil' : 'Scry'} · ${q.cards.length} card${q.cards.length === 1 ? '' : 's'}`)));
        m.appendChild(el('div', 'orderhint', surveil
          ? 'Choose top or graveyard. Use arrows to order the cards kept on top; the first is drawn first.'
          : 'Choose top or bottom, then use arrows to set the order. Top: first drawn first. Bottom: first deepest.'));
        const grid = el('div', 'cardgrid');
        pd.scryOrder.forEach((c, orderIndex) => {
          const i = q.cards.indexOf(c);
          const cc = this.bigCardEl(c);
          cc.classList.add(pd.scryState[i] === 'top' ? 'scrytop' : 'scrybottom');
          const destination = pd.scryState[i] === 'top' ? 'TOP' : otherZone;
          const toggle = () => {
            if (this.pending !== pd) return;
            pd.scryState[i] = pd.scryState[i] === 'top' ? 'bottom' : 'top'; this.render();
          };
          const destinationButton = btn(destination, event => { event.stopPropagation(); toggle(); }, 'scry-destination');
          destinationButton.setAttribute('aria-pressed', String(pd.scryState[i] === 'top'));
          destinationButton.setAttribute('aria-label', `${c.name}: ${destination.toLowerCase()}. Move to ${pd.scryState[i] === 'top' ? otherZone.toLowerCase() : 'top'}`);
          cc.appendChild(destinationButton);
          cc.onclick = toggle;
          const controls = el('div', 'triggerordercontrols');
          const left = btn('←', event => {
            event.stopPropagation();
            if (orderIndex > 0) [pd.scryOrder[orderIndex - 1], pd.scryOrder[orderIndex]] = [pd.scryOrder[orderIndex], pd.scryOrder[orderIndex - 1]];
            this.render();
          });
          const right = btn('→', event => {
            event.stopPropagation();
            if (orderIndex < pd.scryOrder.length - 1) [pd.scryOrder[orderIndex + 1], pd.scryOrder[orderIndex]] = [pd.scryOrder[orderIndex], pd.scryOrder[orderIndex + 1]];
            this.render();
          });
          left.disabled = orderIndex === 0; right.disabled = orderIndex === pd.scryOrder.length - 1;
          left.setAttribute('aria-label', `Move ${c.name} earlier`);
          right.setAttribute('aria-label', `Move ${c.name} later`);
          controls.appendChild(left); controls.appendChild(right); cc.appendChild(controls);
          grid.appendChild(cc);
        });
        m.appendChild(grid);
        m.appendChild(btn('Confirm ✓', () => {
          const top = [], bottom = [];
          pd.scryOrder.forEach(c => {
            const i = q.cards.indexOf(c);
            (pd.scryState[i] === 'top' ? top : bottom).push(c);
          });
          this.resolvePending({ top, bottom });
        }, 'primary wide decision-footer'));
        return ov;
      }
      return null;
    }

    decisionCards(q) {
      const cards = [];
      const seen = new Set();
      const add = value => {
        if (Array.isArray(value)) { value.forEach(add); return; }
        if (!(value instanceof MTG.CardInst) || seen.has(value)) return;
        seen.add(value);
        cards.push(value);
      };
      if (q.aiHint?.kind === 'clashPlace') add(q.revealedCards);
      add(q.card); add(q.source); add(q.src); add(q.target);
      const hint = q.aiHint || {};
      add(hint.card); add(hint.source); add(hint.src); add(hint.target); add(hint.top); add(hint.cards);
      if (q.data) { add(q.data.card); add(q.data.source); add(q.data.src); add(q.data.target); }
      return cards;
    }

    renderDecisionCards(q) {
      const cards = this.decisionCards(q);
      if (!cards.length) return null;
      const wrap = el('div', 'decisioncards' + (q.aiHint?.kind === 'clashPlace' ? ' clashdecisioncards' : ''));
      wrap.dataset.testid = 'decision-card-visuals';
      wrap.appendChild(el('div', 'decisioncardslabel', cards.length === 1 ? 'CARD IN THIS CHOICE' : 'CARDS IN THIS CHOICE'));
      const grid = el('div', 'cardgrid decisioncardgrid');
      for (const card of cards) {
        if (q.aiHint?.kind !== 'clashPlace') { grid.appendChild(this.bigCardEl(card)); continue; }
        const tile = el('div', 'clashchoicecard');
        tile.appendChild(this.bigCardEl(card));
        tile.appendChild(el('div', 'clashcardvalue', esc(card.owner.name) + ' · Mana value ' + card.mv));
        grid.appendChild(tile);
      }
      wrap.appendChild(grid);
      if (q.aiHint?.kind === 'clashPlace') wrap.appendChild(el('div', 'clashresult', esc(q.clashSummary || '')));
      return wrap;
    }

    optionCards(option) {
      const cards = [];
      const seen = new Set();
      const add = value => {
        if (Array.isArray(value)) { value.forEach(add); return; }
        if (!(value instanceof MTG.CardInst) || seen.has(value)) return;
        seen.add(value);
        cards.push(value);
      };
      add(option.card); add(option.cards); add(option.source); add(option.target);
      return cards;
    }

    renderVisualChoiceOption(option, choose) {
      const cards = this.optionCards(option);
      const hiddenCount = Math.max(0, Number(option.hiddenCount) || 0);
      if (!cards.length && !hiddenCount) return null;
      const button = el('button', 'pbtn wide choicevisualoption');
      button.type = 'button';
      button.dataset.choiceKey = String(option.key);
      const art = el('span', 'choiceoptionart');
      for (const card of cards) {
        const shown = this.visibleFaceDownDef(card);
        const hidden = card.faceDown && !shown;
        const name = hidden ? 'Face-down card' : (shown ? shown.name : card.name);
        const thumb = el('span', 'choiceoptionthumb');
        thumb.dataset.cardName = name;
        thumb.insertAdjacentHTML('beforeend', cardArtHTML(card.faceDown && shown ? shown : card, '', hidden));
        art.appendChild(thumb);
      }
      for (let index = 0; index < hiddenCount; index++) {
        const back = el('span', 'choiceoptionthumb hidden');
        back.setAttribute('aria-label', 'Face-down card');
        art.appendChild(back);
      }
      button.appendChild(art);
      button.appendChild(el('span', 'choiceoptionlabel', esc(option.label)));
      button.onclick = choose;
      return button;
    }

    cardGrid(g, cards, selOpts) {
      const pd = this.pending;
      const grid = el('div', 'cardgrid');
      for (const c of cards) {
        const cc = this.bigCardEl(c);
        if (selOpts) {
          if (pd.sel.includes(c)) cc.classList.add('selected');
          cc.setAttribute('aria-pressed', String(pd.sel.includes(c)));
          cc.onclick = () => {
            if (this.pending !== pd) return;
            if (pd.sel.includes(c)) pd.sel.splice(pd.sel.indexOf(c), 1);
            else {
              pd.sel.push(c);
              if (pd.sel.length > selOpts.max) pd.sel.shift();
            }
            this.render();
          };
          this.makeKeyboardButton(cc, `Select ${cc.dataset.cardName}`);
          const mark = el('span', 'cardselectionmark', '✓');
          mark.setAttribute('aria-hidden', 'true'); cc.appendChild(mark);
        }
        grid.appendChild(cc);
      }
      return grid;
    }

    bigCardEl(c) {
      const cc = el('div', 'bigcard');
      const shown = c instanceof MTG.CardInst ? this.visibleFaceDownDef(c) : null;
      const hidden = c instanceof MTG.CardInst && c.faceDown && !shown;
      const name = hidden ? 'Face-down card' : (shown ? shown.name : (c.name || (c.card && c.card.name) || '?'));
      const faceDownNote = c instanceof MTG.CardInst && c.faceDown && shown ? ' · FACE-DOWN (vidljivo tebi)' : '';
      cc.dataset.cardName = name;
      if (c.iid !== undefined || c.card?.iid !== undefined) cc.dataset.iid = String(c.iid ?? c.card.iid);
      cc.innerHTML = `
        ${cardArtHTML(c.faceDown && shown ? shown : c.card || c, '', hidden)}
        <div class="bcname">${esc(name + faceDownNote)}</div>`;
      return cc;
    }

    // ---------- targeting ----------
    targetSelectionAllows(card) {
      const pd = this.pending;
      if (pd?.q.type !== 'chooseTargets') return false;
      if (pd.q.spec?.distinctCtrl && card?.ctrl && pd.sel.some(selected => selected !== card && selected.ctrl === card.ctrl)) return false;
      if (pd.q.spec?.sameGraveyard && pd.sel.some(selected => selected.owner !== card.owner)) return false;
      if(pd.q.spec?.oracleGroupFilterV22&&!pd.q.spec.oracleGroupFilterV22(this.game,[...pd.sel.filter(selected=>selected!==card),card],this.me,pd.q.src))return false;
      return true;
    }
    targetZoneCandidates(player, zone) {
      const q = this.pending?.q;
      if (q?.type !== 'chooseTargets' || !['graveyard', 'exile', 'command'].includes(zone)) return [];
      return (q.candidates || []).filter(card => (player[zone] || []).includes(card) && this.targetSelectionAllows(card));
    }
    targetChoiceZones() {
      return (this.game?.players || []).flatMap(player => ['graveyard', 'exile', 'command'].flatMap(zone => {
        const cards = this.targetZoneCandidates(player, zone);
        return cards.length ? [{ player, zone, cards }] : [];
      }));
    }
    markTargetZone(control, player, zone) {
      const cards = this.targetZoneCandidates(player, zone);
      if (!cards.length) return;
      control.classList.add('targetzone');
      control.dataset.targetZone = zone;
      control.dataset.targetPlayer = String(player.idx);
      const label = `${player === this.me ? 'Your' : player.name + "'s"} ${zone}: ${cards.length} legal target${cards.length === 1 ? '' : 's'}. Open to choose.`;
      control.title = label;
      control.setAttribute('aria-label', label);
      control.appendChild(el('span', 'targetzonebadge', 'CHOOSE'));
    }
    isCandidate(x) {
      if (this.manualPick) {
        if (x instanceof MTG.Player) return this.manualPick.players !== false;
        return x instanceof MTG.CardInst && x.zone === 'battlefield';
      }
      const pd = this.pending;
      if (!pd || pd.q.type !== 'chooseTargets') return false;
      if (!this.targetSelectionAllows(x)) return false;
      return pd.sel.length < this.targetLimit(pd) && pd.q.candidates.includes(x) && !pd.sel.includes(x);
    }
    // trigger-split.js raises this while one choice covers several triggers.
    targetLimit(pd) { return pd.q.max; }
    selectedTargetIndex(x) {
      const pd = this.pending;
      if (!pd || pd.q.type !== 'chooseTargets') return -1;
      return pd.sel.indexOf(x);
    }
    markSelectedTarget(node, target) {
      const index = this.selectedTargetIndex(target);
      if (index < 0) return false;
      const proliferate = !!(this.pending && this.pending.q && this.pending.q.spec && this.pending.q.spec.what === 'proliferate');
      node.classList.add('target-selected');
      if (proliferate) node.classList.add('nontarget-selected');
      node.dataset.targetNumber = String(index + 1);
      node.setAttribute('aria-label', `${proliferate ? 'Proliferate choice' : 'Target'} ${index + 1}: ${target.name || 'selected object'}`);
      node.appendChild(el('div', 'targetorderbadge', `<span>${proliferate ? U.icon('proliferate') : '🎯'}</span><b>${index + 1}</b>`));
      node.onclick = () => this.removeTargetCandidate(target);
      return true;
    }
    removeTargetCandidate(target) {
      const pd = this.pending;
      if (!pd || pd.q.type !== 'chooseTargets') return;
      const index = pd.sel.indexOf(target);
      if (index >= 0) pd.sel.splice(index, 1);
      this.render();
    }
    pickCandidate(x) {
      if (this.manualPick) {
        const mp = this.manualPick;
        this.manualPick = null;
        Promise.resolve(mp.cb(x)).then(() => this.queueRender());
        this.render();
        return;
      }
      const pd = this.pending;
      if (!pd) return;
      if (pd.sel.includes(x)) { this.removeTargetCandidate(x); return; }
      if (pd.sel.length >= this.targetLimit(pd)) return;
      if (pd.q.type === 'chooseTargets' && !this.isCandidate(x)) return;
      pd.sel.push(x);
      this.render();
    }

    startManualPick(label, cb, opts = {}) {
      this.showJudge = false;
      this.manualPick = { label, cb, players: opts.players };
      this.render();
      this.toast('🎯 ' + label + ': choose a target');
    }

    // ---------- DECLARE BLOCKERS — veliki pregledni prozor ----------
    // Svaki napadač je "lane" sa slikom, P/T, keywordima i predviđenim ishodom
    // bloka. Ispod su svi tvoji slobodni blokeri. Klik na lane → klik na
    // blokera. "Show battlefield" privremeno skloni prozor i vrati stari tok.
    blockOutcome(g, attacker, blockers, assignments = blockers.map(blocker => ({blocker, attacker})), forecast) {
      const q = this.pending?.q || {attackers:[...new Set([attacker, ...assignments.map(row => row.attacker)])]};
      const plan = forecast === undefined ? MTG.previewDefense(g, q, assignments, this.me) : forecast;
      const result = MTG.defenseLane(plan, attacker, blockers);
      if (result) return result;
      // A Live table may still be checking this selection or use an older host.
      const outcome = g.session?.preview(assignments).outcomes?.[`c:${attacker.iid}`];
      if (outcome) return { ...outcome, dying: outcome.dying.map(id => g.ref(id)).filter(Boolean) };
      return {attackerDies:false, dying:[], trampleThrough:0, unavailable:true};
    }

    renderBlockersModal(g) {
      const pd = this.pending;
      if (!pd || pd.q.type !== 'blockers' || pd.boardPeek) return null;
      const q = pd.q;
      if (!pd.mode && q.attackers.length) pd.mode = q.attackers[0];
      const KW = ['flying', 'trample', 'menace', 'first strike', 'double strike', 'deathtouch', 'lifelink'];
      const assignments = this.blockAssignments(pd);
      const assignedTo = attacker => assignments.filter(pair => pair.attacker === attacker).map(pair => pair.blocker);
      const ov = el('div', 'overlay dark blockov');
      const m = el('div', 'modal blockmodal');
      ov.appendChild(m);
      m.dataset.testid = 'blockers-modal';

      const attackerName = q.attackers[0] && q.attackers[0].ctrl ? q.attackers[0].ctrl.name : 'Opponent';
      m.appendChild(el('div', 'combatkicker', 'COMBAT · DECLARE BLOCKERS'));
      const forecast = MTG.previewDefense(g, q, assignments, this.me);
      const me = this.me;
      const defender = q.player || me;
      const valid = g.blockDeclarationLegal(q.attackers, assignments);
      const message = !valid ? 'Check your block assignments.' : !forecast ? 'No damage estimate available.'
        : `Damage preview to ${defender === me ? 'you' : esc(defender.name)}: <strong>${forecast.damage}</strong> · ${forecast.life} life after damage` +
          (forecast.poison ? ` · ${forecast.poison} poison` : '') + (forecast.commander ? ` · ${forecast.commander} CMD` : '');
      m.appendChild(el('div', 'blockhead',
        `<div><b>${esc(attackerName)}</b> attacks with ${q.attackers.length} creature${q.attackers.length === 1 ? '' : 's'}.</div>` +
        `<div class="blockdmg ${!valid || !forecast ? '' : forecast.lethal ? 'lethal' : forecast.damage ? 'warn' : 'safe'}">${message}</div>`));

      const lanes = el('div', 'blocklanes');
      for (const a of q.attackers) {
        const mine = assignedTo(a);
        const outcome = this.blockOutcome(g, a, mine, assignments, forecast);
        const lane = el('div', 'blocklane' + (pd.mode === a ? ' sel' : ''));
        const kws = KW.filter(k => a.kw(k)).concat(a.cur.unblockable ? ["Can't be blocked"] : []).join(' · ');
        const hitTarget = a.attacking === me ? 'YOU' : (a.attacking && a.attacking.name ? a.attacking.name : 'you');
        let outcomeText;
        if (!valid || outcome.unavailable) {
          outcomeText = '<span class="bo">No estimate</span>';
        } else if (!mine.length) {
          const dmg = outcome.through ?? Math.max(0, g.dmgAmount(a, 'normal')) * (a.kw('double strike') ? 2 : 1);
          outcomeText = `<span class="bo warn">UNBLOCKED → ${esc(hitTarget)} · ${dmg} damage</span>`;
        } else {
          const parts = [];
          parts.push(outcome.attackerDies ? '<span class="bo good">attacker dies</span>' : '<span class="bo">attacker survives</span>');
          if (outcome.dying.length) parts.push(`<span class="bo bad">${esc(outcome.dying.map(b => b.name).join(', '))} ${outcome.dying.length === 1 ? 'dies' : 'die'}</span>`);
          if (outcome.trampleThrough > 0) parts.push(`<span class="bo warn">trample: ${outcome.trampleThrough} through</span>`);
          outcomeText = parts.join(' ');
        }
        lane.innerHTML = `
          ${cardArtHTML(a)}
          <div class="blocklaneinfo">
            <b>${esc(a.name)}</b>
            <span>${a.power}/${a.toughness}${kws ? ' · ' + esc(kws) : ''}</span>
            <div class="blockassigned">${mine.length
              ? mine.map(b => `<span class="blockchip" data-biid="${b.iid}">🛡 ${esc(b.name)} <i>×</i></span>`).join('')
              : a.cur.unblockable ? '<span class="blocknone">This creature can’t be blocked.</span>'
              : '<span class="blocknone">no blockers — choose this row, then a blocker below</span>'}</div>
            <div class="blockoutcome">${outcomeText}</div>
          </div>`;
        lane.onclick = ev => {
          const chip = ev.target.closest('.blockchip');
          if (chip) {
            const b = mine.find(x => String(x.iid) === chip.dataset.biid);
            if (b) { this.assignBlocker(b, a); return; }
          }
          pd.mode = a; this.render();
        };
        lanes.appendChild(lane);
      }
      m.appendChild(lanes);

      m.appendChild(el('div', 'mtitle small blockyourstitle',
        pd.mode?.cur.unblockable ? `<b>${esc(pd.mode.name)}</b> can’t be blocked.`
          : pd.mode ? `Your untapped creatures — choose one to block <b>${esc(pd.mode.name)}</b>:` : 'Your untapped creatures:'));
      const row = el('div', 'blockcandidates');
      for (const b of q.potential) {
        const assigned = this.blockTargets(b, pd);
        const canNow = pd.mode ? g.canBlock(b, pd.mode) : true;
        const bkws = KW.concat(['reach', 'defender']).filter(k => b.kw(k)).join(' · ');
        const cell = el('button', 'blockcand' + (assigned.length ? ' assigned' : '') + (!canNow && !assigned.length ? ' cant' : ''));
        cell.innerHTML = `
          ${cardArtHTML(b)}
          <span><b>${esc(b.name)}</b><small>${b.power}/${b.toughness}${bkws ? ' · ' + esc(bkws) : ''}</small>
          ${assigned.length ? `<i class="assignedto">🛡 blocks ${esc(assigned.map(card => card.name).join(', '))}</i>` : ''}</span>`;
        cell.onclick = () => {
          if (!pd.mode) { this.toast('First choose the attacker row you want to block.'); return; }
          this.assignBlocker(b, pd.mode);
        };
        row.appendChild(cell);
      }
      if (!q.potential.length) row.appendChild(el('div', 'emptyrow', 'You have no creatures able to block.'));
      m.appendChild(row);

      const invalidBounds = q.attackers.filter(attacker => {const n = assignedTo(attacker).length, bounds = g.blockerBounds(attacker); return n > 0 && (n < bounds.min || n > bounds.max);});
      for (const attacker of invalidBounds) {
        const bounds = g.blockerBounds(attacker);
        m.appendChild(el('div', 'blockmenacewarn', `${esc(attacker.name)} needs ${bounds.min > 1 ? 'at least ' + bounds.min : 'at most ' + bounds.max} blockers for a legal block.`));
      }
      const declaredBlockers = [...new Set(assignments.map(pair => pair.blocker))];
      const missingCompanion = declaredBlockers.filter(blocker => !(blocker.cur.blockGroupRestrictions || []).every(test => test(declaredBlockers)));
      if (missingCompanion.length) m.appendChild(el('div', 'blockmenacewarn', `${esc(missingCompanion.map(card => card.name).join(', '))} needs another qualifying creature to block this combat.`));

      if (pd.blockPending?.length) m.appendChild(el('div', 'blockmenacewarn', 'Finish or clear your pending blocker selection on the battlefield.'));
      const foot = el('div', 'btnrow blockfoot');
      const blocks = this.blockAssignments(pd);
      const peek = el('button', 'pbtn', '🗺 Show Battlefield');
      peek.dataset.testid = 'show-combat-battlefield';
      peek.onclick = () => { pd.boardPeek = true; this.render(); };
      foot.appendChild(peek);
      const confirm = el('button', 'pbtn primary', blocks.length ? `Confirm blocks (${blocks.length}) ✓` : 'No blocks ▶');
      confirm.disabled = !!pd.blockPending?.length || !valid;
      confirm.onclick = () => this.resolvePending(blocks);
      foot.appendChild(confirm);
      m.appendChild(foot);
      return ov;
    }

    renderDiplomacyReviewModal(g, q, pd) {
      // The blocking review already contains the full public announcement.
      // Remove the transient banner so it cannot cover the route or terms.
      document.querySelector('.diplomacyannouncement')?.remove();
      const proposal = q.proposal || null;
      const from = proposal && g.players.find(player => player.idx === proposal.fromId);
      const to = proposal && g.players.find(player => player.idx === proposal.toId);
      const participantIds = proposal && (proposal.participantIds || [proposal.fromId, proposal.toId]) || [];
      const participants = participantIds.map(id => g.players.find(player => player.idx === id)).filter(Boolean);
      const clauses = proposal
        ? (proposal.clauses || [proposal.request, proposal.offer]).filter(Boolean)
        : [];
      const labels = clauses.map(clause => MTG.diplomacyClauseLabel
        ? MTG.diplomacyClauseLabel(g, clause)
        : '').filter(Boolean);
      const incoming = !!(proposal && proposal.status === 'pending-human' && proposal.toId === this.me?.idx);
      const humanInitiated = q.source === 'human-offer';
      const botToBot = !!(from && to && from.isAI && to.isAI);
      const status = incoming ? 'awaiting your decision' : q.status || proposal && proposal.status || 'review';
      const ov = el('div', 'overlay dark diplomacyov diplomacyreviewov');
      const statusClass = String(status).toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
      const modal = el('div', `modal diplomacymodal politics diplomacyreviewmodal status-${statusClass}`);
      modal.dataset.testid = 'diplomacy-hard-pause';
      this.diplomacyMotionOnce(modal, `review:${proposal?.id || q.contract?.id || q.source}:${status}`);
      ov.appendChild(modal);

      const emblem = el('div', 'dipaccordvisual', `<span class="dipaccordline"></span><span class="dipaccordseal">${status === 'accepted' ? '✓' : proposal?.isCounteroffer || status === 'countered' ? '↩' : '◇'}</span><span class="dipaccordline"></span>`);
      emblem.setAttribute('aria-hidden', 'true');
      modal.appendChild(emblem);

      // The title says what happened; the label says why the game waits.
      const kicker = incoming ? 'Offer for you · game paused'
        : humanInitiated ? 'Your offer · game paused'
          : botToBot ? 'Between bots · game paused'
            : 'Table politics · game paused';
      modal.appendChild(el('div', 'combatkicker', kicker));
      const answer = status === 'accepted' ? 'accepted your offer' : status === 'rejected' ? 'declined your offer'
        : status === 'countered' ? 'answered with a counteroffer' : '';
      modal.appendChild(el('div', 'mtitle', incoming
        ? `${esc(from ? from.name : 'A bot')} is offering you a deal`
        : botToBot
          ? `${esc(from.name)} negotiated with ${esc(to.name)}`
          : humanInitiated
            ? to && answer ? `${esc(to.name)} ${answer}` : `Your proposal to ${esc(to ? to.name : 'the table')}`
            : 'A public table deal is ready for review'));

      if (participants.length) {
        const route = el('div', 'diplomacyreviewroute');
        participants.forEach((player, index) => {
          if (index) route.appendChild(el('i', '', '↔'));
          const chip = el('span', player === this.me ? 'human' : 'bot');
          chip.appendChild(this.politicsFace(player));
          chip.appendChild(el('b', '', player === this.me ? 'You' : esc(player.name)));
          route.appendChild(chip);
        });
        modal.appendChild(route);
      }

      // Each term is headed by the player who makes the promise.
      const terms = el('div', 'dipreview dippreview diplomacyreviewterms');
      terms.appendChild(el('b', '', proposal && proposal.kind === 'group-removal' ? 'Public table terms' : 'Public terms'));
      if (labels.length) labels.forEach((label, index) => {
        const actor = g.players.find(player => player.idx === clauses[index]?.actorId);
        terms.appendChild(el('p', '', `<span>${actor ? actor === this.me ? 'You' : esc(actor.name) : `Term ${index + 1}`}</span>${esc(label)}`));
      });
      else terms.appendChild(el('p', '', '<span>Status</span>The proposal could not be formed under the current table rules.'));
      modal.appendChild(terms);

      const incomingBalance = incoming && proposal.publicBalance && proposal.publicBalance.to;
      if (incomingBalance) {
        modal.appendChild(el('div', 'dipvaluecheck diplomacyreviewvalue',
          `<b>RECIPROCITY CHECK</b><span>Expected value: receive ${incomingBalance.benefit.toFixed(1)} · commit ${incomingBalance.cost.toFixed(1)}</span><span>Commitment scope: receive ${incomingBalance.scopeBenefit.toFixed(1)} · commit ${incomingBalance.scopeCost.toFixed(1)}</span><small>Public board value and promise breadth must both favor you. A certain free block cannot make an attack mandatory.</small>`));
      }

      if (!incoming) {
        const outcome = el('div', `diplomacyreviewoutcome ${status === 'accepted' ? 'accepted' : status === 'rejected' ? 'rejected' : ''}`);
        outcome.innerHTML = `<span aria-hidden="true">${status === 'accepted' ? '✓' : status === 'rejected' ? '×' : '↩'}</span><div>` +
          `<small>Result</small><b>${esc(status === 'accepted' ? 'Agreement accepted and active' : status === 'rejected' ? 'No agreement was reached' : status)}</b>` +
          `${q.reason || proposal && proposal.reason ? `<p>${esc(q.reason || proposal.reason)}</p>` : ''}</div>`;
        modal.appendChild(outcome);
      } else if (proposal.reason) {
        modal.appendChild(el('div', 'dipwarning', esc(proposal.reason)));
      }

      const actions = el('div', 'btnrow polactions diplomacyreviewactions');
      actions.appendChild(el('small', 'polfootnote', incoming
        ? 'The game waits for your answer. There is no timer.'
        : 'The game waits until you press Proceed.'));
      if (incoming) {
        const accept = el('button', 'pbtn primary', proposal.isCounteroffer ? 'Accept counteroffer' : 'Accept offer');
        accept.dataset.testid = 'accept-diplomacy-offer';
        accept.onclick = () => {
          const result = g.respondToDiplomacyProposal(proposal.id, true, this.me);
          MTG.captureAccountSideAction?.({ type: 'diplomacyResponse', proposalId: proposal.id, accept: true });
          this.toast(result.status === 'accepted' ? '🤝 Agreement accepted and active.' : result.reason || 'The proposal expired.');
          this.resolvePendingEntry(pd, result);
        };
        const decline = el('button', 'pbtn', 'Decline');
        decline.dataset.testid = 'decline-diplomacy-offer';
        decline.onclick = () => {
          const result = g.respondToDiplomacyProposal(proposal.id, false, this.me);
          MTG.captureAccountSideAction?.({ type: 'diplomacyResponse', proposalId: proposal.id, accept: false });
          this.toast('Proposal declined.');
          this.resolvePendingEntry(pd, result);
        };
        actions.appendChild(decline); actions.appendChild(accept);
      } else {
        const proceed = el('button', 'pbtn primary', 'Proceed ▶');
        proceed.dataset.testid = 'proceed-diplomacy-review';
        proceed.onclick = () => this.resolvePendingEntry(pd, { status: 'proceeded' });
        actions.appendChild(proceed);
      }
      modal.appendChild(actions);
      return ov;
    }

    renderAttackersModal(g) {
      const pd = this.pending;
      if (!pd || pd.q.type !== 'attackers' || pd.boardPeek) return null;
      const q = pd.q;
      const eligible = (q.eligible || []).filter(card => card.zone === 'battlefield');
      const forced = new Set(q.forced || []);
      pd.sel = (pd.sel || []).filter(entry => eligible.includes(entry.card));

      const legalTargets = card => {
        const raw = g.legalDeclarationAttackTargets
          ? g.legalDeclarationAttackTargets(card)
          : (g.legalAttackTargets ? g.legalAttackTargets(card) : q.attackTargets || q.opponents || []);
        return g.diplomacyAttackTargetsFor
          ? g.diplomacyAttackTargetsFor(card, raw, forced.has(card))
          : raw;
      };
      const playerOrder = q.opponents || [];
      const offered = q.attackTargets || playerOrder.concat(g.bf().filter(card =>
        card.is('Planeswalker')&&card.ctrl!==this.me||card.is('Battle')&&card.protector!==this.me));
      const targets = [];
      for (const player of playerOrder) {
        if (offered.includes(player) && eligible.some(card => legalTargets(card).includes(player))) targets.push(player);
        for (const walker of offered.filter(target => !(target instanceof MTG.Player) && MTG.defendingPlayerV92(target) === player)) {
          if (eligible.some(card => legalTargets(card).includes(walker))) targets.push(walker);
        }
      }
      for (const target of offered) {
        if (!targets.includes(target) && eligible.some(card => legalTargets(card).includes(target))) targets.push(target);
      }
      pd.sel = pd.sel.filter(entry => legalTargets(entry.card).includes(entry.target));
      pd.attackPending = (pd.attackPending || []).filter(card => eligible.includes(card) &&
        !pd.sel.some(entry => entry.card === card));
      // A highlighted default player used to look like a selection: clicking
      // a creature, then a walker lane still sent that creature at player HP.
      // Require an explicit defender and support choosing either order.
      if (!targets.includes(pd.attackTarget)) pd.attackTarget = null;

      const assignmentFor = card => pd.sel.find(entry => entry.card === card);
      const assign = (card, target) => {
        if (!card || !target || !legalTargets(card).includes(target)) {
          this.toast(`${card ? card.name : 'This creature'} cannot attack that defender.`);
          return;
        }
        const current = assignmentFor(card);
        if (current) current.target = target;
        else pd.sel.push({ card, target });
        pd.attackPending = pd.attackPending.filter(candidate => candidate !== card);
        pd.attackTarget = target;
        this.render();
      };
      const unassign = card => {
        const current = assignmentFor(card);
        if (current) pd.sel.splice(pd.sel.indexOf(current), 1);
        this.render();
      };

      const ov = el('div', 'overlay dark attackallocov');
      const modal = el('div', 'modal attackallocmodal');
      ov.appendChild(modal);
      modal.appendChild(el('div', 'combatkicker', 'DECLARE ATTACKERS'));
      const totalPower = pd.sel.reduce((sum, entry) => sum + g.dmgAmount(entry.card, 'normal'), 0);
      const head = el('div', 'attackallochead');
      head.innerHTML = `<div><h2>Assign the whole attack</h2><p>Select creatures and a defender in either order — or drag creatures directly into a lane.</p></div>` +
        `<div class="attackallocscore"><strong>${pd.sel.length}</strong><span>attackers</span><b>${totalPower}</b><span>power</span></div>`;
      modal.appendChild(head);

      const lanes = el('div', 'attackalloclanes');
      for (const target of targets) {
        const owner = MTG.defendingPlayerV92(target);
        const isWalker = !(target instanceof MTG.Player);
        const isBattle = isWalker && target.is('Battle');
        const legalCards = eligible.filter(card => legalTargets(card).includes(target));
        const assigned = pd.sel.filter(entry => entry.target === target).map(entry => entry.card);
        const lane = el('button', 'attackalloclane' + (pd.attackTarget === target ? ' focused' : '') + (isWalker ? ' walker' : ' player'));
        lane.type = 'button';
        lane.dataset.target = isWalker ? `${isBattle ? 'battle' : 'planeswalker'}-${target.iid}` : `player-${target.idx}`;
        const possibleBlockers = g.creatures(owner).filter(card => !card.tapped && !card.cur.cantBlock);
        const stat = isWalker ? isBattle ? `${target.counters.defense || 0} defense` : `${target.counters.loyalty || 0} loyalty` : `${target.life} life`;
        lane.innerHTML = `<div class="attacklanehead"><span class="attacklaneicon">${isWalker ? '◆' : ((MTG.DECK_META[owner.deckName] || {}).icon || '🛡')}</span>` +
          `<span><small>${isWalker ? `${isBattle ? 'BATTLE' : 'PLANESWALKER'} · ${esc(owner.name)}` : 'PLAYER'}</small><b>${esc(target.name)}</b><i>${esc(stat)} · ${possibleBlockers.length} possible blocker${possibleBlockers.length === 1 ? '' : 's'}</i></span>` +
          `<em>${assigned.length}</em></div>`;
        const stack = el('div', 'attacklaneassigned');
        for (const card of assigned) {
          const chip = el('span', 'attackassignedchip', `${cardArtHTML(card)}<span><b>${esc(card.name)}</b><small>${card.power}/${card.toughness}</small></span><i>×</i>`);
          chip.title = `Remove ${card.name} from combat`;
          chip.onclick = event => { event.stopPropagation(); unassign(card); };
          stack.appendChild(chip);
        }
        if (!assigned.length) stack.appendChild(el('span', 'attackdropempty', legalCards.length ? 'Drop attackers here' : 'No creature can attack this defender'));
        lane.appendChild(stack);
        lane.onclick = () => {
          // A creature-first group is committed by this click. Keep the next
          // group unassigned until its defender is chosen as well. Choosing
          // the lane first still supports assigning many creatures to it.
          pd.attackTarget = pd.attackPending.length ? null : target;
          for (const card of pd.attackPending.slice()) if (legalTargets(card).includes(target)) {
            pd.sel.push({card, target});
            pd.attackPending = pd.attackPending.filter(candidate => candidate !== card);
          }
          this.render();
          document.querySelector(`#game .attackalloclane[data-target="${lane.dataset.target}"]`)
            ?.scrollIntoView({block: 'nearest'});
        };
        lane.ondragover = event => { event.preventDefault(); lane.classList.add('dragover'); };
        lane.ondragleave = () => lane.classList.remove('dragover');
        lane.ondrop = event => {
          event.preventDefault(); lane.classList.remove('dragover');
          const card = eligible.find(candidate => String(candidate.iid) === event.dataTransfer.getData('text/plain'));
          assign(card, target);
        };
        lanes.appendChild(lane);
      }
      if (!targets.length) lanes.appendChild(el('div', 'attackallocempty', 'No legal defender is available for these creatures.'));
      modal.appendChild(lanes);

      const poolHead = el('div', 'attackpoolhead', '<span>ELIGIBLE ATTACKERS</span><small>' +
        (pd.attackTarget ? 'A creature you choose attacks the highlighted defender. Choose it again to remove it.' : 'Select creatures, then choose their defender above.') + '</small>');
      modal.appendChild(poolHead);
      const pool = el('div', 'attackpool');
      for (const card of eligible) {
        const current = assignmentFor(card);
        const awaitingDefender = pd.attackPending.includes(card);
        const canFocus = pd.attackTarget && legalTargets(card).includes(pd.attackTarget);
        const keywords = ['haste', 'flying', 'trample', 'menace', 'first strike', 'double strike', 'deathtouch', 'lifelink']
          .filter(keyword => card.kw(keyword));
        const cell = el('button', 'attackpoolcard' + (current || awaitingDefender ? ' assigned' : '') + (forced.has(card) ? ' forced' : '') + (pd.attackTarget && !canFocus && !current ? ' cantfocus' : ''));
        cell.type = 'button';
        cell.draggable = true;
        cell.dataset.attacker = String(card.iid);
        cell.innerHTML = `${cardArtHTML(card)}<span><b>${esc(card.name)}</b><strong>${card.power}/${card.toughness}</strong>` +
          `<small>${keywords.length ? esc(keywords.join(' · ')) : 'ready to attack'}</small>` +
          `${current ? `<i>→ ${esc(current.target.name)}</i>` : awaitingDefender ? '<i>Choose a defender ↑</i>' : ''}</span>${forced.has(card) ? '<em>MUST ATTACK</em>' : ''}`;
        cell.onclick = () => {
          if (!pd.attackTarget) {
            if (current) { unassign(card); return; }
            pd.attackPending = awaitingDefender ? pd.attackPending.filter(candidate => candidate !== card) : pd.attackPending.concat(card);
            this.render(); return;
          }
          if (current && current.target === pd.attackTarget) unassign(card);
          else if (pd.attackTarget && legalTargets(card).includes(pd.attackTarget)) assign(card, pd.attackTarget);
          else if (current) unassign(card);
          else this.toast('Choose a legal defender lane for this creature.');
        };
        cell.ondragstart = event => {
          event.dataTransfer.setData('text/plain', String(card.iid));
          event.dataTransfer.effectAllowed = 'move';
        };
        pool.appendChild(cell);
      }
      modal.appendChild(pool);

      const required = [...forced].filter(card => legalTargets(card).length && !assignmentFor(card));
      const foot = el('div', 'attackallocfoot');
      const note = el('div', 'attackallocnote', pd.attackPending.length
        ? `<b>Choose a defender for ${pd.attackPending.length} selected creature${pd.attackPending.length === 1 ? '' : 's'}.</b>`
        : required.length
        ? `<b>${required.length} forced attacker${required.length === 1 ? '' : 's'} still need a defender.</b>`
        : (pd.sel.length ? `${pd.sel.length} attacker${pd.sel.length === 1 ? '' : 's'} assigned across ${new Set(pd.sel.map(entry => entry.target)).size} defender lane${new Set(pd.sel.map(entry => entry.target)).size === 1 ? '' : 's'}.` : 'You may declare no attacks.'));
      foot.appendChild(note);
      const actions = el('div', 'btnrow');
      const peek = el('button', 'pbtn', '🗺 Show Battlefield');
      peek.dataset.testid = 'show-combat-battlefield';
      peek.onclick = () => { pd.boardPeek = true; this.render(); };
      actions.appendChild(peek);
      const clear = el('button', 'pbtn', 'Clear all');
      clear.disabled = !pd.sel.length && !pd.attackPending.length;
      clear.onclick = () => { pd.sel = []; pd.attackPending = []; this.render(); };
      actions.appendChild(clear);
      if (!pd.sel.length) {
        const none = el('button', 'pbtn', 'No attacks ▶');
        none.disabled = required.length > 0 || pd.attackPending.length > 0;
        none.onclick = () => this.resolvePending([]);
        actions.appendChild(none);
      }
      const confirm = el('button', 'pbtn primary', pd.sel.length ? `Confirm attack (${pd.sel.length}) ✓` : 'Confirm attack');
      confirm.disabled = !pd.sel.length || required.length > 0 || pd.attackPending.length > 0;
      confirm.onclick = () => this.resolvePending(pd.sel.map(entry => ({ card: entry.card, target: entry.target })));
      actions.appendChild(confirm);
      foot.appendChild(actions);
      modal.appendChild(foot);
      return ov;
    }

    toggleAttacker(c) {
      const pd = this.pending;
      if (!pd || pd.q.type !== 'attackers' || !pd.q.eligible.includes(c)) return;
      const target = pd.attackTarget;
      const current = pd.sel.find(entry => entry.card === c);
      if (current) pd.sel.splice(pd.sel.indexOf(current), 1);
      else if (target && this.arenaLegalAttackTargets(c, pd).includes(target)) {
        pd.sel.push({ card: c, target });
        pd.attackPending = (pd.attackPending || []).filter(card => card !== c);
      }
      else if (!target) pd.attackPending = (pd.attackPending || []).includes(c)
        ? pd.attackPending.filter(card => card !== c) : (pd.attackPending || []).concat(c);
      this.render();
    }

    assignAttackerTo(card, target) {
      const pd = this.pending;
      if (!pd || pd.q.type !== 'attackers' || !this.arenaLegalAttackTargets(card, pd).includes(target)) {
        this.toast(`${card ? card.name : 'This creature'} cannot attack that defender.`);
        return;
      }
      const current = pd.sel.find(entry => entry.card === card);
      if (current) current.target = target;
      else pd.sel.push({ card, target });
      pd.attackPending = (pd.attackPending || []).filter(candidate => candidate !== card);
      pd.attackTarget = target;
      this.render();
    }

    blockTargets(blocker, pd = this.pending) {
      return [].concat(pd.assigns.get(blocker) || []);
    }
    blockAssignments(pd = this.pending) {
      return [...pd.assigns.entries()].flatMap(([blocker, targets]) => [].concat(targets).map(attacker => ({blocker, attacker})));
    }
    assignBlocker(b, selectedAttacker, refresh = true) {
      const pd = this.pending;
      if (!pd || pd.q.type !== 'blockers' || !pd.q.potential.includes(b)) return;
      const a = selectedAttacker || pd.mode || pd.q.attackers[0];
      if (!a || !pd.q.attackers.includes(a)) return;
      const assigned = this.blockTargets(b, pd), capacity = this.game.blockerCapacity(b);
      if (assigned.includes(a)) {
        const remaining = assigned.filter(card => card !== a);
        if (remaining.length) pd.assigns.set(b, remaining); else pd.assigns.delete(b);
        if (refresh) this.render();
        return;
      }
      if (capacity > 1 && assigned.length >= capacity) { this.toast(`${b.name} cannot block another creature this combat.`); return; }
      if (!this.game.canBlock(b, a)) {
        this.toast(a.cur.unblockable ? `${a.name} can’t be blocked.` : 'Cannot block because of flying or another restriction.');
        return;
      }
      if (this.blockAssignments(pd).filter(pair => pair.attacker === a).length >= this.game.blockerBounds(a).max) {this.toast(`${a.name} cannot be blocked by another creature.`); return;}
      pd.assigns.set(b, capacity === 1 ? a : assigned.concat(a));
      if (refresh) this.render();
    }

    // ---------- card sheet ----------
    renderCardSheet(g) {
      const { card } = this.sheet;
      const inspected = this.sheet;
      const dismiss = () => { if (this.sheet === inspected) this.closeCardInspection(); };
      const ov = el('div', 'overlay cardinspectionoverlay');
      ov.onclick = (e) => { if (e.target === ov) dismiss(); };
      // sheet bez karte (npr. The Ring emblem)
      if (this.sheet.custom) {
        const cm = el('div', 'sheet');
        const ci = el('div', 'sheetinfo');
        ci.innerHTML = `<div class="sname">${this.sheet.custom.title}</div><div class="soracle">${this.sheet.custom.body}</div>`;
        cm.appendChild(ci);
        const cb = el('button', 'pbtn wide', 'Close');
        cb.onclick = dismiss;
        cm.appendChild(cb);
        ov.appendChild(cm);
        return ov;
      }
      const m = el('div', 'sheet cardinspection');
      if (inspected.artExpanded) m.classList.add('sheetart-expanded');
      ov.appendChild(m);
      const prepared = this.preparedSpellFor(g, card);
      if (prepared) m.classList.add('preparedsheet');
      const visibleFaceDownDef = this.visibleFaceDownDef(card);
      const mayLookFaceDown = !!visibleFaceDownDef;
      if (card.faceDown && card.zone === 'battlefield' && card.ctrl === this.me && mayLookFaceDown) m.classList.add('faceupsheet');
      const hiddenFaceDown = card.faceDown && !mayLookFaceDown;
      const shownDef = hiddenFaceDown
        ? { name: 'Face-down card', cost: null, super: [], types: ['Card'], subtypes: [], oracle: 'The identity of this card is unknown.' }
        : (mayLookFaceDown ? visibleFaceDownDef : card.def);
      const shownName = shownDef.name;
      const header = el('header', 'cardinspectionhead');
      header.appendChild(el('div', 'cardinspectioncontext', `${esc(card.zone === 'command' ? 'Command zone' : U.cap(card.zone || 'Card'))}<span>${esc((card.ctrl || card.owner)?.name || '')}</span>`));
      const tools = el('div', 'cardinspectiontools');
      const enlarge = el('button', 'pbtn cardinspectionzoom', inspected.artExpanded ? 'Compact view' : 'Enlarge card');
      enlarge.type = 'button'; enlarge.setAttribute('aria-pressed', String(!!inspected.artExpanded));
      enlarge.onclick = () => {
        if (this.sheet !== inspected) return;
        inspected.artExpanded = !inspected.artExpanded;
        this.render();
        requestAnimationFrame(() => {
          if (this.sheet === inspected) document.querySelector('.cardinspectionzoom')?.focus({preventScroll: true});
        });
      };
      tools.appendChild(enlarge);
      const dismissTop = el('button', 'cardinspectionclose', '×');
      dismissTop.type = 'button'; dismissTop.setAttribute('aria-label', 'Close card details');
      dismissTop.onclick = dismiss; tools.appendChild(dismissTop); header.appendChild(tools); m.appendChild(header);
      m.insertAdjacentHTML('beforeend', cardArtHTML(card.faceDown && mayLookFaceDown ? shownDef : card, 'sheetimg', hiddenFaceDown));
      const info = el('div', 'sheetinfo');
      const useCurrentCharacteristics = card.zone === 'battlefield' && card.cur && !hiddenFaceDown;
      const shownTypes = useCurrentCharacteristics ? card.cur.types : shownDef.types;
      const shownSubtypes = useCurrentCharacteristics ? card.cur.subtypes : shownDef.subtypes;
      const typeLine = [(shownDef.super || []).join(' '), shownTypes.join(' '), shownSubtypes.length ? '— ' + shownSubtypes.join(' ') : ''].filter(Boolean).join(' ');
      const landCreature = !hiddenFaceDown && card.is('Land') && card.is('Creature');
      const suspendInHand = card.zone === 'hand' && card.def.suspend;
      const suspendInExile = card.zone === 'exile' && card.meta && Object.prototype.hasOwnProperty.call(card.meta, 'suspended');
      const suspendCount = suspendInExile ? Math.max(0, Number(card.meta.suspended) || 0) : 0;
      const suspendTiming = (card.def.types || []).includes('Sorcery')
        ? 'Use in your main phase while the Stack is empty.'
        : 'Use whenever you have priority and could cast this card.';
      const suspendState = suspendInHand
        ? `<div class="suspendstate fromhand"><b>⏳ SUSPEND FROM HAND · ${costHTML(card.def.suspend.cost)} · ${card.def.suspend.n} TIME COUNTERS</b><span>${esc(suspendTiming)} Suspend is a special action and does not use the Stack.</span></div>`
        : suspendInExile
          ? `<div class="suspendstate exile"><b>⏳ SUSPENDED · ${suspendCount} TIME COUNTER${suspendCount === 1 ? '' : 'S'}</b><span>At your upkeep remove one. When the last is removed, the game casts this card automatically for free if able — you do not cast it manually from exile.</span></div>`
          : '';
      const faceDownLabel = card.zone === 'battlefield' ? 'FACE-DOWN 2/2' : 'FACE-DOWN EXILE';
      const sheetKeywords = useCurrentCharacteristics && MTG.KEYWORD_VISUALS
        ? Object.entries(MTG.KEYWORD_VISUALS).filter(([keyword, visual]) => MTG.cardHasVisualAbility(card, keyword, visual)).map(([keyword, visual]) =>
          `<span class="sheetkeyword tone-${visual.tone}">${U.icon(visual.icon)}<b>${esc(visual.label)}</b>${(card.counters[keyword] || 0) ? `<small>${card.counters[keyword]} counter${card.counters[keyword] === 1 ? '' : 's'}</small>` : ''}</span>`).join('')
        : '';
      const markedDamage = this.markedDamageState(card);
      const crew = useCurrentCharacteristics && card.hasSub('Vehicle') ? g.vehicleCrewCost(card) : undefined;
      const crewState = crew === undefined ? '' : `<div class="animatedpermanentstate vehiclecrewstate">Current Crew ${crew}${shownDef.crew !== undefined && shownDef.crew !== crew ? ` · printed Crew ${shownDef.crew}` : ''}</div>`;
      const identity = el('div', 'cardinspectionidentity', `<div class="sname">${esc(shownName)} ${costHTML(shownDef.cost || '')}</div><div class="stype">${esc(typeLine)}</div>`);
      const details = el('div', 'cardinspectiondetails');
      details.innerHTML = `${card.faceDown ? `<div class="facedownsheet">🃏 ${faceDownLabel}${mayLookFaceDown ? ' · only you can see its identity' : ''}</div>` : ''}` +
        `${card.zone === 'battlefield' && !card.faceDown && card.meta.cursedPlayer ? `<div class="animatedpermanentstate enchantplayerstate">Enchants: ${esc(card.meta.cursedPlayer.name)}</div>` : ''}` +
        `${landCreature ? '<div class="animatedpermanentstate">LAND CREATURE · ACTIVE ON THE BATTLEFIELD</div>' : ''}` +
        suspendState +
        `
        ${card.is('Creature') && card.cur && (!hiddenFaceDown || card.zone === 'battlefield') ? `<div class="spt">${card.power}/${card.toughness}${card.tapped ? ' · TAPPED' : ''}${Object.entries(card.counters).filter(([k, v]) => v > 0).map(([k, v]) => ` · ${v}×${k}`).join('')}</div>` : ''}
        ${markedDamage ? `<div class="smarkeddamage"><b>${markedDamage.amount} damage marked</b><span>${esc(markedDamage.detail)}</span></div>` : ''}
        ${sheetKeywords ? `<div class="sheetkeywords">${sheetKeywords}</div>` : ''}
        ${crewState}
        ${this.deathReturnState(card) ? `<div class="animatedpermanentstate">${esc(this.deathReturnState(card))}</div>` : ''}
        <div class="soracle cardinspectionoracle"><span class="cardinspectionlabel">Rules text</span>${esc(shownDef.oracle || 'No rules text.').replace(/\n/g, '<br>')}</div>
        ${shownDef.simplified ? `<div class="simplified">⚠️ ${esc(shownDef.simplified)}</div>` : ''}`;
      if((card.meta.stickersV87||[]).length)details.appendChild(el('div','soracle sticker-list-v87','<b>Stickers</b><br>'+card.meta.stickersV87.map(r=>esc(r.kind+': '+r.text)).join('<br>')));if(card.def.attractionLightsV87)details.appendChild(el('div','soracle attraction-lights-v87','Visit on: '+card.def.attractionLightsV87.join(', ')));
      const print = g.format === 'standard' && !hiddenFaceDown && U.CARD_CATALOG[shownName];
      if (print?.standardImportEligible && print.scryfallUri) {
        const link = el('a','std-print-link','TRK #' + esc(print.collectorNumber) + ' on Scryfall ↗');
        link.href = print.scryfallUri;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        details.appendChild(link);
      }
      info.appendChild(identity); info.appendChild(details);
      m.appendChild(info);
      // actions
      const acts = el('div', 'sheetacts cardinspectionactions');
      if (prepared) acts.appendChild(this.renderPreparedSpell(g, card, prepared));
      const pd = this.pending;
      const actionQ = this.actionQuestion();
      const submitAction = action => this.submitAction(action, actionQ);
      let suspendActionOffered = false;
      if (actionQ) {
        const q = actionQ;
        for (const e of (q.casts || [])) {
          if (e.card !== card) continue;
          const label = this.castLabel(g, e);
          const b = el('button', 'pbtn primary wide', esc(label));
          b.onclick = () => submitAction({ kind: 'cast', card, alt: e.alt, from: e.from });
          acts.appendChild(b);
        }
        for (const l of (q.lands || [])) {
          if (l !== card) continue;
          const b = el('button', 'pbtn primary wide', 'Play land');
          b.onclick = () => submitAction({ kind: 'land', card });
          acts.appendChild(b);
        }
        const usedAbilities = new Set();
        for (const a of (q.acts || [])) {
          if (a.card !== card) continue;
          if (a.ability) usedAbilities.add(a.ability);
          if (a.suspend) suspendActionOffered = true;
          const label = this.activationLabel(a);
          const b = el('button', 'pbtn wide abilitybtn' + (a.turnFaceUp ? ' primary faceupaction' : ''), (a.turnFaceUp ? '🃏 ' : a.manaAbility ? '⚡ ' : '⚙️ ') + esc(label));
          b.onclick = () => submitAction({ kind: 'activate', entry: a });
          acts.appendChild(b);
        }
        // show unavailable abilities greyed-out, so igrač vidi šta karta može
        if (card.zone === 'battlefield' && card.ctrl === this.me && card.def.abilities) {
          for (const ab of card.def.abilities) {
            if (usedAbilities.has(ab) || !ab.label || g.onlinePresentation && (q.acts || []).some(entry => entry.card === card && entry.ability?.label === ab.label)) continue;
            const reason = this.tokenActivationHint(card, ab) || 'unavailable now';
            const b = el('button', 'pbtn wide disabled abilitybtn', `⚙️ ${esc(ab.label)}<span class="actsep">: </span><small class="actstate">${esc(reason)}</small>`);
            b.disabled = true;
            acts.appendChild(b);
          }
          // A mana ability that would add nothing right now (Everflowing Chalice
          // without charge counters) is shown too, so the card does not look mute.
          if (card.def.mana && !card.tapped && typeof card.def.mana.produce === 'function' &&
            !(q.acts || []).some(entry => entry.card === card && entry.manaAbility)) {
            let options = null;
            try { options = card.def.mana.produce(g, card, this.me) || []; } catch { options = null; }
            if (options && !options.length) {
              const b = el('button', 'pbtn wide disabled abilitybtn', '⚡ Mana ability<span class="actsep">: </span><small class="actstate">adds no mana right now</small>');
              b.disabled = true;
              acts.appendChild(b);
            }
          }
        }
        if (card.zone === 'command' && card.owner === this.me && !(q.casts || []).some(e => e.card === card)) {
          const cost = g.spellCost(card.owner, card, {});
          const b = el('button', 'pbtn wide disabled', `Cast ${U.costStr(cost)}<span class="actsep">: </span><small class="actstate">not enough mana or not your main phase</small>`);
          b.disabled = true;
          acts.appendChild(b);
        }
      }
      if (pd?.q.type === 'blockers' && card.zone === 'battlefield' && card.ctrl === this.me &&
          (card.def.abilities?.length || card.cur?.extraAbilities?.length)) {
        acts.appendChild(el('div', 'soracle',
          'Confirm blockers first. You can use abilities in the response window before combat damage.'));
      }
      if (card.faceDown && card.zone === 'battlefield' && card.ctrl === this.me && mayLookFaceDown) {
        const costs = g.faceUpCosts?.(card) || [];
        const offered = actionQ?.acts || [];
        const note = el('div', 'facedownsheet faceuphelp');
        if (costs.length) {
          note.textContent = 'Turn face up by paying one of the costs below when you have priority. This does not use the Stack.';
          for (const option of costs) {
            if (offered.some(a => a.card === card && a.turnFaceUp && a.faceUpCost === option.cost && a.faceUpKind === option.kind)) continue;
            const reason = card.phasedOut ? 'phased out' : !actionQ
              ? 'wait until you have priority' : 'not enough mana or required payment';
            const b = el('button', 'pbtn wide disabled abilitybtn faceupaction',
              `🃏 Turn face up (${esc(option.kind)}: ${esc(option.label || option.cost)}) — ${reason}`);
            b.disabled = true;
            acts.appendChild(b);
          }
        } else {
          note.textContent = !(shownDef.types || []).includes('Creature')
            ? 'This is a noncreature card underneath. Manifest and cloak cannot turn it face up for its mana cost; it stays a 2/2.'
            : !shownDef.cost ? 'This creature has no mana cost to pay. It cannot turn face up this way.'
              : 'No turn-face-up action is currently available. Morph and disguise require their own face-up ability.';
        }
        acts.prepend(note);
      }
      if (suspendInHand && !suspendActionOffered) {
        const cost = U.costStr(U.parseCost(card.def.suspend.cost));
        const b = el('button', 'pbtn wide disabled', `⏳ Suspend ${cost}: ${suspendTiming} You also need the suspend cost.`);
        b.disabled = true;
        acts.appendChild(b);
      }
      const lastResortCard = this.lastResortActive && g.lastResortCardVisibleTo(card, this.me);
      if (lastResortCard) {
        const selected = g.lastResortPlayer(this.lastResortPlayerSeat) || card.ctrl || card.owner;
        acts.appendChild(el('div', 'lastresortcardtitle', '🛠️ LAST RESORT · DIRECT CARD EDIT'));
        const repair = (label, action) => {
          const b = el('button', 'pbtn wide lastresortcardaction', label);
          b.onclick = () => this.runLastResort(Object.assign({ cardToken: `c:${card.iid}` }, action), { closeSheet: true });
          acts.appendChild(b);
        };
        if (card.zone === 'battlefield') {
          repair(card.tapped ? '↻ Untap permanent' : '🔄 Tap permanent', { type: 'setTapped', value: !card.tapped });
          repair('← Move left on battlefield', { type: 'reorder', direction: -1 });
          repair('Move right on battlefield →', { type: 'reorder', direction: 1 });
          repair(`🤝 Give control to ${selected.name}`, { type: 'setController', playerSeat: this.lastResortSeat(selected) });
          const counters = el('button', 'pbtn wide lastresortcardaction', '◆ Set counter amount…');
          counters.onclick = () => {
            const counter = window.prompt('Counter name', Object.keys(card.counters)[0] || '+1/+1');
            if (!counter) return;
            const value = Number(window.prompt(`Exact ${counter} amount`, String(card.counters[counter] || 0)));
            if (Number.isInteger(value)) this.runLastResort({ type: 'setCounter', cardToken: `c:${card.iid}`, counter, value }, { closeSheet: true });
          };
          acts.appendChild(counters);
          const damage = el('button', 'pbtn wide lastresortcardaction', '🩸 Set marked damage…');
          damage.onclick = () => {
            const value = Number(window.prompt('Exact marked damage', String(card.damage || 0)));
            if (Number.isInteger(value)) this.runLastResort({ type: 'setDamage', cardToken: `c:${card.iid}`, value }, { closeSheet: true });
          };
          acts.appendChild(damage);
        }
        for (const zone of ['battlefield', 'graveyard', 'exile', 'command', 'hand']) {
          if (zone === card.zone) continue;
          repair(`🗂️ Move to ${zone}${zone === 'hand' ? " (owner's, still hidden)" : ''}`, {
            type: 'moveCard', toZone: zone, playerSeat: this.lastResortSeat(selected),
          });
        }
      }
      if (inspected.returnSearch) {
        const back = el('button', 'pbtn wide cardinspectionresults', '← Back to results');
        back.onclick = () => {
          if (this.sheet !== inspected || this.retired || g !== this.game) return;
          this.closeCardInspection();
          this.openCommandPalette(inspected.returnSearch);
        };
        acts.appendChild(back);
      }
      const close = el('button', 'pbtn wide', this.sheet.lastResort && this.lastResortActive ? '← Back to Last Resort' : 'Close');
      close.classList.add('cardinspectiondone');
      close.textContent = this.sheet.lastResort && this.lastResortActive ? '← Back to Last Resort'
        : this.sheet.returnZone ? '← Back to cards' : this.sheet.returnReveal ? 'Back to reveal' : 'Close';
      close.onclick = dismiss;
      acts.appendChild(close);
      m.appendChild(acts);
      return ov;
    }

    renderPlayerSheet(g) {
      const p = this.playerSheet;
      const ov = el('div', 'overlay');
      ov.onclick = (e) => { if (e.target === ov) { this.playerSheet = null; this.render(); } };
      const m = el('div', 'sheet tall playeroverview');
      ov.appendChild(m);
      const rows = MTG.cmdDamageRows(g, p);
      const summed = !!(g.houseRules && g.houseRules.sumPartnerDamage);
      const cmdDmg = rows.length ? rows.map(r => {
        const pct = Math.min(100, Math.round(r.n / 21 * 100));
        return `<div class="cdrow" title="${esc(r.detail || '')}"><span>${esc(r.label)}</span>
          <span class="cdbar"><span class="cdfill${r.n >= 15 ? ' hot' : ''}" style="width:${pct}%"></span></span>
          <b>${r.n}/21</b></div>`;
      }).join('') : '<div class="cdnone">None yet.</div>';
      const heading = el('header', 'playeroverviewhead');
      heading.innerHTML = `<div><small>${p === this.me ? 'YOUR SEAT' : 'OPPONENT'}${g.turnPlayer === p ? ' · ACTIVE TURN' : ''}${p.lost ? ' · ELIMINATED' : ''}</small><h2 class="mtitle">${esc(p.name)}</h2><p>${esc(p.deckName)}</p></div>`;
      const style = !this.standardMatch && p.isAI && MTG.AI_STYLES[p.aiStyle];
      if (style) {
        const badge = style.portrait ? `<img src="${escAttr(style.portrait)}" alt="">` : esc(style.icon);
        const line = el('p', 'playeroverviewstyle', `${badge}<span>${esc(style.label)}</span>`);
        line.title = style.description || style.name || style.label;
        heading.firstElementChild.appendChild(line);
      }
      heading.appendChild(el('div', 'playeroverviewlife', `${U.icon('life')}<b>${p.life}</b><small>life</small>`));
      const dismiss = el('button', 'playeroverviewclose', '×');
      dismiss.type = 'button'; dismiss.setAttribute('aria-label', 'Close player overview');
      dismiss.onclick = () => { this.playerSheet = null; this.render(); };
      heading.appendChild(dismiss); m.appendChild(heading);
      const navigation = el('nav', 'playeroverviewnav');
      navigation.setAttribute('aria-label', 'Inspect a player');
      for (const player of [this.me, ...this.visibleOpponentSeats(g).map(seat => seat.player)]) {
        const seat = el('button', 'pbtn', esc(player === this.me ? 'You' : player.name));
        seat.type = 'button'; seat.setAttribute('aria-pressed', String(player === p));
        seat.onclick = () => { this.playerSheet = player; this.render(); };
        navigation.appendChild(seat);
      }
      m.appendChild(navigation);
      const zones = el('div', 'playeroverviewzones');
      for (const zone of ['hand', 'library', 'graveyard', 'exile', 'command']) zones.appendChild(this.zoneCounter(p, zone, { returnPlayer: p }));
      if((p.junkyardV87||[]).length)zones.appendChild(this.zoneCounter(p,'junkyardV87',{returnPlayer:p}));if(p===this.me&&(p.outsideGameV87||[]).length)zones.appendChild(this.zoneCounter(p,'outsideGameV87',{returnPlayer:p}));const attractionCount=p.attractionDeckV87?.length??p.attractionDeckCountV87??0;if(attractionCount)zones.appendChild(el('span','zonecounter',`Attraction deck <b>${attractionCount}</b> face-down`));
      m.appendChild(zones);
      const counters = el('div', 'playeroverviewcounters', `${this.poisonBadge(p)}${this.energyBadge(p)}${this.experienceBadge(p)}${this.radBadge(p)}`);
      if (counters.children.length) m.appendChild(counters);
      if (p !== this.me && !p.lost) {
        const focus = el('button', 'pbtn playeroverviewfocus', `${U.icon('expand')} Focus battlefield`);
        focus.type = 'button'; focus.onclick = () => this.focusOpponent(p);
        m.appendChild(focus);
        const damageFrom = (receiver, owner) => {
          const commanderDamage = Object.fromEntries(Object.entries(receiver.commanderDamage || {}).filter(([iid]) => g.byIid(Number(iid))?.owner === owner));
          const damageRows = U.cmdDamageRows(g, { commanderDamage });
          return damageRows.length ? damageRows.map(row => `${esc(row.label)} <b>${row.n}/21</b>`).join(' · ') : '<b>0/21</b>';
        };
        if (!this.standardMatch) m.appendChild(el('div', 'playeroverviewdamage', `<div><small>COMMANDER DAMAGE TO YOU</small><span>${damageFrom(this.me, p)}</span></div><div><small>COMMANDER DAMAGE FROM YOU</small><span>${damageFrom(p, this.me)}</span></div>`));
      }
      const own = (p.commanders && p.commanders.length) ? p.commanders : p.command;
      if (own.length) {
        const ZN = { battlefield: 'battlefield', command: 'CZ', graveyard: 'graveyard', exile: 'exile', hand: 'hand', library: 'library', stack: 'stack' };
        m.appendChild(el('div', 'cmdhint',
          `${U.icon('crown')} Commander${own.length > 1 ? 's (partners)' : ''}: ` +
          own.map(c => `<b>${esc(c.name)}</b> <span style="color:#8a95a8">(${ZN[c.zone] || c.zone}${c.cmdCasts ? `, tax +${2 * c.cmdCasts}` : ''})</span>`).join(' · ')));
      }
      if (!this.standardMatch) m.appendChild(el('div', 'cmddmg',
        `<b>Commander damage received (21 = loss):</b>` +
        (summed
          ? `<div class="cdnote">🏠 House rule: partner damage is COMBINED by owner.</div>`
          : `<div class="cdnote">Rule 903.10a: each commander tracks its own 21 damage. Partners are not combined.</div>`) +
        cmdDmg));
      const statusEffects = this.playerStatusEffects(g, p);
      const statusPanel = el('section', 'playerstatuspanel' + (statusEffects.length ? '' : ' empty'));
      statusPanel.appendChild(el('div', 'playerstatushead', `<span>✦ ACTIVE EFFECTS &amp; CHOICES</span><b>${statusEffects.length}</b>`));
      if (!statusEffects.length) {
        statusPanel.appendChild(el('div', 'playerstatusnone', 'No tracked public effects or persistent choices are active.'));
      } else {
        const list = el('div', 'playerstatuslist');
        for (const effect of statusEffects) {
          const item = el('div', `playerstatusitem kind-${effect.kind || 'effect'}`);
          item.innerHTML = `<span class="playerstatusicon" aria-hidden="true">${effect.icon || '✦'}</span>` +
            `<div><b>${esc(effect.label)}</b><p>${esc(effect.detail || '')}</p>` +
            `${effect.source ? `<small>SOURCE · ${esc(effect.source)}</small>` : ''}` +
            `${effect.duration ? `<em>${esc(effect.duration)}</em>` : ''}</div>`;
          list.appendChild(item);
        }
        statusPanel.appendChild(list);
      }
      m.appendChild(statusPanel);
      const dungeon = this.dungeonButton(p, true);
      if (dungeon) m.appendChild(dungeon);
      const permanents = g.bf().filter(c => c.ctrl === p);
      const battlefield = el('section', 'playeroverviewbattlefield');
      battlefield.appendChild(el('h3', '', `Battlefield · ${permanents.length}`));
      const groups = this.battlefieldGroups(g, p);
      const lands = g.lands(p).filter(card => !card.is('Creature'));
      for (const [label, cards] of [['CREATURES', groups.creatures], ['ENCHANTMENTS · SUPPORT', groups.support], ['LANDS · MANA', [...lands, ...groups.manaArtifacts]]]) {
        const lane = this.permanentLane(g, label, cards);
        if (lane) battlefield.appendChild(lane);
      }
      if (!permanents.length) battlefield.appendChild(el('div', 'emptyrow', 'Empty battlefield'));
      m.insertBefore(battlefield, m.querySelector('.cmddmg'));
      const close = el('button', 'pbtn wide', 'Close');
      close.onclick = () => { this.playerSheet = null; this.render(); };
      m.appendChild(close);
      return ov;
    }

    renderZoneBrowser(g) {
      const state = this.zoneBrowse;
      const { player, zone } = state;
      const judgeReturn = state.judgeReturn;
      const lastResort = state.lastResort && this.lastResortActive;
      const returnPlayer = state.returnPlayer;
      const dismiss = () => {
        if (this.zoneBrowse !== state) return;
        this.zoneBrowse = null;
        if (lastResort) this.showJudge = true;
        if (returnPlayer) this.playerSheet = returnPlayer;
        this.render();
      };
      const ov = el('div', 'overlay zonebrowseroverlay');
      ov.onclick = event => { if (event.target === ov) dismiss(); };
      const m = el('div', 'sheet tall zonebrowser');
      ov.appendChild(m);
      const names = { graveyard: 'Graveyard', exile: 'Exile', command: 'Command zone', junkyardV87: 'Attraction junkyard', outsideGameV87: 'Outside game' };
      const title = names[zone] || U.cap(zone);
      const count = player[zone]?.length || 0;
      const head = el('header', 'zonebrowserhead');
      head.appendChild(el('div', '', `<span class="cardinspectionlabel">${esc(player.name)}</span><h2 class="mtitle">${esc(title)} <span>${count}</span></h2>`));
      const topClose = el('button', 'cardinspectionclose', '×');
      topClose.type = 'button'; topClose.setAttribute('aria-label', `Close ${title.toLowerCase()}`);
      topClose.onclick = dismiss; head.appendChild(topClose); m.appendChild(head);
      const pd = this.pending;
      const actionQ = this.actionQuestion();
      const choosingTargets = this.targetZoneCandidates(player, zone).length > 0 && !judgeReturn && !lastResort;
      if (choosingTargets) {
        m.classList.add('zonetargetpicker');
        const guide = el('div', 'zonetargetguide');
        guide.appendChild(el('b', '', `Choose a card${pd.q.targetSteps > 1 ? ` · Target ${pd.q.targetStep} of ${pd.q.targetSteps}` : ''}`));
        guide.appendChild(el('div', '', esc(pd.q.prompt || 'Choose a highlighted card.')));
        guide.appendChild(el('small', '', 'Cards marked CHOOSE are legal. Review your selection in the decision panel.'));
        m.appendChild(guide);
      }
      // Even a stale or manually opened panel cannot inspect a hidden library
      // or another player's hand. Search/sort only read already visible faces.
      const privateZone = zone === 'library' || zone === 'hand' && player !== this.me;
      const visibleCards = privateZone ? [] : lastResort
        ? player[zone].filter(card => g.lastResortCardVisibleTo(card, this.me)) : player[zone] || [];
      const records = visibleCards.map((card, index) => {
        const shown = card.faceDown ? this.visibleFaceDownDef(card) : card.def;
        const name = shown?.name || 'Face-down card';
        const types = shown?.types || [];
        const text = [name, types.join(' '), (shown?.subtypes || []).join(' '), shown?.oracle || ''].join(' ').toLowerCase();
        const playable = !!actionQ && ((actionQ.casts || []).some(entry => entry.card === card) || (actionQ.lands || []).includes(card));
        return {card, index, name, types, text, mv: shown ? U.mv(shown.cost || '') : null, playable};
      });
      const controls = el('div', 'zonebrowsertools');
      const search = el('input', 'zonebrowsersearch');
      search.type = 'search'; search.autocomplete = 'off'; search.spellcheck = false;
      search.placeholder = 'Search name, type, or rules…'; search.value = state.query || '';
      search.setAttribute('aria-label', `Search ${title.toLowerCase()}`);
      const filter = el('select', 'zonebrowserfilter');
      filter.setAttribute('aria-label', 'Filter cards');
      for (const [value, label] of [['all', 'All cards'], ['creature', 'Creatures'], ['land', 'Lands'], ['noncreature', 'Noncreature spells'], ['playable', 'Playable now'], ...(choosingTargets ? [['targets', 'Legal targets']] : [])]) {
        const option = el('option', '', label); option.value = value; filter.appendChild(option);
      }
      filter.value = state.filter || 'all';
      const sort = el('select', 'zonebrowsersort'); sort.setAttribute('aria-label', 'Sort cards');
      for (const [value, label] of [['zone', 'Zone order'], ['name', 'Name A–Z'], ['mana', 'Mana value']]) {
        const option = el('option', '', label); option.value = value; sort.appendChild(option);
      }
      sort.value = state.sort || 'zone';
      controls.appendChild(search); controls.appendChild(filter); controls.appendChild(sort);
      if (!privateZone && count) m.appendChild(controls);
      const status = el('div', 'zonebrowserstatus'); status.setAttribute('role', 'status');
      m.appendChild(status);
      const grid = el('div', 'cardgrid zonebrowsergrid'); m.appendChild(grid);
      const draw = () => {
        if (this.zoneBrowse !== state) return;
        grid.replaceChildren();
        const query = String(search.value || '').trim().toLowerCase();
        const matches = records.filter(record => {
          if (query && !query.split(/\s+/).every(word => record.text.includes(word))) return false;
          if (filter.value === 'creature') return record.types.includes('Creature');
          if (filter.value === 'land') return record.types.includes('Land');
          if (filter.value === 'noncreature') return record.mv !== null && !record.types.includes('Creature') && !record.types.includes('Land');
          if (filter.value === 'playable') return record.playable;
          if (filter.value === 'targets') return this.isCandidate(record.card);
          return true;
        });
        if (sort.value === 'name') matches.sort((a, b) => a.name.localeCompare(b.name) || a.index - b.index);
        if (sort.value === 'mana') matches.sort((a, b) => (a.mv ?? Infinity) - (b.mv ?? Infinity) || a.index - b.index);
        status.textContent = privateZone ? `${count} hidden card${count === 1 ? '' : 's'}. Identities are private.`
          : !records.length ? ''
          : matches.length === records.length ? `${records.length} card${records.length === 1 ? '' : 's'}${choosingTargets ? ' · choose a highlighted target' : ''}`
          : `${matches.length} of ${records.length} card${records.length === 1 ? '' : 's'}${choosingTargets ? ' · choose a highlighted target' : ''}`;
        for (const {card: c, name, playable} of matches) {
          const cc = this.bigCardEl(c); cc.dataset.zoneCard = String(c.iid);
          // The tile's visible title and action label already name this card.
          for (const image of cc.querySelectorAll('img')) image.alt = '';
          if (zone === 'exile' && c.meta && Object.prototype.hasOwnProperty.call(c.meta, 'suspended')) {
            const remaining = Math.max(0, Number(c.meta.suspended) || 0);
            cc.classList.add('suspendedcard'); cc.appendChild(el('div', 'zonesuspend', `⏳ ${remaining} TIME`));
          }
          let actionLabel = `Inspect ${name}`;
          if (lastResort) {
            cc.classList.add('targetable', 'lastresortcard'); cc.appendChild(el('div', 'zoneplay', 'EDIT'));
            cc.onclick = () => { if (this.zoneBrowse !== state) return; this.zoneBrowse = null; this.sheet = {card: c, lastResort: true, returnZone: state, returnZoneCard: String(c.iid)}; this.render(); };
            actionLabel = `Edit ${name}`;
          } else if (judgeReturn) {
            cc.classList.add('targetable');
            cc.onclick = async () => {
              if (this.zoneBrowse !== state) return;
              this.zoneBrowse = null; await g.move(c, 'battlefield', {ctrl: player});
              g.lg('⚒️ ručno: ' + c.name + ' vraćen na tablu.'); this.queueRender();
            };
            actionLabel = `Return ${name} to the battlefield`;
          } else if (this.markSelectedTarget(cc, c)) actionLabel = `Remove selected target: ${name}`;
          else if (this.isCandidate(c)) {
            cc.classList.add('targetable'); cc.appendChild(el('div', 'zoneplay targetzonepick', 'CHOOSE'));
            cc.onclick = () => { if (this.zoneBrowse !== state || this.pending !== pd) return; this.zoneBrowse = null; this.pickCandidate(c); };
            actionLabel = `Choose ${name} from ${zone}`;
          } else {
            if (choosingTargets) cc.classList.add('targetineligible');
            cc.classList.add('inspectable');
            if (playable) { cc.classList.add('castable'); cc.appendChild(el('div', 'zoneplay', 'PLAY ▶')); }
            cc.onclick = () => { if (this.zoneBrowse !== state) return; this.zoneBrowse = null; this.sheet = {card: c, returnZone: state, returnZoneCard: String(c.iid)}; this.render(); };
          }
          const activate = cc.onclick;
          cc.onclick = (...args) => {
            if (this.zoneBrowse !== state || choosingTargets && this.pending !== pd) return;
            if (!(player[zone] || []).includes(c)) return;
            return activate?.(...args);
          };
          this.makeKeyboardButton(cc, actionLabel); grid.appendChild(cc);
        }
        const hiddenCount = privateZone ? count : lastResort ? count - visibleCards.length : 0;
        if (hiddenCount) grid.appendChild(el('div', 'zonebrowserempty', `<b>Hidden cards</b><span>${hiddenCount} card${hiddenCount === 1 ? '' : 's'} remain private.</span>`));
        if (!matches.length && !hiddenCount) {
          const empty = el('div', 'zonebrowserempty', `<b>${count ? 'No matching cards' : `${esc(title)} is empty`}</b><span>${count ? 'Try another name or change the filter.' : 'Cards will appear here when they enter this zone.'}</span>`);
          if (count) {
            const clear = el('button', 'pbtn', 'Clear filters'); clear.type = 'button';
            clear.onclick = () => { if (this.zoneBrowse !== state) return; search.value = ''; filter.value = 'all'; state.query = ''; state.filter = 'all'; draw(); search.focus(); };
            empty.appendChild(clear);
          }
          grid.appendChild(empty);
        }
      };
      search.oninput = () => { if (this.zoneBrowse !== state) return; state.query = search.value; draw(); };
      filter.onchange = () => { if (this.zoneBrowse !== state) return; state.filter = filter.value; draw(); };
      sort.onchange = () => { if (this.zoneBrowse !== state) return; state.sort = sort.value; draw(); };
      m.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.preventDefault(); event.stopPropagation();
        if (search.value) { search.value = ''; state.query = ''; draw(); search.focus(); } else dismiss();
      });
      const close = el('button', 'pbtn wide decision-footer', lastResort ? '← Back to Last Resort' : returnPlayer ? '← Back to player overview' : 'Done');
      close.onclick = dismiss; m.appendChild(close); draw();
      return ov;
    }

    renderLog(g) {
      const ov = el('div', 'logpanel activitylog');
      const head = el('header', 'zonebrowserhead');
      head.appendChild(el('div', '', '<span class="cardinspectionlabel">Public table history</span><h2 class="mtitle">Game log</h2>'));
      const dismiss = () => { this.showLog = false; this.render(); };
      const timeline = el('button', 'trends-link', 'Timeline');
      timeline.type = 'button'; timeline.onclick = () => U.openMatchTimeline(this);
      head.appendChild(timeline);
      const topClose = el('button', 'cardinspectionclose', '×'); topClose.type = 'button';
      topClose.setAttribute('aria-label', 'Close game log'); topClose.onclick = dismiss; head.appendChild(topClose);
      ov.appendChild(head);
      if (g.aiDecisionLog && g.aiDecisionLog.length) {
        const aiBox = el('details', 'logdiagnostics');
        aiBox.appendChild(el('summary', '', 'AI decision details'));
        for (const decision of g.aiDecisionLog.slice(-5).reverse()) {
          const alternatives = (decision.alternatives || []).slice(0, 2)
            .map(alt => `${esc(alt.action)} ${Number(alt.score).toFixed(1)}`).join(' · ');
          aiBox.appendChild(el('div', 'logline',
            `<span class="lt">[${decision.turn}]</span> <b>${esc(decision.playerName)}</b>: ${esc(decision.chosen)} ` +
            `(${Number(decision.score).toFixed(1)}) · ${decision.analyzedNodes} nodes / d${decision.reachedDepth}` +
            `${decision.fallback ? ' · FALLBACK' : ''}${alternatives ? `<br><small>${alternatives}</small>` : ''}`));
        }
        ov.appendChild(aiBox);
      }
      const search = el('input', 'logsearch'); search.type = 'search'; search.placeholder = 'Search players, cards, or events…';
      search.setAttribute('aria-label', 'Search the game log'); search.value = this.logSearch || '';
      const status = el('div', 'zonebrowserstatus'); status.setAttribute('role', 'status');
      ov.appendChild(search); ov.appendChild(status);
      const box = el('div', 'logbox activitylogentries');
      const draw = () => {
        box.replaceChildren();
        const query = search.value.trim().toLowerCase();
        const entries = g.log.slice(-250).reverse().filter(entry => !query || String(entry.msg).toLowerCase().includes(query));
        status.textContent = `${entries.length} event${entries.length === 1 ? '' : 's'} · newest first${g.log.length > 250 ? ' · most recent 250 searched' : ''}`;
        let previousTurn;
        for (const entry of entries) {
          if (entry.t !== previousTurn) { box.appendChild(el('div', 'logturn', `Turn ${esc(entry.t)}`)); previousTurn = entry.t; }
          box.appendChild(el('div', 'logline ' + (entry.cls || ''), `<span>${esc(entry.msg)}</span>`));
        }
        if (!entries.length) box.appendChild(el('div', 'zonebrowserempty', `<b>${query ? 'No matching events' : 'The table is ready'}</b><span>${query ? 'Try another card or player name.' : 'Public actions will appear here as you play.'}</span>`));
      };
      search.oninput = () => { this.logSearch = search.value; draw(); };
      ov.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); }
      });
      draw();
      ov.appendChild(box);
      const close = el('button', 'pbtn wide decision-footer', 'Close');
      close.onclick = dismiss;
      ov.appendChild(close);
      return ov;
    }

    renderJudge(g) {
      if (g.onlinePresentation) return this.renderLastResort(g);
      if (this.lastResortActive && !(this.pending && this.pending.q.type === 'manualResolve')) {
        return this.renderLastResort(g);
      }
      const ov = el('div', 'overlay');
      ov.onclick = (e) => { if (e.target === ov) { this.showJudge = false; this.render(); } };
      const m = el('div', 'sheet tall');
      ov.appendChild(m);
      const me = this.me;
      const pd = this.pending;
      if (pd && pd.q.type === 'manualResolve') {
        const c = pd.q.card;
        m.appendChild(el('div', 'mtitle', `⚒️ ${esc(c.name)}`));
        m.appendChild(el('div', 'soracle', esc(c.def.oracle || '').replace(/\n/g, '<br>')));
        m.appendChild(el('div', 'importnote', 'Perform the card instructions with the controls below, then press "Done".'));
      } else {
        m.appendChild(el('div', 'mtitle', '⚒️ Judge panel: manual actions'));
      }
      const grid = el('div', 'judgegrid');
      const jb = (label, fn) => {
        const b = el('button', 'pbtn', label);
        b.onclick = () => fn();
        grid.appendChild(b);
      };
      const askN = (def) => {
        const v = window.prompt('How many?', String(def || 1));
        const n = parseInt(v, 10);
        return isNaN(n) ? null : n;
      };
      const log = (msg) => { g.lg('⚒️ manual: ' + msg); };

      jb('🎴 Draw a card', async () => { await g.draw(me, 1); log('draw 1'); this.queueRender(); });
      jb('💥 Damage a target…', () => {
        const n = askN(3); if (n === null) return;
        this.startManualPick(`${n} damage`, async (t) => { await g.damageAny(null, t, n); log(`${n} damage`); });
      });
      jb('☠️ Destroy a target…', () => {
        this.startManualPick('Destroy', async (t) => { if (t instanceof MTG.CardInst) { await g.destroy(t); log('destroyed: ' + t.name); } }, { players: false });
      });
      jb('🌀 Exile a target…', () => {
        this.startManualPick('Exile', async (t) => { if (t instanceof MTG.CardInst) { await g.exileCard(t); log('exile: ' + t.name); } }, { players: false });
      });
      jb('↩️ Return to hand…', () => {
        this.startManualPick('Return to hand', async (t) => { if (t instanceof MTG.CardInst) { await g.move(t, 'hand'); log('bounce: ' + t.name); } }, { players: false });
      });
      jb('➕ Add +1/+1 counters…', () => {
        const n = askN(1); if (n === null) return;
        this.startManualPick(`+${n} counters`, async (t) => { if (t instanceof MTG.CardInst) { g.addCounters(t, '+1/+1', n); } }, { players: false });
      });
      jb('📈 Pump ±X/±X…', () => {
        const p = askN(2); if (p === null) return;
        const t2 = askN(2); if (t2 === null) return;
        this.startManualPick(`${p >= 0 ? '+' : ''}${p}/${t2 >= 0 ? '+' : ''}${t2} until end of turn`, async (t) => {
          if (t instanceof MTG.CardInst) { MTG.E.pumpUntilEOT(g, t, p, t2); await g.checkSBA(); log(`pump ${p}/${t2}: ${t.name}`); }
        }, { players: false });
      });
      jb('🔄 Tap or untap a target…', () => {
        this.startManualPick('Tap/untap', async (t) => { if (t instanceof MTG.CardInst) { t.tapped = !t.tapped; log((t.tapped ? 'tap ' : 'untap ') + t.name); } }, { players: false });
      });
      jb('❤️ Life ±N…', () => {
        const n = askN(-3); if (n === null || !n) return;
        this.startManualPick(`Life ${n > 0 ? '+' : ''}${n}`, async (t) => {
          const pl = t instanceof MTG.Player ? t : t.ctrl;
          if (n > 0) await g.gainLife(pl, n); else await g.loseLife(pl, -n);
          log(`life ${n} → ${pl.name}`);
        });
      });
      jb('🔮 Add mana…', async () => {
        const col = window.prompt('Color (W/U/B/R/G/C)?', 'G');
        if (col && me.pool[col.toUpperCase()] !== undefined) { me.pool[col.toUpperCase()]++; log('+1 {' + col.toUpperCase() + '}'); this.queueRender(); }
      });
      jb('🪦 Return from graveyard…', () => {
        this.showJudge = false;
        this.zoneBrowse = { player: me, zone: 'graveyard', judgeReturn: true };
        this.render();
        this.toast('Choose a card in the graveyard to return it to the battlefield.');
      });
      // tokeni
      m.appendChild(el('div', 'mtitle small', 'Create a token'));
      const tokRow = el('div', 'judgegrid');
      const tokBtn = (label, spec) => {
        const b = el('button', 'pbtn', label);
        b.onclick = async () => { await g.makeTokens(spec, me); log('token: ' + label); this.queueRender(); };
        tokRow.appendChild(b);
      };
      tokBtn('Treasure', 'treasure'); tokBtn('Clue', 'clue'); tokBtn('Food', 'food');
      tokBtn('1/1 Soldier', 'soldierW'); tokBtn('2/2 Drake ✈', 'drake'); tokBtn('3/3 Beast', 'beast33');
      const custB = el('button', 'pbtn', '✏️ Custom P/T…');
      custB.onclick = async () => {
        const spec = window.prompt('P/T Ime (npr: 4/4 Angel flying)', '2/2 Zombie');
        if (!spec) return;
        const mm = /^(\d+)\/(\d+)\s+(\S+)\s*(flying)?/.exec(spec.trim());
        if (!mm) { this.toast('Format: 2/2 Ime [flying]'); return; }
        const def = { name: mm[3], cost: null, types: ['Creature'], subtypes: [mm[3]], super: [], power: mm[1], toughness: mm[2], oracle: '', kws: mm[4] ? ['flying'] : [], isTokenDef: true, colorsOverride: [] };
        await g.makeTokens(def, me);
        log('token: ' + spec);
        this.queueRender();
      };
      tokRow.appendChild(custB);
      m.appendChild(grid);
      m.appendChild(tokRow);
      const close = el('button', 'pbtn wide', 'Close');
      close.onclick = () => { this.showJudge = false; this.render(); };
      m.appendChild(close);
      m.querySelectorAll('.judgegrid .pbtn').forEach(() => {});
      // klik na akcije koje otvaraju target mod treba zatvoriti panel
      grid.querySelectorAll('.pbtn').forEach(b => {
        const orig = b.onclick;
        b.onclick = () => { orig(); if (this.manualPick) { this.showJudge = false; this.render(); } };
      });
      return ov;
    }

    renderLastResort(g) {
      const ov = el('div', 'overlay lastresortoverlay');
      ov.onclick = event => { if (event.target === ov) { this.showJudge = false; this.render(); } };
      const sheet = el('div', 'sheet tall lastresortsheet');
      ov.appendChild(sheet);

      const head = el('div', 'lastresorthead');
      head.innerHTML = '<span>\u{1F6E0}\uFE0F</span><div><small>GAME PAUSED \u00B7 RECOVERY MODE</small><h2>Last Resort</h2><p>Direct public-state correction. Normal triggers are not fired.</p></div>';
      sheet.appendChild(head);
      if (g.onlinePresentation && this.pending?.q.type === 'manualResolve') {
        const card = this.pending.q.card;
        sheet.appendChild(el('div', 'mtitle', esc(card.name)));
        sheet.appendChild(el('div', 'soracle', esc(card.def.oracle || '').replace(/\n/g, '<br>')));
        sheet.appendChild(el('div', 'importnote', 'Apply the card instructions, finish recovery, then confirm Done on the card decision.'));
      }
      sheet.appendChild(el('div', 'lastresortprivacy', '<b>HIDDEN INFORMATION STAYS LOCKED</b><span>No bot/Player 2 hand, library, or opponent face-down identity is available here.</span>'));
      if (this.lastResortStatus) sheet.appendChild(el('div', `lastresortstatus ${this.lastResortStatus.ok ? 'ok' : 'error'}`, esc(this.lastResortStatus.text)));

      const players = g.players.filter(player => !player.lost);
      if (!players.some(player => this.lastResortSeat(player) === Number(this.lastResortPlayerSeat))) {
        this.lastResortPlayerSeat = this.lastResortSeat(this.me);
      }
      const selected = g.lastResortPlayer(this.lastResortPlayerSeat) || this.me;
      const playerRow = el('label', 'lastresortplayer');
      playerRow.innerHTML = '<span>EDIT PLAYER</span>';
      const playerSelect = el('select', 'styleselect');
      for (const player of players) {
        const option = el('option', '', `${player.name}${player.isAI ? ' \u00B7 AI' : ' \u00B7 HUMAN'} \u00B7 ${player.life} life`);
        option.value = String(this.lastResortSeat(player));
        option.selected = this.lastResortSeat(player) === this.lastResortSeat(selected);
        playerSelect.appendChild(option);
      }
      playerSelect.onchange = () => { this.lastResortPlayerSeat = Number(playerSelect.value); this.render(); };
      playerRow.appendChild(playerSelect);
      sheet.appendChild(playerRow);

      const grid = el('div', 'judgegrid lastresortgrid');
      const button = (label, run, cls = '') => {
        const node = el('button', `pbtn ${cls}`.trim(), label);
        node.type = 'button'; node.onclick = run; grid.appendChild(node); return node;
      };
      const askInt = (prompt, current) => {
        const value = window.prompt(prompt, String(current));
        if (value === null) return null;
        const number = Number(value);
        if (!Number.isInteger(number)) { this.toast('Enter a whole number.'); return null; }
        return number;
      };
      const cardToken = card => `c:${card.iid}`;
      const pickCard = (label, run) => this.startManualPick(label, target => {
        if (target instanceof MTG.CardInst) run(target);
      }, { players: false });

      button(`\u2764\uFE0F Set life \u00B7 ${selected.life}`, () => {
        const value = askInt(`${selected.name}: exact life total`, selected.life);
        if (value !== null) this.runLastResort({ type: 'setLife', playerSeat: this.lastResortSeat(selected), value });
      }, 'primary');
      button('\u{1F52E} Set mana pool\u2026', () => {
        const color = String(window.prompt('Mana color (W/U/B/R/G/C)', 'G') || '').toUpperCase();
        if (!Object.prototype.hasOwnProperty.call(selected.pool, color)) return;
        const value = askInt(`${selected.name}: exact {${color}} amount`, selected.pool[color]);
        if (value !== null) this.runLastResort({ type: 'setMana', playerSeat: this.lastResortSeat(selected), color, value });
      });
      button('\u25C6 Set any counter\u2026', () => pickCard('Set counter', card => {
        const counter = window.prompt('Counter name', Object.keys(card.counters)[0] || '+1/+1');
        if (!counter) return;
        const value = askInt(`${card.name}: exact ${counter} counter amount`, card.counters[counter] || 0);
        if (value !== null) this.runLastResort({ type: 'setCounter', cardToken: cardToken(card), counter, value });
      }));
      button('\u{1FA78} Set marked damage\u2026', () => pickCard('Set marked damage', card => {
        const value = askInt(`${card.name}: exact marked damage`, card.damage || 0);
        if (value !== null) this.runLastResort({ type: 'setDamage', cardToken: cardToken(card), value });
      }));
      button('\u{1F504} Tap / untap\u2026', () => pickCard('Tap or untap', card => {
        this.runLastResort({ type: 'setTapped', cardToken: cardToken(card), value: !card.tapped });
      }));
      button('\u{1F91D} Give control to selected player\u2026', () => pickCard('Change controller', card => {
        this.runLastResort({ type: 'setController', cardToken: cardToken(card), playerSeat: this.lastResortSeat(selected) });
      }));
      button('\u2190 Move card left\u2026', () => pickCard('Move left', card => {
        this.runLastResort({ type: 'reorder', cardToken: cardToken(card), direction: -1 });
      }));
      button('Move card right\u2026 \u2192', () => pickCard('Move right', card => {
        this.runLastResort({ type: 'reorder', cardToken: cardToken(card), direction: 1 });
      }));
      button('\u{1F5C2}\uFE0F Move between zones\u2026', () => pickCard('Move between public zones', card => {
        const toZone = String(window.prompt('Destination: battlefield / graveyard / exile / command / hand', 'battlefield') || '').toLowerCase();
        this.runLastResort({ type: 'moveCard', cardToken: cardToken(card), toZone, playerSeat: this.lastResortSeat(selected) });
      }));
      for (const zone of ['graveyard', 'exile', 'command']) {
        const icon = zone === 'graveyard' ? '\u{1FAA6}' : zone === 'exile' ? '\u{1F300}' : '\u{1F451}';
        button(`${icon} Open ${zone} \u00B7 ${selected[zone].length}`, () => {
          this.showJudge = false;
          this.zoneBrowse = { player: selected, zone, lastResort: true };
          this.render();
        });
      }
      sheet.appendChild(grid);

      sheet.appendChild(el('div', 'mtitle small', `Add to ${esc(selected.name)}'s battlefield`));
      const tokenGrid = el('div', 'judgegrid lastresorttokens');
      const addToken = (label, tokenKey) => {
        const node = el('button', 'pbtn', label);
        node.onclick = () => this.runLastResort({ type: 'createToken', playerSeat: this.lastResortSeat(selected), tokenKey, count: 1 });
        tokenGrid.appendChild(node);
      };
      addToken('Treasure', 'treasure'); addToken('Clue', 'clue'); addToken('Food', 'food');
      addToken('2/2 Drake \u2708', 'drake'); addToken('3/3 Beast', 'beast33');
      const anyToken = el('button', 'pbtn', 'Token catalog\u2026');
      anyToken.onclick = () => {
        const key = window.prompt(`Token key (${Object.keys(MTG.TOKENS || {}).join(', ')})`, 'treasure');
        if (key) this.runLastResort({ type: 'createToken', playerSeat: this.lastResortSeat(selected), tokenKey: key, count: 1 });
      };
      tokenGrid.appendChild(anyToken);
      const custom = el('button', 'pbtn', '\u270F\uFE0F Custom P/T token\u2026');
      custom.onclick = () => {
        const spec = window.prompt('Format: 4/4 Angel flying', '2/2 Zombie');
        if (!spec) return;
        const match = /^(\d+)\/(\d+)\s+(.+?)(?:\s+(flying|vigilance|haste|trample|lifelink|deathtouch|reach|menace))?$/.exec(spec.trim());
        if (!match) { this.toast('Use: 2/2 Name [keyword]'); return; }
        this.runLastResort({ type: 'createToken', playerSeat: this.lastResortSeat(selected), count: 1,
          custom: { power: Number(match[1]), toughness: Number(match[2]), name: match[3], keywords: match[4] ? [match[4]] : [] } });
      };
      tokenGrid.appendChild(custom);
      const permanent = el('button', 'pbtn', '\u2795 Add known permanent\u2026');
      permanent.onclick = () => {
        const name = window.prompt('Exact card name to add to the battlefield', 'Sol Ring');
        if (name) this.runLastResort({ type: 'addPermanent', playerSeat: this.lastResortSeat(selected), name });
      };
      tokenGrid.appendChild(permanent);
      sheet.appendChild(tokenGrid);

      const foot = el('div', 'lastresortfoot');
      const hide = el('button', 'pbtn', 'Close toolbox \u00B7 keep paused');
      hide.onclick = () => { this.showJudge = false; this.render(); };
      const resume = el('button', 'pbtn primary', 'Finish recovery & resume \u25B6');
      resume.dataset.testid = 'finish-last-resort';
      resume.onclick = () => this.setLastResortActive(false);
      foot.append(hide, resume);
      sheet.appendChild(foot);
      return ov;
    }

    renderHelp(g) {
      const ov = el('div', 'overlay');
      ov.onclick = (e) => { if (e.target === ov) { this.showHelp = false; this.render(); } };
      const m = el('div', 'sheet tall');
      ov.appendChild(m);
      const head = el('div', 'sheettitlebar');
      head.appendChild(el('div', 'mtitle', '❓ How to play'));
      const dismiss = el('button', 'sheetclose', '×');
      dismiss.type = 'button';
      dismiss.setAttribute('aria-label', 'Close help');
      dismiss.title = 'Close help';
      dismiss.onclick = () => { this.showHelp = false; this.render(); };
      head.appendChild(dismiss);
      m.appendChild(head);
      m.appendChild(el('div', 'helptext', `
<div class="shortcutguide"><span><kbd>⌘K / Ctrl+K</kbd> Find cards & commands</span><span><kbd>/</kbd> Open search</span><span><kbd>?</kbd> This guide</span><span><kbd>R</kbd> Hold priority</span><span><kbd>V</kbd> Table compass</span><span><kbd>Space</kbd> Proceed</span><span><kbd>Esc</kbd> Close panel</span></div>
<b>🎴 Playing cards:</b> select a card in your hand to open its available actions, such as Cast, Play land, or Cycling. Cards with a <span style="color:#5aa860">green frame</span> can be played now. The <b>✨/🖐 MANA</b> button switches between automatic payment and choosing exact mana sources.<br><br>
<b>👑 Commander:</b> your commander stays in the COMMAND ZONE above your hand until cast. Select it, then choose Cast. When it dies, you may return it to the command zone; each recast adds {2} commander tax.<br><br>
<b>⚙️ Abilities and tokens:</b> a permanent with a ⚙️ badge has an available activated ability. Select it, then choose an action such as creating Food, equipping, or crewing.<br><br>
<b>⚔️ Attacking:</b> during combat, select one of your creatures, then choose the player, planeswalker or Battle it attacks. Every declared combat gets a review and waits for <b>Proceed</b>, even when you are not being attacked. <b>🛡️ Blocking:</b> click an attacker first, then one of your blockers.<br><br>
<b>🎯 Targets:</b> legal targets <span style="color:#e8c05a">glow gold</span>. Choose a card or an opponent panel.<br><br>
<b>Opponents:</b> select a name or the info button for a public overview. Use the expand button to focus a battlefield. Hand and library counts stay visible; graveyard, exile and command zones open for inspection.<br><br>
<b>⚡ Instants and priority:</b> <b>Combat responses + before my turn</b> is the default. It waits when you have a legal response during combat or the end step immediately before your turn; empty windows pass automatically. Opposing nonland cards still wait for <b>Proceed</b>. Change the profile under <b>MENU → Priority stops</b>.<br>
<b>🃏 Manifest and cloak:</b> a face-down permanent is a real hidden 2/2 card, not a token. You may inspect your own card and turn a creature face up when legal. Cloak also grants ward {2}.<br>
<b>🖐️ HOLD (R key):</b> arm HOLD whenever you want the game to stop at your next priority window.<br>
<b>🐢 Speed:</b> ▶️/🐢/⏩ changes bot pacing. A red spotlight clearly shows actions that target you, attack you, or block your attack.<br>
Sorceries and creatures can normally be cast only during your main phase. Instants and cards with flash can be cast whenever you have priority.`));
      const close = el('button', 'pbtn primary wide', 'Got it! ▶');
      close.onclick = () => { this.showHelp = false; this.render(); };
      m.appendChild(close);
      return ov;
    }

    renderStopSettings(g) {
      const ov = el('div', 'overlay dark stopoverlay');
      ov.onclick = e => { if (e.target === ov) { this.showStops = false; this.render(); } };
      const m = el('div', 'modal stopmodal');
      ov.appendChild(m);
      m.appendChild(el('div', 'mtitle', 'Priority stops'));
      m.appendChild(el('div', 'stopintro', 'Opposing nonland cards always appear on the action stage. Choose any additional empty priority windows here.'));
      const list = el('div', 'stopprofiles');
      for (const mode of MTG.PRIO_MODES) {
        const selected = mode.key === this.prioMode;
        const row = el('button', 'stopprofile' + (selected ? ' selected' : ''));
        row.innerHTML = `<span class="stopicon">${mode.icon}</span><span><b>${esc(mode.label)}</b><small>${esc(mode.desc)}</small></span><i>${selected ? 'ACTIVE' : ''}</i>`;
        row.onclick = () => {
          this.prioMode = mode.key;
          localStorage.setItem('mtgStopProfile', mode.key);
          MTG.captureAccountSideAction?.({ type: 'settings', prioMode: this.prioMode });
          this.showStops = false;
          this.toast(`${mode.icon} Stops: ${mode.label}`);
          this.render();
        };
        list.appendChild(row);
      }
      m.appendChild(list);
      const close = el('button', 'pbtn wide', 'Close');
      close.onclick = () => { this.showStops = false; this.render(); };
      m.appendChild(close);
      return ov;
    }

    // Shown once the human seat is out while the table is still playing.
    renderEliminated(g) {
      const ov = el('div', 'overlay dark');
      const m = el('div', 'modal wide matchrecap');
      const alive = g.players.filter(player => !player.lost);
      const cause = g.log.filter(entry => entry.cls === 'lose').slice(-1)[0];
      m.appendChild(el('div', 'recaphead', `
        <span>ELIMINATED</span>
        <div class="gameover">You are out of this game.</div>
        <p>${g.turnNo} turns · ${alive.length} player${alive.length === 1 ? '' : 's'} still at the table</p>
        ${cause ? `<p>${esc(cause.msg)}</p>` : ''}`));
      if (this.turnTrial) m.appendChild(U.trialRecap(this,g));
      if (this.soloResult) m.appendChild(U.soloAdventureRecap(this));
      const standings = el('div', 'recapstandings');
      U.tableStandings(g).forEach(({player,turn}) => {
        standings.appendChild(el('div', player.lost ? 'eliminated' : '',
          `<i>${turn ? 'T'+turn : player.lost ? '×' : '·'}</i><span><b>${esc(player.name)}</b><small>${esc(player.deckName || '')}</small></span><strong>${player.life}<small>LIFE</small></strong>`));
      });
      m.appendChild(standings);
      const actions = el('div', 'recapactions');
      if (this.turnPractice) {
        const back = el('button', 'pbtn primary', 'Back to recording');
        back.onclick = () => location.assign('?replay='+encodeURIComponent(this.turnPractice.link));
        actions.appendChild(back);
      } else {
        const lost = el('button', 'pbtn primary', 'I lost');
        lost.onclick = () => this.leaveAsLoss(lost);
        actions.appendChild(lost);
      }
      const watch = el('button', 'pbtn', 'Keep watching');
      watch.onclick = () => { this.eliminationDismissed = true; this.render(); };
      actions.appendChild(watch);
      const log = el('button', 'pbtn', 'View full log');
      log.onclick = () => { this.showLog = true; ov.remove(); this.render(); };
      actions.appendChild(log);
      const timeline = el('button', 'pbtn', this.turnPractice ? 'Compare runs' : 'Match timeline');
      timeline.onclick = () => U.openMatchTimeline(this);
      actions.appendChild(timeline);
      m.appendChild(actions);
      ov.appendChild(m);
      return ov;
    }

    // The story of the match for its last screen: who went out, when and why,
    // and who won. The last few lines of the log said neither. The places
    // left go to the latest attacks, damage and arrivals, in table order.
    matchHighlights(g, limit = 6) {
      const story = g.log.filter(entry => entry.cls === 'lose' || entry.cls === 'win').slice(-limit);
      const rest = g.log.filter(entry => ['combat', 'dmg', 'monarch', 'arrival'].includes(entry.cls));
      // slice(-0) would take every line: count the places from the front.
      const room = Math.max(0, limit - story.length);
      const chosen = new Set(story.concat(rest.slice(rest.length - Math.min(room, rest.length))));
      return g.log.filter(entry => chosen.has(entry));
    }

    // Records the completed loss on the profile, then leaves for the profile
    // view. Falls back to the ordinary exit when no account game is running.
    async leaveAsLoss(button) {
      if (this.leavingAsLoss) return;
      this.leavingAsLoss = true;
      if (button) { button.disabled = true; button.textContent = 'Leaving…'; }
      try {
        if (typeof MTG.leaveAsLoss === 'function' && await MTG.leaveAsLoss()) return;
        if (typeof MTG.exitToMainMenu === 'function') MTG.exitToMainMenu();
        else location.reload();
      } catch (error) {
        console.error(error);
        this.leavingAsLoss = false;
        if (button) { button.disabled = false; button.textContent = 'I lost'; }
        this.toast('Could not leave the table. Try again.');
      }
    }

    // The match's last screen: who won, under the winner's commander, the
    // table's final standing and how the match went.
    renderGameOver(g) {
      const ov = el('div', 'overlay dark matchrecapov');
      const won = g.winner === this.me;
      const m = el('div', 'modal wide matchrecap' + (won ? ' won' : g.winner ? ' lost' : ''));
      const alive = g.players.filter(player => !player.lost);
      const moments = this.matchHighlights(g);
      // Commander identity is public; the art is the same Scryfall crop the seats use.
      const artOf = player => {
        if (this.standardMatch) return './assets/mana/' + (player.deck.colors?.[0] || 'C') + '.svg';
        const commander = (player.commanders && player.commanders[0]) || (player.command && player.command[0]);
        const name = commander && U.publicLeaderName(commander);
        return name && name!=='Commander' ? MTG.cardImageURL(name, 'art') : '';
      };
      const head = el('header', 'recaphead');
      const winnerArt = g.winner && !this.standardMatch ? artOf(g.winner) : '';
      if (winnerArt) head.appendChild(el('div', 'recapart', `<img src="${escAttr(winnerArt)}" alt="" onerror="MTG.imgFail(this)">`));
      head.appendChild(el('div', 'recaptitle', `
        <span>${this.turnPractice ? 'PRACTICE · ' : ''}${won ? 'VICTORY' : g.winner ? 'DEFEAT' : 'MATCH COMPLETE'}</span>
        <div class="gameover">${won ? 'You held the table.' : `${g.winner ? esc(g.winner.name) + ' wins.' : 'Game over.'}`}</div>
        <p>${g.turnNo} turns · ${g.players.length} players · ${alive.length} survivor${alive.length === 1 ? '' : 's'}</p>`));
      m.appendChild(head);
      if (this.turnTrial) m.appendChild(U.trialRecap(this,g));
      if (this.soloResult) m.appendChild(U.soloAdventureRecap(this));
      if (this.soloRewards && !this.liveSession && !this.diagnosticReplay && !g.onlinePresentation) {
        m.appendChild(U.renderSoloRewardSummary(this));
      }
      const standings = el('div', 'recapstandings');
      standings.setAttribute('role', 'list');
      standings.setAttribute('aria-label', 'Final standings');
      U.tableStandings(g).forEach(({player,turn,place},index) => {
        const art = artOf(player);
        const status = player === g.winner ? 'Winner' : player.lost ? (turn ? 'Out · T'+turn : 'Eliminated') : 'Survivor';
        const row = el('div', player === g.winner ? 'winner' : player.lost ? 'eliminated' : '',
          `<i>${place || '–'}</i>${art ? `<img src="${escAttr(art)}" alt="" loading="lazy" onerror="MTG.imgFail(this)">` : '<em></em>'}` +
          `<span><b>${esc(player === this.me && !/^you$/i.test(player.name) ? `${player.name} (you)` : player.name)}</b><small>${esc(player.deckName || '')}</small></span>` +
          `<u>${status}</u><strong>${player.life}<small>LIFE</small></strong>`);
        row.setAttribute('role', 'listitem');
        row.style.setProperty('--place', String(index));
        standings.appendChild(row);
      });
      m.appendChild(standings);
      const reel = U.hasBoardReplay(g) && U.recapReplay(this);
      const highlights = el('section', 'recaphighlights');
      highlights.innerHTML = `<small>PUBLIC MATCH HIGHLIGHTS</small>${moments.length
        ? `<ol>${moments.map(entry => `<li${['lose', 'win'].includes(entry.cls) ? ` class="${entry.cls}"` : ''}><span>T${entry.t}</span><div>${esc(entry.msg)}</div></li>`).join('')}</ol>`
        : '<p>The complete public sequence is available in the game log.</p>'}`;
      if (reel) {
        const breakdown = el('div','recap-breakdown');
        breakdown.append(reel,highlights);
        m.appendChild(breakdown);
      } else m.appendChild(highlights);
      const actions = el('div', 'recapactions');
      if (this.standardMatch) {
        U.standardRecap(this, head, actions);
      } else if (typeof MTG.rematchLastGame === 'function') {
        const rematch = el('button', 'pbtn primary', this.turnPractice ? 'Retry turn '+this.turnPractice.turn : 'Rematch same pod');
        rematch.onclick = () => MTG.rematchLastGame();
        actions.appendChild(rematch);
      }
      const setup = el('button', 'pbtn', this.turnPractice ? 'Back to recording' : 'Main menu');
      setup.onclick = () => this.turnPractice ? location.assign('?replay='+encodeURIComponent(this.turnPractice.link)) : typeof MTG.exitToMainMenu === 'function' ? MTG.exitToMainMenu() : location.reload();
      if (!this.standardMatch) actions.appendChild(setup);
      const log = el('button', 'pbtn', 'View full log');
      log.onclick = () => { this.showLog = true; ov.remove(); this.render(); };
      actions.appendChild(log);
      const timeline = el('button', 'pbtn', this.turnPractice ? 'Compare runs' : 'Match timeline');
      timeline.onclick = () => U.openMatchTimeline(this);
      actions.appendChild(timeline);
      if (U.challengeFriend && !this.liveSession && !this.standardMatch && !this.diagnosticReplay &&
          (this.dailyDate || this.quickCode || this.turnTrial)) {
        const options=this.turnTrial
          ? {trial:this.turnTrial.deck,won:this.trialOutcome?.achieved}
          : {date:this.dailyDate,code:this.quickCode,won:g.winner===this.me,turns:g.turnNo,publish:!this.temporary};
        const share=el('button','pbtn','Challenge a friend');
        share.onclick=()=>U.challengeFriend(options);
        actions.appendChild(share);
        const mini=el('button','recap-result');
        mini.setAttribute('aria-label','Open result card');
        const canvas=document.createElement('canvas');
        canvas.setAttribute('role','img');
        mini.append(canvas);mini.onclick=share.onclick;
        m.append(mini);
        U.resultCard?.(canvas,options).catch(()=>mini.remove());
      }
      if (U.openReplayStudio) {
        const studio=el('button','pbtn','Replay Studio');
        studio.onclick=()=>U.openReplayStudio(g);
        actions.appendChild(studio);
      }
      if (this.coachNotes?.length && !this.liveSession) {
        const review=el('details','recap-coach');
        review.append(el('summary','','Solo Coach · review decisions'));
        for (const note of this.coachNotes) review.append(el('p','', 'Turn '+note.turn+' · '+esc(note.text)));
        m.append(review);
      }
      if (!this.standardMatch && globalThis.MTGAccount?.user) {
        const profile = el('button', 'pbtn', 'Profile & stats');
        profile.onclick = () => globalThis.MTGAccount.open('profile');
        actions.appendChild(profile);
      }
      m.appendChild(actions);
      ov.appendChild(m);
      return ov;
    }

    renderFatalRecovery(g) {
      const ov = el('div', 'overlay dark fatalrecoveryov');
      const m = el('div', 'modal fatalrecovery');
      m.appendChild(el('div', 'mtitle', 'The game has stopped'));
      m.appendChild(el('p', 'fatalcopy', `The current action failed. ${esc(this.fatalError.message)}`));
      const actions = el('div', 'fatalactions');
      if (g) {
        const debug = el('button', 'pbtn primary', 'Download debug snapshot');
        debug.onclick = () => this.downloadDebugSnapshot(g);
        actions.appendChild(debug);
      }
      const setup = el('button', 'pbtn', 'Main menu');
      setup.onclick = () => typeof MTG.exitToMainMenu === 'function' ? MTG.exitToMainMenu() : location.reload();
      actions.appendChild(setup);
      m.appendChild(actions);
      ov.appendChild(m);
      return ov;
    }

    toast(msg) {
      document.querySelectorAll('.toastmsg').forEach(node => node.remove());
      const t = el('div', 'toastmsg', esc(msg));
      U.iconizeLead?.(t);
      document.body.appendChild(t);
      setTimeout(() => t.remove(), 2500);
    }

    clearPersonaReactions() {
      clearTimeout(this.personaReactionDelayTimer);
      clearTimeout(this.personaReactionTimer);
      this.personaReactionDelayTimer = null;
      this.personaReactionTimer = null;
      this.personaReactionQueue = [];
      this.activePersonaReaction = null;
      this.personaReactionNode = null;
      document.querySelectorAll('.personareaction').forEach(node => node.remove());
    }

    showPersonaReaction(reaction) {
      if (!reaction || !reaction.comment || !reaction.portrait || this.game && this.game.gameOver) return;
      this.personaReactionQueue.push(reaction);
      this.playNextPersonaReaction();
    }

    playNextPersonaReaction() {
      if (this.activePersonaReaction || this.personaReactionDelayTimer || !this.personaReactionQueue.length) return;
      const reaction = this.personaReactionQueue.shift();
      this.personaReactionDelayTimer = setTimeout(() => {
        this.personaReactionDelayTimer = null;
        if (this.game && this.game.gameOver) {
          this.personaReactionQueue = [];
          return;
        }
        document.querySelectorAll('.personareaction').forEach(node => node.remove());
        const notice = el('div', `personareaction style-${reaction.style}`);
        notice.dataset.style = reaction.style;
        notice.dataset.moment = reaction.moment;
        notice.dataset.playerId = String(reaction.playerId);
        notice.setAttribute('role', 'status');
        notice.setAttribute('aria-live', 'polite');
        notice.setAttribute('aria-label', `${reaction.personaName}: ${reaction.comment}`);

        const portrait = el('div', 'personareactionportrait');
        const image = document.createElement('img');
        image.src = reaction.portrait;
        image.alt = reaction.personaName;
        image.onerror = event => MTG.imgFail(event.currentTarget);
        portrait.appendChild(image);
        portrait.appendChild(el('span', '', esc(reaction.archetype || 'Signature AI')));

        const copy = el('div', 'personareactioncopy');
        copy.appendChild(el('small', '', `SIGNATURE AI · ${esc(reaction.label || 'PLAY')}`));
        copy.appendChild(el('b', '', esc(reaction.personaName)));
        copy.appendChild(el('p', '', `“${esc(reaction.comment)}”`));
        copy.appendChild(el('em', '', `${esc(reaction.tableName || '')}${reaction.detail ? ` · ${esc(reaction.detail)}` : ''}`));
        notice.appendChild(portrait);
        notice.appendChild(copy);
        notice.appendChild(el('i', 'personareactionflare'));
        document.body.appendChild(notice);
        this.activePersonaReaction = reaction;
        this.personaReactionNode = notice;

        this.personaReactionTimer = setTimeout(() => {
          this.personaReactionTimer = null;
          notice.classList.add('leaving');
          setTimeout(() => {
            if (notice.isConnected) notice.remove();
            if (this.personaReactionNode === notice) this.personaReactionNode = null;
            if (this.activePersonaReaction === reaction) this.activePersonaReaction = null;
            setTimeout(() => this.playNextPersonaReaction(), 140);
          }, 280);
        }, Math.max(1600, Number(reaction.duration) || 3200));
      }, Math.max(0, Number(reaction.delay) || 0));
    }

    gameEffectLayer() {
      let layer = document.querySelector('.gamefxlayer');
      if (!layer) {
        layer = el('div', 'gamefxlayer');
        layer.setAttribute('aria-hidden', 'true');
        document.body.appendChild(layer);
      }
      return layer;
    }

    // Efekti žive u fiksnom .gamefxlayer unutar zoomovanog body-ja: koordinate iz
    // getBoundingClientRect() i window.inner* su viewport pikseli i dijele se
    // zoomom prije upisa u left/top/width/height (v. viewportZoom).
    fxRect(node) {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      const z = this.viewportZoom(this.gameEffectLayer());
      return { left: r.left / z, top: r.top / z, width: r.width / z, height: r.height / z };
    }

    // A tapped card's screen rectangle includes the corners of the rotation.
    // Keep its centre, but size upright artwork from the untransformed box.
    // offsetWidth/Height are already in layout pixels, even on a zoomed table.
    fxCardBox(node, rect = this.fxRect(node)) {
      if (!rect || !node?.offsetWidth || !node.offsetHeight) return rect;
      const width = node.offsetWidth, height = node.offsetHeight;
      return {left: rect.left + (rect.width - width) / 2,
        top: rect.top + (rect.height - height) / 2, width, height};
    }

    fxViewport() {
      const z = this.viewportZoom(this.gameEffectLayer());
      return { width: window.innerWidth / z, height: window.innerHeight / z };
    }

    fxShown(node) {
      if (!node || node.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
      const r = node.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
    }

    gameEffectPlayerAnchor(player) {
      if (!player) return null;
      const root = document.querySelector(`[data-player-id="${player.idx}"]`);
      const anchor = root && (root.querySelector('.opplife,.melife') || root);
      const shown = node => this.fxShown(node);
      if (shown(anchor)) return anchor;
      // A phone may show another view (Combat, Stack): a hidden seat would put
      // the damage number in the corner. Use a visible stand-in for the player.
      const standIns = [`.ct-seat[data-focus-player="${player.idx}"]`,
        ...(player === this.me ? ['.ct-mobile-combat-life', '.ct-player-head .melife'] : []),
        `.ct-mobile-combat-assignment[data-defender-player="${player.idx}"]`];
      for (const selector of standIns) for (const node of document.querySelectorAll(selector)) if (shown(node)) return node;
      return anchor;
    }

    gameEffectCardAnchor(card) {
      if (!card) return null;
      // The battlefield remains mounted behind the phone's Combat tab. Use a
      // visible public card, never a hidden duplicate with a zero-size box.
      const cards = document.querySelectorAll(`.mini[data-iid="${card.iid}"], .ct-mobile-combat-card[data-iid="${card.iid}"]`);
      return [...cards].find(node => {
        if (node.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 &&
          rect.top < window.innerHeight && rect.left < window.innerWidth;
      }) || null;
    }

    // The phone's Combat view anchors a whole row (art, name, stats). Effects
    // that show a card use only its picture, at the picture's place and size.
    gameEffectCardArt(node) {
      return node?.classList?.contains('ct-mobile-combat-card') ? node.querySelector('.ct-mobile-combat-art') || node : node;
    }

    gameEffectDestination(event) {
      const owner = event.toPlayer || event.card && event.card.owner;
      if (owner === this.me) {
        const zone = event.toZone === 'hand' ? document.querySelector('.handwrap,.handrow')
          : ['graveyard', 'exile'].includes(event.toZone) ? document.querySelector(`.meinfo .zbtn[data-z="${event.toZone}"]`)
          : event.toZone === 'library' ? document.querySelector('.meinfo .zbtn[data-z="library-top"]')
          // Your commander returns to its dock beside your hand.
          : event.toZone === 'command' ? document.querySelector(`.ct-commander-card[data-iid="${event.card ? event.card.iid : ''}"]`) ||
            document.querySelector('.ct-commander-dock, .meinfo') : null;
        // A phone's Combat or Stack view hides the zones: a hidden pile has
        // no box and the card would fly to the screen's corner.
        if (this.fxShown(zone)) return zone;
      } else if (Number.isInteger(owner?.idx) && ['graveyard', 'exile', 'hand', 'library'].includes(event.toZone)) {
        const zone = document.querySelector(`#game .opprow[data-player-id="${owner.idx}"] .zonecounter[data-z="${event.toZone}"]`);
        if (this.fxShown(zone)) return zone;
      }
      return this.gameEffectPlayerAnchor(owner) || document.querySelector('#game');
    }

    showDamageEffect(event) {
      const amount = Number(event.amount);
      if (!(amount > 0) || !Number.isFinite(amount) || this.accountReplay || this.game?._simulation || document.hidden) return;
      const target = event.targetCard || event.targetPlayer || event.target;
      const targetNode = event.targetKind === 'player'
        ? this.gameEffectPlayerAnchor(target)
        : this.gameEffectCardArt(this.gameEffectCardAnchor(target));
      // A blocker scrolled out of the phone's Combat list has no place on
      // screen; its hit is not drawn in the middle of the view. Its row
      // shows the marked damage.
      if (event.combat && event.targetKind !== 'player' && !targetNode) return;
      const layer = this.gameEffectLayer();
      const rect = this.fxShown(targetNode) ? this.fxRect(targetNode) : null;
      const vp = this.fxViewport();
      const x = rect ? rect.left + rect.width / 2 : vp.width / 2;
      const y = rect ? rect.top + rect.height / 2 : vp.height / 2;
      const combatStep = event.combatStep === 'first' ? 'FIRST STRIKE' : 'COMBAT';
      const calm = this.reducedMotion || document.body.classList.contains('reduced-motion') ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches || this.game?.speedFactor === 0 ||
        (!!event.combat && this.combatAnimationEnabled === false);
      // Combat damage is one simultaneous event; its hits are shown one after
      // another so each attacker and blocker can be followed.
      // While attackers charge on the table (action-effects.js) the hits land
      // with them, closer together, and the charging copy is the motion.
      const charging = event.combat && !!document.querySelector('.actionfx-charge');
      const spacing = charging ? 40 : 110;
      const delay = event.combat && !calm ? Math.min(spacing * 6, Math.max(0, Number(event.combatIndex) || 0) * spacing) : 0;
      const later = (callback, ms = 0) => setTimeout(callback, delay + ms);
      // Several hits on one player land close together: fan their numbers out
      // around the life total instead of stacking them on one spot.
      let fan = 0;
      if (event.targetKind === 'player' && target) {
        const at = performance.now() + delay, last = (this.playerHitFan ||= new Map()).get(target.idx);
        fan = last && Math.abs(at - last.at) < 700 ? last.n + 1 : 0;
        this.playerHitFan.set(target.idx, {at, n: fan});
        if (!calm && !event.infect) {
          const hit = (this.lifeHits ||= new Map()).get(target.idx);
          this.lifeHits.set(target.idx, {at, amount: hit && at - hit.at < 1200 ? hit.amount + amount : amount});
        }
      }
      const [fanX, fanY] = [[0, 0], [-34, 8], [34, 8], [-17, 26], [17, 26]][fan % 5];
      const hitX = Math.max(36, Math.min(vp.width - 36, x + fanX)), hitY = y + fanY;
      // Impact tiers scale the number, the ring and the camera with the hit.
      // A blow that empties a life total is announced as lethal.
      const tier = amount >= 10 ? 'huge' : amount >= 5 ? 'big' : amount >= 3 ? 'mid' : 'low';
      const lethal = event.targetKind === 'player' && target && typeof target.life === 'number' && target.life <= 0 && amount > 0;
      const impact = el('div', `gamefx-impact ${event.targetKind || 'permanent'}${event.combat ? ' combat' : ''} tier-${tier}${lethal ? ' lethal' : ''}`,
        `<i></i><i></i><i></i><span></span><strong>−${amount}</strong><small>${lethal ? 'LETHAL' : event.combat ? combatStep : 'DAMAGE'}</small>`);
      impact.style.left = `${hitX}px`;
      impact.style.top = `${hitY}px`;
      impact.style.setProperty('--combat-delay', `${delay}ms`);
      if (event.infect && event.targetKind === 'player') {
        impact.querySelector('strong').textContent = String(amount);
        impact.querySelector('small').textContent = 'INFECT';
      }
      const heavy = tier === 'big' || tier === 'huge' || lethal;
      const sourceNode = !calm && this.gameEffectCardArt(this.gameEffectCardAnchor(event.source));
      const sourceRect = this.fxRect(sourceNode);
      const staged = (heavy || calm || (event.combat && event.targetKind === 'player')) && U.stageDamageImpact?.(this, event, impact,
        { vp, rect, sourceRect, x, y, hitX, hitY, amount, delay, charging, calm, lethal, fan });
      layer.appendChild(impact);
      later(() => impact.remove(), staged || 940);
      later(() => { if (layer && !layer.children.length) layer.remove(); }, (staged || 940) + 80);
      if (calm) return;
      if (heavy && !staged) {
        const gameRoot = document.querySelector('#game');
        if (gameRoot) later(() => {
          gameRoot.classList.remove('fx-hit-big', 'fx-hit-huge');
          void gameRoot.offsetWidth;
          gameRoot.classList.add(tier === 'huge' || lethal ? 'fx-hit-huge' : 'fx-hit-big');
          setTimeout(() => gameRoot.classList.remove('fx-hit-big', 'fx-hit-huge'), 640);
        });
        if (event.targetKind === 'player') later(() => {
          const veil = el('div', `gamefx-vignette${lethal ? ' lethal' : ''}${target === this.me ? ' mine' : ''}`);
          layer.appendChild(veil);
          setTimeout(() => veil.remove(), lethal ? 1100 : 780);
        });
      }
      // The phone's Combat view rebuilds its life line on each render; the hit
      // is marked there by markLifeHit, at this render and the next ones.
      const combatLife = targetNode?.classList.contains('ct-mobile-combat-life');
      if (combatLife) later(() => {
        const node = document.querySelector('.ct-mobile-combat-life');
        if (!node) return;
        node.classList.remove('fx-life-hit'); node.querySelector('.fx-life-delta')?.remove();
        void node.offsetWidth;
        this.markLifeHit(node, target);
      });
      else if (targetNode) later(() => {
        targetNode.classList.remove('fx-damage-target');
        void targetNode.offsetWidth;
        targetNode.classList.add('fx-damage-target');
        setTimeout(() => targetNode.classList.remove('fx-damage-target'), 620);
      });
      if (sourceRect && !charging && !staged) {
        const sx = sourceRect.left + sourceRect.width / 2, sy = sourceRect.top + sourceRect.height / 2;
        const dx = x - sx, dy = y - sy;
        const line = el('div', event.combat ? `gamefx-combattrail step-${event.combatStep || 'normal'}` : 'gamefx-damageline');
        line.style.left = `${sx}px`; line.style.top = `${sy}px`;
        line.style.width = `${Math.max(12, Math.hypot(dx, dy))}px`;
        line.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
        line.style.animationDelay = `${delay}ms`;
        layer.appendChild(line);
        if (event.combat) {
          const ghost = el('div', `gamefx-combatghost step-${event.combatStep || 'normal'}`);
          // The phone's Combat view anchors a whole row; only its art lunges.
          const art = this.gameEffectCardArt(sourceNode), artRect = this.fxCardBox(art) || sourceRect;
          const travel = Math.min(.2, 52 / Math.max(1, Math.hypot(dx, dy)));
          ghost.appendChild(art.cloneNode(true));
          ghost.style.left = `${artRect.left}px`; ghost.style.top = `${artRect.top}px`;
          ghost.style.width = `${artRect.width}px`; ghost.style.height = `${artRect.height}px`;
          ghost.style.setProperty('--combat-x', `${dx * travel}px`);
          ghost.style.setProperty('--combat-y', `${dy * travel}px`);
          ghost.style.animationDelay = `${delay}ms`;
          layer.appendChild(ghost);
          later(() => {
            sourceNode.classList.remove('fx-combat-source');
            void sourceNode.offsetWidth;
            sourceNode.classList.add('fx-combat-source');
            document.querySelector('#game')?.classList.remove('fx-combat-camera');
            void document.querySelector('#game')?.offsetWidth;
            document.querySelector('#game')?.classList.add('fx-combat-camera');
          });
          later(() => { ghost.remove(); sourceNode.classList.remove('fx-combat-source'); }, 620);
          later(() => document.querySelector('#game')?.classList.remove('fx-combat-camera'), 430);
        }
        later(() => line.remove(), event.combat ? 640 : 520);
      }
    }

    // A player's recent combat hit, kept across renders: the life total flashes
    // and shows what it lost. Damage then shows on the number itself.
    markLifeHit(node, player) {
      const hit = player && this.lifeHits?.get(player.idx);
      if (!node || !hit || this.reducedMotion || document.body.classList.contains('reduced-motion')) return;
      const elapsed = performance.now() - hit.at;
      if (elapsed > 900 || elapsed < -1500) return;
      node.classList.add('fx-life-hit');
      node.style.animationDelay = `${-elapsed}ms`;
      const delta = el('b', 'fx-life-delta', `−${hit.amount}`);
      delta.setAttribute('aria-hidden', 'true');
      delta.style.animationDelay = `${-elapsed}ms`;
      node.append(delta);
    }

    // What a spell or ability did to another player's card that it took off
    // the battlefield. The engine sends the resolving source with the move,
    // and whether the card was destroyed or sacrificed (engine.js, move). A
    // Treasure or a Clue spent on the way is a payment, not a removal.
    removalOf(event) {
      const card = event.card;
      if (!card || event.fromZone !== 'battlefield' || !(event.name || event.source || event.player)) return null;
      // What a player's own effect does to their own card (a bounce land's
      // return, a sacrifice of their own) is not a removal: it leaves as before.
      if (event.player && (event.fromPlayer || event.toPlayer || card.owner) === event.player) return null;
      const types = card.cur?.types || card.def?.types || card.types || [];
      if (event.cause === 'sacrifice' && card.isToken && types.includes('Artifact') && !types.includes('Creature')) return null;
      const verb = event.cause === 'sacrifice' ? 'SACRIFICED' : event.cause === 'destroy' ? 'DESTROYED'
        : event.toZone === 'exile' ? 'EXILED' : event.toZone === 'hand' ? 'RETURNED TO HAND'
        : event.toZone === 'library' ? 'PUT INTO LIBRARY' : event.toZone === 'command' ? 'TO THE COMMAND ZONE'
        : event.toZone === 'graveyard' ? types.includes('Creature') ? 'DIED' : 'TO THE GRAVEYARD' : 'LEFT PLAY';
      const mode = event.toZone === 'exile' ? 'void' : ['hand', 'library', 'command'].includes(event.toZone) && !event.cause ? 'lift' : 'cut';
      const sourceName = event.source?.faceDown ? 'A face-down card' : event.name || event.source?.name || '';
      return {verb, mode, name: card.faceDown ? 'Face-down card' : event.cardName || card.name,
        by: [sourceName, event.player?.name].filter(Boolean).join(' · ')};
    }

    // The plate that says what happened: the verb, the card, then what did it
    // and whose it was. Beside the card when the card is on screen; with the
    // card's picture in the upper part of the screen when it is not (a phone
    // on another view, a board that is not shown).
    removalPlate(layer, removal, at, card) {
      const plate = el('div', `removalfx-plate mode-${removal.mode}${card ? ' withcard' : ''}`,
        `${card ? `<span class="removalfx-art">${cardArtHTML(card)}<i></i></span>` : ''}` +
        `<span class="removalfx-copy"><small>${esc(removal.verb)}</small><b>${esc(removal.name)}</b>${removal.by ? `<em>${esc(removal.by)}</em>` : ''}</span>`);
      const vp = this.fxViewport();
      if (at) {
        // Above the card; under it when the card is near the top of the screen.
        const above = at.top >= 96;
        plate.classList.add(above ? 'above' : 'below');
        plate.style.left = `${Math.max(126, Math.min(vp.width - 126, at.left + at.width / 2))}px`;
        plate.style.top = `${above ? at.top - 8 : at.top + at.height + 8}px`;
      } else {
        // Several at once (two targets) sit under each other.
        const shown = layer.querySelectorAll('.removalfx-plate.withcard').length;
        plate.style.left = `${vp.width / 2}px`;
        plate.style.top = `${Math.round(vp.height * .24) + Math.min(shown, 3) * 84}px`;
      }
      layer.appendChild(plate);
      if (at) {
        // One spell, two cards side by side: the second plate goes under its
        // card, a third one further down, so each can be read.
        const covered = () => {
          const box = plate.getBoundingClientRect();
          return [...layer.querySelectorAll('.removalfx-plate')].filter(other => other !== plate).map(other => other.getBoundingClientRect())
            .filter(other => other.left < box.right && box.left < other.right && other.top < box.bottom && box.top < other.bottom).length;
        };
        if (covered() && plate.classList.contains('above')) {
          plate.classList.replace('above', 'below');
          plate.style.top = `${at.top + at.height + 8}px`;
        }
        const still = covered();
        if (still) plate.style.top = `${parseFloat(plate.style.top) + still * (plate.getBoundingClientRect().height / this.viewportZoom(layer) + 6)}px`;
      }
      setTimeout(() => plate.remove(), 1500);
      return plate;
    }

    showZoneMoveEffect(event) {
      const sourceNode = this.gameEffectCardArt(this.gameEffectCardAnchor(event.card));
      const sourceRect = this.fxCardBox(sourceNode);
      const removal = this.removalOf(event);
      if (!sourceRect) {
        if (!removal) return;
        const layer = this.gameEffectLayer();
        this.removalPlate(layer, removal, null, event.card);
        setTimeout(() => { if (layer && !layer.children.length) layer.remove(); }, 1580);
        return;
      }
      const destination = this.gameEffectDestination(event);
      // Without a visible destination the card sinks where it stood.
      const destRect = this.fxShown(destination) ? this.fxRect(destination) : null;
      const endX = destRect ? destRect.left + destRect.width / 2 : sourceRect.left + sourceRect.width / 2;
      const endY = destRect ? destRect.top + destRect.height / 2 : sourceRect.top + sourceRect.height / 2 + 48;
      const layer = this.gameEffectLayer();
      const ghost = el('div', `gamefx-cardghost to-${event.toZone || 'away'}`);
      const clone = sourceNode.cloneNode(true);
      clone.removeAttribute('id');
      ghost.appendChild(clone);
      ghost.style.left = `${sourceRect.left}px`; ghost.style.top = `${sourceRect.top}px`;
      ghost.style.width = `${sourceRect.width}px`; ghost.style.height = `${sourceRect.height}px`;
      ghost.style.setProperty('--fx-x', `${endX - sourceRect.left - sourceRect.width / 2}px`);
      ghost.style.setProperty('--fx-y', `${endY - sourceRect.top - sourceRect.height / 2}px`);
      const zoneLabels = { hand: 'RETURN TO HAND', graveyard: 'GRAVEYARD', exile: 'EXILE', command: 'COMMAND ZONE', library: 'LIBRARY' };
      // In the phone's Combat view the row is gone at once and the next row
      // slides into its place: the label leaves with the card, not over it.
      const travel = sourceNode.classList.contains('ct-mobile-combat-art');
      const badge = el('div', `gamefx-zonebadge to-${event.toZone || 'away'}${travel ? ' travel' : ''}`, zoneLabels[event.toZone] || 'LEAVES PLAY');
      badge.style.left = `${sourceRect.left + sourceRect.width / 2}px`;
      badge.style.top = `${sourceRect.top + sourceRect.height / 2}px`;
      badge.style.setProperty('--fx-x', `${endX - sourceRect.left - sourceRect.width / 2}px`);
      badge.style.setProperty('--fx-y', `${endY - sourceRect.top - sourceRect.height / 2}px`);
      layer.appendChild(ghost);
      // A removal: the card is marked and hit where it stands, then leaves.
      // Its plate names the zone's verb, so the zone badge stays out.
      const hold = removal ? 440 : 0;
      if (removal) {
        ghost.classList.add('struck');
        // The lane closes the gap when the card leaves, not under the hit (motion.js).
        this.removalHoldUntil = performance.now() + hold;
        const strike = el('div', `removalfx mode-${removal.mode}`, '<i class="removalfx-ring"></i><i class="removalfx-flash"></i><i class="removalfx-mark"></i>');
        Object.assign(strike.style, {left: `${sourceRect.left}px`, top: `${sourceRect.top}px`, width: `${sourceRect.width}px`, height: `${sourceRect.height}px`});
        layer.appendChild(strike);
        setTimeout(() => strike.remove(), 760);
        // From the one who did it: the source if it is a permanent on screen,
        // otherwise its controller's seat.
        const origin = this.fxRect(this.gameEffectCardArt(this.gameEffectCardAnchor(event.source))) ||
          (this.fxShown(this.gameEffectPlayerAnchor(event.player)) ? this.fxRect(this.gameEffectPlayerAnchor(event.player)) : null);
        if (origin) {
          const x1 = origin.left + origin.width / 2, y1 = origin.top + origin.height / 2;
          const x2 = sourceRect.left + sourceRect.width / 2, y2 = sourceRect.top + sourceRect.height / 2;
          const length = Math.hypot(x2 - x1, y2 - y1);
          if (length > 24) {
            const beam = el('div', `removalfx-beam mode-${removal.mode}`);
            Object.assign(beam.style, {left: `${x1}px`, top: `${y1}px`, width: `${length}px`});
            beam.style.setProperty('--beam-angle', `${Math.atan2(y2 - y1, x2 - x1)}rad`);
            layer.appendChild(beam);
            setTimeout(() => beam.remove(), 560);
          }
        }
        this.removalPlate(layer, removal, travel ? null : sourceRect, travel ? event.card : null);
      } else layer.appendChild(badge);
      sourceNode.classList.add('fx-zone-leaving');
      setTimeout(() => sourceNode.classList.remove('fx-zone-leaving'), 500 + hold);
      setTimeout(() => { ghost.remove(); badge.remove(); }, 1060 + hold);
      setTimeout(() => { if (layer && !layer.children.length) layer.remove(); }, 1600);
    }

    showCounterspellEffect(event) {
      const card = event.card || event.stackObject && event.stackObject.card;
      const concealed = card?.hidden || card?.faceDown || event.stackObject?.castOpts?.faceDownCast;
      const value = event.audioFacts?.counteredSpellManaValue;
      if (!concealed && Number.isFinite(value) && value >= 6 && U.breakSpell?.(this, event, card)) return;
      U.clearSpellStage?.();
      const stackLabel = event.stackObject && event.stackObject.kind !== 'spell' ? 'ABILITY COUNTERED' : 'SPELL COUNTERED';
      const layer = this.gameEffectLayer();
      layer.querySelectorAll('.gamefx-counterspell').forEach(node => node.remove());
      const fx = el('div', 'gamefx-counterspell', `
        <div class="counterspell-rings" aria-hidden="true"><i></i><i></i><i></i></div>
        ${card && card.name ? cardArtHTML(card, '', concealed) : ''}
        <div class="counterspell-seal">${U.icon('counterspell')}</div>
        <div class="counterspell-copy"><small>STACK UPDATE</small><b>${stackLabel}</b><span>${esc(concealed ? 'Face-down spell' : card && card.name || event.stackObject && event.stackObject.name || 'Stack object')}${event.source && !event.source.faceDown && event.source.name ? ` · by ${esc(event.source.name)}` : ''}</span></div>`);
      if (this.reducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
          this.game?.speedFactor === 0 || this.speed === 'turbo') fx.classList.add('compact');
      layer.appendChild(fx);
      setTimeout(() => fx.remove(), 1480);
      setTimeout(() => { if (layer && !layer.children.length) layer.remove(); }, 1540);
    }

    showKeywordGameEffect(event) {
      // Mass grants (Leonardo: menace, trample and lifelink on every creature)
      // would stack a dozen labels; more than three in one tick collapse into
      // one banner while every affected card still glows.
      if (!this._keywordBuffer) {
        this._keywordBuffer = [];
        setTimeout(() => this.flushKeywordEffects(), 0);
      }
      this._keywordBuffer.push(event);
    }

    flushKeywordEffects() {
      const events = this._keywordBuffer || [];
      this._keywordBuffer = null;
      if (events.length <= 3) {
        for (const event of events) this.showKeywordGameEffectNow(event);
        return;
      }
      const visuals = MTG.KEYWORD_VISUALS || {};
      const keywords = [...new Set(events.map(event => event.keyword))].map(keyword => visuals[keyword] ? visuals[keyword].label : keyword);
      const cards = [...new Set(events.map(event => event.card || event.target).filter(Boolean))];
      const prevented = events.every(event => event.state === 'prevented');
      const layer = this.gameEffectLayer();
      const vp = this.fxViewport();
      const fx = el('div', 'gamefx-keywordgroup',
        `<small>${prevented ? 'DESTROY PREVENTED' : 'KEYWORDS GAINED'} · ${cards.length} ${cards.length === 1 ? 'CREATURE' : 'CREATURES'}</small><b>${esc(keywords.join(' · '))}</b>`);
      fx.style.left = `${vp.width / 2}px`;
      fx.style.top = `${Math.max(120, Math.min(vp.height * 0.4, vp.height - 160))}px`;
      layer.appendChild(fx);
      for (const card of cards) {
        const node = this.gameEffectCardAnchor(card);
        if (!node) continue;
        node.classList.add('fx-keyword-gold');
        setTimeout(() => node.classList.remove('fx-keyword-gold'), 900);
      }
      setTimeout(() => fx.remove(), 1500);
      setTimeout(() => { if (layer && !layer.children.length) layer.remove(); }, 1560);
    }

    showKeywordGameEffectNow(event) {
      const visual = MTG.KEYWORD_VISUALS && MTG.KEYWORD_VISUALS[event.keyword];
      if (!visual) return;
      const target = event.card || event.target;
      const node = this.gameEffectCardAnchor(target);
      const rect = this.fxRect(node);
      const layer = this.gameEffectLayer();
      const fx = el('div', `gamefx-keyword tone-${visual.tone} state-${event.state || 'gained'}`,
        `<i></i><span>${U.icon(visual.icon)}</span><div><small>${event.state === 'prevented' ? 'DESTROY PREVENTED' : 'KEYWORD GAINED'}</small><b>${esc(visual.label)}</b>${target && target.name ? `<em>${esc(target.name)}</em>` : ''}</div>`);
      const vp = this.fxViewport();
      const anchorX = rect ? rect.left + rect.width / 2 : vp.width / 2;
      const anchorY = rect ? rect.top + rect.height / 2 : vp.height / 2;
      fx.style.left = `${Math.max(150, Math.min(vp.width - 150, anchorX))}px`;
      fx.style.top = `${Math.max(70, Math.min(vp.height - 70, anchorY))}px`;
      layer.appendChild(fx);
      if (node) { node.classList.add(`fx-keyword-${visual.tone}`); setTimeout(() => node.classList.remove(`fx-keyword-${visual.tone}`), 900); }
      setTimeout(() => fx.remove(), 1180);
      setTimeout(() => { if (layer && !layer.children.length) layer.remove(); }, 1240);
    }

    showCounterChangeEffect(event) {
      const subject = event.card || event.target;
      const node = subject instanceof MTG.Player ? this.gameEffectPlayerAnchor(subject) : this.gameEffectCardAnchor(subject);
      const rect = this.fxRect(node);
      const layer = this.gameEffectLayer();
      const amount = Math.max(1, Number(event.amount) || 1);
      const counterKind = event.counterKind || '-1/-1';
      const fx = counterKind === '-1/-1'
        ? el('div', 'gamefx-minuscounter', `${U.icon('minus-counter')}<b>−1/−1</b><span>×${amount}</span>`)
        : counterKind === '+1/+1'
          ? el('div', 'gamefx-pluscounter', `<i>+</i><b>+1/+1</b><span>×${amount}</span>`)
          : el('div', 'gamefx-othercounter', `<b>◆ +${amount}</b><span>${esc(String(counterKind).toUpperCase())}</span>`);
      const vp = this.fxViewport();
      fx.style.left = `${rect ? rect.left + rect.width / 2 : vp.width / 2}px`;
      fx.style.top = `${rect ? rect.top + rect.height / 2 : vp.height / 2}px`;
      layer.appendChild(fx);
      setTimeout(() => fx.remove(), 1050);
      setTimeout(() => { if (layer && !layer.children.length) layer.remove(); }, 1120);
    }

    showCombatStrikeEffect(event) {
      const double = event.mode === 'doubleStrike';
      const layer = this.gameEffectLayer();
      const fx = el('div', `gamefx-strike ${double ? 'double' : 'first'}`,
        `<div class="strike-slashes"><i></i>${double ? '<i></i>' : ''}</div><span>${U.icon(double ? 'double-strike' : 'first-strike')}</span><div><small>COMBAT DAMAGE STEP</small><b>${double ? 'DOUBLE STRIKE' : 'FIRST STRIKE'}</b><em>${(event.cards || []).slice(0, 3).map(card => esc(card.name)).join(' · ')}</em></div>`);
      layer.appendChild(fx);
      setTimeout(() => fx.remove(), 1040);
      setTimeout(() => { if (layer && !layer.children.length) layer.remove(); }, 1110);
    }

    showProliferateEffect(event) {
      const layer = this.gameEffectLayer();
      for (const subject of (event.subjects || []).slice(0, 12)) {
        const node = subject instanceof MTG.Player ? this.gameEffectPlayerAnchor(subject) : this.gameEffectCardAnchor(subject);
        const rect = this.fxRect(node);
        if (!rect) continue;
        const pulse = el('div', 'gamefx-proliferatepulse', `${U.icon('proliferate')}<i></i><i></i>`);
        pulse.style.left = `${rect.left + rect.width / 2}px`; pulse.style.top = `${rect.top + rect.height / 2}px`;
        layer.appendChild(pulse); setTimeout(() => pulse.remove(), 1040);
      }
      const title = el('div', 'gamefx-proliferatetitle', `${U.icon('proliferate')}<span><small>COUNTERS EXPAND</small><b>PROLIFERATE · ${event.count || 0} CHOSEN</b></span>`);
      layer.appendChild(title); setTimeout(() => title.remove(), 1160);
      setTimeout(() => { if (layer && !layer.children.length) layer.remove(); }, 1220);
    }

    showGameEffect(event) {
      if (!event || this.game && this.game.gameOver) return;
      if (event.kind === 'damage') this.showDamageEffect(event);
      else if (event.kind === 'zoneMove') this.showZoneMoveEffect(event);
      // A board wipe is staged in three beats (board-wipe.js).
      else if (event.kind === 'boardWipe') {
        U.clearSpellStage?.();
        this.showBoardWipeEffect?.(event);
      }
      else if (event.kind === 'boardWipeImpact' || event.kind === 'boardWipeResolved') this.showBoardWipeBeat?.(event);
      else if (event.kind === 'counterspell') this.showCounterspellEffect(event);
      else if (event.kind === 'keyword') this.showKeywordGameEffect(event);
      else if (event.kind === 'counterChange') this.showCounterChangeEffect(event);
      else if (event.kind === 'combatStrike') this.showCombatStrikeEffect(event);
      else if (event.kind === 'proliferate') this.showProliferateEffect(event);
    }

    showEffectNotice(text, kind, event = {}) {
      if (!text) return;
      if (kind === 'spellCopy' && event.spell) {
        this.showSpellCopy(event);
        this.showSpellCopyBurst(event);
        return;
      }
      let stack = document.querySelector('.effectnoticestack');
      if (!stack) {
        stack = el('div', 'effectnoticestack');
        document.body.appendChild(stack);
      }
      const item = el('div', 'effectnotice activity ' + (kind || 'effect'), `<small>ACTIVITY</small><span>${esc(text)}</span>`);
      stack.appendChild(item);
      while (stack.children.length > 2) stack.firstElementChild.remove();
      setTimeout(() => {
        item.classList.add('leaving');
        setTimeout(() => {
          item.remove();
          if (!stack.children.length) stack.remove();
        }, 220);
      }, 4200);
    }

    showSpellCopy(event) {
      const spell = event && event.spell;
      if (!spell) return;
      let stack = document.querySelector('.spellcopynoticestack');
      if (!stack) {
        stack = el('div', 'spellcopynoticestack');
        document.body.appendChild(stack);
      }
      const source = this.stackObjectSource(spell);
      const notice = el('div', 'spellcopynotice' + (spell.ctrl === this.me ? ' mine' : ''));
      if (source && source.name) {
        const image = el('img');
        image.src = imgURL(source.name);
        image.onerror = event => MTG.imgFail(event.currentTarget);
        notice.appendChild(image);
      }
      const info = el('div', 'spellcopynoticeinfo');
      const targetMode = spell.targetMode === 'new'
        ? 'NEW TARGETS'
        : spell.targetMode === 'forced' ? 'FORCED TARGET' : 'SAME TARGETS';
      info.innerHTML = `<small>STACK UPDATE · COPY #${esc(spell.copyIndex || '?')} · ${esc(targetMode)}</small>` +
        `<b>${esc(source && source.name || spell.name || 'Spell copy')}</b>` +
        `<em>${esc(spell.copySource && spell.copySource.name ? `Created by ${spell.copySource.name}` : `Copied by ${spell.ctrl && spell.ctrl.name || ''}`)}</em>`;
      const flow = this.renderStackTargetFlow(spell, { compact: true, includeSource: false, maxTargets: 3 });
      if (flow) info.appendChild(flow);
      notice.appendChild(info);
      stack.appendChild(notice);
      while (stack.children.length > 4) stack.firstElementChild.remove();
      setTimeout(() => {
        notice.classList.add('leaving');
        setTimeout(() => {
          notice.remove();
          if (!stack.children.length) stack.remove();
        }, 260);
      }, 5200);
    }

    showBattlefieldArrival(event) {
      const card = event?.card;
      if (!card?.name || card.hidden || card.faceDown || card.meta?.faceDownDef || this.accountReplay || this.game?._simulation || document.hidden) return;
      const commander = event.kind === 'commander';
      const deck = card.owner?.deck || MTG.DECKS?.[card.owner?.deckName];
      const reducedMotion = this.reducedMotion || document.body.classList.contains('reduced-motion') ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const compact = reducedMotion || this.game?.speedFactor === 0 || this.speed === 'turbo';
      const introURL = commander && !compact && !navigator.connection?.saveData && MTG.commanderIntroForDeck?.(deck, card.name);
      // A custom list never inherits a predefined deck's media. Keep its
      // commander on the battlefield and light that slot in place.
      if (commander && (!deck || deck.custom || deck.imported || !MTG.DECKS?.[deck.name] || MTG.DECKS[deck.name].custom)) {
        U.lightArrival?.(card);
        return;
      }
      const splash = el('div', `battlefieldarrival ${commander ? 'commander' : 'powerhouse'}`);
      splash.dataset.iid = String(card.iid);
      const label = MTG.COMMANDER_INTRO_LABELS?.[card.name] || card.name;
      const media = introURL
        ? `<div class="arrivalmedia"><video class="arrivalvideo" autoplay muted playsinline preload="metadata" poster="${escAttr(U.cardImageURL(card.name, 'art'))}"><source src="${introURL}" type="video/mp4"></video><img class="arrivalfallback" hidden src="${escAttr(U.cardImageURL(card.name, 'art'))}" onerror="MTG.imgFail(this)"></div>`
        : cardArtHTML(card, 'stage-card').replace('loading="lazy"', 'loading="eager"');
      splash.innerHTML = `${media}
        <div class="stage-title" role="status">
          <small>${U.icon(commander ? 'crown' : 'effects')} ${commander ? 'Commander' : 'Powerhouse'} enters</small>
          <b>${esc(label)}</b>
          <span>${esc(event.player?.name || '')}${event.power != null && event.toughness != null ? ` <em>${esc(event.power)}/${esc(event.toughness)}</em>` : ''}</span>
        </div>
        <button type="button" class="arrivalskip">Skip</button>`;
      U.stageArrival(this, splash, card, compact);
      const video = splash.querySelector('.arrivalvideo');
      if (video && splash.isConnected) {
        const fallback = () => {
          video.hidden = true;
          splash.querySelector('.arrivalfallback').hidden = false;
        };
        video.addEventListener('error', fallback, { once: true });
        video.play()?.catch(fallback);
      }
    }

    // The turn announcement. Your turn is said across the middle of the
    // table; an opponent's turn is said on their own lane, so no seat is
    // covered. `turn` carries the player and the turn number; without it the
    // text is shown as given.
    showBanner(text, gold, turn) {
      document.querySelectorAll('.turnbanner').forEach(node => node.remove());
      const player = turn && turn.player;
      const mine = !!player && player === this.me;
      const b = el('div', 'turnbanner' + (gold ? ' gold' : '') + (player ? (mine ? ' mine' : ' seat') : ''),
        player
          ? `<i aria-hidden="true"></i><span><small>Turn ${esc(turn.turn ?? '')}</small> <b>${mine ? 'Your turn' : esc(player.name)}</b></span><i aria-hidden="true"></i>`
          : `<span><b>${esc(text)}</b></span>`);
      document.body.appendChild(b);
      if (player && !mine) {
        const lane = document.querySelector(`#game .opprow[data-player-id="${player.idx}"]`);
        const rect = lane && lane.getBoundingClientRect();
        if (rect && rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight) {
          const z = this.viewportZoom(b);
          b.style.left = `${(rect.left + rect.width / 2) / z}px`;
          b.style.top = `${(rect.top + rect.height / 2) / z}px`;
        }
      }
      setTimeout(() => b.remove(), mine || !player ? 1500 : 1200);
    }

    showMonarchChange(event) {
      const old = document.querySelector('.monarchannouncement');
      if (old) old.remove();
      const player = event && event.player;
      const previous = event && event.previous;
      const notice = el('div', 'monarchannouncement' + (player === this.me ? ' mine' : ''));
      const phase = event && event.phase
        ? this.phaseName({ phase: event.phase, step: event.step || '' })
        : 'Game state';
      const when = `TURN ${event && event.turn !== undefined ? event.turn : this.game.turnNo} · ${phase}`;
      if (player) {
        const holder = player === this.me ? 'YOU' : player.name;
        const detail = event.source && event.source.name
          ? `Via ${event.source.name}`
          : event.reason || (previous ? `Crown taken from ${previous.name}` : 'The crown enters the game');
        notice.innerHTML = `
          <span class="monarchannouncementcrown" aria-hidden="true">${U.icon('crown')}</span>
          <div class="monarchannouncementcopy">
            <small>${previous ? 'THE CROWN CHANGES HANDS' : 'A MONARCH RISES'} · ${esc(when)}</small>
            <b>${esc(holder)} ${player === this.me ? 'ARE' : 'IS'} THE MONARCH</b>
            <em>${esc(detail)}${previous && previous !== player ? ` · Previous: ${esc(previous.name)}` : ''}</em>
          </div>`;
      } else {
        notice.innerHTML = `<span class="monarchannouncementcrown" aria-hidden="true">${U.icon('crown')}</span><div class="monarchannouncementcopy"><small>${esc(when)}</small><b>THERE IS NO MONARCH</b><em>${esc(event.reason || '')}</em></div>`;
      }
      document.body.appendChild(notice);
      setTimeout(() => {
        notice.classList.add('leaving');
        setTimeout(() => notice.remove(), 320);
      }, 3600);
    }

    showDiplomacyEvent(event) {
      document.querySelector('.diplomacyannouncement')?.remove();
      const proposal = event && event.proposal;
      const contract = event && event.contract;
      const ids = proposal && proposal.participantIds || contract && contract.participantIds ||
        proposal && [proposal.fromId, proposal.toId] || contract && [contract.fromId, contract.toId] || [];
      const names = ids.map(id => this.game.players.find(player => player.idx === id)?.name).filter(Boolean);
      const rawClauses = proposal && (proposal.clauses || [proposal.request, proposal.offer]) || contract && contract.clauses || [];
      const labels = rawClauses.filter(Boolean).map(clause => MTG.diplomacyClauseLabel ? MTG.diplomacyClauseLabel(this.game, clause) : '').filter(Boolean);
      const eventKind = event.kind === 'agreement' ? 'accepted' : proposal?.isCounteroffer ? 'countered' : event.kind === 'completed' ? 'completed' : 'proposal';
      const notice = el('div', `diplomacyannouncement status-${eventKind}` + (proposal && proposal.toId === this.me?.idx ? ' incoming' : ''));
      notice.setAttribute('role', 'status');
      notice.innerHTML = `<span class="diplomacyannouncementicon" aria-hidden="true">${eventKind === 'accepted' || eventKind === 'completed' ? '✓' : eventKind === 'countered' ? '↩' : U.icon('deals')}</span><div class="diplomacyannouncementcopy">` +
        `<small>${esc(event.kind === 'agreement' ? 'PUBLIC AGREEMENT' : event.kind === 'completed' ? 'AGREEMENT UPDATE' : 'TABLE NEGOTIATION')}</small>` +
        `<b>${esc(event.title || 'Diplomacy & Politics')}</b>` +
        (names.length ? `<em>${esc(names.join(' · '))}</em>` : '') +
        `<p>${esc(labels.slice(0, 3).join(' ') || event.text || '')}</p></div>`;
      const open = el('button', 'pbtn diplomacyannouncementopen', proposal && proposal.toId === this.me?.idx ? 'Review & respond' : 'Open Politics');
      open.type = 'button';
      open.onclick = () => { notice.remove(); this.openUtility('diplomacy'); };
      notice.appendChild(open); document.body.appendChild(notice);
      setTimeout(() => {
        if (!notice.isConnected) return;
        notice.classList.add('leaving'); setTimeout(() => notice.remove(), 320);
      }, proposal && proposal.toId === this.me?.idx ? 9000 : 6200);
    }

    applySpeed() {
      this.speed = this.speed || 'normal';
      if (this.game) this.game.speedFactor = (MTG.SPEEDS[this.speed] || MTG.SPEEDS.normal)[1];
    }

    // "reflektor" — bot je uradio nešto usmjereno na tebe
    showSpot(text, kind) {
      const old = document.querySelector('.spotbar');
      if (old) old.remove();
      const b = el('div', 'spotbar ' + (kind || 'info'), esc(text));
      document.body.appendChild(b);
      const ms = Math.round(1900 * (this.game ? this.game.speedFactor : 1));
      // It fades out over its last moments instead of cutting.
      b._t = setTimeout(() => { b.classList.add('leaving'); setTimeout(() => b.remove(), 200); }, Math.max(0, ms - 200));
    }
  }
  MTG.UI = UI;
})();
