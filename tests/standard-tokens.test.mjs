import assert from 'node:assert/strict';
import test from 'node:test';
import {loadEngine} from './helpers/load-engine.mjs';
import {put,settle} from './helpers/oracle-v8-fixtures.mjs';

const M=loadEngine();
await M.ensureFullCatalog();
M.installStandardCards();

function duel() {
  const g=new M.Game({seed:29,format:'standard',paced:false});
  const answers={explore:'top',target:null};
  const controller={async decide(game,q) {
    if(q.type==='priority')return {kind:'pass'};
    if(q.type==='chooseTargets'){
      const target=answers.target || q.quickTarget;
      return target && q.candidates.includes(target)?[target]:q.candidates.slice(0,q.min??1);
    }
    if(q.type==='chooseOption')return q.aiHint?.kind==='explore'?answers.explore:
      q.options.find(o=>o.key==='yes')?.key??q.options[0]?.key;
    if(q.type==='chooseCards')return q.from.slice(0,q.min||1);
    if(q.type==='orderTriggers')return q.triggers;
    if(q.type==='scry')return {top:q.cards,bottom:[]};
    if(q.type==='chooseX')return q.min||0;
    throw Error('Unexpected decision '+q.type);
  }};
  const [a,b]=['A','B'].map(name=>g.addPlayer(name,{name,format:'standard',cards:[]},controller,false));
  g.turnPlayer=a;g.phase='main1';g.step='main';g.turnNo=3;
  g.priorityRound=async()=>{};
  g.revealToHuman=async()=>{};
  g.reviewGlobalEffectWithHuman=async()=>{};
  const card=(name,p=a,zone='battlefield')=>put(M,g,p,name,zone);
  for(const p of [a,b])for(let i=0;i<8;i++)card('Forest',p,'library');
  function mana(p,n) {for(const color of 'WUBRGC')p.pool[color]=n;}
  function tokens(sub,p=a) {return g.bf().filter(c=>c.isToken&&c.hasSub(sub)&&c.ctrl===p);}
  const action=(c,p=a)=>g.activatableList(p).find(row=>row.card===c&&!row.manaAbility);
  async function cast(name,options={}) {
    assert.ok(M.STANDARD_CATALOG.legal.includes(name),name);
    const c=card(name,a,'hand');
    mana(a,8);
    assert.equal(await g.castSpell(a,c,{from:'hand',...options}),true,name);
    await settle(g);
    return c;
  }
  async function use(c,p=a) {
    const entry=action(c,p);
    assert.ok(entry,c.name+' must be activatable');
    assert.notEqual(entry.ability?.label,'Oracle ability');
    assert.equal(await g.activateAbility(p,entry),true);
    await settle(g);
  }
  return {g,a,b,answers,card,cast,mana,tokens,action,use};
}

for(const name of ['Spyglass Siren','Waterwind Scout',"Cartographer's Companion",'Sentinel of the Nameless City']){
  test(name+' produces a Map that can immediately pay one, tap and sacrifice to explore',async()=>{
    const {g,a,cast,tokens,action,mana,use}=duel();
    const explorer=await cast(name);
    const [map]=tokens('Map');
    assert.ok(map?.is('Artifact'));
    assert.equal(map.name,'Map Token');
    assert.match(map.def.oracle,/explores/);
    mana(a,0);
    assert.equal(action(map),undefined);
    a.pool.C=1;
    const top=a.library.at(-1);
    const entry=action(map);
    assert.ok(entry?.ability.sorcery);
    const {tap,sacSelf,mana:price}=entry.ability.cost;
    assert.deepEqual({price,tap,sacSelf},{price:'{1}',tap:true,sacSelf:true});
    assert.equal(entry.ability.targets[0].aiHint.goal,'buff');
    await use(map);
    assert.equal(a.pool.C,0);
    assert.equal(map.zone,'ceased');
    assert.equal(top.zone,'hand');
    assert.equal(explorer.counters['+1/+1']||0,0);
    assert.equal(g.bf().includes(map),false);
  });
}

