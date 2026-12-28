// PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node tests/browser/mobile-table-view.mjs
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {soloApp} from './helpers/solo-app.mjs';

const playwright = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browserEngine = process.env.BROWSER_ENGINE || 'chromium';
const root = fileURLToPath(new URL('../../', import.meta.url));
const output = process.env.MOBILE_TABLE_QA_OUTPUT || `${root}output/web-game/mobile-table-view`;
mkdirSync(output, { recursive: true });
const server = process.env.GAME_URL ? null : soloApp(root).listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const base = process.env.GAME_URL || `http://127.0.0.1:${server.address().port}`;
const browser = await playwright[browserEngine].launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true });
const errors = [], failedRequests = [], checks = [], layouts = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
page.on('response', response => { if (response.status() >= 400) failedRequests.push({ status: response.status(), url: response.url() }); });
page.on('requestfailed', request => failedRequests.push({ url: request.url(), error: request.failure()?.errorText }));
await page.addInitScript(() => {
  localStorage.setItem('mtgOnboardingComplete', '1');
  localStorage.setItem('mtgReducedMotion', '1');
});
const check = name => { checks.push(name); console.log(`PASS ${name}`); };
const screenshot = async name => {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${output}/${name}.png` });
};
async function switchView(name) {
  if (name.toLowerCase() === 'hand') {
    await switchView('Combat');
    await page.getByRole('button', { name: 'View hand', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#game').dataset.mobileView === 'hand');
    return;
  }
  await page.getByRole('navigation', { name: 'Arena view' }).getByRole('button', { name: new RegExp(`^${name}`, 'i') }).click();
  await page.waitForFunction(view => document.querySelector('#game').dataset.mobileView === view, name.toLowerCase());
}
async function captureLayout(label) {
  const layout = await page.evaluate(() => {
    const root = document.querySelector('#game');
    const rect = selector => {
      const node = root.querySelector(selector), r = node?.getBoundingClientRect();
      return node && { x: r.x, y: r.y, width: r.width, height: r.height, display: getComputedStyle(node).display };
    };
    return {
      width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      view: root.dataset.mobileView, mobileBoard: root.dataset.mobileBoard, gridTable: root.classList.contains('ct-grid-view'), columns: getComputedStyle(root).gridTemplateColumns,
      topbar: rect('.topbar'), turnTitle: rect('.phase'), topActions: rect('.topbtns'), tabs: rect('.mobileviewtabs'), opponents: rect('.oppsouter'),
      prompt: rect('.promptbar'), hand: rect('.handwrap'), board: rect('.myboard'), sidebar: rect('.sidebar'),
      focusedOpponent: rect('.opprow.ct-focused'), hero: rect('.myboard > .ct-player-head'), lanes: rect('.myboard > .mybattlefieldmain'),
      decision: window._ui.pending?.q.type,
    };
  });
  layouts.push({ label, ...layout });
  return layout;
}
function assertUsable(layout, selector, minimumWidth = layout.width - 36) {
  const rect = layout[selector];
  assert.ok(rect && rect.display !== 'none' && rect.width >= minimumWidth && rect.height > 0,
    `${layout.view} ${selector} must have usable width: ${JSON.stringify(layout)}`);
  assert.ok(rect.x >= -1 && rect.x + rect.width <= layout.width + 1,
    `${layout.view} ${selector} must fit horizontally: ${JSON.stringify(rect)}`);
}
async function assertPhoneLayout(label) {
  const layout = await captureLayout(label);
  assert.equal(layout.columns.split(' ').length, 1, `Only one explicit arena column: ${JSON.stringify(layout)}`);
  assert.ok(layout.scrollWidth <= layout.width + 1, 'No horizontal page overflow');
  assert.ok(layout.turnTitle.x + layout.turnTitle.width <= layout.topActions.x - 3,
    `Turn title must not overlap Find or other controls: ${JSON.stringify(layout)}`);
  // On narrow phones Compass moves into Menu. The four primary controls
  // must remain visible, and every visible action must fit a finger.
  const buttons = await page.locator('.topbtns .hudaction:visible').evaluateAll(nodes => nodes.map(node => {
    const { width, height, left, right } = node.getBoundingClientRect();
    return { label: node.textContent.trim(), width, height, left, right };
  }));
  for (const label of ['FIND', 'HOLD', 'MANA', 'MENU']) {
    assert.ok(buttons.some(b => b.label.includes(label)), label + ' missing at ' + layout.width);
  }
  for (const button of buttons) {
    assert.ok(button.width >= 44 && button.height >= 44 && button.left >= 0 && button.right <= layout.width + 1,
      'Top actions retain their touch targets: ' + JSON.stringify(button));
  }
  for (const selector of ['topbar', 'tabs', 'prompt']) assertUsable(layout, selector);
  assert.ok(layout.tabs.y + layout.tabs.height <= layout.height, 'Arena tabs remain on screen');
  assert.ok(layout.prompt.y + layout.prompt.height <= layout.height + 1, `Prompt remains on screen: ${JSON.stringify(layout)}`);
  if (layout.view === 'mine') {
    // The two sides of the table (src/phone-experience.css). Your portrait,
    // life and piles stay beside the hand whichever board is open. On a tall
    // phone the other side keeps its front line: the opponent across the
    // table above your board, your own creatures below an opponent's.
    const tall = layout.height >= 760;
    assertUsable(layout, 'hero');
    assert.ok(layout.hero.y + layout.hero.height <= layout.prompt.y + 1, `Your portrait and life sit above the prompt: ${JSON.stringify(layout)}`);
    if (layout.mobileBoard === 'opponent') {
      assertUsable(layout, 'focusedOpponent');
      assert.ok(layout.focusedOpponent.y + layout.focusedOpponent.height <= layout.hero.y + 1, 'The opponent\'s board ends above your portrait');
      if (tall) {
        assertUsable(layout, 'lanes');
        assert.ok(layout.lanes.height <= 130 && layout.lanes.y >= layout.focusedOpponent.y + layout.focusedOpponent.height - 1,
          `Your front line is a strip below the opponent's board: ${JSON.stringify(layout)}`);
      } else assert.equal(layout.lanes.display, 'none', 'A short phone gives a focused opponent the board area');
    } else {
      assertUsable(layout, 'board');
      assertUsable(layout, 'lanes');
      if (tall && layout.focusedOpponent) {
        assertUsable(layout, 'opponents');
        assert.ok(layout.opponents.height <= 130 && layout.opponents.y + layout.opponents.height <= layout.board.y + 1,
          `The front line across the table is a strip above your board: ${JSON.stringify(layout)}`);
      } else assert.equal(layout.opponents.display, 'none', 'A short phone gives your board the board area');
    }
    assertUsable(layout, 'hand');
    assert.ok(layout.hand.y + layout.hand.height <= layout.height + 1, `Hand remains on screen: ${JSON.stringify(layout)}`);
  } else if (layout.view === 'hand') {
    assertUsable(layout, 'hand');
    assert.equal(layout.board.display, 'none', 'Full hand owns the board area');
    assert.equal(layout.opponents.display, 'none', 'Full hand does not leave a hidden opponent grid row');
    assert.ok(layout.hand.y + layout.hand.height <= layout.prompt.y + 1, 'All-card view ends before the decision controls');
    const cards = await page.locator('.hand .hcard').evaluateAll(nodes => nodes.map(node => {
      const r = node.getBoundingClientRect();
      return { width: r.width, height: r.height };
    }));
    for (const card of cards) assert.ok(card.width >= 120 && card.height >= 168, 'Expanded hand cards remain readable');
  } else if (layout.view === 'combat') {
    assert.equal(layout.hand.display, 'none');
    assert.equal(layout.board.display, 'none');
    assert.equal(await page.locator('.ct-mobile-combat:visible').count(), 1);
    assert.equal(await page.getByRole('button', { name: 'View hand', exact: true }).isVisible(), true);
  } else {
    assert.equal(layout.hand.display, 'none', `${layout.view} hides the hand without an implicit grid area`);
    assertUsable(layout, layout.view === 'table' ? 'opponents' : 'sidebar');
  }
  return layout;
}
async function startGame() {
  await page.goto(`${base}/?smokeDeck=Quick%20Draw&seed=11081`);
  await page.waitForFunction(() => window._ui?.pending?.q.type === 'mulligan');
  await page.locator('.modal .pbtn.primary').click();
  await page.evaluate(() => { _game.speedFactor = 0; });
  for (let i = 0; i < 150; i++) {
    if (await page.evaluate(() => _ui.pending?.q.type === 'main')) return;
    // Review checkpoints also appear in the prompt bar and resolution recap.
    const proceed = page.locator('button.pbtn:visible').filter({ hasText: /^(Proceed|Continue to my turn)(?:\s|$)/ });
    if (await proceed.count()) await proceed.first().click();
    else await page.waitForTimeout(100);
  }
  throw new Error('Human main phase did not appear');
}

