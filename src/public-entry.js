// Lightweight public entry. The rules engine and complete deck lists load
// only after a player asks to enter setup or opens a shared game URL.
'use strict';
import './live-config.js';
import '../guides/usage.js';
import './account.js';
import './catalog-summary.js';
import './modules/player-tools.js';
import './modules/tables-entry.js';
import './modules/landing.js';
import './modules/combat-lab.js';
import './modules/daily-decks.js';
import './deck-compass-index.js';
import './modules/deck-compass.js';
import './modules/daily-pod.js';
import './modules/player-home.js';
import './modules/quick-match.js';

// Keep the interactive replay independent of the card catalog and rules.
MTG.loadAtlasView = () => import('./modules/deck-atlas.js');
MTG.loadPracticeView = () => import('./modules/replay-practice.js');
MTG.loadTrialsView = () => Promise.all([
  MTG.loadReplayView(), MTG.loadPracticeView(), import('./modules/turn-trial-rules.js'),
  import('./modules/turn-trials.js'),
]);
MTG.loadPracticeGame = async position => {
  if (await loadGame('practice')) return MTG.startReplayPractice(position);
};
MTG.loadFormationLab = () => import('./modules/combat-formations.js');
MTG.loadStudioView = () => Promise.all([
  import('./modules/sleeve-art.js'), import('./modules/solo-rewards.js'), import('./modules/table-studio.js'),
]);
MTG.loadReplayView = () => Promise.all([
  import('./modules/table-compass.js'), import('./modules/table-replay.js'),
]);

const root = document.querySelector('#setup');
const page = root && root.querySelector('.mainmenu');

if (!root || !page) throw new Error('Commander Simulator entry shell is missing.');

// Read this before the replay, daily and practice dialogs consume their keys.
// A guide can request a menu only. A room, save or shared game always wins.
const guideURL = new URL(window.location.href);
const guideAction = [...guideURL.searchParams.keys()].every(key =>
  key === 'open' || key === 'catalog' || key.startsWith('utm_'))
  ? guideURL.searchParams.get('open') : null;