test('Map needs an untapped source, own creature, main phase, empty stack and active player',async()=>{
  const {g,a,b,card,tokens,action,cast}=duel();
  const explorer=await cast('Spyglass Siren');
  const [map]=tokens('Map');
  card('Llanowar Elves',b);
  assert.deepEqual([...g.legalTargets(action(map).ability.targets[0],map,a)],[explorer]);
  g.turnPlayer=b;assert.equal(action(map),undefined);
  g.turnPlayer=a;g.phase='combat';assert.equal(action(map),undefined);
  g.phase='main2';assert.ok(action(map));
  g.tap(map);assert.equal(action(map),undefined);
  g.untap(map);assert.ok(action(map));
  const instant=card('Shock',a,'hand');
  assert.ok(await g.castSpell(a,instant,{from:'hand',quickTargets:[b]}));
  assert.equal(action(map),undefined);
  await settle(g);
  assert.ok(action(map));
  await g.move(explorer,'graveyard');
  assert.equal(action(map),undefined);
});

for(const choice of ['top','gy','empty','removed']){
  test('Map explores with '+choice+' and respects the target at resolution',async()=>{
    const {g,a,cast,card,tokens,action,answers}=duel();
    const explorer=await cast('Spyglass Siren'),[map]=tokens('Map');
    if(choice==='empty')a.library.length=0;
    const top=choice==='empty'?null:card('Shock',a,'library');
    answers.explore=choice==='gy'?'gy':'top';
    assert.ok(await g.activateAbility(a,action(map)));
    assert.equal(map.zone,'ceased');
    assert.equal(g.stack.length,1);
    assert.equal(explorer.counters['+1/+1']||0,0);
    if(choice==='removed')await g.move(explorer,'graveyard');
    await settle(g);
    assert.equal(explorer.counters['+1/+1']||0,choice==='removed'?0:1);
    if(top)assert.equal(top.zone,choice==='gy'?'graveyard':'library');
  });
}

test('Fanatical Offering, Restless Anchorage and inline producers share the same Map ability',async()=>{
  for(const source of ['Fanatical Offering','Restless Anchorage','Get Lost','Brackish Blunder','Worldwalker Helm','Kellan, Daring Traveler // Journey On']){
    const {g,a,b,card,cast,mana,action,tokens,use,answers}=duel();
    card('Llanowar Elves');
    mana(a,8);
    let expected=1;
    if(source==='Restless Anchorage'){
      const land=card(source);
      await use(land);
      assert.ok(land.is('Creature'));
      await g.emit('attacks',{card:land,player:a,defender:b});
      await settle(g);
    } else if(source==='Get Lost'||source==='Brackish Blunder'){
      const target=card('Llanowar Elves',source==='Get Lost'?a:b);
      answers.target=target;
      g.tap(target);
      await cast(source,{quickTargets:[target]});
      assert.notEqual(target.zone,'battlefield');
      answers.target=null;
      if(source==='Get Lost')expected=2;
    }else if(source==='Worldwalker Helm'){
      await cast(source);
      await g.makeTokens(M.TOKENS.clue,a);
      await settle(g);
    }else if(source.startsWith('Kellan')){
      await cast(source,{alt:{adventure:true}});
    }else{
      card('Llanowar Elves');
      await cast(source);
    }
    const maps=tokens('Map');
    assert.equal(maps.length,expected,source);
    for(const map of maps)assert.equal(action(map)?.ability.run,M.TOKENS.map.abilities[0].run,source);
    const top=a.library.at(-1);
    await use(maps[0]);
    assert.equal(top.zone,'hand',source);
  }
});

