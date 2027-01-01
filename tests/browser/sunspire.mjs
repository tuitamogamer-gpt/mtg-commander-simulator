// The illustration shares the board's footprint, but never owns game actions.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {openSoloDeckPicker, soloApp} from './helpers/solo-app.mjs';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fixture = await readFile(new URL('./fixtures/populated-resource-board.js',import.meta.url),'utf8');
const server = process.env.GAME_URL ? null : soloApp().listen(0,'127.0.0.1');
if (server) await once(server,'listening');
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  await page.addInitScript(() => {
    localStorage.setItem('mtgOnboardingComplete','1');
    localStorage.setItem('mtgPlayerPreferences',JSON.stringify({boardCards:'artwork',quickPlayLands:true}));
  });
  await page.goto((process.env.GAME_URL || 'http://127.0.0.1:'+server.address().port)+'/?catalog=visitor');
  await openSoloDeckPicker(page);
  await page.addScriptTag({content:fixture});
  await page.evaluate(() => {
    window.initialDecision = _ui.pending;
    _ui.selectPlaymat('sunspire',95);
    _ui.render();
  });
  const visible = selector => page.locator(selector+':visible').count();
  const hitTest = async (selector, scroll = false) => page.locator(selector).evaluateAll((items, allowScroll) => {
    if (!items.length) return ['missing'];
    return items.filter(el => {
      if (allowScroll) el.scrollIntoView({block:'nearest',inline:'nearest'});
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      return !hit || !el.contains(hit);
    }).map(el => el.dataset.iid || el.className);
  },scroll);
  const resize = async (width,height) => {
    await page.setViewportSize({width,height});
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  };
  assert.equal(await visible('.opprow'),3);
  assert.equal(await visible('.sunspire-field'),0);
  assert.ok(await page.locator('.myboard').evaluate(el=>getComputedStyle(el).backgroundImage.includes('sunspire-canopy.webp')));
  assert.ok(await page.locator('.melife').evaluate(el=>getComputedStyle(el,'::before').backgroundImage.includes('sunspire-life.svg')));
  for (const [width,height] of [[912,1024],[1030,823],[1280,720]]) {
    await resize(width,height);
    assert.equal(await visible('.hand .hcard'),7);
    assert.deepEqual(await hitTest('.hand .hcard'),[],width+'px four-seat hand');
    assert.ok(await page.locator('.ct-hand-cards .hand').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  await page.getByRole('button',{name:'Focus',exact:true}).click();
  await page.mouse.move(1,1);
  assert.equal(await visible('.sunspire-landscape'),3);
  assert.equal(await visible('.sunspire-leader'),2);
  assert.equal(await visible('.sunspire-fan span'),4);
  assert.equal(await page.locator('.sunspire-fan [data-cname], .sunspire-fan img').count(),0);
  assert.equal(await page.locator('.sunspire-field').evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  await page.locator('.hand .hcard').first().hover();
  await page.locator('#hoverprev.sunspire-peek').waitFor();
  assert.equal(await visible('.sunspire-leader'),0);
  assert.ok(await page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const preview = box('#hoverprev'), rail = box('.ct-decision-rail');
    return preview.left >= rail.left-1 && preview.right <= rail.right+1 && preview.bottom <= box('.promptbar').top;
  }));
  await page.mouse.move(1,1);
  for (const side of [0,1]) {
    const leader = page.locator('.sunspire-leader').nth(side);
    const label = await leader.getAttribute('aria-label');
    await leader.click({position:{x:30,y:60}});
    await page.locator('.sheet').waitFor();
    assert.ok(label.includes(await page.evaluate(()=>_ui.sheet.card.name)));
    await page.locator('.sheet button[aria-label="Close card details"]').click();
    assert.ok(await page.evaluate(() => _ui.pending === initialDecision));
  }

  // A two-seat game also uses the shared field in Table view.
  await page.evaluate(() => {
    _game.players.slice(2).forEach(player => {player.lost=true;});
    _ui.commandTableView = 'table';
    _ui.pending.q.lands = _ui.me.hand.filter(card => card.is('Land'));
    _ui.render();
  });
  await page.mouse.move(1,1);
  for (const [w,h] of [[1080,620],[1280,720],[1920,1080]]) {
    await resize(w,h);
    assert.equal(await visible('.sunspire-landscape'),3);
    assert.equal(await visible('.hand .hcard'),7);
    for (const selector of ['.hand .hcard','.quick-land-play','.plays-open','.promptbar .primary']) {
      assert.deepEqual(await hitTest(selector),[],w+'px '+selector+' is reachable');
    }
    assert.deepEqual(await hitTest('.boardlanecards .mini',true),[],w+'px board cards');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && _ui.pending === initialDecision));
  }
  console.log('PASS four seats, Focus, private card backs, hover, both commanders, crowded lanes and seven hand cards');

  await page.evaluate(() => document.body.classList.add('high-contrast'));
  assert.equal(await visible('.sunspire-field'),0);
  assert.equal(await visible('.ct-playmat'),0);
  await page.evaluate(() => document.body.classList.remove('high-contrast'));
  for (const [w,h] of [[1280,600],[1024,768],[390,844]]) {
    await resize(w,h);
    assert.equal(await visible('.sunspire-field'),0);
    assert.ok(await page.evaluate(() => _ui.pending === initialDecision));
  }
  await resize(1280,720);
  await page.locator('.sunspire-field').waitFor();
  await page.evaluate(() => {
    const candidates = _game.bf().filter(card => !card.ctrl.lost && card.is('Land'));
    window.landCount = candidates.length;
    void _ui.me.controller.decide(_game,{type:'chooseTargets',player:_ui.me,prompt:'Choose a land',spec:{what:'land'},
      candidates,min:1,max:1,src:_ui.me.hand[0],cancelable:true});
  });
  await page.locator('.ct-decision-rail.has-targets').waitFor();
  assert.equal(await visible('.sunspire-pair'),0);
  assert.ok(await page.locator('.targetpromptbody .targetinstruction').evaluate(el=>el.clientWidth>160));
  assert.equal(await page.locator('.sunspire-source').getAttribute('data-cname'),await page.evaluate(()=>_ui.me.hand[0].name));
  assert.deepEqual(await hitTest('.targetpromptactions button'),[]);
  const lands = '.targetable[data-iid]';
  assert.equal(await visible(lands),await page.evaluate(() => landCount));
  assert.deepEqual(await hitTest(lands,true),[]);
  console.log('PASS high contrast, compact layouts and all land targets');

  await page.evaluate(() => {
    const ctrl = _game.players[1], target = _game.bf().find(card=>card.ctrl===_ui.me && card.name==='Sol Ring');
    const card = new MTG.CardInst(MTG.DEFS['Beast Within'],ctrl);
    card.zone = 'stack';
    _game.stack.push({kind:'spell',name:card.name,ctrl,card,targets:[[target]],castOpts:{}});
    _ui.prioMode = 'off';
    void _ui.me.controller.decide(_game,{type:'priority',player:_ui.me,casts:[],acts:[]});
  });
  await page.locator('.ct-review-toggle').waitFor();
  assert.equal(await visible('.sunspire-pair'),0);
  assert.deepEqual(await hitTest('.actionstage .primary'),[]);
  assert.equal(await visible('.sunspire-matchup'),1);
  const reviewTarget = page.locator('.sunspire-matchup .stackflowtarget img');
  assert.equal(await reviewTarget.getAttribute('data-cname'),'Sol Ring');
  for (const [width,height] of [[1280,720],[1920,1080],[1536,864]]) {
    await resize(width,height);
    await page.locator('.ct-spell-target').first().scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const trace = document.querySelector('.sunspire-link path');
      if (!trace) return false;
      const tip = trace.getPointAtLength(trace.getTotalLength()).matrixTransform(trace.getScreenCTM());
      const card = document.querySelector('.ct-spell-target').getBoundingClientRect();
      return getComputedStyle(trace).pointerEvents === 'none' &&
        Math.abs(tip.x-card.right-3)<1 && tip.y>card.top && tip.y<card.bottom;
    },null,{timeout:3000});
    assert.ok(await reviewTarget.evaluate(el=>{
      const box = el.getBoundingClientRect();
      const spell = document.querySelector('.actionstageart').getBoundingClientRect();
      const buttons = document.querySelector('.actionstagebuttons').getBoundingClientRect();
      return box.left < spell.left && box.right < spell.right && box.bottom < buttons.top &&
        getComputedStyle(document.querySelector('.sunspire-link path:nth-child(2)')).animationName === 'none';
    }));
  }
  await reviewTarget.hover({position:{x:25,y:60}});
  await page.locator('#hoverprev:visible').waitFor();
  await page.mouse.move(1,1);
  // Long rules text can move both cards out of the review viewport.
  const review = page.locator('.sunspire-matchup');
  await review.evaluate(el=>{
    el.querySelector('.actionstageoracle').style.minHeight = '800px';
    el.scrollTop = el.scrollHeight;
  });
  await page.locator('.sunspire-link').waitFor({state:'detached',timeout:3000});
  await review.evaluate(el=>{
    el.scrollTop = 0;
    el.querySelector('.actionstageoracle').style.removeProperty('min-height');
  });
  await page.locator('.sunspire-link').waitFor({timeout:3000});
  await page.locator('.ct-review-toggle').click();
  assert.equal(await visible('.sunspire-link'),0);
  assert.ok(await page.locator('.ct-response-summary').evaluate(el=>el.clientWidth>100));
  assert.deepEqual(await hitTest('.actionstage .primary'),[]);
  await page.locator('.ct-review-toggle').click();
  await page.evaluate(()=>{
    const top = _game.stack.at(-1);
    top.targets[0].push(_game.players[1]);
    _ui.render();
  });
  assert.equal(await visible('.ct-review-body .stackflowtarget'),2);
  assert.equal(await page.locator('.sunspire-matchup, .sunspire-link').count(),0);
  await page.evaluate(()=>{
    const card = _game.bf().find(card=>card.ctrl===_game.players[1] && card.name==='Riders of Gavony');
    card.faceDown = true;
    _game.stack.at(-1).targets = [[card]];
    _ui.render();
  });
  assert.equal(await page.locator('.ct-review-body .stackflowtarget.hidden').count(),1);
  assert.equal(await page.locator('.ct-review-body .stackflowtarget [data-cname], .sunspire-link, .sunspire-matchup').count(),0);
  console.log('PASS single-target trace, resize, reduced motion, multi-target and face-down review');
  await page.evaluate(() => { _ui.selectPlaymat('harbor'); _ui.render(); });
  assert.equal(await page.locator('.sunspire-field, .sunspire-fan, .sunspire-pair').count(),0);
  assert.ok(await page.evaluate(() => (_ui.pending || _ui.react).q.type === 'priority'));
  console.log('PASS full and docked stack review, theme switching and no unintentional answer');

  await page.evaluate(()=>{
    _game.stack.length=0;
    _ui.selectPlaymat('sunspire',95);
    void _ui.me.controller.decide(_game,{type:'mulligan',player:_ui.me,free:true,mulls:0});
  });
  for (const [width,height] of [[1280,720],[390,844]]) {
    await resize(width,height);
    assert.ok(await page.locator('.opening-table').evaluate(el=>getComputedStyle(el).backgroundImage.includes('sunspire-canopy.webp')));
    assert.equal(await visible('.opening-table .bigcard'),7);
    assert.deepEqual(await hitTest('.opening-table .decision-footer button',true),[]);
  }
  await page.evaluate(()=>document.body.classList.add('high-contrast'));
  assert.equal(await page.locator('.opening-table').evaluate(el=>getComputedStyle(el).backgroundImage),'none');
  assert.deepEqual(errors,[]);
  console.log('PASS Sunspire opening hand, desktop and phone controls, high-contrast fallback');
} finally {
  await browser.close();
  server?.close();
}
