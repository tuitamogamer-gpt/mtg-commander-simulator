import test from 'node:test';
import assert from 'node:assert/strict';
import {loadStartupEngine} from './helpers/load-engine.mjs';

const {MTG:M}=loadStartupEngine();

function table(){
  const g=new M.Game({seed:1209,paced:false}),questions=[];
  let selection;
  const create=name=>g.addPlayer(name,{},{
    async decide(game,q){
      if(q.aiHint?.kind==='attackDestination'){
        questions.push({name,targets:q.options.map(o=>o.target)});
        const choice=q.options.find(o=>o.target===selection);
        assert.ok(choice,'the selected defender is legal');
        return choice.key;
      }
      return q.options?.[0]?.key;
    }
  },false);
  const pilot=create('Pilot'),owner=create('Owner'),third=create('Third');
  g.turnPlayer=pilot;g.turnNo=5;g.phase='combat';g.combat={attackers:[],defenders:new Map()};
  function place(player,zone,types=['Creature']){
    const c=new M.CardInst({name:'Fixture '+types[0],types,super:[],subtypes:[],cost:'{2}',power:'2',toughness:'2'},player);
    c.zone=zone;
    if(zone==='battlefield')g.battlefield.push(c);
    else player[zone].push(c);
    return c;
  }
  const walker=place(owner,'battlefield',['Planeswalker']);
  walker.counters.loyalty=3;
  const ownWalker=place(pilot,'battlefield',['Planeswalker']);
  ownWalker.counters.loyalty=3;
  const battle=place(pilot,'battlefield',['Battle']);
  battle.protector=third;battle.counters.defense=5;
  g.recalc();
  return {g,pilot,owner,third,walker,battle,place,questions,select:c=>{selection=c;}};
}

// CR 508.4. Before a stolen creature enters it is still in its owner's
// graveyard. The controller it will have on entry chooses a defender.
for(const target of ['owner','walker','battle']){
  test('The returning attacker may attack the '+target+' even if it was owned by the defending player',async()=>{
    const f=table(),{g,pilot,owner,third,walker,battle,place,questions}=f;
    const card=place(owner,'graveyard');
    f.select(f[target]);
    await g.putPermanentOntoBattlefield(card,pilot,{tapped:true,
      chooseAttacking:(game,c)=>game.chooseAttackingDestination(pilot,null,c,'Return attacker')});
    assert.equal(questions.length,1);
    const q=questions[0];
    assert.equal(q.name,pilot.name);
    assert.equal(q.targets.length,4);
    for(const allowed of [owner,third,walker,battle])assert.ok(q.targets.includes(allowed));
    assert.ok(card.attacking===f[target]&&card.ctrl===pilot&&card.tapped&&card.owner===owner);
    assert.ok(g.combat.attackers.includes(card));
  });
}

test('Changing an existing attacker’s destination retains its current controller as the attacking player',async()=>{
  const {g,pilot,owner,third,place,questions,select}=table();
  const card=place(pilot,'battlefield');
  card.attacking=owner;g.combat.attackers.push(card);g.recalc();
  select(owner);
  const target=await g.chooseAttackingDestination(third,null,card,'Choose a new defender');
  assert.ok(target===owner);assert.equal(questions[0].name,third.name);
  assert.ok(!questions[0].targets.includes(pilot)&&questions[0].targets.includes(third));
});
