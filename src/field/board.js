import { period, validTurns, communityPaused } from '../../guides/community-model.js';

const storageKey = 'mtgPod.publicPod.v1';
const format = /^[a-f0-9]{32}$/;
export function registration() {
  try {
    const saved=JSON.parse(localStorage.getItem(storageKey));
    if (saved && saved.week===period().monday && format.test(saved.secret))return saved;
    if(saved)localStorage.removeItem(storageKey);
  } catch {}
  return null;
}
function register() {
  const existing=registration();
  if(existing)return existing;
  try {
    const array=crypto.getRandomValues(new Uint8Array(16));
    const secret=[...array].map(byte=>byte.toString(16).padStart(2,'0')).join('');
    const item={secret,week:period().monday};
    localStorage.setItem(storageKey,JSON.stringify(item));
    return item;
  } catch { throw Error('Enable local storage to manage a weekly alias. Your result card works without it.'); }
}
export async function request(body) {
  if (communityPaused()) throw Error('Public scores are paused. You can still play and share a card.');
  let res, data;
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),10000);
  try {
    res=await fetch(new URL('/api/community',location.origin),{method:body?'POST':'GET',credentials:'omit',redirect:'error',
      cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal,
      ...(body ? {headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})});
    data=await res.json();
  } catch {} finally { clearTimeout(timer); }
  if(res?.ok && data && (body?data.ok===true:Array.isArray(data.daily) && Array.isArray(data.weekly)))return data;
  if(data?.error==='entry')throw Error('Check the UTC date and reload the page before trying again.');
  if(data?.error==='busy')throw Error('Please wait a minute and try again.');
  if(data?.error==='full')throw Error('The board is full for this week.');
  throw Error('The public board is unavailable. You can still play and share a card.');
}
export async function postWin(day, turns) {
  if(!validTurns(turns) || day!==period().today)throw Error('Only today’s winning score can be posted.');
  if (communityPaused()) throw Error('Public scores are paused.');
  const saved=register();
  const result=await request({ action:'win', secret:saved.secret, day, turns });
  if(registration()?.secret===saved.secret) {
    try { localStorage.setItem(storageKey,JSON.stringify({...saved,name:result.name})); } catch {}
  }
  return result;
}
export async function withdraw() {
  const saved=registration();
  if(!saved)throw Error('No active alias on this device.');
  await request({action:'withdraw',secret:saved.secret,week:saved.week});
  if(registration()?.secret===saved.secret)localStorage.removeItem(storageKey);
}
export function localResult(date) {
  try {
    const score=JSON.parse(localStorage.getItem('mtgDailyPod.v1'))?.[date];
    if(score && typeof score.won==='boolean' && validTurns(score.turns))return score;
  } catch {}
  return null;
}
