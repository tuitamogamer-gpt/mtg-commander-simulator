import { all, get, getList, index, params, esc, pct, pageData, changeQuery, track } from './common.js';
import { examine } from './analysis.js';
import { benchTables } from './bench-report.js';
import { proposeSwap, variant } from './swaps.js';
import { copyText, publicLink } from './common.js';
import { train } from './trainer.js';

const tool=pageData.tool;
const form=get('#lab'), deck=get('#deck'), root=get('#report'), status=get('#lab-note');
const paste=get('.paste'), input=get('#custom'), cancel=get('#cancel');
const rivals=all('.rival'), power=tool==='power';
const copyTable=get('[data-table-link]'), tableNote=get('#table-link-status');
const selected = (el,value) => Array.from(el.options).some(o => o.value === value);
if (selected(deck,params.get('deck'))) deck.value=params.get('deck');
function navigation() {
  for (const link of all('.toolnav a')) {
    const u = new URL(link.href);
    u.searchParams.set('deck',deck.value);
    link.href=u.href;
  }
}
function chooseOpponents(...preferred) {
  const used=new Set([deck.value]);
  const choices=Array.from(deck.options).map(o=>o.value);
  const defaults=[...preferred,'first-flight','grave-danger','token-triumph','draconic-destruction',...choices];
  for (const select of rivals) {
    select.value=defaults.find(d => d && !used.has(d) && selected(select,d));
    used.add(select.value);
  }
}
navigation();
function tableParameters() {
  return { deck:deck.value, rival:rivals[0].value, second:rivals[1].value, third:rivals[2].value,
    games:get('#games').value, seed:get('#seed').value };
}
if (rivals.length) {
  chooseOpponents(params.get('rival'),params.get('second'),params.get('third'));
  const n=params.get('games'), seed=params.get('seed');
  if (selected(get('#games'),n))get('#games').value=n;
  if (seed && /^[1-9]\d{0,7}$/.test(seed) && Number(seed)<=99999900)get('#seed').value=seed;
  copyTable.onclick=async()=>{
    if(paste.open || !form.reportValidity())return;
    if(new Set([deck.value,...rivals.map(r=>r.value)]).size!==4){
      tableNote.textContent='Choose four different decks to share a table.';
      return;
    }
    const fields=tableParameters();
    fields.seed=String(Number(fields.seed));
    changeQuery(fields);
    await copyText(publicLink(fields),tableNote,'Table link copied. This link sets up the match without starting it.');
  };
  form.addEventListener('input',()=>{
    tableNote.textContent='';
    if (pausedRun) invalidatePause();
  });
}
const slow=get('#slow-turn'), waitLonger=get('#wait-longer');
const pauseBox=get('#paused-run'), retryGame=get('#retry-game'), skipGame=get('#skip-game');
let runningBatch=null, pausedRun=null;
// Keep a continuation only in this tab and only for the original four lists.
// A retry repeats the current seed from the deal, never a partial board.
const setupKey=()=>JSON.stringify([tableParameters(),paste.open ? input.value : null]);
function invalidatePause() {
  pausedRun=null;
  pauseBox.hidden=true;
  status.textContent='Settings changed. Starting a new simulation replaces these results.';
}
function resumeBatch(skip) {
  if (!pausedRun) return;
  if (setupKey()!==pausedRun.setup) return invalidatePause();
  const { seed, count, rows }=pausedRun;
  if (skip && rows.length+1>=count) return;
  const previous=rows.slice();
  if (skip) previous.push({seed:seed+previous.length,skipped:true});
  void analyze(false,previous);
}
if (pauseBox) {
  retryGame.onclick=()=>resumeBatch(false);
  skipGame.onclick=()=>resumeBatch(true);
}
let active=null, seq=0, pendingTimer, slowTimer, currentSeed;
function clearWatch() {
  clearTimeout(pendingTimer);
  clearTimeout(slowTimer);
  if (slow) slow.hidden=true;
}
const busy = enabled => {
  cancel.hidden=!enabled;
  form.inert=enabled;
  form.setAttribute('aria-busy',String(enabled));
};
function stop(note='',offerResume=false) {
  seq++;
  pausedRun=offerResume && currentSeed && runningBatch &&
    currentSeed===runningBatch.seed+runningBatch.rows.length ? runningBatch : null;
  runningBatch=null;
  if (pauseBox) pauseBox.hidden=!pausedRun;
  if (pausedRun) {
    const more=pausedRun.rows.length+1<pausedRun.count;
    get('#resume-note').textContent='Retry starts this game from the first hand and keeps earlier results.'+
      (more ? ' Skipped games appear in the table and download. They do not count toward the win rate.' : '');
    retryGame.textContent='Retry seed '+currentSeed;
    skipGame.hidden=!more;
  }
  currentSeed=null;
  clearWatch();
  if (waitLonger) waitLonger.onclick=null;
  active?.terminate(); active=null;
  busy(false);
  status.textContent=note;
  if (pausedRun) retryGame.focus({preventScroll:true});
}
cancel.onclick=()=>stop(currentSeed
  ? 'Stopped at seed '+currentSeed+'.'
  : 'Stopped. Only finished games are included.',true);
