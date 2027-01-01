// Command Table is presentation only. Every decision retains its engine callback.
'use strict';
import { renderCombatTable } from './combat-table.js';
import { prepareBattlefieldCombat, renderBattlefieldCombat, queueCombatConnections } from './battlefield-combat.js';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  const decisionsShowingTable = new Set(['chooseTargets', 'choosePlayer', 'attackers', 'blockers']);
  U.commandTableFocus = function (game, viewer, preferred, decision, followActive = false) {
    const viewerIndex = game.players.indexOf(viewer);
    const opponents = Array.from({ length: Math.max(0, game.players.length - 1) }, (_, index) =>
      game.players[(viewerIndex + index + 1) % game.players.length]).filter(player => !player.lost);
    const active = opponents.find(player => player.idx === game.turnPlayer?.idx);
    const focused = (followActive && active) || opponents.find(player => player.idx === preferred) || active || opponents[0] || null;
    return { opponents, focused, showAll: decisionsShowingTable.has(decision) };
  };
  if (typeof document === 'undefined' || !U.UI) return;
  const P = U.UI.prototype;
  const mobileLayout = window.matchMedia('(max-width: 900px)');
  // A compact review is private to one priority window. A new stack object
  // or another player's decision must always start with the full review.
  const dockedReviews = new WeakMap();
  let currentUI = null;
  U.releaseCommandTable = ui => { if (currentUI === ui) currentUI = null; };
  const refreshLayout = () => {
    if (document.body.classList.contains('game-active')) currentUI?.render();
  };
  mobileLayout.addEventListener('change', refreshLayout);
  const node = (tag, cls, text) => {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const button = (cls, text, handler) => {
    const element = node('button', cls, text);
    element.type = 'button'; element.onclick = handler;
    return element;
  };
  const icon = name => {
    const element = node('span', 'ct-icon');
    element.innerHTML = U.icon(name);
    element.setAttribute('aria-hidden', 'true');
    return element;
  };
  const commanders = player => player.commanders?.length ? player.commanders : player.command || [];
  const publicLeader = (player, card) => card && !card.faceDown &&
    (player.command?.includes(card) || ['battlefield','graveyard','exile','stack'].includes(card.zone)) &&
    card.name && card.name !== 'Hidden card';
  const setVitals = (heading, player, game) => {
    heading.style.setProperty('--life-fill', Math.max(0, Math.min(100, player.life * (game.format === 'standard' ? 5 : 2.5))) + '%');
    heading.classList.toggle('ct-acting', player === game.turnPlayer);
  };
  const portrait = player => {
    const commander = commanders(player)[0];
    const element = node('img', 'ct-portrait');
    element.alt = ''; element.loading = 'lazy';
    // Commander identity is public. Never derive art from hand/library contents.
    element.src = commander ? U.cardImageURL(commander.name, 'art') : player.deck?.format === 'standard'
      ? './assets/mana/' + (player.deck.colors?.[0] || 'C') + '.svg' : U.BLANK_PX;
    element.onerror = event => U.imgFail(event.currentTarget);
    return element;
  };
  // When a lane is vacant, carry that seat's public commander art across
  // the far edge. The label stays intact for assistive technology and the
  // empty lane remains a single drop target.
  const markEmptyLane = (board, heading) => {
    if (mobileLayout.matches) return;
    const empty = board.querySelector('.emptystrip, .mybattlefieldmain > .emptyrow');
    if (!empty) return;
    const art = heading.querySelector('.ct-portrait')?.src;
    if (art && art !== U.BLANK_PX) empty.style.setProperty('--empty-art', `url(${JSON.stringify(art)})`);
  };

  // A single visible opponent lets the two players share one illustrated
  // field. Only the decoration spans seats. The real lanes, hand, targets
  // and decisions stay in their original, independently scrollable regions.
  function sunspireTable(ui, root, focus, rail) {
    const sunspire = root.dataset.playmat === 'sunspire';
    const single = !mobileLayout.matches && sunspire &&
      (focus.opponents.length === 1 || !root.classList.contains('ct-grid-view')) &&
      !!focus.focused && !root.matches('.ct-battlefield-combat,.ct-review-docked');
    root.classList.toggle('sunspire-duel', single);
    if (sunspire && !mobileLayout.matches) {
      for (const label of root.querySelectorAll('.supportlane > .boardlanelabel')) {
        label.title = label.textContent;
        label.setAttribute('aria-label', label.textContent);
        label.textContent = 'SUPPORT';
      }
    }
    if (!single) return;

    const field = node('div', 'sunspire-field');
    field.setAttribute('aria-hidden', 'true');
    for (const title of ['Creatures', 'Support', 'Lands · Mana']) {
      const landscape = node('div', 'sunspire-landscape');
      landscape.append(node('span', '', title));
      field.append(landscape);
    }
    root.append(field);

    // Only the public hand count and owner's sleeve determine this fan.
    // The full count stays on the zone counter, including for very big hands.
    const fan = node('span', 'sunspire-fan');
    fan.setAttribute('aria-hidden', 'true');
    const count = Math.min(8, focus.focused.hand.length);
    if (count) U.applyDeckSleeve?.(fan, focus.focused);
    for (let i = 0; i < count; i++) {
      const back = node('span');
      back.style.setProperty('--offset', String(i - (count - 1) / 2));
      fan.append(back);
    }
    root.querySelector('.opprow.ct-focused .opphead')?.append(fan);

    // Target selection may illustrate its source only from a face that is
    // already shown to the player. Extra prompts or selections take priority.
    if (rail.classList.contains('has-targets')) {
      const q = ui.pending.q;
      const source = q.src || q.card;
      if (!source?.name || source.faceDown || source.iid == null) return;
      const visible = Array.from(root.querySelectorAll('.hcard[data-cname], .mini[data-cname], .ct-commander-card[data-cname]'))
        .find(card => card.dataset.iid === String(source.iid) && card.dataset.cname === source.name);
      const image = visible?.querySelector(':scope > img');
      if (image) {
        const art = node('img', 'sunspire-source');
        art.src = image.src; art.alt = ''; art.dataset.cname = source.name;
        art.onerror = () => U.imgFail(art);
        rail.querySelector('.targetpromptbody')?.append(art);
      }
      return;
    }
    // A response can use the two images already in the public target map.
    // Keep the full flow for players, groups, tokens and concealed cards.
    if (rail.classList.contains('has-stack')) {
      const body = rail.querySelector('.ct-review-body');
      const target = body?.querySelector('.stackflowtarget:only-child:not(.hidden) > img');
      if (target && body.querySelector('.actionstageart[data-cname] > img')) {
        body.classList.add('sunspire-matchup');
        target.dataset.cname = target.parentElement.dataset.targetName;
        // These regions are replaced with the review on the next render.
        let frame = 0;
        const reposition = () => {
          if (!frame) frame = requestAnimationFrame(() => {
            frame = 0;
            if (body.isConnected) ui.placeAnchoredStackReview?.();
          });
        };
        for (const region of [body, ...root.querySelectorAll('.myboard,.opprow')]) {
          region.addEventListener('scroll', reposition, {capture: true, passive: true});
        }
      }
      return;
    }

    // Otherwise the two commanders can be inspected at any time.
    const pair = node('div', 'sunspire-pair');
    for (const player of [focus.focused, ui.me]) {
      const leader = commanders(player)[0];
      if (!publicLeader(player, leader)) continue;
      const inspect = button('sunspire-leader', undefined, () => {
        if (!inspect.isConnected || !publicLeader(player, leader)) return;
        ui.sheet = { card: leader };
        ui.render();
      });
      const face = node('img');
      face.alt = ''; face.src = U.cardImageURL(leader.name);
      face.onerror = () => U.imgFail(face);
      const label = player === ui.me ? 'You' : player.name;
      inspect.setAttribute('aria-label', `Inspect ${leader.name} · ${label}`);
      inspect.append(face, node('span', '', label));
      pair.append(inspect);
    }
    rail.prepend(pair);
  }

  P.renderCommanderDock = function (commandZone) {
    const cards = [...new Map([...commanders(this.me), ...this.me.command].map(card => [card.iid, card])).values()];
    if (!cards.length) return null;
    const dock = node('aside', 'ct-commander-dock');
    dock.setAttribute('aria-label', 'Your commanders');
    dock.classList.toggle('has-partners', cards.length > 1);
    const heading = node('div', 'ct-command-heading');
    heading.append(icon('crown'), node('span', '', cards.length > 1 ? 'Commanders' : 'Commander'));
    const slots = node('div', 'ct-command-slots');
    for (const card of cards) {
      // Keep the actual command-zone control: its actions, costs and keyboard
      // handler still belong to the current engine decision.
      let control = commandZone?.querySelector(`.czcard[data-iid="${card.iid}"]`);
      if (control) {
        control.dataset.commandState = 'command';
      } else {
        control = node('div', 'czcard');
        control.dataset.iid = String(card.iid);
        control.dataset.commandState = 'away';
        const art = node('img');
        art.alt = ''; art.loading = 'lazy'; art.src = U.cardImageURL(card.name);
        art.onerror = event => U.imgFail(event.currentTarget);
        const info = node('div', 'czinfo');
        const location = ({ battlefield: 'On battlefield', stack: 'On the stack', hand: 'In hand',
          graveyard: 'In graveyard', exile: 'In exile', library: 'In library' })[card.zone] || 'Outside command zone';
        info.append(node('div', 'czname', card.name.split(',')[0]), node('div', 'ct-command-location', location));
        control.append(art, info);
        control.onclick = () => { this.sheet = { card }; this.render(); };
        this.makeKeyboardButton(control, `${card.name}. ${location}. Open commander details.`);
      }
      control.classList.add('ct-commander-card');
      // Commander identity is public: hovering shows the large card preview.
      control.dataset.cname = card.name;
      control.title = card.name;
      slots.append(control);
    }
    dock.append(heading, slots);
    return dock;
  };

  P.focusOpponent = function (player) {
    this.commandFocusPlayer = player.idx;
    this.commandTableView = 'focus';
    this.commandMobileBoard = 'opponent';
    this.mobileView = 'mine';
    this.utilityDrawerOpen = false;
    this.playerSheet = null;
    this.collapsed?.delete(player.idx);
    try { localStorage.setItem('mtgCommandTableView', 'focus'); } catch { /* Session preference still applies. */ }
    this.render();
    document.querySelector(`.ct-seat[data-focus-player="${player.idx}"]`)?.focus({ preventScroll: true });
  };

  P.renderCommandSeats = function (game, focus) {
    const ribbon = node('nav', 'ct-seat-ribbon');
    ribbon.setAttribute('aria-label', 'Players at the table');
    for (const player of focus.opponents) {
      const selected = player === focus.focused && (!mobileLayout.matches || (this.mobileView === 'mine' && this.commandMobileBoard === 'opponent'));
      const seat = button('ct-seat' + (selected ? ' selected' : '') + (player === game.turnPlayer ? ' active' : ''), undefined, () => {
        this.commandFocusPlayer = player.idx;
        this.commandMobileBoard = 'opponent';
        this.mobileView = 'mine';
        this.utilityDrawerOpen = false;
        this.collapsed?.delete(player.idx);
        this.render();
        document.querySelector(`.ct-seat[data-focus-player="${player.idx}"]`)?.focus({ preventScroll: true });
      });
      seat.dataset.focusPlayer = String(player.idx);
      seat.setAttribute('aria-pressed', String(selected));
      const counters = [player.poison ? `${player.poison} poison` : '', player.counters?.energy ? `${player.counters.energy} energy` : '', player.counters?.rad ? `${player.counters.rad} rad` : ''].filter(Boolean);
      seat.setAttribute('aria-label', `Focus ${player.name}, ${player.life} life${counters.length ? ', ' + counters.join(', ') : ''}${player === game.turnPlayer ? ', active turn' : ''}`);
      if (player === game.turnPlayer) seat.setAttribute('aria-current', 'true');
      const copy = node('span', 'ct-seat-copy');
      // The total as on a lane head: the heart, then the number. The word
      // stays in the page for readers.
      const life = node('span', 'ct-seat-life' + (this.lifeBandClass?.(player) || ''));
      life.innerHTML = `${U.icon('life')}<b>${Number(player.life)}</b><span class="ct-seat-life-word"> life</span>`;
      copy.append(node('b', '', player.name), life);
      if (counters.length) copy.append(node('small', '', counters.join(' · ')));
      seat.append(portrait(player), copy);
      if (this.standardMatch) seat.append(node('small', 'std-mobile-score', U.StandardMatch.label(this.standardMatch)));
      ribbon.append(seat);
    }
    return ribbon;
  };

  P.commandLandCards = function (game, player, resources) {
    // Lands are public permanents. Keep every copy individually inspectable
    // and targetable; animated lands already belong to the creature lane.
    const colorOrder = ['W', 'U', 'B', 'R', 'G'];
    const colorKey = card => {
      const colors = card.def.producesColors || [];
      return colors.length === 1 ? colorOrder.indexOf(colors[0]) : colors.length > 1 ? 5 : 6;
    };
    // Identical copies share a single pile, one for the untapped and one for
    // the tapped (two Swamps tapped for {B}{B} read as one stack). Every copy
    // stays its own control, and a pile with a legal or chosen target opens
    // up while targets are chosen.
    const targeting = this.pending?.q.type === 'chooseTargets';
    const pickable = card => targeting && (this.isCandidate(card) || this.selectedTargetIndex(card) >= 0);
    const entries = [], piles = new Map();
    const lands = game.lands(player).filter(card => !card.is('Creature'));
    // Count the individual lands before grouping tapped copies. The other
    // mana sources here are separate, and a land can produce any amount.
    const label = resources?.querySelector('.boardlanelabel');
    if (lands.length && label) {
      const untapped = lands.filter(card => !card.tapped).length;
      const count = node('span', 'ct-land-count', `${untapped}/${lands.length}`);
      count.title = `Untapped lands in this lane · ${untapped} of ${lands.length}`;
      count.setAttribute('role', 'meter');
      count.setAttribute('aria-label', 'Untapped lands in this lane');
      count.setAttribute('aria-valuemin', '0');
      count.setAttribute('aria-valuemax', String(lands.length));
      count.setAttribute('aria-valuenow', String(untapped));
      count.setAttribute('aria-valuetext', `${untapped} of ${lands.length}`);
      label.append(count);
    }
    for (const card of lands.sort((a, b) =>
      colorKey(a) - colorKey(b) || a.name.localeCompare(b.name) || Number(a.tapped) - Number(b.tapped) || a.iid - b.iid)) {
      const item = this.permanentPile(game, card, { sm: true });
      item.classList.add('ct-land-card');
      if (card.tapped) {
        const face = item.matches('.mini') ? item : item.querySelector('.mini');
        face.append(node('span', 'ct-land-state', 'Tapped'));
        face.setAttribute('aria-label', `${face.getAttribute('aria-label')} Tapped.`);
      }
      const key = U.landPileKey(card);
      let pile = piles.get(key);
      if (!pile) { pile = { name: card.name, tapped: card.tapped, items: [], open: false }; piles.set(key, pile); entries.push(pile); }
      pile.items.push(item);
      pile.open ||= pickable(card);
    }
    return entries.flatMap(entry => {
      if (entry.items.length < 2 || entry.open) return entry.items;
      const stack = node('div', 'ct-land-stack' + (entry.tapped ? '' : ' ct-untapped-stack'));
      stack.setAttribute('role', 'group');
      stack.setAttribute('aria-label', `${entry.items.length} ${entry.tapped ? 'tapped' : 'untapped'} ${entry.name}`);
      // Up to four visible layers, centred in the cell; the last copy is in front.
      const layers = Math.min(entry.items.length, 4);
      entry.items.forEach((item, index) => {
        item.style.setProperty('--ct-stack-step', String(Math.min(index, layers - 1) - (layers - 1) / 2));
        stack.append(item);
      });
      const count = node('span', 'ct-land-stack-count', `×${entry.items.length}`);
      count.setAttribute('aria-hidden', 'true');
      stack.append(count);
      return [stack];
    });
  };

  P.renderCommandTable = function (game, root) {
    const focus = U.commandTableFocus(game, this.me, this.commandFocusPlayer, this.pending?.q.type);
    this.commandFocusPlayer = focus.focused?.idx ?? null;
    root.dataset.tableView = this.commandTableView;
    root.dataset.mobileBoard = this.commandMobileBoard || 'mine';
    this.applyPlaymat(root);
    const mat = node('div', 'ct-playmat');
    mat.setAttribute('aria-hidden', 'true');
    root.append(mat);
    root.style.setProperty('--ct-opponent-scale', String(this.oppScale || 1));
    root.classList.toggle('ct-show-all', focus.showAll);
    root.classList.toggle('ct-desktop-lands', !mobileLayout.matches);
    root.classList.toggle('ct-grid-view', !mobileLayout.matches && (this.commandTableView !== 'focus' || focus.showAll));
    root.classList.toggle('ct-no-opponents', !focus.opponents.length);
    root.append(this.renderCommandSeats(game, focus));
    const mineTab = root.querySelector('.mobileviewtab');
    if (mineTab) {
      const openMine = mineTab.onclick;
      mineTab.onclick = () => { this.commandMobileBoard = 'mine'; openMine(); };
      const selected = this.mobileView === 'mine' && (!mobileLayout.matches || root.dataset.mobileBoard === 'mine');
      mineTab.classList.toggle('on', selected);
      mineTab.setAttribute('aria-pressed', String(selected));
    }

    const views = node('div', 'ct-view-switch');
    views.setAttribute('role', 'group'); views.setAttribute('aria-label', 'Battlefield layout');
    for (const [value, label] of [['table', 'Table'], ['focus', 'Focus']]) {
      const control = button('tbtn ct-view-button', label, () => {
        this.commandTableView = value;
        try { localStorage.setItem('mtgCommandTableView', value); } catch { /* Session preference still applies. */ }
        this.render();
        document.querySelector(`[data-table-layout="${value}"]`)?.focus({ preventScroll: true });
      });
      control.dataset.tableLayout = value;
      control.setAttribute('aria-pressed', String(this.commandTableView === value));
      views.append(control);
    }
    root.querySelector('.arenaheader .topbtns')?.before(views);

    for (const row of root.querySelectorAll('.opprow')) {
      const player = game.players.find(item => String(item.idx) === row.dataset.playerId);
      if (!player) continue;
      row.classList.toggle('ct-focused', player === focus.focused);
      const head = row.querySelector('.opphead');
      // A header always opens the public player overview; an explicit control
      // enlarges the board. Neither action can collapse a battlefield by accident.
      if (!this.isCandidate(player) && this.selectedTargetIndex(player) < 0) {
        head.title = `Open ${player.name} player details`;
        head.onclick = () => { this.playerSheet = player; this.render(); };
      }
      head.prepend(portrait(player));
      setVitals(head, player, game);
      markEmptyLane(row, head);
      if (player === game.turnPlayer) head.querySelector('.oppname')?.append(node('span', 'ct-turn-badge', 'Active turn'));
      const partnerNames = !mobileLayout.matches && commanders(player).length > 1;
      const shortName = commanders(player).map(card => card.name.split(',')[0]).join(' + ');
      const identity = node('small', 'ct-commander-name' + (partnerNames ? ' ct-partner-name' : ''));
      if (partnerNames) {
        for (const card of commanders(player)) {
          const name = node('span', 'ct-commander-label', card.name.split(',')[0]);
          name.title = `${card.name} · ${card.zone}`;
          identity.append(name);
        }
      } else identity.textContent = game.format === 'standard' ? player.deckName : shortName;
      head.querySelector('.oppname')?.append(identity);
      const metadata = head.querySelector('.oppmeta');
      const commanderState = head.querySelector('.oppcmd');
      if (game.format === 'standard') commanderState?.remove();
      else if (metadata && commanderState) metadata.append(commanderState);
      const enlarge = button('ct-focus-board', undefined, event => {
        event.stopPropagation(); this.focusOpponent(player);
      });
      enlarge.append(icon('expand'));
      enlarge.title = `Focus ${player.name}'s battlefield`;
      enlarge.setAttribute('aria-label', enlarge.title);
      const zones = row.querySelector('.ct-player-zones');
      if (mobileLayout.matches) zones?.append(enlarge);
      else {
        // Share one compact header so public counters do not take a board row.
        if (zones) head.append(zones);
        head.append(enlarge);
        if (partnerNames) commanderState?.remove();
        else if (commanderState) identity.append(commanderState);
        // Public shortcuts share the effects row instead of consuming another
        // grid row and hiding the bottom of cards behind the land dock.
        const dungeon = head.querySelector(':scope > .dungeonbadge');
        if (metadata && dungeon) metadata.append(dungeon);
        if (metadata) head.querySelector('.oppname')?.append(metadata);
      }
      const landCount = row.querySelector('.oppLands');
      if (landCount) {
        if (mobileLayout.matches) {
          const lands = game.lands(player).filter(card => !card.is('Creature'));
          landCount.replaceChildren(icon('mana'), node('span', '', `${lands.filter(card => !card.tapped).length}/${lands.length} lands`));
          this.makeKeyboardButton(landCount, `${player.name}: inspect lands and player details`);
        } else landCount.replaceWith(...this.commandLandCards(game, player, landCount.closest('.oppresourcelane')));
      }
      if (!mobileLayout.matches) {
        const resources = row.querySelector('.oppresourcelane');
        if (resources) {
          resources.classList.add('ct-resource-dock');
          row.append(resources);
        }
      }
    }

    const myBoard = root.querySelector('.myboard');
    if (myBoard) {
      const heading = node('div', 'ct-player-head');
      setVitals(heading, this.me, game);
      const label = node('div', 'ct-player-name');
      label.append(node('small', '', 'Your battlefield'), node('b', '', game.format === 'standard' ? this.me.deckName : commanders(this.me).map(card => card.name.split(',')[0]).join(' + ') || this.me.name));
      if (this.me === game.turnPlayer) label.querySelector('small').append(node('span', 'ct-turn-badge', 'Your turn'));
      if (!mobileLayout.matches && commanders(this.me).length > 1) {
        const names = label.querySelector('b');
        names.classList.add('ct-partner-name');
        names.replaceChildren(...commanders(this.me).map(card => {
          const name = node('span', 'ct-commander-label', card.name.split(',')[0]);
          name.title = `${card.name} · ${card.zone}`;
          return name;
        }));
      }
      const commander = commanders(this.me)[0];
      if (commander) {
        const inspect = button('ct-inspect-commander', undefined, () => { this.sheet = { card: commander }; this.render(); });
        inspect.dataset.iid = String(commander.iid);
        inspect.setAttribute('aria-label', `Inspect ${commander.name}`);
        inspect.append(portrait(this.me));
        heading.append(inspect);
      } else heading.append(portrait(this.me));
      heading.append(label);
      const info = myBoard.querySelector('.meinfo');
      if (info) {
        const pool = info.querySelector('.manapool');
        if (pool) label.append(pool);
        heading.append(info);
        // Keep optional badges out of the portrait-sized grid column.
        const badges = info.querySelectorAll('.memonarch, .playereffectsbadge, .dungeonbadge');
        if (badges.length) {
          const status = node('div', 'ct-player-status');
          status.append(...badges);
          heading.append(status);
        }
      }
      myBoard.prepend(heading);
      markEmptyLane(myBoard, heading);
      if (!mobileLayout.matches) {
        const resourceRow = myBoard.querySelector('.landrow');
        const resources = resourceRow.querySelector('.resourcezone');
        if (resources) {
          const lands = resources.querySelector('.landstrip') || node('div', 'landstrip');
          lands.replaceChildren(...this.commandLandCards(game, this.me, resources));
          const mana = resources.querySelector('.manaartifactstrip');
          if (mana) { lands.append(...mana.children); mana.remove(); }
          resources.append(lands);
        }
        resourceRow.classList.add('ct-resource-dock');
      }
    }

    const hand = root.querySelector('.handwrap');
    const commandZone = myBoard?.querySelector('.czrow');
    const commanderDock = hand && this.renderCommanderDock(commandZone);
    root.classList.toggle('ct-hand-command', !!commanderDock);
    if (commanderDock) {
      const tools = hand.querySelector('.handtools') || this.renderHandTools();
      const content = node('div', 'ct-hand-content');
      const cards = node('div', 'ct-hand-cards');
      tools.remove();
      cards.append(...hand.children);
      // The library is a stack of identical backs. Its top card stays private.
      if (!mobileLayout.matches && this.me.library?.length) {
        const stack = button('ct-library-stack', undefined, () => {
          if (!stack.isConnected || this.game !== game) return;
          this.quickMenuOpen = 'cardbacks';
          this.render();
        });
        stack.title = 'Choose a deck sleeve';
        stack.setAttribute('aria-label', stack.title);
        U.applyDeckSleeve?.(stack, this.me);
        tools.prepend(stack);
      }
      // The Ring is an emblem, not a commander. Preserve its original control
      // beside the hand tools instead of giving it a command-zone card effect.
      if (commandZone?.childElementCount) {
        const extras = node('div', 'ct-command-extras');
        extras.append(...commandZone.children);
        tools.append(extras);
      }
      commandZone?.remove();
      content.append(tools, cards);
      hand.append(commanderDock, content);
    }

    if (!mobileLayout.matches) for (const region of root.querySelectorAll('.mybattlefieldmain, .oppstrip')) {
      const player = region.closest('.opprow');
      const name = player ? game.players.find(item => String(item.idx) === player.dataset.playerId)?.name : 'Your';
      region.tabIndex = 0;
      region.setAttribute('role', 'region');
      region.setAttribute('aria-label', `${name || 'Player'} battlefield — scroll for more cards`);
    }

    const rail = node('aside', 'ct-decision-rail');
    rail.setAttribute('aria-label', 'Current decision and table tools');
    const stage = root.querySelector(':scope > .actionstagewrap');
    const popup = root.querySelector(':scope > .stackpop:not(.reveal)');
    const prompt = root.querySelector(':scope > .promptbar');
    const required = !!this.pending || !!this.react;
    const targeting = this.pending?.q.type === 'chooseTargets';
    rail.classList.toggle('has-targets', targeting);
    const title = targeting ? (this.pending.q.spec?.what === 'proliferate' ? 'Choose for proliferate' : 'Choose targets')
      : stage ? 'Your response' : this.pending?.q.type === 'main' ? 'Your turn' : required ? 'Your decision' : game.gameOver ? 'Game finished' : 'At the table';
    const railHead = node('header', 'ct-decision-heading');
    railHead.append(node('h2', '', title));
    const priority = this.pending?.q.type === 'priority' ? this.pending : this.react;
    const review = stage && !targeting && priority && !mobileLayout.matches && game.stack.at(-1);
    const docked = !!review && dockedReviews.get(priority) === review;
    if (review) {
      const toggle = button('ct-review-toggle', '', () => {
        if (game.stack.at(-1) !== review || (this.pending?.q.type === 'priority' ? this.pending : this.react) !== priority) return;
        if (docked) dockedReviews.delete(priority);
        else dockedReviews.set(priority, review);
        this.render();
        document.querySelector('#game .ct-review-toggle')?.focus({preventScroll:true});
      });
      toggle.setAttribute('aria-expanded',String(!docked));
      toggle.title = docked ? 'Show the card and full target details' : 'See the entire table while keeping your response open';
      toggle.append(icon(docked ? 'stack' : 'playmat'),node('span','',docked ? 'Full review' : 'See table'));
      railHead.append(toggle);
    } else railHead.append(node('span', 'ct-phase-label', this.phaseName(game)));
    rail.append(railHead);
    const content = node('div', 'ct-decision-content');
    rail.classList.toggle('has-review', !!stage);
    if (stage) {
      content.append(stage);
      const summary = node('div', 'ct-response-summary');
      const source = stage.querySelector('.actionstagename')?.textContent || 'Stack action';
      const targets = [...stage.querySelectorAll('.stackflowtargetinfo b')].map(element => element.textContent);
      summary.append(node('b', '', source), node('span', '', targets.length ? ` → ${targets.join(', ')}` : ' · no targets'));
      summary.title = summary.textContent;
      stage.querySelector('.actionstageinfo')?.prepend(summary);
      const actions = stage.querySelector('.actionstagebuttons');
      const cardReview = stage.querySelector('.actionstage');
      const reviewBody = node('div', 'ct-review-body');
      reviewBody.append(stage.querySelector('.actionstageart'), stage.querySelector('.actionstageinfo'));
      cardReview.append(reviewBody);
      // Keep the original engine callbacks and the review's explicit Proceed.
      if (actions) cardReview.append(actions);
    } else if (popup) content.append(popup);
    else if (game.stack.length) {
      const top = game.stack[game.stack.length - 1];
      content.append(node('h3', 'ct-stack-title', `Stack · ${game.stack.length}`));
      const flow = this.renderStackTargetFlow(top, { includeSource: true, maxTargets: 4 });
      if (flow) content.append(flow);
    } else if (!required) {
      const log = node('ol', 'ct-activity');
      for (const item of game.log.slice(-3)) log.append(node('li', '', item.msg));
      content.append(log);
    } else {
      content.append(node('p', 'ct-decision-hint', 'Inspect any card for its text and available actions. Your hand and battlefield stay within reach.'));
    }
    if (!stage && !popup && game.diplomacy?.enabled && game.diplomacyView) {
      const agreements = game.diplomacyView(this.me).activeContracts;
      if (agreements.length) {
        const deals = node('div', 'ct-public-deals');
        for (const agreement of agreements) {
          const control = button('ct-public-deal', undefined, () => this.openUtility('diplomacy'));
          control.append(node('b', '', agreement.title), node('span', '', agreement.participantNames.join(' · ')));
          deals.append(control);
        }
        content.prepend(deals);
      }
    }
    railHead.after(content);
    if (prompt) {
      if (stage) prompt.hidden = true;
      rail.append(prompt);
    }
    const utilities = root.querySelector(':scope > .utilityrail');
    const undo = this.renderUndoControls?.();
    if (undo) rail.append(undo);
    if (utilities) rail.append(utilities);
    root.append(rail);
    const center = root.querySelector(':scope > .center');
    root.classList.toggle('ct-has-combat', !!center?.querySelector('.combatmap'));
    renderCombatTable(this, game, root);
    renderBattlefieldCombat(this, game, root);
    rail.classList.toggle('has-stack', !!stage || !!popup || !!game.stack.length);
    root.classList.toggle('ct-review-docked', docked);
    root.classList.toggle('ct-expanded-decision', !docked && (!!stage || !!popup || !!game.stack.length || targeting));
    // On desktop the expanded panel floats over the right edge of the table.
    // While you choose targets the table makes room for it (command-table.css),
    // so no legal target, such as a land column, sits underneath.
    root.classList.toggle('ct-target-room', targeting);
    sunspireTable(this, root, focus, rail);
    // The rail holds the stack and combat summary without taking card space.
    center?.querySelector('.stack')?.classList.add('ct-inline-stack');
    const targetGroups = game.stack.at(-1)?.targets || game.stack.at(-1)?.ctx?.targets || [];
    for (const target of targetGroups.flat().filter(Boolean)) {
      if (target.iid != null) {
        for (const card of root.querySelectorAll('.mini[data-iid]')) {
          if (card.dataset.iid === String(target.iid)) card.classList.add('ct-spell-target');
        }
      }
    }
    U.localizeTree(root);
  };

  // On a desktop a board draws its cards as large as its room allows. The size
  // the stylesheet gives is the one at which two rows of a crowded board fit;
  // a board with four creatures drew them at that size too, in one corner of
  // an empty lane. Here each board takes the largest size at which nothing
  // of it has to scroll, up to MAX_CARD. On crowded boards retain at least
  // the stylesheet's 44px card floor. The size is a custom property
  // on the board, so everything that follows a card's width follows it, and
  // motion.js carries a card from one size to the next like any other move.
  const roomy = window.matchMedia('(min-width: 901px)');
  const MAX_CARD = 124;
  // An art tile (readable-table.css) is a name bar over a wide illustration.
  const ART_CARD = { most: 168, least: 86, ratio: .72, bar: 22 };
  const overflows = board => [board, ...board.querySelectorAll('.oppboardmain, .boardlane, .boardlanecards')]
    .some(box => box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1);
  function fitBoardCards(ui, host) {
    const fits = ui._boardCardFit ||= new Map();
    for (const board of host.querySelectorAll('.mybattlefieldmain, .oppstrip.battlefieldstrip')) {
      const owner = board.closest('.opprow')?.dataset.playerId ?? 'me';
      const size = px => { for (const name of ['--ct-card', '--ct-opponent-card']) px ? board.style.setProperty(name, `${px}px`) : board.style.removeProperty(name); };
      const first = board.querySelector('.boardlanecards .mini');
      if (!roomy.matches || !first) { size(0); fits.delete(owner); continue; }
      // What decides the answer: the room, and what stands in each lane.
      const signature = [host.classList.contains('ct-art-cards'), board.clientWidth, board.clientHeight, ...[...board.querySelectorAll('.boardlanecards')]
        .map(lane => [...lane.children].map(item => `${item.className}:${item.childElementCount}`).join(','))].join('|');
      const known = fits.get(owner);
      if (known?.signature === signature) { size(known.size); continue; }
      size(0);
      // An opponent's card is the property times the player's own size setting.
      const scale = first.classList.contains('sm') ? parseFloat(getComputedStyle(first).getPropertyValue('--ct-opponent-scale')) || 1 : 1;
      const given = first.offsetWidth / scale;
      const minimum = host.classList.contains('ct-art-cards') ? ART_CARD.least : 44;
      let most = host.classList.contains('ct-art-cards')
        ? Math.min(ART_CARD.most, Math.floor((board.clientHeight - 26 - ART_CARD.bar) / ART_CARD.ratio / scale))
        : Math.min(MAX_CARD, Math.floor((board.clientHeight - 26) / 1.48 / scale)), best = 0;
      if (most > given + 2 && !overflows(board)) {
        let least = given;
        size(most);
        if (!overflows(board)) least = most;
        else while (most - least > 2) {
          const middle = Math.round((least + most) / 2);
          size(middle);
          if (overflows(board)) most = middle; else least = middle;
        }
        if (least > given + 1) best = Math.floor(least);
      } else if (given > minimum && overflows(board)) {
        // A tall but narrow seat can run out of horizontal space first.
        // Fit both lanes together, then let exceptionally large boards scroll.
        let least = minimum, top = given;
        size(least);
        if (!overflows(board)) {
          while (top - least > 2) {
            const middle = Math.round((least + top) / 2);
            size(middle);
            if (overflows(board)) top = middle; else least = middle;
          }
          best = least;
        } else if (host.classList.contains('ct-art-cards')) {
          // Art tiles keep a separate name bar even at the smallest size.
          // Printed cards need their normal text size if they must scroll.
          best = least;
        }
      }
      size(best);
      fits.set(owner, {signature, size: best});
    }
  }
  const originalFit = P.fitBattlefieldLanes;
  P.fitBattlefieldLanes = function (root) {
    const host = root || document.querySelector('#game');
    if (!host?.classList.contains('command-table')) return originalFit.call(this, root);
    // A crowded board scrolls at a readable card size, never shrinks to tiny art.
    for (const lane of host.querySelectorAll('.boardlanecards, .oppresourcecards, .manaartifactstrip')) {
      lane.style.zoom = ''; lane.style.maxHeight = '';
    }
    fitBoardCards(this, host);
    // A resize refits cards one frame after the window event. Use their
    // final positions, including land piles whose row may have changed.
    if (!root && host.classList.contains('sunspire-duel') && host.querySelector('.sunspire-matchup')) {
      this.placeAnchoredStackReview?.();
    }
  };
  const originalRender = P.renderArena;
  P.renderArena = function () {
    const root = document.querySelector('#game');
    if (!root || !this.game) return originalRender.call(this);
    currentUI = this;
    if (!this.commandTableView) {
      let saved = null;
      try { saved = localStorage.getItem('mtgCommandTableView'); } catch { /* Default remains usable. */ }
      this.commandTableView = saved === 'focus' ? 'focus' : 'table';
    }
    const mobile = mobileLayout.matches;
    // A manual seat choice lasts for this turn. Follow again on a new turn,
    // including consecutive extra turns by the same player, or entering mobile.
    const turn = `${this.game.turnNo}:${this.game.turnPlayer?.idx}`;
    const followActive = mobile && (!this.commandWasMobile || this.commandFocusTurn !== turn);
    if (followActive) this.commandMobileBoard = this.game.turnPlayer && this.game.turnPlayer !== this.me && !this.game.turnPlayer.lost ? 'opponent' : 'mine';
    const pd = this.pending;
    if (mobile && pd && ['chooseTargets', 'choosePlayer'].includes(pd.q.type) && !pd.commandTargetViewPrepared) {
      pd.commandTargetViewPrepared = true;
      const candidates = pd.q.candidates || [];
      const candidate = candidates.find(item => item instanceof U.Player || item.zone === 'battlefield');
      const owner = candidate instanceof U.Player ? candidate : candidate?.ctrl;
      if (owner) {
        this.commandMobileBoard = owner === this.me ? 'mine' : 'opponent';
        if (owner !== this.me) this.commandFocusPlayer = owner.idx;
      } else if (candidates.length && candidates.every(item => this.game.stack.includes(item))) {
        // Spells and abilities live only in the Stack view on a phone; a
        // "counter target spell" choice opens it instead of an empty board.
        this.mobileView = 'stack'; this.utilityDrawerOpen = true; this.sidebarTab = 'table';
      }
    }
    const focus = U.commandTableFocus(this.game, this.me, this.commandFocusPlayer, this.pending?.q.type, followActive);
    this.commandFocusPlayer = focus.focused?.idx ?? null;
    this.commandFocusTurn = turn;
    this.commandWasMobile = mobile;
    this.collapsed?.clear();
    prepareBattlefieldCombat(this, mobile);
    root.classList.add('command-table');
    originalRender.call(this);
    queueCombatConnections(this);
  };
})();
