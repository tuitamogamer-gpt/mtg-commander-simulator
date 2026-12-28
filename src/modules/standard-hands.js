// A separate sample from the current Standard list. No Game, match history,
// library order or engine RNG is needed to rehearse an opening.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function (U) {
  const isLand = name => U.DEFS[name].types.includes('Land');
  const landCount = names => names.filter(isLand).length;
  const lastTurn = 5;

  // Draw at most five cards without replacement. The two branches cover
  // drawing a land or a spell, conditioning only on the counts seen so far.
  function chance(total, lands, draws, need) {
    if (need <= 0) return 1;
    if (need > Math.min(draws, lands)) return 0;
    if (draws - (total - lands) >= need) return 1;
    return (lands * chance(total - 1, lands - 1, draws - 1, need - 1)
      + (total - lands) * chance(total - 1, lands, draws - 1, need)) / total;
  }

  function create(input, random = Math.random) {
    const {deck, ok, errors} = U.StandardDecks.validate(input);
    if (!ok) throw new Error(errors.join(' '));
    const list = deck.cards.flatMap(({name,n}) => Array(n).fill(name));
    const lands = landCount(list);
    let pool, seven, bottom, draws, mulligans, kept;
    let play = true;
    // Sample a single copy only when it is revealed. Bottomed cards stay
    // out of the pool for the entire five-turn practice.
    const take = () => pool.splice(Math.floor(random() * pool.length), 1)[0];
    function deal(cost) {
      pool = list.slice();
      seven = Array.from({length:7}, take);
      bottom = [];
      draws = [];
      mulligans = cost;
      kept = false;
    }
    deal(0);

    function act(action) {
      if (action === 'reset') deal(0);
      else if (kept) {
        if (action === 'draw' && draws.length + Number(play) < lastTurn) draws.push(take());
      } else if (action === 'play' || action === 'draw-first') play = action === 'play';
      else if (action === 'mulligan' && mulligans < 7) deal(mulligans + 1);
      else if (action === 'keep' && bottom.length === mulligans) kept = true;
      else if (/^bottom:[0-6]$/.test(action)) {
        const index = Number(action.at(-1));
        if (bottom.includes(index)) bottom.splice(bottom.indexOf(index), 1);
        else if (bottom.length < mulligans) bottom.push(index);
      }
    }
    function view() {
      const hand = seven.filter((_,i) => !bottom.includes(i));
      const unseen = list.length - seven.length - draws.length;
      const remaining = lands - landCount(seven) - landCount(draws);
      const turn = draws.length + Number(play);
      const targets = [3,4,5].map(goal => {
        const available = goal - Number(play);
        const need = goal - landCount(hand) - landCount(draws.slice(0,available));
        const odds = bottom.length === mulligans
          ? chance(unseen, remaining, Math.max(0, goal - turn), need) : null;
        return {goal, odds, resolved:turn >= goal};
      });
      return {deck:deck.name, play, kept, mulligans, hand, seven:seven.slice(), bottom:bottom.slice(),
        draws:draws.slice(), unseen, remaining, targets, nextTurn:turn < lastTurn ? turn + 1 : null};
    }
    return {act, view};
  }

  const percent = p => p == null ? '—' : p > 0 && p < .001 ? '&lt;0.1%' : p < 1 && p > .999 ? '&gt;99.9%'
    : Number((p * 100).toFixed(1)) + '%';
  const count = (n, label) => n + ' ' + label + (n === 1 ? '' : 's');

  function open(deck, {esc}) {
    const sample = create(deck);
    const dialog = document.createElement('dialog');
    dialog.className = 'std-modal std-hands';
    dialog.setAttribute('aria-labelledby','std-hands-title');
    dialog.innerHTML = `<header><div><small>Practice hand</small><h2 id="std-hands-title">${esc(sample.view().deck)}</h2></div>
      <button type="button" aria-label="Close practice" data-hand="close">×</button></header>
      <div class="std-hands-body"></div>`;
    const body = dialog.querySelector('.std-hands-body');
    const button = (code, label, attrs = '') => `<button type="button" data-hand="${code}" ${attrs}>${label}</button>`;
    let inspect;

    function render() {
      const s = sample.view();
      const choosing = !s.kept && s.mulligans > 0;
      const missing = s.mulligans - s.bottom.length;
      const names = s.kept ? s.hand : s.seven;
      const cards = names.map((name,i) => {
        const def = U.DEFS[name];
        const url = U.cardImageURL(name, 'art');
        const art = url !== U.CARD_IMAGE_PLACEHOLDER && /^(\.\/assets\/|blob:)/.test(url)
          ? `<img alt="" class="${url.includes('/cards/art/') ? '' : 'std-hands-scan'}" src="${esc(url)}">`
          : U.icon(isLand(name) ? 'map' : 'cards');
        const bottomed = choosing && s.bottom.includes(i);
        const label = bottomed ? '↓ Bottom' : isLand(name) ? 'Land' : U.manaCostHTML(def.cost) || esc(def.types[0]);
        return button((choosing ? 'bottom:' : 'inspect:') + i,
          `<span class="std-hands-art">${art}</span><strong>${esc(name)}</strong><span class="std-hands-cost">${label}</span>`,
          choosing ? `aria-pressed="${bottomed}" ${!missing && !bottomed ? 'disabled' : ''}` : `aria-expanded="${inspect === 'inspect:'+i}"`);
      }).join('');
      const status = choosing ? `Select ${count(s.mulligans,'card')} for the bottom · ${s.bottom.length} of ${s.mulligans}`
        : `${s.kept ? 'Kept' : 'Opening'} · ${count(names.length,'card')} · ${count(landCount(names),'land')}`;
      const options = s.kept ? `<small>${s.play ? 'On the play' : 'On the draw'}</small>`
        : `<div class="std-options">${button('play','On the play',`aria-pressed="${s.play}"`)}
          ${button('draw-first','On the draw',`aria-pressed="${!s.play}"`)}</div>`;
      const actions = s.kept
        ? (s.nextTurn ? button('draw', 'Draw for turn ' + s.nextTurn, 'class="std-primary"') : '<b>Turn 5 complete</b>')
        : (s.mulligans < 7 ? button('mulligan','Mulligan to ' + (6 - s.mulligans)) : '')
          + button('keep','Keep ' + (7 - s.mulligans), 'class="std-primary" ' + (missing ? 'disabled' : ''));
      const line = s.draws.map((name,i) => button('drawn:'+i,
        `<small>Turn ${i+1+Number(s.play)}</small>${esc(name)}`, `aria-expanded="${inspect === 'drawn:'+i}"`)).join('');
      const odds = s.targets.map(({goal,odds,resolved}) => {
        const result = resolved ? (odds ? 'Hit' : 'Missed') : percent(odds);
        return `<div><span>${goal} lands by turn ${goal}</span><b>${result}</b>
          <i style="--chance:${(odds || 0) * 100}%"></i></div>`;
      }).join('');
      const name = inspect && (inspect.startsWith('drawn') ? s.draws : names)[Number(inspect.split(':')[1])];
      const def = name && U.DEFS[name];
      const details = def ? `<aside><b>${esc(name)}</b> · ${esc(def.types.join(' '))}
        ${def.power != null ? esc(def.power + '/' + def.toughness) : ''}
        <div class="std-text">${esc(def.oracle || 'No additional rules text.')}</div></aside>` : '';
      body.innerHTML = `<div class="std-hands-mode"><b role="status">${status}</b>${options}</div>
        <div class="std-hands-cards">${cards}</div>
        ${line ? `<div class="std-hands-draws">${line}</div>` : ''}
        ${details}
        <div class="std-hands-actions">${button('reset','New hand')}${actions}</div>
        <section aria-label="Land odds">
          <strong>${count(s.remaining,'land')} in ${s.unseen} unseen cards</strong>
          ${s.nextTurn ? ` · ${percent(s.remaining / s.unseen)} on the next draw` : ''}
          <div class="std-hands-odds">${odds}</div>
          <small>${missing ? 'Finish choosing cards to see the odds.' : 'Counts front faces and regular draws only. Ignores card effects.'}</small>
        </section>`;
    }
    dialog.onclick = event => {
      const trigger = event.target.closest('button[data-hand]');
      if (!trigger || trigger.disabled) return;
      const code = trigger.dataset.hand;
      if (code === 'close') return dialog.close();
      if (/^(inspect|drawn):/.test(code)) inspect = inspect === code ? null : code;
      else {
        inspect = code.startsWith('bottom:') && trigger.getAttribute('aria-pressed') === 'false' ? code : null;
        sample.act(code);
      }
      render();
      const next = body.querySelector(`[data-hand="${code}"]:enabled`) ||
        body.querySelector('.std-primary:enabled') || body.querySelector('[data-hand="reset"]');
      next.focus({preventScroll:true});
      if (inspect) body.querySelector('aside')?.scrollIntoView({block:'nearest'});
      if (code === 'mulligan' || code === 'reset') dialog.scrollTop = 0;
    };
    dialog.onclose = () => dialog.remove();
    dialog.practiceView = sample.view;
    render();
    document.querySelector('#setup .std-shell').append(dialog);
    dialog.showModal();
    return dialog;
  }
  U.StandardHands = {create, open, view:() => globalThis.document?.querySelector('.std-hands[open]')?.practiceView() || null};
})(MTG);
