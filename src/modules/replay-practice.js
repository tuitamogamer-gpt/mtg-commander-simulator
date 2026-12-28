// Optional Solo practice from a deterministic, four-bot exhibition. Only
// checked-in bot positions may enter this path. No session/room/diagnostic
// snapshot, URL payload or account checkpoint is accepted by the viewer.
'use strict';
(() => {
  const U=globalThis.MTG;
  const valid=ok=>{if(!ok)throw new Error('This practice position does not match the recording.');};
  const integer=(v,lo,hi)=>Number.isSafeInteger(v) && v>=lo && v<=hi;
  const exactly=(a,n)=>Array.isArray(a) && a.length===n;
  const styles=new Set(['balanced','aggressive','opportunist']);
  const maxBytes=16*1024*1024;

  U.practiceArchivePath = replay => {
    const id=replay?.pod ?? 0;
    valid(replay && !replay.session && integer(id,0,U.DAILY_DECKS.length/4) && U.decodeQuickMatch(replay.code));
    return './assets/practice/'+String(id).padStart(2,'0')+'.json.gz';
  };

  U.practicePositions = (replay,archive) => {
    U.practiceArchivePath(replay);
    const {cards,positions}=archive || {};
    const {frames}=replay;
    valid(archive?.version===1 && archive.code===replay.code && Array.isArray(cards) &&
      cards.length>=100 && cards.length<=100000 && Array.isArray(positions) &&
      positions.length>0 && positions.length<frames.length);
    let last=0;
    for(const position of positions){
      const turn=position?.turnNo;
      valid(integer(turn,last+1,frames.length-1));
      last=turn;
      const {players,turnPlayer,randomState}=position;
      valid(position.format===2 && integer(randomState,0,4294967295) &&
        integer(turnPlayer,0,3) && exactly(players,4) && frames[turn].seats[turnPlayer].active &&
        Array.isArray(position.cards) && position.cards.length<=3000 &&
        position.cards.every(i=>integer(i,0,cards.length-1)));
      for(const [i,player] of players.entries()){
        const seat=frames[turn-1].seats[i];
        valid(player?.idx===i && player.isAI===true && styles.has(player.aiStyle) &&
          seat.name===player.deckName && seat.life===player.life &&
          seat.out===!!player.lost && seat.poison===player.poison);
      }
      valid(!players[turnPlayer].lost);
    }
    // If an effect lives in a card script (e.g. a linked exile or emblem),
    // the archive can supply the bot answers from the previous safe save.
    // Replaying those turns recreates the actual effects in the rules engine.
    const anchors=new Map(positions.map(s=>[s.turnNo,s]));
    const steps=archive.steps || [];
    valid(Array.isArray(steps) && steps.length+positions.length<frames.length);
    const routes=new Map();
    let previous=0;
    for(const step of steps){
      const turn=step?.turn;
      valid(integer(turn,previous+1,frames.length-1) && !anchors.has(turn) &&
        (anchors.has(turn-1) || routes.has(turn-1)) &&
        integer(step.next,0,3) && frames[turn].seats[step.next].active &&
        typeof step.proof==='string' && step.proof.length>0 &&
        Array.isArray(step.answers) && step.answers.length<=8192 &&
        step.answers.every(row=>exactly(row,2) && integer(row[0],0,3) &&
          typeof row[1]?.shape?.type==='string' && typeof row[1]?.response?.kind==='string'));
      routes.set(turn,step);
      previous=turn;
    }
    // The menu consults public eliminations without materializing a single
    // hand or library. Unpack a fresh save only when play is requested.
    const turns=seat=>{
      valid(integer(seat,0,3));
      return frames.filter(({turn,seats})=>(anchors.has(turn)||routes.has(turn)) && !seats[seat].out)
        .map(row=>row.turn);
    };
    const choose=(turn,seat)=>{
      valid(turns(seat).includes(turn));
      const route=[];
      let start=turn;
      while(routes.has(start))route.push(routes.get(start--));
      const position=anchors.get(start);
      valid(position && !position.players[seat].lost);
      const ids=new Set();
      const rows=position.cards.map(i=>{
        const card=cards[i];
        valid(card && typeof card.name==='string' && card.name.length>0 && card.name.length<=300 &&
          integer(card.owner,0,3) && integer(card.iid,1,Number.MAX_SAFE_INTEGER-1) && !ids.has(card.iid));
        ids.add(card.iid);
        return card;
      });
      const state=structuredClone({...position,cards:rows});
      const chosen=state.players[seat], others=state.players.filter(p=>p!==chosen);
      const {seed,difficulty}=U.decodeQuickMatch(replay.code);
      const reference=frames.map(({turn,seats})=>({
        turn, active:seats.findIndex(p=>p.active),
        seats:seats.map(({life,creatures,lands,out})=>({life,creatures,lands,out})),
      }));
      return {seat,state,turn,reference,steps:structuredClone(route.reverse()),deck:chosen.deckName,seed,difficulty,ai:3,
        aiDecks:others.map(p=>p.deckName),aiStyles:others.map(p=>p.aiStyle),
        aiRandomCommanders:false, sumPartnerDamage:false,diplomacyEnabled:false};
    };
    return {turns,choose};
  };

  U.restorePracticePosition = (game,practice) => {
    const {state,seat}=practice;
    valid(exactly(game.players,4) && !game.onlinePresentation &&
      game.players.every(p=>p.deck && !p.deck.custom));
    // newGame shuffles the seats. The saved ownership, triggers and damage
    // all refer to the *recorded* indices. Move the actual player objects,
    // keeping their controllers, before restore builds any card instances.
    const order=state.players.map(saved=>game.players.find(p=>p.deckName===saved.deckName));
    valid(order.every(Boolean) && new Set(order).size===4 && order.every((p,i)=>p.isAI===(i!==seat)));
    game.players.splice(0,4,...order);
    game.players.forEach((player,i)=>{player.idx=i;});
    U.restoreGameState(game,structuredClone(state));
    valid(game.turnNo===state.turnNo && game.turnPlayer===order[state.turnPlayer] &&
      !game.turnPlayer.lost && !order[seat].lost && game.rnd.state===state.randomState);
    return game;
  };

  // A compact comparison of the exact cards and their order in every zone,
  // plus the next active seat, random stream and live scripted rules. The
  // build compares the complete board fingerprint separately as well.
  const zones=['library','hand','graveyard','exile','command','attractionDeckV87','junkyardV87','outsideGameV87'];
  const ordered=c=>c.iid;
  U.practiceProof = game => JSON.stringify([
    game.turnNo,game.turnPlayer.idx,game.rnd.state,game._nextCardIid,game.monarch?.idx,game.initiative?.idx,
    game.delayed.length,U.activeSaveEffectCount(game),
    game.players.map(p=>[p.life,p.poison,!!p.lost,p.emblems.length,p.commanderDamage,
      p.commanders.map(ordered), ...zones.map(z=>(p[z]||[]).map(ordered))]),
    game.battlefield.map(c=>[c.iid,c.name,c.ctrl.idx,c.zoneVersion,c.power,c.toughness,c.damage,
      +!!c.faceDown,+!!c.phasedOut,+!!c.tapped,c.attachedTo,
      Object.entries(c.counters||{}).filter(([,n])=>n).sort()]),
  ]);

  U.practiceTable = practice => {
    const {seed,deck,aiDecks,aiStyles,difficulty}=practice;
    const game=U.newGame({humanDeck:deck,aiDecks,aiStyles,difficulty,seed:Number(seed),
      humanCommanders:U.defaultCommanders(U.DECKS[deck],U.DEFS),maxTurns:200,paced:false,
      aiRandomCommanders:false,sumPartnerDamage:false,diplomacyEnabled:false,
      humanController:()=>({decide(){throw new Error('Practice game is not ready yet.');}})});
    return U.restorePracticePosition(game,practice);
  };

  // Work on a new table, without the browser controller, account listeners
  // or rendering. Discard the whole table if any choice no longer matches.
  // The UI can yield at each rules question and cancel before publication.
  U.playPracticeTurns = async (game,practice,progress) => {
    const {state,seat,steps}=practice;
    valid(!game.paced && !game.onlinePresentation && game.players[seat]?.isAI===false &&
      game.players.every((p,i)=>p.deckName===state.players[i].deckName && !p.deck.custom));
    // The public getter wraps decisions. Restore its raw delegate once
    // through the setter or prompts and resolution notes are wrapped twice.
    const actual=game.players.map(p=>({controller:p._controller,isAI:p.isAI,name:p.name,
      onlineSeat:p.onlineSeat,aiStyle:p.aiStyle}));
    let index=0,step;
    const log=game.log;
    game.log=[];
    try{
      for(const [i,p] of game.players.entries()){
        const saved=state.players[i];
        Object.assign(p,{isAI:true,name:saved.name,onlineSeat:saved.onlineSeat,aiStyle:saved.aiStyle});
        p.controller={async decide(g,q){
          valid(g===game && index<step.answers.length);
          if(progress)await progress(step,index);
          const [actor,answer]=step.answers[index++];
          valid(actor===i);
          return U.restoreSaveDecision(q,p,answer);
        }};
      }
      for(step of steps){
        valid(step.turn===game.turnNo+1 && !game.gameOver);
        index=0;
        if(progress)await progress(step,0);
        await game.runTurn();
        valid(index===step.answers.length && !game.gameOver && !game.stack.length &&
          !game.pendingTriggers.length && game.turnNo===step.turn && game.turnPlayer.idx===step.next &&
          U.practiceProof(game)===step.proof);
      }
      valid(!game.players[seat].lost);
      return game;
    }finally{
      game.players.forEach((p,i)=>Object.assign(p,actual[i]));
      game.log=log;
    }
  };

  U.loadPracticePositions = async replay => {
    const response=await fetch(U.practiceArchivePath(replay));
    if(!response.ok)throw new Error('Practice download failed.');
    const file=new Uint8Array(await response.arrayBuffer());
    valid(file.byteLength>0 && file.byteLength<=maxBytes);
    // Some static servers already supplied Content-Encoding: gzip.
    const plain=file[0]!==0x1f || file[1]!==0x8b;
    let bytes=file;
    if(!plain){
      const reader=new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
      const chunks=[];
      let size=0;
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        size+=value.byteLength;
        if(size>maxBytes){await reader.cancel();valid(false);}
        chunks.push(value);
      }
      bytes=new Uint8Array(await new Blob(chunks).arrayBuffer());
    }
    return U.practicePositions(replay,JSON.parse(new TextDecoder().decode(bytes)));
  };
  if(typeof document==='undefined')return;

  // Recreate the table before handing it to the arena. Only the completed
  // position gets a human controller, pace controls and an event listener.
  U.connectPracticeTable = (game,practice,options) => {
    const player=game?.players[practice.seat];
    valid(player && !player.isAI && !player.lost && !game.gameOver &&
      player.deckName===options.humanDeck && game.turnNo===practice.turn);
    U.startPracticeHistory(game,practice);
    player.controller=options.humanController(player);
    game.onEvent=game.opts.onEvent=options.onEvent;
    game.paced=game.opts.paced=true;
    return game;
  };
  U.preparePracticeTable = async (pick,retrying) => {
    let stopped=false;
    const dialog=document.createElement('dialog');
    dialog.className='tp-restore';
    dialog.setAttribute('aria-labelledby','tp-ready-heading');
    dialog.innerHTML=`<div class="tp-progress-art" aria-hidden="true"></div>
      <section>
        <small>Solo practice</small><h2 id="tp-ready-heading"></h2>
        <p class="tp-progress-copy"></p>
        <progress aria-label="Turns restored"></progress>
        <p role="status"></p>
        <button type="button" autofocus></button>
      </section>`;
    const heading=dialog.querySelector('h2'),action=dialog.querySelector('button');
    const status=dialog.querySelector('[role=status]'),progress=dialog.querySelector('progress');
    const copy=dialog.querySelector('.tp-progress-copy');
    const close=()=>{if(dialog.open)dialog.close();dialog.remove();};
    const back=()=>{
      if(stopped)return;
      stopped=true;
      close();
      if(!retrying)location.assign(pick.trial?'?practice=turns&trial='+encodeURIComponent(pick.deck):
        '?replay='+encodeURIComponent(pick.link));
    };
    const show=()=>{document.body.append(dialog);dialog.showModal();};
    action.onclick=back;
    dialog.oncancel=e=>{e.preventDefault();back();};
    dialog.onkeydown=e=>e.stopPropagation();
    let current=0,lastTime=0;
    const tick=async(step,index)=>{
      if(stopped)throw new Error('Cancelled');
      const time=performance.now();
      if(step.turn===current && time-lastTime<50)return;
      current=step.turn;
      lastTime=time;
      status.textContent='Replaying turn '+current+' of '+pick.turn;
      progress.value=current-1-pick.state.turnNo+index/Math.max(1,step.answers.length);
      // Yield to paint and allow the user to cancel a long reconstruction.
      await new Promise(resolve=>setTimeout(resolve,0));
      if(stopped)throw new Error('Cancelled');
    };
    try{
      if(pick.steps.length){
        heading.textContent='Restoring turn '+(pick.turn+1);
        copy.textContent='Replaying the recorded choices from the end of turn '+pick.state.turnNo+' to restore ongoing card effects.';
        progress.max=pick.steps.length;
        progress.value=0;
        action.textContent='Cancel';
        show();
      }
      const game=U.practiceTable(pick);
      if(pick.steps.length)await U.playPracticeTurns(game,pick,tick);
      valid(game.turnNo===pick.turn && !game.players[pick.seat].lost);
      if(stopped)return null;
      close();
      return game;
    }catch(error){
      if(stopped)return null;
      heading.textContent='This turn could not be restored';
      copy.textContent='The table no longer matches the recording. Try another turn or reload the game.';
      progress.hidden=true;
      status.textContent='Your Solo save is unchanged.';
      action.textContent=retrying?'Return to practice':pick.trial?'Back to trials':'Back to recording';
      if(!dialog.open)show();
      return null;
    }
  };

  U.turnPracticeState = () => document.querySelector('.turn-practice[open]')?.currentView?.() || null;

  // The selected position is the end of one turn. The live game begins
  // with the next untap, never halfway through an unresolved stack.
  U.openReplayPractice = (parent,replay,index,initialSeat,origin,linkFor) => {
    if(!parent.open || replay.session || !replay.code || document.querySelector('.turn-practice[open]'))return;
    const dialog=document.createElement('dialog');
    dialog.className='turn-practice';
    dialog.setAttribute('aria-labelledby','tp-title');
    dialog.innerHTML=`<header>
      <div><small>Solo practice</small><h2 id="tp-title">Take a seat</h2></div>
      <button type="button" class="tp-close" aria-label="Back to replay" autofocus>×</button>
    </header>
    <section class="tp-load" role="status"><span>Loading practice turns…</span><button type="button" hidden>Try again</button></section>
    <div class="tp-body" hidden>
      <section class="tp-poster" aria-label="Your deck">
        <img alt="">
        <div class="tp-summary">
          <small></small><h3></h3>
          <div class="tp-stats"></div>
        </div>
      </section>
      <section class="tp-choices" aria-label="Practice setup">
        <h3>Which deck will you play?</h3>
        <div class="tp-seats" role="group" aria-label="Choose your deck"></div>
        <label for="tp-turn">Restore the board after</label>
        <div class="tp-step">
          <button type="button" class="tp-prev" aria-label="Earlier practice turn">‹</button>
          <select id="tp-turn"></select>
          <button type="button" class="tp-next" aria-label="Later practice turn">›</button>
        </div>
        <p class="tp-active" aria-live="polite"></p>
      </section>
    </div>
    <footer hidden>
      <div><p class="tp-alert" aria-live="polite"></p><p>Play on against bots. <br>Your Solo save and rewards stay unchanged.</p></div>
      <button type="button" class="tp-start"><span></span>${U.landingArrow}</button>
    </footer>`;
    const get=selector=>dialog.querySelector(selector);
    const seats=replay.frames[0].seats;
    let seat=initialSeat,turn=replay.frames[index].turn,positions,available;
    const select=get('select');
    const retry=get('.tp-load button');
    const buttons=seats.map((row,i)=>{
      const button=document.createElement('button');
      button.type='button';
      button.dataset.seat=String(i);
      button.innerHTML='<img alt=""><span></span><b aria-hidden="true">✓</b>';
      button.querySelector('img').src=row.portrait;
      button.querySelector('span').textContent=row.name;
      button.title=row.commanders.join(' & ');
      button.onclick=()=>pick(i,turn);
      button.onkeydown=e=>{
        const dir=['ArrowRight','ArrowDown'].includes(e.key)?1:['ArrowLeft','ArrowUp'].includes(e.key)?-1:0;
        if(!dir)return;
        e.preventDefault();
        const next=(i+dir+seats.length)%seats.length;
        buttons[next].focus();pick(next,turn);
      };
      get('.tp-seats').append(button);
      return button;
    });
    function pick(i,target){
      seat=i;
      available=positions.turns(seat);
      select.replaceChildren(...available.map(n=>new Option('Turn '+n,String(n))));
      for (const [j,button] of buttons.entries())button.setAttribute('aria-pressed',String(seat===j));
      const match=available.filter(n=>n<=target).at(-1) ?? available[0];
      show(match,target);
    }
    function show(n,target=n){
      turn=n;
      select.value=String(turn);
      const row=replay.frames[turn-1].seats[seat];
      const next=replay.frames[turn].seats.find(p=>p.active);
      get('.tp-prev').disabled=turn===available[0];
      get('.tp-next').disabled=turn===available.at(-1);
      get('.tp-poster img').src=row.portrait;
      get('.tp-poster').classList.toggle('tp-card',!row.portrait.includes('/art/'));
      get('.tp-summary small').textContent='End of turn '+turn;
      get('.tp-summary h3').textContent=row.name;
      get('.tp-stats').replaceChildren(...[[row.life,'Life'],[row.lands,'Lands'],[row.creatures,'Creatures']].map(([count,label])=>{
        const stat=document.createElement('div');
        stat.innerHTML='<b></b><span></span>';
        stat.firstElementChild.textContent=count;
        stat.lastElementChild.textContent=label;
        return stat;
      }));
      const reason=target===replay.frames.length?'The recording ended':
        replay.frames[target-1].seats[seat].out?'This deck was out':'This turn can’t be restored';
      get('.tp-alert').textContent=turn===target ? '' : reason+'. Showing turn '+turn+' instead.';
      get('.tp-active').textContent=next.name===row.name?'You take the next turn.':next.name+' takes the next turn.';
      get('.tp-start span').textContent='Play from turn '+(turn+1);
      get('.tp-start').title='Continue in a separate Solo practice game';
      dialog.currentView=()=>({deck:row.name,seat,after:turn,next:next.name,count:available.length});
    }
    async function load(){
      retry.hidden=true;
      get('.tp-load span').textContent='Loading practice turns…';
      try{
        positions=await U.loadPracticePositions(replay);
        if(!dialog.open)return;
        pick(seat,turn);
        get('.tp-load').hidden=true;
        get('.tp-body').hidden=get('footer').hidden=false;
      }catch{
        if(!dialog.open)return;
        get('.tp-load span').textContent='Could not load practice turns for this recording.';
        retry.hidden=false;
      }
    }
    retry.onclick=load;
    select.onchange=()=>show(Number(select.value));
    get('.tp-prev').onclick=()=>show(available[available.indexOf(turn)-1]);
    get('.tp-next').onclick=()=>show(available[available.indexOf(turn)+1]);
    get('.tp-close').onclick=()=>dialog.close();
    get('.tp-start').onclick=()=>{
      if(!positions || !dialog.open || !parent.open)return;
      let pick;
      try{ pick=positions.choose(turn,seat); }
      catch{
        get('.tp-alert').textContent='This turn could not be restored. Choose another turn.';
        return;
      }
      pick.link=linkFor(turn-1,seat);
      dialog.close();
      parent.querySelector('.tc-x').click();
      document.querySelector('.deck-compass[open]')?.close();
      if(U.startReplayPractice)U.startReplayPractice(pick);
      else void U.loadPracticeGame(pick);
    };
    dialog.onkeydown=e=>e.stopPropagation();
    dialog.onclose=()=>{
      dialog.remove();
      if(parent.open && origin.isConnected)origin.focus({preventScroll:true});
    };
    dialog.onclick=e=>{
      if(e.target!==dialog)return;
      const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
    };
    document.body.append(dialog);
    dialog.showModal();
    void load();
  };
})();
