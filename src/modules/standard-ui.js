// Solo Standard has its own local lists and results. The battlefield uses the
// same UI and rules engine as a Solo table, with no Commander save binding.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function (U) {
  if (typeof document === 'undefined') return;
  const M = U.StandardMatch;
  const G = U.StandardGauntlet, store = U.StandardGauntletStore;
  const root = () => document.querySelector('#setup');
  const get = selector => root().querySelector(selector);
  const owner = () => globalThis.MTGAccount?.user?.id || 'guest';
  const copy = value => JSON.parse(JSON.stringify(value));
  const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const btn = (action, label, cls = '') => `<button type="button" class="${cls}" data-std="${esc(action)}">${label}</button>`;
  const opts = (options, current) => options.map(([value,label]) =>
    `<option value="${esc(value)}" ${String(value) === String(current) ? 'selected' : ''}>${esc(label)}</option>`).join('');
  const mana = colors => `<span class="std-mana">${(colors || []).filter(c => /^[WUBRG]$/.test(c))
    .map(c => `<img width="19" height="19" alt="${c}" src="./assets/mana/${c}.svg">`).join('')}</span>`;
  const difficulty = [['easy','Easy'],['normal','Normal'],['hard','Hard']];
  const modes = [[1,'Best of one'],[3,'Best of three']];
  const categories = ['aggro','tempo','midrange','control','combo','ramp'];
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
  const styles = categories.map(c => [c,cap(c)]);
  const colors = [['','All colors'],['W','White'],['U','Blue'],['B','Black'],['R','Red'],['G','Green'],['C','Colorless']];
  const local = (key, id) => 'mtgStandard.v1.' + key + ':' + id;
  const rows = (key,id) => {
    const data = U.readPreference(local(key,id), []);
    return Array.isArray(data) ? data : [];
  };
  function write(key,id,data) {
    if (!U.writePreference(local(key,id), data)) throw new Error('Browser storage is full or unavailable. Changes could not be saved.');
  }
  const count = list => U.StandardDecks.count(list);
  const catalog = () => U.STANDARD_CATALOG;
  const identity = () => globalThis.crypto?.randomUUID?.() || 'deck-' + Date.now() + Math.random().toString(36).slice(2);
  let state, cardIndex;
  const active = () => state && state.owner === owner();
  const decks = () => state.lists.concat(state.presets);
  const pick = seat => decks().find(d => d.id === state.selection[seat]);
  const games = () => rows('matches',state.owner);
  const descriptor = deck => [cap(deck.standardArchetype), count(deck.cards) + ' cards', count(deck.sideboard) + ' sideboard'].join(' · ');
  const skin = deck => ({R:'cinder',G:'briar',U:'tide',W:'aurora',B:'tide'})[deck.colors?.[0]] || 'aurora';
  // Use only the player's scans and bundled prints in the deck picker.
  function localPrint(name) {
    const path = U.CARD_IMAGE_PATHS[name.split(' // ')[0]];
    return path && path !== U.CARD_IMAGE_PLACEHOLDER;
  }
  function previews(deck) {
    const available = deck.cards.filter(({name}) => localPrint(name) || U.standardCardImage(name)?.startsWith('blob:'));
    const featured = available.find(c => c.name === deck.illustration);
    const prints = available.filter(c => c !== featured && !U.DEFS[c.name]?.types.includes('Land'));
    if (featured) prints.unshift(featured);
    return (prints.length ? prints : available).slice(0,3).map(c => U.cardImageURL(c.name));
  }

  function retireTable() {
    const ui = window._ui;
    if (!ui?.standardMatch) return;
    ui.retired = true;
    ui.closeCommandPalette?.();
    ui.clearGameOverTransients();
    U.releaseCommandTable?.(ui);
    ui.disposeStandardTable?.();
    U.audio?.attach(null);
    window._accountGameCleanup?.();
    delete window._accountGameCleanup;
    delete U.flushAccountSave;
    delete U.leaveAsLoss;
    delete U.activeAccountMatch;
    delete window._game;
    delete window._ui;
    document.body.classList.remove('game-active');
    const game = document.querySelector('#game');
    game.style.display = 'none';
    game.replaceChildren();
    root().style.display = 'block';
  }

  U.standardViewState = () => ({
    mode: 'standard', view: state?.view, seats: state?.selection, bestOf: state?.bestOf,
    match: state?.match ? M.summary(state.match) : null, saved: state?.lists?.length,
    practice: U.StandardHands.view(),
    ...(state?.view === 'gauntlet' && {gauntlet: runSummary()}),
    modal: get('dialog[open] h2')?.textContent, errors: get('[role=alert]')?.textContent || '',
  });

  U.showStandard = async function () {
    retireTable();
    const target = root();
    U.bindScrollMotion?.(null);
    target.classList.remove('is-scrolled');
    target.dataset.appView = 'standard';
    target.dataset.setupStage = 'standard';
    target.style.display = 'block';
    target.setAttribute('role','main');
    target.removeAttribute('aria-busy');
    target.innerHTML = '<div class="std-wait">Loading Standard decks…</div>';
    try {
      await U.CatalogTransfer.withProgress(get('.std-wait'));
      U.installStandardCards();
      // A browser with storage disabled can still play all the built-in decks.
      await U.StandardImages.load(owner()).catch(() => {});
      const D = U.StandardDecks;
      const presets = D.presets.filter(deck => D.validate(deck).ok);
      const illustrated = d => d.cards.concat(d.sideboard).every(({name}) => localPrint(name));
      presets.sort((a,b) => Number(illustrated(b)) - Number(illustrated(a)));
      const lists = rows('decks',owner()).filter(d => d?.id && Array.isArray(d.cards) && Array.isArray(d.sideboard));
      const preferences = U.readPreference(local('setup',owner()), {}) || {};
      const usable = lists.filter(deck => D.validate(deck).ok).concat(presets);
      const selection = [0,1].map(i => usable.find(d => d.id === preferences.selection?.[i])?.id || usable[i]?.id || usable[0]?.id);
      state = { owner: owner(), presets, lists, selection, filter: '', style: '', color: '', source: '', seat: 0,
        bestOf: preferences.bestOf === 3 ? 3 : 1,
        difficulty: difficulty.some(([d]) => d === preferences.difficulty) ? preferences.difficulty : 'normal' };
      if (new URLSearchParams(location.search).get('gauntlet') === '1') gauntlet();
      else lobby();
    } catch (error) {
      target.innerHTML = `<div class="std-wait" role="alert"><p>${esc(error.message)}</p>
        ${error.catalogRetry ? btn('retry','Try again') : ''} ${btn('home','Main menu')}</div>`;
      get('[data-std="home"]').onclick = goHome;
      if (error.catalogRetry) {
        const retry = get('[data-std="retry"]');
        retry.onclick = () => U.showStandard();
        retry.focus();
      } else console.error(error);
    }
  };
  function goHome() {
    U.StandardImages.release();
    const url = new URL(location.href);
    url.searchParams.delete('format');
    url.searchParams.delete('gauntlet');
    history.replaceState(null, '', url);
    U.showMainMenu();
  }
  function view(name, body) {
    state.view = name;
    const url = new URL(location.href);
    if (name === 'gauntlet' || (name === 'board' && state.match?.gauntletId)) {
      url.searchParams.set('format','standard');
      url.searchParams.set('gauntlet','1');
    } else url.searchParams.delete('gauntlet');
    if (url.href !== location.href) history.replaceState(history.state,'',url);
    const boardingRun = name === 'board' && state.match?.gauntletId;
    const back = name === 'play' ? 'home' : boardingRun ? 'gauntlet' : 'back';
    const target = root();
    target.innerHTML = `<main class="std-shell">
      <header class="std-nav">
        ${btn(back, '<img src="./assets/menu/pod-mark.svg" alt="" width="32" height="36">MTG <em>Pod</em>', 'std-brand')}
        ${name === 'board' ? `<span>${boardingRun ? 'Gauntlet · Round ' + state.match.round + ' of 5' : 'Sideboard between games'}</span>` :
           `<nav aria-label="Standard">${btn('back','Play',name==='play'?'on':'')}${btn('gauntlet','Gauntlet',name==='gauntlet'?'on':'')}${btn('build','Deck builder',name==='edit'?'on':'')}${btn('stats','Matchups',name==='stats'?'on':'')}</nav>`}
        ${btn(back, name === 'play' ? '← Main menu' : boardingRun ? '← Gauntlet' : '← Standard', 'std-back')}
      </header>
      <div class="std-notice" role="alert"></div>
      ${body}
    </main>`;
    get('.std-nav .on')?.setAttribute('aria-current','page');
    get('.std-brand').setAttribute('aria-label',name === 'play' ? 'Main menu' : boardingRun ? 'Back to Gauntlet' : 'Back to Standard');
    get('.std-shell').onclick = event => {
      const control = event.target.closest('[data-std]');
      if (!control || !target.contains(control)) return;
      try {
        if (!active() && control.dataset.std !== 'home') return void U.showStandard();
        dispatch(control.dataset.std);
      } catch (error) { notify(error.message); }
    };
    window.scrollTo(0,0);
    target.scrollTop = 0;
  }
  function notify(message) {
    const notice = get('dialog[open] [role=alert]') || get('.std-notice');
    notice.textContent = message;
    notice.scrollIntoView({block:'nearest'});
  }
  function modal(title,body) {
    get('dialog[open]')?.close();
    const d = document.createElement('dialog');
    d.className = 'std-modal';
    d.setAttribute('aria-labelledby','std-dialog-title');
    d.innerHTML = `<header><h2 id="std-dialog-title">${esc(title)}</h2><button type="button" data-std="close" aria-label="Close">×</button></header><div role="alert"></div>${body}`;
    d.onclose = () => d.remove();
    get('.std-shell').append(d);
    d.showModal();
    return d;
  }
  function preference(key, options) {
    return `<div class="std-options">${options.map(([value,label]) =>
      `<button type="button" data-std="${key}:${value}" class="${value===state[key]?'on':''}" aria-pressed="${value===state[key]}">${label}</button>`
    ).join('')}</div>`;
  }
  function seatView(id) {
    const deck = pick(id);
    const title = id === 0 ? 'Your deck' : 'AI opponent';
    if (!deck) return `<div class="std-seat empty">${title} · Choose a legal deck</div>`;
    const art = skin(deck);
    const pictures = previews(deck).reverse();
    return `<div class="std-seat art-${art} ${state.seat===id?'selected':''} ${pictures.length ? 'has-cards' : ''}">
      <span class="std-fan" aria-hidden="true">${pictures.map(url=>`<img src="${esc(url)}" alt="">`).join('')}</span>
      <button class="std-seat-choice" data-std="seat:${id}" aria-pressed="${state.seat===id}">
        <span>${title} ${mana(deck.colors)}</span>
        <strong>${esc(deck.name)}</strong><small>${esc(descriptor(deck))}</small>
      </button>
      <div>${btn('inspect:'+id,'View list') + btn('random:'+id,'Random')}</div>
    </div>`;
  }
  function lobby() {
    state.match = null;
    state.editor = null;
    const saved = store.read(state.owner).run;
    const ongoing = saved?.phase === 'active';
    view('play', `<section class="std-title std-play-title"><div><small>SOLO &nbsp; / &nbsp; 1 VS 1</small><h1>Standard</h1></div>
        <details class="std-deck-tools"><summary>Deck tools</summary>
          <div class="std-tools">${btn('images','Card images') + btn('import','Import list') + btn('build','+ New deck')}</div>
        </details></section>
      <div class="std-duel" id="std-duel"></div>
      <section class="std-settings"><div><small>Match</small>${preference('bestOf',modes)}</div>
        <div><small>AI difficulty</small>${preference('difficulty',difficulty)}</div>
        ${btn('start','Start match &nbsp; →','std-primary')}</section>
      ${btn('gauntlet', U.icon('crown') + (ongoing
        ? `<b>Continue Gauntlet</b><span>Round ${saved.wins+1} of 5 · ${esc(saved.human.name)}${saved.checkpoint?' · Sideboard':''}</span>`
        : '<b>Gauntlet</b><span>Beat five rival decks before your second loss.</span>') + U.icon('arrow'),'std-run-link')}
      <div class="std-list-head"><div><h2 id="std-pick"></h2><small id="std-count" role="status"></small></div>
        <div class="std-tools"><input id="std-search" type="search" aria-label="Search decks or cards" placeholder="Deck or card" value="${esc(state.filter)}">
        <select id="std-source" aria-label="Deck source">${opts([['','All decks'],['preset','Precons'],['saved','My decks']],state.source)}</select>
        <select id="std-deck-color" aria-label="Deck color">${opts(colors,state.color)}</select>
        <select id="std-style" aria-label="Filter by strategy">${opts([['','All strategies'],...styles],state.style)}</select></div>
      </div><section class="std-grid" aria-labelledby="std-pick"></section>
      <footer>${btn('legality','Standard card pool')} · ${catalog().legal.length.toLocaleString('en-US')} cards · ${esc(catalog().updatedAt.slice(0,10))} · Decks and results stay on this device.</footer>`);
    get('#std-search').oninput = event => { state.filter = event.target.value; renderGrid(); };
    get('#std-deck-color').onchange = event => { state.color = event.target.value; renderGrid(); };
    get('#std-source').onchange = event => { state.source = event.target.value; renderGrid(); };
    get('#std-style').onchange = event => { state.style = event.target.value; renderGrid(); };
    renderChoices();
  }
  function renderChoices() {
    get('#std-duel').innerHTML = seatView(0) + '<b class="std-vs">VS</b>' + seatView(1);
    get('#std-pick').textContent = state.seat ? 'Choose the AI deck' : 'Choose your deck';
    renderGrid();
  }
  function renderGrid() {
    const normalize = s => s.toLowerCase().replace(/[’']/g,'');
    const query = normalize(state.filter.trim());
    let saved = 0, builtIn = 0;
    const items = decks().map((d,i) => {
      const custom = i < state.lists.length;
      if (state.source && state.source !== (custom ? 'saved' : 'preset')) return '';
      if (state.style && state.style !== d.standardArchetype) return '';
      if (state.color && !(d.colors?.length ? d.colors : ['C']).includes(state.color)) return '';
      if (query && !normalize(d.name).includes(query) &&
          !d.cards.concat(d.sideboard).some(c => normalize(c.name).includes(query))) return '';
      if (custom) saved++; else builtIn++;
      const chosen = state.selection[state.seat] === d.id;
      const legal = !custom || U.StandardDecks.validate(d).ok;
      const status = !legal ? 'Needs review' : (custom ? 'Saved · ' : '') + cap(d.standardArchetype);
      const [cover] = previews(d);
      const tag = state.selection[0] === d.id ? state.selection[1] === d.id ? 'Both' : 'You' : state.selection[1] === d.id ? 'AI' : '';
      return `<article class="std-tile ${chosen?'selected':''}">
        <button data-std="${legal?'pick':'edit'}:${i}" aria-pressed="${chosen}" class="std-choice">
          <span class="std-banner art-${skin(d)}">${cover?`<img loading="lazy" src="${esc(cover)}" alt="">`:''}
            ${mana(d.colors)}<small>${esc(status)}</small>${tag?`<b>${tag}</b>`:''}</span>
          <strong>${esc(d.name)}</strong>
          <span>${esc(d.description || descriptor(d))}</span>
        </button>
        <div>${btn('list:'+i,'Decklist') + btn('edit:'+i,custom?'Edit':'Customize') + (custom?btn('delete:'+i,'Delete'):'')}</div></article>`;
    }).join('');
    get('#std-count').textContent = [builtIn && builtIn + (builtIn === 1 ? ' precon' : ' precons'),
      saved && saved + ' saved'].filter(Boolean).join(' · ') || 'No matches';
    get('.std-grid').innerHTML = items || `<p>Try another deck or card. ${btn('reset-filters','Clear filters')}</p>`;
  }
  function pickDeck(deck) {
    if (!deck) return;
    state.selection[state.seat] = deck.id;
    if (state.seat === 0) state.seat = 1;
    renderChoices();
    get('#std-duel').scrollIntoView({block:'nearest'});
  }
  function showList(d, seat = state.seat) {
    state.inspected = d;
    const errors = U.StandardDecks.validate(d).errors;
    const {bins, lands, average} = U.deckManaCurve(d);
    const peak = Math.max(1,...bins);
    const curve = bins.map((n,i) => {
      const label = i === 7 ? '7+' : i;
      return `<span aria-label="Mana value ${label}, ${n} spells"><b>${n || ''}</b>
        <i style="height:${Math.round(n * 36 / peak)}px"></i>${label}</span>`;
    }).join('');
    const creatures = [], spells = [], landRows = [];
    for (const c of d.cards) {
      const types = U.DEFS[c.name]?.types || [];
      if (types.includes('Land')) landRows.push(c);
      else if (types.includes('Creature')) creatures.push(c);
      else spells.push(c);
    }
    const cost = c => U.DEFS[c.name]?.cost || '';
    const pile = (title, cards) => {
      if (!cards.length) return '';
      const ordered = [...cards].sort((a,b) => U.mv(cost(a)) - U.mv(cost(b)) || a.name.localeCompare(b.name));
      return `<h3>${title} · ${count(cards)}</h3>` + ordered.map(c =>
        btn('card:'+c.name, `<b>${c.n}</b><span>${esc(c.name)}</span><span class="std-cost">${U.manaCostHTML(cost(c))}</span>`,'std-line')).join('');
    };
    const readOnly = state.view === 'gauntlet';
    const round = readOnly ? state.run.opponents.indexOf(d) + 1 : 0;
    const results = round ? state.run.results.filter(row=>row.round===round) : [];
    const actions = errors.length ? '' : (readOnly ? '' : btn('use-list:'+seat,seat ? 'Use for AI' : 'Use this deck','std-primary')) +
      btn('practice:list','Practice hand');
    const dialog = modal(d.name,`<div class="std-tools">${mana(d.colors)} ${esc(descriptor(d))}</div>
      ${results.length ? '<h3>Your results against this rival</h3>' + results.map(row=>
        `<p>${cap(row.result)} · ${row.wins}–${row.losses}${row.draws ? '–'+row.draws : ''} · ${row.turns} ${row.turns===1?'turn':'turns'}</p>`).join('') : ''}
      ${errors.length?`<p class="std-errors">${esc(errors.join(' '))}</p>`:''}
      <div class="std-plan"><div>${d.description?`<p>${esc(d.description)}</p>`:''}
        ${d.opening?`<p><b>Opening hand</b> ${esc(d.opening)}</p>`:''}</div>
        <div class="std-analysis"><b>Mana curve</b><div class="std-curve">${curve}</div>
          <small>${lands} lands · ${average.toFixed(2)} average mana value</small></div></div>
      <div class="std-tools">${actions + btn('copy','Copy list') + (readOnly ? '' : btn('customize','Open in builder'))}</div>
      <div class="std-piles"><div>${pile('Creatures',creatures) + pile('Other spells',spells)}</div>
        <div>${pile('Lands',landRows) + pile('Sideboard',d.sideboard)}</div></div>`);
    dialog.classList.add('std-decklist');
  }
  function showImport() {
    modal('Import Standard deck', `<p>Paste a plain text list from Arena or Moxfield. Use a Sideboard heading for up to 15 extra cards.</p>
      <label>Deck name<input id="std-import-name" maxlength="80" placeholder="My Standard deck"></label>
      <textarea id="std-text" aria-label="Decklist" spellcheck="false" rows="13" placeholder="Deck&#10;4 Llanowar Elves&#10;20 Forest&#10;…&#10;&#10;Sideboard&#10;2 Naturalize"></textarea>
      ${btn('parse','Check decklist','std-primary')}`);
    get('#std-text').focus();
  }
  function showImages() {
    const images = U.StandardImages;
    const d = modal('Card images', `<p>Choose your own card scans. Name each file after the card, its Oracle ID or a Star Trek number such as <b>TRK-001.jpg</b>.</p>
      <label>JPG, WebP, PNG or AVIF<input id="std-images" type="file" accept="image/jpeg,image/webp,image/png,image/avif" multiple></label>
      <p class="std-import-feedback" role="status">${images.size()} custom images saved on this device. Files stay in this browser.</p>
      <div class="std-tools"><a class="std-image-list" download="standard-trk.csv"></a>
        ${btn('clear-images','Remove custom images')}</div>`);
    const input = d.querySelector('input');
    const feedback = d.querySelector('[role="status"]');
    const refresh = () => {
      const link = d.querySelector('.std-image-list');
      const count = images.missingPrints().length;
      link.hidden = !count;
      link.textContent = 'Missing TRK images (' + count + ') · CSV';
      link.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(images.imageList());
      d.querySelector('[data-std="clear-images"]').disabled = !images.size();
      renderChoices();
    };
    refresh();
    input.onchange = async () => {
      input.disabled = true;
      const remove = d.querySelector('[data-std="clear-images"]');
      remove.disabled = true;
      feedback.textContent = 'Matching images…';
      try {
        const {added,skipped} = await images.add(state.owner,input.files);
        feedback.textContent = added + ' imported · ' + skipped.length + ' skipped. ' + skipped.slice(0,6).join(', ');
      } catch(error) { feedback.textContent = error.message; }
      finally { input.disabled = false; input.value = ''; refresh(); }
    };
  }
  function parseList() {
    const list = U.StandardDecks.parse(get('#std-text').value,get('#std-import-name').value.trim());
    const result = U.StandardDecks.validate(list);
    if (!result.ok) return notify(result.errors.join(' '));
    edit(result.deck);
  }
  function copyList() {
    const text = U.StandardDecks.exportText(state.inspected);
    const fallback = () => {
      modal('Copy decklist',`<textarea aria-label="Exported decklist" readonly rows="16">${esc(text)}</textarea>`);
      get('textarea').select();
    };
    if (!navigator.clipboard?.writeText) return fallback();
    navigator.clipboard.writeText(text).then(() => {
      const button = get('dialog[open] [data-std="copy"]') || get('[data-std="export"]');
      if (button) {
        const label = button.dataset.std === 'copy' ? 'Copy list' : 'Export';
        button.textContent = 'Copied';
        setTimeout(() => { button.textContent = label; }, 1800);
      }
    },fallback);
  }

  function cardDetails(name) {
    const def = U.DEFS[name];
    if (!def) return notify('This card is unavailable in the current catalog.');
    const heading = [def.cost,(def.types || []).join(' '),def.power != null ? def.power + '/' + def.toughness : ''].filter(Boolean).join(' · ');
    const meta = U.CARD_CATALOG[name];
    const beta = meta?.standardImportEligible ? `<p><a target="_blank" rel="noopener noreferrer" href="${esc(meta.scryfallUri)}">TRK #${esc(meta.collectorNumber)} on Scryfall ↗</a></p>
      <small>Beta · Some interactions may be approximate.</small>` : '';
    const url = U.cardImageURL(name);
    const preview = url && url !== U.CARD_IMAGE_PLACEHOLDER && !url.startsWith('data:')
      ? `<img class="std-print" alt="${esc(name)}" src="${esc(url)}" onerror="this.hidden=true">` : '';
    const card = `<h3>${esc(name)}</h3>${preview}<b>${esc(heading)}</b><p class="std-text">${esc(def.oracle || 'No additional rules text.')}</p>${beta}`;
    const dialog = get('dialog[open]');
    if (dialog) {
      let info = dialog.querySelector('.std-details');
      if (!info) {
        info = document.createElement('aside');
        info.className = 'std-details';
        dialog.querySelector('header').after(info);
      }
      info.innerHTML = card;
      info.scrollIntoView({block:'nearest'});
    } else modal(name,card.slice(card.indexOf('</h3>')+5));
  }
  function edit(source, boarding = false) {
    const custom = source && state.lists.some(d => d.id === source.id);
    const d = source ? copy(source) : {name:'',cards:[],sideboard:[],standardArchetype:'midrange'};
    if (!boarding && !custom) {
      d.id = identity();
      if (source?.id) d.name = (d.name + ' (custom)').slice(0,80);
      delete d.description;
      delete d.opening;
      delete d.illustration;
    }
    const m = state.match;
    state.editor = { d, boarding, dirty: false, page: 0 };
    view(boarding ? 'board' : 'edit', `<section class="std-title"><div><small>${boarding ? 'YOU ' + m.scores.join(' – ') + ' AI' : 'STANDARD'}</small>
      <h1>${boarding?'Sideboard':'Deck builder'}</h1></div>
      <div class="std-tools">${btn('practice:editor','Practice hand')}${boarding ? btn('suggest','Suggest swaps') + btn('reset','Undo swaps') + btn('next','Continue to game '+(m.games.length+1),'std-primary')
        : btn('export','Export') + btn('save','Save deck','std-primary')}</div></section>
      ${boarding?`<p>${esc(d.name)} against ${esc(m.original[1].name)} · Move cards between the two lists. The AI also adjusts its deck.</p>`:
        `<div class="std-fields"><label>Deck name<input id="std-name" maxlength="80" value="${esc(d.name)}" placeholder="My Standard deck"></label>
          <label>AI strategy<select id="std-archetype">${opts(styles,d.standardArchetype||'midrange')}</select></label></div>`}
      <div class="std-validation" aria-live="polite"></div>
      <div class="std-edit ${boarding?'between':''}">
      ${boarding?'':`<section><h2>Card pool</h2>
        <div class="std-searchbar"><input type="search" id="std-query" aria-label="Find a card" placeholder="Name or rules text">
          <select id="std-color" aria-label="Filter by color">${opts(colors)}</select>
          <select id="std-type" aria-label="Filter by type">${opts([['','All types'],...['Land','Creature','Artifact','Enchantment','Instant','Sorcery','Planeswalker','Battle'].map(t=>[t,t])])}</select></div>
        <div class="std-results"></div></section>`}
        <section class="std-main"></section><section class="std-side"></section></div>`);
    if (!boarding) {
      get('#std-name').oninput = event => { d.name = event.target.value; state.editor.dirty = true; renderPiles(); };
      get('#std-archetype').onchange = event => { d.standardArchetype = event.target.value; state.editor.dirty = true; };
      for (const input of root().querySelectorAll('.std-searchbar>*')) input.oninput = () => {
        state.editor.page = 0;
        showResults();
      };
      showResults();
    }
    renderPiles();
  }
  function suggestSwaps() {
    const [original, rival] = state.match.original;
    const {standardArchetype,colors} = rival;
    const proposal = U.StandardDecks.sideboard(original,{standardArchetype,colors});
    const editor = state.editor;
    const current = editor.d;
    // Show the exact difference from the editable list, including manual
    // swaps. Repeated previews always start from the registered deck.
    const changes = (a,b) => {
      const quantities = new Map(b.cards.map(c=>[c.name,c.n]));
      return a.cards.map(({name,n})=>({name,n:n-(quantities.get(name)||0)})).filter(c=>c.n>0);
    };
    const incoming = changes(proposal,current), outgoing = changes(current,proposal);
    const group = (name,rows) => rows.length ? `<div><h3>${name} · ${count(rows)}</h3>${rows.map(c=>
      btn('card:'+c.name,`<b>${c.n}</b><span>${esc(c.name)}</span><span class="std-cost">${U.manaCostHTML(U.DEFS[c.name].cost || '')}</span>`,'std-line')
    ).join('')}</div>` : '';
    const different = incoming.length || outgoing.length;
    const preview = modal('Suggested swaps', `
      <div class="std-tools">${mana(colors)} <b>${esc(rival.name)} · ${cap(standardArchetype)}</b></div>
      <p>${scoutTips[standardArchetype]}</p>
      ${different ? `<p>This plan uses the rival’s colors and strategy. Swaps last for this match only.</p>
        <div class="std-piles">${group('Into main deck',incoming)}${group('Into sideboard',outgoing)}</div>
        <p>${descriptor(proposal)}</p>` : '<p>No changes suggested for this lineup.</p>'}
      <div class="std-tools">${different ? btn('apply-swaps','Apply swaps','std-primary') : ''}${btn('close','Keep current list')}</div>`);
    preview.classList.add('std-decklist','std-suggestion');
    editor.proposal = proposal;
  }
  function applySwaps() {
    const editor = state.editor;
    editor.beforeProposal = {d:editor.d,dirty:editor.dirty};
    editor.d = editor.proposal;
    editor.dirty = true;
    get('dialog[open]').close();
    get('[data-std="reset"]').textContent = 'Undo suggestion';
    get('.std-notice').textContent = '';
    renderPiles();
  }
  function showResults() {
    const query = get('#std-query').value.trim().toLowerCase();
    const color = get('#std-color').value, type = get('#std-type').value;
    cardIndex ||= catalog().legal.filter(name => U.DEFS[name]).map(name => {
      const d = U.DEFS[name], colors = U.cardColorIdentity(d);
      return { name, cost: d.cost || '', types: d.types || [], colors: colors.length ? colors : ['C'],
        text: (name+' '+(d.oracle||'')).toLowerCase() };
    });
    const results = cardIndex.filter(c => (!query || c.text.includes(query)) && (!color || c.colors.includes(color)) && (!type || c.types.includes(type)));
    const size = 24, e = state.editor;
    const pages = Math.ceil(results.length / size);
    e.page = Math.max(0,Math.min(pages-1,e.page));
    const items = results.slice(e.page*size,(e.page+1)*size).map(c =>
      `<div class="std-row">${btn('card:'+c.name,`${esc(c.name)}<small>${esc(c.cost || c.types.join(' '))}</small>`)}
        ${btn('add:'+c.name,'+ Main') + btn('side:'+c.name,'+ Side')}</div>`).join('');
    const blocked = query && catalog().banned.find(n => n.toLowerCase() === query);
    get('.std-results').innerHTML = `<div class="std-paging">${results.length.toLocaleString('en-US')} ${results.length === 1 ? 'card' : 'cards'}
      ${pages>1?`${btn('prev','‹')} ${e.page+1} / ${pages} ${btn('more','›')}`:''}</div>
      ${blocked?`<p class="std-errors">${esc(blocked)} is banned.</p>`:''}
      <div class="std-rows">${items || '<p>No legal cards found.</p>'}</div>`;
  }
  function renderPiles() {
    const {d,boarding} = state.editor;
    for (const key of ['cards','sideboard']) {
      const main = key === 'cards';
      const target = main?'main':'side';
      const items = d[key].map((c,i) =>
        `<div class="std-row">
          ${btn('card:'+c.name,`<b>${c.n}×</b> ${esc(c.name)}<small>${esc(U.DEFS[c.name]?.cost)}</small>`)}
          ${boarding ? btn('move-'+target+':'+i, main?'To side':'To main') :
            btn('sub-'+target+':'+i,'−') + btn((main?'add:':'side:')+c.name,'+')}
        </div>`).join('');
      get('.std-'+target).innerHTML = `<h2>${main?'Main deck':'Sideboard'} <span>${count(d[key])} / ${main?'60+':'15'}</span></h2>
        <div class="std-rows">${items||'<p>'+(boarding?'No cards here.':'Add cards from the card pool.')+'</p>'}</div>`;
    }
    const v = U.StandardDecks.validate(d);
    get('.std-validation').classList.toggle('valid', v.ok);
    get('.std-validation').textContent = v.ok ? '✓ Legal in Standard · ' + descriptor(v.deck) : v.errors.join(' ');
    get(boarding?'[data-std="next"]':'[data-std="save"]').disabled = !v.ok;
    get('[data-std="practice:editor"]').disabled = !v.ok;
  }
  function updatePile(action,value) {
    const e = state.editor;
    const d = e.d;
    const source = action.endsWith('-side') ? d.sideboard : d.cards;
    const target = action === 'side' || action === 'move-main' ? d.sideboard : d.cards;
    const adding = action === 'add' || action === 'side';
    const name = adding ? value : source[Number(value)].name;
    if (adding) {
      const used = [...d.cards,...d.sideboard].filter(c=>c.name===name).reduce((total,c)=>total+c.n,0);
      if (used >= U.StandardDecks.copyLimit(name)) return notify('Copy limit reached for '+name+'.');
      if (action === 'side' && count(d.sideboard) >= 15) return notify('The sideboard already has 15 cards.');
    } else if (--source[Number(value)].n === 0) source.splice(Number(value),1);
    if (!action.startsWith('sub-')) {
      const row = target.find(c=>c.name===name);
      if (row) row.n++;
      else target.push({name,n:1});
    }
    get('.std-notice').textContent = '';
    e.dirty = true;
    if (e.beforeProposal) {
      delete e.beforeProposal;
      get('[data-std="reset"]').textContent = 'Undo swaps';
    }
    const offsets = [...root().querySelectorAll('.std-edit>section .std-rows')].map(n=>n.scrollTop);
    renderPiles();
    root().querySelectorAll('.std-edit>section .std-rows').forEach((n,i)=>n.scrollTop=offsets[i]);
  }
  function save() {
    const d = state.editor.d;
    if (!d.name?.trim()) return notify('Name your deck before saving.');
    const v = U.StandardDecks.validate(d);
    if (!v.ok) return notify(v.errors.join(' '));
    const lists = [v.deck,...state.lists.filter(item=>item.id!==d.id)];
    write('decks',state.owner,lists);
    state.lists = lists;
    state.selection[0] = v.deck.id;
    state.seat = 1;
    state.filter = state.style = state.color = state.source = '';
    lobby();
  }

  const scoutTips = {
    aggro: 'Look for an early blocker or cheap removal. Protect your life total before spending mana on a bigger threat.',
    tempo: 'Leave mana for a second play if your first spell gets countered or a creature returns to your hand.',
    midrange: 'Plan for a long game. Trade early and keep an answer for the threat that can take over the board.',
    ramp: 'Pressure them before their big spells come online. Removing an early mana creature can buy an extra turn.',
    combo: 'Save interaction for the pieces that work together. Keep attacking while they assemble their combo.',
    control: 'Make them answer one threat at a time. Keep a creature in hand to rebuild after a board wipe.',
  };
  function runSummary() {
    const r = state.run;
    return {phase:state.preview ? 'preview' : r.phase, deck:r.human.name, bestOf:r.bestOf, difficulty:r.difficulty,
      wins:r.wins, losses:r.losses, draws:r.draws, opponents:r.opponents.map(d=>d.name),
      checkpoint:r.checkpoint ? M.summary(r.checkpoint) : null};
  }
  function gauntlet(newRun = false, keepRivals = []) {
    const {run,history,invalid} = store.read(state.owner);
    state.preview = !run || (newRun && run.phase !== 'active');
    state.match = state.editor = null;
    state.run = state.preview ? G.create({human:pick(0), presets:state.presets, keepRivals,
      bestOf:state.bestOf, difficulty:state.difficulty}) : run;
    const r = state.run;
    const ready = state.preview;
    const done = r.phase !== 'active';
    const rival = r.opponents[r.wins];
    const checkpoint = r.checkpoint;
    const retry = r.results.at(-1)?.round === r.wins + 1;
    const heading = ready ? 'Gauntlet' : done ? (r.phase === 'won' ? 'Cup won' : 'Run over') : esc(rival.name);
    const action = ready ? 'Start run' : done ? 'New run' : checkpoint
      ? 'Sideboard for game ' + (checkpoint.games.length + 1) : (retry ? 'Retry' : 'Play') + ' round ' + (r.wins+1);
    const label = ready ? 'Standard &nbsp; / &nbsp; Solo' : 'Gauntlet &nbsp; / &nbsp; ' +
      (done ? 'Final result' : 'Round ' + (r.wins+1) + ' of 5') + ' &nbsp; / &nbsp; ' + cap(r.difficulty) + ' · Bo' + r.bestOf;
    const tip = ready ? 'Beat five rivals with one deck to win the cup. Your second match loss ends the run.'
      : done ? esc(r.human.name) + (r.phase === 'won'
        ? r.losses ? ' took the cup on the last chance.' : ' beat all five rivals without a loss.'
        : ' fell to ' + esc(rival.name) + ' in round ' + (r.wins+1) + '.')
      : (checkpoint ? 'Match score ' + checkpoint.scores.join('–') + '. ' : '') + scoutTips[rival.standardArchetype];
    const score = ready ? '' : `<div class="std-run-score">
        <b>${r.wins} / 5</b> won <i></i> <b>${r.losses} / 2</b> lost
        ${r.draws ? '<i></i><b>' + r.draws + '</b> drawn' : ''}</div>`;
    const player = ready ? `<label>Your deck<select id="std-run-deck">${opts(decks().filter(d=>U.StandardDecks.validate(d).ok)
      .map(d=>[d.id,d.name]),r.human.id)}</select></label>`
      : `<div><small>Registered deck</small><strong>${mana(r.human.colors)}${esc(r.human.name)}</strong></div>`;
    const field = r.opponents.map((d,i) => {
      const [art] = previews(d);
      const current = !ready && !done && i === r.wins;
      const results = r.results.filter(x=>x.round===i+1);
      const status = i < r.wins ? 'Won' : current ? (checkpoint ? 'Sideboard' : retry ? 'Retry' : 'Up next') :
        r.phase==='lost' && i===r.wins ? 'Lost' : 'View list';
      const scores = results.slice(-2).map(x=>x.result==='draw'?'Draw':x.wins+'–'+x.losses).join(' / ');
      return `<li><button type="button" data-std="scout:${i}" class="art-${skin(d)} ${i<r.wins?'cleared':''}"
          ${current?'aria-current="step"':''}>
          <span class="std-run-art">${art?`<img alt="" src="${esc(art)}">`:''}<b>0${i+1}</b></span>
          <span class="std-run-deck"><small>${mana(d.colors)}${esc(cap(d.standardArchetype))}</small>
            <strong>${esc(d.name)}</strong></span>
          <span class="std-run-status">${status} ${scores ? '<b>'+scores+'</b>' : U.icon('arrow')}</span>
        </button></li>`;
    }).join('');
    const archive = history.length ? `<details class="std-run-archive"><summary>Recent runs · ${history.filter(x=>x.wins===5).length} of ${history.length} won</summary>
      <div class="std-scroll"><table><thead><tr><th>Deck</th><th>Result</th><th>Match</th><th>Finished</th></tr></thead>
      <tbody>${history.map(x=>`<tr><td>${esc(x.name)}</td><td>${x.wins===5?U.icon('crown')+' ':''}${x.wins}–${x.losses}</td>
        <td>${cap(x.difficulty)} · Bo${x.bestOf}</td><td>${esc(new Date(x.finishedAt).toLocaleDateString())}</td></tr>`).join('')}</tbody></table></div></details>` : '';
    view('gauntlet', `<section class="std-run-hero ${r.phase}">
        <small>${U.icon('crown')}${label}</small><h1>${heading}</h1>
        <p>${tip}</p>${score}
        ${btn(done?'new-run':'run-play', action + ' &nbsp; →','std-primary')}
      </section>
      <section class="std-run-registration">
        ${player}
        <div class="std-tools">${btn('registered','View list') + btn('practice:run','Practice hand')}</div>
        ${ready ? `<div><small>Match</small>${preference('bestOf',modes)}</div>
        <div><small>AI difficulty</small>${preference('difficulty',difficulty)}</div>` :
        done ? btn('stats','Matchups') : btn('abandon','Abandon run','std-abandon')}
      </section>
      <div class="std-run-heading"><h2 id="std-rival-title">Your rivals</h2>
        ${ready ? btn('shuffle-rivals','Shuffle rivals') : '<small>Select a deck to scout it</small>'}</div>
      <ol class="std-rivals" aria-labelledby="std-rival-title">${field}</ol>
      <p class="std-run-note">${done ? 'Select a rival for scores and turns. Matchups includes every completed match.' :
        (ready ? 'Your deck and settings lock when you start. ' : '') + 'Retry the same rival after a draw or your first loss. This browser saves each finished game. Leaving mid-game restarts that game.'}</p>
      ${archive}`);
    if (ready) get('#std-run-deck').onchange = event => {
      state.selection[0] = event.target.value;
      gauntlet(true,r.opponents);
      get('#std-run-deck')?.focus({preventScroll:true});
    };
    if (invalid) notify('The last run could not be restored. Its data or decks are no longer valid. Starting a run will replace it.');
  }

  function playRound() {
    const r = state.run;
    if (state.preview) {
      r.startedAt = Date.now();
      store.enter(state.owner,r);
      const {selection,bestOf,difficulty} = state;
      U.writePreference(local('setup',state.owner), {selection,bestOf,difficulty});
      gauntlet();
    } else store.current(state.owner,r);
    const m = state.match = G.match(r);
    m.owner = state.owner;
    if (m.phase === 'sideboard') return edit(m.decks[0],true);
    chooseFirst();
  }

  function matchups() {
    const records = games();
    const players = new Map(records.map(row=>[row.decks[0].id,row.decks[0].name]));
    view('stats',`<section class="std-title"><div><small>STANDARD &nbsp; / &nbsp; ON THIS DEVICE</small><h1>Matchups</h1></div>${btn('back','Play a match','std-primary')}</section>
      <div class="std-tools"><select id="std-player" aria-label="Your deck">${opts([['','All your decks'],...players])}</select>
      <select id="std-mode" aria-label="Match length">${opts([['','All matches'],...modes])}</select>
      <select id="std-level" aria-label="Difficulty">${opts([['','All difficulties'],...difficulty])}</select></div>
      <div class="std-summary"></div><div class="std-scroll"></div>
      <p>Results show wins, losses and draws from your last 1,000 completed matches. Changes to a saved deck keep its history.</p>`);
    function render() {
      const data = M.stats(records,get('#std-player').value, Number(get('#std-mode').value), get('#std-level').value);
      const total = key => data.reduce((sum,row)=>sum+row[key],0);
      const rate = (n,m) => m ? Math.round(100*n/m) + '%' : '—';
      get('.std-summary').textContent = total('matches') + (total('matches') === 1 ? ' match · ' : ' matches · ') + total('win') + ' won · ' + rate(total('win'), total('matches')) + ' win rate';
      get('.std-scroll').innerHTML = data.length ? `<table><thead><tr><th>Your deck</th><th>AI deck</th><th>Matches</th><th>Games</th><th>Win rate</th></tr></thead>
        <tbody>${data.map(r=>`<tr><td>${esc(r.human)}</td><td>${esc(r.bot)}</td><td>${r.win}–${r.loss}–${r.draw}</td>
        <td>${r.gamesWon}–${r.gamesLost}–${r.gamesDrawn}</td><td>${rate(r.win,r.matches)}</td></tr>`).join('')}</tbody></table>`:
        '<p>Complete a match to see how your deck performs against each opponent.</p>';
    }
    for (const select of root().querySelectorAll('select')) select.onchange = render;
    render();
  }

  function start() {
    if (!pick(0) || !pick(1)) return notify('Choose two legal decks first.');
    const {selection,bestOf,difficulty} = state;
    U.writePreference(local('setup',state.owner), {selection,bestOf,difficulty});
    state.match = M.create({human:pick(0), opponent:pick(1), bestOf, difficulty});
    state.match.owner = state.owner;
    chooseFirst();
  }
  function chooseFirst() {
    const m = state.match;
    const first = !m.games.length;
    const draw = !first && m.games.at(-1).winner === null;
    const win = m.chooser === 0;
    const reason = first ? (win?'You won the toss':'The AI won the toss')
      : draw ? 'The last game was a draw' : win ? 'You choose this game' : 'The AI chooses this game';
    const d = modal(reason,`<p>Game ${m.games.length+1} · ${win?'Choose whether to play first or draw first.':'The AI plays first. You draw first.'}</p>
      <div class="std-tools">${win ? btn('play','Play first','std-primary') + btn('draw','Draw first') : btn('draw','Start game','std-primary')}</div>`);
    if (!first) {
      d.querySelector('[data-std="close"]').remove();
      d.oncancel = event => event.preventDefault();
    }
  }
  function begin(play) {
    const match = state.match;
    if (match.gauntletId) {
      try {
        store.current(state.owner,state.run);
        match.gauntletSeed = G.gameSeed(state.run);
      } catch (error) {
        gauntlet();
        return notify(error.message);
      }
    }
    const first = M.begin(match,play);
    get('dialog[open]')?.close();
    try {
      U.startStandardGame(match, first);
    } catch (error) {
      retireTable();
      root().style.display = 'block';
      document.querySelector('#game').style.display = 'none';
      document.body.classList.remove('game-active');
      match.phase = match.games.length ? 'sideboard' : 'ready';
      throw error;
    }
  }
  function saveResult(m) {
    if (m.gauntletId) {
      try {
        state.run = store.record(m);
        m.saveError = '';
      } catch (error) {
        m.saveError = error.message;
        return;
      }
    }
    const entry = M.record(m);
    if (entry) {
      const history = [entry,...rows('matches',m.owner).filter(x=>x.id!==entry.id)].slice(0,1000);
      m.saved = U.writePreference(local('matches',m.owner),history);
    }
  }
  U.finishStandardGame = function (ui) {
    const m = ui.standardMatch;
    const winner = ui.game.winner;
    if (M.finish(m, winner ? Number(winner !== ui.me) : null, ui.game.turnNo)) saveResult(m);
  };
  U.concedeStandardGame = async ui => {
    if (!ui.standardMatch || ui.game.gameOver || window._ui !== ui) return;
    // The original decision is never resolved. The retired table cannot
    // process a move in the following game.
    ui.pending = ui.react = ui.sheet = ui.playerSheet = null;
    ui.game._resolutionRecap = null;
    await ui.game.playerLoses(ui.me, 'conceded');
    ui.render();
  };
  U.standardRecap = function (ui, head, actions) {
    const m = ui.standardMatch;
    if (m.phase === 'playing') U.finishStandardGame(ui);
    const done = m.phase === 'complete';
    const [a,b] = m.scores;
    const run = m.gauntletId && state.run;
    const title = run ? 'GAUNTLET ' + m.round + '/5' : 'STANDARD';
    head.querySelector('.recaptitle span').textContent = title + ' · GAME ' + m.games.length + ' · YOU ' + a + ' – ' + b + ' AI';
    head.querySelector('.gameover').textContent = done
      ? a === b ? 'Match drawn' : a > b ? 'You won the match' : 'AI won the match'
      : !ui.game.winner ? 'Game drawn' : ui.game.winner === ui.me ? 'You won this game' : 'AI won this game';
    const progress = run && done ? (run.phase === 'won' ? 'Cup won' : run.phase === 'lost' ? 'Run over'
      : (a>b?'Next':'Retry') + ' · ' + run.opponents[run.wins].name) + ' · ' + run.wins + '–' + run.losses : '';
    head.querySelector('.recaptitle p').textContent = m.saveError || (progress ? progress + '   /   ' : '') + m.games.map((g,i) =>
      'G' + (i+1) + ' ' + (g.winner === null ? 'Draw' : g.winner ? 'Loss' : 'Win') + ' · ' + g.turns + (g.turns===1 ? ' turn' : ' turns')).join('   /   ')
      + (m.saved === false ? ' · Could not save to Matchups' : '');
    const action = (title,callback,leaveTable = true) => {
      const button = document.createElement('button');
      button.className = actions.children.length ? 'pbtn' : 'pbtn primary';
      button.textContent = title;
      button.onclick = () => {
        if (ui !== window._ui) return;
        if (!leaveTable) return callback();
        retireTable();
        if (active()) callback();
        else void U.showStandard();
      };
      actions.append(button);
    };
    if (m.saveError) {
      action('Retry save', () => {
        if (!m.saveError) return;
        saveResult(m);
        ui.render();
      }, false);
      action('Back to Gauntlet', () => gauntlet());
    } else if (run) {
      if (!done) action('Sideboard for game '+(m.games.length+1), () => edit(m.decks[0],true));
      action(done && run.phase !== 'active' ? 'Run results' : 'Back to Gauntlet', () => gauntlet());
    } else if (done) {
      action('Rematch', () => { lobby(); start(); });
      action('Matchups',matchups);
    } else action('Sideboard for game '+(m.games.length+1), () => edit(m.decks[0],true));
    action('Standard decks',lobby);
  };

  function dispatch(code) {
    const [act,...rest] = code.split(':');
    const arg = rest.join(':'), id = Number(arg);
    const e = state.editor;
    if (['back','home','build','stats','gauntlet'].includes(act)) {
      if (e?.boarding && state.match?.gauntletId) {
        if (e.dirty && !confirm('Discard these swaps? You can resume at the sideboard.')) return;
      } else if (e?.boarding && !confirm('Leave this unfinished match? It will not count in your results.')) return;
      if (!e?.boarding && e?.dirty && !confirm('Discard unsaved changes?')) return;
      state.editor = null;
    }
    switch (act) {
      case 'home': return goHome();
      case 'back': return lobby();
      case 'gauntlet': return gauntlet();
      case 'new-run': return gauntlet(true);
      case 'shuffle-rivals':
        gauntlet(true);
        return get('[data-std="shuffle-rivals"]')?.focus({preventScroll:true});
      case 'abandon':
        if (!confirm('Abandon this Gauntlet? You will lose this run. Completed matches stay in Matchups.')) return;
        store.abandon(state.owner,state.run);
        return gauntlet();
      case 'registered': return showList(state.run.human);
      case 'scout': return showList(state.run.opponents[id]);
      case 'run-play': return playRound();
      case 'practice':
        return U.StandardHands.open(arg === 'editor' ? e.d : arg === 'run' ? state.run.human : state.inspected, {esc});
      case 'stats': return matchups();
      case 'build': return edit();
      case 'edit': return edit(decks()[id]);
      case 'customize': return edit(state.inspected);
      case 'save': return save();
      case 'delete': {
        const deck = state.lists[id];
        if (!deck || !confirm('Delete '+deck.name+' from this device?')) return;
        const lists = state.lists.filter(x=>x.id!==deck.id);
        write('decks',state.owner,lists);
        state.lists = lists;
        state.selection = state.selection.map(s => s === deck.id ? state.presets[0]?.id : s);
        return renderChoices();
      }
      case 'import': return showImport();
      case 'images': return showImages();
      case 'clear-images':
        if (confirm('Remove all custom Standard images for this profile from this browser?'))
          U.StandardImages.clear(state.owner).then(showImages, error => notify(error.message));
        return;
      case 'parse': return parseList();
      case 'export': state.inspected = e.d; return copyList();
      case 'copy': return copyList();
      case 'seat': state.seat = id; return renderChoices();
      case 'reset-filters':
        state.filter = state.style = state.color = state.source = '';
        return lobby();
      case 'use-list':
        get('dialog[open]').close();
        state.seat = id;
        return pickDeck(state.inspected);
      case 'pick': return pickDeck(decks()[id]);
      case 'random': {
        const pool = state.presets.filter(d => d.id !== state.selection[id]);
        state.seat = id;
        return pickDeck(pool[Math.floor(Math.random()*pool.length)]);
      }
      case 'list': return showList(decks()[id]);
      case 'inspect': return showList(pick(id),id);
      case 'card': return cardDetails(arg);
      case 'bestOf':
      case 'difficulty': {
        state[act] = act === 'difficulty' ? arg : id;
        if (state.view === 'gauntlet' && state.preview) state.run[act] = state[act];
        for (const option of root().querySelectorAll('[data-std^="'+act+':"]')) {
          option.classList.toggle('on',option.dataset.std===code);
          option.setAttribute('aria-pressed',String(option.dataset.std===code));
        }
        return;
      }
      case 'start': return start();
      case 'play':
      case 'draw': return begin(act==='play');
      case 'legality': return modal('Standard card pool',`<p>Tabletop legalities from Scryfall · ${esc(catalog().updatedAt.slice(0,10))}. Use at least 60 cards, up to 15 sideboard cards, and at most four copies across both lists unless a card allows more.</p>
        <h3>Banned cards</h3><ul>${catalog().banned.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>
        ${catalog().missing.length ? '<p>Unavailable in this version: '+esc(catalog().missing.join(', '))+'</p>':''}
        <p>Simulator rules support varies by card. The newest cards use text faces.</p>`);
      case 'close': return get('dialog[open]')?.close();
      case 'more':
      case 'prev': e.page += act === 'more' ? 1 : -1; return showResults();
      case 'add': case 'side': case 'sub-main': case 'sub-side': case 'move-main': case 'move-side': return updatePile(act,arg);
      case 'suggest': return suggestSwaps();
      case 'apply-swaps': return applySwaps();
      case 'reset':
        if (!e.beforeProposal) return edit(state.match.decks[0],true);
        Object.assign(e,e.beforeProposal);
        delete e.beforeProposal;
        get('[data-std="reset"]').textContent = 'Undo swaps';
        return renderPiles();
      case 'next': M.board(state.match,e.d); return chooseFirst();
    }
  }
})(MTG);

