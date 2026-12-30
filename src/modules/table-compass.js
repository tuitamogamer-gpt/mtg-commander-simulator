// A read-only view of the current public board. No AI evaluation, private
// zones or card lookup by iid. Live, Solo and Standard use the same numbers.
'use strict';
(() => {
  const U = globalThis.MTG;
  const hidden = card => card.faceDown || card.presentation?.hidden;
  const leader = card => hidden(card) || ['hand','library','unknown'].includes(card.zone)
    ? 'Commander' : card.name || 'Commander';
  U.publicLeaderName = leader;
  const keywords = ['flying','reach','vigilance','deathtouch','first strike','double strike','trample','lifelink','menace','defender','indestructible'];
  const byPower = (a,b) => b.power - a.power || b.toughness - a.toughness;

  // Like Game.checkSBA, attribute damage to a commander by physical identity
  // even if it changed controller. Group by owner only for the house rule.
  function damageTaken(player, owners, combined) {
    const rows = new Map();
    for (const [id, amount] of Object.entries(player.commanderDamage || {})) {
      if (!(amount > 0)) continue;
      const source = owners.get(id);
      const owner = source?.seat ?? -1;
      const key = combined && owner >= 0 ? 'seat' + owner : id;
      if (!rows.has(key)) rows.set(key, {owner, total:0, parts:[]});
      const row = rows.get(key);
      row.total += amount;
      row.parts.push({name:source?.name || 'Commander', amount});
    }
    return [...rows.values()].sort((a,b) => b.total - a.total);
  }

  U.tableCompassSnapshot = (game, viewer, previous) => {
    const standard = game.format === 'standard';
    const combined = !standard && !!game.houseRules?.sumPartnerDamage;
    const owners = new Map();
    const players = game.players;
    const seats = players.map((p,i) => {
      const commanders = (standard ? [] : p.commanders || []).map(c => {
        const name = leader(c);
        owners.set(String(c.iid), {seat:i, name});
        return name;
      });
      const before = previous?.turn === game.turnNo - 1 ? previous.seats[i] : null;
      return {
        name:p === viewer ? 'You' : p.name, active:p === game.turnPlayer, out:!!p.lost,
        life:p.life, change:before ? p.life - before.life : null, poison:p.poison || 0,
        commanders, lands:0, openLands:0, creatures:0, untapped:0, power:0, army:[],
      };
    });
    for (const card of game.bf()) {
      const seat = seats[players.indexOf(card.ctrl)];
      if (!seat || card.phasedOut) continue;
      if (card.is('Land')) {
        seat.lands++;
        if (!card.tapped) seat.openLands++;
      }
      if (!card.is('Creature')) continue;
      const power = Number(card.power) || 0;
      seat.creatures++;
      if (!card.tapped) {
        seat.untapped++;
        seat.power += power;
      }
      const concealed = !!hidden(card);
      seat.army.push({
        iid:card.iid, version:card.zoneVersion, concealed,
        name:concealed ? 'Face-down creature' : card.name,
        power, toughness:Number(card.toughness) || 0, tapped:!!card.tapped,
        keywords:keywords.filter(k => card.kw?.(k)),
      });
    }
    seats.forEach((seat,i) => {
      seat.army.sort(byPower);
      seat.incoming = standard ? [] : damageTaken(players[i], owners, combined);
    });
    return {turn:game.turnNo, standard, combined, viewer:players.indexOf(viewer), seats};
  };

  // Rows are keyed to the commander that dealt damage, not to the player
  // controlling it at the time. A stolen commander can damage its owner.
  U.tableCompassDamage = ({seats}, seat, sent = false) => {
    if (!sent) return seats[seat].incoming.map(row => ({...row, other:row.owner}));
    return seats.flatMap((target,i) => target.incoming
      .filter(row => row.owner === seat).map(row => ({...row, other:i})))
      .sort((a,b) => b.total - a.total);
  };

  if (typeof document === 'undefined') return;

  const open = new WeakMap();
  const metrics = {
    life: ['Life', 'Life total'],
    power: ['Power', 'Untapped power'],
    creatures: ['Creatures', 'All creatures'],
    lands: ['Lands', 'All lands'],
  };
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    el.className = className;
    if (text != null) el.textContent = text;
    return el;
  };
  const pressed = (el, on) => el.setAttribute('aria-pressed', String(on));
  const art = (img, name, supplied) => {
    const src = supplied ?? (name && U.cardImageURL?.(name, 'art'));
    if (!src || src === U.BLANK_PX) { img.hidden = true; return; }
    if (src === img.getAttribute('src')) return;
    img.onerror = () => { img.hidden = true; };
    img.src = src;
    img.hidden = false;
  };
  const portrait = seat => seat.commanders.find(name => name !== 'Commander') || seat.army.find(c => !c.concealed)?.name;
  const displayName = seat => seat.name || 'Player';
  const creatureTags = c => [c.tapped ? 'Tapped' : 'Untapped', ...c.keywords].join(' · ');

  function roster(ui, seat, list, close) {
    if (!seat.army.length) {
      list.append(make('p','tc-empty','No creatures on this battlefield.'));
      return;
    }
    for (const c of seat.army) {
      const inspectable = !!ui && !c.concealed;
      const item = make(inspectable ? 'button' : 'div', 'tc-creature');
      const pic = make('span','tc-thumb');
      const name = make('span','tc-names');
      name.append(make('b','',c.name),make('small','',creatureTags(c)));
      item.append(pic, name, make('strong','',c.power + '/' + c.toughness));
      const local = !c.concealed && !ui && (U.CARD_ART_PATHS?.[c.name] || U.CARD_IMAGE_PATHS?.[c.name]);
      if (inspectable || c.image || local) {
        const img = make('img','');
        img.alt = ''; img.loading = 'lazy';
        art(img,c.name,c.image || local || undefined);
        pic.append(img);
      }
      if (inspectable) {
        item.type = 'button';
        item.dataset.permanent = c.iid;
        item.onclick = () => {
          // Resolve again from the public battlefield at click time. Never
          // follow a card into a private zone or a new object after a blink.
          const card = ui.game.bf().find(card => card.iid === c.iid && card.zoneVersion === c.version);
          if (!card || card.phasedOut || hidden(card) || !card.is('Creature')) return;
          close();
          ui.sheet = {card};
          ui.render();
        };
      }
      list.append(item);
    }
  }

  function damage(snapshot, selected, sent, list) {
    const rows = U.tableCompassDamage(snapshot,selected,sent);
    if (!rows.length) {
      list.append(make('p','tc-empty',sent ? 'These commanders have dealt no combat damage to players.'
        : 'No commander damage received.'));
    }
    for (const row of rows) {
      const item = make('div','tc-damage');
      const name = snapshot.seats[row.other]?.name || 'Unknown seat';
      const source = row.parts.map(part => part.name + (row.parts.length > 1 ? ' ('+part.amount+')' : '')).join(' + ');
      const caption = make('div','tc-names');
      caption.append(make('b','',source), make('small','',(sent ? 'To ' : 'Owned by ') + name));
      const count = make('div','tc-names');
      count.append(make('b','',row.total+' / 21'),
        make('small','',row.total >= 21 ? 'Threshold reached' : (21 - row.total) + ' to go'));
      const bar = make('div','tc-gauge');
      bar.setAttribute('aria-hidden','true');
      bar.style.setProperty('--damage',Math.min(100,100 * row.total / 21)+'%');
      item.dataset.warning = String(row.total >= 16);
      item.append(caption, count, bar);
      list.append(item);
    }
    list.append(make('p','tc-note', snapshot.combined
      ? 'House rule · Damage from partners is combined.'
      : 'Each commander counts separately, including partners.'));
  }

  U.tableCompassState = ui => open.get(ui || document)?.describe() || null;
  U.syncTableCompass = ui => open.get(ui)?.update();
  U.closeTableCompass = ui => open.get(ui)?.close();
  U.openTableCompass = ui => {
    const {game,me} = ui;
    if (!game?.players.length || ui.retired || game.gameOver) return;
    present(ui, () => U.tableCompassSnapshot(game,me,U.tableHistory(game).at(-2)));
  };
  U.openTableReplay = (replay, launch, ui) => present(ui, index => replay.frames[index], replay, launch);

  function present(ui, read, replay, launch) {
    const {game,me} = ui || {};
    const key = ui || document;
    const parent = document.querySelector('dialog[open]');
    const child = parent && (replay?.fromTimeline && parent.matches('.match-trends') ||
      replay?.fromDeck && parent.matches('.deck-compass'));
    if (ui?.retired || open.has(key) || parent && !child) return;
    const dlg = make('dialog',replay ? 'table-compass table-replay' : 'table-compass');
    const title = replay?.session ? 'Board replay' : replay ? 'Match replay' : 'Table compass';
    const context = replay?.session ? (replay.finished ? 'This session' : 'Play continues') : '4 AI players';
    dlg.setAttribute('aria-labelledby','tc-title');
    dlg.innerHTML = `
      <header>
        ${U.compassIcon}<h2 id="tc-title">${title}</h2>
        ${replay ? '<span class="tr-bots">'+context+'</span>' : ''}
        <span class="tc-turn"></span><button type="button" class="tc-x" autofocus aria-label="Close ${title}">×</button>
      </header>
      <div class="tc-body">
        <section class="tc-map" aria-label="Compare players">
          <div class="tc-orbit" role="group" aria-label="Select a player">
            <div class="tc-centre" aria-hidden="true"><span></span><b></b></div>
          </div>
          <div class="tc-options tc-measures" role="group" aria-label="Compare totals">
            ${Object.entries(metrics).map(([key,[label,detail]]) => `<button type="button" data-measure="${key}" title="${detail}">${label}</button>`).join('')}
          </div>
        </section>
        <section class="tc-report" aria-label="Player details">
          <div class="tc-heading">
            <div class="tc-names"><h3></h3><p></p></div>
            <div class="tc-vitals"><b></b><small></small></div>
          </div>
          <div class="tc-stats"></div>
          <div class="tc-options tc-panels" role="group" aria-label="Inspect player">
            <button type="button" data-panel="incoming">Received</button>
            <button type="button" data-panel="outgoing">Dealt</button>
            <button type="button" data-panel="army">Creatures</button>
          </div>
          <div class="tc-browse">
            <h4 class="tc-subhead"></h4>
            ${replay ? '' : '<button type="button" class="tc-find">Find cards</button>'}
          </div>
          <div class="tc-list"></div>
        </section>
      </div>
      <footer>${replay ? '' : `
        <span class="tc-public">Public board · Play continues</span>
        <button type="button" class="tc-timeline">${U.icon('log')} Match timeline</button>
        <button type="button" class="tc-back">Back to table ${U.landingArrow}</button>`}
      </footer>
      <span class="tc-announce sr-only" role="status"></span>`;
    const get = s => dlg.querySelector(s);
    const each = s => Array.from(dlg.querySelectorAll(s));
    let snapshot = read(replay?.start);
    const anchor = Math.max(0,snapshot.viewer);
    let selected = replay?.focus ?? anchor;
    let metric = replay?.metric || 'life';
    let panel = replay?.panel || (replay || snapshot.standard ? 'army' : 'incoming');
    const {seats} = snapshot;
    const orbit = get('.tc-orbit');
    orbit.dataset.size = seats.length;
    const buttons = seats.map((_,i) => {
      const btn = make('button','tc-seat');
      btn.type = 'button';
      btn.dataset.seat = i;
      const angle = (i - anchor) * 2 * Math.PI / seats.length;
      btn.style.left = (50 - 36 * Math.sin(angle))+'%';
      btn.style.top = (50 + 35 * Math.cos(angle))+'%';
      btn.innerHTML = '<span class="tc-portrait"><img alt=""><b></b></span><span class="tc-name"></span>';
      if (replay) btn.querySelector('.tc-portrait').append(make('span','tr-change'));
      btn.onclick = () => { selected=i; draw(); };
      orbit.append(btn);
      return btn;
    });
    const close = () => {
      playback?.dispose();
      if (dlg.open) dlg.close();
      open.delete(key);
    };
    const playback = replay && U.attachTablePlayback(dlg, replay, index=>{
      snapshot=read(index);
      draw();
    }, () => { close(); launch?.(selected); });

    function draw() {
      const {turn, seats, standard} = snapshot;
      const focus = seats[selected];
      const label = metrics[metric][1];
      get('.tc-turn').textContent = 'Turn ' + turn + (replay ? ' / '+replay.frames.at(-1).turn : '');
      get('.tc-centre span').textContent = 'Comparing';
      get('.tc-centre b').textContent = label;
      buttons.forEach((btn,i) => {
        const seat = seats[i];
        const name = displayName(seat);
        pressed(btn, i===selected);
        btn.dataset.out = String(seat.out);
        btn.dataset.active = String(seat.active);
        const value = seat.out ? 'Out' : String(seat[metric]);
        btn.classList.toggle('tc-wide', value.length > 3);
        btn.querySelector('b').textContent = value;
        btn.querySelector('.tc-name').textContent = seat.short || name;
        if (replay) {
          const change = btn.querySelector('.tr-change');
          change.hidden = metric!=='life' || !seat.change;
          change.dataset.gained = String(seat.change>0);
          change.textContent = (seat.change>0 ? '+' : '−')+Math.abs(seat.change);
        }
        btn.title = name + ' · ' + (seat.out ? 'Eliminated' : label + ' ' + value)
          + (seat.active ? (replay ? ' · Took this turn' : ' · Active player') : '')
          + (replay && metric==='life' && seat.change ? ' · Life change '+seat.change : '');
        btn.setAttribute('aria-label', btn.title);
        art(btn.querySelector('img'),portrait(seat),seat.portrait);
      });
      orbit.style.setProperty('--turn-angle', ((selected - anchor) * 360 / seats.length) + 'deg');
      for (const btn of each('[data-measure]')) pressed(btn, btn.dataset.measure===metric);
      const {life, change, poison, commanders, active, out} = focus;
      const details = commanders.join(' & ') || (standard ? 'Standard' : 'Commander');
      get('h3').textContent = displayName(focus);
      get('.tc-heading p').textContent = details;
      get('.tc-vitals b').textContent = out ? 'Out' : life+' life';
      get('.tc-vitals small').textContent = out ? 'Eliminated' : change
        ? (change > 0 ? '+' : '−') + Math.abs(change) + ' this turn'
        : active ? (replay ? 'Took this turn' : 'Active player') : '';
      const stats = [
        [focus.untapped+' / '+focus.creatures,'Untapped creatures'],
        [focus.power, 'Untapped power'],
        [focus.openLands+' / '+focus.lands,'Untapped lands'],
        [poison+' / 10','Poison'],
      ];
      get('.tc-stats').replaceChildren(...stats.map(([n, label],i) => {
        const block = make('div',i === 3 && poison ? 'tc-poison' : '');
        block.append(make('b','',n),make('span','',label));
        return block;
      }));
      get('.tc-panels').hidden = standard;
      for (const btn of each('[data-panel]')) pressed(btn,btn.dataset.panel===panel);
      const title = panel === 'army' ? 'Creatures by power'
        : panel === 'incoming' ? 'Commander damage received' : 'Damage by owned commanders';
      get('.tc-subhead').textContent = title;
      if (!replay) get('.tc-find').setAttribute('aria-label', 'Find cards on the battlefield for ' + displayName(focus));
      const list = get('.tc-list');
      const prior = list.contains(document.activeElement) ? document.activeElement.dataset.permanent : null;
      list.replaceChildren();
      if (panel==='army') roster(replay ? null : ui,focus,list,close);
      else damage(snapshot,selected,panel==='outgoing',list);
      if (prior) {
        const keep = each('[data-permanent]').find(b=>b.dataset.permanent===prior);
        (keep || buttons[selected]).focus({preventScroll:true});
      }
      const headline = playback?.draw(selected,metric,label,panel);
      get('.tc-announce').textContent = (headline ? 'Turn '+turn+'. '+headline+'. ' : '') + buttons[selected].title + '. ' + title + '.';
    }
    for (const button of each('[data-measure]')) button.onclick = () => {
      metric = button.dataset.measure;
      draw();
    };
    for (const button of each('[data-panel]')) button.onclick = () => {
      panel = button.dataset.panel;
      draw();
    };
    get('.tc-x').onclick = close;
    if (!replay) {
      get('.tc-back').onclick = close;
      get('.tc-find').onclick = () => {
        if (!dlg.open || ui.retired || ui.game !== game || ui.me !== me || game.gameOver) return;
        close();
        ui.openCommandPalette({scope: 'board', seat: selected});
      };
      get('.tc-timeline').onclick = () => { close(); U.openMatchTimeline(ui); };
    }
    dlg.onkeydown = e => {
      // Reading the board must never resolve a decision behind the dialog.
      e.stopPropagation();
      if (e.metaKey || e.altKey || e.ctrlKey) return;
      if (e.key === 'Escape' || e.key.toLowerCase() === 'v') {
        e.preventDefault();
        if (!e.repeat) close();
        return;
      }
      if (e.target.matches('input,select') || !['ArrowRight','ArrowLeft'].includes(e.key)) return;
      e.preventDefault();
      if (playback && !e.target.closest('.tc-options,.tc-orbit')) {
        playback.seek(replay.frames.indexOf(snapshot) + (e.key==='ArrowRight' ? 1 : -1));
        return;
      }
      const controls = e.target.closest('.tc-options');
      const choices = controls ? Array.from(controls.querySelectorAll('button')) : buttons;
      const index = controls ? choices.indexOf(e.target) : selected;
      const next = choices[(index + (e.key==='ArrowRight' ? 1 : -1) + choices.length) % choices.length];
      next.focus();
      next.click();
    };
    dlg.onclick = e => {
      if (e.target !== dlg) return;
      const r=dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    };
    const view = {
      close,
      describe: () => ({selected,metric,panel,...snapshot,
        ...(playback ? {turns:replay.frames.length,playing:playback.playing(),session:!!replay.session,
          ...(replay.pod ? {pod:replay.pod} : {}),
          winner:snapshot===replay.frames.at(-1) && replay.winner>=0 ? replay.winner : null} : {})}),
      update() {
        if (!dlg.open || game !== ui.game || me !== ui.me || (!replay && game.gameOver) || ui.retired ||
            seats.length !== game.players.length) { close(); return; }
        if (replay) return;
        const now = read();
        if (JSON.stringify(now) === JSON.stringify(snapshot)) return;
        snapshot = now;
        draw();
      },
    };
    dlg.onclose = () => {
      playback?.dispose();
      if (open.get(key) === view) open.delete(key);
      dlg.remove();
      if (ui && !replay && document.activeElement === document.body && game === ui.game && !ui.retired)
        document.querySelector('#game .tc-open')?.focus({preventScroll:true});
    };
    draw();
    document.body.append(dlg);
    dlg.showModal();
    open.set(key,view);
  }
})();
