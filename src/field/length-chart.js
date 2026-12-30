// Public lineup statistics only. No saved decks, live rooms or profile data.
export function drawLengths(canvas, { summary, title, labels, opponents }) {
  const s=summary;
  canvas.width=1200;canvas.height=630;
  const ctx=canvas.getContext('2d');
  const bg=ctx.createLinearGradient(0,0,1200,400);
  bg.addColorStop(0,'#07101d');bg.addColorStop(1,'#11353c');
  ctx.fillStyle=bg;ctx.fillRect(0,0,1200,630);
  const teal='#90ead6', light='#c7d6df', gold='#f5cc85', white='#fff6e4';
  const type=(text,x,y,size,color,bold=650,serif=false,max=1100,align='left')=>{
    const family=serif?'Spectral, Georgia, serif':'Manrope, Arial, sans-serif';
    do {ctx.font=bold+' '+size+'px '+family;size--;} while (ctx.measureText(text).width>max && size>13);
    ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(text,x,y,max);
  };
  type('MTG POD     /     AI VS AI',56,64,23,gold,800);
  type(s.id?'POD '+String(s.id).padStart(2,'0')+'     /     FOUR DECKS':'45 PODS     /     180 DECKS',1144,64,22,gold,800,false,540,'right');
  ctx.fillStyle='#51717b';ctx.fillRect(56,88,1088,1);ctx.fillRect(56,523,1088,1);
  type(title||'Commander game length',56,opponents?143:166,opponents?48:53,white,600,true,1088);
  if (opponents) type('Against '+opponents.join('   ·   '),56,182,23,light,650,false,1088);
  type(String(s.median),51,337,172,teal,600,true,440);
  type('median table turns',56,375,37,white,600,true,458);
  type('Middle 50%   ·   '+s.q1+' to '+s.q3+' turns',56,436,23,light,650,false,468);
  type(s.n+' counted   ·   '+s.excluded+' excluded',56,475,23,light,650,false,468);
  const left=558;
  type('TURNS',left,217,16,gold,800);
  type('GAMES',1043,217,16,gold,800,false,100,'right');
  type('SHARE',1144,217,16,gold,800,false,100,'right');
  const peak=Math.max(...s.bins);
  for (const [i,n] of s.bins.entries()) {
    const y=255+38*i;
    type(labels[i],left,y,20,white,650,false,87);
    ctx.fillStyle='#2a4955';ctx.fillRect(left+96,y-15,318,13);
    if (n) {
      ctx.fillStyle=n===peak?gold:teal;
      ctx.fillRect(left+96,y-15,318*n/peak,13);
    }
    type(String(n),1043,y,20,white,800,false,56,'right');
    type(Number((100*n/s.n).toFixed(1))+'%',1144,y,20,light,650,false,86,'right');
  }
  type('Normal bots. Fixed opponents. One turn belongs to one player.',56,584,21,light,650,false,775);
  type('mtgpod.xyz',1144,584,38,white,600,true,284,'right');
  return canvas;
}