// Dense public boards and hand-size extremes are deterministic rendering
// fixtures; navigation and card inspection still use the ordinary UI handlers.
async function installFixture(handMode = 'normal') {
  // Isolate from a real game's queued animations/account-save renders.
  await page.goto(base);
  await page.locator('[data-menu-action="solo"]').first().click();
  await page.waitForSelector('.deckentry:visible');
  await page.evaluate(mode => {
    const oldRoot = document.querySelector('#game');
    oldRoot.replaceWith(oldRoot.cloneNode(false));
    document.body.classList.add('game-active');
    document.querySelector('#setup').style.display = 'none';
    document.querySelector('#game').style.display = 'flex';
    const game = new MTG.Game({ seed: 90526, paced: false });
    const you = game.addPlayer('You', { name: 'Mobile Table Fixture' }, null, false);
    const opponents = ['North', 'East', 'West'].map(name => game.addPlayer(name, { name: 'Public Board Fixture' }, null, true));
    const ui = new MTG.UI();
    ui.me = you;
    ui.game = game;
    ui.handSize = mode === 'large' ? 'large' : 'standard';
    you.controller = ui.controllerFor(you);
    game.turnPlayer = you;
    game.turnNo = 26;
    game.phase = 'main1';
    game.step = 'main';
    window._game = game;
    window._ui = ui;
    const put = (name, owner, zone = 'battlefield') => {
      if (!MTG.DEFS[name]) throw new Error(`Missing mobile fixture definition: ${name}`);
      const card = new MTG.CardInst(MTG.DEFS[name], owner);
      card.ctrl = owner;
      card.zone = zone;
      card.sick = false;
      if (zone === 'battlefield') game.battlefield.push(card);
      else owner[zone].push(card);
      return card;
    };
    for (const player of [you, ...opponents]) {
      for (const name of ['Riders of Gavony', 'Humble Defector', 'Stormcatch Mentor', 'Sol Ring', 'Forest', 'Island', 'Mountain']) put(name, player);
    }
    for (let i = 0; i < (mode === 'empty' ? 0 : mode === 'large' ? 18 : 8); i++) put(['Forest', 'Island', 'Mountain'][i % 3], you, 'hand');
    game.recalc();
    window.__mobileDecisionAnswered = false;
    void you.controller.decide(game, { type: 'main', player: you, phase: game.phase, casts: [], acts: [], lands: you.hand.slice() })
      .then(() => { window.__mobileDecisionAnswered = true; });
    window.__mobilePending = ui.pending;
    window.__mobileHand = you.hand.map(card => card.iid);
    ui.render();
  }, handMode);
}

