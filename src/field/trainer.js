import { studyHand } from './analysis.js';
import { get, all, params, esc, changeQuery, copyText, publicLink, track } from './common.js';

function shuffled(cards, number) {
  const deck = cards.slice();
  let state = number >>> 0;
  for (let i=deck.length-1; i>0; i--) {
    state = (state + 0x6d2b79f5)|0;
    let n = Math.imul(state ^ state>>>15, 1|state);
    n = (n+Math.imul(n ^ n>>>7, 61|n))^n;
    const j = Math.floor(((n ^ n>>>14)>>>0)/4294967296*(i+1));
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  return deck;
}
function card(c) {
  const face=c.image?'<img src="'+esc(c.image)+'" alt="">':'<span class="paper">'+esc(c.cost || 'Land')+'</span>';
  return (c.image ? '<a class="card" data-zoom href="'+esc(c.image)+'">' : '<span class="card">')+face+'<b>'+esc(c.name)+'</b>'+(c.image?'</a>':'</span>');
}
const random = () => Math.floor(Math.random()*99999998)+1;

export function train(root, list, fromLink=false) {
  const initial=Number(params.get('deal'));
  let seed = list.slug && fromLink && Number.isInteger(initial) && initial>=1 && initial<=99999999 ? initial : random();
  let round=0, choices=0, accepted=0, chosen=[];
  function deal() {
    chosen=[];
    const shuffledList=shuffled(list.library, seed+round*100000007);
    const hand=shuffledList.slice(0,7);
    const bottom=Math.max(0,round-1);
    if (list.slug) changeQuery({deck:list.slug, deal:seed});
    root.innerHTML = '<section class="training"><div class="countline"><strong>'+esc(list.name)+'</strong><span>Hand '+(round+1)+' · Keep '+(7-bottom)+' cards</span></div>'+
      '<h2>Would you keep this hand?</h2><p>'+(!round?'Your first redraw is free.':bottom?'Put '+bottom+' on the bottom if you keep.':'The next redraw costs one card.')+'</p>'+
      '<div class="hand seven">'+hand.map(c=>'<div>'+card(c)+'</div>').join('')+'</div>'+
      '<div class="actions" id="decide"><button class="action" id="keep">Keep</button>'+(bottom<7?'<button id="mull">Mulligan</button>':'')+
      (list.slug && !round ? '<button id="friend">Challenge a friend</button>':'')+'</div>'+
      '<p id="trainer-notice" role="status"></p><div id="review"></div><p class="note">This session · '+accepted+' keeps from '+choices+' decisions.</p></section>';
    const notice=get('#trainer-notice',root);
    const review=get('#review',root);
    const friend=get('#friend',root);
    if (friend) friend.onclick=()=>{
      track('challenge_copy');
      return copyText(publicLink({deck:list.slug,deal:seed}),notice,'Same hand copied. Your choice stays private.');
    };
    function finish() {
      const kept=hand.filter((_,i)=>!chosen.includes(i));
      all('[data-bottom]',root).forEach(el=>el.disabled=true);
      review.insertAdjacentHTML('beforeend','<div class="callout"><b>Kept '+kept.length+' cards</b>'+
        (chosen.length ? '<p>Bottom order, first to last draw · '+chosen.map(i=>esc(hand[i].name)).join(' · ')+'</p>':'')+
        'Next three draws · '+shuffledList.slice(7,10).map(c=>esc(c.name)).join(' · ')+'</div><div class="actions"><button class="action" id="again">New opening hand →</button>'+
        (list.slug?'<a href="/decks/'+list.slug+'/">Read the deck guide</a>':'')+'</div>');
      get('#again',root).onclick=()=>{ seed=random(); round=0; deal(); };
      notice.textContent='Kept '+kept.length+' cards. Your next three draws are visible below.';
    }
    function decide(keep) {
      track('trainer_choice');
      get('#decide',root).replaceChildren();
      choices++;
      if (keep) accepted++;
      const study=studyHand(hand,list.library);
      review.innerHTML='<div class="diagnosis"><span class="eyebrow">Your choice · '+(keep?'Keep':'Mulligan')+'</span><h3>Trainer read · '+esc(study.advice)+'</h3>'+
        study.reasons.map(x=>'<p>'+esc(x)+'</p>').join('')+(list.mulligan?'<p><b>Deck plan</b> '+esc(list.mulligan)+'</p>':'')+'</div>';
      if (!keep) {
        review.insertAdjacentHTML('beforeend','<button class="action" id="redraw">Draw seven'+(round?' · keep '+(7-round):' free')+' →</button>');
        get('#redraw',root).onclick=()=>{ round++; deal(); };
        notice.textContent='Mulligan chosen. Review this hand and draw again.';
      } else if (!bottom) finish();
      else {
        const done=document.createElement('button');
        done.className='action'; done.disabled=true;
        done.textContent='Put '+bottom+' on the bottom';
        done.onclick=()=>{ if (chosen.length===bottom) { done.remove(); finish(); } };
        function update() {
          notice.textContent='Select '+bottom+' to put on the bottom. Selected '+chosen.length+' of '+bottom+'.';
          done.disabled = chosen.length!==bottom;
          all('[data-bottom]',root).forEach((el,i)=>{
            const pos=chosen.indexOf(i);
            el.setAttribute('aria-pressed',String(pos!==-1));
            el.textContent=pos===-1?'Bottom':'Bottom '+(pos+1);
          });
        }
        all('.hand > div',root).forEach((box,i)=>{
          const b=document.createElement('button');
          b.dataset.bottom=i;
          b.setAttribute('aria-label','Put '+hand[i].name+' on the bottom');
          b.onclick=()=>{
            if (chosen.includes(i)) chosen=chosen.filter(n=>n!==i);
            else if (chosen.length<bottom) chosen.push(i);
            update();
          };
          box.append(b);
        });
        get('#decide',root).append(done);
        update();
      }
      const progress=get('.training>.note',root);
      progress.textContent='This session · '+accepted+' keeps from '+choices+' decisions.';
    }
    get('#keep',root).onclick=()=>decide(true);
    if (get('#mull',root)) get('#mull',root).onclick=()=>decide(false);
  }
  deal();
}
