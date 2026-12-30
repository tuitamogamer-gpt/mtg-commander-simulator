import { soloApp, projectRoot } from './helpers/solo-app.mjs';
import { join } from 'node:path';
import { mkdir, readFile } from 'node:fs/promises';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { reportPath, lengths } from '../../scripts/field-report.mjs';
import { origin } from '../../scripts/field-layout.mjs';

const root=process.env.WEB_BUILD ? join(projectRoot,'dist/web'):projectRoot;
const read=path=>readFile(join(root,path),'utf8');
const decks=JSON.parse(await read('assets/field/index.json'));
const {pods}=JSON.parse(await read('assets/field/benchmark.json'));
const server=soloApp(root).listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
const out=process.env.OUTPUT || 'output/cycle/study';
await mkdir(out,{recursive:true});
const pw=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser=await pw[process.env.ENGINE||'chromium'].launch();
const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce',acceptDownloads:true});
const errors=[], requests=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('response',r=>{if (r.status()>=400)errors.push([new URL(r.url()).pathname,r.status()]);});
page.on('request',r=>{if (r.method()!=='GET'||new URL(r.url()).origin!==base)errors.push('Unexpected request');else requests.push(new URL(r.url()).pathname);});
page.setDefaultTimeout(60000);
const $=s=>page.locator(s).first();
async function checkWidth(){
  await page.evaluate(()=>document.fonts.ready);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),page.url());
  assert.ok(await page.locator('#lengths li>span:first-child').evaluateAll(items=>items.every(el=>el.scrollWidth<=el.clientWidth+1)),'Turn labels should fit alongside the bars');
  assert.ok(await page.locator('.scroller').evaluateAll(regions=>regions.every(el=>el.scrollWidth<=el.clientWidth+1)),'Keep game outcomes in view');
}
const go=async path=>{await page.goto(base+path,{waitUntil:'domcontentloaded'});await checkWidth();};
try {
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied=text;}}}));
  await go(reportPath+'?deck=not-a-deck');
  assert.match(await $('#group-label').innerText(),/All 45 pods/);
  assert.equal(await $('#group-actions').isVisible(),false);
  for(const [i,pod] of pods.entries()){
    const d=decks[4*i+3];
    await $('#choose-group').selectOption(d.slug);
    const s=lengths(pod.results);
    assert.match(await $('#group-label').innerText(),new RegExp('^Pod '+(i+1)+' · '));
    assert.equal(await $('[data-stat="median"]').innerText(),String(s.median??'—'));
    assert.deepEqual((await page.locator('.bin-count').allInnerTexts()).map(Number),s.bins);
    assert.equal(await $('#go-sample').getAttribute('href'),'/decks/'+d.slug+'/#sample');
    assert.equal(new URL(await $('#go-batch').getAttribute('href'),base).searchParams.get('seed'),String(pod.results[0].seed));
    if(i%5===0)await checkWidth();
  }
  await $('#reset-group').click();
  assert.equal(await $('#group-actions').isVisible(),false);
  await go(reportPath+'?deck='+decks[3].slug+'&room=private');
  await $('#share-group').click();
  assert.equal(await page.evaluate(()=>window.copied),origin+reportPath+'?deck='+decks[3].slug);
  for(const w of [320,390,768,1280]){
    await page.setViewportSize({width:w,height:880});await checkWidth();
    if(w===390 || w===1280)await $('.length-card').screenshot({path:join(out,'chart-'+w+'.png')});
  }
  const imageReady=page.waitForEvent('download');
  await $('#save-chart').click();
  const chart=await imageReady;
  assert.equal(chart.suggestedFilename(),'mtg-pod-length-'+decks[3].slug+'.png');
  const png=await readFile(await chart.path());
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1200,630]);
  await chart.saveAs(join(out,'sample-card.png'));
  for(const file of ['benchmark.csv','benchmark.json']){
    const done=page.waitForEvent('download');
    await $('a[download][href$="/'+file+'"]').click();
    const download=await done;
    assert.equal(download.suggestedFilename(),file);
    assert.equal(await readFile(await download.path(),'utf8'),await read('assets/field/'+file));
  }
  await page.setViewportSize({width:360,height:780});
  await $('#go-sample').click();
  await $('#sample details summary').click();
  await checkWidth();
  assert.equal(await page.locator('#sample .bench-games tbody tr').count(),20);
  assert.equal(await page.locator('#sample .bench-seats tbody tr').count(),4);
  await $('#sample').screenshot({path:join(out,'lineup.png')});
  await page.setViewportSize({width:320,height:720});await checkWidth();
  const row=pods[0].results.find(g=>g.turns>0 && g.turns<40 && g.winner && !g.fallback && !g.limited);
  assert.ok(row,'Choose a short reproducible game in pod one');
  // A slow module must not leave a native form that submits the default deck
  // and discards the selected seed before the URL is applied.
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  await page.route('**/src/field/lab.js',async route=>{await gate;await route.continue();},{times:1});
  try {
    await page.getByRole('link',{name:String(row.seed),exact:true}).click({noWaitAfter:true});
    await $('#lab').waitFor({state:'attached'});
    assert.equal(await $('#lab').evaluate(el=>el.inert),true);
    assert.equal(await $('.lab-loading').isVisible(),true);
    assert.equal(await $('#lab [type=submit]').isVisible(),false);
  } finally { release(); }
  await $('#lab:not([inert]) #seed').waitFor();
  assert.equal(await $('.lab-loading').count(),0);
  assert.equal(await $('#games').inputValue(),'1');
  assert.equal(await $('#seed').inputValue(),String(row.seed));
  assert.deepEqual(await page.locator('#deck, .rival').evaluateAll(elements=>elements.map(el=>el.value)),decks.slice(0,4).map(d=>d.slug));
  assert.ok(!requests.some(p=>p.endsWith('/engine-worker.js')),'Only an explicit run may load the engine');
  await checkWidth();
  console.log('PASS • 45 groups, direct and clean links, mobile distribution, downloads, seed and seat order.');
  if(!process.env.SKIP_WORKER){
    await $('#lab [type=submit]').click();
    await page.waitForFunction(()=>document.querySelector('#cancel').hidden && document.querySelector('#lab-note').innerText.startsWith('Finished'),null,{timeout:400000});
    const cells=await page.locator('#report .bench-games tbody tr>*').allInnerTexts();
    assert.deepEqual(cells,[String(row.seed),row.winner,String(row.turns),'Yes']);
    await checkWidth();
    const saved=page.waitForEvent('download');
    await page.getByRole('button',{name:'Download results (JSON)',exact:true}).click();
    const data=JSON.parse(await readFile(await (await saved).path(),'utf8'));
    assert.deepEqual(data.rows,[row]);
    assert.equal(data.byDeck.length,4);
    assert.equal(data.byDeck.find(x=>x.deck===row.winner).wins,1);
    console.log('PASS • The browser engine reproduced a published result including winner, turn count and flags.');
    // Interrupt the middle game of a real batch and continue past it. The
    // completed rows must still match their original seats and seeds.
    const sample=pods[0].results.slice(1,4);
    const [first,middle,last]=sample;
    await $('#games').selectOption('3');
    await $('#seed').fill(String(first.seed));
    await $('#lab [type=submit]').click();
    await page.waitForFunction(seed=>document.querySelector('#lab-note').textContent.includes('seed '+seed+' ·'),middle.seed,{timeout:400000});
    await $('#cancel').click();
    assert.equal(await $('#retry-game').innerText(),'Retry seed '+middle.seed);
    await $('#retry-game').click();
    await page.waitForFunction(seed=>document.querySelector('#lab-note').textContent.includes('Game 2 of 3 · seed '+seed+' ·'),middle.seed,{timeout:120000});
    await $('#cancel').click();
    await $('#skip-game').click();
    await page.waitForFunction(()=>document.querySelector('#lab-note').textContent.startsWith('Finished 2 games. 1 skipped.'),null,{timeout:400000});
    const savedRun=page.waitForEvent('download');
    await page.getByRole('button',{name:'Download results (JSON)',exact:true}).click();
    const resumed=JSON.parse(await readFile(await (await savedRun).path(),'utf8'));
    assert.deepEqual(resumed.rows,[first,{seed:middle.seed,skipped:true},last]);
    await checkWidth();
    assert.ok(resumed.byDeck.every(d=>d.n===2 && d.excluded===1));
    assert.equal(resumed.byDeck.reduce((n,d)=>n+d.wins,0),2);
    console.log('PASS • Real interrupted batch kept completed games and excluded the skipped seed in both table and download.');
  }
  assert.deepEqual(errors,[]);
}finally{
  await browser.close();server.closeAllConnections();server.close();
}
