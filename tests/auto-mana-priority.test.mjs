import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine } from './helpers/load-engine.mjs';

const M = loadEngine();
function setup() {
  const game = new M.Game({ seed: 91326, paced: false });
  const player = game.addPlayer('You', { name: 'Mana priorities' }, { decide: async () => null }, false);
  game.addPlayer('Opponent', { name: 'Opponent' }, { decide: async () => null }, true);
  game.turnPlayer = player; game.turnNo = 4; game.phase = 'main1';
  const put = (name, extra) => {
    const def = extra ? { name, cost: '', super: [], types: ['Artifact'], subtypes: [], kws: [], oracle: '', ...extra } : M.DEFS[name];
    assert.ok(def, name);
    const card = new M.CardInst(def, player);
    card.zone = 'battlefield'; card.ctrl = player; card.sick = false;
    game.battlefield.push(card); game.recalc();
    return card;
  };
  const treasure = () => put('Priority Treasure', {
    subtypes: ['Treasure'], mana: { cost: { tap: true, sacSelf: true }, produce: [{ ANY: 1 }] },
  });
  const solve = cost => game.manaSolve(player, M.parseCost(cost));
  const pay = (cost, opts) => game.payMana(player, M.parseCost(cost), null, opts);
  return { game, player, put, treasure, solve, pay };
}
const used = solution => Array.from(solution.plan, step => step.src?.card).filter(Boolean);

test('auto mana pays with lands and leaves a 3/3 mana creature, rocks and Treasure available', async () => {
  const f = setup();
  const elf = f.put('Llanowar Elves'); elf.counters['+1/+1'] = 2;
  const ring = f.put('Sol Ring'), treasure = f.treasure();
  const lands = [f.put('Forest'), f.put('Forest'), f.put('Mountain')];
  assert.equal(elf.power, 3);
  assert.deepEqual(used(f.solve('{2}{G}')), lands);
  assert.equal(await f.pay('{2}{G}'), true);
  assert.ok(lands.every(card => card.tapped));
  assert.equal(elf.tapped, false); assert.equal(ring.tapped, false);
  assert.equal(treasure.zone, 'battlefield');
});

test('flexible lands precede a fixed-color mana creature regardless of battlefield order', async () => {
  const f = setup();
  const elf = f.put('Llanowar Elves');
  const land = f.put('Flexible land', { types: ['Land'], mana: { cost: { tap: true }, produce: [{ ANY: 1 }] } });
  assert.equal(await f.pay('{G}'), true);
  assert.equal(land.tapped, true); assert.equal(elf.tapped, false);
});

test('lands cover their matching colors and generic mana before Treasure fills a missing color', async () => {
  const f = setup();
  const elf = f.put('Llanowar Elves'), treasure = f.treasure();
  const forest = f.put('Forest'), mountain = f.put('Mountain');
  assert.deepEqual(used(f.solve('{1}{G}{U}')), [forest, mountain, treasure]);
  assert.equal(await f.pay('{1}{G}{U}'), true);
  assert.equal(treasure.zone, 'graveyard'); assert.equal(elf.tapped, false);
});

test('Treasure pays before a creature even though Treasure is sacrificed', async () => {
  const f = setup();
  const elf = f.put('Llanowar Elves'), treasure = f.treasure();
  assert.equal(await f.pay('{G}'), true);
  assert.equal(treasure.zone, 'graveyard'); assert.equal(elf.tapped, false);
});

test('mana rocks supply the shortfall after lands and before a creature', async () => {
  const f = setup();
  const elf = f.put('Llanowar Elves'), ring = f.put('Sol Ring');
  const forest = f.put('Forest');
  assert.deepEqual(used(f.solve('{2}{G}')), [forest, ring]);
  assert.equal(await f.pay('{2}{G}'), true);
  assert.equal(elf.tapped, false);
});

