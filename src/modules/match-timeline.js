// A session starts at the first observed turn after opening, restoring a
// checkpoint or joining a Live seat. Everything here stays in memory.
'use strict';
(() => {
  const U = globalThis.MTG;
  const tables = new WeakMap();
  const limit = 400;
  const practiceTables = new WeakMap();
  // Retain public measurements only. The game's own table history contains
  // past turns and earlier eliminations. Its alternate future is kept apart,
  // so it cannot reach the controller, the saved board, or a shared link.
  const clonePoint = p => ({turn:p.turn,active:p.active,seats:p.seats.map(s=>({...s}))});
  U.startPracticeHistory = (game,{turn,reference,seat}) => {
    if (!reference || game.turnNo!==turn || reference[turn-1]?.turn!==turn ||
      game.onlinePresentation || game.players[seat]?.isAI!==false) return;
    const points=reference.slice(0,turn).map(clonePoint);
    tables.set(game,{points,boards:new Map(),units:0});
    practiceTables.set(game,{turn,seat,reference:reference.map(clonePoint)});
  };
  U.practiceComparison = game => {
    const practice=practiceTables.get(game);
    if(!practice)return null;
    const {turn,seat,reference}=practice;
    const history=U.tableHistory(game).filter(row=>row.turn>=turn);
    return {seat,turn,frames:history.map(actual=>{
      const record=reference[actual.turn-1];
      const complete=actual.turn<game.turnNo || !!game.gameOver;
      return {actual,complete,record:complete && record ? clonePoint(record) : null};
    })};
  };
  // Retain the chart even when a token-heavy game outgrows the detailed
  // replay. Only public, detached rows are retained, never CardInst objects.
  const maxDetails = 4096;
  function remember(table, point, board) {
    const {boards} = table;
    const forget = turn => {
      const frame = boards.get(turn);
      if (frame) table.units -= frame.units;
      boards.delete(turn);
    };
    forget(point.turn);
    const units = board.seats.reduce((sum,s)=>sum+s.army.length+s.incoming.length,0);
    while (boards.size && (boards.size>=limit || table.units+units>maxDetails ||
        boards.keys().next().value<table.points[0].turn)) forget(boards.keys().next().value);
    if (units>maxDetails) return;
    table.units+=units;
    boards.set(point.turn,{turn:point.turn,active:point.active,board,units});
  }
  const metrics = ['life', 'creatures', 'lands'];
  const palette = ['#ffcd7d','#6ee0cb','#abafff','#fa96ae'];
  const snapshot = game => {
    const seats = game.players.map(p => ({life:p.life,creatures:0,lands:0,out:!!p.lost}));
    for (const card of game.bf()) {
      const seat = seats[game.players.indexOf(card.ctrl)];
      if (!seat || card.phasedOut) continue;
      if (card.is('Creature')) seat.creatures++;
      if (card.is('Land')) seat.lands++;
    }
    return seats;
  };
  // In Solo the turn event arrives before untap. A Live client may receive
  // only the last visible board of a turn, so it samples visible frames.
  U.trackTableTurn = (game, boundary = false) => {
    if (!game?.players?.length || game._simulation || !game.turnNo || !game.bf) return;
    let table = tables.get(game);
    const prior = table?.points.at(-1);
    if (!prior || prior.turn > game.turnNo || prior.seats.length !== game.players.length) {
      table = {points:[],boards:new Map(),units:0};
      tables.set(game,table);
    }
    const {points} = table;
    const last = points.at(-1);
    if (last?.turn === game.turnNo && !game.onlinePresentation && !game.gameOver) return;
    const ending = boundary && last?.turn === game.turnNo-1;
    const board = (ending || game.onlinePresentation || game.gameOver) && U.tableCompassSnapshot?.(game,null);
    const seats = board ? board.seats.map(({life,creatures,lands,out})=>({life,creatures,lands,out})) : snapshot(game);
    if (last?.turn === game.turnNo) last.seats = seats;
    else {
      if (ending) last.seats = seats;
      points.push({turn:game.turnNo, active:game.players.indexOf(game.turnPlayer), seats});
      if (points.length > limit) points.shift();
    }
    // In Solo, the new player's turn event is the last observation before
    // untap. Its board still belongs to the turn that just ended.
    if (board) remember(table,ending ? last : points.at(-1),board);
  };
  U.tableHistory = game => {
    U.trackTableTurn(game);
    const points = tables.get(game)?.points || [];
    const now = {turn:game.turnNo, active:game.players.indexOf(game.turnPlayer), seats:snapshot(game)};
    return (points.length ? [...points.slice(0,-1),now] : [now])
      .map(clonePoint);
  };

  // A poison or commander loss can leave a player at a high life total.
  // Use the actual winner and observed departures. A simultaneous or missed
  // exit does not establish an individual place within the group.
  U.tableStandings = game => {
    const history=U.tableHistory(game);
    const rows=game.players.map((player,i)=>{
      const at=player.lost ? history.findIndex(f=>f.seats[i].out) : -1;
      const turn=at>0 && history[at-1].turn===history[at].turn-1 ? history[at].turn : null;
      return {player,turn,won:player===game.winner,place:null};
    });
    rows.sort((a,b)=>Number(b.won)-Number(a.won) || Number(a.player.lost)-Number(b.player.lost) ||
      (b.turn||0)-(a.turn||0));
    const missing=rows.some(r=>r.player.lost && !r.turn);
    for (const [i,row] of rows.entries()) {
      if (row.won) row.place=1;
      else if (game.winner && !missing && row.turn && rows.filter(r=>r.turn===row.turn).length===1) row.place=i+1;
    }
    return rows;
  };

  // The replay is a frozen read. The current board may continue to change
  // underneath a dialog, including when the client receives a Live update.
  U.hasBoardReplay = game => {
    const table = tables.get(game);
    return !!table?.boards.size && table.boards.keys().next().value<game.turnNo;
  };
  U.sessionBoards = (game, viewer) => {
    if (!game?.turnNo || game._simulation || !U.tableCompassSnapshot) return [];
    U.trackTableTurn(game);
    const table=tables.get(game);
    if (!table) return [];
    const frames=[...table.boards.values()].filter(f=>f.turn<game.turnNo);
    const me=game.players.indexOf(viewer);
    frames.push({turn:game.turnNo,active:game.players.indexOf(game.turnPlayer),board:U.tableCompassSnapshot(game,null)});
    return frames.map(({turn,active,board},i)=>{
      const prior=frames[i-1]?.turn===turn-1 ? frames[i-1].board : null;
      const seats=board.seats.map((s,j)=>{
        const name = j===me ? 'You' : s.name || 'Player '+(j+1);
        return {...s,name,short:name,active:active===j,commanders:s.commanders.slice(),
          change:prior ? s.life-prior.seats[j].life : null,
          army:s.army.map(({iid,version,...c})=>({...c,keywords:c.keywords.slice()})),
          incoming:s.incoming.map(d=>({...d,parts:d.parts.map(p=>({...p}))}))};
      });
      return {turn,seats,viewer:me,standard:board.standard,combined:board.combined};
    });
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
    const historyFrames=U.tableHistory(game),comparison=U.practiceComparison(game);
    let comparing=!!comparison, frames=comparing ? comparison.frames.map(row=>row.actual) : historyFrames;
    let end=frames.length-1;
    const replay = U.sessionReplay?.(game,ui.me);
    const players = game.players.map((p,i) => ({
      name: p === ui.me ? 'You' : p.name,
      commander: p.commanders?.[0] && U.publicLeaderName?.(p.commanders[0]), color:palette[i%palette.length],
    }));
    // The log is already projected by the server for this seat.
    const history = new Map();
    for (const {t,msg} of game.log) {
      if (!history.has(t)) history.set(t,[]);
      history.get(t).push(msg);
    }
    let metric = 'life', index = end, focus = comparison?.seat ?? null;
    const dlg = node('dialog','match-trends');
    dlg.setAttribute('aria-labelledby','trends-title');
    dlg.innerHTML = `<header><div><small>PUBLIC TABLE HISTORY</small><h2 id="trends-title">Match timeline</h2></div>
      <button class="trends-x" aria-label="Close match timeline">×</button></header>
      <section><div class="trends-tabs" role="group" aria-label="Measure">
        <button>Life</button><button>Creatures</button><button>Lands</button></div>
        <div class="trends-chart"><svg viewBox="0 0 640 150" preserveAspectRatio="none" aria-hidden="true"></svg></div>
        <div class="trends-nav"><button aria-label="Previous turn">←</button><input type="range" aria-label="Show turn" min="0" step="1"><button aria-label="Next turn">→</button></div>
        <div class="trends-inspect">
          <div class="trends-turn" aria-live="polite"></div>
          <button class="trends-review" type="button" hidden>Replay board</button>
        </div>
        <div class="trends-seats"></div>
        <div class="trends-info"></div>
        <ol class="trends-log"></ol>
      </section>`;
    const get = selector => dlg.querySelector(selector);
    if (U.openReplayStudio) {
      const studio=node('button','trends-studio','Replay Studio');
      studio.type='button';
      studio.onclick=()=>U.openReplayStudio(ui.game);
      get('.trends-inspect').append(studio);
    }
    const graph = get('svg'), ruler = get('input'), [prev,next] = dlg.querySelectorAll('.trends-nav button');
    let compare,summary;
    if(comparison){
      dlg.classList.add('practice-trends');
      compare=node('button','trends-compare','Compare runs');
      compare.type='button';
      get('.trends-x').before(compare);
      summary=node('div','trends-pair');
      summary.setAttribute('aria-live','polite');
      summary.innerHTML=`<div><span>This game</span><b></b></div>
        <div><span>Recording</span><b></b></div><p></p>`;
      get('.trends-chart').before(summary);
      compare.onclick=()=>{
        comparing=!comparing;
        const selected=frames[index].turn;
        frames=comparing ? comparison.frames.map(row=>row.actual) : historyFrames;
        end=frames.length-1;
        index=Math.max(0,frames.findIndex(f=>f.turn===selected));
        focus=comparing ? comparison.seat : null;
        render();
      };
    }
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
      const review=get('.trends-review');
      const frameIndex = replay?.frames.findIndex(f=>f.turn===frame.turn) ?? -1;
      review.hidden = frameIndex<0;
      review.onclick = () => {
        if (frameIndex<0) return;
        U.openTableReplay({...replay,start:frameIndex,focus:focus??replay.focus,metric,fromTimeline:true},null,ui);
      };
      prev.disabled = index===0; next.disabled = index===end;
      ruler.max = String(end); ruler.value = String(index); ruler.disabled = !end;
      ruler.setAttribute('aria-valuetext',label);
      const values = comparing ? comparison.frames.flatMap(({actual,record})=>
        [actual.seats[focus][metric],...(record ? [record.seats[focus][metric]] : [])])
        : frames.flatMap(f => f.seats.map(s => s[metric]));
      if(compare){
        compare.setAttribute('aria-pressed',String(comparing));
        summary.hidden=!comparing;
        get('header small').textContent=comparing ? 'Practice · From turn '+(comparison.turn+1) : 'Public table history';
        if(comparing){
          const {record,complete}=comparison.frames[index],actual=frame.seats[focus],before=record?.seats[focus];
          const diff=before ? actual[metric]-before[metric] : 0;
          const signed=diff>0 ? '+'+diff : String(diff);
          const [you,original]=summary.querySelectorAll('b');
          const number=data=>data[metric]+(data.out?' · Out':'');
          you.textContent=number(actual);
          original.textContent=before?number(before):'—';
          const note=!complete ? 'Turn in progress' : !record ? 'Recording ended'
            : index===0 ? 'Starting position' : actual.out!==before.out ? actual.out ? 'Out earlier' : 'Still playing'
            : actual.out && before.out ? 'Out in both' : diff===0 ? 'Same '+metric : signed+' '+metric;
          const caption=summary.querySelector('p');
          caption.replaceChildren(node('strong','',game.players[focus].deckName),node('span','',note));
        }
      }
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
        const trace=comparing?'#85efdc':color;
        if(!comparing || i===focus){
          line('path',{d:path,opacity,stroke:trace,'stroke-width':comparing?3.4:2.8,fill:'none','stroke-linejoin':'round','vector-effect':'non-scaling-stroke'});
          if(comparing){
            const prior=comparison.frames;
            const original=prior.map(({record},j)=>{
              const last=prior[j-1]?.record;
              if(!record || last?.seats[i].out)return '';
              return (last?.turn===record.turn-1?'L':'M')+x(j)+' '+y(record.seats[i][metric]);
            }).join(' ');
            line('path',{d:original,stroke:'#ffd291','stroke-width':2.4,fill:'none','stroke-dasharray':'6 6',
              'stroke-linejoin':'round','vector-effect':'non-scaling-stroke'});
            const pinned=prior[index].record?.seats[i];
            if(pinned && !prior[index-1]?.record?.seats[i].out)
              line('circle',{cx:x(index),cy:y(pinned[metric]),r:8,fill:'#101922',stroke:'#ffd291','stroke-width':2.5});
          }
          if (!before?.out) line('circle',{cx:x(index),cy:y(value),opacity,r:5,fill:trace,stroke:'#0b171f','stroke-width':2});
        }
        const card = node('button','trends-player');
        card.type = 'button';
        card.title = (comparing?'Compare ':'Highlight ') + name;
        card.setAttribute('aria-pressed',String(focus === i));
        card.onclick = () => { focus=focus===i && !comparing ? null : i; render(); };
        card.style.setProperty('--seat-color',color);
        if (commander && commander!=='Commander') {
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
      get('.trends-info').textContent = comparison && frame.turn<=comparison.turn
        ? 'Original recording · You took over on turn '+(comparison.turn+1)
        : 'This session · Turns '+frames[0].turn+'–'+frames[end].turn+' · '+messages.length+' log entries for this turn';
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
