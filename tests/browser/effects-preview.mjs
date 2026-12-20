import assert from 'node:assert/strict';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import express from 'express';
import {createAccountHandler, MemoryAccountStore} from '../../api/account.js';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../', import.meta.url));
const server = process.env.GAME_URL ? null : express()
  .use('/api/account', createAccountHandler({store: new MemoryAccountStore(), limiter: null}))
  .use(express.static(root)).listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const base = process.env.GAME_URL || `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH || undefined});
try {
  for (const [width, height, calm] of [[1440, 900, false], [320, 568, true]]) {
    const page = await browser.newPage({
      viewport: {width, height}, isMobile: calm, hasTouch: calm, reducedMotion: calm ? 'reduce' : 'no-preference',
    });
    page.setDefaultTimeout(8000);
    const errors = [];
    const films = new Set();
    page.on('response', response => {
      const match = new URL(response.url()).pathname.match(/\/(eclipse-burst|star-gate|frostbreak)\.webp$/);
      if (match && response.ok()) films.add(match[1]);
    });
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem('mtgOnboardingComplete', '1');
      localStorage.setItem('mtgAudioPreferences', JSON.stringify({muted:true, music:14, effects:25}));
    });
    await page.goto(`${base}/?catalog=visitor&practice=effects`);
    const preview = page.locator('.effects-preview');
    const result = preview.locator('[role=status]');
    const sound = preview.locator('.ep-audio');
    const complete = (scene, text) => page.waitForFunction(([scene, text]) => {
      const section = document.querySelector('.effects-preview');
      return section?.dataset.scene === scene && section.dataset.state === 'complete'
        && section.querySelector('[role=status]').textContent.includes(text);
    }, [scene, text]);
    await preview.locator('.ep-replay').waitFor({timeout: 30000});
    const stored = () => page.evaluate(() => ({...localStorage}));
    const initial = await stored();
    assert.equal(await page.locator('#game').evaluate(el => getComputedStyle(el).pointerEvents), 'none');
    assert.equal(await sound.getAttribute('aria-pressed'), 'false');
    assert.equal(await preview.locator('.ep-scenes [data-scene]').count(), 5);
    assert.equal(await preview.locator('button').evaluateAll(nodes => nodes.every(button => {
      const r = button.getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
    })), true);
    await page.waitForFunction(() => MTG.boardWipeState?.()?.count === 12);
    assert.equal(await page.evaluate(() => MTG.boardWipeState().calm), calm);
    if (!calm) {
      assert.equal(await page.evaluate(() => MTG.boardWipeState().units.filter(u => u.shown).length), 12);
      assert.equal(await page.locator('.wipefx-mark').count(), 12);
    }
    await complete('wipe', '12 creatures destroyed');
    assert.match(await result.innerText(), /Wrath of God/);

    // Observe the real presentation route and the public stack target.
    await page.evaluate(() => {
      window.played = [];
      const counter = MTG.UI.prototype.showCounterspellEffect;
      MTG.UI.prototype.showCounterspellEffect = function (event) {
        played.push([event.stackObject?.card?.name, event.audioFacts?.counteredSpellManaValue, event.source?.name]);
        return counter.call(this, event);
      };
      // Measure before the camera and life total animate on a large hit.
      const damage = MTG.UI.prototype.showDamageEffect;
      MTG.UI.prototype.showDamageEffect = function (event) {
        window.lifePosition = document.querySelector('.myboard .melife').getBoundingClientRect().toJSON();
        return damage.call(this, event);
      };
    });
    await preview.locator('[data-scene=arrival]').click();
    await complete('arrival', '7/7');
    await page.locator('.battlefieldarrival.commander').waitFor({state:'attached'});
    assert.equal(await page.locator('.arrivalvideo').count(), calm ? 0 : 1);
    await page.keyboard.press('3');
    await complete('powerhouse', '12/12');
    assert.equal(await page.locator('.battlefieldarrival.commander').count(), 0);
    await page.locator('.battlefieldarrival.powerhouse').waitFor({state:'attached'});
    await page.keyboard.press('4');
    await complete('damage', '33 → 21 life');
    await page.locator('.damage-pulse').waitFor({state:'attached'});
    const anchor = await page.locator('.damage-pulse').evaluate(hit => {
      return {x: parseFloat(hit.style.left), y: parseFloat(hit.style.top), life: window.lifePosition};
    });
    assert.ok(anchor.x >= anchor.life.left && anchor.x <= anchor.life.right &&
      anchor.y >= anchor.life.top && anchor.y <= anchor.life.bottom,
    'damage lands on the life total ' + JSON.stringify(anchor));
    await preview.locator('[data-scene=counter]').click();
    await complete('counter', 'Countered by Counterspell');
    await page.locator(calm ? '.gamefx-counterspell' : '.stage-counter').waitFor({state:'attached'});
    if (calm) {
      assert.equal(await page.locator('.spell-film,.stage-shards,.stage-gate').count(), 0);
      assert.equal(films.size, 0);
    } else {
      assert.equal(await page.locator('.stage-shards img').count(), 14);
      await page.waitForFunction(() => {
        const canvas = document.querySelector('.frostbreak');
        if (!canvas) return false;
        const {data} = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
        return data.some((byte, i) => i % 4 === 2 && byte > 90);
      });
      assert.deepEqual([...films].sort(), ['eclipse-burst','frostbreak','star-gate']);
    }
    assert.deepEqual(await page.evaluate(() => played), [['Blasphemous Act', 9, 'Counterspell']]);
    await sound.click();
    await complete('counter', 'Countered by Counterspell');
    assert.equal(await sound.getAttribute('aria-pressed'), 'true');
    await sound.click();
    assert.equal(await sound.getAttribute('aria-pressed'), 'false');
    await page.keyboard.press('r');
    await complete('counter', 'Countered by Counterspell');
    assert.equal(await page.evaluate(() => played.length), 3);
    assert.deepEqual(await stored(), initial);

    // Exit during a paced removal, then immediately reopen via the menu.
    await page.keyboard.press('1');
    await page.waitForFunction(() => !!MTG.boardWipeState?.());
    await page.keyboard.press('Escape');
    await preview.waitFor({state:'detached'});
    await page.locator('.watch-spells').first().click();
    await preview.locator('.ep-replay').waitFor();
    await preview.locator('[data-scene=damage]').click();
    await complete('damage', '33 → 21 life');
    await preview.locator('.ep-exit').click();
    await page.waitForTimeout(1000);
    assert.equal(await page.locator('.spell-stage,.battlefieldarrival,.gamefxlayer,.effects-preview,body.game-active').count(), 0);
    assert.equal(await page.evaluate(() => !window._game && !window._ui && !MTG.audio.game && !MTG.boardWipeState()), true);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`Spell showcase ${width}×${height}: five scenes, replay, mute, exit, isolation OK`);
  }
} finally {
  await browser.close();
  server?.close();
}
