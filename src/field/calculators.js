import { drawOdds, landWindow, minimumSources } from './analysis.js';
import { get, all, pageData, params, index, copyText, track } from './common.js';

const mana = pageData.tool === 'mana';
const form = get('#calc'), answer = get('#math');
const deck = get('#deck');
const controls = all('input,select', form).filter(e=>e!==deck);
const precise = probability => {
  if (probability > 0 && probability < .00005) return '&lt;0.01%';
  if (probability < 1 && probability > .99995) return '&gt;99.99%';
  return +(100*probability).toFixed(2)+'%';
};
const line = (label,v) => '<div><span>'+label+'</span><b>'+precise(v)+'</b></div>';
const val = id => Number(get('#'+id).value);
function recalc() {
  get('#copy-note').replaceChildren();
  get('#share-calc').disabled=true;
  const wrong = controls.find(el => !el.checkValidity() || !Number.isInteger(Number(el.value)));
  if (wrong) { answer.textContent = 'Enter whole numbers within the limits shown for each field.'; return; }
  const size = val('size'), hits = val('hits');
  if (hits>size) { answer.textContent='The number of matching cards cannot exceed the library size.'; return; }
  if (mana) {
    const sources=val('sources'), symbols=val('symbols'), seen=7+val('turn')-1+val('draw-first');
    if (sources>hits || seen>size) {
      answer.textContent = sources>hits ? 'Colored land sources cannot exceed total lands.' : 'This turn would require more cards than the library holds.';
      return;
    }
    const [low,mid,high]=landWindow(size,hits);
    const needed=minimumSources(size,seen,symbols,.9);
    const turn3=Math.min(size,9+val('draw-first'));
    answer.innerHTML='<div class="odds"><h2>Opening seven</h2>'+line('0–1 land',low)+line('2–4 lands',mid)+line('5–7 lands',high)+
      line('Three or more lands by turn three',drawOdds(size,hits,turn3,3))+
      '<h2>By turn '+val('turn')+'</h2>'+line('See '+symbols+' or more sources',drawOdds(size,sources,seen,symbols))+
      '<p class="note">Across '+seen+' cards including the opening hand. '+(needed===null ? 'This target exceeds the number of cards seen.' :
        'For a 90% chance, the model needs '+needed+' sources of this color.'+(needed>hits?' This is more than your current land count.':''))+'</p></div>';
  } else {
    const draws=val('draws'), target=val('target');
    if (draws>size) { answer.textContent='Draws cannot exceed unseen cards.'; return; }
    const chance=drawOdds(size,hits,draws,target);
    const exact = Math.max(0,chance-drawOdds(size,hits,draws,target+1));
    answer.innerHTML='<div class="odds"><h2>'+draws+' draws from '+size+'</h2>'+line('At least '+target+' hits',chance)+
      line('Exactly '+target,exact)+line('At least one',drawOdds(size,hits,draws))+line('No hits',Math.max(0,1-drawOdds(size,hits,draws)))+
      '<p class="note">Expected hits across repeated samples of this size are '+(hits*draws/size).toFixed(2)+'.</p></div>';
  }
  get('#share-calc').disabled=false;
}
let ticket = 0;
async function prefill() {
  const id = ++ticket;
  try {
    const row = (await index()).find(d=>d.slug===deck.value);
    if (!row || ticket !== id) return;
    get('#size').value = row.stats.size;
    get('#hits').value = row.stats.lands;
    get('#sources').value = row.stats.sources[0]?.sources ?? 0;
    get('#source-color').textContent = 'Sources of '+({ W:'white',U:'blue',B:'black',R:'red',G:'green',C:'colorless' }[row.stats.sources[0]?.color] || 'one color');
    recalc();
  } catch { answer.textContent='Could not load this list. You can still enter the counts manually.'; }
}
get('#share-calc').onclick=async () => {
  const u=new URL(location.pathname,location.origin);
  if (deck) u.searchParams.set('deck',deck.value);
  for (const el of controls) u.searchParams.set(el.id,el.value);
  await copyText(u.href,get('#copy-note'),'Calculation link copied.');
};
form.onsubmit = event => { event.preventDefault(); recalc(); track('calculator_run'); };
form.oninput = e => { if (e.target!==deck) { ticket++; recalc(); } };
form.onreset = () => setTimeout(()=>deck?prefill():recalc(),0);
if (deck) {
  deck.onchange=prefill;
  if (Array.from(deck.options).some(o=>o.value===params.get('deck'))) deck.value=params.get('deck');
  await prefill();
}
for (const el of controls) {
  const raw=params.get(el.id);
  if (raw===null || !/^\d{1,4}$/.test(raw)) continue;
  const previous=el.value;
  el.value=raw;
  if (!el.value || !el.checkValidity()) el.value=previous;
}
recalc();
