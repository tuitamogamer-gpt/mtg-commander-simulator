// A new, unstarted game per take. Only its public presentation events leave
// the table. No Solo controller, checkpoint, match history or global game.
'use strict';
(() => {
  const U = globalThis.MTG;
  const scenes = [
    ['wipe', 'Board wipe', 'Wrath of God', 'Nature of the Beast', 'Wipe', 'fire'],
    ['arrival', 'Commander', 'Ureni of the Unwritten', 'Temur Roar', 'Leader', 'crown'],
    ['powerhouse', 'Powerhouse', 'Ghalta, Primal Hunger', 'Animated Army', 'Giant', 'trample'],
    ['damage', 'Big hit', 'Ghalta, Primal Hunger', 'Temur Roar', 'Big hit', 'attack'],
    ['counter', 'Counter', 'Blasphemous Act', 'First Flight', 'Counter', 'counterspell'],
  ];
  const seats = {
    'Nature of the Beast': ['AI Lion', ['Archangel', 'Ravenous Baloth', 'Drumhunter', 'Sol Ring'], ['Plains', 'Forest', 'Mountain']],
    'Temur Roar': ['AI Dragon', ["Dragonlord's Servant", 'Thunderbreak Regent', 'Atarka, World Render', "Dragon's Hoard"], ['Forest', 'Mountain', 'Island']],
    'Animated Army': ['AI Bear', ['Burnished Hart', 'Lotus Cobra', 'Rampaging Baloths', 'Gruul Signet'], ['Mountain', 'Forest', 'Forest']],
    'First Flight': ['AI Raven', ['Empyrean Eagle', 'Tide Skimmer', 'Warden of Evos Isle', 'Azorius Signet'], ['Island', 'Plains', 'Island']],
  };

  function position(game, [id, , name, deck]) {
    const byDeck = {};
    function place(player, cardName, zone) {
      const card = player.library.find(c => c.name === cardName);
      if (!card) throw new Error(`Missing ${cardName} in ${player.deck.name}`);
      player.library.splice(player.library.indexOf(card), 1);
      card.zone = zone;
      if (zone === 'battlefield') {
        card.sick = false;
        game.battlefield.push(card);
      } else if (zone !== 'stack') player[zone].push(card);
      return card;
    }
    for (const key of [deck, ...Object.keys(seats).filter(n => n !== deck)]) {
      const [alias, board, lands] = seats[key];
      const p = byDeck[key] = game.addPlayer(key === deck ? 'You' : alias, U.DECKS[key], {decide: async () => []}, key !== deck);
      game.buildDeck(p, p.deck, U.DEFS);
      p.life = [33, 26, 35, 29][p.idx];
      for (const n of board) place(p, n, 'battlefield');
      for (const n of [...lands, ...lands, 'Command Tower']) place(p, n, 'battlefield').tapped = p.idx === 1;
    }
    const you = byDeck[deck];
    game.turnPlayer = id === 'damage' ? byDeck['Animated Army'] : id === 'counter' ? byDeck['Temur Roar'] : you;
    game.turnNo = 8;
    game.phase = id === 'damage' ? 'combat' : 'main1';
    game.step = id === 'damage' ? 'damage' : 'main';
    let resolve;
    if (id === 'wipe') {
      const source = place(you, name, 'stack');
      resolve = async () => {
        const count = await game.destroyMany(game.creatures(), {source, noRegen: true});
        await game.move(source, 'graveyard');
        return `${count} creatures destroyed`;
      };
    } else if (id === 'damage') {
      const source = place(game.turnPlayer, name, 'battlefield');
      source.tapped = true;
      resolve = async () => {
        const before = you.life;
        await game.damagePlayer(source, you, source.power, {combat: true});
        return `${before - you.life} damage · ${before} → ${you.life} life`;
      };
    } else if (id === 'counter') {
      const card = place(game.turnPlayer, name, 'stack');
      const target = {kind: 'spell', card, name, ctrl: card.ctrl, targets: [], targetSpecs: [], castOpts: {}};
      game.stack.push(target);
      const source = place(you, 'Counterspell', 'stack');
      resolve = async () => {
        await game.counterStackObject(target, {source});
        await game.move(source, 'graveyard');
        return 'Countered by Counterspell';
      };
    } else {
      const card = id === 'arrival' ? you.commanders[0] : place(you, name, 'hand');
      resolve = async () => {
        await game.move(card, 'battlefield', {ctrl: you});
        return `${card.commander ? 'Commander' : 'Creature'} entered · ${card.power}/${card.toughness}`;
      };
    }
    for (const player of game.players) {
      U.shuffle(player.library, game.rnd);
      for (let i = 0; i < 5; i++) place(player, player.library[0].name, 'hand');
    }
    game.recalc();
    return resolve;
  }

  U.openEffectsPreview = function ({scene, onExit} = {}) {
    const setup = document.querySelector('#setup'), original = document.querySelector('#game');
    if (!original || !setup || document.body.classList.contains('game-active')) return;
    const focus = document.activeElement, display = setup.style.display;
    const bodyFlags = ['high-contrast', 'reduced-motion'].map(name => [name, document.body.classList.contains(name)]);
    const table = original.cloneNode(false);
    // [inert] and [aria-hidden] are how the game detects offscreen anchors.
    // Instead, CSS makes the board inert without hiding it from the effects.
    table.inert = false;
    table.style.display = 'flex';
    const preview = document.createElement('section');
    preview.className = 'effects-preview';
    preview.setAttribute('aria-label', 'Spell showcase');
    preview.innerHTML = `
      <header>
        <strong>${U.icon('effects')} Spell showcase</strong>
        <div class="ep-scenes" role="group" aria-label="Scenes">${scenes.map(([id, label, , , short, icon], i) =>
          `<button type="button" data-scene="${id}" aria-keyshortcuts="${i+1}">
            ${U.icon(icon)}<kbd aria-hidden="true">${i+1}</kbd><span>${label}</span><small>${short}</small>
          </button>`).join('')}</div>
        <button type="button" class="ep-audio" aria-label="Showcase sound" aria-pressed="false"></button>
        <button type="button" class="ep-exit" aria-label="Exit showcase" aria-keyshortcuts="Escape"><b>Exit</b><span aria-hidden="true">×</span></button>
      </header>
      <footer>
        <div role="status" aria-atomic="true"><strong></strong><span></span></div>
        <button type="button" class="ep-replay" aria-keyshortcuts="R"><span aria-hidden="true">↻</span> Replay<kbd aria-hidden="true">R</kbd></button>
      </footer>`;
    const buttons = Array.from(preview.querySelectorAll('[data-scene]'));
    const description = preview.querySelector('[role=status] span');
    const replay = preview.querySelector('.ep-replay');
    const sound = preview.querySelector('.ep-audio');
    // Keep sound changes local to this preview. A direct link may not yet
    // have the user gesture needed to unlock Web Audio on a phone.
    const mixer = U.GameAudio && new U.GameAudio();
    let audible = mixer && !mixer.preferences.muted && mixer.preferences.effects > 0 && navigator.userActivation?.hasBeenActive;
    sound.hidden = !mixer;
    if (mixer) {
      mixer.preferences = {...mixer.preferences, music: 0, narration: 0, muted: false, effects: mixer.preferences.effects || 38};
      sound.onclick = () => {
        audible = !audible;
        if (audible) play(preview.dataset.scene);
        else { mixer.attach(null); updateSound(); }
      };
    }
    function updateSound() {
      sound.setAttribute('aria-pressed', !!audible);
      sound.title = audible ? 'Mute showcase' : 'Enable sound and replay';
      sound.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6"/>${audible ? '<path d="M19 6q6 6 0 12"/>' : '<path d="M3 3l18 18"/>'}</svg>`;
    }
    updateSound();
    const listeners = new AbortController();
    if (!CSS.supports('interactivity: inert')) {
      table.addEventListener('focusin', () => replay.focus({preventScroll: true}), {signal: listeners.signal});
    }
    setup.style.display = 'none';
    original.replaceWith(table);
    document.body.classList.add('game-active', 'effects-preview-open');
    document.body.append(preview);

    let timer, ui;
    function stop() {
      clearTimeout(timer);
      if (!ui?.game) return;
      ui.game.onEvent = () => {};
      mixer?.attach(null);
      ui.game.speedFactor = 0;
      ui.game = ui.me = null;
      U.clearSpellStage?.();
      U.clearBoardWipe();
      document.querySelector('.gamefxlayer')?.remove();
    }
    function close() {
      if (!preview.isConnected) return;
      listeners.abort();
      stop();
      mixer?.dispose();
      preview.remove();
      table.replaceWith(original);
      setup.style.display = display;
      document.body.classList.remove('game-active', 'effects-preview-open');
      for (const [name, enabled] of bodyFlags) document.body.classList.toggle(name, enabled);
      focus?.focus({preventScroll: true});
      onExit?.();
    }
    function play(id) {
      if (!preview.isConnected) return;
      stop();
      const selected = scenes.find(item => item[0] === id) || scenes[0];
      preview.dataset.scene = selected[0];
      preview.dataset.state = 'playing';
      for (const button of buttons) button.setAttribute('aria-pressed', button.dataset.scene === selected[0]);
      preview.querySelector('[role=status] strong').textContent = selected[2];
      description.textContent = 'Resolving…';
      // A fresh view keeps previous hits and seat focus out of rapid replays.
      // The preview owns its listeners instead of installing app-lifetime ones.
      ui = new U.UI();
      ui.initKeys = ui.initHoverPreview = ui.initLaneFit = () => {};
      ui.commandTableView = 'table';
      ui.speed = 'normal';
      ui.stackPopup = false;
      const game = new U.Game({seed: 90526, paced: true, onEvent(event) {
        if (game !== ui.game) return;
        mixer?.handle(event, game);
        if (event.type === 'gameEffect') ui.showGameEffect(event);
        if (event.type === 'battlefieldArrival') ui.showBattlefieldArrival(event);
      }});
      function failed(error) {
        if (game !== ui.game) return;
        description.textContent = 'Scene unavailable. Try another.';
        preview.dataset.state = 'failed';
        console.error('Spell showcase', error);
      }
      ui.game = game;
      if (audible) {
        mixer.attach(game);
        updateSound();
        void mixer.unlock().then(ok => {
          if (!ok && mixer.game === game) {
            audible = false;
            mixer.attach(null);
            updateSound();
          }
        });
      }
      try {
        const resolve = position(game, selected);
        ui.me = game.players[0];
        table.replaceChildren();
        ui.renderArena();
        // Give the first frame time to paint so anchors and the stack are
        // measurable when the real engine action sends its events.
        timer = setTimeout(async () => {
          try {
            const result = await resolve();
            if (ui.game !== game) return;
            game.recalc();
            ui.renderArena();
            description.textContent = result;
            preview.dataset.state = 'complete';
          } catch (error) { failed(error); }
        }, 480);
      } catch (error) { failed(error); }
    }
    preview.querySelector('.ep-exit').onclick = close;
    replay.onclick = () => play(preview.dataset.scene);
    for (const button of buttons) button.onclick = () => play(button.dataset.scene);
    window.addEventListener('resize', () => ui.fitBattlefieldLanes(), {signal: listeners.signal});
    window.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented || event.repeat) return;
      if (event.key === 'Escape') close();
      else if (event.key.toLowerCase() === 'r') replay.click();
      else if (/^[1-5]$/.test(event.key)) buttons[Number(event.key) - 1].click();
      else return;
      event.preventDefault();
    }, {signal: listeners.signal});
    play(scene);
    replay.focus({preventScroll: true});
    return {play, close};
  };
})();
