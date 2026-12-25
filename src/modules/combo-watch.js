// Two-card combos worth a warning before they happen. This reads only what the
// viewer may see: public permanents, the stack, commanders, and their own hand.
// It never changes a rule, an AI decision or the question the engine asks.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function () {
  const U = MTG;
  const LIBRARY = 'The controller empties their library and wins with the next draw or entry trigger.';

  // `a` and `b` are lists of names, or a test of the printed text. `needs` is
  // whatever the two cards still require, so a warning never overstates them.
  const COMBOS = U.COMBOS = [
    { id: 'drain', title: 'Endless life drain', win: true, a: /whenever you gain life,[^.]*(target|each) opponent loses/i,
      b: /whenever an opponent loses life,[^.]*you gain that much life/i, text: 'Any life gained or lost starts a loop that drains the opponents to zero.' },
    { id: 'undying-ping', title: 'Endless damage', win: true, a: ['Mikaeus, the Unhallowed'], b: ['Triskelion', 'Walking Ballista'], text: 'The artifact shoots itself, returns with undying and shoots again.' },
    { id: 'kiki', title: 'Endless hasty attackers', win: true, a: ['Kiki-Jiki, Mirror Breaker'], b: ['Zealous Conscripts', 'Felidar Guardian', 'Restoration Angel', 'Pestermite', 'Deceiver Exarch', 'Village Bell-Ringer', 'Combat Celebrant'], text: 'Each copy readies Kiki-Jiki to make another.' },
    { id: 'twin', title: 'Endless hasty attackers', win: true, a: ['Splinter Twin'], b: ['Zealous Conscripts', 'Pestermite', 'Deceiver Exarch', 'Village Bell-Ringer'], needs: 'Splinter Twin on that creature', text: 'Each copy untaps the original to make another.' },
    { id: 'saheeli', title: 'Endless hasty attackers', win: true, a: ['Saheeli Rai'], b: ['Felidar Guardian'], text: 'Each Guardian copy resets Saheeli to make another.' },
    { id: 'oracle', title: 'Wins with an empty library', win: true, a: ["Thassa's Oracle", 'Laboratory Maniac', 'Jace, Wielder of Mysteries'], b: ['Demonic Consultation', 'Tainted Pact'], text: LIBRARY },
    { id: 'ballista', title: 'Endless damage', win: true, a: ['Heliod, Sun-Crowned'], b: ['Walking Ballista'], needs: 'lifelink on Ballista ({1}{W}) and two counters on it', text: 'Each point of damage gains life and puts the counter back.' },
    { id: 'feeder', title: 'Endless life', a: ['Heliod, Sun-Crowned', 'Archangel of Thune'], b: ['Spike Feeder'], text: 'Each removed counter gains life, which puts it back.' },
    { id: 'mentor', title: 'Endless life', a: ['Famished Paladin'], b: ['Resplendent Mentor'], text: 'The Paladin untaps itself every time it gains life.' },
    { id: 'mindcrank', title: 'Endless mill and life loss', win: true, a: ['Mindcrank'], b: ['Bloodchief Ascension', 'Duskmantle Guildmage'], needs: 'three quest counters, or the first Guildmage ability', text: 'Lost life mills cards and milled cards cost life.' },
    { id: 'monolith', title: 'Endless colorless mana', a: ['Basalt Monolith'], b: ['Rings of Brighthearth', 'Kinnan, Bonder Prodigy', 'Forsaken Monument', 'Power Artifact'], text: 'Basalt Monolith pays for its own untap and keeps the difference.' },
    { id: 'grim', title: 'Endless colorless mana', a: ['Grim Monolith'], b: ['Power Artifact'], needs: 'Power Artifact on the Monolith', text: 'Grim Monolith pays for its own untap and keeps the difference.' },
    { id: 'pilipala', title: 'Endless mana', a: ['Grand Architect'], b: ['Pili-Pala'], text: 'Pili-Pala untaps with the mana it makes.' },
    { id: 'druid', title: 'Endless green mana', a: ['Devoted Druid'], b: ['Vizier of Remedies', 'Swift Reconfiguration'], text: 'Devoted Druid untaps itself at no cost.' },
    { id: 'deadeye', title: 'Endless mana and entry triggers', a: ['Deadeye Navigator'], b: ['Peregrine Drake', 'Palinchron', 'Great Whale'], needs: 'the two creatures paired', text: 'Every blink untaps more lands than it costs.' },
    { id: 'foodchain', title: 'Endless creature mana', a: ['Food Chain'], b: ['Eternal Scourge', 'Misthollow Griffin', 'Squee, the Immortal'], text: 'The creature is cast from exile again and again.' },
    { id: 'curiosity', title: 'Endless cards and damage', win: true, a: ['Niv-Mizzet, Parun', 'Niv-Mizzet, the Firemind'], b: ['Curiosity', 'Ophidian Eye', 'Tandem Lookout'], needs: 'the second card attached to or paired with Niv-Mizzet', text: 'Each card drawn deals damage, and each damage draws a card.' },
    { id: 'grindstone', title: 'Mills a whole library', win: true, a: ["Painter's Servant"], b: ['Grindstone'], needs: '{3} and a tap', text: 'Every card shares a color, so Grindstone never stops.' },
    { id: 'helm-exile', title: 'Exiles a whole library', win: true, a: ['Helm of Obedience'], b: ['Leyline of the Void', 'Rest in Peace'], needs: '{1} and a tap', text: 'No card ever reaches the graveyard, so Helm never stops.' },
    { id: 'gond', title: 'Endless Elves', a: ['Presence of Gond'], b: ['Midnight Guard', 'Intruder Alarm'], needs: 'Presence of Gond on a creature that untaps', text: 'Each new Elf untaps the creature that made it.' },
    { id: 'combats', title: 'Endless combats', win: true, a: ['Helm of the Host'], b: ['Combat Celebrant', 'Godo, Bandit Warlord'], needs: 'Helm equipped to that creature and an attack', text: 'Each combat makes a fresh copy that adds another combat.' },
    { id: 'assault', title: 'Endless combats', win: true, a: ['Aggravated Assault'], b: ['Sword of Feast and Famine', 'Savage Ventmaw', 'Bear Umbra'], needs: 'an attack that connects or untaps five lands', text: 'Every combat pays for the next one.' },
    { id: 'squirrels', title: 'Endless deaths and Treasures', win: true, a: ['Chatterfang, Squirrel General'], b: ['Pitiless Plunderer'], needs: 'one Squirrel and {B}', text: 'Each sacrificed Squirrel comes back with a Treasure.' },
    { id: 'smog', title: 'Endless life drain', win: true, a: ['Witherbloom Apprentice', 'Professor Onyx'], b: ['Chain of Smog'], text: 'Chain of Smog copies itself, and every copy drains the table.' },
    { id: 'lattice', title: 'Opponents cannot use mana', win: true, a: ['Karn, the Great Creator'], b: ['Mycosynth Lattice'], text: 'Every permanent is an artifact, and opponents cannot activate artifacts.' },
    { id: 'pool', title: 'Opponents cannot cast spells', win: true, a: ['Knowledge Pool'], b: ['Drannith Magistrate', 'Teferi, Mage of Zhalfir'], text: 'Spells from hand are exiled, and nothing may be cast from there.' },
  ];
  const matches = (piece, card) => piece instanceof RegExp
    ? piece.test((card.def?.oracle || '').replace(/\n/g, ' ')) && !(card.def?.types || []).includes('Planeswalker')
    : piece.includes(card.name);

  // `where` says how close a piece is: battlefield, stack, command or hand.
  function pieces(game, player, viewer) {
    const list = [];
    for (const card of game.battlefield || []) if (card.ctrl === player && !card.faceDown && !card.meta?.phasedOut && !card.phasedOut) list.push({ card, where: 'battlefield' });
    for (const item of game.stack || []) if (item.kind === 'spell' && item.ctrl === player && item.card && !item.card.faceDown) list.push({ card: item.card, where: 'stack' });
    for (const card of player.command || []) list.push({ card, where: 'command' });
    if (player === viewer) for (const card of player.hand || []) list.push({ card, where: 'hand' });
    return list;
  }

  // complete: both on the battlefield. arriving: the second is on the stack.
  // near: the viewer holds it, or it is a commander that could still be cast.
  U.findCombos = function (game, viewer) {
    const found = [];
    for (const player of game?.players || []) {
      if (player.lost) continue;
      const list = pieces(game, player, viewer);
      for (const combo of COMBOS) {
        const seen = new Set();
        for (const left of list) if (matches(combo.a, left.card)) for (const right of list) {
          if (right.card === left.card || !matches(combo.b, right.card)) continue;
          const where = [left.where, right.where];
          const state = where.every(zone => zone === 'battlefield') ? 'complete'
            : where.includes('stack') && where.every(zone => zone === 'stack' || zone === 'battlefield') ? 'arriving' : 'near';
          if (state === 'near' && player !== viewer && !where.includes('battlefield')) continue;
          const key = [player.idx, combo.id, left.card.name, right.card.name].join('|');
          if (seen.has(key)) continue;
          seen.add(key);
          found.push({ key: `${key}|${state}`, combo, player, state, cards: [left.card, right.card],
            missing: [left, right].find(row => row.where !== 'battlefield')?.card || null });
        }
      }
    }
    const rank = { arriving: 0, complete: 1, near: 2 };
    return found.sort((a, b) => (a.player === viewer) - (b.player === viewer) || rank[a.state] - rank[b.state] || !!b.combo.win - !!a.combo.win);
  };

  U.comboSentence = function (entry, viewer) {
    const mine = entry.player === viewer, who = mine ? 'You' : entry.player.name;
    if (entry.state === 'complete') return `${who} ${mine ? 'have' : 'has'} both halves on the table.`;
    if (entry.state === 'arriving') return `${entry.missing.name} on the stack completes it.${mine ? '' : ' Respond now or it resolves.'}`;
    return mine ? `${entry.missing.name} would complete it.` : `${entry.missing.name} is ${entry.player.name}'s commander and would complete it.`;
  };

  if (typeof document === 'undefined' || !U.UI) return;
  const P = U.UI.prototype;
  const node = (tag, className = '', text = '') => {
    const element = document.createElement(tag); element.className = className; element.textContent = text; return element;
  };

  P.renderComboAlerts = function (game) {
    if (U.playerPreferences?.().comboAlerts === false || game.gameOver) return null;
    this.comboDismissed ||= new Set(); this.comboOpen ||= new Map();
    const entries = U.findCombos(game, this.me).filter(entry => !this.comboDismissed.has(entry.key)).slice(0, 3);
    if (!entries.length) return null;
    const list = node('div', 'ct-combos'); list.setAttribute('role', 'status'); list.dataset.testid = 'combo-alerts';
    const quiet = ['attackers', 'blockers'].includes(this.pending?.q?.type) || !!globalThis.matchMedia?.('(max-width: 760px)').matches;
    for (const entry of entries) {
      const row = node('div', `ct-combo is-${entry.state}${entry.player === this.me ? ' is-mine' : ''}`);
      // A real threat opens by itself. My own plan and a mere possibility stay
      // one line until asked, so they cover nothing. On a phone, and while
      // attackers or blockers are chosen, every notice starts as one line.
      const copy = node('details', 'ct-combo-copy'), summary = node('summary');
      copy.open = this.comboOpen.get(entry.key) ?? (entry.player !== this.me && entry.state !== 'near' && !quiet);
      summary.onclick = () => this.comboOpen.set(entry.key, !copy.open);
      summary.append(node('b', '', entry.player === this.me ? `Your combo: ${entry.combo.title}` : `Combo warning · ${entry.player.name}`),
        node('span', 'ct-combo-cards', entry.cards.map(card => card.name).join(' + ')));
      copy.append(summary, node('p', '', `${entry.player === this.me ? '' : `${entry.combo.title}. `}${U.comboSentence(entry, this.me)} ${entry.combo.text}`));
      if (entry.combo.needs) copy.append(node('small', '', `Also needs: ${entry.combo.needs}.`));
      const close = node('button', 'ct-combo-close', '×'); close.type = 'button'; close.setAttribute('aria-label', `Hide the ${entry.combo.title} notice`);
      close.onclick = () => { this.comboDismissed.add(entry.key); this.render(); };
      row.append(copy, close); list.append(row);
    }
    return list;
  };

  const table = P.renderCommandTable;
  P.renderCommandTable = function (game, root) {
    table.call(this, game, root);
    const rail = root.querySelector('.ct-decision-rail');
    const alerts = rail && this.renderComboAlerts(game);
    if (!alerts) return;
    root.append(alerts);
    const cards = new Set(U.findCombos(game, this.me).filter(entry => entry.state !== 'near' && entry.player !== this.me).flatMap(entry => entry.cards.map(card => card.iid)));
    for (const mini of root.querySelectorAll('.mini[data-iid]')) if (cards.has(Number(mini.dataset.iid))) mini.classList.add('combo-piece');
  };
})();
