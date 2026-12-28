import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {loadStartupEngine} from './helpers/load-engine.mjs';
import {deckAtlasData} from '../scripts/build-deck-atlas.mjs';
import '../src/modules/daily-decks.js';
import '../src/deck-compass-index.js';
import '../src/modules/quick-match.js';
import '../src/modules/deck-atlas.js';

const U=globalThis.MTG;
const raw=JSON.parse(readFileSync(new URL('../assets/menu/atlas.json',import.meta.url),'utf8'));
const index=U.decodeDeckAtlas(raw);

test('every nonland connection agrees with both printed libraries, including partner and double-faced commanders',()=>{
  const {MTG:engine}=loadStartupEngine();
  assert.equal(JSON.stringify(deckAtlasData(engine)),JSON.stringify(raw));
  const lists=new Map(), frequency=new Map();
  for(const {name,total} of index.decks) {
    const source=engine.DECKS[name];
    const leaders=engine.defaultCommanders(source,engine.DEFS);
    const expanded=source.cards.flatMap(row=>Array(row.n).fill(row.name));
    for(const leader of leaders){
      const at=expanded.indexOf(leader);
      assert.ok(at>=0);
      expanded.splice(at,1);
    }
    const names=new Set(expanded.filter(n=>!engine.DEFS[n].types.includes('Land'))
      .map(n=>engine.DEFS[n].oracleCanonicalName||n));
    assert.equal(names.size,total,name);
    for(const n of names)frequency.set(n,(frequency.get(n)||0)+1);
    lists.set(name,names);
  }
  assert.equal(index.cards.length,[...frequency.values()].filter(count=>count>=2).length);
  for(const card of index.cards) {
    assert.equal(frequency.get(card.name),card.frequency);
    assert.ok(existsSync(new URL('../'+card.src,import.meta.url)),card.name);
  }
  let pairs=0,empty=0;
  for(const base of index.decks) {
    const rows=index.neighbors(base.name);
    assert.equal(rows.length,index.decks.length-1);
    assert.equal(new Set(rows.map(r=>r.deck.name)).size,rows.length);
    assert.ok(rows.slice(0,6).every(r=>r.common.length>0));
    rows.forEach(({deck,common,weight},i)=>{
      if(i && rows[i-1].common.length===common.length)assert.ok(rows[i-1].weight>=weight);
      if(i)assert.ok(rows[i-1].common.length>=common.length);
      assert.notEqual(base,deck);
      if(base.id>=deck.id)return;
      const shared=[...lists.get(base.name)].filter(n=>lists.get(deck.name).has(n));
      assert.deepEqual(common.map(c=>c.name).sort(),shared.sort(),base.name+' and '+deck.name);
      for(let j=1;j<common.length;j++)assert.ok(common[j-1].frequency<=common[j].frequency);
      if(!shared.length)empty++;
      pairs++;
    });
  }
  assert.equal(pairs,index.decks.length*(index.decks.length-1)/2);
  assert.ok(empty>0);
  assert.ok(!U.DEFS && !U.DECKS);
});

test('an atlas table puts the selected pair first and fills the two closest other seats',()=>{
  for(const base of index.decks) {
    const near=index.neighbors(base.name);
    for(const {deck} of [near[0],near[1],near[94],near.at(-1)]) {
      const code=index.matchCode(base.name,deck.name,911);
      const result=U.decodeQuickMatch(code);
      assert.equal(result.deck,base.name);
      assert.equal(result.seed,'911');
      assert.equal(result.aiDecks[0],deck.name);
      assert.deepEqual(result.aiDecks.slice(1),near.filter(r=>r.deck!==deck).slice(0,2).map(r=>r.deck.name));
      assert.equal(new Set([result.deck,...result.aiDecks]).size,4);
    }
  }
  assert.throws(()=>index.matchCode('Quick Draw','Quick Draw',1));
  assert.throws(()=>index.matchCode('Private deck','Quick Draw',1));
  assert.throws(()=>index.matchCode('Quick Draw','Jeskai Striker',0));
});

test('comparison links contain only public names and a common card if a filter was chosen',()=>{
  const home='https://example.test/pod/?room=test&secret=internal&debug=yes#private';
  const [a,b]=['Quick Draw','Jeskai Striker'];
  const shared="Baral's Expertise";
  const url=new URL(U.atlasLink(index,home,a,b,shared));
  assert.equal(url.hash,'');
  assert.equal(url.pathname,'/pod/');
  assert.deepEqual([...url.searchParams],[['atlas',a],['compare',b],['shared',shared]]);
  assert.throws(()=>U.atlasLink(index,home,'Secret',b));
  assert.throws(()=>U.atlasLink(index,home,a,b,'Island'));
  assert.throws(()=>U.atlasLink(index,home,a,a));
});

test('bad atlas entries fail closed and a failed download can be retried',async t=>{
  for(const mutate of [
    x=>x.version=2,x=>x.decks.reverse(),x=>x.decks[0][2].push(-4),x=>x.decks[3][2].push(x.decks[3][2][0]),
    x=>x.cards[0][1]='../../unknown',x=>x.cards.at(-1)[1]='https://example.com',
    x=>x.cards[1][0]=x.cards[2][0],x=>x.cards.push(['Unused card',null]),
  ]) {
    const candidate=structuredClone(raw); mutate(candidate);
    assert.throws(()=>U.decodeDeckAtlas(candidate),/Invalid deck atlas/);
  }
  let requests=0;
  t.mock.method(globalThis,'fetch',async path=>{
    assert.equal(path,'./assets/menu/atlas.json');
    return {ok:++requests>1,json:async()=>raw};
  });
  await assert.rejects(U.loadDeckAtlas());
  const [one,two]=await Promise.all([U.loadDeckAtlas(),U.loadDeckAtlas()]);
  assert.equal(one,two);
  assert.equal(requests,2);
  assert.ok(!U.DEFS && !U.DECKS);
});
