import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const index = read('../index.html');
const publicEntry = read('../src/public-entry.js');
const landing = read('../src/modules/landing.js');
const main = read('../src/modules/main.js');
const ui = read('../src/modules/ui.js');
const css = read('../src/public-menu.css');
const api = read('../api/ws.js');
const vercel = JSON.parse(read('../vercel.json'));
const packageScript = read('../scripts/package-public.mjs');
const publicGuide = read('../PUBLIC_RELEASE.md');

test('public home is the default entry and exposes clear Solo, Live, import, guide, and setup routes', () => {
  assert.match(index, /id="setup" data-app-view="home" aria-busy="true"/);
  assert.match(index, /class="mainmenu mainmenu-boot"/);
  for (const home of [index, main]) {
    assert.match(home, /id="primary-actions"[^>]*>\s*<button[^>]*class="mainmenu-primary" data-menu-action="solo"[^>]*>[\s\S]*?<b>Play solo<\/b>/);
    assert.match(home, /class="mainmenu-secondary" data-menu-action="live"/);
  }
  assert.match(index, /class="mainmenu-import-action" data-menu-action="import"/);
  assert.match(index, /assets\/menu\/pod-mark\.svg/);
  assert.match(index, /class="mainmenu-skip" href="#primary-actions"/);
  assert.match(index, /class="mainmenu mainmenu-boot"[^>]*>[\s\S]*?class="mainmenu-skip"/);
  assert.match(main, /if \(!bootPage\) page\.innerHTML = `[\s\S]*?class="mainmenu-skip"/);
  assert.match(index, /class="mainmenu-navlinks" aria-label="Explore Commander Simulator"/);
  assert.match(landing, /id="how-it-works"/);
  assert.match(index, /viewport-fit=cover/);
  assert.doesNotMatch(index, /id="desktop-only"/);
  assert.match(index, /type="module" src="\.\/src\/public-entry\.js"/);
  assert.doesNotMatch(index, /type="module" src="\.\/src\/(?:app|data)\.js"/);
  assert.match(index, /rel="preload" as="image" href="\.\/assets\/menu\/harbor\.webp" type="image\/webp" fetchpriority="high" media="\(min-width: 781px\)"/);
  assert.match(index, /rel="preload" as="image" href="\.\/assets\/menu\/harbor-1280\.webp" type="image\/webp" fetchpriority="high" media="\(max-width: 780px\)"/);
  for (const home of [index, main]) {
    assert.match(home, /class="lobby-scene" data-scene="harbor"[^>]*><picture><source media="\(max-width: 780px\)" srcset="\.\/assets\/menu\/harbor-1280\.webp"><img src="\.\/assets\/menu\/harbor\.webp" alt="" fetchpriority="high">/);
  }
  assert.match(main, /function renderMainMenu\(\)/);
  assert.match(main, /renderMainMenu\(\);[\s\S]*const smoke = initialParams/);
  assert.match(main, /data-menu-action="solo"/);
  assert.match(main, /data-menu-action="live"/);
  assert.match(main, /data-menu-action="import"/);
  assert.match(main, /data-menu-action="tour"/);
  assert.match(main, /mtgOnboardingComplete/);
  assert.match(main, /root\.removeAttribute\('aria-busy'\)/);
  assert.match(main, /function renderSetup\(options = \{\}\) \{[\s\S]*?root\.innerHTML = '';[\s\S]*?root\.removeAttribute\('aria-busy'\)/);
  assert.match(main, /const pendingSetupMode = window\.__mtgPendingSetupMode/);
  assert.match(main, /document\.readyState === 'loading'/);
  assert.match(main, /renderSetup\(\{ mode: continueMode \|\| 'solo', \.\.\.\(deck \? \{ deck \} : \{\}\) \}\)/);
  assert.match(main, /renderSetup\(\{ mode: 'online' \}\)/);
  assert.match(main, /head\.querySelector\('\.setuphome'\)\.onclick = \(\) => \{[\s\S]*?renderMainMenu\(\)/);
  assert.match(main, /mode: 'menu'/);
});

test('My Library checks imports and offers both local building and the external Moxfield link', () => {
  assert.match(index, /<b>My Library<\/b><small>Import &amp; saved decks<\/small>/);
  assert.match(main, /<h2 id="deckimport-title">Import your decklist here<\/h2>/);
  assert.match(main, /class="mainmenu-deckimport-text"/);
  assert.match(main, /class="mainmenu-deckimport-check">Check decklist/);
  assert.match(main, /class="mainmenu-deckimport-start" disabled>Save to My Library/);
  assert.match(main, /class="mainmenu-decklibrary"/);
  assert.match(main, /U\.importCommanderDeck\(textInput\.value/);
  assert.match(main, /saveImportedDeckToLibrary\(currentValidation\)/);
  assert.match(main, /U\.prepareSavedImportedCommanderDeck\(card\.dataset\.deckId\)/);
  assert.match(main, /U\.prepareSavedImportedCommanderDeck\(saved\.id\)/);
  assert.match(main, /renderSetup\(\{ mode: 'solo', importedDeckId: id \}\)/);
  // Every deck now reaches the review step, including imported lists.
  assert.match(main, /startBtn\.onclick = \(\) => setSetupStage\('review'\)/);
  assert.match(main, /state\.importedLibraryOwner !== currentImportedLibraryOwner\(\)/);
  assert.match(main, /if \(!saved \|\| saved\.id !== record\.id\) throw new Error/);
  assert.match(main, /U\.validateImportedDeckRecord\(record\)/);
  assert.match(main, /U\.loadGuestImportedDeckLibrary\(\)/);
  assert.match(main, /https:\/\/moxfield\.com\//);
  assert.match(main, /open Deck builder to start on this device/);
  assert.match(main, /querySelector\('\.decklibrarynav'\)\.after\(workshopActions\(close\)\)/);
  assert.match(main, /Cards not yet certified for this engine are listed before the game starts/);
  assert.match(publicEntry, /loadGame\('import'\)/);
  assert.match(publicEntry, /globalThis\.MTG\?\.showDeckImport\?\.\(\)/);
  assert.match(css, /\.mainmenu-deckimport-panel/);
  assert.match(css, /\.mainmenu-deckimport-result\[data-state="error"\]/);
  assert.match(css, /\.mainmenu-deckimport-start:disabled/);
  assert.match(css, /\.mainmenu-decklibrary-card\.is-unavailable/);
});

test('first-game onboarding explains the complete user decision model without external AI claims', () => {
  const home = main.slice(main.indexOf('function renderMainMenu'), main.indexOf('function renderSetup'));
  const guideStart = home.indexOf('const openGuide =');
  const guideEnd = home.indexOf('const openDeckImport =', guideStart);
  assert.ok(guideStart >= 0 && guideEnd > guideStart, 'the onboarding guide has an explicit source boundary');
  const guide = home.slice(guideStart, guideEnd);
  assert.match(guide, /Your deck is complete/);
  assert.match(guide, /You control one seat/);
  assert.match(guide, /HOLD opens priority/);
  assert.match(guide, /Review before you proceed/);
  assert.match(guide, /Solo Coach can check your hand/);
  assert.doesNotMatch(guide, /[—–]/);
  assert.match(guide, /U\.enhanceDialog\(overlay, dialog/);
  assert.match(publicEntry, /Your deck is complete/);
  assert.match(publicEntry, /HOLD opens priority/);
  assert.match(publicEntry, /dialog\.setAttribute\('role', 'dialog'\)/);
  assert.match(publicEntry, /closeButton\.focus\(\{ preventScroll: true \}\)/);
  assert.match(publicEntry, /dialog\.scrollTop = 0/);
  assert.match(publicEntry, /document\.body\.classList\.add\('mainmenu-dialog-open'\)/);
  assert.match(main, /initialFocus: dialog\.querySelector\('\.mainmenu-onboarding-close'\)/);
  assert.match(main, /setupTitle\.tabIndex = -1/);
  assert.match(main, /setupTitle\.focus\(\{ preventScroll: true \}\)/);
});

test('heavy rules and deck modules wait for a real setup or deep-link request', () => {
  assert.match(publicEntry, /await import\('\.\/data\.js'\)/);
  // The page loads the startup list: every module, and the cards of built-in
  // decks. The rest of the card collection waits for an imported deck.
  assert.match(publicEntry, /await import\('\.\/app-startup\.js'\)/);
  assert.doesNotMatch(publicEntry, /import\('\.\/app\.js'\)/);
  assert.doesNotMatch(publicEntry, /oracle-batches|oracle-catalog-full/);
  assert.match(publicEntry, /window\.__mtgPendingSetupMode = mode/);
  assert.match(publicEntry, /new URLSearchParams\(window\.location\.search\)/);
  assert.match(publicEntry, /room.*onlineSmoke.*smokeDeck/s);
  assert.match(publicEntry, /root\.appendChild\(veil\)/);
  assert.match(publicEntry, /page\.inert = true/);
});

test('public menu is responsive, motion-safe, and uses real game artwork', () => {
  assert.ok(index.indexOf('./src/public-menu.css') < index.indexOf('./src/frontend-overhaul.css'));
  assert.match(index, /\.\/src\/frontend-overhaul\.css(?:\?v=[\w-]+)?" media="print" onload="this\.media='all'"/);
  assert.match(css, /#setup\[data-app-view="home"\]/);
  assert.match(css, /commander-war-room\.webp/);
  assert.match(css, /@media \(max-width: 900px\)/);
  assert.match(css, /@media \(max-width: 600px\)/);
  assert.match(css, /@media \(max-width: 900px\) and \(max-height: 650px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /min-height: calc\(100 \* var\(--dvhu\)\)/);
  assert.match(css, /\.mainmenu-card img \{[\s\S]*?height: auto/);
  assert.match(css, /\.mainmenu-proof \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
  assert.match(css, /:is\(a, button\):focus-visible/);
  assert.match(css, /env\(safe-area-inset-top\)/);
  assert.match(css, /translateY\(calc\(-100% - max\(10px, env\(safe-area-inset-top\)\)\)\)/);
  assert.doesNotMatch(css, /addEventListener\(['"]scroll/);
});

test('cold and warm landing menus share public sections and the same accessibility contract', () => {
  assert.match(publicEntry, /MTG\.landingDetailsMarkup\(\)/);
  assert.match(main, /U\.landingDetailsMarkup\(nDecks\)/);
  assert.match(publicEntry, /MTG\.bindLandingPreview\(page\)/);
  assert.match(main, /U\.bindLandingPreview\(page\)/);
  assert.match(landing, /From deck to table/);
  assert.match(landing, /id="featured-decks"/);
  // The table preview is an open section of the scroll, not a disclosure.
  assert.match(landing, /<section id="the-table" class="mainmenu-showcase" aria-labelledby="table-preview-title">/);
  assert.doesNotMatch(landing, /mainmenu-preview-disclosure/);
  assert.match(landing, /class="mainmenu-finale"[\s\S]*?data-menu-action="solo"[\s\S]*?data-menu-action="live"/);
  // Scroll motion tags what it animates itself and stands down for reduced motion.
  assert.match(landing, /U\.scrollMotionAllowed = \(\) => !document\.body\.classList\.contains\('reduced-motion'\)/);
  assert.match(landing, /prefers-reduced-motion: reduce/);
  assert.match(landing, /element\.dataset\.reveal = kind/);
  assert.match(landing, /addEventListener\('scroll', refresh, \{ passive: true \}\)/);
  assert.match(landing, /class="mainmenu-livecheck"[^>]*role="status" aria-live="polite"/);
  for (const source of [index, main]) {
    assert.match(source, /Commander<br><em>Simulator<\/em>/);
    assert.match(source, /class="mainmenu-trust"/);
    assert.match(source, /data-menu-action="solo"/);
    assert.match(source, /data-menu-action="live"/);
  }
});

test('share previews and the official fan-project notice are present', () => {
  assert.match(index, /name="description"/);
  assert.match(index, /property="og:title"/);
  assert.match(index, /property="og:image" content="https:\/\/www\.mtgpod\.xyz\/assets\/menu\/mtg-pod\.jpg"/);
  assert.match(index, /property="og:image:width" content="1200"/);
  assert.match(index, /property="og:image:height" content="630"/);
  assert.match(index, /name="twitter:card" content="summary_large_image"/);
  assert.match(landing, /unofficial Fan Content permitted under the/);
  assert.match(landing, /company\.wizards\.com\/en\/legal\/fancontentpolicy/);
  assert.match(publicGuide, /Fan project notice/);
});

test('Arena exits return to the new main menu instead of bypassing it', () => {
  assert.match(ui, /action\('Main menu', soloSaveAvailable/);
  assert.match(ui, /typeof MTG\.exitToMainMenu === 'function'/);
  assert.match(ui, /const setup = el\('button', 'pbtn', 'Main menu'\)/);
  assert.match(main, /MTG\.exitToMainMenu = \(\) => \{[\s\S]*?location\.replace\(location\.pathname\)/);
});

test('public backend response and hosting headers are safe for an audience build', () => {
  assert.match(api, /response\.set\('Cache-Control', 'no-store'\)/);
  assert.match(api, /Live room storage is unavailable\./);
  const headers = vercel.routes.slice(0, vercel.routes.findIndex(rule => rule.handle === 'filesystem'))
    .flatMap(rule => Object.entries(rule.headers || {})).map(([key, value]) => key + ':' + value);
  assert.ok(headers.some(value => value.startsWith('X-Content-Type-Options:nosniff')));
  assert.ok(headers.some(value => value.startsWith('Referrer-Policy:strict-origin-when-cross-origin')));
  assert.ok(headers.some(value => value.startsWith('Permissions-Policy:')));
  assert.ok(headers.some(value => value.includes('max-age=31536000, immutable')));
});

test('public archive script includes local media, backend, tests, and integrity verification', () => {
  assert.match(packageScript, /'assets'/);
  assert.match(packageScript, /'api'/);
  assert.match(packageScript, /'server'/);
  assert.match(packageScript, /'tests'/);
  assert.match(packageScript, /spawnSync\('unzip', \['-tq', output\]/);
  assert.match(packageScript, /commander-simulator-public\.zip/);
});
