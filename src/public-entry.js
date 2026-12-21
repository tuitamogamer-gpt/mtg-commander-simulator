// Lightweight public entry. The rules engine and complete deck lists load
// only after a player asks to enter setup or opens a shared game URL.
'use strict';
import './live-config.js';
import './account.js';
import './catalog-summary.js';
import './modules/player-tools.js';
import './modules/landing.js';
import './modules/combat-lab.js';
import './modules/daily-decks.js';
import './modules/daily-pod.js';
import './modules/quick-match.js';

const root = document.querySelector('#setup');
const page = root && root.querySelector('.mainmenu');

if (!root || !page) throw new Error('Commander Simulator entry shell is missing.');

if (!page.querySelector('.mainmenu-proof')) page.insertAdjacentHTML('beforeend', MTG.landingDetailsMarkup());
MTG.syncLandingCounts(page);
MTG.bindLandingPreview(page);
MTG.bindSpellShowcase(page, () => void showEffects());
MTG.bindDailyPod(page, async date => {
  if (await loadGame('daily')) MTG.startDailyPod(date);
});
MTG.bindQuickMatch(page, async code => {
  if (await loadGame('quick')) MTG.startQuickMatch(code);
}, () => {
  if (!navigator.connection?.saveData) preloadTable();
});
MTG.renderRecentShelf(page, async deck => {
  await loadGame('solo');
  MTG.showSetup?.({ mode: 'solo', deck });
});
document.body.classList.toggle('high-contrast', MTG.playerPreferences().contrast);
root.removeAttribute('aria-busy');

function onboardingComplete() {
  try { return localStorage.getItem('mtgOnboardingComplete') === '1'; }
  catch { return false; }
}

function rememberOnboarding() {
  try { localStorage.setItem('mtgOnboardingComplete', '1'); }
  catch { /* Private browsing can reject storage; setup still works. */ }
}

let gameLoad = null;
let loadTrigger = null;
let loadPhase = 'catalog';

// The table opens with the cards of the built-in decks (src/app-startup.js).
// The rest of the card collection, about four of five definitions, is used
// only by imported decks and loads when one needs it (MTG.ensureFullCatalog).
// A player who already has saved imported lists gets it before the table
// opens, and so does a Live room, which builds every seat's deck: completing
// it stops the page for several seconds, and that belongs behind the loading
// message. The address can decide instead:
//   ?catalog=full     everything before the table opens, as every page did;
//   ?catalog=startup  never at entry;
//   ?catalog=visitor  as for a visitor, also on a page under automation.
// A page under automation otherwise loads everything: test fixtures put any
// card on the table by name.
async function wantsFullCatalogAtEntry(mode) {
  const address = new URLSearchParams(window.location.search);
  const choice = address.get('catalog');
  if (choice === 'full') return 'required';
  if (choice === 'startup') return null;
  if (choice !== 'visitor' && navigator.webdriver === true) return 'required';
  if ((mode === 'online' || address.get('room')) && typeof globalThis.MTG.createHiggsfieldRoomClient === 'function') return 'required';
  return await globalThis.MTG.playerHasImportedLists() ? 'for-saved-lists' : null;
}

