// Presentation regression checks use the real lobby renderer with a controlled
// room adapter. Transport and authorization remain covered by Live suites.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs [CHROMIUM_PATH=/path/to/chromium]
// node tests/browser/live-lobby-experience.mjs
import assert from 'node:assert/strict';
import { chooseLiveDeck } from './helpers/live-deck-gallery.mjs';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = process.env.GAME_QA_OUTPUT || `${root}output/playwright/live-lobby-experience`;
mkdirSync(out, { recursive: true });
const app = express();
app.get('/_live-fixture', (_request, response) => response.type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/src/design-system.css"><link rel="stylesheet" href="/src/styles.css">
<link rel="stylesheet" href="/src/client-v3.css"><link rel="stylesheet" href="/src/frontend-overhaul.css">
<link rel="stylesheet" href="/src/setup-experience.css">
<link rel="stylesheet" href="/src/live-experience.css"></head><body><main id="lobby-root"></main>
<script src="/src/modules/player-tools.js"></script><script src="/src/modules/deck-explorer.js"></script>
<script src="/src/modules/public-tables.js"></script><script src="/src/modules/multiplayer-ui.js"></script></body></html>`));
app.use(express.static(root));
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const browser = await chromium.launch({ headless: true,
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
const errors = [], checks = [];
const check = name => { checks.push(name); console.log(`PASS ${name}`); };
const url = `http://127.0.0.1:${server.address().port}/_live-fixture`;
async function mount(page, { guest = false, failedJoin = false } = {}) {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(async ({ guest, failedJoin }) => {
    MTG.DECKS = {
      'Primal Power': { commander: 'Etali, Primal Storm' },
      'Elven Council': { commander: 'Dwynen, Gilt-Leaf Daen' },
      'Animated Army': { commander: 'Bello, Bard of the Brambles' },
      'Ruthless Regiment': { commander: 'Jirina Kudro' },
      'Saved Elves': { custom: true, commander: 'Dwynen, Gilt-Leaf Daen' },
      'Another player’s list': { custom: true, commander: 'Etali, Primal Storm' },
    };
    MTG.deckStrategy = () => '';
    const saved = { id: 'saved-elves', name: 'Saved Elves', ready: true, commanders: ['Dwynen, Gilt-Leaf Daen'] };
    MTG.getImportedDeckLibrary = () => ({ entries: [saved] });
    MTG.importedDeckRecordFor = () => ({ name: saved.name, commanders: saved.commanders });
    const paths = {
      'Etali, Primal Storm': 'etali-primal-storm-0e0d19c74e',
      'Dwynen, Gilt-Leaf Daen': 'dwynen-gilt-leaf-daen-18c7e834be',
      'Bello, Bard of the Brambles': 'bello-bard-of-the-brambles-bf2dde9163',
      'Jirina Kudro': 'jirina-kudro-219858bc23',
      'Trynn, Champion of Freedom': 'trynn-champion-of-freedom-4e6bd60bab',
      'Silvar, Devourer of the Free': 'silvar-devourer-of-the-free-8826651238',
    };
    MTG.cardImageURL = name => `/assets/cards/${paths[name]}.webp`;
    MTG.defaultCommanders = deck => [deck.commander];
    MTG.imgFail = () => {};
    MTG.icon = () => '<svg class="gameicon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="8"></circle><path d="M12 7v6m0 3v1"></path></svg>';
    window.calls = []; window.backCalls = 0; window.hostStarts = 0;
    const seats = [
      { seat: 0, kind: 'human', role: 'host', name: 'You', occupied: true, connected: true, ready: true, deckId: 'Primal Power', commanderNames: ['Etali, Primal Storm'] },
      { seat: 1, kind: 'human', role: 'player', name: 'Raven', occupied: guest, connected: guest, ready: false, deckId: null, commanderNames: [] },
      { seat: 2, kind: 'bot', role: 'bot', name: 'Dragon', occupied: false, connected: true, ready: true, deckId: 'Animated Army', commanderNames: ['Bello, Bard of the Brambles'] },
      { seat: 3, kind: 'bot', role: 'bot', name: 'Wolf', occupied: false, connected: true, ready: true, deckId: 'Ruthless Regiment', commanderNames: ['Trynn, Champion of Freedom', 'Silvar, Devourer of the Free'] },
    ];
    window.room = failedJoin ? null : { phase: 'lobby', revision: 1, you: guest ? 1 : 0, settings: { playerCount: 4 }, seats };
    const client = window.roomClient = {
      isHost: !guest, platformAutoJoin: !failedJoin,
      shareUrl: `${location.origin}/?room=qa-invite&players=4`,
      current: () => window.room,
      subscribe(callback) {
        window.publish = () => callback(window.room);
        return () => { window.unsubscribed = true; };
      },
      close() { window.closedRoom = true; },
      async dispatch(action) {
        window.calls.push(action);
        if (failedJoin) throw Error('The room is no longer available.');
        if (window.pauseDispatch) await new Promise(resolve => { window.releaseDispatch = resolve; });
        if (window.rejectDispatch) { window.rejectDispatch = false; throw Error('Connection interrupted. Try again.'); }
        if (action.type === 'configure') Object.assign(window.room.seats[action.seat ?? window.room.you], { deckId: action.deckId, commanderNames: action.commanderNames, ready: action.ready });
        if (action.type === 'configureSeat') Object.assign(window.room.seats[action.seat], { kind: action.kind, connected: action.kind === 'bot' });
        if (action.type === 'resume') window.room.phase = 'running';
        window.room.revision += 1;
        return window.room;
      },
    };
    window.lobby = await MTG.mountOnlineLobby({ root: document.querySelector('#lobby-root'), client,
      onHostStart() {
        window.hostStarts += 1;
        if (window.startFailure) throw Error(window.startFailure);
        window._game = {};
        return window._game;
      },
      onBack() { window.backCalls += 1; document.querySelector('#lobby-root').textContent = 'Back at setup'; } });
  }, { guest, failedJoin });
}
try {
  const hostContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const guestContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await hostContext.newPage();
  const guestPage = await guestContext.newPage();
  page.on('pageerror', error => errors.push(error.message));
  guestPage.on('pageerror', error => errors.push(error.message));
  await mount(page);
  assert.equal(await page.locator('.online-start').isDisabled(), true);
  assert.match(await page.locator('.online-ready-summary').innerText(), /3 of 4 seats ready/);
  assert.match(await page.locator('.onlineseat[data-seat="1"]').getAttribute('aria-label'), /Open seat/);
  assert.match(await page.locator('.onlineseat[data-seat="0"] img').getAttribute('alt'), /Etali/);
  check('host sees readiness, open seats, actual commanders and a disabled start until ready');
  await page.screenshot({ path: `${out}/desktop-lobby.png`, fullPage: true, mask: [page.locator('.online-invite b')], maskColor: '#1a222b' });

  const qr = page.locator('.online-qr');
  assert.equal(await qr.locator('canvas').count(), 0);
  assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('qrcode-generator'))), false);
  const qrRequests=[];
  const visiting=req=>qrRequests.push(req.url());
  page.on('request',visiting);
  await qr.locator('summary').press('Enter');
  await qr.locator('canvas').waitFor();
  page.off('request',visiting);
  assert.deepEqual(qrRequests,[new URL('/src/vendor/qrcode-generator.js',url).href]);
  const codeUrl = await page.locator('.online-invite-copy b').textContent();
  assert.equal(codeUrl,new URL('/?room=qa-invite&players=4',url).href);
  assert.equal(await qr.locator('canvas').evaluate(canvas=>canvas.width===canvas.height && canvas.width>200), true);
  if (process.env.QR_READER_MODULE) {
    const {default:read}=await import(process.env.QR_READER_MODULE);
    const {width, pixels}=await qr.locator('canvas').evaluate(canvas=>{
      const side=Math.round(canvas.getBoundingClientRect().width);
      const image=document.createElement('canvas');
      image.width=image.height=side;
      const context=image.getContext('2d');
      context.imageSmoothingEnabled=false;
      context.drawImage(canvas,0,0,side,side);
      return {width:side,pixels:Array.from(context.getImageData(0,0,side,side).data)};
    });
    assert.equal(read(Uint8ClampedArray.from(pixels),width,width)?.data,codeUrl,'independent phone-size decode');
  }
  await qr.screenshot({path:out+'/host-code.png'});
  await page.evaluate(()=>window.lobby.render());
  assert.equal(await qr.getAttribute('open'),'');
  await qr.locator('summary').press('Enter');
  const rejected = await page.evaluate(()=>{
    const parent=document.createElement('div');
    for (const tail of ['&code=12345678','&_vercel_share=demo','&players=9','&players=2&players=3','&room=other','#tabs'])
      window.lobby.addInviteCode(parent,location.origin+'/?room=qa'+tail);
    window.lobby.addInviteCode(parent,'https://example.org/?room=qa');
    window.lobby.addInviteCode(parent,location.origin+'/elsewhere?room=qa');
    const marker=document.createElement('meta');
    marker.name='mtg-build'; marker.content='local-live';document.head.appendChild(marker);
    window.lobby.addInviteCode(parent,location.origin+'/?room=qa&players=3');
    marker.remove();
    return parent.childElementCount;
  });
  assert.equal(rejected,0);
  check('the QR panel loads locally, persists while the room updates and omits protected, mixed and loopback-only invites');

  await mount(guestPage, { guest: true });
  assert.equal(await guestPage.locator('.online-qr').count(),0);
  const combatToggle = client => client.locator('[data-combat-animation-toggle]');
  const publicState = client => client.evaluate(() => JSON.stringify({ room: window.room, calls: window.calls }));
  assert.equal(await combatToggle(page).isChecked(), true);
  assert.equal(await combatToggle(guestPage).isChecked(), true);
  const hostState = await publicState(page), guestState = await publicState(guestPage);
  await combatToggle(page).uncheck();
  assert.equal(await publicState(page), hostState, 'local animation preference never dispatches or changes room state');
  await page.evaluate(() => window.publish());
  assert.equal(await combatToggle(page).isChecked(), false, 'host rerender keeps the local choice');
  assert.equal(await combatToggle(guestPage).isChecked(), true, 'guest keeps its own default');
  await mount(page);
  assert.equal(await combatToggle(page).isChecked(), false, 'host reload restores saved off');
  await combatToggle(guestPage).uncheck();
  assert.equal(await publicState(guestPage), guestState, 'guest preference also sends no room action');
  await guestPage.evaluate(() => window.publish());
  assert.equal(await combatToggle(guestPage).isChecked(), false);
  await mount(guestPage, { guest: true });
  assert.equal(await combatToggle(guestPage).isChecked(), false, 'guest reload restores its own preference');
  await combatToggle(page).check();
  assert.equal(await combatToggle(guestPage).isChecked(), false, 'host changes do not alter the guest choice');
  check('host and guest default animation on, retain independent choices across rerender/reload, and never mutate room state');

  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { async writeText(value) { window.copiedInvite = value; } } }));
  await page.locator('.online-copy').click();
  await page.getByText('Invite copied. Send it to your friends.').waitFor();
  assert.equal(await page.evaluate(() => window.copiedInvite), await page.locator('.online-invite b').innerText());
  assert.equal(await page.evaluate(() => document.activeElement.dataset.liveFocus), 'invite-copy');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { async writeText() { throw Error('Blocked'); } } }));
  await page.locator('.online-copy').click();
  await page.locator('.online-invite-manual input').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.matches('.online-invite-manual input')), true);
  assert.equal(await page.locator('.online-invite-manual input').inputValue(), await page.locator('.online-invite b').innerText());
  assert.equal(await page.evaluate(() => document.activeElement.selectionEnd - document.activeElement.selectionStart), (await page.locator('.online-invite-manual input').inputValue()).length);
  check('copy invite confirms success and clipboard rejection offers a focused, selected manual link');

  const hostPicker = page.locator('.online-deck-trigger[data-seat="0"]');
  await hostPicker.press('Enter');
  const gallery = page.locator('dialog.online-deck-dialog');
  assert.equal(await gallery.locator('.online-deck-search').evaluate(input => input === document.activeElement), true);
  const partnerTile = gallery.locator('[data-deck-id="Ruthless Regiment"]');
  assert.match(await partnerTile.innerText(), /Trynn, Champion of Freedom \+ Silvar, Devourer of the Free/);
  assert.equal(await partnerTile.locator('.online-deck-option-art img').count(), 2);
  assert.equal(await gallery.locator('[data-deck-id="Another player’s list"]').count(), 0);
  assert.equal(await gallery.locator('[data-deck-id="Primal Power"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await gallery.locator('[data-deck-id="Animated Army"]').isDisabled(), true);
  await page.screenshot({ path: `${out}/desktop-deck-gallery.png`, mask: [page.locator('.online-invite b')] });
  const beforeBrowse = await publicState(page);
  await gallery.locator('.online-deck-search').fill('dWyNeN');
  assert.equal(await gallery.locator('[data-deck-id="Elven Council"]').isVisible(), true);
  assert.equal(await gallery.locator('[data-deck-id="Animated Army"]').isVisible(), false);
  await gallery.locator('.online-deck-search').fill('unmatched gallery query');
  assert.equal(await gallery.locator('.online-deck-empty').isVisible(), true);
  await gallery.locator('.online-deck-search').fill('');
  await gallery.locator('[data-deck-tab="library"]').click();
  assert.equal(await gallery.locator('button.online-deck-option:visible').count(), 1);
  assert.equal(await gallery.locator('[data-deck-id="Saved Elves"]').isVisible(), true);
  await page.evaluate(() => window.publish());
  assert.equal(await gallery.locator('[data-deck-id="Saved Elves"]').isVisible(), true);
  await page.keyboard.press('Escape');
  assert.equal(await gallery.isVisible(), false);
  assert.equal(await publicState(page), beforeBrowse);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.liveFocus), 'seat-deck-0');
  check('search and library tabs survive room updates, taken decks are disabled and Escape cancels without changing the seat');

  await page.evaluate(() => { window.pauseDispatch = true; });
  await chooseLiveDeck(page, 'Elven Council', { seat: 0 });
  assert.match(await page.locator('.online-ready-summary').innerText(), /Saving deck selection/);
  assert.equal(await page.locator('.online-lobby').getAttribute('aria-busy'), 'true');
  assert.equal(await hostPicker.isDisabled(), true);
  await page.evaluate(() => { window.pauseDispatch = false; window.releaseDispatch(); });
  await page.waitForFunction(() => !window.lobby.busy);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.liveFocus), 'seat-deck-0');
  assert.match(await page.locator('.onlineseat[data-seat="0"] .onlineseatcopy').innerText(), /Elven Council/);
  const dispatched = await page.evaluate(() => window.calls.at(-1));
  assert.equal(dispatched.type, 'configure'); assert.equal(dispatched.ready, true); assert.equal(dispatched.seat, 0);
  check('deck configuration retains original dispatch semantics, announces busy state and restores keyboard focus');

  await page.evaluate(() => { window.rejectDispatch = true; });
  await chooseLiveDeck(page, 'Primal Power', { seat: 0 });
  await gallery.locator('.online-deck-error').waitFor();
  assert.match(await page.locator('.onlineseat[data-seat="0"] .onlineseatcopy').innerText(), /Elven Council/);
  assert.match(await gallery.locator('.online-deck-error').innerText(), /Connection interrupted/);
  await gallery.locator('.online-deck-close').click();
  check('a rejected change keeps the confirmed deck and the error visible until the chooser is closed');

  await page.evaluate(() => {
    Object.assign(window.room.seats[1], { occupied: true, connected: true, ready: true, deckId: 'Elven Council', commanderNames: ['Dwynen, Gilt-Leaf Daen'] });
    window.publish();
  });
  for (const seat of [0, 1]) {
    assert.match(await page.locator(`.onlineseat[data-seat="${seat}"] .onlineseatstatus`).innerText(), /Deck also selected by another seat/);
  }
  assert.match(await page.locator('.online-ready-summary').innerText(), /2 of 4 seats ready/);
  assert.equal(await page.locator('.online-start').isDisabled(), true);
  await chooseLiveDeck(page, 'Primal Power', { seat: 0 });
  assert.equal(await page.locator('.online-start').isDisabled(), false);
  assert.match(await page.locator('.online-ready-summary').innerText(), /Your pod is ready/);
  check('duplicate selections mark both seats unready until the host chooses an available deck');
  await page.evaluate(() => { window.pauseDispatch = true; });
  await page.locator('.online-start').click();
  await page.evaluate(() => window.lobby.perform({ type: 'start', seed: 4 }));
  assert.equal(await page.evaluate(() => window.calls.filter(action => action.type === 'start').length), 1);
  await page.evaluate(() => { window.pauseDispatch = false; window.releaseDispatch(); });
  await page.waitForFunction(() => !window.lobby.busy);
  check('ready game starts once while an action is pending');

  for (const width of [360, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await mount(page);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width}px has no horizontal overflow`);
    const targets = await page.locator('.online-lobby button, .online-lobby select').evaluateAll(nodes => nodes.filter(node => node.getClientRects().length).map(node => ({ name: node.textContent, height: node.getBoundingClientRect().height })));
    assert.equal(targets.every(target => target.height >= 44), true, `${width}px primary controls are touch sized`);
    assert.ok(await page.locator('.combatanimationsetup').evaluate(node => node.getBoundingClientRect().height >= 44), `${width}px animation checkbox has a full touch-sized label`);
    if (width <= 390) {
      const tallestSeat = await page.locator('.onlineseat').evaluateAll(nodes => Math.max(...nodes.map(node => node.getBoundingClientRect().height)));
      assert.ok(tallestSeat <= 330, `${width}px seats stay compact rather than inheriting desktop grid rows`);
    }
    if (width === 390) await page.screenshot({ path: `${out}/mobile-lobby.png`, fullPage: true, mask: [page.locator('.online-invite b')], maskColor: '#1a222b' });
  }
  check('360px, 390px and tablet lobby fit the viewport with accessible touch targets');

  await mount(guestPage, { guest: true });
  assert.equal(await guestPage.locator('.online-copy').count(), 0);
  assert.equal(await guestPage.locator('.online-start').count(), 0);
  assert.equal(await guestPage.locator('.online-deck-trigger').count(), 1);
  await guestPage.locator('.online-deck-trigger').tap();
  const mobileGallery = guestPage.locator('dialog.online-deck-dialog');
  assert.equal(await mobileGallery.locator('.online-deck-search').evaluate(input => input === document.activeElement), false);
  const mobileBox = await mobileGallery.boundingBox();
  assert.ok(mobileBox && mobileBox.x >= 0 && mobileBox.y >= 0 && mobileBox.x + mobileBox.width <= 390 && mobileBox.y + mobileBox.height <= 844);
  await guestPage.screenshot({ path: `${out}/mobile-deck-gallery.png` });
  const mobileSearch = mobileGallery.locator('.online-deck-search');
  await mobileSearch.tap();
  assert.equal(await mobileSearch.evaluate(input => input === document.activeElement), true);
  await mobileSearch.fill('Elven Council');
  await mobileGallery.locator('[data-deck-id="Elven Council"]').tap();
  assert.match(await guestPage.locator('.onlineseat.mine .onlineseatstatus').innerText(), /Ready to play/);
  check('guest can configure only their own seat and sees their ready status');

  await mount(page);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText() { return new Promise(resolve => { window.releaseCopy = resolve; }); } } }));
  await page.locator('.online-copy').click();
  await page.evaluate(() => { document.querySelector('#lobby-root').textContent = 'Back at setup'; window.releaseCopy(); });
  await page.waitForFunction(() => !window.lobby.copyingInvite);
  assert.equal(await page.locator('.online-lobby').count(), 0);
  assert.equal(await page.locator('#lobby-root').innerText(), 'Back at setup');
  check('late clipboard completion cannot replace a screen opened after leaving the lobby');

  await mount(page);
  await page.evaluate(() => {
    window.pauseDispatch = true;
    void window.lobby.perform({type: 'configureSettings', sumPartnerDamage: true});
  });
  await page.locator('.online-back').click();
  await page.evaluate(() => {
    window.room.phase = 'running';
    window.publish();
    window.releaseDispatch();
  });
  await page.waitForFunction(() => !window.lobby.busy);
  assert.deepEqual(await page.evaluate(() => [window.unsubscribed, window.closedRoom, window.hostStarts]), [true, true, 0]);
  assert.equal(await page.locator('#lobby-root').innerText(), 'Back at setup');
  check('leaving the lobby closes its client and late updates cannot start a game or replace setup');

  await mount(page, {guest: true});
  await page.evaluate(() => { window.room.joinError = 'This 2-player room is full.'; window.publish(); });
  assert.match(await page.getByRole('alert').innerText(), /room is full/);
  await page.getByRole('button', {name: 'Back to setup'}).click();
  assert.equal(await page.locator('#lobby-root').innerText(), 'Back at setup');
  check('a rejected guest sees the room service reason and can leave');

  await mount(page, {guest: true});
  await page.evaluate(() => { window.room.phase = 'paused'; window.publish(); });
  await page.getByRole('heading', {name: 'The table is paused.'}).waitFor();
  await page.getByRole('button', {name: 'Back to setup'}).click();
  assert.equal(await page.locator('#lobby-root').innerText(), 'Back at setup');
  check('a guest waiting for the first board can leave a paused table');

  await mount(page);
  await page.evaluate(() => {
    Object.assign(window.room, {phase: 'paused', gameView: {turn: 19}});
    window.publish();
  });
  assert.match(await page.getByRole('alert').innerText(), /original host tab/);
  assert.equal(await page.getByRole('button', {name: 'Resume live game'}).count(), 0);
  await page.evaluate(() => { window.room.phase = 'running'; window.publish(); });
  assert.equal(await page.evaluate(() => window.hostStarts), 0);
  check('a fresh host tab cannot overwrite a match that already has a synced turn');

  await page.evaluate(() => {
    MTG.createOnlineArena = ({client, authority}) => {
      window.recap = {turn: client.current().gameView.turn, readOnly: !authority};
      return {};
    };
    window.room.gameView.gameOver = true;
    window.publish();
    window.room.phase = 'finished';
    window.publish();
  });
  assert.deepEqual(await page.evaluate(() => window.recap), {turn: 19, readOnly: true});
  assert.equal(await page.evaluate(() => window.hostStarts), 0);
  check('a returning host opens the final synced board as a spectator');

  await mount(page);
  await page.evaluate(() => {
    window.startFailure = 'An imported deck could not be built.';
    window.room.phase = 'running';
    window.publish();
    window.publish();
  });
  assert.match(await page.getByRole('alert').innerText(), /imported deck could not be built/);
  assert.equal(await page.evaluate(() => window.hostStarts), 1);
  check('host startup errors remain visible across room updates without starting twice');

  await mount(page, { failedJoin: true });
  assert.match(await page.locator('[role="alert"]').innerText(), /no longer available/);
  await page.locator('.online-back').click();
  assert.equal(await page.evaluate(() => window.backCalls), 1);
  check('failed initial join displays a useful error and a working route back');

  await mount(page);
  await page.evaluate(() => { window.room.protocolMismatch = true; window.publish(); });
  await page.locator('[role="alert"]').waitFor();
  assert.match(await page.locator('h1').innerText(), /versions differ/);
  await page.locator('.online-back').click();
  assert.equal(await page.evaluate(() => window.backCalls), 1);
  check('version mismatch has readable recovery guidance and a working Back action');

  await mount(page);
  await page.evaluate(() => {
    window._game = {};
    window.lobby.started = true;
    window.room.phase = 'paused';
    Object.assign(window.room.seats[1], { occupied: true, connected: false });
    window.publish();
  });
  await page.locator('.online-reconnect-dialog').waitFor();
  assert.equal(await page.locator('.online-resume').isDisabled(), true);
  assert.equal(await page.evaluate(() => document.querySelector('.online-reconnect-dialog').contains(document.activeElement)), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.online-reconnect-dialog').isVisible(), true);
  await page.evaluate(() => { window.room.seats[1].connected = true; window.publish(); });
  assert.equal(await page.locator('.online-resume').isDisabled(), false);
  await page.locator('.online-resume').click();
  await page.waitForFunction(() => !document.querySelector('.online-reconnect-dialog'));
  assert.equal(await page.evaluate(() => window.calls.at(-1).type), 'resume');
  check('reconnect dialog contains focus, cannot dismiss the required pause, and resumes only when connected');

  await mount(page);
  await page.evaluate(() => {
    window.room.phase = 'running';
    window.publish();
    window.room.phase = 'paused';
    window.room.pause = {reason: 'player-disconnected', seat: 1};
    window.publish();
    window.room.seats[1].connected = true;
    window.publish();
    window.room.seats[1].connected = false;
    window.publish();
  });
  await page.waitForTimeout(650);
  assert.equal(await page.evaluate(() => window.calls.length), 0);
  await page.evaluate(() => {
    window.rejectDispatch = true;
    window.room.seats[1].connected = true;
    window.publish();
    window.publish();
  });
  await page.locator('.online-reconnect-error').getByText('Connection interrupted. Try again.').waitFor();
  await page.waitForTimeout(650);
  assert.deepEqual(await page.evaluate(() => window.calls.map(item => item.type)), ['resume']);
  await page.locator('.online-resume').click();
  await page.waitForFunction(() => window.room.phase === 'running');
  check('a second disconnect cancels automatic resume and a rejected attempt leaves a working manual retry');

  await page.evaluate(() => {
    const now = Date.now();
    window.room.phase = 'paused';
    window.room.seats[1].connected = false;
    window.publish();
    Date.now = () => now + 20000;
    window.room.seats[1].connected = true;
    window.publish();
  });
  await page.waitForTimeout(650);
  assert.equal(await page.evaluate(() => window.room.phase), 'paused');
  assert.equal(await page.locator('.online-resume').isEnabled(), true);
  check('a long absence leaves the table paused for the host');

  assert.deepEqual(errors, []);
  writeFileSync(`${out}/report.json`, JSON.stringify({ checks, errors }, null, 2));
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
