// A complete human UI game: all answers are clicks or keyboard actions.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createAccountHandler, MemoryAccountStore } from '../../api/account.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const app = express();
app.use('/api/account', createAccountHandler({ store: new MemoryAccountStore(), limiter: null }));
app.use(express.static(fileURLToPath(new URL('../../', import.meta.url))));
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = process.env.GAME_URL || `http://127.0.0.1:${server.address().port}`;
const out = process.env.PLAYER_GAMEPLAY_QA_OUTPUT || 'output/web-game/player-gameplay';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
const page = await browser.newPage({ viewport: {
  width: Number(process.env.ARENA_VIEWPORT_WIDTH || 1440),
  height: Number(process.env.ARENA_VIEWPORT_HEIGHT || 1000),
} });
page.setDefaultTimeout(8000);
const errors = [], requests = [], seen = new Set();
let iterations = 0, lands = 0, spells = 0, attacks = 0, stale = 0, previous = '';
let endingAudio = null;
page.on('pageerror', e => errors.push(e.message));
page.on('response', r => { if (r.status() >= 400) requests.push({ status: r.status(), url: r.url() }); });
await page.addInitScript(() => {
  localStorage.setItem('mtgOnboardingComplete', '1');
  localStorage.setItem('mtgReducedMotion', '1');
  localStorage.setItem('mtgPlayerPreferences', JSON.stringify({ speed: 'fast', handSort: 'type' }));
});
const firstVisible = selector => page.locator(selector).first();
async function clickIf(selector) {
  const item = firstVisible(selector);
  if (await item.count()) { await item.click(); return true; }
  return false;
}
try {
  await page.goto(base);
  await page.locator('[data-menu-action="solo"]').first().click();
  // The landing shell lazy-loads the complete local card catalog on first use.
  await page.waitForSelector('.deckentry:visible', { timeout: 60000 });
  await page.locator('.decksearch input').fill(process.env.PLAYER_HUMAN_DECK || 'Abzan Armor');
  await page.locator('.deckcard:visible').click();
  await page.locator('.deckspotlightcontinue').click();
  await page.locator('.podpresets').evaluate(details=>{details.open=true;});await page.locator('[data-pod-preset="learn"]').click();
  await page.locator('.botfields .deckselect').selectOption(process.env.PLAYER_AI_DECK || 'Turtle Power');
  await page.locator('.setupnext').click();
  // Pin only seed generation. Every gameplay decision still uses the real UI.
  await page.evaluate(() => { window.__qaRandom = Math.random; Math.random = () => 11081 / 1e9; });
  await page.locator('.reviewstart').click();
  await page.waitForFunction(() => !!window._ui?.pending);
  assert.equal(await page.evaluate(() => MTG.activeAccountMatch.setup.seed), '11081');
  await page.evaluate(() => { Math.random = window.__qaRandom; delete window.__qaRandom; _game.speedFactor = 0; });
  for (; iterations < 1100; iterations++) {
    const s = await page.evaluate(() => {
      const q = _ui.pending?.q;
      return {
        over: _game.gameOver, turn: _game.turnNo, type: q?.type,
        count: MTG.activeAccountMatch?.decisions.length || 0,
        land: q?.type === 'main' && q.lands?.length ? { id: q.lands[0].iid, name: q.lands[0].name } : null,
        cast: q?.type === 'main' && q.casts?.length ? { id: q.casts[0].card.iid, name: q.casts[0].card.name } : null,
        selected: _ui.pending?.sel?.length || 0,
      };
    });
    if (s.over) break;
    if (s.type) seen.add(s.type);
    const fingerprint = `${s.turn}|${s.type}|${s.count}|${s.selected}`;
    stale = fingerprint === previous ? stale + 1 : 0; previous = fingerprint;
    if (stale > 150) throw new Error(`UI stopped progressing: ${fingerprint}`);
    if (!s.type) {
      if (await clickIf('.actionstage .pbtn.primary:visible')) continue;
      if (await clickIf('.reveal .pbtn.primary:visible')) continue;
      if (await clickIf('.promptbar .pbtn.primary:visible')) continue;
      await page.waitForTimeout(80); continue;
    }
    if (s.type === 'main' && (s.land || s.cast)) {
      const card = s.land || s.cast;
      await page.locator('.commandbutton').click();
      await page.locator('.commandsearch').fill(card.name);
      await page.locator(`.commandresult[data-card-id="${card.id}"]`).click();
      const action = page.locator('.sheetacts .pbtn.primary').first();
      assert.ok(await action.count(), `legal card action for ${card.name}`);
      await action.click();
      if (s.land) lands++; else spells++;
      continue;
    }
    if (s.type === 'attackers') {
      // Declare through the compact battlefield controls, with an explicit
      // defender and confirmation. Restricted creatures can use another target.
      const defenders = page.locator('.ct-defender-choice');
      if (await defenders.count()) await defenders.first().click();
      await clickIf('[data-testid="combat-all-attack"]:not(:disabled):visible');
      const confirm = page.locator('[data-testid="confirm-combat-battlefield"]');
      for (let i = 0; i < await defenders.count() && await confirm.isDisabled(); i++) await defenders.nth(i).click();
      assert.equal(await confirm.isEnabled(), true, 'selected attackers have legal defenders');
      if (await page.evaluate(() => _ui.pending.sel.length > 0)) attacks++;
      await confirm.click();
      continue;
    }
    if (s.type === 'chooseTargets' || s.type === 'choosePlayer') {
      if (await clickIf('.promptbar .pbtn.primary:not(:disabled):visible')) continue;
      if (await clickIf('#game .targetable:not(.selected):visible')) continue;
    }
    if (['chooseCards', 'bottomCards'].includes(s.type)) {
      if (await clickIf('.modal .pbtn.primary:not(:disabled):visible')) continue;
      if (await clickIf('.modal .bigcard:not(.selected):visible')) continue;
    }
    if (await clickIf('.actionstage .pbtn.primary:visible')) continue;
    if (await clickIf('.reveal .pbtn.primary:visible')) continue;
    if (await clickIf('.modal .pbtn.primary:not(:disabled):visible')) continue;
    if (await clickIf('.modal .pbtn:not(:disabled):visible')) continue;
    if (await clickIf('.promptbar .pbtn.primary:not(:disabled):visible')) continue;
    await page.locator('body').click({ position: { x: 4, y: 4 } });
    await page.keyboard.press('Space');
    await page.waitForTimeout(40);
    if (iterations % 80 === 0) console.log(JSON.stringify({ iterations, turn: s.turn, type: s.type, lands, spells, attacks }));
  }
  assert.equal(await page.evaluate(() => _game.gameOver), true, 'the full game finishes');
  assert.ok(lands >= 3 && spells >= 2 && attacks >= 1, 'real land, spell and combat input paths were exercised');
  if (process.env.VERIFY_AUDIO_ENDING === '1') {
    const expected = await page.evaluate(() => _game.winner ? (_game.winner === _game.human() ? 'victory' : 'defeat') : null);
    if (expected) await page.waitForFunction(id => MTG.audio.history.some(cue => !cue.channel && cue.id === id), expected);
    endingAudio = await page.evaluate(() => MTG.audio.history.filter(cue => !cue.channel && ['victory', 'defeat'].includes(cue.id)).map(cue => cue.id));
    assert.deepEqual(endingAudio, expected ? [expected] : [], 'The actual completed match plays the local player’s result exactly once');
  }
  assert.deepEqual(errors, []);
  for (let review = 0; review < 6; review++) {
    const proceed = page.locator('.resolutionrecapproceed:visible');
    if (!await proceed.count()) break;
    await proceed.click();
    await page.waitForTimeout(80);
  }
  await page.screenshot({ path: `${out}/complete.png` });
  writeFileSync(`${out}/complete-state.json`, await page.evaluate(() => render_game_to_text()));
  console.log(JSON.stringify({ iterations, lands, spells, attacks, decisions: [...seen], state: await page.evaluate(() => ({ turn: _game.turnNo, winner: _game.winner?.name })) }));
  const finishedPod = await page.evaluate(() => _game.players.map(player => player.deckName).sort());
  // The final resolution recap is reviewed first; the result screen with its rematch follows.
  for (let i = 0; i < 20 && !await page.getByRole('button', { name: /Rematch same pod/i }).count(); i++) {
    const proceed = page.getByRole('button', { name: /^(Proceed|Continue)/ }).filter({ visible: true });
    if (await proceed.count()) await proceed.last().click(); else await page.waitForTimeout(250);
  }
  const recap = page.locator('.matchrecap');
  await recap.locator('.recap-replay').waitFor({timeout:15000});
  assert.ok(await recap.locator('.reel-moments button').count()>0);
  const outcome=await page.evaluate(()=>[_game.turnNo,_game.players.indexOf(_game.winner)]);
  const replay=page.getByRole('dialog',{name:'Board replay'});
  const state=()=>page.evaluate(()=>JSON.parse(render_game_to_text()).tableCompass);
  for (const [width,height] of [[1440,900],[390,844],[320,568]]) {
    await page.setViewportSize({width,height});
    await recap.locator('.recap-replay').scrollIntoViewIfNeeded();
    const problems=await recap.evaluate(el=>[el,...el.querySelectorAll('.reel-moments,.reel-moments button,.recapactions,.recap-reel')].filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.className));
    assert.deepEqual(problems,[],'no clipped recap at '+width);
    await page.screenshot({path:out+'/key-turns-'+width+'.png'});
  }
  await page.setViewportSize({width:1440,height:900});
  const moment=recap.locator('.reel-moments button').first();
  const turn=Number((await moment.locator('small').innerText()).match(/\d+/)[0]);
  await moment.click();
  await replay.waitFor();
  assert.equal((await state()).turn,turn);
  await replay.locator('input').press('End');
  assert.equal((await state()).turn,outcome[0]);
  assert.equal((await state()).winner,outcome[1]);
  await replay.getByRole('button',{name:'Back to results'}).click();
  await replay.waitFor({state:'detached'});
  assert.ok(await moment.evaluate(n=>n===document.activeElement));
  await recap.locator('.recap-replay').click();
  await replay.waitFor();
  assert.equal((await state()).turn,1);
  await page.keyboard.press('Escape');
  await replay.waitFor({state:'detached'});
  assert.deepEqual(await page.evaluate(()=>[_game.turnNo,_game.players.indexOf(_game.winner)]),outcome);
  console.log('PASS key turns, postgame replay and return to unchanged results.');
  await page.getByRole('button', { name: /Rematch same pod/i }).click();
  await page.waitForFunction(() => _ui.pending?.q.type === 'mulligan');
  assert.deepEqual(await page.evaluate(() => _game.players.map(player => player.deckName).sort()), finishedPod);
  await page.keyboard.press('Control+k');
  assert.equal(await page.locator('.commandpalette').count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => _ui.pending?.q.type), 'mulligan');
  assert.equal(await page.evaluate(() => _ui.handSort), 'type');
  await page.screenshot({ path: `${out}/rematch.png` });
  console.log('PASS rematch keeps the pod and preferences; one search dialog opens and Escape preserves mulligan.');
} finally {
  if (await page.evaluate(() => !!window._game)) {
    writeFileSync(`${out}/state.json`, await page.evaluate(() => render_game_to_text()));
    await page.screenshot({ path: `${out}/last-frame.png` });
  }
  writeFileSync(`${out}/result.json`, JSON.stringify({ iterations, lands, spells, attacks, decisions: [...seen], endingAudio, errors, requests }, null, 2));
  await browser.close();
  server.close();
}
