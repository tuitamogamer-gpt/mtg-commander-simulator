// Read-only, turn-by-turn replay of a seeded bot game. This module is
// available before the engine. Its only input is a local public-board file.
'use strict';
(() => {
  const U = globalThis.MTG;
  const integer = (n, min=0, max=100000) => Number.isSafeInteger(n) && n >= min && n <= max;
  const text = s => typeof s === 'string' && s.length > 0 && s.length < 180;
  const flag = n => n === 0 || n === 1;
  const list = (xs, n) => Array.isArray(xs) && xs.length === n;
  const valid = ok => { if (!ok) throw new Error('Invalid table replay'); };

  function highlights(frames, finished=true) {
    const seats = frames[0].seats.length;
    const moments = new Map([[0,frames[0].turn===1?'Opening':'First observation']]);
    let first = -1, out = -1, swing = 0, swingTurn = 0;
    let start = 0, focus = 0, score = -Infinity;
    frames.forEach(({seats:players},i) => {
      const army = players.reduce((sum,s)=>sum+s.creatures,0);
      if (out < 0 && players.some(s=>s.out)) out=i;
      for (let j=0; j<seats; j++) {
        const loss = -(players[j].change || 0);
        if (first < 0 && loss > 0) first=i;
        if (loss > swing) { swing=loss; swingTurn=i; }
        // Open on a populated board with a visible life change before any
        // eliminations. The viewer can always scrub back to the opening.
        if (out < 0 && loss > 0 && army+loss > score) {
          start=i; focus=j; score=army+loss;
        }
      }
    });
    if (first>0) moments.set(first,'First life loss');
    if (swingTurn>0) moments.set(swingTurn,'Largest life loss');
    if (out>0) moments.set(out,'First elimination');
    moments.set(frames.length-1,finished?'Final turn':'Latest board');
    return {start,focus,moments:[...moments].sort((a,b)=>a[0]-b[0])};
  }

  U.decodeTableReplay = data => {
    const library=data?.version===2;
    valid((data?.version===1 || library) && U.decodeQuickMatch(data.code));
    const {code, seats, cards, art, winner, frames:raw} = data;
    const lineup = code.split('.').slice(3).map(Number);
    if (library) {
      valid(integer(data.pod,1,Math.floor(U.DAILY_DECKS.length/4)) &&
        lineup.every((deck,i)=>deck===4*(data.pod-1)+i));
    }
    valid(list(seats,4) && lineup.length===4 && new Set(seats).size===4 &&
      seats.every(id=>lineup.includes(id)) && integer(winner,0,3));
    valid(Array.isArray(raw) && raw.length>=2 && raw.length<=200 && Array.isArray(cards) && cards.length<=2000);
    const players = seats.map(id=>{
      const [name,face,portrait] = U.DAILY_DECKS[id];
      const profile=U.DECK_COMPASS[name];
      const commanders=(profile.leaders || face).split(' + ');
      valid(library || commanders.length===1);
      const short=commanders.length>1 ? commanders.map(n=>n.split(/,| of /)[0].replace(/^The /,'')).join(' + ')
        : commanders[0].split(/,| of /)[0];
      return {name,short,portrait:profile.portraits?.[0] || portrait,commanders};
    });
    const creatures = cards.map(row=>{
      valid(list(row,5));
      const [name,power,toughness,tapped,keywords] = row;
      valid(text(name) && integer(power,-100000) && integer(toughness,-100000) && flag(tapped) &&
        Array.isArray(keywords) && keywords.length<=30 && keywords.every(text));
      const file = art?.[name];
      valid(file == null || (text(file) && /^(?:art\/)?[a-z0-9-]+$/.test(file)));
      return {name,power,toughness,tapped:!!tapped,keywords,
        image:file ? './assets/cards/'+file+'.webp' : null};
    });
    const viewer = seats.indexOf(lineup[0]);
    const frames = raw.map((frame,i)=>{
      valid(frame?.turn===i+1 && integer(frame.active,0,3) && list(frame.rows,4));
      const states = frame.rows.map((row,j)=>{
        valid(list(row,7));
        const [life,out,poison,lands,openLands,armyIds,damage] = row;
        valid(integer(life,-100000) && flag(out) && integer(poison) && integer(lands) && integer(openLands,0,lands) &&
          Array.isArray(armyIds) && armyIds.length<=1000 && armyIds.every(id=>integer(id,0,creatures.length-1)) &&
          Array.isArray(damage) && damage.length<=(library?8:4));
        const army = armyIds.map(id=>creatures[id]);
        const ready = army.filter(c=>!c.tapped);
        const seen=new Set();
        const incoming = damage.map(pair=>{
          valid(list(pair,library?3:2) && integer(pair[0],0,3) && integer(pair[1],1));
          const [owner,total,slot=0] = pair;
          const commanders=players[owner].commanders;
          valid(integer(slot,0,commanders.length-1) && !seen.has(2*owner+slot));
          seen.add(2*owner+slot);
          return {owner,total,parts:[{name:commanders[slot],amount:total}]};
        });
        return {...players[j],active:frame.active===j,life,out:!!out,poison,lands,openLands,army,incoming,
          change:life-(i ? raw[i-1].rows[j][0] : 40),creatures:army.length,untapped:ready.length,
          power:ready.reduce((sum,c)=>sum+c.power,0)};
      });
      return {turn:frame.turn,standard:false,combined:false,viewer,seats:states};
    });
    // Alternative win conditions can end a game with several seats
    // still alive. The original showcase ended by elimination.
    const final=frames.at(-1).seats;
    valid(!final[winner].out && (library || final.every((s,i)=>s.out===(i!==winner))));
    return {code,frames,winner,...(library?{pod:data.pod}:{}),...highlights(frames)};
  };

  // Compare consecutive public end states, never infer causes or invent
  // intervening events when a Live client missed an update.
  U.replayMoments = ({frames}) => {
    const best = new Map();
    const add = (kind,amount,index,seat,metric,label) => {
      if (amount>0 && amount>(best.get(kind)?.amount||0)) best.set(kind,{kind,amount,index,seat,metric,label});
    };
    for (let i=1;i<frames.length;i++) {
      const a=frames[i-1], b=frames[i];
      if (a.turn+1!==b.turn) continue;
      b.seats.forEach((s,j)=>{
        const prior=a.seats[j];
        if (prior.out) return;
        const loss=prior.life-s.life;
        const growth=s.creatures-prior.creatures;
        const lands=s.lands-prior.lands;
        add('loss',loss,i,j,'life','−'+loss+' life');
        add('growth',growth,i,j,'creatures','+'+growth+(growth===1?' creature':' creatures'));
        add('gain',-loss,i,j,'life','+'+(-loss)+' life');
        add('lands',lands,i,j,'lands','+'+lands+(lands===1?' land':' lands'));
        if (s.out) add('exit',1,i,j,'life','Eliminated');
      });
    }
    const chosen = new Map();
    for (const kind of ['loss','growth','exit','gain','lands']) {
      const event=best.get(kind);
      if (event && !chosen.has(event.index)) chosen.set(event.index,event);
      if (chosen.size===3) break;
    }
    return [...chosen.values()].sort((a,b)=>a.index-b.index);
  };

  U.sessionReplay = (game,viewer) => {
    const frames=U.sessionBoards(game,viewer);
    if (frames.length<2) return null;
    const finished=!!game.gameOver;
    const winner=finished ? game.players.indexOf(game.winner) : -1;
    return {session:true,finished,winner,frames,...highlights(frames,finished),focus:Math.max(0,frames[0].viewer)};
  };

  let cached;
  U.loadTableReplay = async () => {
    if (cached) return cached;
    const response = await fetch('./assets/menu/harbor-replay.json');
    if (!response.ok) throw new Error('Replay unavailable');
    cached = U.decodeTableReplay(await response.json());
    return cached;
  };

  // The public deck rotation is append-only. Four consecutive printed
  // lists share a game, fetched only after the visitor presses Watch.
  U.exhibitionPod = name => {
    const id=U.DAILY_DECKS.findIndex(row=>row[0]===name);
    return id<0 || (Math.floor(id/4)+1)*4>U.DAILY_DECKS.length ? null : Math.floor(id/4)+1;
  };
  U.exhibitionCode = (replay,seat) => {
    const name=replay.frames[0]?.seats[seat]?.name;
    const deck=U.DAILY_DECKS.findIndex(row=>row[0]===name);
    const fields=replay.code.split('.').map(Number);
    const index=fields.indexOf(deck,3);
    valid(index>=3);
    [fields[3],fields[index]]=[fields[index],fields[3]];
    return fields.join('.');
  };
  let latest;
  U.loadDeckReplay = async name => {
    const id=U.exhibitionPod(name);
    valid(id);
    if (latest?.pod!==id) {
      const response=await fetch('./assets/menu/pods/'+String(id).padStart(2,'0')+'.json');
      if (!response.ok) throw Error('Replay unavailable');
      const replay=U.decodeTableReplay(await response.json());
      valid(replay.pod===id);
      latest=replay;
    }
    const {frames}=latest;
    const focus=frames[0].seats.findIndex(s=>s.name===name);
    valid(focus>=0);
    const seat=frames.map(frame=>frame.seats[focus]);
    // Show the selected deck in action. Prefer a turn with a populated
    // board before the first player leaves. Save the result for playback.
    let start=0,score=-1;
    frames.forEach((frame,i)=>{
      const s=seat[i];
      if (s.out || i===frames.length-1) return;
      const impact=Math.abs(s.change)+Math.max(0,s.creatures-(seat[i-1]?.creatures||0))*3;
      const value=s.creatures*2+impact+Number(s.active)*3+(frame.seats.every(p=>!p.out)?6:0);
      if (value>score) {start=i;score=value;}
    });
    return {...latest,focus,start,fromDeck:true};
  };

  // Links point into the shipped exhibitions. The six fields are a format
  // version, match (zero = showcase), turn, printed deck, graph and panel.
  // Never serialize a player's local game, room URL or session details.
  const linkPattern=/^1\.(0|[1-9]\d?)\.([1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(life|power|creatures|lands)\.(army|incoming|outgoing)$/;
  U.replayLinkValue = (replay, index, selected, metric, panel) => {
    if (replay.session || !replay.code) return null;
    const frame=replay.frames[index];
    const name=frame?.seats[selected]?.name;
    const deck=U.DAILY_DECKS.findIndex(d=>d[0]===name);
    const value=[1,replay.pod||0,frame?.turn,deck,metric,panel].join('.');
    valid(linkPattern.test(value));
    return value;
  };
  U.loadReplayLink = async value => {
    const match=linkPattern.exec(value);
    valid(match);
    const [,pod,turn,id,metric,panel]=match;
    const name=U.DAILY_DECKS[Number(id)]?.[0];
    valid(name && Number(turn)<=200 && (pod==='0' || U.exhibitionPod(name)===Number(pod)));
    const replay=pod==='0' ? await U.loadTableReplay() : await U.loadDeckReplay(name);
    const start=Number(turn)-1;
    const focus=replay.frames[start]?.seats.findIndex(s=>s.name===name);
    valid(focus>=0);
    return {...replay,start,focus,metric,panel,fromDeck:false};
  };

  if (typeof document === 'undefined') return;
  const glyph = d => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;
  const play = glyph('M6 3 21 12 6 21Z');
  const pause = glyph('M5 4h5v16H5zm9 0h5v16h-5z');
  const previous = glyph('M4 4h2v16H4zm16 0v16L7 12z');
  const next = glyph('M18 4h2v16h-2zM4 4l13 8-13 8z');

  U.recapReplay = ui => {
    const series = U.sessionReplay(ui.game,ui.me);
    if (!series) return null;
    const section = document.createElement('section');
    section.className='recap-reel';
    section.setAttribute('aria-label','Key turns');
    section.innerHTML=`<div><h3>Key turns</h3><button type="button" class="recap-replay">${play} Board replay</button></div>`;
    const view = props => U.openTableReplay({...series,...props},null,ui);
    section.querySelector('button').onclick = ()=>view({start:0});
    const items=U.replayMoments(series);
    if (!items.length) {
      section.querySelector('h3').textContent='This session';
      return section;
    }
    const strip=document.createElement('div');
    strip.className='reel-moments';
    for (const item of items) {
      const frame=series.frames[item.index];
      const name=frame.seats[item.seat].name;
      const button=document.createElement('button');
      button.type='button';
      button.dataset.moment=item.kind;
      button.setAttribute('aria-label','Replay turn '+frame.turn+' · '+name+' · '+item.label);
      button.innerHTML=`<small>Turn ${frame.turn}${U.landingArrow}</small><b></b><span></span>`;
      button.querySelector('b').textContent=item.label;
      button.querySelector('span').textContent=name;
      button.onclick=()=>view({start:item.index,focus:item.seat,metric:item.metric});
      strip.append(button);
    }
    section.append(strip);
    return section;
  };

  // The range input supplies touch, drag and keyboard semantics. The line
  // behind it shows only what happened up to the turn being inspected.
  function graph(svg, frames, index, selected, metric) {
    const shown = frames.slice(0,index+1).map(frame=>frame.seats[selected][metric]);
    const lo = Math.min(0,...shown), hi = Math.max(1,...shown);
    const x = i => (1000*i/(frames.length-1)).toFixed(2);
    const y = v => (39-33*(v-lo)/(hi-lo)).toFixed(2);
    // A disconnect can leave gaps. Draw each observed run separately.
    let line='', area='', left=0;
    shown.forEach((value,i)=>{
      const fresh=!i || frames[i-1].turn!==frames[i].turn-1;
      if (fresh) left=i;
      const point=(fresh?'M':'L')+x(i)+' '+y(value);
      line+=point; area+=point;
      if (i===index || frames[i+1].turn!==frames[i].turn+1) area+='V45 H'+x(left)+' Z';
    });
    svg.querySelector('.tr-curve').setAttribute('d',line);
    svg.querySelector('.tr-fill').setAttribute('d',area);
    svg.querySelector('.tr-marker').setAttribute('d','M'+x(index)+' 0V45');
  }

  U.attachTablePlayback = (dialog, replay, move, launch) => {
    const {frames,winner,moments} = replay;
    const last = frames.length-1;
    const footer = dialog.querySelector('footer');
    const action = replay.session ? (replay.fromTimeline ? 'Back to chart' : 'Back to results')
      : replay.pod ? 'Play this deck' : 'Play this pod';
    const get = s=>footer.querySelector(s);
    footer.innerHTML = `
      <div class="tr-transport">
        <button type="button" class="tr-prev" aria-label="Previous turn" title="Previous turn">${previous}</button>
        <button type="button" class="tr-play" aria-label="Play replay" title="Play replay">${play}</button>
        <button type="button" class="tr-next" aria-label="Next turn" title="Next turn">${next}</button>
      </div>
      <label class="tr-scrub">
        <span class="tr-summary"><b></b><small></small></span>
        <span class="tr-graph">
          <svg viewBox="0 0 1000 45" preserveAspectRatio="none" aria-hidden="true">
            <path class="tr-fill"/><path class="tr-curve"/><path class="tr-marker"/>
          </svg>
          <input type="range" min="1" max="${frames.length}" step="1" aria-label="Show turn">
        </span>
      </label>
      <select aria-label="Jump to a highlight" class="tr-jump"><option value="" disabled>Highlights</option></select>
      <button type="button" class="tc-back tr-launch">${action} ${replay.session ? '' : U.landingArrow}</button>`;
    const jump = get('select');
    for (const [index,label] of moments) jump.add(new Option('T'+frames[index].turn+' · '+label,String(index)));
    jump.value = '';
    const slider = get('input');
    const toggle = get('.tr-play');
    let index=replay.start, timer=null, share=null, acknowledgement=null, practice=null, seatIndex=0, linkFor;
    if (!replay.session && replay.code) {
      share=document.createElement('button');
      share.type='button';
      share.className='tr-share';
      share.innerHTML=`<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2">
        <path d="M10 13a5 5 0 0 0 7 .1l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7-.1l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>
      </svg><span>Copy turn link</span>`;
      const status=document.createElement('span');
      status.className='tr-copy-status';
      status.setAttribute('role','status');
      dialog.querySelector('.tc-x').before(share);
      if (typeof DecompressionStream==='function' && (U.openReplayPractice || U.loadPracticeView)) {
        practice=document.createElement('button');
        practice.className='tr-practice';
        practice.type='button';
        practice.setAttribute('aria-haspopup','dialog');
        practice.innerHTML=`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="5" cy="18" r="2"/><path d="M7 18h3a4 4 0 0 0 4-4V9a4 4 0 0 1 4-4h3m-3-3 3 3-3 3M7 18h14m-3-3 3 3-3 3"/>
        </svg><span>Jump in</span>`;
        share.before(practice);
        practice.onclick=async()=>{
          if(practice.hasAttribute('aria-busy'))return;
          running(false);
          const turn=index,seat=seatIndex;
          const label=practice.querySelector('span');
          practice.setAttribute('aria-busy','true');
          label.textContent='Loading…';
          try{
            await U.loadPracticeView?.();
            if(!dialog.open || turn!==index || seat!==seatIndex)return;
            U.openReplayPractice(dialog,replay,turn,seat,practice,linkFor);
          }catch{
            label.textContent='Try again';
            status.textContent='Practice unavailable. Try again.';
          }finally{
            practice.removeAttribute('aria-busy');
            if(label.textContent==='Loading…')label.textContent='Jump in';
          }
        };
      }
      dialog.append(status);
      share.onclick=async()=>{
        running(false);
        const url=new URL(location.pathname,location.href);
        url.searchParams.set('replay',share.value);
        const turn=frames[index].turn;
        try {
          await navigator.clipboard.writeText(url.href);
          if (!dialog.open) return;
          clearTimeout(acknowledgement);
          status.textContent='Turn '+turn+' link copied';
          acknowledgement=setTimeout(()=>{ status.textContent=''; },2200);
        } catch {
          if (dialog.open) window.prompt('Copy link to turn '+turn,url.href);
        }
      };
    }
    function running(on) {
      clearInterval(timer);
      timer = on ? setInterval(()=>seek(index+1,true),1500) : null;
      toggle.innerHTML = on ? pause : play;
      toggle.title = on ? 'Pause replay' : index===last ? 'Replay from start' : 'Play replay';
      toggle.setAttribute('aria-label',toggle.title);
    }
    function seek(target, autoplay=false) {
      index=Math.max(0,Math.min(last,target));
      if (!autoplay || index===last) running(false);
      move(index);
    }
    const visibility = () => { if (document.hidden) running(false); };
    document.addEventListener('visibilitychange',visibility);
    get('.tr-prev').onclick = ()=>seek(index-1);
    get('.tr-next').onclick = ()=>seek(index+1);
    toggle.onclick = () => {
      if (!timer && index===last) seek(0);
      running(!timer);
    };
    jump.onchange = () => { seek(Number(jump.value)); jump.value=''; };
    slider.oninput = () => seek(slider.valueAsNumber-1);
    slider.onpointerdown = jump.onpointerdown = () => running(false);
    get('.tr-launch').onclick = launch;
    return {
      seek,
      playing:()=>!!timer,
      dispose() {
        document.removeEventListener('visibilitychange',visibility);
        clearInterval(timer);
        clearTimeout(acknowledgement);
        timer=null;
      },
      draw(selected, metric, label, panel) {
        const frame = frames[index], seat = frame.seats[selected];
        seatIndex=selected;
        if(practice) {
          practice.title='Try a turn with '+seat.name+' in Solo practice';
          practice.setAttribute('aria-label','Jump in · '+practice.title);
        }
        if (share) {
          linkFor=(i,seat)=>U.replayLinkValue(replay,i,seat,metric,panel);
          share.value=linkFor(index,selected);
          share.title='Copy link to turn '+frame.turn+' · '+seat.name;
          share.setAttribute('aria-label',share.title);
        }
        const actor = frame.seats.find(s=>s.active)?.short;
        const won = winner>=0 ? frame.seats[winner].short : null;
        const headline = index===last && replay.finished!==false
          ? won ? (won==='You'?'You win':won+' wins') : 'Game over'
          : !actor ? 'Table update' : actor==='You' ? 'Your turn' : 'Turn by '+actor;
        if (replay.pod) {
          const label='Play '+seat.name+' in this pod';
          get('.tr-launch').setAttribute('aria-label',label);
          get('.tr-launch').title=label;
        }
        slider.value = String(index+1);
        slider.setAttribute('aria-valuetext',`Turn ${frame.turn} of ${frames[last].turn}. ${headline}. ${seat.short} · ${label} ${seat[metric]}`);
        get('.tr-prev').disabled = !index;
        get('.tr-next').disabled = index===last;
        get('.tr-summary b').textContent = headline;
        get('.tr-summary small').textContent = seat.short+' · '+label.toLowerCase();
        graph(get('.tr-graph svg'),frames,index,selected,metric);
        return headline;
      },
    };
  };
})();