if (!page.querySelector('.mainmenu-proof')) page.insertAdjacentHTML('beforeend', MTG.landingDetailsMarkup());
MTG.syncLandingCounts(page);
MTG.loadPublicTables = async () => { if (await loadGame('tables')) MTG.openPublicTables(); };
MTG.bindLandingPreview(page);
MTG.bindSpellShowcase(page, () => void showEffects());
MTG.bindPlayerHome(page);
MTG.bindDailyPod(page, async (date, options) => {
  if (await loadGame('daily')) MTG.startDailyPod(date, options);
});
const previewMatch = MTG.bindQuickMatch(page, async (code, options) => {
  if (await loadGame('quick')) MTG.startQuickMatch(code, options);
}, () => {
  if (!navigator.connection?.saveData) preloadTable();
});
MTG.renderRecentShelf(page, async deck => {
  if (await loadGame('solo')) MTG.showSetup?.({ mode: 'solo', deck });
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
// opens, and so does a Live room, which builds every seat's deck. The
// address can decide instead:
//   ?catalog=full     everything before the table opens, as every page did;
//   ?catalog=startup  never at entry;
//   ?catalog=visitor  as for a visitor, also on a page under automation.
// A page under automation otherwise loads everything: test fixtures put any
// card on the table by name.
async function wantsFullCatalogAtEntry(mode) {
  const address = new URLSearchParams(window.location.search);
  const choice = address.get('catalog');
  if (choice === 'full' || mode === 'standard') return 'required';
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
  veil.innerHTML = `<div class="mainmenu-load-panel"><i aria-hidden="true"></i><span>OPENING THE TABLE</span><h2>${mode === 'daily' ? 'Dealing the daily pod…' : mode === 'online' || mode === 'tables' ? 'Preparing Commander Live.' : mode === 'import' ? 'Opening your deck library.' : `Your next deck is waiting.`}</h2><p>This first visit may take a moment. Your decks and settings stay in place.</p><ol class="mainmenu-load-steps" aria-label="Loading steps"><li data-load-step="catalog"><b aria-hidden="true">1</b><span>Card collection<small>${MTG.landingCounts().decks} ready-to-play decks</small></span></li><li data-load-step="table"><b aria-hidden="true">2</b><span>Your table<small>Controls, rules and saved choices</small></span></li></ol><p class="mainmenu-load-status"></p></div>`;
  if (mode === 'practice') {
    veil.querySelector('h2').textContent='Restoring the table…';
    veil.querySelector('p').textContent='Your practice game has its own board. Your Solo save stays in place.';
  }
  if (mode === 'effects') veil.querySelector('h2').textContent = 'Preparing the spell showcase…';
  if (mode === 'adventure') veil.querySelector('h2').textContent = 'Charting your solo adventure…';
  if (mode === 'standard') {
    veil.querySelector('h2').textContent = 'Preparing Standard…';
    veil.querySelector('[data-load-step="catalog"] small').textContent = 'Checking the Standard card pool';
  }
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

function showLoadError(veil, retry = null) {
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
  if (retry) {
    veil.querySelector('#table-load-error-title').textContent = 'The card download stopped.';
    veil.querySelector('#table-load-error-hint').textContent = 'Check your connection and try again. Your saved decks and settings are safe.';
    reload.textContent = 'Try again';
    reload.onclick = () => retry(true);
  }
  const dismiss = () => {
    if (retry) retry(false);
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
  loadPhase = 'catalog';
  let veil = showLoading(mode);
  try {
    if (!gameLoad) {
      gameLoad = (async () => {
        preloadTable();
        await import('./data.js');
        // main.js leaves the entry to this page, which first decides whether
        // the table opens with the complete collection.
        window.__mtgDeferEntry = true;
        await import('./app-startup.js');
        delete window.__mtgDeferEntry;
        const complete = await wantsFullCatalogAtEntry(mode);
        // Build the starter set first, even on a direct Standard/Live link.
        // That puts the remaining definitions on the same incremental path
        // as a later My Library load and keeps a cancelled retry reusable.
        if (complete && MTG.DB !== MTG.RAW_DATA) MTG.initData(MTG.RAW_DATA);
        while (complete && !MTG.oracleCatalogComplete()) {
          try {
            await MTG.CatalogTransfer.withProgress(veil.querySelector('.mainmenu-load-panel'));
            break;
          } catch (error) {
            // Saved lists alone do not keep the table closed. A player can
            // start a built-in deck and retry their library later.
            if (complete !== 'required') {
              console.warn('Could not load the complete card collection.', error);
              break;
            }
            if (!error.catalogRetry) throw error;
            if (!await new Promise(resolve => showLoadError(veil, resolve))) return false;
            veil = showLoading(mode);
          }
        }
        updateLoadPhase('table');
        globalThis.MTG.initializeEntry();
        return true;
      })();
    }
    if (!await gameLoad) {
      gameLoad = null;
      delete window.__mtgPendingSetupMode;
      return false;
    }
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
    if (!await loadGame(null)) throw new Error('Opening the saved table was cancelled.');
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
function openSolo(deck) {
  if (!onboardingComplete()) return openGuide('solo', deck);
  void loadGame('solo').then(loaded => {
    if (loaded && deck) MTG.showSetup?.({ mode: 'solo', deck });
  });
}
MTG.bindLandingCompass(page, openSolo, previewMatch);
page.querySelectorAll('[data-menu-action="solo"]').forEach(button => {
  button.onclick = () => openSolo(button.dataset.menuDeck || null);
});
page.querySelectorAll('[data-menu-action="live"]').forEach(button => { button.onclick = () => MTG.offerLive(page, () => loadGame('online')); });
async function showStandard() {
  if (await loadGame('standard')) await MTG.showStandard();
}
page.querySelectorAll('[data-menu-action="standard"]').forEach(button => { button.onclick = showStandard; });
page.querySelector('[data-menu-action="adventure"]').onclick = async () => {
  if (await loadGame('adventure')) MTG.openSoloAdventure();
};
page.querySelectorAll('[data-menu-action="import"]').forEach(button => {
  button.onclick = async () => {
    if (await loadGame('import')) globalThis.MTG?.showDeckImport?.();
  };
});

window.render_game_to_text = () => JSON.stringify({
  mode: 'menu',
  games: MTG.positionDialogState?.(), live: page.dataset.liveStatus || 'unknown',
  compass: MTG.deckCompassState(page),
  atlas: MTG.deckAtlasState?.() || null,
  replay: MTG.tableCompassState?.() || null,
  turnPractice: MTG.turnPracticeState?.() || null,
  trial: MTG.trialPickerState?.() || null,
  training: MTG.combatTrainingState(),
  studio: MTG.tableStudioState?.() || null,
  deckCount: MTG.landingCounts().decks,
  actions: [...page.querySelectorAll('#primary-actions [data-menu-action] b, .solo-formats b')].map(label => label.textContent.trim()).concat('Guide'),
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
} else if (initialParams.get('format') === 'standard') {
  void showStandard();
} else if (initialParams.get('practice') === 'effects' && !['view','match','daily'].some(key => initialParams.has(key))) {
  void showEffects(initialParams.get('scene') || undefined);
} else if (initialParams.get('compass') === '1' && !['view','match','daily','practice'].some(key => initialParams.has(key))) {
  page.querySelector('.dc-expand').click();
} else if (['solo', 'library', 'live', 'adventure'].includes(guideAction)) {
  guideURL.searchParams.delete('open');
  history.replaceState(null, '', guideURL);
  const action = guideAction === 'library' ? 'import' : guideAction;
  page.querySelector(`[data-menu-action="${action}"]`).click();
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
