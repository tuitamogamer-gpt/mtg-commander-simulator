// Explore connections among the printed decks without loading the engine,
// player decks or accounts. The optional index contains repeated names only.
'use strict';
(() => {
  const U=globalThis.MTG;
  const valid=ok=>{if(!ok)throw new Error('Invalid deck atlas');};
  const nameOK=name=>typeof name==='string' && name.trim() && name.length<=220;
  const unique=items=>new Set(items).size===items.length;
  const pageSize=6;
  U.decodeDeckAtlas = data => {
    const rotation=U.DAILY_DECKS;
    valid(data?.version===1 && Array.isArray(data.decks) && data.decks.length===rotation.length &&
      Array.isArray(data.cards) && data.cards.length>0 && data.cards.length<=rotation.length*50);
    const cards=data.cards.map((entry,id)=>{
      valid(Array.isArray(entry) && entry.length===2);
      const [name,file]=entry;
      valid(nameOK(name) && (file===null || typeof file==='string' && /^[a-z0-9-]{1,160}$/.test(file)));
      return {id,name,src:file?'./assets/cards/'+file+'.webp':null,frequency:0};
    });
    valid(unique(cards.map(c=>c.name)));
    const decks=data.decks.map((entry,id)=>{
      valid(Array.isArray(entry) && entry.length===3);
      const [name,total,ids]=entry;
      valid(name===rotation[id][0] && Number.isInteger(total) && total>0 && total<=100 &&
        Array.isArray(ids) && ids.length<=total && unique(ids));
      for (const key of ids) {
        valid(Number.isInteger(key) && key>=0 && key<cards.length);
        cards[key].frequency++;
      }
      const profile=U.DECK_COMPASS[name];
      return {name,id,total,ids:new Set(ids),image:profile.portraits?.[0]||rotation[id][2],
        leaders:profile.leaders||rotation[id][1],identity:profile.identity,style:profile.style};
    });
    valid(unique(decks.map(d=>d.name)) && cards.every(c=>c.frequency>=2));
    const byName=new Map(decks.map(d=>[d.name,d]));
    const byCard=new Map(cards.map(c=>[c.name,c]));
    const rarity=(a,b)=>a.frequency-b.frequency || a.id-b.id;
    // Ties favor rarer cards. Equal weights use the permanent index
    // in the deck rotation, independent of the browser's locale.
    const neighbors = name => {
      const base=byName.get(name);
      valid(base);
      return decks.filter(deck=>deck!==base).map(deck=>{
        const common=[];
        for(const id of base.ids) if(deck.ids.has(id)) common.push(cards[id]);
        common.sort(rarity);
        const weight=common.reduce((sum,c)=>sum+Math.round(10000/c.frequency),0);
        return {deck,common,weight};
      }).sort((a,b)=>b.common.length-a.common.length || b.weight-a.weight || a.deck.id-b.deck.id);
    };
    const lineup = (name,other) => {
      const anchor=byName.get(name),chosen=byName.get(other);
      valid(anchor && chosen && anchor!==chosen);
      return [anchor,chosen,...neighbors(name).map(r=>r.deck).filter(d=>d!==chosen).slice(0,2)];
    };
    const matchCode = (name,other,deal) => {
      valid(Number.isInteger(deal) && deal>0 && deal<=99999999);
      return [1,1,deal,...lineup(name,other).map(d=>d.id)].join('.');
    };
    return {cards,decks,neighbors,lineup,matchCode,byName,byCard};
  };

  let loading;
  U.loadDeckAtlas = () => {
    if(!loading) loading=fetch('./assets/menu/atlas.json').then(response=>{
      if(!response.ok)throw new Error('Deck atlas unavailable');
      return response.json();
    }).then(U.decodeDeckAtlas).catch(error=>{loading=null;throw error;});
    return loading;
  };

  // Numeric indices in the index are internal. Shared links contain stable
  // printed names, never an imported deck, room key, account or game seed.
  U.atlasLink = (atlas,url,name,other,shared) => {
    valid(atlas.byName.has(name) && atlas.byName.has(other) && name!==other);
    const link=new URL(url);
    link.search=''; link.hash='';
    link.searchParams.set('atlas',name);
    link.searchParams.set('compare',other);
    if(shared){
      const card=atlas.byCard.get(shared);
      valid(card && [name,other].every(key=>atlas.byName.get(key).ids.has(card.id)));
      link.searchParams.set('shared',shared);
    }
    return link.href;
  };
  if(typeof document==='undefined') return;

  // Positions in viewBox units. Keep the last page balanced even for a
  // single shared card that appears only in the two decks being compared.
  const points=[[213,114],[787,114],[874,368],[787,622],[213,622],[126,368]];
  const constellations=[[],[[750,368]],[2,5],[1,3,5],[0,1,3,4],[0,1,2,3,4],[0,1,2,3,4,5]]
    .map(row=>row.map(p=>Array.isArray(p)?p:points[p]));
  const icon=paths=>`<svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const arrow=icon('<path d="m9 5 7 7-7 7"/>');
  const cross=icon('<path d="M6 6l12 12M6 18 18 6"/>');
  const swap=icon('<path d="M4 8h15l-4-4m5 12H5l4 4"/>');
  const expand=icon('<path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/>');
  const linkIcon=icon('<path d="m10 13 4-4m-5 1 4-4a4 4 0 0 1 6 6l-3 3m-1-1-4 4a4 4 0 1 1-6-6l3-3"/>');
  const cluster=icon('<circle cx="5" cy="6" r="2.4"/><circle cx="18" cy="5" r="2.4"/><circle cx="12" cy="13" r="2.4"/><circle cx="5" cy="19" r="2.4"/><path d="m7 8 3 3m4 0 3-4M7 17l3-2"/>');
  const node=(tag,cls,content)=>{
    const el=document.createElement(tag);
    el.className=cls;
    if(content!=null) el.textContent=content;
    return el;
  };
  function starChart() {
    // Fixed points are large enough to select on a phone. Shared-card
    // counts are always printed, so neither color nor distance is a key.
    const lines=points.map((_,i)=>`<line data-ray="${i}" y1="368"/>`).join('');
    const stars=Array.from({length:86},(_,i)=>{
      const x=(i*293+17*i*i+104)%991,y=(i*167+71*i*i+83)%787;
      return `<circle cx="${x}" cy="${y}" r="${i%5===0 ? 2.1:1.2}" opacity="${.3+(i%7)*.08}"/>`;
    }).join('');
    return `<svg class="da-chart" aria-hidden="true" viewBox="0 0 1000 800" preserveAspectRatio="none">
      <g fill="#fff1cd">${stars}</g>
      <g fill="none" stroke="#8ab8cd" stroke-width="1.4" opacity=".45">
        <ellipse cx="500" cy="368" rx="374" ry="287"/>
        <ellipse cx="500" cy="368" rx="241" ry="188" stroke-dasharray="5 11"/>
        <path d="M500 44v649M58 368h883" stroke-dasharray="2 10"/>
      </g>
      <g>${lines}</g></svg>`;
  }
  function picture(container,src,alt='') {
    const image=node('img','');
    image.alt=alt; image.draggable=false;
    image.onerror=()=>{image.hidden=true;};
    if(src)image.src=src;
    else image.hidden=true;
    container.replaceChildren(image);
  }

  function inspect(card,button) {
    const sheet=node('dialog','da-lightbox');
    sheet.setAttribute('aria-label',card.name);
    sheet.innerHTML=`<button type="button" aria-label="Close card preview">${cross}</button><figure></figure>`;
    picture(sheet.querySelector('figure'),card.src,card.name);
    sheet.querySelector('button').onclick=()=>sheet.close();
    sheet.onclick=e=>{if(e.target===sheet)sheet.close();};
    sheet.onclose=()=>{sheet.remove();if(button.isConnected)button.focus({preventScroll:true});};
    document.body.append(sheet);sheet.showModal();
  }

  U.deckAtlasState = () => document.querySelector('.deck-atlas[open]')?.currentView?.() || null;

  U.openDeckAtlas = (atlas,{name,other,shared,origin,play}={}) => {
    if(document.querySelector('dialog[open]:not(.deck-compass)')) return;
    const dialog=node('dialog','deck-atlas');
    dialog.setAttribute('aria-labelledby','da-title');
    dialog.innerHTML=`<header>
      ${cluster}<h2 id="da-title">Deck atlas</h2>
      <button type="button" class="da-copy" aria-label="Copy comparison link">${linkIcon}<span>Copy link</span></button>
      <button type="button" class="da-close" aria-label="Close Deck atlas" autofocus>${cross}</button>
    </header>
    <div class="da-body">
      <section class="da-left" aria-label="Related decks">
        <label class="da-select"><span>Center deck</span><select class="da-base"></select></label>
        <div class="da-sky">
          ${starChart()}
          <div class="da-core"><div class="da-emblem"><span></span></div><strong></strong><small></small></div>
          <div class="da-stars" role="group" aria-label="Choose a deck to compare"></div>
        </div>
        <nav class="da-paging" aria-label="Map pages">
          <button type="button" class="da-prev" aria-label="Previous six decks">${arrow}</button>
          <div><b></b><span></span></div>
          <button type="button" class="da-next" aria-label="Next six decks">${arrow}</button>
        </nav>
      </section>
      <section class="da-right" aria-label="Shared cards">
        <label class="da-select"><span>Compare with</span><select class="da-other"></select></label>
        <div class="da-key">
          <h3 aria-live="polite"></h3>
          <button type="button" class="da-swap">${swap} Swap decks</button>
        </div>
        <button type="button" class="da-pin" hidden><span></span>${cross}</button>
        <div class="da-shared">
          <div class="da-detail">
            <div class="da-art"><button type="button" class="da-image"><span></span>${expand}</button></div>
            <strong></strong>
            <small></small>
            <button type="button" class="da-follow">${cluster}<span>Filter map</span></button>
          </div>
          <div class="da-library">
            <h4>Rarest first <span>Decks</span></h4>
            <div class="da-list" role="group" aria-label="Shared nonland card names"></div>
          </div>
        </div>
        <p class="da-nothing" hidden>These two libraries have no nonland cards in common. Try another portrait on the map.</p>
        <p class="da-method">Counts show distinct nonland cards in both libraries, excluding commanders. Ties favor cards found in fewer decks.</p>
      </section>
    </div>
    <footer>
      <div class="da-plan"><b>Proposed table</b><span></span></div>
      <button type="button" class="da-play">Review pod ${arrow}</button>
    </footer>
    <div class="da-message" role="status"></div>`;
    const get=s=>dialog.querySelector(s);
    const left=get('.da-base'), right=get('.da-other'), chart=get('.da-stars');
    const sorted=atlas.decks.slice().sort((a,b)=>a.name.localeCompare(b.name,'en'));
    const options=(select,decks,value)=>{
      select.replaceChildren(...decks.map(deck=>{
        const option=node('option','',deck.name);option.value=deck.name;return option;
      }));
      select.value=value;
    };
    let base=atlas.byName.get(name)||atlas.decks[0],all=atlas.neighbors(base.name);
    let pin=atlas.byCard.get(shared);
    if(!base.ids.has(pin?.id))pin=null;
    let rows, focus, start, selected;
    options(left,sorted,base.name);
    const stars=points.map((_,index)=>{
      const item=node('button','da-star');
      item.type='button';
      item.innerHTML='<span class="da-orb"><i></i><b></b></span><span class="da-name"></span>';
      item.onclick=()=>select(start+index);
      item.onkeydown=e=>{
        const delta=['ArrowLeft','ArrowUp'].includes(e.key)?-1:['ArrowRight','ArrowDown'].includes(e.key)?1:0;
        if(!delta)return;
        e.preventDefault();
        const next=Math.max(0,Math.min(rows.length-1,start+index+delta));
        select(next);
        stars[next-start].focus({preventScroll:true});
      };
      chart.append(item);
      return item;
    });
    const message=get('.da-message');
    function resetCopy(){
      message.replaceChildren();
      get('.da-copy').removeAttribute('data-copied');
      get('.da-copy span').textContent='Copy link';
    }

    function chooseCard(card) {
      selected=card;
      const list=get('.da-list');
      for(const entry of list.children)entry.setAttribute('aria-pressed',String(entry.value===card.name));
      picture(get('.da-image span'),card.src,card.name);
      get('.da-image').disabled=!card.src;
      get('.da-image').setAttribute('aria-label','Enlarge '+card.name);
      get('.da-detail strong').textContent=card.name;
      get('.da-detail small').textContent=`In ${card.frequency} of ${atlas.decks.length} decks`;
      const follow=get('.da-follow');
      follow.querySelector('span').textContent=pin===card ? 'Clear filter' : 'Filter map';
      follow.setAttribute('aria-label',(pin===card?'Clear filter on ':'Show decks sharing ')+card.name);
      follow.title=pin===card?'Show all decks':'Show only decks that also use this card';
    }

    function renderDetails(row) {
      const {deck,common}=row;
      right.value=deck.name;
      get('.da-key h3').textContent=common.length+(common.length===1?' shared card':' shared cards');
      get('.da-swap').title=`Put ${deck.name} in the center`;
      get('.da-shared').hidden=!common.length;
      get('.da-nothing').hidden=!!common.length;
      const list=get('.da-list');
      list.replaceChildren(...common.map((card,i)=>{
        const item=node('button','da-row');
        item.type='button';item.value=card.name;
        item.title=card.name;
        item.append(node('span','',card.name),node('small','',String(card.frequency)));
        item.setAttribute('aria-label',`${card.name}, in ${card.frequency} decks`);
        item.onclick=()=>chooseCard(card);
        item.onkeydown=e=>{
          const delta=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0;
          if(!delta)return;
          e.preventDefault();
          const pos=Math.max(0,Math.min(common.length-1,i+delta));
          chooseCard(common[pos]);list.children[pos].focus();
        };
        return item;
      }));
      list.scrollTop=0;
      selected=null;
      if(common.length) {
        chooseCard(pin || common[0]);
        if(pin)list.scrollTop=list.children[common.indexOf(pin)].offsetTop;
      }
      const extra=all.filter(r=>r!==row).slice(0,2).map(r=>r.deck.name);
      const plan=get('.da-plan');
      plan.querySelector('span').textContent=`${base.name} vs. ${deck.name}, ${extra.join(' & ')}`;
      plan.title=plan.querySelector('span').textContent;
    }

    function select(index) {
      resetCopy();
      focus=index;
      start=Math.floor(focus/pageSize)*pageSize;
      const count=Math.min(pageSize,rows.length-start);
      get('.da-sky').dataset.count=String(count);
      stars.forEach((star,i)=>{
        const row=rows[start+i],chosen=start+i===focus;
        star.hidden=!row;
        const line=get(`[data-ray="${i}"]`);
        line.setAttribute('visibility',row?'visible':'hidden');
        line.classList.toggle('selected',chosen);
        if(!row)return;
        const [x,y]=constellations[count][i];
        star.style.left=x/10+'%';star.style.top=y/8+'%';
        line.setAttribute('x1',count===1?'250':'500');
        line.setAttribute('x2',x);line.setAttribute('y2',y);
        const {deck,common}=row;
        if(star.dataset.deck!==deck.name) {
          star.dataset.deck=deck.name;
          picture(star.querySelector('i'),deck.image);
          star.querySelector('.da-name').textContent=deck.name;
          star.dataset.long=String(deck.name.length>21);
        }
        star.querySelector('b').textContent=common.length;
        star.setAttribute('aria-pressed',String(chosen));
        star.title=`${deck.name} · ${deck.leaders}`;
        star.setAttribute('aria-label',`${deck.name}, ${common.length} shared ${common.length===1?'card':'cards'}`);
      });
      get('.da-prev').hidden=get('.da-next').hidden=rows.length<=pageSize;
      get('.da-prev').disabled=!start;
      get('.da-next').disabled=start+pageSize>=rows.length;
      get('.da-paging b').textContent=rows.length<=pageSize ?
        (rows.length===1?'1 matching deck':`${rows.length} matching decks`) :
        `${start+1}–${Math.min(rows.length,start+pageSize)} of ${rows.length} decks`;
      get('.da-paging span').textContent=pin?'Filtered by card':'By shared cards';
      renderDetails(rows[focus]);
    }

    function refresh(preferred) {
      left.value=base.name;
      const allowed=new Set();
      rows=all.filter(row=>!pin || row.deck.ids.has(pin.id));
      for (const row of rows)allowed.add(row.deck.name);
      options(right,sorted.filter(deck=>allowed.has(deck.name)),preferred);
      get('.da-pin').hidden=!pin;
      get('.da-pin span').textContent=pin?'Filtered by '+pin.name:'';
      get('.da-pin').setAttribute('aria-label','Clear card filter');
      get('.da-core strong').textContent=base.name;
      get('.da-core small').textContent=base.style;
      get('.da-core').title=base.leaders;
      get('.da-core').dataset.long=String(base.name.length>24);
      picture(get('.da-emblem span'),base.image);
      select(Math.max(0,rows.findIndex(row=>row.deck.name===preferred)));
    }

    function recenter(deck,comparison) {
      base=deck;
      all=atlas.neighbors(deck.name);
      if(!base.ids.has(pin?.id))pin=null;
      refresh(comparison);
    }
    left.onchange=()=>recenter(atlas.byName.get(left.value));
    right.onchange=()=>select(rows.findIndex(row=>row.deck.name===right.value));
    get('.da-swap').onclick=()=>recenter(rows[focus].deck,base.name);
    get('.da-image').onclick=()=>{if(selected?.src)inspect(selected,get('.da-image'));};
    function filterByCard(card) {
      pin=card;
      refresh(rows[focus].deck.name);
      if(matchMedia('(max-width:850px)').matches) {
        // In the stacked view a card can be a full screen below the map.
        // Reveal the result and leave arrow-key navigation on this deck.
        get('.da-body').scrollTop=0;
        stars[focus-start].focus();
      } else get('.da-follow').focus({preventScroll:true});
    }
    get('.da-pin').onclick=()=>filterByCard(null);
    get('.da-follow').onclick=()=>{if(selected)filterByCard(pin===selected?null:selected);};
    get('.da-prev').onclick=()=>select(Math.max(0,start-pageSize));
    get('.da-next').onclick=()=>select(Math.min(rows.length-1,start+pageSize));
    get('.da-play').onclick=()=>{
      const code=atlas.matchCode(base.name,rows[focus].deck.name,1+Math.floor(Math.random()*99999998));
      dialog.close();
      play(code);
    };
    get('.da-copy').onclick=async()=>{
      const url=U.atlasLink(atlas,location.href,base.name,rows[focus].deck.name,pin?.name);
      const button=get('.da-copy');
      try{
        await navigator.clipboard.writeText(url);
        if(dialog.open && url===U.atlasLink(atlas,location.href,base.name,rows[focus].deck.name,pin?.name)){
          button.dataset.copied='true';
          button.querySelector('span').textContent='Copied';
          message.textContent='Comparison link copied';
        }
      }catch{
        if(!dialog.open || url!==U.atlasLink(atlas,location.href,base.name,rows[focus].deck.name,pin?.name))return;
        const field=node('input','da-url');
        field.readOnly=true;field.value=url;field.setAttribute('aria-label','Comparison link');
        message.replaceChildren(field);field.focus();field.select();
      }
    };
    dialog.currentView=()=>({deck:base.name,comparison:rows[focus].deck.name,
      common:rows[focus].common.length,selected:selected?.name||null,filter:pin?.name||null,
      matches:rows.length,page:Math.floor(start/pageSize)+1});
    get('.da-close').onclick=()=>dialog.close();
    dialog.onclose=()=>{
      dialog.remove();
      if(origin?.isConnected && !document.querySelector('.quickmatch[open]'))origin.focus({preventScroll:true});
    };
    dialog.onclick=e=>{
      if(e.target!==dialog)return;
      const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
    };
    document.body.append(dialog);
    dialog.showModal();
    refresh(other);
    get('.da-close').focus({preventScroll:true});
    return dialog;
  };
})();