function updateLoadPhase(phase) {
  loadPhase = phase;
  const veil = root.querySelector('.mainmenu-loadveil');
  if (!veil || veil.classList.contains('is-error')) return;
  veil.dataset.loadPhase = phase;
  const steps = ['catalog', 'table'];
  veil.querySelectorAll('[data-load-step]').forEach(item => {
    const current = item.dataset.loadStep === phase;
    const complete = steps.indexOf(item.dataset.loadStep) < steps.indexOf(phase);
    item.classList.toggle('is-current', current);
    item.classList.toggle('is-complete', complete);
    if (current) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
  const status = veil.querySelector('.mainmenu-load-status');
  if (status) status.textContent = phase === 'catalog' ? 'Loading the card collection…' : 'Preparing game controls and your table…';
}

function showLoading(mode) {
  if (page.contains(document.activeElement)) loadTrigger = document.activeElement;
  root.querySelector('.mainmenu-loadveil')?.remove();
  const veil = document.createElement('div');
  veil.className = 'mainmenu-loadveil';
  veil.setAttribute('role', 'status');
  veil.setAttribute('aria-live', 'polite');
  veil.innerHTML = `<div class="mainmenu-load-panel"><i aria-hidden="true"></i><span>OPENING THE TABLE</span><h2>${mode === 'daily' ? 'Dealing the daily pod…' : mode === 'online' ? 'Preparing Commander Live.' : mode === 'import' ? 'Opening your deck library.' : `Your next deck is waiting.`}</h2><p>This first visit may take a moment. Your decks and settings stay in place.</p><ol class="mainmenu-load-steps" aria-label="Loading steps"><li data-load-step="catalog"><b aria-hidden="true">1</b><span>Card collection<small>${MTG.landingCounts().decks} ready-to-play decks</small></span></li><li data-load-step="table"><b aria-hidden="true">2</b><span>Your table<small>Controls, rules and saved choices</small></span></li></ol><p class="mainmenu-load-status"></p></div>`;
  if (mode === 'effects') veil.querySelector('h2').textContent = 'Preparing the spell showcase…';
  root.appendChild(veil);
  // Do not compete with the rules bundle for cached or fast loads.
  setTimeout(() => {
    if (veil.isConnected && !veil.classList.contains('is-error')) MTG.playObservatory(veil);
  }, 400);
  updateLoadPhase(loadPhase);
  page.inert = true;
  root.setAttribute('aria-busy', 'true');
  page.querySelectorAll('[data-menu-action]').forEach(button => { button.disabled = true; });
  return veil;
}

function showLoadError(veil) {
  root.removeAttribute('aria-busy');
  page.querySelectorAll('[data-menu-action]').forEach(button => { button.disabled = false; });
  veil.classList.add('is-error');
  veil.removeAttribute('role');
  veil.removeAttribute('aria-live');
  veil.innerHTML = '<div role="dialog" aria-modal="true" aria-labelledby="table-load-error-title" aria-describedby="table-load-error-hint"><span>TABLE LOAD INTERRUPTED</span><h2 id="table-load-error-title">The game files did not finish loading.</h2><p id="table-load-error-hint">Check your connection, then reload the page to try again. Your saved decks and settings will stay here.</p><div class="mainmenu-load-actions"><button type="button" class="mainmenu-load-reload">Reload page</button><button type="button" class="mainmenu-load-back">Back to menu</button></div></div>';
  const reload = veil.querySelector('.mainmenu-load-reload');
  const back = veil.querySelector('.mainmenu-load-back');
  // Browsers cache rejected module imports. Retrying the same import in this
  // document can never recover; a fresh page clears that failed module graph.
  reload.onclick = () => window.location.reload();
  const dismiss = () => {
    hideLoading();
    if (loadTrigger?.isConnected) loadTrigger.focus({ preventScroll: true });
  };
  back.onclick = dismiss;
  veil.onkeydown = event => {
    if (event.key === 'Escape') { event.preventDefault(); dismiss(); }
    else if (event.key === 'Tab' && event.shiftKey && document.activeElement === reload) {
      event.preventDefault(); back.focus();
    } else if (event.key === 'Tab' && !event.shiftKey && document.activeElement === back) {
      event.preventDefault(); reload.focus();
    }
  };
  reload.focus();
}

// Compile without running the rules while the player chooses seats.
// Only explicit interaction starts a preload. Shared links stay lightweight.
function preloadTable() {
  for (const name of ['rules-chunk', 'data-chunk']) {
    const source = document.querySelector(`meta[name="${name}"]`)?.content;
    if (!source || document.head.querySelector(`link[data-table-preload="${name}"]`)) continue;
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.href = source;
    link.dataset.tablePreload = name;
    document.head.append(link);
  }
}

async function loadGame(mode = null) {
  if (mode === 'solo' || mode === 'online') window.__mtgPendingSetupMode = mode;
  const veil = showLoading(mode);
  try {
    if (!gameLoad) {
      gameLoad = (async () => {
        preloadTable();
        await import('./data.js');
        updateLoadPhase('table');
        // main.js leaves the entry to this page, which first decides whether
        // the table opens with the complete collection.
        window.__mtgDeferEntry = true;
        await import('./app-startup.js');
        const complete = await wantsFullCatalogAtEntry(mode);
        if (complete) {
          try { await globalThis.MTG.ensureFullCatalog(); }
          catch (error) {
            // Saved lists alone do not keep the table closed: the built-in
            // decks open, and My Library reports that it could not load.
            if (complete === 'required') throw error;
            console.error('The complete card collection failed to load.', error);
          }
        }
        globalThis.MTG.initializeEntry();
      })();
    }
    await gameLoad;
    if ((mode === 'solo' || mode === 'online') && document.querySelector('#setup')?.dataset.appView === 'home') {
      globalThis.MTG?.showSetup?.({ mode });
    }
    return true;
  } catch (error) {
    console.error('Commander Simulator failed to load.', error);
    delete window.__mtgPendingSetupMode;
    showLoadError(veil);
    return false;
  }
}

function hideLoading() {
  root.querySelector('.mainmenu-loadveil')?.remove();
  page.inert = false;
  root.removeAttribute('aria-busy');
  page.querySelectorAll('[data-menu-action]').forEach(button => { button.disabled = false; });
}

globalThis.MTGAccount?.setGameLoader(async (save, options) => {
  // Continue from the profile: the veil must never outlive the attempt. A
  // checkpoint that no longer restores used to leave the deck loading message
  // on screen with the page inert, hiding the real error.
  try {
    await loadGame(null);
    if (!globalThis.MTG?.resumeAccountSave) throw new Error('The saved-game module did not finish loading.');
    // A saved table with an imported deck is rebuilt from the complete collection.
    if (save?.setup?.importedDecks?.length) await globalThis.MTG.ensureFullCatalog();
    return await globalThis.MTG.resumeAccountSave(save, options);
  } finally {
    hideLoading();
  }
});

function openGuide(continueMode = null, deck = null) {
  page.querySelector('.mainmenu-onboarding')?.remove();
  document.body.classList.add('mainmenu-dialog-open');
  const overlay = document.createElement('div');
  overlay.className = 'mainmenu-onboarding';
  const dialog = document.createElement('article');
  dialog.className = 'mainmenu-onboarding-panel';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'public-guide-title');
  dialog.setAttribute('tabindex', '-1');
  dialog.innerHTML = `
    <button type="button" class="mainmenu-onboarding-close" aria-label="Close first-game guide">×</button>
    <header><span>FIRST GAME GUIDE</span><h2 id="public-guide-title">Your first game</h2><p>Choose a deck, keep an opening hand and play your first turn.</p></header>
    <div class="mainmenu-onboarding-grid">
      <section><i aria-hidden="true">01</i><div><b>Your deck is complete</b><p>Each deck has 100 cards. Open Decklist to try a sample hand before you play.</p></div></section>
      <section><i aria-hidden="true">02</i><div><b>You control one seat</b><p>Solo Coach can check your hand. Select the plays button to see which cards and abilities you can use.</p></div></section>
      <section><i aria-hidden="true">03</i><div><b>HOLD opens priority</b><p>Use Hold to respond to a spell or ability. Choose your automatic stops in the table settings.</p></div></section>
      <section><i aria-hidden="true">04</i><div><b>Review before you proceed</b><p>Read a spell or check the result of combat. Select Proceed when you are ready to continue.</p></div></section>
    </div>
    <footer><button type="button" class="mainmenu-onboarding-later">Close guide</button><button type="button" class="mainmenu-onboarding-start">${continueMode === 'online' ? 'Build a Live table' : 'Choose my first deck'}</button></footer>`;
  overlay.appendChild(dialog);
  page.appendChild(overlay);

  const priorFocus = document.activeElement;
  const closeButton = dialog.querySelector('.mainmenu-onboarding-close');
  const close = () => {
    overlay.remove();
    document.body.classList.remove('mainmenu-dialog-open');
    if (priorFocus instanceof HTMLElement) priorFocus.focus({ preventScroll: true });
  };
  const start = dialog.querySelector('.mainmenu-onboarding-start');
  closeButton.onclick = close;
  dialog.querySelector('.mainmenu-onboarding-later').onclick = close;
  start.onclick = () => {
    rememberOnboarding();
    overlay.remove();
    document.body.classList.remove('mainmenu-dialog-open');
    void loadGame(continueMode || 'solo').then(loaded => {
      if (loaded && deck) MTG.showSetup?.({ mode: 'solo', deck });
    });
  };
  overlay.onclick = event => { if (event.target === overlay) close(); };
  dialog.onkeydown = event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll('button:not([disabled])')];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };
  dialog.scrollTop = 0;
  closeButton.focus({ preventScroll: true });
}

