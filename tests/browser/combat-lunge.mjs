// A tapped attacker lunges in its own lane. Only the projectile travels to
// the far seat. Seek the actual animations so even short-lived distortion
// and bad coordinates at the instant of impact are observable.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import express from 'express';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../', import.meta.url));
const server = process.env.GAME_URL ? null : express().use(express.static(root)).listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const browser = await chromium.launch({headless: true,
  ...(process.env.BROWSER_EXECUTABLE ? {executablePath: process.env.BROWSER_EXECUTABLE} : {})});
const sizes = [{width: 1440, height: 900}, {width: 1920, height: 1080}, {width: 2560, height: 1440}];
const page = await browser.newPage({viewport: sizes[0], reducedMotion: 'no-preference'});
const errors = [];
page.on('pageerror', error => errors.push(error.message));

async function boot() {
  await page.addInitScript(() => localStorage.setItem('mtgOnboardingComplete', '1'));
  const url = new URL(process.env.GAME_URL || `http://127.0.0.1:${server.address().port}`);
  url.searchParams.set('smokeDeck', 'Quick Draw');
  url.searchParams.set('seed', '11081');
  await page.goto(url.href);
  await page.waitForFunction(() => window._ui?.pending?.q.type === 'mulligan', undefined, {timeout: 120000});
  await page.locator('.modal .pbtn.primary').click();
  await page.evaluate(() => { _game.speedFactor = 0; });
  const proceed = page.locator('button.pbtn:visible').filter({hasText: /^(Proceed|Continue to my turn)(?:\s|$)/});
  for (let i = 0; i < 200; i++) {
    if (await page.evaluate(() => _ui.pending?.q.type === 'main')) break;
    if (await proceed.count()) await proceed.first().click(); else await page.waitForTimeout(100);
  }
  await page.mouse.move(2, 2);
  await page.evaluate(() => {
    const g = _game;
    if (_ui.pending?.q.type !== 'main') throw new Error('Expected the first main phase');
    g.turnPlayer = _ui.me; g.phase = 'combat'; g.step = 'damage';
    const card = new MTG.CardInst(MTG.DEFS['Shivan Dragon'], _ui.me);
    card.zone = 'battlefield'; card.sick = false; card.tapped = true;
    card.blockedBy = []; card.wasBlocked = false;
    g.battlefield = [card]; g.stack = []; g.pendingTriggers = [];
    g.combat = {attackers: [card]};
    g.paced = true; g.speedFactor = MTG.SPEEDS.normal[1];
    _ui.pendings = []; _ui.combatAnimationEnabled = true;
    g.recalc(); _ui.render();
  });
}

