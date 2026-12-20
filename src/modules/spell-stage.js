// Only public presentation lives here. Each beat has one clock and one owner.
// Missing frames (or a late network response) never postpone a game action.
'use strict';
(() => {
  const U = globalThis.MTG;
  if (typeof document === 'undefined' || !U?.UI) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = ui => ui?.reducedMotion || reduced.matches || document.body.classList.contains('reduced-motion');
  const clock = () => document.timeline?.currentTime ?? performance.now();
  const node = (parent, tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  };

  // 8 frames across, 16 fps. Map a precise frame in the footage to the
  // moment of impact. Skipping a frame never shifts subsequent beats.
  function film(host, name, size, frames, impact, build, total) {
    if (calm() || document.hidden || navigator.connection?.saveData) return;
    const sheet = new Image();
    const canvas = node(host, 'canvas', `spell-film ${name}`);
    canvas.width = canvas.height = size;
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (!ctx) { canvas.remove(); return; }
    let tick, last = -1;
    const start = clock();
    const stop = () => {
      cancelAnimationFrame(tick);
      sheet.onload = sheet.onerror = null;
      canvas.remove();
    };
    const paint = () => {
      const age = Math.max(0, clock() - start);
      const index = Math.floor(age < build ? impact * age / build
        : impact + (frames - impact) * (age - build) / (total - build));
      if (index >= frames || calm() || !host.isConnected || document.hidden) return stop();
      if (last !== index) {
        ctx.drawImage(sheet, index % 8 * size, Math.floor(index / 8) * size, size, size, 0, 0, size, size);
        last = index;
      }
      tick = requestAnimationFrame(paint);
    };
    sheet.onload = paint;
    sheet.onerror = stop;
    sheet.src = `./assets/menu/${name}.webp`;
    return stop;
  }
  U.playEclipse = (host, build) => film(host, 'eclipse-burst', 384, 56, 23, build, build * 2.74);

  // One foreground event at a time. Game controls stay interactive. The
  // glow tracks the actual slot, including when the table is rendered again.
  let current = null;
  const clear = U.clearSpellStage = () => {
    if (!current) return;
    const {root, stop, timer, highlight, raf} = current;
    current = null;
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    stop?.();
    highlight?.()?.classList.remove('arrival-highlight');
    root?.querySelector('video')?.pause();
    root?.remove();
  };
  U.lightArrival = card => {
    clear();
    const highlight = () => document.querySelector(`.mini[data-iid="${card.iid}"]`);
    current = {quiet:calm(), highlight, timer: setTimeout(clear, 3000), raf: requestAnimationFrame(() => highlight()?.classList.add('arrival-highlight'))};
  };
  const leave = () => {
    if (!current) return;
    const {root, highlight} = current;
    if (!root || calm() || !root.isConnected) return clear();
    const picture = root.querySelector('.arrivalmedia,.stage-card');
    const target = highlight?.()?.getBoundingClientRect();
    // Collapse the image into the permanent's actual position when visible.
    if (picture && target?.width && target.bottom > 0 && target.top < innerHeight && target.left < innerWidth && target.right > 0) {
      const a = picture.getBoundingClientRect(), z = root.getBoundingClientRect().width / root.offsetWidth || 1;
      const x = (target.left + target.width/2 - a.left - a.width/2) / z;
      const y = (target.top + target.height/2 - a.top - a.height/2) / z;
      picture.animate([{translate:'0 0', scale:1}, {translate:`${x}px ${y}px`, scale:Math.min(.6,target.width/a.width)}],
        {duration:300, easing:'cubic-bezier(.65,0,.15,1)', fill:'forwards'});
    }
    root.classList.add('depart');
    current.timer = setTimeout(clear, 320);
  };
  const prune = () => {
    if (current && (!document.body.classList.contains('game-active') || (current.root && !current.root.isConnected) ||
        (!current.quiet && calm()))) clear();
  };
  new MutationObserver(prune).observe(document.body, {attributes:true, attributeFilter:['class'], childList:true});
  document.addEventListener('visibilitychange', clear);
  reduced.addEventListener('change', clear);
  // No interception: taking any action also skips the splash.
  document.addEventListener('pointerdown', e => {
    if (current?.root && !current.root.contains(e.target)) clear();
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && current?.root) clear();
  });

  const hue = {R:-23, G:100, W:12, U:166, B:232};
  function stageRoot(kind, ms) {
    const root = node(document.body, 'div', `spell-stage ${kind}`);
    current.root = root;
    root.style.setProperty('--stage-time', `${ms}ms`);
    clearTimeout(current.timer);
    current.timer = setTimeout(leave, ms);
    return root;
  }
  // Motion is local to the scene. Even a completely uncached video or a
  // data saver still gets the geometry, orbiting embers and readable copy.
  function rays(host, count, duration) {
    const stars = node(host, 'div', 'stage-stars');
    stars.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < count; i++) {
      const particle = node(stars, 'i', '');
      const angle = i * 137.508;
      const distance = 8 + (i * 23) % 22;
      const gap = (i * 29 % 17) * duration / 100;
      const at = (d, scale) => `rotate(${angle}deg) translateX(${d}em) scaleX(${scale})`;
      particle.animate([{opacity:0, transform:at(8, .15)}, {opacity:1, offset:.25},
        {opacity:.85, transform:at(14 + distance * .6, i % 3 ? 1 : 3), offset:.46},
        {opacity:0, transform:at(19 + distance, .04)}],
        {duration:duration*(.43+.12*(i%4)), delay:gap, easing:'cubic-bezier(.16,.55,.24,1)', fill:'both'});
    }
  }

  U.stageArrival = (ui, splash, card, compact) => {
    U.lightArrival(card);
    current.quiet = compact;
    const video = splash.querySelector('.arrivalvideo');
    const duration = compact ? 1600 : video ? 4130 : ui.speed === 'fast' ? 1530 : 2160;
    const root = stageRoot(compact ? 'quiet' : video ? 'portal' : 'summon', duration);
    root.append(splash);
    const skip = splash.querySelector('.arrivalskip');
    skip.onclick = clear;
    if (compact) return;
    const caption = node(splash, 'div', 'stage-caption');
    caption.append(splash.querySelector('.stage-title'), skip);
    const color = card.colors?.length === 1 && card.colors[0];
    const angle = hue[color] || 0;
    const gate = node(splash, 'div', 'stage-gate');
    gate.setAttribute('aria-hidden', 'true');
    if (angle) gate.style.filter = `hue-rotate(${angle}deg)`;
    current.stop = film(gate, 'star-gate', 384, 64, 17, Math.min(540,duration*.25), duration+120);
    rays(gate, innerWidth < 680 ? 22 : 42, duration);
  };

  // A tiling of the public card face radiates from one fracture point.
  // Each piece carries its own region of the original card through the hit.
  function fracture(parent, image, impact) {
    const pieces = node(parent, 'div', 'stage-shards');
    pieces.setAttribute('aria-hidden','true');
    const rim = [[0,0],[29,0],[66,0],[100,0],[100,24],[100,45],[100,78],[100,100],
      [71,100],[34,100],[0,100],[0,80],[0,58],[0,28]];
    for (let i=0; i<rim.length; i++) {
      const [x,y] = rim[i], [u,v] = rim[(i+1)%rim.length];
      const piece = image.cloneNode(false);
      piece.removeAttribute('id');
      piece.className = '';
      piece.style.clipPath = `polygon(54% 41%,${x}% ${y}%,${u}% ${v}%)`;
      const dx = x+u-108, dy = y+v-82;
      const scale = 1.18 + (i*5 % 7) / 9;
      const spin = (i%2 ? 1 : -1) * (36 + (i*73)%94);
      piece.style.transformOrigin = `${54+dx/3}% ${41+dy/3}%`;
      pieces.append(piece);
      piece.animate([{opacity:1, transform:'none'}, {opacity:.92, offset:.22},
        {opacity:0, transform:`perspective(380px) translate3d(${dx*scale}%,${dy*scale + 39}%,${(i%3-1)*86}px) rotateZ(${spin}deg) rotateY(${spin*1.5}deg) scale(.35)`}],
        {duration:650+70*(i%4), delay:impact, easing:'cubic-bezier(.18,.58,.32,1)', fill:'forwards'});
    }
    pieces.animate([{opacity:0},{opacity:1}], {duration:1, delay:impact-1, fill:'both'});
  }
  U.breakSpell = (ui, event, card) => {
    if (!card?.name || card.faceDown || card.hidden || !['graveyard','exile','stack','battlefield'].includes(card.zone) ||
      ui.accountReplay || ui.game?._simulation || ui.game?.speedFactor === 0 || document.hidden || calm(ui) || ui.speed === 'turbo') return false;
    const {duration, impact} = U.spellBreakTiming(ui.game);
    if (!duration) return false;
    clear();
    document.querySelectorAll('.gamefx-counterspell').forEach(node => node.remove());
    current = {};
    const root = stageRoot('countered', duration);
    const box = node(root, 'div', 'stage-counter');
    box.style.setProperty('--fracture', `${impact}ms`);
    const image = node(box, 'img', 'frozen-card');
    image.alt = '';
    image.src = U.cardImageURL(card.name);
    const copy = node(box, 'div', 'stage-title');
    copy.setAttribute('role', 'status');
    node(copy,'small','', 'Spell countered');
    node(copy,'b','', U.uiText(card.name));
    if (event.source?.name && !event.source.faceDown && !['hand','library'].includes(event.source.zone)) {
      node(copy,'span','', 'by ' + U.uiText(event.source.name));
    }
    const seal = node(box, 'div', 'stage-seal');
    seal.innerHTML = U.icon('counterspell');
    seal.setAttribute('aria-hidden','true');
    fracture(box, image, impact);
    const flash = node(box, 'div', 'stage-frost');
    current.stop = film(flash, 'frostbreak', 352, 64, 29, impact, duration+110);
    rays(flash, 28, duration*.7);
    return true;
  };
})();
