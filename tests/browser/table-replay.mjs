// Exercise the lazy public replay and start a fresh human match with its seed.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import express from 'express';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../',import.meta.url));
const output = process.env.GAME_QA_OUTPUT || root+'output/table-replay';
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
  const replay=page.getByRole('dialog',{name:'Match replay'});
  const open=page.locator('.tc-demo-open');
  const state=()=>page.evaluate(()=>JSON.parse(render_game_to_text()).replay);
  const cold=()=>page.evaluate(()=>!window._game && !MTG.DEFS && !MTG.DECKS);
  const shot=async name=>{
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('.table-replay img[src]')].map(img=>img.decode()));
    });
    await page.screenshot({path:output+'/'+name+'.png',animations:'disabled'});
  };
  const quick=page.getByRole('dialog',{name:'Quick match'});
  let loads=0;
  await page.route('**/harbor-replay.json',async route=>{
    if (++loads===1) await route.fulfill({status:503,body:'Retry'});
    else await route.continue();
  });
  await page.goto(base+'/?catalog=visitor');
  await open.scrollIntoViewIfNeeded();
  assert.equal(loads,0);
  assert.ok(await cold());
  await open.click();
  await page.getByText(/Replay unavailable/).waitFor();
  assert.equal(await replay.count(),0);
  await open.focus();
  await open.press('Enter');
  await replay.waitFor();
  const initial=await state();
  assert.equal(initial.turn,45);
  assert.equal(initial.winner,null);
  assert.equal(initial.seats.length,4);
  assert.equal(initial.seats[initial.selected].change,-7);
  assert.ok(!initial.playing && await cold());
  assert.equal(await replay.locator('.tc-creature button,button.tc-creature').count(),0);
  assert.equal(await replay.locator('.tc-creature').count(),initial.seats[initial.selected].creatures);
  assert.equal(await replay.locator('[data-seat="0"]').getAttribute('data-active'),'true');
  await shot('replay');
  for (const [width,height] of [[320,568],[360,780],[390,844],[568,320],[600,700],[720,380],[768,1024],[900,690],[960,580],[1280,720],[1920,1080]]) {
    await page.setViewportSize({width,height});
    const issues=await replay.evaluate(d=>{
      const items=[...d.querySelectorAll('button,input,select')];
      const bad=items.filter(node=>{
        const rect=node.getBoundingClientRect();
        if(!rect.height || rect.left<-.5 || rect.right>innerWidth+.5) return true;
        if (!node.closest('footer')) return false;
        const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
        return rect.width<32 || rect.height<30 || rect.top<0 || rect.bottom>innerHeight+.5 || !node.contains(hit);
      }).map(n=>n.className||n.tagName);
      for (const el of d.querySelectorAll('.tr-transport svg,.tr-graph svg,.tc-portrait')) {
        const r=el.getBoundingClientRect();
        if(!r.width || !r.height) bad.push(el.outerHTML.slice(0,36));
      }
      for (const el of [d,d.querySelector('.tc-body'),d.querySelector('footer')])
        if(el.scrollWidth>el.clientWidth+1) bad.push(el.className||el.tagName);
      return bad;
    });
    assert.deepEqual(issues,[],'clipped or unreachable controls at '+width+'x'+height+' '+JSON.stringify(issues));
    if([320,390,568,1280].includes(width)) await shot('replay-'+width);
  }
  await page.setViewportSize({width:390,height:844});
  const bar = replay.locator('input[type=range]');
  await replay.locator('.tr-prev').tap();
  assert.equal((await state()).turn,44);
  await replay.locator('.tr-next').tap();
  assert.equal((await state()).turn,45);
  await bar.press('Home');
  assert.equal((await state()).turn,1);
  assert.ok(await replay.locator('.tr-prev').isDisabled());
  await bar.press('ArrowRight');
  assert.equal((await state()).turn,2);
  await replay.locator('.tr-play').tap();
  await page.waitForFunction(()=>JSON.parse(render_game_to_text()).replay?.turn>2);
  await replay.locator('.tr-play').tap();
  assert.ok(!(await state()).playing);
  await replay.locator('select').selectOption({label:'T49 · First elimination'});
  const elimination=await state();
  assert.equal(elimination.turn,49);
  assert.equal(elimination.seats.filter(s=>s.out).length,1);
  await replay.locator('[data-seat="2"]').tap();
  await replay.locator('[data-measure="power"]').tap();
  assert.equal((await state()).selected,2);
  assert.equal((await state()).metric,'power');
  assert.match(await bar.getAttribute('aria-valuetext'),/Atarka · Untapped power/);
  await replay.locator('[data-panel="outgoing"]').tap();
  assert.equal((await state()).panel,'outgoing');
  await bar.press('End');
  const finish = await state();
  assert.equal(finish.turn,finish.turns);
  assert.equal(finish.winner,2);
  assert.equal(await replay.locator('.tr-summary b').textContent(),'Atarka wins');
  assert.ok(await replay.locator('.tr-next').isDisabled());
  await replay.locator('.tr-play').tap();
  assert.ok((await state()).playing && (await state()).turn<3);
  await page.keyboard.press('Escape');
  await replay.waitFor({state:'detached'});
  assert.equal(await state(),null);
  assert.ok(await open.evaluate(n=>n===document.activeElement));
  await open.tap();
  await replay.waitFor();
  assert.equal(loads,2,'reuse the decoded replay after a successful retry');
  assert.ok(!(await state()).playing && await cold());
  await replay.locator('.tr-launch').tap();
  await quick.waitFor();
  const names=['Draconic Destruction','Elven Council','Quick Draw','Squirreled Away'];
  assert.deepEqual(await quick.locator('.qm-name b').allTextContents(),names);
  assert.ok(await cold());
  assert.equal(await page.evaluate(()=>localStorage.getItem('mtgQuickSeats.v1')),null);
  await quick.locator('.qm-dismiss').tap();
  await page.goto(base+'/?catalog=visitor&replay=1');
  await replay.waitFor();
  assert.ok(!new URL(page.url()).searchParams.has('replay'));
  assert.ok(await cold());
  await replay.locator('.tr-launch').tap();
  await quick.getByRole('button',{name:/^Start match/}).tap();
  await page.waitForFunction(()=>window._ui?.pending?.q.type==='mulligan',null,{timeout:120000});
  const result=await page.evaluate(()=>({
    seed:_game.opts.seed, decks:[..._game.players].sort((a,b)=>a.onlineSeat-b.onlineSeat).map(p=>p.deckName),
    order:_game.players.map(p=>p.deckName),human:_game.players.find(p=>!p.isAI)?.deckName,
    difficulty:_game.opts.difficulty,code:JSON.parse(localStorage.getItem('mtgQuickSeats.v1')),
  }));
  assert.deepEqual(result.decks,names);
  assert.deepEqual(result.order,initial.seats.map(s=>s.name));
  assert.equal(result.seed,90526);
  assert.equal(result.difficulty,'normal');
  assert.equal(result.human,names[0]);
  assert.equal(result.code,'1.1.90526.31.8.14.15');
  assert.deepEqual(errors,[]);
  console.log('PASS lazy public game replay, retry, 11 sizes, transport, seeded human match',result.code);
} finally {
  await browser.close();
  server?.close();
}
