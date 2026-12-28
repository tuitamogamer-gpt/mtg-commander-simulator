import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import '../src/modules/daily-decks.js';
import '../src/deck-compass-index.js';
import '../src/modules/quick-match.js';
import '../src/modules/table-compass.js';
import '../src/modules/table-replay.js';

const U = globalThis.MTG;
const data = JSON.parse(readFileSync(new URL('../assets/menu/harbor-replay.json',import.meta.url),'utf8'));
const series = U.decodeTableReplay(data);

test('a cold visitor can explore the whole public game without a rules or card catalog',()=>{
  assert.ok(!U.DEFS && !U.DECKS);
  assert.deepEqual(Object.keys(data).sort(),['art','cards','code','frames','seats','version','winner']);
  const pod = U.decodeQuickMatch(series.code);
  const {frames,focus,start,winner,moments} = series;
  assert.equal(pod.ai,3);
  assert.equal(pod.seed,'90526');
  assert.equal(frames[0].seats[frames[0].viewer].name,pod.deck);
  assert.deepEqual(frames[0].seats.map(s=>s.name).sort(),[pod.deck,...pod.aiDecks].sort());
  assert.ok(frames.length>20 && start>0 && start<frames.length-1);
  assert.ok(frames[start].seats.every(s=>!s.out));
  assert.ok(frames[start].seats[focus].change<0);
  assert.ok(frames.at(-1).seats.every((s,i)=>s.out===(i!==winner)));
  assert.equal(frames[0].seats.findIndex(s=>s.active),frames[0].seats.findIndex(s=>s.lands>0),
    'report the player who just took the turn, even after turnPlayer has advanced');
  assert.equal(moments.find(([,label])=>label==='First elimination')[0],
    frames.findIndex(f=>f.seats.some(s=>s.out)));
  assert.equal(moments.at(-1)[0],frames.length-1);
});

test('every frame describes real changes, creature totals, damage and only bundled art',()=>{
  const {frames} = series;
  for (const [i,frame] of frames.entries()) {
    assert.deepEqual(Object.keys(data.frames[i]).sort(),['active','rows','turn']);
    assert.equal(frame.turn,i+1);
    assert.equal(frame.seats.filter(s=>s.active).length,1);
    for (const [j,s] of frame.seats.entries()) {
      assert.equal(s.change,s.life-(frames[i-1]?.seats[j].life??40));
      assert.ok(s.openLands<=s.lands);
      assert.equal(s.creatures,s.army.length);
      assert.equal(s.untapped,s.army.filter(c=>!c.tapped).length);
      assert.equal(s.power,s.army.reduce((n,c)=>n+(c.tapped?0:c.power),0));
      for (const dmg of s.incoming) {
        assert.ok(U.tableCompassDamage(frame,dmg.owner,true).some(r=>r.other===j && r.total===dmg.total));
      }
      for (const image of [s.portrait,...s.army.map(c=>c.image).filter(Boolean)]) {
        assert.ok(existsSync(new URL('../'+image, import.meta.url)),image);
      }
    }
  }
  assert.doesNotMatch(JSON.stringify(data),/"(?:hand|library|graveyard|stack|log|iid|user|email|decklist)"\s*:/i);
});

test('invalid lineups, art paths and malformed frame references fail closed',()=>{
  for (const breakFile of [
    d=>d.version++, d=>d.code='1.1.42.1.2', d=>d.seats[0]=d.seats[1], d=>d.winner=99,
    d=>d.frames.length=1, d=>d.frames[1].turn=3, d=>d.frames[0].active=4,
    d=>d.frames[0].rows[0][4]=500, d=>d.frames[0].rows[0][5].push(7000),
    d=>d.frames[0].rows[1][6].push([9,21]), d=>d.cards[0][4]=[''],
    d=>d.art[d.cards[0][0]]='../../secret', d=>d.art[d.cards[0][0]]='https://example.org/asset',
    d=>d.frames.at(-1).rows[d.winner][1]=1,
  ]) {
    const copy=structuredClone(data);
    breakFile(copy);
    assert.throws(()=>U.decodeTableReplay(copy),/Invalid table replay/);
  }
});