// Offline card faces display engine data when the supplied local collection
// has no illustration. The full rules summary remains in the card inspector.
(function (U) {
  const faces = new Map();
  function wrap(text,width) {
    const lines = [];
    for (const word of (text || '').split(/\s+/)) {
      if (!lines.length || lines.at(-1).length + word.length >= width) lines.push(word);
      else lines[lines.length-1] += ' ' + word;
    }
    return lines;
  }
  const escape = value => String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  U.standardTextFace = (name, requested = name) => {
    const main = U.DEFS[name], metadata = U.CARD_CATALOG[name];
    const face = main.oracleFaces?.faces.find(entry => entry.def.name === requested);
    const key = face ? name + '\n' + face.key : name;
    if (faces.has(key)) return faces.get(key);
    const d = face?.def || main;
    // Alternate printings can refer to themselves by a different rules name.
    const alias = U.CARD_IMAGE_MISSING?.includes(name)
      && U.DECK_CARD_ALIASES?.cards?.find(row => row.aliases.includes(name));
    const title = wrap(face ? requested : name,20);
    const colors = U.cardColorIdentity(d);
    const footer = [metadata.set?.toUpperCase(),metadata.collectorNumber,
      metadata.standardImportEligible ? 'BETA' : 'OFFLINE'].filter(Boolean).join(' · ');
    const theme = ({W:'#e8d6ae',U:'#73cafa',B:'#b6a3ee',G:'#80e0a3',R:'#ff997b'})[colors[0]] || '#9ebcd6';
    const text = (rows,y,size,max) => rows.slice(0,max).map((row,i) =>
      `<text x="25" y="${y+i*(size+4)}" font-size="${size}">${escape(row)}${rows.length>max && i===max-1?'…':''}</text>`).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 502" width="360" height="502">
      <rect width="360" height="502" rx="20" fill="#0d1627"/>
      <rect x="8" y="8" width="344" height="486" rx="15" fill="none" stroke="${theme}" stroke-width="4"/>
      <g font-family="Arial,sans-serif" fill="#f4f1ed">
        <g font-weight="bold">${text(title,47,25,3)}</g>
        ${alias && title.length<3 ? text(['Rules name · '+alias.name],104,16,1) : ''}
        <g fill="${theme}">${text([d.cost || ''],139,22,1)}
        ${text(wrap((!face && metadata.typeLine) || d.types.join(' '),30),170,18,2)}</g>
        <path d="M24 210H336" stroke="${theme}" opacity=".65"/>
        ${text((d.oracle || '').split(/\r?\n/).flatMap(line => wrap(line,29)),240,19,9)}
        <text x="25" y="471" fill="${theme}" font-size="16">${escape(footer)}</text>
        <text x="332" y="471" text-anchor="end" font-size="24" font-weight="bold">${d.power!=null?escape(d.power+'/'+d.toughness):''}</text>
      </g></svg>`;
    const url = 'data:image/svg+xml,' + encodeURIComponent(svg).replaceAll("'",'%27');
    faces.set(key,url);
    return url;
  };
  // An illustration lookup can identify a card in a player's hand. Use the
  // printed text we already ship on private tables and in the offline app.
  const mode = globalThis.document?.querySelector?.('meta[name="mtg-build"]')?.content;
  if (mode === 'local-live' || mode === 'ios-offline') {
    U.offlineCardFace = (name, requested) => U.DEFS?.[name] && U.CARD_CATALOG?.[name]
      ? U.standardTextFace(name, requested) : U.CARD_IMAGE_PLACEHOLDER;
  }
})(MTG);
