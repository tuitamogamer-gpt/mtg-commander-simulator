// Run with Playwright installed, or point PLAYWRIGHT_MODULE at its index.mjs.
// The engine handles concessions so both scorekeeping paths run normally.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdirSync, writeFileSync} from 'node:fs';
import express from 'express';
import {createAccountHandler, MemoryAccountStore} from '../../api/account.js';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = 'output/standard-gauntlet';
mkdirSync(out,{recursive:true});
const server = express().use('/api/account',createAccountHandler({store:new MemoryAccountStore(),limiter:null}))
  .get('/api/ws',(_req,res)=>res.json({ok:true,tables:[]})).use(express.static(process.env.GAME_BUILD?'dist/web':'.')).listen(0,'127.0.0.1');
await once(server,'listening');
const browser = await chromium.launch();
const page = await browser.newPage({viewport:{width:1366,height:900},reducedMotion:'reduce'});
const errors = [];
await page.route('https://api.scryfall.com/**',route=>route.fulfill({status:204}));
page.on('console',msg=>{if (msg.type()==='error') errors.push(msg.text());});
page.on('pageerror',error=>errors.push(error.stack || error.message));
page.on('dialog',d=>d.accept());
page.setDefaultTimeout(15000);
const go = (code,attr='std') => page.locator('[data-'+attr+'="'+code+'"]').first().click();
const hand = code => go(code,'hand');
const recap = label => page.locator('.recapactions').getByText(label,{exact:true}).click();
const state = () => page.evaluate(()=>JSON.parse(window.render_game_to_text()));
const shot = async name => {
  await page.waitForTimeout(220);
  await page.screenshot({path:out+'/'+name+'.png',animations:'disabled'});
  writeFileSync(out+'/'+name+'.json',JSON.stringify(await state(),null,2));
  console.log(name);
};
const ready = () => page.locator('.std-run-hero').waitFor({timeout:90000});
const opening = async () => {
  await page.locator('.std-modal[open]').waitFor();
  await go(await page.locator('[data-std="play"]').count()?'play':'draw');
  await page.locator('.opening-table .bigcard').first().waitFor();
  assert.equal(await page.locator('.opening-table .bigcard').count(),7);
  assert.match(await page.locator('.std-opening').innerText(),/Gauntlet/);
  return page.evaluate(()=>_ui.me.hand.map(c=>c.name));
};
const finish = async won => {
  await page.evaluate(async win => {
    await _game.playerLoses(win ? _game.players.find(p=>p.isAI) : _ui.me,'conceded');
    _ui.render();
  },won);
  await page.locator('.matchrecap').waitFor();
  assert.doesNotMatch(await page.locator('.recaptitle').innerText(),/another tab|could not save/i);
};
const fit = async width => {
  await page.setViewportSize({width,height:width<500?844:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow at '+width);
};
try {
  await page.goto('http://127.0.0.1:'+server.address().port+'/?format=standard');
  await page.locator('#std-duel').waitFor({timeout:90000});
  await shot('lobby');
  await go('inspect:0');
  await go('practice:list');
  await hand('draw-first');
  await hand('mulligan');
  assert.ok(await page.locator('[data-hand="keep"]').isDisabled());
  await hand('bottom:0');
  await hand('keep');
  assert.equal(await page.locator('.std-hands-cards button').count(),6);
  assert.doesNotMatch(await page.locator('.std-hands-cards').innerText(),/Bottom/);
  await hand('draw');
  assert.equal((await state()).practice.nextTurn,2);
  await shot('practice');
  await page.keyboard.press('Escape');
  await page.locator('.std-hands').waitFor({state:'hidden'});
  await go('close');
  await go('edit:0');
  await page.fill('#std-name','<My deck>');
  await go('practice:editor');
  assert.equal((await state()).practice.deck,'<My deck>');
  await hand('close');
  await go('save');
  await page.locator('.std-run-link').click();
  await ready();
  await go('shuffle-rivals');
  assert.equal((await state()).gauntlet.deck,'<My deck>');
  await go('bestOf:3');
  await go('difficulty:hard');
  await shot('preview');
  const preview = (await state()).gauntlet;
  assert.equal(new Set(preview.opponents).size,5);
  await go('scout:0');
  assert.equal(await page.locator('.std-decklist h2').textContent(),preview.opponents[0]);
  assert.equal(await page.locator('[data-std^="use-list:"]').count(),0);
  await go('close');
  for (const width of [320,390,768,1024,1366]) {
    await fit(width);
    if (width < 400) await shot('preview-'+width);
  }
  await go('practice:run');
  assert.equal((await state()).practice.deck,preview.deck);
  await hand('close');
  await go('run-play');
  await go('close');
  assert.equal((await state()).gauntlet.phase,'active');
  await go('run-play');
  const original = await opening();
  await shot('game');
  await page.reload();
  await ready();
  assert.deepEqual((await state()).gauntlet,{...preview,phase:'active'});
  await go('run-play');
  assert.deepEqual(await opening(),original);
  await page.locator('.opening-table .primary').click();
  await page.waitForFunction(()=>_ui.react || (_ui.pending && !['mulligan','bottomCards'].includes(_ui.pending.q.type)));
  await page.locator('.menubutton').first().click();
  await page.getByText('Concede game',{exact:true}).click();
  await recap('Back to Gauntlet');
  await shot('paused');
  await go('back');
  await go('delete:0');
  await page.reload();
  await page.locator('.std-run-link').waitFor({timeout:90000});
  assert.match(await page.locator('.std-run-link').innerText(),/Continue Gauntlet/);
  await go('gauntlet');
  assert.equal((await state()).gauntlet.deck,'<My deck>');
  assert.deepEqual((await state()).gauntlet.checkpoint.scores,[0,1]);
  await go('run-play');
  await go('move-main:0');
  assert.ok(await page.locator('[data-std="next"]').isDisabled());
  const manual = await page.locator('.std-main').innerText();
  await go('suggest');
  await shot('suggest');
  await fit(320);
  assert.ok(await page.locator('dialog[open]').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await shot('suggest-320');
  await fit(1366);
  await go('apply-swaps');
  assert.ok(await page.locator('[data-std="next"]').isEnabled());
  await go('reset');
  assert.equal(await page.locator('.std-main').innerText(),manual);
  await go('move-side:0');
  await go('practice:editor');
  await hand('close');
  await go('next');
  await opening();
  await finish(false);
  await recap('Back to Gauntlet');
  assert.equal((await state()).gauntlet.losses,1);
  assert.equal((await state()).gauntlet.opponents[0],preview.opponents[0]);
  await go('run-play');
  await opening();
  await finish(false);
  await recap('Sideboard for game 2');
  await go('next');
  await opening();
  await finish(false);
  await recap('Run results');
  assert.equal((await state()).gauntlet.phase,'lost');
  await shot('lost');
  await go('new-run');
  const rivals = (await state()).gauntlet.opponents;
  await page.selectOption('#std-run-deck','standard-white-angels');
  const next = (await state()).gauntlet.opponents;
  rivals.forEach((d,i) => { if (d !== 'Angels of Dawn') assert.equal(d,next[i]); });
  await go('bestOf:1');
  for (let round=1;round<=5;round++) {
    await go('run-play');
    await opening();
    assert.equal(await page.evaluate(()=>_ui.standardMatch.round),round);
    if (round === 2) {
      // Simulate a full device. Repeated failed retries must keep the result
      // on screen, and a successful retry must count it only once.
      await page.evaluate(async () => {
        const save = MTG.writePreference;
        let remaining = 2;
        MTG.writePreference = (key,value) => {
          if (key.includes('.gauntlet:') && remaining-- > 0) return false;
          MTG.writePreference = save;
          return save(key,value);
        };
        await _game.playerLoses(_game.players.find(p=>p.isAI),'conceded');
        _ui.render();
      });
      await recap('Retry save');
      await recap('Retry save');
    } else await finish(true);
    await recap(round===5?'Run results':'Back to Gauntlet');
    assert.equal((await state()).gauntlet.wins,round);
    if (round===2) {
      await fit(320);
      await shot('progress-320');
      await fit(1366);
    }
  }
  assert.equal((await state()).gauntlet.phase,'won');
  await page.locator('.std-run-archive summary').click();
  assert.equal(await page.locator('.std-run-archive tbody tr').count(),2);
  await shot('won');
  await go('scout:0');
  assert.match(await page.locator('.std-decklist').innerText(),/Your results against this rival/);
  await go('close');
  await go('stats');
  assert.match(await page.locator('.std-summary').innerText(),/7 matches/);
  await go('gauntlet');
  await go('new-run');
  await go('run-play');
  await go('close');
  await go('abandon');
  assert.equal((await state()).gauntlet.phase,'preview');
  assert.equal(await page.locator('.std-run-archive tbody tr').count(),2);
  await go('back');
  await go('home');
  assert.doesNotMatch(page.url(),/format=|gauntlet=/);
  assert.deepEqual(errors,[]);
  console.log('Gauntlet and practice browser smoke passed');
} catch (error) {
  console.error(errors);
  await shot('failure').catch(()=>{});
  throw error;
} finally {
  await browser.close();
  server.close();
}
