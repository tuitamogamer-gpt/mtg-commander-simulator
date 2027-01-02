// Exercise the first visit, the in-game return home and an existing device save.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { soloApp } from './helpers/solo-app.mjs';

const playwright = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const engine = process.env.ENGINE || 'chromium';
const captures = process.env.GAME_QA_OUTPUT;
if (captures) await mkdir(captures, { recursive: true });
const server = soloApp(process.env.GAME_BUILD ? 'dist/web' : undefined).listen(0, '127.0.0.1');
await once(server, 'listening');
const url = `http://127.0.0.1:${server.address().port}/?catalog=visitor`;
const browser = await playwright[engine].launch({
  headless: true, executablePath: engine === 'chromium' ? process.env.CHROMIUM_PATH : undefined,
});
const page = await browser.newPage({ reducedMotion: 'reduce', hasTouch: true });
page.setDefaultTimeout(90000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const find = selector => page.locator(selector);
const tap = selector => find(selector).tap();
const solo = '#primary-actions [data-menu-action="solo"]';
const live = '#primary-actions [data-menu-action="live"]';
const shortcuts = ['.qm-open', '.player-positions'];
const layouts = [[1440, 900], [1280, 720], [844, 390], [768, 1024], [667, 375], [568, 320], [390, 844], [320, 568]];

async function resize(width, height, screen) {
  await page.setViewportSize({ width, height });
  await page.evaluate(async () => {
    await document.fonts.ready;
    scrollTo({ top: 0, behavior: 'instant' });
  });
  // Force a painted frame after rotation. Headless WebKit can still use the
  // previous media-query layout for hit testing until the next paint.
  await page.screenshot({ path: captures && join(captures, `${engine}-${screen}-${width}x${height}.png`) });
}

function checkControls(selectors) {
  const problems = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) problems.push('horizontal overflow');
  for (const selector of selectors) {
    const nodes = document.querySelectorAll(selector);
    if (nodes.length !== 1) { problems.push(selector + ' count ' + nodes.length); continue; }
    const node = nodes[0], r = node.getBoundingClientRect();
    if (!r.width || !r.height || r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) {
      problems.push(selector + ' outside viewport');
    }
    const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!node.contains(target) || node.disabled) problems.push(selector + ' unreachable');
  }
  return problems;
}

async function reachable(...selectors) {
  // Native details and viewport units can finish reflowing after the tap or resize.
  // Never let the browser scroll a control into view while testing the first screen.
  const deadline = Date.now() + 2000;
  let failures;
  do {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
    failures = await page.evaluate(checkControls, selectors);
  } while (failures.length && Date.now() < deadline);
  assert.deepEqual(failures, [], JSON.stringify(page.viewportSize()));
}

async function home(sizes, screen) {
  await find('.qm-open').waitFor();
  await page.evaluate(() => MTGAccount.whenReady());
  assert.deepEqual(await find('#primary-actions [data-menu-action]').evaluateAll(nodes =>
    nodes.map(node => node.dataset.menuAction)), ['solo', 'live']);
  assert.equal(await find('.lobby-modes [data-menu-action="standard"], .lobby-modes [data-menu-action="adventure"], .lobby-modes .pod-today').count(), 3);
  assert.equal(await find('.mainmenu-hero .harbor-compass, .mainmenu-hero .tt-invite').count(), 0);
  assert.equal(await find('#featured-decks .harbor-compass').count(), 1);
  for (const [width, height] of sizes) {
    await resize(width, height, screen);
    await reachable(solo, live, ...shortcuts, ...(screen === 'saved' ? ['.mainmenu-device-return'] : []));
  }
}

try {
  await page.goto(url);
  await home(layouts, 'first');
  await tap(solo);
  await reachable('.mainmenu-onboarding-close', '.mainmenu-onboarding-start');
  await page.keyboard.press('Escape');
  await find('.mainmenu-onboarding').waitFor({ state: 'detached' });
  await tap(solo);
  await tap('.mainmenu-onboarding-start');
  await find('.deckentry').first().waitFor();
  await tap('.setuphome');
  await home([[1280, 720], [320, 568]], 'return');
  console.log('PASS first visit, guide and return home show a single set of play controls');

  await tap(solo);
  await find('.deckentry').first().waitFor();
  const discover = '.deckdiscovery > summary', workshop = '.deckworkshop > summary';
  await reachable(discover, workshop, '.surprisedeck', '#deck-search');
  assert.equal(await find('.deckexplorerhead details[open]').count(), 0);
  await tap(workshop);
  await reachable('[data-workshop="build"]');
  await tap(discover);
  assert.equal(await find('.deckworkshop').evaluate(node => node.open), false);
  await reachable('.dc-gallery', '.deckexploreractions .deckcompare-open');
  await find('.dc-gallery').focus();
  await page.keyboard.press('Escape');
  assert.equal(await find(discover).evaluate(node => node === document.activeElement), true);
  await find('.deckentry .deckchoose').first().tap();
  await tap('[data-ai-count="1"]');
  await tap('.setupnext');
  await find('.reviewstart').waitFor();
  await reachable('.reviewback', '.reviewstart', '.reviewtemporary');
  await tap('.reviewstart');
  await page.waitForFunction(() => window._ui?.pending?.q?.type === 'mulligan' && MTGAccount.getLocalRecovery()?.save.matchId);
  const [savedId, deck] = await page.evaluate(() => {
    const save = MTGAccount.getLocalRecovery().save;
    return [save.matchId, save.summary.deck];
  });
  assert.equal(await page.evaluate(() => _game.players.length), 2);
  console.log('PASS deck tools, keyboard focus, pod size, review and a real opening hand');

  await page.goto(url);
  await home([[844, 390], [667, 375], [568, 320], [390, 844], [320, 568]], 'saved');
  assert.ok((await find('.mainmenu-device-return').innerText()).includes(deck));
  await tap('.qm-open');
  await reachable('.qm-dismiss', '.qm-go', '.qm-temporary', '.quickmatch .pp-copy-auto');
  assert.match(await find('.qm-go').innerText(), /Replace save/);
  await resize(667, 375, 'quick');
  await reachable('.qm-dismiss', '.qm-share', '.qm-go', '.qm-temporary');
  await tap('.qm-dismiss');
  await tap('.pod-today');
  await find('.pod-challenge .pp-copy-auto').waitFor();
  await reachable('.pod-dismiss', '.pod-days [aria-pressed="true"]', '.pod-start', '.pod-temporary');
  await resize(320, 568, 'daily');
  await reachable('.pod-dismiss', '.pod-start', '.pod-temporary', '.pod-challenge .pp-copy-auto');
  assert.match(await find('.pod-start').innerText(), /Replace save/);
  await tap('.pod-temporary');
  await page.waitForFunction(() => window._ui?.pending?.q?.type === 'mulligan');
  assert.equal(await page.evaluate(() => _ui.temporary), true);
  assert.equal(await page.evaluate(() => MTGAccount.getLocalRecovery().save.matchId), savedId);
  await page.goto(url);
  await tap('.mainmenu-device-return');
  await page.waitForFunction(() => window._ui?.pending?.q?.type === 'mulligan');
  assert.equal(await page.evaluate(() => _game.players.length), 2);
  assert.equal(await page.evaluate(() => MTGAccount.getLocalRecovery().save.matchId), savedId);
  assert.deepEqual(errors, []);
  console.log('PASS temporary Daily pod preserves the original duel and Continue restores it');
} finally {
  await browser.close();
  server.close();
}
