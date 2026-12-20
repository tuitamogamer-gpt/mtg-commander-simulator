// Exercise the actual damage event, then cover visual-only edge cases.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import express from 'express';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../', import.meta.url));
const server = process.env.GAME_URL ? null : express().use(express.static(root)).listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const browser = await chromium.launch({headless: true,
  ...(process.env.BROWSER_EXECUTABLE ? {executablePath: process.env.BROWSER_EXECUTABLE} : {})});
const errors = [];

async function check(width, height, phone) {
  const page = await browser.newPage({viewport: {width, height}, hasTouch: phone, isMobile: phone});
  page.on('pageerror', e => errors.push(e.message));
  const url = new URL(process.env.GAME_URL || 'http://127.0.0.1:' + server.address().port);
  url.search = '?catalog=visitor&smokeDeck=Quick%20Draw&seed=11081';
  await page.goto(url.href, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window._ui?.pending?.q?.type === 'mulligan', undefined, {timeout: 90000});
  await page.addScriptTag({path: root + 'tests/browser/fixtures/populated-resource-board.js'});
  await page.evaluate(() => {
    _ui.reducedMotion = false;
    _ui.combatAnimationEnabled = true;
    document.body.classList.remove('reduced-motion');
    _game.speedFactor = 1.5625;
    _game.onEvent = event => { if (event.type === 'gameEffect') _ui.showGameEffect(event); };
    _ui.pendings = [];
    _ui.mobileView = 'mine';
    _ui.render();
  });
  await page.waitForTimeout(500);
  const first = await page.evaluate(async () => {
    const target = _game.players[1], source = _game.creatures(_ui.me)[2];
    const before = target.life;
    await _game.damagePlayer(source, target, 16);
    const canvas = document.querySelector('.damage-burst');
    const bounds = canvas.getBoundingClientRect();
    const inside = node => {
      const r = node.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
    };
    const number = document.querySelector('.damage-pulse strong');
    const duration = parseInt(number.parentElement.style.getPropertyValue('--damage-time'));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    return {loss: before - target.life, number: number.textContent, duration,
      animation: getComputedStyle(number).animationName, painted: data.some(v => v > 0),
      source: inside(_ui.gameEffectCardArt(_ui.gameEffectCardAnchor(source))),
      target: inside(_ui.gameEffectPlayerAnchor(target)), pixels: canvas.width * canvas.height,
      totals: document.querySelectorAll('.gamefx-impact strong').length,
      duplicates: document.querySelectorAll('.gamefx-damageline, .gamefx-combatghost').length};
  });
  assert.equal(first.loss, 16);
  assert.equal(first.number, '−16');
  assert.equal(first.animation, 'damage-discharge');
  assert.ok(first.painted && first.source && first.target, JSON.stringify(first));
  assert.ok(first.pixels < (phone ? 215000 : 525000));
  assert.equal(first.totals, 1);
  assert.equal(first.duplicates, 0);
  await page.waitForSelector('.gamefx-impact', {state: 'detached'});
  const rush = await page.evaluate(async () => {
    _game.speedFactor = .390625;
    const target = _game.players[1];
    target.life = 18;
    const charge = document.createElement('div');
    charge.className = 'actionfx-charge';
    document.body.append(charge);
    await _game.damageBatch([{src: _game.creatures(_ui.me)[2], target, n: 18}],
      {combat: true, combatIndex: 2, deferSBA: true});
    charge.remove();
    await new Promise(resolve => requestAnimationFrame(resolve));
    const hit = document.querySelector('.damage-pulse.lethal');
    for (let i = 0; i < 9; i++) _ui.showGameEffect({kind: 'damage', targetKind: 'player',
      target: _game.players[2 + i % 2], amount: i + 5});
    return {label: hit.querySelector('small').textContent, delay: hit.style.getPropertyValue('--combat-delay'),
      duration: parseInt(hit.style.getPropertyValue('--damage-time')),
      canvases: document.querySelectorAll('.damage-burst').length,
      totals: document.querySelectorAll('.gamefx-impact strong').length};
  });
  assert.equal(rush.label, 'LETHAL');
  assert.equal(rush.delay, '80ms', 'charging combat has no second flight');
  assert.ok(rush.duration < first.duration);
  assert.equal(rush.canvases, phone ? 2 : 3);
  assert.equal(rush.totals, 10);
  await page.waitForSelector('.gamefx-impact', {state: 'detached'});
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.evaluate(() => {
    const event = {kind: 'damage', targetKind: 'player', target: _ui.me, amount: 11};
    _ui.showGameEffect({...event, amount: 0});
    _ui.accountReplay = true;
    _ui.showGameEffect(event);
    _ui.accountReplay = false;
    _ui.showGameEffect({...event, infect: true});
  });
  assert.equal(await page.locator('.damage-burst').count(), 0);
  assert.equal(await page.locator('.gamefx-impact strong').count(), 1);
  assert.equal(await page.locator('.damage-pulse.is-still strong').textContent(), '11');
  assert.equal(await page.locator('.damage-pulse.is-still small').textContent(), 'INFECT');
  await page.close();
  console.log('PASS ' + width + 'px damage, trajectory, finisher, cleanup, burst limits and reduced motion');
}

try {
  await check(1366, 815, false);
  await check(390, 844, true);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server?.close();
}
