import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { loadStartupEngine } from './helpers/load-engine.mjs';
import { compassIndex } from '../scripts/build-deck-compass.mjs';
import '../src/modules/daily-decks.js';
import '../src/deck-compass-index.js';
import '../src/modules/deck-compass.js';

const {compassResults: find, toggleCompassColor: toggle} = globalThis.MTG;

test('the public index agrees with every built-in deck, including partners and colorless commanders', () => {
  const {MTG: U} = loadStartupEngine();
  assert.equal(readFileSync(new URL('../src/deck-compass-index.js', import.meta.url), 'utf8').replaceAll('\r\n','\n'),
    compassIndex(U), 'Regenerate with node scripts/build-deck-compass.mjs');
  assert.deepEqual(find().map(row => row.name).sort(), Object.keys(U.DECKS).sort());
  for (const row of find()) {
    assert.ok(existsSync(new URL('../' + row.art, import.meta.url)), row.name);
    const deck = U.DECKS[row.name];
    const commanders = U.defaultCommanders(deck, U.DEFS);
    assert.equal(row.leaders, commanders.join(' + '), row.name);
    const portraits = row.portraits || [row.art];
    assert.deepEqual(portraits, Array.from(commanders,leader=>U.cardImageURL(leader,'art')),row.name);
    for (const [index,portrait] of portraits.entries()) {
      const front=portrait.replace('/art/','/');
      assert.equal(front,U.cardImageURL(commanders[index]),row.name);
      for (const file of [portrait,front]) assert.ok(existsSync(new URL('../'+file,import.meta.url)),file);
    }
    assert.equal([...row.identity].sort().join(''), [...U.DECK_META[row.name].colors].sort().join('') || 'C', row.name);
    const curve = U.deckManaCurve(deck);
    assert.equal(row.lands, curve.lands, row.name);
    assert.deepEqual(row.curve,Array.from(curve.bins),row.name);
    assert.equal(row.average,Number(curve.average.toFixed(2)),row.name);
    const {library,lands,odds}=row.opening;
    assert.equal(library,100-commanders.length,row.name);
    assert.equal(lands,row.lands-commanders.filter(name=>U.DEFS[name].types.includes('Land')).length,row.name);
    assert.equal(odds[1],Number((U.openingLandOdds(library,lands)*100).toFixed(1)),row.name);
    // Independent draw-by-draw probabilities without replacement.
    let distribution=[1];
    for (let drawn=0;drawn<7;drawn++) {
      const next=Array(drawn+2).fill(0);
      distribution.forEach((p,k)=>{
        const land=(lands-k)/(library-drawn);
        next[k+1]+=p*land;
        next[k]+=p*(1-land);
      });
      distribution=next;
    }
    const percent=(from,to)=>Number((100*distribution.slice(from,to).reduce((s,p)=>s+p,0)).toFixed(1));
    assert.deepEqual(odds,[percent(0,2),percent(2,5),percent(5,8)],row.name);
    assert.equal(row.cheap, curve.bins[0]+curve.bins[1]+curve.bins[2], row.name);
    assert.equal(row.heavy, curve.bins[6]+curve.bins[7], row.name);
  }
});

test('every subset of colors can be included or matched exactly and toggled back off', () => {
  const rows = find();
  for (let mask=0; mask<32; mask++) {
    const mana = [...'WUBRG'].filter((_,i) => mask & (1 << i)).join('');
    const active = [...mana].reverse().reduce(toggle, '');
    assert.equal(active, mana);
    assert.equal([...mana].reduce(toggle, active), '');
    for (const exact of [true, false]) {
      const expected = rows.filter(row => mana && exact ? row.identity === mana : [...mana].every(c => row.identity.includes(c)));
      assert.deepEqual(find({mana,exact}).map(row => row.name).sort(), expected.map(row => row.name).sort(), mana);
    }
  }
  const colorless = toggle('RU','C');
  assert.equal(colorless, 'C');
  assert.equal(toggle(colorless,'C'), '');
  assert.equal(toggle(colorless,'W'), 'W');
  assert.ok(find({mana:'C'}).length);
  assert.ok(find({mana:'C'}).every(r => r.identity === 'C'));
});

test('composition sorting uses the full list and composes with experience, color, text and favorites', () => {
  const sample = find({search:'stella lee'})[0];
  assert.equal(sample.name,'Quick Draw');
  assert.equal(sample.spells,30);
  assert.equal(find({search:'clavileno'})[0].name, 'Blood Rites');
  assert.equal(find({search:'leonardo michelangelo'})[0].name,'Turtle Power');
  assert.equal(find({search:'stella',level:'Approachable'}).length,0);
  const favorites = new Set(['Quick Draw','Elven Council','Private list']);
  assert.deepEqual(find({starred:true,mana:'UR'},favorites).map(row => row.name),['Quick Draw']);
  assert.deepEqual(find({starred:true}),[]);
  for (const sort of ['artifacts','creatures','enchantments','spells','heavy','cheap']) {
    const rows = find({sort, level:'Intermediate',mana:'G'});
    assert.ok(rows.length > 1);
    assert.ok(rows.every((row, i) => row.level === 'Intermediate' && row.identity.includes('G') &&
      (!i || rows[i-1][sort] >= row[sort])));
  }
  assert.equal(find()[0].name, 'Draconic Destruction');
  assert.equal(globalThis.MTG.DEFS, undefined, 'the visitor does not need the engine');
});
