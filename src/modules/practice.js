// Optional analysis of an existing human decision. Never run an AI turn,
// simulate a spell, read a library, or send an answer on the player's behalf.
'use strict';
(() => {
  const U = globalThis.MTG;
  const question = ui => ui.pending?.q || ui.react?.q;
  function available(ui) {
    const g = ui.game;
    return !!(g && ui.me && !ui.liveSession && !ui.diagnosticReplay && !ui.accountReplay &&
      !g.onlinePresentation && !g.gameOver && !ui.me.lost && !ui.lastResortActive &&
      (U.activeAccountMatch?.setup || ui.standardMatch || ui.temporary || ui.deviceSlot) && g.players.includes(ui.me) &&
      g.players.every(p => p === ui.me || p.isAI));
  }
  const isLand = card => card.def.types.includes('Land');
  const count = (n, label) => n + ' ' + label + (n === 1 ? '' : 's');

  // Sampling without replacement. Exclude the actual commander selection
  // (including partners) and the seven cards just dealt, using the list only.
  function opening(player, q) {
    const hand = player.hand;
    const lands = hand.filter(isLand).length;
    const early = hand.filter(card => !isLand(card) && card.mv <= 3 && card.def.cost && !card.def.cost.includes('{X}'));
    const cards = player.deck.cards;
    const unknown = cards.reduce((n, row) => n + row.n, 0) - player.commanders.length - hand.length;
    const left = cards.reduce((n, row) => n + (U.DEFS[row.name]?.types.includes('Land') ? row.n : 0), 0)
      - lands - player.commanders.filter(isLand).length;
    let miss = 1;
    const odds = [];
    if (unknown >= 3 && left >= 0 && left <= unknown) {
      for (let i = 0; i < 3; i++) {
        miss *= Math.max(0, unknown - left - i) / (unknown - i);
        odds.push(Math.round(100 * (1 - miss)));
      }
    }
    const risky = lands < 2 || lands > 5 || (lands === 2 && !early.some(card => card.mv <= 2));
    const advice = lands < 2 ? 'You may miss early land drops. Check for cheap mana sources or cards you can play as lands.'
      : lands > 5 && player.deck.format === 'standard' ? 'You have plenty of mana but few spells. Check for a threat or a way to draw more cards.'
      : lands > 5 ? 'You have plenty of mana but few spells. Check whether your commander can refill your hand.'
      : lands === 2 && !early.some(card => card.mv <= 2) ? 'Your first play may depend on finding another land.'
      : !early.length ? 'Count how many turns you need before your first spell. A slow start can leave you open.'
      : 'Check that your lands produce the colors your early spells need, especially if some enter tapped.';
    const heading = risky && q.free ? 'Consider the free mulligan'
      : risky ? 'Weigh the cost of a redraw'
      : lands >= 3 && lands <= 4 && early.length ? 'A promising start' : 'Check your first three turns';
    return { lands, early, odds, heading, advice, unknown, left };
  }

  function node(tag, cls, text) {
    const el = document.createElement(tag);
    el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function button(cls, text, run) {
    const el = node('button', cls, text);
    el.type = 'button';
    el.onclick = run;
    return el;
  }
  function launch(ui) {
    if (window._ui !== ui || !available(ui) || !question(ui)) return;
    ui.quickMenuOpen = 'coach';
    ui.render();
  }
  function addControl(ui, holder) {
    if (!available(ui)) return;
    const control = button('tbtn hudaction solo-coach', undefined, () => launch(ui));
    control.innerHTML = U.icon('hint') + '<span>COACH</span>';
    control.disabled = !question(ui);
    control.title = control.disabled ? 'Available at your next decision' : 'Solo Coach · review your options';
    holder.append(control);
  }
  function addOpening(ui, modal) {
    if (!available(ui) || question(ui)?.player !== ui.me) return;
    const row = button('coach-opening', undefined, () => launch(ui));
    const data = opening(ui.me, question(ui));
    const title = node('b', '');
    title.innerHTML = U.icon('hint') + 'Solo Coach';
    row.append(title, node('span', '', count(data.lands, 'land') + ' · ' + count(data.early.length, 'spell') + ' at 3 mana or less'),
      node('strong', '', 'Check hand ›'));
    modal.append(row);
  }

  function explain(parent, title, detail) {
    const section = node('section', 'coach-section');
    section.append(node('h3', '', title), node('p', '', detail));
    parent.append(section);
    return section;
  }

  function handAnalysis(body, player, q) {
    const data = opening(player, q);
    const cost = q.free ? 'You can draw seven new cards for free.'
      : 'A redraw now leaves you with ' + count(6 - q.mulls, 'card') + ' after putting cards on the bottom.';
    explain(body, data.heading, data.advice + ' ' + cost);
    if (data.odds.length) {
      const s = explain(body, 'Chance of drawing a land', data.left + ' of ' + data.unknown +
        ' unseen cards are lands, counting front faces only. These odds assume you keep and draw without shuffling.');
      const chart = node('div', 'coach-odds');
      data.odds.forEach((pct, i) => {
        const cell = node('div', '');
        cell.append(node('b', '', pct + '%'), node('span', '', i ? 'Within ' + (i + 1) + ' draws' : 'Next draw'));
        const bar = node('div', 'coach-bar');
        bar.style.setProperty('--chance', pct + '%');
        cell.append(bar);
        chart.append(cell);
      });
      s.append(chart);
    }
    if (data.early.length) explain(body, 'Low mana value', data.early.map(card => card.name).join(' · '));
  }

  // Only show cards the human can already inspect. A library or foreign
  // hand may have play permissions, but the Coach never looks into either.
  function plays(ui, q, guide) {
    const options = new Map();
    const visible = card => card && !card.faceDown && card.zone !== 'library' &&
      (card.zone !== 'hand' || card.owner === ui.me);
    const add = (card, kind, why, rank) => {
      if (!visible(card)) return;
      if (!options.has(card) || options.get(card).rank < rank) options.set(card, { card, kind, why, rank });
    };
    for (const card of q.lands || []) {
      if (!visible(card)) continue;
      const colors = card.def.producesColors || [];
      const helps = ui.me.hand.find(spell => !isLand(spell) && spell.mv <= 3 &&
        colors.some(color => spell.def.cost?.includes('{' + color + '}')));
      add(card, 'Land', helps ? 'Matches a color in ' + helps.name + '’s cost.' : 'Check which colors you want to keep open.', helps ? 11 : 10);
    }
    for (const { card } of q.casts || []) {
      if (!visible(card)) continue;
      if (card.commander && card.zone === 'command') {
        add(card, 'Commander', 'Current commander tax is ' + 2 * (card.cmdCasts || 0) + ' extra mana.', 8);
      } else if (guide?.keys?.includes(card.name)) {
        add(card, 'Key spell', 'Part of this deck’s core strategy.', 9);
      } else if (card.def.mana && card.mv <= 3) {
        add(card, 'Mana source', 'Develop your mana for later turns.', 9);
      } else if (card.is('Instant')) {
        add(card, 'Instant', 'Check your targets before spending mana.', q.type === 'priority' ? 8 : 3);
      } else {
        add(card, 'Spell', card.is('Creature') ? 'Consider whether you need another blocker.' : 'Review costs and targets.', 5);
      }
    }
    for (const entry of q.acts || []) {
      if (!entry.manaAbility) add(entry.card, 'Ability', 'Review the activation cost before committing.', 4);
    }
    const unique = new Map();
    for (const item of [...options.values()].sort((a, b) => b.rank - a.rank || a.card.mv - b.card.mv)) {
      const key = item.card.zone + '/' + item.card.name;
      if (!unique.has(key)) unique.set(key, item);
    }
    return [...unique.values()];
  }

  // Consider only options already offered to this seat. Never replay a
  // speculative move or ask the AI to inspect another player's hidden zones.
  const plainLand = c => c?.def?.super?.includes('Basic') && c.def.types.includes('Land');
  const mayEnterTapped = c => /enters (?:the battlefield )?tapped/i.test(c?.def?.oracle || '');
  const mine = (ui, c) => c && !c.faceDown && c.zone === 'hand' && c.owner === ui.me;
  function alternatives(ui, q, guide) {
    if (!q || !['main','priority'].includes(q.type)) return [];
    const items = plays(ui,q,guide);
    const land = items.find(row=>row.kind==='Land' && mine(ui,row.card) && plainLand(row.card));
    const slower = items.find(row=>row.kind==='Land' && mine(ui,row.card) && mayEnterTapped(row.card));
    const now = items.find(row=>row.kind==='Mana source' || row.kind==='Key spell' || row.kind==='Spell');
    const hold = items.find(row=>row.kind==='Instant');
    const answer = [];
    if (land && slower) answer.push({
      title:'Compare the land drops',
      text:'Choose '+land.card.name+' if you need mana immediately. Check the tapped-entry condition on '+slower.card.name+
        '. If you do not need the mana now, playing the slower land may protect your next turn.',
    });
    if (now && hold) answer.push({title:'Develop or hold mana',
      text:'Check the cost of '+hold.card.name+' before casting '+now.card.name+
        '. Spending now develops your position. Keeping that mana open gives you another response window if the spell still has a legal target.'});
    if (q.type==='priority' && ui.game.stack.length && items.length) answer.push({title:'Respond or pass',
      text:'Compare '+items[0].card.name+' with letting the top object resolve. If everyone passes, you cannot respond to that object afterward. Check what will still be legal once it leaves the stack.'});
    if (!answer.length && now && ui.game.phase==='main1') answer.push({title:'First main or second main',
      text:'Play '+now.card.name+' before combat if it changes this attack. If it does not, attacking first keeps your mana and intentions open. The same play may no longer be available after combat.'});
    if (!answer.length && q.type==='main' && items.length>1) answer.push({
      title:'Compare two options',
      text:items[0].card.name+' — '+items[0].why+' '+items[1].card.name+' — '+items[1].why+' Check which costs you can still pay after choosing one.',
    });
    return answer.slice(0,2);
  }
  function reviewDecision(ui,q,result) {
    if (!q || q.planned || !available(ui) || ui.standardMatch) return;
    let note;
    if (q.type==='mulligan' && result===false && q.free) {
      const hand=opening(ui.me,q);
      if (hand.lands<2 || hand.lands>5 || hand.lands===2 && !hand.early.some(c=>c.mv<=2))
        note='You kept '+count(hand.lands,'land')+' while a free redraw was available. '+hand.advice+' Compare this start with a new seven in Mulligan Trainer.';
    } else if (q.type==='main') {
      const lands = (q.lands||[]).filter(c => mine(ui,c));
      if (result?.kind==='done' && ui.game.phase==='main2' && lands.length)
        note='You ended your second main phase with a legal land drop. Playing '+lands[0].name+' could have developed mana for your next turn. Holding it can be correct for a discard or landfall plan.';
      if (result?.kind==='land' && lands.includes(result.card) && mayEnterTapped(result.card)) {
        const basic=lands.find(c=>c!==result.card && plainLand(c));
        const early=ui.me.hand.find(c=>mine(ui,c) && !isLand(c) && c.mv===1 && c.def.cost==='{1}');
        if (basic && early) note='You chose '+result.card.name+'. If it entered tapped, '+basic.name+' could have paid the printed cost of '+early.name+' immediately. Consider whether you needed that mana this turn.';
      }
      if (result?.kind==='cast' && mine(ui,result.card) && result.card.is('Creature') && ui.game.phase==='main1' &&
        !result.card.kw('haste') && ui.game.creatures(ui.me).some(c => !c.tapped && !c.sick))
        note='You cast '+result.card.name+' before combat. A new creature normally has to wait to attack. If its abilities did not change this attack, a second-main cast could have kept mana available for a response.';
    }
    if (!note) return;
    const turn=Number(ui.game.turnNo) || 1;
    const notes=ui.coachNotes ||= [];
    if (notes.at(-1)?.text!==note || notes.at(-1)?.turn!==turn) notes.push({turn,text:note});
    if (notes.length>6) notes.shift();
  }

  function turnAnalysis(body, ui, q, guide, inspect) {
    const items = plays(ui, q, guide);
    const first = items[0];
    const top = ui.game.stack.at(-1);
    const beforeCombat = ui.game.phase === 'main1';
    let title, detail;
    if (q.type === 'priority') {
      title = top ? 'Review the stack' : 'You have priority';
      detail = top ? 'The top object resolves first if everyone passes. Check its targets before choosing a response.'
        : 'Use this window for instants or abilities. Passing lets the next player respond.';
    } else if (first?.kind === 'Land') {
      title = 'Plan your land drop';
      detail = 'Playing a land can unlock more spells. Check for effects that trigger when a land enters before you play it.';
    } else if (first) {
      title = 'Consider ' + first.card.name;
      detail = beforeCombat ? 'Spend mana now if it improves your attack. Otherwise, you can wait until after combat to commit.'
        : 'Decide how much mana to leave open for responses during opposing turns.';
    } else {
      title = beforeCombat ? 'Prepare for combat' : 'Before you end the turn';
      detail = beforeCombat ? 'Check opposing blockers. You can still cast spells in your second main phase.'
        : 'Check your hand size and leave mana available for instants and abilities.';
    }
    const section = explain(body, title, detail);
    for (const row of alternatives(ui,q,guide)) explain(body,row.title,row.text);
    for (const item of items.slice(0, 3)) {
      const row = button('coach-play', undefined, () => inspect(item.card));
      row.setAttribute('aria-label', 'Inspect ' + item.card.name);
      const art = node('img', 'coach-thumb');
      art.src = U.cardImageURL(item.card.name);
      art.alt = '';
      art.onerror = () => { art.hidden = true; };
      const label = node('span', 'coach-copy');
      label.append(node('b', '', item.card.name), node('small', '', item.kind + ' · ' + item.why));
      row.append(art, label, node('strong', '', 'Inspect ›'));
      section.append(row);
    }
  }

  function combatAnalysis(body, ui, q) {
    const g = ui.game;
    const attacking = q.type === 'attackers';
    const cards = attacking ? q.eligible : q.attackers;
    const total = card => g.dmgAmount(card, 'normal') * (card.kw('double strike') ? 2 : 1);
    const byDamage = [...cards].sort((a, b) => total(b) - total(a));
    if (attacking) {
      const lines = [];
      for (const card of byDamage.slice(0, 12)) {
        if (!total(card)) continue;
        for (const opponent of ui.arenaLegalAttackTargets(card).filter(p => q.opponents.includes(p))) {
          if (!g.attackTargetIsFree(card, opponent)) continue;
          const valid = g.creatures(opponent).filter(b => g.canBlock(b, card)).length;
          if (valid < g.blockerBounds(card).min || !valid) lines.push({ card, opponent });
        }
        if (lines.length) break;
      }
      const best = lines.sort((a, b) => a.opponent.life - b.opponent.life)[0];
      explain(body, best ? 'An opening against ' + best.opponent.name : 'Plan your defense too',
        best ? (best.card.faceDown ? 'A face-down attacker' : best.card.name) + ' could deal ' + total(best.card) + ' combat damage. The current board shows too few legal blockers. Responses and attack triggers can change this.'
          : 'Keep a blocker back if the next player can attack you. Creatures with vigilance can usually do both.');
    } else {
      const attacker = byDamage.find(card => card.attacking === ui.me);
      const legal = attacker && q.potential.filter(card => g.canBlock(card, attacker));
      const name = attacker?.faceDown ? 'A face-down attacker' : attacker?.name;
      explain(body, attacker ? 'Check the biggest hit' : 'Protect your permanents', attacker ?
        name + ' could deal ' + total(attacker) + ' combat damage if unblocked. ' +
        (legal.length >= Math.max(1, g.blockerBounds(attacker).min) ?
          'Possible blockers include ' + legal.slice(0, 3).map(card => card.faceDown ? 'Face-down card' : card.name).join(', ') + '. Check block restrictions and trample.'
          : 'There are too few eligible blockers. Consider an instant before damage.')
        : 'Check which attacks are aimed at a planeswalker or battle before committing blockers.');
    }
  }

  function panel(ui) {
    const q = question(ui);
    const ov = node('div', 'quickmenuov coach-overlay');
    const box = node('section', 'quickmenu coach-panel');
    const body = node('div', 'coach-body');
    const current = () => ov.isConnected && window._ui === ui && ui.quickMenuOpen === 'coach';
    const close = () => {
      if (!current()) return;
      ui.quickMenuOpen = false;
      ui.render();
      queueMicrotask(() => document.querySelector(q?.type === 'mulligan' ? '.coach-opening' : '.solo-coach')?.focus({ preventScroll: true }));
    };
    const inspect = card => {
      if (!current() || !available(ui) || q !== ui.actionQuestion()) return;
      ui.quickMenuOpen = false;
      ui.sheet = { card };
      ui.render();
    };
    const head = node('header', 'quickmenuhead');
    const title = node('div', '');
    title.append(node('span', '', 'Solo Coach'), node('h2', '', q?.type === 'mulligan' ? 'Opening hand' : ui.phaseName(ui.game)));
    const exit = button('quickmenuclose', '×', close);
    exit.setAttribute('aria-label', 'Close Solo Coach');
    head.append(title, exit);
    const guide = U.DECK_GUIDES?.[ui.me.deckName];
    if (available(ui) && q) {
      if (q.type === 'mulligan') handAnalysis(body, ui.me, q);
      else if (ui.actionQuestion() === q) turnAnalysis(body, ui, q, guide, inspect);
      else if (q.type === 'attackers' || q.type === 'blockers' && !q.chosenByAttacker) combatAnalysis(body, ui, q);
      else if (q.type === 'chooseTargets') explain(body, 'Check your targets', 'Use the highlighted choices. Review ward costs and who controls each target before confirming.');
      for (const note of (ui.coachNotes || []).slice(-2).reverse())
        explain(body, 'Review turn '+note.turn, note.text);
      if (guide) explain(body, ui.me.deckName, q.type === 'mulligan' ? guide.mulligan : guide.tip || guide.plan);
      if (q.type !== 'mulligan') {
        const threat = ui.game.players.filter(player => player !== ui.me && !player.lost).map(player => {
          const damage = player.commanders.map(card => ui.me.commanderDamage[card.iid] || 0);
          const taken = ui.game.houseRules?.sumPartnerDamage ? damage.reduce((a, b) => a + b, 0) : Math.max(0, ...damage);
          return { player, taken };
        }).sort((a, b) => b.taken - a.taken)[0];
        if (threat?.taken) explain(body, 'Commander damage', threat.player.name + ' · ' + threat.taken +
          ' of 21 damage taken' + (ui.game.houseRules?.sumPartnerDamage ? ' from their commanders combined.' : ' from one commander.'));
      }
    }
    if (!body.childElementCount) explain(body, 'Waiting for a decision', 'Reopen Solo Coach at your next choice.');
    const foot = node('footer', 'coach-footer');
    foot.append(node('small', '', 'Suggestions only. You choose every play.'), button('pbtn primary', 'Back to game', close));
    box.append(head, body, foot);
    ov.append(box);
    ov.onclick = event => { if (event.target === ov) close(); };
    box.onkeydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    };
    return ov;
  }
  U.SoloCoach = { available, opening, plays, alternatives, reviewDecision, addOpening, addControl, panel };
})();
