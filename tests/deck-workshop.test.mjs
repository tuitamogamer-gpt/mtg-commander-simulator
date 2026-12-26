import test from 'node:test';
import assert from 'node:assert/strict';
import { loadStartupEngine } from './helpers/load-engine.mjs';

const { MTG: M } = loadStartupEngine();
const W = M.deckWorkshop;
assert.throws(() => W.index(), /full card collection/);
await M.ensureFullCatalog();

test('workshop searches playable cards, color identity, roles and partner restrictions', () => {
  assert.ok(W.index().length > 32000);
  assert.equal(W.index(), W.index());
  assert.equal(W.search({query:'atraxa praetors voice', commander:true})[0].name, "Atraxa, Praetors' Voice");
  assert.equal(W.search({query:'Dockside Extortionist'}).length, 0);
  assert.ok(!W.search({query:'Forest', commanders:['Krenko, Mob Boss']}).some(c => c.name === 'Forest'));
  const partner = W.search({commander:true, commanders:['Frodo, Adventurous Hobbit']});
  assert.deepEqual(Array.from(partner, x => x.name), ['Sam, Loyal Attendant']);
  assert.equal(W.search({commander:true, commanders:['Krenko, Mob Boss']}).length, 0);
  assert.deepEqual(Array.from(W.card('Forest').roles), ['Land']);
  assert.ok(W.card('Mind Stone').roles.includes('Ramp'));
  assert.ok(W.card('Mind Stone').roles.includes('Draw'));
  assert.ok(W.card('Counterspell').roles.includes('Removal'));
  assert.ok(!W.card('Counterspell').roles.includes('Counters'));
  assert.equal(W.search({query:'Sol Ring',type:'Artifact',role:'Ramp'})[0].name, 'Sol Ring');
  assert.deepEqual(new Set(W.card('Double Jump').colors), new Set(['U','R']));
  assert.equal(W.search({query:'Double Jump',commanders:['Sakashima of a Thousand Faces']}).length,0);
  assert.equal(W.copy({cards:[{name:'Dusk',n:1}],commanders:['Giada, Font of Hope']}).cards[0].name,'Dusk // Dawn');
});

test('editable copies aggregate duplicate lines and retain commander choices and extra sections', () => {
  const base = M.DECKS['Upgrades Unleashed'];
  const before = JSON.stringify(base);
  const editable = W.copy(base);
  assert.ok(W.validate(editable).errors.some(e => e.code === 'singleton' && e.card === 'Mossfire Valley'));
  editable.cards.find(r => r.name === 'Mossfire Valley').n--;
  editable.cards.find(r => r.name === 'Forest').n++;
  assert.ok(W.validate(editable).ok);
  assert.equal(JSON.stringify(base), before);

  const original = M.importCommanderDeck(['Commander', '1 The Prismatic Piper [colors=R]',
    '1 Sakashima of a Thousand Faces', 'Deck', '1 Cryptic Spires [colors=U,R]', '97 Mountain',
    'Sideboard', '1 Sol Ring'].join('\n'));
  assert.ok(original.ok);
  const deck = W.copy(original.deck);
  assert.deepEqual(Array.from(W.stats(deck).colors), ['U','R']);
  assert.deepEqual(W.validate(deck).deck.auxiliaryV87, original.deck.auxiliaryV87);
  deck.auxiliaryV87.colors['The Prismatic Piper'][0] = 'G';
  assert.ok(!W.validate(deck).ok);
  assert.equal(original.deck.auxiliaryV87.colors['The Prismatic Piper'][0], 'R');
});

test('recommended lists fit the chosen bracket, include each commander once and survive save validation', () => {
  const before = Object.keys(M.DECKS);
  for (const [commanders,strategy,bracket] of [
    [['Krenko, Mob Boss'],'Tokens',2],
    [['Kozilek, the Great Distortion'],'Artifacts',3],
    [['Thrasios, Triton Hero','Tymna the Weaver'],'Spells',4],
    [['The Ur-Dragon'],'Creatures',5],
  ]) {
    const deck = W.build({commanders,strategy,bracket,seed:17});
    const stats = W.stats(deck);
    assert.equal(stats.total, 100);
    assert.equal(stats.curve.lands + stats.curve.spells, 100);
    assert.ok(stats.curve.lands >= 36 && stats.curve.lands <= 38);
    assert.ok(stats.roles[strategy] >= 20);
    assert.equal(M.bracketProblems(stats.report, bracket).length, 0);
    assert.equal(deck.cards.length, new Set(deck.cards.map(r => r.name)).size);
    for (const name of commanders) assert.equal(deck.cards.find(r => r.name === name).n, 1);
    assert.ok(deck.cards.every(r => deck.reasons[r.name] && W.card(r.name).legal));
    if (!stats.colors.length) assert.ok(deck.cards.find(r => r.name === 'Wastes').n > 20);
    const check = W.validate(deck);
    assert.ok(check.ok);
    assert.ok(M.validateImportedDeckRecord(M.createImportedDeckRecord(check)).ok);
  }
  assert.deepEqual(Object.keys(M.DECKS), before);
});

