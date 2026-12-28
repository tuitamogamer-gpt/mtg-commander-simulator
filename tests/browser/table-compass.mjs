// Exercise the actual decision UI, an online arena projection, and a duel.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import express from 'express';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../',import.meta.url));
const output = process.env.GAME_QA_OUTPUT || root+'output/table-compass';
const server = process.env.GAME_URL ? null : express()
  .get('/api/account', (_, res) => res.json({user:null}))
  .get('/api/ws', (_, res) => res.json({ok:true,tables:[]}))
  .use(express.static(process.env.GAME_BUILD ? root+'dist/web' : root)).listen(0,'127.0.0.1');
if (server) await once(server,'listening');
const base = process.env.GAME_URL || 'http://127.0.0.1:' + server.address().port;
await mkdir(output,{recursive:true});
const browser = await chromium.launch({headless:true});
const page = await browser.newPage({viewport:{width:1440,height:900},hasTouch:true,reducedMotion:'reduce'});
page.setDefaultTimeout(15000);
const errors=[];
page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
page.on('response',r=>{if(r.status()>=400 && r.url().includes('/assets/'))errors.push(r.url());});
await page.addInitScript(()=>{
  localStorage.setItem('mtgOnboardingComplete','1');
  localStorage.setItem('mtgReducedMotion','1');
});
const modal = page.locator('.table-compass[open]');
const info = () => page.evaluate(()=>JSON.parse(render_game_to_text()).tableCompass);
const press = key => page.keyboard.press(key);
const shot = async name => {
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all(Array.from(document.querySelectorAll('.tc-portrait img[src]')).map(i=>i.decode().catch(()=>{})));
  });
  await page.screenshot({path:output+'/'+name+'.png',animations:'disabled'});
};
async function arrange(n=4,standard=false) {
  await page.goto(base+'/?catalog=visitor');
  await page.locator('[data-menu-action="solo"]').first().click();
  await page.locator('.deckentry:visible').first().waitFor({timeout:120000});
  await page.evaluate(({n,standard})=>{
    const oldRoot = document.querySelector('#game');
    oldRoot.replaceWith(oldRoot.cloneNode(false));
    document.querySelector('#setup').style.display='none';
    document.body.classList.add('game-active');
    const game = new MTG.Game({seed:9975,paced:false});
    if (standard) game.format='standard';
    const decks=['Quick Draw','Elven Council','Squirreled Away','Temur Roar'];
    const players=['You','AI Dragon','AI Wolf','AI Raven'].slice(0,n).map((name,i)=>
      game.addPlayer(name,{name:decks[i]}, {decide:async()=>[]}, i>0));
    const [you] = players, ui = new MTG.UI();
    ui.game=game; ui.me=you; ui.commandTableView='table'; you.controller=ui.controllerFor(you);
    game.turnPlayer=you; game.turnNo=8; game.phase='main1'; game.step='main';
    window._game=game; window._ui=ui;
    const put = (name,owner,zone='battlefield')=>{
      const def=MTG.DEFS[name];
      if (!def) throw Error(name);
      const card = new MTG.CardInst(def,owner);
      card.ctrl=owner; card.zone=zone; card.sick=false;
      if (zone==='battlefield') game.battlefield.push(card);
      else owner[zone].push(card);
      return card;
    };
    for (const [i,p] of players.entries()) {
      p.onlineSeat=i;
      if (!standard) p.commanders=[put(MTG.DECKS[decks[i]].commander,p,'command')];
      p.life=standard?20-i*2:[32,37,28,24][i];
      put('Riders of Gavony',p).counters['+1/+1']=i+1;
      put('Humble Defector',p).tapped=i===2;
      put('Stormcatch Mentor',p);
      for (const name of ['Island','Forest','Mountain','Island','Forest']) put(name,p).tapped=name==='Forest';
      put('Sol Ring',p);
      if (i>0) {
        put('Swords to Plowshares',p,'hand');
        if (!standard) you.commanderDamage[p.commanders[0].iid]=[0,7,18,2][i];
      }
    }
    if (!standard) players[1].commanderDamage[you.commanders[0].iid]=12;
    if (n===4) you.poison=3;
    for (const name of ['Counterspell','Beast Within','Sol Ring','Island','Forest','Mountain']) put(name,you,'hand');
    game.recalc();
    window.__answered=null;
    void you.controller.decide(game,{type:'main',player:you,phase:game.phase,casts:game.castableList(you),acts:[],lands:you.hand.filter(c=>c.is('Land'))})
      .then(answer=>{window.__answered=answer;});
    window.__question=ui.pending;
    ui.render();
  },{n,standard});
  await page.locator('#game .tc-open').waitFor({state:'attached'});
}
function unanswered() {
  return page.evaluate(()=>_ui.pending === __question && __answered === null && !_ui.holdNext && !_ui.renderError);
}
const fits = async width => {
  const issues=await modal.evaluate(dlg=>{
    const list=[];
    const box=dlg.getBoundingClientRect();
    if (box.left < -1 || box.right > innerWidth + 1 || box.top < -1 || box.bottom > innerHeight+1)list.push('viewport');
    for (const el of dlg.querySelectorAll('header,footer,.tc-body,.tc-report,.tc-options,button')) {
      const r=el.getBoundingClientRect();
      if (r.width && (r.left<box.left-1 || r.right>box.right+1 || el.clientWidth+1<el.scrollWidth)) list.push(el.className || el.outerHTML.slice(0,100));
    }
    return list;
  });
  assert.deepEqual(issues,[],width+'px layout');
};
try {
  await arrange();
  await shot('board');
  await page.locator('.tc-open').click();
  await modal.waitFor();
  await shot('compass');
  let view=await info();
  assert.equal(view.selected,0);
  assert.equal(view.seats[0].incoming[0].total,18);
  assert.equal(view.seats[0].poison,3);
  assert.equal(view.seats[0].openLands,3);
  assert.doesNotMatch(await modal.innerText(),/Swords to Plowshares/);
  await press('ArrowRight');
  assert.equal((await info()).selected,1);
  await press('ArrowLeft');
  await modal.locator('[data-panel="outgoing"]').tap();
  assert.match(await modal.locator('.tc-list').innerText(),/12 \/ 21/);
  await modal.locator('[data-measure="power"]').tap();
  await modal.locator('[data-seat="2"]').tap();
  assert.equal((await info()).seats[2].untapped,2);
  await modal.locator('[data-panel="army"]').tap();
  await shot('power');
  await press('p'); await press('r'); await press('Control+k');
  assert.equal(await unanswered(),true);
  assert.equal(await page.locator('.commandpalette,.quickmenuov').count(),0);
  await page.evaluate(()=>{_game.players[2].life-=9;_ui.render();});
  assert.equal((await info()).seats[2].life,19);
  await modal.locator('.tc-creature').first().tap();
  await modal.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>_ui.sheet.card.name),'Riders of Gavony');
  await press('Escape');
  await press('v'); await modal.waitFor();
  await press('v'); await modal.waitFor({state:'hidden'});
  assert.equal(await unanswered(),true);
  console.log('PASS live board updates, public cards, damage, shortcuts and decision isolation');
  const same=await page.evaluate(()=>{
    const publicBoard=JSON.parse(JSON.stringify(MTG.onlineArenaView(_game,_ui.me)));
    const game=new MTG.OnlineArenaView();
    game.update(publicBoard,0);
    const a=MTG.tableCompassSnapshot(_game,_ui.me);
    const b=MTG.tableCompassSnapshot(game,game.viewer);
    return [a,b];
  });
  assert.deepEqual(same[0],same[1]);
  console.log('PASS online projection has matching public metrics');

  for(const [width,height] of [[320,568],[360,740],[390,844],[568,320],[600,880],[760,984],[810,390],[910,650],[1024,768],[1280,720],[1920,1080]]) {
    await page.setViewportSize({width,height});
    await page.waitForFunction(()=>document.querySelector('#game .arenaheader')?.offsetHeight);
    if (width<=390) {
      const collision=await page.evaluate(()=>{
        const hero=document.querySelector('.ct-hero');
        const zones=hero.querySelector('.zbtns').getBoundingClientRect();
        const badge=hero.querySelector('.ct-turn-badge').getBoundingClientRect();
        const poison=hero.querySelector('.poisonbadge').getBoundingClientRect();
        return zones.right>innerWidth || badge.right>zones.left || poison.bottom>zones.top;
      });
      assert.equal(collision,false,width+'px zones remain accessible with poison counters');
    }
    await shot('board-'+width);
    if (width<370) {
      await page.locator('.menubutton').tap();
      await page.locator('.quickmenuitem').filter({hasText:'Table compass'}).first().tap();
    } else {
      await page.locator('.tc-open').tap();
    }
    await modal.waitFor();
    await shot('compass-'+width);
    await fits(width);
    if(width>=560 && height<=500) {
      const visible=await modal.evaluate(dlg=>{
        const body=dlg.querySelector('.tc-body').getBoundingClientRect();
        return Array.from(dlg.querySelectorAll('.tc-seat,[data-measure]')).every(btn=>{
          const r=btn.getBoundingClientRect();
          return r.top>=body.top-1 && r.bottom<=body.bottom+1;
        });
      });
      assert.equal(visible,true,'all seats and metrics fit '+width+'px landscape');
    }
    await modal.locator('[data-seat="1"]').tap();
    assert.equal((await info()).selected,1);
    await modal.locator('.tc-back').tap();
    assert.equal(await unanswered(),true);
  }
  console.log('PASS narrow menu, touch and 320–1920px layouts');
  await page.setViewportSize({width:1366,height:768});
  await press('Control+k');
  await page.locator('.commandsearch').fill('Table compass');
  await page.locator('[data-command="compass"]').click();
  await modal.locator('.tc-timeline').click();
  await page.locator('.match-trends[open]').waitFor();
  await press('Escape');
  assert.equal(await unanswered(),true);
  await arrange(3);
  await page.locator('.tc-open').click();
  await shot('three');
  assert.equal(await modal.locator('.tc-seat').count(),3);
  await page.evaluate(()=>{_ui.me=_game.players[1];_ui.render();});
  await modal.waitFor({state:'hidden'});
  await arrange(2,true);
  await page.locator('.tc-open').click();
  await shot('duel');
  assert.equal((await info()).standard,true);
  assert.equal((await info()).panel,'army');
  assert.equal(await modal.locator('.tc-panels').isVisible(),false);
  assert.equal(await modal.locator('.tc-seat').count(),2);
  await page.evaluate(()=>_ui.disposeStandardTable());
  await modal.waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('PASS search, timeline, seat changes, three players and Standard');
} finally {
  await browser.close();
  server?.close();
}
