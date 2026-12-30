import { period, validTurns, communityPaused } from '../../guides/community-model.js';
import { localResult, postWin } from './board.js';

// Generate both the text and the artwork from a small public projection.
// Never derive a share link from location.href or a room URL.
export function invitation({date,trial,code,won,turns}, U=globalThis.MTG) {
  const url=new URL('https://www.mtgpod.xyz/');
  let label='Solo table', key='Commander', result='Take a seat', line='Can you beat the AI?';
  if(typeof date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
     new Date(date).toISOString().slice(0,10)===date && date<=period().today) {
    label='Daily pod';key=date+'  /  UTC';
    url.searchParams.set('daily',date);
    line='Same opening. Three AI opponents.';
  } else if (trial && U.DAILY_DECKS.some(row=>row[0]===trial)) {
    label='Turn trial';key=trial;
    url.searchParams.set('practice','turns');url.searchParams.set('trial',trial);
    line='One turn. Same board. Your play.';
  } else if(U.decodeQuickMatch?.(code)) {
    label='Quick match';key='Deal '+code.split('.')[2];
    url.searchParams.set('match',code);
    line='Try the same opening hand.';
  } else url.searchParams.set('open','solo');
  if (typeof won==='boolean') {
    if(label==='Turn trial')result=won?'Solved':'Still trying';
    else if(validTurns(turns))result=(won?'Won in ':'Played ')+turns+(turns===1?' turn':' turns');
  }
  return {label,key,result,line,url:url.href,text:'MTG Pod · '+label+' · '+key+'\n'+result+'. '+line+'\nChallenge a friend → '+url.href};
}

export function paintCard(canvas,card) {
  const c=canvas.getContext('2d');
  canvas.width=1200;canvas.height=630;
  const background=c.createRadialGradient(893,248,72,900,240,960);
  background.addColorStop(0,'#204b4d');background.addColorStop(.52,'#0c1f2d');background.addColorStop(1,'#090d19');
  c.fillStyle=background;c.fillRect(0,0,1200,630);
  c.save();
  c.translate(930,296);
  for(let i=0;i<3;i++) {
    c.save();
    c.rotate((i-1)*.30);c.translate(0,-70);
    c.fillStyle=['#365059','#0f3345','#162536'][i];
    c.strokeStyle=['#79d2c1','#eece92','#ffdf9e'][i];
    c.lineWidth=4;
    c.beginPath();if(c.roundRect)c.roundRect(-95,-155,190,287,14);else c.rect(-95,-155,190,287);c.fill();c.stroke();
    c.lineWidth=2;
    c.strokeRect(-79,-136,158,250);
    for (let k=0;k<4;k++) {
      c.save();c.rotate(k*Math.PI/4);
      c.strokeRect(-39,-39,78,78);c.restore();
    }
    c.restore();
  }
  c.restore();
  const text=(value,x,y,font,color,max=720)=>{
    c.font=font;c.fillStyle=color;c.fillText(value,x,y,max);
  };
  text('MTG POD    /    '+card.label.toUpperCase(),65,88,'bold 29px sans-serif','#fed18a');
  text(card.key,65,212,'bold 34px sans-serif','#95e0d3');
  text(card.result,60,330,'bold 94px Georgia,serif','#fff4de');
  text(card.line,65,406,'32px sans-serif','#d5e4e8');
  c.fillStyle='#526d78';c.fillRect(65,490,1070,2);
  text('CHALLENGE A FRIEND',65,563,'bold 25px sans-serif','#ffcd7b');
  text('mtgpod.xyz',901,567,'bold 38px Georgia,serif','#f9efe0',230);
  canvas.setAttribute('aria-label',[card.label,card.key,card.result,card.line].join('. '));
}
export function openShare(options) {
  if(document.querySelector('.pod-result[open]'))return;
  const card=invitation(options);
  const canPost=!communityPaused() && card.label==='Daily pod' && options.date===period().today && options.won===true &&
    validTurns(options.turns) && options.publish===true;
  const dialog=document.createElement('dialog');
  dialog.className='pod-panel pod-result';
  dialog.setAttribute('aria-labelledby','pod-result-title');
  dialog.innerHTML=`<header><div><small>MTG POD / SHARE</small><h2 id="pod-result-title">Challenge a friend</h2></div>
    <button class="pp-close" aria-label="Close">×</button></header>
    <canvas role="img"></canvas>
    <p>Your card keeps hands, plays and player names private. Copy the invitation for a playable link.</p>
    <footer><button class="pp-primary" data-copy>Copy invitation</button><button data-image>Save PNG</button>
    <button data-native>Share…</button></footer>
    <p role="status" class="pp-notice"></p><textarea aria-label="Copy the invitation" rows="4" readonly hidden></textarea>
    ${canPost?'<section><h3>Join this week’s board</h3><p>Opt in to share your winning turn count under a weekly alias. Scores are self-reported. Remove yours from Challenges on this device.</p><button data-post>Post my best score</button></section>':''}
    ${communityPaused()?'':'<a href="/challenges/#scores" target="_blank" rel="noopener noreferrer">View daily and weekly scores ↗</a>'}`;
  const $=s=>dialog.querySelector(s), canvas=$('canvas'), status=$('[role=status]'),native=$('[data-native]');
  paintCard(canvas,card);
  const name='mtg-pod-'+card.label.toLowerCase().replaceAll(' ','-')+'.png';
  const track=event=>globalThis.MTG?.recordEvent?.(event);
  const file=new Promise(resolve=>canvas.toBlob(blob=>resolve(blob && new File([blob],name,{type:'image/png'})),'image/png'));
  $('.pp-close').onclick=()=>dialog.close();
  $('[data-copy]').onclick=async()=>{
    try{await navigator.clipboard.writeText(card.text);status.textContent='Invitation copied.';track('challenge_copy');}
    catch{const box=$('textarea');box.hidden=false;box.value=card.text;box.focus();box.select();status.textContent='Select and copy the text below.';}
  };
  $('[data-image]').onclick=async()=>{
    const image=await file;
    if(!image){status.textContent='Image export unavailable. Copy the invitation instead.';return;}
    const a=document.createElement('a');
    a.href=URL.createObjectURL(image);a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);track('challenge_download');
  };
  native.hidden=!navigator.share;
  native.onclick=async()=>{
    try{
      const image=await file;
      const files=image && navigator.canShare?.({files:[image]}) ? [image] : undefined;
      await navigator.share({title:'MTG Pod · '+card.label,text:card.text,...(files?{files}:{})});
      track('challenge_share');
    }catch(e){if(e.name!=='AbortError')status.textContent='Use Copy invitation or Save PNG on this browser.';}
  };
  if(canPost)$('[data-post]').onclick=async e=>{
    const b=e.currentTarget;b.disabled=true;
    status.textContent='Posting your best result…';
    try {
      const best=localResult(options.date);
      const result=await postWin(options.date,best?.won ? Math.min(best.turns,options.turns) : options.turns);
      b.textContent='Posted · '+result.turns+' turns';
      status.textContent='Your weekly alias is '+result.name+'.';
    }catch(error){status.textContent=error.message;b.disabled=false;}
  };
  dialog.onkeydown=e=>e.stopPropagation();
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);dialog.showModal();
}