test('deterministic builds and swaps leave the source intact and respect role and color filters', () => {
  const options = {commanders:["Atraxa, Praetors' Voice"],strategy:'Counters',bracket:2,seed:42};
  const deck = W.build(options);
  assert.deepEqual(deck, W.build(options));
  const before = JSON.stringify(deck);
  const out = deck.cards.find(r => !deck.commanders.includes(r.name) && W.card(r.name).roles.includes('Draw')).name;
  const proposals = W.suggest(deck,{...options,out,role:'Draw',limit:4});
  assert.equal(proposals.length, 4);
  for (const row of proposals) {
    assert.ok(row.reason && row.roles.includes('Draw'));
    assert.ok(row.reason.includes('Mana value ' + W.card(out).mv + ' → ' + row.mv));
    assert.ok(!deck.cards.some(r => r.name === row.name));
    const next = W.copy(deck);
    next.cards.find(r => r.name === out).name = row.name;
    assert.ok(W.validate(next).ok);
    assert.equal(M.bracketProblems(W.stats(next).report,2).length,0);
  }
  assert.equal(W.suggest(deck,{out:deck.commanders[0]}).length,0);
  assert.equal(JSON.stringify(deck),before);
});

test('a draft pool admits only its own unique picks plus commanders and basic lands', () => {
  const commanders = ['Giada, Font of Hope'];
  const pool = W.search({commanders,type:'Creature',limit:72}).map(row => row.name);
  const before = pool.slice();
  const deck = W.build({commanders,pool,bracket:5});
  assert.ok(deck.cards.every(row => commanders.includes(row.name) || pool.includes(row.name) || W.card(row.name).basic));
  assert.ok(W.validate(deck).ok);
  assert.deepEqual(pool,before);
  assert.throws(() => W.build({commanders,pool:Array(80).fill(pool[0])}), /more distinct spells/);
  assert.throws(() => W.build({commanders:['Giada, Font of Hope','Krenko, Mob Boss']}), /partners/);
  assert.throws(() => W.build({commanders:['Sol Ring']}), /cannot be a commander/);
  assert.throws(() => W.build({commanders:['Grand Arbiter Augustin IV'],bracket:2}), /higher bracket/);
});

test('building around pins counts physical copies, merges basics and never changes the source rows', () => {
  const keep = [{name:'Sol Ring',n:1},{name:'Seven Dwarves',n:7},{name:'Mountain',n:8},{name:'Mountain',n:4}];
  const original = structuredClone(keep);
  const options = {commanders:['Krenko, Mob Boss'],keep,bracket:2,seed:29};
  const deck = W.build(options);
  const stats = W.stats(deck);
  assert.equal(stats.total,100);
  assert.equal(stats.curve.lands,37);
  assert.equal(deck.cards.filter(row => row.name === 'Mountain').length,1);
  assert.ok(deck.cards.find(row => row.name === 'Mountain').n >= 12);
  assert.equal(deck.cards.find(row => row.name === 'Seven Dwarves').n,7);
  assert.equal(deck.cards.find(row => row.name === 'Sol Ring').n,1);
  assert.ok(M.validateImportedDeckRecord(M.createImportedDeckRecord(W.validate(deck))).ok);
  assert.deepEqual(keep,original);
  const all = deck.cards.filter(row => row.section !== 'Commander');
  assert.deepEqual(W.build({...options,seed:1,keep:all}).cards,deck.cards);
});

test('pinned lands and spells reserve remaining mana slots without exceeding 100 cards', () => {
  const manyLands = W.build({commanders:['The Ur-Dragon'],keep:[{name:'Forest',n:38}]});
  assert.equal(W.stats(manyLands).total,100);
  for (const basic of ['Plains','Island','Swamp','Mountain']) {
    assert.ok(manyLands.cards.some(r => r.name === basic && r.n > 0), basic);
  }
  const manySpells = W.build({commanders:['Kaalia of the Vast'],keep:[{name:'Shadowborn Apostle',n:73}]});
  assert.equal(W.stats(manySpells).curve.lands,26);
  assert.equal(manySpells.cards.find(r => r.name === 'Shadowborn Apostle').n,73);
  assert.ok(manySpells.cards.find(r => r.name === 'Swamp').n > manySpells.cards.find(r => r.name === 'Plains').n);
  assert.ok(W.validate(manySpells).ok);
});

