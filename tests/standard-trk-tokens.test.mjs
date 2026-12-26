import assert from 'node:assert/strict';
import test from 'node:test';
import {loadEngine} from './helpers/load-engine.mjs';

const M = loadEngine();
await M.ensureFullCatalog();
M.installStandardCards();

function duel() {
  const game = new M.Game({format:'standard', seed:44, paced:false});
  const [a,b] = ['A','B'].map(name => {
    const p = game.addPlayer(name, {format:'standard', name, cards:[]}, null, true);
    p.controller = new M.AIController(p,{style:'balanced', difficulty:'normal'});
    return p;
  });
  game.turnPlayer = a;
  game.turnNo = 2;
  game.phase = 'main1';
  game.priorityRound = async () => {};
  function card(name,p=a) {
    const c = new M.CardInst(M.DEFS[name],p);
    c.zone = 'hand';
    p.hand.push(c);
    return c;
  }
  async function resolve() {
    await game.flushTriggers();
    for(let count = 0; game.stack.length; count++) {
      assert.ok(count < 30,'stack did not settle');
      await game.resolveTop();
      await game.flushTriggers();
    }
    game.recalc();
  }
  function mana(n) {for (const color of 'WUBRGC') a.pool[color] = n;}
  async function cast(name) {
    mana(8);
    const c = card(name);
    const option = game.castableList(a).find(e => e.card === c);
    assert.ok(option,'No cast available for '+name);
    assert.ok(await game.castSpell(a,c,option),name);
    await resolve();
    mana(0);
    return c;
  }
  const tokens = (p=a) => game.bf().filter(c=>c.ctrl===p && c.isToken);
  return {game,a,b,card,resolve,cast,tokens,mana};
}

test('New Planet triggers landfall and taps for any one color after untapping', async () => {
  const {game,a,cast,tokens} = duel();
  const explorer = await cast('Saurian Explorer');
  const original = explorer.power;
  await cast('David and Carol Marcus, Creators');
  const [planet] = tokens();
  assert.equal(planet.name,'New Planet');
  assert.ok(planet.is('Land') && planet.hasSub('Planet') && !planet.is('Creature'));
  assert.equal(planet.colors.length,0);
  assert.equal(planet.tapped,true);
  assert.equal(a.landsPlayed,0);
  assert.equal(explorer.power,original+2);
  assert.equal(game.canPayMana(a,M.parseCost('{G}')),false);
  assert.ok(game.untap(planet));
  for(const color of 'WUBRG') assert.ok(game.canPayMana(a,M.parseCost('{'+color+'}')));
  assert.ok(!game.canPayMana(a,M.parseCost('{C}')));
  assert.ok(!game.canPayMana(a,M.parseCost('{2}')));
  assert.ok(await game.payMana(a,M.parseCost('{U}')));
  assert.equal(planet.tapped,true);
});

test('Planet tokens keep their specified name across distinct creation effects',async () => {
  const {game,a,mana,resolve,cast,tokens} = duel();
  const explorer=await cast('Saurian Explorer');
  await cast('David and Carol Marcus, Creators');
  const traveler=await cast('The Traveler');
  assert.equal(traveler.power,1);
  mana(1);
  const makePlanet=game.activatableList(a).find(e=>e.card===explorer);
  assert.ok(makePlanet);
  assert.ok(await game.activateAbility(a,makePlanet));
  await resolve();
  assert.equal(tokens().filter(c=>c.name==='New Planet'&&c.tapped).length,2);
  assert.equal(traveler.power,1);
});

test('Holo-Engineer replaces whole batches, respects controller and preserves spell copies',async () => {
  const {game,a,b,cast,tokens} = duel();
  await cast('Holo-Engineer');
  const batch = await game.makeTokens([M.TOKENS.clue,M.TOKENS.treasure],a,{tapped:true});
  assert.equal(batch.length,2);
  for(const c of batch) {
    assert.equal(c.name,'Illusion Token');
    assert.ok(c.is('Artifact')&&c.is('Creature')&&c.hasSub('Illusion'));
    assert.equal(c.power,3);
    assert.equal(c.toughness,3);
    assert.equal(c.colors.length,0);
    assert.equal(c.tapped,true);
  }
  const [theirs]=await game.makeTokens(M.TOKENS.clue,b);
  assert.ok(theirs.hasSub('Clue'));
  const [unchanged]=await game.makeTokens(M.TOKENS.clue,a,{noReplace:true});
  assert.ok(unchanged.hasSub('Clue'));
  await cast('Combadge');
  assert.equal(tokens().filter(t=>t.name==='Combadge'&&t.hasSub('Equipment')).length,1);
  assert.equal(tokens().filter(t=>t.hasSub('Illusion')).length,3);
});

