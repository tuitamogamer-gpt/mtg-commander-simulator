import { events, period, communityPaused } from './community-model.js';

// This module also runs on static guides. No game code, user ID, cookies,
// page paths, referrers, search strings or arbitrary labels are sent.
const U=globalThis.MTG ||= {};
const choice='mtgPod.counts.v1';
const locked=()=>communityPaused() || navigator.globalPrivacyControl===true || navigator.doNotTrack==='1' ||
  globalThis.doNotTrack==='1' || !/^https?:$/.test(location.protocol);
const params = new URLSearchParams(location.search);
const privatePage=['room','view','onlineSmoke','smokeDeck','report','replay'].some(key=>params.has(key)) || params.get('open')==='live';
const optedIn=()=>{try{return !locked() && localStorage.getItem(choice)==='yes';}catch{return false;}};
const pending=new Set();
function send(event) {
  if(privatePage || !events.includes(event) || !optedIn() || globalThis._ui?.temporary || globalThis._ui?.onlineBridge)return;
  const marker=event.endsWith('_day')?choice+'.'+event:null;
  const day=period().today;
  try {
    if(marker && (localStorage.getItem(marker)===day || pending.has(marker)))return;
    if(marker)pending.add(marker);
    // A no-referrer POST with mode 'same-origin' can send Origin: null in
    // Firefox and WebKit. Pin the destination, preserve Origin and refuse redirects.
    fetch(new URL('/api/community',location.origin),{method:'POST',credentials:'omit',redirect:'error',keepalive:true,
      headers:{'Content-Type':'application/json'},referrerPolicy:'no-referrer',
      body:JSON.stringify({action:'count',consent:true,event})})
      .then(r=>{if(r.ok && marker && optedIn())localStorage.setItem(marker,day);})
      .catch(()=>{}).finally(()=>{if(marker)pending.delete(marker);});
  } catch {if(marker)pending.delete(marker);}
}
U.recordEvent=event=>{
  if(!events.includes(event))return;
  send(event);
  if(['solo_start','solo_resume','trial_start'].includes(event))send('player_day');
};
const area=location.pathname.split('/')[1];
function countPage() {
  send('visit_day');
  const view=({'':'home', 'index.html':'home', decks:'deck', guides:'guide', videos:'video', learn:'learn',
    tools:'tool',challenges:'board',compare:'compare',press:'press'})[area];
  if(view)send(view+'_view');
}
const note=document.querySelector('[data-usage-status]');
function update() {
  if (!note)return;
  note.textContent=communityPaused()?'Anonymous counts are paused on this site. You can still clear your preference.':
    locked()?'Counts are off. Your browser privacy setting keeps them off.':
    optedIn()?'Anonymous counts are on for this browser.':'Anonymous counts are off for this browser.';
  document.querySelector('[data-usage-allow]').disabled=!!locked() || optedIn();
}
function choose(on) {
  try {
    if(on && !locked())localStorage.setItem(choice,'yes');
    else for(const key of [choice,choice+'.visit_day',choice+'.player_day'])localStorage.removeItem(key);
    update();
    if(on)countPage();
  } catch {note.textContent='This browser blocked storage. Counts are off.';}
}
if(note){
  update();
  document.querySelector('[data-usage-allow]').onclick=()=>choose(true);
  document.querySelector('[data-usage-stop]').onclick=()=>choose(false);
  addEventListener('storage',update);
}
countPage();
if(area && area!=='index.html') {
  const viewed=new WeakSet(), finished=new WeakSet();
  document.addEventListener('play',e=>{
    if(e.target.tagName==='VIDEO' && !viewed.has(e.target)) {viewed.add(e.target);send('watch_start');}
  },true);
  document.addEventListener('ended',e=>{
    if(e.target.tagName==='VIDEO' && !finished.has(e.target)) {finished.add(e.target);send('watch_end');}
  },true);
  document.addEventListener('click', e=>{
    const a=e.target.closest?.('a[href]');
    if(!a || a.origin!==location.origin || a.pathname!=='/')return;
    if(/^\?(?:open=solo|daily=|match=|practice=)/.test(a.search))send('play_link');
  });
}
