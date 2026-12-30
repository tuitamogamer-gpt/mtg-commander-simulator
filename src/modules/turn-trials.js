// One-turn Solo challenges use only the built-in four-bot exhibitions.
'use strict';
(() => {
  const U=globalThis.MTG;
  const names={
    creatures:'Build an army', lands:'Build mana', life:'Gain life',
    pressure:'Lower life', commander:'Commander damage', eliminate:'Knockout',
  };
  const amount=(n,what)=>n+' '+what+(n===1?'':'s');
  const measure=(trial,n)=>{
    switch(trial.kind){
      case 'creatures':return amount(n,'creature');
      case 'lands':return amount(n,'land');
      case 'commander':return n+' commander damage';
      case 'eliminate':return n?'Out':'In play';
      default:return n+' life';
    }
  };
  const mission=t=>{
    const {kind,opponent,goal}=t;
    if(kind==='commander')return 'Reach '+goal+' commander damage against '+opponent+' with one of your commanders.';
    if(kind==='eliminate')return 'Knock '+opponent+' out of the game.';
    if(kind==='pressure')return 'Get '+opponent+' down to '+goal+' life or less.';
    if(kind==='life')return 'Finish with at least '+goal+' life.';
    return 'Finish with at least '+measure(t,goal)+' under your control.';
  };
  const objective=t=>t.opponent && t.kind!=='eliminate' ? 'Eliminating this opponent also counts.' : '';
  const key='mtgTurnTrials.v1';
  const signature=t=>[t.deck,t.turn,t.kind,t.target,t.from,t.goal].join('|');
  const solved=()=>{
    const result=U.readPreference(key,[]);
    return new Set(Array.isArray(result)?result.filter(s=>typeof s==='string' && s.length<200).slice(-720):[]);
  };
  const listOfDecks=()=>U.DAILY_DECKS.map(row=>row[0]);
  const valid=ok=>{if(!ok)throw Error('Turn trial unavailable');};
  const verbs={land:'Play',spell:'Cast',attack:'Attack with',activate:'Activate'};
  const moveText=([kind,card,target])=>verbs[kind]+' '+card+(target?' → '+target:'');
  U.decodeTurnTrials=rows=>{
    valid(Array.isArray(rows) && rows.length===U.DAILY_DECKS.length);
    return rows.map((row,i)=>{
      valid(row?.deck===U.DAILY_DECKS[i][0] && typeof row.kind==='string' && Object.hasOwn(names,row.kind) &&
        Number.isInteger(row.turn) && row.turn>1 && row.turn<=200 &&
        Number.isInteger(row.target) && row.target>=0 && row.target<4 &&
        Number.isSafeInteger(row.from) && Number.isSafeInteger(row.goal) &&
        (row.opponent===null || listOfDecks().includes(row.opponent)) &&
        Array.isArray(row.moves) && row.moves.length>0 && row.moves.length<=1000 &&
        row.moves.every(move=>Array.isArray(move) && Object.hasOwn(verbs,move[0]) &&
          move.length===(move[0]==='attack'?3:2) &&
          move.every(s=>typeof s==='string' && s.length>0 && s.length<240)));
      return row;
    });
  };
  const checked=(replay,row)=>{
    const trial=U.turnTrial(replay,row.deck,row);
    valid(row.from===trial.from && row.goal===trial.goal && row.opponent===trial.opponent);
    return {...trial,moves:row.moves};
  };
  U.trialPosition=(replay,index,row)=>{
    const trial=checked(replay,row);
    const position=index.choose(trial.turn-1,trial.seat);
    valid(position.deck===row.deck);
    position.trial=trial;
    position.link=U.replayLinkValue(replay,trial.turn-2,trial.seat,
      ['lands','creatures'].includes(row.kind)?row.kind:'life',row.kind==='commander'?'outgoing':'army');
    return position;
  };
  if(typeof document==='undefined')return;
  const node=(tag,cls,text)=>{
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!=null)el.textContent=text;
    return el;
  };
  const photo=(src,cls)=>{
    const img=node('img',cls);
    img.alt='';
    img.loading='lazy';
    img.decoding='async';
    img.src=src;
    return img;
  };
  const deckArt=name=>{
    const row=U.DECK_COMPASS[name];
    return row.portraits?.[0] || U.DAILY_DECKS.find(d=>d[0]===name)[2];
  };
  const linkTo=name=>{
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set('practice','turns');
    url.searchParams.set('trial',name);
    return url.href;
  };
  const icon=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 3h14M5 21h14M7 3v2c0 4 5 6 5 7s-5 3-5 7v2M17 3v2c0 4-5 6-5 7s5 3 5 7v2M9 7h6M10 18h4"/></svg>`;

  function example(t){
    const details=node('details','tt-line');
    details.append(node('summary',null,'See plays from a successful turn'));
    const list=node('ol');
    for(const move of t.moves)list.append(node('li',null,moveText(move)));
    details.append(list,node('p',null,'These are the main public plays. Targets and other choices can change the outcome.'));
    return details;
  }
  function scoreLine(t,actual=t.goal){
    const score=node('div','tt-numbers');
    for(const [label,n] of [['Start',t.from],['Goal',t.goal],['You',actual]]){
      const item=node('div');
      item.append(node('small',null,label),node('b',null,measure(t,n)));
      score.append(item);
    }
    return score;
  }
  function heading(t){
    const band=node('div','tt-scene');
    const info=node('div','tt-face');
    const copy=node('div');
    copy.append(node('small','tt-overline','Turn '+t.turn+' · '+names[t.kind]),node('h3',null,t.deck));
    const art=deckArt(t.deck),emblem=node('span','tt-emblem');
    emblem.append(photo(art,art.includes('/art/')?'':'tt-card'));
    info.append(emblem,copy);
    band.append(info);
    return band;
  }
  const panel=dialog=>selector=>dialog.querySelector(selector);
  const outside=(dialog,e)=>{
    const r=dialog.getBoundingClientRect();
    return e.target===dialog && (e.clientX<r.left || e.clientY<r.top || e.clientX>r.right || e.clientY>r.bottom);
  };
  U.trialPickerState=()=>document.querySelector('.tt-picker[open]')?.currentView?.() || null;
  U.openTurnTrials=(origin,name)=>{
    if(document.querySelector('dialog[open]'))return;
    const dlg=node('dialog','tt-picker');
    dlg.setAttribute('aria-labelledby','tt-title');
    dlg.innerHTML=`<header>
      <div>${icon}<h2 id="tt-title">Turn trials</h2></div>
      <div class="tt-count" title="Solved on this device"></div>
      <button type="button" class="tt-copy" hidden>Copy link</button>
      <button type="button" aria-label="Close turn trials" class="tt-close" autofocus>×</button>
    </header>
    <div class="tt-warning" role="status"><span>Loading trials…</span><button type="button" hidden>Retry</button></div>
    <div class="tt-content" hidden>
      <aside aria-label="Trial library">
        <div class="tt-filters">
          <button type="button" class="tt-back">‹ Back to trial</button>
          <input type="search" aria-label="Search trials by deck or commander" placeholder="Deck or commander" maxlength="120" autocomplete="off">
          <select aria-label="Goal"><option value="">All goals</option></select>
          <select aria-label="Progress"><option value="">All trials</option><option value="open">Unsolved</option><option value="done">Solved</option></select>
        </div>
        <div class="tt-found" role="status"></div>
        <div class="tt-list" role="group" aria-label="Choose a trial"></div>
      </aside>
      <article>
        <nav aria-label="Select trial">
          <button type="button" class="tt-before" aria-label="Previous trial">‹</button>
          <button type="button" class="tt-browse">Browse trials</button>
          <button type="button" class="tt-after" aria-label="Next trial">›</button>
        </nav>
        <div class="tt-sheet"></div>
        <footer>
          <div><p class="tt-note" role="status"></p><p class="tt-caveat">Solo practice · No timer or rewards</p></div>
          <button type="button" class="tt-start" disabled><span>Start turn</span>${U.landingArrow}</button>
        </footer>
      </article>
    </div>`;
    const get=panel(dlg),list=get('.tt-list'),sheet=get('.tt-sheet'),search=get('input'),start=get('.tt-start');
    const [goal,progress]=dlg.querySelectorAll('select');
    for(const [value,label] of Object.entries(names))goal.add(new Option(label,value));
    const done=solved(),complete=t=>done.has(signature(t));
    const short=matchMedia('(max-width:760px)');
    const message=get('.tt-note');
    let all=[],visible=[],selected,replay,epoch=0,pending=false;
    const idOf=t=>all.indexOf(t);
    const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'');
    const chooseLibrary=open=>{
      dlg.classList.toggle('tt-library',open);
      if(short.matches && open)search.focus({preventScroll:true});
      if(short.matches && !open)get('.tt-browse').focus({preventScroll:true});
    };
    get('.tt-back').onclick=()=>chooseLibrary(false);
    function select(row,scroll=false){
      if(!row || pending)return;
      const mark=++epoch;
      replay=null;
      selected=row;
      const at=visible.indexOf(row);
      start.disabled=true;
      get('.tt-start span').textContent='Play turn '+row.turn;
      get('.tt-copy').hidden=false;
      get('.tt-before').disabled=at<=0;
      get('.tt-after').disabled=at<0 || at>=visible.length-1;
      get('.tt-browse').textContent='Browse trials · '+visible.length;
      for(const b of list.querySelectorAll('button[data-index]')){
        const current=Number(b.dataset.index)===idOf(row);
        b.setAttribute('aria-pressed',String(current));
        if(current && scroll){
          const top=b.offsetTop,base=list.scrollTop;
          if(top<base || top+b.offsetHeight>base+list.clientHeight)list.scrollTop=Math.max(0,top-list.clientHeight/2);
        }
      }
      const task=node('section','tt-task');
      const doneHere=complete(row);
      task.append(node('small','tt-overline',doneHere?'✓ Solved on this device':'Your goal this turn'),node('p','tt-prompt',mission(row)));
      const units=row.kind==='eliminate'?'': 'Start at '+measure(row,row.from)+'. ';
      task.append(node('p','tt-detail',units+'Stay in the game through the end of your turn. '+objective(row)));
      const table=node('section','tt-seats');
      table.setAttribute('aria-label','The table before untap');
      sheet.replaceChildren(heading(row),task,table);
      sheet.scrollTop=0;
      message.textContent='Loading starting board…';
      U.loadDeckReplay(row.deck).then(data=>{
        if(!dlg.open || mark!==epoch)return;
        const trial=checked(data,row);
        const seats=data.frames[row.turn-2].seats;
        for(const [index,s] of seats.entries()){
          const me=index===trial.seat,focus=trial.opponent && index===trial.target;
          const frame=node('div',s.out?'tt-out':me?'tt-you':focus?'tt-rival':'');
          const details=node('div');
          details.append(node('b',null,me?'You':s.name),node('small',null,s.out?'Out':s.life+' life · '+amount(s.creatures,'creature')));
          frame.append(photo(s.portrait),details);
          if(focus)frame.append(node('span',null,'Target'));
          table.append(frame);
        }
        replay=data;
        message.textContent='You play next. Your save stays unchanged.';
        start.disabled=false;
      }).catch(()=>{
        if(!dlg.open || mark!==epoch)return;
        message.textContent='Board unavailable. ';
        const retry=node('button','tt-retry','Try again');
        retry.onclick=()=>select(row);
        message.append(retry);
      });
    }
    function filter(){
      if(pending)return;
      const query=norm(search.value);
      visible=all.filter(t=>(!goal.value || t.kind===goal.value) &&
        (!progress.value || complete(t)===(progress.value==='done')) &&
        (!query || t.search.includes(query)));
      get('.tt-found').textContent=visible.length+' of '+all.length+' trials';
      const entries=visible.map(t=>{
        const b=node('button');
        b.type='button';
        b.dataset.index=String(idOf(t));
        const label=node('span');
        label.append(node('b',null,t.deck),node('small',null,names[t.kind]+' · Turn '+t.turn));
        const marker=node('i',null,complete(t)?'✓':'›');
        if(complete(t))marker.setAttribute('aria-label','Solved');
        b.append(photo(deckArt(t.deck)),label,marker);
        b.onclick=()=>{select(t);chooseLibrary(false);};
        return b;
      });
      list.replaceChildren(...entries);
      if(!entries.length){
        list.append(node('p',null,'No trials match these filters.'));
        const reset=node('button','tt-reset','Clear filters');
        reset.onclick=()=>{search.value=goal.value=progress.value='';filter();search.focus();};
        list.append(reset);
      }
      list.scrollTop=0;
      if(!visible.length){
        epoch++;
        replay=null;
        start.disabled=true;
        get('.tt-before').disabled=get('.tt-after').disabled=true;
        get('.tt-browse').textContent='Browse trials';
        get('.tt-copy').hidden=true;
        message.textContent='Change your filters to select a trial.';
        const empty=node('section','tt-task');
        empty.append(node('p','tt-prompt','No matching trials'),node('p','tt-detail','Try a different deck name or clear your filters.'));
        sheet.replaceChildren(empty);
      }else select(visible.includes(selected)?selected:visible[0],true);
    }
    const load=async()=>{
      get('.tt-warning button').hidden=true;
      get('.tt-warning span').textContent='Loading trials…';
      try{
        const res=await fetch('./assets/menu/turn-trials.json');
        if(!res.ok)throw Error('No index');
        const rows=U.decodeTurnTrials(await res.json());
        if(!dlg.open)return;
        all=rows.map((t,i)=>({...t,search:norm(t.deck+' '+(U.DECK_COMPASS[t.deck].leaders||U.DAILY_DECKS[i][1]))}));
        const requested=all.find(t=>t.deck===name);
        selected=requested||all.find(t=>t.deck==='Elven Council'&&!complete(t))||all.find(t=>!complete(t))||all[0];
        get('.tt-count').textContent=all.filter(complete).length+' / '+all.length+' solved';
        get('.tt-content').hidden=false;
        get('.tt-warning').hidden=!name||!!requested;
        if(name&&!requested)get('.tt-warning span').textContent='No such trial. Choose a deck from the library.';
        filter();
      }catch{
        get('.tt-warning span').textContent='Could not load the trial library.';
        get('.tt-warning button').hidden=false;
      }
    };
    const switchTrial=direction=>{
      const row=visible[visible.indexOf(selected)+direction];
      if(!row)return;
      const source=document.activeElement;
      select(row,true);
      if(list.contains(source))list.querySelector('button[aria-pressed=true]')?.focus({preventScroll:true});
    };
    get('.tt-before').onclick=()=>switchTrial(-1);
    get('.tt-after').onclick=()=>switchTrial(1);
    get('.tt-browse').onclick=()=>chooseLibrary(true);
    search.oninput=goal.onchange=progress.onchange=filter;
    get('.tt-warning button').onclick=load;
    get('.tt-copy').onclick=async()=>{
      const current=selected;
      if(!current)return;
      const url=linkTo(current.deck);
      try{
        await navigator.clipboard.writeText(url);
        if(current===selected)message.textContent='Trial link copied.';
      }catch{if(dlg.open)window.prompt('Copy trial link',url);}
    };
    start.onclick=async()=>{
      if(!replay || !selected || pending || start.disabled)return;
      pending=true;
      start.disabled=true;
      get('aside').inert=true;
      get('nav').inert=true;
      message.textContent='Preparing the cards…';
      try{
        const index=await U.loadPracticePositions(replay);
        if(!dlg.open)return;
        const pick=U.trialPosition(replay,index,selected);
        dlg.close('play');
        if(U.startReplayPractice)void U.startReplayPractice(pick);
        else void U.loadPracticeGame(pick);
      }catch{
        message.textContent='Could not load this turn. Try again.';
        pending=false;
        start.disabled=false;
        get('aside').inert=get('nav').inert=false;
      }
    };
    dlg.currentView=()=>({deck:selected?.deck||null,turn:selected?.turn||null,kind:selected?.kind||null,
      available:visible.length,solved:all.filter(complete).length,ready:!start.disabled});
    get('.tt-close').onclick=()=>dlg.close();
    dlg.onclick=e=>{if(outside(dlg,e))dlg.close();};
    dlg.oncancel=e=>{
      if(short.matches && dlg.classList.contains('tt-library')){
        e.preventDefault();
        chooseLibrary(false);
      }
    };
    dlg.onkeydown=e=>{
      e.stopPropagation();
      if(e.target.matches('input,select') || e.ctrlKey || e.altKey || e.metaKey)return;
      const dir=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;
      if(dir){e.preventDefault();switchTrial(dir);}
    };
    dlg.onclose=()=>{
      dlg.remove();
      if(dlg.returnValue!=='play' && origin?.isConnected)origin.focus({preventScroll:true});
    };
    document.body.append(dlg);
    dlg.showModal();
    void load();
  };

  // This control is inside the existing turn header. It never sits on top
  // of cards or intercepts a choice. The hint does not answer the question.
  U.trialTableState=(ui,game)=>{
    const t=ui?.turnTrial;
    if(!t)return null;
    const result=ui.trialOutcome||U.turnTrialProgress(game,t);
    return {deck:t.deck,turn:t.turn,kind:t.kind,goal:t.goal,target:t.target,
      actual:result.actual,complete:!!ui.trialOutcome,solved:!!ui.trialOutcome?.achieved};
  };
  U.addTrialControl=(ui,game,left)=>{
    if(!ui.turnTrial || ui.trialOutcome || game.gameOver || ui.me?.lost)return;
    const t=ui.turnTrial,now=U.turnTrialProgress(game,t);
    const button=node('button','tt-hud'+(now.achieved?' tt-secured':''));
    button.type='button';
    const phase=left.querySelector('.phase');
    button.innerHTML=icon;
    const compact=t.kind==='eliminate'?(now.eliminated?'Out':'In play'):now.actual+' / '+t.goal;
    const target=t.opponent?game.players[t.target].name:null;
    button.append(node('span','tt-key','Goal'),node('b',null,compact),node('span','tt-metric',target || names[t.kind]));
    button.title=(target?target+' · ':'')+mission(t)+' View progress and example plays.';
    button.setAttribute('aria-label',button.title+' Now '+measure(t,now.actual));
    button.onclick=()=>openPanel(ui,game);
    phase.after(button);
    left.classList.add('tt-running');
  };
  U.markTrialTarget=(ui,game,root)=>{
    const trial=ui.turnTrial;
    if(!trial?.opponent || ui.trialOutcome || game.gameOver)return;
    const player=game.players[trial.target];
    if(!player || player.lost)return;
    const tag='Trial target · '+trial.opponent;
    const seat=root.querySelector('.ct-seat[data-focus-player="'+trial.target+'"]');
    const head=root.querySelector('.opprow[data-player-id="'+trial.target+'"] .opphead');
    if(seat){
      seat.classList.add('tt-marked');
      seat.setAttribute('aria-label',tag+' · '+seat.getAttribute('aria-label'));
      seat.title=tag;
    }
    if(head){
      head.classList.add('tt-marked');
      head.querySelector('.ct-commander-name')?.before(node('span','tt-badge','Goal'));
    }
  };
  function summary(t,result){
    if(result.lost)return 'Your seat was eliminated.';
    if(result.won)return 'You won the game during your trial.';
    if(result.eliminated)return t.opponent+' is out of the game.';
    const subject=t.opponent ? t.opponent+' finished with ' : 'You finished with ';
    return subject+measure(t,result.actual)+'.';
  }
  U.trialRecap=(ui,game)=>{
    const t=ui.turnTrial;
    const result=ui.trialOutcome||U.turnTrialProgress(game,t);
    const row=node('div','tt-recap'+(result.achieved?' tt-clear':''));
    const title=node('div');
    title.append(node('b',null,(result.achieved?'Trial solved':'Trial missed')+' · Turn '+t.turn),
      node('small',null,mission(t)));
    const review=node('button','pbtn','Review trial');
    review.onclick=()=>openPanel(ui,game,null,result);
    const next=node('a','pbtn','More trials');
    next.href=linkTo(t.deck);
    row.append(title,review,next);
    return row;
  };
  function openPanel(ui,game,pick=null,result=null){
    if(ui.retired || document.querySelector('.tt-result[open]'))return;
    const trial=ui.turnTrial;
    const panel=node('dialog','tt-result'+(result?.achieved?' tt-clear':''));
    panel.setAttribute('aria-labelledby','tt-review');
    const top=node('header'),body=node('div','tt-summary'),foot=node('footer');
    const title=node('h2',null,!result?'Your turn goal':result.achieved?'Trial solved':'Goal missed');
    title.id='tt-review';
    top.innerHTML=icon;
    top.append(title);
    const status=node('div','tt-note');
    status.setAttribute('role','status');
    const current=result||U.turnTrialProgress(game,trial);
    body.append(node('small','tt-overline',trial.deck+' · Turn '+trial.turn),
      node('h3','tt-taskname',mission(trial)),scoreLine(trial,current.actual));
    if(result){
      const saved=result.saved===false?' Progress could not be saved on this device.':
        result.achieved?' Solved on this device.':' You can retry with the same hand.';
      status.textContent=summary(trial,current)+saved;
    }else{
      status.textContent=(trial.opponent?game.players[trial.target].name+' plays '+trial.opponent+'. ':'')+
        'The goal is checked at the end of your turn. Stay in the game until then. '+objective(trial);
    }
    const line=example(trial);
    line.ontoggle=()=>{if(line.open)line.scrollIntoView({block:'nearest'});};
    body.append(status,line);
    if(U.challengeFriend) {
      const share=node('button','tt-friend','Challenge a friend');
      share.type='button';
      share.onclick=()=>U.challengeFriend({trial:trial.deck,won:result?.achieved});
      body.append(share);
    }
    const button=(label,css,fire)=>{
      const b=node('button',css,label);
      b.type='button';
      b.onclick=fire;
      foot.append(b);
      return b;
    };
    const release=()=>panel.close('continue');
    if(pick){
      // The engine is stopped exactly between turns until the player chooses
      // to continue. If a retry is cancelled, leave this result untouched.
      const more=node('a','tt-more','More trials');
      more.href=linkTo(trial.deck);
      foot.append(more);
      const retry=button('Retry turn','tt-retry',async()=>{
        if(retry.disabled)return;
        retry.disabled=true;
        try{
          await U.startReplayPractice(pick,ui);
          if(ui.retired)panel.close('retry');
        }finally{retry.disabled=false;}
      });
      button(ui.me.lost?'Keep watching':'Keep playing','tt-start',release).autofocus=true;
      panel.oncancel=e=>e.preventDefault();
    }else{
      button(result?'Back to results':'Back to table','tt-start',release).autofocus=true;
      panel.onclick=e=>{if(outside(panel,e))release();};
    }
    panel.append(top,body,foot);
    panel.onkeydown=e=>e.stopPropagation();
    return new Promise(resolve=>{
      panel.onclose=()=>{
        const proceed=panel.returnValue==='continue';
        panel.remove();
        if(!result && !ui.retired)document.querySelector('#game .tt-hud')?.focus({preventScroll:true});
        resolve(proceed);
      };
      document.body.append(panel);
      panel.showModal();
    });
  }

  U.runTurnTrial=async (ui,game,pick)=>{
    const trial=pick.trial;
    valid(trial && game.turnPlayer===game.players[trial.seat] && !game.turnPlayer.isAI &&
      game.turnNo===trial.turn-1 && !game.onlinePresentation && !game.gameOver);
    game.lg('Turn trial · '+mission(trial),'turn');
    // Use the normal turn, including untap, priority, combat and cleanup.
    // No match checkpoint or game-over event is fabricated to end a trial.
    U.recordEvent?.('trial_start');
    await game.runTurn();
    if(ui.retired)return;
    const result=U.turnTrialProgress(game,trial);
    if(result.achieved){
      const records=solved();
      records.add(signature(trial));
      result.saved=U.writePreference(key,[...records]);
    }
    U.recordEvent?.('trial_finish');
    ui.trialOutcome=result;
    ui.queueRender();
    if(game.gameOver)return;
    document.querySelector('.tt-result[open]')?.close();
    const proceed=await openPanel(ui,game,pick,result);
    if(proceed && !ui.retired && !game.gameOver)return U.resumeGame(game);
  };
})();
