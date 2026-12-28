// Start from two fresh sessions, exactly as two people using a shared link.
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
async function visit(url) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  return page;
}
const dialog = page => page.getByRole('dialog', { name: 'Quick match' });
const seatNames = page => dialog(page).locator('.qm-name b').allTextContents();
const button = (page, name) => dialog(page).getByRole('button', { name });
async function checkDialog(page) {
  await dialog(page).waitFor();
  assert.equal(await page.evaluate(() => !!window._game), false);
  assert.equal(await button(page, 'Close quick match').evaluate(node => node === document.activeElement), true);
  assert.equal(await dialog(page).getByRole('group', { name: 'AI opponents' })
    .getByRole('button', { name: '3', pressed: true }).count(), 1);
  assert.equal(await button(page, /^Change /).count(), 4);
  const clipped = await dialog(page).evaluate(node => Array.from(node.querySelectorAll('button,select'))
    .filter(control => {
      const rect = control.getBoundingClientRect();
      if (!rect.height) return false;
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return rect.left < 0 || rect.right > innerWidth || rect.top < 0 || rect.bottom > innerHeight ||
        rect.width < 30 || rect.height < 30 || !control.contains(hit);
    }).map(control => control.className));
  assert.deepEqual(clipped, []);
}
async function deal(page, code, names) {
  await button(page, /^Start match/).tap();
  await page.waitForFunction(() => window._ui?.pending?.q.type === 'mulligan', null, { timeout: 90000 });
  await page.locator('.modal .pbtn.primary').first().waitFor();
  const snapshot = await page.evaluate(() => ({
    seed: _game.opts.seed,
    saved: JSON.parse(localStorage.getItem('mtgQuickSeats.v1')),
    difficulty: _game.opts.difficulty,
    // The engine shuffles the turn order. Match seats by their original
    // position, and compare the randomized order independently as well.
    order: _game.players.map(player => player.onlineSeat),
    seats: [..._game.players].sort((a, b) => a.onlineSeat - b.onlineSeat).map(player => ({
      deck: player.deckName, commanders: player.commanders.map(c => c.name),
      opening: player.hand.map(c => c.name), library: player.library.map(c => c.name),
    })),
  }));
  assert.equal(snapshot.seed, Number(code.split('.')[2]));
  assert.equal(snapshot.difficulty, 'hard');
  assert.equal(snapshot.saved, code);
  assert.deepEqual(snapshot.seats.map(row => row.deck), names);
  assert.equal(snapshot.seats[0].opening.length, 7);
  assert.ok(snapshot.seats.every(row => row.commanders.length && row.library.length));
  // Mulligans happen in turn order. Later seats haven't drawn yet while
  // the human decides. Observe the end of setup before the first upkeep.
  await page.evaluate(() => {
    const run = _game.runGame;
    _game.runGame = function (...args) {
      window.keptHands = this.players.map(p => p.hand.map(card => card.name));
      this.runGame = run;
      return run.apply(this, args);
    };
  });
  await page.locator('.modal .pbtn.primary').first().tap();
  await page.waitForFunction(() => !!window.keptHands);
  snapshot.keptHands = await page.evaluate(() => window.keptHands);
  assert.equal(snapshot.keptHands.length, 4);
  assert.ok(snapshot.keptHands.every(hand => hand.length > 0));
  console.log('PASS opening deal', snapshot.seed, names, snapshot.keptHands.map(hand => hand.length));
  return snapshot;
}
try {
  const featured = await visit(base);
  const originalSeats = await featured.evaluate(() => {
    const ids = ['Planar Portal', 'Elven Council', 'Grave Danger'].map(name =>
      MTG.DAILY_DECKS.findIndex(([title]) => title === name));
    const code = '1.2.456.' + ids.join('.');
    MTG.writePreference('mtgQuickSeats.v1', code);
    return code;
  });
  await featured.locator('[data-quick-deck="Elven Council"]').tap();
  assert.deepEqual(await seatNames(featured), ['Elven Council', 'Planar Portal', 'Grave Danger']);
  assert.equal(await dialog(featured).getByRole('combobox', { name: 'Difficulty' }).inputValue(), 'Hard');
  await button(featured, /^Change AI 1/).tap();
  await button(featured, 'Random').tap();
  const random = await seatNames(featured);
  assert.ok(!['Elven Council', 'Planar Portal', 'Grave Danger'].includes(random[1]));
  assert.equal(random[0], 'Elven Council');
  assert.equal(random[2], 'Grave Danger');
  await button(featured, 'Close quick match').tap();
  assert.equal(await featured.evaluate(() => MTG.readPreference('mtgQuickSeats.v1')), originalSeats);
  await featured.close();
  console.log('PASS featured decks swap seats, Random draws an unused deck and closing leaves the saved lineup intact');
  const first = await visit(base + '/?catalog=visitor');
  await first.getByRole('button', { name: 'Quick match Pick a lineup and play', exact: true }).tap();
  await checkDialog(first);
  const size = dialog(first).getByRole('group', { name: 'AI opponents' });
  await size.getByRole('button', { name: '1' }).tap();
  assert.equal((await seatNames(first)).length, 2);
  await size.getByRole('button', { name: '3' }).tap();
  await dialog(first).getByRole('combobox', { name: 'Difficulty' }).selectOption({ label: 'Hard' });
  const initial = await seatNames(first);
  await button(first, 'Shuffle rivals').tap();
  const shuffled = await seatNames(first);
  assert.equal(shuffled[0], initial[0]);
  assert.ok(shuffled.slice(1).every(name => !initial.includes(name)));
  const mine = button(first, /^Change Your deck/);
  await mine.tap();
  const search = dialog(first).getByRole('searchbox', { name: 'Find a deck or commander' });
  assert.equal(await search.evaluate(node => document.activeElement === node), true);
  await search.fill('not a real deck xyz');
  await dialog(first).getByText(/No matching decks/).waitFor();
  await search.press('Escape');
  if (await search.isVisible()) await search.press('Escape');
  await mine.waitFor();
  assert.equal(await mine.evaluate(node => document.activeElement === node), true);
  await mine.tap();
  await search.fill(shuffled[1]);
  await dialog(first).locator('.qm-pick').filter({ hasText: 'Swap · AI 1' }).tap();
  assert.deepEqual(await seatNames(first), [shuffled[1], shuffled[0], ...shuffled.slice(2)]);
  await mine.tap();
  await search.fill('stella lee');
  await search.press('Enter');
  await mine.waitFor();
  const names = await seatNames(first);
  assert.equal(names[0], 'Quick Draw');
  assert.equal(new Set(names).size, 4);
  await button(first, 'Copy matchup link').tap();
  await button(first, /Link copied/).waitFor();
  const shared = new URL(await first.evaluate(() => navigator.clipboard.readText()));
  assert.equal(shared.origin, new URL(base).origin);
  assert.deepEqual([...shared.searchParams.keys()], ['match']);
  const code = shared.searchParams.get('match');
  assert.match(code, /^1\.2\.[1-9]\d{0,7}(?:\.\d+){4}$/);
  const original = await deal(first, code, names);
  await first.close();
  const recipient = await visit(shared.href);
  await checkDialog(recipient);
  assert.deepEqual(await seatNames(recipient), names);
  assert.equal(await dialog(recipient).getByRole('combobox', { name: 'Difficulty' }).inputValue(), 'Hard');
  assert.equal(await recipient.evaluate(() => localStorage.getItem('mtgQuickSeats.v1')), null);
  assert.equal(await recipient.evaluate(() => !!window._game), false, 'no match starts merely by following a link');
  assert.deepEqual(await deal(recipient, code, names), original);
  assert.deepEqual(errors, []);
  console.log('PASS shared link requires explicit start and reproduces four seats, commanders and shuffled cards');
} finally {
  await browser.close();
  server?.close();
}
