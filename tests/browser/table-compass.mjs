// Exercise the actual decision UI, an online arena projection, and a duel.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import express from 'express';

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../',import.meta.url));
const output = process.env.GAME_QA_OUTPUT || root+'output/table-compass';
const server = process.env.GAME_URL ? null : express()
  .get('/api/account', (_, res) => res.json({user:null}))
  .get('/api/ws', (_, res) => res.json({ok:true,tables:[]}))
  .use(express.static(process.env.GAME_BUILD ? root+'dist/web' : root)).listen(0,'127.0.0.1');
if (server) await once(server,'listening');
const base = process.env.GAME_URL || 'http://127.0.0.1:' + server.address().port;
await mkdir(output,{recursive:true});
const browser = await pw[process.env.ENGINE || 'chromium'].launch({headless:true});
const page = await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:900},hasTouch:true,reducedMotion:'reduce'});
page.setDefaultTimeout(15000);
const errors=[];
if (process.env.GAME_URL) await page.route('**/*', route => {
  const request = route.request(), url = new URL(request.url());
  if (url.origin === new URL(base).origin && ['GET','HEAD'].includes(request.method())) return route.continue();
  errors.push('Blocked '+request.method()+' '+url.pathname);
  return route.abort();
});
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

async function verifySearch() {
  const palette = page.locator('.commandpalette');
  const result = palette.locator('.commandresult[data-card-id]');
  const input = palette.locator('.commandsearch');
  const seat = palette.locator('.commandseat');
  const state = palette.locator('.commandstate');
  const sort = palette.locator('.commandsort');
  const cards = () => page.evaluate(() => JSON.parse(render_game_to_text()).playerTools.cardSearch);
  await press('v');
  await modal.locator('[data-seat="2"]').tap();
  await modal.locator('.tc-find').tap();
  assert.equal(await seat.inputValue(), '2');
  assert.equal(await result.count(), 9);
  await sort.selectOption('power');
  assert.match(await result.first().innerText(), /Riders of Gavony/);
  assert.match(await result.last().innerText(), /Sol Ring/);
  await shot('battlefield');
  await state.selectOption('tapped');
  assert.equal(await result.count(), 3);
  await input.fill('creature');
  assert.equal(await result.count(), 1);
  assert.match(await result.first().innerText(), /Humble Defector/);
  await result.first().tap();
  const sheet = page.locator('.cardinspectionoverlay');
  await sheet.locator('.cardinspectionresults').tap();
  assert.equal(await input.inputValue(), 'creature');
  assert.equal(await sort.inputValue(), 'power');
  assert.equal(await state.inputValue(), 'tapped');
  assert.equal(await seat.inputValue(), '2');
  assert.equal(await result.first().evaluate(el => el === document.activeElement), true);
  await page.evaluate(() => { _game.bf().find(c => c.name === 'Humble Defector' && c.tapped).tapped = false; _ui.render(); });
  await palette.locator('.commandempty').waitFor();
  assert.equal(await page.evaluate(() => document.querySelector('#game').inert), true);
  await state.selectOption('untapped');
  assert.equal(await result.count(), 3);
  await seat.selectOption('-1');
  assert.equal(await result.count(), 12);
  await palette.locator('.commandclear').tap();
  assert.equal(await result.count(), 28);
  await palette.locator('[data-scope="hand"]').tap();
  assert.equal(await result.count(), 6);
  await state.selectOption('playable');
  const advertised = await page.evaluate(() => {
    const q = _ui.pending.q;
    return new Set([...q.lands, ...q.casts.map(e => e.card)].filter(c => _ui.me.hand.includes(c))).size;
  });
  assert.equal(await result.count(), advertised);
  assert.ok(advertised >= 3);
  await shot('available');
  await palette.locator('.commandzone').selectOption('cards');
  assert.equal((await cards()).cards, 46);
  assert.equal(await result.count(), 40);
  await palette.locator('.commandnext').click();
  assert.equal(await result.count(), 6);
  const last = await result.last().getAttribute('data-card-id');
  await shot('page-two');
  await result.last().click();
  await sheet.locator('.cardinspectionresults').click();
  assert.equal((await cards()).page, 2);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.cardId), last);
  await palette.locator('.commandprev').tap();
  await input.fill('Swords to Plowshares');
  assert.equal(await result.count(), 0);
  await input.fill('Sol Ring');
  assert.equal(await result.count(), 5);
  await result.last().click();
  await sheet.waitFor();
  await page.evaluate(() => {
    const card = _ui.sheet.card;
    window.__inspected = card;
    card.zoneVersion++;
    _ui.render();
  });
  assert.equal(await sheet.count(), 0);
  await page.evaluate(() => {
    window.__inspected.zoneVersion--;
    const target = _game.players[2];
    _game.bf().find(c => c.name === 'Humble Defector' && c.ctrl === target).tapped = true;
    _ui.render();
  });
  assert.equal(await unanswered(), true);
  console.log('PASS Find by seat, status, power and play. Back restores filters and the second page. A new object closes the inspection.');
}

