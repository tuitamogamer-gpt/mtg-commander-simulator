// Exercise the same opening on a normal autosave, a named position and a
// playtest. Use an isolated guest. No account, room or remote score writes.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { projectRoot, soloApp } from './helpers/solo-app.mjs';

const live = process.argv.includes('--live');
const server = live ? null : soloApp(process.env.WEB_BUILD ? join(projectRoot, 'dist/web') : projectRoot).listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const origin = live ? 'https://www.mtgpod.xyz' : 'http://127.0.0.1:' + server.address().port;
const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const engine = process.env.ENGINE || 'chromium';
const out = process.env.OUTPUT || 'output/solo-history/' + engine;
await mkdir(out, { recursive: true });
const browser = await pw[engine].launch({ headless: true });
const page = await browser.newPage({ hasTouch: true, viewport: {width: 1440, height: 900}, reducedMotion: 'reduce', serviceWorkers: 'block' });
const issues = [];
page.on('pageerror', e => issues.push(e.message));
page.on('console', e => { if (e.type() === 'error') issues.push(e.text().slice(0,120)); });
page.on('request', r => { if (r.method() !== 'GET' && r.method() !== 'HEAD') issues.push(r.method()); });
if (live) await page.route('**/*', route => {
  const req = route.request(), url = new URL(req.url());
  const readable = !url.pathname.startsWith('/api/') ||
    (url.pathname === '/api/ws' && url.searchParams.get('tables') === '1') ||
    (url.pathname === '/api/account' && url.searchParams.get('action') === 'session' && url.searchParams.get('passive')==='1');
  if (url.origin === origin && ['GET','HEAD'].includes(req.method()) && readable) return route.continue();
  issues.push('Blocked ' + url.pathname);
  return route.abort();
});
page.setDefaultTimeout(30000);
await page.addInitScript(() => {
  localStorage.setItem('mtgOnboardingComplete', '1');
  localStorage.setItem('mtgReducedMotion', '1');
  localStorage.setItem('mtgSpeed', 'turbo');
});
const match = origin + '/?match=1.0.1509.31.28.29.32';
const shot = async name => page.screenshot({path:join(out, name+'.png'), animations:'disabled'});
const status = () => page.evaluate(() => JSON.parse(render_game_to_text()).history);
const backup = () => page.evaluate(() => localStorage.getItem('mtg-solo-recovery/v1/guest'));
const slots = () => page.evaluate(() => MTGAccount.devicePositions().map(slot => slot.revision));
const question = async (type, changed = false) => page.waitForFunction(({type, changed}) =>
  window._ui?.pending?.q?.type === type && !_ui.accountReplay && !_ui.renderError &&
    (!changed || window.previousTable !== _ui && previousTable.retired),
{type,changed}, {timeout:live ? 150000 : 95000});
const snap = async () => {
  const state = await page.evaluate(() => ({
    state: MTG.gameStateFingerprint(_game), random: _game.rnd.state, type: _ui.pending.q.type, mode: _ui.manaMode,
    order: _game.players.map(p => [p.library.map(c => c.name),p.hand.map(c => c.name)]),
    match: MTG.activeAccountMatch.matchId, decisions: MTG.activeAccountMatch.decisions,
    marks: _ui.soloUndo.history.marks, temporary: _ui.temporary, slot: _ui.deviceSlot?.index,
  }));
  return createHash('sha256').update(JSON.stringify(state)).digest('hex');
};
const replace = async (action, type, expected) => {
  await page.evaluate(() => { window.previousTable = _ui; });
  await action();
  await question(type, true);
  assert.equal(await page.evaluate(() => !previousTable._tableListeners?.length && !previousTable.soloUndo), true);
  if (expected) assert.equal(await snap(), expected, 'Restore table, decision, hands, library order, settings and move history');
};
const key = key => () => page.keyboard.press(key);
const tap = selector => () => page.locator(selector).first().tap();
const label = name => () => page.getByRole('button', {name,exact:true}).first().tap();
const undo = tap('.ct-decision-rail .ct-undo-button');
const redo = tap('.ct-decision-rail .history-redo');
const keep = async () => { await label('Keep ✓')(); await question('main'); };
const play = async name => {
  await tap('.plays-open:visible')();
  await page.locator('.plays-row').filter({hasText:name}).locator('.plays-action').first().tap();
  await page.waitForFunction(n => _game.bf().some(c => c.name===n),name);
  await question('main');
};
const start = async temporary => {
  await page.goto(match,{waitUntil:'domcontentloaded'});
  await tap(temporary ? '.qm-temporary' : '.qm-go:enabled')();
  await question('mulligan');
};
const layout = async () => {
  for (const [width,height] of [[320,640],[360,740],[390,844],[430,860],[844,390],[912,680],[1024,768],[1280,720],[1440,900]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const issues = await page.evaluate(() => {
      const row = document.querySelector('.history-inline') || document.querySelector('.ct-decision-rail .ct-undo');
      const buttons = Array.from(row.querySelectorAll('button'));
      return buttons.filter(b => {
        const r = b.getBoundingClientRect();
        return r.left < -1 || r.right > innerWidth + 1 || !r.width || b.scrollWidth > r.width + 1;
      }).map(b=>b.textContent);
    });
    assert.deepEqual(issues, [], 'History at '+width+'×'+height);
    if ([390,1280].includes(width)) await shot((await page.locator('.history-inline').count() ? 'opening-' : 'return-') + width);
  }
};
try {
  await page.goto(origin + '/guides/how-to-play/#try-history');
  if (!await page.locator('#try-history').evaluate(el => el.open)) await page.locator('#try-history summary').tap();
  assert.match(await page.locator('#try-history').innerText(), /Play Forest/);
  await start(false);
  const opening = await snap();
  await keep();
  const first = await snap();
  await play('Forest');
  const land = await snap();
  await play('Sol Ring');
  const ring = await snap();
  await play('Arcane Signet');
  const signet = await snap();
  assert.equal((await status()).canRedo, false);
  await tap('.commandbutton')();
  await tap('.commandfilters [data-scope="board"]')();
  await page.locator('.commandseat').selectOption({label:'You'});
  await page.locator('.commandstate').selectOption({label:'Tapped'});
  const matches = page.locator('.commandresult[data-card-id] .commandresultcopy b');
  assert.deepEqual((await matches.allTextContents()).sort(), ['Forest','Sol Ring']);
  await shot('first-turn-find');
  await tap('.commandclose')();
  assert.equal(await snap(),signet);
  await replace(undo, 'main', ring);
  assert.equal(await page.evaluate(() => _ui.me.hand.some(c => c.name === 'Arcane Signet') &&
    _game.bf().some(c => c.name === 'Sol Ring' && !c.tapped)), true);
  console.log('PASS The guide finds both tapped cards. Take back restores the Signet to hand and untaps the Ring.');
  assert.equal((await status()).next.label, 'Cast Arcane Signet');
  await replace(key('Control+z'), 'main', land);
  await replace(key('Control+Shift+z'), 'main', ring);
  await replace(redo, 'main', signet);
  assert.equal((await status()).next, null);
  console.log('PASS Multi-step take back and redo with exact hands, library order and battlefield.');
  await tap('.ct-undo-history')();
  await shot('moves');
  await replace(tap('.history-move:has-text("Play Forest")'), 'main', first);
  assert.equal((await status()).next.count, 3);
  await layout();
  await page.keyboard.press('Control+k');
  await page.locator('.commandsearch').fill('redo');
  await page.keyboard.press('Enter');
  await shot('restore-three');
  await replace(tap('.history-return'), 'main', signet);
  await tap('.ct-undo-history')();
  await replace(tap('.history-move:has-text("Keep opening hand")'), 'mulligan', opening);
  await layout();
  await replace(tap('.opening-table .history-redo'), 'main', signet);
  console.log('PASS History jumped across three moves and to the opening hand. Both jumps were reversible.');
  await tap('.ct-undo-history')();
  await replace(tap('.history-move:has-text("Play Forest")'), 'main', first);
  await page.keyboard.press('Control+k');
  await page.locator('.commandsearch').fill('Forest');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');
  assert.equal(await snap(), first);
  await page.keyboard.press('Escape');
  assert.equal((await status()).canRedo, true);
  await play('Mountain');
  assert.equal((await status()).next, null);
  const different = await snap();
  await page.keyboard.press('Control+y');
  assert.equal(await snap(), different);
  assert.equal(await page.evaluate(() => _game.bf().map(c => c.name).join(',')),'Mountain');
  const saved = JSON.parse(await backup()).save;
  assert.equal(saved.decisions.length, await page.evaluate(()=>MTG.activeAccountMatch.decisions.length));
  assert.ok(!JSON.stringify(saved).includes('"future":'));
  console.log('PASS Typing does not move the table. A different land clears redo and updates only the current line.');
  await page.setViewportSize({width:390,height:844});
  await page.goto(origin + '/');
  await tap('.player-positions')();
  await label('Save here')();
  await label('Save')();
  await page.locator('.pp-saved').first().waitFor();
  const original = await backup();
  const beforeSlots = await slots();
  await start(true);
  await keep();
  const test = await snap();
  await tap('.commandbutton')();
  await tap('.commandfilters [data-scope="hand"]')();
  await page.locator('.commandstate').selectOption({label:'Has a play'});
  assert.deepEqual((await matches.allTextContents()).sort(), ['Cinder Glade','Forest','Mountain']);
  await shot('first-turn-plays-390');
  await page.locator('.commandresult[data-card-id]').filter({hasText:'Forest'}).tap();
  assert.equal(await snap(),test);
  await page.locator('.cardinspectionactions .pbtn').filter({hasText:'Play land'}).tap();
  await page.waitForFunction(() => _game.bf().some(c => c.name === 'Forest'));
  await question('main');
  const testForest = await snap();
  await tap('.hudaction[title^="Stop at the next priority"]')();
  await tap('.plays-open:visible')();
  await page.locator('.plays-row').filter({hasText:'Sol Ring'}).locator('.plays-action').first().tap();
  await question('priority');
  const held = await snap();
  assert.equal(await page.evaluate(() => _game.stack.some(s => s.card?.name === 'Sol Ring')), true);
  await replace(undo,'main',testForest);
  await replace(redo,'priority',held);
  assert.equal(await page.evaluate(() => _game.stack.some(s => s.card?.name === 'Sol Ring')), true);
  await shot('held-390');
  await replace(undo,'main',testForest);
  console.log('PASS Redo stops at a held priority window with the spell still on the stack.');
  await replace(undo,'main',test);
  await replace(key('Control+y'),'main',testForest);
  await replace(undo,'main',test);
  await tap('.manamode')();
  await replace(key('Control+Shift+z'),'main');
  assert.equal(await page.evaluate(() => _ui.me.manualMana && _ui.manaMode === 'manual'), true);
  assert.equal(await page.evaluate(() => _game.bf().map(c => c.name).join(',')), 'Forest');
  await tap('.manamode')();
  await replace(undo,'main',test);
  await replace(undo,'mulligan');
  await label('Mulligan ↺')();
  await page.waitForFunction(() => _ui.pending?.q.type === 'mulligan' && !_ui.pending.q.free);
  assert.equal((await status()).canRedo, false);
  const redrawn = await snap();
  await replace(tap('.history-inline .ct-undo-button'),'mulligan');
  await replace(tap('.history-inline .history-redo'),'mulligan',redrawn);
  assert.equal(await page.evaluate(() => _ui.temporary && !MTG.activeAccountMatch.setup), true);
  await page.goto(origin + '/');
  await page.locator('.player-positions').waitFor();
  assert.equal(await backup(), original);
  assert.deepEqual(await slots(),beforeSlots);
  console.log('PASS Play without saving supports history and mulligans. The guest autosave and named slots are intact.');
  await tap('.player-positions')();
  await label('Resume')();
  await question('main');
  assert.equal(await page.evaluate(() => _ui.deviceSlot.index),0);
  assert.equal((await status()).canRedo,false);
  const copy = await snap();
  await replace(undo, 'main');
  await replace(redo, 'main',copy);
  assert.notEqual((await slots())[0], beforeSlots[0]);
  assert.equal(await backup(), original);
  assert.equal(await page.evaluate(()=>_ui.deviceSlot.index),0);
  assert.deepEqual(issues,[]);
  console.log('PASS The named position preserves its slot across both directions. No account writes or browser errors.');
} catch (error) {
  await shot('failure');
  console.log('Current decision',await page.evaluate(()=>[window._ui?.pending?.q.type,window._ui?.renderError?.message, window._ui?.undoState?.()]),issues);
  throw error;
} finally {
  await browser.close();
  server?.closeAllConnections();
  server?.close();
}
