// A highlight reel is a projection of observed, public counters only.
// Never serialize engine objects, log messages, seat names or imported lists.
const safeNumber = n => Number.isSafeInteger(n) ? Math.max(-999999, Math.min(999999,n)) : 0;
const seat = i => 'Seat '+String.fromCharCode(65+i);
const ink=['#f6c881','#77d8c4','#b3bafa','#ff9caa'];
export function publicFrames(history) {
  return history.filter(f => f && Array.isArray(f.seats) && f.seats.length>=2 && f.seats.length<=4).slice(-400)
    .map(f=>({ turn:safeNumber(f.turn), active:Number.isInteger(f.active)&&f.active>=0&&f.active<f.seats.length?f.active:-1,
      seats:f.seats.map(s=>({ life:safeNumber(s.life), creatures:safeNumber(s.creatures), lands:safeNumber(s.lands), out:!!s.out })) }));
}
export function highlightRange(frames) {
  const weight=(a,b) => b.seats.reduce((sum,v,i)=>{
    const prev=a.seats[i]||v;
    return sum+Math.abs(prev.life-v.life)+Math.abs(prev.creatures-v.creatures)*2+Number(prev.out!==v.out)*40;
  },0);
  let best=0, score=0;
  for (let i=1;i<frames.length;i++) {
    const cur=weight(frames[i-1],frames[i]);
    if (cur>=score) { best=i; score=cur; }
  }
  const start=Math.max(0, Math.min(frames.length-6,best-3));
  return [start, Math.min(frames.length-1,start+5)];
}

function draw(canvas,frames,position) {
  const ctx=canvas.getContext('2d');
  const i=Math.min(frames.length-1,Math.max(0,Math.floor(position)));
  const frame=frames[i], prior=frames[Math.max(0,i-1)];
  const ease=Math.min(1,Math.max(0,(position-i)*2.4));
  const lerp=(a,b)=>a+(b-a)*(1-(1-ease)**3);
  const text=(str,x,y,font,color='#f8efdf',align='left',max=1100)=>{
    ctx.font=font;ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(str,x,y,max);
  };
  const block=(x,y,w,h,fill)=>{ ctx.fillStyle=fill;ctx.fillRect(x,y,w,h); };
  const bg=ctx.createRadialGradient(1020,80,16,650,480,820);
  bg.addColorStop(0,'#164042');bg.addColorStop(.7,'#0c192a');bg.addColorStop(1,'#070b15');
  block(0,0,1280,720,bg);
  text('MTG POD     /     REPLAY STUDIO',65,69,'bold 23px sans-serif',ink[0]);
  text('mtgpod.xyz',1210,69,'bold 22px sans-serif','#b3c8ce','right');
  text('Turn '+frame.turn,63,162,'bold 76px Georgia, serif');
  text(frame.active<0?'Table snapshot':seat(frame.active)+' active',1210,148,'bold 32px sans-serif',ink[frame.active]||ink[1],'right');
  const top=236;
  ['POSITION','LIFE','CREATURES','LANDS'].forEach((t,k)=>text(t,[68,520,890,1190][k],218,'bold 20px sans-serif','#bdcbd3',k?'right':'left'));
  const n=frame.seats.length, gap=354/n;
  frame.seats.forEach((s,k)=>{
    const y=top+gap*k, prev=prior.seats[k]||s, opacity=s.out ? .62 : 1;
    ctx.globalAlpha=opacity;
    block(64,y,1150,gap-9,k===frame.active?'#254052':'#172639');
    block(64,y,6,gap-9,ink[k]);
    text(seat(k),93,y+gap/2+8,'bold 31px sans-serif',ink[k]);
    if(s.out) text('OUT',284,y+gap/2+6,'bold 18px sans-serif',ink[k]);
    ['life','creatures','lands'].forEach((metric,m)=>text(
      Math.round(lerp(prev[metric],s[metric])),[520,890,1190][m],y+gap/2+10,'bold 39px sans-serif','#fff6e9','right',167));
    if (i && prev.life!==s.life) {
      const delta=s.life-prev.life;
      text((delta>0?'+':'')+delta,548,y+gap/2+5,'bold 24px sans-serif',delta>0?ink[1]:ink[3],'left',125);
    }
    ctx.globalAlpha=1;
  });
  block(64,627,1150,5,'#395162');
  block(64,627,1150*Math.min(1,(position+.25)/frames.length),5,ink[0]);
  text('PUBLIC TABLE HISTORY',64,674,'bold 18px sans-serif','#b7c4cd');
  text((i+1)+' / '+frames.length,1213,674,'bold 20px sans-serif',ink[0],'right');
}
function fileLink(blob,filename,target,label) {
  const a=document.createElement('a');
  const link=URL.createObjectURL(blob);
  a.href=link; a.download=filename; a.textContent=label;
  target.append(a);
  return ()=>URL.revokeObjectURL(link);
}
const description = f => 'Turn '+f.turn+' · '+f.seats.map((s,i)=>seat(i)+' '+(s.out?'out':s.life+' life, '+s.creatures+' creatures, '+s.lands+' lands')).join(' · ');

