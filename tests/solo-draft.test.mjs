import test from 'node:test';
import assert from 'node:assert/strict';
import { loadStartupEngine } from './helpers/load-engine.mjs';

const runtime = loadStartupEngine();
runtime.complete();
const M = runtime.MTG;
const D = M.soloDraft;
const setup = {source:'Draconic Destruction',seed:3818};
function finish(state, pick = () => state.recommend()) {
  while (!state.complete) state.pick(pick());
  return D.review(state);
}
function checkDecks(state, review) {
  const game = new M.Game({seed:state.seed,paced:false});
  assert.equal(review.validations.length,4);
  assert.equal(new Set(review.validations.map(v => v.deck.name)).size,4);
  for (const [i,v] of review.validations.entries()) {
    const player = state.players[i];
    assert.ok(v.ok);
    assert.equal(v.summary.inputCards,100);
    assert.equal(v.summary.engineCertified,v.summary.uniqueCards);
    assert.deepEqual(Array.from(v.commanders),Array.from(player.commanders));
    assert.ok(!v.warnings.some(w => w.code === 'commander-legality'));
    const restored = M.validateImportedDeckRecord(M.createImportedDeckRecord(v));
    assert.ok(restored.ok);
    const seat = game.addPlayer('Seat ' + i,restored.deck,null,i !== 0);
    seat.chosenCommanders = restored.commanders;
    game.buildDeck(seat,restored.deck,M.DEFS);
    // A double-faced commander displays its front name in the command zone.
    assert.equal(seat.command.length,player.commanders.length);
    player.commanders.forEach((name,j) => assert.equal(seat.command[j].def,M.DEFS[name]));
    assert.equal(seat.library.length + seat.command.length,100);
    if (state.mode === 'full') {
      for (const {name} of v.deck.cards) {
        assert.ok(v.commanders.includes(name) || M.deckWorkshop.card(name).basic || player.picks.includes(name),
          name + ' came from outside the drafted pool');
      }
    }
  }
}

test('draft picks advance four simultaneous seats and alternate the passing direction', () => {
  const state = D.create(setup);
  const opening = state.pack;
  const choice = opening[2];
  assert.throws(() => state.pick('Black Lotus'),/this pack/);
  assert.throws(() => D.review(state),/Finish picking/);
  assert.equal(state.picked,0);
  state.pick(choice);
  assert.equal(state.players[0].picks[0],choice);
  assert.ok(state.players.every(p => p.picks.length === 1));
  assert.equal(state.origin,3);
  assert.equal(state.pack.length,11);
  for (let i = 0; i < 3; i++) state.pick(state.pack[0]);
  assert.equal(state.origin,0);
  assert.equal(state.pack.length,8);
  assert.ok(state.pack.every(n => opening.includes(n) && n !== choice));
  while (state.round === 1) state.pick(state.pack[0]);
  assert.equal(state.round,2);
  assert.equal(state.direction,-1);
  state.pick(state.pack[0]);
  assert.equal(state.origin,1);
  const lists = finish(state);
  assert.equal(state.picked,72);
  assert.equal(new Set(state.players.flatMap(p => p.picks)).size,288);
  assert.equal(state.recommend(),null);
  assert.throws(() => state.pick(choice));
  checkDecks(state,lists);
});

test('same draft seed, commander and picks give the same lists, including partners and colorless basics', () => {
  for (const source of ['Turtle Power','Eldrazi Unbound']) {
    const original = JSON.stringify(M.DECKS[source]);
    const a = D.create({...setup,source});
    const b = D.create({...setup,source});
    const other = D.create({source,seed:1});
    assert.notDeepEqual(Array.from(a.pack),Array.from(other.pack));
    const first = finish(a);
    const second = finish(b);
    assert.deepEqual(first.validations.map(v=>v.deck),second.validations.map(v=>v.deck));
    assert.equal(first.deck.commanders.length,source === 'Turtle Power' ? 2 : 1);
    if (source === 'Eldrazi Unbound') assert.ok(first.deck.cards.some(c => c.name === 'Wastes'));
    assert.equal(original,JSON.stringify(M.DECKS[source]));
    checkDecks(a,first);
  }
});

