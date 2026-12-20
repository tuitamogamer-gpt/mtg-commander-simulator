// Short, non-blocking accents for committed attacks, blocks, the clash before
// combat damage and spells entering the Stack.
// Timelines animate disposable decoration, never the live controls or engine state.
'use strict';
(() => {
const U = globalThis.MTG;
// Pair the two sides of a trade only once. A blocker can strike first or
// block several creatures. Its attack should not look like an unblocked hit
// on a player, even when every other creature deals zero damage this step.
function combatFlights({pairs = [], swings}) {
  if (!Array.isArray(swings)) return pairs;
  const attackers = new Map(pairs.map(p => [p.card.iid, new Set((p.targets || []).map(t => t.iid))]));
  const routes = new Map();
  const add = (card, target, guard) => {
    if (!card || !target) return;
    const route = routes.get(card.iid) || {card, targets: [], guard};
    if (guard || attackers.get(card.iid)?.has(target.iid)) route.targets.push(target);
    else route.target = target;
    routes.set(card.iid, route);
  };
  for (const {card, target} of swings) if (attackers.has(card?.iid)) add(card, target, false);
  for (const {card, target} of swings) {
    if (attackers.has(card?.iid) || !attackers.has(target?.iid)) continue;
    if (!routes.get(target.iid)?.targets.some(other => other.iid === card.iid)) add(card, target, true);
  }
  return [...routes.values()];
}
if (U) U.combatFlights = combatFlights;
if (typeof document === 'undefined' || !U?.UI) return;
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
let active = null;
let currentUI = null;
const history = new WeakMap();
const node = (cls, parent) => {
  const el = document.createElement('div'); el.className = cls; parent?.append(el); return el;
};
const suppressed = ui => !ui.game || ui.game.gameOver || ui.game._simulation || ui.accountReplay ||
  ui.reducedMotion || motion.matches || document.hidden || document.body.classList.contains('reduced-motion') ||
  !document.body.classList.contains('game-active');
const clear = () => {
  if (!active) return;
  const state = active; active = null;
  for (const effect of [...state.effects]) effect.remove();
  for (const frame of state.frames) cancelAnimationFrame(frame);
  state.layer.remove();
};
const prune = () => { if (active && (active.game !== active.ui.game || suppressed(active.ui))) clear(); };
new MutationObserver(prune).observe(document.body, {attributes: true, attributeFilter: ['class']});
document.addEventListener('visibilitychange', clear);
window.addEventListener('resize', clear);
// Fixed effects should not linger at obsolete positions when a lane scrolls.
window.addEventListener('scroll', clear, true);
motion.addEventListener('change', clear);
const visible = el => {
  if (!el || el.closest('[hidden], [inert], [aria-hidden="true"]')) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return null;
  // A card inside a scroller may have a rectangle but be completely clipped.
  const x = Math.max(1, Math.min(innerWidth - 1, r.x + r.width / 2));
  const y = Math.max(1, Math.min(innerHeight - 1, r.y + r.height / 2));
  const top = document.elementFromPoint(x, y);
  return top && (el.contains(top) || top.contains(el)) ? r : null;
};
const rect = selectors => {
  for (const el of document.querySelectorAll(selectors)) { const r = visible(el); if (r) return r; }
  return null;
};
const playerRect = (ui, player) => {
  if (!player) return null;
  return rect(player === ui.me ? '.ct-player-head, .mobileviewtab[data-view="mine"]'
    : `.ct-seat[data-focus-player="${player.idx}"], .opprow[data-player-id="${player.idx}"] .opphead`);
};
const cardRect = card => card?.iid == null ? null : rect(`.mini[data-iid="${card.iid}"], .ct-mobile-combat-card[data-iid="${card.iid}"], .hcard[data-iid="${card.iid}"]`);
const center = (r, z) => r && ({x: (r.x + r.width / 2) / z, y: (r.y + r.height / 2) / z});
const timeline = (effect, el, keyframes, duration, delay = 0, easing = 'cubic-bezier(.22,.61,.36,1)') => {
  const animation = el.animate(keyframes, {duration, delay, easing, fill: 'both'});
  effect.animations.push(animation);
};
const ring = (effect, point, kind, delay) => {
  const anchor = node(`actionfx-ring ${kind}`, effect.element);
  anchor.style.left = `${point.x}px`; anchor.style.top = `${point.y}px`;
  const disc = node('actionfx-disc', anchor);
  timeline(effect, disc, [{opacity: 0, transform: 'scale(.45) rotate(-25deg)'},
    {opacity: .8, offset: .2}, {opacity: 0, transform: 'scale(1.35) rotate(35deg)'}], 560, delay);
};
// Two crossed blades and a flash where an attacker and its blocker meet.
const clash = (effect, point, delay) => {
  const anchor = node('actionfx-collision', effect.element);
  anchor.style.left = `${point.x}px`; anchor.style.top = `${point.y}px`;
  for (const turn of [45, -45]) {
    const blade = node('actionfx-blade', anchor);
    timeline(effect, blade, [{opacity: 0, transform: `rotate(${turn}deg) scaleX(.2)`},
      {opacity: 1, transform: `rotate(${turn}deg) scaleX(1.15)`, offset: .3},
      {opacity: 0, transform: `rotate(${turn}deg) scaleX(.9)`}], 620, delay);
  }
  const flash = node('actionfx-flash', anchor);
  timeline(effect, flash, [{opacity: 0, transform: 'scale(.3)'}, {opacity: .9, transform: 'scale(1)', offset: .25},
    {opacity: 0, transform: 'scale(1.6)'}], 620, delay + 60);
};
// A glowing frame drawn over a fighting creature (layer-owned, so renders
// that replace the card underneath cannot cut it short).
const frame = (effect, r, z, kind, delay) => {
  if (!r) return;
  const box = node(`actionfx-frame ${kind}`, effect.element);
  Object.assign(box.style, {left: `${r.x / z}px`, top: `${r.y / z}px`, width: `${r.width / z}px`, height: `${r.height / z}px`});
  timeline(effect, box, [{opacity: 0, transform: 'scale(.92)'}, {opacity: 1, transform: 'scale(1.05)', offset: .25},
    {opacity: .9, transform: 'scale(1.02)', offset: .75}, {opacity: 0, transform: 'scale(1)'}], 980, delay);
};
const banner = (effect, point, icon, title, detail) => {
  const copy = node('actionfx-banner', effect.element);
  copy.style.left = `${point.x}px`; copy.style.top = `${point.y}px`;
  copy.innerHTML = `${U.icon(icon)}<span><b></b><small></small></span>`;
  copy.querySelector('b').textContent = title; copy.querySelector('small').textContent = detail;
  timeline(effect, copy, [{opacity: 0, transform: 'translate(-50%, -50%) scale(.9)'},
    {opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: .16}, {opacity: 1, offset: .8},
    {opacity: 0, transform: 'translate(-50%, -50%) scale(1.03)'}], 1040, 20);
};
const route = (effect, start, end, delay) => {
  const dx = end.x - start.x, dy = end.y - start.y, length = Math.hypot(dx, dy);
  if (length < 12) return;
  const line = node('actionfx-route', effect.element);
  Object.assign(line.style, {left: `${start.x}px`, top: `${start.y}px`, width: `${length}px`, transform: `rotate(${Math.atan2(dy, dx)}rad)`});
  const trace = node('actionfx-trace', line), spark = node('actionfx-spark', line);
  timeline(effect, trace, [{opacity: 0, transform: 'scaleX(0)'}, {opacity: .65, offset: .35, transform: 'scaleX(1)'},
    {opacity: 0, transform: 'scaleX(1)'}], 490, delay);
  timeline(effect, spark, [{opacity: 0, transform: 'translateX(0) scaleX(.5)'}, {opacity: 1, offset: .15},
    {opacity: 0, transform: `translateX(${Math.max(0, length - 18)}px) scaleX(1.5)`}], 360, delay + 45, 'cubic-bezier(.65,0,.35,1)');
};
const label = (effect, point, title, detail, width, height) => {
  const copy = node('actionfx-label', effect.element);
  copy.style.left = `${Math.max(94, Math.min(width - 94, point.x))}px`;
  const preferredY = point.y > height - 140 ? point.y - 80 : point.y + 40;
  copy.style.top = `${Math.max(24, Math.min(height - 60, preferredY))}px`;
  const strong = document.createElement('b'); strong.textContent = title;
  const small = document.createElement('span'); small.textContent = detail;
  copy.append(strong, small);
  timeline(effect, copy, [{opacity: 0, transform: 'translate(-50%, 6px)'},
    {opacity: 1, transform: 'translate(-50%, 0)', offset: .2}, {opacity: 1, offset: .7},
    {opacity: 0, transform: 'translate(-50%, -5px)'}], 760, 80);
};
// Live combat on the table: just before a damage step, every attacker charges
// its blockers or the defending player. The engine waits 700 ms × game speed
// before it deals the damage (engine2.js combatPace), so the charge lands as
// the damage is dealt; the numbers, life totals and deaths then follow on the
// table itself (ui.js showDamageEffect, zone moves). The card that moves is a
// copy; the real card stays in place, faded, and is never touched.
const phone = window.matchMedia('(max-width: 900px)');
const liveCombat = ui => ui.combatAnimationEnabled !== false && Number(ui.game?.speedFactor) > 0;
const pace = ui => Number(ui.game?.speedFactor) || 1;
const cardElement = card => {
  if (card?.iid == null) return null;
  for (const el of document.querySelectorAll(`.ct-mobile-combat-card[data-iid="${card.iid}"], .mini[data-iid="${card.iid}"]`)) {
    // In the phone's Combat view only the card's art charges, not its row.
    const face = el.classList.contains('ct-mobile-combat-card') ? el.querySelector('.ct-mobile-combat-art') || el : el;
    if (visible(face)) return face;
  }
  return null;
};
const playerElement = (ui, player) => {
  if (!player) return null;
  // In order of preference: the life total in view, then the seat.
  // On a phone's Combat view an opponent's seat is out of view: the attacker's
  // own "→ player" line stands for it.
  const assignment = `.ct-mobile-combat-assignment[data-defender-player="${player.idx}"]`;
  const selectors = player === ui.me ? ['.ct-mobile-combat-life', '.ct-player-head .melife', '.ct-player-head', '.mobileviewtab[data-view="mine"]']
    : [`.opprow[data-player-id="${player.idx}"] .opplife`, `.ct-seat[data-focus-player="${player.idx}"]`, `.opprow[data-player-id="${player.idx}"] .opphead`, assignment];
  for (const selector of selectors) for (const el of document.querySelectorAll(selector)) if (visible(el)) return el;
  return null;
};
const chargingCards = iid => document.querySelectorAll(`.mini[data-iid="${iid}"], .ct-mobile-combat-card[data-iid="${iid}"] .ct-mobile-combat-art`);
// Sample one curved flight for both the raised card and its wake. No per-frame
// layout reads. The leading edge is pinned to the measured contact point.
function flight(effect, ghost, start, x, y, ux, uy, index, approach, hold, recoil, guard) {
  const len = Math.hypot(x, y);
  const side = index % 2 ? -1 : 1;
  const lift = Math.min(64, len * .16, innerWidth * .055);
  const stagger = Math.min(approach * .16, index * 38);
  const prep = Math.min(300, (approach - stagger) * .32);
  const dash = approach - stagger - prep;
  const angle = Math.atan2(uy, ux) * 180 / Math.PI;
  const startX = -ux * Math.min(14, len * .12), startY = -uy * Math.min(14, len * .12);
  const transform = (dx, dy, tilt, scale) =>
    `perspective(650px) translate3d(${dx}px,${dy}px,0) rotateX(${uy * tilt}deg) rotateY(${-ux * tilt}deg) rotateZ(${side * tilt * .48}deg) scale(${scale})`;
  const home = transform(0, 0, 0, 1);
  const ready = transform(startX, startY, -7, 1.09);
  const touch = transform(x, y, 0, 1.06);
  const frames = [{transform: home, offset: 0, easing: 'cubic-bezier(.2,.75,.35,1)'}];
  const path = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, p = t * t * (1.65 - .65 * t);
    const arc = 4 * p * (1 - p) * side * lift;
    const dx = startX * (1 - p) + p * x - uy * arc, dy = startY * (1 - p) + p * y + ux * arc;
    const pose = transform(dx, dy, -7 * (1 - p) + 15 * Math.sin(Math.PI * p), 1.09 + .11 * Math.sin(Math.PI * p) - .03 * p);
    const offset = (prep + t * dash) / (prep + dash);
    frames.push({transform: i === 0 ? ready : i === 14 ? touch : pose, offset});
    path.push([start.x + dx, start.y + dy, p, offset]);
  }
  timeline(effect, ghost, frames, prep + dash, stagger, 'linear');
  const returning = ghost.animate([
    {transform: touch, offset: 0},
    {transform: transform(x - ux * 6, y - uy * 6, -3, 1.02), offset: .33 * hold / (hold + recoil)},
    {transform: touch, offset: hold / (hold + recoil), easing: 'cubic-bezier(.18,.67,.2,1)'},
    {transform: home, offset: 1},
  ], {duration: hold + recoil, delay: approach, fill: 'forwards'});
  effect.animations.push(returning);
  if (len < 45) return;
  // Keep the stroke local to the span of the flight, even on a 4K desktop.
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const stroke = document.createElementNS(svg.namespaceURI, 'path');
  const x0 = Math.min(...path.map(row => row[0])) - 12, y0 = Math.min(...path.map(row => row[1])) - 12;
  const w = Math.max(...path.map(row => row[0])) - x0 + 12, h = Math.max(...path.map(row => row[1])) - y0 + 12;
  svg.setAttribute('class', 'duel-wake' + (guard ? ' is-guard' : ''));
  Object.assign(svg.style, {left: x0+'px', top: y0+'px', width: w+'px', height: h+'px'});
  stroke.setAttribute('d', path.map(([px,py],i) => (i ? 'L' : 'M') + (px-x0) + ' ' + (py-y0)).join(' '));
  stroke.setAttribute('pathLength','100');
  const guide = stroke.cloneNode(); guide.setAttribute('class','duel-guide');
  svg.append(guide, stroke); effect.element.append(svg);
  timeline(effect, stroke, path.map(([, , p, offset]) => ({offset, strokeDashoffset: String(100 * (1 - p)), opacity: Math.min(1, 5 * p)})),
    prep + dash, stagger, 'linear');
  timeline(effect, svg, [{opacity:0}, {opacity:1, offset:.23}, {opacity:1, offset:approach / (approach + 250)}, {opacity:0}], approach + 250);
  ghost.style.setProperty('--flight-angle', angle + 'deg');
}

function impact(effect, point, approach, guard, index, angle, size) {
  const burst = node('duel-contact' + (guard ? ' is-guard' : ''), effect.element);
  Object.assign(burst.style, {left:point.x+'px', top:point.y+'px', transform:`rotate(${angle}rad)`});
  if (guard && index < 3) {
    const spark = node('duel-muse', burst);
    spark.style.width = Math.min(275, Math.max(130, size * 1.9)) + 'px';
    spark.style.animationDelay = (approach - 315) + 'ms';
  }
  // Sparks follow ballistic arcs instead of moving as a solid halo.
  for (let i = 0; i < (index < 3 ? 12 : 4); i++) {
    const theta = 2.4 * i + index, speed = Math.min(100, size * .7 + 20) * (.48 + (i * 7 % 11) / 18);
    const dx = speed * Math.cos(theta), dy = speed * Math.sin(theta);
    const particle = node('duel-ember', burst);
    const at = (t, scale) => {
      const fall = t * t * 24;
      return `translate(${dx * t + fall * Math.sin(angle)}px,${dy * t + fall * Math.cos(angle)}px) rotate(${theta}rad) scaleX(${scale})`;
    };
    timeline(effect, particle, [
      {opacity:0, transform:at(0,.25)}, {opacity:1, transform:at(.38,1.2), offset:.18},
      {opacity:.85, transform:at(.8,.55), offset:.6}, {opacity:0, transform:at(1,.1)},
    ], 330 + (i % 5) * 57, approach - 20, 'linear');
  }
}
function charge(effect, ui, pairs, z, late = 0) {
  // The engine's pause began when the event was sent; this paint comes a few
  // frames later. Land just before the damage, whatever the frame rate.
  const speed = pace(ui), approach = Math.round(Math.min(3000, Math.max(220, 700 * speed - late - 60)));
  const hold = Math.round(150 * speed), recoil = Math.round(Math.min(900, Math.max(200, 260 * speed)));
  let charged = 0;
  // Which attackers charged and why others did not (inspectable in tests).
  const record = U.lastCombatCharge = {charged: [], skipped: []};
  for (const {card, targets = [], target, guard} of pairs.slice(0, 10)) {
    const source = cardElement(card);
    const blockers = targets.map(cardElement).filter(Boolean);
    // A blocked attacker charges only a blocker in view, never the player.
    const destination = targets.length ? blockers[0] : target?.iid != null ? cardElement(target) : playerElement(ui, target);
    if (!source || !destination) {
      // Only a missing attacker is looked up. With the attacker in view this was
      // `false`, and `false?.getBoundingClientRect()` threw: the whole charge
      // stopped whenever a blocker or the defender was out of view.
      const mini = source ? null : document.querySelector(`.mini[data-iid="${card?.iid}"]`), r = mini?.getBoundingClientRect();
      const over = r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      record.skipped.push({iid: card?.iid, reason: !source ? 'attacker not in view' : targets.length ? 'blocker not in view' : 'defender not in view',
        ...(over ? {covered: `${over.tagName}.${String(over.className).slice(0, 60)}`, rect: [r.x, r.y, r.width, r.height].map(Math.round)} : {})});
      continue;
    }
    const from = source.getBoundingClientRect(), to = destination.getBoundingClientRect();
    const dx = (to.x + to.width / 2 - from.x - from.width / 2) / z, dy = (to.y + to.height / 2 - from.y - from.height / 2) / z;
    const distance = Math.hypot(dx, dy);
    if (distance < 8) { record.skipped.push({iid: card.iid, reason: 'already at its target'}); continue; }
    record.charged.push(card.iid);
    // Stop at contact: the copy's leading edge meets the target, not its centre.
    const reach = Math.max(0, distance - Math.min(60, Math.min(from.height, to.height) / z * .42));
    const ux = dx / distance, uy = dy / distance, x = ux * reach, y = uy * reach;
    const ghost = node('actionfx-charge', effect.element);
    ghost.dataset.iid = String(card.iid);
    Object.assign(ghost.style, {left: `${from.x / z}px`, top: `${from.y / z}px`, width: `${from.width / z}px`, height: `${from.height / z}px`});
    // A picture of the card, not a second control: no ids, focus or buttons.
    const copy = source.cloneNode(true);
    for (const el of [copy, ...copy.querySelectorAll('[id], [tabindex], [role]')]) { el.removeAttribute('id'); el.removeAttribute('tabindex'); el.removeAttribute('role'); }
    copy.querySelectorAll('button, a[href], input, select, textarea').forEach(el => el.replaceWith(...el.childNodes));
    ghost.append(copy);
    source.classList.add('fx-charging');
    effect.charging.push(card.iid);
    if (guard) ghost.classList.add('is-guard');
    flight(effect, ghost, center(from, z), x, y, ux, uy, charged, approach, hold, recoil, guard);
    const contact = {x: (from.x + from.width / 2) / z + x, y: (from.y + from.height / 2) / z + y};
    impact(effect, contact, approach, blockers.length > 0, charged++, Math.atan2(dy, dx), from.width / z);
    if (blockers.length) {
      clash(effect, contact, approach - 40);
      for (const blocker of blockers.slice(0, 3)) {
        // Blockers brace: a small step towards the attacker as it arrives.
        const r = blocker.getBoundingClientRect(), bx = -ux * 10, by = -uy * 10;
        const brace = node('actionfx-brace', effect.element);
        Object.assign(brace.style, {left: `${r.x / z}px`, top: `${r.y / z}px`, width: `${r.width / z}px`, height: `${r.height / z}px`});
        timeline(effect, brace, [{opacity: 0, transform: 'translate(0, 0)'}, {opacity: 1, transform: `translate(${bx}px, ${by}px)`, offset: .5},
          {opacity: 0, transform: 'translate(0, 0)'}], approach * .7 + hold, approach * .45);
      }
    } else ring(effect, contact, 'meet', approach - 60);
  }
  return charged ? approach + Math.max(700, hold + recoil + 80) : 0;
}
// A phone shows a combat in its Combat view. The view opens for the charge
// (openPhoneCombat) and for a combat decision (battlefield-combat.js, through
// notePhoneCombatView). Whoever opened it, the view the player had comes back
// when combat is over, unless the player chose another view in the meantime.
let phoneCombat = null;
// What the Combat view is there for: the combat phase itself, and a combat
// decision. A main-phase or end-step decision is answered on the board.
const COMBAT_DECISIONS = ['attackers', 'blockers', 'combatReview'];
const combatHolds = ui => !!ui.game && !ui.game.gameOver && (ui.game.phase === 'combat' ||
  (ui.pendings?.length ? ui.pendings : [ui.pending]).some(pd => COMBAT_DECISIONS.includes(pd?.q?.type)));
// The view fades in and out rather than cutting. Opacity only: the charge
// measures the cards' places while the view appears. Its contents fade, not
// the panel: a transparent panel showed the playmat behind it, a bright flash
// between two dark views.
const combatPane = () => document.querySelector("#game[data-mobile-view='combat'] .ct-mobile-combat");
const fadeContents = (pane, frames, options) => [...pane.children].map(child => child.animate(frames, options));
function openPhoneCombat(ui) {
  if (!phone.matches || ui.pending || ui.react) return;
  clearTimeout(phoneCombat?.timer);
  if (phoneCombat) phoneCombat.timer = null;
  const switching = ui.mobileView !== 'combat';
  if (switching) phoneCombat = {ui, view: ui.mobileView || 'mine', timer: null};
  else if (phoneCombat?.ui !== ui) return;
  ui.mobileView = 'combat'; ui.utilityDrawerOpen = false; ui.render();
  const pane = switching && combatPane();
  if (pane) fadeContents(pane, [{opacity: 0}, {opacity: 1}], {duration: 180, easing: 'ease-out'});
}
function closePhoneCombat(ui, after) {
  const entry = phoneCombat;
  if (!entry || entry.ui !== ui) return;
  const leave = () => {
    if (phoneCombat !== entry) return;
    // Combat again (a second combat phase, a combat decision that opened
    // during the fade): the view stays, and so does the way back.
    if (combatHolds(ui)) return;
    phoneCombat = null;
    if (ui.mobileView === 'combat') { ui.mobileView = entry.view; ui.render(); }
  };
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    entry.timer = null;
    if (phoneCombat !== entry) return;
    if (ui.mobileView !== 'combat') { phoneCombat = null; return; }
    // Still in combat (more damage steps, end of combat): look again shortly.
    if (combatHolds(ui)) { closePhoneCombat(ui, 500); return; }
    const pane = !suppressed(ui) && combatPane();
    if (!pane) { leave(); return; }
    // leave() checks again, and cancelling the fade shows the view fully.
    const fades = fadeContents(pane, [{opacity: 1}, {opacity: 0}], {duration: 160, easing: 'ease-in', fill: 'forwards'});
    let finished = false;
    const done = () => { if (finished) return; finished = true; leave(); fades.forEach(fade => fade.cancel()); };
    if (fades.length) fades[fades.length - 1].onfinish = done;
    // A render during the fade may replace the faded parts: leave on time anyway.
    setTimeout(done, fades.length ? 220 : 0);
  }, after);
}
// A combat decision opened the Combat view over `previous`.
U.UI.prototype.notePhoneCombatView = function(previous) {
  if (!phone.matches || phoneCombat?.ui === this) return;
  clearTimeout(phoneCombat?.timer);
  phoneCombat = {ui: this, view: previous && previous !== 'combat' ? previous : 'mine', timer: null};
};
// Asked after every render: with no charge to wait for, the way back starts
// as soon as nothing holds the view.
function settlePhoneCombat(ui) {
  const entry = phoneCombat;
  if (!entry || entry.ui !== ui || entry.timer) return;
  if (ui.mobileView !== 'combat') { phoneCombat = null; return; }
  if (!combatHolds(ui)) closePhoneCombat(ui, 260);
}
function paint(state, event, kind, shownAt = performance.now()) {
  if (active !== state || state.game !== state.ui.game || suppressed(state.ui)) { prune(); return; }
  const ui = state.ui, z = ui.viewportZoom(state.layer), width = innerWidth / z, height = innerHeight / z;
  if (state.effects.size >= 6) state.effects.values().next().value.remove();
  const element = node(`actionfx-${kind}`, state.layer);
  const effect = {element, animations: [], charging: [], timer: null, remove() {
    clearTimeout(this.timer); this.animations.forEach(animation => animation.cancel()); this.element.remove(); state.effects.delete(this);
    for (const iid of this.charging) for (const card of chargingCards(iid)) card.classList.remove('fx-charging');
    if (!state.effects.size && !state.frames.size) { state.layer.remove(); if (active === state) active = null; }
  }};
  state.effects.add(effect);
  const player = event.player || event.card?.ctrl;
  if (kind === 'attack') {
    let drawn = 0;
    for (const {card, target} of (event.attacks || []).slice(0, 8)) {
      const start = center(cardRect(card) || playerRect(ui, player), z);
      const end = center(cardRect(target) || playerRect(ui, target?.idx != null ? target : target?.protector || target?.ctrl), z);
      if (!start || !end) continue;
      const delay = drawn++ * 26;
      ring(effect, start, 'commit', delay); route(effect, start, end, delay);
    }
    const origin = center(playerRect(ui, player), z);
    if (origin) label(effect, origin, `${event.count} ATTACKER${event.count === 1 ? '' : 'S'}`, 'Attack declared', width, height);
  } else if (kind === 'block') {
    // Each blocker raises a guard and meets its attacker.
    let drawn = 0;
    for (const {card, target} of (event.blocks || []).slice(0, 8)) {
      const blockerRect = cardRect(card), attackerRect = cardRect(target);
      const start = center(blockerRect, z), end = center(attackerRect, z);
      if (!start || !end) continue;
      const delay = Math.min(drawn++, 6) * 40;
      frame(effect, blockerRect, z, 'blocker', delay); frame(effect, attackerRect, z, 'attacker', delay + 200);
      ring(effect, start, 'guard', delay); route(effect, start, end, delay); ring(effect, end, 'meet', delay + 260);
    }
    const blocker = event.blocks?.[0]?.card;
    const origin = center(cardRect(blocker) || playerRect(ui, blocker?.ctrl), z);
    const n = event.blocks?.length || 0;
    if (origin) label(effect, origin, `${n} BLOCKER${n === 1 ? '' : 'S'}`, 'Blocks declared', width, height);
  } else if (kind === 'clash') {
    // The moment before simultaneous combat damage: every fight is framed and
    // marked between its creatures, every unblocked attacker gathers itself.
    // With live combat the attackers then charge (charge above).
    const live = liveCombat(ui);
    let blocked = 0, open = 0, drawn = 0;
    for (const {card, targets = [], target} of (event.pairs || []).slice(0, 10)) {
      const attackerRect = cardRect(card), attacker = center(attackerRect, z);
      const delay = Math.min(drawn++, 6) * 50;
      frame(effect, attackerRect, z, 'attacker', delay);
      if (!targets.length) {
        open++;
        const defender = center(cardRect(target) || playerRect(ui, target?.idx != null ? target : target?.ctrl), z);
        if (attacker) ring(effect, attacker, 'commit', delay);
        if (attacker && defender && !live) route(effect, attacker, defender, delay + 120);
        continue;
      }
      blocked++;
      for (const blocker of targets.slice(0, 3)) {
        const guardRect = cardRect(blocker), guard = center(guardRect, z);
        frame(effect, guardRect, z, 'blocker', delay + 40);
        if (!attacker || !guard || live) continue;
        clash(effect, {x: (attacker.x + guard.x) / 2, y: (attacker.y + guard.y) / 2}, delay + 80);
        route(effect, attacker, guard, delay);
      }
    }
    const step = event.combatStep === 'first' ? 'FIRST STRIKE' : 'COMBAT DAMAGE';
    const detail = [blocked && `${blocked} blocked`, open && `${open} unblocked`].filter(Boolean).join(' · ') || 'Damage is dealt';
    // Live, the charge itself shows the fights; a banner would cover the seats.
    if (!live) banner(effect, {x: width / 2, y: height * .45}, event.combatStep === 'first' ? 'first-strike' : 'attack', step, detail);
    const length = live ? charge(effect, ui, combatFlights(event), z, performance.now() - shownAt) : 0;
    if (length) {
      effect.timer = setTimeout(() => effect.remove(), Math.max(1180, length));
      closePhoneCombat(ui, length + 900);
      return;
    }
  } else {
    const start = center(cardRect(event.card) || playerRect(ui, player), z);
    // Review/Stack surfaces can be absent on a phone: its Stack tab is the
    // destination. Never move to a guessed target or announce spell success.
    const end = center(rect('.actionstageart, .stackpop:not(.reveal), .center .stackitem, .mobileviewtab[data-view="stack"], .ct-decision-heading'), z)
      || {x: width * .5, y: Math.max(80, height * .45)};
    if (start) route(effect, start, end, 0);
    ring(effect, end, 'spell', 140); ring(effect, end, 'echo', 230);
    label(effect, end, 'INSTANT CAST', event.name || event.card?.name || 'Instant spell', width, height);
  }
  effect.timer = setTimeout(() => effect.remove(), kind === 'clash' || kind === 'block' ? 1180 : 960);
}
U.UI.prototype.showActionEffect = function(event, {replay = false} = {}) {
  prune();
  if (replay || suppressed(this) || currentUI && currentUI !== this || !event) return;
  const kind = event.type === 'combat' && event.kind === 'attackersDeclared' && event.count > 0 ? 'attack'
    : event.type === 'combat' && event.kind === 'blockersDeclared' && event.blocks?.length ? 'block'
    : event.type === 'gameEffect' && event.kind === 'combatClash' && event.pairs?.length ? 'clash'
    : event.type === 'cardPlayed' && event.kind === 'spell' && event.spellTypes?.includes('Instant') &&
      event.card && !event.card.faceDown && !event.card.hidden ? 'instant' : null;
  if (!kind) return;
  if (history.get(this)?.game !== this.game) history.set(this, {game: this.game, seen: new WeakSet()});
  const seen = history.get(this).seen;
  if (seen.has(event)) return;
  if (active && (active.ui !== this || active.game !== this.game)) clear();
  if (!active) {
    const layer = node('actionfx-layer', document.body);
    layer.setAttribute('aria-hidden', 'true'); layer.inert = true;
    active = {ui: this, game: this.game, layer, effects: new Set(), frames: new Set()};
  }
  const state = active;
  if (state.frames.size >= 6) return;
  seen.add(event);
  if (kind === 'clash' && liveCombat(this)) openPhoneCombat(this);
  // Wait for the event's ordinary arena render before measuring destinations.
  const schedule = callback => {
    const id = requestAnimationFrame(() => { state.frames.delete(id); callback(); }); state.frames.add(id);
  };
  const shownAt = performance.now();
  schedule(() => { if (active === state) schedule(() => paint(state, event, kind, shownAt)); });
};
// A new game can replace the UI without another event arriving. Clear old
// decorations at that render, and also when preferences change mid-effect.
const renderArena = U.UI.prototype.renderArena;
U.UI.prototype.renderArena = function(...args) {
  if (active && (active.ui !== this || active.game !== this.game || suppressed(this))) clear();
  currentUI = this;
  const result = renderArena.apply(this, args);
  // A render may replace a charging card; the new one stays faded too.
  if (active) for (const effect of active.effects) for (const iid of effect.charging || [])
    for (const card of chargingCards(iid)) card.classList.add('fx-charging');
  settlePhoneCombat(this);
  return result;
};
})();