function playerHTML(canvas,frames) {
  // Render static images in the current tab. The portable reader needs no
  // network access, external scripts or browser codecs.
  const pictures=frames.map((f,i)=>{
    draw(canvas,frames,i+.92);
    return '<figure><img src="'+canvas.toDataURL('image/jpeg',.87)+'" alt=""><figcaption>'+description(f)+'</figcaption></figure>';
  });
  return '<!doctype html><html lang="en"><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>MTG Pod · public turn highlights</title><style>body{margin:0 auto;background:#070e19;color:#e2e8f5;font:16px/1.5 system-ui;max-width:1080px;padding:3%}img{width:100%}figure{margin:0 0 20px}button{color:#091627;background:#f6c881;padding:14px;border:0;border-radius:8px;font-weight:bold}p{color:#a2c7ce}</style>'+
    '<h1>MTG Pod · turn highlights</h1><div>'+pictures.join('')+'</div><nav><button id="back">Previous</button> <button id="play">Play</button> <button id="next">Next</button></nav>'+
    '<p>Public counters only · mtgpod.xyz · Unofficial fan project</p><script>const frames=[...document.querySelectorAll("figure")];let current=0,timer;function show(n){current=(n+frames.length)%frames.length;frames.forEach((f,i)=>f.hidden=i!==current)}function stop(){clearInterval(timer);timer=null;document.querySelector("#play").textContent="Play"}document.querySelector("#back").onclick=()=>{stop();show(current-1)};document.querySelector("#next").onclick=()=>{stop();show(current+1)};document.querySelector("#play").onclick=e=>{if(timer)return stop();e.target.textContent="Pause";timer=setInterval(()=>show(current+1),1550)};show(0)</script></html>';
}

