import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { drawOdds, landWindow, minimumSources, examine, studyHand, statsForBatch, exclusionReason } from '../src/field/analysis.js';

const read = name=>readFileSync(new URL('../'+name, import.meta.url),'utf8');
const decks=JSON.parse(read('assets/field/index.json'));
const {cards,lists}=JSON.parse(read('assets/field/lists.json'));
const choose=(n,k)=>{
  if (k<0 || k>n) return 0;
  let result=1;
  for (let i=1;i<=k;i++) result*= (n-i+1)/i;
  return result;
};
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-10, actual+' vs '+expected);
test('draw tool agrees with independent combinations including impossible and certain events',()=>{
  for (let n=1;n<=12;n++) for(let k=0;k<=n;k++) for(let d=0;d<=n;d++) for(let min=0;min<=d+1;min++){
    let expected=0;
    for(let i=min;i<=d;i++) expected+=choose(k,i)*choose(n-k,d-i);
    close(drawOdds(n,k,d,min),expected/choose(n,d));
  }
  close(drawOdds(99,1,7),7/99);
  close(drawOdds(1000,1000,1000,500),1);
  for(const args of [[-1,0,0],[10,11,0],[10,2,11],[0,0,0],[3,.5,0],[2,1,-1]]) assert.throws(()=>drawOdds(...args),RangeError);
  assert.equal(minimumSources(99,2,3,.9),null);
  for(const n of [1,2,3]) {
    const k=minimumSources(99,10,n,.9);
    assert.ok(drawOdds(99,k,10,n)>=.9);
    assert.ok(drawOdds(99,k-1,10,n)<.9);
  }
});
test('all guides use seven cards from their real library, respecting commanders, double faces and multiplicity',()=>{
  assert.equal(decks.length,180);
  assert.equal(lists.length,180);
  for (const deck of decks) {
    const raw=lists[deck.id];
    const library=raw.library.map(n=>cards[n]), all=[...library,...raw.leaders.map(n=>cards[n])];
    assert.equal(all.length,100,deck.name);
    assert.equal(library.length+deck.leaders.length,100,deck.name);
    assert.equal(deck.hand.length,7,deck.name);
    const rest=library.slice();
    const hand=deck.hand.map(name=>{
      const i=rest.findIndex(c=>c.name===name);
      assert.notEqual(i,-1,deck.name+' '+name);
      return rest.splice(i,1)[0];
    });
    const result=studyHand(hand,library);
    assert.ok(result.odds>=0 && result.odds<=1);
    const s=examine({all,library,identity:deck.identity});
    assert.equal(s.lands,deck.stats.lands);
    assert.equal(s.curve.reduce((x,y)=>x+y)+s.lands,100);
    assert.equal(s.checks.length,9);
    assert.equal(s.score,1+s.checks.filter(row=>row[2]).length);
    assert.ok(s.ideas.length && s.score>=1 && s.score<=10);
    close(landWindow(s.size,s.lands).reduce((p,q)=>p+q),1);
    close(s.odds[1],[2,3,4].reduce((p,k)=>p+choose(s.lands,k)*choose(s.size-s.lands,7-k),0)/choose(s.size,7));
  }
});
test('hand estimate cannot pay a pair of different colored costs with one flexible land',()=>{
  const land=sources=>({mv:null,sources,name:'Land',flags:[]});
  const hand=[land('WU'),land('C'),...Array(5).fill({name:'Spell',cost:'{W}{U}',mv:2,flags:[]})];
  const library=[...hand,...Array(92).fill(land('U'))];
  assert.equal(studyHand(hand,library).plays.length,0);
  hand[1]=land('U');
  assert.equal(studyHand(hand,library).plays.length,5);
});
test('benchmarks report only completed decisive games and uncertainty',()=>{
  const rows=[{winner:'A',turns:24},{winner:'B',turns:36},{winner:null},{winner:'A',limited:true},{winner:'A',fallback:true},{error:true}];
  const s=statsForBatch(rows,'A');
  assert.equal(s.excluded,4);assert.equal(s.turns,30);assert.equal(s.rate,.5);assert.equal(s.wins,1);
  assert.ok(s.interval[0]<.5 && s.interval[1]>.5);
  assert.equal(statsForBatch([],'A').rate,null);
  const skip={seed:1509, skipped:true};
  assert.equal(exclusionReason(skip),'Skipped');
  assert.deepEqual(statsForBatch([...rows,skip],'A'),{...s,excluded:5});
  assert.equal(statsForBatch([skip],'A').rate,null);
});