async function sample() {
  const iid = await page.evaluate(async () => {
    const g = _game, card = g.combat.attackers[0];
    const frame = () => new Promise(requestAnimationFrame);
    await frame(); await frame();
    const box = document.querySelector(`#game .mini[data-iid="${card.iid}"]`).getBoundingClientRect();
    const seats = [...document.querySelectorAll('#game .opprow[data-player-id] .opplife')]
      .map(node => ({idx: Number(node.closest('.opprow').dataset.playerId), r: node.getBoundingClientRect()}))
      .filter(({r}) => r.width && r.height && r.left >= 0 && r.right <= innerWidth);
    const distance = ({r}) => Math.hypot(r.x + r.width / 2 - box.x - box.width / 2, r.y + r.height / 2 - box.y - box.height / 2);
    const far = seats.sort((a, b) => distance(b) - distance(a))[0];
    card.attacking = g.players.find(player => player.idx === far.idx);
    g.recalc(); _ui.render();
    await frame(); await frame();
    const source = document.querySelector(`#game .mini[data-iid="${card.iid}"]`);
    await Promise.allSettled(source.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished));
    g.note('gameEffect', {kind: 'combatClash', combatStep: 'normal', count: 1,
      pairs: [{card, target: card.attacking, targets: []}]});
    return card.iid;
  });
  // A bolt is a zero-size point. Waiting for visibility would time out.
  await page.locator(`.duel-bolt[data-iid="${iid}"]`).waitFor({state: 'attached', timeout: 3000});
  return page.evaluate(iid => {
    const source = document.querySelector(`#game .mini.tapped.fx-charging[data-iid="${iid}"]`);
    const target = _game.combat.attackers[0].attacking;
    const hp = document.querySelector(`#game .opprow[data-player-id="${target.idx}"] .opplife`).getBoundingClientRect();
    const ghost = document.querySelector(`.actionfx-charge[data-iid="${iid}"]`);
    const bolt = document.querySelector(`.duel-bolt[data-iid="${iid}"]`);
    const zoom = _ui.viewportZoom(ghost.closest('.actionfx-layer'));
    const from = source.getBoundingClientRect();
    const gap = (a, b) => Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2) / zoom;
    const [lunge] = ghost.getAnimations(), [flight] = bolt.getAnimations();
    lunge.pause(); flight.pause();
    const {delay, duration} = flight.effect.getTiming();
    const midFlight = delay + duration / 2, impact = delay + duration, end = lunge.effect.getComputedTiming().endTime;
    const seek = time => { lunge.currentTime = time; flight.currentTime = time; };
    const check = (ok, message) => { if (!ok) throw new Error(`${innerWidth}px @ ${zoom}x: ${message}`); };
    for (const face of [ghost, ghost.firstElementChild]) {
      check(Math.abs(face.offsetWidth - source.offsetWidth) <= 1 && Math.abs(face.offsetHeight - source.offsetHeight) <= 1,
        `copy ${face.offsetWidth}×${face.offsetHeight} differs from card ${source.offsetWidth}×${source.offsetHeight}`);
    }
    check(gap(from, hp) > 350, 'expected a distant defender');
    let travel = 0;
    const samples = Array.from({length: 25}, (_, i) => end * i / 24);
    for (const time of [...samples, delay, midFlight, impact]) {
      seek(time);
      const transform = getComputedStyle(ghost).transform;
      const m = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
      const sx = Math.hypot(m.a, m.b), sy = Math.hypot(m.c, m.d);
      check(!m.m14 && !m.m24 && !m.m34 && m.m44 === 1, `perspective at ${time}ms: ${transform}`);
      check(sx > 0 && Math.abs(sx - sy) < .001 && Math.abs(m.a * m.c + m.b * m.d) < .001,
        `stretch or shear at ${time}ms: ${transform}`);
      const r = ghost.getBoundingClientRect(), tip = bolt.getBoundingClientRect();
      travel = Math.max(travel, gap(r, from));
      check(r.bottom <= hp.top || r.top >= hp.bottom || r.right <= hp.left || r.left >= hp.right, 'card covered life total');
      check([r, tip].every(b => b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight),
        `effect left viewport at ${time}ms: ${JSON.stringify({from, r, tip, hp})}`);
      if (time === 0 || time === end) check(gap(r, from) < 2, 'card off its home position');
      if (time === delay) check(gap(tip, r) < source.offsetWidth / 2, 'bolt launched away from attacker');
      if (time === midFlight) check(Number(getComputedStyle(bolt).opacity) > .5 && gap(tip, hp) < gap(r, hp) && gap(tip, hp) > 20,
        'bolt should be visible between the attacker and defender');
      if (time === impact) check(gap(tip, hp) < 3, `bolt missed life total by ${gap(tip, hp)}px`);
    }
    check(travel > 5 && travel < 80, `card moved ${travel}px`);
    check(document.documentElement.scrollWidth <= innerWidth + 1, 'horizontal overflow');
    seek(midFlight);
    return {iid, zoom: Number(zoom.toFixed(2)), travel: Math.round(travel)};
  }, iid);
}

try {
  await boot();
  for (const [i, {width}] of sizes.entries()) {
    const {iid, zoom, travel} = await sample();
    assert.ok(i === 0 ? zoom === 1 : zoom > 1, `Expected desktop UI zoom at ${width}px, got ${zoom}`);
    await page.setViewportSize(sizes[(i + 1) % sizes.length]);
    await page.waitForFunction(iid => !document.querySelector('.actionfx-charge, .duel-bolt, #game .fx-charging')
      && document.querySelector(`#game .mini.tapped[data-iid="${iid}"]`), iid, {timeout: 800});
    console.log(`PASS ${width}px @ ${zoom}x, ${travel}px lunge, projectile hit and resize cleanup`);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  if (server) server.close();
}
