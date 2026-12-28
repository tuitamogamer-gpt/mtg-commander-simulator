import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import express from 'express';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../',import.meta.url));
const output = process.env.GAME_QA_OUTPUT || root+'output/deck-replays';
const server = process.env.GAME_URL ? null : express()
  .get('/api/account', (_, res)=>res.json({user:null}))
  .get('/api/ws', (_, res)=>res.json({ok:true,tables:[]}))
  .use(express.static(process.env.GAME_BUILD ? root+'dist/web' : root)).listen(0,'127.0.0.1');
if (server) await once(server,'listening');
const base = process.env.GAME_URL || 'http://127.0.0.1:'+server.address().port;
await mkdir(output,{recursive:true});
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:900},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400 && /\/assets\/cards\//.test(r.url()))errors.push(r.url());});
  await page.addInitScript(()=>localStorage.setItem('mtgOnboardingComplete','1'));

  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{
      writeText:async value=>{window.lastCopied=value;},
    }});
  });
  const compass=page.locator('dialog.deck-compass[open]');
  const search=compass.locator('.dc-search input');
  const watch=compass.locator('.dc-watch');
  const replay=page.getByRole('dialog',{name:'Match replay'});
  const quick=page.getByRole('dialog',{name:'Quick match'});
  const state=()=>page.evaluate(()=>JSON.parse(render_game_to_text()).replay);
  const cold=()=>page.evaluate(()=>!window._game && !MTG.DEFS && !MTG.DECKS);
  const shot=async name=>{
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('dialog[open] img[src]')].filter(n=>n.offsetWidth).map(async img=>{
        img.loading='eager';
        try { await img.decode(); }
        catch { throw Error('Invalid image '+img.outerHTML+' in '+img.parentElement?.className+' '+img.isConnected); }
      }));
    });
    await page.screenshot({path:output+'/'+name+'.png',animations:'disabled'});
  };
  const fits=async dialog=>{
    const issues=await dialog.evaluate(d=>{
      const bad=[];
      for (const el of [d,d.querySelector('footer')]) if (el.scrollWidth>el.clientWidth+1) bad.push(el.tagName);
      for (const button of d.querySelectorAll('footer button')) {
        if (button.matches('.dc-chosen') && !button.offsetWidth) continue;
        const r=button.getBoundingClientRect();
        if (r.width<32 || r.height<30 || r.top<-.5 || r.left<-.5 || r.bottom>innerHeight+.5 || r.right>innerWidth+.5 ||
           !button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))) bad.push(button.className);
      }
      return bad;
    });
    assert.deepEqual(issues,[],JSON.stringify({issues,viewport:page.viewportSize()}));
  };
  const choose=async name=>{
    await search.fill(name);
    assert.equal(await compass.locator('.dc-current b').textContent(),name);
  };
  const open=async(name,pod)=>{
    await choose(name);
    await watch.click();
    await replay.waitFor();
    const entry=await state();
    assert.equal(entry.pod,pod);
    assert.equal(entry.seats[entry.selected].name,name);
    assert.ok(!entry.seats[entry.selected].out);
    assert.equal(await replay.locator('.tr-launch').getAttribute('aria-label'),'Play '+name+' in this pod');
    assert.equal(await replay.locator('button.tc-creature').count(),0);
    return entry;
  };
  const requests=[];
  await page.route('**/pods/*.json',async route=>{
    const path=new URL(route.request().url()).pathname;
    requests.push(path);
    if (requests.length===1) await route.fulfill({status:503,body:'Try again'});
    else await route.continue();
  });
  await page.goto(base+'/?catalog=visitor&compass=1');
  await compass.waitFor();
  await page.keyboard.press('/');
  assert.ok(await search.evaluate(n=>n===document.activeElement));
  await choose('Turtle Power');
  assert.deepEqual(requests,[]);
  await watch.click();
  await watch.getByText('Retry replay').waitFor();
  assert.ok(await cold());
  assert.equal(await replay.count(),0);
  const first=await open('Turtle Power',5);
  assert.equal(first.winner,null);
  assert.equal(first.seats.length,4);
  assert.deepEqual(requests,Array(2).fill('/assets/menu/pods/05.json'));
  await shot('turtle');
  await replay.locator('[data-measure="power"]').click();
  await replay.locator('[data-panel="outgoing"]').click();
  await replay.locator('.tr-prev').click();
  await replay.locator('.tr-play').click();
  await page.evaluate(()=>history.replaceState(null,'','/?catalog=visitor&private=test#local'));
  await replay.locator('.tr-share').click();
  await replay.getByText(/link copied/).waitFor();
  const shared=await state();
  assert.ok(!shared.playing);
  const url=new URL(await page.evaluate(()=>window.lastCopied));
  assert.equal(url.origin,base);
  assert.deepEqual([...url.searchParams.keys()],['replay']);
  assert.equal(url.hash,'');
  assert.equal(url.searchParams.get('replay'),'1.5.'+shared.turn+'.17.power.outgoing');
  const fresh=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  fresh.on('pageerror',error=>errors.push(error.message));
  await fresh.goto(url.href+'&catalog=visitor');
  await fresh.locator('.table-replay[open]').waitFor();
  const copy=await fresh.evaluate(()=>JSON.parse(render_game_to_text()).replay);
  assert.deepEqual(copy,shared);
  assert.ok(await fresh.evaluate(()=>!MTG.DEFS && !MTG.DECKS && !window._game));
  await fresh.locator('.tr-launch').click();
  await fresh.locator('.quickmatch[open]').waitFor();
  assert.equal(await fresh.locator('.qm-name b').first().innerText(),'Turtle Power');
  await fresh.close();
  console.log('PASS clean public link in a fresh browser opens the same turn, deck, graph and panel');
  await page.keyboard.press('Escape');
  await replay.waitFor({state:'hidden'});
  assert.equal(await search.inputValue(),'Turtle Power');
  assert.ok(await watch.evaluate(n=>n===document.activeElement));
  await open('Wakanda Forever',5);
  assert.equal(requests.length,2);
  await replay.locator('.tc-x').click();
  await choose('Klingon Fury');
  console.log('PASS lazy replay request, retry, return focus and reuse across seats');
  for (const [width,height] of [[320,568],[360,740],[390,844],[568,320],[768,1024],[960,590],[1280,720],[1440,900]]) {
    await page.setViewportSize({width,height});
    await fits(compass);
    if ([320,390,1440].includes(width)) await shot('watch-'+width);
    await watch.click();
    await replay.waitFor();
    const entry=await state();
    assert.equal(entry.pod,45);
    assert.equal(entry.seats[entry.selected].name,'Klingon Fury');
    await fits(replay);
    assert.ok(await replay.locator('header').evaluate(h=>h.scrollWidth<=h.clientWidth+1 && h.clientHeight<=74));
    if ([320,390,1440].includes(width)) await shot('replay-'+width);
    await replay.locator('.tc-x').click();
  }
  assert.ok(await cold());
  assert.equal(requests.length,3);
  console.log('PASS eight desktop, landscape and phone sizes without loading the engine');
  await page.setViewportSize({width:390,height:844});
  await compass.locator('.dc-find').tap();
  assert.ok(await search.evaluate(n=>n===document.activeElement && n.getBoundingClientRect().top<innerHeight/2));
  await fits(compass);
  await shot('find-390');
  const game=await open('Blame Game',1);
  const index=(game.selected+1)%4, deck=game.seats[index].name;
  await replay.locator('[data-seat="'+index+'"]').tap();
  assert.equal((await state()).selected,index);
  await replay.getByRole('button',{name:'Play '+deck+' in this pod',exact:true}).tap();
  await quick.waitFor();
  assert.equal(await compass.count(),0);
  assert.equal(await replay.count(),0);
  assert.equal(await quick.locator('.qm-name b').first().innerText(),deck);
  assert.deepEqual((await quick.locator('.qm-name b').allInnerTexts()).sort(),game.seats.map(s=>s.name).sort());
  await shot('play-this-deck');
  assert.deepEqual(errors,[]);
  console.log('PASS choose another player, then enter the recorded pod in that seat');
} finally {
  await browser.close();
  server?.close();
}
