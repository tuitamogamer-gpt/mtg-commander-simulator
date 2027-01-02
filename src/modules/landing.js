// Lightweight presentation shared by first arrival and the in-game home route.
// Preview images are captures of the real Command Table with Scryfall artwork.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function (U) {
  U.landingCounts = () => ({
    decks: U.DECKS ? Object.values(U.DECKS).filter(deck => !deck.custom).length : U.CATALOG_SUMMARY.decks,
    // The loaded catalog counts every importable card only once it is complete.
    importableCards: U.CARD_CATALOG && U.oracleCatalogComplete?.() !== false
      ? Object.values(U.CARD_CATALOG).filter(card => card.deckImportEligible).length : U.CATALOG_SUMMARY.importableCards,
  });
  U.syncLandingCounts = page => {
    const counts = U.landingCounts();
    page.querySelectorAll('[data-catalog-decks]').forEach(node => { node.textContent = String(counts.decks); });
    page.querySelectorAll('[data-catalog-cards]').forEach(node => { node.textContent = counts.importableCards.toLocaleString('en-US'); });
  };
  const gameIcon = name => `<svg class="gameicon" aria-hidden="true" focusable="false"><use href="./assets/icons/game-ui.svg#icon-${name}"></use></svg>`;
  const arrow = '<svg class="lobby-arrow" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>';
  Object.assign(U, { landingIcon: gameIcon, landingArrow: arrow });
  const featured = [
    ['Elven Council', 'GU', 'Elves & politics', 'Grow an Elf army and sway the vote.'],
    ['Planar Portal', 'BR', 'Exile & treasure', 'Cast from exile and stockpile Treasure.'],
    ['Draconic Destruction', 'RG', 'Dragons & ramp', 'Build mana and strike twice with Dragons.'],
    ['The Ruinous Powers', 'UBR', 'Chaos & cascade', 'Deal damage to set up cascade spells.'],
  ];
  const colors = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
  function deckTile([name, mana, type, description]) {
    const deck = U.DAILY_DECKS.find(([title]) => title === name);
    if (!deck) return '';
    const [, commander, art] = deck;
    return `<article class="lobby-deck">
      <button type="button" class="mainmenu-featured-deck" data-menu-action="solo" data-menu-deck="${name}">
        <span class="mainmenu-deck-art"><img src="${art}" loading="lazy" decoding="async" alt="Led by ${commander}"></span>
        <span class="mainmenu-deck-colors">${[...mana].map(color => `<img src="./assets/mana/${color}.svg" alt="${colors[color]}">`).join('')}<span>${type}</span></span>
        <b>${name}</b><span class="mainmenu-deck-description">${description}</span>
      </button>
      <button class="lobby-deal" type="button" data-quick-deck="${name}" aria-haspopup="dialog" aria-label="Quick match with ${name}" title="Quick match with ${name}">${gameIcon('flash')}</button>
    </article>`;
  }

  U.landingDetailsMarkup = (deckCount = U.landingCounts().decks) => `
    <section class="lobby-modes solo-formats" aria-label="More ways to play">
      <button type="button" class="lobby-mode adventure-entry" data-menu-action="adventure" aria-haspopup="dialog">
        <img class="mode-art" src="./assets/menu/starfall-citadel.svg" loading="lazy" decoding="async" alt="">
        ${gameIcon('crown')}<b>Solo adventure</b><small>Campaigns &amp; quests</small>${arrow}
      </button>
      <button type="button" class="lobby-mode std-entry" data-menu-action="standard">
        <img class="mode-art" src="./assets/menu/duelist.webp" srcset="./assets/menu/duelist-768.webp 768w, ./assets/menu/duelist.webp 1493w" sizes="(max-width: 780px) 90vw, 430px" loading="lazy" decoding="async" alt="">
        ${gameIcon('cards')}<b>Play Standard</b><small>AI duel or Gauntlet</small>${arrow}
      </button>
      <button type="button" class="lobby-mode pod-today" data-menu-action="daily" aria-haspopup="dialog">
        <img class="mode-art" alt="">
        ${gameIcon('dawn')}<b>Daily pod</b><small></small>${arrow}
      </button>
    </section>

    <section id="featured-decks" class="mainmenu-collection" aria-labelledby="collection-title">
      <header class="mainmenu-collection-head">
        <h2 id="collection-title">Featured decks</h2>
        <button type="button" data-menu-action="solo">All <span data-catalog-decks>${Number(deckCount)}</span> decks ${arrow}</button>
      </header>
      <div class="mainmenu-deck-browser">
        <div class="mainmenu-deck-grid">${featured.map(deckTile).join('')}</div>
      </div>
      <nav class="mainmenu-deck-links" aria-label="Deck resources">
        <a href="./decks/">Deck guides ${arrow}</a>
        <a href="./tools/">Deck Doctor ${arrow}</a>
        <a href="./guides/import-deck/">Import a deck ${arrow}</a>
      </nav>
    </section>

    <section class="mainmenu-proof" aria-label="Product details">
      <div class="mainmenu-proof-stat"><strong data-catalog-decks data-count-up>${Number(deckCount)}</strong><span><b>Complete decks</b><small>Find your playstyle</small></span></div>
      <div class="mainmenu-proof-stat"><strong data-count-up>4</strong><span><b>Seats at the table</b><small>The full Commander pod</small></span></div>
      <div class="mainmenu-proof-stat"><strong data-catalog-cards data-count-up>${U.landingCounts().importableCards.toLocaleString('en-US')}</strong><span><b>Importable cards</b><small>Build your own deck</small></span></div>
      <div class="mainmenu-livecheck" data-live-state="hosted" role="status" aria-live="polite"><i aria-hidden="true"></i><span><b>Private rooms · 2–4 players</b><small>Invite friends with a link</small></span></div>
    </section>
    <section id="how-it-works" aria-labelledby="first-pod-title">
      <div class="lesson-pin">
        <div class="lesson-sky" aria-hidden="true"></div>
        <div class="lesson-layout">
          <header><span class="mainmenu-eyebrow">YOUR FIRST TURN</span><h2 id="first-pod-title">From deck to table</h2></header>
          <div class="lesson-demo" aria-hidden="true"></div>
          <ol class="lesson-steps">
            <li><button type="button" class="lesson-step" disabled><span>01</span><b>Choose a commander</b><small>Pick a deck and set your opponents. Here, Atarka leads Draconic Destruction.</small></button></li>
            <li><button type="button" class="lesson-step" disabled><span>02</span><b>Draw seven cards</b><small>Look for lands and spells you can cast early. This hand has Forest, Mountain and Sol Ring.</small></button></li>
            <li><button type="button" class="lesson-step" disabled><span>03</span><b>Make your first play</b><small>Play Forest, then tap it for one green mana to cast Sol Ring.</small></button></li>
          </ol>
          <button type="button" class="mainmenu-guide" data-menu-action="tour">Open the first-game guide ${arrow}</button>
        </div>
      </div>
    </section>

    <nav class="lobby-practice" aria-label="Practice">
      <a class="tt-invite" href="?practice=turns" aria-haspopup="dialog">
        <img src="./assets/menu/observatory-960.webp" alt="" loading="lazy" decoding="async">
        <span><b>Turn trials</b>One goal, one turn</span>${arrow}
      </a>
      <a class="mode-lab" href="?practice=combat" data-combat-lab aria-haspopup="dialog">
        <img src="./assets/cards/art/gisela-the-broken-blade-52da7502b2.webp" alt="" loading="lazy" decoding="async">
        <span><b>Combat Lab</b>Practice blocking</span>${arrow}
      </a>
      <a href="./challenges/">
        <img src="./assets/menu/dragonfall.webp" alt="" loading="lazy" decoding="async">
        <span><b>Challenges</b>Try a new lineup</span>${arrow}
      </a>
    </nav>
    <p class="tt-invite-status" role="status" hidden></p>
    <nav class="guide-links" aria-label="Player guides">
      <a href="./guides/how-to-play/">Play the first turn ${arrow}</a>
      <a href="./guides/priority-and-stack/">Priority and the stack</a>
      <a href="./guides/">All player guides ${arrow}</a>
    </nav>
    <section id="the-table" class="mainmenu-showcase" aria-labelledby="table-preview-title">
      <div class="mainmenu-preview">
      <header class="mainmenu-section-head">
        <span class="mainmenu-eyebrow">THE TABLE</span>
        <div><h2 id="table-preview-title">Your battlefield, at a glance</h2></div>
        <p>See every opponent, follow the stack, and take your next action.</p>
        <div class="ts-actions">
        <button type="button" class="tc-demo-open" aria-haspopup="dialog">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
            <circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4Z" fill="currentColor" stroke-linejoin="round"/>
          </svg> Explore a match replay
        </button>
        <button type="button" class="ts-open" aria-haspopup="dialog">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
            <rect x="10" y="6" width="11" height="16" rx="2"/><path d="M7 18 2 5l10-3 1 2m2 6 1 3 2 1-2 1-1 3-1-3-2-1 2-1z"/>
          </svg> Style your table
        </button>
        </div>
        <span class="ts-message" role="status" hidden></span>
        <span class="tc-demo-message" role="status" hidden></span>
      </header>
      <figure class="mainmenu-preview-frame">
        <div class="mainmenu-preview-bar"><span><i aria-hidden="true"></i>COMMAND TABLE <small>Interface preview</small></span><div class="mainmenu-preview-controls" role="group" aria-label="Choose an interface preview"><button type="button" data-table-preview="table" aria-pressed="true" aria-controls="table-preview-image">Table</button><button type="button" data-table-preview="focus" aria-pressed="false" aria-controls="table-preview-image">Focus</button></div><span class="mainmenu-preview-phone-label">MOBILE VIEW</span></div>
        <picture>
          <source media="(max-width: 600px)" srcset="./assets/menu/command-mobile-preview.jpg" width="390" height="844">
          <img id="table-preview-image" src="./assets/menu/command-table-preview.jpg" width="1440" height="1024" loading="lazy" decoding="async" alt="Commander game with Scryfall card art, public battlefields, your hand, and the next decision alongside the table.">
        </picture>
        <figcaption><span class="mainmenu-preview-caption" aria-live="polite">Table view keeps all three opponents beside your battlefield and decision panel.</span><span class="mainmenu-preview-mobile-caption">A focused battlefield, seat switcher, and reachable actions on your phone.</span><span>Captured in the game · Scryfall card images</span></figcaption>
      </figure>
      <div class="mainmenu-preview-notes"><p><b>The whole pod</b><span>Life totals, commanders, and public zones in one place.</span></p><p><b>A clear next step</b><span>Priority, targets, and combat stay beside the action.</span></p><p><b>Your screen, your view</b><span>A full table on desktop. Focused controls on mobile.</span></p></div>
      </div>
    </section>

    <section class="mainmenu-finale" aria-labelledby="finale-title">
      <div class="closing-deal" aria-hidden="true">
        <img alt="" src="./assets/cardbacks/astral.webp" width="600" height="840" loading="lazy" decoding="async">
        <img alt="" src="./assets/cardbacks/ember.webp" width="600" height="840" loading="lazy" decoding="async">
      </div>
      <span class="mainmenu-eyebrow">TAKE YOUR SEAT</span>
      <h2 id="finale-title">Your table is ready.</h2>
      <p>Pick a deck, set the pod, and play your first turn.</p>
      <div class="mainmenu-finale-actions">
        <button type="button" class="mainmenu-finale-primary" data-menu-action="solo"><b>Play solo</b><i aria-hidden="true">→</i></button>
        <button type="button" class="mainmenu-finale-secondary" data-menu-action="live"><b>Play with friends</b><em class="mainmenu-beta">Beta</em></button>
      </div>
    </section>

    <footer class="mainmenu-footer"><nav class="player-shortcuts" aria-label="More from MTG Pod"><a href="./videos/">Videos</a><a href="./learn/">Learn</a><a href="./news/">What’s new</a><a href="./roadmap/">Roadmap</a><a href="./press/">Press kit</a><a href="./privacy/">Privacy &amp; counts</a></nav><div><b>COMMANDER SIMULATOR</b><span>Free, browser-based fan project. Card data and images are provided through Scryfall.</span><a href="#landing-top">Back to top ↑</a></div><p>Commander Simulator is unofficial Fan Content permitted under the <a href="https://company.wizards.com/en/legal/fancontentpolicy" target="_blank" rel="noreferrer">Fan Content Policy</a>. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.</p></footer>`;

  // ---------- Scroll motion ----------
  // One small engine for the landing page and the setup steps. It tags the
  // elements it animates itself (data-reveal), so a page without JavaScript,
  // a page with reduced motion and anything rendered later stay fully visible.
  // Scroll-linked values are unitless custom properties, eased towards the
  // scroll position, and every rule that reads them has a resting default:
  //   --enter  0 as the element's top meets the bottom of the screen, 1 near the top
  //   --exit   0 at rest, 1 once the element has scrolled away above the screen
  //   --view   0 to 1 across the element's whole pass through the screen
  //   --line   0 to 1 as a line at 72% of the screen travels down the element
  //   --page-p 0 to 1 over the page (on the scope element)
  let scrollMotion = null;
  const revealedOnce = new WeakSet();
  const countedOnce = new WeakSet();
  const clamp01 = value => Math.min(1, Math.max(0, value));
  U.scrollMotionAllowed = () => !document.body.classList.contains('reduced-motion')
    && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

  U.bindScrollMotion = (root, config = {}) => {
    if (scrollMotion) scrollMotion.destroy();
    scrollMotion = null;
    if (!root || typeof IntersectionObserver !== 'function' || typeof requestAnimationFrame !== 'function') return null;
    const animated = U.scrollMotionAllowed();
    const scope = config.scope || root;
    const cleanup = [];
    const timers = new Set();
    const later = (run, delay) => {
      const id = setTimeout(() => { timers.delete(id); run(); }, delay);
      timers.add(id);
    };
    let frame = 0;
    let destroyed = false;

    // Reveals: tagged here, shown when they meet the screen, then untagged so
    // the element's own hover and focus transitions are its own again.
    const settle = element => {
      element.removeAttribute('data-reveal');
      element.classList.remove('is-in');
      element.style.removeProperty('--reveal-delay');
    };
    const reveal = element => {
      if (!element.hasAttribute('data-reveal') || element.classList.contains('is-in')) return;
      revealedOnce.add(element);
      element.classList.add('is-in');
      later(() => settle(element), (parseFloat(element.style.getPropertyValue('--reveal-delay')) || 0) + 1100);
    };
    if (animated) {
      root.classList.add('sm-ready');
      const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.unobserve(entry.target);
          reveal(entry.target);
        }
      // Begin before a partially visible row reaches the fold. Percentage
      // margins are relative to width, which left blank rows on wide screens.
      }, { rootMargin: '0px 0px 48px 0px' });
      cleanup.push(() => observer.disconnect());
      for (const [selector, kind = 'rise', step = 80] of config.reveal || []) {
        const groups = new Map();
        root.querySelectorAll(selector).forEach(element => {
          if (element.hasAttribute('data-reveal') || (!config.replay && revealedOnce.has(element))) return;
          const index = groups.get(element.parentNode) || 0;
          groups.set(element.parentNode, index + 1);
          element.dataset.reveal = kind;
          element.style.setProperty('--reveal-delay', `${Math.min(index * step, 480)}ms`);
          observer.observe(element);
        });
      }
      // Keyboard focus never lands on something still waiting to appear.
      const onFocus = event => {
        for (let node = event.target; node && node !== root; node = node.parentElement) {
          if (node.hasAttribute?.('data-reveal')) reveal(node);
        }
      };
      root.addEventListener('focusin', onFocus);
      cleanup.push(() => root.removeEventListener('focusin', onFocus));

      // Numbers count up to the figure they already show.
      const counter = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          counter.unobserve(entry.target);
          const element = entry.target;
          const finalText = element.textContent;
          const target = Number(finalText.replace(/[^\d]/g, ''));
          if (!Number.isFinite(target) || target < 2) continue;
          const grouped = /,/.test(finalText);
          const start = performance.now();
          const duration = 1300;
          let written = finalText;
          const step = now => {
            // Another writer (a catalog count that arrived) owns the text now.
            if (destroyed || element.textContent !== written) return;
            const t = clamp01((now - start) / duration);
            const value = Math.round(target * (1 - Math.pow(1 - t, 4)));
            written = t >= 1 ? finalText : grouped ? value.toLocaleString('en-US') : String(value);
            element.textContent = written;
            if (t < 1) requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }
      }, { rootMargin: '0px 0px -7% 0px' });
      cleanup.push(() => counter.disconnect());
      if (config.count) root.querySelectorAll(config.count).forEach(element => {
        if (countedOnce.has(element)) return;
        countedOnce.add(element);
        counter.observe(element);
      });

      // A statement lights up word by word (--i of --n, read against --enter).
      for (const selector of config.words || []) {
        root.querySelectorAll(selector).forEach(element => {
          if (element.dataset.words) return;
          const words = element.textContent.trim().split(/\s+/);
          element.textContent = '';
          words.forEach((word, index) => {
            const span = document.createElement('span');
            span.textContent = word;
            span.style.setProperty('--i', String(index));
            element.append(span, index < words.length - 1 ? ' ' : '');
          });
          element.style.setProperty('--n', String(words.length));
          element.dataset.words = String(words.length);
        });
      }
    }

    const tracked = [];
    const chapters = animated && config.chapters ? config.chapters(root, cleanup) : [];
    if (animated) {
      for (const selector of config.track || []) {
        root.querySelectorAll(selector).forEach(element => tracked.push({ element, current: null, target: [0, 0, 0, 0] }));
      }
    }
    const lit = animated ? (config.lit || []).flatMap(selector => [...root.querySelectorAll(selector)]) : [];
    const spyLinks = config.spy ? [...root.querySelectorAll(config.spy)] : [];
    const spyTarget = link => link.hash === '#landing-top' ? root : root.querySelector(link.dataset.spy);
    const compact = typeof matchMedia === 'function' && matchMedia('(max-width: 780px)');

    const names = ['--enter', '--exit', '--view', '--line'];
    const read = () => {
      // A step that is not on screen (the table has opened) has nothing to follow.
      if (!root.getClientRects().length) return;
      const view = window.innerHeight || 1;
      const page = document.documentElement;
      const range = page.scrollHeight - page.clientHeight;
      const rootTop = root.getBoundingClientRect().top;
      for (const chapter of chapters) {
        const rect = chapter.element.getBoundingClientRect();
        const run = rect.height - chapter.pin.getBoundingClientRect().height;
        chapter.target = run > 1 ? clamp01((chapter.nav.getBoundingClientRect().bottom - rect.top) / run) : 0;
      }
      for (const item of tracked) {
        const rect = item.element.getBoundingClientRect();
        if (!rect.height) continue;
        const anchor = Math.min(rect.top - rootTop, view * 0.15);
        item.target = [
          clamp01((view - rect.top) / (view * 0.85)),
          clamp01((anchor - rect.top) / rect.height),
          clamp01((view - rect.top) / (view + rect.height)),
          clamp01((view * 0.72 - rect.top) / rect.height),
        ];
      }
      scope.style.setProperty('--page-p', (range > 0 ? clamp01(page.scrollTop / range) : 0).toFixed(4));
      scope.classList.toggle('is-scrolled', page.scrollTop > 16);
      for (const element of lit) element.classList.toggle('is-lit', element.getBoundingClientRect().top < view * 0.72);
      let current = null;
      for (const link of spyLinks) {
        const target = spyTarget(link);
        const shown = !!target && target.getClientRects().length > 0;
        link.hidden = !shown;
        // At the end of the page the last chapter is current, however short it is.
        if (shown && (!current || target.getBoundingClientRect().top <= view * 0.42 || (range > 0 && page.scrollTop >= range - 2))) current = link;
      }
      for (const link of spyLinks) {
        link.classList.toggle('is-current', link === current);
        if (link === current) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
    };
    let dirty = true;
    let previousTime = 0;
    const tick = time => {
      frame = 0;
      if (destroyed) return;
      if (!root.isConnected) { api.destroy(); return; }
      if (dirty) { read(); dirty = false; }
      // Time-based damping keeps the same pace on 60 and 120 Hz displays.
      const ease = 1 - Math.exp(-(compact?.matches ? 12 : 9) * Math.min(.1, (time - previousTime) / 1000));
      previousTime = time;
      let moving = false;
      for (const chapter of chapters) {
        if (chapter.target == null || chapter.current === chapter.target) continue;
        let value = chapter.current == null ? chapter.target : chapter.current + (chapter.target - chapter.current) * ease;
        if (Math.abs(chapter.target - value) < .0005) value = chapter.target;
        else moving = true;
        chapter.current = value;
        chapter.draw(value);
      }
      for (const item of tracked) {
        const first = !item.current;
        if (first) item.current = [-1, -1, -1, -1];
        item.target.forEach((goal, index) => {
          const before = item.current[index];
          let value = first ? goal : before + (goal - before) * ease;
          if (Math.abs(goal - value) < 0.0015) value = goal;
          else moving = true;
          if (value !== before) {
            item.current[index] = value;
            item.element.style.setProperty(names[index], value.toFixed(4));
          }
        });
      }
      if (moving) frame = requestAnimationFrame(tick);
    };
    const refresh = () => {
      if (destroyed) return;
      dirty = true;
      if (!frame) frame = requestAnimationFrame(tick);
    };
    window.addEventListener('scroll', refresh, { passive: true });
    window.addEventListener('resize', refresh, { passive: true });
    cleanup.push(() => window.removeEventListener('scroll', refresh), () => window.removeEventListener('resize', refresh));
    if (config.chapters && typeof matchMedia === 'function') {
      const preference = matchMedia('(prefers-reduced-motion: reduce)');
      const rebind = () => { if (root.isConnected) U.bindLandingMotion(root); };
      preference.addEventListener?.('change', rebind);
      cleanup.push(() => preference.removeEventListener?.('change', rebind));
    }

    for (const link of spyLinks) {
      link.onclick = event => {
        const target = spyTarget(link);
        if (!target) return;
        event.preventDefault();
        target.scrollIntoView({ behavior: U.scrollMotionAllowed() ? 'smooth' : 'auto', block: 'start' });
        const heading = target.querySelector('h1, h2, h3, [tabindex]') || target;
        if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      };
    }

    const api = {
      refresh,
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (frame) cancelAnimationFrame(frame);
        timers.forEach(clearTimeout);
        cleanup.forEach(run => run());
        root.classList.remove('sm-ready');
        root.querySelectorAll('[data-reveal]').forEach(element => { revealedOnce.add(element); settle(element); });
        if (scrollMotion === api) scrollMotion = null;
      },
    };
    scrollMotion = api;
    refresh();
    return api;
  };

  // The opening hand is a legal example from the bundled Draconic Destruction deck.
  const commander = 'atarka-world-render-3a96dd98f1';
  const hand = [
    'forest-eed88b3afe', 'blossoming-defense-561f4d7e13', 'draconic-disciple-00a700ee55',
    'dragon-tempest-43062d2eb7', 'savage-ventmaw-1440e94b51', 'mountain-156193387b', 'sol-ring-100ad5eeb3',
  ];
  const face = id => `<img alt="" width="488" height="680" loading="lazy" decoding="async" fetchpriority="low" src="./assets/cards/${id}.webp">`;
  function phase(p, start, end) {
    const t = clamp01((p - start) / (end - start));
    return t * t * (3 - 2 * t);
  }

  function prepareChapters(page) {
    const hero = page.querySelector('.mainmenu-hero');
    const modes = page.querySelector('.lobby-modes');
    if (!hero || !modes || page.querySelector('.lobby-intro')) return;
    const intro = document.createElement('div');
    intro.className = 'lobby-intro';
    intro.innerHTML = '<div class="lobby-pin"></div>';
    hero.before(intro);
    intro.firstElementChild.append(hero, modes);
    hero.insertAdjacentHTML('beforeend', `<div class="summoning" aria-hidden="true">
      <div class="summon-fan">
        <svg class="summon-seal" viewBox="0 0 400 400" fill="none" stroke="currentColor" stroke-width=".7">
          <circle cx="200" cy="200" r="166"/><circle cx="200" cy="200" r="179"/>
          <circle cx="200" cy="200" r="174" stroke-dasharray="1 5" stroke-width="5"/>
          <path d="M200 12 388 200 200 388 12 200Z M67 67H333V333H67Z"/>
          ${Array.from({length:12}, (_, i) => `<g transform="rotate(${i*30} 200 200)"><path d="m200 3 5 18-5 17-5-17Z" fill="currentColor"/><path d="M200 39v42"/></g>`).join('')}
        </svg>
        ${[hand[3],hand[4],commander].map(id => `<div class="summon-card">${face(id)}</div>`).join('')}
      </div>
    </div>`);
    page.querySelector('.lesson-demo').innerHTML = `
      <div class="lesson-orbit"></div>
      <div class="lesson-hand">${hand.map(face).join('')}</div>
      <div class="lesson-deck"><img src="./assets/cardbacks/obsidian.webp" width="600" height="840" alt="" loading="lazy"></div>
      <div class="lesson-leader">${face(commander)}</div>
      <img class="lesson-mana" src="./assets/mana/G.svg" alt="" loading="lazy">`;
  }

  // Use only the nearest decoded frame. A fast swipe can skip many frames
  // while the previous seek completes, so keep just the latest destination.
  function bindScrollFilm(sky, cleanup) {
    if (navigator.connection?.saveData) return () => {};
    const film = document.createElement('video');
    let progress = 0;
    const seek = () => {
      if (!Number.isFinite(film.duration) || film.seeking) return;
      const time = Math.round(progress * (film.duration * 24 - 1)) / 24;
      if (Math.abs(film.currentTime - time) > .02) film.currentTime = time;
    };
    const observer = new IntersectionObserver(entries => {
      if (!entries[0].isIntersecting || !sky.isConnected || !U.scrollMotionAllowed()) return;
      observer.disconnect();
      film.muted = true;
      film.playsInline = true;
      film.tabIndex = -1;
      film.preload = 'auto';
      film.onloadedmetadata = film.onseeked = seek;
      film.src = './assets/menu/orrery.mp4';
      sky.append(film);
    }, {rootMargin:'180px 0px'});
    observer.observe(sky);
    cleanup.push(() => {
      observer.disconnect();
      film.onloadedmetadata = film.onseeked = null;
      film.remove();
      film.removeAttribute('src');
      film.load();
    });
    return p => { progress = p; seek(); };
  }

  function landingChapters(page, cleanup) {
    const nav = page.querySelector('.mainmenu-nav');
    const intro = page.querySelector('.lobby-intro');
    const lesson = page.querySelector('#how-it-works');
    if (!nav || !intro || !lesson) return [];
    const pin = lesson.querySelector('.lesson-pin');
    const steps = [...lesson.querySelectorAll('.lesson-step')];
    const cards = [...lesson.querySelectorAll('.lesson-hand img')];
    const sky = lesson.querySelector('.lesson-sky');
    const scrub = bindScrollFilm(sky, cleanup);
    const layout = () => {
      page.style.setProperty('--nav-h', nav.offsetHeight + 'px');
      const active = lesson.offsetHeight > pin.offsetHeight + 1;
      steps.forEach(step => { step.disabled = !active; });
    };
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(layout);
      observer.observe(nav);
      observer.observe(lesson);
      cleanup.push(() => observer.disconnect());
    }
    layout();
    steps.forEach((step, index) => {
      step.onclick = () => {
        const rect = lesson.getBoundingClientRect();
        const run = rect.height - pin.getBoundingClientRect().height;
        const start = rect.top - nav.getBoundingClientRect().bottom;
        window.scrollBy({top:start + run * [0, .48, .98][index], behavior:'smooth'});
      };
    });
    cleanup.push(() => {
      for (const step of steps) {
        step.disabled = true;
        step.onclick = null;
        step.removeAttribute('aria-current');
      }
      for (const key of ['--turn','--draw','--mana']) pin.style.removeProperty(key);
    });
    const set = (el, key, value) => el.style.setProperty(key, value.toFixed(4));
    let currentStep = -1;
    function deal(p) {
      scrub(p);
      const index = p < .26 ? 0 : p < .62 ? 1 : 2;
      if (index !== currentStep) {
        currentStep = index;
        steps.forEach((step, i) => {
          if (i === index) step.setAttribute('aria-current', 'step');
          else step.removeAttribute('aria-current');
        });
      }
      const draw = phase(p, .05, .38);
      const play = phase(p, .54, .74);
      const land = phase(p, .57, .73);
      const tap = phase(p, .73, .85);
      const ring = phase(p, .79, .96);
      set(pin, '--turn', p);
      set(pin, '--draw', draw);
      set(pin, '--mana', phase(p, .76, .84) - phase(p, .87, .96));
      cards.forEach((card, i) => {
        const spread = phase(p, .09 + i * .018, .36 + i * .018);
        const slot = i - 3;
        const cast = i === 0 ? land : i === 6 ? ring : 0;
        const x = (35 * (1 - spread) + slot * spread * (44 - play * 6)) * (1 - cast) + (i ? 64 : -68) * cast;
        const y = (slot * slot * 2.9 * spread - 8 + play * 71) * (1 - cast) - 54 * cast - Math.sin(cast * Math.PI) * 32;
        const angle = (9 * (1 - spread) + slot * spread * 9) * (1 - cast) + (i ? 0 : 90 * tap);
        const scale = .93 + spread * .07 - .21 * play * (1 - cast) + .12 * Math.sin(cast * Math.PI);
        card.style.transform = `translate3d(${x}%,${y}%,0) rotate(${angle}deg) scale(${scale})`;
        card.style.zIndex = cast > 0 ? '8' : String(i + 1);
      });
    }
    return [
      {element:intro, pin:intro.firstElementChild, nav, draw(p) {
        set(intro, '--summon', phase(p, 0, .52));
        set(intro, '--spread', phase(p, .18, .96));
        set(intro, '--charge', p);
      }},
      {element:lesson, pin, nav, draw:deal},
    ];
  }

  // The landing page: what rises, what follows the scroll, what counts up.
  U.bindLandingMotion = page => {
    if (!page.querySelector('.mainmenu-progress')) {
      const progress = document.createElement('i');
      progress.className = 'mainmenu-progress';
      progress.setAttribute('aria-hidden', 'true');
      page.prepend(progress);
    }
    return U.bindScrollMotion(page, {
      spy: '.mainmenu-navlinks [data-spy]',
      chapters: landingChapters,
      reveal: [
        ['.returningplayer', 'rise'],
        ['.mainmenu-proof > div', 'rise', 90],
        ['.mainmenu-collection-head > *', 'rise', 90],
        ['.lobby-deck', 'rise', 75],
        ['.mainmenu-section-head > *', 'rise', 80],
        ['.mainmenu-preview-notes > p', 'rise', 110],
        ['.mainmenu-finale > :not(.closing-deal)', 'rise', 90],
        ['.mainmenu-footer > *', 'fade', 90],
      ],
      track: ['.lobby-deck', '.mainmenu-preview-frame', '.mainmenu-finale'],
      count: '[data-count-up]',
    });
  };

  U.bindSpellShowcase = (page, openEffects) => {
    const previews = page.querySelector('#the-table .ts-actions');
    if (previews && openEffects) {
      let link = previews.querySelector('.watch-spells');
      if (!link) {
        link = document.createElement('a');
        link.href = '?practice=effects';
        link.className = 'watch-spells';
        link.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M7 4 20 12 7 20Z"/></svg>Spell showcase';
        previews.append(link);
      }
      link.onclick = event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        openEffects();
      };
    }
  };

  // Only fetch the five-second film when the player sees the observatory.
  // The still underneath also covers autoplay restrictions and slow networks.
  U.playObservatory = container => {
    if (!U.scrollMotionAllowed() || navigator.connection?.saveData || document.hidden) return;
    const film = document.createElement('video');
    film.muted = true;
    film.playsInline = true;
    film.setAttribute('aria-hidden', 'true');
    film.tabIndex = -1;
    film.src = './assets/menu/orrery.mp4';
    film.onplaying = () => film.classList.add('is-playing');
    container.append(film);
    film.play().catch(() => film.remove());
  };

  // Place sparks in the painting's coordinate space, including the crop
  // on a phone. Release each one as soon as its brief flight ends.
  function spellSparks(layer, image) {
    if (!U.scrollMotionAllowed() || !layer.isConnected || document.hidden || !image.animate) return;
    const {clientWidth: width, clientHeight: height} = layer;
    if (!width || !height || !image.naturalWidth) return;
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const [x, y] = getComputedStyle(image).objectPosition.split(' ').map(value => parseFloat(value) / 100);
    const harbor = layer.dataset.scene === 'harbor';
    const left = (width - image.naturalWidth * scale) * x + (harbor ? .51 : .669) * image.naturalWidth * scale;
    const top = (height - image.naturalHeight * scale) * y + (harbor ? .68 : .468) * image.naturalHeight * scale;
    const travel = (x, y, size) => `translate(${x}px,${y}px) scale(${size})`;
    for (let i = 0; i < 20; i++) {
      const spark = document.createElement('i');
      spark.className = 'ember';
      spark.style.left = left + 'px';
      spark.style.top = top + 'px';
      layer.append(spark);
      const dx = height * (harbor ? (i * 7 % 23 - 11) / 75 : .035 + (i * 17 % 31) / 110);
      const dy = height * (harbor ? -.22 : i % 2 ? -.16 : .12) * (1 + i % 4 / 3);
      const anim = spark.animate([
        {opacity:0, transform:'none'},
        {opacity:.95, transform:travel(-dx * .22, dy * .25, 1), offset:.15},
        {opacity:.7, transform:travel(-dx * .72, dy * .6 - 7, .75), offset:.52},
        {opacity:0, transform:travel(-dx, dy - 44, .15)},
      ], {duration:1200 + i % 5 * 170, delay:350 + 116 * i, fill:'backwards', easing:'ease-out'});
      anim.onfinish = () => spark.remove();
    }
  }

  function bindScenes(page) {
    const hero = page.querySelector('.mainmenu-hero');
    const backdrop = hero?.querySelector('.lobby-scene');
    if (!backdrop || hero.querySelector('.lobby-scenes')) return;
    const scenes = [['dragonfall', 'Dragonfall'], ['harbor', 'Astral Harbor'], ['duelist', 'Arcane duelist'], ['orrery', 'Observatory']];
    const controls = document.createElement('div');
    controls.className = 'lobby-scenes';
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', 'Choose menu artwork');
    const chevron = '<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
    controls.innerHTML = `<button type="button" aria-label="Previous artwork">${chevron}</button>
      ${scenes.map(([id, title]) => `<button type="button" data-art="${id}" title="${title}" aria-label="${title}"></button>`).join('')}
      <button type="button" aria-label="Next artwork">${chevron}</button>`;
    hero.append(controls);
    const options = [...controls.querySelectorAll('[data-art]')];
    let current = 0;
    const select = (index, initial = false) => {
      if (!initial && hero.closest('.lobby-intro')?.getBoundingClientRect().top < 0 &&
          hero.getBoundingClientRect().bottom > 0) {
        page.scrollIntoView({behavior:U.scrollMotionAllowed() ? 'smooth' : 'auto', block:'start'});
      }
      current = (index + scenes.length) % scenes.length;
      const [id] = scenes[current];
      options.forEach((button, i) => button.setAttribute('aria-pressed', String(i === current)));
      if (backdrop.dataset.scene === id) return;
      backdrop.dataset.scene = id;
      const next = new Image();
      next.alt = '';
      next.onload = () => {
        if (backdrop.dataset.scene !== id || !backdrop.isConnected) return;
        backdrop.replaceChildren(next);
        if (id === 'orrery') U.playObservatory(backdrop);
        if (id === 'dragonfall' || id === 'harbor') spellSparks(backdrop, next);
        U.writePreference('mtgMenuArt', id);
      };
      next.src = `./assets/menu/${id}.webp`;
    };
    const saved = U.readPreference('mtgMenuArt', 'harbor');
    const initial = scenes.findIndex(([id]) => id === saved);
    select(initial < 0 ? 1 : initial, true);
    const original = backdrop.querySelector('img');
    const intro = () => { if (backdrop.dataset.scene === 'harbor' && original.isConnected) spellSparks(backdrop, original); };
    if (original.complete) requestAnimationFrame(intro);
    else original.addEventListener('load', intro, { once:true });
    options.forEach((button, i) => { button.onclick = () => select(i); });
    controls.firstElementChild.onclick = () => select(current - 1);
    controls.lastElementChild.onclick = () => select(current + 1);
    controls.onkeydown = event => {
      if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      select(current + (event.key === 'ArrowLeft' ? -1 : 1));
      options[current].focus({preventScroll:true});
    };
  }

  function bindTrials(page) {
    const link=page.querySelector('.tt-invite'),status=page.querySelector('.tt-invite-status');
    if(!link)return;
    const open=async name=>{
      if(link.getAttribute('aria-busy')==='true')return;
      link.setAttribute('aria-busy','true');
      status.hidden=true;
      try{
        if(!U.openTurnTrials)await U.loadTrialsView?.();
        if(link.isConnected)U.openTurnTrials(link,name);
      }catch{
        status.textContent='Could not open Turn trials. Try again when connected.';
        status.hidden=false;
      }finally{link.removeAttribute('aria-busy');}
    };
    link.onclick=e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      e.preventDefault();
      void open(null);
    };
    const url=new URL(location.href);
    const params=url.searchParams;
    if(params.get('practice')==='turns' &&
      !['room','view','onlineSmoke','smokeDeck','daily','match','replay','format','atlas','studio'].some(k=>params.has(k))){
      const deck=params.get('trial');
      params.delete('practice');
      params.delete('trial');
      history.replaceState(null,'',url);
      void open(deck);
    }
  }

  U.bindLandingPreview = page => {
    document.body.classList.toggle('reduced-motion', U.readPreference('mtgReducedMotion', 0) === 1);
    bindTrials(page);
    U.bindCombatLab?.(page);
    prepareChapters(page);
    void U.addPublicTablesEntry?.(page);
    bindScenes(page);
    const hero = page.querySelector('.mainmenu-hero');
    const proof = page.querySelector('.mainmenu-proof');
    const live = proof?.querySelector('.mainmenu-livecheck');
    if (live && hero) hero.querySelector('.mainmenu-trust')?.prepend(live);
    U.bindLandingMotion(page);
    const frame = page.querySelector('.mainmenu-preview-frame');
    if (!frame) return;
    const image = frame.querySelector('#table-preview-image');
    const caption = frame.querySelector('.mainmenu-preview-caption');
    const descriptions = {
      table: 'Table view keeps all three opponents beside your battlefield and decision panel.',
      focus: 'Focus view gives one opponent more room while keeping every seat available above it.',
    };
    frame.querySelectorAll('[data-table-preview]').forEach(button => {
      // Assignment also makes rebinding an existing boot shell idempotent.
      button.onclick = () => {
        const view = button.dataset.tablePreview;
        if (!Object.hasOwn(descriptions, view)) return;
        image.src = `./assets/menu/command-${view}-preview.jpg`;
        caption.textContent = descriptions[view];
        frame.querySelectorAll('[data-table-preview]').forEach(control => control.setAttribute('aria-pressed', String(control === button)));
      };
    });
  };
})(MTG);
