// Verify jumping from a light visitor recording into an independent Solo practice game.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import express from 'express';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../../',import.meta.url));
const output=process.env.REPLAY_PRACTICE_OUTPUT || root+'output/replay-practice';
await mkdir(output,{recursive:true});
const server=process.env.GAME_URL ? null : express()
  .get('/api/account',(_req,res)=>res.json({user:null}))
  .get('/api/ws',(_req,res)=>res.json({ok:true,serverTables:false}))
  .use(express.static(process.env.GAME_BUILD?root+'dist/web':root)).listen(0,'127.0.0.1');
if(server) await once(server,'listening');
const base=process.env.GAME_URL || 'http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const errors=[];
try {
  const page=await browser.newPage({viewport:{width:1440,height:900},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(25000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.accept());
  const writes=[];
  page.on('request',req=>{
    if(req.url().includes('/api/account') && req.method()!=='GET')writes.push(req.method());
  });
  const key='mtg-solo-recovery/v1/guest';
  const recovery=JSON.stringify({version:1,ownerId:'guest',revision:'kept',
    save:{schema:'commander-save/v1',mode:'solo',matchId:'practice-do-not-write',setup:{deck:'Quick Draw'},decisions:[]}});
  await page.addInitScript(({key,recovery})=>{
    localStorage.setItem('mtgOnboardingComplete','1');
    if(!sessionStorage.getItem('practice-test-primed')){
      sessionStorage.setItem('practice-test-primed','1');
      localStorage.setItem(key,recovery);
    }
  },{key,recovery});
  const get=s=>page.locator(s), match=get('.table-replay[open]'), jump=get('.tr-practice');
  const dialog=get('.turn-practice[open]'), turn=get('#tp-turn'), body=get('.tp-body');
  const seat=i=>get('.tp-seats [data-seat="'+i+'"]');
  const view=()=>page.evaluate(()=>JSON.parse(render_game_to_text()).turnPractice);
  const cold=()=>page.evaluate(()=>!MTG.DEFS && !window._game);
  const checkOwner=async()=>{
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),recovery);
    assert.deepEqual(writes,[]);
  };
  const shot=async name=>{
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('.turn-practice img,.threatmodal img')].map(el=>el.decode().catch(()=>{})));
    });
    await page.screenshot({path:output+'/'+name+'.png',animations:'disabled'});
  };
  let attempts=0;
  await page.route('**/assets/practice/*.json.gz',route=>
    ++attempts===1?route.fulfill({status:503,body:'Not ready'}):route.continue());
  const link='1.5.25.17.power.outgoing';
  await page.goto(base+'/?catalog=visitor&replay='+link);
  await match.waitFor();
  assert.equal(attempts,0);
  await jump.tap();
  await get('.tp-load button').waitFor();
  assert.ok(await cold());
  await get('.tp-load button').tap();
  await body.waitFor();
  assert.deepEqual(await view(),{deck:'Turtle Power',seat:3,after:25,next:'Scions & Spellcraft',count:26});
  assert.equal(await turn.inputValue(),'25');
  await get('.tp-next').tap();
  assert.equal(await turn.inputValue(),'26');
  assert.ok(await get('.tp-next').isDisabled());
  await seat(1).tap();
  await turn.selectOption('33');
  await seat(2).tap();
  assert.equal(await turn.inputValue(),'33');
  await seat(2).press('ArrowRight');
  assert.equal(await turn.inputValue(),'26');
  assert.match(await get('.tp-alert').innerText(),/was out.*26/);
  assert.ok(await seat(3).evaluate(el=>el===document.activeElement));
  await seat(3).press('ArrowDown');
  assert.equal((await view()).seat,0);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'detached'});
  assert.equal(await view(),null);
  assert.ok(await jump.evaluate(el=>el===document.activeElement));
  assert.equal(await page.evaluate(()=>MTG.tableCompassState().turn),25);
  await jump.tap();
  await body.waitFor();
  assert.ok(await cold());
  assert.equal((await view()).after,25);
  console.log('PASS optional archive load, retry, keyboard seat choice, elimination and focus');
  for(const [width,height] of [[320,568],[360,740],[390,844],[430,932],[568,320],[601,335],[780,400],
    [768,1024],[850,612],[1024,660],[1280,720],[1440,900]]){
    await page.setViewportSize({width,height});
    const issues=await dialog.evaluate(el=>{
      const problems=[];
      const bounds=el.getBoundingClientRect();
      if(bounds.top<-1 || bounds.bottom>innerHeight+1)problems.push('dialog height');
      for(const n of [el,el.querySelector('.tp-body'),el.querySelector('.tp-seats'),...el.querySelectorAll('button')]){
        if(n.clientWidth && n.scrollWidth>n.clientWidth+1)problems.push(n.className+' overflows');
      }
      for(const n of el.querySelectorAll('button,select')){
        const r=n.getBoundingClientRect();
        if(!r.width)continue;
        if(r.left<-1 || r.right>innerWidth+1 || r.width<42 || r.height<42)problems.push(n.className+' size');
      }
      const action=el.querySelector('.tp-start').getBoundingClientRect();
      const step=el.querySelector('#tp-turn').getBoundingClientRect();
      if(step.bottom>action.top+1)problems.push('turn selector below fold');
      return problems;
    });
    assert.deepEqual(issues,[],width+' × '+height+' '+issues);
    if([320,390,780,1440].includes(width))await shot('seats-'+width);
  }
  console.log('PASS 12 sizes, turn selector and Play button in reach');
  await checkOwner();
  assert.ok(await cold());
  const alert=get('.threatmodal');
  const wait=()=>page.waitForFunction(()=>window._ui?.pending?.q.type==='threatAlert',null,{timeout:120000});
  const snapshot=()=>page.evaluate(()=>({
    turn:_game.turnNo,seat:_ui.me.idx,deck:_ui.me.deckName,random:_game.rnd.state,
    hand:_ui.me.hand.map(c=>[c.iid,c.name]),upcoming:_ui.me.library.map(c=>c.iid),
    practice:_ui.turnPractice,recorded:MTG.activeAccountMatch.decisions.length,
    setup:MTG.activeAccountMatch.setup,status:_ui.accountSaveStatus.text,solo:!!_ui.soloAdventure,
    opponents:_game.players.filter(p=>p.isAI).map(p=>p.deckName),
    face:_ui.pending?.q?.spellFace?.name,
  }));
  await get('.tp-start').tap();
  await wait();
  const first=await snapshot();
  assert.equal(first.turn,26);
  assert.deepEqual(first.practice,{turn:26,link});
  assert.deepEqual(first.opponents,['The Fantastic Four','Scions & Spellcraft','Wakanda Forever']);
  assert.equal(first.deck,'Turtle Power');
  assert.equal(first.seat,3);
  assert.equal(first.hand.length,7);
  assert.equal(first.solo,false);
  assert.equal(first.recorded,0);
  assert.equal(first.setup,null);
  assert.equal(first.status,'Practice · saving disabled');
  assert.equal(first.face,'Swift End');
  assert.match(await get('.threatinfo').innerText(),/Swift End[\s\S]*Adventure[\s\S]*Michelangelo[\s\S]*Destroy target/);
  await shot('first-response');
  await checkOwner();
  const hold=async()=>{
    await alert.getByRole('button',{name:/HOLD/}).tap();
    await page.waitForFunction(()=>window._ui?.pending?.q?.type==='priority'||window._ui?.react,null,{timeout:60000});
    await get('.menubutton:visible').first().tap();
    await get('.practice-retry').waitFor();
    assert.ok(await get('.practice-retry').isEnabled());
  };
  await hold();
  await shot('retry');
  await get('.practice-retry').tap();
  await wait();
  assert.deepEqual(await snapshot(),first);
  await checkOwner();
  await hold();
  await get('.practice-exit').tap();
  await match.waitFor();
  const restored=await page.evaluate(()=>MTG.tableCompassState());
  assert.equal(restored.turn,25);
  assert.equal(restored.selected,3);
  assert.equal(restored.metric,'power');
  assert.equal(restored.panel,'outgoing');
  assert.ok(await cold());
  await checkOwner();
  assert.deepEqual(errors,[]);
  console.log('PASS practice entry, real threat, HOLD, exact retry, original recording with saved view and recovery unchanged');
  // A long run can be cancelled without even attaching a human controller.
  await page.setViewportSize({width:390,height:844});
  await page.goto(base+'/?catalog=visitor&replay=1.16.60.61.power.army');
  await jump.tap();
  await body.waitFor();
  assert.equal((await view()).after,60);
  await get('.tp-start').tap();
  await get('.tp-restore progress:visible').waitFor({timeout:90000});
  await get('.tp-restore button').tap();
  await match.waitFor();
  assert.equal(await page.evaluate(()=>MTG.tableCompassState().turn),60);
  assert.ok(await cold());
  await checkOwner();
  console.log('PASS cancelling a long reconstruction returns directly to the public recording');

  await page.setViewportSize({width:1440,height:900});
  const endgame='1.5.35.19.power.incoming';
  await page.goto(base+'/?catalog=visitor&replay='+endgame);
  await jump.tap();
  await body.waitFor();
  assert.equal((await view()).after,35);
  const practiceStart=async()=>{
    await page.waitForFunction(()=>window._game?.turnNo===36 && !window._game.gameOver,null,{timeout:120000});
    const info=await page.evaluate(()=>{
      const {turn,seat,frames}=MTG.practiceComparison(_game);
      _game.speedFactor=0;
      return {turn,seat,from:frames[0].actual.turn,
        complete:frames.at(-1).complete,hidden:frames.at(-1).record===null,
        exited:MTG.tableStandings(_game).filter(r=>r.player.lost).map(r=>r.turn).sort()};
    });
    assert.deepEqual(info,{turn:35,seat:1,from:35,complete:false,hidden:true,exited:[27,34]});
  };
  await get('.tp-start').tap();
  await practiceStart();
  const clickIf=async selector=>{
    const el=get(selector).first();
    if(!await el.count())return false;
    try {await el.click({timeout:1000});return true;} catch {return false;}
  };
  const recap=get('.matchrecap');
  for(let i=0;i<125 && !await recap.count();i++){
    if(await clickIf('[data-testid="confirm-combat-battlefield"]:not(:disabled):visible'))continue;
    if(await clickIf('.actionstage .pbtn.primary:visible,.reveal .pbtn.primary:visible'))continue;
    if(await clickIf('.modal .pbtn.primary:not(:disabled):visible'))continue;
    if(await clickIf('.modal .pbtn:not(:disabled):visible'))continue;
    if(await clickIf('.promptbar .pbtn.primary:not(:disabled):visible'))continue;
    if(await clickIf('.resolutionrecapproceed:visible'))continue;
    await page.keyboard.press('Space');
    await page.waitForTimeout(90);
  }
  await recap.waitFor();
  assert.match(await recap.locator('.recaptitle').innerText(),/PRACTICE/);
  assert.equal(await get('.effectcalloutlayer').count(),0);
  assert.deepEqual(await recap.locator('.recapstandings i').allTextContents(),['1','2','3','4']);
  assert.equal(await page.evaluate(()=>!!(_ui.soloRewards || _ui.soloAdventure || MTG.activeAccountMatch.setup)),false);
  await checkOwner();
  await shot('practice-result');
  await recap.getByRole('button',{name:'Compare runs'}).tap();
  const graph=get('.practice-trends'),bar=graph.locator('input');
  await graph.waitFor();
  assert.equal(await bar.getAttribute('max'),'1');
  assert.equal(await graph.locator('.trends-pair b').count(),2);
  assert.match(await graph.locator('.trends-pair').innerText(),/Scions & Spellcraft/);
  assert.equal(await graph.locator('.trends-chart path[stroke="#ffd291"]').count(),1);
  for(const [width,height] of [[1440,900],[780,400],[390,844],[320,568]]){
    await page.setViewportSize({width,height});
    assert.ok(await graph.evaluate(el=>[el,el.querySelector('section')].every(n=>n.scrollWidth<=n.clientWidth+1)));
    await shot('compare-'+width);
  }
  await graph.getByRole('button',{name:'Creatures',exact:true}).tap();
  await graph.locator('.trends-player').first().tap();
  assert.match(await graph.locator('.trends-pair').textContent(),/The Fantastic Four/);
  await bar.press('Home');
  assert.match(await graph.locator('.trends-pair').textContent(),/Starting position/);
  await graph.locator('.trends-compare').tap();
  assert.equal(await bar.getAttribute('max'),'35');
  await page.keyboard.press('Escape');
  await graph.waitFor({state:'detached'});
  await page.setViewportSize({width:1440,height:900});
  await recap.getByRole('button',{name:'Retry turn 36'}).tap();
  await practiceStart();
  await checkOwner();
  assert.deepEqual(errors,[]);
  console.log('PASS delayed triggers, final turn, standings, comparison without spoilers, recap retry and no save writes');

} finally {
  await browser.close();
  server?.close();
}
