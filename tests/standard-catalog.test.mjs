import assert from 'node:assert/strict';
import test from 'node:test';
import {loadEngine,loadStartupEngine} from './helpers/load-engine.mjs';
import {standardSnapshot,renderSnapshot} from '../scripts/refresh-standard.mjs';

const M=loadEngine();
await M.ensureFullCatalog();
const before=Object.keys(M.DEFS).length;
M.installStandardCards();

function duel() {
  const game=new M.Game({seed:44,paced:false,format:'standard'});
  const [a,b]=['A','B'].map(name=>{
    const p=game.addPlayer(name,{format:'standard',name,cards:[]},null,true);
    p.controller=new M.AIController(p,{style:'balanced',difficulty:'normal'});
    return p;
  });
  game.turnPlayer=a;
  game.turnNo=2;
  game.phase='main1';
  function card(name,p=a,zone='hand') {
    const c=new M.CardInst(M.DEFS[name],p);
    p[zone].push(c);
    c.zone=zone;
    return c;
  }
  return {game,a,b,card};
}

test('Standard extension loads once, without granting Commander import eligibility',()=>{
  const rows=Object.values(M.CARD_CATALOG).filter(c=>c.standardImportEligible);
  assert.equal(rows.length,283);
  assert.equal(Object.keys(M.DEFS).length,before+283);
  assert.equal(M.installStandardCards(),false);
  assert.equal(new Set(rows.map(c=>c.oracleId)).size,283);
  for(const row of rows){
    assert.equal(row.deckImportEligible,false,row.name);
    assert.equal(row.engineStatus,'standard-beta',row.name);
    assert.equal(M.resolveDeckCardName(row.name),row.name);
    const def=M.DEFS[row.name];
    assert.ok(def?.oracle&&def.trkNumber,row.name);
    assert.notEqual(row.semanticClass,'standard-partial',row.name);
    if (def.types.includes('Instant')||def.types.includes('Sorcery'))assert.equal(typeof def.resolve,'function',row.name);
    if (def.types.includes('Land'))assert.ok(def.mana,row.name);
  }
  const {legal,banned,missing}=M.STANDARD_CATALOG;
  assert.equal(new Set([...legal,...banned,...missing]).size,legal.length+banned.length+missing.length);
  assert.ok(legal.every(n=>M.DEFS[n]&&M.CARD_CATALOG[n]));
  assert.equal(Object.values(M.CARD_CATALOG).filter(c=>c.deckImportEligible).length,32274);
});

test('Standard resolves existing prints and matches every TRK number and Oracle ID to one printing',()=>{
  const images=M.StandardImages;
  const prints=images.missingPrints();
  assert.equal(prints.length,283);
  assert.equal(new Set(prints.map(p=>p.scryfallId)).size,prints.length);
  assert.equal(images.imageList().trim().split('\r\n').length,prints.length+1);
  for(const meta of prints){
    const file='TRK-'+meta.collectorNumber.padStart(3,'0')+'.jpg';
    assert.equal(images.resolve(file),meta.name);
    assert.equal(images.resolve(meta.oracleId+'.webp'),meta.name);
    assert.match(meta.scryfallId,/^[0-9a-f-]{36}$/);
    assert.ok(meta.scryfallUri.startsWith('https://scryfall.com/card/trk/'+meta.collectorNumber+'/'));
  }
  for(const name of M.STANDARD_CATALOG.legal){
    if(M.CARD_CATALOG[name].standardImportEligible) continue;
    const url=M.cardImageURL(name);
    assert.notEqual(url,M.CARD_IMAGE_PLACEHOLDER,name);
    assert.ok(!url.startsWith('data:'),name);
  }
});

test('Standard works after completing the two-stage startup catalog',()=>{
  const {MTG:startup,complete}=loadStartupEngine();
  assert.throws(()=>startup.installStandardCards(),/complete card catalog/);
  complete();
  assert.equal(startup.installStandardCards(),true);
  assert.ok(startup.STANDARD_CATALOG.legal.every(n=>startup.DEFS[n]));
});

