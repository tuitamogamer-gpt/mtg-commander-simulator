// Run with node tests/browser/quick-play-lands.mjs. GAME_URL can point at a dev server.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import express from 'express';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../', import.meta.url));
const app = express().get('/api/account', (_, res) => res.json({ user: null })).use(express.static(root));
const server = process.env.GAME_URL ? null : app.listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const base = process.env.GAME_URL || `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
const errors = [];
try {
  for (const [width, height] of [[1440, 920], [390, 844], [844, 390]]) {
    const touch = width < 900;
    const p = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion: 'reduce' });
    p.setDefaultTimeout(10000);
    p.on('pageerror', error => errors.push(error.message));
    await p.addInitScript(() => {
      localStorage.setItem('mtgReducedMotion', '1');
      localStorage.setItem('mtgOnboardingComplete', '1');
    });
    const first = selector => p.locator(selector + ':visible').first();
    const press = element => touch ? element.tap() : element.click();
    const toggle = async previous => {
      await press(first('.menubutton'));
      await press(first('[data-settings-tab=table]'));
      const setting = first('[data-setting=quick-play-lands]');
      assert.equal(await setting.getAttribute('aria-checked'), String(previous));
      await press(setting);
      assert.equal(await setting.getAttribute('aria-checked'), String(!previous));
      await press(first('.settingsdone'));
    };
    await p.goto(base + '/?smokeDeck=Quick%20Draw&seed=11081&catalog=startup', { waitUntil: 'domcontentloaded' });
    await press(first('.modal .pbtn.primary'));
    await p.evaluate(() => { _game.speedFactor = 0; });
    for (let i = 0; i < 150 && !await p.evaluate(() => _ui.pending?.q.type === 'main'); i++) {
      const next = p.locator('button.pbtn:visible').filter({ hasText: /^(Proceed|Continue to my turn|Keep)/ });
      if (await next.count()) await press(next.first());
      else await p.waitForTimeout(100);
    }
    const iid = await p.evaluate(() => _ui.pending.q.lands[0].iid);
    const card = '.hand .hcard[data-iid="' + iid + '"]';
    const inspect = first(card + ' .quick-land-inspect');
    const play = first(card + ' .quick-land-play');
    const checkSheet = async target => {
      await press(target);
      await p.locator('.sheetacts button').filter({ hasText: /Play land/ }).waitFor();
      await press(first('.sheet button[aria-label="Close card details"]'));
      assert.equal(await p.evaluate(() => _ui.me.landsPlayed), 0);
    };
    // The plays list is available even with the optional hand shortcut off.
    // Inspecting a land returns to its row without spending the land drop.
    const count = await p.evaluate(() => {
      const q = _ui.pending.q;
      return q.lands.length + q.casts.length + q.acts.length;
    });
    if (touch) await press(first('.plays-open'));
    else await p.keyboard.press('p');
    await p.getByRole('dialog', {name: 'Available plays'}).waitFor();
    assert.equal(await p.locator('.plays-action').count(), count);
    await checkSheet(first('.plays-inspect'));
    await p.waitForFunction(() => document.activeElement?.dataset.inspectPlay === '0');
    if (touch) await press(first('.plays-panel .quickmenuclose'));
    else await p.keyboard.press('p');
    assert.equal(await p.locator('.plays-panel').count(), 0);
    assert.equal(await p.locator('.quick-land-play').count(), 0);
    await checkSheet(first(card));
    await toggle(false);
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('mtgPlayerPreferences')).quickPlayLands), true);
    assert.equal(await p.evaluate(() => {
      const q = _ui.pending.q, c = q.lands[0];
      return _ui.canQuickPlayLand(_game, c, q);
    }), true);
    await checkSheet(inspect);
    if (!touch) {
      await inspect.focus();
      await p.keyboard.press('ArrowRight');
      assert.equal(await p.evaluate(() => document.activeElement.closest('.hcard')?.dataset.iid !== String(_ui.pending.q.lands[0].iid)), true);
      await p.keyboard.press('ArrowLeft');
      assert.equal(await inspect.evaluate(b => document.activeElement === b), true);
      await toggle(true);
      assert.equal(await p.locator('.quick-land-play').count(), 0);
      await toggle(false);
      await inspect.focus();
      await p.keyboard.press('Tab');
      assert.equal(await play.evaluate(b => document.activeElement === b), true);
    }
    if (!await play.count() && touch) await press(first('.handexpand'));
    await play.waitFor();
    const rect = await play.boundingBox();
    assert.ok(rect.height >= (touch ? 44 : 30));
    await p.screenshot({ path: root + 'output/quick-play/' + width + '.png', animations: 'disabled' });
    if (touch) await play.tap();
    else await p.keyboard.press('Enter');
    await p.waitForFunction(id => _game.bf().some(c => c.iid === id), iid);
    assert.equal(await p.evaluate(() => _ui.me.landsPlayed), 1);
    assert.equal(await p.locator('.sheet, .quick-land-play').count(), 0);
    console.log('PASS', width, height, 'single validated land play');
    await p.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server?.close();
}
