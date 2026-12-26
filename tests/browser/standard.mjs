// Run with Playwright installed, or point PLAYWRIGHT_MODULE at its index.mjs.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import express from 'express';
import {createAccountHandler, MemoryAccountStore} from '../../api/account.js';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = 'output/standard-qa';
mkdirSync(out,{recursive:true});
const server = express().use('/api/account',createAccountHandler({store:new MemoryAccountStore(),limiter:null}))
  .get('/api/ws',(_req,res)=>res.json({ok:true,tables:[]})).use(express.static('.')).listen(0,'127.0.0.1');
await once(server,'listening');
const browser = await chromium.launch();
const page = await browser.newPage({viewport:{width:1440,height:910},reducedMotion:'reduce'});
const errors = [];
// Exercise the existing printing resolver offline. No third-party images
// are needed for the test. Other requests stay on the local server.
await page.route('https://api.scryfall.com/**',route=>route.fulfill({status:204}));
page.on('console', msg => { if (msg.type()==='error') errors.push(msg.text().slice(0,400)); });
page.on('pageerror', e=>errors.push(e.stack || e.message));
page.on('dialog', d=>d.accept());
page.setDefaultTimeout(15000);
const click = code => page.locator('[data-std="'+code+'"]').first().click();
const shot = async name => {
  await page.waitForTimeout(220);
  await page.screenshot({path:out+'/'+name+'.png',animations:'disabled'});
  const state = await page.evaluate(()=>window.render_game_to_text());
  writeFileSync(out+'/'+name+'.json',state);
  console.log(name, state.slice(0,180));
};
const first = async () => {
  await page.locator('.std-modal[open]').waitFor();
  await click(await page.locator('[data-std="play"]').count()?'play':'draw');
  await page.locator('.opening-table .bigcard').first().waitFor();
  assert.equal(await page.locator('.opening-table .bigcard').count(),7);
  assert.match(await page.locator('.opening-choice').textContent(), /mulligan to 6/);
  assert.deepEqual(await page.evaluate(()=>window._game.players.map(p=>[p.life,p.commanders.length])),[[20,0],[20,0]]);
};
const keep = async () => {
  await page.locator('.opening-table .primary').click();
  await page.waitForFunction(()=>window._ui?.react || window._ui?.pending && !['mulligan','bottomCards'].includes(window._ui.pending.q.type));
};
const concede = async () => {
  await page.locator('.menubutton').first().click();
  await page.getByText('Concede game',{exact:true}).click();
  await page.locator('.matchrecap').waitFor();
};
try {
  await page.goto('http://127.0.0.1:'+server.address().port);
  await shot('home');
  await page.locator('[data-menu-action="standard"]').click();
  await page.locator('#std-duel').waitFor({timeout:90000});
  assert.equal(await page.locator('.std-tile').count(),22);
  await shot('lobby');
  await click('images');
  const [csv] = await Promise.all([page.waitForEvent('download'),page.locator('.std-image-list').click()]);
  await csv.saveAs(out+'/standard-trk.csv');
  const lines = readFileSync(out+'/standard-trk.csv','utf8').trim().split('\r\n');
  assert.equal(lines.length,284);
  assert.match(lines[1],/^"TRK-001.jpg","70,000 Light-Years from Home",/);
  const local = await page.evaluate(()=>MTG.CARD_IMAGE_PATHS.Plains);
  await page.locator('#std-images').setInputFiles([
    {name:'Plains.webp',mimeType:'image/webp',buffer:readFileSync(local)},
    {name:'not-a-match.webp',mimeType:'image/webp',buffer:Buffer.from('invalid')},
  ]);
  await page.getByText(/1 imported · 1 skipped/).waitFor();
  assert.match(await page.evaluate(()=>MTG.cardImageURL('Plains')),/^blob:/);
  // A tiny synthetic test pixel exercises the numbered import without artwork.
  await page.locator('#std-images').setInputFiles([{
    name:'TRK-001.png',mimeType:'image/png',
    buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
  }]);
  await page.locator('.std-image-list').filter({hasText:'(282)'}).waitFor();
  await page.evaluate(async()=>{MTG.StandardImages.release(); await MTG.StandardImages.load('guest');});
  assert.match(await page.evaluate(()=>MTG.cardImageURL('Plains')),/^blob:/);
  assert.match(await page.evaluate(()=>MTG.cardImageURL('70,000 Light-Years from Home')),/^blob:/);
  assert.equal(await page.evaluate(()=>MTG.StandardImages.resolve('TRK-001.jpg')), '70,000 Light-Years from Home');
  await click('clear-images');
  await page.getByText(/0 custom images/).waitFor();
  assert.equal(await page.evaluate(()=>MTG.cardImageURL('Plains')),local);
  assert.match(await page.evaluate(()=>MTG.cardImageURL('70,000 Light-Years from Home')),/^data:image\/svg/);
  await click('close');
  await page.setViewportSize({width:390,height:844});
  await shot('mobile');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:1440,height:910});
  await click('start');
  await first();
  await page.waitForFunction(()=>[...document.querySelectorAll('.opening-table .bigcard img')]
    .filter(img=>img.src.includes('/assets/cards/') && img.naturalWidth>80).length >= 7);
  await shot('local-prints');
  await keep();
  await concede();
  await page.locator('.recapactions').getByText('Standard decks',{exact:true}).click();
  await click('import');
  await page.locator('#std-text').fill('Deck\n58 Island\n2 Lightning Bolt');
  await click('parse');
  assert.ok((await page.locator('dialog [role=alert]').innerText()).includes('Lightning Bolt'));
  const list = await page.evaluate(()=>MTG.StandardDecks.exportText(MTG.StandardDecks.presets[0]));
  await page.locator('#std-import-name').fill('Red test');
  await page.locator('#std-text').fill(list);
  await click('parse');
  await page.locator('#std-query').fill('70,000 Light-Years from Home');
  await click('card:70,000 Light-Years from Home');
  assert.equal(await page.locator('dialog[open] a').getAttribute('href'),
    'https://scryfall.com/card/trk/1/70000-light-years-from-home');
  await shot('trk-details');
  await click('close');
  await click('add:70,000 Light-Years from Home');
  await shot('editor');
  await page.locator('[data-std^="sub-main:"]').last().click();
  await click('save');
  assert.equal(await page.locator('.std-tile').count(),23);
  assert.equal(await page.evaluate(()=>Object.keys(MTG.DECKS).some(name=>name==='Red test')),false);
  await click('bestOf:3');
  await click('start');
  await first();
  assert.equal(await page.evaluate(()=>MTG.cardImageURL('Hired Claw') ===
    MTG.cardImageAPIURLById(MTG.CARD_CATALOG['Hired Claw'].scryfallId)),true);
  await page.waitForFunction(()=>[...document.querySelectorAll('.opening-table .bigcard img')]
    .filter(img=>img.naturalWidth>80 && img.getAttribute('src')!==MTG.CARD_IMAGE_PLACEHOLDER).length>=7);
  assert.equal(await page.evaluate(()=>MTG.standardFailedImage(MTG.cardImageURL('Hired Claw')) ===
    MTG.standardTextFace('Hired Claw')),true);
  await shot('opening');
  await page.locator('.opening-table .danger').click();
  await page.getByText(/mulligan to 5/).waitFor();
  await page.locator('.opening-table .primary').click();
  await page.locator('.cardselectionmodal .bigcard').first().click();
  await page.locator('.selectionfooter .primary').click();
  await page.waitForFunction(()=>window._ui?.react || window._ui?.pending && !['mulligan','bottomCards'].includes(window._ui.pending.q.type));
  await shot('table');
  await concede();
  await shot('first-result');
  await page.getByText('Sideboard for game 2',{exact:true}).click();
  await click('move-main:0');
  assert.ok(await page.locator('[data-std="next"]').isDisabled());
  await click('move-side:0');
  await shot('sideboard');
  await click('next');
  await first();
  await keep();
  assert.equal(await page.evaluate(()=>window._game.startingPlayerIndex),0);
  assert.equal(await page.evaluate(()=>window._ui.me.deck.cards.some(row=>row.name==='Abrade')),true);
  assert.equal(await page.locator('.oppcmd').count(),0);
  await page.setViewportSize({width:390,height:844});
  await shot('mobile-table');
  await page.setViewportSize({width:1440,height:910});
  await concede();
  await shot('match-result');
  await page.locator('.recapactions').getByText('Matchups',{exact:true}).click();
  await shot('matchups');
  assert.match(await page.locator('.std-scroll').innerText(),/0–2–0/);
  await click('back');
  await click('bestOf:1');
  await click('seat:1');
  await click('pick:0');
  await click('start');
  await first();
  await keep();
  await concede();
  await page.locator('.recapactions').getByText('Matchups',{exact:true}).click();
  assert.match(await page.locator('.std-summary').textContent(),/3 matches/);
  await click('back');
  await click('home');
  await page.locator('[data-menu-action="solo"]').first().waitFor();
  await page.evaluate(()=>{ MTG.startQuickMatch('1.1.11081.14.25.15.126'); });
  await page.locator('.opening-table .bigcard').first().waitFor();
  assert.ok(await page.evaluate(()=>window._game.players.every(p=>p.life===40 && p.commanders.length)));
  assert.match(await page.locator('.opening-choice').textContent(),/free/);
  await shot('commander');
  assert.deepEqual(errors,[]);
  console.log('Standard browser smoke passed');
} catch (error) {
  console.error(errors);
  await shot('failure').catch(()=>{});
  throw error;
} finally {
  await browser.close();
  server.close();
}