test('legality refresh handles reprints, bans, missing definitions and rotation',()=>{
  const fake={CARD_CATALOG:{A:{oracleId:'old',deckImportEligible:true},B:{standardImportEligible:true},C:{deckImportEligible:true}},
    DEFS:{A:{},B:{},C:{}},resolveDeckCardName:n=>n};
  const feed={updatedAt:'2026-01-01T00:00:00Z',rows:[
    {name:'Reprint',id:'old',status:'legal'},
    {name:'New',id:'missing',status:'legal'},
    {name:'B',id:'b',status:'banned'},
  ]};
  const s=standardSnapshot(feed,fake);
  assert.deepEqual(s.legal,['A']);
  assert.deepEqual(s.banned,['B']);
  assert.deepEqual(s.missing,['New']);
  assert.ok(!s.legal.includes('C'));
  assert.equal(renderSnapshot(s),renderSnapshot(standardSnapshot({...feed,rows:[...feed.rows].reverse()},fake)));
  assert.throws(()=>standardSnapshot({...feed,rows:[...feed.rows,feed.rows[0]]},fake),/duplicate/);
});

test('TRK native landfall and the compiled card draw trigger both execute',async()=>{
  const {game,a,card}=duel();
  const explorer=card('Saurian Explorer'),data=card('Data, New Life');
  await game.move(explorer,'battlefield',{ctrl:a});
  await game.move(data,'battlefield',{ctrl:a});
  const before=explorer.power;
  await game.move(card('Forest'),'battlefield',{ctrl:a});
  card('Island',a,'library');
  await game.draw(a,1);
  await game.flushTriggers();
  while(game.stack.length)await game.resolveTop();
  game.recalc();
  assert.equal(explorer.power,before+2);
  assert.equal(data.counters['+1/+1'],1);
});

test('Beam me up exchanges a creature for a graveyard recast and exiles the spell',async()=>{
  const {game,a,card}=duel();
  const spell=card('Open Communications',a,'graveyard');
  card('Forest',a,'library');
  a.pool.U=3;
  assert.ok(!game.castableList(a).some(c=>c.card===spell));
  const crew=card('Savannah Lions');
  await game.move(crew,'battlefield',{ctrl:a});
  const cast=game.castableList(a).find(c=>c.card===spell);
  assert.ok(cast?.alt?.trkBeam);
  game.priorityRound=async()=>{};
  assert.ok(await game.castSpell(a,spell,cast));
  assert.equal(crew.zone,'hand');
  while(game.stack.length)await game.resolveTop();
  assert.equal(spell.zone,'exile');
  assert.equal(a.hand.length,2);
});

test('a modal spell causes one dilemma trigger per selection',async()=>{
  const {game,a,card}=duel();
  const seven=card('Seven of Nine');
  await game.move(seven,'battlefield',{ctrl:a});
  card('Island',a,'library');card('Forest',a,'library');
  const spell=card('Command Decision');
  a.pool.W=5;
  game.priorityRound=async()=>{};
  assert.ok(await game.castSpell(a,spell));
  assert.equal(a.turnState.trkDilemmas,1);
  await game.flushTriggers();
  while(game.stack.length)await game.resolveTop();
  assert.equal(a.hand.length,2);
});

test('Daniels recycles during payment and only grants life at resolution',async()=>{
  const {game,a,card}=duel();
  const daniels=card('Daniels, Temporal Agent');
  await game.move(daniels,'battlefield',{ctrl:a});
  await game.flushTriggers();
  a.pool.C=2;
  assert.ok(!game.activatableList(a).some(e=>e.card===daniels));
  const spent=card('Forest',a,'graveyard');
  card('Mountain',a,'library');
  const entry=game.activatableList(a).find(e=>e.card===daniels);
  assert.ok(entry);
  game.priorityRound=async()=>{};
  assert.ok(await game.activateAbility(a,entry));
  assert.equal(spent.zone,'library');
  assert.equal(a.library[0],spent);
  assert.equal(a.life,20);
  await game.resolveTop();
  assert.equal(a.life,22);
});

test('a Commander duel after Standard retains normal cost and life rules',async()=>{
  const game=new M.Game({seed:11,paced:false});
  const a=game.addPlayer('A',{name:'A'},null,true);
  game.addPlayer('B',{name:'B'},null,true);
  game.turnPlayer=a;
  a.controller=new M.AIController(a,{style:'balanced',difficulty:'normal'});
  assert.equal(a.life,40);
  const c=new M.CardInst(M.DEFS['Savannah Lions'],a);
  a.hand.push(c); c.zone='hand';
  a.pool.W=1;
  game.phase='main1';
  assert.ok(game.castableList(a).some(e=>e.card===c));
  await game.move(c,'battlefield',{ctrl:a});
  game.addCounters(c,'+1/+1',1,false,a);
  assert.equal(c.counters['+1/+1'],1);
  assert.equal(game.maximumHandSize(a),7);
});

