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

  // Comparison uses only loaded deck records. A custom deck name or card
  // name is always assigned as text, never interpreted as dialog markup.
  MTG.openDeckComparison = ({root, trigger, catalog, matches, pair, commandersFor, choose}) => {
    const node = (tag, cls, text) => {
      const item = document.createElement(tag);
      if (cls) item.className = cls;
      if (text != null) item.textContent = text;
      return item;
    };
    const dialog = node('dialog', 'deckcompare');
    dialog.setAttribute('aria-labelledby', 'dc-compare-title');
    dialog.innerHTML = `
      <header class="dcp-top">
        <h2 id="dc-compare-title">Compare decks</h2>
        <button type="button" class="dcp-close" aria-label="Close comparison" autofocus>×</button>
      </header>
      <div class="dcp-pair"></div>
      <div class="dcp-tabs" role="group" aria-label="Compare by">
        <button type="button" data-view="overview">Overview</button>
        <button type="button" data-view="a">A only <b></b></button>
        <button type="button" data-view="shared">Shared <b></b></button>
        <button type="button" data-view="b">B only <b></b></button>
      </div>
      <div class="dcp-body" tabindex="0" role="region" aria-label="Comparison">
        <section class="dcp-overview"></section>
        <section class="dcp-details" hidden>
          <div class="dcp-filter"><input type="search" autocomplete="off" aria-label="Find cards by name or type" placeholder="Name or type…"><small></small></div>
          <div class="dcp-cards" aria-label="Card details" role="group"></div>
          <p class="dcp-empty"></p>
        </section>
      </div>
      <footer class="dcp-foot"></footer>
      <div class="sr-only" role="status" aria-live="polite"></div>`;
    const $ = selector => dialog.querySelector(selector);
    const tabs = [...dialog.querySelectorAll('[data-view]')];
    const search = $('input');
    const list = $('.dcp-cards');
    const status = $('[role="status"]');
    const group = new Set(matches);
    const grouped = group.size > 0 && group.size < catalog.length;
    const labels = ['A', 'B'];
    const sorted = [...catalog].sort((a, b) => a.name.localeCompare(b.name));
    let data, lists, view = 'overview';

    function close(record) {
      dialog.close();
      dialog.remove();
      if (record) choose(record);
      else if (trigger.isConnected) trigger.focus({preventScroll: true});
    }
    $('.dcp-close').onclick = () => close();
    dialog.oncancel = event => { event.preventDefault(); close(); };
    dialog.onclick = event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
    };

    const slots = labels.map((letter, index) => {
      const slot = node('div', 'dcp-slot');
      const art = node('div', 'dcp-art');
      const colors = node('div', 'dcp-colors');
      const title = node('b', 'dcp-name');
      const commander = node('span', 'dcp-commander');
      const choice = node('select', 'dcp-select');
      choice.setAttribute('aria-label', 'Choose deck ' + letter);
      const use = node('button', 'dcp-use', 'Use deck ' + letter + ' →');
      use.type = 'button';
      use.onclick = () => close(pair[index]);
      const addChoices = (parent, decks) => {
        for (const record of decks) parent.append(new Option(record.name, record.name));
      };
      if (grouped) {
        const subset = node('optgroup');
        subset.label = 'Current results';
        const rest = node('optgroup');
        rest.label = 'Other decks';
        addChoices(subset, matches);
        addChoices(rest, sorted.filter(item => !group.has(item)));
        choice.append(subset, rest);
      } else addChoices(choice, sorted);
      choice.onchange = () => {
        const selected = catalog.find(record => record.name === choice.value);
        if (selected && selected !== pair[1 - index]) pair[index] = selected;
        refresh();
      };
      slot.append(art, node('span', 'dcp-letter', letter), colors, title, commander, choice);
      $('.dcp-pair').append(slot);
      $('.dcp-foot').append(use);
      return record => {
        choice.value = record.name;
        for (const option of choice.options) option.disabled = option.value === pair[1 - index].name;
        title.textContent = record.name;
        commander.textContent = record.commanders.join(' + ');
        choice.title = `Change deck ${letter} · ${record.name} · ${commander.textContent}`;
        choice.setAttribute('aria-description', commander.textContent);
        use.setAttribute('aria-label', `Use deck ${letter}, ${record.name}, and build the pod`);
        art.replaceChildren(...record.commanders.map(name => {
          const face = name.split(' // ')[0];
          const img = node('img');
          img.alt = '';
          img.src = MTG.CARD_ART_PATHS[face] || MTG.CARD_IMAGE_PATHS[face] || MTG.CARD_IMAGE_PLACEHOLDER;
          img.onerror = () => MTG.imgFail(img);
          return img;
        }));
        colors.replaceChildren(...(record.colors.length ? record.colors : ['C']).map(color => {
          const img = node('img');
          img.alt = `{${color}}`;
          img.src = `./assets/mana/${color}.svg`;
          return img;
        }));
      };
    });

    function overview() {
      const area = $('.dcp-overview');
      const {sides} = data;
      const metric = (label, value) => {
        const line = node('div', 'dcp-metric');
        line.setAttribute('role', 'group');
        line.append(node('b', '', value(sides[0])), node('span', '', label), node('b', '', value(sides[1])));
        line.setAttribute('aria-label', `${label}. A ${value(sides[0])}. B ${value(sides[1])}.`);
        return line;
      };
      const chart = node('div', 'dcp-chart');
      const max = Math.max(1, ...sides.flatMap(side => side.curve.bins));
      for (let i = 0; i < 8; i++) {
        const bin = node('div', 'dcp-bin');
        const label = i === 7 ? '7+' : String(i);
        bin.setAttribute('role', 'img');
        bin.setAttribute('aria-label', `${label} mana. A ${sides[0].curve.bins[i]}. B ${sides[1].curve.bins[i]}.`);
        for (const side of sides) {
          const n = side.curve.bins[i];
          const bar = node('div', 'dcp-bar');
          bar.style.setProperty('--height', `${100 * n / max}%`);
          bar.append(node('b', '', n));
          bin.append(bar);
        }
        bin.append(node('span', '', label));
        chart.append(bin);
      }
      const types = new Set(sides.flatMap(side => [...side.types.keys()]));
      const order = [...types].sort((a, b) => a.localeCompare(b));
      area.replaceChildren(
        metric('Average mana', side => side.curve.spells ? side.curve.average.toFixed(2) : '—'),
        metric('Lands', side => side.curve.lands),
        metric('2–4 lands in first 7', side => side.opening == null ? '—' : `${(100 * side.opening).toFixed(1)}%`),
        node('p', 'dcp-note', 'Opening odds exclude commanders and assume a fresh shuffle before mulligans.'),
        node('h3', '', 'Mana curve'), chart,
        node('p', 'dcp-note', 'Nonland cards including commanders. X counts as zero.'),
        node('h3', '', 'Card types'),
        ...order.map(type => metric(type, side => side.types.get(type) || 0)),
        node('p', 'dcp-note', 'Each card counts toward all its types. The card lists compare distinct names and show copies in A and B.')
      );
    }

    function renderCards() {
      const query = MTG.deckSearchText(search.value);
      const rows = lists[view].filter(({name}) => {
        const def = MTG.DEFS[name];
        return MTG.deckSearchText([name, ...def.types, ...(def.subtypes || [])].join(' ')).includes(query);
      });
      list.replaceChildren(...rows.map(({name, counts}, index) => {
        const def = MTG.DEFS[name];
        const details = node('details');
        const summary = node('summary');
        const label = node('span', 'dcp-card-name');
        label.append(node('b', '', name), node('small', '', [def.types.join(' '), def.cost].filter(Boolean).join(' · ')));
        summary.tabIndex = index ? -1 : 0;
        summary.append(label, ...counts.map((n, i) => node('b', '', `${labels[i]} ×${n}`)));
        const rules = node('p', 'dcp-rules', def.oracle || 'No rules text.');
        details.append(summary, rules);
        return details;
      }));
      $('.dcp-filter small').textContent = `${rows.length} ${MTG.plural(rows.length, 'name')}`;
      $('.dcp-empty').textContent = rows.length ? '' : query ? 'No matching cards. Try a different name or type.' : 'No cards in this group.';
      status.textContent = `${pair[0].name} and ${pair[1].name}. ${tabs.find(tab => tab.dataset.view === view).firstChild.textContent.trim()}. ${rows.length} names. Use arrow keys to browse and Enter for rules.`;
    }

    list.onfocusin = event => {
      const last = list.querySelector('[tabindex="0"]');
      if (last) last.tabIndex = -1;
      event.target.tabIndex = 0;
    };
    list.onkeydown = event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const cards = [...list.querySelectorAll('summary')];
      const current = cards.indexOf(event.target);
      const steps = {ArrowUp: current - 1, ArrowDown: current + 1, Home: 0, End: cards.length - 1};
      if (current < 0 || !Object.hasOwn(steps, event.key)) return;
      event.preventDefault();
      cards[Math.max(0, Math.min(cards.length - 1, steps[event.key]))].focus();
    };
    search.oninput = () => { renderCards(); $('.dcp-body').scrollTop = 0; };
    function show(next) {
      view = next;
      for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.view === view));
      $('.dcp-overview').hidden = view !== 'overview';
      $('.dcp-details').hidden = view === 'overview';
      if (view === 'overview') status.textContent = `Comparing ${pair[0].name} with ${pair[1].name}. ${data.shared.length} shared names.`;
      else renderCards();
      $('.dcp-body').scrollTop = 0;
    }
    function refresh() {
      const selected = pair.map(record => ({...record, commanders: commandersFor(record)}));
      data = MTG.compareDecks(...selected);
      lists = {a: data.only[0], shared: data.shared, b: data.only[1]};
      slots.forEach((render, i) => render(selected[i]));
      for (const tab of tabs.slice(1)) tab.querySelector('b').textContent = lists[tab.dataset.view].length;
      overview();
      show(view);
    }
    for (const tab of tabs) tab.onclick = () => show(tab.dataset.view);
    refresh();
    root.append(dialog);
    dialog.showModal();
  };
})();