test('conflicting pins fail before the original deck can be replaced', () => {
  const build = (keep,options) => W.build({commanders:['Krenko, Mob Boss'],keep,...options});
  assert.throws(() => build([{name:'Mountain',n:100}]),/Unpin 1 /);
  assert.throws(() => build([{name:'Mountain',n:1.5}]),/whole number/);
  assert.throws(() => build([{name:'No such card',n:1}]),/No such card/);
  assert.throws(() => build([{name:'Dockside Extortionist',n:1}]),/Dockside Extortionist/);
  assert.throws(() => build([{name:'Krenko, Mob Boss',n:1}]),/command zone/);
  assert.throws(() => build([{name:'Forest',n:1}]),/color identity/);
  assert.throws(() => build([{name:'Sol Ring',n:1},{name:'Sol Ring',n:1}]),/at most 1/);
  assert.throws(() => build([{name:'Seven Dwarves',n:8}]),/at most 7/);
  assert.throws(() => build([{name:"Jeska's Will",n:1}],{bracket:2}),/bracket/);
  assert.throws(() => build([{name:'Sol Ring',n:1}],{pool:['Mind Stone']}),/draft pool/);
});

test('chosen colors and supplemental cards survive a build without losing attached choices', () => {
  const source = M.importCommanderDeck(['Commander','1 The Prismatic Piper [colors=R]',
    '1 Sakashima of a Thousand Faces','Deck','1 Cryptic Spires [colors=U,R]','97 Mountain',
    'Sideboard','1 Sol Ring'].join('\n')).deck;
  const options = {commanders:source.commanders, auxiliaryV87:source.auxiliaryV87};
  assert.throws(() => W.build(options),/Pin Cryptic Spires/);
  const built = W.build({...options,keep:[{name:'Cryptic Spires',n:1}]});
  assert.deepEqual(built.auxiliaryV87,source.auxiliaryV87);
  assert.notEqual(built.auxiliaryV87.colors,source.auxiliaryV87.colors);
  assert.deepEqual(Array.from(W.stats(built).colors),['U','R']);
  assert.ok(W.validate(built).ok);
  assert.equal(W.suggest(built,{out:'Cryptic Spires'}).length,0);
});

test('the assistant respects a companion across fills and swap suggestions', () => {
  const options = {commanders:['Wilhelt, the Rotcleaver'],auxiliaryV87:{companion:'Gyruda, Doom of Depths'}};
  assert.throws(() => W.build({...options,keep:[{name:'Sol Ring',n:1}]}),/companion condition/);
  const built = W.build(options);
  assert.ok(W.validate(built).ok);
  assert.ok(built.cards.every(row => W.card(row.name).mv % 2 === 0));
  assert.ok(!built.cards.some(row => row.name === options.auxiliaryV87.companion));
  const suggestions = W.suggest(built,{out:built.cards[1].name});
  assert.ok(suggestions.length > 0);
  assert.ok(suggestions.every(row => row.mv % 2 === 0 && row.name !== options.auxiliaryV87.companion));
});

test('suggestions recognize creature types in a commander’s rules even when the leader lacks those types', () => {
  const deck = {commanders:['Kaalia of the Vast'],cards:[{name:'Kaalia of the Vast',n:1}]};
  const options = W.suggest(deck,{type:'Creature',pool:['Serra Angel','Savannah Lions']});
  assert.equal(options[0].name,'Serra Angel');
  assert.match(options[0].reason,/Angel/);
});

test('role counts exclude Treasure reminders, cycling, graveyard exile and damage confined to blockers', () => {
  for (const [name, role] of [
    ['Redcap Thief','Ramp'], ['Impulsive Pilferer','Ramp'], ['Gempalm Incinerator','Draw'],
    ['Izzet Chemister','Removal'], ['Magic Pot','Removal'], ['Ib Halfheart, Goblin Tactician','Wipe'],
    ['Desperate Gambit','Protection'],
  ]) assert.ok(!W.card(name).roles.includes(role), name);
  for (const [name, role] of [
    ['Sol Ring','Ramp'], ['Cultivate','Ramp'], ['Skullclamp','Draw'], ['Path to Exile','Removal'],
    ['Wrath of God','Wipe'], ['Swiftfoot Boots','Protection'],
  ]) assert.ok(W.card(name).roles.includes(role), name);

  for (const seed of [0,1,2,3]) {
    const deck = W.build({commanders:['Krenko, Mob Boss'],seed});
    const {roles} = W.stats(deck);
    assert.ok(roles.Ramp >= 10 && roles.Ramp <= 13);
    assert.ok(roles.Removal >= 8 && roles.Removal <= 12);
    assert.ok(roles.Creatures >= 23 && roles.Tokens >= 15);
    assert.ok(deck.cards.every(r => !/\bstickers?\b/i.test(W.card(r.name).def.oracle)));
  }
});
