// Exercise the public map, including a player who never opens setup.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import express from 'express';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../../',import.meta.url));
const output=process.env.ATLAS_OUTPUT || root+'output/deck-atlas';
await mkdir(output,{recursive:true});
const server=process.env.GAME_URL ? null : express()
  .get('/api/account',(_req,res)=>res.json({user:null}))
  .get('/api/ws',(_req,res)=>res.json({ok:true,serverTables:false}))
  .use(express.static(process.env.GAME_BUILD?root+'dist/web':root)).listen(0,'127.0.0.1');
if(server) await once(server,'listening');
const base=process.env.GAME_URL || 'http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const errors=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:900},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(20000);
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{window.shared=value;}}});
    localStorage.setItem('mtgOnboardingComplete','1');
  });
  page.on('pageerror',e=>errors.push(e.message));
  let downloads=0;
  page.on('response',res=>{
    if(res.url().endsWith('/assets/menu/atlas.json'))downloads++;
    if(res.status()>=400 && res.url().includes('/assets/'))errors.push(res.url());
  });
  const get=s=>page.locator(s), state=()=>page.evaluate(()=>MTG.deckAtlasState());
  const opened=get('.deck-atlas[open]');
  const shot=async name=>{
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('.deck-atlas img,.da-lightbox img')].map(i=>i.decode().catch(()=>{})));
    });
    await page.screenshot({path:output+'/'+name+'.png',animations:'disabled'});
  };
  const fit=async (width,height)=>{
    const issues=await page.evaluate(()=>{
      const root=document.querySelector('.deck-atlas'), map=root.querySelector('.da-sky');
      const problems=[];
      for(const region of [document.documentElement,root,root.querySelector('.da-body'),root.querySelector('.da-right')]){
        if(region.scrollWidth>region.clientWidth+2)problems.push(region.className+' overflows horizontally');
      }
      const preview=root.querySelector('.da-image').getBoundingClientRect();
      if(!root.querySelector('.da-shared').hidden &&
          (preview.width<58 || Math.abs(preview.width*85/61-preview.height)>1))
        problems.push('card size '+preview.width+' by '+preview.height);
      for(const button of root.querySelectorAll('button,select')){
        const r=button.getBoundingClientRect();
        if(r.width && (r.x < -1 || r.right>innerWidth+1))problems.push(button.className+' edge');
      }
      const text=el=>el.className+' '+el.textContent.slice(0,24);
      const items=[...map.querySelectorAll('.da-orb,.da-name,.da-core strong,.da-core small,.da-emblem')];
      for (const [i,el] of items.entries()){
        const a=el.getBoundingClientRect();
        if(!a.width||!a.height)continue;
        for(const el2 of items.slice(i+1)){
          const b=el2.getBoundingClientRect();
          if(!b.width||!b.height)continue;
          if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>2 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2)
            problems.push('overlap '+text(el)+' and '+text(el2));
        }
      }
      for(const name of ['.da-close','.da-play']){
        const r=root.querySelector(name).getBoundingClientRect();
        if(r.top<0 || r.bottom>innerHeight+1 || r.height<43)problems.push(name+' inaccessible');
      }
      return problems;
    });
    assert.deepEqual(issues,[],width+'x'+height);
  };
  await page.goto(base+'/?catalog=visitor&atlas=Quick+Draw&compare=Jeskai+Striker');
  await opened.waitFor();
  assert.deepEqual(await state(),{deck:'Quick Draw',comparison:'Jeskai Striker',common:22,selected:"Baral's Expertise",filter:null,matches:179,page:1});
  assert.equal(downloads,1);
  assert.equal(await page.evaluate(()=>!!MTG.DEFS || !!MTG.DECKS),false);
  for(const [width,height] of [[1440,900],[1280,720],[1024,650],[890,690],[851,661],[820,1112],[740,360],[521,820],[390,844],[360,800],[320,640]]){
    await page.setViewportSize({width,height});
    await fit(width,height);
    if([1440,1024,390,320].includes(width))await shot('atlas-'+width);
    const longest="Angels: They're Just Like Us but Cooler and with Wings";
    await get('.da-base').selectOption(longest);
    await fit(width,height);
    if([1440,320].includes(width))await shot('longest-'+width);
    await get('.da-base').selectOption('Quick Draw');
    await page.evaluate(()=>document.querySelector('.da-body').scrollTop=0);
  }
  await get('.da-base').selectOption('Abzan Armor');
  await get('.da-other').selectOption('Deathdancer Xira');
  assert.equal((await state()).common,0);
  assert.equal((await state()).selected,null);
  assert.equal(await get('.da-row').count(),0);
  assert.equal(await get('.da-nothing').isVisible(),true);
  assert.equal(await get('.da-image').isVisible(),false);
  assert.equal(await get('.da-next').isDisabled(),true);
  await fit(320,640);
  await get('.da-base').selectOption('Quick Draw');
  await page.setViewportSize({width:390,height:844});
  await get('.da-star').nth(2).tap();
  assert.equal((await state()).comparison,'Prismari Performance');
  await get('.da-swap').tap();
  assert.equal((await state()).deck,'Prismari Performance');
  assert.equal((await state()).comparison,'Quick Draw');
  await get('.da-swap').tap();
  await get('.da-other').selectOption('Jeskai Striker');
  await get('.da-row').filter({hasText:/^Opt/}).tap();
  assert.equal((await state()).selected,'Opt');
  await get('.da-image').tap();await get('.da-lightbox[open]').waitFor();await shot('enlarge-390');
  await page.keyboard.press('Escape');
  assert.equal(await opened.count(),1);
  await get('.da-follow').tap();
  assert.equal((await state()).filter,'Opt');
  assert.equal((await state()).matches,3);
  await fit(390,844);await shot('filter-390');
  assert.equal(await get('.da-body').evaluate(el=>el.scrollTop),0);
  assert.equal(await page.evaluate(()=>document.activeElement?.className),'da-star');
  await get('.da-copy').tap();
  const share=new URL(await page.evaluate(()=>window.shared));
  assert.deepEqual([...share.searchParams],[['atlas','Quick Draw'],['compare','Jeskai Striker'],['shared','Opt']]);
  await page.goto(share.href);
  await opened.waitFor();
  assert.equal((await state()).filter,'Opt');
  assert.equal(await page.evaluate(()=>!!MTG.DEFS || !!MTG.DECKS),false);
  await get('.da-pin').tap();
  assert.equal((await state()).matches,179);
  await get('.da-next').tap();
  assert.equal((await state()).page,2);
  await get('.da-star').first().focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal((await state()).page,1);
  await page.keyboard.press('ArrowRight');
  assert.equal((await state()).page,2);
  await get('.da-prev').tap();
  await get('.da-close').tap();
  await get('.dc-expand').tap();
  await get('.deck-compass[open] .dc-search input').fill('Quick Draw');
  await get('.dc-atlas').tap(); await opened.waitFor();
  assert.equal((await state()).deck,'Quick Draw');
  assert.equal(downloads,2,'cached when reopened from the compass');
  await get('.da-follow').tap();
  assert.equal((await state()).matches,1);
  await get('.da-close').tap();
  assert.equal(await get('.deck-compass[open] .dc-search input').inputValue(),'Quick Draw');
  assert.equal(await page.evaluate(()=>document.activeElement?.className),'dc-atlas');
  await get('.dc-atlas').tap();
  await page.setViewportSize({width:1440,height:900});
  await get('.da-follow').click();
  await fit(1440,900);
  assert.equal(await get('.da-star:visible').count(),1);
  await shot('rare');
  await get('.da-pin').click();
  await get('.da-play').click();await get('.quickmatch[open]').waitFor();
  assert.equal(await page.locator('.deck-compass[open],.deck-atlas[open]').count(),0);
  const expected=['Quick Draw','Jeskai Striker','Prismari Artistry','Prismari Performance'];
  assert.deepEqual(await get('.qm-name b').allTextContents(),expected);
  await shot('lineup');
  await get('.qm-go').click();
  await page.waitForFunction(()=>window._ui?.pending?.q.type==='mulligan',null,{timeout:120000});
  const names=await page.evaluate(()=>[_ui.me.deckName,..._game.players.filter(p=>p!==_ui.me).map(p=>p.deckName)]);
  assert.equal(names[0],expected[0]);assert.deepEqual(names.sort(),expected.sort());
  await shot('game');
  assert.deepEqual(errors,[]);
  console.log('PASS 11 sizes, 2 center lengths, filters, focus return, link, keyboard, touch and real opening hand');
} catch(error) {
  const p=browser.contexts()[0]?.pages()[0];
  if(p)await p.screenshot({path:output+'/failure.png'}).catch(()=>{});
  console.error(errors);throw error;
} finally { await browser.close();server?.close(); }
