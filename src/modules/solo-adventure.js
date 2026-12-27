// The journal presents ordinary Commander tables. Only its launch buttons
// construct setups. Recording a result never sends a command to the game.
'use strict';
(() => {
  const U = globalThis.MTG || (globalThis.MTG = {});
  const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;');
  const decks = new Map(U.DAILY_DECKS.map(([name, commander, art]) => [name, { commander, art }]));
  const tabs = { campaign: 'Campaigns', challenges: 'Challenges', quests: 'Quests', collection: 'Collection' };
  const books = { campaign: 'The Lost Lights', ember: 'The Ember Crown' };
  const levels = { story: 'Story', classic: 'Classic', veteran: 'Veteran' };
  const preferenceKey = 'mtgSoloCampaign.v1';
  const roman = ['I', 'II', 'III'];
  const check = '<span class="sa-tick" aria-hidden="true">✓</span>';
  const lock = '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="4" y="8" width="12" height="10" rx="2"/><path d="M6.5 8V6a3.5 3.5 0 0 1 7 0v2M10 12v3"/></svg>';
  const count = rows => rows.filter(r => r.cleared).length;
  const firstOpen = rows => rows.find(r => !r.cleared) || rows[0];
  const earned = () => U.soloInsignias().filter(item => item.unlocked);
  const points = n => `<span class="sa-gold">+${n} renown</span>`;

  U.finishSoloAdventure = (ui, game, setup, id) => {
    if (ui.soloResult || !ui.soloAdventure || ui.diagnosticReplay || ui.liveSession ||
        game.onlinePresentation || (game !== globalThis._game) || (!game.gameOver && !ui.me?.lost)) return;
    try {
      const stats = U.soloMatchStats(game, ui.me);
      const before = new Set(earned().map(item => item.id));
      const result = U.recordSoloJourney(setup, game.winner === ui.me, id, stats);
      if (result) ui.soloResult = { ...result, stats,
        unlocks: result.duplicate ? [] : earned().filter(item => !before.has(item.id)).map(item => item.name) };
    } catch (err) {
      // A presentation/storage failure may never interrupt a rules event.
      console.error('Could not update the Solo journal.', err);
    }
  };

  U.soloAdventureRecap = ui => {
    const { encounter: stage, completed, unlocks, firstMastery, cleared, firstClear, points: delta, duplicate, saved } = ui.soloResult;
    const row = document.createElement('section');
    row.className = 'sa-recap';
    const final = stage?.chapter === roman.length && stage.boss && cleared;
    const ending = final && stage.book === 'ember' && U.soloEnding(U.soloJourney().lastEnding);
    const title = final ? 'Campaign complete · ' + books[stage.book] : !stage ? 'Solo adventure' :
      stage.title + ' · ' + (!cleared ? 'Goal missed' : firstClear ? 'Cleared' : 'Cleared again');
    const details = [
      cleared && stage?.victory,
      ending && 'Ending · ' + ending.title,
      cleared && stage?.choice && 'Route taken · ' + stage.choice,
      firstClear && stage?.boss && !final && 'Chapter ' + roman[stage.chapter] + ' unlocked',
      !cleared && (stage?.tip || stage?.goal),
      ui.soloResult.newBest && 'New personal best · ' + stage.best + ' turns',
      firstMastery && 'Bonus complete',
      completed?.length && 'Quests completed · ' + completed.join(', '),
      duplicate && 'Already credited',
      !saved && 'Progress saved for this session only',
    ].filter(Boolean);
    const tab = !ui.game.gameOver ? 'quests' : stage?.chapter ? 'campaign' : stage ? 'challenges' : 'quests';
    const label = !ui.game.gameOver ? 'Solo journal' : final ? 'Read the ending' : !stage ? 'View quests' :
      stage.chapter && cleared ? 'Continue campaign' : stage.chapter ? 'Campaign' : 'Challenges';
    row.innerHTML = `<div><strong>${esc(title)}</strong> ${delta ? points(delta) : ''}
      ${details.map(note => `<small>${esc(note)}</small>`).join('')}
      ${unlocks.length ? `<button type="button" class="sa-new">New insignia · ${esc(unlocks.join(', '))} →</button>` : ''}
      </div><button type="button">${label} →</button>`;
    row.lastElementChild.onclick = () => U.openSoloAdventure(ui, tab, final ? 'chronicle' : '');
    const reward = row.querySelector('.sa-new');
    if (reward) reward.onclick = () => U.openSoloAdventure(ui, 'collection');
    return row;
  };

  function seats(setup) {
    return [setup.deck, ...setup.aiDecks].map((deck, i) => {
      const person = U.AI_STYLES[setup.aiStyles[i - 1]];
      const { commander, art } = decks.get(deck);
      const name = i ? person.name || person.label : 'You';
      return `<div class="sa-seat" title="${esc(name + ' · ' + commander)}">
        <img src="${art}" alt=""><div><b>${esc(name)}</b><small>${esc(deck)}</small></div></div>`;
    }).join('');
  }

  // The dashed route and the four waypoints share the same coordinate space
  // at every screen width. The buttons stay a full tap target on small screens.
  function chart(chapter, steps, stage, choosing) {
    const ember = stage.book === 'ember';
    const stops = ember ? [[10,47],[46,21],[52,76],[89,44]] : [[11,63],[37,32],[62,54],[88,29]];
    const paths = ember
      ? ['M10 47 C24 47 25 21 46 21 S70 44 89 44', 'M10 47 C30 47 32 76 52 76 S76 44 89 44']
      : ['M11 63 C20 63 24 32 37 32 S52 54 62 54 S78 29 88 29'];
    return `<div class="sa-chart sa-chart-${chapter}">
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none">
        ${paths.map((path,i) => `<path d="${path}" vector-effect="non-scaling-stroke" stroke="#081728ac" stroke-width="5"/>
          <path d="${path}" vector-effect="non-scaling-stroke" stroke="${ember && steps[i+1].chosen ? '#8fffea' : '#fff2cb'}" stroke-width="2" stroke-dasharray="${ember && steps[i+1].chosen ? 'none' : '3 5'}" stroke-linecap="round"/>`).join('')}
      </svg>
      ${steps.map((s,i) => `<button data-step="${s.id}" aria-label="${esc(s.choice || s.title)}${s.locked ? ', locked' : s.cleared ? ', cleared' : ''}"
        aria-pressed="${!choosing && s.id === stage.id}" style="left:${stops[i][0]}%;top:${stops[i][1]}%"><span>
        ${s.locked ? lock : s.cleared ? check : s.boss ? U.icon('crown') : s.choice ? (i === 1 ? 'A' : 'B') : i+1}</span></button>`).join('')}
    </div>`;
  }

  function bookSelector(j, book) {
    return `<div class="sa-books" role="group" aria-label="Choose a campaign">${Object.entries(books).map(([key,title]) => {
      const rows = j[key];
      const done = rows.at(-1).cleared;
      return `<button data-book="${key}" aria-pressed="${key === book}">
        <b>${title}</b><small>${done ? 'Story complete' : key === 'ember' ? 'Branching story' : 'Linear story'} · ${count(rows)}/${rows.length}</small>
      </button>`;
    }).join('')}</div>`;
  }

  function chapterMenu(rows, steps, stage, panel) {
    return `<div class="sa-chapters" role="group" aria-label="Choose chapter">${roman.map((n,i) => {
      const chapter = rows.filter(s => s.chapter === i+1);
      return `<button data-chapter="${i+1}" aria-pressed="${stage.chapter === i+1}" aria-label="Chapter ${n} · ${esc(chapter[0].chapterName)}">${n}${chapter.at(-1).cleared ? check : ''}</button>`;
    }).join('')}</div>
    <h3>${esc(stage.chapterName)}</h3>
    <div class="sa-chapter-progress">${count(steps)}/4 won · ${steps.filter(s => s.mastered).length}/4 bonuses</div>
    <div class="sa-step-list">${steps.map((s,i) => {
      const state = s.locked ? 'Locked' : s.mastered ? 'Mastered' : s.cleared ? 'Cleared' : s.setup.difficulty;
      const kind = s.chosen ? 'Your route' : s.optional ? 'Optional' : s.boss ? 'Boss' : s.choice ? 'Route ' + (i === 1 ? 'A' : 'B') : '';
      return `<button data-step="${s.id}" aria-pressed="${panel !== 'fork' && panel !== 'chronicle' && s.id === stage.id}" class="${s.locked ? 'locked' : ''}">
        <span>${s.locked ? lock : s.cleared ? check : s.boss ? U.icon('crown') : s.choice ? (i === 1 ? 'A' : 'B') : i+1}</span>
        <div><b>${esc(s.title)}</b><small>${state}${kind ? ' · ' + kind : ''}</small></div>
      </button>`;
    }).join('')}</div>`;
  }

  function fork(steps) {
    return `<div class="sa-brief sa-fork">
      <div class="sa-kicker">Chapter ${roman[steps[0].chapter-1]} · Two routes</div>
      <h3>Choose your path</h3>
      <p class="sa-story">Win either mission to face ${esc(steps[3].title)}. Your latest victory here shapes the ending. You can return for the other route.</p>
      <div class="sa-options">${steps.filter(s => s.choice).map(s => `<button data-route="${s.id}">
        <img src="${decks.get(s.setup.deck).art}" alt="">
        <div><b>${esc(s.choice)} →</b><small>${esc(s.setup.deck)}${s.chosen ? ' · Current route' : ''}</small></div>
      </button>`).join('')}</div>
    </div>`;
  }

  function chronicle(j, stage, endingIndex) {
    const rows = j[stage.book], branching = stage.book === 'ember';
    const chosen = rows.filter(s => s.chosen);
    const ending = branching && U.soloEnding(j.endings[endingIndex] || j.lastEnding);
    const trail = ending ? U.soloEndingTrail(j) : [];
    const final = rows.at(-1).cleared;
    const next = U.soloNextMission(rows);
    const title = ending ? ending.title : final ? 'The lights return' : books[stage.book];
    const prologue = branching
      ? 'The crown once warmed every house on the island. When the earth split it apart, ice sealed the port. Three pieces lie between you and the last ember.'
      : 'One night the lights along the coast vanished. A missing ship, a flooded library and a brass map hold the secret of the darkened sky.';
    return `<div class="sa-chronicle">
      <header><div class="sa-kicker">${final ? 'Epilogue' : 'Chronicle'} · ${books[stage.book]}</div>
        <h3>${esc(title)}</h3></header>
      ${ending ? `<div class="sa-ending">${ending.passages.map(text => `<p>${esc(text)}</p>`).join('')}</div>
        <label>Endings found · ${j.endings.length}/8 <select data-ending>${j.endings.map((key,i) =>
          `<option value="${i}" ${key === (j.endings[endingIndex] || j.lastEnding) ? 'selected' : ''}>${esc(U.soloEnding(key).title)}</option>`).join('')}</select></label>
        <p>${trail.length ? 'For an unseen ending, win in this order · ' + trail.map(s => esc(s.choice || s.title)).join(' → ') :
          'All eight endings found. You can revisit each one above.'}</p>`
        : `<p>${final ? 'The brass map now hangs in the watchtower. Its gears point to a star above each village. No ship has missed the channel since.' : prologue}</p>`}
      ${branching && chosen.length ? `<div class="sa-path-summary"><b>Current route</b>${chosen.map(s =>
        `<button data-route="${s.id}">${esc(s.choice)} →</button>`).join('')}</div>` : ''}
      <div class="sa-chronicle-actions">
        <button data-panel="mission" class="sa-secondary">Back to map</button>
        ${!final ? `<button data-next="${next.id}" class="sa-primary">Continue →</button>` :
          trail.length ? `<button data-route="${trail[0].id}" class="sa-primary">${trail.length === 1 ? 'Face the regent' : 'Explore a route'} →</button>` : ''}
      </div>
      <div class="sa-history">${rows.filter(s => s.cleared).map(s =>
        `<section><div class="sa-kicker">${roman[s.chapter-1]} · ${esc(s.title)}${s.mastered ? ' · Mastered' : ''}</div>
         <p>${esc(s.victory)}</p></section>`).join('')}</div>
    </div>`;
  }

  function plan(stage) {
    const { setup, last } = stage;
    const commander = decks.get(setup.deck).commander;
    return `<section class="sa-plan">
      <div class="sa-kicker">${esc(stage.title)} · ${levels[stage.level]}</div>
      <h3>Battle plan</h3>
      <div class="sa-plan-lead"><img src="${decks.get(setup.deck).art}" alt="">
        <div><strong>${esc(commander)}</strong><p>${esc(stage.tip)}</p></div>
      </div>
      <div class="sa-goals"><strong>Bonus · ${esc(stage.bonus)}</strong>
        ${last ? `<small>Last attempt · ${last.won ? 'Won' : 'Lost'} on turn ${last.turns} · ${last.life} life · ${last.spells} spells cast</small>
          <small>${last.lands} lands · ${last.creatures} creatures · ${last.tokens} tokens · ${last.artifacts} artifacts · ${last.commander} commanders</small>` : ''}</div>
      <div class="sa-kicker">Across the table</div>
      ${setup.aiDecks.map((deck,i) => {
        const ai = U.AI_STYLES[setup.aiStyles[i]];
        return `<div class="sa-rival">
          <img src="${decks.get(deck).art}" alt="">
          <div><b>${esc(ai.name)} · ${esc(ai.archetype)}</b>
          <small>${esc(decks.get(deck).commander)} · ${esc(deck)}</small></div></div>`;
      }).join('')}
      <button data-panel="mission" class="sa-secondary">Back to encounter</button>
    </section>`;
  }

  function mission(steps, stage) {
    const { setup, locked, cleared, mastered, level } = stage;
    const best = stage.best ? `Best · ${stage.best} turns` : stage.levelAttempts ? `${stage.levelAttempts} attempt${stage.levelAttempts === 1 ? '' : 's'}` : 'New deal';
    const action = locked ? lock + ' Locked' : stage.levelCleared ? 'Replay' : stage.levelAttempts ? 'Try again' : 'Start encounter';
    return `<div class="sa-brief">
      <div class="sa-mission-heading"><div class="sa-kicker">${stage.choice ? esc(stage.choice) : stage.boss ? 'Chapter boss' : 'Encounter ' + stage.number} · ${setup.difficulty}</div>
        <label class="sa-mode"><select aria-label="Campaign difficulty and deal" data-level>${Object.entries(levels).map(([key,label]) =>
          `<option value="${key}" ${level === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      </div>
      <h3>${esc(stage.title)}</h3>
      <p class="sa-story">${esc(U.soloMissionStory(steps,stage))}</p>
      ${stage.choice && !locked ? '<button data-panel="fork" class="sa-link">Compare both routes →</button>' : ''}
      <div class="sa-goals">
        <div><strong>${cleared ? check : '◆'} Goal</strong> ${esc(stage.goal)} ${cleared ? '' : points(stage.points)}</div>
        <div><strong>${mastered ? check : '◇'} Bonus</strong> ${esc(stage.bonus)} ${mastered ? '' : points(stage.bonusPoints)}</div>
      </div>
      <div class="sa-seats">${seats(setup)}</div>
      <div class="sa-start"><div><button class="sa-link" data-panel="plan">Battle plan →</button>
        <small>${locked ? esc(stage.requires) : levels[level] + ' · ' + best}</small></div>
        <button class="sa-primary" data-launch="${stage.id}" ${locked ? 'disabled' : ''}>${action}${locked ? '' : ' →'}</button>
      </div>
    </div>`;
  }

  function campaignPage(j, stage, panel, endingIndex) {
    const rows = j[stage.book];
    const steps = rows.filter(s => s.chapter === stage.chapter);
    return `<div class="sa-trip sa-campaign" data-saga="${stage.book}">
      <aside class="sa-stages">${bookSelector(j,stage.book)}${chapterMenu(rows,steps,stage,panel)}
        <button data-panel="chronicle" class="sa-chronicle-link" aria-pressed="${panel === 'chronicle'}">${rows.at(-1).cleared ? (stage.book === 'ember' ? 'Endings · ' + j.endings.length + '/8' : 'Epilogue') : 'Story so far'} →</button>
      </aside>
      <article class="sa-stage">${panel === 'chronicle' ? chronicle(j,stage,endingIndex) : panel === 'plan' ? plan(stage) :
        chart(stage.chapter,steps,stage,panel === 'fork') + (panel === 'fork' ? fork(steps) : mission(steps,stage))}</article>
    </div>`;
  }

  function challengesPage(all, stage) {
    const {setup, cleared, best, attempts} = stage;
    return `<div class="sa-trip">
      <aside class="sa-stages">
        <div class="sa-progress">${count(all)} / ${all.length} cleared</div>
        <progress max="${all.length}" value="${count(all)}" aria-label="Challenge progress"></progress>
        <h3>Six trials</h3>
        <div class="sa-step-list">${all.map((s,i) => `<button data-step="${s.id}" aria-pressed="${s.id === stage.id}">
            <span>${s.cleared ? check : i+1}</span>
            <div><b>${esc(s.title)}</b><small>${s.cleared ? 'Cleared' : s.setup.difficulty}</small></div>
          </button>`).join('')}</div>
      </aside>
      <article class="sa-stage">
        <div class="sa-trial"><img src="${decks.get(setup.deck).art}" alt=""></div>
        <div class="sa-brief">
          <div class="sa-kicker">Challenge ${all.indexOf(stage) + 1} · ${setup.difficulty}</div>
          <h3>${esc(stage.title)}</h3><p class="sa-story">${esc(stage.story)}</p>
          <div class="sa-goals"><div><strong>${cleared ? check : '◆'} Goal</strong> ${esc(stage.goal)} ${cleared ? '' : points(stage.points)}</div></div>
          <div class="sa-seats">${seats(setup)}</div>
          <div class="sa-start"><small>${best ? `Best · ${best} turns` : attempts ? `${attempts} attempt${attempts === 1 ? '' : 's'}` : 'First clear earns extra renown'}</small>
            <button class="sa-primary" data-launch="${stage.id}">${cleared ? 'Replay' : attempts ? 'Try again' : 'Start challenge'} →</button>
          </div>
        </div>
      </article>
    </div>`;
  }

  function quests(j, ui, stats) {
    const active = ui && !ui.game.gameOver;
    const stage = ui?.soloEncounter;
    const daily = U.dailyPod(j.day);
    const group = (label, rows, reset) => `<div class="sa-quest-head"><h3>${label}</h3><small>${reset}</small></div>
      ${rows.map(q => `<div class="sa-quest ${q.done ? 'done' : ''}">
        <div><b>${q.done ? check : ''} ${esc(q.title)}</b> ${q.done ? 'Complete' : points(q.points)}</div>
        <p>${esc(q.goal)}</p>
        <div><progress value="${q.current}" max="${q.target}" aria-label="${esc(q.title)}"></progress><small>${q.current} / ${q.target}${q.pending ? ` <span class="sa-gold">· +${q.pending} pending</span>` : ''}</small></div>
      </div>`).join('')}`;
    return `<div class="sa-quests"><div>
      ${group('Daily quests', j.daily, 'Reset at 00:00 UTC')}
      ${group('Weekly quests', j.weekly, 'Mondays at 00:00 UTC')}
      <p>${active ? 'Pending progress reflects your board when you opened the journal. Only the final result counts.' : 'Quests update when you finish a Solo Commander match.'} Each finish earns 5 renown, plus 5 for a win.</p>
      </div><aside>
      ${ui ? `<div class="sa-stats"><h3>${esc(stage?.title || (active ? 'Current match' : 'Last match'))}</h3>
        ${stage ? `<p>${esc(stage.goal)} ${stage.bonus ? 'Bonus · ' + esc(stage.bonus) : ''}</p>` : ''}
        ${active && stage?.bonus && !ui.soloResult ? `<p><strong>${U.soloEncounterProgress(stage, true, stats).mastered
          ? 'Bonus met if you win now' : 'Bonus in progress'}</strong></p><p>${esc(stage.tip)}</p>` : ''}
        <p>Turns taken · ${stats.ownTurns} · ${stats.spells} spells cast · ${stats.life} life</p>
        <p>${stats.creatures} creatures · ${stats.lands} lands · ${stats.artifacts} artifacts · ${stats.tokens} tokens · ${stats.commander} commanders</p></div>` : ''}
      ${active ? '<button class="sa-primary" data-close>Return to table</button>' : `
        <img class="sa-daily-art" src="${decks.get(daily.deck).art}" alt="">
        <div class="sa-kicker">Daily pod · ${j.day}</div>
        <h3>${esc(daily.deck)}</h3><p>${esc(decks.get(daily.deck).commander)} against three rivals. The same deal for everyone today.</p>
        <button class="sa-primary" data-launch="daily">Play daily pod →</button>
        ${!ui ? '<button class="sa-secondary" data-free>Build a custom pod</button>' : ''}`}
      <p>${j.played} finished · ${j.wins} won · Best streak of ${j.bestStreak} day${j.bestStreak === 1 ? '' : 's'}</p>
    </aside></div>`;
  }

  function collection(items) {
    const art = U.soloRewardProgress();
    return `<div class="sa-collection">
      <header><div><h3>Insignias · ${items.filter(item => item.unlocked).length} / ${items.length}</h3>
        <p>Equip a title and emblem for your seat at the Solo table.</p></div>
        <button data-wardrobe class="sa-secondary">Sleeves, playmats &amp; foil · ${art.unlocked.length} / 3</button></header>
      <div class="sa-grid">${items.map(item => `<div class="sa-item ${!item.unlocked ? 'locked' : item.equipped ? 'equipped' : ''}">
        ${U.soloInsigniaArt(item.id)}
        <b>${esc(item.name)}</b>
        ${item.unlocked ? `<button data-equip="${item.id}" aria-label="${item.equipped ? 'Remove' : 'Equip'} ${esc(item.name)}" aria-pressed="${item.equipped}">${item.equipped ? 'Equipped · Remove' : 'Equip'}</button>`
          : `<small>${lock} ${esc(item.goal)}</small>`}
      </div>`).join('')}</div></div>`;
  }

  let view = null;
  U.soloAdventureView = () => view;
  U.openSoloAdventure = (ui = null, initial = 'campaign', initialPanel = '') => {
    if (view || (ui && (!ui.soloAdventure || ui.accountReplay || ui.diagnosticReplay ||
        ui.liveSession || ui.game.onlinePresentation || globalThis._ui !== ui))) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'solo-adventure';
    dialog.setAttribute('aria-labelledby', 'sa-title');
    dialog.innerHTML = `<header class="sa-head">
        <div class="sa-emblem"></div><h2 id="sa-title">Solo adventure</h2>
        <div class="sa-rank"></div><button type="button" data-close aria-label="Close adventure">×</button>
      </header>
      <nav aria-label="Solo adventure"></nav>
      <div class="sa-content"></div>
      <div class="sa-confirm" hidden></div>
      <footer><span role="status"></span><span>Cosmetics only · No gameplay bonuses</span></footer>`;
    const find = s => dialog.querySelector(s);
    const content = find('.sa-content');
    const confirm = find('.sa-confirm');
    const account = globalThis.MTGAccount;
    const active = !!ui && !ui.game.gameOver;
    const modes = Object.keys(tabs).filter(key => !active || ['quests','collection'].includes(key));
    let tab = modes.includes(initial) ? initial : modes[0];
    const preference = U.readPreference(preferenceKey, null);
    const played = ui?.soloEncounter;
    let book = played?.book || (preference?.book === 'ember' ? 'ember' : 'campaign');
    let level = played?.book ? played.level : Object.hasOwn(levels, preference?.level) ? preference.level : 'classic';
    let panel = initialPanel, endingIndex = -1;
    const choosePanel = stage => stage.choice && !stage.locked && !stage.chosen && !stage.optional ? 'fork' : 'mission';
    const remember = () => U.writePreference(preferenceKey, { book, level });
    const selection = {};
    if (played && (!ui.soloResult?.cleared || initialPanel === 'chronicle')) {
      selection[played.book || 'challenges'] = played.id;
      panel ||= 'mission';
    } else if (played?.choice) {
      const [next] = U.soloEndingTrail(U.soloJourney());
      if (next) selection.ember = next.id;
    }
    let progress, timer, pending = null, busy = false, changed = false;
    const status = message => { find('[role="status"]').textContent = message; };
    const savedGame = () => {
      if (ui) return null;
      const local = account?.getLocalRecovery?.();
      const save = local?.save || account?.save;
      return save ? { save, local, owner: account.user?.id || 'guest' } : null;
    };
    const render = (focus, message) => {
      const scroll = content.scrollTop;
      const stats = ui && (ui.soloResult?.stats || U.soloMatchStats(ui.game, ui.me));
      const preview = active && !ui.soloResult ? { ...stats, encounter: ui.soloEncounter,
        daily: !!U.dailyChallengeDate(U.activeAccountMatch?.setup) } : null;
      progress = U.soloJourney(Date.now(), preview, level);
      const items = U.soloInsignias();
      const next = items.find(item => item.points && !item.unlocked);
      const insignia = items.find(item => item.equipped);
      find('.sa-emblem').innerHTML = U.soloInsigniaArt(insignia?.id || 'wayfinder');
      find('.sa-rank').innerHTML = `<b>${progress.renown} renown</b><span>${progress.streak}-day streak</span>
        ${next ? `<small>Next · ${esc(next.name)} at ${next.points}</small>` : ''}`;
      find('nav').innerHTML = modes.map(key => `<button data-tab="${key}" aria-pressed="${tab === key}">${tabs[key]}</button>`).join('');
      const key = tab === 'campaign' ? book : tab;
      const rows = progress[key];
      const selected = rows?.find(s => s.id === selection[key]) ||
        (rows && (tab === 'campaign' ? U.soloNextMission(rows) : firstOpen(rows)));
      if (selected) selection[key] = selected.id;
      if (tab === 'campaign') panel ||= choosePanel(selected);
      const checkpoint = savedGame();
      const resume = checkpoint && U.soloEncounterFor(checkpoint.save.setup);
      const offer = resume ? `<div class="sa-resume"><span>Saved encounter · ${esc(resume.title)}</span><button data-resume>Continue →</button></div>` : '';
      content.innerHTML = offer + (tab === 'campaign' ? campaignPage(progress, selected, panel, endingIndex)
        : tab === 'challenges' ? challengesPage(rows, selected)
        : tab === 'quests' ? quests(progress, ui, stats) : collection(items));
      content.scrollTop = focus ? scroll : 0;
      const list = find('.sa-step-list');
      if (list && list.scrollWidth > list.clientWidth) {
        const chosen = list.querySelector('[aria-pressed="true"]');
        if (chosen) list.scrollLeft = chosen.offsetLeft - (list.clientWidth - chosen.offsetWidth) / 2;
      }
      confirm.hidden = true;
      pending = null;
      status(message || (progress.saved ? 'Progress on this device' : 'Storage unavailable · Session only'));
      view = {
        mode: 'solo-adventure', tab, renown: progress.renown, streak: progress.streak, day: progress.day,
        ...(tab === 'campaign' && { book, panel, level, emberCleared: count(progress.ember),
          routes: progress.ember.filter(s => s.chosen).map(s => s.choice),
          endings: progress.endings.map(key => U.soloEnding(key).title) }),
        campaignCleared: count(progress.campaign), challengesCleared: count(progress.challenges),
        encounter: selected || null, equipped: insignia?.id || null, daily: progress.daily, weekly: progress.weekly,
      };
      if (focus) find(focus)?.focus({ preventScroll: true });
      clearTimeout(timer);
      // Refresh an open journal at UTC midnight, including after tab suspension.
      timer = setTimeout(() => render(), Math.max(100, Date.parse(progress.day) + 86400000 - Date.now() + 20));
    };

    async function launch(id, approved = false) {
      if (busy || active || (ui && ui !== globalThis._ui)) return;
      if (account?.loading) { status('Checking your save. Try again in a moment.'); return; }
      const checkpoint = savedGame();
      if (id !== 'resume' && checkpoint && (!approved || pending?.owner !== checkpoint.owner ||
          pending.match !== checkpoint.save.matchId || pending.revision !== checkpoint.local?.revision)) {
        pending = { id, owner: checkpoint.owner, match: checkpoint.save.matchId, revision: checkpoint.local?.revision };
        confirm.innerHTML = '<strong>Starting will replace your current Solo save.</strong><button data-cancel>Cancel</button><button data-replace>Replace save &amp; play</button>';
        confirm.hidden = false;
        find('[data-cancel]').focus();
        return;
      }
      busy = true;
      try {
        if (id === 'resume') {
          if (!checkpoint || !U.soloEncounterFor(checkpoint.save.setup)) throw new Error('This checkpoint has changed.');
          const { local, owner, save } = checkpoint;
          if (local) await account.resumeLocalRecovery(owner, { matchId: save.matchId, revision: local.revision });
          else U.resumeAccountSave(save, { expectedOwnerId: owner });
        } else if (id === 'daily') {
          if (progress.day !== U.soloJourney().day) return render(null, 'The daily pod has changed. Review the new lineup.');
          U.startDailyPod(progress.day);
        } else U.startSoloEncounter(id, tab === 'campaign' ? level : 'classic');
        dialog.close();
      } catch (error) {
        status(error.message || 'Could not open the table.');
      } finally { busy = false; }
    }

    dialog.onclick = event => {
      const button = event.target.closest('button');
      if (!button || button.disabled || busy) return;
      const data = button.dataset;
      if ('close' in data) return dialog.close();
      if ('resume' in data) return launch('resume');
      if ('cancel' in data) return render('[data-launch]');
      if ('replace' in data && pending) return launch(pending.id, true);
      if (data.launch) return launch(data.launch);
      if ('free' in data && !ui) { dialog.close(); U.showSetup({mode:'solo'}); return; }
      if ('wardrobe' in data) return U.openSoloRewards(ui);
      if (data.tab) {
        tab = data.tab;
        render();
        find('[aria-pressed="true"][data-tab]').focus({ preventScroll: true });
      } else if (data.book) {
        book = data.book;
        panel = '';
        endingIndex = -1;
        remember();
        render(`[data-book="${book}"]`);
      } else if (data.chapter) {
        const next = U.soloNextMission(progress[book].filter(s => s.chapter === Number(data.chapter)));
        selection[book] = next.id;
        panel = choosePanel(next);
        render(`[data-chapter="${data.chapter}"]`);
      } else if (data.panel || data.route || data.next) {
        if (data.route || data.next) selection[book] = data.route || data.next;
        panel = data.panel || (data.route ? 'mission' : '');
        render();
        find('.sa-stage button:not([disabled])')?.focus({ preventScroll: true });
      } else if (data.step) {
        selection[tab === 'campaign' ? book : tab] = data.step;
        if (tab === 'campaign') panel = 'mission';
        render(`${button.closest('.sa-chart') ? '.sa-chart' : '.sa-step-list'} [data-step="${data.step}"]`);
      } else if (data.equip) {
        const item = U.soloInsignias().find(s => s.id === data.equip && s.unlocked);
        if (!item) return;
        const saved = U.equipSoloInsignia(item.equipped ? null : item.id);
        changed = true;
        render(`[data-equip="${item.id}"]`, item.name + (item.equipped ? ' removed' : ' equipped') +
          (saved ? ' on this device.' : ' for this session only.'));
      }
    };
    dialog.onchange = event => {
      const field = event.target;
      if (field.matches('[data-level]') && Object.hasOwn(levels, field.value)) {
        level = field.value;
        remember();
        const note = level === 'classic' ? 'Original deal and chapter difficulty.' :
          level === 'story' ? 'Story deal · Easy rivals.' : 'Veteran deal · Hard rivals.';
        render('[data-level]', note + ' Progress shared across all three modes.');
      } else if (field.matches('[data-ending]')) {
        endingIndex = Number(field.value);
        render('[data-ending]');
      }
    };
    dialog.onkeydown = event => event.stopPropagation();
    dialog.oncancel = event => {
      if (busy || !confirm.hidden) { event.preventDefault(); if (!busy) render('[data-launch]'); }
      else if (tab === 'campaign' && ['chronicle', 'plan'].includes(panel)) {
        event.preventDefault();
        const focus = panel === 'chronicle' ? '.sa-chronicle-link' : '[data-panel="plan"]';
        panel = 'mission';
        render(focus);
      }
    };
    const unsubscribe = !ui && account?.onChange?.(() => {
      if (dialog.open && !busy && !account.loading) render();
    });
    dialog.onclose = () => {
      if (unsubscribe) unsubscribe();
      clearTimeout(timer);
      dialog.remove();
      view = null;
      if (changed && ui && globalThis._ui === ui) ui.queueRender();
    };
    render();
    document.body.append(dialog);
    dialog.showModal();
    find('[aria-pressed="true"][data-tab]').focus({ preventScroll: true });
  };
})();
