// The production client uses packed data. Run npm run build:web first.
// No external services or persistent account data are used in this test.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdirSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import express from 'express';
import {createAccountHandler, MemoryAccountStore} from '../../api/account.js';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.env.CATALOG_BUILD || 'dist/web';
const count = readdirSync(join(root, 'bundle')).filter(name => /^cards-.+\.json\.gz$/.test(name)).length;
assert.ok(count > 1, 'build the web client before this test');
const out = 'output/catalog-transfer';
mkdirSync(out, {recursive:true});
let offline = false;
const app = express().use('/api/account', createAccountHandler({store:new MemoryAccountStore(), limiter:null}))
  .get('/api/ws', (_req,res) => res.json({ok:true,tables:[]}))
  .use('/bundle', (req,res,next) => {
    if (offline && req.path.startsWith('/cards-')) return res.status(503).end();
    next();
  }).use(express.static(root));
const server = app.listen(0,'127.0.0.1');
await once(server,'listening');
const base = 'http://127.0.0.1:' + server.address().port + '/';
const browser = await chromium.launch({headless:true});
const errors = [];
async function open(query, width, storage = {}) {
  const page = await browser.newPage({viewport:{width,height:width < 600 ? 844 : 800},reducedMotion:'reduce'});
  page.setDefaultTimeout(90000);
  page.on('pageerror', error => errors.push(error.stack || error.message));
  await page.route(/^https:\/\//, route => route.abort());
  await page.addInitScript(stored => {
    localStorage.setItem('mtgOnboardingComplete', '1');
    for (const [key,value] of Object.entries(stored)) localStorage.setItem(key, value);
    window.startIdentity = performance.timeOrigin;
    window.downloads = [];
    window.initialSet = null;
    window.addEventListener('mtg:card-catalog-loading', () => {
      window.initialSet ||= {db: MTG.DB.cards, defs: MTG.DEFS, first: MTG.DEFS['Sol Ring'],
        count: Object.keys(MTG.DEFS).length, last: Object.keys(MTG.DEFS).at(-1)};
      downloads.push({phases:[], error:false, done:false, changed:false, pulse:0});
    });
    window.addEventListener('mtg:card-catalog-progress', e => {
      const row = downloads.at(-1);
      const {phase,completed,total} = e.detail;
      if (!completed && (initialSet.last !== Object.keys(MTG.DEFS).at(-1) || initialSet.count !== Object.keys(MTG.DEFS).length)) row.changed = true;
      if (row.phases.at(-1)?.phase !== phase) row.phases.push({phase, total, first:completed});
      row.phases.at(-1).last = completed;
    });
    window.addEventListener('mtg:card-catalog-error', e => downloads.at(-1).error = e.detail.retry);
    window.addEventListener('mtg:card-catalog-complete', () => downloads.at(-1).done = true);
    setInterval(() => { if (downloads.length && !downloads.at(-1).done) downloads.at(-1).pulse++; }, 100);
  }, storage);
  await page.goto(base + query);
  return page;
}
const shot = async (page,name) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),name);
  await page.screenshot({path:out+'/'+name+'.png',animations:'disabled'});
};
async function check(page, origin) {
  const result = await page.evaluate(() => ({
    count:Object.keys(MTG.DEFS).length, catalog:Object.keys(MTG.CARD_CATALOG).length,
    kept:initialSet.defs === MTG.DEFS && initialSet.first === MTG.DEFS['Sol Ring'] && initialSet.db === MTG.DB.cards,
    attempts:downloads, origin:performance.timeOrigin, meters:document.querySelectorAll('.catalog-meter').length,
    complete: MTG.oracleCatalogComplete(), decks:Object.keys(MTG.DECKS).length
  }));
  assert.equal(result.origin,origin,'stayed on the same page');
  assert.ok(result.count > 30000 && result.catalog > 30000 && result.decks >= 180);
  assert.ok(result.complete && result.kept);
  assert.equal(result.meters,0,'meter was removed');
  const last = result.attempts.at(-1);
  assert.ok(last.done && !last.changed && !last.error && last.pulse >= 2);
  assert.equal(result.attempts.filter(row => row.done).length,1);
  assert.deepEqual(last.phases.map(p => p.phase), ['download','rules','definitions','index']);
  for (const p of last.phases) {
    assert.equal(p.first,0);
    assert.equal(p.last,p.total);
  }
  assert.equal(last.phases[0].total,count);
  console.log('Complete',result.count,result.catalog,result.attempts.length,'attempts,',last.pulse,'timer ticks');
}
try {
  // Required on a direct link. Retry resumes the pending Standard route.
  offline = true;
  let page = await open('?format=standard',390);
  const origin = await page.evaluate(()=>performance.timeOrigin);
  const retry = page.getByRole('button',{name:'Try again',exact:true});
  await retry.waitFor();
  assert.ok(await retry.evaluate(e=>e===document.activeElement));
  assert.ok(await page.evaluate(()=>downloads[0].error && !MTG.oracleCatalogComplete()));
  await shot(page,'interrupted-390');
  offline = false;
  await retry.click();
  await page.locator('.catalog-meter[data-phase=rules]').waitFor();
  await shot(page,'progress-390');
  await page.locator('#std-duel').waitFor();
  await check(page,origin);
  await page.close();

  // Dismissal drops the pending route and permits an ordinary startup.
  offline = true;
  page = await open('?catalog=visitor',1366);
  const stamp = await page.evaluate(()=>performance.timeOrigin);
  await page.locator('[data-menu-action="standard"]:visible').first().click();
  await page.locator('.mainmenu-load-back').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.mainmenu-loadveil').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.menuAction),'standard');
  await page.locator('[data-menu-action="solo"]:visible').first().click();
  await page.locator('.deckentry').first().waitFor();
  assert.equal(await page.evaluate(()=>downloads.length),1);
  await page.locator('.deckworkshop > summary').click();
  await page.locator('[data-workshop=build]').first().click();
  await page.locator('.wk-load').getByRole('button',{name:'Try again',exact:true}).waitFor();
  await page.locator('.wk-load').getByText('Cancel').click();
  await page.locator('.wk-load').waitFor({state:'detached'});
  assert.equal(await page.locator('.wk-root').count(),0);
  await page.evaluate(()=>MTG.exitToMainMenu());
  await page.locator('[data-menu-action="import"]:visible').first().click();
  const input = page.locator('.mainmenu-deckimport-text');
  await input.waitFor();
  const list = await page.evaluate(()=>{
    const deck=MTG.DECKS['Quick Draw'];
    return ['Commander','1 '+deck.commander+' *CMDR*','','Deck',...deck.cards.filter(c=>c.name!==deck.commander).map(c=>c.n+' '+c.name)].join('\n');
  });
  await input.fill(list);
  await page.locator('.mainmenu-deckimport-name').fill('Harbor testing');
  await page.locator('.mainmenu-deckimport-check').click();
  await page.locator('.mainmenu-deckimport-result[data-state=error]').waitFor();
  assert.equal(await input.inputValue(),list);
  offline = false;
  await page.locator('.mainmenu-deckimport-check').click();
  await page.locator('.catalog-meter[data-phase=rules]').waitFor();
  assert.equal(await page.locator('.catalog-meter').count(),1);
  await shot(page,'library-1366');
  await page.locator('.mainmenu-deckimport[data-import-state=ready]').waitFor();
  assert.equal(await input.inputValue(),list);
  assert.equal(await page.locator('.mainmenu-deckimport-name').inputValue(),'Harbor testing');
  await check(page,stamp);
  const storage = await page.evaluate(text=>{
    const valid=MTG.importCommanderDeck(text,{name:'Offline list',register:false});
    const record=MTG.createImportedDeckRecord(valid,{id:'deck-harbor-saved'});
    return {[MTG.IMPORTED_LIBRARY_KEY]: JSON.stringify({schema:MTG.IMPORTED_LIBRARY_SCHEMA,records:[record]})};
  },list);
  await page.close();

  // A temporary outage with a saved guest list can never suggest deleting it.
  offline = true;
  page = await open('?catalog=visitor',1366,storage);
  const original = await page.evaluate(()=>performance.timeOrigin);
  await page.locator('[data-menu-action="import"]:visible').first().click();
  const diagnose = async error => {
    console.error(await page.evaluate(()=>[location.href, downloads, MTG.getImportedDeckLibrary?.().entries.map(e=>[e.name,e.ready,e.issues.slice(0,1)]),
      document.querySelector('.mainmenu-decklibrary-list')?.textContent, document.body.innerText.slice(-650)]),errors);
    throw error;
  };
  await page.locator('.mainmenu-decklibrary-retry').waitFor({timeout:15000}).catch(diagnose);
  assert.equal(await page.locator('.mainmenu-decklibrary-reset').count(),0);
  await page.waitForFunction(()=>downloads.at(-1)?.error,null,{timeout:15000}).catch(diagnose);
  offline = false;
  await page.locator('.mainmenu-decklibrary-retry').click();
  await page.locator('.mainmenu-deckimport[data-library-ready="1"]').waitFor({timeout:35000}).catch(diagnose);
  assert.equal(await page.evaluate(()=>localStorage.getItem(MTG.IMPORTED_LIBRARY_KEY)),Object.values(storage)[0]);
  assert.equal(await page.locator('.deckimport-transfer').textContent(),'');
  await check(page,original);
  await page.close();
  assert.deepEqual(errors,[]);
  console.log('PASS Standard, cancellation, workshop, import text and guest library recovery');
} finally {await browser.close();server.close();}
