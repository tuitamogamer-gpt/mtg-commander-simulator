// The studio has no player object, hand or match. These are public printed
// commanders from the small deck index. Draw previews outside the seat cache.
'use strict';
(() => {
  const U=globalThis.MTG;
  const chevron=`<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m7 4 6 6-6 6"/></svg>`;
  const turn=`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M6 10c-7 2-5 7 6 7 10 0 12-5 6-7m-3 4 3 3-3 3M7 12V3h10v9M7 19v2h6"/></svg>`;
  let active;
  U.tableStudioState=()=>active?.()||null;

  U.openTableStudio=({style,deck,onQuickMatch})=>{
    if (document.querySelector('dialog[open]')) return;
    const mats=U.PLAYMATS.filter(m=>m.sleeve);
    const frames=U.CARD_BACKS.filter(b=>!b.reward);
    const decks=U.compassResults().sort((a,b)=>a.name.localeCompare(b.name,'en'));
    const prefs=U.playerPreferences();
    const initial=mats.find(m=>m.id===style) || mats.find(m=>m.id===prefs.playmat) || mats[0];
    const match=id=>frames.find(b=>b.id===id);
    let mat=initial, frame=match(style ? mat.sleeve : U.selectedCardBack().id) || match(mat.sleeve);
    let paired=mat.sleeve===frame.id;
    let strength=prefs.playmat===mat.id?prefs.playmatStrength:U.normalizePlaymatStrength(null,mat.id);
    let index=decks.findIndex(d=>d.name===deck);
    if (index<0) index=decks.findIndex(d=>d.name==='Draconic Destruction');
    let partner=0, flipped=false, revision=0, objectURL, timer, next, applied=false;
    const modal=document.createElement('dialog');
    modal.className='table-studio';
    modal.setAttribute('aria-labelledby','ts-heading');
    modal.innerHTML=`
      <header class="ts-header"><h2 id="ts-heading">Table studio</h2><span>Preview</span>
        <button class="ts-close" aria-label="Close table studio" type="button" autofocus>×</button></header>
      <div class="ts-inner">
        <div class="ts-show">
          <div class="ts-scene">
            <div class="ts-light"></div>
            <button class="ts-card" type="button" aria-label="Flip card">
              <span class="ts-rotation"><img class="ts-back" alt="" draggable="false"><img class="ts-front" alt="" draggable="false"></span>
            </button>
            <button class="ts-flip" type="button">${turn}<span>Show front</span></button>
          </div>
          <div class="ts-deck-row">
            <button class="ts-left" type="button" aria-label="Previous preview deck">${chevron}</button>
            <label><span>Preview deck</span><select aria-label="Preview deck"></select></label>
            <button class="ts-right" type="button" aria-label="Next preview deck">${chevron}</button>
          </div>
          <div class="ts-captain"></div>
        </div>
        <div class="ts-choices">
          <div class="ts-block"><div class="ts-heading"><b>Playmat</b><span class="ts-mat-name"></span></div>
            <div class="ts-mats" role="group" aria-label="Illustrated playmats"></div>
            <label class="ts-strength"><span>Artwork</span>
              <input aria-label="Artwork strength" type="range" min="0" max="100" step="5"><output></output>
            </label>
          </div>
          <div class="ts-block"><div class="ts-heading"><b>Sleeve</b><span class="ts-back-name"></span></div>
            <div class="ts-backs" role="group" aria-label="Sleeve design"></div>
            <label class="ts-pair"><input type="checkbox">Match sleeve to playmat</label>
          </div>
          <p class="ts-note"></p>
        </div>
      </div>
      <footer><p role="status" class="ts-status"></p>
        <button type="button" class="ts-apply">Apply style</button>
        <button type="button" class="ts-play" hidden>Try this deck ${chevron}</button></footer>`;
    const get=sel=>modal.querySelector(sel);
    const list=sel=>[...modal.querySelectorAll(sel)];
    const scene=get('.ts-scene'), chosen=get('.ts-deck-row select');
    const card=get('.ts-card'), back=get('.ts-back'), front=get('.ts-front');
    const link=get('.ts-pair input'), slider=get('.ts-strength input');
    const status=get('.ts-status');
    const release=()=>{if(objectURL) URL.revokeObjectURL(objectURL); objectURL=null;};
    const row=()=>decks[index];
    const artwork=()=>row().portraits||[row().art];
    const leaders=()=>row().leaders.split(' + ');
    const plainNote='Style applies to all your decks on this device. Each deck adds its own commander and colors.';
    const showNote=error=>{
      const note=get('.ts-note');
      note.classList.toggle('ts-warning',!!(error||prefs.contrast));
      note.textContent=error || (prefs.contrast?'High contrast hides the playmat in matches. Your chosen sleeve stays visible.':plainNote);
    };
    showNote();
    // Let a rapid series of taps settle. A slow image from a previous
    // selection can never overwrite the most recent sleeve or leak its URL.
    function compose() {
      clearTimeout(timer);
      const pending=++revision;
      release();
      back.src=frame.url;
      card.setAttribute('aria-busy','true');
      const spec={frame,colors:[...row().identity],arts:artwork()};
      timer=setTimeout(async()=>{
        try {
          const url=await U.drawDeckSleeve(spec);
          if (!modal.open || pending!==revision) { URL.revokeObjectURL(url); return; }
          objectURL=url; back.src=url;
          showNote();
        } catch {
          if (modal.open && pending===revision) showNote('Showing the plain sleeve. The custom portrait could not load.');
        } finally {
          if (pending===revision) card.removeAttribute('aria-busy');
        }
      },70);
    }
    function face() {
      const title=leaders()[partner];
      front.src=artwork()[partner].replace('/art/','/');
      card.setAttribute('aria-pressed',String(flipped));
      card.title=flipped?title:frame.label+' · '+row().leaders;
      get('.ts-flip span').textContent=flipped?'Show sleeve':'Show front';
      get('.ts-flip').setAttribute('aria-label',flipped?'Show sleeve':'Show front of '+title);
      list('.ts-partner').forEach((button,n)=>button.setAttribute('aria-pressed',String(partner===n && flipped)));
    }
    function preview(i,refresh=true) {
      index=(i+decks.length)%decks.length; partner=0;
      chosen.value=String(index);
      const names=leaders(), caption=get('.ts-captain');
      caption.replaceChildren();
      if (names.length===1) caption.textContent=names[0];
      else names.forEach((name,n)=>{
        const button=document.createElement('button');
        button.type='button'; button.className='ts-partner'; button.textContent=name;
        button.title='Show '+name;
        button.onclick=()=>{partner=n;flipped=true;face();};
        caption.append(button);
      });
      if (refresh) {face(); compose();}
    }
    function feedback(message='Preview only. Apply to all decks on this device.') {
      status.textContent=message;
      get('.ts-apply').hidden=applied;
      get('.ts-play').hidden=!applied;
      modal.classList.toggle('ts-saved',applied);
      scene.style.setProperty('--ts-opacity',String(strength/100));
      get('.ts-strength output').textContent=strength+'%';
      slider.value=String(strength);
    }
    function update() {
      applied=false;
      flipped=false;
      scene.dataset.playmat=mat.id;
      get('.ts-mat-name').textContent=mat.label;
      get('.ts-back-name').textContent=frame.label;
      list('.ts-mat').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.playmat===mat.id)));
      list('.ts-frame').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.frame===frame.id)));
      link.checked=paired;
      feedback(); face(); compose();
    }
    for (const item of mats) {
      const b=document.createElement('button');
      b.type='button'; b.className='ts-mat'; b.dataset.playmat=item.id; b.title=item.label;
      const label=document.createElement('span'); label.textContent=item.label; b.append(label);
      b.onclick=()=>{mat=item;if (paired) frame=match(mat.sleeve); update();};
      get('.ts-mats').append(b);
    }
    for (const item of frames) {
      const b=document.createElement('button'), image=document.createElement('img');
      b.type='button'; b.className='ts-frame'; b.dataset.frame=item.id; b.title=item.label;
      b.setAttribute('aria-label',item.label+' sleeve'); image.alt='';image.src=item.url;b.append(image);
      b.onclick=()=>{frame=item;paired=false;update();};
      get('.ts-backs').append(b);
    }
    decks.forEach((d,i)=>chosen.add(new Option(d.name,String(i))));
    chosen.onchange=()=>preview(Number(chosen.value));
    get('.ts-left').onclick=()=>preview(index-1);
    get('.ts-right').onclick=()=>preview(index+1);
    link.onchange=()=>{paired=link.checked;if (paired) frame=match(mat.sleeve);update();};
    slider.oninput=()=>{strength=Number(slider.value); applied=false;feedback();};
    get('.ts-flip').onclick=card.onclick=()=>{flipped=!flipped;face();};
    get('.ts-close').onclick=()=>modal.close();
    get('.ts-apply').onclick=()=>{
      const saved=U.applyTableDesign(mat.id,frame.id,strength);
      applied=true;
      feedback(saved?'Style saved on this device.':'Style applied for this session. Device storage is unavailable.');
      get('.ts-play').focus({preventScroll:true});
    };
    get('.ts-play').onclick=()=>{next=row().name;modal.close();};
    modal.onclick=e=>{
      if (e.target!==modal) return;
      const b=modal.getBoundingClientRect();
      if (e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom) modal.close();
    };
    modal.onclose=()=>{
      clearTimeout(timer); revision++; release();
      active=null; modal.remove();
      if (next) onQuickMatch(next);
    };
    active=()=>({deck:row().name,leaders:leaders(),mat:mat.id,frame:frame.id,paired,strength,applied,
      face:flipped?leaders()[partner]:'sleeve',ready:!!objectURL});
    document.body.append(modal);
    modal.showModal();
    preview(index,false); update();
  };
})();
