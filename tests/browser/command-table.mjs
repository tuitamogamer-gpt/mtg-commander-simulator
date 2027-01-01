// Rendering fixtures exercise the actual UI decision promises; the separate
// player-gameplay suite covers a complete game without fixture answers.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createAccountHandler, MemoryAccountStore } from '../../api/account.js';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../', import.meta.url));
const output = process.env.COMMAND_TABLE_QA_OUTPUT || `${root}output/web-game/command-table`;
mkdirSync(output, { recursive: true });
const server = process.env.GAME_URL ? null : express().use('/api/account', createAccountHandler({ store: new MemoryAccountStore(), limiter: null }))
  .get('/api/ws', (_, res) => res.json({ok:true, tables:[]}))
  .use(express.static(root)).listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const base = process.env.GAME_URL || `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
const page = await browser.newPage({ viewport: { width: 1440, height: 1024 }, reducedMotion: 'reduce', hasTouch: true });
const errors = [], failedRequests = [], checks = [];
page.on('pageerror', error => errors.push(error.message));
page.on('response', response => { if (response.status() >= 400) failedRequests.push({ status: response.status(), url: response.url() }); });
await page.addInitScript(() => {
  localStorage.setItem('mtgOnboardingComplete', '1');
  localStorage.setItem('mtgReducedMotion', '1');
});
const check = message => { checks.push(message); console.log(`PASS ${message}`); };
const shot = async name => {
  await page.mouse.move(0, 0);
  await page.waitForFunction(() => [...document.querySelectorAll('.ct-portrait, .ct-review-art[src]')]
    .filter(image => { const r = image.getBoundingClientRect(); return r.width && r.height; })
    .every(image => image.complete && image.naturalWidth > 0));
  await page.screenshot({ path: `${output}/${name}.png` });
};
async function openSetup() {
  await page.goto(base);
  await page.locator('[data-menu-action="solo"]').first().click();
  await page.waitForSelector('.deckentry:visible');
}
async function fixture() {
  await openSetup();
  await page.evaluate(() => {
    const oldRoot = document.querySelector('#game');
    oldRoot.replaceWith(oldRoot.cloneNode(false));
    document.querySelector('#setup').style.display = 'none';
    document.body.classList.add('game-active');
    const game = new MTG.Game({ seed: 90526, paced: false });
    const quiet = { decide: async () => [] };
    const deckNames = ['Quick Draw', 'Elven Council', 'Squirreled Away', 'Temur Roar'];
    const players = ['You', 'AI Dragon', 'AI Wolf', 'AI Raven'].map((name, index) => game.addPlayer(name, { name: deckNames[index] }, quiet, index > 0));
    const you = players[0], ui = new MTG.UI();
    ui.game = game; ui.me = you; ui.commandTableView = 'table';
    you.controller = ui.controllerFor(you);
    game.turnPlayer = you; game.turnNo = 8; game.phase = 'main1'; game.step = 'main';
    window._game = game; window._ui = ui;
    const put = (name, owner, zone = 'battlefield') => {
      assertDefinition(name);
      const card = new MTG.CardInst(MTG.DEFS[name], owner);
      card.ctrl = owner; card.zone = zone; card.sick = false;
      if (zone === 'battlefield') game.battlefield.push(card);
      else if (owner[zone]) owner[zone].push(card);
      return card;
    };
    function assertDefinition(name) { if (!MTG.DEFS[name]) throw new Error(`Missing fixture card: ${name}`); }
    for (const [index, player] of players.entries()) {
      const commander = put(MTG.DECKS[deckNames[index]].commander, player, 'command');
      player.commanders = [commander]; player.life = [32, 36, 28, 24][index];
      const creature = put('Riders of Gavony', player);
      creature.counters['+1/+1'] = index + 1;
      put('Humble Defector', player).tapped = index === 2;
      put('Stormcatch Mentor', player);
      put('Sol Ring', player);
      for (const name of ['Forest', 'Island', 'Mountain', 'Island', 'Forest', 'Mountain']) put(name, player);
      for (let count = 0; count < index + 2; count++) put('Forest', player, 'graveyard');
    }
    for (const name of ['Counterspell', 'Beast Within', 'Swords to Plowshares', 'Sol Ring', 'Forest', 'Island', 'Mountain']) put(name, you, 'hand');
    you.pool.U = you.pool.G = you.pool.W = 3; you.pool.C = 6;
    game.recalc();
    window.__ctPut = put;
    window.__ctAnswered = null;
    void you.controller.decide(game, { type: 'main', player: you, phase: game.phase, casts: game.castableList(you), acts: [], lands: you.hand.filter(card => card.is('Land')) })
      .then(answer => { window.__ctAnswered = answer; });
    window.__ctMain = ui.pending;
    ui.render();
  });
}
async function assertPrimaryVisible(selector) {
  const control = page.locator(selector).first();
  const metrics = await control.evaluate(button => {
    const r = button.getBoundingClientRect();
    const parent = button.closest('.promptbar, .actionstage').getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height,
      parentBottom: parent.bottom, viewportWidth: innerWidth, viewportHeight: innerHeight, clickable: hit === button || button.contains(hit) };
  });
  assert.ok(metrics.width >= 44 && metrics.height >= (metrics.viewportWidth <= 900 ? 42 : 34) && metrics.x >= 0 && metrics.right <= metrics.viewportWidth + 1 && metrics.bottom <= metrics.viewportHeight && metrics.bottom <= metrics.parentBottom + 1 && metrics.clickable,
    `Primary action must remain visible and reachable: ${JSON.stringify(metrics)}`);
}

async function swipeBoard(selector, dx, dy) {
  const point = await page.locator(selector).evaluate((element, horizontal) => {
    const r = element.getBoundingClientRect(), clip = element.closest('.myboard, .opprow').getBoundingClientRect();
    const top = Math.max(r.top, clip.top), bottom = Math.min(r.bottom, clip.bottom);
    return { x: horizontal ? Math.min(r.right, clip.right) - 30 : r.x + r.width / 2, y: top + (bottom - top) * .7 };
  }, !!dx);
  const touch = await page.context().newCDPSession(page);
  try {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    for (let step = 1; step <= 10; step++) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x + dx * step / 10, y: point.y + dy * step / 10 }] });
      await page.waitForTimeout(20);
    }
    // Lift after the finger has stopped. Otherwise Chromium may consume the
    // next tap to stop the fling instead of opening the selected seat.
    await page.waitForTimeout(200);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(350);
  } finally { await touch.detach(); }
}

try {
  await openSetup();
  await page.locator('.decksearch input').fill('Quick Draw');
  await page.locator('.deckcard:visible').click();
  await page.locator('.deckspotlightcontinue').click();
  for (const [index, name] of ['Elven Council', 'Squirreled Away', 'Temur Roar'].entries()) {
    await page.locator('.botfields .deckselect').nth(index).selectOption(name);
  }
  await page.locator('.setupnext').click();
  assert.equal(await page.locator('.ct-review-seat').count(), 4);
  assert.equal(await page.locator('.ct-review-art[src]').count(), 4);
  for (const [width, height] of [[1440, 1024], [1280, 720], [390, 844]]) {
    await page.setViewportSize({ width, height });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await shot(`review-${width}`);
  }
  await page.getByRole('button', { name: 'Change AI Wolf deck', exact: true }).click();
  assert.equal(await page.locator('#setup').getAttribute('data-setup-stage'), 'pod');
  assert.equal(await page.locator('.botfields .deckselect').nth(1).inputValue(), 'Squirreled Away');
  check('Four official commander portraits; changing a seat preserves selected decks');

  await page.setViewportSize({ width: 1440, height: 1024 });
  await fixture();
  await shot('desktop-table');
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.opprow')].every(row => {
    const player = _game.players.find(player => String(player.idx) === row.dataset.playerId);
    return row.querySelector('.ct-portrait').getAttribute('src') === MTG.cardImageURL(player.commanders[0].name, 'art');
  })), true, 'Portraits come from official card image resolver');
  for (const [width, height] of [[1440, 1024], [390, 844]]) {
    await page.setViewportSize({width, height});
    await page.locator('.menubutton').click();
    await page.locator('[data-settings-tab="appearance"]').click();
    await page.locator('.playmatsopen').click();
    const mat = page.locator('#game > .ct-playmat');
    for (const id of ['cinder', 'tide', 'harbor', 'sunspire', 'briar']) {
      await page.locator(`.playmatchoice[data-playmat="${id}"]`).click();
      assert.ok(await mat.evaluate((node, id) => {
        const css = getComputedStyle(node);
        return css.backgroundImage.includes(`/assets/playmats/${id}.webp`) && css.pointerEvents === 'none' && node.offsetHeight > 0;
      }, id));
      assert.equal(await page.locator('.playmatsleeve').getAttribute('src'), `./assets/cardbacks/${id}.webp`);
      await page.locator('.playmatcaption .matchart').click();
      assert.equal(await page.evaluate(() => MTG.playerPreferences().cardBack), id);
      assert.ok(await page.locator('.playmatcaption .matchart').isDisabled());
      if (id==='harbor') await shot(`harbor-${width}`);
    }
    await page.locator('#playmat-strength').press('Home');
    assert.equal(await mat.evaluate(node => getComputedStyle(node).opacity), '0');
    await page.locator('#playmat-strength').press('End');
    assert.equal(await mat.evaluate(node => getComputedStyle(node).opacity), '1');
    await page.evaluate(() => document.body.classList.add('high-contrast'));
    assert.equal(await mat.isVisible(), false);
    await page.evaluate(() => document.body.classList.remove('high-contrast'));
    await page.getByRole('button', {name: 'Moonlit grove playmat', exact: true}).click();
    assert.equal(await mat.isVisible(), false);
    assert.equal(await page.evaluate(() => MTG.playerPreferences().cardBack), 'briar');
    await page.locator('#playmat-strength').focus();
    await page.locator('#playmat-strength').press('End');
    assert.equal(await page.locator('#playmat-strength').inputValue(), '35');
    assert.equal(await page.locator('#game').getAttribute('data-playmat'), 'grove');
    assert.equal(await page.evaluate(() => MTG.playerPreferences().playmatStrength), 35);
    assert.equal(await page.evaluate(() => MTG.playerPreferences().playmat), 'grove');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await shot(`playmats-${width}`);
    await page.getByRole('button', {name: 'Done', exact: true}).click();
    if (width < 901) await page.locator('.ct-seat').first().tap();
    await page.locator('.opprow:visible .oppname').first().click();
    const overview = page.locator('.playeroverview');
    await overview.waitFor();
    assert.equal(await overview.locator('.zone-hand').evaluate(node => node.tagName), 'SPAN');
    assert.equal(await overview.locator('.zone-library').evaluate(node => node.tagName), 'SPAN');
    assert.match(await overview.innerText(), /COMMANDER DAMAGE TO YOU/);
    await shot(`player-overview-${width}`);
    await overview.locator('.zone-graveyard').click();
    await page.getByRole('button', {name: '← Back to player overview', exact: true}).click();
    await overview.waitFor();
    await overview.getByRole('button', {name: 'Focus battlefield', exact: true}).click();
    assert.equal(await page.locator('#game').getAttribute('data-table-view'), 'focus');
    assert.equal(await page.evaluate(() => _ui.pending === window.__ctMain && window.__ctAnswered === null), true);
  }
  await page.evaluate(() => document.body.classList.add('high-contrast'));
  assert.equal(await page.locator('.myboard').evaluate(node => getComputedStyle(node).backgroundImage), 'none');
  await page.evaluate(() => document.body.classList.remove('high-contrast'));
  await page.setViewportSize({width: 1440, height: 1024});
  await page.getByRole('button', {name: 'Table', exact: true}).click();
  check('Playmats persist at a bounded strength; public zone navigation and opponent focus preserve decisions on desktop and phone');
  await page.getByRole('button', { name: 'Focus', exact: true }).click();
  await page.locator('[data-focus-player="2"]').click();
  assert.equal(await page.locator('.opprow:visible').count(), 1);
  assert.equal(await page.locator('.opprow:visible').getAttribute('data-player-id'), '2');
  assert.equal(await page.evaluate(() => _ui.pending === window.__ctMain && window.__ctAnswered === null), true);
  assert.equal(await page.evaluate(() => localStorage.getItem('mtgCommandTableView')), 'focus');
  await page.locator('.opprow:visible .mini').first().click();
  await page.locator('.sheet').getByRole('button', { name: 'Close', exact: true }).click();
  assert.equal(await page.evaluate(() => _ui.pending === window.__ctMain), true);
  await shot('desktop-focus');

  await page.setViewportSize({ width: 390, height: 844 });
  const expectFocus = async id => {
    await page.waitForFunction(expected => {
      const rows = [...document.querySelectorAll('.opprow')].filter(row => getComputedStyle(row).display !== 'none');
      return rows.length === 1 && rows[0].dataset.playerId === String(expected);
    }, id);
    assert.equal(await page.locator('.ct-seat[aria-pressed="true"]').getAttribute('data-focus-player'), String(id));
    assert.equal(await page.evaluate(() => _ui.pending === window.__ctMain && window.__ctAnswered === null), true);
  };
  const nextTurn = async id => {
    await page.evaluate(index => { _game.turnPlayer = _game.players[index]; _game.turnNo++; _ui.render(); }, id);
  };
  for (const id of [1, 2, 3]) {
    await nextTurn(id);
    await expectFocus(id);
    assert.equal(await page.locator('.ct-seat[aria-current="true"]').getAttribute('data-focus-player'), String(id));
    assert.equal(await page.locator('.opprow:visible .ct-turn-badge').innerText(), 'Active turn');
    await page.locator(`[data-focus-player="${id === 1 ? 2 : 1}"]`).tap();
    await expectFocus(id === 1 ? 2 : 1);
    await page.evaluate(() => { _game.phase = 'main2'; _ui.render(); });
    await expectFocus(id === 1 ? 2 : 1);
  }
  await nextTurn(3); // Consecutive extra turn still restores automatic following.
  await expectFocus(3);
  await nextTurn(0);
  assert.equal(await page.locator('.myboard:visible').count(), 1, 'Your turn restores Mine on tall phones too');
  // A tall phone keeps the front line of the opponent across the table above
  // your board: its creatures, without its heading, piles or lands
  // (src/phone-experience.css).
  assert.equal(await page.locator('.opprow:visible').count(), 1);
  assert.equal(await page.locator('.opprow :is(.opphead, .ct-player-zones, .oppresourcelane):visible').count(), 0, 'Across the table: the front line only');
  for (const [width, height] of [[320, 568], [390, 660], [393, 724], [390, 844], [430, 932], [667, 375], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await nextTurn(2);
    await expectFocus(2);
    // The phone table has two sides. With an opponent's board open, your
    // portrait and life stay beside the hand; a tall phone also keeps your
    // creatures as a strip under that board. A short landscape screen keeps
    // one board at a time.
    const phoneTable = await page.evaluate(() => document.querySelector('#game').classList.contains('ct-phone')), tall = phoneTable && height >= 760;
    if (phoneTable) {
      assert.equal(await page.locator('.myboard > .ct-player-head:visible').count(), 1, 'Your portrait and life stay beside the hand');
      assert.equal(await page.locator('.myboard > .landrow:visible').count(), 0, 'Phones give the active opponent the board area');
      assert.equal(await page.locator('.myboard > .mybattlefieldmain:visible').count(), tall ? 1 : 0, 'A tall phone keeps your front line under the open board');
    } else assert.equal(await page.locator('.myboard:visible').count(), 0, 'A short landscape screen gives the active opponent the board area');
    const nav = page.getByRole('navigation', { name: 'Arena view' });
    await nav.getByRole('button', { name: /^Mine/i }).tap();
    assert.equal(await page.locator('.myboard:visible').count(), 1, 'Mine gives direct access to your battlefield during another turn');
    assert.equal(await page.locator('.myboard > .landrow:visible').count(), 1);
    assert.equal(await page.locator('.opprow:visible').count(), tall ? 1 : 0, 'Only a tall phone keeps a front line across the table');
    await nextTurn(3);
    await expectFocus(3);
    await shot(`mobile-compact-opponent-${width}`);
    await nextTurn(0);
    assert.equal(await page.locator('.myboard:visible').count(), 1, 'Your turn automatically restores your battlefield');
    assert.equal(await page.locator('.ct-seat[aria-pressed="true"]').count(), 0, 'Mine does not mark a hidden opponent as selected');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Compact portrait and landscape fit the viewport');
    await assertPrimaryVisible('.promptbar .pbtn.primary');
    await shot(`mobile-compact-mine-${width}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-focus-player="3"]').tap();
  await page.locator('.opprow:visible .oppname').tap();
  await page.locator('.sheet').getByRole('button', { name: 'Close', exact: true }).click();
  assert.equal(await page.locator('.opprow:visible .oppstrip').count(), 1, 'Tapping the opponent header cannot silently collapse the board');
  await page.evaluate(() => { _ui.collapsed.add(1); });
  await nextTurn(1);
  await expectFocus(1);
  assert.equal(await page.locator('.opprow:visible .oppstrip').count(), 1, 'An active mobile board is always expanded');
  await shot('mobile-active-turn');
  await page.setViewportSize({ width: 1440, height: 1024 });
  await page.locator('[data-focus-player="2"]').click();
  await nextTurn(3);
  await expectFocus(2);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectFocus(3);
  await page.evaluate(() => { _game.players[3].lost = true; _ui.render(); });
  await expectFocus(1);
  await page.evaluate(() => { _game.players[3].lost = false; _game.turnPlayer = _ui.me; _game.phase = 'main1'; _ui.render(); });
  await page.setViewportSize({ width: 1440, height: 1024 });
  check('Mobile follows each new opponent turn and extra turns; manual inspection, desktop focus, resize and elimination preserve the decision');

  const targetId = await page.evaluate(() => {
    _ui.collapsed = new Set([1, 3]);
    const candidates = _game.bf().filter(card => card.ctrl !== _ui.me && card.is('Creature'));
    window.__ctTargetAnswer = null;
    void _ui.me.controller.decide(_game, { type: 'chooseTargets', player: _ui.me, candidates, min: 1, max: 1, message: 'Choose a creature' })
      .then(answer => { window.__ctTargetAnswer = answer.map(card => card.iid); });
    return candidates.find(card => card.ctrl.idx === 3).iid;
  });
  assert.equal(await page.locator('.opprow:visible').count(), 3);
  await page.locator(`.mini[data-iid="${targetId}"]`).click();
  const confirm = page.locator('.promptbar .pbtn.primary:visible:not(:disabled)');
  if (await confirm.count() && await page.evaluate(() => !window.__ctTargetAnswer)) await confirm.click();
  await page.waitForFunction(() => !!window.__ctTargetAnswer);
  assert.deepEqual(await page.evaluate(() => window.__ctTargetAnswer), [targetId]);
  check('Focus and card inspection preserve decisions; all targetable seats expand and accept a real target choice');

  await page.setViewportSize({ width: 320, height: 568 });
  for (const seat of [3, 0]) {
    const target = await page.evaluate(index => {
      const candidates = _game.bf().filter(card => card.is('Creature'));
      window.__ctTargetAnswer = null;
      void _ui.me.controller.decide(_game, { type: 'chooseTargets', player: _ui.me, candidates, min: 1, max: 1, message: 'Choose a creature' })
        .then(answer => { window.__ctTargetAnswer = answer.map(card => card.iid); });
      return candidates.find(card => card.ctrl.idx === index).iid;
    }, seat);
    if (seat) await page.locator(`[data-focus-player="${seat}"]`).tap();
    else await page.getByRole('navigation', { name: 'Arena view' }).getByRole('button', { name: /^Mine/i }).tap();
    await page.locator(`.mini[data-iid="${target}"]`).tap();
    const accept = page.locator('.promptbar .pbtn.primary:visible:not(:disabled)');
    if (await accept.count() && !await page.evaluate(() => window.__ctTargetAnswer)) await accept.tap();
    await page.waitForFunction(() => !!window.__ctTargetAnswer);
    assert.deepEqual(await page.evaluate(() => window.__ctTargetAnswer), [target]);
    assert.equal(await page.evaluate(() => _ui.pending === window.__ctMain && window.__ctAnswered === null), true);
  }
  await page.setViewportSize({ width: 1440, height: 1024 });
  check('Compact phone targeting reaches both your creatures and the last opponent through ordinary touch controls');

  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await page.evaluate(() => {
    const spell = __ctPut('Beast Within', _game.players[1], 'stack');
    const target = _game.bf().find(card => card.ctrl === _ui.me && card.name === 'Sol Ring');
    _game.stack.push({ kind: 'spell', name: spell.name, ctrl: _game.players[1], card: spell, targets: [[target]], castOpts: {} });
    window.__ctPriorityAnswer = null;
    // A real nested pause: a reaction window never coexists with a pending
    // main decision, and its buttons ignore clicks while one is pending.
    _ui.prioMode = 'off';
    void _ui.me.controller.decide(_game, { type: 'priority', player: _ui.me, casts: _game.castableList(_ui.me), acts: [] })
      .then(answer => { window.__ctPriorityAnswer = answer; });
  });
  for (const [width, height] of [[1440, 1024], [1280, 620], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    if (width < 901) {
      for (const id of [1, 3, 2]) {
        await page.locator(`[data-focus-player="${id}"]`).click();
        assert.equal(await page.locator('.opprow:visible').count(), 1);
        assert.equal(await page.locator('.opprow:visible').getAttribute('data-player-id'), String(id));
      }
      assert.match(await page.locator('.ct-response-summary').innerText(), /Beast Within.*Sol Ring/);
      const tabs = await page.locator('.mobileviewtabs').boundingBox();
      assert.ok(tabs.y + tabs.height <= height + 1);
    }
    await assertPrimaryVisible('.actionstage .pbtn.primary');
    await shot(`response-${width}`);
    if (width>900) {
      const toggle=page.locator('.ct-review-toggle');
      await toggle.click();
      await assertPrimaryVisible('.actionstage .pbtn.primary');
      const compact=await page.evaluate(()=>{
        const rect=sel=>document.querySelector(sel).getBoundingClientRect();
        const rail=rect('.ct-decision-rail');
        return {
          reachable:rail.top>=rect('.handwrap').bottom-1 && rail.bottom<=innerHeight+1,
          visible:rect('.ct-response-summary').width>100 && rect('.actionrespond').width>60,
          priority:_ui.pending?.q.type || _ui.react?.q.type,
          stillWaiting:!window.__ctPriorityAnswer
        };
      });
      assert.deepEqual(compact,{reachable:true,visible:true,priority:'priority',stillWaiting:true});
      await shot(`docked-${width}`);
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    }
  }
  await page.locator('.actionstage .pbtn.primary').click();
  await page.waitForFunction(() => !!window.__ctPriorityAnswer);
  assert.equal(await page.evaluate(() => window.__ctPriorityAnswer.kind), 'pass');
  assert.equal(await page.evaluate(() => _ui.pending === window.__ctMain), true);
  check('Stack review remains a hard pause with a reachable Proceed action on desktop, short laptop and phones');

  await page.setViewportSize({ width: 390, height: 660 });
  await page.evaluate(() => {
    _game.stack.length = 0;
    for (let count = 0; count < 11; count++) __ctPut('Forest', _ui.me, 'hand');
    for (let count = 0; count < 12; count++) __ctPut('Riders of Gavony', _ui.me).counters['+1/+1'] = count + 5;
    _game.recalc(); _ui.render();
  });
  const mineTab = page.getByRole('navigation', { name: 'Arena view' }).getByRole('button', { name: /^Mine/i });
  await mineTab.tap();
  await swipeBoard('.mybattlefieldmain', -160, 0);
  const boardScroll = await page.locator('.mybattlefieldmain').evaluate(element => element.scrollLeft);
  assert.ok(boardScroll > 0, 'A horizontal touch swipe scrolls the dense battlefield');
  await page.locator('.hand').evaluate(element => { element.scrollLeft = 380; });
  await page.locator('.myboard').evaluate(element => { element.scrollTop = 180; });
  const before = await page.evaluate(() => [document.querySelector('.hand').scrollLeft, document.querySelector('.myboard').scrollTop]);
  await page.evaluate(() => _ui.render());
  assert.deepEqual(await page.evaluate(() => [document.querySelector('.hand').scrollLeft, document.querySelector('.myboard').scrollTop]), before);
  assert.equal(await page.locator('.mybattlefieldmain').evaluate(element => element.scrollLeft), boardScroll);
  await page.locator('[data-focus-player="2"]').tap();
  await swipeBoard('.opprow:visible .oppboardmain', 0, -85);
  // The phone table shows an opponent's lands under its creatures when they
  // fit; when they do not, the swipe reaches them.
  const opponentResources = await page.locator('.opprow:visible .oppstrip').evaluate(strip => {
    const box = strip.getBoundingClientRect(), resources = strip.querySelector('.oppresourcelane').getBoundingClientRect();
    return resources.height > 0 && resources.top >= box.top - 1 && resources.bottom <= box.bottom + 1;
  });
  const opponentScroll = await page.locator('.opprow:visible .oppstrip').evaluate(element => element.scrollTop);
  assert.ok(opponentScroll > 0 || opponentResources, 'The resources are in view, or a vertical swipe over battlefield cards reaches them');
  assert.equal(await page.evaluate(() => !!(_ui.sheet || _ui.playerSheet)), false, 'Scrolling does not open a card or player sheet');
  await page.evaluate(() => _ui.render());
  assert.equal(await page.locator('.opprow:visible .oppstrip').evaluate(element => element.scrollTop), opponentScroll);
  await mineTab.tap();
  await assertPrimaryVisible('.promptbar .pbtn.primary');
  const standardSize = await page.locator('.hcard').first().boundingBox();
  await page.evaluate(() => { _ui.handSize = 'large'; _ui.render(); });
  const largerSize = await page.locator('.hcard').first().boundingBox();
  assert.ok(largerSize.width > standardSize.width && largerSize.height > standardSize.height, 'Larger-card preference changes actual dimensions');
  await shot('mobile-crowded');
  const hand = await page.locator('.hand').boundingBox();
  assert.ok(hand.width > 200 && hand.y + hand.height <= 660);
  check('Touch swipes scroll crowded boards horizontally and reach resources vertically; board and hand positions survive rerender');
  assert.deepEqual(errors, []);
  assert.deepEqual(failedRequests, []);
} catch (error) {
  console.error(error);
  await page.screenshot({ path: `${output}/failure.png` });
  throw error;
} finally {
  writeFileSync(`${output}/report.json`, JSON.stringify({ checks, errors, failedRequests }, null, 2));
  await browser.close();
  if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
}
