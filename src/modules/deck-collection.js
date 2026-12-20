// Deck spotlight tools use the selected list only. A practice draw never
// constructs a game, consumes its seed or mutates a saved deck.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  MTG.deckCollection = (deck, commanders) => {
    const counts = new Map();
    for (const { name, n } of deck.cards) counts.set(name, (counts.get(name) || 0) + n);
    // Like Game.buildDeck, take one physical copy for each commander.
    const command = [];
    for (const name of commanders) {
      if (!counts.get(name)) continue;
      command.push({ name, n: 1, commander: true });
      counts.set(name, counts.get(name) - 1);
    }
    const main = [...counts].filter(([, n]) => n > 0).map(([name, n]) => ({ name, n }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const lines = rows => rows.map(({ n, name }) => `${n} ${name}`);
    return {
      cards: [...command, ...main],
      text: ['Commander', ...lines(command), '', 'Deck', ...lines(main), ''].join('\n'),
      shuffle: (random = Math.random) => MTG.shuffle(main.flatMap(({ name, n }) => Array(n).fill(name)), random),
    };
  };

  MTG.renderDeckCollection = (section, { name, deck, commanders, query, openCardPreview }) => {
    const collection = MTG.deckCollection(deck, commanders);
    const count = rows => rows.reduce((sum, row) => sum + row.n, 0);
    const total = count(collection.cards);
    const typeText = (name, commander) => {
      const def = MTG.DEFS[name];
      return [commander ? 'Commander' : '', def.types.join(' '), def.subtypes?.join(' ')].filter(Boolean).join(' · ');
    };
    const cards = collection.cards.map(card => ({
      ...card, search: MTG.deckSearchText([card.name, typeText(card.name, card.commander)].join(' ')),
    }));
    section.innerHTML = `
      <div class="dc-heading">
        <h3>Decklist</h3>
        <a class="dc-export" download>Download .txt</a>
        <button type="button" class="dc-toggle" aria-pressed="false">${MTG.icon('cards')} Sample hand</button>
      </div>
      <div class="dc-filters">
        <input type="search" placeholder="Name or type…" autocomplete="off" aria-label="Find cards in this deck by name or type">
        <select aria-label="Filter this deck by card type"><option value="">All types</option></select>
      </div>
      <div class="dc-draw" hidden>
        <button type="button" class="dc-redraw">New hand</button>
        <button type="button" class="dc-next">Draw one</button>
        <small>Practice draws only. Your game starts with a fresh shuffle.</small>
      </div>
      <p class="dc-count" role="status"></p>
      <div class="dc-cards" role="group" aria-label="Cards. Use the arrow keys to browse and Enter for details."></div>`;
    const $ = selector => section.querySelector(selector);
    const list = $('.dc-cards');
    const summary = $('.dc-count');
    const download = $('.dc-export');
    const toggle = $('.dc-toggle');
    const search = $('input');
    const types = $('select');
    const next = $('.dc-next');
    download.download = (name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 90) || 'deck') + '.txt';
    download.href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(collection.text);
    download.title = `Export ${total} cards including your commanders`;
    const allTypes = [...new Set(cards.flatMap(card => MTG.DEFS[card.name].types))].sort();
    for (const type of allTypes) {
      const amount = count(cards.filter(card => MTG.DEFS[card.name].types.includes(type)));
      types.add(new Option(`${type} (${amount})`, type));
    }

    function cardButton({ name, n, commander }, hand = false) {
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = -1;
      button.className = 'dc-card';
      button.dataset.card = name;
      const label = document.createElement('span');
      const title = document.createElement('b');
      title.textContent = name;
      const subtitle = document.createElement('small');
      subtitle.textContent = typeText(name, commander);
      label.append(title, subtitle);
      const cost = document.createElement('span');
      cost.className = 'dc-mana';
      cost.textContent = MTG.DEFS[name].cost || '';
      if (hand) {
        const image = document.createElement('img');
        image.alt = '';
        image.className = 'dc-picture';
        image.onerror = () => MTG.imgFail(image);
        image.src = MTG.cardImageURL(name);
        button.appendChild(image);
      } else {
        const qty = document.createElement('span');
        qty.className = 'dc-qty';
        qty.textContent = `${n}×`;
        button.appendChild(qty);
      }
      button.append(label, cost);
      return button;
    }

    // A hundred cards should be one stop when tabbing through setup.
    const makeCurrent = card => {
      const current = list.querySelector('[tabindex="0"]');
      if (current) current.tabIndex = -1;
      if (card) card.tabIndex = 0;
    };
    list.onfocusin = event => makeCurrent(event.target.closest('.dc-card'));
    list.onkeydown = event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const buttons = [...list.children];
      const index = buttons.indexOf(event.target);
      if (index === -1) return;
      const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length;
      const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns, Home: -index, End: buttons.length };
      if (!Object.hasOwn(steps, event.key)) return;
      event.preventDefault();
      buttons[Math.max(0, Math.min(buttons.length - 1, index + steps[event.key]))].focus();
    };
    list.onclick = event => {
      const button = event.target.closest('.dc-card');
      if (!button) return;
      const names = [...new Set([...list.children].map(item => item.dataset.card))];
      openCardPreview(button.dataset.card, button, names);
    };

    function renderList() {
      const text = MTG.deckSearchText(search.value);
      const rows = cards.filter(card => (!types.value || MTG.DEFS[card.name].types.includes(types.value)) &&
        card.search.includes(text));
      const visible = count(rows);
      summary.textContent = visible
        ? `${visible === total ? total : visible + ' of ' + total} cards · Select a card to read its rules`
        : 'No matching cards. Try a different name or type.';
      list.replaceChildren(...rows.map(card => cardButton(card)));
      makeCurrent(list.firstElementChild);
      list.scrollTop = 0;
    }
    search.value = query;
    search.oninput = types.onchange = renderList;

    let library = [];
    let hand = [];
    function draw(n) {
      for (const name of library.splice(0, n)) {
        hand.push(name);
        list.appendChild(cardButton({ name }, true));
      }
      const lands = hand.filter(card => MTG.DEFS[card].types.includes('Land')).length;
      const latest = hand.length > 7 ? ` · Drew ${hand.at(-1)}` : '';
      summary.textContent = `${hand.length} cards · ${lands} ${MTG.plural(lands, 'land')} · ${library.length} left${latest}`;
      next.disabled = library.length === 0;
      list.style.setProperty('--dc-columns', Math.min(hand.length, 9));
      makeCurrent(n === 1 ? list.lastElementChild : list.firstElementChild);
      list.scrollTop = n === 1 ? list.scrollHeight : 0;
    }
    function deal() {
      library = collection.shuffle();
      hand = [];
      list.replaceChildren();
      draw(7);
    }
    next.onclick = () => draw(1);
    $('.dc-redraw').onclick = deal;
    toggle.onclick = () => {
      const sample = section.classList.toggle('dc-sampling');
      toggle.setAttribute('aria-pressed', String(sample));
      toggle.innerHTML = MTG.icon(sample ? 'library' : 'cards') + (sample ? 'Back to list' : 'Sample hand');
      $('.dc-filters').hidden = sample;
      $('.dc-draw').hidden = !sample;
      if (sample) deal(); else renderList();
      section.scrollIntoView({ block: 'start', behavior: 'instant' });
    };
    renderList();
  };
})();
