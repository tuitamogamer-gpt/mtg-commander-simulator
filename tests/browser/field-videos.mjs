import assert from 'node:assert/strict';
import { once } from 'node:events';
import { join } from 'node:path';
import { mkdir, readFile } from 'node:fs/promises';
import { soloApp, projectRoot } from './helpers/solo-app.mjs';
import { films } from '../../scripts/field-videos.mjs';
import { episodes } from '../../scripts/field-clips.mjs';
import { origin } from '../../scripts/field-layout.mjs';

const pw=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const server=process.argv.includes('--live') ? null : soloApp(process.env.WEB_BUILD?join(projectRoot,'dist/web'):projectRoot).listen(0,'127.0.0.1');
if(server)await once(server,'listening');
const base=server?'http://127.0.0.1:'+server.address().port:origin;
const engine=process.env.ENGINE||'chromium';
const browser=await pw[engine].launch({headless:true});
const context=await browser.newContext({acceptDownloads:true,reducedMotion:'reduce'});
await context.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{
  writeText:async value=>{window.copied=value;}
}}));
const page=await context.newPage();
page.setDefaultTimeout(60000);
const out=process.env.OUTPUT || 'output/cycle/video-pages';
await mkdir(out,{recursive:true});
const errors=[];
page.on('pageerror',error=>{
  if(process.env.VIDEO_DIAG) console.log(error.stack?.split('\n').slice(0,4));
  errors.push(error.message);
});
page.on('response',res=>{if(res.status()>=400)errors.push([res.status(),new URL(res.url()).pathname]);});
page.on('request',req=>{if(!['GET','HEAD'].includes(req.method()) || new URL(req.url()).origin!==base)errors.push([req.method(),new URL(req.url()).origin]);});
const visit=async path=>{
  await page.goto(base+path,{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>document.fonts.ready);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path);
};
try{
  await visit('/videos/');
  assert.deepEqual(await page.locator('a.film').evaluateAll(all=>all.map(a=>a.pathname)),films.map(f=>f.path));
  for(const f of films){
    await page.setViewportSize(f.tall ? {width:375,height:812} : {width:1280,height:900});
    await visit(f.path);
    await page.waitForFunction(()=>{const v=document.querySelector('video');return v.readyState>=1 && v.textTracks[0]?.cues?.length;});
    const data=await page.locator('video').evaluate(v=>({
      ready:v.readyState,poster:new URL(v.poster).pathname,src:new URL(v.currentSrc).pathname,
      w:v.videoWidth,h:v.videoHeight,d:v.duration,caps:v.textTracks[0].mode,
      words:[...v.textTracks[0].cues].map(c=>c.text.replace(/\s+/g,' ')),
    }));
    assert.equal(data.poster,f.poster);
    assert.equal(data.src,f.source);
    assert.equal(data.caps,f.series?'hidden':'showing');
    const ccLabel=f.series?'Additional English captions':'English captions';
    const cc=page.getByRole('button',{name:ccLabel,exact:true});
    assert.equal(await cc.evaluate(node=>node.firstChild.textContent.trim()),ccLabel);
    assert.equal(await cc.locator('span').getAttribute('aria-hidden'),'true');
    assert.equal(await cc.getAttribute('aria-pressed'),String(!f.series));
    await cc.click();
    assert.equal(await cc.getAttribute('aria-pressed'),String(!!f.series));
    assert.equal(await page.locator('track').evaluate(t=>t.track.mode),f.series?'showing':'disabled');
    await cc.press('Enter');
    assert.equal(await cc.getAttribute('aria-pressed'),String(!f.series));
    assert.equal(await page.locator('track').evaluate(t=>t.track.mode),data.caps);
    assert.equal(data.w<data.h,!!f.tall);
    assert.ok(Math.abs(data.d-f.duration)<0.12, f.slug+' duration '+data.d);
    assert.deepEqual(data.words,f.cues.map(c=>c.text));
    assert.deepEqual(await page.locator('.transcript span').allTextContents(),data.words);
    const picked=Math.floor(f.cues.length/2);
    const cue=f.cues[picked];
    await page.locator('.transcript button').nth(picked).click();
    await page.waitForFunction(s=>{const v=document.querySelector('video');return !v.paused && v.currentTime>s+0.08 && !v.seeking && v.textTracks[0].activeCues?.length && document.querySelector('button[data-seconds][aria-current]');},cue.start);
    const afterSeek=await page.locator('video').evaluate(v=>{v.pause();return v.currentTime;});
    assert.ok(afterSeek<=cue.end+1.25,f.slug+' seek to '+cue.start+' got '+afterSeek);
    const expected=Math.floor(afterSeek);
    await page.locator('#share-moment').click();
    const shared=await page.evaluate(()=>window.copied);
    assert.equal(shared,origin+f.path+'?t='+expected);
    await visit(new URL(shared).pathname+'?t='+expected+'&room=private-token#invite');
    await page.waitForFunction(t=>{const v=document.querySelector('video');return v.readyState>=1 && !v.seeking && Math.abs(v.currentTime-t)<.05;},expected);
    assert.equal(await page.locator('video').evaluate(v=>v.paused),true);
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),origin+f.path);
    await page.locator('#share-moment').click();
    assert.equal(await page.evaluate(()=>window.copied),shared);
    const last=await page.locator('.transcript button').last();
    await last.click();
    await page.waitForFunction(()=>document.querySelector('video').ended);
    assert.equal(await last.getAttribute('aria-current'),'true');
    const next=await page.locator('.watch .action').getAttribute('href');
    assert.equal(next,f.url);
    if(['commander-in-60','first-turn','ai-vs-ai'].includes(f.slug)){
      await visit(f.path);
      await page.screenshot({path:join(out,f.slug+'.png')});
    }
    console.log('PASS',f.slug,data.w+'x'+data.h,data.d+'s',data.words.length+' cues, playback, seek, clean timestamp link and next move');
  }
  for(const invalid of ['-2','1.1','4&t=8','5e0','99999999','all']){
    await visit(films[0].path+'?t='+invalid);
    await page.locator('#share-moment').waitFor();
    assert.equal(await page.locator('video').evaluate(v=>v.currentTime),0,invalid);
  }
  if (server && engine==='chromium') {
    // Reproduce WebKit completing consecutive startup seeks at the beginning
    // of the stream. Keep the native player for the successful seek.
    await page.addInitScript(()=>{
      const mode=new URLSearchParams(location.search).get('simulateSeek');
      if (!mode) return;
      const proto=HTMLMediaElement.prototype;
      const native=Object.getOwnPropertyDescriptor(proto,'currentTime');
      window.seekAttempts=0;
      Object.defineProperty(proto,'currentTime',{...native,set(value){
        if (value!==13 || (++window.seekAttempts>2 && mode==='recover')) {
          return native.set.call(this,value);
        }
        queueMicrotask(()=>{
          this.dispatchEvent(new Event('seeked'));
          if (mode==='user') this.dispatchEvent(new Event('pointerdown'));
        });
      }});
    });
    const moment=films[0].path+'?t=13&simulateSeek=';
    await visit(moment+'recover');
    await page.waitForFunction(()=>{
      const v=document.querySelector('video');
      return !v.seeking && v.currentTime===13 && v.paused;
    },null,{timeout:10000});
    assert.equal(await page.evaluate(()=>window.seekAttempts),3);
    await visit(moment+'user');
    await page.waitForFunction(()=>window.seekAttempts>0);
    await page.waitForTimeout(350);
    assert.equal(await page.evaluate(()=>window.seekAttempts),1);
    await visit(moment+'stuck');
    await page.waitForFunction(()=>document.querySelector('#playback').textContent.includes('0:13'),null,{timeout:10000});
    assert.equal(await page.evaluate(()=>window.seekAttempts),4);
    assert.equal(await page.locator('.transcript button').first().isEnabled(),true);
    console.log('PASS • Shared timestamp recovers after two resets, yields to the viewer and stops on a persistent error.');
    // An unavailable video or caption host must leave a usable lesson.
    const lesson=films[0];
    await page.route(base+lesson.track,route=>route.abort());
    await visit(lesson.path);
    await page.waitForFunction(()=>document.querySelector('#playback').textContent.includes('Captions could not load'));
    assert.equal(await page.locator('#video-cc').isVisible(),false);
    assert.equal(await page.locator('.transcript span').count(),lesson.cues.length);
    await page.unroute(base+lesson.track);
    await page.route(base+lesson.source,route=>route.abort());
    await visit(lesson.path);
    await page.waitForFunction(()=>document.querySelector('#playback').textContent.includes('video could not play'));
    assert.equal(await page.locator('#share-moment').isVisible(),false);
    assert.equal(await page.locator('[data-seconds]:disabled').count(),lesson.cues.length);
    assert.equal(await page.getByRole('link',{name:'Open MP4',exact:true}).getAttribute('href'),lesson.source);
    await page.getByRole('link',{name:'Read transcript',exact:true}).click();
    assert.equal(new URL(page.url()).hash,'#transcript');
    assert.deepEqual(await page.locator('.transcript span').allTextContents(),lesson.cues.map(c=>c.text));
    await page.unroute(base+lesson.source);
    console.log('PASS • Missing captions and media preserve the complete transcript and direct file links.');
  }
  await visit('/press/');
  const download=async selector=>{
    const ready=page.waitForEvent('download');
    await page.locator(selector).first().click();
    const file=await ready;
    const path=await file.path();
    assert.ok(path,await file.failure()||'Download not found');
    const bytes=await readFile(path);
    return bytes;
  };
  for(const {slug,base:stem} of episodes){
    const card=page.locator('article#'+slug);
    assert.equal(await card.locator('.clip-links a').first().getAttribute('href'),'/videos/'+slug+'/');
    await card.locator('summary').click();
    assert.equal(await card.locator('details p').textContent(),films.find(f=>f.slug===slug).cues.map(c=>c.text).join(' '));
    for(const ext of ['vtt','mp4']){
      const path=stem+'.'+ext;
      const bytes=await download('a[download][href="'+path+'"]');
      assert.ok(bytes.equals(await readFile(join(projectRoot,path))),slug+' '+ext);
    }
  }
  const kit=await download('a[href$="creator-kit.zip"]');
  assert.equal(kit.readUInt32LE(0),0x04034b50);
  assert.ok(kit.equals(await readFile(join(projectRoot,'press/mtg-pod-creator-kit.zip'))));
  assert.deepEqual(errors,[]);
  console.log('PASS • Creator ZIP, 5 full MP4 downloads and matching WebVTT files.');
} finally {await browser.close();server?.close();}