test('personal record counts only visible time across reloads and avoids counting a completed slot twice',()=>{
  let now=0;
  const storage=new Map(), doc=new EventTarget(), win=new EventTarget();
  const ctx={document:doc,window:win,performance:{now:()=>now}, MTGAccount:{},localStorage:{
    getItem:k=>storage.get(k)||null, setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)
  }};
  vm.runInNewContext(read('src/modules/player-record.js'),ctx);
  const a=ctx.MTG.trackSoloTime('first');
  now=45000;doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
  now=120000; a.close();
  doc.hidden=false;now=500000;
  const b=ctx.MTG.trackSoloTime('first');
  now+=15000; b.finish({deck:'Deck',won:true,turns:16});
  ctx.MTG.trackSoloTime('first').finish({deck:'Deck',won:false,turns:26});
  const c=ctx.MTG.trackSoloTime('other');
  now+=120000; c.finish({deck:'Deck B',won:false,turns:34});
  const result=ctx.MTG.localMatchSummary();
  assert.equal(result.count,2);assert.equal(result.avgSeconds,90);assert.equal(result.winRate,.5);
  assert.equal(result.decks[0].name,'Deck');
  const csv=ctx.MTG.localMatchCSV();
  assert.equal(csv.trim().split('\r\n').length,3);
  assert.doesNotMatch(csv,/first|other|matchId|owner/);
  assert.ok(csv.includes(',"Deck B","",loss,34,120\r\n'));
  assert.ok(csv.includes(',"Deck","",win,16,60\r\n'));
  ctx.MTG.trackSoloTime('not-in-file').finish({deck:'  =1+"2",\r\né',difficulty:'normal',turns:5,won:false});
  const guarded=ctx.MTG.localMatchCSV();
  assert.ok(guarded.includes(',"\'  =1+""2"",é","normal",loss,5,0\r\n'));
  assert.equal(guarded.trim().split('\r\n').length,4);
  ctx.MTGAccount.user={id:'owner-a'};
  assert.equal(ctx.MTG.localMatchSummary().count,0);
  assert.equal(ctx.MTG.localMatchCSV().trim().split('\r\n').length,1);
  ctx.MTGAccount.user=null;
  ctx.MTG.clearLocalMatchHistory();
  assert.equal(ctx.MTG.localMatchSummary().count,0);
});

test('Deck Doctor one-card variants use legal color identities and pass the same 100-card importer', async()=>{
  const {proposeSwap,variant,swapPool}=await import('../src/field/swaps.js');
  const {loadEngine}=await import('./helpers/load-engine.mjs');
  const U=loadEngine();
  for(const [color,name] of swapPool) {
    assert.ok(U.DEFS[name],name);
    assert.equal([...U.cardColorIdentity(U.DEFS[name])].join(''),color,name);
  }
  for(const deck of decks) {
    const raw=lists[deck.id];
    const library=raw.library.map(n=>cards[n]), all=[...library,...raw.leaders.map(n=>cards[n])];
    const original=library.map(c=>c.name);
    const list={...deck,library,all};
    const swap=proposeSwap(list,examine(list));
    assert.ok(swap,deck.name);
    assert.ok(!deck.leaders.includes(swap.out) && !deck.keys.includes(swap.out),deck.name);
    assert.ok([...U.cardColorIdentity(U.DEFS[swap.add])].every(c=>deck.identity.includes(c)),deck.name);
    const rawGuide=read('decks/'+deck.slug+'/index.html');
    const text=rawGuide.match(/<pre>([^<]+)<\/pre>/)[1].replaceAll('&#39;',"'").replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
    const sample=U.importCommanderDeck(text,{name:'Guide list',register:false});
    assert.ok(sample.ok,deck.name+' guide / '+sample.errors?.[0]?.message);
    const checked=U.importCommanderDeck(variant(list,swap),{name:'Alternate list',register:false});
    assert.ok(checked.ok,deck.name+' / '+swap.add+' / '+checked.errors?.[0]?.message);
    assert.deepEqual(library.map(c=>c.name),original);
  }
});