export function openReel(history) {
  if(document.querySelector('.reel-panel[open]'))return;
  const frames=publicFrames(history);
  if(!frames.length)return;
  const panel=document.createElement('dialog');
  panel.className='pod-panel reel-panel';
  panel.setAttribute('aria-labelledby','reel-name');
  panel.innerHTML='<header><div><small>MTG Pod / Highlights</small><h2 id="reel-name">Replay Studio</h2></div><button class="pp-close" aria-label="Close Replay Studio">×</button></header>'+
    '<canvas width="1280" height="720" aria-label="Selected public table counters"></canvas><p class="reel-caption"></p>'+
    '<div class="reel-range"><label>From turn<select></select></label><label>Through turn<select></select></label></div>'+
    '<p>Export up to 12 observed turns. Only seat letters, turn numbers and public counters are included. Hands, names and links to rooms stay private.</p>'+
    '<footer><button data-preview>Preview</button><button class="pp-primary" data-export>Export highlight</button><button data-file>Offline player</button></footer>'+
    '<p role="status"></p><div class="reel-files"></div>';
  const $=s=>panel.querySelector(s);
  const [from,to]=panel.querySelectorAll('select'),canvas=$('canvas'),caption=$('.reel-caption'),files=$('.reel-files'),status=$('[role=status]');
  const [start,end]=highlightRange(frames);
  frames.forEach((f,i)=>{
    for(const el of [from,to])el.add(new Option('Turn '+f.turn,i));
  });
  from.value=start;to.value=end;
  let current=[], animation=0, recorder, stream, revoke=[];
  const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/mp4','video/webm']
    .find(type=>globalThis.MediaRecorder?.isTypeSupported?.(type));
  const controls=[...panel.querySelectorAll('footer button,select')];
  const unlock=()=>controls.forEach(b=>b.disabled=false);
  const stop=()=>{
    cancelAnimationFrame(animation);
    if (recorder?.state==='recording') recorder.stop();
    stream?.getTracks().forEach(t=>t.stop());
    stream=null;
    unlock();
  };
  const reset=()=>{
    stop();recorder=null;revoke.forEach(fn=>fn());revoke=[];files.replaceChildren();
    if(+to.value<+from.value)to.value=from.value;
    if(+to.value-(+from.value)>11)to.value=+from.value+11;
    current=frames.slice(+from.value,+to.value+1);
    draw(canvas,current,.8);caption.textContent=description(current[0]);
    status.textContent=current.length===1 ? 'One snapshot selected. Choose more turns after playing further.':'';
  };
  from.onchange=reset;
  to.onchange=()=>{ if(+from.value>+to.value || +to.value-(+from.value)>11)from.value=Math.max(0,+to.value-11);reset(); };
  function animate(record) {
    stop();
    if (record) {
      try {
        stream=canvas.captureStream(24);
        const chunks=[];
        const media=recorder=new MediaRecorder(stream,{ mimeType:mime, videoBitsPerSecond:3400000 });
        media.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
        media.onstop=()=>{
          if(!panel.open || recorder!==media)return;
          if(!chunks.length) { status.textContent='Video export was unavailable. Use Offline player instead.';return; }
          revoke.push(fileLink(new Blob(chunks,{type:mime}), 'mtg-pod-replay.'+(mime.includes('mp4')?'mp4':'webm'),files,'Download video'));
          status.textContent='Video ready. Download before closing.';
        };
        media.onerror=()=>{stop();status.textContent='Unable to record. Choose Offline player.';};
        media.start();
      }catch{ stop();status.textContent='Unable to record. Choose Offline player.';return; }
    }
    controls.forEach(b=>b.disabled=true);
    const start=performance.now(),duration=current.length===1?2500:1450;
    status.textContent=record?'Recording in this tab…':'Playing selection…';
    function tick(now) {
      const offset=Math.max(0,(now-start)/duration);
      draw(canvas,current,offset);
      caption.textContent=description(current[Math.min(current.length-1, Math.floor(offset))]);
      if(offset>=current.length){stop();if(!record)status.textContent='Preview complete.';return;}
      animation=requestAnimationFrame(tick);
    }
    animation=requestAnimationFrame(tick);
  }
  $('[data-preview]').onclick=()=>animate(false);
  $('[data-export]').hidden=!mime || !canvas.captureStream;
  $('[data-export]').onclick=()=>{reset();animate(true);globalThis.MTG?.recordEvent?.('reel_export');};
  $('[data-file]').onclick=()=>{
    reset();
    revoke.push(fileLink(new Blob([playerHTML(canvas,current)],{type:'text/html'}),'mtg-pod-replay.html',files,'Download offline player'));
    draw(canvas,current,.8);
    status.textContent='Offline player ready. Download before closing.';
    globalThis.MTG?.recordEvent?.('reel_export');
  };
  $('.pp-close').onclick=()=>panel.close();
  panel.onclose=()=>{stop();revoke.forEach(fn=>fn());panel.remove();};
  document.body.append(panel);panel.showModal();reset();
}