test('an artifact converter is considered before falling back to a colored mana creature', async () => {
  const f = setup();
  const dork = f.put('Blue mana creature', { types: ['Creature'], power: 3, toughness: 3,
    mana: { cost: { tap: true }, produce: [{ U: 1 }] } });
  const signet = f.put('Azorius Signet');
  const plains = f.put('Plains');
  assert.deepEqual(used(f.solve('{W}{U}')), [plains, signet]);
  assert.equal(await f.pay('{W}{U}'), true);
  assert.equal(dork.tapped, false);
});

test('a Cave source pays a Signet activation before the resulting mana pays the cost', async () => {
  const f = setup(), cave = f.put('Hidden Courtyard'), signet = f.put('Azorius Signet');
  const solution = f.solve('{W}{U}');
  assert.ok(solution);
  assert.deepEqual(used(solution), [cave, signet]);
  assert.equal(await f.pay('{W}{U}'), true);
  assert.equal(cave.tapped, true);
  assert.equal(signet.tapped, true);
  assert.equal(Object.values(f.player.pool).reduce((total, amount) => total + amount, 0), 0);
  assert.equal(f.player.poolMeta.length, 0);
});

test('a creature is used when it is the only way to supply a required color', async () => {
  const f = setup();
  const elf = f.put('Llanowar Elves'), mountain = f.put('Mountain');
  assert.equal(await f.pay('{1}{G}'), true);
  assert.equal(elf.tapped, true); assert.equal(mountain.tapped, true);
});

test('needing one mana creature for green does not tap a second one instead of an available Signet', async () => {
  const f = setup();
  const elves = [f.put('Llanowar Elves'), f.put('Llanowar Elves')];
  const plains = f.put('Plains'), signet = f.put('Azorius Signet');
  assert.equal(await f.pay('{2}{G}'), true);
  assert.equal(plains.tapped, true); assert.equal(signet.tapped, true);
  assert.equal(elves.filter(card => card.tapped).length, 1);
});

test('color allocation backtracks to preserve every creature beyond the one needed for red', async () => {
  const f = setup();
  const land = f.put('Green or blue land', { types: ['Land'], mana: { cost: { tap: true }, produce: [{ G: 1 }, { U: 1 }] } });
  const rock = f.put('Green rock', { mana: { cost: { tap: true }, produce: [{ G: 1 }] } });
  const blue = f.put('Blue creature', { types: ['Creature'], power: 3, toughness: 3, mana: { cost: { tap: true }, produce: [{ U: 1 }] } });
  const red = f.put('Red creature', { types: ['Creature'], power: 3, toughness: 3, mana: { cost: { tap: true }, produce: [{ R: 1 }] } });
  assert.equal(await f.pay('{G}{U}{R}'), true);
  assert.equal(land.tapped, true); assert.equal(rock.tapped, true); assert.equal(red.tapped, true);
  assert.equal(blue.tapped, false);
});

test('granted mana on a creature and artifact creatures stay in the creature group', async () => {
  const f = setup();
  const bear = f.put('Grizzly Bears');
  const myr = f.put('Mana Myr', { types: ['Artifact', 'Creature'], power: 3, toughness: 3,
    mana: { cost: { tap: true }, produce: [{ G: 1 }] } });
  f.put('Grant mana', { types: ['Enchantment'], grantMana: {
    filter: (game, card) => card === bear, produce: [{ G: 1 }],
  } });
  const forest = f.put('Forest'), treasure = f.treasure();
  assert.equal(await f.pay('{G}{G}'), true);
  assert.equal(forest.tapped, true); assert.equal(treasure.zone, 'graveyard');
  assert.equal(bear.tapped, false); assert.equal(myr.tapped, false);
});

test('floating mana is spent before any permanent is tapped', async () => {
  const f = setup();
  f.player.pool.G = 1;
  const forest = f.put('Forest'), elf = f.put('Llanowar Elves');
  assert.equal(await f.pay('{G}'), true);
  assert.equal(f.player.pool.G, 0);
  assert.equal(forest.tapped, false); assert.equal(elf.tapped, false);
});

