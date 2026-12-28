// Run like the other browser suites: PLAYWRIGHT_MODULE may point to an
// installed Playwright package; GAME_URL may select an existing preview.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync, mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import express from 'express';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../', import.meta.url));
const fixture = readFileSync(new URL('./fixtures/populated-resource-board.js', import.meta.url), 'utf8');
const output = process.env.RESOURCE_DOCK_OUTPUT || `${root}output/web-game/resource-dock`;
mkdirSync(output, {recursive: true});
const server = process.env.GAME_URL ? null : express().use(express.static(root)).listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const browser = await chromium.launch({headless: true,
  ...(process.env.BROWSER_EXECUTABLE ? {executablePath: process.env.BROWSER_EXECUTABLE} : {})});
const page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
const errors = [];
page.on('pageerror', error => errors.push(error.message));
try {
  await page.addInitScript(() => localStorage.setItem('mtgOnboardingComplete', '1'));
  await page.goto(process.env.GAME_URL || `http://127.0.0.1:${server.address().port}`);
  await page.locator('[data-menu-action="solo"]').first().click();
  await page.locator('.deckentry').first().waitFor();
  for (const [width, height] of [[1440, 900], [1280, 720], [1024, 768], [1920, 1080], [390, 844]]) {
    await page.setViewportSize({width, height});
    await page.addScriptTag({content: fixture});
    if (width > 900) {
      const board = await page.locator('.mybattlefieldmain').evaluate(element => {
        const field = element.getBoundingClientRect();
        const dock = document.querySelector('.myboard .landrow').getBoundingClientRect();
        const strip = document.querySelector('.myboard .landstrip');
        const contentsFit = strip.scrollWidth <= strip.clientWidth + 1 && strip.scrollHeight <= strip.clientHeight + 1;
        return {field: field.toJSON(), dock: dock.toJSON(), contentsFit, dockSize: strip.closest('.ct-resource-dock').offsetWidth, cards: [...element.querySelectorAll('.mini')].map(card => {
          const r = card.getBoundingClientRect();
          return {x:r.left + r.width/2, y:r.top + r.height/2, iid:card.dataset.iid,
            visible: r.top >= field.top && r.bottom <= field.bottom && r.left >= field.left && r.right <= field.right,
            reachable: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.mini') === card};
        })};
      });
      // A short seat needs four columns for this many piles. A tall seat
      // needs only three. Check layout pixels also at automatic 130% zoom.
      assert.ok(board.dockSize <= (height < 800 ? 156 : 130) && board.dock.x >= board.field.right - 1, JSON.stringify(board));
      assert.ok(board.contentsFit, 'the resources themselves must fit without scrolling');
      assert.ok(Math.abs(board.dock.y - board.field.y) < 1, 'resources share the field row');
      assert.equal(board.cards.length, 12, 'eight creatures and four support cards');
      assert.ok(board.cards.every(card => card.visible && card.reachable), JSON.stringify(board));
      for (const card of board.cards) {
        await page.mouse.click(card.x,card.y);
        await page.locator('.sheet').waitFor({timeout:5000});
        assert.equal(await page.evaluate(()=>String(_ui.sheet.card.iid)),card.iid);
        await page.locator('.sheet').getByRole('button',{name:'Close',exact:true}).click();
      }
      const lands = page.locator('.myboard .landstrip .ct-land-card');
      assert.equal(await lands.count(), 17, 'identical lands remain separate controls');
      const totals = page.locator('.myboard .ct-land-count');
      assert.equal(await totals.textContent(), '11/17', 'count individual untapped lands, excluding mana artifacts');
      assert.deepEqual(await page.locator('.opprow .ct-land-count').allTextContents(), ['5/5', '5/5', '5/5']);
      assert.ok(await totals.evaluate(el => {
        const box = el.getBoundingClientRect(), dock = el.closest('.ct-resource-dock').getBoundingClientRect();
        return box.width > 0 && box.right <= dock.right && box.bottom <= dock.bottom;
      }), 'totals fit in the resource column');
      const tapState = await page.locator('.myboard .landstrip').evaluate(strip => {
        const cards = [...strip.querySelectorAll('.mini')];
        const angle = card => {
          const transform = getComputedStyle(card).transform;
          if (transform === 'none') return 0;
          const [a, b] = transform.match(/matrix\(([^)]+)\)/)[1].split(',').map(Number);
          return Math.round(Math.atan2(b, a) * 180 / Math.PI);
        };
        // Only cards of the same name and tap state can share a cell.
        const boxes = cards.map(card => ({r: card.getBoundingClientRect(), pile: card.closest('.ct-land-stack')}));
        const overlaps = boxes.some(({r, pile}, i) => boxes.some((other, j) => j > i && !(pile && pile === other.pile) &&
          r.left < other.r.right && other.r.left < r.right && r.top < other.r.bottom && other.r.top < r.bottom));
        const piles = [...strip.querySelectorAll('.ct-land-stack')].map(pile => {
          pile.scrollIntoView({block: 'nearest'});
          const minis = [...pile.querySelectorAll('.mini')], top = minis.at(-1), r = top.getBoundingClientRect();
          return {badge: pile.querySelector('.ct-land-stack-count')?.textContent, size: minis.length,
            untapped: pile.classList.contains('ct-untapped-stack'),
            sameState: minis.every(card => card.classList.contains('tapped') !== pile.classList.contains('ct-untapped-stack')),
            names: new Set(minis.map(card => card.dataset.cname)).size,
            topReachable: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.mini') === top};
        });
        strip.scrollTop = 0;
        return {tapped: cards.filter(card => card.classList.contains('tapped')).map(angle),
          untapped: cards.filter(card => !card.classList.contains('tapped')).map(angle), overlaps, piles};
      });
      assert.ok(tapState.tapped.length >= 4, 'the fixture taps several resources');
      assert.ok(tapState.tapped.every(angle => angle === 60), `tapped resources turn 60deg: ${tapState.tapped}`);
      assert.ok(tapState.untapped.every(angle => angle === 0), `untapped resources stay upright: ${tapState.untapped}`);
      assert.equal(tapState.overlaps, false, 'turned resources stay inside their own cells');
      // Two tapped pairs and two untapped groups of three and four.
      assert.deepEqual(tapState.piles.filter(p=>!p.untapped).map(p=>p.size),[2,2]);
      assert.deepEqual(tapState.piles.filter(p=>p.untapped).map(p=>p.size).sort(),[3,4]);
      assert.ok(tapState.piles.every(pile => pile.badge === '×'+pile.size && pile.sameState &&
        pile.names === 1 && pile.topReachable), `only interchangeable lands share a pile: ${JSON.stringify(tapState.piles)}`);
      await page.locator('.myboard .landstrip').evaluate(element => { element.scrollTop = element.scrollHeight; });
      assert.equal(await page.locator('.myboard .landstrip .mini').last().evaluate(element => {
        const r = element.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.mini') === element;
      }), true, 'the last resource is reachable after scrolling');
    } else {
      assert.equal(await page.locator('#game').evaluate(element => element.classList.contains('ct-desktop-lands')), false);
      // A phone with room for two rows scrolls each lane sideways on its own
      // (src/phone-experience.css); a short one scrolls the board's one row.
      const horizontal = await page.locator('.mybattlefieldmain').evaluate(element => [element, ...element.querySelectorAll(':scope > .boardlane')].some(row => {
        row.scrollLeft = row.scrollWidth;
        return row.scrollWidth > row.clientWidth && row.scrollLeft > 0;
      }));
      assert.equal(horizontal, true, 'phone battlefield retains horizontal scrolling');
      assert.ok(await page.locator('.myboard .landstack').count() > 0, 'phone retains compact land groups');
      assert.equal(await page.locator('.ct-land-count').count(), 0, 'phone keeps land counts on the groups');
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({path: `${output}/${width}.png`});
    console.log(`PASS populated battlefield ${width}x${height}`);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  if (server) server.close();
}
