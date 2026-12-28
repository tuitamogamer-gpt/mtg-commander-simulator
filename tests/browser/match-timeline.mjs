// Exercise the controls on a real running table without modifying the match.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({headless:true});
const base = new URL(process.env.GAME_URL || 'http://127.0.0.1:8249/');
const out = 'output/match-timeline';
mkdirSync(out,{recursive:true});
try {
  const p=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  base.searchParams.set('catalog','visitor');base.searchParams.set('smokeDeck','Quick Draw');base.searchParams.set('seed','11081');
  await p.goto(base.href,{waitUntil:'domcontentloaded'});
  await p.locator('.opening-table .pbtn.primary').click({timeout:60000});
  await p.evaluate(()=>{_game.speedFactor=0;});
  for (let i=0; i<110;i++) {
    if (await p.evaluate(()=>_ui.pending?.q.type==='main')) break;
    const next = p.locator('button.pbtn:visible').filter({hasText:/^(Proceed|Continue to my turn|Keep)/});
    if(await next.count()) await next.first().click();
    else await p.waitForTimeout(100);
  }
  assert.equal(await p.evaluate(()=>_ui.pending?.q.type),'main');
  await p.locator('.hand .hcard.castable').first().click();
  await p.locator('.sheetacts button').filter({hasText:/Play land/}).first().click();
  await p.waitForFunction(()=>_game.lands(_ui.me).length===1 && _ui.pending?.q.type==='main');
  await p.evaluate(()=>{ window.timelineDecision=_ui.pending; });
  await p.locator('.menubutton').click();
  await p.locator('[data-settings-tab="table"]').click();
  await p.getByRole('button',{name:/Match timeline/}).first().click();
  const panel=p.locator('.match-trends');
  await panel.waitFor();
  assert.equal(await panel.locator('.trends-player').count(),4);
  await panel.getByRole('button',{name:'Lands'}).click();
  const mine=panel.locator('.trends-player').filter({hasText:'You'}).locator('strong');
  assert.equal(await mine.innerText(),'1');
  const turn=await p.evaluate(()=>_game.turnNo);
  assert.ok(turn>1);
  await panel.getByRole('button',{name:'Previous turn'}).click();
  assert.equal(await mine.innerText(),'0');
  await p.keyboard.press('ArrowRight');
  assert.equal(await mine.innerText(),'1');
  await panel.locator('input').focus();
  await p.keyboard.press('Home');assert.equal(await panel.locator('input').inputValue(),'0');
  await p.keyboard.press('End');assert.equal(await mine.innerText(),'1');
  // The public board opens at the selected point, and leaves the chart,
  // its measure, the input decision, and the underlying game intact.
  const replay=p.getByRole('dialog',{name:'Board replay'});
  const inspect=panel.locator('.trends-review');
  const state=()=>p.evaluate(()=>JSON.parse(render_game_to_text()).tableCompass);
  await inspect.click();
  await replay.waitFor();
  assert.equal(await replay.locator('.tr-share').count(),0,'session replays stay private');
  assert.equal((await state()).session,true);
  assert.equal((await state()).metric,'lands');
  assert.equal((await state()).turn,turn);
  assert.equal((await state()).seats[(await state()).viewer].lands,1);
  await replay.locator('.tr-prev').click();
  assert.equal((await state()).turn,turn-1);
  assert.equal((await state()).seats[(await state()).viewer].lands,0);
  assert.equal((await state()).winner,null);
  assert.equal(await replay.locator('[data-permanent]').count(),0);
  await p.screenshot({path:out+'/board-replay.png'});
  await p.keyboard.press('Escape');
  await replay.waitFor({state:'detached'});
  assert.equal(await panel.evaluate(n=>n.open),true);
  assert.equal(await inspect.evaluate(n=>n===document.activeElement),true);
  assert.equal(await mine.innerText(),'1');
  await panel.locator('input').press('Home');
  await inspect.click();
  await replay.waitFor();
  assert.equal((await state()).turn,1);
  await replay.locator('input').press('End');
  assert.equal((await state()).turn,turn);
  await replay.getByRole('button',{name:'Back to chart'}).click();
  assert.equal(await panel.locator('input').inputValue(),'0');
  await panel.locator('input').press('End');
  for(const [width,height] of [[1440,900],[390,844],[320,568],[844,390]]){
    await p.setViewportSize({width,height});await p.waitForTimeout(150);
    assert.equal(await panel.evaluate(n=>[n,n.querySelector('section')].every(el=>el.scrollWidth<=el.clientWidth+1)),true);
    await p.screenshot({path:out+'/'+width+'.jpg'});
  }
  await p.keyboard.press('Escape');
  await panel.waitFor({state:'detached'});
  assert.equal(await p.evaluate(()=>_ui.pending===timelineDecision),true);
  assert.deepEqual(errors,[]);
  console.log('PASS timeline across four layouts, real land play, per-turn chart, keyboard navigation, same pending action.');
} finally {await browser.close();}
