// Run against source or the static release. No engine staging or injected
// answers: both attempts below use the visible legal plays and pass buttons.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import express from 'express';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../../',import.meta.url));
const output=process.env.TURN_TRIALS_OUTPUT || root+'output/turn-trials';
await mkdir(output,{recursive:true});
const server=process.env.GAME_URL?null:express()
  .get('/api/account',(_req,res)=>res.json({user:null}))
  .get('/api/ws',(_req,res)=>res.json({ok:true,serverTables:false}))
  .use(express.static(process.env.GAME_BUILD?root+'dist/web':root)).listen(0,'127.0.0.1');
if(server)await once(server,'listening');
const base=process.env.GAME_URL||'http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const problems=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:900},hasTouch:true,reducedMotion:'reduce',
    permissions:['clipboard-read','clipboard-write']});
  page.setDefaultTimeout(30000);
  page.on('pageerror',error=>problems.push(error.message));
  const requests=[];
  const key='mtg-solo-recovery/v1/guest';
  await page.addInitScript(key=>{
    localStorage.setItem('mtgOnboardingComplete','1');
    if(!sessionStorage.getItem('trial-tests')){
      localStorage.setItem(key,JSON.stringify({version:1,revision:'kept',ownerId:'guest',save:{
        schema:'commander-save/v1',mode:'solo',matchId:'existing',setup:{deck:'Quick Draw'},decisions:[]}}));
      sessionStorage.setItem('trial-tests',localStorage.getItem(key));
    }
  },key);
  page.on('request',req=>{
    requests.push(req.url());
    if(req.url().includes('/api/account') && req.method()!=='GET')problems.push('Account write');
  });
  const get=s=>page.locator(s);
  const shot=async name=>{
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:output+'/'+name+'.png',animations:'disabled'});
  };
  const ready=()=>get('.tt-picker .tt-start:enabled').waitFor();
  const saved=()=>page.evaluate(key=>sessionStorage.getItem('trial-tests')===localStorage.getItem(key),key);
  const state=()=>page.evaluate(()=>JSON.parse(render_game_to_text()).trial);
  const cold=()=>page.evaluate(()=>!window._game && !MTG.DEFS);
  await page.goto(base+'/?catalog=visitor');
  const invite=get('.tt-invite');
  await invite.evaluate(el=>el.scrollIntoView({block:'center'}));
  assert.ok(!requests.some(url=>url.includes('turn-trials.json')));
  await invite.locator('img').evaluate(img=>img.decode());
  await shot('entry');
  let attempts=0;
  await page.route('**/assets/menu/turn-trials.json',route=>++attempts===1?
    route.fulfill({status:503,body:'Try again'}):route.continue());
  await invite.click();
  await get('.tt-warning button').click();
  await ready();
  assert.equal((await state()).available,180);
  assert.ok(await cold());
  await page.keyboard.press('Escape');
  assert.equal(await invite.evaluate(el=>el===document.activeElement),true);
  const url=base+'/?catalog=visitor&practice=turns&trial=Turtle+Power';
  await page.goto(url);
  await ready();
  assert.doesNotMatch(page.url(),/practice=|trial=/);
  assert.equal((await state()).deck,'Turtle Power');
  assert.equal((await state()).kind,'commander');
  await get('.tt-copy').tap();
  await get('.tt-note').filter({hasText:'copied'}).waitFor();
  const copied=new URL(await page.evaluate(()=>navigator.clipboard.readText()));
  assert.equal(copied.search,'?practice=turns&trial=Turtle+Power');
  for(const [width,height] of [[1440,900],[1120,720],[967,720],[780,660],[760,730],[430,932],[390,844],
    [360,720],[320,568],[720,360],[568,320],[1024,660]]){
    await page.setViewportSize({width,height});
    const checks=await get('.tt-picker').evaluate(dlg=>{
      const errors=[];
      for(const el of [dlg,...dlg.querySelectorAll('button,select,.tt-content,.tt-sheet,.tt-task,footer,.tt-seats')]){
        if(!el.offsetWidth)continue;
        if(el.scrollWidth>el.clientWidth+2)errors.push(el.className+' overflows');
      }
      const bounds=dlg.getBoundingClientRect(),action=dlg.querySelector('.tt-start').getBoundingClientRect();
      if(bounds.top<-1 || bounds.bottom>innerHeight+1)errors.push('dialog height');
      if(action.bottom>bounds.bottom+1||action.height<40||action.width<90)errors.push('button');
      return errors;
    });
    assert.deepEqual(checks,[],width+' × '+height+' '+checks);
    if([1440,390,320].includes(width))await shot('picker-'+width);
  }
  assert.ok(!requests.some(url=>url.includes('/assets/practice/')));
  assert.ok(await cold());
  const goal=get('select[aria-label=Goal]'),query=get('.tt-filters input');
  await goal.selectOption('commander');
  assert.equal((await state()).available,33);
  await query.fill('no such deck 232333');
  assert.equal((await state()).available,0);
  assert.equal(await get('.tt-picker .tt-start').isDisabled(),true);
  await get('.tt-reset').click();
  await ready();
  await page.setViewportSize({width:390,height:844});
  await get('.tt-browse').tap();
  await query.fill('Angels: They');
  assert.equal((await state()).available,1);
  await get('.tt-list [data-index="166"]').tap();
  await ready();
  await shot('long-title');
  await get('.tt-browse').tap();
  await query.fill('');
  await goal.selectOption('life');
  await shot('search');
  await page.keyboard.press('Escape');
  assert.equal(await get('.tt-browse').isVisible(),true);
  await page.keyboard.press('Escape');
  assert.ok(await saved());
  console.log('PASS cold library, recovery, two devices, search, 12 sizes, copy link, keyboard and touch');

  await page.setViewportSize({width:1440,height:900});
  await page.goto(base+'/?catalog=visitor&practice=turns&trial=Blight+Curse');
  await ready();
  await get('.tt-picker .tt-start').click();
  const waitMain=async()=>{
    await page.waitForFunction(()=>window._ui?.pending?.q?.type==='main' &&
      window._game?.phase==='main1',null,{timeout:90000});
    await page.evaluate(()=>{_game.speedFactor=0;});
  };
  await waitMain();
  const position=()=>page.evaluate(()=>({random:_game.rnd.state,seat:_ui.me.idx,hand:_ui.me.hand.map(c=>c.iid),
    library:_ui.me.library.map(c=>c.iid),recorded:MTG.activeAccountMatch.decisions.length,
    setup:MTG.activeAccountMatch.setup,turn:_game.turnNo}));
  const initial=await position();
  assert.equal(initial.turn,15);
  assert.equal(initial.recorded,0);
  assert.equal(initial.setup,null);
  await get('.tt-hud').click();
  await get('.tt-line summary').click();
  await get('.tt-line li').first().waitFor();
  assert.deepEqual(await get('.tt-line li').allTextContents(),['Play Swamp','Cast Dusk Urchins']);
  await shot('example');
  await page.keyboard.press('Escape');
  await get('.tt-result').waitFor({state:'detached'});
  assert.deepEqual(await position(),initial);
  const play=async name=>{
    await get('.plays-open:visible').first().click();
    await get('.plays-inspect').filter({hasText:name}).first().locator('..').locator('.plays-action').first().click();
    await page.waitForFunction(n=>!_ui.me.hand.some(c=>c.name===n),name);
  };
  const finish=async()=>{
    for(let i=0;i<64;i++){
      if(await get('.tt-result[open]').count())return;
      const b=page.getByRole('button',{name:/^(Continue|End turn|Pass|Proceed|No attacks|No blocks|Resolve|Skip|OK|Auto-pay|Done|Decline|Keep|Confirm|Pay |Accept|No\b)/i}).filter({visible:true}).first();
      if(await b.count())await b.click({timeout:1000}).catch(()=>{});
      await page.waitForTimeout(175);
    }
    throw Error('Turn did not finish. Pending '+await page.evaluate(()=>_ui.pending?.q?.type));
  };
  await play('Swamp');
  await finish();
  assert.equal((await state()).solved,false);
  assert.equal((await state()).complete,true);
  assert.match(await get('#tt-review').innerText(),/missed/);
  await shot('missed');
  await get('.tt-result .tt-retry').click();
  await waitMain();
  assert.deepEqual(await position(),initial);
  await play('Swamp');
  await waitMain();
  await play('Dusk Urchins');
  await finish();
  assert.equal((await state()).solved,true);
  assert.equal((await state()).actual,1);
  assert.equal((await position()).turn,15);
  await shot('solved');
  await page.setViewportSize({width:320,height:568});
  await get('.tt-line summary').click();
  await shot('solved-320');
  await get('.tt-result .tt-start').tap();
  await page.waitForFunction(()=>_game.turnNo>=16);
  assert.equal(await get('.tt-hud').count(),0);
  assert.ok(await saved());
  await page.goto(base+'/?catalog=visitor&practice=turns');
  await ready();
  assert.equal((await state()).solved,1);
  await get('.tt-browse').tap();
  await get('select[aria-label=Progress]').selectOption('done');
  assert.equal((await state()).available,1);
  assert.equal((await state()).deck,'Blight Curse');
  console.log('PASS exact retry, missed and solved objectives, continuing from cleanup and local progress');
  await page.goto(url);
  await ready();
  await get('.tt-picker .tt-start').tap();
  await waitMain();
  for(const [width,height] of [[320,568],[390,844],[1440,900]]){
    await page.setViewportSize({width,height});
    const target=get(width<=390?'.ct-seat.tt-marked':'.opphead.tt-marked');
    await target.waitFor();
    assert.equal(await target.count(),1);
    assert.ok((await get('.tt-hud').boundingBox()).height>=32);
    await shot('target-'+width);
  }
  await get('.tt-hud').click();
  assert.match(await get('.tt-result .tt-note').innerText(),/AI Raven plays Wakanda Forever/);
  assert.ok(await saved());
  assert.deepEqual(problems,[]);
  console.log('PASS visible rival and commander objective on the actual board without account writes');
}finally{
  await browser.close();
  server?.close();
}
