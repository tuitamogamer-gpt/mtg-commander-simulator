import { get, index, esc, copyText, track } from './common.js';
import { period, communityPaused } from '../../guides/community-model.js';
import { localResult, registration, request, postWin, withdraw } from './board.js';
import { invitation } from './share.js';

const day=period(), paused=communityPaused();
const post=get('#publish'),erase=get('#erase'),refresh=get('#refresh'),status=get('#board-status');
const fmt=iso=>new Date(iso).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short'});
get('#today').textContent='Daily pod · '+fmt(day.today)+' UTC';
get('#play-daily').href='/?daily='+day.today;
get('#invite').onclick=async()=>{
  const date=period().today;
  const score=localResult(date);
  const card=invitation({date,won:score?.won,turns:score?.turns});
  await copyText(card.text,get('#copied'),'Invitation copied.');
  track('challenge_copy');
};
index().then(decks=>{
  const weeks=Math.floor((Date.parse(day.monday)-Date.parse('2026-12-28'))/604800000);
  const f=decks[((weeks+31)%decks.length+decks.length)%decks.length];
  const link=get('[data-week] a');
  link.href='/decks/'+f.slug+'/';
  get('img',link).src=f.art;
  get('b',link).textContent=f.name;
  get('span span',link).textContent=f.leaders.join(' + ');
}).catch(()=>{});

function onDevice() {
  const alias=registration();
  const mine=localResult(day.today);
  const label=get('#alias');
  label.hidden=!alias?.name;
  label.textContent=alias?.name ? 'Your weekly alias · '+alias.name : '';
  post.hidden=paused || !mine?.won;
  if (mine)get('#local-result').textContent='On this device · '+(mine.won?'Won in ':'Played ')+mine.turns+' table turns';
  erase.hidden=paused || !alias;
}
function table(title,rows,week) {
  const header='<div><h3>'+esc(title)+'</h3>';
  if(!rows.length)return header+'<p>No wins posted yet.</p></div>';
  return header+'<div class="scroller"><table class="scores" aria-label="'+esc(title)+'"><thead><tr><th>Rank</th><th>Alias</th>'+
    (week?'<th>Wins</th>':'')+'<th>Turns</th></tr></thead><tbody>'+
    rows.map(row=>'<tr'+(row.name===registration()?.name?' class="mine"':'')+'><td>'+esc(row.rank)+'</td><td>'+esc(row.name)+'</td>'+
      (week?'<td>'+esc(row.wins)+'</td>':'')+'<td>'+esc(row.turns)+'</td></tr>').join('')+'</tbody></table></div></div>';
}
async function update(action) {
  post.disabled=erase.disabled=refresh.disabled=true;
  status.textContent='Checking the public board…';
  let note='';
  try {
    if(day.today!==period().today)throw Error('A new UTC day has started. Reload the page to see today’s challenge.');
    if(action==='withdraw') {
      await withdraw();
      note='Your scores for this week were removed. ';
    }
    if(action==='win') {
      const mine=localResult(day.today);
      if(!mine?.won)throw Error('Win and save today’s Daily pod to post a score.');
      const result=await postWin(day.today,mine.turns);
      note='Best winning score posted · '+result.turns+' turns. ';
    }
    onDevice();
    const {today,monday,sunday,daily,weekly}=await request();
    get('#boards').innerHTML=table('Today · '+fmt(today),daily,false)+table(fmt(monday)+' – '+fmt(sunday),weekly,true);
    refresh.textContent='Refresh scores';
    status.textContent=note+'Scores shown in UTC.';
  }catch(error){
    status.textContent=note+error.message;
    get('#boards').replaceChildren();
  }finally{
    onDevice();
    post.disabled=erase.disabled=refresh.disabled=false;
  }
}
refresh.onclick=()=>update('read');
post.onclick=()=>update('win');
erase.onclick=()=>{if(confirm('Remove all of your public scores for this week? Your local results will stay on this device.'))void update('withdraw');};
onDevice();
if(paused) {
  refresh.hidden=true;
  get('#score-info').hidden=true;
  status.textContent='Public scores are paused. Play today’s pod and share a result card with a friend. Your personal record stays on this device.';
} else if(location.hash==='#scores')void update('read');
window.addEventListener('pageshow',onDevice);
