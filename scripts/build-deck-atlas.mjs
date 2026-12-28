// Generate the small index used by the optional public deck map. Cards
// unique to one library cannot link two lists and need not be published.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {loadStartupEngine} from '../tests/helpers/load-engine.mjs';

export function deckAtlasData(U) {
  const frequency=new Map();
  const lists=U.DAILY_DECKS.map(([name])=>{
    const deck=U.DECKS[name];
    assert.ok(deck && !deck.custom,name);
    const leaders=U.defaultCommanders(deck,U.DEFS);
    const names=new Set();
    for(const card of deck.cards) {
      if(card.n<=Number(leaders.includes(card.name))) continue;
      const def=U.DEFS[card.name];
      if(!def.types.includes('Land')) names.add(def.oracleCanonicalName || card.name);
    }
    for(const key of names) frequency.set(key,(frequency.get(key)||0)+1);
    return names;
  });
  const repeated=[...frequency].filter(([,n])=>n>1).map(([name])=>name).sort();
  const id=new Map(repeated.map((name,i)=>[name,i]));
  const cards=repeated.map(name=>{
    const image=U.cardImageURL(name,'art');
    const file=/^\.\/assets\/cards\/(?:art\/)?([a-z0-9-]+)\.webp$/.exec(image)?.[1];
    if (!file) return [name,null];
    const full=new URL('../assets/cards/'+file+'.webp',import.meta.url);
    if (!existsSync(full)) return [name,null];
    return [name,file];
  });
  return {version:1,cards,decks:lists.map((set,i)=>[U.DAILY_DECKS[i][0],set.size,
    [...set].filter(name=>id.has(name)).map(name=>id.get(name)).sort((a,b)=>a-b)])};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const file=new URL('../assets/menu/atlas.json',import.meta.url);
  const data=deckAtlasData(loadStartupEngine().MTG);
  const text=JSON.stringify(data)+'\n';
  if(process.argv.includes('--check')) assert.equal(readFileSync(file,'utf8').replaceAll('\r\n','\n'),text);
  else writeFileSync(file,text);
  console.log(data.decks.length+' decks · '+data.cards.length+' shared card names · '+data.cards.filter(c=>c[1]).length+
    ' full-size images · '+Buffer.byteLength(text)+' bytes');
}
