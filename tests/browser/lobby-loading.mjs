// Run after npm run build:web. Hold all noncritical stylesheets until the
// menu is usable and check both sides of the mobile artwork breakpoint.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { join } from 'node:path';
import { projectRoot, soloApp } from './helpers/solo-app.mjs';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const server = soloApp(join(projectRoot, 'dist/web')).listen(0,'127.0.0.1');
await once(server,'listening');
const base = 'http://127.0.0.1:'+server.address().port;
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH});
const errors = [];

async function delayTableStyles(width) {
  const page = await browser.newPage({ viewport:{width,height:920}, reducedMotion:'reduce', deviceScaleFactor:1 });
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(error.message));
  const requests = [];
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  const waiting = [];
  const {promise,resolve} = Promise.withResolvers();
  const hold = async route => {
    waiting.push(route.request().url());
    await promise;
    await route.continue();
  };
  await page.route('**/bundle/table-*.css', hold);
  await page.route('**/src/frontend-overhaul.css*', hold);
  return {page, requests, waiting, resolve};
}

async function checkMenu(width) {
  const {page, requests, waiting, resolve} = await delayTableStyles(width);
  const snapshot = () => page.evaluate(async () => {
    await document.fonts.ready;
    const selectors = ['.mainmenu-brand', '.mainmenu-navlinks a:last-child', '#mainmenu-title',
      '.mainmenu-actions [data-menu-action="solo"]', '.mainmenu-actions [data-menu-action="live"]',
      '.solo-formats', '.lobby-mode.qm-open', '.lobby-scene img'];
    return selectors.map(selector => {
      const el = document.querySelector(selector);
      const {x,y,width,height} = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      return [selector,Math.round(x),Math.round(y),Math.round(width),Math.round(height),css.fontSize,css.color];
    });
  });
  try {
    await page.goto(base+'/', {waitUntil:'domcontentloaded'});
    await page.locator('.lobby-scenes').waitFor({state:'attached'});
    await page.locator('.lobby-scene img').evaluate(img => img.decode());
    const early = await snapshot();
    assert.equal(waiting.length, 3, 'both table bundles and spotlight should still be pending');
    assert.ok(early.every(([,x,,w,h])=> x>=0 && w>0 && h>0 && x+w<=width+1), JSON.stringify(early));
    const hero = requests.filter(url => /\/menu\/harbor(-1280)?\.webp$/.test(url));
    assert.deepEqual(hero,[width<=780?'/assets/menu/harbor-1280.webp':'/assets/menu/harbor.webp']);
    await page.locator('.mainmenu-navlinks a[href="./guides/"]').click({trial:true});
    await page.mouse.move(0,0); // Compare both snapshots without a hover state.
    resolve();
    await page.waitForLoadState('load');
    assert.deepEqual(await snapshot(), early, 'menu shifted after the table CSS loaded');
    assert.equal(await page.evaluate(()=>[...document.querySelectorAll('link[rel=stylesheet]')].every(l=>l.sheet && l.media!=='print')),true);
    assert.equal(await page.evaluate(()=>Boolean(globalThis.MTG.DECKS)),false);
    assert.equal(requests.some(path=>/\/bundle\/(?:cards-|app-startup-)/.test(path)),false);
    console.log('PASS',width,'px. Same layout before and after the table CSS, one hero, no game data.');
  } finally {
    resolve();
    await page.close();
  }
}

// A first-time arrival from a video or guide can open a dialog with no
// menu clicks. Its controls should already have their sizes and positions.
async function checkLink(width, query, selector) {
  const {page, waiting, resolve} = await delayTableStyles(width);
  const dialog = page.locator(selector);
  const snapshot = () => dialog.evaluate(async root => {
    await document.fonts.ready;
    return [root,...root.querySelectorAll('h2, button, input, select, footer')].flatMap(el => {
      const {x, y, width, height} = el.getBoundingClientRect();
      if (!width || !height) return [];
      const {fontSize, color, backgroundColor} = getComputedStyle(el);
      return [[el.className || el.tagName, ...[x,y,width,height].map(Math.round), fontSize, color, backgroundColor]];
    });
  });
  try {
    await page.goto(base+'/?'+query, {waitUntil:'domcontentloaded'});
    await dialog.waitFor();
    const early = await snapshot();
    assert.equal(waiting.length, 3);
    assert.ok(early.length >= 2 && early[0][1] >= 0 && early[0][1] + early[0][3] <= width+1);
    resolve();
    await page.waitForLoadState('load');
    assert.deepEqual(await snapshot(), early, `Controls moved for ${query} at ${width}px`);
    console.log('PASS', width, 'px. Stable controls for', query);
  } finally {
    resolve();
    await page.close();
  }
}

try {
  for (const width of [320,390,780,781,1024,1440]) await checkMenu(width);
  for (const width of [390,1280]) {
    for (const [query,selector] of [
      ['match=1.0.1509.31.28.29.32', '.quickmatch'],
      ['practice=combat', '.combat-lab'],
      ['practice=formations', '.formation-mode'],
      ['practice=turns&trial=Blight+Curse', '.tt-picker'],
      ['replay=1', '.table-replay'],
      ['open=solo', '.mainmenu-onboarding'],
    ]) await checkLink(width, query, selector);
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  server.close();
}