test('a replacement Illusion is not attached as Equipment and cannot lock phasing', async () => {
  const {game,a,cast,tokens} = duel();
  await cast('Holo-Engineer');
  const wearer=await cast('Gwyndala, the Progeny');
  assert.equal(wearer.attachments.length,0);
  assert.ok(tokens().every(c=>c.hasSub('Illusion')&&!c.attachedTo));
  const source=game.bf().find(c=>c.name==='Holo-Engineer');
  await game.move(source,'graveyard');
  await cast('The City on the Edge of Forever');
  const lock=tokens().find(c=>c.def.trkPhaseLock);
  assert.ok(lock);
  assert.equal(game.phaseInCandidates(a).length,0);
  await game.move(lock,'graveyard');
  assert.ok(game.phaseInCandidates(a).includes(wearer));
});

test('Heirloom bonus, attachment and name return at cleanup after a temporary copy', async () => {
  const {game,a,mana,cast,tokens,resolve} = duel();
  const wearer=await cast('Gwyndala, the Progeny');
  const [token]=tokens();
  assert.equal(token.name,'Neuroflux Heirloom');
  assert.equal(token.attachedTo,wearer.iid);
  assert.equal(wearer.power,Number(wearer.def.power)+1);
  const tool=await cast('Tricorder');
  mana(1);
  const opt=game.activatableList(a).find(e=>e.card===wearer&&!e.manaAbility);
  assert.ok(opt);
  assert.ok(await game.activateAbility(a,opt,[tool]));
  await resolve();
  assert.equal(token.name,tool.name);
  assert.equal(token.attachedTo,wearer.iid);
  await game.runEndStepV90(a);
  await game.runCleanupPhaseV80(a);
  assert.equal(token.name,'Neuroflux Heirloom');
  assert.equal(token.attachedTo,wearer.iid);
  assert.equal(wearer.power,Number(wearer.def.power)+1);
});

test('TRK generated tokens retain color, supertypes, haste and combat restrictions',async () => {
  const {game,a,card,resolve,cast,tokens}=duel();
  await cast('Captain Jonathan Archer');
  await cast('Rok-Tahk, Budding Scientist');
  await cast('Boarding Action');
  await cast('Cleveland Booker, Empath');
  await game.move(card('Forest'),'battlefield',{ctrl:a});
  await resolve();
  const dog=tokens().find(c=>c.name==='Porthos');
  const slug=tokens().find(c=>c.name==='Murf');
  const klingon=tokens().find(c=>c.hasSub('Klingon'));
  const worm=tokens().find(c=>c.hasSub('Worm'));
  assert.ok(dog.hasSub('Dog')&&dog.cur.super.includes('Legendary'));
  assert.ok(slug.hasSub('Ooze')&&slug.hasSub('Slug')&&slug.cur.super.includes('Legendary'));
  assert.equal(slug.kw('indestructible'),true);
  await game.destroy(slug);
  assert.equal(slug.zone,'battlefield');
  assert.ok(klingon.hasSub('Warrior')&&klingon.kw('haste'));
  assert.equal(klingon.power,2);
  assert.equal(klingon.toughness,1);
  assert.equal(worm.cur.cantBlock,true);
  assert.deepEqual([...worm.colors].sort(),['G','R']);
});

test('each Anomaly trades its land for one tapped New Planet',async () => {
  for (const name of ['Artificial','Gaseous','Spatial','Subspace','Temporal']) {
    const {game,a,b,card,mana,resolve,tokens} = duel();
    const land = card(name+' Anomaly');
    await game.playLand(a,land);
    const creature = card('Grizzly Bears',b);
    await game.move(creature,'battlefield',{ctrl:b});
    for(let i=0;i<6;i++) {
      const c = new M.CardInst(M.DEFS.Forest,a);
      c.zone='library';
      a.library.push(c);
    }
    mana(8);
    const option=game.activatableList(a).find(e=>e.card===land&&!e.manaAbility);
    assert.ok(option,name);
    assert.ok(await game.activateAbility(a,option),name);
    assert.equal(land.zone,'graveyard',name);
    assert.equal(tokens().length,0,name);
    await resolve();
    const planets=tokens().filter(c=>c.name==='New Planet');
    assert.equal(planets.length,1,name);
    assert.ok(planets[0].tapped,name);
    if(name==='Subspace') assert.equal(tokens().filter(c=>c.hasSub('Officer')).length,2);
    if(name==='Artificial') assert.deepEqual([a.life,b.life],[22,18]);
    if(name==='Gaseous') assert.equal(a.hand.length,2);
    if(name==='Spatial') assert.equal(creature.zone,'graveyard');
  }
});

test('Dominion Infiltration copies exactly X creatures with changeling and haste until end step',async()=>{
  const {game,a,b,card,resolve,tokens}=duel();
  for(const name of ['Grizzly Bears','Savannah Lions'])await game.move(card(name,b),'battlefield',{ctrl:b});
  a.pool.R=5;
  const previous = a.controller.decide.bind(a.controller);
  a.controller.decide=async(g,q)=>q.type==='chooseX'?2:previous(g,q);
  const spell=card('Dominion Infiltration');
  assert.ok(await game.castSpell(a,spell));
  await resolve();
  assert.equal(tokens().length,2);
  assert.ok(tokens().every(c=>c.kw('haste')&&c.hasSub('Klingon')&&c.hasSub('Human')));
  await game.emit('endStep',{player:a});
  await resolve();
  assert.equal(tokens().length,0);
});
