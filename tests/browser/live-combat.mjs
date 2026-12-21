// Live combat on the table: a real damage step at Normal speed. Each attacker
// lunges in its lane and sends a strike to the defender as the damage is
// dealt; nothing covers or locks the table, and no replay window opens.
// On a phone the Combat view stands in for the table: hits land on each row's
// picture, rows keep their place while damage is marked, and a dying blocker
// leaves as a picture toward a place that is on screen. The rows below it
// slide up, its attacker's row says it died, and the life total shows a hit.
// Run like the other browser suites: PLAYWRIGHT_MODULE may point to an
// installed Playwright package; GAME_URL may select an existing preview.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import express from 'express';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../', import.meta.url));
const output = process.env.LIVE_COMBAT_OUTPUT || `${root}output/web-game/live-combat`;
mkdirSync(output, {recursive: true});
const server = process.env.GAME_URL ? null : express().use(express.static(root)).listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const browser = await chromium.launch({headless: true,
  ...(process.env.BROWSER_EXECUTABLE ? {executablePath: process.env.BROWSER_EXECUTABLE} : {})});
const errors = [];

async function open(width) {
  const phone = width <= 600;
  const page = await browser.newPage(phone ? {viewport: {width, height: 844}, hasTouch: true, isMobile: true} : {viewport: {width, height: 900}});
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('mtgOnboardingComplete', '1'));
  const url = new URL(process.env.GAME_URL || `http://127.0.0.1:${server.address().port}`);
  url.searchParams.set('smokeDeck', 'Quick Draw'); url.searchParams.set('seed', '11081');
  await page.goto(url.href);
  await page.waitForFunction(() => window._ui?.pending?.q.type === 'mulligan', undefined, {timeout: 120000});
  await page.locator('.modal .pbtn.primary').click();
  await page.evaluate(() => { _game.speedFactor = 0; });
  for (let i = 0; i < 200; i++) {
    if (await page.evaluate(() => _ui.pending?.q.type === 'main')) break;
    const proceed = page.locator('button.pbtn:visible').filter({hasText: /^(Proceed|Continue to my turn)(?:\s|$)/});
    if (await proceed.count()) await proceed.first().click(); else await page.waitForTimeout(100);
  }
  await page.mouse.move(2, 2);
  return page;
}