test('an animated land is preserved as a creature while Treasure pays its color', async () => {
  const f = setup();
  const land = f.put('Forest'), treasure = f.treasure();
  land.cur.types.push('Creature'); land.cur.power = 3; land.cur.toughness = 3;
  assert.equal(await f.pay('{G}'), true);
  assert.equal(treasure.zone, 'graveyard'); assert.equal(land.tapped, false);
});

test('manual selection can explicitly keep a land and tap a creature', async () => {
  const f = setup();
  const elf = f.put('Llanowar Elves'), forest = f.put('Forest');
  f.player.manualMana = true;
  f.player.controller = { decide: async (game, q) => {
    assert.equal(q.type, 'chooseManaSources');
    assert.deepEqual(Array.from(q.suggested), [forest]);
    return [elf];
  } };
  assert.equal(await f.pay('{G}', { isSpell: true }), true);
  assert.equal(elf.tapped, true); assert.equal(forest.tapped, false);
});

test('priorities preserve restricted-mana legality and failures leave the board untouched', async () => {
  const f = setup();
  const land = f.put('Creature-only land', { types: ['Land'], mana: {
    cost: { tap: true }, produce: [{ G: 1 }], restrict: (game, spell) => spell.card.is('Creature'),
  } });
  const treasure = f.treasure();
  const spell = new M.CardInst(M.DEFS['Giant Growth'], f.player);
  assert.equal(await f.game.payMana(f.player, M.parseCost('{G}'), { card: spell }), true);
  assert.equal(land.tapped, false); assert.equal(treasure.zone, 'graveyard');
  assert.equal(await f.game.payMana(f.player, M.parseCost('{U}'), { card: spell }), false);
  assert.equal(land.tapped, false);
});

test('Treasure production follows levels, phasing and control while the printed membership is reused',()=>{
  const f=setup(), talent=f.put("Alchemist's Talent");
  const treasures=Array.from({length:12},()=>f.treasure());
  const expect=n=>{
    const rows=f.game.manaSources(f.player).filter(row=>treasures.includes(row.card));
    assert.equal(rows.length,12*n);
    for(const item of treasures) {
      const original=rows.find(row=>row.card===item && !row.grantedBy);
      assert.equal(original.produce[0].n,1);
      const granted=rows.find(row=>row.card===item && row.grantedBy===talent);
      if(n===2)assert.deepEqual(Array.from(granted.produce,row=>({...row})),[{W:2},{U:2},{B:2},{R:2},{G:2}]);
      else assert.equal(granted,undefined);
    }
  };
  let reads=0;
  const def={...talent.def},ability=def.grantMana;
  Object.defineProperty(def,'grantMana',{get(){reads++;return ability;}});
  talent.def=def;
  M.boardChanged();
  talent.meta.level=1;expect(1);
  talent.meta.level=2;expect(2);
  talent.phasedOut=true;expect(1);
  talent.phasedOut=false;expect(2);
  talent.ctrl=f.game.players[1];expect(1);
  talent.ctrl=f.player;talent.meta.level=3;expect(2);
  assert.equal(reads,6,'one membership scan plus one read per unphased query, independent of Treasure count');
  talent.meta.level=1;expect(1);
  assert.equal(f.game.manaSolve(f.player,M.parseCost('{13}')),null);
  talent.meta.level=2;
  const pay=f.game.manaSolve(f.player,M.parseCost('{13}'));
  assert.equal(pay.plan.length,7,'use the granted two-mana ability before sacrificing another Treasure');
  assert.equal(new Set(pay.plan.map(step=>step.src.card)).size,pay.plan.length);
});

