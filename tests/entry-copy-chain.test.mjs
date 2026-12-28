// The four native entry-copy scripts share the engine's replacement loop.
// Seed 11085 reached a Double copying Chameleon with only Chameleon in play.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadStartupEngine } from './helpers/load-engine.mjs';

const {MTG: U} = loadStartupEngine();
const double = "Loki's Double", chameleon = 'Chameleon, Master of Disguise';
const metamorph = 'Phyrexian Metamorph', frostkite = 'Deceptive Frostkite', ego = 'Altered Ego';

function table() {
  const game = new U.Game({seed:11085, paced:false});
  const picks = [], prompts = [];
  const p = game.addPlayer('Pilot',{name:'Doom Prevails'},{
    async decide(g,q) {
      if (q.type === 'chooseCards') {
        prompts.push(q.prompt);
        assert.ok(prompts.length <= 6, 'repeated entry copy: ' + prompts.join(' → '));
        const model = picks.shift();
        if (!model) return [];
        assert.ok(q.from.includes(model), 'the model must be a permanent on the pre-entry board');
        return [model];
      }
      if (q.type === 'chooseOption') return q.options[0].key;
      if (q.type === 'priority') return {kind:'pass'};
    },
  },false);
  game.addPlayer('Opponent',{name:'Blight Curse'},null,true);
  game.turnPlayer = p;
  game.turnNo = 49;
  const put = (name, zone='battlefield') => {
    const card = new U.CardInst(typeof name==='string' ? U.DEFS[name] : name,p);
    card.zone=zone;
    if (zone==='battlefield') game.battlefield.push(card);
    else p[zone].push(card);
    game.recalc();
    return card;
  };
  const enter = async (name,x=0) => {
    const card=put(name,'hand');
    await game.move(card,'battlefield',{ctrl:p,castMeta:{x}});
    return card;
  };
  return {game,p,picks,prompts,put,enter};
}

test('a Double copying an uncopied Chameleon processes each entry ability once and can leave as the original', async () => {
  const {game,put,enter,picks,prompts}=table();
  const model=put(chameleon);
  picks.push(...Array(8).fill(model));
  const card=await enter(double);
  assert.equal(prompts.length,2);
  assert.equal(card.name,chameleon);
  assert.equal(card.counters['+1/+1'] || 0,0,'a later copy replaces the first copy bonus (CR 707.9e)');
  await game.move(card,'graveyard');
  assert.equal(card.name,double);
  assert.equal(card.isCopyOf,null);
});

test('declining the second copy keeps the nonlegendary Double and one entrance bonus', async () => {
  const {put,enter,picks,prompts}=table();
  picks.push(put(chameleon),null);
  const card=await enter(double);
  assert.equal(prompts.length,2);
  assert.equal(card.cur.super.includes('Legendary'),false);
  assert.equal(card.counters['+1/+1'],1);
  assert.equal(card.power,3);
});

test('two different copies can be followed by an ordinary entry choice exactly once',async () => {
  const {game,put,enter,picks,prompts}=table();
  let calls=0;
  const target=put({...U.DEFS['Burnished Hart'],asEnters:async()=>{calls++;}});
  picks.push(put(metamorph),target);
  const card=await enter(ego,4);
  assert.equal(prompts.length,2);
  assert.equal(calls,1);
  assert.equal(card.name,target.name);
  assert.equal(card.counters['+1/+1'] || 0,0);
  await game.move(card,'hand');
  assert.equal(card.name,ego);
});

test('entry counters belong to the chosen copy, never to another copy of it',async () => {
  const {put,enter,picks}=table();
  const body=put('Patrolling Peacemaker');
  picks.push(body);
  const altered=await enter(ego,3);
  assert.equal(altered.counters['+1/+1'],5);
  picks.push(altered);
  const clone=await enter(metamorph);
  assert.equal(clone.counters['+1/+1'],2);
  assert.ok(clone.is('Artifact'));
});

test('all four native copy scripts preserve a copied permanent’s own single entry effect and printed identity on exit', async () => {
  for(const name of [double,ego,metamorph,frostkite]) {
    const {game,put,enter,picks}=table();
    let calls=0;
    const target=put({...U.DEFS['Sun Titan'],asEnters:async()=>{calls++;}});
    picks.push(target);
    const copy=await enter(name,2);
    assert.equal(calls,1,name);
    assert.equal(copy.name,target.name);
    if (name===frostkite) assert.ok(copy.hasSub('Dragon') && copy.kw('flying'));
    if (name===metamorph) assert.ok(copy.is('Artifact'));
    await game.move(copy,'exile');
    assert.equal(copy.name,name);
  }
});
