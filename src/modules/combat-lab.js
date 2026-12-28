// Self-contained teaching positions. The outcomes are checked against the
// game in combat-lab.test.mjs. No match, save slot or RNG state is opened.
'use strict';
(() => {
  const U = globalThis.MTG;
  const card = (name, image, stats, ability = '') => ({name, image, stats, ability});
  const titan = card('Sun Titan','sun-titan-8b81939f2e','6/6','Vigilance');
  const hart = card('Burnished Hart','burnished-hart-287656691e','2/2');
  const elves = card('Wood Elves','wood-elves-ce27653710','1/1');
  const beasts = card('Rampaging Baloths','rampaging-baloths-0d9c511a7a','6/6','Trample');
  const angel = card('Gisela, the Broken Blade','gisela-the-broken-blade-52da7502b2','4/3','Flying · First strike · Lifelink');
  // Results are indexed by the blocked attacker. Damage is simultaneous
  // except for first strike. A loss can happen before regular damage.
  const lessons = U.combatLessons = [
    {title:'Hold the line', life:4, attackers:[titan,hart],
      blocker:card('Wall of Omens','wall-of-omens-fb897e79e9','0/4','Defender'), after:[2,-2],
      explain:'Sun Titan has no trample. Your wall can stop all six damage, even though the wall dies. Only two damage gets through.'},
    {title:'The bigger threat', life:7, attackers:[beasts,card('Thragtusk','thragtusk-ce4d08e45d','5/3')], blocker:elves, after:[-3,1],
      explain:'The Baloths can trample over a 1/1 for five. Blocking Thragtusk instead stops its entire hit and leaves you at one life.'},
    {title:'Count both hits', life:4, attackers:[card('Meteor Golem','meteor-golem-0f7f146155','3/3'),card('Solemn Recruit','solemn-recruit-9114a96e23','2/2','Double strike')],
      blocker:card('Wall of Roots','wall-of-roots-cc20841142','0/5','Defender'), after:[0,1],
      explain:'Solemn Recruit hits twice for a total of four. The wall can absorb both hits. Meteor Golem only deals three.'},
    {title:'A race for life', life:2, attackers:[card('Knight of the White Orchid','knight-of-the-white-orchid-b9093061f6','2/2','First strike'),card('Avenger of Zendikar','avenger-of-zendikar-a77a765262','5/5')],
      blocker:card('Wurmcoil Engine','wurmcoil-engine-a0da7f4888','6/6','Deathtouch · Lifelink'), after:[3,0],
      explain:'The Knight has first strike. Block it or you lose before lifelink can help. Wurmcoil survives the hit and gains you six life as you take five.'},
    {title:'The last two points', life:9, commander:17, attackers:[elves,angel,beasts],
      blocker:card('Serra Angel','serra-angel-f6ffcddff7','4/4','Flying · Vigilance'), after:[5,2,5], commanderIndex:1,
      explain:'Gisela is the opposing commander. Her four damage would bring you to 21 commander damage, even with life to spare. Block her and take the other seven.'},
  ];
  const bestKey = 'mtgCombatLabBest.v1';
  let activeTraining;
  U.combatTrainingState = () => activeTraining?.() || null;
  function run(start) {
    if (document.querySelector('dialog[open]')) return;
    const lab = document.createElement('dialog');
    lab.className = 'combat-lab';
    lab.setAttribute('aria-labelledby','lab-title');
    document.body.append(lab);
    let current = 0, score = 0, missed = false;
    let formations, stage = start ?? 0;
    activeTraining = () => lab.classList.contains('formation-mode')
      ? formations?.state() || {mode:'loading'}
      : {mode:'lessons',position:current+1,score};
    // Practice is available before the game mixer or a match exists. Reuse
    // its local clips and levels, keeping lab mute independent of the match.
    const soundPrefs = U.readPreference('mtgAudioPreferences', {});
    const volume = soundPrefs.muted === true ? 0 : Number.isFinite(soundPrefs.effects)
      ? Math.min(100, Math.max(0, soundPrefs.effects)) / 100 : .38;
    let sound = volume > 0 && U.readPreference('mtgCombatLabAudio', true) !== false;
    let clip;
    function impact(won) {
      clip?.pause();
      if (!sound || document.hidden || typeof Audio === 'undefined') return;
      clip = new Audio('./assets/audio/sfx/' + (won ? 'guard' : 'strike') + '-v1.mp3');
      clip.volume = volume * .75;
      void clip.play().catch(() => {});
    }
    const get = selector => lab.querySelector(selector);
    const stars = () => Math.max(0,Math.min(lessons.length,Number(U.readPreference(bestKey,0)) || 0));
    const photo = c => `<img src="./assets/cards/${c.image}.webp" alt="" draggable="false">`;
    async function showFormations(on) {
      lab.classList.toggle('formation-mode',on);
      get('.lab-basic').setAttribute('aria-pressed',String(!on));
      get('.lab-advanced').setAttribute('aria-pressed',String(on));
      lab.scrollTop=0;
      lab.setAttribute('aria-labelledby',on?'formation-title':'lab-title');
      if (!on) {
        get('#lab-title').focus({preventScroll:true});
        return;
      }
      if (formations) {
        get('#formation-title').focus({preventScroll:true});
        return;
      }
      const host=get('.formation-host');
      const loading = document.createElement('p');
      loading.id='formation-title'; loading.role='status';
      loading.textContent='Preparing the battlefield…';
      host.replaceChildren(loading);
      try {
        await U.loadFormationLab?.();
        const puzzles = await U.loadFormationPuzzles();
        if (!loading.isConnected || !lab.open) return;
        formations = U.mountFormations(host,puzzles,stage,impact,n=>stage=n);
      } catch {
        if (!loading.isConnected) return;
        loading.textContent='Could not load these positions.';
        const retry=document.createElement('button');
        retry.type='button'; retry.textContent='Try again';
        retry.onclick=()=>showFormations(true);
        host.append(retry);
      }
    }
    function panel(body) {
      formations?.dispose();
      formations=null;
      lab.innerHTML = `<header><div><span>MTG Pod</span><b>Combat Lab</b></div>
        <small>Best ${Math.max(score,stars())}/${lessons.length}</small>
        ${volume ? `<button class="lab-sound" type="button" aria-label="Practice sounds" aria-pressed="${sound}">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
            <path d="M3 9h4l5-4v14l-5-4H3z"/><path class="sound-waves" d="M16 9q3 3 0 6m3-9q6 6 0 12"/><path class="sound-off" d="m16 10 5 5m0-5-5 5"/>
          </svg></button>` : ''}
        <button type="button" class="lab-close" aria-label="Close Combat Lab">×</button></header>
        <div class="lab-modes" role="group" aria-label="Combat practice mode">
          <button type="button" class="lab-basic" aria-pressed="true">Quick lessons</button>
          <button type="button" class="lab-advanced" aria-pressed="false">Formations <span>8</span></button>
        </div>
        <div class="lab-progress" aria-hidden="true">${lessons.map((_,i)=>`<i class="${i<current?'done':i===current?'active':''}"></i>`).join('')}</div>
        ${body}<div class="formation-host"></div>`;
      get('.lab-basic').onclick = () => showFormations(false);
      get('.lab-advanced').onclick = () => showFormations(true);
      get('.lab-close').onclick = () => lab.close();
      const toggle = get('.lab-sound');
      if (toggle) toggle.onclick = () => {
        sound = !sound;
        toggle.setAttribute('aria-pressed', String(sound));
        if (!sound) clip?.pause();
        U.writePreference('mtgCombatLabAudio', sound);
      };
      lab.scrollTop = 0;
    }
    function finish() {
      U.writePreference(bestKey, Math.max(score, stars()));
      panel(`<div class="lab-end"><small>ALL FIVE POSITIONS SOLVED</small>
        <h2 id="lab-title">${score} / ${lessons.length} on the first try</h2>
        <p>${score === lessons.length ? 'Perfect defense. You survived every attack.' : 'Try again to beat your score.'} Your best score stays on this device.</p>
        <div><button type="button" class="lab-restart">Practice again</button><button type="button" class="lab-next">Back to menu</button></div></div>`);
      get('.lab-restart').onclick = () => { current = score = 0; missed = false; present(); };
      get('.lab-next').onclick = () => lab.close();
      get('.lab-next').focus({preventScroll:true});
    }
    function present() {
      const s = lessons[current];
      const choices = s.attackers.map((a, i)=>`<button class="lab-target" type="button" data-index="${i}">
        <span class="lab-art">${photo(a)}<strong>${a.stats}</strong></span>
        <b>${a.name}</b><small>${a.ability || 'Regular damage'}</small><span class="lab-select">Block</span></button>`).join('');
      panel(`<section aria-label="Combat puzzle">
        <div class="lab-intro"><div><small>POSITION ${current+1} OF ${lessons.length}</small>
          <h2 id="lab-title" tabindex="-1">${s.title}</h2></div><div class="lab-life"><span>Your life</span><b>${s.life}</b></div></div>
        <p class="lab-task">Block one attacker to survive.${s.commander ? ' You have already taken 17 commander damage from Gisela.' : ''}</p>
        <div class="lab-attackers" data-count="${s.attackers.length}">${choices}</div>
        <div class="lab-guard">${photo(s.blocker)}<div><small>YOUR BLOCKER</small>
          <b>${s.blocker.name}</b><span>${s.blocker.ability || 'No combat abilities'}</span></div><strong>${s.blocker.stats}</strong></div>
        <div class="lab-result" aria-live="polite" aria-atomic="true"></div>
        </section>`);
      get('#lab-title').focus({preventScroll:true});
      for (const button of lab.querySelectorAll('.lab-target')) button.onclick = () => {
        const picked = Number(button.dataset.index);
        const hp = s.after[picked];
        const lethalCommander = s.commander && picked !== s.commanderIndex;
        const won = hp > 0 && !lethalCommander;
        impact(won);
        if (!won) missed = true;
        else if (!missed) score++;
        const feedback = get('.lab-result');
        const guard = get('.lab-guard');
        const art = button.querySelector('.lab-art');
        const move = !document.body.classList.contains('reduced-motion') && !window.matchMedia('(prefers-reduced-motion:reduce)').matches
          && U.playerPreferences().combatAnimationEnabled;
        for (const item of lab.querySelectorAll('.lab-target')) {
          item.disabled = true;
          item.querySelector('.lab-select').textContent = item === button ? 'Blocked' : 'Unblocked';
        }
        button.classList.add('lab-chosen');
        const result = lethalCommander ? '21 commander damage' : won ? 'You survived' : 'Out of life';
        feedback.className = 'lab-result ' + (won ? 'win' : 'loss');
        feedback.innerHTML = `<div><b>${result} · ${s.life} → ${hp} life</b><p>${s.explain}</p></div>
          <button type="button" class="lab-next">${won ? current+1===lessons.length ? 'See score' : 'Next' : 'Try again'}</button>`;
        get('.lab-life b').textContent = hp;
        const next = get('.lab-next');
        next.onclick = () => {
          if (won) { current++; missed = false; }
          if (current === lessons.length) finish(); else present();
        };
        next.focus({preventScroll:true});
        if (next.getBoundingClientRect().bottom > lab.getBoundingClientRect().bottom - 8)
          lab.scrollTop = lab.scrollHeight;
        if (!move) return;
        const from = guard.querySelector('img').getBoundingClientRect(), to = art.getBoundingClientRect();
        const dx = (to.left + to.right - from.left - from.right)/2;
        const dy = to.bottom - from.top - from.height * .4;
        const copy = guard.querySelector('img').cloneNode();
        copy.className = 'lab-flight';
        guard.append(copy);
        copy.animate([{transform:'none'},{transform:`translate(${dx}px,${dy}px) rotate(-8deg) scale(1.2)`,offset:.46},
          {transform:`translate(${dx}px,${dy+6}px) rotate(2deg)`,offset:.61},{transform:'none'}],
          {duration:930,easing:'ease-in-out'}).onfinish = () => copy.remove();
        const spark = document.createElement('span'); spark.className = 'duel-muse'; art.append(spark);
      };
    }
    lab.addEventListener('close', () => { activeTraining=null; formations?.dispose(); clip?.pause(); lab.remove(); });
    lab.addEventListener('click', e => {
      const r = lab.getBoundingClientRect();
      if (e.target === lab && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) lab.close();
    });
    present();
    lab.showModal();
    if (start!=null) showFormations(true);
    else get('#lab-title').focus({preventScroll:true});
  }
  U.bindCombatLab = page => {
    const link = page.querySelector('[data-combat-lab]');
    if (!link) return;
    link.onclick = e => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      e.preventDefault(); run();
    };
    const url = new URL(location.href);
    const mode = url.searchParams.get('practice');
    if (!['combat','formations'].includes(mode) || ['room','daily','smokeDeck','view','onlineSmoke'].some(k=>url.searchParams.has(k))) return;
    const index = Number(url.searchParams.get('puzzle')) - 1;
    url.searchParams.delete('practice');
    if (mode==='formations') url.searchParams.delete('puzzle');
    history.replaceState(null,'',url);
    run(mode==='formations' ? (Number.isInteger(index) && index>=0 && index<8 ? index : 0) : null);
  };
})();
