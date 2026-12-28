import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import '../src/modules/daily-decks.js';
import '../src/deck-compass-index.js';
import '../src/modules/quick-match.js';
import '../src/modules/table-replay.js';

const U=globalThis.MTG;
const base=new URL('../assets/menu/pods/',import.meta.url);
const file=id=>String(id).padStart(2,'0')+'.json';
const source=id=>JSON.parse(readFileSync(new URL(file(id),base),'utf8'));

test('each printed deck is in exactly one complete, public, playable match',async t=>{
  assert.ok(!U.DEFS && !U.DECKS);
  const seen=new Set();
  const downloads=[];
  const count=U.DAILY_DECKS.length/4;
  assert.ok(Number.isInteger(count));
  assert.deepEqual(readdirSync(base).filter(f=>f.endsWith('.json')).sort(),Array.from({length:count},(_,i)=>file(i+1)));
  t.mock.method(globalThis,'fetch',async url=>{
    downloads.push(url);
    const body=readFileSync(new URL('../'+url,import.meta.url),'utf8');
    return {ok:true,json:async()=>JSON.parse(body)};
  });
  for (let pod=1;pod<=count;pod++) {
    const raw=source(pod);
    assert.deepEqual(Object.keys(raw).sort(),['art','cards','code','frames','pod','seats','version','winner']);
    assert.equal(raw.pod,pod);
    assert.equal(raw.version,2);
    const replay=U.decodeTableReplay(raw);
    const names=U.DAILY_DECKS.slice(pod*4-4,pod*4).map(row=>row[0]);
    const printed=raw.seats.map(id=>U.DAILY_DECKS[id][0]);
    assert.deepEqual([...printed].sort(),[...names].sort());
    assert.ok(replay.frames.length>=2 && replay.frames.length<200);
    assert.equal(replay.frames.at(-1).seats[replay.winner].out,false);
    const used=new Set();
    replay.frames.forEach(({turn,seats},i)=>{
      const frame=raw.frames[i];
      assert.deepEqual(Object.keys(frame).sort(),['active','rows','turn']);
      assert.equal(turn,i+1);
      assert.deepEqual(seats.map(seat=>seat.name),printed);
      assert.equal(seats.filter(seat=>seat.active).length,1);
      for (const [j,seat] of seats.entries()) {
        const row=frame.rows[j];
        assert.equal(row.length,7);
        assert.equal(seat.change,seat.life-(i ? replay.frames[i-1].seats[j].life : 40));
        assert.equal(seat.power,seat.army.reduce((n,c)=>n+(c.tapped?0:c.power),0));
        row[5].forEach(id=>used.add(id));
        for (const [k,damage] of row[6].entries()) {
          const [owner,amount,slot]=damage;
          const name=seats[owner].commanders[slot];
          assert.ok(name);
          assert.deepEqual(seat.incoming[k],{owner,total:amount,parts:[{name,amount}]});
        }
      }
    });
    assert.equal(used.size,raw.cards.length);
    const publicCards=new Set(raw.cards.map(row=>row[0]));
    for (const [name,path] of Object.entries(raw.art)) {
      assert.ok(publicCards.has(name));
      assert.ok(existsSync(new URL('../../cards/'+path+'.webp',base)),name);
    }
    for (const name of names) {
      assert.equal(U.exhibitionPod(name),pod);
      assert.ok(!seen.has(name)); seen.add(name);
      const selection=await U.loadDeckReplay(name);
      assert.equal(selection.pod,pod);
      assert.ok(selection.fromDeck && selection.start<selection.frames.length-1);
      const seat=selection.frames[selection.start].seats[selection.focus];
      assert.equal(seat.name,name);
      assert.ok(!seat.out);
      const next=U.decodeQuickMatch(U.exhibitionCode(selection,selection.focus));
      assert.equal(next.deck,name);
      assert.equal(next.seed,U.decodeQuickMatch(raw.code).seed);
      assert.deepEqual([...next.aiDecks].sort(),names.filter(other=>other!==name).sort());
    }
    assert.equal(downloads.length,pod);
    assert.equal(downloads.at(-1),'./assets/menu/pods/'+file(pod));
  }
  assert.equal(seen.size,U.DAILY_DECKS.length);
  assert.ok(!U.DEFS && !U.DECKS);
});

