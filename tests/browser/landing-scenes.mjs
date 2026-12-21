// Run with GAME_URL pointing to either a development or bundled client.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import express from 'express';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../', import.meta.url));
const server = process.env.GAME_URL ? null : express()
  .get('/api/account', (_, res) => res.json({ user: null }))
  .use(express.static(root)).listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const base = process.env.GAME_URL || `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [], videos = [];
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', res => {
    if (res.status() >= 400 && res.url().includes('/assets/')) errors.push(res.url());
  });
  page.on('request', req => { if (req.url().endsWith('/orrery.mp4')) videos.push(req.url()); });
  await page.goto(base);
  const scene = page.locator('.lobby-scene');
  await scene.locator('.ember').first().waitFor({state:'attached'});
  assert.equal(videos.length, 0);
  await page.getByRole('button', {name:'Next artwork'}).click();
  await scene.locator('img[src$="duelist.webp"]').waitFor();
  await page.keyboard.press('ArrowRight');
  await scene.locator('video.is-playing').waitFor();
  assert.equal(await scene.locator('video').evaluate(video => video.muted && video.playsInline), true);
  assert.ok(videos.length > 0);
  assert.equal(await page.evaluate(() => !!MTG.DECKS), false, 'artwork loads without game data');
  console.log('PASS manual artwork, keyboard navigation and on-demand silent video');

  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.reload();
  await scene.locator('img[src$="orrery.webp"]').waitFor();
  assert.equal(await scene.locator('video,.ember').count(), 0);
  assert.equal(await page.locator('[data-art="orrery"]').getAttribute('aria-pressed'), 'true');
  for (const [width, height] of [[320,568],[390,844],[844,390],[1024,768],[1440,960],[1920,1080]]) {
    await page.setViewportSize({width, height});
    const clipped = await page.evaluate(() => Array.from(document.querySelectorAll(
      '.mainmenu-nav a,.mainmenu-nav button,.mainmenu-actions button,.lobby-scenes button,.lobby-mode,.lobby-deck button'
    )).filter(node => {
      const r = node.getBoundingClientRect();
      return r.width < 24 || r.height < 24 || r.left < -1 || r.right > innerWidth + 1;
    }).map(node => node.className || node.textContent));
    assert.deepEqual(clipped, [], width + 'px');
  }
  await page.locator('.pod-today').click();
  await page.locator('dialog.pod-challenge').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('[data-menu-deck="Planar Portal"]').click();
  await page.locator('.mainmenu-onboarding-start').click();
  await page.locator('.deckspotlight').waitFor({timeout: 90000});
  assert.equal(await page.evaluate(() => MTG.renderGameState().selectedDeck), 'Planar Portal');
  await page.keyboard.press('Escape');
  await page.locator('.setuphome').click();
  await scene.locator('img[src$="orrery.webp"]').waitFor();
  assert.equal(await page.locator('.lobby-scenes').count(), 1);
  await page.locator('.qm-open').click();
  await page.locator('.quickmatch[open]').waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS saved art, reduced motion, phone and desktop controls, daily pod, guide, featured deck and return to menu');
} finally {
  await browser.close();
  server?.close();
}
