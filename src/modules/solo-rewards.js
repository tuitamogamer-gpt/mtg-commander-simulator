// Cosmetics live on this device. A receipt contains only a match ID and two
// result flags. Resuming or finishing the same table twice earns nothing extra.
'use strict';
(() => {
  const U = globalThis.MTG || (globalThis.MTG = {});
  const key = 'mtgSoloRewards.v1';
  const previousKey = 'mtgSoloRewards.previous.v1';
  const rewards = [
    { id: 'sunwheel', name: 'Sunwheel', kind: 'Sleeve', goal: 'Win a Solo match', metric: 'wins', need: 1 },
    { id: 'aurora', name: 'Aurora', kind: 'Playmat', goal: 'Finish a Daily pod, win or lose', metric: 'daily', need: 1 },
    { id: 'prism', name: 'Prism', kind: 'Hand foil', goal: 'Win three Solo matches', metric: 'wins', need: 3 },
  ];
  const validId = id => typeof id === 'string' && /^[\w.-]{1,128}$/.test(id);
  const receipts = new Map();
  let wins = 0, daily = 0, saved = true;
  function add(id, flags) {
    if (receipts.has(id) || !validId(id) || !Number.isInteger(flags) || flags < 0 || flags > 3) return;
    receipts.set(id, flags);
    if (flags & 1) wins++;
    if (flags & 2) daily++;
  }
  function load() {
    const rows = U.readPreference(key, []);
    if (Array.isArray(rows)) for (const row of rows) if (Array.isArray(row)) add(row[0], row[1]);
  }
  load();
  const count = reward => reward.metric === 'wins' ? wins : daily;
  U.soloRewardUnlocked = id => rewards.some(item => item.id === id && count(item) >= item.need);
  U.soloRewardProgress = () => ({
    wins, daily, saved, unlocked: rewards.filter(item => count(item) >= item.need).map(item => item.id),
  });
  U.recordSoloRewards = (setup, won, id) => {
    if (!setup?.deck || setup.diagnosticReplay || setup.onlineBridge || setup.liveSession ||
        setup.mode && setup.mode !== 'solo' || !validId(id) || typeof won !== 'boolean') return null;
    load();
    const before = U.soloRewardProgress();
    if (receipts.has(id)) return { ...before, earned: [], duplicate: true };
    const challenge = !!U.dailyChallengeDate?.(setup);
    add(id, Number(won) + (challenge ? 2 : 0));
    saved = U.writePreference(key, [...receipts]);
    const after = U.soloRewardProgress();
    return { ...after, earned: after.unlocked.filter(item => !before.unlocked.includes(item)), duplicate: false };
  };
  // player-tools also runs on the lightweight start page, before this module.
  U.applyCardBack?.();

  const equipped = (id, ui) => {
    if (id === 'sunwheel') return U.selectedCardBack().id === id;
    if (id === 'aurora') return (ui?.playmat || U.playerPreferences().playmat) === id;
    return (ui?.foil || U.playerPreferences().foil) === id;
  };
  // Remember each slot separately. A stored value can select only a built-in
  // design. No URL or CSS from device storage enters the preview.
  let sessionPrevious;
  function previousArt() {
    const raw = sessionPrevious || U.readPreference(previousKey, {}) || {};
    const sleeve = U.CARD_BACKS.find(item => !item.reward && item.id === raw.sleeve)?.id || 'briar';
    const mat = U.PLAYMATS.find(item => !item.reward && item.id === raw.mat)?.id || 'briar';
    return { sleeve, mat, strength: U.normalizePlaymatStrength(raw.strength, mat) };
  }
  function rememberArt(id, ui) {
    const current = U.playerPreferences();
    const previous = previousArt();
    if (id === 'sunwheel') previous.sleeve = U.selectedCardBack().id;
    if (id === 'aurora') {
      previous.mat = ui?.playmat || current.playmat;
      previous.strength = ui?.playmatStrength ?? current.playmatStrength;
    }
    const written = U.writePreference(previousKey, previous);
    sessionPrevious = written ? null : previous;
    return written;
  }
  function restoreLabel(id) {
    const { sleeve, mat } = previousArt();
    return id === 'sunwheel' ? U.CARD_BACKS.find(item => item.id === sleeve).label : U.playmatPreset(mat).label;
  }
  U.equipSoloReward = (id, enabled, ui) => {
    if (!U.soloRewardUnlocked(id) || typeof enabled !== 'boolean' || ui?.liveSession ||
        ui?.diagnosticReplay || ui?.accountReplay || ui?.game?.onlinePresentation) return false;
    if (equipped(id, ui) === enabled) return saved && !sessionPrevious;
    const remembered = !enabled || id === 'prism' || rememberArt(id, ui);
    if (id === 'sunwheel') {
      const result = U.selectCardBack(enabled ? id : previousArt().sleeve);
      U.refreshDeckSleeves?.();
      return result && remembered;
    }
    if (id === 'aurora') {
      const previous = previousArt();
      const playmat = enabled ? id : previous.mat;
      const playmatStrength = enabled ? 90 : previous.strength;
      if (ui?.selectPlaymat) return ui.selectPlaymat(playmat, playmatStrength) && remembered;
      return U.savePlayerPreferences({ playmat, playmatStrength }) && remembered;
    }
    const foil = enabled ? id : 'none';
    if (ui) ui.foil = foil;
    return U.savePlayerPreferences({ foil });
  };

  const node = (tag, cls, text) => {
    const item = document.createElement(tag);
    item.className = cls;
    if (text !== undefined) item.textContent = text;
    return item;
  };
  const button = (label, action) => {
    const item = node('button', 'sr-button', label);
    item.type = 'button';
    item.onclick = action;
    return item;
  };
  function goalText(item) {
    const left = Math.max(0, item.need - count(item));
    if (!left) return item.goal;
    if (item.metric === 'daily') return 'Finish one Daily pod, win or lose.';
    if (item.need === 1) return 'Win your first Solo match.';
    return `Win ${left} more Solo match${left === 1 ? '' : 'es'}.`;
  }
  // A sample table uses local designs only, never the cards of a live match.
  // Comparing finishes is read-only, including previews of locked rewards.
  function drawPreview(stage, item, ui, showReward) {
    const previous = previousArt(), prefs = U.playerPreferences();
    let sleeve = U.selectedCardBack().id, mat = ui?.playmat || prefs.playmat;
    if (item.id === 'sunwheel') sleeve = showReward ? item.id : sleeve === item.id ? previous.sleeve : sleeve;
    if (item.id === 'aurora') mat = showReward ? item.id : mat === item.id ? previous.mat : mat;
    const back = U.CARD_BACKS.find(entry => entry.id === sleeve);
    const landscape = U.PLAYMATS.find(entry => entry.id === mat);
    stage.dataset.playmat = landscape.id;
    stage.dataset.previewing = showReward ? 'reward' : 'comparison';
    stage.replaceChildren();
    if (item.id === 'prism') {
      const sample = node('div', 'sr-sample-card');
      sample.append(node('div', 'sr-sample-scene'), node('span', '', 'Northern lights'));
      if (showReward) sample.append(node('span', 'solo-prism'));
      stage.append(sample);
      return showReward ? 'Prism foil' : 'Plain finish';
    }
    const image = node('img', 'sr-sample-back');
    image.alt = '';
    image.src = back.url;
    stage.append(image);
    return item.id === 'aurora' ? landscape.label : back.label;
  }

  U.openSoloRewards = (ui = null) => {
    if (ui?.liveSession || ui?.game?.onlinePresentation || ui?.diagnosticReplay || ui?.accountReplay ||
        document.querySelector('.solo-rewards[open]')) return;
    load();
    const progress = U.soloRewardProgress();
    const dialog = node('dialog', 'solo-rewards');
    dialog.setAttribute('aria-labelledby', 'sr-title');
    const head = node('header', 'sr-heading');
    const title = node('h2', '', 'Solo rewards');
    title.id = 'sr-title';
    head.append(title, button('Done', () => dialog.close()));
    const summary = node('p', 'sr-summary', `${progress.unlocked.length} of ${rewards.length} unlocked · ${wins} Solo win${wins === 1 ? '' : 's'} · ${daily} Daily pod${daily === 1 ? '' : 's'} finished`);
    const list = node('section', 'sr-list');
    const showcase = node('section', 'sr-showcase');
    showcase.hidden = true;
    const storageNote = saved ? 'Progress and designs stay on this device.' : 'Storage unavailable. Progress lasts for this session.';
    const status = node('p', 'sr-status', storageNote);
    status.setAttribute('role', 'status');
    let changed = false;
    let returnToList;
    function preview(item, trigger, toggle) {
      if (!dialog.open) return;
      status.textContent = storageNote;
      const oldScroll = dialog.scrollTop;
      returnToList = () => {
        showcase.hidden = true;
        showcase.replaceChildren();
        list.hidden = false;
        summary.hidden = false;
        dialog.scrollTop = oldScroll;
        trigger.focus({ preventScroll: true });
        returnToList = null;
      };
      list.hidden = true;
      summary.hidden = true;
      showcase.hidden = false;
      showcase.dataset.design = item.id;
      const back = button('All rewards', returnToList);
      back.classList.add('sr-back');
      const heading = node('div', 'sr-preview-heading');
      const name = node('h3', '', `${item.name} · ${item.kind}`);
      heading.append(name, back);
      const stage = node('div', 'sr-stage');
      stage.setAttribute('aria-hidden', 'true');
      const caption = node('p', 'sr-caption');
      caption.setAttribute('role', 'status');
      const controls = node('div', 'sr-preview-controls');
      let showingReward = true;
      const compare = button('', () => { showingReward = !showingReward; updatePreview(); });
      compare.classList.add('sr-compare');
      controls.append(compare);
      const apply = button('', () => {
        toggle.click();
        showingReward = true;
        updatePreview();
      });
      apply.classList.add('sr-apply');
      if (toggle) controls.append(apply);
      function updatePreview() {
        const active = equipped(item.id, ui);
        const label = drawPreview(stage, item, ui, showingReward);
        compare.textContent = !showingReward ? 'Show ' + item.name : item.id === 'prism' ? 'Show plain card'
          : active ? 'Show previous' : 'Show current';
        if (toggle) apply.textContent = toggle.textContent;
        const note = !toggle ? 'Locked · ' + goalText(item) : active ? 'Equipped' : 'Ready to equip';
        caption.textContent = `${label} · ${showingReward ? note : 'Comparison only'}`;
      }
      updatePreview();
      showcase.append(heading, stage, caption, controls);
      dialog.scrollTop = 0;
      back.focus({ preventScroll: true });
    }
    for (const item of rewards) {
      const row = node('article', 'sr-row');
      row.dataset.reward = item.id;
      const available = progress.unlocked.includes(item.id);
      const copy = node('div', 'sr-copy');
      const kind = node('small', '', item.kind);
      copy.append(kind, node('h3', '', item.name), node('p', '', goalText(item)));
      row.append(copy);
      let toggle;
      if (available) {
        toggle = button('', () => {
          if (!dialog.open) return;
          const enable = !equipped(item.id, ui);
          const persisted = U.equipSoloReward(item.id, enable, ui);
          changed = true;
          update();
          const message = enable ? item.name + ' equipped' : item.id === 'prism' ? 'Foil off' : restoreLabel(item.id) + ' restored';
          status.textContent = message + (persisted && saved ? ' on this device.' : ' for this session. Storage unavailable.');
        });
        toggle.classList.add('sr-equip');
        function update() {
          const active = equipped(item.id, ui);
          toggle.setAttribute('aria-pressed', String(active));
          toggle.textContent = !active ? 'Equip' : item.id === 'prism' ? 'Turn off' : 'Restore ' + restoreLabel(item.id);
          toggle.setAttribute('aria-label', toggle.textContent + ' · ' + item.name + ' ' + item.kind);
          kind.textContent = item.kind + (active ? ' · Equipped' : '');
          row.dataset.equipped = String(active);
        }
        update();
        row.append(toggle);
      } else {
        kind.textContent = item.kind + ' · Locked';
        const meter = node('div', 'sr-progress', `${count(item)} / ${item.need}`);
        const bar = node('progress', '');
        bar.max = item.need;
        bar.value = count(item);
        bar.setAttribute('aria-label', item.goal);
        meter.append(bar);
        row.append(meter);
      }
      const art = button('', () => preview(item, art, toggle));
      art.className = 'sr-art sr-preview';
      art.setAttribute('aria-label', `Preview ${item.name} ${item.kind}`);
      if (item.id === 'prism') art.append(node('span', 'solo-prism'));
      art.append(node('span', 'sr-enlarge', 'Preview'));
      row.append(art);
      list.append(row);
    }
    dialog.append(head, summary, list, showcase);
    if (document.body.classList.contains('high-contrast') || U.playerPreferences().contrast)
      dialog.append(node('p', 'sr-note', 'High contrast hides table art and foil. Your selections are kept.'));
    dialog.append(status);
    dialog.addEventListener('keydown', e => e.stopPropagation());
    dialog.addEventListener('cancel', e => {
      if (returnToList) { e.preventDefault(); returnToList(); }
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (changed && ui && globalThis._ui === ui) {
        ui.render();
        document.querySelector('[data-testid="solo-rewards"]')?.focus({ preventScroll: true });
      }
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  };

  U.renderSoloRewardSummary = ui => {
    const { earned, unlocked, saved } = ui.soloRewards;
    const names = rewards.filter(r => earned.includes(r.id)).map(r => r.name + ' ' + r.kind.toLowerCase());
    const row = node('section', 'sr-unlock');
    const copy = node('div', '');
    copy.append(node('strong', '', names.length ? 'Unlocked · ' + names.join(', ') : 'Solo rewards'));
    copy.append(node('small', '', `${unlocked.length} of ${rewards.length} unlocked${saved ? ' on this device' : ' for this session'}`));
    const open = button(names.length ? 'View & equip' : 'View rewards', () => U.openSoloRewards(ui));
    open.dataset.testid = 'solo-rewards';
    row.append(copy, open);
    return row;
  };
})();