window.addEventListener('pagehide',()=>stop());

function estimate(list) {
  const s=examine(list);
  return '<div class="sheet score"><div class="eyebrow">Power level estimate</div><strong>'+s.score+'<small> / 10</small></strong>'+
    '<p>One starting point plus one per check. This is a consistency screen. It cannot rate combos or assign a Commander bracket.</p>'+
    '<details '+(power?'open':'')+'><summary>Show the nine checks</summary><ul>'+s.checks.map(([label,text,ok])=>
      '<li><b>'+(ok?'✓ +1':'○ +0')+' · '+esc(label)+'</b><span>'+esc(text)+'</span></li>').join('')+'</ul></details></div>';
}
function renderList(list, fromLink) {
  if (tool==='trainer') return train(root,list,fromLink);
  const s=examine(list);
  const max=Math.max(1,...s.curve);
  const swap=power ? null : proposeSwap(list,s);
  const ideas='<div class="dx"><h3>What to test first</h3>'+s.ideas.map(item => '<section><b>'+esc(item.title)+'</b><p>'+esc(item.text)+'</p></section>').join('')+'</div>';
  const sourceTable='<table><caption>Color check</caption><thead><tr><th>Color</th><th>Fixed symbols</th><th>Land sources</th></tr></thead><tbody>'+
    s.sourceCounts.map(c=>'<tr><th><span class="pip '+c.color+'">'+c.color+'</span></th><td>'+c.pips+'</td><td>'+c.sources+'</td></tr>').join('')+
    '</tbody></table><p class="note">One land may support several colors. Fixed symbols exclude hybrid payments. Count fetches, special costs and restrictions separately.</p>';
  const chart='<div class="chart" role="list" aria-label="Mana curve">'+s.curve.map((n,i)=>
    '<div role="listitem" aria-label="Mana value '+(i===7?'7 or more':i)+', '+n+' cards"><b>'+n+'</b><i style="height:'+Math.round(n*100/max)+'%"></i><span>'+(i===7?'7+':i)+'</span></div>').join('')+'</div>';
  const metrics=[['Lands',s.lands], ['Average spell',s.avg.toFixed(2)],['2–4 lands in seven',pct(s.odds[1])],['Early spells',s.early]];
  const roleNames={ramp:'Mana acceleration',draw:'Draw effects',answers:'Potential answers',tapped:'Lands mentioning tapped entry'};
  const details=Object.entries(roleNames).map(([role,label])=>
    '<details><summary>'+label+' · '+s.counts[role]+'</summary><p>'+esc(list.library.filter(c=>c.flags.includes(role)).map(c=>c.name).join(' · ')||'No matches.')+'</p></details>').join('');
  root.innerHTML='<h2>'+esc(list.name)+'</h2><p>'+esc(list.leaders.join(' + '))+' · '+s.size+' cards in the library</p>'+
    '<div class="metrics">'+metrics.map(([k,v])=>'<div><span>'+k+'</span><strong>'+v+'</strong></div>').join('')+'</div>'+
    '<div class="split">'+(power?estimate(list)+ideas:ideas+estimate(list))+'</div>'+
    (swap ? '<section class="sheet swap"><div class="eyebrow">One-card experiment</div><h3>'+esc(swap.out)+' → '+esc(swap.add)+'</h3>'+
     '<p>'+esc(swap.why)+'</p><p class="note">This is a test candidate. Check its fit with your strategy. Paste the alternate list in the trainer or benchmark. Your library stays unchanged.</p>'+
     '<button id="copy-test">Copy test list</button><p role="status" id="test-note"></p></section>' : '')+
    '<div class="split text-block"><div><h3>Mana curve</h3>'+chart+
    '<p class="note">All nonlands, including commanders. X counts as zero. Early spells exclude X and commanders and cost two or less.</p>'+details+'</div><div>'+sourceTable+'</div></div>'+
    (list.slug?'<div class="actions"><a class="action" href="/tools/mulligan-trainer/?deck='+list.slug+'">Practice opening hands →</a>'+
      '<a href="/decks/'+list.slug+'/">Read the guide</a><a href="/tools/benchmark/?deck='+list.slug+'">Benchmark this list</a></div>':
      '<p class="note">This analysis is local to this tab. You can also paste the same list in the other tools.</p>');
  if(swap)get('#copy-test').onclick=()=>{
    track('list_copy');
    return copyText(variant(list,swap),get('#test-note'),'Test list copied. Original unchanged.');
  };
}
function showGames(rows, name, opponents) {
  const { html, byDeck } = benchTables(rows,[name,...opponents],{ escape:esc });
  const s=byDeck[0];
  const interval = s.interval ? s.interval.map(pct).join(' to ') : 'No decisive games yet';
  root.innerHTML='<h2>'+esc(name)+'</h2><div class="metrics"><div><span>Win rate</span><strong>'+(s.n?pct(s.rate):'—')+'</strong></div>'+
    '<div><span>Wins / decisive</span><strong>'+s.wins+' / '+s.n+'</strong></div><div><span>Avg. turns</span><strong>'+(s.n?s.turns.toFixed(1):'—')+'</strong></div>'+
    '<div><span>Excluded</span><strong>'+s.excluded+'</strong></div></div><p>95% interval · '+interval+'</p>'+
    html;
  if (rows.length) {
    const save=document.createElement('button'); save.textContent='Download results (JSON)';
    save.onclick=()=>{
      const a=document.createElement('a');
      const blob=new Blob([JSON.stringify({ deck:name, opponents, pilots:'Normal / balanced', rows, summary:s, byDeck },null,2)],{type:'application/json'});
      a.href=URL.createObjectURL(blob); a.download='mtg-pod-benchmark.json'; a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    root.append(save);
  }
}

async function analyze(fromLink=false,previous=[]) {
  stop();
  const run=seq;
  const text=paste.open?input.value:null;
  const bench=tool==='benchmark';
  if (!previous.length) root.replaceChildren();
  if (text!==null && !text.trim()) { status.textContent='Paste a list or close the custom list section.'; input.focus(); return; }
  if (text===null) changeQuery({deck:deck.value,deal:fromLink?params.get('deal'):null});
  else changeQuery({deck:null,deal:null,rival:null,second:null,third:null,games:null,seed:null});
  try {
    if (!bench && text===null) {
      status.textContent='Reading the deck…';
      const list=await getList(deck.value);
      if (seq!==run) return;
      status.textContent='';
      renderList(list,fromLink);
      if (!fromLink) track(tool+'_run');
      return;
    }
    const decks=await index();
    if (seq!==run) return;
    const find = slug => decks.find(d=>d.slug===slug);
    const me=find(deck.value);
    const names=rivals.map(el=>find(el.value));
    const seed=Number(get('#seed')?.value), count=Number(get('#games')?.value);
    const title=text===null?me.name:'My playtest deck';
    if (bench) {
      if (![1,3,5,10,20].includes(count)) throw Error('Select a game count.');
      if (new Set([title,...names.map(n=>n.name)]).size!==4) throw Error('Choose four different decks.');
      if (!Number.isInteger(seed)||seed<1||seed>99999900) throw Error('Choose a whole seed from 1 to 99999900.');
      if (text===null)changeQuery({...tableParameters(),seed:String(seed)});
    }
    status.textContent='Starting the local rules engine…';
    busy(true);
    status.parentElement.scrollIntoView({block:'center'});
    const worker=active=new Worker(new URL('./engine-worker.js',import.meta.url),{type:'module'});
    const results=previous;
    if (bench) {
      runningBatch={setup:setupKey(),seed,count,rows:results};
      if (results.length) showGames(results,title,names.map(d=>d.name));
    }
    // A large combat can spend several minutes on a single decision. Only
    // the player may opt this run out of the automatic idle cutoff.
    let unlimited=false;
    if (waitLonger) waitLonger.onclick=()=>{
      if (run!==seq || !currentSeed) return;
      unlimited=true;
      clearWatch();
      get('#slow-note').textContent='Automatic stop is off for this run. You can still choose Stop at any time.';
      waitLonger.hidden=true;
      slow.hidden=false;
      cancel.focus();
    };
    function timeout() {
      if (unlimited) return;
      clearWatch();
      if (currentSeed) slowTimer=setTimeout(()=>{
        if (run!==seq) return;
        get('#slow-note').textContent='Still working on seed '+currentSeed+'. A long turn can take several minutes. This run stops after three minutes without an update unless you choose to keep going.';
        waitLonger.hidden=false;
        slow.hidden=false;
      },45000);
      pendingTimer=setTimeout(()=>{
        if (run!==seq) return;
        stop(currentSeed ? 'No update for three minutes at seed '+currentSeed+'. If the turn is slow, choose to keep running during the retry.'
          : 'The engine stopped responding. Check your connection and try again.',true);
      },180000);
    }
    timeout();
    let message='';
    worker.onmessage=e=>{
      if (seq!==run) return;
      const {type,note,list,row,i,turn,warnings}=e.data;
      if(type==='progress') currentSeed=seed+i;
      if(type==='game') currentSeed=null;
      timeout();
      if(type==='message') status.textContent=note;
      if(type==='error') return stop(note);
      if(type==='custom') {
        if (!bench) renderList(list,false);
        message=warnings.join(' ');
      }
      if(type==='progress') status.textContent='Game '+(i+1)+' of '+count+' · seed '+currentSeed+' · '+(turn?'turn '+turn:'dealing opening hands')+'…';
      if(type==='game') { results.push(row); showGames(results,title,names.map(d=>d.name)); }
      if(type==='done') {
        if (bench) track('benchmark_complete');
        const skipped=results.filter(row=>row.skipped).length;
        const finished=results.length-skipped;
        stop((bench?'Finished '+finished+(finished===1?' game. ':' games. '):'')+
          (skipped?skipped+' skipped. ':'')+message);
        track(tool+'_run');
      }
    };
    worker.onerror=()=>{ if (run===seq) stop('Could not load the local engine. Check your connection, reload and retry.'); };
    worker.postMessage({text, benchmark:bench, slugIndex:me.id, rivals:names.map(d=>d.id), count, seed, startIndex:results.length});
  } catch(error) { if (run===seq) stop(error.message); }
}
form.onsubmit=e=>{ e.preventDefault(); void analyze(); };
deck.onchange=()=>{
  stop();
  root.replaceChildren();
  paste.open=false;
  navigation();
  if (rivals.length) chooseOpponents();
  else void analyze();
};
get('[data-clear]').onclick=()=>{ input.value=''; paste.open=false; stop(); root.replaceChildren(); };
paste.ontoggle=()=>{
  if (pausedRun) invalidatePause();
  if (copyTable) { copyTable.hidden=paste.open; tableNote.textContent=''; }
  if (paste.open) {
    root.replaceChildren();
    status.textContent=copyTable ? 'Paste a supported list and choose Start simulation. Custom lists cannot be shared by URL.' : 'Paste the list and choose Use pasted deck.';
  } else status.textContent='';
};
// The static defaults must stay inactive until the link has selected all four seats.
busy(false);
get('.lab-loading')?.remove();
if (tool!=='benchmark') void analyze(true);