test('standard Clue, Food and Treasure are readable and can be used from their own card',async()=>{
  const {g,a,cast,tokens,use,mana}=duel();
  await cast('Novice Inspector');
  const [clue]=tokens('Clue');
  assert.match(clue.def.oracle,/Draw a card/);
  const top=a.library.at(-1);
  g.tap(clue);
  await use(clue);
  assert.equal(top.zone,'hand');
  assert.equal(clue.zone,'ceased');
  await cast('Bakersbane Duo');
  const [food]=tokens('Food');
  assert.match(food.def.oracle,/3 life/);
  const life=a.life;
  await use(food);
  assert.equal(a.life,life+3);
  assert.equal(food.zone,'ceased');
  const pirate=await cast('Greedy Freebooter');
  await g.destroy(pirate);
  await settle(g);
  const [treasure]=tokens('Treasure');
  assert.match(treasure.def.oracle,/any color/);
  mana(a,0);
  for(const color of 'WUBRG')assert.ok(g.canPayMana(a,M.parseCost('{'+color+'}')));
  const option=g.activatableList(a).find(e=>e.card===treasure&&e.manaAbility);
  assert.ok(option);
  assert.ok(await g.activateAbility(a,option));
  assert.equal(treasure.zone,'ceased');
  assert.equal(Object.values(a.pool).reduce((x,y)=>x+y,0),1);
});

test('Lander, Mutagen and Mercenary have named activations and pay the correct costs',async()=>{
  const {g,a,cast,tokens,action,use}=duel();
  const rover=await cast('Beamsaw Prospector');
  await g.destroy(rover);await settle(g);
  const [lander]=tokens('Lander');
  assert.match(action(lander).ability.label,/basic land/i);
  await use(lander);
  assert.ok(g.bf().some(c=>c.name==='Forest'&&c.tapped));
  assert.equal(lander.zone,'ceased');
  const frog=await cast('Genghis Frog');
  const [mutagen]=tokens('Mutagen');
  assert.match(action(mutagen).ability.label,/counter/);
  await use(mutagen);
  assert.equal(frog.counters['+1/+1'],1);
  assert.equal(mutagen.zone,'ceased');
  const rat=await cast('Nezumi Linkbreaker');
  await g.destroy(rat);await settle(g);
  const [mercenary]=tokens('Mercenary');
  assert.equal(action(mercenary),undefined);
  mercenary.sick=false;
  assert.match(action(mercenary).ability.label,/\+1\/\+0/);
  const power=frog.power;
  await use(mercenary);
  assert.equal(mercenary.tapped,true);
  assert.equal(frog.power,power+1);
});

test('Soul Tether and Aerid Konstrari both produce red-green Heartwood mana tokens',async()=>{
  const {g,a,cast,tokens,mana}=duel();
  const prodigy=await cast('Woodwork Prodigy // Soul Tether');
  await g.emit('upkeep',{player:a});
  await settle(g);
  const option=g.castableList(a).find(row=>row.card.meta?.preparedBy===prodigy.iid);
  assert.ok(option);
  assert.ok(await g.castSpell(a,option.card,option));
  await settle(g);
  await cast('Aerid Konstrari');
  const woods=tokens('Heartwood');
  assert.equal(woods.length,2);
  mana(a,0);
  for(const wood of woods){
    assert.equal(wood.name,'Heartwood Token');
    assert.equal([...wood.colors].sort().join(''),'GR');
    const entry=g.activatableList(a).find(e=>e.card===wood&&e.manaAbility);
    assert.ok(entry);
    assert.ok(await g.activateAbility(a,entry));
    assert.ok(wood.tapped);
  }
  assert.equal(a.pool.R+a.pool.G,2);
});

test("Dragonbroods' Relic gives Reliquary Dragon all five colors, flying and lifelink on entry damage",async()=>{
  const {a,b,cast,tokens,use,answers}=duel();
  const relic=await cast("Dragonbroods' Relic");
  const life=a.life,enemyLife=b.life;
  answers.target=b;
  await use(relic);
  const [dragon]=tokens('Dragon');
  assert.equal(dragon.name,'Reliquary Dragon');
  assert.equal([...dragon.colors].sort().join(''),'BGRUW');
  assert.ok(dragon.kw('flying')&&dragon.kw('lifelink'));
  assert.equal(b.life,enemyLife-3);
  assert.equal(a.life,life+3);
});
