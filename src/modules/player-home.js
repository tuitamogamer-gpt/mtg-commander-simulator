'use strict';
import './player-record.js';
const U = globalThis.MTG || (globalThis.MTG = {});
const buildMode = () => document.querySelector('meta[name="mtg-build"]')?.content;
const offline = () => buildMode() === 'ios-offline';
const popup = (title, kicker) => {
  const dlg = document.createElement('dialog');
  dlg.className = 'pod-panel';
  dlg.setAttribute('aria-labelledby', 'pod-panel-label');
  dlg.innerHTML = '<header><div><small></small><h2 id="pod-panel-label"></h2></div><button type="button" aria-label="Close" class="pp-close">×</button></header>';
  dlg.querySelector('h2').textContent = title;
  dlg.querySelector('small').textContent = kicker;
  dlg.querySelector('.pp-close').onclick = () => dlg.close();
  dlg.onclose = () => dlg.remove();
  document.body.append(dlg);
  return dlg;
};
let checkedAt = 0, pending, status;
async function checkLive(page, retry = false) {
  if (offline()) return 'unknown';
  if (!pending && (retry || !checkedAt || Date.now() - checkedAt > 30000)) {
    const origin = U.liveOrigin?.() || '';
    // Static local previews may only implement the public-table discovery stub.
    const dev = !origin && ['localhost','127.0.0.1'].includes(location.hostname);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), retry ? 8000 : 3500);
    const endpoint = retry && !dev ? '/api/ws' : '/api/ws?availability=1' + (dev ? '&tables=1' : '');
    pending = fetch(origin + endpoint, {
      // Only the separate Local Live launcher needs its admission cookie.
      credentials: buildMode() === 'local-live' ? 'same-origin' : 'omit',
      cache: 'no-store', referrerPolicy: 'no-referrer', signal: controller.signal,
    }).then(async r => {
      if (r.status >= 500) return 'offline';
      if (!r.ok || !r.headers.get('content-type')?.includes('json')) return 'unknown';
      const data = await r.json();
      return data.service !== 'commander-live' ? 'unknown' : data.available === false ? 'offline'
        : data.available || data.ok ? 'ready' : 'unknown';
    }).catch(() => 'unreachable').then(result => {
      status = result;
      checkedAt = Date.now();
      return result;
    }).finally(() => { clearTimeout(timer); pending = null; });
  }
  const result = pending ? await pending : status;
  page.dataset.liveStatus = result;
  const trust = page.querySelector('.mainmenu-livecheck');
  if (trust) {
    const down = result === 'offline' || result === 'unreachable';
    trust.dataset.liveState = result;
    trust.querySelector('b').textContent = down ? 'Solo available' : 'Private rooms · 2–4 players';
    trust.querySelector('small').textContent = down ? 'Live could not connect' :
      buildMode() === 'local-live' ? 'Share the room link and table code' : 'Invite friends with a link';
  }
  const label = page.querySelector('#primary-actions [data-menu-action="live"] b');
  if (label) label.textContent = result === 'offline' ? 'Live unavailable' : result === 'unreachable' ? 'Check Live' : 'Play multiplayer';
  return result;
}
U.offerLive = async (page, launch) => {
  if (page.dataset.checkingLive) return;
  const buttons = [...page.querySelectorAll('[data-menu-action="live"]')];
  page.dataset.checkingLive = '1';
  buttons.forEach(button => button.setAttribute('aria-busy','true'));
  const label = page.querySelector('#primary-actions [data-menu-action="live"] b');
  if (label) label.textContent = 'Checking Live…';
  let result;
  try { result = await checkLive(page); }
  finally {
    buttons.forEach(button => button.removeAttribute('aria-busy'));
    delete page.dataset.checkingLive;
    if (label?.textContent === 'Checking Live…') label.textContent = 'Play multiplayer';
  }
  if (!page.isConnected || page.inert || document.querySelector('dialog[open]')) return;
  if (result === 'ready' || result === 'unknown') return launch();
  if (document.querySelector('.pod-panel[open]')) return;
  U.recordEvent?.('live_unavailable');
  const dlg = popup('Play a Solo game', 'MULTIPLAYER');
  dlg.innerHTML += '<p role="status">Live rooms are temporarily unavailable. Choose a deck and play against up to three AI opponents. You can try Live again here.</p><footer><button class="pp-primary" data-solo>Play solo</button><button data-retry>Retry Live</button><button data-setup>Open setup anyway</button></footer>';
  dlg.querySelector('.pp-close').onclick = () => dlg.close();
  dlg.querySelector('[data-solo]').onclick = () => {
    dlg.close();
    U.recordEvent?.('live_to_solo');
    page.querySelector('#primary-actions [data-menu-action="solo"]').click();
  };
  dlg.querySelector('[data-setup]').onclick = () => { dlg.close(); launch(); };
  const retry = dlg.querySelector('[data-retry]');
  retry.onclick = async () => {
    retry.disabled = true;
    dlg.querySelector('p').textContent = 'Checking the room server…';
    const next = await checkLive(page, true);
    if (!dlg.open) return;
    if (next === 'ready') { dlg.close(); launch(); return; }
    retry.disabled = false;
    dlg.querySelector('p').textContent = 'We could not confirm a connection. Solo play is available.';
  };
  dlg.showModal();
};
U.bindPlayerHome = page => {
  if (buildMode() === 'local-live') {
    const note = page.querySelector('.mainmenu-trust > span');
    if (note) note.textContent = 'Local Live · Guest only';
    const hint = page.querySelector('.mainmenu-livecheck small');
    if (hint) hint.textContent = 'Share the room link and table code';
  }
  const open = page.querySelector('.player-positions');
  if (open) open.onclick = () => U.openPositions();
  // Probe storage only when Live is selected. Opening Solo, a lesson or the
  // main menu must never wake an idle room database.
};
U.addBackupLink = note => {
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'pp-copy-auto';
  save.textContent = 'Copy autosave to a slot';
  save.onclick = () => U.openPositions({copyOnly:true});
  note.append(' ',save);
};
U.prepareSoloReview = section => {
  const account = globalThis.MTGAccount;
  if (!account) return;
  const button = section.querySelector('.reviewstart');
  const note = section.querySelector('.review-backup');
  const read = () => {
    if (!section.contains(button)) return;
    let current;
    try { current = account.getLocalRecovery?.() || account.save; }
    catch {
      button.disabled = true;
      note.textContent = 'This autosave could not be read. Play without saving keeps it untouched.';
      note.hidden = false;
      return;
    }
    button.disabled = !!account.loading;
    button.textContent = current ? 'Replace save & play' : 'Start game';
    note.hidden = !current;
    note.textContent = current ? 'Starting a new saved game replaces your autosave. Play without saving keeps it.' : '';
    if (current) U.addBackupLink(note);
  };
  read();
  if (account.loading) account.whenReady?.().then(read);
};
U.openPositions = async (config = {}) => {
  if (document.querySelector('.pod-panel[open]')) return;
  const account = globalThis.MTGAccount;
  await account?.whenReady?.();
  if (!account || document.querySelector('.pod-panel[open]')) return;
  const module = await import('./positions.js');
  module.openPositions(account, popup, config);
};
U.challengeFriend = async options => {
  const {openShare}=await import('../field/share.js');
  openShare(options);
};
U.resultCard = async (canvas, options) => {
  const {invitation,paintCard}=await import('../field/share.js');
  paintCard(canvas,invitation(options));
};
U.openReplayStudio = async game => {
  const history = U.tableHistory(game);
  const { openReel } = await import('../field/reel.js');
  openReel(history);
};
U.positionDialogState = () => {
  const panel = document.querySelector('.pod-panel[open]');
  if (!panel) return null;
  return { title: panel.querySelector('h2').textContent, slots: panel.querySelectorAll('.pp-saved').length,
    notice: panel.querySelector('[role=status]')?.textContent || '' };
};
