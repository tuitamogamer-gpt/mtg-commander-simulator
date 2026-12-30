import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { soloApp, projectRoot } from './helpers/solo-app.mjs';
import { createHandler } from '../../api/community.js';
import { period } from '../../guides/community-model.js';

// An optional isolated test store can exercise the actual Redis/Lua transport.
// The default test uses only this process, even if production env vars exist.
const testStore=()=>{
  let best=null;
  const name='Test Hawk 123456AA';
  return {store:{
    async board(now) {
      const rows=best?[{name,turns:best,wins:1,rank:1}]:[];
      return {...period(now),daily:rows,weekly:rows};
    },
    async write(body) {
      if(body.action==='win')best=Math.min(best??Infinity,body.turns);
      if(body.action==='withdraw')best=null;
      return {ok:true,name,turns:best};
    },
  },end(){}};
};
const fixture=process.env.COMMUNITY_FIXTURE ?
  await (await import(pathToFileURL(resolve(process.env.COMMUNITY_FIXTURE)))).db() : testStore();
const engine=process.env.ENGINE || 'chromium';
const out=process.env.OUTPUT || 'output/cycle/social-'+engine;
await mkdir(out,{recursive:true});
const root=process.env.WEB_BUILD?join(projectRoot,'dist/web'):projectRoot;
const app=soloApp(root);
const {today}=period();
const writes=[], errors=[];
const api=createHandler({store:fixture.store});
app.use('/api/community',async(req,res)=>{
  if(req.method==='POST'){
    const chunks=[];for await(const data of req)chunks.push(data);
    req.body=JSON.parse(Buffer.concat(chunks).toString());
    writes.push({data:req.body,referer:req.headers.referer,cookie:req.headers.cookie,origin:req.headers.origin});
  }
  return api(req,res);
});
const server=app.listen(0,'127.0.0.1');await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
const pw=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser=await pw[engine].launch();
try {
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',acceptDownloads:true});
  const page=await context.newPage();
  page.setDefaultTimeout(27000);
  page.on('pageerror',e=>errors.push(e.message));
  await context.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.testClipboard=text;}}});
  });
  const shot=name=>page.screenshot({path:join(out,name+'.png')});
  const layout=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),page.url());
  const click=s=>page.locator(s).first().click();
  const go=async path=>{
    await page.goto(base+path,{waitUntil:'domcontentloaded'});
    await page.evaluate(()=>document.fonts.ready);
    await layout();
  };
  for (const path of ['/learn/','/learn/glossary/','/learn/best-commander-precons-for-beginners/','/learn/when-to-cast-removal/',
    '/learn/playtest-commander-deck-online/','/learn/commander-simulator-with-ai-opponents/','/roadmap/','/news/','/press/',
    '/challenges/can-you-beat-the-ai/','/challenges/what-would-you-play/'])await go(path);
  await click('[data-pick="Cinder Glade"]');
  assert.match(await page.locator('#answer').textContent(),/tapped/);
  await click('[data-pick="Forest"]');
  assert.match(await page.locator('#answer').textContent(),/Arcane Signet/);
  await shot('puzzle');
  await go('/privacy/');
  assert.equal(writes.length,0);
  assert.match(await page.locator('[data-usage-status]').textContent(),/off/);
  await click('[data-usage-allow]');
  await page.waitForFunction(()=>!!localStorage.getItem('mtgPod.counts.v1.visit_day'));
  await go('/guides/how-to-play/?utm_source=hidden');
  await go('/tools/mulligan-trainer/?deck=first-flight&deal=12&utm_source=hidden');
  await click('#friend');
  assert.equal(await page.evaluate(()=>window.testClipboard),'https://www.mtgpod.xyz/tools/mulligan-trainer/?deck=first-flight&deal=12');
  await go('/challenges/?room=secret');
  await click('#invite');
  assert.match(await page.evaluate(()=>window.testClipboard),/https:\/\/www\.mtgpod\.xyz\/\?daily=\d{4}-\d\d-\d\d$/);
  assert.doesNotMatch(await page.evaluate(()=>window.testClipboard),/secret/);
  await go('/privacy/');
  assert.ok(writes.some(w=>w.data.event==='guide_view'));
  assert.equal(writes.filter(w=>w.data.event==='visit_day').length,1);
  assert.ok(writes.every(w=>w.data.action==='count' && w.data.consent && w.origin===base && !w.referer && !w.cookie && !JSON.stringify(w).includes('hidden')));
  await click('[data-usage-stop]');
  const count=writes.length;
  await go('/challenges/');
  await click('#refresh');
  await page.locator('#boards h3').first().waitFor();
  assert.match(await page.locator('#boards').textContent(),/No wins posted/);
  assert.equal(writes.length,count);
  await shot('challenges');
  console.log('PASS • Privacy choice, no counts by default, clean invites, puzzle and public layouts.');
  await page.evaluate(today=>localStorage.setItem('mtgDailyPod.v1',JSON.stringify({[today]:{won:true,turns:41}})),today);
  await click('#play-daily');
  await page.waitForSelector('.pod-invite');
  await click('.pod-invite');
  await page.locator('.pod-result[open]').waitFor();
  await layout();
  await shot('card');
  await click('[data-copy]');
  const card=await page.evaluate(()=>window.testClipboard);
  assert.match(card,/Won in 41 turns/);
  assert.doesNotMatch(card,/hand=|room=|secret|deck=|opponent=/);
  const download=async(s,file)=>{
    const d=page.waitForEvent('download');
    await click(s);
    const got=await d;
    await got.saveAs(join(out,file||got.suggestedFilename()));
    return readFile(join(out,file||got.suggestedFilename()));
  };
  const png=await download('[data-image]','card.png');
  assert.equal(png.readUInt32BE(16),1200);
  assert.equal(png.readUInt32BE(20),630);
  assert.equal(writes.length,count);
  await click('[data-post]');
  await page.waitForFunction(()=>document.querySelector('.pod-result [role=status]').textContent.includes('alias'));
  assert.equal(writes.at(-1).data.action,'win');
  await go('/challenges/#scores');
  await page.locator('#boards tr.mine').first().waitFor();
  assert.equal(await page.locator('#boards tr.mine').count(),2);
  await layout();
  await shot('leaderboard');
  page.once('dialog',d=>d.accept());
  await click('#erase');
  await page.waitForFunction(()=>document.querySelector('#board-status').textContent.includes('removed'));
  assert.equal(await page.locator('#boards tr.mine').count(),0);
  assert.equal(writes.at(-1).data.action,'withdraw');
  assert.ok(writes.every(w=>!w.cookie && !w.referer));
  assert.equal(await page.evaluate(()=>localStorage.getItem('mtgPod.publicPod.v1')),null);
  console.log('PASS • Card PNG, daily and weekly scores, voluntary posting, current-week removal.');
  await go('/?match=1.0.1509.31.28.29.32');
  await click('.qm-temporary');
  await page.waitForFunction(()=>window._ui?.pending?.q?.type==='mulligan',null,{timeout:100000});
  await page.getByRole('button',{name:'Keep ✓',exact:true}).click();
  await page.waitForFunction(()=>window._ui.pending?.q?.type==='main');
  await page.evaluate(()=>MTG.openMatchTimeline(_ui));
  await click('.trends-studio');
  await page.locator('.reel-panel[open]').waitFor();
  await shot('studio');
  await click('[data-file]');
  const offline=await download('.reel-files a','player.html');
  assert.match(offline.toString(),/data:image\/jpeg/);
  assert.doesNotMatch(offline.toString(),/Draconic|Mountain|Cinder Glade|Atarka|https:\/\//);
  if(await page.locator('[data-export]').isVisible()){
    await click('[data-export]');
    await page.locator('.reel-files a').waitFor();
    const video=await download('.reel-files a');
    assert.ok(video.length>1200);
  } else if(engine==='chromium')throw Error('Missing video recorder');
  await click('.reel-panel .pp-close');
  assert.deepEqual(errors,[]);
  assert.equal(writes.filter(w=>w.data.action==='count').length,count);
  console.log('PASS • Actual table, public timeline, Replay Studio, standalone export and supported video recorder.');
}finally{
  await browser.close();server.close();fixture.end();
}