async function inspectEveryOpponent() {
  for (const playerId of await page.locator('.opprow').evaluateAll(rows => rows.map(row => row.dataset.playerId))) {
    const row = page.locator(`.opprow[data-player-id="${playerId}"]`);
    await row.scrollIntoViewIfNeeded();
    const card = row.locator('.mini[data-cname]').first();
    const name = await card.getAttribute('data-cname');
    await card.click();
    await page.locator('.sheet').waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => _ui.sheet.card.name), name, 'Public battlefield card opens the normal card sheet');
    await page.locator('.sheet').getByRole('button', { name: 'Close', exact: true }).click();
    assert.equal(await page.evaluate(() => _ui.pending === window.__mobilePending), true, 'Card inspection preserves pending decision');
  }
}

try {
  // Reproduce the half-width board after an elimination, including Safari
  // viewport heights immediately above the old 720px layout boundary.
  await installFixture();
  for (const count of [2, 3, 1]) {
    await page.evaluate(count => {
      _game.players.slice(1).forEach((player, index) => { player.lost = index >= count; });
      _ui.render();
    }, count);
    for (const [width, height] of [[393, 724], [390, 844], [320, 568], [430, 932]]) {
      await page.setViewportSize({ width, height });
      for (const id of await page.locator('.ct-seat').evaluateAll(seats => seats.map(seat => seat.dataset.focusPlayer))) {
        await page.locator(`.ct-seat[data-focus-player="${id}"]`).tap();
        assert.equal(await page.locator('.opprow:visible').count(), 1);
        assert.equal(await page.locator('.opprow:visible').getAttribute('data-player-id'), id);
        await assertPhoneLayout(`focus-${count}-opponents-seat-${id}-${width}x${height}`);
        if (height >= 724) {
          const visibleCard = await page.locator('.opprow:visible .mini').first().evaluate(card => {
            const r = card.getBoundingClientRect(), board = card.closest('.oppstrip').getBoundingClientRect();
            return r.top >= board.top && r.bottom <= board.bottom && r.left >= board.left && r.right <= board.right;
          });
          assert.ok(visibleCard, 'A complete opponent card fits above the hand and decision controls');
        }
        if (count === 2 && width === 393) await screenshot(`two-opponents-focus-seat-${id}`);
      }
      await switchView('Table');
      await inspectEveryOpponent();
      await assertPhoneLayout(`table-${count}-opponents-${width}x${height}`);
      await switchView('Mine');
      await assertPhoneLayout(`mine-${count}-opponents-${width}x${height}`);
      assert.equal(await page.locator('.ct-seat[aria-pressed="true"]').count(), 0, 'Mine does not select a hidden opponent');
      if (count === 2 && width === 393) await screenshot('two-opponents-mine');
      assert.equal(await page.evaluate(() => _ui.pending === window.__mobilePending && !window.__mobileDecisionAnswered), true);
    }
  }
  check('One, two and three opponents: every seat uses the full mobile board, including 724px Safari viewport; Mine and Table preserve access');

  await startGame();
  await page.locator('.toastmsg').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.opprow').count(), 3, 'Real game has three opponents');
  await page.evaluate(() => { window.__mobilePending = _ui.pending; window.__mobileHand = _ui.me.hand.map(card => card.iid); });
  await switchView('Mine');
  await switchView('Table');
  await screenshot(process.env.MOBILE_TABLE_BASELINE ? 'baseline-table-390' : 'real-table-390');
  await assertPhoneLayout('real-table-390');
  await switchView('Stack');
  await assertPhoneLayout('real-stack-390');
  await switchView('Combat');
  await assertPhoneLayout('real-combat-390');
  await screenshot('real-combat-idle-390');
  await switchView('Hand');
  await assertPhoneLayout('real-hand-390');
  await screenshot('real-hand-390');
  await switchView('Mine');
  await assertPhoneLayout('real-mine-390');
  assert.equal(await page.evaluate(() => _ui.pending === window.__mobilePending), true, 'View changes preserve the actual pending decision');
  assert.deepEqual(await page.evaluate(() => _ui.me.hand.map(card => card.iid)), await page.evaluate(() => window.__mobileHand));
  check('Real seeded four-player game: Mine → Table → Stack → Hand → Mine, usable layout and pending decision retained');

  const land = await page.evaluate(() => ({ iid: _ui.pending.q.lands[0].iid, name: _ui.pending.q.lands[0].name }));
  await switchView('Hand');
  await page.locator('.hand .hcard').filter({ has: page.locator('.mname', { hasText: land.name }) }).first().click();
  await page.locator('.sheetacts button').filter({ hasText: 'Play land' }).click();
  await page.waitForFunction(id => _game.bf().some(card => card.ctrl === _ui.me && card.iid === id), land.iid);
  check('Actual land play from the full hand succeeds through the original card sheet after view switching');

  for (const handMode of ['normal', 'empty', 'large']) {
    await installFixture(handMode);
    for (const [width, height] of [[320, 568], [390, 720], [390, 844], [430, 932], [767, 900]]) {
      await page.setViewportSize({ width, height });
      await switchView('Table');
      await assertPhoneLayout(`${handMode}-table-${width}x${height}`);
      if (handMode === 'normal' && [320, 390, 767].includes(width)) {
        await inspectEveryOpponent();
        await screenshot(`table-${width}x${height}`);
      }
      await switchView('Stack');
      await assertPhoneLayout(`${handMode}-stack-${width}x${height}`);
      if (width === 390 && height === 844) await screenshot(`${handMode}-stack-390`);
      await switchView('Hand');
      await assertPhoneLayout(`${handMode}-hand-${width}x${height}`);
      if (width === 390 && height === 844) await screenshot(`${handMode}-hand-390`);
      await switchView('Mine');
      await assertPhoneLayout(`${handMode}-mine-${width}x${height}`);
      if (width === 390 && height === 844) await screenshot(`${handMode}-mine-390`);
      assert.equal(await page.evaluate(() => _ui.pending === window.__mobilePending && !window.__mobileDecisionAnswered), true);
      assert.deepEqual(await page.evaluate(() => _ui.me.hand.map(card => card.iid)), await page.evaluate(() => window.__mobileHand));
    }
    check(`${handMode} hand: Table, Hand, Stack and Mine at 320×568, 390×720/844, 430×932 and 767×900; all decisions retained`);
  }
  check('Every opponent seat is scrollable and public battlefield cards remain clickable');

  await page.setViewportSize({ width: 820, height: 1180 });
  for (const view of ['table', 'hand', 'combat', 'stack', 'mine']) {
    await switchView(view);
    await assertPhoneLayout(`tablet-${view}-820`);
  }
  await screenshot('arena-820');
  for (const [width, height] of [[1024, 900], [1440, 1000]]) {
    await page.setViewportSize({ width, height });
    for (const lastMobileView of ['table', 'hand', 'combat', 'stack', 'mine']) {
      // Resize from each phone destination so desktop cannot inherit a hidden hand.
      await page.setViewportSize({ width: 390, height: 844 });
      await switchView(lastMobileView);
      await page.setViewportSize({ width, height });
      const layout = await captureLayout(`desktop-from-${lastMobileView}-${width}`);
      assert.equal(layout.tabs.display, 'none', 'Phone navigation is hidden on desktop');
      // Desktop reserves a decision rail; Table places the four boards in a grid.
      assertUsable(layout, 'topbar', width - 80);
      assertUsable(layout, 'hand', width - 340);
      assertUsable(layout, 'board', layout.hand.width / (layout.gridTable ? 2 : 1) - 24);
      assert.ok(layout.scrollWidth <= width + 1);
    }
    await screenshot(`arena-${width}`);
  }
  check('820px tablet retains focused navigation; 1024/1440px desktop restores hand and battlefield from every phone view');
  assert.deepEqual(errors, []);
  assert.deepEqual(failedRequests, []);
  writeFileSync(`${output}/state.json`, await page.evaluate(() => window.render_game_to_text()));
} catch (error) {
  await screenshot('failure');
  throw error;
} finally {
  writeFileSync(`${output}/report.json`, JSON.stringify({ checks, layouts, errors, failedRequests }, null, 2));
  await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
}
