// Use WEB_BUILD=1 for dist/web or --live for the public release.
// All checks use fresh guest profiles. No shared room or account is created.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { projectRoot, soloApp } from './helpers/solo-app.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.env.WEB_BUILD ? join(projectRoot, 'dist/web') : projectRoot;
const live = process.argv.includes('--live');
const selected = process.argv.slice(2).filter(name => name !== '--live');
const server = live ? null : soloApp(root).listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const base = live ? 'https://www.mtgpod.xyz' : `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless:true, executablePath:process.env.CHROMIUM_PATH });
const errors = [];
const guides = [...readFileSync(join(root, 'sitemap.xml'),'utf8').matchAll(/<loc>(.*?)<\/loc>/g)]
  .map(match => new URL(match[1]).pathname).filter(path => path.startsWith('/guides/'));
const widths = [320, 390, 768, 781, 961, 1024, 1101, 1440];
const ship = async (width, js = true) => {
  const page = await browser.newPage({
    viewport:{ width, height:900 }, isMobile:width < 600, hasTouch:width < 600,
    javaScriptEnabled:js, reducedMotion:'reduce',
  });
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('websocket', () => errors.push('Unexpected room connection during guide check'));
  page.on('request', request => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/') && !['GET','HEAD'].includes(request.method())) {
      errors.push('Unexpected API write during guide check: ' + pathname);
    }
  });
  page.on('response', response => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  return page;
};
const visit = (p, path) => p.goto(base + path, { waitUntil:'domcontentloaded', timeout:60000 });
const shown = (p, selector) => p.locator(selector).first().waitFor({ state:'visible', timeout:90000 });
const checkHand = ['Mountain','Drumhunter','Cinder Glade','Sol Ring','Clan Defiance','Arcane Signet','Forest'];

async function layout() {
  const page = await ship(1440);
  const requests = new Set();
  page.on('request', request => requests.add(new URL(request.url()).pathname));
  for (const path of guides) {
    await visit(page, path);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(image => {
        image.loading = 'eager';
        return image.decode();
      }));
    });
    for (const width of widths) {
      await page.setViewportSize({width, height:900});
      const bad = await page.evaluate(() => {
        let failures = [];
        if (document.documentElement.scrollWidth > innerWidth+1) failures.push('page overflow');
        for (const a of document.querySelectorAll('main a,.mast a,main button,summary,input[type=radio]')) {
          const rect = a.getBoundingClientRect();
          if (rect.height > 0 && (rect.left < -1 || rect.right > innerWidth+1)) failures.push(a.textContent.trim().slice(0,50));
        }
        return failures;
      });
      assert.deepEqual(bad, [], `${path} ${width}px ${bad.join(', ')}`);
    }
  }
  assert.deepEqual([...requests].filter(url => /^\/(?:bundle|src|api)\//.test(url) || url.endsWith('.mp4')), []);
  for (const [path, stem, anchor] of [
    ['/guides/', 'tour', 'transcript'],
    ['/guides/', 'which-land', 'which-land-transcript'],
    ['/guides/', 'one-block', 'one-block-transcript'],
    ['/guides/how-to-play/', 'first-turn', 'transcript'],
    ['/guides/how-to-play/', 'commander-basics', 'rules-transcript'],
    ['/guides/play-with-friends/', 'play-with-friends', 'transcript'],
    ['/guides/import-deck/', 'import-deck', 'transcript'],
  ]) {
    await visit(page, path);
    const watch = page.locator(`a.play-film[href$="/${stem}.mp4"]`);
    assert.equal(await page.locator('figure.movie video').count(), 0);
    await watch.focus();
    await page.keyboard.press('Enter');
    const info = await page.locator(`video[src$="/${stem}.mp4"]`).evaluate(async video => {
      video.muted = true;
      await video.play();
      video.currentTime = 3;
      await new Promise(resolve => video.addEventListener('seeked', resolve, { once:true }));
      video.pause();
      const track = video.textTracks[0];
      return { width:video.videoWidth, height:video.videoHeight, lang:track.language, mode:track.mode, cues:track.cues?.length, active:track.activeCues?.length };
    });
    const portrait = ['which-land', 'one-block'].includes(stem);
    assert.deepEqual([info.width,info.height], portrait ? [720,1280] : [1280,720]);
    assert.ok(info.lang === 'en' && info.mode === 'showing' && info.cues === readFileSync(join(root,'guides/media/'+stem+'.vtt'),'utf8').split('-->').length-1 && info.cues >= 9 && info.active === 1, JSON.stringify(info));
    const playing = page.locator('figure.movie video');
    await playing.focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => {
      const v = document.querySelector('figure.movie video');
      return !v.seeking && Math.abs(v.currentTime - 8) < .3;
    });
    await page.keyboard.press('Space');
    await page.waitForFunction(() => !document.querySelector('figure.movie video').paused);
    await page.keyboard.press('Space');
    await page.waitForFunction(() => document.querySelector('figure.movie video').paused);
    const toggle = page.locator('button.caption-toggle');
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('video').evaluate(v => v.textTracks[0].mode), 'disabled');
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    for (let i = 0; i < 2; i++) {
      if (portrait) await page.locator(`#${anchor} summary`).click();
      else await page.locator(`a[href="#${anchor}"]`).click();
      await shown(page, `#${anchor}[open]`);
      await page.locator(`#${anchor} summary`).click();
    }
  }
  await page.close();
  console.log(`PASS ${guides.length} guides at ${widths.length} widths, no catalog or automatic video requests, playable English captions and transcripts`);
}

