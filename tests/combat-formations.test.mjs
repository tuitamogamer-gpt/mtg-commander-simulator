import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadStartupEngine} from './helpers/load-engine.mjs';
import {generateFormations} from '../scripts/build-combat-formations.mjs';

const url=new URL('../assets/menu/formations.json',import.meta.url);
const disk=()=>JSON.parse(readFileSync(url,'utf8'));
const {MTG:M,sandbox}=loadStartupEngine();

test('every practice block matches the engine, including group requirements and lethal damage in the first step',async()=>{
  const generated=await generateFormations(M);
  const puzzles=M.decodeFormations(disk());
  assert.deepEqual(JSON.parse(JSON.stringify(generated)),disk());
  assert.equal(puzzles.reduce((n,p)=>n+4**p.guards.length,0),272);
  assert.equal(puzzles.reduce((n,p)=>n+Object.keys(p.results).length,0),150);
  assert.deepEqual(puzzles.map(p=>Object.keys(p.results).filter(id=>{
    const [life,poison,cmd]=p.results[id].at(-1);
    return life>0 && poison<10 && cmd<21;
  })),['31','23','212','23','31','32','231','321'].map(id=>[id]));
  assert.equal(puzzles[2].results['210'],undefined,'one defender cannot block menace');
  assert.deepEqual(puzzles[3].results['00'],[[-4,0,0]]);
  assert.deepEqual(puzzles[3].results['23'],[[2,0,0],[2,0,0]]);
  const poison=puzzles[4].results['11'].at(-1);
  assert.ok(poison[0]>0 && poison[1]>=10);
  const lethal=puzzles[5].results['10'].at(-1);
  assert.ok(lethal[0]>0 && lethal[2]>=21);
  assert.deepEqual(puzzles[7].results['321'],[[4,0,17],[1,0,18]]);
});

test('missing blocks, malformed rows, non-local images and false surviving solutions fail validation',()=>{
  for (const mutate of [
    d=>d.version=2, d=>d.puzzles.pop(),
    d=>delete d.puzzles[0].results['02'],
    d=>d.puzzles[0].results['10']=[[1,0,0]],
    d=>d.puzzles[0].results['00']=[[1,0,0]],
    d=>d.puzzles[0].results['00']=[[0,2,0]],
    d=>d.puzzles[0].attackers[0].image='https://invalid.example/card.webp',
    d=>d.puzzles[1].guards[0].image='./assets/cards/../bad.webp',
    d=>d.puzzles[2].minimum[1]=1, d=>d.puzzles[2].legal[1].pop(),
    d=>d.puzzles[3].results['00'].push([-4,0,0]),
    d=>d.puzzles[7].results['321'].pop(),
    d=>d.puzzles[7].commander=3
  ]) {
    const d=disk(); mutate(d);
    assert.throws(()=>M.decodeFormations(d),/Invalid combat position/);
  }
});

test('a failed fetch can be retried and successful practice data is shared across openings',async()=>{
  let attempts=0;
  sandbox.fetch=async path=>{
    assert.equal(path,'./assets/menu/formations.json');
    return {ok:++attempts>1,json:async()=>disk()};
  };
  await assert.rejects(M.loadFormationPuzzles(),/Could not load/);
  const [a,b]=await Promise.all([M.loadFormationPuzzles(),M.loadFormationPuzzles()]);
  assert.equal(a,b);
  assert.equal(a.length,8);
  assert.equal(attempts,2);
  assert.equal(M.combatTrainingState(),null);
});
