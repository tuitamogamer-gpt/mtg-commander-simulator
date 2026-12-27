// Exercise the actual menu, deals, guest recovery, elimination, journal and
// equipping path. Use the same engine loss entry point as a concession.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import express from 'express';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const app = express();
app.use(express.static(fileURLToPath(new URL(process.env.GAME_BUILD ? '../../dist/web/' : '../../', import.meta.url))));
const server = process.env.GAME_URL ? null : app.listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const base = process.env.GAME_URL || `http://127.0.0.1:${server.address().port}/`;
const output = process.env.GAME_QA_OUTPUT || 'output/playwright/solo-adventure';
await mkdir(output, {recursive:true});
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH});
const errors = [];
async function run(width, height) {
  const context = await browser.newContext({ viewport:{width,height}, reducedMotion:'reduce', hasTouch:width<600 });
  await context.route('**/api/account**', route => route.fulfill({json:{ok:true, user:null, profile:null, save:null}}));
  await context.route('**/api/ws?tables=1', route => route.fulfill({json:{tables:[]}}));
  const page = await context.newPage();
  page.setDefaultTimeout(35000);
  page.on('pageerror', err => { console.log(err); errors.push(err.message); });
  page.on('response', res => { if (res.status() >= 400 && res.url().includes('/assets/')) errors.push(res.url()); });
  const state = () => page.evaluate(() => JSON.parse(window.render_game_to_text()));
  const shot = async name => {
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => Promise.all([...document.querySelectorAll('.solo-adventure img')].map(img => img.decode())));
    await page.screenshot({path:`${output}/${width}-${name}.png`, animations:'disabled'});
    const overflow = await page.evaluate(() => [...document.querySelectorAll('dialog.solo-adventure, .sa-content, .sa-brief, .sa-grid, .solo-formats')]
      .filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.className));
    assert.deepEqual(overflow, [], name + ' overflows the viewport');
  };
  const open = async () => {
    await page.goto(base + '?catalog=startup', {waitUntil:'domcontentloaded'});
    await page.locator('[data-menu-action=adventure]').click();
    await page.locator('.solo-adventure[open]').waitFor();
  };
  const journal = page.locator('.solo-adventure');
  const click = selector => journal.locator(selector).click();
  const tab = key => click('[data-tab=' + key + ']');
  const mulligan = async () => {
    await page.waitForFunction(() => window._ui?.pending?.q.type === 'mulligan' && !document.querySelector('.solo-adventure'));
    await page.locator('.opening-table .mtitle').first().waitFor();
  };
  const win = async () => {
    await page.evaluate(async () => {
      for (const bot of _game.players.filter(p => p.isAI)) await _game.playerLoses(bot, 'conceded');
      _ui.render();
    });
    await page.locator('.sa-recap').waitFor();
  };
  try {
    await open();
    assert.equal((await state()).encounter.id, 'first-light');
    await shot('campaign');
    await click('[data-book=ember]');
    await shot('ember');
    if (width > 800) {
      await page.setViewportSize({width:1280, height:720});
      await shot('compact');
      const compact = await journal.evaluate(el => {
        const bounds = selector => el.querySelector(selector).getBoundingClientRect();
        return bounds('.sa-seats').bottom <= bounds('.sa-start').top &&
          bounds('.sa-start').bottom <= bounds('footer').top;
      });
      assert.ok(compact, 'compact layout shows the opponents and start button together');
      await page.setViewportSize({width,height});
    }
    await click('[data-book=campaign]');
    if (width !== 320) {
      for (const chapter of [2,3]) {
        await click('[data-chapter="' + chapter + '"]');
        assert.equal(await journal.locator('[data-launch]').isDisabled(), true);
        await shot('chapter-' + chapter);
      }
    }
    await tab('challenges');
    await click('[data-step=shipwright]');
    assert.equal((await state()).encounter.setup.ai, 2);
    await shot('trials');
    await tab('quests');
    assert.equal((await state()).daily.length, 3);
    assert.equal((await state()).weekly.length, 2);
    await shot('quests');
    await tab('collection');
    assert.equal(await journal.locator('[data-equip]').count(), 1);
    await click('[data-equip=wayfinder]');
    assert.equal((await state()).equipped, 'wayfinder');
    await shot('collection');
    await click('[data-wardrobe]');
    await page.locator('.solo-rewards[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.solo-rewards[open]').waitFor({state:'detached'});
    await page.keyboard.press('Escape');
    await journal.waitFor({state:'detached'});
    await shot('home');
    await page.locator('[data-menu-action=adventure]').click();
    await click('[data-launch=first-light]');
    await mulligan();
    assert.equal((await state()).encounter.title,'First Light');
    assert.equal(await page.evaluate(() => _game.players.find(p => p.isAI).name),'Karina Cruz');
    await shot('opening');
    assert.equal(await page.locator('.solo-table-insignia').count(),1);
    if (width === 320) return;
    if (width > 800) {
      await page.getByRole('button',{name:'Keep ✓',exact:true}).click();
      await page.waitForFunction(() => MTG.activeAccountMatch.decisions.length > 0 && !!(_ui.pending || _ui.react));
      await page.evaluate(() => MTG.flushAccountSave());
      const before = await page.evaluate(() => MTGAccount.getLocalRecovery()?.save.matchId);
      assert.ok(before);
      await open();
      assert.equal((await state()).equipped,'wayfinder');
      await click('[data-launch=first-light]');
      await click('[data-cancel]');
      await click('[data-resume]');
      await page.waitForFunction(() => window._ui?.soloEncounter?.id === 'first-light' && !_ui.accountReplay && !document.querySelector('.solo-adventure'));
      assert.equal(await page.evaluate(() => MTG.activeAccountMatch.matchId),before);
      assert.equal(await page.evaluate(() => _game.players.find(p => p.isAI).name),'Karina Cruz');
      await page.evaluate(() => { _ui.quickMenuOpen = true; _ui.arenaSettingsTab = 'table'; _ui.render(); });
      await page.getByText('Solo journal',{exact:true}).click();
      assert.equal(await journal.locator('[data-launch]').count(),0);
      assert.match(await journal.locator('.sa-stats').textContent(), /Bonus in progress/);
      await shot('journal');
      await click('.sa-head [data-close]');
      await page.evaluate(() => { _ui.quickMenuOpen = false; _ui.render(); });
    }
    await win();
    await shot('victory');
    assert.equal(await page.evaluate(() => MTG.soloJourney().campaign[0].cleared),true);
    await page.locator('.sa-recap .sa-new').click();
    assert.equal((await state()).tab, 'collection');
    await click('.sa-head [data-close]');
    await page.locator('.sa-recap > button').click();
    const view = await state();
    assert.equal(view.encounter.id,'cloudbreak');
    assert.ok(view.renown >= 40);
    await tab('collection');
    await click('[data-equip=emberwing]');
    await tab('campaign');
    await click('[data-launch=cloudbreak]');
    await mulligan();
    assert.equal(await page.evaluate(() => _ui.soloInsignia.id),'emberwing');
    await page.evaluate(async () => { await _game.playerLoses(_ui.me, 'conceded'); _ui.render(); });
    await page.locator('.sa-recap > button').click();
    assert.equal((await state()).encounter.id,'cloudbreak');
    assert.equal((await state()).encounter.attempts,1);
    await tab('challenges');
    await click('[data-step=shipwright]');
    await click('[data-launch=shipwright]');
    await mulligan();
    await win();
    assert.match(await page.locator('.sa-recap').textContent(),/Goal missed/);
    await page.locator('.sa-recap > button').click();
    assert.equal((await state()).challengesCleared,0);
    await tab('quests');
    await click('[data-launch=daily]');
    await mulligan();
    assert.equal(await page.evaluate(() => MTG.dailyChallengeDate(MTG.activeAccountMatch.setup)),view.day);
    await win();
    await open();
    assert.equal((await state()).campaignCleared,1);
    assert.equal((await state()).equipped,'emberwing');
    assert.equal(await page.evaluate(() => MTG.soloJourney().played),4);
    assert.equal(await page.evaluate(() => MTG.soloRewardUnlocked('aurora')),true);
    await shot('return');

    await click('[data-book=ember]');
    assert.equal((await state()).encounter.id,'ember-frost');
    await journal.locator('[data-level]').selectOption('veteran');
    await click('[data-panel=plan]');
    await shot('plan');
    await click('[data-panel=mission]');
    const clearEmber = async id => {
      const before = await state();
      assert.equal(before.encounter.id, 'ember-' + id);
      assert.equal(before.level, 'veteran');
      await click('[data-launch=ember-' + id + ']');
      await mulligan();
      assert.equal((await state()).encounter.level,'veteran');
      assert.equal(await page.evaluate(() => MTG.activeAccountMatch.setup.difficulty),'hard');
      await win();
      await page.locator('.sa-recap > button').click();
    };
    await clearEmber('frost');
    assert.equal((await state()).panel,'fork');
    await shot('fork');
    await click('[data-route=ember-blockade]');
    await clearEmber('blockade');
    assert.match(await journal.locator('.sa-story').textContent(), /captured flagship/);
    await shot('boss');
    await clearEmber('admiral');
    await clearEmber('canopy');
    await click('[data-route=ember-springs]');
    await clearEmber('springs');
    await clearEmber('heart');
    await clearEmber('ascent');
    await click('[data-route=ember-keepers]');
    await clearEmber('keepers');
    await clearEmber('regent');
    assert.equal((await state()).panel,'chronicle');
    assert.equal((await state()).emberCleared,9);
    assert.deepEqual((await state()).endings,['The Keepers of the Tide']);
    await shot('ending');
    await click('.sa-chronicle-actions [data-route=ember-seawall]');
    await clearEmber('seawall');
    await clearEmber('regent');
    assert.deepEqual((await state()).endings,['The Keepers of the Tide','The Harbor of Bells']);
    await journal.locator('[data-ending]').selectOption('0');
    assert.equal(await journal.locator('.sa-chronicle h3').textContent(),'The Keepers of the Tide');
    await open();
    const resumed = await state();
    assert.equal(resumed.book,'ember');
    assert.equal(resumed.level,'veteran');
    assert.equal(resumed.emberCleared,10);
    assert.equal(resumed.campaignCleared,1);
    assert.equal(resumed.endings.length,2);
    await shot('replay');
    if (width > 800) {
      await click('[data-book=campaign]');
      await journal.locator('[data-level]').selectOption('story');
      for (let number = 2; number <= 12; number++) {
        assert.equal((await state()).encounter.number, number);
        await click('[data-launch]');
        await mulligan();
        assert.equal((await state()).encounter.level, 'story');
        assert.equal(await page.evaluate(() => MTG.activeAccountMatch.setup.difficulty), 'easy');
        await win();
        await page.locator('.sa-recap > button').click();
      }
      assert.equal((await state()).panel,'chronicle');
      assert.equal((await state()).campaignCleared,12);
      assert.equal((await state()).endings.length,2);
      await shot('epilogue');
    }
  } catch (error) {
    console.error(width, page.url(), errors);
    await page.screenshot({path:`${output}/failure.png`});
    throw error;
  } finally { await context.close(); }
}
try {
  for (const [width,height] of [[1366,820],[390,844],[320,630]]) {
    await run(width,height);
    console.log('PASS Solo adventure',width,height);
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); server?.close(); }