async function searchFits(width) {
  await modal.locator('.tc-find').tap();
  const palette = page.locator('.commandpalette');
  assert.equal(await palette.locator('.commandseat').inputValue(), '1');
  await palette.locator('.commandsort').selectOption('power');
  const check = async () => {
    const bad = await palette.evaluate(panel => {
      const elements = [...panel.querySelectorAll('button, input, select, .commandoptions, .commandfilters, .commandresults')];
      return elements.filter(el => {
        const r = el.getBoundingClientRect();
        return r.height && (r.left < -1 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1 ||
          el.matches('button, input, select') && r.height < 43);
      }).map(el => [el.className, el.clientWidth, el.scrollWidth, el.offsetHeight]);
    });
    assert.deepEqual(bad, [], 'Search controls at '+width+'px '+JSON.stringify(bad));
    const visible = await palette.locator('.commandresult').first().evaluate(el => {
      const box = el.getBoundingClientRect(), list = el.closest('.commandresults').getBoundingClientRect();
      return box.bottom <= Math.min(list.bottom, innerHeight) + 1 && box.top >= Math.max(0, list.top) - 1;
    });
    assert.equal(visible, true, 'A full result should be visible at '+width+'px');
  };
  await check();
  if ([320,390,568,810,1366].includes(width)) {
    await shot('find-'+width);
    const first = palette.locator('.commandresult[data-card-id]').first();
    await first.tap();
    await page.locator('.cardinspectionoverlay').waitFor();
    await shot('inspect-'+width);
    await page.locator('.cardinspectionresults').tap();
    await palette.locator('.commandzone').selectOption('cards');
    await check();
    await palette.locator('.commandnext').tap();
    await shot('all-'+width);
    await check();
    assert.equal(await palette.locator('.commandresult[data-card-id]').count(),6);
  }
  await palette.locator('.commandclose').tap();
  assert.equal(await unanswered(),true);
}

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
  const projected = await page.evaluate(() => {
    const game = new MTG.OnlineArenaView();
    game.update(JSON.parse(JSON.stringify(MTG.onlineArenaView(_game, _ui.me))), 0);
    const read = (g, who) => MTG.searchableCards(g, who).map(({text,seat,state,version,power}) => ({text,seat,state,version,power}));
    return [read(_game, _ui.me), read(game, game.viewer)];
  });
  assert.deepEqual(projected[0],projected[1]);
  assert.doesNotMatch(JSON.stringify(projected[1]),/swords to plowshares/i);
  console.log('PASS online projection has matching public metrics and searchable cards');
  await verifySearch();

  for(const [width,height] of [[320,568],[360,740],[390,844],[568,320],[600,880],[760,984],[810,390],[910,650],[1024,768],[1280,720],[1920,1080]]) {
    await page.setViewportSize({width,height});
    await page.waitForFunction(()=>document.querySelector('#game .arenaheader')?.offsetHeight);
    if (width<=390) {
      await page.locator('#game .ct-hero .zbtns').waitFor({state:'attached'});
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
    if ([320,360,390,568,810,1024,1920].includes(width)) await searchFits(width);
    else await modal.locator('.tc-back').tap();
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
