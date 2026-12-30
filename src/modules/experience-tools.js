// Presentation-only settings. Existing table/session actions retain their callbacks.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  if (typeof document === 'undefined' || !U.UI) return;
  const node = (tag, cls, text) => {
    const element = document.createElement(tag);
    element.className = cls;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const icon = name => {
    const holder = node('span', 'settingsicon');
    holder.setAttribute('aria-hidden', 'true');
    holder.innerHTML = name === 'next'
      ? '<svg class="gameicon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
      : U.icon(name);
    return holder;
  };
  const persist = (key, value) => {
    try { localStorage.setItem(key, String(value)); return true; } catch { return false; }
  };
  // One listener for the module; no listeners retained by discarded dialogs.
  const wideSettings = globalThis.matchMedia?.('(min-width: 900px)');
  const settingsOrientation = () => wideSettings?.matches ? 'vertical' : 'horizontal';
  wideSettings?.addEventListener('change', () => {
    document.querySelectorAll('.settingstabs').forEach(tabs => tabs.setAttribute('aria-orientation', settingsOrientation()));
  });
  const originalMenu = U.UI.prototype.renderQuickMenu;
  U.UI.prototype.renderQuickMenu = function (game) {
    if (this.quickMenuOpen === 'cardbacks') return this.renderCardBacks();
    if (['backgrounds', 'playmats', 'audio'].includes(this.quickMenuOpen)) this.arenaSettingsTab = 'appearance';
    const overlay = originalMenu.call(this, game);
    if (!overlay || this.quickMenuOpen !== true) return overlay;
    const ui = this, panel = overlay.querySelector('.quickmenu');
    if (!panel) return overlay;
    const isCurrent = () => overlay.isConnected && ui.quickMenuOpen === true && ui.game === game;
    overlay.classList.add('experiencesettingsov');
    panel.classList.add('experiencesettings');
    const originalList = panel.querySelector('.quickmenulist');
    const actions = new Map([...originalList.querySelectorAll('.quickmenuitem')].map(button => [button.querySelector('span')?.textContent, button]));
    originalList.remove();
    const heading = panel.querySelector('.quickmenuhead h2');
    heading.textContent = 'Settings';
    const waiting = ui.liveSession && (ui.pending || ui.react);
    heading.previousElementSibling.textContent = waiting ? 'Live · Decision waiting'
      : `${ui.liveSession ? 'Live' : ui.turnPractice ? 'Practice' : 'Solo'} · Turn ${game.turnNo || 1}`;
    const close = panel.querySelector('.quickmenuclose');
    const dismiss = () => {
      if (!isCurrent()) return;
      ui.quickMenuOpen = false; ui._settingsFeedback = ''; ui.render();
      document.querySelector('.menubutton')?.focus({ preventScroll: true });
    };
    close.onclick = dismiss;
    overlay.onclick = event => { if (event.target === overlay) dismiss(); };
    panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); }
    });
    const tabs = [['table', 'Table', 'stack'], ['appearance', 'Appearance', 'playmat'], ['controls', 'Controls', 'menu'], ['help', 'Help', 'info']];
    const current = tabs.some(([id]) => id === ui.arenaSettingsTab) ? ui.arenaSettingsTab : 'table';
    ui.arenaSettingsTab = current;
    panel.dataset.section = current;
    const speeds = [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast'], ['turbo', 'Turbo (4×)']];
    const openTab = (id, focus) => {
      if (!isCurrent()) return;
      ui.arenaSettingsTab = id; ui._settingsFeedback = ''; ui.render();
      // Start each section at the top, even when the previous panel was scrolled.
      queueMicrotask(() => {
        const next = document.querySelector('.experiencesettings');
        if (next?.dataset.section !== id) return;
        next.querySelector('.settingsbody').scrollTop = 0;
        next.querySelector(focus || `[data-settings-tab="${id}"]`)?.focus({ preventScroll: true });
      });
    };
    if (!ui.liveSession) {
      const pace = node('button', 'settingspace');
      pace.type = 'button';
      const label = speeds.find(([id]) => id === ui.speed)?.[1] || 'Normal';
      pace.setAttribute('aria-label', `Change AI turn speed, currently ${label}`);
      pace.append(node('span', '', 'AI'), node('b', '', label), icon('next'));
      pace.onclick = () => openTab('controls', '[data-setting="speed"]');
      close.before(pace);
    }
    const navigation = node('div', 'settingstabs');
    navigation.setAttribute('role', 'tablist'); navigation.setAttribute('aria-label', 'Arena settings');
    navigation.setAttribute('aria-orientation', settingsOrientation());
    const body = node('section', 'settingsbody');
    body.id = 'arena-settings-panel'; body.setAttribute('role', 'tabpanel');
    body.setAttribute('aria-labelledby', `arena-settings-${current}`);
    for (const [id, label, symbol] of tabs) {
      const button = node('button', 'settingstab');
      button.type = 'button'; button.id = `arena-settings-${id}`; button.dataset.settingsTab = id;
      button.setAttribute('role', 'tab'); button.setAttribute('aria-controls', body.id);
      button.setAttribute('aria-selected', String(id === current)); button.tabIndex = id === current ? 0 : -1;
      button.append(icon(symbol), node('span', '', label));
      button.onclick = () => openTab(id);
      navigation.appendChild(button);
    }
    navigation.addEventListener('keydown', event => {
      const buttons = [...navigation.querySelectorAll('button')];
      const index = buttons.indexOf(document.activeElement);
      const arrows = settingsOrientation() === 'vertical' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
      if (index < 0 || ![...arrows, 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
        : (index + (event.key === arrows[1] ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next].click();
    });
    const intro = title => {
      const header = node('div', 'settingsintro');
      header.append(node('h3', '', title)); body.appendChild(header);
    };
    const section = title => {
      const group = node('section', 'settingsgroup');
      if (title) group.appendChild(node('h4', '', title));
      body.appendChild(group); return group;
    };
    const action = (parent, label, symbol = 'info', description) => {
      const button = actions.get(label);
      if (!button) return;
      const run = button.onclick;
      button.onclick = event => { if (isCurrent()) return run?.call(button, event); };
      const title = button.querySelector('span'), detail = button.querySelector('small');
      if (description) detail.textContent = description;
      const copy = node('span', 'settingsactioncopy'); copy.append(title, detail);
      button.replaceChildren(icon(symbol), copy, icon('next'));
      button.classList.add('settingsaction'); parent.appendChild(button);
    };
    const context = current === 'table' ? ui.me?.deckName || 'Your table'
      : current === 'help' ? `${ui.me?.name || 'Your seat'} · ${ui.me?.life ?? 40} life` : 'Changes save on this device';
    const status = node('p', 'settingsstatus', ui._settingsFeedback || context);
    status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    const change = (id, label, run) => {
      if (!isCurrent()) return;
      const saved = run();
      ui._settingsFeedback = saved === false ? 'Device storage unavailable. Applied for this session.' : `${label} saved`;
      const scroll = body.scrollTop;
      ui.render();
      const nextBody = document.querySelector('.settingsbody'); if (nextBody) nextBody.scrollTop = scroll;
      document.querySelector(`[data-setting="${id}"]`)?.focus({ preventScroll: true });
    };
    const row = (parent, label, detail) => {
      const line = node('div', 'settingsrow'), copy = node('div', 'settingscopy');
      copy.append(node('b', '', label), node('small', '', detail)); line.appendChild(copy); parent.appendChild(line);
      return { line, copy };
    };
    const select = (parent, id, label, detail, value, values, apply) => {
      const { line, copy } = row(parent, label, detail), labelId = `settings-label-${id}`;
      copy.querySelector('b').id = labelId;
      const input = node('select', 'settingsselect'); input.dataset.setting = id; input.setAttribute('aria-labelledby', labelId);
      copy.querySelector('small').id = `settings-detail-${id}`;
      input.setAttribute('aria-describedby', `settings-detail-${id}`);
      for (const [key, text] of values) {
        const option = node('option', '', text); option.value = key; option.selected = String(value) === String(key); input.appendChild(option);
      }
      input.onchange = () => change(id, label, () => apply(input.value)); line.appendChild(input);
    };
    const toggle = (parent, id, label, detail, checked, apply) => {
      const { line, copy } = row(parent, label, detail), labelId = `settings-label-${id}`, detailId = `settings-detail-${id}`;
      copy.querySelector('b').id = labelId; copy.querySelector('small').id = detailId;
      const button = node('button', 'settingsswitch'); button.type = 'button'; button.dataset.setting = id;
      button.setAttribute('role', 'switch'); button.setAttribute('aria-checked', String(!!checked));
      button.setAttribute('aria-labelledby', labelId); button.setAttribute('aria-describedby', detailId);
      button.append(node('span', 'settingsswitchtrack'), node('span', 'settingsswitchvalue', checked ? 'On' : 'Off'));
      button.onclick = () => change(id, label, () => apply(!checked)); line.appendChild(button);
      // A tap on the description is also a tap on the switch.
      copy.onclick = () => button.click();
      return button;
    };
    if (current === 'table') {
      intro('Table tools');
      const seats = node('ul', 'settingsseats');
      seats.setAttribute('aria-label', 'Life totals');
      for (const player of game.players) {
        const seat = node('li', 'settingsseat');
        const name = player === ui.me ? 'You' : player.name;
        const life = player.lost ? 'Out' : String(player.life);
        if (player === game.turnPlayer) seat.setAttribute('aria-current', 'true');
        seat.title = `${name} · ${player.lost ? 'Eliminated' : life + ' life'}${player === game.turnPlayer ? ' · Active player' : ''}`;
        seat.append(node('span', '', name));
        if (!player.lost) seat.append(icon('life'));
        seat.append(node('b', '', life));
        seats.append(seat);
      }
      body.append(seats);
      if (ui.turnPractice) {
        const practice = section('Practice · No saves or rewards');
        action(practice, 'Retry from turn '+ui.turnPractice.turn, 'stack');
        action(practice, 'Back to recording', 'log');
      }
      toggle(body, 'quick-play-lands', 'Quick-play lands',
        'Use Play when a land has just one action. Tap the art to inspect. On small screens, expand your hand.',
        ui.quickPlayLands, value => {
          ui.quickPlayLands = value;
          return U.savePlayerPreferences({ quickPlayLands: value });
        });
      const tools = section();
      action(tools, 'Solo journal', 'crown');
      action(tools, 'Find a card or command', 'cards', 'Hand, battlefield and public zones');
      action(tools, 'Move history', 'clock');
      action(tools, 'Replay last combat', 'attack', 'Review strikes and damage');
      action(tools, 'Table compass', 'playmat');
      action(tools, 'Table information', 'stack');
      action(tools, 'Game log', 'log');
      action(tools, 'Match timeline', 'log', ui.turnPractice ? 'Compare this game with the original recording' : undefined);
      action(tools, 'Dungeons & routes', 'library', 'Rooms, effects and progress');
      action(tools, 'Diplomacy & Politics', 'deals');
      const session = section('Your session');
      action(session, 'Concede game', 'attack');
      for (const label of ['Save position', 'Save & exit', 'Sign in to save', 'Profile & stats', 'I lost', 'Main menu']) action(session, label, label === 'Main menu' ? 'player' : 'crown');
    } else if (current === 'appearance') {
      intro('Artwork & sound');
      const art = section();
      const backs = node('button', 'quickmenuitem settingsaction cardbacksopen'); backs.type = 'button';
      const thumb = node('img', 'settingscardbackthumb'); thumb.src = U.deckBackURL?.(ui.me) || U.cardBackURL(); thumb.alt = '';
      if (Number.isInteger(ui.me?.idx) && U.deckSleeveSpec?.(ui.me)) thumb.dataset.sleeveOwner = String(ui.me.idx);
      const copy = node('span', 'settingsactioncopy'); copy.append(node('span', '', 'Card backs'), node('small', '', U.selectedCardBack().label));
      backs.append(thumb, copy, icon('next')); backs.onclick = () => { if (isCurrent()) { ui.quickMenuOpen = 'cardbacks'; ui.render(); } }; art.appendChild(backs);
      action(art, 'Arena background', 'playmat'); action(art, 'Playmats', 'cards'); action(art, 'Music & sound', 'mana');
      if (U.openSoloRewards && !ui.liveSession && !game.onlinePresentation && !ui.diagnosticReplay) {
        const progress = U.soloRewardProgress();
        const rewards = node('button', 'quickmenuitem settingsaction');
        rewards.type = 'button';
        rewards.dataset.testid = 'solo-rewards';
        const detail = node('span', 'settingsactioncopy');
        detail.append(node('span', '', 'Solo rewards'), node('small', '', `${progress.unlocked.length} of 3 unlocked`));
        rewards.append(icon('crown'), detail, icon('next'));
        rewards.onclick = () => { if (isCurrent()) U.openSoloRewards(ui); };
        art.appendChild(rewards);
      }
      const combat = section('Combat');
      toggle(combat, 'combat-animation', 'Combat animation', 'Show attacks and damage as they happen. Replay stays available.', ui.combatAnimationEnabled !== false, value => {
        ui.combatAnimationEnabled = value; return U.setCombatAnimationPreference(value);
      }).dataset.testid = 'combat-animation-toggle';
      const readability = section('Readability');
      toggle(readability, 'combo-alerts', 'Combo warnings', 'Say when two known combo cards meet. Uses only public cards and your own hand.', U.playerPreferences().comboAlerts, value =>
        U.savePlayerPreferences({ comboAlerts: value }));
      select(readability, 'board-cards', 'Battlefield cards', 'The whole printed card, or only its artwork with the name and power. Hover shows the full card either way.', U.playerPreferences().boardCards, [['card', 'Whole card'], ['artwork', 'Artwork only']], value => {
        return U.savePlayerPreferences({ boardCards: value });
      });
      select(readability, 'hand-size', 'Hand card size', 'Make the cards in your hand easier to inspect.', ui.handSize, [['standard', 'Standard'], ['large', 'Large']], value => {
        ui.handSize = value; return U.savePlayerPreferences({ handSize: value });
      });
      toggle(readability, 'contrast', 'High contrast', 'Stronger boundaries and brighter text.', document.body.classList.contains('high-contrast'), value => {
        document.body.classList.toggle('high-contrast', value); return U.savePlayerPreferences({ contrast: value });
      });
      toggle(readability, 'motion', 'Reduced motion', 'Keep the interface still during card effects.', ui.reducedMotion, value => {
        ui.reducedMotion = value; document.body.classList.toggle('reduced-motion', value); return persist('mtgReducedMotion', value ? '1' : '0');
      });
      if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) readability.appendChild(node('p', 'settingsnote', 'Reduced motion is also enabled on your device.'));
    } else if (current === 'controls') {
      intro('Pace & decisions');
      const pace = section();
      select(pace, 'speed', 'AI turn speed', 'Turbo cuts the wait between actions to a quarter. Your decisions still pause play.', ui.speed, speeds, value => {
        ui.speed = value; ui.applySpeed(); return U.savePlayerPreferences({ speed: value });
      });
      action(pace, 'Priority stops', 'hold');
      const interaction = section('Card interaction');
      toggle(interaction, 'drag', 'Arena drag controls', 'Drag cards to play or select them. Tap still works.', ui.arenaDragEnabled, value => {
        ui.arenaDragEnabled = value; return persist('mtgArenaDrag', value ? '1' : '0');
      });
      toggle(interaction, 'stack-preview', 'Centered stack preview', 'Inspect spells and abilities as they arrive.', ui.stackPopup, value => {
        ui.stackPopup = value; ui.stackPopDismissed = 0; return persist('mtgStackPop', value ? '1' : '0');
      });
      const sizing = node('details', 'settingsadvanced'); sizing.appendChild(node('summary', '', 'Opponent display sizes'));
      const sizes = node('div', 'settingsadvancedbody'); sizing.appendChild(sizes); body.appendChild(sizing);
      // Preserve the existing optional sizes and defaults; no table geometry changes.
      // Table drag/zoom controls also save values between these presets.
      const withCurrentSize = (options, value, label) => options.some(([key]) => key === value)
        ? options : [...options, [value, `${label} (current)`]].sort((a, b) => a[0] - b[0]);
      select(sizes, 'opponent-size', 'Opponent card size', 'Scale the cards in opponent areas.', ui.oppScale, withCurrentSize([[.8, '80%'], [1, '100%'], [1.2, '120%'], [1.4, '140%']], ui.oppScale, `${Math.round(ui.oppScale * 100)}%`), value => {
        ui.oppScale = Number(value); ui._settingsSizingOpen = true; return persist('mtgOppS', value);
      });
      select(sizes, 'opponent-height', 'Opponent area height', 'Choose how much space opponent areas use.', ui.oppHeight, withCurrentSize([[30, '30%'], [36, '36%'], [42, '42%'], [50, '50%']], ui.oppHeight, `${ui.oppHeight}%`), value => {
        ui.oppHeight = Number(value); ui._settingsSizingOpen = true; return persist('mtgOppH', value);
      });
      sizing.open = !!ui._settingsSizingOpen; sizing.ontoggle = () => { if (sizing.isConnected) ui._settingsSizingOpen = sizing.open; };
    } else {
      intro('Guides & support');
      const help = section();
      action(help, 'Help & shortcuts', 'info'); action(help, 'Report a problem', 'log'); action(help, 'Support & diagnostics', 'library');
      const recovery = section('Recovery'); action(recovery, 'Judge', 'shield'); action(recovery, 'Last Resort', 'hold');
    }
    const footer = node('footer', 'settingsfooter');
    const done = node('button', 'pbtn primary settingsdone', 'Return to game'); done.type = 'button'; done.onclick = dismiss;
    footer.append(status, done); panel.append(navigation, body, footer);
    return overlay;
  };

  U.UI.prototype.renderCardBacks = function () {
    const ui = this, overlay = node('div', 'quickmenuov cardbackov'), panel = node('section', 'quickmenu cardbackpicker');
    const game = ui.game, isCurrent = () => overlay.isConnected && ui.quickMenuOpen === 'cardbacks' && ui.game === game;
    const head = node('header', 'quickmenuhead'), title = node('div', '');
    title.append(node('span', '', 'Table style'), node('h2', '', 'Card backs'));
    const fromPile = document.activeElement?.classList.contains('ct-library-stack');
    const dismiss = () => {
      if (!isCurrent()) return;
      ui.quickMenuOpen = false; ui.render();
      const pile = fromPile && document.querySelector('.ct-library-stack');
      (pile || document.querySelector('.menubutton'))?.focus({ preventScroll: true });
    };
    const close = node('button', 'quickmenuclose', '×'); close.type = 'button'; close.setAttribute('aria-label', 'Close card backs'); close.onclick = dismiss;
    head.append(title, close);
    const body = node('div', 'cardbackbody');
    const showcase = node('div', 'cardbackshowcase');
    const preview = node('figure', 'cardbackhero');
    const heroArt = node('img', 'cardbackheroimage'); heroArt.width = 600; heroArt.height = 840; heroArt.decoding = 'async';
    const caption = node('figcaption', 'cardbackcaption');
    const heroName = node('h3', ''), heroDetail = node('p', '');
    const match = node('button', 'pbtn matchart'); match.type = 'button';
    match.onclick = () => {
      if (!isCurrent() || match.hidden || match.disabled) return;
      const saved = ui.selectPlaymat(U.selectedCardBack().id);
      update();
      grid.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
      status.textContent = saved ? 'Matching playmat saved on this device' : 'Playmat applied for this session';
    };
    caption.append(node('span', 'cardbackeyebrow', 'Your deck sleeve'), heroName, heroDetail, match);
    preview.append(heroArt, caption);
    const grid = node('div', 'cardbackgrid'); grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', 'Card back designs');
    const choices = node('div', 'cardbackoptions');
    choices.append(node('h3', 'cardbackoptiontitle', 'Choose a sleeve'), node('p', 'cardbackintro', 'Each deck adds its commander and colors to your chosen frame.'), grid);
    const status = node('p', 'cardbackstatus', 'Applied immediately · saved on this device'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    // Every seat's sleeve, so the difference between decks is visible here.
    const seats = (game?.players || []).filter(player => U.deckSleeveSpec?.(player));
    const table = node('section', 'cardbacktable'); table.setAttribute('aria-label', 'Deck sleeves at this table');
    const seatList = node('ul', 'cardbacktablelist');
    for (const player of seats) {
      const seat = node('li', 'cardbacktableseat' + (player === ui.me ? ' mine' : ''));
      const sleeve = node('img', 'cardbacktablesleeve'); sleeve.alt = ''; sleeve.width = 600; sleeve.height = 840; sleeve.decoding = 'async';
      sleeve.dataset.sleeveOwner = String(player.idx);
      const label = node('span', 'cardbacktablename');
      label.append(node('b', '', player === ui.me ? 'You' : player.name), node('small', '', U.deckSleeveSpec(player).commanders.map(name => name.split(/,| \/\/ /)[0]).join(' & ')));
      seat.append(sleeve, label); seatList.appendChild(seat);
    }
    table.append(node('h3', 'cardbacktabletitle', 'At this table'), seatList);
    const update = () => {
      const back = U.selectedCardBack();
      // Arena reconciliation may reuse an already-decoded image from the
      // previous settings sheet. Always update the image in this preview.
      const image = preview.querySelector('.cardbackheroimage');
      image.src = ui.me && U.deckBackURL ? U.deckBackURL(ui.me) : back.url; image.dataset.frame = back.id;
      if (Number.isInteger(ui.me?.idx) && U.deckSleeveSpec?.(ui.me)) image.dataset.sleeveOwner = String(ui.me.idx);
      image.alt = `${back.label} card back preview`;
      heroName.textContent = back.label; heroDetail.textContent = back.detail;
      match.hidden = U.playmatPreset(back.id).sleeve !== back.id;
      match.disabled = ui.playmat === back.id;
      match.textContent = match.disabled ? 'Playmat equipped' : 'Use matching playmat';
      seatList.querySelectorAll('img').forEach((sleeve, index) => { sleeve.src = U.deckBackURL(seats[index]); });
      grid.querySelectorAll('button').forEach(button => {
        const selected = button.dataset.cardBack === back.id;
        button.setAttribute('aria-pressed', String(selected)); button.querySelector('.cardbackselected').textContent = selected ? 'Selected' : 'Select';
      });
    };
    for (const back of U.CARD_BACKS.filter(U.cosmeticAvailable)) {
      const button = node('button', 'cardbackchoice'); button.type = 'button'; button.dataset.cardBack = back.id; button.setAttribute('aria-label', `${back.label} card back`);
      const art = node('img', 'cardbackpreview'); art.src = back.url; art.alt = ''; art.width = 600; art.height = 840; art.decoding = 'async';
      const copy = node('span', 'cardbackchoicecopy'); copy.append(node('b', '', back.label));
      button.append(art, copy, node('span', 'cardbackselected'));
      button.onclick = () => {
        if (!isCurrent()) return;
        const saved = U.selectCardBack(back.id); update();
        status.textContent = saved ? `${back.label} selected · saved on this device` : `${back.label} selected for this session. Device storage is unavailable.`;
      };
      grid.appendChild(button);
    }
    update(); showcase.append(preview, choices); body.append(showcase);
    if (seats.length > 1) body.append(table);
    body.append(status);
    const foot = node('footer', 'cardbackfooter');
    const back = node('button', 'pbtn cardbackback', 'Back to settings'); back.type = 'button';
    back.onclick = () => { if (!isCurrent()) return; ui.arenaSettingsTab = 'appearance'; ui.quickMenuOpen = true; ui.render(); document.querySelector('.cardbacksopen')?.focus({ preventScroll: true }); };
    const done = node('button', 'pbtn primary cardbackdone', 'Done'); done.type = 'button'; done.onclick = dismiss;
    foot.append(back, done); panel.append(head, body, foot); overlay.appendChild(panel);
    overlay.onclick = event => { if (event.target === overlay) dismiss(); };
    panel.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); } });
    return overlay;
  };
})();