// An opponent attacks: Shivan Dragon into a Serra Angel, Grizzly Bears unblocked.
// Samples every frame until well after the step. Returns timings and checks.
function fight(page) {
  return page.evaluate(async () => {
    const game = _game, ui = _ui, human = ui.me, enemy = game.players.find(player => player !== human);
    game.battlefield = game.battlefield.filter(card => card.is('Land')); game.stack = []; game.pendingTriggers = [];
    game.turnNo++; game.turnPlayer = enemy; game.phase = 'combat'; game.step = 'damage';
    for (const player of game.players) player.life = 40;
    const put = (name, owner) => { const card = new MTG.CardInst(MTG.DEFS[name], owner); card.zone = 'battlefield'; card.sick = false; game.battlefield.push(card); return card; };
    const guard = put('Serra Angel', human), dragon = put('Shivan Dragon', enemy), bears = put('Grizzly Bears', enemy);
    dragon.attacking = human; dragon.blockedBy = [guard]; dragon.wasBlocked = true; guard.blocking = dragon.iid;
    bears.attacking = human; bears.blockedBy = []; bears.wasBlocked = false;
    game.combat = {attackers: [dragon, bears]}; game.recalc();
    game.speedFactor = (MTG.SPEEDS.normal || [])[1] || 1.5625; game.paced = true;
    ui.pendings = []; ui.mobileView = 'mine'; ui.render();
    await new Promise(resolve => setTimeout(resolve, 300));
    const visible = selector => [...document.querySelectorAll(selector)].find(node => {
      const r = node.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !node.closest('[hidden], [inert]') && r.bottom > 0 && r.top < innerHeight;
    });
    const centre = node => { const r = node.getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; };
    const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const t0 = performance.now(), marks = {}, near = {dragon: Infinity, bears: Infinity};
    let running = true, inert = false, replay = false, ghost = null;
    const hit = {guard: Infinity, dragon: Infinity};
    const rows = {}, seen = {slid: false, lifeHit: null, badge: null, status: null};
    // The dying blocker's flight: its size and where it ends, read when it starts.
    const watch = new MutationObserver(records => { for (const record of records) for (const added of record.addedNodes) {
      if (added.classList?.contains('gamefx-zonebadge') && seen.badge == null) seen.badge = added.classList.contains('travel');
      if (ghost || !added.classList?.contains('gamefx-cardghost')) continue;
      const r = added.getBoundingClientRect(), style = added.style;
      const end = {x: r.x + r.width / 2 + parseFloat(style.getPropertyValue('--fx-x')), y: r.y + r.height / 2 + parseFloat(style.getPropertyValue('--fx-y'))};
      const toward = visible('.ct-mobile-combat-life') || visible('.meinfo .zbtn[data-z="graveyard"]');
      ghost = {width: Math.round(r.width), height: Math.round(r.height), end: {x: Math.round(end.x), y: Math.round(end.y)},
        fromDestination: toward ? Math.round(gap(end, centre(toward))) : null};
    } });
    watch.observe(document.body, {childList: true, subtree: true});
    const tick = () => {
      const t = performance.now() - t0;
      const dragonCopy = document.querySelector(`.actionfx-charge[data-iid="${dragon.iid}"]`);
      const bearsCopy = document.querySelector(`.actionfx-charge[data-iid="${bears.iid}"]`);
      if (dragonCopy && bearsCopy && marks.charge == null) marks.charge = t;
      if (marks.charge != null && !dragonCopy && marks.chargeEnd == null) marks.chargeEnd = t;
      if (document.querySelector('#game .fx-charging')) marks.faded = t;
      const guardFace = visible(`.ct-mobile-combat-card[data-iid="${guard.iid}"] .ct-mobile-combat-art, .mini[data-iid="${guard.iid}"]`);
      const life = visible('.ct-mobile-combat-life') || visible('.ct-player-head .melife');
      const dragonTip = document.querySelector(`.duel-bolt[data-iid="${dragon.iid}"]`);
      const bearsTip = document.querySelector(`.duel-bolt[data-iid="${bears.iid}"]`);
      if (dragonTip && guardFace) {
        const d = gap(centre(dragonTip), centre(guardFace));
        if (d < near.dragon) { near.dragon = d; marks.dragonContact = t; }
      }
      if (bearsTip && life) {
        const d = gap(centre(bearsTip), centre(life));
        if (d < near.bears) { near.bears = d; marks.bearsContact = t; }
      }
      if (marks.damage == null && human.life < 40) marks.damage = t;
      // Each creature's hit lands on its picture.
      const dragonFace = visible(`.ct-mobile-combat-card[data-iid="${dragon.iid}"] .ct-mobile-combat-art, .mini[data-iid="${dragon.iid}"]`);
      for (const impact of document.querySelectorAll('.gamefx-impact.permanent')) for (const [key, face] of [['guard', guardFace], ['dragon', dragonFace]]) {
        if (!face) continue;
        hit[key] = Math.min(hit[key], Math.round(gap(centre(impact), centre(face))));
      }
      // The Bears' row must not move when the Dragon's row shows marked damage.
      const bearsRow = visible(`.ct-mobile-combat-matchup[data-attacker-id="${bears.iid}"]`);
      if (bearsRow && guard.zone === 'battlefield') {
        const top = Math.round(bearsRow.getBoundingClientRect().top);
        if (marks.charge != null && marks.damage == null) rows.before = top;
        if (marks.damage != null && t > marks.damage + 120) rows.after = top;
      }
      if (marks.died == null && guard.zone !== 'battlefield') marks.died = t;
      // On a phone: the rows below a dead blocker slide up, the life total
      // shows its hit, and the attacker's row says what became of its blocker.
      const liveBears = document.querySelector(`.ct-mobile-combat-matchup[data-attacker-id="${bears.iid}"]`);
      if (marks.died != null && liveBears?.getAnimations().length) seen.slid = true;
      const lifeHit = document.querySelector('.ct-mobile-combat-life.fx-life-hit .fx-life-delta');
      if (lifeHit && !seen.lifeHit) seen.lifeHit = lifeHit.textContent;
      const status = document.querySelector(`.ct-mobile-combat-matchup[data-attacker-id="${dragon.iid}"] .ct-mobile-combat-block-status`);
      if (marks.died != null && status) seen.status = status.textContent;
      if (ui.mobileView === 'combat' && marks.combatView == null) marks.combatView = t;
      inert ||= !!document.querySelector('#game')?.inert;
      replay ||= !!document.querySelector('.combat-replay-overlay');
      if (running) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await game.combatDamage(enemy, 'normal');
    marks.done = performance.now() - t0;
    // Combat ends; a phone goes back to the view it came from.
    game.phase = 'main2'; game.step = '';
    await new Promise(resolve => setTimeout(resolve, 2600));
    running = false; watch.disconnect();
    const round = value => Number.isFinite(value) ? Math.round(value) : value;
    return {marks: Object.fromEntries(Object.entries(marks).map(([key, value]) => [key, round(value)])),
      near: {dragon: round(near.dragon), bears: round(near.bears)}, inert, replay, hit, ghost, rows, seen,
      viewport: {width: innerWidth, height: innerHeight},
      life: human.life, guard: guard.zone, view: ui.mobileView,
      after: {copies: document.querySelectorAll('.actionfx-charge, .duel-bolt, .duel-sight').length, faded: document.querySelectorAll('#game .fx-charging').length},
      replayAvailable: ui.hasCombatReplay()};
  });
}

// An opponent attacks another opponent: the charge and the damage number go to
// that player, whose seat a phone's Combat view stands in for with "→ name".
function sideFight(page) {
  return page.evaluate(async () => {
    const game = _game, ui = _ui, human = ui.me, enemy = game.players.find(player => player !== human);
    const other = game.players.find(player => player !== human && player !== enemy);
    game.battlefield = game.battlefield.filter(card => card.is('Land')); game.stack = []; game.pendingTriggers = [];
    game.turnNo++; game.turnPlayer = enemy; game.phase = 'combat'; game.step = 'damage';
    other.life = 40;
    const bears = new MTG.CardInst(MTG.DEFS['Grizzly Bears'], enemy); bears.zone = 'battlefield'; bears.sick = false; game.battlefield.push(bears);
    bears.attacking = other; bears.blockedBy = []; bears.wasBlocked = false;
    game.combat = {attackers: [bears]}; game.recalc();
    game.speedFactor = (MTG.SPEEDS.normal || [])[1] || 1.5625; game.paced = true;
    ui.pendings = []; ui.mobileView = 'mine'; ui.combatAnimationEnabled = true; ui.reducedMotion = false;
    document.body.classList.remove('reduced-motion'); ui.render();
    await new Promise(resolve => setTimeout(resolve, 300));
    let near = Infinity, impact = null, running = true;
    const centre = node => { const r = node.getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; };
    const anchor = () => [...document.querySelectorAll(`.opprow[data-player-id="${other.idx}"] .opplife, .ct-mobile-combat-assignment[data-defender-player="${other.idx}"]`)]
      .find(node => node.getBoundingClientRect().width > 0);
    const tick = () => {
      const tip = document.querySelector(`.duel-bolt[data-iid="${bears.iid}"]`), target = anchor();
      if (tip && target) { const a = centre(tip), b = centre(target); near = Math.min(near, Math.hypot(a.x - b.x, a.y - b.y)); }
      const hit = document.querySelector('.gamefx-impact.player');
      if (hit && !impact && target) { const a = centre(hit), b = centre(target); impact = Math.round(Math.hypot(a.x - b.x, a.y - b.y)); }
      if (running) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await game.combatDamage(enemy, 'normal');
    await new Promise(resolve => setTimeout(resolve, 400));
    running = false;
    return {near: Math.round(near), impact, life: other.life, charge: MTG.lastCombatCharge};
  });
}

// A blocker that has no place on screen (a hidden seat, a scrolled lane): its
// attacker does not charge, and the attackers that can still do. This used to
// throw in the charge: nothing charged and the effect stayed on screen.
function hiddenBlocker(page) {
  return page.evaluate(async () => {
    const game = _game, ui = _ui, human = ui.me, enemy = game.players.find(player => player !== human);
    game.battlefield = game.battlefield.filter(card => card.is('Land')); game.stack = []; game.pendingTriggers = [];
    game.turnNo++; game.turnPlayer = enemy; game.phase = 'combat'; game.step = 'damage';
    const put = (name, owner) => { const card = new MTG.CardInst(MTG.DEFS[name], owner); card.zone = 'battlefield'; card.sick = false; game.battlefield.push(card); return card; };
    const dragon = put('Shivan Dragon', enemy), bears = put('Grizzly Bears', enemy);
    // A real card that has no place on the table: never put on the battlefield.
    const unseen = new MTG.CardInst(MTG.DEFS['Serra Angel'], human); unseen.zone = 'battlefield';
    dragon.attacking = human; dragon.blockedBy = [unseen]; dragon.wasBlocked = true;
    bears.attacking = human; bears.blockedBy = []; bears.wasBlocked = false;
    game.combat = {attackers: [dragon, bears]}; game.recalc();
    game.speedFactor = (MTG.SPEEDS.normal || [])[1] || 1.5625; game.paced = true;
    ui.pendings = []; ui.mobileView = 'mine'; ui.combatAnimationEnabled = true; ui.reducedMotion = false;
    document.body.classList.remove('reduced-motion'); ui.render();
    await new Promise(resolve => setTimeout(resolve, 300));
    MTG.lastCombatCharge = null;
    game.note('gameEffect', {kind: 'combatClash', combatStep: 'normal', count: 2,
      pairs: [{card: dragon, targets: [unseen], target: human}, {card: bears, targets: [], target: human}]});
    await new Promise(resolve => setTimeout(resolve, 500));
    const during = {copies: [...document.querySelectorAll('.actionfx-charge')].map(node => Number(node.dataset.iid))};
    await new Promise(resolve => setTimeout(resolve, 3200));
    game.phase = 'main2'; game.step = ''; ui.render();
    await new Promise(resolve => setTimeout(resolve, 600));
    return {charge: MTG.lastCombatCharge, during, dragon: dragon.iid, bears: bears.iid,
      left: document.querySelectorAll('.actionfx-charge, .actionfx-layer > *').length};
  });
}

try {
  for (const width of [1440, 390]) {
    const page = await open(width);
    const result = await fight(page);
    const {marks, near} = result;
    const label = `${width}px`;
    assert.ok(marks.charge != null && marks.charge < marks.damage, `${label}: both attackers charge before the damage: ${JSON.stringify(result)}`);
    assert.ok(marks.faded != null, `${label}: the real attackers fade while their copies charge`);
    // The energy trail reaches the target. The card stays in its own lane.
    assert.ok(near.dragon < Math.max(70, result.ghost.height * .5), `${label}: Shivan Dragon reaches its blocker: ${JSON.stringify(result)}`);
    assert.ok(near.bears < 12, `${label}: Grizzly Bears reach the defending player's life total: ${JSON.stringify(result)}`);
    assert.ok(Math.abs(marks.dragonContact - marks.damage) < 450, `${label}: the hit lands with the damage: ${JSON.stringify(marks)}`);
    assert.ok(marks.chargeEnd != null && marks.chargeEnd <= marks.died, `${label}: the copies are home before the blocker dies: ${JSON.stringify(marks)}`);
    assert.equal(result.life, 38);
    assert.equal(result.guard, 'graveyard');
    assert.equal(result.replay, false, `${label}: no replay window opens`);
    assert.equal(result.inert, false, `${label}: the table is never locked`);
    assert.deepEqual(result.after, {copies: 0, faded: 0});
    assert.equal(result.replayAvailable, true, `${label}: Replay last combat stays available`);
    assert.ok(result.hit.guard < 12 && result.hit.dragon < 12, `${label}: each creature's hit is centred on its picture: ${JSON.stringify(result.hit)}`);
    const {ghost, viewport} = result;
    assert.ok(ghost, `${label}: the dying blocker leaves the table visibly`);
    assert.ok(ghost.end.x > 24 && ghost.end.y > 24 && ghost.end.x < viewport.width && ghost.end.y < viewport.height,
      `${label}: the dying blocker never flies to the screen's corner: ${JSON.stringify(ghost)}`);
    assert.ok(ghost.fromDestination != null && ghost.fromDestination < 40, `${label}: it goes to the graveyard, or the life total that stands in for it: ${JSON.stringify(ghost)}`);
    if (width <= 600) {
      assert.ok(marks.combatView != null && marks.combatView < marks.charge, `${label}: the phone shows the Combat view: ${JSON.stringify(marks)}`);
      assert.equal(result.view, 'mine', `${label}: the phone returns to the view it left`);
      assert.ok(ghost.width <= 60 && ghost.height <= 80, `${label}: only the Combat row's picture leaves, not the whole row: ${JSON.stringify(ghost)}`);
      assert.ok(result.rows.before != null && Math.abs(result.rows.before - result.rows.after) <= 1,
        `${label}: marked damage does not move the rows under the hits: ${JSON.stringify(result.rows)}`);
      assert.equal(result.seen.slid, true, `${label}: the rows below the dead blocker slide up: ${JSON.stringify(result.seen)}`);
      assert.equal(result.seen.status, 'Blocked · blocker died', `${label}: the attacker's row says its blocker died`);
      assert.equal(result.seen.lifeHit, '−2', `${label}: your life total shows the hit: ${JSON.stringify(result.seen)}`);
      assert.equal(result.seen.badge, true, `${label}: the zone label leaves with the card`);
      // Two hits on one player in quick succession do not stack on one spot.
      const fan = await page.evaluate(() => {
        _ui.mobileView = 'combat'; _game.phase = 'combat'; _game.step = 'damage'; _ui.render();
        for (const index of [0, 1]) _ui.showDamageEffect({kind: 'damage', targetKind: 'player', target: _ui.me, targetPlayer: _ui.me, amount: 1, combat: true, combatIndex: index});
        const shown = [...document.querySelectorAll('.gamefx-impact.player')].slice(-2);
        const hits = shown.map(hit => [parseFloat(hit.style.left), parseFloat(hit.style.top)]);
        shown.forEach(hit => hit.remove());
        _game.phase = 'main2'; _game.step = ''; _ui.mobileView = 'mine'; _ui.render();
        return hits;
      });
      assert.ok(fan.length === 2 && Math.hypot(fan[0][0] - fan[1][0], fan[0][1] - fan[1][1]) >= 24, `${label}: hits on one player fan out: ${JSON.stringify(fan)}`);
    }
    await page.screenshot({path: `${output}/${width}-after.png`});
    console.log(`PASS ${label} live combat: charge ${marks.charge}ms, contact ${marks.dragonContact}ms, damage ${marks.damage}ms`);

    const side = await sideFight(page);
    assert.equal(side.life, 38);
    assert.ok(side.near < 12, `${label}: an attack on another opponent charges that player: ${JSON.stringify(side)}`);
    assert.ok(side.impact != null && side.impact < 90, `${label}: the damage number appears at that player: ${JSON.stringify(side)}`);
    console.log(`PASS ${label} an opponent attacked by another opponent is charged and hit where they are shown`);

    // On the table view. A phone's Combat view lists every blocker in a row.
    if (width > 600) {
    const hidden = await hiddenBlocker(page);
    assert.deepEqual(errors, [], `${label}: a blocker out of view raises no error`);
    assert.ok(hidden.charge, `${label}: the charge ran to its end: ${JSON.stringify(hidden)}`);
    assert.deepEqual(hidden.charge.charged, [hidden.bears], `${label}: the unblocked attacker still charges: ${JSON.stringify(hidden)}`);
    assert.deepEqual(hidden.charge.skipped.map(row => [row.iid, row.reason]), [[hidden.dragon, 'blocker not in view']],
      `${label}: the blocked attacker waits, and does not hit the player: ${JSON.stringify(hidden)}`);
    assert.deepEqual(hidden.during.copies, [hidden.bears], `${label}: only the unblocked attacker's copy moves`);
    assert.equal(hidden.left, 0, `${label}: nothing of the charge stays on screen: ${JSON.stringify(hidden)}`);
    console.log(`PASS ${label} a blocker out of view: the other attackers still charge`);
    }

    // Combat animation off, then reduced motion: no charge, the same damage.
    for (const [name, setup] of [['animation off', () => { _ui.combatAnimationEnabled = false; }],
      ['reduced motion', () => { _ui.combatAnimationEnabled = true; _ui.reducedMotion = true; document.body.classList.add('reduced-motion'); }]]) {
      await page.evaluate(setup);
      const quiet = await fight(page);
      assert.equal(quiet.marks.charge, undefined, `${label} ${name}: nothing charges`);
      assert.equal(quiet.life, 38);
      assert.equal(quiet.replay, false);
      if (width <= 600) assert.equal(quiet.marks.combatView, undefined, `${label} ${name}: the phone keeps its view`);
      console.log(`PASS ${label} ${name}: damage without a charge`);
    }
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  if (server) server.close();
}
