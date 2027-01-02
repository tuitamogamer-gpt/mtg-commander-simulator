// A deck browser shared by the lightweight start page and the full gallery.
// Public precons only. Never read an imported list or start the rules engine.
'use strict';
(() => {
  const U = globalThis.MTG;
  const colors = {W:'White', U:'Blue', B:'Black', R:'Red', G:'Green', C:'Colorless'};
  const fields = {
    creatures: 'Creatures', spells: 'Instants & sorceries', artifacts: 'Artifacts',
    enchantments: 'Enchantments', cheap: 'Spells at 0–2 mana', heavy: 'Spells at 6+ mana',
  };
  const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const catalog = U.DAILY_DECKS.map(([name, face, art]) => {
    const profile = U.DECK_COMPASS[name];
    const leaders = profile.leaders || face;
    return {...profile, name, art, leaders, search:normalize([name, face, leaders, profile.style].join(' '))};
  });
  const featured = ['Draconic Destruction', 'Quick Draw', 'Elven Council', 'Squirreled Away', 'Planar Portal'];
  const rank = name => featured.includes(name) ? featured.indexOf(name) : featured.length;
  const defaults = () => ({mana:'', exact:false, level:'', sort:'', search:'', starred:false});
  const toggle = (mana, color) => {
    if (color === 'C') return mana === 'C' ? '' : 'C';
    return [...'WUBRG'].filter(c => (c === color) !== mana.includes(c)).join('');
  };

  // Include every chosen color unless "Only these colors" is checked.
  // Order by real card counts. No synthetic power score or AI rating.
  function results({mana = '', exact, level, sort, search = '', starred} = {}, favorites = new Set()) {
    const words = normalize(search).split(' ').filter(Boolean);
    const matches = catalog.filter(row =>
      (!mana || ([...mana].every(c => row.identity.includes(c)) && (!exact || row.identity.length === mana.length))) &&
      (!level || row.level === level) && (!starred || favorites.has(row.name)) &&
      words.every(word => row.search.includes(word)));
    return matches.sort((a,b) =>
      (Object.hasOwn(fields, sort) && b[sort] - a[sort]) ||
      (mana && a.identity.length - b.identity.length) ||
      (!sort && rank(a.name) - rank(b.name)) || a.name.localeCompare(b.name, 'en'));
  }
  U.compassResults = results;
  U.toggleCompassColor = toggle;

  const ui = name => U.landingIcon(name);
  const chevron = '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  const mark = '<svg viewBox="0 0 32 32" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.45" aria-hidden="true"><circle cx="16" cy="16" r="12"/><path d="M16 1v6m0 18v6M1 16h6m18 0h6M9 23l4-10 10-4-4 10Z"/><path d="M13 13l6 6 4-10Z" fill="currentColor"/></svg>';
  U.compassIcon = mark;
  const gem = c => `<button type="button" data-compass-color="${c}" aria-label="${colors[c]}" title="${colors[c]}" aria-pressed="false"><img src="./assets/mana/${c}.svg" alt="" width="28" height="28"></button>`;
  const identity = row => [...row.identity].map(c => `<img width="17" height="17" alt="${colors[c]}" src="./assets/mana/${c}.svg">`).join('');
  const orbit = hero => `
    <div class="dc-orbit" role="group" aria-label="Filter decks by color">
      <div class="dc-frame"><img class="dc-dial" src="./assets/menu/compass.svg" width="360" height="360" alt=""></div>
      <div class="dc-lens"><img alt="" width="250" height="250"></div>
      ${[...'WUBRG'].map(gem).join('')}
      ${hero ? '<button type="button" class="dc-open-lens" aria-label="Open Deck compass" aria-haspopup="dialog"></button>' : ''}
    </div>`;
  const stepper = `<button type="button" class="dc-prev" aria-label="Previous deck">${chevron}</button>
    <div class="dc-current" aria-live="polite" aria-atomic="true"><b></b><span></span></div>
    <button type="button" class="dc-next" aria-label="Next deck">${chevron}</button>`;
  function setImage(img, row) {
    if (!row || img.getAttribute('src') === row.art) return;
    img.src = row.art;
    if (img.animate && U.scrollMotionAllowed()) {
      img.animate([{opacity:.45, scale:'1.09'}, {opacity:1, scale:'1'}], {duration:300, easing:'ease-out'});
    }
  }
  function update(scope, state) {
    const {filter, row, index, matches} = state;
    const find = selector => scope.querySelector(selector);
    scope.querySelectorAll('[data-compass-color]').forEach(btn => {
      const c = btn.dataset.compassColor;
      btn.setAttribute('aria-pressed', String(filter.mana.includes(c)));
    });
    scope.dataset.empty = String(!row);
    const count = matches.length;
    const label = count ? (index + 1) + ' / ' + count : '0 decks';
    const selected = [...filter.mana].map(c => colors[c]).join(', ');
    scope.dataset.long = String(row?.name.length > 20);
    find('.dc-current b').textContent = row?.name || 'No matching deck';
    find('.dc-current span').textContent = row
      ? (selected ? selected + ' · ' : '') + label
      : 'Adjust your filters';
    find('.dc-prev').disabled = find('.dc-next').disabled = count < 2;
    find('.dc-identity').innerHTML = row ? identity(row) : '';
    setImage(find('.dc-lens img'), row);
    find('.dc-dial').style.setProperty('--dial-turn', (count ? 360 * index / count : 0) + 'deg');
  }

  function showCurve(panel,row) {
    const peak=Math.max(1,...row.curve);
    panel.querySelector('.dc-curve-name').textContent=row.name;
    panel.querySelector('.dc-mv').textContent='Avg. '+row.average.toFixed(2);
    const bars=panel.querySelector('.dc-bars');
    bars.setAttribute('aria-label','Number of nonland cards by mana value, including commanders');
    bars.innerHTML=row.curve.map((count,i)=>{
      const cost=i===7 ? '7+' : i;
      const label=count+' nonland '+(count===1?'card':'cards')+' at '+(i===7?'7 or more':i)+' mana';
      return `<li title="${label}" aria-label="${label}"><b>${count}</b><i style="height:${(count/peak*100).toFixed(2)}%"></i><small>${cost}</small></li>`;
    }).join('');
    const {odds,lands,library}=row.opening;
    panel.querySelector('.dc-library').textContent=lands+' lands in '+library+' cards';
    panel.querySelector('.dc-chances').innerHTML=odds.map((chance,i)=>
      `<div><dt>${['0–1 land','2–4 lands','5–7 lands'][i]}</dt><dd>${chance.toFixed(1)}%</dd></div>`
    ).join('');
  }

  const states = new WeakMap();
  function selection(scope, initial, change) {
    const state = {filter:{...defaults(), ...initial.filter}, matches:[], row:null, index:-1};
    function apply(name) {
      const list = state.filter.starred && U.readPreference('mtgDeckFavorites', []);
      state.matches = results(state.filter, new Set(Array.isArray(list) ? list : []));
      select(Math.max(0, state.matches.findIndex(row => row.name === name)));
    }
    function select(index) {
      state.index = state.matches.length ? (index + state.matches.length) % state.matches.length : -1;
      state.row = state.matches[state.index];
      update(scope, state);
      change(state);
    }
    function alter(patch, keep = false) {
      Object.assign(state.filter, patch);
      apply(keep && state.row?.name);
    }
    const step = delta => { if (state.matches.length > 1) select(state.index + delta); };
    scope.querySelectorAll('[data-compass-color]').forEach(btn => {
      btn.onclick = () => alter({mana:toggle(state.filter.mana, btn.dataset.compassColor)});
    });
    scope.querySelector('.dc-prev').onclick = () => step(-1);
    scope.querySelector('.dc-next').onclick = () => step(1);
    scope.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
      if (!event.target.closest('.dc-orbit,.dc-caption,.dc-results')) return;
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const inResults = event.target.closest('.dc-results');
      step(event.key === 'ArrowRight' ? 1 : -1);
      inResults?.querySelector('[aria-pressed="true"]')?.focus();
    });
    const dial = scope.querySelector('.dc-orbit');
    let start, swiped = false;
    dial.onpointerdown = e => {
      swiped = false;
      start = e.isPrimary && e.button === 0 ? {id:e.pointerId, x:e.clientX, y:e.clientY} : null;
    };
    dial.onpointercancel = () => { start = null; };
    dial.onpointerup = e => {
      if (!start || start.id !== e.pointerId) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      start = null;
      if (Math.abs(dx) > 38 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
        swiped = true;
        step(dx > 0 ? -1 : 1);
      }
    };
    dial.addEventListener('click', e => {
      if (swiped && e.detail) { swiped = false; e.stopPropagation(); e.preventDefault(); }
    }, true);
    const picker = {state, apply, alter, select};
    states.set(scope, picker);
    apply(initial.name);
    return picker;
  }

  U.deckCompassState = root => {
    const dialog = document.querySelector('dialog.deck-compass[open]');
    const scope = dialog || root?.querySelector('.harbor-compass');
    const s = states.get(scope)?.state;
    return s ? {open:!!dialog, deck:s.row?.name || null, colors:s.row?.identity || null,
      matches:s.matches.length, position:s.index + 1, ...s.filter} : null;
  };

  async function showAtlas(origin,name,options={}) {
    if(!origin || origin.hasAttribute('aria-busy'))return;
    const parent=origin.closest('dialog');
    origin.setAttribute('aria-busy','true');
    try {
      await U.loadAtlasView?.();
      const atlas=await U.loadDeckAtlas();
      if (!origin.isConnected || (parent && !parent.open) || !origin.getClientRects().length) return;
      U.openDeckAtlas(atlas,{...options,origin,name,play:code=>{
        parent?.close();
        U.previewAtlasPod(code);
      }});
    } catch {
      if (parent) {
        origin.querySelector('span').textContent='Retry map';
        origin.title='Could not load the deck atlas. Try again.';
      } else if(origin.isConnected && !document.querySelector('dialog[open]'))origin.click();
    } finally { origin.removeAttribute('aria-busy'); }
  }

  U.openDeckCompass = ({name, filter, onGuide, onChoose, onPreview, playLabel = 'Quick match'}) => {
    if (document.querySelector('dialog[open]')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'deck-compass';
    dialog.setAttribute('aria-labelledby','dc-title');
    dialog.innerHTML = `
      <header>${mark}<h2 id="dc-title">Deck compass</h2>
        <button type="button" class="dc-atlas" aria-label="Deck atlas" title="Find decks with cards in common" aria-haspopup="dialog">
          <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.7" aria-hidden="true">
            <circle cx="5" cy="6" r="2.4"/><circle cx="18" cy="5" r="2.4"/><circle cx="12" cy="13" r="2.4"/><circle cx="5" cy="19" r="2.4"/><path d="m7 8 3 3m4 0 3-4M7 17l3-2"/>
          </svg><span>Deck atlas</span>
        </button>
        <button type="button" class="dc-find" aria-label="Search decks" title="Search decks (/)">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
          </svg>
        </button>
        <button type="button" class="dc-close" aria-label="Close Deck compass" autofocus>×</button>
      </header>
      <div class="dc-body">
        <section class="dc-inspect" aria-label="Selected deck">
          <p>Choose one or more colors</p>
          ${orbit(false)}
          <div class="dc-caption">${stepper}</div>
          <div class="dc-summary">
            <div class="dc-identity"></div><div class="dc-leader"></div>
            <div class="dc-type"></div><div class="dc-facts"></div>
          </div>
        </section>
        <section class="dc-browser" aria-label="Find a deck">
          <div class="dc-options">
            <label><input type="checkbox" class="dc-exact"> Only these colors</label>
            <label><input type="checkbox" class="dc-starred"> Favorites</label>
            <button type="button" class="dc-reset">Reset</button>
          </div>
          <div class="dc-filters">
            <div class="dc-search">${gem('C')}<input type="search" aria-label="Find deck, commander or theme" aria-keyshortcuts="/" placeholder="Deck, commander or theme…" maxlength="90"></div>
            <select class="dc-level" aria-label="Pilot experience">
              <option value="">Any experience</option><option>Approachable</option><option>Intermediate</option><option>Advanced</option>
            </select>
            <select class="dc-sort" aria-label="Order decks by">
              <option value="">Recommended</option><option value="name">Name A–Z</option>
              ${Object.entries(fields).map(([k,v]) => `<option value="${k}">Most · ${v}</option>`).join('')}
            </select>
          </div>
          <div class="dc-pages">
            <span role="status"></span>
            <button type="button" class="dc-curve-toggle" aria-pressed="false" aria-controls="dc-analysis">
              <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.5">
                <path d="M3 16V9m5 7V3m5 13V6m5 10v-5"/>
              </svg>Mana curve
            </button>
            <button type="button" class="dc-before" aria-label="Previous matches">${chevron}</button>
            <button type="button" class="dc-after" aria-label="Next matches">${chevron}</button>
          </div>
          <div class="dc-results" role="group" aria-label="Matching decks"></div>
          <section class="dc-analysis" id="dc-analysis" aria-label="Mana curve and opening hand" hidden>
            <div class="dc-curve-head"><b class="dc-curve-name"></b><span class="dc-mv" title="Average mana value of nonland cards"></span></div>
            <ol class="dc-bars"></ol>
            <div class="dc-curve-head"><b>Opening seven</b><span class="dc-library"></span></div>
            <dl class="dc-chances"></dl>
            <small>Before mulligans, with commanders set aside.</small>
          </section>
          <p class="dc-no-results">No matches. Try fewer colors or reset the filters.</p>
          <p class="dc-note">Counts include commanders. A card can have more than one type.</p>
        </section>
      </div>
      <footer>
        <button type="button" class="dc-chosen" aria-label="Return to selected deck" hidden>
          <img alt="" width="36" height="32"><b></b>${chevron}
        </button>
        <button type="button" class="dc-watch" aria-haspopup="dialog">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
            <circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z" fill="currentColor" stroke-linejoin="round"/>
          </svg><span>Watch match</span>
        </button>
        <button type="button" class="dc-guide">${ui('cards')} Deck guide</button>
        <button type="button" class="dc-play"><span></span> ${U.landingArrow}</button></footer>`;
    const get = selector => dialog.querySelector(selector);
    const body = get('.dc-body');
    const chosen = get('.dc-chosen');
    const title = get('.dc-current b');
    title.id = 'dc-selection';
    const watch = get('.dc-watch');
    for (const button of [watch, get('.dc-guide'), get('.dc-play'), chosen]) button.setAttribute('aria-describedby', title.id);
    body.onscroll = () => { chosen.hidden = body.scrollTop < 110; };
    chosen.onclick = () => {
      dialog.removeAttribute('data-finding');
      body.scrollTo({top:0, behavior:U.scrollMotionAllowed() ? 'smooth' : 'instant'});
      get('.dc-orbit button').focus({preventScroll:true});
    };
    const pageSize = 5;
    const list = get('.dc-results');
    const entries = Array.from({length:pageSize}, (_, i) => {
      const entry = document.createElement('button');
      entry.type = 'button';
      entry.innerHTML = '<img alt="" width="58" height="44"><span><b></b><small></small></span><i></i>';
      entry.onclick = () => picker.select(start + i);
      list.append(entry);
      return entry;
    });
    const analysis = get('.dc-analysis');
    const curve = get('.dc-curve-toggle');
    let start = 0, charts = false;
    const picker = selection(dialog, {name, filter}, s => {
      const {row, filter, index, matches} = s;
      const total = matches.length;
      const sort = Object.hasOwn(fields, filter.sort) && filter.sort;
      start = Math.max(0, Math.floor(index / pageSize) * pageSize);
      get('.dc-level').value = filter.level;
      get('.dc-sort').value = filter.sort;
      get('.dc-search input').value = filter.search;
      get('.dc-starred').checked = filter.starred;
      get('.dc-exact').checked = filter.exact;
      const single=total===1, comparing=charts && total>1;
      list.hidden=comparing;
      analysis.hidden=!row || (!comparing && !single);
      curve.hidden=total<2;
      curve.setAttribute('aria-pressed',String(comparing));
      curve.title=comparing ? 'Return to matching decks' : 'Browse mana curves and opening hands';
      if (!analysis.hidden) showCurve(analysis,row);
      get('.dc-pages span').textContent = !total ? '0 decks' : single ? '1 deck'
        : comparing ? `${index+1} of ${total} decks` : `${start+1}–${Math.min(start+pageSize,total)} of ${total} decks`;
      const before=get('.dc-before'), after=get('.dc-after');
      before.disabled = comparing ? index<=0 : start===0;
      after.disabled = comparing ? index+1>=total : start+pageSize>=total;
      before.setAttribute('aria-label',comparing?'Previous deck':'Previous matches');
      after.setAttribute('aria-label',comparing?'Next deck':'Next matches');
      get('.dc-play').disabled = get('.dc-guide').disabled = watch.disabled = !row;
      if (!watch.hasAttribute('aria-busy')) watch.querySelector('span').textContent = 'Watch match';
      watch.title = row ? 'Watch a recorded game with '+row.name : 'Watch a recorded game';
      get('.dc-play span').textContent = playLabel;
      entries.forEach((item,i) => {
        const result = matches[start+i];
        item.hidden = !result;
        if (!result) return;
        item.setAttribute('aria-pressed', String(row === result));
        const img = item.querySelector('img');
        if (img.getAttribute('src') !== result.art) img.src = result.art;
        item.querySelector('b').textContent = result.name;
        item.querySelector('small').textContent = sort ? result[sort] + ' ' + fields[sort].toLowerCase() : result.style;
        item.querySelector('i').innerHTML = identity(result);
      });
      chosen.querySelector('b').textContent = title.textContent;
      chosen.querySelector('img').hidden = !row;
      get('.dc-atlas').disabled=!row;
      if (!row) return;
      setImage(chosen.querySelector('img'), row);
      get('.dc-leader').textContent = row.leaders;
      get('.dc-type').textContent = row.level + ' · ' + row.style;
      const keys = [...new Set([sort, 'creatures','spells','lands'].filter(Boolean))];
      const factLabel = key => key === 'lands' ? 'Lands' : fields[key];
      get('.dc-facts').innerHTML = keys.map(key => `<span><b>${row[key]}</b>${factLabel(key)}</span>`).join('');
    });
    get('.dc-close').onclick = () => dialog.close();
    get('.dc-level').onchange = e => picker.alter({level:e.target.value});
    get('.dc-sort').onchange = e => picker.alter({sort:e.target.value});
    const search = get('.dc-search input');
    const find = () => {
      dialog.toggleAttribute('data-finding',true);
      search.focus({preventScroll:true});
      search.select();
      const top = body.scrollTop + get('.dc-browser').getBoundingClientRect().top - body.getBoundingClientRect().top;
      body.scrollTo({top:Math.max(0,top),behavior:'instant'});
    };
    get('.dc-find').onclick = find;
    dialog.addEventListener('keydown',e=>{
      if (e.key !== '/' || e.altKey || e.metaKey || e.ctrlKey || e.target.matches('input,select')) return;
      e.preventDefault();
      find();
    });
    search.oninput = e => { charts=false; picker.alter({search:e.target.value}); };
    get('.dc-exact').onchange = e => picker.alter({exact:e.target.checked});
    get('.dc-starred').onchange = e => picker.alter({starred:e.target.checked});
    get('.dc-reset').onclick = () => { charts=false; picker.alter(defaults()); };
    curve.onclick = () => {
      charts=!charts;
      picker.select(picker.state.index);
      if (charts && analysis.getBoundingClientRect().bottom > body.getBoundingClientRect().bottom) {
        const top=body.scrollTop+get('.dc-pages').getBoundingClientRect().top-body.getBoundingClientRect().top;
        body.scrollTo({top,behavior:U.scrollMotionAllowed()?'smooth':'instant'});
      }
    };
    function pageBy(delta) {
      if (charts) {
        picker.select(picker.state.index + delta);
        return;
      }
      picker.select(start + pageSize * delta);
      entries[0].focus({preventScroll:true});
    }
    get('.dc-before').onclick = () => pageBy(-1);
    get('.dc-after').onclick = () => pageBy(1);
    const finish = callback => {
      const row = picker.state.row;
      if (!row) return;
      dialog.close();
      callback(row.name);
    };
    get('.dc-atlas').onclick = e=>showAtlas(e.currentTarget,picker.state.row?.name);
    watch.onclick = async () => {
      const row=picker.state.row;
      if (!row || watch.hasAttribute('aria-busy')) return;
      const caption=watch.querySelector('span');
      watch.setAttribute('aria-busy','true');
      caption.textContent='Loading…';
      try {
        await U.loadReplayView?.();
        const replay=await U.loadDeckReplay(row.name);
        if (!dialog.open || picker.state.row!==row) return;
        U.openTableReplay(replay, seat=>{
          dialog.close();
          U.previewReplayPod(U.exhibitionCode(replay,seat));
        });
      } catch {
        caption.textContent=picker.state.row===row ? 'Retry replay' : 'Watch match';
      } finally {
        if (caption.textContent==='Loading…') caption.textContent='Watch match';
        watch.removeAttribute('aria-busy');
      }
    };
    get('.dc-play').onclick = () => finish(onChoose);
    get('.dc-guide').onclick = () => finish(onGuide);
    dialog.onclose = () => {
      dialog.remove();
      if (picker.state.row) onPreview?.(picker.state.row, picker.state.filter);
    };
    dialog.onclick = e => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
    };
    document.body.append(dialog);
    dialog.showModal();
    get('.dc-close').focus({preventScroll:true});
  };

  U.bindLandingCompass = (page, onGuide, onQuickMatch) => {
    let scope = page.querySelector('.harbor-compass');
    if (!scope) {
      scope = document.createElement('section');
      scope.className = 'harbor-compass';
      scope.setAttribute('aria-label', 'Deck compass');
      scope.innerHTML = `
        <button type="button" class="dc-expand" aria-haspopup="dialog">
          ${mark}<span class="dc-mini"><img width="35" height="35" alt=""></span>
          <span>Deck compass<small>Find a deck by color or playstyle</small></span>${U.landingArrow}
        </button>
        ${orbit(true)}
        <div class="dc-caption">${stepper}</div>
        <div class="dc-launch">
          <button type="button" class="dc-details" aria-haspopup="dialog"><span class="dc-identity"></span><span>Deck guide</span></button>
          <button type="button" class="dc-deal" aria-haspopup="dialog">${ui('flash')} Try deck</button>
        </div>`;
      page.querySelector('.mainmenu-deck-browser').prepend(scope);
      const recent = U.recentDecks()[0];
      const picker = selection(scope, {name:recent}, ({row}) => {
        scope.querySelector('.dc-details').disabled = scope.querySelector('.dc-deal').disabled = !row;
        setImage(scope.querySelector('.dc-mini img'), row);
        scope.querySelector('.dc-deal').setAttribute('aria-label', 'Try deck in a quick match with ' + (row?.name || 'this deck'));
      });
      const open = () => U.openDeckCompass({
        name:picker.state.row?.name, filter:picker.state.filter,
        onGuide:name => picker.onGuide(name), onChoose:name => picker.onQuickMatch(name),
        onPreview:(row, {mana}) => {
          // Keep visible color toggles in sync. Search, exact matches and
          // favorites belong to the full browser, not the five-color dial.
          picker.state.filter.mana = mana === 'C' ? '' : mana;
          picker.apply(row.name);
        },
      });
      scope.querySelector('.dc-expand').onclick = scope.querySelector('.dc-open-lens').onclick = open;
      scope.querySelector('.dc-details').onclick = () => picker.onGuide(picker.state.row.name);
      scope.querySelector('.dc-deal').onclick = () => picker.onQuickMatch(picker.state.row.name);
    }
    // The import flow can reuse the boot shell after the engine arrives.
    const picker = states.get(scope);
    Object.assign(picker, {onGuide, onQuickMatch});
    const params=new URL(location.href);
    const query=params.searchParams;
    if(query.has('atlas') && !['studio','view','match','practice','room','replay','compass','daily','smokeDeck','onlineSmoke','format'].some(k=>query.has(k))) {
      const name=query.get('atlas'), other=query.get('compare'), shared=query.get('shared');
      for(const key of ['atlas','compare','shared'])query.delete(key);
      history.replaceState(null,'',params);
      void showAtlas(scope.querySelector('.dc-expand'),name,{other,shared});
    }
    const studio = page.querySelector('.ts-open');
    if (!studio) return;
    const show = async (style,deck) => {
      if (studio.getAttribute('aria-busy')==='true' || document.querySelector('dialog[open]')) return;
      const message = page.querySelector('.ts-message');
      studio.setAttribute('aria-busy','true');
      message.hidden=false;
      message.textContent='Loading table styles…';
      try {
        await U.loadStudioView?.();
        message.hidden=true;
        if (!studio.isConnected || !studio.getClientRects().length || document.querySelector('dialog[open]')) return;
        U.openTableStudio({style,deck:deck||picker.state.row?.name,onQuickMatch});
      } catch {
        message.hidden=false;
        message.textContent='Could not load table styles. Try again.';
      } finally {
        studio.removeAttribute('aria-busy');
      }
    };
    studio.onclick=()=>show();
    const url = new URL(location.href);
    if (url.searchParams.has('studio') && !['view','match','practice','room','replay','compass','daily','smokeDeck','onlineSmoke','format'].some(k=>url.searchParams.has(k))) {
      const style=url.searchParams.get('studio'), deck=url.searchParams.get('previewDeck');
      url.searchParams.delete('studio'); url.searchParams.delete('previewDeck');
      history.replaceState(null,'',url);
      void show(style,deck);
    }
  };
})();
