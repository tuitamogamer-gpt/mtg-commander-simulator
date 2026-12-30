// The public entry uses only the fixed, append-only precon rotation. A shared
// code contains public indices and a seed, never an imported list or a save.
'use strict';
(() => {
  const U = globalThis.MTG;
  const decks = U.DAILY_DECKS;
  const leaders = i => U.DECK_COMPASS?.[decks[i][0]]?.leaders || decks[i][1];
  const levels = ['easy', 'normal', 'hard'];
  const strategies = ['balanced', 'aggressive', 'opportunist'];
  const validIndex = n => Number.isInteger(n) && n >= 0 && n < decks.length;
  const seed = () => 1 + Math.floor(Math.random() * 99999998);
  function draw(excluded) {
    const pool = decks.map((_, i) => i).filter(i => !excluded.includes(i));
    return pool[Math.floor(Math.random() * pool.length)];
  }

  U.decodeQuickMatch = code => {
    if (typeof code !== 'string' || !/^1\.[012]\.[1-9]\d{0,7}(?:\.(?:0|[1-9]\d{0,2})){2,4}$/.test(code)) return null;
    const [, level, number, ...seats] = code.split('.').map(Number);
    if (!seats.every(validIndex) || new Set(seats).size !== seats.length) return null;
    return {
      deck: decks[seats[0]][0], seed: String(number), difficulty: levels[level],
      ai: seats.length - 1, aiDecks: seats.slice(1).map(i => decks[i][0]),
      aiStyles: strategies.slice(0, seats.length - 1), aiRandomCommanders: false,
      sumPartnerDamage: false, diplomacyEnabled: false,
    };
  };

  const create = (tag, cls, text) => {
    const n = document.createElement(tag);
    n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const icons = {
    shuffle: '<path d="M3 6h2q3 0 7 6t7 6h2m-3-3 3 3-3 3M3 18h2q2 0 4-3m6-6q2-3 4-3h2m-3-3 3 3-3 3"/>',
    edit: '<path d="m15 5 4 4m-16 12 5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16z"/>',
  };
  const icon = name => `<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${icons[name]}</svg>`;

  function open(start, shared, featuredDeck, origin = '') {
    if (document.querySelector('.quickmatch')) return;
    const cached = U.readPreference('mtgQuickSeats.v1', '');
    const chosen = shared || (U.decodeQuickMatch(cached) && cached);
    let seats = chosen ? chosen.split('.').slice(3).map(Number) : [];
    let count = seats.length || 4;
    let level = chosen ? Number(chosen.split('.')[1]) : 1;
    let deal = shared ? Number(shared.split('.')[2]) : seed();
    if (!seats.length) {
      const recent = U.recentDecks()[0] || 'Draconic Destruction';
      const id = decks.findIndex(([name]) => name === recent);
      seats.push(id < 0 ? draw([]) : id);
    }
    while (seats.length < 4) seats.push(draw(seats));
    // Keep a returning player's table size, difficulty and rivals. If the
    // requested deck is already across the table, swap those two seats.
    const swapDeck = (seat, index) => {
      const other = seats.indexOf(index);
      if (other !== -1) seats[other] = seats[seat];
      seats[seat] = index;
    };
    const featured = decks.findIndex(([name]) => name === featuredDeck);
    if (featured !== -1 && !shared) swapDeck(0, featured);
    const code = () => [1,level,deal,...seats.slice(0,count)].join('.');
    const shell = create('dialog','quickmatch');
    shell.setAttribute('aria-labelledby','qm-title');
    const get = s => shell.querySelector(s);
    shell.innerHTML = `
      <header><div><small>SOLO · ${origin === 'replay' ? 'REPLAY LINEUP' : origin === 'atlas' ? 'DECK ATLAS' : shared ? 'SHARED MATCH' : 'COMMANDER'}</small><h2 id="qm-title">Quick match</h2></div>
        <button class="qm-dismiss" aria-label="Close quick match">×</button></header>
      <section class="qm-table">
        <div class="qm-tools">
          <div><span>AI opponents</span><div class="qm-size" role="group" aria-label="AI opponents">
            <button>1</button><button>2</button><button>3</button></div></div>
          <label>Difficulty<select class="qm-level"><option>Easy</option><option>Normal</option><option>Hard</option></select></label>
          <button class="qm-reroll">${icon('shuffle')} Shuffle rivals</button>
        </div>
        <div class="qm-seats" aria-label="Decks"></div>
        <div class="qm-hint">Select a seat to change its deck.</div>
      </section>
      <section class="qm-editor" hidden>
        <div><button class="qm-back">← Back</button><h3></h3><button class="qm-random" title="Choose a random unused deck">${icon('shuffle')} Random</button></div>
        <input type="search" aria-label="Find a deck or commander" placeholder="Find a deck or commander…" maxlength="120">
        <div class="qm-picks"></div>
      </section>
      <footer><p class="qm-notice" role="status"></p>
        <div><button class="qm-share">Copy matchup link</button><button class="qm-temporary">Play without saving</button><button class="qm-go" disabled>Start match →</button></div>
      </footer>`;
    const play = get('.qm-go'), share = get('.qm-share'), select = get('.qm-level');
    const table = get('.qm-table'), editor = get('.qm-editor'), input = get('input');
    const list = get('.qm-picks'), grid = get('.qm-seats');
    // The browser's lazy-load margin can cover several screens of this
    // scrollable list. Keep fetching confined to the visible cards and one row.
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) if (isIntersecting && target.isConnected) {
        target.src = target.dataset.art;
        observer.unobserve(target);
      }
    }, {root:list, rootMargin:'85px 0px'});
    const label = n => n === 0 ? 'Your deck' : 'AI ' + n;
    const picture = (i, lazy) => {
      const image = create('img', ''); image.alt = '';
      image.decoding = 'async';
      if (lazy && observer) {
        image.dataset.art = decks[i][2]; observer.observe(image);
      } else {
        if (lazy) image.loading = 'lazy';
        image.src = decks[i][2];
      }
      return image;
    };
    const notices = () => {
      const account = globalThis.MTGAccount;
      let replace = true;
      try { replace = !!(account?.getLocalRecovery?.() || account?.save); }
      catch { play.disabled = true; get('.qm-notice').textContent = 'The current save is unreadable. You can still play without saving.'; return; }
      play.disabled = !!account?.loading;
      play.textContent = replace ? 'Replace save & play' : 'Start match →';
      get('.qm-notice').textContent = replace ? 'Start replaces the current autosave. Play without saving keeps it.' :
        'Anyone with your link can try this lineup and opening deal.';
      if (replace) U.addBackupLink?.(get('.qm-notice'));
    };
    const unsubscribe = globalThis.MTGAccount?.onChange?.(notices);
    let displayed = [];
    function render() {
      select.selectedIndex = level;
      [...get('.qm-size').children].forEach((btn,i) => btn.setAttribute('aria-pressed', String(count === i+2)));
      grid.dataset.seats = count;
      grid.replaceChildren();
      share.textContent = 'Copy matchup link';
      seats.slice(0,count).forEach((i,n) => {
        const row = create('button', 'qm-slot');
        if (displayed[n] !== i) row.classList.add('is-dealt');
        row.style.setProperty('--seat', n);
        const name = decks[i][0];
        row.setAttribute('aria-label', `Change ${label(n)} · ${name}`);
        const art = picture(i,false);
        const chip = create('small', '', n ? `AI ${n} · ${strategies[n-1]}` : 'You');
        const copy = create('span','qm-name');
        copy.append(create('b','',name), create('span','',leaders(i)));
        const edit = create('span','qm-edit'); edit.innerHTML = icon('edit');
        row.append(art, chip, copy, edit);
        row.onclick = () => choose(n);
        grid.append(row);
      });
      displayed = seats.slice(0, count);
    }
    function choose(n) {
      editor.hidden = false; table.hidden = get('footer').hidden = true;
      get('h3').textContent = label(n);
      const back = () => {
        observer?.disconnect();
        list.replaceChildren();
        editor.hidden = true; table.hidden = get('footer').hidden = false;
        render(); grid.children[n].focus({preventScroll:true});
      };
      get('.qm-back').onclick = back;
      const pick = i => {
        swapDeck(n, i);
        back();
      };
      get('.qm-random').onclick = () => pick(draw(seats));
      const simplify = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
      const drawList = () => {
        observer?.disconnect();
        list.replaceChildren();
        const search = simplify(input.value);
        const ids = decks.map((_,i)=>i).filter(i => simplify(decks[i][0]+' '+decks[i][1]+' '+leaders(i)).includes(search));
        ids.sort((a,b) => decks[a][0].localeCompare(decks[b][0],'en'));
        for (const i of ids) {
          const item = create('button','qm-pick');
          const slot = seats.slice(0,count).indexOf(i);
          const copy = create('span','');
          copy.append(create('b','',decks[i][0]),create('small','',leaders(i)));
          item.append(picture(i,true),copy);
          if (slot !== -1) item.append(create('em','',slot === n ? 'Selected' : 'Swap · ' + label(slot)));
          item.onclick = () => pick(i);
          list.append(item);
        }
        if (!ids.length) list.append(create('p','','No matching decks. Try another name.'));
        list.scrollTop = 0;
      };
      input.value = ''; input.oninput = drawList;
      input.onkeydown = e => {
        if (e.key !== 'Enter' || e.isComposing || list.querySelectorAll('button').length !== 1) return;
        e.preventDefault();
        list.querySelector('button').click();
      };
      drawList(); input.focus({ preventScroll:true });
    }
    [...get('.qm-size').children].forEach((btn,i) => btn.onclick = () => { count=i+2;render(); });
    select.onchange = () => { level=select.selectedIndex;render(); };
    get('.qm-reroll').onclick = () => {
      const previous = seats;
      seats = [previous[0]];
      while (seats.length < 4) seats.push(draw([...previous,...seats]));
      deal = seed(); render();
    };
    share.onclick = async () => {
      const encoded = code(), url = new URL(location.pathname, location.href);
      url.searchParams.set('match', encoded);
      try {
        await navigator.clipboard.writeText(url.href);
        U.recordEvent?.('challenge_copy');
        if (encoded === code()) share.textContent = 'Link copied ✓';
      } catch { window.prompt('Copy matchup link',url.href); }
    };
    get('.qm-temporary').onclick = () => { shell.close(); start(code(), { temporary: true }); };
    play.onclick = () => {
      if (play.disabled) return;
      play.disabled = true;
      const encoded = code();
      U.writePreference('mtgQuickSeats.v1',encoded);
      shell.close();
      start(encoded);
    };
    get('.qm-dismiss').onclick = () => shell.close();
    shell.onclick = event => {
      if (event.target !== shell) return;
      const box = shell.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) shell.close();
    };
    shell.oncancel = e => { if (!editor.hidden) { e.preventDefault(); get('.qm-back').click(); } };
    shell.onclose = () => { observer?.disconnect(); unsubscribe?.(); shell.remove(); };
    render(); notices();
    document.body.append(shell); shell.showModal(); get('.qm-dismiss').focus({preventScroll:true});
  }

  // A deck can also be watched from the full setup gallery when a
  // visitor skipped the landing page. Keep the same lineup confirmation.
  U.previewReplayPod = code => open((code, options)=>U.startQuickMatch(code, options), code, null, 'replay');
  U.previewAtlasPod = code => open((code, options)=>U.startQuickMatch(code, options), code, null, 'atlas');
  U.bindQuickMatch = (page, start, prepare) => {
    const button = page.querySelector('.qm-open');
    if (!button) return;
    U.previewReplayPod = code => { prepare?.(); open(start,code,null,'replay'); };
    U.previewAtlasPod = code => { prepare?.(); open(start,code,null,'atlas'); };
    const preview = name => { prepare?.(); open(start, null, name); };
    button.onclick = () => preview();
    page.querySelectorAll('[data-quick-deck]').forEach(action => {
      action.onclick = () => preview(action.dataset.quickDeck);
    });
    const demo = page.querySelector('.tc-demo-open');
    let requestedTurn=null;
    if (demo) demo.onclick = async () => {
      if (demo.getAttribute('aria-busy') === 'true' || document.querySelector('dialog[open]')) return;
      const message = page.querySelector('.tc-demo-message');
      const report = text => { message.hidden = !text; message.textContent = text; };
      demo.setAttribute('aria-busy','true');
      report('Loading replay…');
      try {
        await U.loadReplayView?.();
        const replay = requestedTurn ? await U.loadReplayLink(requestedTurn) : await U.loadTableReplay();
        report('');
        if (!demo.isConnected || !demo.getClientRects().length || document.querySelector('dialog[open]')) return;
        U.openTableReplay(replay, seat => U.previewReplayPod(replay.pod ? U.exhibitionCode(replay,seat) : replay.code));
      } catch {
        report('Replay unavailable. Select the replay again to retry.');
      } finally {
        requestedTurn=null;
        demo.removeAttribute('aria-busy');
      }
    };
    const url = new URL(location.href);
    const code = url.searchParams.get('match');
    const param = url.searchParams.get('replay') || '';
    const replay = param === '1' || param.startsWith('1.');
    if ((code || replay) && !['room','daily','practice','smokeDeck','onlineSmoke','view'].some(k => url.searchParams.has(k))) {
      url.searchParams.delete('match');
      url.searchParams.delete('replay');
      history.replaceState(null,'',url);
      if (U.decodeQuickMatch(code)) open(start,code);
      else if (replay && !url.searchParams.has('compass')) {
        requestedTurn=param==='1' ? null : param;
        demo?.click();
      }
    }
    return preview;
  };
})();
