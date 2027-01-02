'use strict';
(() => {

  const U = globalThis.MTG || (globalThis.MTG = {});
  const decks = U.DAILY_DECKS;
  const ms = 86400000;
  const iso = n => new Date(n * ms).toISOString().slice(0, 10);
  const dayNow = () => Math.floor(Date.now() / ms);
  const getDay = date => {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const d = Date.parse(date) / ms;
    return Number.isInteger(d) && iso(d) === date ? d : null;
  };
  const styles = [
    ['aggressive', 'Aggressive'], ['passive', 'Defensive'], ['teaser', 'Saboteur'],
    ['balanced', 'Balanced'], ['opportunist', 'Opportunist'],
  ];
  const mod = (n, k) => ((n % k) + k) % k;

  // The step is coprime to the 180-deck season. A player sees the entire
  // collection once per cycle. Rival decks are sampled without replacement.
  function lineup(day) {
    const row = decks[mod(day * 71, decks.length)];
    let state = (day ^ 0x4f8a91) >>> 0;
    const take = pool => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return pool.splice(Math.floor(state / 4294967296 * pool.length), 1)[0];
    };
    const others = decks.filter(candidate => candidate !== row);
    const personas = styles.slice();
    const rivals = Array.from({ length: 3 }, () => ({ row: take(others), style: take(personas) }));
    return { row, rivals };
  }

  U.dailyPod = date => {
    const day = getDay(date);
    if (day === null) throw new Error('Invalid challenge date.');
    const {row, rivals} = lineup(day);
    return {
      deck: row[0], seed: '7' + date.replaceAll('-', ''), difficulty: 'normal',
      ai: 3, aiDecks: rivals.map(r => r.row[0]), aiStyles: rivals.map(r => r.style[0]),
      aiRandomCommanders: false, sumPartnerDamage: false, diplomacyEnabled: false,
    };
  };
  const storageKey = 'mtgDailyPod.v1';
  function results() {
    const stored = U.readPreference(storageKey, {});
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  }

  // Recognize a resumed challenge without changing the cloud checkpoint schema.
  U.dailyChallengeDate = setup => {
    const match = /^7(\d{4})(\d{2})(\d{2})$/.exec(setup?.seed);
    if (!match) return;
    const date = match.slice(1).join('-');
    if (getDay(date) === null) return;
    const expected = U.dailyPod(date);
    if (expected.deck !== setup.deck || setup.difficulty !== expected.difficulty || setup.ai !== expected.ai ||
        setup.diplomacyEnabled || setup.sumPartnerDamage || setup.aiRandomCommanders ||
        !['aiDecks','aiStyles'].every(k => setup[k]?.length === expected[k].length && expected[k].every((v, i) => setup[k][i] === v))) return;
    return date;
  };
  U.recordDailyResult = (setup, won, turns) => {
    const date = U.dailyChallengeDate(setup);
    if (!date) return;
    const history = results();
    const previous = history[date];
    if (previous?.won && (!won || previous.turns <= turns)) return;
    history[date] = { won: !!won, turns: Math.max(1, Math.trunc(turns)) };
    U.writePreference(storageKey, history);
  };

  const format = (day, options) => new Date(day * ms).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
  const dateLabel = day => format(day, { month: 'short', day: 'numeric' });
  const esc = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const status = result => result?.won ? 'Won' : result ? 'Played' : '';
  const icon = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 12h15m-6-6 6 6-6 6"/></svg>';

  function openChallenge(day, start) {
    const dialog = document.createElement('dialog');
    dialog.className = 'pod-challenge';
    dialog.setAttribute('aria-labelledby', 'pod-challenge-title');
    dialog.innerHTML = `<button type="button" class="pod-dismiss" aria-label="Close daily pod">×</button>
      <div class="pod-content">
        <div class="pod-lineup"></div>
        <nav class="pod-days" aria-label="Last seven challenges"></nav>
        <div class="pod-sharing">
          <button class="pod-share" type="button">Copy link</button>
          <button class="pod-invite" type="button">Challenge a friend</button>
        </div>
      </div>
      <p class="pod-note" role="status"></p>
      <footer>
        <button type="button" class="pod-temporary">Play without saving</button>
        <button type="button" class="pod-start" disabled>Play this pod ${icon}</button>
      </footer>`;
    const find = selector => dialog.querySelector(selector);
    const last = dayNow();
    const history = results();
    const days = Array.from({length:7}, (_, i) => last - 6 + i);
    if (day < days[0]) days[0] = day;
    const note = find('.pod-note');
    const play = find('.pod-start');
    const share = find('.pod-share');
    const show = selected => {
      day = selected;
      share.textContent = 'Copy link';
      const {row, rivals} = lineup(day);
      const result = history[iso(day)];
      const turns = Number.isSafeInteger(result?.turns) ? result.turns : 0;
      const invite = find('.pod-invite');
      invite.hidden = !U.challengeFriend;
      invite.textContent = result ? 'Result card · Challenge a friend' : 'Challenge a friend';
      invite.onclick = () => U.challengeFriend?.({ date:iso(day), won:result?.won, turns, publish:true });
      find('.pod-lineup').innerHTML = `
        <div class="pod-banner" style="--pod-art:url('${new URL(row[2],document.baseURI).href}')">
          <span>Daily pod &nbsp; / &nbsp; ${dateLabel(day)} UTC</span>
          <h2 id="pod-challenge-title">${esc(row[0])}</h2>
          <p>${esc(row[1])}</p>
        </div>
        <div class="pod-matchup"><strong>Three AI opponents</strong><span>${result ? status(result) + ' · ' + turns + ' turns' : 'Normal difficulty'}</span></div>
        <ul>${rivals.map(({row, style}) => `<li><img src="${row[2]}" alt=""><div><b>${esc(row[0])}</b><small>${esc(row[1])}</small></div><span>${style[1]}</span></li>`).join('')}</ul>`;
      for (const button of find('.pod-days').children) {
        button.setAttribute('aria-pressed', String(Number(button.dataset.day) === day));
      }
    };
    for (const d of days) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.day = d;
      button.dataset.result = status(history[iso(d)]);
      button.setAttribute('aria-label', dateLabel(d) + ' ' + button.dataset.result);
      const label = d === last ? 'Today' : d < last - 6 ? 'Link' : format(d, {weekday:'short'});
      button.innerHTML = `<small>${label}</small><b>${button.dataset.result === 'Won' ? '✓' : iso(d).slice(-2)}</b>`;
      button.onclick = () => show(d);
      find('.pod-days').append(button);
    }
    function inform() {
      const account = globalThis.MTGAccount;
      let hasSave;
      try { hasSave = account?.getLocalRecovery?.() || account?.save; }
      catch { play.disabled = true; note.textContent = 'The current save is unreadable. You can still play without saving.'; return; }
      play.innerHTML = (hasSave ? 'Replace save &amp; play ' : 'Play this pod ') + icon;
      note.textContent = hasSave ? 'Saving replaces your autosave. Unsaved games skip Daily results.' :
        'Everyone gets the same deal. Win in as few turns as possible.';
      if (hasSave) U.addBackupLink?.(note);
      play.disabled = !!account?.loading;
    }
    const unsubscribe = globalThis.MTGAccount?.onChange?.(inform);
    share.onclick = async () => {
      const url = new URL(location.pathname, location.href);
      url.searchParams.set('daily', iso(day));
      try {
        await navigator.clipboard.writeText(url.href);
        if (url.searchParams.get('daily') === iso(day)) share.textContent = 'Copied ✓';
      } catch { window.prompt('Copy the daily pod link', url.href); }
    };
    find('.pod-temporary').onclick = () => { dialog.close(); start(iso(day), { temporary: true }); };
    play.onclick = () => { dialog.close(); start(iso(day)); };
    find('.pod-dismiss').onclick = () => dialog.close();
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => { unsubscribe?.(); dialog.remove(); }, {once:true});
    show(day);
    inform();
    document.body.appendChild(dialog);
    dialog.showModal();
    play.focus({preventScroll:true});
  }

  U.bindDailyPod = (page, start) => {
    const button = page.querySelector('.pod-today');
    if (!button) return;
    const today = dayNow();
    const { row } = lineup(today);
    const result = status(results()[iso(today)]);
    button.querySelector('img').src = row[2];
    button.querySelector('small').textContent = `${row[0]}${result ? ' · ' + result : ''}`;
    button.title = `${dateLabel(today)} · ${row[1]} against three AI rivals`;
    button.onclick = () => openChallenge(dayNow(), start);
    const url = new URL(location.href);
    const shared = url.searchParams.get('daily') === 'today' ? today : getDay(url.searchParams.get('daily'));
    if (shared !== null && shared <= today && !['room','view','onlineSmoke','smokeDeck'].some(k => url.searchParams.has(k))) {
      url.searchParams.delete('daily');
      history.replaceState(null, '', url);
      openChallenge(shared, start);
    }
  };

})();
