// Commander Draft uses only the bundled precon pool. Everyone chooses from the
// same physical packs. A pick changes this draft alone, never a registered deck.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  const W = () => U.deckWorkshop;
  const seats = 4;
  const modes = {
    full: { label: 'Draft from packs', rounds: 6, size: 12 },
    upgrade: { label: 'Upgrade a precon', rounds: 1, size: 8 },
  };

  // An upgrade starts from the whole precon, a fresh draft just its commander(s).
  // Avoid cards the local catalog marks banned even if import permits them with a warning.
  function choices(mode) {
    const allowed = name => {
      const legality = U.CARD_CATALOG[name]?.commanderLegality;
      return !legality || legality === 'legal';
    };
    return Object.values(U.DECKS).filter(deck => !deck.custom).map(deck => {
      const commanders = U.defaultCommanders(deck, U.DEFS);
      const colors = [...new Set(commanders.flatMap(name => U.cardColorIdentity(U.DEFS[name])))];
      return { deck, commanders, colors };
    }).filter(s => s.commanders.every(allowed) && (mode !== 'upgrade' || s.deck.cards.every(c => allowed(c.name))))
      .sort((a,b) => a.deck.name < b.deck.name ? -1 : a.deck.name > b.deck.name ? 1 : 0);
  }
  function plan(source) {
    const text = U.DECK_META[source.deck.name]?.style || '';
    for (const [pattern, strategy] of [[/graveyard|recurs|reanimat/i,'Graveyard'], [/token|go-wide/i,'Tokens'],
      [/artifact|treasure|equipment/i,'Artifacts'], [/counter/i,'Counters'], [/spell|instants?/i,'Spells']]) {
      if (pattern.test(text)) return strategy;
    }
    return 'Creatures';
  }
  function startingDeck(seat) {
    const deck = W().copy(seat.deck, seat.commanders);
    // This printed list has two Mossfire Valleys. Show the substitution in setup.
    if (seat.deck.name === 'Upgrades Unleashed') {
      const valley = deck.cards.find(c => c.name === 'Mossfire Valley');
      if (valley?.n === 2) {
        valley.n--;
        deck.cards.find(c => c.name === 'Forest').n++;
      }
    }
    return deck;
  }
  function score(seat) {
    // Evaluate curve gaps and useful roles in this seat's own cards only.
    const rows = seat.picks.map(name => W().card(name));
    if (seat.base) for (const card of seat.base.cards) rows.push(W().card(card.name));
    const goals = {Ramp:9,Draw:9,Removal:7,Wipe:2,Creatures:23};
    const needs = new Map(Object.entries(goals));
    let early = 0;
    for (const row of rows) {
      for (const role of row.roles) if (needs.has(role)) needs.set(role, needs.get(role) - 1);
      if (row.mv <= 3 && !row.types.includes('Land')) early++;
    }
    const rate = name => {
      const card = W().card(name);
      const roleFit = card.roles.reduce((n,role) => n + ((needs.get(role) || 0) > 0 ? 1.7 : 0), 0);
      const style = card.roles.includes(seat.strategy) ? 2 : 0;
      const curve = (early < 22 && card.mv <= 3 ? 1.2 : 0) - Math.max(0,card.mv - 5) * .45;
      return roleFit + style + curve + (card.colors.length ? .4 : 0);
    };
    rate.explain = name => {
      const card = W().card(name);
      const missing = card.roles.filter(role => needs.get(role) > 0);
      if (missing.length) return 'Helps meet ' + missing.slice(0,2).map(tag =>
        tag.toLowerCase() + ' (' + (goals[tag] - needs.get(tag)) + '/' + goals[tag] + ')').join(' and ') + '.';
      if (card.roles.includes(seat.strategy)) return 'Fits your ' + seat.strategy.toLowerCase() + ' plan.';
      if (early < 22 && card.mv <= 3) return 'Adds a play for the first three turns.';
      return card.mv > 5 ? 'A late play. Check your ramp before adding more.' : 'A flexible pick in your colors.';
    };
    return rate;
  }
  function best(seat, pack) {
    const rate = score(seat);
    return pack.reduce((chosen, name) => rate(name) > rate(chosen) ? name : chosen);
  }
  function create({ source, seed, mode = 'full', strategy } = {}) {
    const format = Object.hasOwn(modes,mode) && modes[mode];
    if (!format || !Number.isInteger(seed) || seed < 1 || seed > 99999999) throw new Error('Use a draft seed from 1 to 99999999.');
    const random = U.mulberry32(seed);
    const choicesForMode = choices(mode);
    const first = choicesForMode.find(s => s.deck.name === source);
    if (!first) throw new Error('Choose an available commander.');
    // Bots choose among the closest compatible identities so even the last card
    // in a passed pack can be played. A wider identity can use every shared color.
    const bots = U.shuffle(choicesForMode.filter(s => s !== first && first.colors.every(c => s.colors.includes(c))), random)
      .sort((a,b) => a.colors.length - b.colors.length).slice(0,seats-1);
    if (bots.length !== seats-1) throw new Error('Could not find three compatible commanders.');
    const players = [first,...bots].map((s,i) => ({
      ...s, picks:[], strategy:i === 0 && W().strategies.includes(strategy) ? strategy : plan(s),
      base:mode === 'upgrade' ? startingDeck(s) : null,
    }));
    const excluded = new Set(players.flatMap(s => [...s.commanders,...(s.base?.cards || []).map(c => c.name)]));
    // Use canonical identities, even when a precon prints only half a split spell.
    const bundled = new Set(Object.values(U.DECKS).filter(d => !d.custom)
      .flatMap(d => d.cards.map(c => W().card(c.name)?.name).filter(Boolean)));
    const pool = [...bundled].filter(name => {
      const row = W().card(name);
      return row?.legal && !row.types.includes('Land') && !excluded.has(name) && !row.basic &&
        row.colors.every(c => first.colors.includes(c)) && U.cardImageURL(name).startsWith('./assets/');
    });
    const count = format.rounds * format.size * seats;
    if (pool.length < count) throw new Error('This color pool needs more distinct cards.');
    const cards = U.shuffle(pool,random).slice(0,count);
    let packs = [];
    function deal() {
      packs = players.map((_,origin) => ({ origin, names:cards.splice(0,format.size) }));
    }
    deal();
    const state = {
      mode, seed, players, ...format,
      get picked() { return players[0].picks.length; },
      get complete() { return state.picked === format.size * format.rounds; },
      get round() { return Math.min(format.rounds,1 + Math.floor(state.picked / format.size)); },
      get direction() { return state.round % 2 ? 1 : -1; },
      get origin() { return packs[0].origin; },
      get pack() { return packs[0].names.slice(); },
      advice(name) { return packs[0].names.includes(name) ? score(players[0]).explain(name) : ''; },
      recommend() { return state.complete ? null : best(players[0],packs[0].names); },
      pick(name) {
        if (state.complete || !packs[0].names.includes(name)) throw new Error('Choose a card from this pack.');
        const step = state.direction;
        players.forEach((player,i) => {
          const pack = packs[i].names;
          const choice = i === 0 ? name : best(player,pack);
          player.picks.push(...pack.splice(pack.indexOf(choice),1));
        });
        if (state.complete) return;
        if (packs[0].names.length) packs = packs.map((_,i) => packs[(i-step+seats)%seats]);
        else deal();
      },
    };
    return state;
  }

  const cuttable = (deck,name) => !deck.commanders.includes(name) && !W().card(name).types.includes('Land');
  function exchange(deck, out, incoming) {
    const before = deck.cards.find(c => c.name === out);
    if (!before || before.n !== 1 || !cuttable(deck,out) || deck.cards.some(c => c.name === incoming)) {
      throw new Error('Swap one nonland spell. Commanders and lands stay in the deck.');
    }
    return { ...deck, cards:deck.cards.map(c => c === before ? { name:incoming,n:1,section:'Main' } : c) };
  }
  function autoUpgrade(player) {
    let deck = player.base;
    const rate = score(player);
    const byValue = (a,b) => rate(a) - rate(b);
    const cuts = deck.cards.filter(c => c.n === 1 && cuttable(deck,c.name)).map(c => c.name).sort(byValue);
    for (const upgrade of player.picks.slice().sort(byValue).reverse()) {
      if (!cuts.length || rate(upgrade) <= rate(cuts[0])) break;
      deck = exchange(deck,cuts.shift(),upgrade);
    }
    return deck;
  }
  const undoLimit = 32;
  const editable = (deck,row) => row.n === 1 && cuttable(deck,row.name);
  const cardNames = deck => deck.cards.map(row => row.name);
  const same = (a,b) => Array.isArray(a) && a.length === b.length && b.every((v,i) => v === a[i]);
  function review(state, resume) {
    if (!state.complete) throw new Error('Finish picking before building the decks.');
    function validate(deck) {
      const checked = W().validate(deck);
      if (!checked.ok) throw new Error(checked.errors[0].message);
      return checked;
    }
    const checked = state.players.map((seat,i) => {
      const name = ('Draft ' + state.seed + ' · ' + (i+1) + ' · ' + seat.deck.name).slice(0,80).trim();
      if (seat.base) return validate({ ...(i ? autoUpgrade(seat) : seat.base), name });
      return validate(W().build({ name,commanders:seat.commanders,strategy:seat.strategy,pool:seat.picks.slice(),
        bracket:5, seed:state.seed + i }));
    });
    const human = state.players[0];
    const available = new Set([...human.picks,...(human.base?.cards || []).map(c => c.name)]);
    const initial = checked[0];
    const history = [];
    // Once an edit falls outside the undo window, retain the order of the
    // deck at that boundary. Only single spell slots can have changed.
    if (resume?.base) {
      const deck = initial.deck;
      const pool = new Set([...human.picks,...deck.cards.filter(row => editable(deck,row)).map(row => row.name)]);
      if (!Array.isArray(resume.base) || resume.base.length !== deck.cards.length) throw new Error('Invalid draft list.');
      const cards = deck.cards.map((row,i) => {
        const name = resume.base[i];
        if (editable(deck,row) ? !pool.delete(name) : name !== row.name) throw new Error('Invalid draft slot.');
        return {...row,name};
      });
      checked[0] = validate({...deck,cards});
    }
    const lists = {
      get validations() { return checked.slice(); },
      get deck() { return checked[0].deck; },
      get side() {
        const active = new Set(this.deck.cards.map(c => c.name));
        return [...available].filter(name => !active.has(name));
      },
      get edits() { return history.length; },
      snapshot() {
        const first = history[0]?.before || checked[0];
        return {
          base:first === initial ? null : cardNames(first.deck),
          swaps:history.map(({out,incoming}) => [out,incoming]),
          active:cardNames(this.deck),
        };
      },
      preview(out,incoming) {
        if (!this.side.includes(incoming)) throw new Error('Choose a card from your reserve.');
        return exchange(this.deck,out,incoming);
      },
      swap(out,incoming) {
        const next = validate(this.preview(out,incoming));
        history.push({before:checked[0],out,incoming});
        if (history.length > undoLimit) history.shift();
        checked[0] = next;
      },
      undo() { if (history.length) checked[0] = history.pop().before; },
    };
    if (resume) {
      if (!Array.isArray(resume.swaps) || resume.swaps.length > undoLimit) throw new Error('Invalid swap history.');
      for (const pair of resume.swaps) {
        if (!Array.isArray(pair) || pair.length !== 2) throw new Error('Invalid swap.');
        lists.swap(...pair);
      }
      if (!same(resume.active,cardNames(lists.deck))) throw new Error('The draft list has changed.');
    }
    return lists;
  }

  // Persist decisions, not pack objects, validators, bots' cards or a game.
  // On reload, deal again and check each human pick against the current pack.
  function snapshot(state, lists, selected = null) {
    return {
      version:1, mode:state.mode, seed:state.seed, source:state.players[0].deck.name,
      strategy:state.players[0].strategy, seats:state.players.map(p => p.deck.name),
      picks:state.players[0].picks.slice(), pack:state.pack, selected,
      review:lists ? lists.snapshot() : null,
    };
  }
  function restore(data) {
    if (data?.version !== 1 || typeof data.mode !== 'string' || !Object.hasOwn(modes,data.mode) ||
        !W().strategies.includes(data.strategy) || !Array.isArray(data.picks) || data.picks.length > 72)
      throw new Error('Invalid draft history.');
    const state = create(data);
    for (const name of data.picks) state.pick(name);
    if (!same(data.seats,state.players.map(p => p.deck.name)) || !same(data.pack,state.pack) ||
        (data.selected !== null && !state.pack.includes(data.selected)) ||
        (state.complete ? !data.review : data.review !== null)) throw new Error('The draft has changed.');
    return { state, lists:state.complete ? review(state,data.review) : null, selected:data.selected };
  }

  // Never copy a draft between profiles or replace a newer draft in another tab.
  const profile = () => globalThis.MTGAccount?.user?.id || 'guest';
  function storage() {
    const owner = profile(), key = 'mtgSoloDraft.v1:' + owner;
    let previous;
    function guard() {
      if (profile() !== owner || globalThis.MTGAccount?.loading) throw new Error('Profile changed. Reopen Commander Draft.');
      return globalThis.localStorage;
    }
    function current() {
      const device = guard();
      if (device.getItem(key) !== previous) throw new Error('A different draft was saved in another tab.');
      return device;
    }
    return {
      get occupied() { return previous != null; },
      load() {
        previous = guard().getItem(key);
        if (previous === null) return null;
        if (previous.length > 65536) throw new Error('Invalid draft size.');
        return restore(JSON.parse(previous));
      },
      save(data) {
        const next = JSON.stringify(data);
        current().setItem(key,next);
        previous = next;
      },
      clear() {
        current().removeItem(key);
        previous = null;
      },
    };
  }
  U.soloDraft = { choices, create, review, snapshot, restore, storage };

  if (typeof document === 'undefined') return;
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  const button = (label, run, cls) => {
    const node = el('button',cls,label);
    node.type = 'button';
    node.onclick = run;
    return node;
  };
  const field = (label,input) => {
    const node = el('label','sd-field',label);
    node.append(input);
    return node;
  };
  const picture = (name,art = false) => {
    const image = el('img');
    image.alt = '';
    image.loading = 'lazy';
    image.onerror = () => { image.hidden = true; };
    const src = U.cardImageURL(name,art ? 'art' : undefined);
    if (src.startsWith('./assets/')) image.src = src;
    else image.hidden = true;
    return image;
  };
  function previewCard(detail,name) {
    const {def,roles} = W().card(name);
    const box = el('div','sd-description');
    box.append(el('strong','',name),el('small','',[def.cost,def.types.join(' '),...roles.slice(0,3)].filter(Boolean).join(' · ')),
      el('p','',def.oracle),el('b','',def.power == null ? '' : def.power + '/' + def.toughness));
    const label = el('small','','Inspect');
    const inspect = button('',() => {
      const expanded = detail.classList.toggle('sd-expanded');
      label.textContent = expanded ? 'Collapse' : 'Inspect';
      inspect.setAttribute('aria-expanded',String(expanded));
      detail.scrollIntoView({block:'nearest'});
    },'sd-inspect');
    inspect.setAttribute('aria-expanded','false');
    inspect.append(picture(name),label);
    detail.classList.remove('sd-expanded');
    detail.replaceChildren(inspect,box);
    detail.scrollTop = 0;
  }
  function choose(container,cls,node) {
    container.querySelector(cls + '[aria-pressed=true]')?.setAttribute('aria-pressed','false');
    node.setAttribute('aria-pressed','true');
  }

  U.openSoloDraft = function ({ onFinish, onSave, onClose }) {
    if (document.querySelector('dialog.solo-draft')) return;
    const dialog = el('dialog','solo-draft');
    const top = el('header'), heading = el('div'), title = el('h2');
    title.id = 'sd-title';
    dialog.setAttribute('aria-labelledby',title.id);
    const close = button('×',dismiss,'sd-close');
    close.setAttribute('aria-label','Close draft');
    const context = el('small','sd-tag');
    heading.append(context,title);
    const restart = button('New draft',() => {
      if (busy || !canLeave()) return;
      state = lists = null;
      setup();
      dialog.querySelector('.sd-resume,.sd-tabs button')?.focus({preventScroll:true});
    },'sd-new');
    const controls = el('div','sd-actions');
    controls.append(restart,close);
    top.append(heading,controls);
    const body = el('section','sd-body'), bottom = el('footer');
    const note = el('div','sd-note');
    note.setAttribute('role','status');
    const actions = el('div','sd-actions');
    bottom.append(note,actions);
    dialog.append(top,body,bottom);
    let state, lists, busy = false, back = null, autosaved = false;
    const device = storage(), owner = profile(), saved = new WeakMap();
    function persist(selected = null) {
      try {
        device.save(snapshot(state,lists,selected));
        autosaved = true;
      } catch { autosaved = false; }
      context.classList.toggle('is-error',!autosaved);
      context.textContent = 'Seed ' + state.seed + (autosaved ? ' · Draft auto-saved' : ' · Not saved');
    }
    function canLeave() {
      return !state?.picked || autosaved || window.confirm('This draft could not be saved. Leave and lose your latest changes?');
    }
    function dismiss() {
      if (busy) return;
      if (back) return back();
      if (canLeave()) dialog.close();
    }
    const profileChanged = () => { if (profile() !== owner) dialog.close(); };
    dialog.oncancel = event => { event.preventDefault(); dismiss(); };
    dialog.onclose = () => {
      window.removeEventListener('mtg:account-change',profileChanged);
      dialog.remove();
      onClose?.();
    };
    function status(text,error = false) {
      note.textContent = text;
      note.classList.toggle('is-error',error);
    }
    function frame(text) {
      title.textContent = text;
      restart.hidden = !state;
      if (!state) {
        context.classList.remove('is-error');
        context.textContent = 'Solo · 3 bots';
      }
      body.replaceChildren();
      body.scrollTop = 0;
      actions.replaceChildren();
      status('');
      back = null;
    }
    async function submit(run) {
      if (busy) return;
      busy = true;
      body.inert = true;
      bottom.inert = true;
      controls.inert = true;
      status('Checking decks…');
      try { await run(); }
      catch (e) { status(e.message || 'Could not continue. Please try again.',true); }
      finally { busy = false; body.inert = false; bottom.inert = false; controls.inert = false; }
    }
    function setup() {
      frame('Commander Draft');
      let paused, unreadable = false;
      try { paused = device.load(); }
      catch { unreadable = true; }
      if (paused) {
        const draft = paused.state, info = el('div','sd-paused'), summary = el('div');
        const progress = draft.complete ? 'Review deck' : 'Pack ' + draft.round + ' · Pick ' + (draft.picked % draft.size + 1);
        summary.append(el('b','',draft.players[0].deck.name),
          el('small','',draft.label + ' · ' + progress + ' · Seed ' + draft.seed));
        info.append(picture(draft.players[0].commanders[0],true),summary,button('Resume draft',() => {
          state = paused.state;
          lists = paused.lists;
          if (lists) {
            const human = lists.validations[0];
            try {
              const previous = U.workshopStorage().records().find(r => r.name.startsWith('Draft ' + state.seed + ' · 1 · ') &&
                same(r.commanders,human.commanders) && r.cards.length === human.deck.cards.length &&
                r.cards.every((c,i) => c.name === human.deck.cards[i].name && c.n === human.deck.cards[i].n));
              if (previous) saved.set(human,previous.name);
            } catch { /* Saving a deck remains optional. */ }
            showReview();
          } else showPack(paused.selected);
        },'sd-resume sd-primary'));
        body.append(info);
      }
      const grid = el('div','sd-setup'), scene = el('div','sd-scene'), options = el('div','sd-options');
      const tabs = el('div','sd-tabs'), selector = el('select'), seed = el('input'), strategy = el('select');
      const description = el('p'), extra = el('p','sd-extra');
      seed.type = 'number'; seed.min = 1; seed.max = 99999999; seed.inputMode = 'numeric';
      seed.value = String(1 + Math.floor(Math.random() * 99999999));
      for (const value of W().strategies) strategy.add(new Option(value,value));
      let mode, choicesForMode;
      function preview() {
        const seat = choicesForMode[selector.selectedIndex];
        const copy = el('div');
        copy.append(el('small','sd-tag',seat.colors.join(' · ') || 'Colorless'),el('h3','',seat.commanders.join(' + ')),
          el('p','',U.DECK_META[seat.deck.name]?.style));
        scene.replaceChildren(picture(seat.commanders[0],true),copy);
        strategy.value = plan(seat);
        extra.textContent = mode === 'upgrade' && seat.deck.name === 'Upgrades Unleashed'
          ? 'In this copy, Forest replaces the second Mossfire Valley to meet the singleton rule.' : '';
      }
      function renderMode(next) {
        const current = selector.value || 'Draconic Destruction';
        mode = next;
        choicesForMode = choices(mode);
        for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(tab.dataset.mode === mode));
        selector.replaceChildren();
        for (const s of choicesForMode) selector.add(new Option(s.deck.name + ' · ' + s.commanders.join(' + '),s.deck.name));
        selector.value = current;
        if (selector.selectedIndex === -1) selector.selectedIndex = 0;
        description.textContent = mode === 'upgrade'
          ? 'Start with the full precon. Draft one pack of 8 spells, then choose which swaps to keep.'
          : 'Start with the commander only. Draft 6 packs of 12 spells. We add basics and suggest cuts for a 100-card deck.';
        preview();
      }
      for (const [key,value] of Object.entries(modes)) {
        const tab = button(value.label,() => renderMode(key));
        tab.dataset.mode = key;
        tabs.append(tab);
      }
      selector.onchange = preview;
      const settings = el('div','sd-settings');
      settings.append(field('Pick advice',strategy),field('Draft seed',seed));
      options.append(tabs,description,field('Precon & commander',selector),settings,extra);
      grid.append(scene,options);
      body.append(grid);
      renderMode('full');
      if (unreadable) status(device.occupied ? 'The previous draft could not be restored. Start fresh to replace it.' :
        'Auto-save is unavailable. Keep this draft open until you finish.',true);
      else status(paused ? 'Resume your picks or deal new packs to replace this draft.' :
        'Pick one and pass the rest. Every card fits all four commanders. You can close and resume on this device.');
      actions.append(button('Deal packs',() => {
        try {
          if (device.occupied && !window.confirm('Deal new packs and replace the previous draft on this device?')) return;
          state = create({mode, seed:seed.valueAsNumber, source:selector.value, strategy:strategy.value});
          showPack();
        } catch (error) { status(error.message,true); }
      },paused ? '' : 'sd-primary'));
    }
    function showPool(previous) {
      frame('Your picks · ' + state.picked);
      const layout = el('div','sd-round'), grid = el('div','sd-cards sd-pool'), detail = el('aside','sd-detail');
      const picks = state.players[0].picks.slice().reverse();
      const filter = el('select'), header = el('div','sd-stats'), cards = picks.map(name => W().card(name));
      filter.setAttribute('aria-label','Filter picks by role');
      filter.add(new Option('All picks (' + picks.length + ')',''));
      for (const role of W().roles) {
        const count = cards.filter(c => c.roles.includes(role)).length;
        if (count) filter.add(new Option(role + ' (' + count + ')',role));
      }
      header.append(filter,el('span','',cards.filter(c => c.mv <= 3).length + ' cost 3 or less · ' +
        (cards.reduce((sum,c) => sum + c.mv,0) / cards.length).toFixed(2) + ' avg. mana'));
      filter.onchange = () => {
        grid.replaceChildren();
        for (const card of cards.filter(c => !filter.value || c.roles.includes(filter.value))) {
          const row = button('',() => {
            previewCard(detail,card.name);
            choose(grid,'button',row);
          });
          row.setAttribute('aria-pressed','false');
          row.append(picture(card.name),el('b','',card.name));
          grid.append(row);
        }
        grid.firstElementChild.click();
      };
      filter.onchange();
      layout.append(grid,detail);
      body.append(header,layout);
      status('Newest first. Choose a card to inspect it. A spell can fill more than one role.');
      back = () => showPack(previous);
      const go = button('Back to pack',back,'sd-primary');
      actions.append(go);
      go.focus({preventScroll:true});
    }
    function showPack(previous) {
      if (state.complete) {
        frame('Build your decks');
        try { lists = review(state); }
        catch (e) { status(e.message,true); actions.append(button('Try again',showPack)); return; }
        return showReview();
      }
      frame('Pack ' + state.round + ' / ' + state.rounds + ' · Pick ' + (1 + state.picked % state.size) + ' / ' + state.size);
      const seatsRow = el('div','sd-players');
      state.players.forEach((seat,i) => {
        const chip = el('div',i === state.origin ? 'sd-origin' : '');
        const info = el('div');
        info.title = seat.commanders.join(' + ') + ' · ' + seat.strategy;
        info.append(el('small','',(i ? 'Bot ' + i : 'You') + (state.origin === i ? ' · Pack' : '')),
          el('b','',seat.commanders.join(' + ')),el('small','sd-plan',seat.strategy));
        chip.append(picture(seat.commanders[0],true),info);
        seatsRow.append(chip);
      });
      const layout = el('div','sd-round'), grid = el('div','sd-cards'), detail = el('aside','sd-detail');
      const recommended = state.recommend();
      let selected;
      const pick = button('Pick & pass',() => {
        if (!pick.isConnected || !selected) return;
        state.pick(selected);
        showPack();
      },'sd-primary');
      if (state.pack.length === 1) pick.textContent = state.round === state.rounds ? 'Pick & review' : 'Pick & open next';
      function select(name,control) {
        selected = name;
        choose(grid,'button',control);
        previewCard(detail,name);
        persist(name);
        const next = state.direction === 1 ? 'Pass left to Bot 1' : 'Pass right to Bot 3';
        status((name === recommended ? 'Suggested · ' : '') + state.advice(name) +
          (state.pack.length === 1 ? '' : ' ' + next + '.'));
      }
      for (const name of state.pack) {
        const control = button('',() => select(name,control));
        control.setAttribute('aria-pressed','false');
        control.append(picture(name),el('b','',name));
        if (name === recommended) control.append(el('small','sd-pick-mark','Suggested'));
        grid.append(control);
        if (name === (previous || recommended)) select(name,control);
      }
      const pool = button('My picks (' + state.picked + ')',() => showPool(selected));
      pool.disabled = !state.picked;
      const auto = button('Auto-finish',() => {
        if (!window.confirm('Let the draft assistant make all your remaining picks? You can still swap cards before playing.')) return;
        while (!state.complete) state.pick(state.recommend());
        showPack();
      });
      layout.append(grid,detail);
      body.append(seatsRow,layout);
      actions.append(pool,auto,pick);
      const highlighted = grid.querySelector('[aria-pressed=true]');
      highlighted.focus({preventScroll:true});
      if (previous) highlighted.scrollIntoView({block:'nearest'});
    }
    function showReview() {
      frame('Review your draft');
      persist();
      const deck = lists.deck, stats = U.deckManaCurve(deck);
      const bracket = U.deckTableReport(deck).minimum;
      const line = el('div','sd-stats');
      line.append(el('b','',deck.commanders.join(' + ')),el('span','','100 cards · ' + stats.lands + ' lands · ' +
        stats.average.toFixed(2) + ' avg. mana · Bracket ' + bracket + '+'));
      const reviewGrid = el('div','sd-review'), columns = el('div','sd-columns');
      const detail = el('aside','sd-detail');
      let out, incoming, save;
      const apply = button('Swap',() => {
        try {
          lists.swap(out,incoming);
          showReview();
          status('Swapped ' + out + ' for ' + incoming + '.');
        }
        catch (e) { status(e.message,true); }
      });
      apply.disabled = true;
      function comparison() {
        const ready = !!(out && incoming);
        apply.disabled = !ready;
        play.disabled = ready;
        if (save) save.disabled = ready || saved.has(human);
        if (!ready) {
          status((out || 'Pick a spell to cut') + ' → ' + (incoming || 'Pick a reserve spell'));
          return;
        }
        const next = lists.preview(out,incoming);
        const average = U.deckManaCurve(next).average.toFixed(2);
        const nextBracket = U.deckTableReport(next).minimum;
        status(out + ' → ' + incoming + ' · Avg. mana ' + stats.average.toFixed(2) + ' → ' + average +
          (nextBracket !== bracket ? ' · Bracket ' + bracket + ' → ' + nextBracket : '') + ' · Swap or deselect');
      }
      function column(label,rows,main) {
        const group = el('div','sd-column'), list = el('div','sd-list');
        group.append(el('h3','',label),list);
        list.setAttribute('role','group');
        list.setAttribute('aria-label',label);
        const value = r => W().card(r.name).types.includes('Land') ? 99 : W().card(r.name).mv;
        for (const row of rows.slice().sort((a,b) => value(a)-value(b) || a.name.localeCompare(b.name))) {
          const {name,n} = row;
          const card = W().card(name), locked = main && !editable(deck,row);
          const item = button('',() => {
            previewCard(detail,name);
            if (locked) return;
            const chosen = item.getAttribute('aria-pressed') === 'true' ? null : name;
            if (main) out = chosen; else incoming = chosen;
            if (chosen) choose(list,'button',item);
            else item.setAttribute('aria-pressed','false');
            comparison();
          });
          item.dataset.search = U.deckSearchText([name,...card.roles,...card.types,...(card.def.subtypes || [])].join(' '));
          item.append(el('span','',name),el('small','',locked ? n + '× fixed' : card.def.cost));
          if (!locked) item.setAttribute('aria-pressed','false');
          list.append(item);
        }
        columns.append(group);
      }
      const reserve = lists.side;
      column('Main deck · 100',deck.cards,true);
      column('Reserve · ' + reserve.length,reserve.map(name => ({ name,n:1 })),false);
      previewCard(detail,reserve[0]);
      const search = el('input','sd-search');
      search.type = 'search';
      search.placeholder = 'Find a name, type or role in your deck';
      search.setAttribute('aria-label','Filter main deck');
      const mainList = columns.querySelector('.sd-list');
      const empty = el('p','sd-empty','No matching cards.');
      empty.hidden = true;
      mainList.append(empty);
      search.oninput = () => {
        const words = U.deckSearchText(search.value).split(' ').filter(Boolean);
        for (const item of mainList.querySelectorAll('button')) {
          item.hidden = item.getAttribute('aria-pressed') !== 'true' && !words.every(word => item.dataset.search.includes(word));
        }
        empty.hidden = !!mainList.querySelector('button:not([hidden])');
        mainList.scrollTop = 0;
      };
      const inspector = el('div','sd-inspector');
      inspector.append(search,columns);
      reviewGrid.append(inspector,detail);
      body.append(line,reviewGrid);
      const undo = button('Undo swap',() => { lists.undo(); showReview(); });
      undo.disabled = !lists.edits;
      actions.append(undo,apply);
      const human = lists.validations[0];
      if (onSave) {
        save = button(saved.has(human) ? 'Saved' : 'Save my deck',() => submit(async () => {
          const record = await onSave(human);
          saved.set(human,record.name);
          save.disabled = true;
          save.textContent = 'Saved';
          status('Saved on this device · ' + record.name);
        }));
        save.disabled = saved.has(human);
        actions.append(save);
      }
      const play = button('Build pod',() => submit(async () => {
        await onFinish(lists.validations);
        if (autosaved) {
          try { device.clear(); }
          catch { /* A newer draft in another tab must remain resumable. */ }
        }
        dialog.close();
      }),'sd-primary');
      actions.append(play);
      status('All four decks passed. Choose one spell from each list to swap, or continue with the current deck.');
      play.focus({preventScroll:true});
    }
    setup();
    document.body.append(dialog);
    dialog.showModal();
    window.addEventListener('mtg:account-change',profileChanged);
    return dialog;
  };
})();