test('every new TRK definition plays or casts on a prepared duel table',async()=>{
  const cards=Object.values(M.DEFS).filter(d=>d.trkNumber);
  assert.equal(cards.length,283);
  for (const def of cards) {
    const {game,a,b,card}=duel();
    game.priorityRound=async()=>{};
    for(const player of [a,b]){
      for(let i=0;i<14;i++)card(['Island','Forest','Savannah Lions','Plains'][i%4],player,'library');
      for(const name of ['Island','Savannah Lions','Sol Ring','Grizzly Bears'])await game.move(card(name,player),'battlefield',{ctrl:player});
      card('Forest',player);card('Savannah Lions',player);card('Island',player,'graveyard');card('Grizzly Bears',player,'graveyard');
      for(const color of 'WUBRGC')player.pool[color]=4;
    }
    card('Shock',a,'graveyard');
    if([62,140].includes(def.trkNumber))assert.ok(await game.castSpell(b,card('Consider',b)));
    const c=card(def.name);
    if(c.is('Land')){
      await game.playLand(a,c);
      assert.equal(c.zone,'battlefield',def.name);
    } else {
      const cast=game.castableList(a).find(o=>o.card===c);
      assert.ok(cast,def.name);
      assert.ok(await game.castSpell(a,c,cast),def.name);
    }
    await game.flushTriggers();
    let steps=0;
    while(game.stack.length&&++steps<24){await game.resolveTop();await game.flushTriggers();}
    assert.equal(game.stack.length,0,def.name);
    game.recalc();game.castableList(a);game.activatableList(a);
  }
});


test('TRK activated abilities use the intended hand and graveyard zones',async()=>{
  const {game,a,card}=duel();
  game.priorityRound=async()=>{};
  a.pool.R=3;
  a.pool.G=3;
  const crew=card('Savannah Lions');
  await game.move(crew,'battlefield',{ctrl:a});
  const jadzia=card('Jadzia Dax, Living Legacy');
  const ability=game.activatableList(a).find(e=>e.card===jadzia);
  assert.ok(ability?.handAbility);
  assert.ok(await game.activateAbility(a,ability));
  assert.equal(jadzia.zone,'graveyard');
  await game.resolveTop();
  assert.equal(crew.counters['+1/+1'],2);
  const tasha=card('Tasha Yar, Out of Time',a,'graveyard');
  const copy=game.activatableList(a).find(e=>e.card===tasha);
  assert.ok(copy);
  assert.ok(await game.activateAbility(a,copy));
  assert.equal(tasha.zone,'exile');
  await game.resolveTop();
  assert.ok(game.creatures(a).some(c=>c.isToken&&c.name===tasha.name));
});

test('The Holodeck grants one permanent play from the graveyard or current sideboard',async()=>{
  const {game,a,card}=duel();
  game.priorityRound=async()=>{};
  const holodeck=card('The Holodeck');
  await game.move(holodeck,'battlefield',{ctrl:a});
  a.pool.W=3;
  const grave=card('Savannah Lions',a,'graveyard');
  const side=['Savannah Lions','Forest','Shock'].map(name=>new M.CardInst(M.DEFS[name],a));
  a.outsideGameV87=side;
  for(const c of side)c.zone='outside-game';
  const [lion,forest,shock]=side;
  assert.ok(game.playableLands(a).includes(forest));
  const options=game.castableList(a);
  assert.ok(options.some(o=>o.card===grave));
  assert.ok(!options.some(o=>o.card===shock));
  const entry=options.find(o=>o.card===lion);
  assert.ok(entry);
  assert.ok(await game.castSpell(a,lion,entry));
  assert.equal(lion.zone,'stack');
  await game.resolveTop();
  assert.equal(lion.zone,'battlefield');
  assert.ok(!game.castableList(a).some(o=>o.card===grave));
  assert.ok(!game.playableLands(a).includes(forest));
  game.turnNo+=2;
  await game.playLand(a,forest);
  assert.equal(forest.zone,'battlefield');
  assert.ok(!game.castableList(a).some(o=>o.card===grave));
});
