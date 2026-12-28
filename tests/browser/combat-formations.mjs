// Practice, change modes, lose, solve and reopen without loading a match.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import express from 'express';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../',import.meta.url));
const output = process.env.GAME_QA_OUTPUT || root+'output/combat-formations';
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
  const lab=page.locator('dialog.combat-lab');
  const state=()=>page.evaluate(()=>JSON.parse(render_game_to_text()).training);
  const cold=()=>page.evaluate(()=>!window._game && !MTG.DEFS && !MTG.DECKS);
  const guard=i=>lab.locator('.fm-guard').nth(i);
  const target=i=>lab.locator('.fm-target').nth(i);
  const stage=i=>lab.locator('.fm-stage').nth(i);
  const submit=lab.locator('.fm-commit'), clear=lab.locator('.fm-clear');
  const shot=async name=>{
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('.fm-board img')].map(img=>img.decode()));
    });
    await page.screenshot({path:output+'/'+name+'.png',animations:'disabled'});
  };
  const waitFrames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const checkLayout=async (name,initial=true)=>{
    await waitFrames();
    const problems=await lab.evaluate((d,initial)=>{
      const errors=[];
      if (d.scrollWidth>d.clientWidth+1) errors.push('dialog overflow');
      const bounds=d.getBoundingClientRect();
      const controls=d.querySelector('.fm-buttons').getBoundingClientRect();
      const markers=[...d.querySelectorAll('.fm-name,.fm-tags,.fm-stage,.fm-marker,.fm-tools button,.fm-commit')];
      for(const el of markers) if (el.scrollWidth>el.clientWidth+1) errors.push('cropped '+el.textContent);
      const close=d.querySelector('.lab-close').getBoundingClientRect();
      const tabs=d.querySelector('.lab-modes').getBoundingClientRect();
      if (tabs.right>close.left && tabs.top<close.bottom-1) errors.push('close overlaps modes');
      for(const el of d.querySelectorAll('.fm-piece')) {
        const b=el.getBoundingClientRect();
        if (b.left<bounds.left || b.right>bounds.right+.5) errors.push('card outside dialog');
        if (initial && (b.top<bounds.top || b.bottom>bounds.bottom+1)) errors.push('card clipped vertically');
        if (initial && controls.left<b.right && controls.right>b.left && b.bottom>controls.top+.5) errors.push('card under controls');
        const cmd=el.querySelector('.fm-crown')?.getBoundingClientRect();
        const stats=el.querySelector('strong').getBoundingClientRect();
        if (cmd && cmd.right>stats.left && cmd.bottom>stats.top+1) errors.push('stats under commander mark');
      }
      return errors;
    },initial);
    assert.deepEqual(problems,[],name+' layout '+problems.join(' / '));
  };
  let loads=0;
  await page.route('**/formations.json',async route=>{
    if (++loads===1) await route.fulfill({status:503,body:'Retry'});
    else await route.continue();
  });
  await page.goto(new URL('/?catalog=visitor',base).href);
  await page.locator('[data-combat-lab]').click();
  assert.ok(await cold());
  assert.equal(loads,0);
  await lab.locator('.lab-target').first().click();
  await lab.locator('.lab-next').click();
  assert.equal((await state()).position,2);
  await lab.locator('.lab-advanced').click();
  await lab.getByRole('button',{name:'Try again'}).click();
  await guard(0).waitFor();
  assert.equal(loads,2);
  assert.equal((await state()).position,1);
  assert.equal((await state()).mode,'formations');
  assert.ok(await cold());
  await checkLayout('initial');
  await target(0).click();
  assert.deepEqual((await state()).plan,[0,0]);
  assert.match(await lab.locator('.fm-feedback').innerText(),/flying or reach/);
  await submit.click();
  assert.equal((await state()).result.win,false);
  await submit.click();
  await lab.locator('.fm-hint').click();
  assert.match(await lab.locator('.fm-clue').innerText(),/sky/);
  await lab.locator('.fm-hint').click();
  await guard(0).dragTo(target(2));
  assert.deepEqual((await state()).plan,[3,0]);
  assert.equal((await state()).selected,2);
  await lab.locator('.lab-basic').click();
  assert.deepEqual(await state(),{mode:'lessons',position:2,score:1});
  await lab.locator('.lab-advanced').click();
  assert.deepEqual((await state()).plan,[3,0]);
  await target(0).tap();
  assert.deepEqual((await state()).plan,[3,1]);
  assert.equal(await lab.locator('.fm-wire').count(),2);
  await target(0).tap();
  assert.deepEqual((await state()).plan,[3,0]);
  await guard(1).press('1');
  await submit.click();
  assert.equal((await state()).result.win,true);
  await shot('open-skies');
  await submit.click();
  assert.equal((await state()).position,2);
  await guard(0).press('ArrowRight');
  assert.equal((await state()).selected,2);
  await guard(1).press('ArrowLeft');
  await page.keyboard.press('2');
  await page.keyboard.press('3');
  await submit.press('Enter');
  assert.deepEqual((await state()).result,{win:true,steps:[[1,0,0]]});
  await submit.press('Enter');
  await target(1).tap();
  await submit.tap();
  assert.equal((await state()).result,null);
  assert.match(await lab.locator('.fm-feedback').innerText(),/menace/);
  await target(0).tap();
  await target(1).tap();
  await shot('menace');
  await submit.tap();
  assert.equal((await state()).result.win,true);
  await submit.tap();
  await submit.tap();
  assert.deepEqual((await state()).result.steps,[[-4,0,0]]);
  assert.match(await lab.locator('.fm-feedback').innerText(),/before regular/);
  await clear.tap();
  const answers=['31','23','212','23','31','32','231','321'];
  for (let i=3;i<answers.length;i++) {
    assert.equal((await state()).position,i+1);
    if (i===4 || i===5) {
      await target(0).click();
      if (i===4) await target(0).click();
      await submit.click();
      const result=(await state()).result;
      assert.equal(result.win,false);
      assert.ok(result.steps.at(-1)[0]>0);
      assert.match(await lab.locator('.fm-feedback').innerText(),i===4?/poison/:/commander damage/);
      await clear.click();
    }
    if (i===6) {
      await target(2).click();
      assert.match(await lab.locator('.fm-feedback').innerText(),/Fear/);
    }
    for (const digit of answers[i]) await target(Number(digit)-1).tap();
    await submit.click();
    const s=await state();
    assert.equal(s.solved,i+1);
    assert.ok(s.result.win);
    if (i===7) {
      assert.deepEqual(s.result.steps,[[4,0,17],[1,0,18]]);
      await shot('formations');
    }
    await submit.click();
  }
  await lab.waitFor({state:'detached'});
  assert.ok(await cold());
  assert.equal(await state(),null);
  assert.equal(loads,2);
  await page.goto(new URL('/?catalog=visitor&practice=formations&puzzle=8',base).href);
  await guard(0).waitFor();
  assert.equal((await state()).position,8);
  assert.equal((await state()).solved,8);
  assert.doesNotMatch(page.url(),/puzzle|practice/);
  const sizes=[[320,568],[360,640],[390,844],[430,932],[580,320],[667,375],[844,390],[760,1024],[768,700],[1024,768],[1280,720],[1440,900]];
  for (const [width,height] of sizes) {
    await page.setViewportSize({width,height});
    for (const [i,answer] of answers.entries()) {
      await stage(i).click();
      await checkLayout([width,height,i+1].join('×'));
      if (i!==7) continue;
      for (const digit of answer) await target(Number(digit)-1).tap();
      await waitFrames();
      assert.deepEqual((await state()).plan,[3,2,1]);
      assert.equal(await lab.locator('.fm-wire').count(),3);
      await checkLayout('with wires '+width,false);
      if ([390,667,1440].includes(width)) await shot('assigned-'+width);
      await submit.tap();
      await checkLayout('result '+width,false);
      assert.equal((await state()).result.win,true);
    }
  }
  await page.keyboard.press('Escape');
  await lab.waitFor({state:'detached'});
  assert.ok(await cold());
  assert.deepEqual(errors,[]);
  console.log('PASS 8 formations, retry, drag, touch, keys, menace, poison, commander, two damage steps, progress after reload, 96 layout checks, no match loaded');
} finally {
  await browser.close();
  if (server) server.close();
}
