// The editor works on copies. The only route from a draft to a table is
// through the regular Commander validator, including the supplemental list.
'use strict';
(function (U) {
  if (typeof document === 'undefined') return;
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  function button(text, action, cls = '') {
    const el = make('button', cls, text);
    el.type = 'button';
    el.onclick = action;
    return el;
  }
  function picture(name, large = false) {
    const img = make('img');
    img.alt = '';
    img.loading = 'lazy';
    img.src = U.cardImageURL(name, large ? undefined : 'art');
    img.onerror = () => {
      img.onerror = null;
      const def = U.DEFS[name];
      if (!large || !def) { img.src = U.cardBackURL(); return; }
      // A remote printing may be unavailable offline. Keep a practice hand
      // readable even without art, using the same local text as the inspector.
      const face = make('span','wk-text-face');
      face.append(make('strong','',def.cost || def.types.join(' ')),make('b','',name),
        make('small','',def.types.join(' ')),make('span','',def.oracle || ''));
      if (def.power != null) face.append(make('strong','',def.power + '/' + def.toughness));
      img.replaceWith(face);
    };
    return img;
  }
  function sheet(title, fill) {
    const dialog = make('dialog', 'wk-sheet');
    dialog.setAttribute('aria-label', title);
    const head = make('header');
    const close = () => dialog.close();
    head.append(make('h3', '', title), button('Close', close));
    dialog.append(head);
    fill(dialog, close);
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
    return dialog;
  }
  function inspect(name, reason) {
    const def = U.DEFS[name];
    sheet(name, dialog => {
      const body = make('div', 'wk-preview'), copy = make('div');
      copy.append(make('strong', '', [def.cost, ...def.types, ...(def.subtypes || [])].filter(Boolean).join(' ')),
        make('p', '', def.oracle || 'No printed rules text.'));
      if (reason) copy.append(make('p', 'wk-note', reason));
      body.append(picture(name, true), copy);
      dialog.append(body);
    });
  }

  U.openWorkshop = async function ({ draft = false, deck, commanders, onPod, trigger }) {
    if (document.querySelector('.wk-root,.wk-load')) return;
    const loader = make('dialog', 'wk-sheet wk-load');
    loader.setAttribute('aria-label', 'Loading card catalog');
    const progress = make('div', 'wk-catalog', 'Opening the full card catalog…');
    loader.append(progress, button('Cancel', () => loader.close()));
    document.body.append(loader);
    loader.onclose = () => loader.remove();
    loader.showModal();
    try {
      await globalThis.MTGAccount?.whenReady?.();
      if (!loader.open) return;
      for (;;) {
        try {
          await U.CatalogTransfer.withProgress(progress);
          break;
        } catch (error) {
          if (!loader.open) return;
          if (!error.catalogRetry) throw error;
          progress.textContent = error.message;
          const retry = button('Try again');
          loader.insertBefore(retry, loader.querySelector('button'));
          const again = await new Promise(resolve => {
            const cancel = () => resolve(false);
            loader.addEventListener('close', cancel, {once:true});
            retry.onclick = () => {
              loader.removeEventListener('close', cancel);
              resolve(true);
            };
            retry.focus();
          });
          if (!again || !loader.open) return;
          retry.remove();
          progress.textContent = 'Opening the full card catalog…';
        }
      }
      if (!loader.open || trigger && !trigger.isConnected) { loader.close(); return; }
      const storage = U.workshopStorage();
      const launch = validations => {
        storage.guard();
        onPod(U.workshopPod(validations));
      };
      loader.close();
      if (draft) {
        U.openSoloDraft({ onFinish: launch, onSave: storage.save, onClose: () => trigger?.focus() });
      } else editor({deck, commanders, storage, launch, trigger});
    } catch (error) {
      if (!loader.open && loader.isConnected) {
        sheet('Could not open the workshop', dialog => dialog.append(make('p', '', error.message)));
      } else if (loader.open) {
        progress.textContent = error.message || 'Unable to load the full card catalog.';
        loader.querySelector('button').textContent = 'Close';
      }
    }
  };

  function editor({deck: source, commanders, storage, launch, trigger}) {
    const W = U.deckWorkshop;
    const modal = make('dialog', 'wk-root');
    modal.setAttribute('aria-labelledby','wk-title');
    modal.innerHTML =
      '<header class="wk-top"><div><small>SOLO · ON THIS DEVICE</small><h2 id="wk-title">Deck builder</h2></div>' +
      '<div class="wk-tools"><button class="wk-new" aria-label="New deck">New<span> deck</span></button><button class="wk-open" aria-label="Open deck">Open<span> deck</span></button>' +
      '<button class="wk-undo" aria-label="Undo edit" title="Undo (Ctrl+Z)"><span>Undo</span></button><button class="wk-redo" aria-label="Redo edit" title="Redo (Ctrl+Shift+Z)"><span>Redo</span></button>' +
      '<button class="wk-close" aria-label="Close deck builder">×</button></div></header>' +
      '<div class="wk-body"><section class="wk-browse"><h3></h3><div class="wk-filters">' +
      '<input type="search" placeholder="Card name or subtype" aria-label="Search cards" autocomplete="off" maxlength="100">' +
      '<select aria-label="Search in" class="wk-scope"><option value="">Name</option><option value="rules">Rules</option></select>' +
      '<select aria-label="Card role" class="wk-role"><option value="">Any role</option></select>' +
      '<select aria-label="Card type" class="wk-type"><option value="">Any type</option></select>' +
      '<select aria-label="Card color" class="wk-color"><option value="">All colors</option></select>' +
      '<select aria-label="Mana value" class="wk-mana"><option value="">Any cost</option></select></div>' +
      '<div class="wk-browse-note"></div><div class="wk-results"></div></section>' +
      '<section class="wk-deck"><div class="wk-overview"></div>' +
      '<div class="wk-within" hidden><input type="search" placeholder="Find in deck" aria-label="Find in deck" maxlength="100">' +
      '<select aria-label="Filter decklist"><option value="">All cards</option><option value="pinned">Pinned cards</option></select>' +
      '<button type="button" class="wk-clear" hidden>Clear</button></div><div class="wk-list"></div></section></div>' +
      '<footer><div class="wk-info" role="status"></div><div class="wk-buttons">' +
      '<button class="wk-tab"></button><button class="wk-sample">Sample hand</button><button class="wk-save">Save locally</button>' +
      '<button class="wk-play wk-go">Build pod →</button></div></footer>';
    const $ = selector => modal.querySelector(selector);
    const search = $('input'), role = $('.wk-role'), type = $('.wk-type'), color = $('.wk-color');
    const scope = $('.wk-scope'), mana = $('.wk-mana');
    const within = $('.wk-within'), find = $('.wk-within input'), filter = $('.wk-within select');
    const results = $('.wk-results'), overview = $('.wk-overview'), list = $('.wk-list');
    const info = $('.wk-info'), note = $('.wk-browse-note');
    for (const r of W.roles) {
      role.add(new Option(r, r));
      filter.add(new Option(r,r));
    }
    for (let n=0;n<=7;n++) {
      const label = 'MV ' + n + (n === 7 ? '+' : '');
      mana.add(new Option(label,n));
      filter.add(new Option(label,n));
    }
    for (const t of ['Creature','Land','Artifact','Enchantment','Instant','Sorcery','Planeswalker','Battle']) type.add(new Option(t, t));
    for (const [key, text] of Object.entries({ W:'White',U:'Blue',B:'Black',R:'Red',G:'Green',C:'Colorless' })) color.add(new Option(text,key));
    let deck = { name:'', cards:[], commanders:[] };
    let strategy = 'Balanced', bracket = 3, swap = '', partner = false, limit = 32;
    let hand = [], page = 'browse', busy = false;
    const draftId = () => globalThis.crypto?.randomUUID?.() || 'draft-' + Date.now() + '-' + Math.random();
    let id = draftId(), pinned = new Set();
    const history = [], future = [];
    function status(text, warn = false) {
      info.textContent = text;
      info.classList.toggle('wk-warning', warn);
    }
    function snapshot() { return {id, deck, strategy, bracket, pins:[...pinned]}; }
    function persist() {
      try { storage.writeDraft(snapshot()); }
      catch (err) { status(err.message, true); }
    }
    function remember() {
      history.push(structuredClone(snapshot()));
      if (history.length > 24) history.shift();
      future.length = 0;
      updateHistory();
    }
    function updateHistory() {
      $('.wk-undo').disabled = !history.length;
      $('.wk-redo').disabled = !future.length;
    }
    function rewind(from,to) {
      if (busy || !from.length) return;
      const current = structuredClone(snapshot());
      try {
        restore(from.at(-1));
        to.push(current);
        persist();
      } catch (err) { status(err.message,true); }
      from.pop();
      updateHistory();
    }
    function resetSearch() {
      swap = ''; partner = false; limit = 32;
      search.value = role.value = type.value = color.value = scope.value = mana.value = '';
      search.placeholder = 'Card name or subtype';
      results.scrollTop = 0;
    }
    function switchPage(target) {
      page = target;
      modal.dataset.page = page;
      $('.wk-tab').textContent = page === 'browse' ? (deck.commanders.length ? 'Decklist' : 'Preview') : 'Find cards';
    }
    function restore(value) {
      if (!value?.deck || typeof value.deck.name !== 'string' || !Array.isArray(value.deck.commanders) ||
          value.deck.commanders.length > 2 || !Array.isArray(value.deck.cards) ||
          !value.deck.cards.every(r => r && Object.hasOwn(U.DEFS,r.name) && Number.isInteger(r.n) && r.n > 0 && r.n <= 100) ||
          !value.deck.commanders.every(name => value.deck.cards.some(c => c.name === name))) throw new Error('Unable to open this draft.');
      if (value.id !== id) { find.value = filter.value = ''; list.scrollTop = 0; }
      id = value.id || draftId();
      deck = value.deck;
      pinned = new Set(Array.isArray(value.pins) ? value.pins.filter(name =>
        deck.cards.some(c => c.name === name) && !deck.commanders.includes(name)) : []);
      strategy = W.strategies.includes(value.strategy) ? value.strategy : 'Balanced';
      bracket = [2,3,4,5].includes(value.bracket) ? value.bracket : 3;
      resetSearch();
      switchPage(deck.commanders.length ? 'list' : 'browse');
      refresh();
    }
    function openCopy(base, leaders) {
      const copy = W.copy(base, leaders);
      copy.name = U.availableImportedDeckName((base.name.slice(0,70) + ' · Copy'));
      restore({deck:copy, bracket:U.deckTableReport(copy).minimum});
    }
    function library() {
      let records;
      try { records = storage.records(); } catch (e) { return status(e.message, true); }
      const drafts = storage.drafts().filter(item => item.id !== id && item.deck.cards.length);
      sheet('Open deck', (dialog, close) => {
        const filter = make('input'), shelf = make('div','wk-shelf');
        filter.type = 'search'; filter.placeholder = 'Find a draft, deck or commander'; filter.setAttribute('aria-label',filter.placeholder);
        dialog.append(filter, shelf);
        const saved = [...records];
        if (!storage.guest) for (const item of U.getImportedDeckLibrary().entries) {
          if (item.ready && item.record) saved.push(item.record);
        }
        const options = saved.concat(Object.values(U.DECKS).filter(d => !d.custom));
        function draw() {
          shelf.replaceChildren();
          const query = U.deckSearchText(filter.value);
          let recent = false, copies = false;
          for (const snapshot of drafts) {
            const {name,commanders,cards} = snapshot.deck;
            if (!U.deckSearchText([name,...commanders].join(' ')).includes(query)) continue;
            if (!recent) shelf.append(make('h4','','Resume a recent draft'));
            recent = true;
            const row = make('div');
            const resume = button('', () => {
              try { remember(); restore(snapshot); persist(); close(); }
              catch (error) { status(error.message,true); close(); }
            },'wk-resume');
            resume.append(make('b','',name || 'Untitled deck'),make('small','',
              cards.reduce((total,c) => total + (c?.n || 0),0) + ' cards · ' + commanders.join(' + ')));
            row.append(resume);
            shelf.append(row);
          }
          for (const item of options) {
            const leaders = item.commanders?.length ? item.commanders : U.defaultCommanders(item, U.DEFS);
            if (!U.deckSearchText([item.name,...leaders].join(' ')).includes(query)) continue;
            if (!copies) shelf.append(make('h4','','Open a copy'));
            copies = true;
            const row = make('div');
            const pick = button('', () => {
              try {
                remember(); openCopy(item,leaders); persist(); close();
              } catch (err) { status(err.message, true); close(); }
            });
            pick.append(make('b','',item.name),make('small','', (item.id ? 'Saved · ' : '') + leaders.join(' + ')));
            row.append(pick);
            if (!storage.guest && records.includes(item)) {
              const remove = button('Remove', () => {
                if (remove.textContent !== 'Confirm') { remove.textContent = 'Confirm'; return; }
                try { storage.remove(item); options.splice(options.indexOf(item),1); draw(); }
                catch (error) { remove.textContent = error.message; }
              });
              row.append(remove);
            }
            shelf.append(row);
          }
          if (!shelf.children.length) shelf.append(make('p','','No decks match that search.'));
        }
        filter.oninput = draw; draw();
      });
    }
    function modify(name, delta) {
      const row = deck.cards.find(c => c.name === name);
      if (row) row.n += delta;
      else if (delta > 0) deck.cards.push({name, n:delta, section:'Main'});
      deck.cards = deck.cards.filter(c => c.n > 0);
      if (!deck.cards.some(c => c.name === name)) pinned.delete(name);
      if (deck.reasons && !deck.cards.some(c => c.name === name)) delete deck.reasons[name];
    }
    function finishEdit() {
      refresh();
      persist();
    }
    function choose(row) {
      if (busy) return;
      remember();
      if (partner || !deck.commanders.length) {
        deck.commanders.push(row.name);
        pinned.delete(row.name);
        if (!deck.cards.some(c => c.name === row.name)) modify(row.name,1);
        deck.cards.find(c => c.name === row.name).section = 'Commander';
        deck.name ||= row.name.split(',')[0] + ' · Solo';
        resetSearch();
        switchPage('list');
      } else {
        const removed = swap;
        if (swap) modify(swap,-1);
        modify(row.name,1);
        if (row.reason) (deck.reasons ||= {})[row.name] = row.reason;
        if (removed) { resetSearch(); switchPage('list'); }
      }
      finishEdit();
    }
    function startSwap(name) {
      resetSearch(); swap = name; switchPage('browse'); renderResults();
      search.focus();
    }
    let spotlight;
    function previewLeader(row) {
      if (deck.commanders.length || row === spotlight && overview.children.length) return;
      spotlight = row;
      overview.replaceChildren();
      if (!row) {
        overview.append(make('h3','','Find your commander'),make('p','','Adjust your filters or start with a deck you already know.'),
          button('Open deck',library));
        return;
      }
      const panel = make('article','wk-spotlight');
      const art = button('', () => inspect(row.name),'wk-banner');
      art.setAttribute('aria-label','Inspect ' + row.name);
      art.append(picture(row.name));
      const copy = make('div');
      copy.append(make('small','','COMMANDER PREVIEW'), make('h3','',row.name),
        make('strong','',[row.def.cost, ...row.types, ...(row.def.subtypes || [])].filter(Boolean).join(' ')));
      const rules = make('p','',row.def.oracle || 'No printed rules text.');
      const pick = button('Choose commander',() => choose(row),'wk-go');
      const actions = make('div','wk-basics');
      actions.append(pick);
      const base = Object.values(U.DECKS).find(d => !d.custom && d.commander === row.name);
      if (base) {
        actions.append(button('Edit ' + base.name, () => {
          remember(); openCopy(base,U.defaultCommanders(base,U.DEFS)); persist();
        }));
      }
      copy.append(actions,rules);
      panel.append(art,copy);
      overview.append(panel);
      overview.scrollTop = 0;
    }
    function cardRow(row, detail, action, label) {
      const line = make('div','wk-card');
      if (!deck.commanders.length) {
        line.onpointerenter = event => { if (event.pointerType === 'mouse') previewLeader(row); };
        line.onfocusin = () => previewLeader(row);
      }
      const view = button('', () => inspect(row.name, detail), 'wk-card-view');
      const text = make('span');
      text.append(make('b','',row.name),make('small','',detail));
      view.append(picture(row.name),text);
      const pick = button(label,action,'wk-add');
      pick.setAttribute('aria-label',label + ' ' + row.name);
      line.append(view, pick);
      return line;
    }
    const oracle = new WeakMap();
    let lastQuery, lastMatches;
    const inBin = (card, value) => !card.types.includes('Land') && Math.min(7, Math.floor(card.mv)) === Number(value);
    function renderResults() {
      const commander = !deck.commanders.length || partner;
      const filtered = search.value || role.value || type.value || color.value || mana.value;
      const suggesting = !!swap && !filtered;
      $('.wk-browse h3').textContent = partner ? 'Choose a partner' : commander ? 'Choose a commander' :
        swap ? 'Replace ' + swap : 'Find cards';
      note.replaceChildren();
      if (swap || partner) note.append(button('Cancel', () => { resetSearch(); switchPage('list'); renderResults(); }));
      if (filtered) note.append(button('Clear filters', () => {
        const current = {swap,partner}; resetSearch(); swap = current.swap; partner = current.partner;
        renderResults(); search.focus();
      }));
      const query = search.value.trim();
      const opts = {query:scope.value ? '' : query,role:role.value,type:type.value,commanders:deck.commanders,commander,
        auxiliaryV87:deck.auxiliaryV87,limit:Infinity};
      const signature = JSON.stringify(opts);
      if (!suggesting && signature !== lastQuery) {
        lastMatches = W.search(opts);
        lastQuery = signature;
      }
      let matches = suggesting ? W.suggest(deck,{out:swap,bracket,strategy,limit:24}) : lastMatches;
      if (color.value) matches = matches.filter(c => color.value === 'C' ? !c.colors.length : c.colors.includes(color.value));
      if (mana.value) matches = matches.filter(c => inBin(c,mana.value));
      if (scope.value && query) {
        const phrase = U.deckSearchText(query);
        matches = matches.filter(c => {
          if (!oracle.has(c)) oracle.set(c,U.deckSearchText(c.def.oracle));
          return oracle.get(c).includes(phrase);
        });
      }
      if (!commander) {
        const taken = new Map(deck.cards.map(r => [W.card(r.name)?.name || r.name,r.n]));
        matches = matches.filter(c => !taken.has(c.name) || (c.name !== swap &&
          !deck.commanders.includes(c.name) && taken.get(c.name) < Math.min(100, U.deckCopyLimit(c.def))));
      }
      note.append(make('small','',suggesting ? 'Suggested swaps · Search to choose another card' :
        matches.length.toLocaleString('en-US') + (commander ? ' choices' : ' in your colors')));
      const top = results.scrollTop;
      results.replaceChildren();
      const add = c => {
        const detail = c.reason || [c.def.cost, c.types.join(' '),c.roles.filter(r => r !== 'Land' && r !== 'Creatures').slice(0,2).join(' · ')].filter(Boolean).join(' · ');
        results.append(cardRow(c,detail,() => choose(c),commander ? 'Choose' : swap ? 'Swap' : 'Add'));
      };
      if (!deck.commanders.length) previewLeader(matches[0]);
      if (!commander && !swap && !filtered) {
        const basics = matches.filter(c => c.basic && ['Plains','Island','Swamp','Mountain','Forest','Wastes'].includes(c.name));
        if (basics.length) {
          const bar = make('div','wk-basics');
          for (const c of basics) bar.append(button('+ ' + c.name, () => choose(c)));
          results.append(bar);
        }
      }
      for (const row of matches.slice(0,limit)) add(row);
      if (!matches.length) results.append(make('p','','No matches. Try a different name or filter.'));
      if (matches.length > limit) results.append(button('Show more', () => { limit += 40; renderResults(); },'wk-more'));
      results.scrollTop = top;
    }
    function drawList() {
      const top = list.scrollTop;
      list.replaceChildren();
      within.hidden = list.hidden = !deck.commanders.length;
      if (list.hidden) return;
      const group = row => U.DEFS[row.name].types.includes('Land') ? 2 : U.DEFS[row.name].types.includes('Creature') ? 0 : 1;
      const term = U.deckSearchText(find.value);
      const selected = filter.value;
      const filtered = !!(term || selected);
      $('.wk-clear').hidden = !filtered;
      filter.options[1].textContent = 'Pinned (' + pinned.size + ')';
      const rows = deck.cards.filter(r => {
        if (deck.commanders.includes(r.name)) return false;
        const card = W.card(r.name);
        if (term && !U.deckSearchText([r.name,card?.kind,...(card?.roles||[])].join(' ')).includes(term)) return false;
        if (!selected) return true;
        if (selected === 'pinned') return pinned.has(r.name);
        return card && (Number.isFinite(Number(selected)) ? inBin(card,selected) : card.roles.includes(selected));
      }).sort((a,b) => group(a)-group(b) || a.name.localeCompare(b.name));
      for (const item of overview.querySelectorAll('[data-filter]')) {
        item.setAttribute('aria-pressed',String(item.dataset.filter === selected));
      }
      let last = -1;
      for (const row of rows) {
        const g = group(row);
        if (last !== g) {
          const n = rows.filter(r => group(r) === g).reduce((sum,r) => sum+r.n,0);
          list.append(make('h4','',['Creatures','Other spells','Lands'][g] + ' · ' + n));
          last = g;
        }
        const reason = deck.reasons?.[row.name];
        const line = make('div','wk-entry');
        line.dataset.name = row.name;
        const view = button('',() => inspect(row.name,reason),'wk-card-view');
        const text = make('span');
        text.append(make('b','',row.name));
        if (reason) text.append(make('small','',reason));
        view.append(make('strong','',row.n+'×'), text);
        const pin = button('', () => {
          remember();
          if (pinned.has(row.name)) pinned.delete(row.name); else pinned.add(row.name);
          if (swap === row.name) resetSearch();
          finishEdit();
          const replacement = [...list.children].find(child => child.dataset.name === row.name);
          replacement?.querySelector('.wk-pin')?.focus({preventScroll:true});
        },'wk-pin');
        pin.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M15 3l6 6m-5-5-6 5-4 .5-1.5 1.5 8.5 8.5 1.5-1.5.5-4 5-6M9 15l-6 6"/></svg>';
        pin.title = pinned.has(row.name) ? 'Unpin to swap or remove' : 'Pin to keep when rebuilding';
        pin.setAttribute('aria-label', 'Keep ' + row.name + ' when rebuilding');
        pin.setAttribute('aria-pressed',String(pinned.has(row.name)));
        line.append(view,pin);
        if (row.n < Math.min(100, U.deckCopyLimit(U.DEFS[row.name]))) {
          const plus = button('+', () => { remember(); modify(row.name,1); finishEdit(); });
          plus.setAttribute('aria-label','Add another ' + row.name); line.append(plus);
        }
        const change = button('Swap',() => startSwap(row.name));
        change.setAttribute('aria-label','Replace ' + row.name);
        const remove = button('−', () => { remember(); modify(row.name,-1); if (swap === row.name) resetSearch(); finishEdit(); });
        remove.setAttribute('aria-label','Remove ' + row.name);
        if (pinned.has(row.name)) {
          change.disabled = remove.disabled = true;
          change.title = remove.title = 'Unpin this card first';
        }
        line.append(change,remove);
        list.append(line);
      }
      if (!rows.length) list.append(make('p','',filtered ? 'No matching cards in the main deck.' :
        'Use Build 100 or add your own cards. Pin the ones you want to keep when you rebuild.'));
      list.scrollTop = top;
    }
    function filterList(value) {
      filter.value = value;
      find.value = '';
      list.scrollTop = 0;
      drawList();
    }
    find.oninput = () => { list.scrollTop = 0; drawList(); };
    filter.onchange = find.oninput;
    $('.wk-clear').onclick = () => filterList('');

    function build() {
      const main = deck.cards.filter(row => !deck.commanders.includes(row.name));
      const pins = main.filter(row => pinned.has(row.name));
      const replace = async (keep = pins) => {
        if (busy) return;
        busy = true;
        status('Choosing cards for ' + deck.commanders.join(' + ') + '…');
        modal.setAttribute('aria-busy','true');
        $('.wk-body').inert = true;
        try {
          await new Promise(resolve => setTimeout(resolve,30));
          if (!modal.open) return;
          const next = W.build({commanders:deck.commanders, name:deck.name, keep, auxiliaryV87:deck.auxiliaryV87,
            strategy, bracket, seed: Math.floor(Math.random()*1e8)});
          remember();
          deck = next;
          find.value = filter.value = '';
          resetSearch(); switchPage('list'); finishEdit();
          list.scrollTop = 0;
        } catch (err) { status(err.message,true); }
        finally { busy = false; $('.wk-body').inert = false; modal.removeAttribute('aria-busy'); }
      };
      if (deck.cards.length === deck.commanders.length && !deck.auxiliaryV87) return replace();
      sheet('Build around your choices?', (dialog,close) => {
        const count = pins.reduce((sum,c)=>sum+c.n,0);
        const missing = 100 - deck.commanders.length - main.reduce((sum,c)=>sum+c.n,0);
        dialog.append(make('p','','Build 100 keeps your commanders' + (count ? ' and ' + count + ' pinned ' + (count === 1 ? 'card' : 'cards') : '') +
          '. It replaces unpinned cards to fit ' + strategy + ' and bracket ' + bracket + '. You can undo this change.'));
        if (pins.length) dialog.append(make('small','wk-locks',pins.map(c => c.n + '× ' + c.name).join(' · ')));
        else dialog.append(make('small','wk-locks','Use the pin beside a card to keep it in the deck.'));
        dialog.append(button('Build 100', () => { close(); replace(); },'wk-go'));
        if (missing > 0 && main.length !== pins.length) {
          dialog.append(button('Keep all and fill ' + missing + (missing === 1 ? ' slot' : ' slots'), () => {
            close(); replace(main);
          },'wk-fill'));
        }
      });
    }
    const canPartner = new Map();
    function controls(stats) {
      overview.replaceChildren();
      const ready = deck.commanders.length > 0;
      modal.dataset.empty = String(!ready);
      if (!ready) {
        spotlight = null;
        return;
      }
      const identity = make('div','wk-leader');
      const stack = make('div','wk-portraits');
      for (const name of deck.commanders) {
        const art = button('',() => inspect(name,deck.reasons?.[name]));
        art.setAttribute('aria-label','Inspect ' + name);
        art.append(picture(name)); stack.append(art);
      }
      const input = make('input');
      input.value = deck.name; input.maxLength = 80; input.placeholder = 'Deck name'; input.setAttribute('aria-label','Deck name');
      input.oninput = () => { deck.name = input.value; persist(); $('.wk-save').disabled = $('.wk-play').disabled; };
      const label = make('div');
      label.append(input,make('small','',deck.commanders.join(' + ')));
      identity.append(stack,label);
      const leader = deck.commanders[0];
      if (deck.commanders.length === 1) {
        if (!canPartner.has(leader)) canPartner.set(leader,W.search({commander:true,commanders:[leader],limit:1}).length > 0);
        if (canPartner.get(leader)) identity.append(button('+ Partner', () => {
          resetSearch(); partner = true; switchPage('browse'); renderResults(); search.focus();
        }));
      } else {
        identity.append(button('Unpair', () => {
          remember(); const other = deck.commanders.pop();
          modify(other, -1); resetSearch(); finishEdit();
        }));
      }
      const picker = make('div','wk-build');
      const style = make('select'), level = make('select');
      style.setAttribute('aria-label','Strategy');
      for (const s of W.strategies) style.add(new Option(s,s));
      style.value = strategy; style.onchange = () => { remember(); strategy = style.value; persist(); if (swap) renderResults(); };
      level.setAttribute('aria-label','Target bracket');
      for (const n of [2,3,4,5]) level.add(new Option('Bracket ' + n,n));
      level.value = bracket; level.onchange = () => { remember(); bracket = Number(level.value); finishEdit(); };
      const buildButton = button('Build 100',build,'wk-go');
      buildButton.title = 'Build a complete list around your commanders and pinned cards';
      picker.append(style,level,buildButton);
      const {curve,report,total} = stats;
      const statusLine = make('div','wk-total');
      statusLine.append(make('b','',total+' / 100'),make('span','',curve.lands+' lands'),
        make('span','','Avg ' + curve.average.toFixed(2)));
      const reasons = U.bracketProblems(report,bracket);
      const bracketDetails = button('Min. B' + report.minimum + ' ⓘ',() => sheet('Bracket check',dialog => {
        dialog.append(make('p','','Minimum bracket ' + report.minimum + ' based on the cards in this list. This check does not measure win rate.'));
        for (const n of [2,3,4,5]) {
          const why = U.bracketProblems(report,n);
          dialog.append(make('b','',U.bracketLabel(n)),make('p','',why.join(' · ') || 'Fits the listed limits.'));
        }
      }),reasons.length ? 'wk-warning' : '');
      statusLine.append(bracketDetails);
      const bars = make('div','wk-curve');
      bars.setAttribute('role','group');
      bars.setAttribute('aria-label','Filter by mana value. Counts include commanders.');
      const facet = (label,key) => {
        const b = button(label,() => filterList(filter.value === key ? '' : key));
        b.dataset.filter = key;
        return b;
      };
      curve.bins.forEach((count,i) => {
        const col = facet('',String(i));
        const bar = make('i'); bar.style.height = (count / Math.max(1,...curve.bins) * 28 + 1) + 'px';
        col.title = count + ' at ' + i + (i===7 ? '+' : '') + ' mana including commanders';
        col.setAttribute('aria-label',col.title);
        col.append(make('small','',count || ''), bar, make('small','',i===7?'7+':i)); bars.append(col);
      });
      overview.append(identity,picker,statusLine,bars);
      const extra = make('div','wk-roles');
      for (const key of ['Ramp','Draw','Removal','Wipe','Protection']) extra.append(facet(key + ' ' + stats.roles[key],key));
      overview.append(extra);
      if (reasons.length) overview.append(make('small','wk-warning',reasons[0]));
    }

    function validation() {
      const v = W.validate(deck);
      if (!v.ok) throw new Error(v.errors[0]?.message || 'Choose a complete list.');
      return v;
    }
    function refresh() {
      const count = deck.cards.reduce((s,c) => s+c.n,0);
      const stats = deck.commanders.length && W.stats(deck);
      controls(stats);
      drawList();
      renderResults();
      let valid = false;
      if (count === 100 && stats) {
        const result = W.validate(deck);
        valid = result.ok;
        const messages = result.errors.length ? result.errors : result.warnings || [];
        status(valid ? 'Ready to play' + (messages.length ? ' · Check notes' : '') :
          messages[0]?.message || 'Check your decklist', !valid);
        if (messages.length) info.append(button('Details', () => sheet('Deck check',dialog => {
          for (const issue of messages) dialog.append(make('p','',issue.message));
        })));
      } else status(!stats ? 'Your next list stays on this device.' : count < 100 ?
        'Add ' + (100-count) + ' more · Draft on this device' : 'Remove ' + (count-100) + ' cards', count > 100);
      for (const btn of modal.querySelectorAll('.wk-play,.wk-save,.wk-sample')) btn.disabled = !valid;
      updateHistory();
    }
    $('.wk-new').onclick = () => {
      if (busy) return;
      remember(); restore({deck:{name:'',commanders:[],cards:[]}}); persist(); search.focus();
    };
    $('.wk-open').onclick = () => { if (!busy) library(); };
    $('.wk-undo').onclick = () => rewind(history,future);
    $('.wk-redo').onclick = () => rewind(future,history);
    modal.addEventListener('keydown',event => {
      event.stopPropagation();
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.target.matches('input,textarea')) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) rewind(future,history); else rewind(history,future);
    });
    $('.wk-tab').onclick = () => switchPage(page === 'browse' ? 'list' : 'browse');
    $('.wk-sample').onclick = () => {
      const sample = U.deckCollection(deck,deck.commanders);
      sheet('Sample hand', dialog => {
        const cards = make('div','wk-hand'), count = make('p');
        const odds = make('div','wk-odds');
        const land = name => U.DEFS[name].types.includes('Land');
        const library = sample.cards.filter(r => !r.commander);
        const total = library.reduce((n,r)=>n+r.n,0);
        const lands = library.reduce((n,r)=>n+(land(r.name)?r.n:0),0);
        const chance = U.openingLandOdds(total,lands);
        count.setAttribute('role','status');
        const draw = button('Draw one',() => deal(1));
        function deal(n) {
          for (let i=0;i<n && hand.length;i++) {
            const name = hand.pop();
            const card = button('',() => inspect(name,deck.reasons?.[name]));
            card.append(picture(name,true),make('small','',name)); cards.append(card);
          }
          const left = hand.filter(land).length;
          const current = lands - left;
          const next = hand.length ? (100*left/hand.length).toFixed(1) + '% land next draw' : 'Library empty';
          count.textContent = current + (current === 1 ? ' land' : ' lands') + ' in hand · ' + next + ' · ' + hand.length + ' left';
          draw.disabled = !hand.length;
        }
        function reset() { cards.replaceChildren(); hand = sample.shuffle(); deal(7); }
        odds.append(make('b','',(chance*100).toFixed(1) + '%'),make('span','','chance of 2–4 lands in a fresh seven'),
          make('small','',lands + ' lands in ' + total + ' cards · Practice only'));
        dialog.append(odds,count, button('New hand',reset), draw, cards); reset();
      });
    };
    $('.wk-save').onclick = () => {
      if (busy) return;
      try {
        const saved = storage.save(validation());
        status('Saved ' + saved.name + (storage.guest ? ' in My Library.' : ' on this device. Find it in Open deck.'));
        $('.wk-save').disabled = true;
      } catch (err) { status(err.message,true); }
    };
    $('.wk-play').onclick = () => {
      if (busy) return;
      try { launch([validation()]); modal.close(); }
      catch (err) { status(err.message,true); }
    };
    $('.wk-close').onclick = () => modal.close();
    const verifyOwner = () => {
      try { storage.guard(); }
      catch {
        for (const dialog of document.querySelectorAll('.wk-sheet[open]')) dialog.close();
        modal.close();
      }
    };
    modal.onclose = () => {
      window.removeEventListener('mtg:account-change', verifyOwner);
      modal.remove();
      if (trigger?.isConnected) trigger.focus();
    };
    for (const field of [search,role,type,color,scope,mana]) {
      field.oninput = () => {
        search.placeholder = scope.value ? 'Words in rules text' : 'Card name or subtype';
        limit = 32; results.scrollTop = 0; renderResults();
      };
    }
    const previous = storage.draft();
    if (source) {
      if (previous?.deck?.cards && previous.deck.commanders) history.push(previous);
      openCopy(source,commanders);
      persist();
    } else if (previous) {
      try { restore(previous); }
      catch { resetSearch(); switchPage('browse'); refresh(); status('The previous draft could not be read.',true); }
    } else { switchPage('browse'); refresh(); }
    document.body.append(modal);
    window.addEventListener('mtg:account-change', verifyOwner);
    modal.showModal();
    if (page === 'browse') search.focus();
  }
})(globalThis.MTG);