async function browse() {
  for (const width of [320,390,781,820,961,1024,1101,1440]) {
    const p = await ship(width);
    await visit(p,'/');
    await shown(p,'.guide-links');
    const bad = await p.evaluate(async () => {
      await document.fonts.ready;
      return [...document.querySelectorAll('.mainmenu-navlinks a')].filter(a => {
        const r = a.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        return !r.width || r.right > innerWidth || r.left < 0 || !a.contains(hit);
      }).map(a => a.innerText || a.href);
    });
    assert.deepEqual(bad, [], `home navigation at ${width}px ${bad.join(',')}`);
    if (width === 390) {
      await p.locator('.mainmenu-navlinks a[href="./guides/"]').click();
      await shown(p,'.decision');
      await p.getByRole('radio', {name:'Cinder Glade'}).tap();
      await shown(p,'#verdict .tapped');
      await p.keyboard.press('ArrowRight');
      await shown(p,'#verdict .basic');
      await p.locator('a.primary').first().tap();
      await p.locator('a.primary').first().tap();
      await shown(p,'.qm-go');
      assert.equal(await p.evaluate(() => !!window._game), false);
    }
    await p.close();
  }
  const plain = await ship(390, false);
  await visit(plain, '/guides/');
  const poster = plain.locator('#tour .movie a.play-film');
  assert.ok(await poster.isVisible());
  assert.equal(await poster.getAttribute('href'), '/guides/media/tour.mp4');
  assert.equal(await plain.locator('.movie video').count(), 0);
  assert.equal(await plain.locator('#videos nav a').count(), 7);
  assert.deepEqual(await plain.locator('#videos a.play-film').evaluateAll(links => links.map(a => a.getAttribute('href'))),
    ['/guides/media/which-land.mp4','/guides/media/one-block.mp4']);
  await plain.locator('input[value="glade"]').tap();
  await shown(plain, '.tapped');
  await plain.locator('input[value="forest"]').tap();
  await shown(plain,'.basic');
  await visit(plain,'/guides/import-deck/');
  await plain.locator('#full-deck summary').tap();
  await shown(plain, '#deck-text');
  assert.equal(await plain.locator('[data-copy]').isVisible(), false);
  await plain.close();
  console.log('PASS lobby links, touch and keyboard quiz, mobile preview and JavaScript-free reading');
}

async function firstTurn(land) {
  const p = await ship(1440);
  await visit(p, '/guides/how-to-play/');
  await p.locator('.intro .primary').click();
  await shown(p, '.qm-go');
  assert.equal(await p.evaluate(() => !!window._game), false);
  assert.deepEqual(await p.locator('.qm-name b').allTextContents(), ['Draconic Destruction','First Flight','Grave Danger','Token Triumph']);
  await p.locator('.qm-go').click();
  const at = type => p.waitForFunction(q => window._ui?.pending?.q?.type === q, type, { timeout:90000 });
  await at('mulligan');
  assert.deepEqual(await p.evaluate(() => window._ui.me.hand.map(card => card.name)), checkHand);
  await p.locator('.modal .pbtn.primary').click();
  await at('main');
  assert.ok(await p.evaluate(() => window._ui.me.hand.some(card => card.name === 'Dragon Tempest')));
  const play = async name => {
    await p.locator('.plays-open:visible').first().click();
    await p.locator('.plays-row').filter({hasText:name}).locator('.plays-action').first().click();
    await p.waitForFunction(n => window._game.battlefield.some(card => card.name === n), name);
    await at('main');
  };
  const board = () => p.evaluate(() => Object.fromEntries(window._game.battlefield.map(card => [card.name,!!card.tapped])));
  await play(land);
  if (land === 'Cinder Glade') {
    assert.deepEqual(await board(), {'Cinder Glade':true});
  } else {
    await play('Sol Ring');
    await play('Arcane Signet');
    assert.deepEqual(await board(), {[land]:true,'Sol Ring':true,'Arcane Signet':false});
    await p.getByRole('button', {name:/Continue to combat/i}).first().click();
    await p.getByRole('button', {name:/End turn/i}).first().click();
    await p.waitForFunction(() => window._game.turnNo > 1, null, {timeout:60000});
  }
  await p.close();
  console.log('PASS exact seven, first draw and '+land+' line');
}