test('a review swaps drafted spells only and undo restores the exact deck and reserve', () => {
  const state = D.create({...setup,source:'Quantum Quandrix'});
  const review = finish(state);
  const before = review.deck;
  const reserve = review.side;
  const land = before.cards.find(c => M.deckWorkshop.card(c.name).basic).name;
  const out = before.cards.find(c => state.players[0].picks.includes(c.name)).name;
  const incoming = reserve[0];
  assert.throws(() => review.swap(before.commanders[0],incoming));
  assert.throws(() => review.swap(land,incoming));
  assert.throws(() => review.swap(out,'Black Lotus'));
  assert.equal(review.edits,0);
  review.swap(out,incoming);
  assert.ok(review.side.includes(out));
  assert.ok(review.deck.cards.some(c => c.name === incoming));
  assert.equal(review.edits,1);
  checkDecks(state,review);
  review.undo();
  assert.equal(review.deck,before);
  assert.deepEqual(review.side,reserve);
  assert.equal(review.edits,0);
});

test('upgrades keep the precon intact, fix the singleton exception and pass one eight-card pack', () => {
  for (const source of ['Upgrades Unleashed','Turtle Power','Family Matters']) {
    const original = JSON.stringify(M.DECKS[source]);
    const state = D.create({mode:'upgrade',source,seed:72});
    const r = finish(state);
    assert.equal(state.picked,8);
    assert.equal(r.side.length,8);
    assert.deepEqual(r.side,state.players[0].picks);
    if (source === 'Upgrades Unleashed') assert.equal(r.deck.cards.find(c => c.name === 'Mossfire Valley').n,1);
    const outgoing = r.deck.cards.find(c => c.n === 1 && !r.deck.commanders.includes(c.name) &&
      !M.deckWorkshop.card(c.name).types.includes('Land')).name;
    r.swap(outgoing,r.side[0]);
    checkDecks(state,r);
    assert.equal(original,JSON.stringify(M.DECKS[source]));
  }
});

test('draft checks setup and canonicalizes split spell identities before filtering colors', () => {
  assert.throws(() => D.create({...setup,seed:0}));
  assert.throws(() => D.create({...setup,source:'No such precon'}));
  for (const source of ['Mind Seize','Quantum Quandrix']) {
    const seed = 1203 + D.choices('full').findIndex(s=>s.deck.name === source);
    const state = D.create({source,seed});
    const lists = finish(state,() => state.pack[0]);
    for (const p of state.players) for (const name of p.picks) {
      assert.equal(M.resolveDeckCardName(name),name);
      assert.ok(M.cardColorIdentity(M.DEFS[name]).every(c=>p.colors.includes(c)));
    }
    checkDecks(state,lists);
  }
});

const wire = value => JSON.parse(JSON.stringify(value));
test('resume replays legal picks with the same bots, pack, advice and highlighted spell', () => {
  const state = D.create({...setup,strategy:'Counters'});
  for (let i = 0; i < 16; i++) state.pick(state.pack.at(-1));
  const selected = state.pack[3];
  const data = wire(D.snapshot(state,null,selected));
  const copy = D.restore(data);
  assert.equal(copy.selected,selected);
  assert.deepEqual(copy.state.pack,state.pack);
  assert.deepEqual(copy.state.players.map(p => p.picks),state.players.map(p => p.picks));
  assert.equal(copy.state.recommend(),state.recommend());
  assert.equal(copy.state.advice(selected),state.advice(selected));
  assert.equal(copy.state.advice('Black Lotus'),'');
  assert.deepEqual(finish(copy.state).deck,finish(state).deck);
  assert.equal(data.picks.length,16);
  for (const bad of [{version:0},{mode:'toString'},{strategy:'bad'},{seed:-1},
    {picks:['Black Lotus']},{picks:Array(73).fill(selected)},{pack:[]},{selected:'Forest'},
    {seats:[]},{review:{swaps:[]}}]) assert.throws(() => D.restore({...data,...bad}));
});