test('partner damage stays separate, and alternate victories can leave other seats alive',()=>{
  const raw=source(5);
  const owner=raw.seats.indexOf(U.DAILY_DECKS.findIndex(row=>row[0]==='Turtle Power'));
  const target=(owner+1)%4;
  raw.frames.at(-1).rows.forEach(row=>{row[1]=0;});
  raw.frames.at(-1).rows[target][6]=[[owner,14,0],[owner,8,1]];
  const replay=U.decodeTableReplay(raw);
  const seats=replay.frames.at(-1).seats;
  const incoming=seats[target].incoming;
  assert.deepEqual(incoming.map(r=>r.total),[14,8]);
  assert.deepEqual(incoming.map(r=>r.parts[0].name),seats[owner].commanders);
  assert.equal(seats.filter(s=>!s.out).length,4);
  raw.frames.at(-1).rows[raw.winner][1]=1;
  assert.throws(()=>U.decodeTableReplay(raw),/Invalid table replay/);
});

test('invalid slots, mixed tables and remote assets cannot open a recorded game',async()=>{
  const data=source(5);
  const replay=U.decodeTableReplay(data);
  const single=replay.frames[0].seats.findIndex(s=>s.commanders.length===1);
  assert.ok(single>=0);
  for (const mutate of [
    x=>x.pod=1,
    x=>x.code='1.1.123.1.2.3.4',
    x=>x.seats[2]=x.seats[3],
    x=>x.frames[0].rows[0][6]=[[single,3,1]],
    x=>x.frames[0].rows[0][6]=[[single,3,0],[single,1,0]],
    x=>x.frames[0].rows[0][6]=[[single,3]],
    x=>x.art[x.cards[0][0]]='https://invalid.example',
  ]) {
    const sample=structuredClone(data);
    mutate(sample);
    assert.throws(()=>U.decodeTableReplay(sample),/Invalid table replay/);
  }
  assert.equal(U.exhibitionPod('Private import'),null);
  await assert.rejects(U.loadDeckReplay('Private import'),/Invalid table replay/);
  assert.throws(()=>U.exhibitionCode(replay,5),/Invalid table replay/);
});

test('a turn link resolves only to a known public game, player and panel',async t=>{
  const downloads=[];
  t.mock.method(globalThis,'fetch',async url=>{
    downloads.push(url);
    return {ok:true,json:async()=>JSON.parse(readFileSync(new URL('../'+url,import.meta.url),'utf8'))};
  });
  const example=await U.loadTableReplay();
  const game=await U.loadDeckReplay('Turtle Power');
  for (const replay of [game,example]) {
    assert.equal(U.replayLinkValue({...replay,session:true},2,3,'lands','incoming'),null);
    for (let seat=0;seat<4;seat++) {
      const value=U.replayLinkValue(replay,9,seat,'power','outgoing');
      const linked=await U.loadReplayLink(value);
      assert.equal(linked.code,replay.code);
      assert.equal(linked.start,9);
      assert.equal(linked.focus,seat);
      assert.equal(linked.metric,'power');
      assert.equal(linked.panel,'outgoing');
      assert.equal(linked.fromDeck,false);
    }
  }
  const before=downloads.length;
  for (const bad of ['1.5.0.17.life.army','1.5.2.0.life.army','1.5.201.17.life.army',
    '1.5.34.17.life.hidden','1.5.2.17.hand.army','1.99.13.17.life.army','../secret','1.5.2.17.life.army?room=private']) {
    await assert.rejects(U.loadReplayLink(bad),/Invalid table replay/);
  }
  assert.equal(downloads.length,before);
});