page.querySelectorAll('[data-menu-action="tour"]').forEach(button => { button.onclick = () => openGuide(); });
page.querySelectorAll('[data-menu-action="solo"]').forEach(button => {
  button.onclick = () => {
    const deck = button.dataset.menuDeck || null;
    if (!onboardingComplete()) return openGuide('solo', deck);
    void loadGame('solo').then(loaded => {
      if (loaded && deck) MTG.showSetup?.({ mode: 'solo', deck });
    });
  };
});
page.querySelectorAll('[data-menu-action="live"]').forEach(button => { button.onclick = () => void loadGame('online'); });
page.querySelectorAll('[data-menu-action="import"]').forEach(button => {
  button.onclick = async () => {
    await loadGame('import');
    globalThis.MTG?.showDeckImport?.();
  };
});

const liveStatus = page.querySelector('.mainmenu-livecheck');
const localStaticHost = location.protocol === 'file:' || ['localhost', '127.0.0.1', '::1'].includes(location.hostname);
// A room server on its own host (src/live-config.js) is asked directly, from
// any page; otherwise only a Vercel deployment has rooms on its own origin.
const liveOrigin = MTG.liveOrigin?.() || '';
if (localStaticHost && !liveOrigin) {
  liveStatus.dataset.liveState = 'hosted';
  liveStatus.querySelector('b').textContent = 'Solo mode ready';
  liveStatus.querySelector('small').textContent = 'Live rooms are currently unavailable';
} else if (!liveOrigin && !/(^|\.)(vercel\.app|mtgpod\.xyz)$/i.test(location.hostname)) {
  liveStatus.dataset.liveState = 'hosted';
  liveStatus.querySelector('b').textContent = 'Solo mode ready';
  liveStatus.querySelector('small').textContent = 'Live support is checked when a room opens';
} else {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  fetch(`${liveOrigin || '.'}/api/ws`, { cache: 'no-store', signal: controller.signal })
    .then(async response => ({ response, payload: response.ok ? await response.json() : null }))
    .then(({ response, payload }) => {
      if (!response.ok || !payload || payload.ok !== true) throw new Error('Live rooms unavailable');
      liveStatus.dataset.liveState = 'online';
      liveStatus.querySelector('b').textContent = 'Live rooms online';
      liveStatus.querySelector('small').textContent = 'Private room service is ready';
    })
    .catch(() => {
      liveStatus.dataset.liveState = 'hosted';
      liveStatus.querySelector('b').textContent = 'Solo mode ready';
      liveStatus.querySelector('small').textContent = 'Live rooms are currently unavailable';
    })
    .finally(() => clearTimeout(timeout));
}

