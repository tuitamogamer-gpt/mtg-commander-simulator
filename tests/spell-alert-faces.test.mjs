import test from 'node:test';
import assert from 'node:assert/strict';
import {loadStartupEngine} from './helpers/load-engine.mjs';

const engine=loadStartupEngine(), U=engine.MTG;
const json=value=>JSON.parse(JSON.stringify(value));
const face=(name,castOpts)=>U.spellAlertFace(U.DEFS[name],{castOpts});
const spell={kind:'spell',name:'Example spell'};

test('Swift End has the printed instant face in Solo and a Live targeting alert',()=>{
  const g=new U.Game({seed:17,paced:false,maxTurns:20});
  const p=g.addPlayer('You',{name:'Human deck'},null,false);
  const opp=g.addPlayer('Guest',{name:'Guest deck'},null,false);
  g.turnPlayer=opp;
  const card=face('Murderous Rider',{adventure:true});
  assert.ok(card?.oracle.startsWith('Destroy target creature or planeswalker.'));
  assert.equal(card.name,'Swift End');
  assert.deepEqual([...card.types],['Instant']);
  assert.deepEqual([...card.subtypes],['Adventure']);
  assert.equal(card.cost,'{1}{B}{B}');
  assert.equal(U.threatKind(card,[]).key,'destroy');
  assert.equal(face('Murderous Rider',{}),null);
  assert.equal(face('Murderous Rider',{faceDownCast:true,adventure:true}),null);
  const remote=U.completeOnlineDecision(g,{type:'threatAlert',spellFace:card,by:opp,source:'spell',targets:[p]},p,{legal:{}});
  assert.deepEqual(json(remote.ui.spellFace),json(card));
  assert.deepEqual(Object.keys(card).sort(),['cost','name','oracle','subtypes','types']);
});

test('the cast split half determines the alert even when both effects can target a spell',()=>{
  const name='Trial // Error';
  const trial=face(name,{splitHalf:'trial'}),error=face(name,{splitHalf:'error'});
  assert.equal(trial.name,'Trial');
  assert.equal(trial.cost,'{W}{U}');
  assert.match(trial.oracle,/return all/i);
  assert.doesNotMatch(trial.oracle,/counter target/i);
  assert.equal(U.threatKind(trial,[]).key,'bounce');
  assert.equal(error.name,'Error');
  assert.equal(error.cost,'{U}{B}');
  assert.match(error.oracle,/counter target/i);
  assert.doesNotMatch(error.oracle,/return all/i);
  assert.equal(U.threatKind(error,[spell]).key,'counter');
  assert.equal(face(name,{splitHalf:'missing'}),null);
});

test('reminder text and a stack target alone cannot describe the outcome',()=>{
  assert.equal(U.threatKind({oracle:'Copy target spell.'},[spell]).key,'target');
  assert.equal(U.threatKind({oracle:'Exile target spell.'},[spell]).key,'exile');
  assert.equal(U.threatKind({oracle:'Each opponent loses 3 life. (Shuffle this spell into its owner’s library.)'},[]).key,'tax');
  assert.equal(U.threatKind({oracle:'Put target spell on top of its owner’s library.'},[spell]).label,'Library');
  assert.equal(U.threatKind({oracle:'Return target spell to its owner’s hand.'},[spell]).key,'bounce');
});

function verifyCatalog(){
  let count=0;
  for(const def of Object.values(U.DEFS)){
    const options=[...(def.adventure?[{adventure:true}]:[]),
      ...(def.oracleSplit?.faces?.map(half=>({splitHalf:half.key}))||[])];
    for(const castOpts of options){
      const data=U.spellAlertFace(def,{castOpts});
      assert.ok(data?.name && data?.oracle && data.types?.length && data.cost,def.name);
      assert.ok(data.types.every(t=>typeof t==='string'),def.name);
      assert.ok(U.threatKind(data,[]).label,def.name);
      count++;
    }
  }
  return count;
}

test('both startup and full catalogs expose a printable name, text, type and cost for every supported face',()=>{
  const before=verifyCatalog();
  assert.ok(before>=60);
  engine.complete();
  assert.ok(verifyCatalog()>=Math.max(before,330));
  const combined=Object.values(U.DEFS).find(d=>d.oracleSplit?.faces && d.oracle?.includes('Fuse'));
  if(combined){
    const data=U.spellAlertFace(combined,{castOpts:{splitFuse:true}});
    assert.equal(data.name,combined.oracleSplit.faces.map(f=>f.name).join(' // '));
    assert.equal(data.cost,combined.oracleSplit.faces.map(f=>f.cost).join(''));
    assert.ok(data.oracle.includes('\n'));
  }
});
