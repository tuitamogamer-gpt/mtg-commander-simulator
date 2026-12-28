// The table opens with the cards of built-in decks only. The rest of the card
// collection is loaded when an imported deck needs it: here, when My Library
// opens, and when a problem report with an imported deck is chosen. A player
// who already has saved imported lists gets it before the table opens.
// `?catalog=startup` and `?catalog=visitor` ask for those paths; a page under
// automation would otherwise load the complete collection first.
// Run like the other browser suites: PLAYWRIGHT_MODULE may point to an
// installed Playwright package. Set GAME_BUILD=1 after npm run build:web
// to test the packaged files, or GAME_URL to select an existing preview.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {projectRoot, soloApp} from './helpers/solo-app.mjs';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.env.GAME_BUILD ? projectRoot + 'dist/web' : projectRoot;
const server = process.env.GAME_URL ? null : soloApp(root).listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const base = process.env.GAME_URL || `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({headless: true,
  ...(process.env.BROWSER_EXECUTABLE ? {executablePath: process.env.BROWSER_EXECUTABLE} : {})});
const errors = [];

async function open(viewport, catalog, stored = {}) {
  const page = await browser.newPage(viewport);
  const requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  await page.addInitScript(items => {
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, value);
    window.catalogProgress = {};
    window.addEventListener('mtg:card-catalog-progress', ({detail}) => {
      window.catalogProgress[detail.phase] = detail;
    });
  }, {mtgOnboardingComplete: '1', ...stored});
  const url = new URL(base);
  url.searchParams.set('catalog', catalog);
  await page.goto(url.href);
  const bundled = requests.some(path => /\/bundle\/public-entry-[\w-]+\.js$/.test(path));
  if (process.env.GAME_BUILD) assert.ok(bundled, 'the release entry point is in use');
  const sources = () => requests.filter(path => path.includes('/src/oracle-batches/'));
  const packs = () => requests.filter(path => /\/bundle\/cards-[a-f0-9]+\.json(?:\.gz)?$/.test(path));
  const transfers = () => sources().length + packs().length;
  // Each packed file holds multiple batches. Check both the requests and
  // the number of rule sets actually registered by the engine.
  const checkCollection = async () => {
    if (!bundled) {
      assert.ok(sources().length > 200, 'the source client loaded the full batch list');
      return;
    }
    assert.equal(sources().length, 0);
    const {download, rules} = await page.evaluate(() => window.catalogProgress);
    assert.ok(download?.total > 0 && rules?.total > 200);
    const files = packs();
    assert.equal(files.length, download.total);
    assert.equal(new Set(files).size, download.total);
    assert.equal(download.completed, download.total);
    assert.equal(rules.completed, rules.total);
  };
  return {page, requests, bundled, transfers, checkCollection};
}

let importedList = null;
try {
  for (const [label, viewport] of [['1440px', {viewport: {width: 1440, height: 900}}],
    ['390px', {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}]]) {
    const {page, requests, bundled, transfers, checkCollection} = await open(viewport, 'startup');
    const started = Date.now();
    await page.locator('[data-menu-action="solo"]').first().click();
    await page.locator('.deckentry').first().waitFor({timeout: 120000});
    const opened = Date.now() - started;
    const table = await page.evaluate(() => ({complete: MTG.oracleCatalogComplete(), definitions: Object.keys(MTG.DEFS).length,
      decks: Object.keys(MTG.DECKS).length, counted: MTG.landingCounts().importableCards, summary: MTG.CATALOG_SUMMARY.importableCards}));
    assert.equal(table.complete, false, `${label}: the table opens before the complete collection`);
    assert.equal(transfers(), 0, `${label}: no Oracle batch is requested to open the table`);
    const startup = bundled ? /\/bundle\/app-startup-[\w-]+\.js$/ : /\/src\/app-startup\.js$/;
    assert.ok(requests.some(path => startup.test(path)) && !requests.some(path => path.endsWith('/src/app.js')),
      `${label}: the page loads the startup list`);
    assert.ok(table.decks >= 180 && table.definitions > 6000 && table.definitions < 12000, `${label}: ${JSON.stringify(table)}`);
    assert.equal(table.counted, table.summary, `${label}: the page still counts every importable card`);
    console.log(`PASS ${label} the table opens with ${table.definitions} definitions and no Oracle batch (${opened} ms)`);

    // A real game with built-in decks, through the setup screens.
    const startupNames = await page.evaluate(() => Object.keys(MTG.DEFS));
    await page.locator('.decksearch input').fill('Quick Draw');
    await page.locator('.deckcard:visible').first().click();
    await page.locator('.deckspotlightcontinue').click();
    await page.locator('.podpresets').evaluate(details => { details.open = true; });
    await page.locator('[data-pod-preset="classic"]').click();
    await page.locator('.setupnext').click();
    await page.locator('.reviewstart').click();
    await page.waitForFunction(() => window._ui?.pending?.q.type === 'mulligan', undefined, {timeout: 60000});
    const game = await page.evaluate(() => ({complete: MTG.oracleCatalogComplete(), players: _game.players.length,
      cards: _game.players.map(player => player.library.length + player.hand.length + player.command.length),
      unknown: _game.players.flatMap(player => [...player.library, ...player.hand, ...player.command]).filter(card => !card.def || !card.def.name).length}));
    assert.deepEqual(game, {complete: false, players: 4, cards: [100, 100, 100, 100], unknown: 0}, `${label}: ${JSON.stringify(game)}`);
    assert.equal(transfers(), 0, `${label}: a game with built-in decks needs no Oracle batch`);
    console.log(`PASS ${label} a four-player game with built-in decks starts without the rest of the collection`);

    // My Library: the collection completes while the list is pasted, and a
    // list with a card outside the startup subset passes the check.
    await page.evaluate(() => MTG.exitToMainMenu());
    await page.locator('[data-menu-action="import"]:visible').first().click();
    await page.locator('.mainmenu-deckimport-text').waitFor();
    await page.waitForFunction(() => MTG.oracleCatalogComplete(), undefined, {timeout: 180000});
    await checkCollection();
    const list = await page.evaluate(known => {
      const loaded = new Set(known), deck = MTG.DECKS['Quick Draw'];
      const inDeck = new Set(deck.cards.map(row => row.name));
      const identity = new Set(MTG.cardColorIdentity(MTG.DEFS[deck.commander]));
      // A card no built-in deck uses, legal in this deck's colors.
      const outside = Object.values(MTG.CARD_CATALOG).find(card => !loaded.has(card.name) && !inDeck.has(card.name) &&
        card.deckImportEligible && card.commanderLegality === 'legal' && !/Land|Basic/.test(card.typeLine) &&
        !card.name.includes('//') && card.colorIdentity.length > 0 && card.colorIdentity.every(color => identity.has(color)));
      const swapped = deck.cards.find(row => row.name !== deck.commander && !MTG.DEFS[row.name].types.includes('Land') && row.n === 1);
      const lines = ['Commander', `1 ${deck.commander} *CMDR*`, '', 'Deck'];
      for (const row of deck.cards) {
        if (row.name === deck.commander) continue;
        lines.push(`${row.n} ${row === swapped ? outside.name : row.name}`);
      }
      return {text: lines.join('\n'), outside: outside.name, swapped: swapped.name, definitions: Object.keys(MTG.DEFS).length};
    }, startupNames);
    assert.ok(!startupNames.includes(list.outside), `${label}: ${list.outside} was not loaded at startup`);
    assert.ok(list.definitions > 30000, `${label}: ${list.definitions} definitions after completion`);
    await page.locator('.mainmenu-deckimport-text').fill(list.text);
    await page.locator('.mainmenu-deckimport-check').click();
    await page.waitForFunction(() => ['ready', 'error'].includes(document.querySelector('.mainmenu-deckimport')?.dataset.importState), undefined, {timeout: 60000});
    const result = await page.evaluate(() => ({state: document.querySelector('.mainmenu-deckimport').dataset.importState,
      text: document.querySelector('.mainmenu-deckimport-result').textContent.slice(0, 300)}));
    assert.equal(result.state, 'ready', `${label}: the list with ${list.outside} passes: ${result.text}`);
    console.log(`PASS ${label} My Library completes the collection; a list with ${list.outside} is ready to play`);
    importedList = list;
    await page.close();
  }

  // Asked for the complete collection before the table opens: as before.
  {
    const {page, checkCollection} = await open({viewport: {width: 1440, height: 900}}, 'full');
    await page.locator('[data-menu-action="solo"]').first().click();
    await page.locator('.deckentry').first().waitFor({timeout: 180000});
    const table = await page.evaluate(() => ({complete: MTG.oracleCatalogComplete(), definitions: Object.keys(MTG.DEFS).length}));
    assert.equal(table.complete, true);
    assert.ok(table.definitions > 30000, JSON.stringify(table));
    await checkCollection();
    console.log(`PASS ?catalog=full opens the table with all ${table.definitions} definitions`);

    // A problem report of a game played with that imported list, written by
    // this page, which has every card.
    const report = await page.evaluate(text => {
      const name = 'Startup report deck';
      const imported = MTG.importCommanderDeck(text, {name});
      if (!imported.ok) return {error: imported.errors[0]?.message || 'the list did not pass'};
      MTG.hydrateImportedDeckLibrary([MTG.createImportedDeckRecord(imported, {id: 'deck-startup-report'})], {source: 'guest'});
      const setup = {deck: name, commanders: MTG.defaultCommanders(MTG.DECKS[name], MTG.DEFS), ai: 1,
        aiDecks: ['Elven Council'], aiStyles: ['balanced'], seed: '31'};
      const save = MTG.buildAccountSave({turnNo: 1}, setup, [], 'match-startup-report-0001');
      return {text: JSON.stringify({schema: MTG.PROBLEM_REPORT_SCHEMA, description: 'A game with an imported deck.',
        diagnostics: {reproduction: {mode: 'solo'}, checkpoint: {turn: 1}}, replay: save})};
    }, importedList.text);
    assert.ok(report.text, `the report is written: ${report.error}`);
    // The same list saved on this device, as My Library stores it.
    const saved = await page.evaluate(text => {
      const imported = MTG.importCommanderDeck(text, {name: 'Startup saved deck', register: false});
      MTG.upsertGuestImportedDeck(MTG.createImportedDeckRecord(imported, {id: 'deck-startup-saved'}));
      return {key: MTG.IMPORTED_LIBRARY_KEY, value: localStorage.getItem(MTG.IMPORTED_LIBRARY_KEY)};
    }, importedList.text);
    assert.ok(saved.value && saved.value.includes('Startup saved deck'), 'the list is saved on the device');
    await page.close();

    // Chosen in Diagnostics on a page that opened with the startup subset:
    // reading the report checks its decklist, so the collection completes
    // first, and the replay deals the imported deck.
    const visitor = await open({viewport: {width: 1440, height: 900}}, 'startup');
    await visitor.page.locator('[data-menu-action="solo"]').first().click();
    await visitor.page.locator('.deckentry').first().waitFor({timeout: 120000});
    await visitor.page.locator('.decksearch input').fill('Quick Draw');
    await visitor.page.locator('.deckcard:visible').first().click();
    await visitor.page.locator('.deckspotlightcontinue').click();
    assert.equal(await visitor.page.evaluate(() => MTG.oracleCatalogComplete()), false);
    await visitor.page.locator('.supportdiagnostics > summary').click();
    const chooser = visitor.page.waitForEvent('filechooser');
    await visitor.page.getByRole('button', {name: 'Open problem replay', exact: true}).click();
    await (await chooser).setFiles({name: 'problem-report.json', mimeType: 'application/json', buffer: Buffer.from(report.text)});
    await visitor.page.getByRole('button', {name: 'Start diagnostic replay', exact: true}).waitFor({timeout: 180000});
    assert.equal(await visitor.page.evaluate(() => MTG.oracleCatalogComplete()), true, 'the report is read from the complete collection');
    await visitor.checkCollection();
    await visitor.page.getByRole('button', {name: 'Start diagnostic replay', exact: true}).click();
    await visitor.page.waitForFunction(() => !!window._ui?.diagnosticReplay && _ui.pending?.q.type === 'mulligan', undefined, {timeout: 120000});
    const replay = await visitor.page.evaluate(outside => {
      const you = _game.players.find(player => !player.isAI);
      const cards = [...you.library, ...you.hand, ...you.command];
      return {deck: you.deckName || _ui.setup?.deck || null, cards: cards.length, outside: cards.some(card => card.def.name === outside)};
    }, importedList.outside);
    assert.equal(replay.cards, 100, JSON.stringify(replay));
    assert.equal(replay.outside, true, `the replay deals ${importedList.outside}: ${JSON.stringify(replay)}`);
    console.log(`PASS a problem report with an imported deck opens on a startup page and deals ${importedList.outside}`);
    await visitor.page.close();

    // A visitor's page decides by the player's saved lists. With none, the
    // table opens with the startup subset.
    const fresh = await open({viewport: {width: 1440, height: 900}}, 'visitor');
    await fresh.page.locator('[data-menu-action="solo"]').first().click();
    await fresh.page.locator('.deckentry').first().waitFor({timeout: 120000});
    assert.equal(await fresh.page.evaluate(() => MTG.oracleCatalogComplete()), false, 'a visitor without saved lists opens with the startup subset');
    assert.equal(fresh.transfers(), 0);
    await fresh.page.close();
    // With a saved list, the collection is complete when the table opens,
    // behind the loading message, and the saved deck is ready in My Library.
    const returning = await open({viewport: {width: 1440, height: 900}}, 'visitor', {[saved.key]: saved.value});
    await returning.page.locator('[data-menu-action="solo"]').first().click();
    await returning.page.locator('.deckentry').first().waitFor({timeout: 180000});
    assert.equal(await returning.page.evaluate(() => MTG.oracleCatalogComplete()), true, 'a player with a saved list opens with the complete collection');
    await returning.checkCollection();
    await returning.page.waitForFunction(() => MTG.DECKS['Startup saved deck']?.custom === true &&
      MTG.getImportedDeckLibrary().entries.some(entry => entry.id === 'deck-startup-saved' && entry.ready), undefined, {timeout: 60000});
    console.log('PASS a visitor without saved lists opens with the startup subset; with a saved list, with the complete collection');
    await returning.page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  if (server) server.close();
}
