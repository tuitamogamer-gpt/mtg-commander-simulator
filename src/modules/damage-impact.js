// Heavy hits decorate the existing damage number. Their geometry uses only
// public anchors captured when damage is dealt, never a later board state.
'use strict';
(() => {
  const U = globalThis.MTG;
  if (typeof document === 'undefined' || !U?.UI) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const lastBatchHit = new WeakMap();
  const seatHits = new WeakMap();
  const tau = 2 * Math.PI;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const unit = x => clamp(x, 0, 1);

  // A fork follows the line of force. Subdivide it once per hit rather
  // than re-randomising every frame (which looks like a flickering screen).
  function arc(x, y, random) {
    const length = Math.hypot(x, y);
    const count = clamp(Math.ceil(length / 17), 7, 44);
    const points = [];
    for (let i = 0; i <= count; i++) {
      const p = i / count;
      const across = Math.sin(p * Math.PI) * Math.min(24, length * .095) *
        ((random() - .5) * 1.5 + Math.sin(p * 8) * .65);
      points.push([x * p - y / length * across, y * p + x / length * across]);
    }
    return points;
  }

  function drawArc(ctx, points, progress, tint, width) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    const end = progress * (points.length - 1);
    for (let i = 1; i <= end; i++) ctx.lineTo(...points[i]);
    const i = Math.floor(end), next = points[i + 1];
    if (next) ctx.lineTo(points[i][0] + (next[0] - points[i][0]) * (end - i),
      points[i][1] + (next[1] - points[i][1]) * (end - i));
    ctx.lineJoin = 'round';
    for (const [scale, color] of [[7, tint + '18'], [3, tint + '56'], [1, '#fff9df']]) {
      ctx.lineWidth = width * scale;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }

  function burst(ui, impact, { vp, x, y, hitX, hitY, source, radius, phone, power, duration, windup, delay, combat, lethal }) {
    // Crop the canvas to the flight and burst. Bound both the number of live
    // surfaces and total pixels when a spell hits an entire table of tokens.
    const layers = document.querySelectorAll('.gamefxlayer .damage-burst');
    if (layers.length >= (phone ? 2 : 3)) {
      if (!lethal) return;
      layers[0].remove();
    }
    const canvas = document.createElement('canvas');
    canvas.className = 'damage-burst';
    const pad = radius * 1.45;
    const left = Math.max(0, Math.min(x - pad, source.x - 52));
    const top = Math.max(0, Math.min(y - pad, source.y - 52));
    const width = Math.ceil(Math.min(vp.width, Math.max(x + pad, source.x + 52)) - left);
    const height = Math.ceil(Math.min(vp.height, Math.max(y + pad, source.y + 52)) - top);
    if (width <= 0 || height <= 0) return;
    const ratio = Math.min(1.65, window.devicePixelRatio || 1, Math.sqrt((phone ? 210000 : 520000) / (width * height)));
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    Object.assign(canvas.style, {left: left - hitX + 'px', top: top - hitY + 'px',
      width: width + 'px', height: height + 'px'});
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.translate(x - left, y - top);
    impact.prepend(canvas);

    const dx = source.x - x, dy = source.y - y;
    const axis = Math.atan2(-dy, -dx);
    const fire = lethal ? '#ff4523' : combat ? '#ff793a' : '#ff9a42';
    const spark = combat ? '#ffe59a' : '#a6efff';
    // Cosmetic entropy is isolated from the match and replay RNG.
    let seed = Math.round(x * 113 + y * 57 + power * 743);
    const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
    const bolt = windup ? arc(-dx, -dy, random) : null;
    const forks = bolt ? [.24, .45, .61, .78].map((p, i) => {
      const at = bolt[Math.floor(p * (bolt.length - 1))];
      const theta = axis + (i % 2 ? 1 : -1) * (.4 + random() * .8);
      const distance = Math.min(Math.hypot(dx, dy) * .23, radius * .7) * (.6 + random() * .55);
      return { at, p, points: arc(distance * Math.cos(theta), distance * Math.sin(theta), random) };
    }) : [];
    const shards = Array.from({ length: Math.floor((phone ? 18 : 30) * power) }, (_, i) => {
      const a = axis + i * 2.39996 + random() * .42;
      const speed = radius * (.32 + random() * .88);
      return { vx: speed * Math.cos(a), vy: speed * Math.sin(a), angle: a,
        spin: 5 + random() * 10, size: radius * (.022 + .055 * random()),
        duration: .48 + random() * .52, delay: random() * .085 };
    });
    const cracks = Array.from({ length: 7 }, (_, i) => {
      const a = axis + i * tau / 7 + random() * .25;
      const r = radius * (.48 + random() * .4);
      return arc(r * Math.cos(a), r * Math.sin(a), random);
    });
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    glow.addColorStop(0, '#fff5b7');
    glow.addColorStop(.18, '#ffba5aef');
    glow.addColorStop(.44, fire + '85');
    glow.addColorStop(1, fire + '00');
    const game = ui.game;
    const start = performance.now() + delay;
    const frame = now => {
      if (!canvas.isConnected) return;
      if (ui.game !== game || document.hidden || ui.reducedMotion || reduced.matches ||
          document.body.classList.contains('reduced-motion') || !document.body.classList.contains('game-active') ||
          (combat && ui.combatAnimationEnabled === false) || now >= start + duration) {
        canvas.remove();
        return;
      }
      requestAnimationFrame(frame);
      if (now < start) return;
      const elapsed = now - start;
      const t = (elapsed - windup) / (duration - windup);
      ctx.clearRect(left - x, top - y, width, height);
      ctx.globalCompositeOperation = 'lighter';
      if (bolt && t < .32) {
        ctx.save();
        ctx.translate(dx, dy);
        ctx.globalAlpha = unit(1 - t / .32);
        const progress = unit(elapsed / windup);
        drawArc(ctx, bolt, progress, spark, phone ? 1.8 : 2.8);
        for (const branch of forks) if (progress > branch.p) {
          ctx.save();
          ctx.translate(...branch.at);
          drawArc(ctx, branch.points, unit((progress - branch.p) * 5), spark, 1);
          ctx.restore();
        }
        ctx.restore();
      }
      if (t < 0) return;
      const push = 1 - (1 - t) ** 5;
      ctx.save();
      ctx.globalAlpha = (1 - t) ** 2;
      const size = .42 + push * .8;
      ctx.scale(size, size);
      ctx.fillStyle = glow;
      ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
      ctx.restore();
      if (t < .56) {
        ctx.globalAlpha = (1 - t / .56) ** 2;
        for (const path of cracks) drawArc(ctx, path, unit(t * 7 + .22), fire, 1.6);
        // The two sides of the broken shock front separate as it expands.
        for (let i = 0; i < 8; i++) {
          ctx.beginPath();
          const a = axis + i * tau / 8;
          ctx.arc(0, 0, radius * (.13 + push * (.83 + (i % 3) * .035)), a, a + .76 - push * .21);
          ctx.lineWidth = 1 + 3 * (1 - push);
          ctx.strokeStyle = i % 2 ? fire : '#ffedbe';
          ctx.stroke();
        }
      }
      for (const [i, shard] of shards.entries()) {
        const p = (t - shard.delay) / shard.duration;
        if (p <= 0 || p >= 1) continue;
        const travel = 1 - (1 - p) ** 3;
        const sx = shard.vx * travel, sy = shard.vy * travel + radius * p * p * .35;
        const length = shard.size * (1 - p);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.globalAlpha = unit((1 - p) * 1.8);
        ctx.rotate(shard.angle);
        ctx.fillStyle = fire;
        ctx.fillRect(-length * 3.8 * (1 - travel), -.7, length * 3.8 * (1 - travel), 1.4);
        ctx.rotate(shard.spin * p);
        ctx.fillStyle = i % 3 === 0 ? spark : '#ffd383';
        ctx.beginPath();
        ctx.moveTo(length * 1.5, 0);
        ctx.lineTo(-length, length * .38);
        ctx.lineTo(-length * .46, -length * .32);
        ctx.fill();
        ctx.restore();
      }
    };
    requestAnimationFrame(frame);
  }

  // One simultaneous combat step can contain dozens of hits. The engine
  // emits the final, post-prevention damage for each recipient before the
  // life changes settle. Never combine across steps, seats or infect.
  function seatImpact(ui, event, impact, options) {
    const { vp, rect, x, y, hitX, hitY, calm, delay, fan } = options;
    const game = ui.game, player = event.targetPlayer || event.target;
    const batch = game?._damageEventQueue;
    const type = event.infect ? 'infect' : 'damage';
    let hits;
    if (batch && player) {
      if (!seatHits.has(batch)) seatHits.set(batch, new Map());
      const players = seatHits.get(batch);
      hits = players.get(player);
      if (!hits || hits.step !== event.combatStep) {
        hits = { step: event.combatStep };
        players.set(player, hits);
      }
    }
    const previous = hits?.[type];
    const amount = options.amount + (previous?.amount || 0);
    const slot = previous?.slot ?? (hits ? Number(!!(hits.damage || hits.infect)) : fan % 2);
    const wait = previous?.wait ?? delay;
    previous?.impact.remove();
    if (hits) hits[type] = { impact, amount, slot, wait };

    const number = impact.querySelector('strong'), caption = impact.querySelector('small');
    const readout = document.createElement('div');
    readout.className = 'damage-readout';
    number.textContent = (event.infect ? '' : '−') + amount;
    readout.append(number, caption);
    impact.append(readout);
    impact.classList.add('damage-pulse', 'seat-hit');
    impact.classList.toggle('is-still', calm);
    impact.classList.toggle('heavy-hit', amount >= 5);
    impact.classList.toggle('critical-hit', amount >= 10);
    impact.classList.toggle('infect-hit', !!event.infect);
    impact.classList.toggle('self-hit', !event.infect && player === ui.me);
    impact.classList.toggle('secondary-hit', slot > 0);

    // The normal and first-strike labels describe damage, not a predicted
    // elimination. Lifelink and effects that preserve life settle in the
    // batch, sometimes after an interactive decision.
    const label = event.infect ? 'INFECT' : event.combatStep === 'first' ? 'FIRST STRIKE' : 'COMBAT';
    const finish = lethal => {
      impact.classList.toggle('lethal', lethal);
      caption.textContent = lethal ? 'LETHAL' : label;
    };
    finish(false);
    if (!event.infect) requestAnimationFrame(() => {
      if (!impact.isConnected || ui.game !== game || game?._damageEventQueue || ui.pending) return;
      finish(typeof player?.life === 'number' && player.life <= 0);
    });

    // fxRect / fxViewport are already in the fixed effect layer's zoomed
    // coordinate space. Keep the halo on the captured anchor. On a wide
    // header put the number in the gap before the zone counters; on a
    // narrow seat move it outside the life total, toward the board.
    const phone = vp.width <= 900;
    const size = Math.round((phone ? 22 : 26) * (amount >= 10 ? 1.16 : 1) * Math.min(1, 4 / String(amount).length));
    let inset = Math.min(vp.width / 2, phone ? 56 : 70);
    const above = y > vp.height * .55;
    let px = x, py = y + (above ? -1 : 1) * ((rect?.height || 0) / 2 + 28 + slot * 46);
    const anchor = ui.gameEffectPlayerAnchor(player);
    const head = anchor?.closest('.opphead, .ct-player-head, .ct-mobile-combat-head, .ct-seat');
    // A large hit sends one wave out from the life counter across its seat.
    // The local edge light can never cover a neighbouring player or the hand.
    if (head && !calm && !slot && amount >= 5 && !event.infect) {
      const area = ui.fxRect(head);
      const wave = document.createElement('div');
      wave.className = 'seat-wave';
      Object.assign(wave.style, {left:area.left - hitX + 'px', top:area.top - hitY + 'px',
        width:area.width+'px', height:area.height+'px'});
      impact.prepend(wave);
    }
    if (head && !phone && !slot) {
      const zones = ui.fxRect(head.querySelector('.ct-player-zones, .zbtns'));
      const name = ui.fxRect(head.querySelector('.oppname, .ct-player-name'));
      if (zones && name && Math.abs(zones.top + zones.height / 2 - y) < 8) {
        const space = zones.left - name.left;
        if (space > 2 * inset + 180) {
          px = zones.left - inset - 6;
          py = y;
        } else if (space >= 220 && !event.infect) {
          impact.classList.add('compact-hit');
          px = zones.left - 36;
          py = y;
        }
      }
    } else if (head && phone && !slot && !event.infect) {
      // In the mobile Combat view the header can hold a hit between its
      // title and life. On the Mine tab use the seat portrait so that the
      // card faces and scrolling land controls are still visible.
      const title = ui.fxRect(head.querySelector('h2'));
      const portrait = ui.fxRect(head.querySelector('.ct-portrait'));
      if (title && rect && rect.left - title.left - title.width >= 70) {
        impact.classList.add('compact-hit');
        px = rect.left - 35;
        py = y;
      } else if (portrait?.width >= 29 && Math.abs(portrait.top + portrait.height / 2 - y) < 8) {
        impact.classList.add('compact-hit', 'portrait-hit');
        inset = 22;
        px = portrait.left + portrait.width / 2;
        py = y;
      }
    }
    const scale = clamp(Math.sqrt((game?.speedFactor ?? 1) / 1.56), .48, 1.14);
    const duration = calm ? 720 : Math.max(525, Math.round((amount >= 10 ? 1030 : 880) * scale));
    const css = impact.style;
    css.setProperty('--seat-x', x - hitX + 'px');
    css.setProperty('--seat-y', y - hitY + 'px');
    css.setProperty('--seat-width', Math.max(30, rect?.width || 0) + 'px');
    css.setProperty('--seat-height', Math.max(22, rect?.height || 0) + 'px');
    css.setProperty('--damage-x', clamp(px, inset, vp.width - inset) - hitX + 'px');
    css.setProperty('--damage-y', clamp(py, 28, vp.height - 28) - hitY + 'px');
    css.setProperty('--damage-size', size + 'px');
    css.setProperty('--damage-time', duration + 'ms');
    css.setProperty('--combat-delay', wait + 'ms');
    return duration;
  }

  U.stageDamageImpact = (ui, event, impact, options) => {
    if (event.combat && event.targetKind === 'player') return seatImpact(ui, event, impact, options);
    const { vp, sourceRect, x, y, hitX, hitY, amount, calm, delay, charging, lethal, fan } = options;
    const phone = vp.width <= 700;
    const combat = !!event.combat;
    const power = lethal ? 1.52 : clamp(.8 + Math.sqrt(amount) * .14, 1, 1.46);
    const radius = Math.min(phone ? 77 : 147, Math.min(vp.width, vp.height) * .2) * power;
    const scale = clamp(Math.sqrt((ui.game?.speedFactor ?? 1) / 1.56), .48, 1.14);
    const duration = calm ? 720 : Math.round((lethal ? 1150 : 995) * scale);
    let origin = sourceRect;
    if (!origin && !calm && !combat && Number.isInteger(event.source?.iid)) {
      const node = document.querySelector('[data-stack-iid="' + event.source.iid + '"]');
      if (ui.fxShown(node)) origin = ui.fxRect(node);
    }
    const source = origin && !charging
      ? { x: origin.left + origin.width / 2, y: origin.top + origin.height / 2 }
      : { x, y };
    const distance = Math.hypot(source.x - x, source.y - y);
    const windup = !calm && distance > 55 ? Math.round(clamp(distance * .35, 70, 154) * scale) : 0;
    const font = Math.round((calm ? 28 : phone ? 33 : 50) * power * Math.min(1, 3 / String(amount).length));
    const inset = Math.min(78, vp.width * .25);
    impact.classList.add('damage-pulse');
    impact.classList.toggle('is-still', calm);
    // Simultaneous damage applies life loss after emitting the individual
    // hits. Check the settled total on the next frame, after any prevention
    // and lifelink, and mark only the last impact for that player.
    const player = event.targetPlayer || event.target;
    if (!lethal && !event.infect && event.targetKind === 'player' && player &&
        typeof player === 'object' && ui.game?._damageEventQueue) {
      lastBatchHit.set(player, impact);
      requestAnimationFrame(() => {
        if (lastBatchHit.get(player) !== impact) return;
        lastBatchHit.delete(player);
        if (impact.isConnected && player.life <= 0) {
          impact.classList.add('lethal');
          impact.querySelector('small').textContent = 'LETHAL';
        }
      });
    }
    impact.style.setProperty('--damage-size', font + 'px');
    impact.style.setProperty('--damage-x', clamp(hitX, inset, vp.width - inset) - hitX + 'px');
    impact.style.setProperty('--damage-y', clamp(hitY, font + 19, vp.height - font * .7 - 12) - hitY + 'px');
    impact.style.setProperty('--damage-time', (duration - windup) + 'ms');
    impact.style.setProperty('--combat-delay', (delay + windup) + 'ms');
    if (!calm && fan < 2 && x >= 0 && x <= vp.width && y >= 0 && y <= vp.height) {
      burst(ui, impact, { ...options, source, radius, phone, power, duration, windup, combat });
    }
    return duration;
  };
})();
