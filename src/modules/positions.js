'use strict';
const U = globalThis.MTG;
const E = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = String(text);
  if (cls) node.className = cls;
  return node;
};
const button = (label, click, cls) => {
  const b = E('button', label, cls);
  b.type = 'button';
  b.onclick = click;
  return b;
};
const round = n => Math.round(100 * n) + '%';
function showStats(main, owner) {
  const s = U.localMatchSummary();
  main.append(E('p', 'Completed Solo games on this browser, up to the latest 200. Playtests and practice boards are excluded. Time counts while the game tab is visible.'));
  if (!s.count) {
    main.append(E('h3', 'No finished games yet'), E('p', 'Finish a Solo game to see wins, average duration and your most successful decks.'));
    return;
  }
  const metrics = E('div', null, 'pp-metrics');
  for (const [key, value] of [['Games', s.count], ['Win rate', round(s.winRate)], ['Avg. time', Math.round(s.avgSeconds / 60) + ' min'], ['Avg. turns', s.avgTurns.toFixed(1)]]) {
    const item = E('div');
    item.append(E('small', key), E('b', value));
    metrics.append(item);
  }
  main.append(metrics, E('h3', 'Decks by wins'));
  const list = E('ol', null, 'pp-records');
  for (const deck of s.decks) {
    const row = E('li');
    row.append(E('span', deck.name), E('b', deck.wins + ' / ' + deck.count + ' · ' + round(deck.wins / deck.count)));
    list.append(row);
  }
  main.append(list, E('h3', 'Recent games'));
  const recent = E('ul', null, 'pp-records');
  for (const game of s.recent) {
    const row = E('li');
    row.append(E('span', game.deck + ' · ' + new Date(game.time).toLocaleDateString()), E('b', (game.won ? 'Win' : 'Loss') + ' · T' + game.turns));
    recent.append(row);
  }
  const download = button('Download results (CSV)', () => {
    if (!owner()) return;
    const file = E('a');
    const url = URL.createObjectURL(new Blob(['\uFEFF', U.localMatchCSV()], { type:'text/csv;charset=utf-8' }));
    file.href = url;
    file.download = 'mtg-pod-solo-results.csv';
    document.body.append(file);
    file.click();
    file.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
  main.append(recent, E('p','The file includes your deck names, difficulty, finish times in UTC, results, turn counts and visible seconds. Keep it private if a deck name identifies you.'), download, button('Clear local statistics', () => {
    if (owner() && confirm('Clear local Solo results? This does not remove saved games or cloud statistics.')) {
      U.clearLocalMatchHistory();
      main.replaceChildren();
      showStats(main, owner);
    }
  }));
}
export function openPositions(account, popup, { game, ui, copyOnly = false }) {
  if (game && (window._game !== game || game.gameOver || ui?.temporary || ui?.diagnosticReplay)) return;
  const id = account.user?.id || 'guest';
  const owner = () => !account.loading && (account.user?.id || 'guest') === id;
  const panel = popup(copyOnly ? 'Copy autosave' : game ? 'Save position' : 'My games', 'ON THIS DEVICE');
  const tabs = E('nav');
  const notice = E('p', '', 'pp-notice');
  notice.setAttribute('role', 'status');
  const main = E('div', null, 'pp-content');
  panel.append(tabs, notice, main);
  const unsubscribe = account.onChange(() => { if (!owner()) panel.close(); });
  panel.addEventListener('close', unsubscribe, { once: true });
  const error = e => { notice.textContent = e.message || 'Could not open this position.'; };
  function games(message = '') {
    tabs.firstChild?.setAttribute('aria-pressed', 'true');
    tabs.lastChild?.setAttribute('aria-pressed', 'false');
    notice.textContent = message;
    main.replaceChildren(E('p', 'Each position saves separately in this browser. Resume one to update just that slot. Clearing site data removes these copies.'));
    const sources = [];
    if (game) {
      sources.push(['Current table', () => {
        if (window._game !== game || game.gameOver || window._ui !== ui) throw new Error('This table has changed.');
        return U.captureActiveSoloSave?.(game);
      }]);
    } else {
      try {
        const local = account.getLocalRecovery();
        if (local) sources.push(['Device autosave · ' + local.save.setup.deck, () => {
          if (account.getLocalRecovery()?.revision !== local.revision) throw new Error('Autosave changed. Reopen Saved games.');
          return local.save;
        }]);
      } catch (e) { error(e); }
      const cloud = account.save;
      if (cloud) sources.push(['Cloud autosave · ' + cloud.setup.deck, () => {
        if (account.save !== cloud) throw new Error('Cloud save changed. Reopen Saved games.');
        return cloud;
      }]);
    }
    const select = E('select');
    if (sources.length) {
      const label = E('label', 'Copy from');
      for (const [label] of sources) select.append(E('option', label));
      label.append(select);
      main.append(label);
    } else main.append(E('p', 'Choose Save position from the in-game menu, or return here with an autosave to copy it.'));
    for (const ref of account.devicePositions()) {
      const slot = E('section', null, ref.save ? 'pp-slot pp-saved' : 'pp-slot');
      const info = E('div');
      info.append(E('small', 'POSITION ' + (ref.index + 1)), E('b', ref.error ? 'Unavailable' : ref.name || 'Open slot'));
      if (ref.error) info.append(E('span', ref.error));
      if (ref.save) info.append(E('span', ref.save.setup.deck + ' · Turn ' + (ref.save.summary?.turn || 1) + ' · ' + new Date(ref.updatedAt).toLocaleDateString()));
      slot.append(info);
      main.append(slot);
      if (ref.error) continue;
      const actions = E('div', null, 'pp-actions');
      slot.append(actions);
      if (ref.save && !game && !copyOnly) {
        const resume = button('Resume', async () => {
          main.inert = true;
          tabs.inert = true;
          panel.querySelector('.pp-close').disabled = true;
          panel.oncancel = e => e.preventDefault();
          notice.textContent = 'Restoring this position…';
          try { await account.resumePosition(ref); panel.close(); }
          catch (e) { error(e); }
          finally {
            main.inert = tabs.inert = false;
            panel.querySelector('.pp-close').disabled = false;
            panel.oncancel = null;
          }
        }, 'pp-primary');
        actions.append(resume);
      }
      if (game && ui.deviceSlot?.index === ref.index) {
        actions.append(E('span', 'Auto-updating'));
        continue;
      }
      if (sources.length) actions.append(button(ref.save ? 'Replace' : 'Save here', () => {
        panel.querySelector('.pp-edit')?.remove();
        const form = E('form', null, 'pp-edit');
        const name = E('input');
        name.maxLength = 48;
        name.value = ref.name || '';
        name.placeholder = 'Position name';
        name.setAttribute('aria-label', 'Position name');
        const submit = E('button', ref.save ? 'Confirm replace' : 'Save', 'pp-primary');
        form.append(name, submit, button('Cancel', () => form.remove()));
        form.onsubmit = event => {
          event.preventDefault();
          try {
            const save = sources[select.selectedIndex][1]();
            account.storePosition(ref, save, name.value.trim() || save.setup.deck);
            globalThis.MTG?.recordEvent?.('slot_saved');
            games('Position ' + (ref.index + 1) + ' saved on this device.');
          } catch (e) { error(e); }
        };
        slot.append(form);
        name.focus();
      }));
      if (ref.save && !game && !copyOnly) actions.append(button('Delete', () => {
        if (!confirm('Remove this position from this device? This cannot be undone.')) return;
        try { account.removePosition(ref); games('Position removed.'); }
        catch (e) { error(e); }
      }));
    }
  }
  if (!game && !copyOnly) {
    const saves = button('Saved games', () => games());
    const stats = button('Personal stats', () => {
      saves.setAttribute('aria-pressed', 'false');
      stats.setAttribute('aria-pressed', 'true');
      notice.textContent = '';
      main.replaceChildren();
      showStats(main, owner);
    });
    tabs.append(saves, stats);
  }
  games();
  panel.showModal();
}
