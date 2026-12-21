// Exercise the real scroll positions on both a static checkout and GAME_URL.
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

async function run(width, height) {
  const page = await browser.newPage({
    viewport: { width, height }, hasTouch: width < 600, isMobile: width < 600, reducedMotion: 'no-preference',
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(12000);
  const intro = page.locator('.lobby-intro');
  const lesson = page.locator('#how-it-works');
  const steps = lesson.locator('.lesson-step');
  const play = page.locator('.mainmenu-navlinks a[href="#landing-top"]');
  const layout = async () => {
    await intro.locator(':scope > .lobby-pin').waitFor({ state: 'attached' });
    await lesson.locator('.lesson-pin').waitFor({ state: 'attached' });
    await page.evaluate(async () => { await document.fonts.ready; });
  };
  const travel = section => section.evaluate(node =>
    node.getBoundingClientRect().height - node.querySelector('.lobby-pin, .lesson-pin').getBoundingClientRect().height);
  const fits = async label => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 1, `${label} overflows by ${overflow}px at ${width}px`);
  };
  const scrollTo = top => page.evaluate(y => {
    window.scrollTo({ top: y, behavior: 'instant' });
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }, top);
  const step = (index, after = 0) => page.waitForFunction(([i, minY]) => {
    const buttons = document.querySelectorAll('#how-it-works .lesson-step');
    return scrollY >= minY && buttons.length === 3 &&
      Array.from(buttons).every((button, n) => (button.getAttribute('aria-current') === 'step') === (n === i));
  }, [index, after]);
  const atTop = () => page.waitForFunction(() => scrollY <= 1 &&
    Number(getComputedStyle(document.querySelector('.summon-fan')).opacity) < .05);

  await page.goto(base);
  await layout();
  await atTop();
  await fits('First view');
  const distance = await travel(intro);
  assert.ok(distance > 1, 'The intro provides room to scroll');
  const pin = intro.locator('.lobby-pin');
  const y = await pin.evaluate(node => node.getBoundingClientRect().top);
  await scrollTo(distance * .95);
  await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.lobby-intro')).getPropertyValue('--spread')) > .95);
  assert.ok(Math.abs(await pin.evaluate(node => node.getBoundingClientRect().top) - y) < 3, 'Intro remains pinned');
  const cards = await intro.locator('.summon-fan .summon-card').evaluateAll(nodes => nodes.map(node => {
    const r = node.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width };
  }).sort((a, b) => a.x - b.x));
  assert.equal(cards.length, 3);
  for (const [i, card] of cards.entries()) {
    assert.ok(card.w > 30 && card.x > 0 && card.x < width && card.y > 0 && card.y < height, 'Card appears in view');
    if (i) assert.ok(card.x - cards[i - 1].x > card.w * .2, 'The cards have fanned apart');
  }
  await fits('Card reveal');
  await scrollTo(0);
  await atTop();
  assert.equal(await lesson.locator('video').count(), 0, 'no film request before the lesson approaches');
  await page.getByRole('button', { name: 'Next artwork' }).click();
  await page.locator('.lobby-scene img[src$="duelist.webp"]').waitFor();

  assert.equal(await steps.count(), 3);
  assert.ok(await travel(lesson) > 1, 'The lesson provides room to scroll');
  const start = await lesson.evaluate(node =>
    scrollY + node.getBoundingClientRect().top - document.querySelector('.mainmenu-nav').getBoundingClientRect().bottom);
  await page.locator('.mainmenu-navlinks a[href="#how-it-works"]').click();
  await page.waitForFunction(top => Math.abs(scrollY - top) < 2, start);
  await step(0);
  await steps.nth(1).click();
  await step(1, start + 2);
  await page.waitForFunction(() => {
    const film = document.querySelector('.lesson-sky video');
    return film && film.paused && film.currentTime > 2 && film.currentTime < 2.6;
  });
  const middle = await page.evaluate(() => scrollY);
  const hand = lesson.locator('.lesson-hand img');
  assert.equal(await hand.count(), 7);
  // Compare positions in the pinned lesson, independent of page scrolling.
  const dealt = await hand.evaluateAll(images => {
    const pin = document.querySelector('.lesson-pin').getBoundingClientRect();
    return images.map(img => {
      const r = img.getBoundingClientRect();
      return [r.x - pin.x, r.y - pin.y];
    });
  });
  await steps.nth(2).click();
  await step(2, middle + 2);
  await page.waitForFunction(before => {
    const pin = document.querySelector('.lesson-pin').getBoundingClientRect();
    return [...document.querySelectorAll('.lesson-hand img')].filter((img, i) => {
      const r = img.getBoundingClientRect();
      return Math.hypot(r.x - pin.x - before[i][0], r.y - pin.y - before[i][1]) > 10;
    }).length >= 2;
  }, dealt);
  await fits('Last lesson step');
  // A seek can finish before the browser finishes scrolling. Let the final
  // smooth scroll settle before issuing an instant scroll in reverse.
  const last = start + .98 * await travel(lesson);
  await page.waitForFunction(y => Math.abs(scrollY - y) < 2, last);
  await page.waitForFunction(() => document.querySelector('.lesson-sky video').currentTime > 4.65);
  await scrollTo(start);
  await step(0);
  await page.waitForFunction(() => document.querySelector('.lesson-sky video').currentTime < .1);
  await play.click();
  await atTop();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await layout();
  for (const section of [intro, lesson]) {
    assert.ok(Math.abs(await travel(section)) <= 2, 'Reduced motion removes the extra scroll distance');
  }
  await lesson.scrollIntoViewIfNeeded();
  assert.equal(await lesson.locator('video').count(), 0);
  await fits('Reduced motion');
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`PASS reversible card reveal, artwork controls, lesson navigation and reduced motion at ${width}px`);
}

try {
  await run(1440, 900);
  await run(390, 844);
} finally {
  await browser.close();
  server?.close();
}
