import '../../guides/usage.js';
import { all, get, normal, copyText, params, publicLink, track } from './common.js';
const form = get('[data-filters]');
if (form) {
  const cards = all('[data-deck-grid] li');
  const search = cards.map(el=>normal(el.dataset.search));
  const filter = () => {
    const q = normal(get('#find').value).split(/\s+/);
    const { color, level } = form.elements;
    let matches = 0;
    cards.forEach((item, i) => {
      const show = item.dataset.colors.includes(color.value) && (!level.value || item.dataset.level === level.value)
        && q.every(word => search[i].includes(word));
      item.hidden = !show;
      if (show) matches++;
    });
    get('[data-count]').textContent = matches+' deck'+(matches===1?'':'s');
    get('[data-empty]').hidden = !!matches;
  };
  form.oninput = filter;
  form.onsubmit = e => { e.preventDefault(); filter(); };
  form.onreset = () => setTimeout(filter,0);
  window.addEventListener('pageshow',filter);
}
document.addEventListener('click', event => {
  const card = event.target.closest('a[data-zoom]');
  if (!card || event.metaKey || event.ctrlKey || event.shiftKey || !window.HTMLDialogElement) return;
  event.preventDefault();
  const dialog = document.createElement('dialog');
  dialog.className='zoom';
  dialog.setAttribute('aria-labelledby','card-name');
  dialog.innerHTML='<img alt=""><footer><b id="card-name"></b><button type="button">Close</button></footer>';
  const name = get('b',card).textContent;
  const image = get('img',dialog);
  image.src=card.href; image.alt=name;
  get('b',dialog).textContent=name;
  get('button',dialog).onclick=()=>dialog.close();
  dialog.onclick=e=>{ if (e.target===dialog) dialog.close(); };
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog); dialog.showModal();
});
const copy = get('[data-copy-list]');
if (copy) copy.onclick = async () => {
  const text = get('.full-list pre').textContent;
  await copyText(text,copy.nextElementSibling,'Decklist copied.');
  track('list_copy');
};
const video = get('.watch video');
if (video) {
  const cues = all('[data-seconds]');
  const share = get('#share-moment');
  const clock = get('span',share);
  const status = get('#playback');
  const captions = get('track[kind="captions"]', video);
  const toggle = get('#video-cc');
  // Some browsers keep even the default track disabled until playback.
  // Set its initial mode once, then honor native controls and this button.
  if (captions?.track) {
    const sync=()=>{
      const on=captions.track.mode==='showing';
      toggle.setAttribute('aria-pressed',String(on));
      get('span',toggle).textContent=on?'on':'off';
    };
    const missing=()=>{
      toggle.hidden=true;
      if (!video.error) status.textContent='Captions could not load. The full transcript is below.';
    };
    captions.addEventListener('error',missing,{once:true});
    if (captions.readyState===3) missing();
    else {
      // The five social masters already have open captions. Load their
      // optional text without showing a second copy of every sentence.
      const off=captions.default?'disabled':'hidden';
      if (captions.track.mode!=='showing') captions.track.mode=captions.default?'showing':off;
      toggle.hidden=false;
      sync();
      video.textTracks.addEventListener('change',sync);
      toggle.onclick=()=>{
        captions.track.mode=captions.track.mode==='showing'?off:'showing';
        sync();
      };
    }
  }
  const time = n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
  const seconds = ()=>Math.min(Math.floor(video.currentTime),Math.ceil(video.duration)-1);
  let userSelected=false;
  const leaveControlToUser=()=>{userSelected=true;};
  for (const event of ['keydown','pointerdown','play']) {
    video.addEventListener(event,leaveControlToUser,{once:true});
  }
  function loadMoment(){
    if (!(video.duration>0 && Number.isFinite(video.duration))) return;
    const t = params.get('t');
    if (!userSelected && params.getAll('t').length===1 && /^\d+$/.test(t) && Number(t)>0 && Number(t)<video.duration) {
      const target=Number(t);
      // WebKit can finish multiple early seeks at zero while loading a
      // stream. Allow the decoder time to settle and respect manual input.
      const delays=[100,300,900];
      const atStart=()=>!userSelected && video.paused && !video.error && video.currentTime<0.25;
      function seekMoment(){
        video.addEventListener('seeked',()=>{
          if (!atStart()) return;
          if (!delays.length) {
            if (!status.textContent) status.textContent='Use the video controls to jump to '+time(target)+' or choose a transcript line below.';
            return;
          }
          setTimeout(()=>{
            if (atStart() && !video.seeking) seekMoment();
          },delays.shift());
        },{once:true});
        video.currentTime=target;
      }
      seekMoment();
    }
    clock.textContent=time(seconds());
    share.hidden=false;
  }
  if (video.readyState>=1) loadMoment();
  else video.addEventListener('loadedmetadata',loadMoment,{once:true});
  share.onclick=()=>{
    const t=seconds();
    return copyText(publicLink({t}),status,'Link copied for '+time(t)+'.');
  };
  for (const cue of cues) cue.onclick=async () => {
    userSelected=true;
    video.currentTime=Number(cue.dataset.seconds);
    video.focus();
    try { await video.play(); } catch { get('#playback').textContent='Use the controls on the video to start playback.'; }
  };
  function unavailable(){
    share.hidden=toggle.hidden=true;
    for (const cue of cues) cue.disabled=true;
    status.textContent='The video could not play in this browser. Open the MP4 or read the transcript below.';
  }
  video.addEventListener('error',unavailable);
  if (video.error) unavailable();
  video.ontimeupdate=()=>{
    if (!share.hidden && clock.textContent!==time(seconds())) clock.textContent=time(seconds());
    const here=cues.findLast(c => Number(c.dataset.seconds)<=video.currentTime);
    if(here?.hasAttribute('aria-current')) return;
    for (const cue of cues) cue.removeAttribute('aria-current');
    here?.setAttribute('aria-current','true');
  };
}
window.render_game_to_text = () => JSON.stringify({ mode:'library', title:get('h1')?.textContent, decks:get('[data-count]')?.textContent,
  state:all('[role="status"]').map(el=>el.textContent).filter(Boolean).slice(0,4), open:get('dialog[open] b')?.textContent });
window.advanceTime = async () => JSON.parse(window.render_game_to_text());