async function sampleDeck() {
  const p = await ship(1440);
  // Capture the copy payload inside the test browser, without using the desktop clipboard.
  await p.addInitScript(() => {
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      async writeText(data) {
        if (window.testRestriction) throw new Error('Manual copy');
        window.testPayload = data;
      }
    }});
  });
  await visit(p,'/guides/import-deck/#sample');
  await p.locator('[data-copy]').click();
  const deck = await p.evaluate(() => window.testPayload);
  const file = readFileSync(join(projectRoot,'tests/fixtures/oracle-v6-dwynen-deck.txt'),'utf8');
  assert.equal(deck.trim(),file.replaceAll('\r\n','\n').trim());
  const download = p.waitForEvent('download');
  await p.locator('[data-download]').click();
  const downloaded = await download;
  assert.equal(readFileSync(await downloaded.path(),'utf8'), deck);
  await p.evaluate(() => { window.testRestriction = true; });
  await p.locator('[data-copy]').click();
  assert.equal(await p.evaluate(() => getSelection().toString().trim()), deck.trim());
  await p.locator('.intro .primary').first().click();
  await shown(p,'.mainmenu-deckimport-text');
  const input = p.locator('.mainmenu-deckimport-text').first();
  await p.locator('.mainmenu-deckimport-name').first().fill('First Elves');
  for (const [text,state] of [[deck.replace('39 Forest','38 Forest'),'error'],[deck,'ready']]) {
    await input.fill(text);
    await p.locator('.mainmenu-deckimport-check').click();
    const result = `.mainmenu-deckimport-result[data-state="${state}"]`;
    await shown(p,result);
    if (state === 'error') assert.match(await p.locator(result).innerText(), /99/);
  }
  await p.locator('.mainmenu-deckimport-start').click();
  await shown(p,'.deckspotlightcontinue');
  await p.locator('.deckspotlightcontinue:visible').first().click();
  await p.locator('.setupnext:visible').first().click();
  await shown(p,'.reviewstart');
  await p.close();
  console.log('PASS deck copy, download, manual fallback, 99-card rejection, 100-card validation and table review');
}

// Reaching setup never establishes that hosted room storage is available.
// Check both the normal shortcut and the explicit choice during an outage.
async function liveGuide(p, simulateOutage = false) {
  if (simulateOutage) {
    assert.ok(!live);
    await p.route(url => url.pathname === '/api/ws' && url.searchParams.get('availability') === '1',
      route => route.fulfill({json:{service:'commander-live', available:false}}));
  }
  await visit(p,'/?open=live');
  const panel = p.locator('.pod-panel[open]');
  await shown(p,'.deckentry:visible, .pod-panel[open] [data-setup]');
  const offered = await panel.isVisible();
  if (!live) assert.equal(offered, simulateOutage);
  if (offered) {
    assert.equal(await p.locator('.mainmenu').first().getAttribute('data-live-status'), 'offline');
    assert.match(await panel.innerText(), /Live rooms are temporarily unavailable/);
    assert.ok(await panel.locator('[data-solo]').isVisible());
    assert.ok(await panel.locator('[data-retry]').isVisible());
    assert.equal(await p.locator('.deckentry:visible').count(), 0);
    await panel.getByRole('button', {name:'Open setup anyway'}).click();
  }
  await shown(p,'.deckentry');
  assert.ok(!new URL(p.url()).searchParams.has('open'));
  assert.equal(await p.evaluate(() => !!window._game), false);
  console.log('PASS Live guide reached setup' + (offered ? ' after the unavailable-room prompt' : ' directly'));
}

async function practice() {
  const p = await ship(1280);
  await visit(p,'/guides/combat/');
  await p.locator('.intro .primary').click();
  await p.locator('.lab-target').first().click();
  await p.locator('.lab-next').click();
  await p.locator('.lab-target').first().click();
  assert.match(await p.locator('.combat-lab').innerText(), /Out of life · 7 → -3 life/);
  await p.locator('.lab-next').click();
  await p.locator('.lab-target[data-index="1"]').click();
  assert.match(await p.locator('.combat-lab').innerText(), /You survived · 7 → 1 life/);
  for (const [path,selector] of [
    ['/?practice=combat&open=live','.combat-lab'],
    ['/?practice=turns&trial=Blight+Curse','.tt-picker'],
    ['/?open=solo&utm_source=example','.mainmenu-onboarding'],
    ['/?open=adventure','.solo-adventure'],
    ['/?format=standard','.std-primary'],
  ]) {
    await visit(p,path);
    await shown(p,selector);
    if (path.startsWith('/?open=')) assert.ok(!new URL(p.url()).searchParams.has('open'));
    if (path.includes('utm_source')) assert.equal(new URL(p.url()).searchParams.get('utm_source'),'example');
    assert.equal(await p.evaluate(() => !!window._game), false);
  }
  await liveGuide(p);
  if (!live) await liveGuide(p, true);
  await p.close();
  console.log('PASS lethal and surviving blocks, practice precedence, Solo, adventure, Live setup and Standard');
}

try {
  const checks = {layout, browse, first:async () => {
    for (const land of ['Forest','Mountain','Cinder Glade']) await firstTurn(land);
  }, sampleDeck, practice};
  for (const [name,check] of Object.entries(checks)) {
    if (!selected.length || selected.includes(name)) await check();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server?.close();
}
