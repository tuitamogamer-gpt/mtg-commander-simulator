// One lightweight public visit, the existing quick-match/guide paths, and the
// same instrument reached through setup. GAME_URL can point at dist/web.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import express from 'express';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../', import.meta.url));
const output = process.env.GAME_QA_OUTPUT || root+'output/deck-compass';
const server = process.env.GAME_URL ? null : express()
  .get('/api/account', (_, res) => res.json({user:null}))
  .get('/api/ws', (_, res) => res.json({ok:true,tables:[]}))
  .use(express.static(process.env.GAME_BUILD ? root+'dist/web' : root)).listen(0,'127.0.0.1');
if (server) await once(server,'listening');
const base = process.env.GAME_URL || 'http://127.0.0.1:' + server.address().port;
await mkdir(output,{recursive:true});
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}, hasTouch:true, reducedMotion:'reduce'});
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400 && r.url().includes('/assets/'))errors.push(r.url());});
  const shot = async name => {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.querySelectorAll('.dc-lens img[src],.dc-results img[src],.dc-dial'))
        .map(img=>img.decode().catch(()=>{})));
    });
    await page.screenshot({path:output+'/'+name+'.png',animations:'disabled'});
  };
  const state = () => page.evaluate(()=>JSON.parse(window.render_game_to_text()).compass);
  const fits = async (selector, width) => {
    const problems = await page.evaluate(selector=>{
      const root=document.querySelector(selector);
      const nodes=[...root.querySelectorAll('button,input,select,a')];
      const over=nodes.filter(node=>{
        const rect=node.getBoundingClientRect();
        return rect.height && (rect.left < -1 || rect.right > innerWidth+1);
      }).map(node=>node.className || node.outerHTML.slice(0,80));
      if(document.documentElement.scrollWidth > innerWidth+1)over.push('page');
      if(root.scrollWidth>root.clientWidth+1) over.push('root');
      return over;
    },selector);
    assert.deepEqual(problems,[],width+'px '+selector);
  };
  const home=page.locator('.harbor-compass');
  const dialog=page.locator('.deck-compass[open]');
  const open = async () => {await home.locator('.dc-expand').tap(); await dialog.waitFor();};
  const color = (scope,c) => scope.locator('[data-compass-color="'+c+'"]');
  await page.goto(base+'/?catalog=visitor');
  await home.waitFor();
  const count=await page.evaluate(()=>MTG.DAILY_DECKS.length);
  assert.equal((await state()).matches,count);
  await shot('home');
  await color(home,'U').click();
  await color(home,'R').click();
  assert.equal((await state()).mana,'UR');
  assert.equal((await state()).colors,'UR');
  await page.keyboard.press('ArrowRight');
  assert.equal((await state()).position,2);
  await home.locator('.dc-prev').click();
  assert.equal((await state()).position,1);
  await home.locator('.dc-open-lens').click();
  assert.equal((await state()).open,true);
  await dialog.getByLabel('Only these colors').check();
  await dialog.getByLabel('Order decks by').selectOption('spells');
  const ranked = await dialog.locator('.dc-results button:visible small').allTextContents();
  const numbers = ranked.map(item => parseInt(item,10));
  assert.ok(numbers.length >= 2 && numbers.every((n,i)=>!i || n<=numbers[i-1]));
  await shot('spells');
  await dialog.locator('.dc-reset').click();
  const charts=dialog.locator('.dc-curve-toggle');
  const checkNumbers=async()=>{
    const selected=(await state()).deck;
    const row=await page.evaluate(name=>MTG.DECK_COMPASS[name],selected);
    assert.equal(await dialog.locator('.dc-curve-name').innerText(),selected);
    assert.deepEqual((await dialog.locator('.dc-bars li b').allTextContents()).map(Number),row.curve);
    assert.deepEqual((await dialog.locator('.dc-chances dd').allTextContents()).map(parseFloat),row.opening.odds);
  };
  await charts.click();
  await checkNumbers();
  assert.equal(await dialog.locator('.dc-results').isVisible(),false);
  await dialog.locator('.dc-after').click();
  assert.equal((await state()).position,2);
  await checkNumbers();
  await shot('mana');
  for (const width of [320,390,744,820,960,1366]) {
    await page.setViewportSize({width,height:width===320?568:844});
    await fits('dialog.deck-compass',width);
    if (width<=390) {
      await dialog.locator('.dc-analysis').scrollIntoViewIfNeeded();
      await shot('mana-'+width);
    }
  }
  await page.setViewportSize({width:1440,height:900});
  await dialog.locator('.dc-before').click();
  await charts.click();
  assert.ok(await dialog.locator('.dc-results').isVisible());
  await dialog.locator('.dc-search input').fill('Turtle Power');
  await checkNumbers();
  assert.equal(await dialog.locator('.dc-library').innerText(),'39 lands in 98 cards');
  await dialog.locator('.dc-reset').click();
  console.log('PASS mana curves, fresh seven odds, partners and paging across six layouts');
  await dialog.locator('.dc-after').click();
  assert.equal((await state()).position,6);
  await dialog.locator('.dc-before').click();
  assert.ok(await dialog.locator('.dc-results button').first().evaluate(b=>b===document.activeElement));
  await page.keyboard.press('ArrowRight');
  assert.equal((await state()).position,2);
  assert.ok(await dialog.locator('.dc-results button').nth(1).evaluate(b=>b===document.activeElement));
  await color(dialog,'C').click();
  assert.equal((await state()).colors,'C');
  await color(dialog,'R').click();
  assert.equal((await state()).mana,'R');
  await dialog.getByLabel('Favorites').check();
  assert.equal((await state()).matches,0);
  assert.ok(await dialog.locator('.dc-play').isDisabled());
  assert.ok(await dialog.locator('.dc-guide').isDisabled());
  await page.evaluate(()=>localStorage.setItem('mtgDeckFavorites','["Quick Draw","Private list"]'));
  await dialog.locator('.dc-reset').click();
  await dialog.getByLabel('Favorites').check();
  assert.equal((await state()).matches,1);
  assert.equal((await state()).deck,'Quick Draw');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await home.locator('.dc-open-lens').evaluate(b=>document.activeElement===b),true);
  await open();
  await dialog.locator('.dc-reset').tap();
  await color(dialog,'U').tap();
  await color(dialog,'R').tap();
  await dialog.getByLabel('Only these colors').check();
  await dialog.locator('.dc-close').tap();
  await dialog.waitFor({state:'hidden'});
  await page.waitForFunction(()=>JSON.parse(render_game_to_text()).compass.mana==='UR');
  assert.equal((await state()).exact,false);
  await home.locator('.dc-deal').click();
  assert.equal(await page.locator('.quickmatch .qm-slot .qm-name b').first().textContent(),'Quick Draw');
  await page.keyboard.press('Escape');
  assert.ok(await page.evaluate(()=>!MTG.DECKS && !MTG.DEFS && !window._game));
  console.log('PASS public color combinations, keyboard, exact order, favorites, empty results and quick match');
  for(const [width,height] of [[320,568],[360,740],[390,844],[744,1024],[810,390],[960,700],[1024,768],[1366,768],[1920,1080]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
    await fits('.mainmenu-hero',width);
    await shot('home-'+width);
    await open();
    await fits('dialog.deck-compass',width);
    await shot('finder-'+width);
    await dialog.locator('.dc-reset').tap();
    await dialog.locator('.dc-search input').fill('not a real deck');
    assert.equal((await state()).matches,0);
    await dialog.locator('.dc-search input').fill('leonardo');
    assert.equal((await state()).deck,'Turtle Power');
    assert.match(await dialog.locator('.dc-leader').textContent(),/Michelangelo/);
    await dialog.locator('.dc-close').tap();
    await dialog.waitFor({state:'hidden'});
  }
  console.log('PASS touch, search and partner commanders at 320–1920px');
  await page.setViewportSize({width:390,height:844});
  await open();
  await dialog.locator('.dc-reset').tap();
  await dialog.locator('.dc-results button').nth(1).tap();
  await dialog.locator('.dc-body').evaluate(b=>b.scrollTop=b.scrollHeight);
  const chosen=dialog.locator('.dc-chosen');
  await chosen.waitFor({state:'visible'});
  assert.equal(await chosen.locator('b').textContent(),'Quick Draw');
  await shot('selection-390');
  await chosen.tap();
  assert.equal(await dialog.locator('.dc-body').evaluate(b=>b.scrollTop),0);
  await dialog.locator('.dc-search input').fill('stella');
  await dialog.locator('.dc-guide').tap();
  await page.locator('.mainmenu-onboarding-start').click();
  await page.locator('.deckspotlight').waitFor({timeout:120000});
  assert.equal(await page.locator('.deckspotlight').getAttribute('data-deck'),'Quick Draw');
  await page.keyboard.press('Escape');
  await page.locator('.deckdiscovery > summary').tap();
  await page.locator('.dc-gallery').waitFor();
  await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
  await shot('gallery-390');
  await fits('.deckexplorerhead',390);
  await page.locator('.dc-gallery').tap();
  await dialog.locator('.dc-search input').fill('elven');
  await dialog.locator('.dc-play').tap();
  await page.locator('#setup[data-setup-stage="pod"]').waitFor();
  assert.equal(await page.evaluate(()=>MTG.renderGameState().selectedDeck),'Elven Council');
  await page.locator('.podback').click();
  for (const width of [320,390,520,750,1024,1440]) {
    await page.setViewportSize({width,height:875});
    await fits('.deckexplorerhead',width);
  }
  await page.locator('.setuphome').click();
  await home.waitFor();
  assert.equal(await home.count(),1);
  await open();
  assert.equal((await state()).open,true);
  await dialog.locator('.dc-play').click();
  await page.locator('.quickmatch[open]').waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS new player guide, setup, pod selection and return home');
} finally {
  await browser.close();
  server?.close();
}
