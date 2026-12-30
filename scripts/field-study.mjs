import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {statsForBatch} from '../src/field/analysis.js';
import {href} from './field-layout.mjs';

export const conditions = 'Four balanced bots on Normal. Default commanders, shuffled turn order, standard commander damage, no diplomacy. A table turn is one player’s turn.';
export const limitNote = 'Only games with a winner before turn 200 count. Draws, incomplete games, bot fallbacks and engine errors are excluded.';

export function verifyStudy(data,decks) {
  assert.equal(data.length,45,'Every four-deck pod must be present.');
  assert.equal(new Set(decks.map(d=>d.name)).size,180,'Expected distinct lists.');
  const used=new Set();
  for (const [i,pod] of data.entries()) {
    assert.deepEqual(Object.keys(pod).sort(),['decks','results']);
    const {decks:names,results}=pod;
    assert.deepEqual(names,decks.slice(4*i,4*(i+1)).map(d=>d.name),'Check the roster of pod '+(i+1));
    assert.equal(results.length,20,'Incomplete pod '+(i+1));
    for (const [n,row] of results.entries()) {
      assert.equal(row.seed,450000+100*(i+1)+n);
      assert.ok(!used.has(row.seed));
      used.add(row.seed);
      if(row.error) {
        assert.deepEqual(row,{seed:row.seed,error:true});
        continue;
      }
      assert.deepEqual(Object.keys(row).sort(),['fallback','limited','seed','turns','winner']);
      assert.ok(names.includes(row.winner)||row.winner===null);
      assert.ok(Number.isSafeInteger(row.turns)&&row.turns>0);
      assert.equal(typeof row.limited,'boolean');
      assert.equal(typeof row.fallback,'boolean');
    }
    const wins=names.map(n=>statsForBatch(results,n).wins);
    assert.equal(wins.reduce((a,b)=>a+b,0),statsForBatch(results,names[0]).n);
  }
  const rows=data.flatMap(p=>p.results);
  return {sampleSize:rows.length,...statsForBatch(rows,'')};
}

export function tableLink(group,decks,game) {
  // Keep order even if the guide is for seat four. A different input order
  // can change the seeded sequence before the first card is drawn.
  const [deck,rival,second,third]=group.decks.map(name=>decks.find(d=>d.name===name).slug);
  const query=new URLSearchParams({deck,rival,second,third,games:game?1:group.results.length,seed:game?.seed ?? group.results[0].seed});
  return '/tools/benchmark/?'+query;
}

export function method(sample,decks) {
  if(!sample)return '';
  const {sampleSize,n,excluded,turns}=verifyStudy(sample,decks);
  return `<section id="method"><h2>How the deck guides were tested</h2>
    <p>We split 180 decks into 45 fixed groups of four in catalog order. Each group played 20 games, for ${sampleSize} attempts. ${conditions}</p>
    <p>${limitNote} Across all groups, ${n} counted and ${excluded} were excluded.${n?' The counted games lasted '+turns.toFixed(1)+' table turns on average.':''}</p>
    <p>Every deck meets the same three opponents in this sample. A win rate against one group cannot rank all 180 decks. Use the 95% Wilson interval to gauge uncertainty, then try other opponents.</p>
    <p>To repeat a sample, open a deck guide and choose <b>Load these 20 games</b>. Keep the order of the four lists, even if your deck appears later in the list. The tool shows each list in the results table. To repeat just one game, open the results in a guide and select its seed.</p>
    <p>The first seed is 450000 plus the group number multiplied by 100. Each game adds one. Results apply to the engine and card lists used for this release. Later versions can play differently.</p>
    <p>${href('/learn/commander-game-length/','Explore game lengths by deck and get the CSV')}</p>
    <p>${href('/assets/field/benchmark.json','Download all attempts (JSON)')} · ${href(tableLink(sample[0],decks),'Load group 1')}</p></section>`;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const data=JSON.parse(readFileSync(process.argv[2]||'output/field-benchmark/sample.json','utf8'));
  const decks=JSON.parse(readFileSync(new URL('../assets/field/index.json',import.meta.url)));
  const s=verifyStudy(data,decks);
  writeFileSync(new URL('./field-sample.json',import.meta.url),JSON.stringify(data)+'\n');
  console.log('Validated',s.sampleSize,'attempts,',s.n,'counted,',s.excluded,'excluded. Run build-field-guide.mjs.');
}
