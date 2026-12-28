import test from 'node:test';
import assert from 'node:assert/strict';
import {loadEngine} from './helpers/load-engine.mjs';

const M=loadEngine();
function field() {
  const g=new M.Game({seed:11086,paced:false});
  const a=g.addPlayer('Attacker',{name:'A'},null,true);
  const d=g.addPlayer('Defender',{name:'D'},null,true);
  g.turnPlayer=a;g.turnNo=30;g.phase='combat';
  const add=(name,owner,props={})=>{
    const card=new M.CardInst({name,cost:'',types:['Creature'],super:[],subtypes:[],kws:[],power:'2',
      toughness:'2',oracle:'',...props},owner);
    card.zone='battlefield';card.ctrl=owner;card.sick=false;g.battlefield.push(card);return card;
  };
  const attacker=add('Attacker',a),blocker=add('Blocker',d);
  add('Land',d,{types:['Land','Artifact'],super:['Snow'],subtypes:['Desert','Island']});
  g.recalc();
  attacker.attacking=d;
  return {g,a,d,attacker,blocker,add};
}

test('only active landwalk reads the defending lands, including special and ignored types',()=>{
  const {g,attacker,blocker}=field();
  const lands=g.lands;
  let queries=0;
  g.lands=function(...args){queries++;return lands.apply(this,args);};
  assert.equal(g.canBlock(blocker,attacker),true);
  assert.equal(queries,0);
  for (const kw of ['desertwalk','artifact landwalk','snow landwalk','snow islandwalk','islandwalk']) {
    attacker.cur.kw.add(kw);
    assert.equal(g.canBlock(blocker,attacker),false,kw);
    blocker.cur.oracleBlockLandwalkV15=[kw];
    assert.equal(g.canBlock(blocker,attacker),true,'ignored '+kw);
    blocker.cur.oracleBlockLandwalkV15=[];
    attacker.cur.kw.delete(kw);
  }
  assert.ok(queries>=5);
  attacker.cur.kw.add('snow plainswalk');
  assert.equal(g.canBlock(blocker,attacker),true,'a Snow Island does not have the Plains type');
});

test('one stable board can change controller, phasing and ability loss between block checks',()=>{
  const {g,a,d,attacker,blocker,add}=field();
  const source=add('Block rule',a,{sidarKondo:true});
  g.recalc();
  assert.equal(g.canBlock(blocker,attacker),false);
  source.phasedOut=true;
  assert.equal(g.canBlock(blocker,attacker),true);
  source.phasedOut=false;source.cur.abilitiesDisabled=true;
  assert.equal(g.canBlock(blocker,attacker),true);
  source.cur.abilitiesDisabled=false;source.ctrl=d;
  assert.equal(g.canBlock(blocker,attacker),true);
  source.ctrl=a;blocker.cur.kw.add('reach');
  assert.equal(g.canBlock(blocker,attacker),true);
  blocker.cur.kw.delete('reach');
  assert.equal(g.canBlock(blocker,attacker),false);
  const rule=add('Arbitrary restriction',d,{blockRestriction:(_g,b,_a,card)=>b.ctrl!==card.ctrl});
  g.recalc();
  blocker.cur.kw.add('reach');
  assert.equal(g.canBlock(blocker,attacker),false);
  rule.ctrl=a;
  assert.equal(g.canBlock(blocker,attacker),true);
});
