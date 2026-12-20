// Keep only public numbers from the table. A session starts at the first
// observed turn after opening, restoring a checkpoint, or joining a Live seat.
'use strict';
(() => {
  const U = globalThis.MTG;
  const tables = new WeakMap();
  const limit = 400;
  const metrics = ['life', 'creatures', 'lands'];
  const palette = ['#ffcd7d','#6ee0cb','#abafff','#fa96ae'];
  const snapshot = game => {
    const seats = game.players.map(p => ({life:p.life,creatures:0,lands:0,out:!!p.lost}));
    for (const card of game.bf()) {
      const seat = seats[game.players.indexOf(card.ctrl)];
      if (!seat) continue;
      if (card.is('Creature')) seat.creatures++;
      if (card.is('Land')) seat.lands++;
    }
    return seats;
  };
  // In Solo the turn event arrives before untap. A Live client may receive
  // only the last visible board of a turn, so it samples visible frames.
  U.trackTableTurn = (game, boundary = false) => {
    if (!game?.players?.length || game._simulation || !game.turnNo || !game.bf) return;
    let points = tables.get(game);
    if (!points || points.at(-1)?.turn > game.turnNo || points.at(-1)?.seats.length !== game.players.length) {
      points = [];
      tables.set(game, points);
    }
    const last = points.at(-1);
    if (last?.turn === game.turnNo && !game.onlinePresentation && !game.gameOver) return;
    const seats = snapshot(game);
    if (last?.turn === game.turnNo) last.seats = seats;
    else {
      if (boundary && last?.turn === game.turnNo - 1) last.seats = seats;
      points.push({turn:game.turnNo, active:game.players.indexOf(game.turnPlayer), seats});
      if (points.length > limit) points.shift();
    }
  };
  U.tableHistory = game => {
    U.trackTableTurn(game);
    const points = tables.get(game) || [];
    const now = {turn:game.turnNo, active:game.players.indexOf(game.turnPlayer), seats:snapshot(game)};
    return (points.length ? [...points.slice(0,-1),now] : [now])
      .map(p => ({...p,seats:p.seats.map(s=>({...s}))}));
  };

  if (typeof document === 'undefined') return;
  const node = (tag, cls, text) => {
    const el = document.createElement(tag); el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  U.openMatchTimeline = ui => {
    const game = ui.game;
    if (!game || document.querySelector('.match-trends')) return;
    const frames = U.tableHistory(game), end = frames.length-1;
    const players = game.players.map((p,i) => ({
      name: p === ui.me ? 'You' : p.name,
      commander: p.commanders?.[0]?.name || '', color:palette[i%palette.length],
    }));
    // The log is already projected by the server for this seat.
    const history = new Map();
    for (const {t,msg} of game.log) {
      if (!history.has(t)) history.set(t,[]);
      history.get(t).push(msg);
    }
    let metric = 'life', index = end, focus = null;
    const dlg = node('dialog','match-trends');
    dlg.setAttribute('aria-labelledby','trends-title');
    dlg.innerHTML = `<header><div><small>PUBLIC TABLE HISTORY</small><h2 id="trends-title">Match timeline</h2></div>
      <button class="trends-x" aria-label="Close match timeline">×</button></header>
      <section><div class="trends-tabs" role="group" aria-label="Measure">
        <button>Life</button><button>Creatures</button><button>Lands</button></div>
        <div class="trends-chart"><svg viewBox="0 0 640 150" preserveAspectRatio="none" aria-hidden="true"></svg></div>
        <div class="trends-nav"><button aria-label="Previous turn">←</button><input type="range" aria-label="Show turn" min="0" step="1"><button aria-label="Next turn">→</button></div>
        <div class="trends-turn" aria-live="polite"></div>
        <div class="trends-seats"></div>
        <div class="trends-info"></div>
        <ol class="trends-log"></ol>
      </section>`;
    const get = selector => dlg.querySelector(selector);
    const graph = get('svg'), ruler = get('input'), [prev,next] = dlg.querySelectorAll('.trends-nav button');
    const line = (tag, attrs) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg',tag);
      for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
      graph.append(el); return el;
    };
    const x = i => 10+(end ? i/end : .5)*620;
    const render = () => {
      const frame = frames[index], prior = frames[index-1];
      [...get('.trends-tabs').children].forEach((el,n)=>el.setAttribute('aria-pressed',String(metrics[n]===metric)));
      const label = (frame.turn ? 'Turn '+frame.turn : 'Opening') + (players[frame.active] ? ' · '+players[frame.active].name : '');
      get('.trends-turn').textContent = label;
      prev.disabled = index===0; next.disabled = index===end;
      ruler.max = String(end); ruler.value = String(index); ruler.disabled = !end;
      ruler.setAttribute('aria-valuetext',label);
      const values = frames.flatMap(f => f.seats.map(s => s[metric]));
      const hi = Math.max(...values), lo = Math.min(...values);
      const low = metric === 'life' ? (lo===hi ? lo-1 : lo) : 0;
      const high = Math.max(low+1, hi + Number(metric === 'life' && lo === hi));
      const y = n => 140-130*(n-low)/(high-low);
      const chart = get('.trends-chart');
      chart.dataset.high = high;
      chart.dataset.low = low;
      graph.replaceChildren();
      for (let i=0;i<5;i++) line('path',{d:'M0 '+(10+i*32.5)+'h640',stroke:'#92cedb26','stroke-dasharray':'4 5'});
      line('path',{d:'M'+x(index)+' 0v150',stroke:'#e9eeee99','stroke-width':1.5});
      const seats = get('.trends-seats');
      const focusedSeat = [...seats.children].indexOf(document.activeElement);
      seats.replaceChildren();
      players.forEach(({name,color,commander},i) => {
        const data = frame.seats[i], before = prior?.seats[i];
        const value = data[metric];
        // Gaps in the Live view are deliberately not interpolated.
        const path = frames.map((f,j)=>{
          if (frames[j-1]?.seats[i].out) return '';
          return (frames[j-1]?.turn === f.turn-1 ? 'L' : 'M')+x(j)+' '+y(f.seats[i][metric]);
        }).join(' ');
        const opacity = focus===null || focus===i ? 1 : .15;
        line('path',{d:path,opacity,stroke:color,'stroke-width':2.8,fill:'none','stroke-linejoin':'round','vector-effect':'non-scaling-stroke'});
        if (!before?.out) line('circle',{cx:x(index),cy:y(value),opacity,r:5,fill:color,stroke:'#0b171f','stroke-width':2});
        const card = node('button','trends-player');
        card.type = 'button';
        card.title = 'Highlight ' + name;
        card.setAttribute('aria-pressed',String(focus === i));
        card.onclick = () => { focus=focus===i ? null : i; render(); };
        card.style.setProperty('--seat-color',color);
        if (commander) {
          const portrait = node('img',''); portrait.alt=''; portrait.src=U.cardImageURL(commander,'art');
          portrait.onerror=()=>portrait.hidden=true; card.append(portrait);
        }
        const nameTag = node('span','',name); nameTag.title = name;
        const number = node('strong','',String(value));
        const delta = before && prior.turn+1===frame.turn ? value-before[metric] : null;
        const change = node('small','',data.out ? 'Out' : delta ? (delta>0?'+':'')+delta : delta===null?'':'–');
        if (delta && !data.out) change.className=delta>0?'up':'down';
        card.append(nameTag,number,change); seats.append(card);
      });
      if (focusedSeat >= 0) seats.children[focusedSeat].focus({preventScroll:true});
      const entries = get('.trends-log');entries.replaceChildren();
      const messages = history.get(frame.turn) || [];
      for (const text of messages) entries.append(node('li','',text));
      if (!messages.length) entries.append(node('li','','No events retained for this turn.'));
      get('.trends-info').textContent = 'This session · Turns '+frames[0].turn+'–'+frames[end].turn+' · '+messages.length+' log entries for this turn';
      entries.scrollTop = 0;
    };
    [...get('.trends-tabs').children].forEach((button,i)=>button.onclick=()=>{metric=metrics[i];render();});
    prev.onclick = () => { if (index>0) {index--;render();} };
    next.onclick = () => { if (index<end) {index++;render();} };
    ruler.oninput = () => { index=Number(ruler.value);render(); };
    graph.onclick = e => {
      const r = graph.getBoundingClientRect();
      index=Math.max(0,Math.min(end,Math.round(((e.clientX-r.left)*640/r.width-10)/620*end)));
      render();
    };
    get('.trends-x').onclick = () => dlg.close();
    dlg.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Escape') {e.preventDefault();dlg.close();}
      if (e.target !== ruler && (e.key==='ArrowLeft' || e.key==='ArrowRight')) {
        e.preventDefault(); (e.key==='ArrowLeft' ? prev : next).click();
      }
    };
    dlg.onclose = () => dlg.remove();
    render(); document.body.append(dlg); dlg.showModal();
  };
})();
