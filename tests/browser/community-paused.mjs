// Exercise the deployable default: no community configuration or credentials.
// Offline tests use real HTML copied by the iOS packager.
import { once } from 'node:events';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { soloApp, projectRoot } from './helpers/solo-app.mjs';
import { period } from '../../guides/community-model.js';

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await pw[process.env.ENGINE || 'chromium'].launch();
const {today} = period();
const paths = [...(await readFile(join(projectRoot, 'sitemap.xml'),'utf8')).matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(m=>new URL(m[1]).pathname);
try {
  for (const target of process.argv.includes('--ios') ? ['ios-web'] : ['web']) {
    const root=join(projectRoot,'dist',target);
    const offline=target==='ios-web';
    const marker=offline?'name="mtg-build" content="ios-offline"':'name="mtg-community" content="paused"';
    for (const path of paths) {
      const html=await readFile(join(root,path,'index.html'),'utf8');
      assert.ok(html.includes(marker),'Rebuild the paused '+target+' release. Missing marker on '+path);
      assert.doesNotMatch(html,/KV_REST_API_TOKEN|UPSTASH_REDIS_REST_TOKEN|COMMUNITY_RATE_SECRET/);
    }
    const app=soloApp(root);
    const server=app.listen(0,'127.0.0.1');
    await once(server,'listening');
    const base='http://127.0.0.1:'+server.address().port;
    const page=await browser.newPage({viewport:{width:360,height:780}, reducedMotion:'reduce'});
    page.setDefaultTimeout(60000);
    const errors=[], requests=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.on('request',r=>{
      if(new URL(r.url()).pathname==='/api/community')requests.push(r.method());
    });
    await page.addInitScript(today=>{
      localStorage.setItem('mtgPod.counts.v1','yes');
      localStorage.setItem('mtgDailyPod.v1',JSON.stringify({[today]:{won:true,turns:37}}));
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied=text;}}});
    },today);
    const go=path=>page.goto(base+path,{waitUntil:'domcontentloaded'});
    const file=offline?'index.html':'';
    try {
      await go('/privacy/'+file);
      assert.match(await page.locator('[data-usage-status]').innerText(),/paused/);
      assert.equal(await page.locator('[data-usage-allow]').isDisabled(),true);
      await page.locator('[data-usage-stop]').click();
      assert.equal(await page.evaluate(()=>localStorage.getItem('mtgPod.counts.v1')),null);
      await go('/guides/how-to-play/'+file);
      await go('/tools/mulligan-trainer/'+file+'?deck=first-flight&deal=12');
      await page.locator('#friend').click();
      assert.equal(await page.evaluate(()=>window.copied),'https://www.mtgpod.xyz/tools/mulligan-trainer/?deck=first-flight&deal=12');
      await go('/challenges/'+file+'#scores');
      assert.match(await page.locator('#board-status').innerText(),/Public scores are paused/);
      assert.match(await page.locator('#local-result').innerText(),/37/);
      for (const control of ['#refresh','#publish','#erase'])assert.equal(await page.locator(control).isVisible(),false);
      await page.locator('#invite').click();
      assert.match(await page.evaluate(()=>window.copied),/Won in 37 turns/);
      if (offline) {
        const week=page.locator('[data-week] a');
        await page.waitForFunction(()=>document.querySelector('[data-week] a').getAttribute('href').endsWith('/'));
        const expected=new URL(await week.getAttribute('href'),base).pathname+'index.html';
        await week.click();
        await page.waitForURL(base+expected);
        assert.equal(await page.locator('h1').count(),1);
      } else {
        await page.locator('#play-daily').click();
        await page.locator('.pod-invite').click();
        await page.locator('.pod-result[open]').waitFor();
        assert.equal(await page.locator('.pod-result [data-post],.pod-result a[href*="#scores"]').count(),0);
        await page.locator('.pod-result [data-copy]').click();
        assert.match(await page.evaluate(()=>window.copied),/Won in 37 turns/);
      }
      assert.equal(await page.evaluate(()=>localStorage.getItem('mtgPod.publicPod.v1')),null);
      assert.deepEqual(requests,[]);
      assert.deepEqual(errors,[]);
      console.log('PASS',target,paths.length,'pages, paused controls, no community traffic, playable local result and clean share links.');
    }finally{
      await page.close();
      server.closeAllConnections();
      await new Promise(resolve=>server.close(resolve));
    }
  }
}finally{await browser.close();}
