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
  for (const [width, height] of [[1440, 900], [320, 568]]) {
    const page = await browser.newPage({viewport: {width, height}, isMobile: width < 600, hasTouch: width < 600, reducedMotion: 'reduce'});
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem('mtgOnboardingComplete', '1');
      localStorage.setItem('mtgReducedMotion', '1');
    });
    await page.goto(base);
    await page.locator('[data-menu-action="solo"]').first().click();
    await page.waitForSelector('.deckentry:visible', {timeout: 120000});
    const setup = () => page.evaluate(() => MTG.renderGameState());
    const start = page.locator('.deckexploreractions .deckcompare-open');
    const comparison = page.locator('.deckcompare[open]');
    const select = comparison.locator('.dcp-select');
    const use = comparison.locator('.dcp-use');
    const first = page.locator('.deckentry:visible .deckcard').first();
    const back = page.locator('.setupstep[data-step="deck"]');

    await page.locator('.deckpagechoice').first().selectOption('2');
    await page.locator('.deckdiscovery > summary').click();
    const before = await setup();
    await start.click();
    assert.equal(await select.first().inputValue(), before.visibleDecks[0]);
    assert.equal(await select.last().inputValue(), before.visibleDecks[1]);
    assert.equal(await comparison.locator('.dcp-bin').count(), 8);
    assert.equal(await comparison.locator('.dcp-bar').count(), 16);
    assert.ok(await comparison.evaluate(el => el.scrollWidth === el.clientWidth && el.getBoundingClientRect().bottom <= innerHeight));
    await select.first().selectOption('Elven Empire');
    await select.last().selectOption('Squirreled Away');
    assert.equal(await select.last().locator('option[value="Elven Empire"]').isDisabled(), true);
    await comparison.locator('[data-view="shared"]').click();
    const rows = comparison.locator('summary');
    const shared = await rows.count();
    assert.ok(shared > 1);
    await rows.first().focus();
    await page.keyboard.press('ArrowDown');
    assert.equal(await rows.nth(1).evaluate(el => document.activeElement === el), true);
    await comparison.locator('input').fill('sol ring');
    assert.equal(await rows.count(), 1);
    await rows.first().click();
    assert.ok(await comparison.locator('details[open] .dcp-rules').isVisible());
    await comparison.locator('input').clear();
    await comparison.locator('[data-view="a"]').click();
    assert.equal(await rows.count() + shared, await page.evaluate(() => new Set(MTG.DECKS['Elven Empire'].cards.map(r => r.name)).size));
    await page.keyboard.press('Escape');
    assert.equal(await start.evaluate(el => document.activeElement === el), true);
    assert.deepEqual(await setup(), before);

    await page.locator('#deck-search').fill('Quick Draw');
    await first.click();
    const spotlight = page.locator('.deckspotlight .deckcompare-open');
    await spotlight.click();
    assert.equal(await select.first().inputValue(), 'Quick Draw');
    await select.last().selectOption('Elven Empire');
    await use.last().click();
    assert.equal((await setup()).selectedDeck, 'Elven Empire');
    assert.equal((await setup()).stage, 'pod');
    await back.click();
    assert.equal(await page.locator('#deck-search').inputValue(), 'Quick Draw');
    assert.deepEqual((await setup()).visibleDecks, ['Quick Draw']);
    await start.click();
    await use.first().click();
    assert.equal((await setup()).selectedDeck, 'Quick Draw');
    assert.equal((await setup()).stage, 'pod');
    assert.deepEqual(errors, []);
    console.log(`PASS compare, card detail, focus, both pod choices and filter retention at ${width}px`);
    await page.close();
  }
} finally {
  await browser.close();
  server?.close();
}
