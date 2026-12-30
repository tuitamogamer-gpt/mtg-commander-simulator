import { get, pageData, changeQuery, publicLink, copyText, pct, params } from './common.js';

const nav=path=>location.protocol==='file:'?new URL(path,'https://www.mtgpod.xyz').href:path;
const select=get('#choose-group'), label=get('#group-label'), line=get('#lineup');
const note=get('#report-message');
const series=[...document.querySelectorAll('#lengths li')];
const format=(value,one,many)=>value+' '+(value===1?one:many);
function render() {
  const option=select.selectedOptions[0];
  const pod=option.dataset.pod ? pageData.rows[Number(option.dataset.pod)-1] : null;
  const s=pod || pageData.total;
  get('#save-chart').disabled=!s.n;
  label.textContent=(pod?'Pod '+pod.id:'All 45 pods')+' · '+format(s.n,'game','games')+' counted · '+s.excluded+' excluded';
  get('[data-stat="middle"]').textContent=s.n?s.q1+'–'+s.q3:'—';
  for (const key of ['median','mean']) get('[data-stat="'+key+'"]').textContent=s[key]??'—';
  for (const [i,el] of series.entries()) {
    const amount=s.n?pct(s.bins[i]/s.n):'0%';
    get('.length-track i',el).style.width=amount;
    get('.bin-count',el).textContent=s.bins[i];
    get('.bin-share',el).textContent=s.n?amount:'—';
  }
  get('#group-actions').hidden=!pod;
  line.textContent=pod?'Same four decks in every game. '+pod.decks.join(' · '):'';
  note.replaceChildren();
  if(pod) {
    get('#go-sample').href=nav('/decks/'+option.value+'/#sample');
    get('#go-batch').href=nav(pod.url);
  }
}
select.onchange=()=>{
  changeQuery({deck:select.value});
  render();
};
get('#share-group').onclick=()=>copyText(publicLink({deck:select.value}),note,'Link copied with your deck selected.');
get('#reset-group').onclick=()=>{
  select.selectedIndex=0;
  select.onchange();
  select.focus();
};
if([...select.options].some(o=>o.value===params.get('deck')))select.value=params.get('deck');
render();
addEventListener('pageshow',render);

get('#save-chart').onclick=async()=>{
  const option=select.selectedOptions[0];
  const s=option.dataset.pod?pageData.rows[Number(option.dataset.pod)-1]:pageData.total;
  const title=s.id?'Lineup with '+option.textContent:'Commander game length';
  const opponents=s.id?s.decks.filter(deck=>deck!==option.textContent):undefined;
  const slug=select.value || 'all';
  try {
    const [{drawLengths}]=await Promise.all([import('./length-chart.js'),document.fonts.ready]);
    const chart=drawLengths(document.createElement('canvas'),{
      summary:s,title,opponents,labels:series.map(el=>el.firstElementChild.textContent)
    });
    const link=document.createElement('a');
    const blob=await new Promise(resolve=>chart.toBlob(resolve,'image/png'));
    link.href=URL.createObjectURL(blob);
    link.download='mtg-pod-length-'+slug+'.png';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),10000);
    note.textContent='Chart prepared with game counts and settings.';
  }catch{
    note.textContent='Chart export is unavailable. You can download the original data below.';
  }
};