test('a newly granted mana ability appears and disappears with its source',()=>{
  const f=setup(),ability={filter:(_game,c)=>c.hasSub('Clue'),cost:{tap:true},produce:[{U:1}]};
  const source=f.put('Mana grant',{grantMana:ability});
  const clue=f.put('Simple Clue',{subtypes:['Clue']});
  const choices=()=>f.game.manaSources(f.player).filter(row=>row.grantedBy===source && row.card===clue);
  assert.equal(choices().length,1);
  source.cur.abilitiesDisabled=true;
  assert.equal(choices().length,0);
  source.cur.abilitiesDisabled=false;
  source.phasedOut=true;
  assert.equal(choices().length,0);
  source.phasedOut=false;
  assert.equal(choices().length,1);
  clue.tapped=true;
  assert.equal(choices().length,0);
  clue.tapped=false;
  source.ctrl=f.game.players[1];
  assert.equal(choices().length,0);
});

test("Alchemist's Talent grants a separate two-mana ability of one color to a real Treasure",async()=>{
  const f=setup(), talent=f.put("Alchemist's Talent");
  const [treasure]=await f.game.makeTokens('treasure',f.player,{n:1});
  assert.equal(f.solve('{G}{G}'),null);
  talent.meta.level=2;
  assert.equal(f.solve('{W}{G}'),null);
  assert.equal(f.solve('{C}'),null);
  for(const symbol of 'WUBRG') {
    const plan=f.solve('{'+symbol+'}{'+symbol+'}');
    assert.equal(plan.plan.length,1);
    assert.equal(plan.plan[0].src.card,treasure);
    assert.equal(plan.plan[0].src.grantedBy,talent);
    assert.equal(plan.plan[0].chosen[symbol],2);
  }
  assert.equal(f.solve('{3}'),null);
  assert.equal(await f.pay('{G}{G}'),true);
  assert.notEqual(treasure.zone,'battlefield');
  assert.equal(f.player.pool.G,0);
});

test('manual Treasure activation keeps both abilities and a stale class level cannot grant mana',async()=>{
  const f=setup(), talent=f.put("Alchemist's Talent");
  const [treasure]=await f.game.makeTokens('treasure',f.player,{n:1});
  talent.meta.level=3;
  const rows=f.game.manaSources(f.player).filter(row=>row.card===treasure);
  assert.equal(rows.length,2);
  const grant=rows.find(row=>row.grantedBy===talent);
  assert.equal(await f.game.activateManaSource(f.player,grant,{W:1,U:1}),false);
  assert.equal(treasure.tapped,false);
  talent.meta.level=1;
  assert.equal(await f.game.activateManaSource(f.player,grant,{U:2}),false);
  assert.equal(treasure.zone,'battlefield');
  assert.equal(treasure.tapped,false);
  talent.meta.level=2;
  assert.equal(await f.game.activateManaSource(f.player,grant,{U:2}),true);
  assert.equal(f.player.pool.U,2);
  assert.notEqual(treasure.zone,'battlefield');
});

test('the payment search shares sacrifice checks only across branches of one synchronous probe',()=>{
  const f=setup(), treasures=Array.from({length:12},()=>f.treasure());
  let calls=0;
  const canSacrifice=f.game.canSacrificeCost;
  f.game.canSacrificeCost=function(...args){calls++;return canSacrifice.apply(this,args);};
  const cost=M.parseCost('{12}');
  assert.equal(f.game.manaSolve(f.player,cost).plan.length,12);
  assert.ok(calls<=24,'one scan and at most one resource check per source, got '+calls);
  assert.equal(f.game.manaSolve(f.player,cost,null,{protectedSacrifices:[treasures[0]]}),null);
  const affected=treasures[2];
  const row={kind:'lcNoSacrifice',iid:affected.iid,version:affected.zoneVersion};
  f.game.untilEffects.push(row);
  assert.equal(f.game.manaSolve(f.player,cost),null);
  f.game.untilEffects.splice(f.game.untilEffects.indexOf(row),1);
  assert.equal(f.game.manaSolve(f.player,cost).plan.length,12);
  assert.ok(treasures.every(item=>item.zone==='battlefield' && !item.tapped));
});
