export const get = (selector, root=document) => root.querySelector(selector);
export const all = (selector, root=document) => Array.from(root.querySelectorAll(selector));
export const params = new URLSearchParams(location.search);
export const esc = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export const pct = n => Number((n*100).toFixed(1)) + '%';
export const pageData = JSON.parse(get('#page-data')?.textContent || '{}');
export const normal = value => String(value).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f'’]/g,'').trim();
const cache = new Map();
async function asset(name) {
  if (!cache.has(name)) cache.set(name, fetch('/assets/field/'+name+'.json', { credentials:'omit' }).then(async response => {
    if (!response.ok) throw Error('This deck file is unavailable. Check your connection and retry.');
    return response.json();
  }).catch(error => { cache.delete(name); throw error; }));
  return cache.get(name);
}
export const index = () => asset('index');
export async function getList(slug) {
  const [decks, data] = await Promise.all([index(), asset('lists')]);
  const record = decks.find(d=>d.slug===slug);
  const list = data.lists.find(d=>d.slug===slug);
  if (!record || !list) throw Error('Choose a deck from the collection.');
  const library = list.library.map(i => data.cards[i]);
  const leaders = list.leaders.map(i => data.cards[i]);
  return { ...record, library, all:[...leaders, ...library] };
}
export function changeQuery(values) {
  if (location.protocol === 'file:') return;
  const url = new URL(location.href);
  for (const [field, value] of Object.entries(values)) {
    if (value == null || !value) url.searchParams.delete(field);
    else url.searchParams.set(field,value);
  }
  history.replaceState(null,'',url);
}
export function publicLink(values) {
  const path=location.protocol === 'file:' ? new URL(document.querySelector('link[rel="canonical"]').href).pathname :
    location.pathname.replace(/\/index\.html$/, '/');
  const url=new URL(path,'https://www.mtgpod.xyz');
  for (const [name,value] of Object.entries(values))url.searchParams.set(name,value);
  return url.href;
}
export async function copyText(text, status, message='Copied.') {
  try { await navigator.clipboard.writeText(text); status.textContent = message; }
  catch {
    const area = document.createElement('textarea');
    area.readOnly = true; area.value = text;
    area.setAttribute('aria-label','Copy this text');
    status.textContent = 'Select and copy the text below.';
    status.append(area); area.focus(); area.select();
  }
}
export const track = event => globalThis.MTG?.recordEvent?.(event);