window.render_game_to_text = () => JSON.stringify({
  mode: 'menu',
  deckCount: MTG.landingCounts().decks,
  actions: [...page.querySelectorAll('#primary-actions [data-menu-action] b')].map(label => label.textContent.trim()).concat('Guide'),
  onboardingOpen: !!page.querySelector('.mainmenu-onboarding'),
  account: globalThis.MTGAccount?.user ? {
    signedIn: true,
    displayName: globalThis.MTGAccount.user.displayName,
    hasSave: !!globalThis.MTGAccount.save,
  } : { signedIn: false, hasSave: false },
});
window.advanceTime = async () => JSON.parse(window.render_game_to_text());

async function showEffects(scene) {
  if (await loadGame('effects')) await MTG.showSpellShowcase(scene);
}

const initialParams = new URLSearchParams(window.location.search);
if (initialParams.get('room') || initialParams.get('onlineSmoke') || initialParams.get('smokeDeck')) {
  void loadGame(null);
} else if (initialParams.get('practice') === 'effects' && !['view','match','daily'].some(key => initialParams.has(key))) {
  void showEffects(initialParams.get('scene') || undefined);
}

// A player who left a lost table asked for their profile, so the entry page
// opens it once the session is known and drops the marker from the address.
if (initialParams.get('view') === 'profile') {
  const cleaned = new URLSearchParams(initialParams);
  cleaned.delete('view');
  const query = cleaned.toString();
  history.replaceState(null, '', window.location.pathname + (query ? `?${query}` : ''));
  const account = globalThis.MTGAccount;
  if (account) {
    void Promise.resolve(account.whenReady?.())
      .then(() => { if (account.user) account.open('profile'); })
      .catch(() => {});
  }
}