test('review checkpoints restore committed swaps and bounded undo without admitting new cards', () => {
  const state = D.create({...setup,mode:'upgrade'});
  const lists = finish(state);
  let out = lists.deck.cards.find(c => c.n === 1 && !lists.deck.commanders.includes(c.name) &&
    !M.deckWorkshop.card(c.name).types.includes('Land')).name;
  const before = lists.deck;
  const change = lists.preview(out,lists.side[0]);
  assert.equal(lists.deck,before);
  assert.equal(lists.edits,0);
  for (let i = 0; i < 35; i++) {
    const incoming = lists.side[i % lists.side.length];
    lists.swap(out,incoming);
    if (i === 0) assert.deepEqual(lists.deck.cards,change.cards);
    out = incoming;
  }
  const data = wire(D.snapshot(state,lists));
  const copy = D.restore(data);
  assert.equal(copy.lists.edits,32);
  assert.deepEqual(copy.lists.side,lists.side);
  assert.deepEqual(copy.lists.validations.map(v => v.deck),lists.validations.map(v => v.deck));
  for (let i = 0; i < 32; i++) { lists.undo(); copy.lists.undo(); }
  assert.deepEqual(lists.deck,copy.lists.deck);
  checkDecks(state,copy.lists);
  for (const bad of [{active:[]},{base:['Forest']},{swaps:[['Forest','Island']]},
    {swaps:Array(33).fill(data.review.swaps[0])}]) {
    assert.throws(() => D.restore({...data,review:{...data.review,...bad}}));
  }
  data.review.base[0] = 'Black Lotus';
  assert.throws(() => D.restore(data));
});

test('a draft belongs to its local profile, survives a failed write and cannot overwrite a newer tab', () => {
  const saved = new Map();
  let full = false;
  runtime.sandbox.localStorage = {
    getItem:key => saved.get(key) ?? null,
    setItem:(key,value) => { if (full) throw new Error('Quota exceeded'); saved.set(key,value); },
    removeItem:key => saved.delete(key),
  };
  try {
    const guest = D.storage(), otherTab = D.storage();
    assert.equal(guest.load(),null);
    assert.equal(otherTab.load(),null);
    const state = D.create(setup);
    const draft = D.snapshot(state);
    guest.save(draft);
    assert.throws(() => otherTab.save(draft),/another tab/);
    assert.throws(() => otherTab.clear(),/another tab/);
    state.pick(state.recommend());
    full = true;
    assert.throws(() => guest.save(D.snapshot(state)),/Quota/);
    full = false;
    assert.equal(guest.load().state.picked,0);
    runtime.sandbox.MTGAccount = {user:{id:'alice'}};
    const alice = D.storage();
    assert.equal(alice.load(),null);
    alice.save(D.snapshot(state));
    assert.throws(() => guest.save(draft),/Profile/);
    assert.throws(() => guest.clear(),/Profile/);
    assert.equal(alice.load().state.picked,1);
    alice.clear();
    assert.equal(alice.load(),null);
    runtime.sandbox.MTGAccount = null;
    assert.equal(guest.load().state.picked,0);
    saved.set('mtgSoloDraft.v1:guest','malformed');
    assert.throws(() => guest.load());
    assert.equal(saved.get('mtgSoloDraft.v1:guest'),'malformed');
    guest.save(draft);
    assert.deepEqual(guest.load().state.pack,draft.pack);
    guest.clear();
    assert.equal(saved.size,0);
  } finally {
    delete runtime.sandbox.MTGAccount;
    delete runtime.sandbox.localStorage;
  }
});
