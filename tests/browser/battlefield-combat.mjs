// Rendering fixtures exercise the actual UI decision promises; the separate
// player-gameplay suite covers a complete game without fixture answers.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createAccountHandler, MemoryAccountStore } from '../../api/account.js';

const playwright = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browserEngine = process.env.BROWSER_ENGINE || 'chromium';
const root = fileURLToPath(new URL('../../', import.meta.url));
const output = process.env.BATTLEFIELD_COMBAT_QA_OUTPUT || `${root}output/web-game/battlefield-combat`;
mkdirSync(output, { recursive: true });
const server = process.env.GAME_URL ? null : express().use('/api/account', createAccountHandler({ store: new MemoryAccountStore(), limiter: null }))
  .use(express.static(root)).listen(0, '127.0.0.1');
if (server) await once(server, 'listening');
const base = process.env.GAME_URL || `http://127.0.0.1:${server.address().port}`;
const browser = await playwright[browserEngine].launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
const page = await browser.newPage({ viewport: { width: 1440, height: 1024 }, reducedMotion: 'reduce', hasTouch: true });
const errors = [], failedRequests = [], checks = [];
page.on('pageerror', error => errors.push(error.message));
page.on('response', response => { if (response.status() >= 400) failedRequests.push({ status: response.status(), url: response.url() }); });
await page.addInitScript(() => {
  localStorage.setItem('mtgOnboardingComplete', '1');
  localStorage.setItem('mtgReducedMotion', '1');
});
const check = message => { checks.push(message); console.log(`PASS ${message}`); };
const shot = async name => {
  await page.mouse.move(0, 0);
  await page.waitForFunction(() => [...document.querySelectorAll('.ct-portrait, .ct-review-art[src]')]
    .filter(image => { const r = image.getBoundingClientRect(); return r.width && r.height; })
    .every(image => image.complete && image.naturalWidth > 0));
  await page.screenshot({ path: `${output}/${name}.png` });
};
async function compareDefense(label) {
  const open = page.locator('.ct-defense-open:visible');
  await open.click();
  const modal = page.locator('dialog.defense-sheet[open]');
  await page.keyboard.press('v');
  assert.equal(await page.locator('dialog[open]').count(),1,'table shortcuts do not compete with defense review');
  await modal.locator('.df-art').last().click();
  assert.ok(await page.evaluate(()=>_ui.pending.mode===_ui.pending.q.attackers.at(-1)));
  assert.equal(await page.evaluate(()=>_ui.blockAssignments().length),2);
  await open.click();
  assert.equal(await modal.locator('.df-lane').count(),2);
  assert.match(await modal.locator('.df-summary').textContent(),/32 → 28/);
  await shot('forecast-' + label);
  await page.keyboard.press('Escape');
  assert.equal(await modal.count(),0);
  assert.ok(await open.evaluate(button => button === document.activeElement));
  await open.click();
  await modal.locator('.df-pin').click();
  await page.locator('[data-testid="combat-clear"]').click();
  assert.match(await open.textContent(), /Compare/);
  await open.click();
  assert.equal(await modal.locator('.df-summary').count(),2);
  assert.match(await modal.locator('.df-delta').textContent(),/3 less life/);
  assert.ok(await modal.evaluate(el=>el.scrollWidth <= el.clientWidth+1 &&
    [...el.querySelectorAll('.df-scroll, .df-actions, .df-summary')].every(row=>row.scrollWidth <= row.clientWidth+1)),label);
  await modal.locator('.df-art img').first().evaluate(img=>img.decode().catch(()=>{}));
  await shot('comparison-' + label);
  await modal.locator('.df-restore').click();
  assert.equal(await page.evaluate(()=>window.__combatAnswer), null, 'restoring a draft does not confirm a block');
  assert.equal(await page.evaluate(()=>_ui.blockAssignments().length),2);
  await page.locator('[data-testid="combat-undo"]').click();
  assert.equal(await page.evaluate(()=>_ui.blockAssignments().length),0);
  await open.click();
  await modal.locator('.df-pin').click();
  assert.equal(await open.getAttribute('data-pinned'),'false');
}
async function openSetup() {
  await page.goto(base);
  await page.locator('[data-menu-action="solo"]').first().click();
  await page.waitForSelector('.deckentry:visible', {timeout:120000});
}
async function fixture() {
  if (!await page.evaluate(() => !!window.MTG?.UI)) await openSetup();
  await page.evaluate(() => {
    const oldRoot = document.querySelector('#game');
    oldRoot.replaceWith(oldRoot.cloneNode(false));
    document.querySelector('#setup').style.display = 'none';
    document.body.classList.add('game-active');
    const game = new MTG.Game({ seed: 90526, paced: false });
    const quiet = { decide: async () => [] };
    const deckNames = ['Quick Draw', 'Elven Council', 'Squirreled Away', 'Temur Roar'];
    const players = ['You', 'AI Dragon', 'AI Wolf', 'AI Raven'].map((name, index) => game.addPlayer(name, { name: deckNames[index] }, quiet, index > 0));
    const you = players[0], ui = new MTG.UI();
    ui.game = game; ui.me = you; ui.commandTableView = 'table';
    you.controller = ui.controllerFor(you);
    game.turnPlayer = you; game.turnNo = 8; game.phase = 'main1'; game.step = 'main';
    window._game = game; window._ui = ui;
    const put = (name, owner, zone = 'battlefield') => {
      assertDefinition(name);
      const card = new MTG.CardInst(MTG.DEFS[name], owner);
      card.ctrl = owner; card.zone = zone; card.sick = false;
      if (zone === 'battlefield') game.battlefield.push(card);
      else if (owner[zone]) owner[zone].push(card);
      return card;
    };
    function assertDefinition(name) { if (!MTG.DEFS[name]) throw new Error(`Missing fixture card: ${name}`); }
    for (const [index, player] of players.entries()) {
      const commander = put(MTG.DECKS[deckNames[index]].commander, player, 'command');
      player.commanders = [commander]; player.life = [32, 36, 28, 24][index];
      const creature = put('Riders of Gavony', player);
      creature.counters['+1/+1'] = index + 1;
      put('Humble Defector', player).tapped = index === 2;
      put('Stormcatch Mentor', player);
      put('Sol Ring', player);
      for (const name of ['Forest', 'Island', 'Mountain', 'Island', 'Forest', 'Mountain']) put(name, player);
      for (let count = 0; count < index + 2; count++) put('Forest', player, 'graveyard');
    }
    for (const name of ['Counterspell', 'Beast Within', 'Swords to Plowshares', 'Sol Ring', 'Forest', 'Island', 'Mountain']) put(name, you, 'hand');
    you.pool.U = you.pool.G = you.pool.W = 3; you.pool.C = 6;
    game.recalc();
    window.__ctPut = put;
    window.__ctAnswered = null;
    void you.controller.decide(game, { type: 'main', player: you, phase: game.phase, casts: game.castableList(you), acts: [], lands: you.hand.filter(card => card.is('Land')) })
      .then(answer => { window.__ctAnswered = answer; });
    window.__ctMain = ui.pending;
    ui.render();
  });
}
const card = iid => page.locator(`.ct-mobile-combat-card[data-iid="${iid}"]:visible, .mini[data-iid="${iid}"]:visible`).first();
const confirm = () => page.locator('[data-testid="confirm-combat-battlefield"]');
const undo = () => page.locator('[data-testid="combat-undo"]:visible');
async function drag(source, target) {
  const a = await source.boundingBox(), b = await target.boundingBox();
  assert.ok(a && b, 'Both drag endpoints are visible');
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 16, a.y + a.height / 2 - 12, {steps: 3});
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, {steps: 12});
  await page.mouse.up();
}
async function combat(kind) {
  return page.evaluate(kind => {
    const g = _game, ui = _ui, you = ui.me, opponent = g.players[1];
    ui.pendings = []; ui.react = null;
    g.phase = 'combat'; g.step = kind === 'attackers' ? 'attackers' : 'blockers';
    g.combat = { attackers: [], defenders: new Map() };
    window.__combatAnswer = null;
    let q, ids;
    if (kind === 'attackers') {
      const walker = __ctPut("Vraska, Betrayal's Sting", opponent); walker.counters.loyalty = 6;
      const creatures = g.creatures(you); g.recalc();
      q = { type: kind, eligible: creatures, opponents: g.players.slice(1), attackTargets: [...g.players.slice(1), walker], forced: [] };
      ids = { creatures: creatures.map(c => c.iid), walker: walker.iid, opponent: opponent.idx };
    } else {
      const a = __ctPut('Boggart Brute', opponent), b = __ctPut('Serra Angel', opponent);
      a.attacking = b.attacking = you; a.tapped = b.tapped = true;
      g.turnPlayer = opponent; g.combat.attackers = [a, b]; g.recalc();
      q = { type: kind, attackers: [a, b], potential: g.creatures(you), attackingPlayer: opponent };
      ids = { attackers: [a.iid, b.iid], creatures: q.potential.map(c => c.iid) };
    }
    void you.controller.decide(g, q).then(answer => {
      window.__combatAnswer = answer == null ? 'continue' : answer.map(entry => ({ card: entry.card?.iid, target: entry.target?.iid ?? entry.target?.idx, blocker: entry.blocker?.iid, attacker: entry.attacker?.iid }));
    });
    ui.render(); return ids;
  }, kind);
}
async function visibleAction() {
  const box = await confirm().boundingBox();
  assert.ok(box && box.width <= 185 && box.height <= 48, `Compact action: ${JSON.stringify(box)}`);
  assert.ok(await confirm().evaluate(el => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return (hit === el || el.contains(hit)) && r.bottom <= innerHeight; }), 'Action remains reachable');
  assert.equal(await page.locator('.attackallocmodal, .blockmodal, .combatreviewmodal').count(), 0);
  const creature = page.locator('.myboard .mini.ct-combat-pick').first();
  if (await creature.count()) {
    assert.ok(await creature.evaluate(el => {
      const r = el.getBoundingClientRect(), board = el.closest('.mybattlefieldmain').getBoundingClientRect();
      return Math.min(r.bottom, board.bottom) - Math.max(r.top, board.top) >= r.height * .8;
    }), 'At least 80% of the selectable creature stays in view');
  }
}
try {
  await fixture();
  await shot('desktop-main');
  const main = await page.locator('.promptbar .pbtn.primary').boundingBox();
  assert.ok(main.width <= 185 && main.height <= 44, 'Main action is compact');
  check('Full-width battlefield and compact primary action');
  const targetId = await page.evaluate(() => {
    _ui.pendings = [];
    const candidates = _game.creatures(_game.players[3]);
    window.__targetAnswer = null;
    void _ui.me.controller.decide(_game, {type: 'chooseTargets', candidates, min: 1, max: 1, message: 'Choose a creature'})
      .then(answer => { window.__targetAnswer = answer.map(card => card.iid); });
    return candidates[0].iid;
  });
  await card(targetId).click();
  if (await page.evaluate(() => __targetAnswer === null)) await page.locator('.targetprompt .pbtn.primary').click();
  await page.waitForFunction(() => __targetAnswer !== null);
  assert.deepEqual(await page.evaluate(() => __targetAnswer), [targetId]);
  await fixture();
  await page.evaluate(() => {
    _ui.pendings = []; _ui.prioMode = 'full';
    const spell = __ctPut('Swords to Plowshares', _game.players[1], 'stack');
    _game.stack.push({kind:'spell',name:spell.name,card:spell,ctrl:spell.ctrl,targets:[[_game.creatures(_ui.me)[0]]],castOpts:{}});
    window.__priorityAnswer = null;
    void _ui.me.controller.decide(_game,{type:'priority',player:_ui.me,casts:[],acts:[]})
      .then(answer => { window.__priorityAnswer = answer.kind; });
    _ui.render();
  });
  await page.locator('.actionstage .pbtn.primary').click();
  await page.waitForFunction(() => __priorityAnswer === 'pass');
  check('Target drawer leaves all players reachable; stack review preserves explicit Proceed');
  await fixture();
  let ids = await combat('attackers');
  await visibleAction();
  await card(ids.creatures[0]).focus(); await page.keyboard.press('Enter');
  assert.equal(await confirm().isDisabled(), true, 'Unassigned selected creature cannot be submitted');
  assert.equal(await page.evaluate(() => __combatAnswer), null, 'Keyboard selection never confirms');
  assert.match(await card(ids.creatures[0]).getAttribute('aria-label'), /Selected, choose a defender/, 'Pending and assigned attacks have distinct accessible states');
  assert.equal(await card(ids.creatures[0]).evaluate(node => node.classList.contains('ct-attack-pending')), true);
  assert.match(await page.locator(`[data-combat-defender="player-${ids.opponent}"]`).textContent(), /36 life/, 'Defender choice includes current life');
  assert.match(await page.locator(`[data-combat-defender="card-${ids.walker}"]`).getAttribute('aria-label'), /planeswalker, 6 loyalty/, 'Planeswalker is distinguished from its controller');
  await page.locator(`[data-combat-defender="player-${ids.opponent}"]`).click();
  await card(ids.creatures[1]).click();
  await page.locator(`[data-combat-defender="card-${ids.walker}"]`).click();
  assert.deepEqual(await page.evaluate(() => _ui.pending.sel.map(e => e.target.iid ?? e.target.idx)), [ids.opponent, ids.walker]);
  assert.match(await card(ids.creatures[0]).getAttribute('aria-label'), /Attacking AI Dragon/, 'Assigned attacker announces its defender');
  const assignedPower = await page.evaluate(() => _ui.pending.sel.reduce((sum, entry) => sum + Math.max(0, entry.card.power), 0));
  assert.equal(await page.locator('.ct-combat-copy b').textContent(), `2 attackers · ${assignedPower} power`, 'Attack summary updates after split assignment');
  assert.match(await page.locator(`[data-combat-defender="card-${ids.walker}"] .ct-defender-allocation`).textContent(), /1 ⚔ · 2 power/, 'Each defender shows its assigned attackers and power');
  await page.waitForFunction(() => document.querySelectorAll('.ct-combat-lines path').length === 2, null, {timeout: 5000});
  await shot('desktop-attack');
  await page.getByRole('button', {name:'Details', exact:true}).click();
  await page.locator('[data-testid="show-combat-battlefield"]').click();
  assert.equal(await page.evaluate(() => _ui.pending.sel.length), 2, 'Details retains assignments');
  await confirm().click();
  await page.waitForFunction(() => __combatAnswer !== null);
  assert.equal((await page.evaluate(() => __combatAnswer)).length, 2);
  check('Keyboard and click attacks split between a player and planeswalker; details and confirmation retain both');
  await fixture(); ids = await combat('attackers');
  assert.equal(await undo().isDisabled(), true, 'Each decision starts with an empty undo history');
  await page.locator('[data-testid="combat-all-attack"]').click();
  assert.equal(await confirm().isDisabled(), true);
  await page.locator(`[data-combat-defender="player-${ids.opponent}"]`).click();
  assert.equal(await page.evaluate(() => _ui.pending.sel.length), 3);
  await page.locator('[data-testid="combat-clear"]').click();
  assert.equal(await confirm().textContent(), 'No attacks');
  await page.evaluate(() => _ui.render());
  await undo().click();
  assert.equal(await page.evaluate(() => _ui.pending.sel.length), 3, 'Undo restores all cleared assignments after a re-render');
  await page.getByRole('button', {name:'Details', exact:true}).click();
  await undo().click();
  assert.equal(await page.evaluate(() => _ui.pending.attackPending.length), 3, 'Undo in Details restores the waiting group');
  await page.locator('[data-testid="show-combat-battlefield"]').click();
  assert.equal(await confirm().isDisabled(), true);
  await undo().click();
  assert.equal(await undo().isDisabled(), true);
  assert.equal(await page.evaluate(() => __combatAnswer), null, 'Undo never sends a declaration');
  assert.equal(await page.evaluate(() => _ui.arenaDragEnabled), false);
  await drag(card(ids.creatures[0]), card(ids.walker));
  assert.equal(await page.evaluate(() => _ui.pending.sel[0]?.target.iid), ids.walker, 'Combat drag works with ordinary spell dragging off');
  await page.locator('[data-testid="combat-clear"]').click();
  await page.evaluate(() => { _ui.pending.q.forced = [_ui.pending.q.eligible[0]]; _ui.render(); });
  assert.equal(await confirm().isDisabled(), true, 'Forced attacker cannot be skipped');
  check('All attack, clear, and forced-attack confirmation');
  await fixture(); ids = await combat('attackers');
  await page.evaluate(iid => {
    _game.creatures(_ui.me).find(card => card.iid === iid).meta.goadedBy = [_game.players[1]];
    _game.recalc(); _ui.render();
  }, ids.creatures[0]);
  await card(ids.creatures[0]).click();
  assert.equal(await page.locator(`[data-combat-defender="player-${ids.opponent}"]`).isDisabled(), true, 'Goading player cannot receive the selected goaded creature');
  assert.equal(await page.locator(`[data-combat-defender="card-${ids.walker}"]`).isDisabled(), true, 'Planeswalker cannot bypass the goad requirement');
  await page.locator('[data-combat-defender="player-2"]').click();
  assert.equal(await page.evaluate(() => _ui.pending.sel[0].target.idx), 2);
  assert.equal(await page.locator(`[data-combat-defender="player-${ids.opponent}"]`).isDisabled(), false, 'Defender becomes available for other eligible creatures after assignment');
  check('Defender choices explain and respect selected creatures’ attack restrictions');
  await fixture(); ids = await combat('blockers');
  await visibleAction();
  await card(ids.creatures[0]).click();
  await card(ids.creatures[1]).click();
  await page.locator(`[data-combat-attacker="${ids.attackers[0]}"]`).click();
  await compareDefense('desktop');
  check('A pinned defense can be compared, restored and undone without submitting a choice');
  await fixture(); ids = await combat('blockers');
  await visibleAction();
  assert.match(await page.locator('.ct-combat-copy b').textContent(), /2 of 2 unblocked/);
  assert.equal(await page.locator(`[data-combat-attacker="${ids.attackers[1]}"] .ct-battle-coverage`).textContent(), '0 eligible', 'No ground blocker can block Serra Angel');
  await card(ids.creatures[0]).click();
  await card(ids.creatures[1]).click();
  await page.locator(`[data-combat-attacker="${ids.attackers[0]}"]`).click();
  assert.match(await page.locator('.ct-combat-copy b').textContent(), /1 of 2 unblocked · 4 power/);
  await undo().click();
  assert.deepEqual(await page.evaluate(() => [_ui.blockAssignments().length, _ui.pending.blockPending.length]), [0, 2], 'A whole group assignment undoes in one step');
  await page.locator('[data-testid="combat-clear"]').click();
  await card(ids.creatures[0]).click();
  await page.locator(`[data-combat-attacker="${ids.attackers[0]}"]`).click();
  assert.equal(await confirm().isDisabled(), true, 'Menace requires two blockers');
  assert.equal(await page.locator('.ct-defense-open').count(),0,'an illegal partial block is not a forecast');
  assert.match(await page.locator('.ct-combat-copy').textContent(), /at least 2 blockers/);
  await card(ids.creatures[1]).click();
  await page.locator(`[data-combat-attacker="${ids.attackers[0]}"]`).click();
  assert.equal(await confirm().isDisabled(), false);
  assert.equal(await page.evaluate(() => _ui.blockAssignments().length), 2);
  await card(ids.creatures[2]).click();
  await page.locator(`[data-combat-attacker="${ids.attackers[1]}"]`).click();
  assert.equal(await page.evaluate(() => _ui.blockAssignments().length), 2, 'Ground creature cannot block flying');
  await shot('desktop-block');
  await page.getByRole('button', {name:'Details', exact:true}).click();
  await page.locator('[data-testid="show-combat-battlefield"]').click();
  assert.equal(await page.evaluate(() => _ui.blockAssignments().length), 2);
  await confirm().click();
  await page.waitForFunction(() => Array.isArray(__combatAnswer));
  assert.equal((await page.evaluate(() => __combatAnswer)).length, 2);
  check('Blocker-first selection, menace, flying, retained blocks and exact submitted assignments');
  await fixture(); ids = await combat('blockers');
  const otherAttacker = await page.evaluate(() => {
    const card = __ctPut('Humble Defector', _game.players[1]); card.attacking = _ui.me;
    _ui.pending.q.attackers.push(card); _game.combat.attackers = _ui.pending.q.attackers; _game.recalc(); _ui.render(); return card.iid;
  });
  await drag(card(ids.creatures[0]), page.locator(`[data-combat-attacker="${ids.attackers[0]}"]`));
  await drag(card(ids.creatures[0]), page.locator(`[data-combat-attacker="${otherAttacker}"]`));
  assert.deepEqual(await page.evaluate(() => _ui.blockAssignments().map(pair => pair.attacker.iid)), [otherAttacker]);
  assert.equal(await confirm().isDisabled(), false);
  await confirm().click();
  check('Dragging an assigned blocker moves it to the new legal attacker in one gesture');
  for (const viewport of [{width:320,height:568},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1280,height:720}]) {
    await page.setViewportSize(viewport); await fixture(); ids = await combat('attackers');
    await visibleAction();
    if (viewport.width <= 900) {
      assert.equal(await page.locator('#game').getAttribute('data-mobile-view'), 'combat');
      assert.equal(await page.locator('.mobileviewtab[data-view="hand"]').count(), 0, 'Combat replaces the Hand tab');
      assert.equal(await page.locator('.ct-mobile-combat:visible').count(), 1);
    }
    await card(ids.creatures[0]).tap();
    await page.locator(`[data-combat-defender="player-${ids.opponent}"]`).tap();
    assert.equal(await page.evaluate(() => _ui.pending.sel.length), 1);
    if (viewport.width <= 390) {
      await undo().tap();
      assert.equal(await confirm().isDisabled(), true, 'Phone undo restores a pending attacker');
      assert.equal(await page.evaluate(() => _ui.pending.attackPending.length), 1);
      await page.locator(`[data-combat-defender="player-${ids.opponent}"]`).tap();
      for (const box of await page.locator('.ct-defender-choice').evaluateAll(nodes => nodes.map(node => {
        const r = node.getBoundingClientRect(); return {width: r.width, height: r.height};
      }))) assert.ok(box.width >= 44 && box.height >= 44, 'Every defender has a full touch target');
      await card(ids.creatures[1]).tap();
      const walker = page.locator(`[data-combat-defender="card-${ids.walker}"]`);
      await walker.scrollIntoViewIfNeeded(); await walker.tap();
      assert.deepEqual(await page.evaluate(() => _ui.pending.sel.map(entry => entry.target.iid ?? entry.target.idx)), [ids.opponent, ids.walker], 'A phone can split attacks with the scrolled planeswalker choice');
      assert.equal(await confirm().isDisabled(), false);
      await page.locator(`[data-combat-defender="player-${ids.opponent}"]`).scrollIntoViewIfNeeded();
    }
    await shot(`${viewport.width}-attack`);
    await fixture(); ids = await combat('blockers');
    await visibleAction();
    await card(ids.creatures[0]).tap();
    await page.locator(`[data-combat-attacker="${ids.attackers[0]}"]`).tap();
    await card(ids.creatures[1]).tap();
    await page.locator(`[data-combat-attacker="${ids.attackers[0]}"]`).tap();
    assert.equal(await page.evaluate(() => _ui.blockAssignments().length), 2);
    if (viewport.width <= 900) {
      assert.deepEqual(await page.locator('.ct-mobile-combat-blocker').evaluateAll(rows => rows.map(row => Number(row.dataset.blockerId))), ids.creatures.slice(0, 2));
      assert.equal(await page.locator('.ct-mobile-combat-blocker img').count(), 2, 'Assigned blockers display real card faces');
      assert.match(await page.locator('.ct-mobile-combat-roster-title').textContent(), /2\/3 assigned/);
    }
    await shot(`${viewport.width}-block`);
    if ([320,390,844,1280].includes(viewport.width)) {
      await compareDefense(String(viewport.width));
      await card(ids.creatures[0]).tap();
      await page.locator(`[data-combat-attacker="${ids.attackers[0]}"]`).tap();
      await card(ids.creatures[1]).tap();
      await page.locator(`[data-combat-attacker="${ids.attackers[0]}"]`).tap();
      assert.equal(await page.evaluate(()=>_ui.blockAssignments().length),2);
    }
    if (viewport.width === 390) {
      const nav = page.getByRole('navigation', {name: 'Arena view'});
      await nav.getByRole('button', {name: /^Table/i}).tap();
      assert.ok(await page.locator('.opprow:visible').count(), 'Table still opens opponents during combat');
      await nav.getByRole('button', {name: /^Mine/i}).tap();
      assert.equal(await page.evaluate(() => _ui.blockAssignments().length), 2, 'Navigation retains the combat draft');
      assert.equal(await confirm().count(), 0, 'Combat confirmation stays in the Combat tab');
      await page.locator('.myboard .mini').first().tap();
      assert.equal(await page.locator('.sheet:visible').count(), 1, 'Battlefield cards inspect normally outside Combat');
      await page.locator('.sheet').getByRole('button', {name: 'Close', exact: true}).click();
      await page.getByRole('button', {name: 'Open Combat', exact: true}).tap();
      assert.equal(await page.evaluate(() => _ui.blockAssignments().length), 2);
      await page.locator('.ct-mobile-combat-inspect').first().tap();
      await page.locator('.sheet').getByRole('button', {name: 'Close', exact: true}).click();
      assert.equal(await page.locator('#game').getAttribute('data-mobile-view'), 'combat');
      assert.equal(await page.evaluate(() => _ui.blockAssignments().length), 2, 'Inspecting a blocker retains the draft');
      await page.locator('.ct-mobile-combat-incoming .ct-mobile-combat-inspect').first().tap();
      await page.locator('.sheet').getByRole('button', {name: 'Close', exact: true}).click();
      assert.equal(await page.evaluate(() => _ui.blockAssignments().length), 2, 'Inspecting an incoming attacker retains the draft');
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'No page overflow');
    check(`${viewport.width}×${viewport.height}: touch attack and block controls remain reachable`);
  }
  await page.setViewportSize({width:390,height:844});
  await fixture(); ids = await combat('attackers');
  const defenseIds = await page.evaluate(() => {
    const opponent = _game.players[1];
    _game.creatures(opponent).find(card => card.name === 'Humble Defector').tapped = true;
    const angel = __ctPut('Serra Angel', opponent);
    angel.damage = 2;
    _ui.pending.q.eligible[0].damage = 1;
    __ctPut('Doom Blade', opponent, 'hand');
    _game.recalc(); _ui.render();
    return { angel: angel.iid };
  });
  assert.match(await page.locator('.ct-mobile-combat-life').textContent(), /You · 32 life/);
  await page.locator(`[data-combat-defender="player-${ids.opponent}"]`).tap();
  await card(ids.creatures[0]).tap();
  const defense = page.locator(`[data-defense-player="${ids.opponent}"]`);
  assert.equal(await defense.getAttribute('open'), '', 'Selecting a defender opens their public creatures');
  assert.match(await defense.locator('summary').textContent(), /36 life.*3 of 4 creatures untapped/);
  const angel = defense.locator(`[data-defense-card="${defenseIds.angel}"]`);
  // Marked damage sits beside power/toughness, on a line the row already has.
  assert.match(await angel.textContent(), /4\/4\s*2 damage marked.*flying.*vigilance.*Untapped/);
  assert.match(await card(ids.creatures[0]).textContent(), /1 damage marked/);
  assert.doesNotMatch(await page.locator('.ct-mobile-combat').textContent(), /Doom Blade/, 'Combat never includes opponent hand identities');
  await angel.tap();
  await page.locator('.sheet').getByRole('button', {name:'Close', exact:true}).click();
  assert.equal(await page.evaluate(() => _ui.pending.sel.length), 1, 'Inspecting defending creatures preserves attack assignments');
  assert.equal(await defense.getAttribute('open'), '', 'The expanded defense survives inspection');
  await visibleAction();
  await shot('390-defense-context');
  await page.setViewportSize({width:320,height:568});
  await page.waitForFunction(() => innerWidth === 320);
  await angel.scrollIntoViewIfNeeded();
  await visibleAction();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Expanded defending creatures fit a narrow phone');
  await shot('320-defense-context');
  await page.setViewportSize({width:390,height:844});
  await fixture(); ids = await combat('blockers');
  await page.evaluate(() => { _game.combat.attackers[0].damage = 1; _ui.render(); });
  const incomingText = await page.locator(`[data-combat-attacker="${ids.attackers[0]}"]`).textContent();
  assert.match(incomingText, /You · 32 life.*menace/);
  assert.match(incomingText, /1 damage marked/);
  assert.match(await page.locator(`[data-combat-attacker="${ids.attackers[1]}"]`).textContent(), /vigilance/);
  check('Mobile public defender creatures, life totals, keywords and marked damage remain inspectable without losing assignments');
  await fixture(); ids = await combat('attackers');
  await page.evaluate(() => { _ui.pending.q.forced = [_ui.pending.q.eligible[0]]; _ui.render(); });
  assert.equal(await confirm().isDisabled(), true, 'Mobile cannot skip a forced attack');
  await page.locator('[data-testid="combat-all-attack"]').tap();
  assert.equal(await confirm().isDisabled(), true, 'Selected mobile attackers still need a defender');
  await page.locator(`[data-combat-defender="player-${ids.opponent}"]`).tap();
  assert.equal(await page.evaluate(() => _ui.pending.sel.length), 3);
  await page.setViewportSize({width:1440,height:1024});
  await page.locator('.ct-mobile-combat').waitFor({state:'detached'});
  assert.equal(await page.locator('.ct-mobile-combat').count(), 0, 'Desktop never renders the phone workspace');
  assert.equal(await page.evaluate(() => _ui.pending.sel.length), 3, 'Desktop resize retains every attacker');
  await page.setViewportSize({width:390,height:844});
  await page.locator('.ct-mobile-combat').waitFor({state:'visible'});
  assert.equal(await page.evaluate(() => _ui.pending.sel.length), 3);
  await confirm().tap();
  await page.waitForFunction(() => Array.isArray(__combatAnswer));
  assert.deepEqual(await page.evaluate(() => __combatAnswer.map(entry => [entry.card, entry.target])), ids.creatures.map(id => [id, ids.opponent]));
  await fixture(); ids = await combat('blockers');
  await card(ids.creatures[0]).tap();
  await page.locator(`[data-combat-attacker="${ids.attackers[0]}"]`).tap();
  assert.equal(await confirm().isDisabled(), true, 'Mobile menace requires another blocker');
  await card(ids.creatures[1]).tap();
  await page.locator(`[data-combat-attacker="${ids.attackers[0]}"]`).tap();
  assert.equal(await confirm().isDisabled(), false);
  await page.locator('.ct-block-link').first().tap();
  assert.equal(await confirm().isDisabled(), true, 'Removing a blocker revalidates menace');
  await page.locator('[data-testid="combat-clear"]').tap();
  assert.equal(await page.evaluate(() => _ui.blockAssignments().length), 0);
  await card(ids.creatures[2]).tap();
  await page.locator(`[data-combat-attacker="${ids.attackers[1]}"]`).tap();
  assert.equal(await page.evaluate(() => _ui.blockAssignments().length), 0, 'Mobile cannot assign a ground blocker to flying');
  await confirm().tap();
  await page.waitForFunction(() => Array.isArray(__combatAnswer));
  assert.deepEqual(await page.evaluate(() => __combatAnswer), []);
  await fixture(); ids = await combat('blockers');
  await page.locator(`[data-combat-attacker="${ids.attackers[0]}"]`).tap();
  await card(ids.creatures[0]).tap();
  await card(ids.creatures[1]).tap();
  const assignedCard = page.locator(`.ct-mobile-combat-blocker[data-blocker-id="${ids.creatures[0]}"]`);
  await assignedCard.locator('.ct-mobile-combat-card').tap();
  await page.locator('.sheet').getByRole('button', {name:'Close', exact:true}).click();
  assert.equal(await page.evaluate(() => _ui.blockAssignments().length), 2, 'Inspecting an assigned card does not remove the block');
  await assignedCard.getByRole('button', {name:/^Remove /}).tap();
  assert.deepEqual(await page.evaluate(() => _ui.blockAssignments().map(pair => pair.blocker.iid)), [ids.creatures[1]], 'Remove changes only the chosen blocker');
  assert.equal(await confirm().isDisabled(), true, 'Removing the pictured blocker rechecks menace');
  await card(ids.creatures[0]).tap();
  await confirm().tap();
  await page.waitForFunction(() => Array.isArray(__combatAnswer));
  assert.deepEqual(await page.evaluate(() => __combatAnswer.map(pair => [pair.blocker, pair.attacker]).sort()), ids.creatures.slice(0, 2).map(id => [id, ids.attackers[0]]).sort());
  // Apply the accepted public declaration and hold the normal response window.
  await page.evaluate(() => {
    for (const pair of __combatAnswer) {
      const attacker = _game.byIid(pair.attacker), blocker = _game.byIid(pair.blocker);
      attacker.blockedBy.push(blocker); attacker.wasBlocked = true; blocker.blocking = attacker.iid;
    }
    _ui.prioMode = 'full';
    void _ui.me.controller.decide(_game, {type:'priority', player:_ui.me, casts:[], acts:[]});
    _ui.showMobileView('combat');
  });
  const matchup = page.locator(`.ct-mobile-combat-matchup[data-attacker-id="${ids.attackers[0]}"]`);
  assert.equal(await matchup.locator('.ct-mobile-combat-blocker').count(), 2, 'Declared blockers remain beneath their attacker during responses');
  assert.equal(await page.locator('.ct-mobile-combat-remove').count(), 0, 'Declared blocks cannot be edited');
  const art = await matchup.locator('.ct-mobile-combat-blocker img').evaluateAll(images => images.map(img => img.getAttribute('src')));
  const expectedArt = await page.evaluate(ids => ids.map(id => {
    const wrap = document.createElement('span'); wrap.innerHTML = MTG.cardArtHTML(_game.byIid(id)); return wrap.querySelector('img').getAttribute('src');
  }), [ids.creatures[1], ids.creatures[0]]);
  assert.deepEqual(art, expectedArt, 'Each declared blocker uses the actual assigned card artwork');
  await matchup.locator('.ct-mobile-combat-blocker .ct-mobile-combat-card').first().tap();
  await page.locator('.sheet').getByRole('button', {name:'Close', exact:true}).click();
  assert.equal(await matchup.locator('.ct-mobile-combat-blocker').count(), 2);
  assert.match(await page.locator(`.ct-mobile-combat-matchup[data-attacker-id="${ids.attackers[1]}"] .ct-mobile-combat-block-status`).textContent(), /^Unblocked$/);
  await shot('mobile-declared-blockers');
  await page.evaluate(() => {
    const attacker = _game.combat.attackers[0];
    window.__goneBlockers = attacker.blockedBy.slice();
    for (const blocker of attacker.blockedBy) blocker.zone = 'graveyard';
    attacker.blockedBy = [];
    _ui.render();
  });
  assert.equal(await matchup.locator('.ct-mobile-combat-blocker').count(), 0, 'Cards that left combat are not shown as active blockers');
  // Blockers that died are named as such; any other way out of combat is "left combat".
  assert.match(await matchup.locator('.ct-mobile-combat-block-status').textContent(), /^Blocked · blockers died$/);
  await page.evaluate(() => { window.__goneBlockers[0].zone = 'exile'; _ui.render(); });
  assert.match(await matchup.locator('.ct-mobile-combat-block-status').textContent(), /^Blocked · blocker left combat$/);
  check('Mobile attacker-first defense, separate inspect/remove controls and declared blocker artwork during responses');
  await fixture(); await combat('combatReview');
  await page.locator('[data-combat-attacker]').first().tap();
  await page.locator('.sheet').getByRole('button', {name:'Close', exact:true}).click();
  assert.equal(await page.evaluate(() => __combatAnswer), null);
  await shot('mobile-review');
  await confirm().tap();
  await page.waitForFunction(() => __combatAnswer === 'continue');
  await page.getByRole('navigation', {name:'Arena view'}).getByRole('button', {name: /^Combat/i}).tap();
  assert.match(await page.locator('.ct-mobile-combat-history').textContent(), /Boggart Brute/);
  await fixture(); await combat('attackers');
  await page.evaluate(() => { _ui.pending.q.eligible = []; _ui.render(); });
  assert.match(await page.locator('.ct-mobile-combat-empty').textContent(), /No creatures can attack/);
  await confirm().tap();
  await page.waitForFunction(() => Array.isArray(__combatAnswer));
  assert.deepEqual(await page.evaluate(() => __combatAnswer), []);
  check('Mobile forced attacks, exact submission, resize, block restrictions, clear/remove, review and empty roster');
  assert.deepEqual(errors, [], 'No browser errors');
  writeFileSync(`${output}/results.json`, JSON.stringify({ base, checks, errors, failedRequests }, null, 2));
} catch (error) {
  await page.screenshot({path: `${output}/failure.png`});
  writeFileSync(`${output}/failure.json`, JSON.stringify({message: error.message, errors, failedRequests}, null, 2));
  throw error;
} finally { await browser.close(); if(server) server.close(); }
