// The appearance preview must not overwrite a setting or start a game on view.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import express from 'express';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../',import.meta.url));
const output = process.env.GAME_QA_OUTPUT || root+'output/table-studio';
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
  page.on('response',r=>{if(r.status()>=400 && /\/assets\/(cards|playmats|cardbacks)\//.test(r.url()))errors.push(r.url());});
  await page.addInitScript(()=>localStorage.setItem('mtgOnboardingComplete','1'));
  const lab=page.locator('dialog.table-studio');
  const back=lab.locator('.ts-back'), flip=lab.locator('.ts-flip');
  const style=()=>page.evaluate(()=>JSON.parse(render_game_to_text()).studio);
  const cold=()=>page.evaluate(()=>!window._game && !MTG.DEFS && !MTG.DECKS);
  const prefs=()=>page.evaluate(()=>localStorage.getItem('mtgPlayerPreferences'));
  const mat=id=>lab.locator(`.ts-mat[data-playmat="${id}"]`);
  const frame=id=>lab.locator(`.ts-frame[data-frame="${id}"]`);
  const ready=async()=>{
    await page.waitForFunction(()=>{
      const img=document.querySelector('.ts-back');
      return img?.src.startsWith('blob:') && img.complete && img.naturalWidth===600 && img.naturalHeight===840;
    });
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('.table-studio img[src]')].map(img=>img.decode()));
    });
  };
  const shot=async name=>{
    await ready();
    await page.mouse.move(0,0);
    await page.screenshot({path:output+'/'+name+'.png',animations:'disabled'});
  };
  const sizes=[[320,568],[360,740],[390,844],[430,932],[600,800],[667,375],[768,1024],[844,390],[1024,600],[1280,720],[1440,900]];
  let imports=0;
  page.on('request',r=>{if (/\/table-studio(?:-[A-Z0-9]+)?\.js$/.test(new URL(r.url()).pathname)) imports++;});
  await page.goto(new URL('/?catalog=visitor',base).href);
  const open=page.locator('.ts-open');
  await open.waitFor();
  assert.equal(imports,0);
  await page.evaluate(()=>localStorage.setItem('mtgPlayerPreferences',
    JSON.stringify({playmat:'tide',cardBack:'cinder',playmatStrength:55,quickPlayLands:true,handSize:'large'})));
  const initial=await prefs();
  await open.click();
  await ready();
  assert.equal(imports,1);
  assert.deepEqual(await style(),{deck:'Draconic Destruction',leaders:['Atarka, World Render'],mat:'tide',frame:'cinder',
    paired:false,strength:55,applied:false,face:'sleeve',ready:true});
  assert.ok(await cold());
  assert.equal(await lab.locator('select option').count(),180);
  await mat('harbor').click();
  assert.equal((await style()).frame,'cinder');
  await lab.locator('.ts-pair input').check();
  await ready();
  assert.equal((await style()).frame,'harbor');
  await flip.press('Enter');
  assert.equal((await style()).face,'Atarka, World Render');
  await lab.locator('.ts-card').press('Space');
  assert.equal((await style()).face,'sleeve');
  await lab.locator('.ts-left').click();
  await lab.locator('.ts-right').click();
  await ready();
  assert.equal((await style()).deck,'Draconic Destruction');
  await page.keyboard.press('Escape');
  await lab.waitFor({state:'detached'});
  assert.equal(await prefs(),initial);
  assert.equal(await style(),null);
  assert.equal(await open.evaluate(b=>b===document.activeElement),true);
  await page.goto(new URL('/?catalog=visitor&studio=harbor&previewDeck=Food%20and%20Fellowship',base).href);
  await ready();
  assert.ok(await cold());
  assert.equal((await style()).leaders.length,2);
  assert.equal((await style()).frame,'harbor');
  assert.doesNotMatch(page.url(),/studio|previewDeck/);
  const partners=lab.locator('.ts-partner');
  const faces=[];
  for (const i of [0,1]) {
    await partners.nth(i).click();
    assert.equal((await style()).face,(await style()).leaders[i]);
    faces.push(await lab.locator('.ts-front').getAttribute('src'));
  }
  assert.equal(new Set(faces).size,2);
  await flip.click();
  await shot('partners');
  await lab.locator('select').selectOption({label:'Elven Council'});
  await shot('studio');
  assert.equal((await style()).deck,'Elven Council');
  await mat('sunspire').click();
  await ready();
  for (const [width,height] of sizes) {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const problems=await lab.evaluate(d=>{
      const errors=[];
      if(d.scrollWidth>d.clientWidth+1) errors.push('horizontal overflow');
      const buttons=[...d.querySelectorAll('button:not([hidden]), select, input')];
      for (const el of buttons) {
        const r=el.getBoundingClientRect(), b=d.getBoundingClientRect();
        if (r.left<b.left-.5 || r.right>b.right+.5 || r.width<16 || r.height<16) errors.push('cropped '+el.className);
      }
      const footer=d.querySelector('footer').getBoundingClientRect();
      if (d.querySelector('.ts-apply').getBoundingClientRect().bottom>innerHeight+.5) errors.push('apply offscreen');
      for (const el of d.querySelectorAll('.ts-deck-row button,select,.ts-card')) {
        if (el.getBoundingClientRect().bottom>footer.top+1) errors.push('preview control under footer');
      }
      if (innerWidth===320 && d.querySelector('.ts-backs').getBoundingClientRect().bottom>footer.top+1)
        errors.push('sleeves under footer');
      const scene=d.querySelector('.ts-scene'), face=d.querySelector('.ts-card');
      if (face.getBoundingClientRect().left<scene.getBoundingClientRect().left ||
        face.getBoundingClientRect().right>scene.getBoundingClientRect().right) errors.push('card outside playmat');
      return errors;
    });
    assert.deepEqual(problems,[],width+' × '+height+' '+problems.join(', '));
    if ([320,390,667,1024].includes(width)) await shot('studio-'+width);
  }
  const choices=['briar','harbor','sunspire','tide','cinder'];
  for (const id of choices) {
    await mat(id).tap();
    await ready();
    assert.equal((await style()).frame,id);
    const preview=id==='sunspire' ? 'sunspire-preview' : id;
    assert.ok(await lab.locator('.ts-scene').evaluate((el,id)=>getComputedStyle(el,'::before').backgroundImage.includes('/'+id+'.webp'),preview));
  }
  for (const id of ['astral','obsidian','ember','cinder','briar','tide','sunspire','harbor']) {
    await frame(id).click();
    assert.equal((await style()).frame,id);
    assert.equal((await style()).mat,'cinder');
  }
  await ready();
  assert.equal(await prefs(),initial);
  const previous=await back.getAttribute('src');
  await page.setViewportSize({width:390,height:844});
  await mat('harbor').tap();
  await lab.locator('.ts-strength input').press('End');
  await ready();
  assert.equal((await style()).strength,100);
  assert.notEqual(await back.getAttribute('src'),previous);
  assert.equal(await prefs(),initial);
  await lab.locator('.ts-apply').tap();
  assert.equal((await style()).applied,true);
  assert.equal(await page.evaluate(()=>MTG.selectedCardBack().id),'harbor');
  const saved=JSON.parse(await prefs());
  assert.equal(saved.playmat,'harbor');
  assert.equal(saved.playmatStrength,100);
  assert.equal(saved.quickPlayLands,true);
  assert.equal(saved.handSize,'large');
  await lab.locator('.ts-play').tap();
  await page.locator('.qm-name b').first().waitFor();
  assert.equal(await page.locator('.qm-name b').first().innerText(),'Elven Council');
  await page.keyboard.press('Escape');
  await page.reload();
  await open.click();
  await ready();
  assert.equal((await style()).mat,'harbor');
  assert.equal((await style()).frame,'harbor');
  assert.equal((await style()).strength,100);
  await lab.locator('.ts-close').click();
  await lab.waitFor({state:'detached'});
  assert.ok(await cold());
  assert.deepEqual(errors,[]);
  console.log('PASS public table studio, 180 decks, two partner fronts, 5 mats, 8 frames, 11 viewports, reversible preview, explicit save and quick match');
} finally {
  await browser.close();
  if (server) server.close();
}
