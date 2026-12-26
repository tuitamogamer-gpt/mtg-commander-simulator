import test from 'node:test';
import assert from 'node:assert/strict';
import { loadStartupEngine } from './helpers/load-engine.mjs';

const env = loadStartupEngine();
const M = env.MTG;
const storage = new Map();
env.sandbox.localStorage = {
  setItem: (key, value) => storage.set(key, value),
  getItem: key => storage.get(key) ?? null,
  removeItem: key => storage.delete(key),
};

test('bracket is an opponent ceiling and keeps eligible seats without repeats', () => {
  const state = {deck:'Elven Council', ai:3, aiDecks:['Abzan Armor','Draconic Destruction','Draconic Destruction'], botBracket:2};
  const names = M.soloBracketSeats(state,M.mulberry32(29));
  assert.equal(names[1],'Draconic Destruction');
  assert.ok(!names.includes('Abzan Armor'));
  assert.equal(new Set([...names,state.deck]).size,4);
  assert.ok(names.every(name => M.soloFitsBracket(M.DECKS[name],2)));
  assert.equal(state.aiDecks[0],'Abzan Armor');
  assert.equal(M.soloBracketSeats({...state,botBracket:3})[0],'Abzan Armor');
  assert.equal(M.oracleCatalogComplete(),false);
});

test('match fills compatible seats with nearby curves, respects chosen decks and leaves inactive seats alone', () => {
  const state = {deck:'Elven Council', ai:2, aiDecks:['Draconic Destruction','Abzan Armor','Animated Army'], botBracket:0};
  const match = M.matchSoloOpponents(state,M.mulberry32(11));
  assert.equal(match.botBracket,2);
  assert.equal(match.aiDecks[0],state.aiDecks[0]);
  assert.equal(match.aiDecks[2],state.aiDecks[2]);
  assert.equal(new Set([state.deck,...match.aiDecks]).size,4);
  assert.ok(M.soloFitsBracket(M.DECKS[match.aiDecks[1]],2));
  const mine = M.deckManaCurve(M.DECKS[state.deck]);
  const other = M.deckManaCurve(M.DECKS[match.aiDecks[1]]);
  assert.ok(Math.abs(mine.average-other.average)<0.3);
  assert.ok(Math.abs(mine.lands-other.lands)<=2);
  assert.equal(state.aiDecks[1],'Abzan Armor');
  assert.equal(state.botBracket,0);
  assert.equal(M.oracleCatalogComplete(),false);
});

test('working lists keep versions separate, migrate legacy data and bound the owner shelf', () => {
  env.sandbox.MTGAccount = {user:{id:'shelf'}};
  try {
    const shelf = M.workshopStorage();
    const draft = id => ({id,deck:{name:'Deck '+id,commanders:['A'],cards:[{name:'A',n:1}]}});
    const legacy = draft('old');
    delete legacy.id;
    storage.set('mtgWorkshopDraft.v1:shelf',JSON.stringify(legacy));
    assert.equal(shelf.draft().deck.name,'Deck old');
    shelf.writeDraft(draft('a'));
    shelf.writeDraft(draft('b'));
    shelf.writeDraft({...draft('a'),pins:['A']});
    assert.deepEqual(Array.from(shelf.drafts(),d=>d.deck.name),['Deck a','Deck b','Deck old']);
    assert.equal(shelf.draft().pins[0],'A');
    for(let i=0;i<8;i++) shelf.writeDraft(draft('list'+i));
    assert.deepEqual(Array.from(shelf.drafts(),d=>d.id),['list7','list6','list5','list4','list3','list2']);
    assert.equal(shelf.records().length,0);
    env.sandbox.MTGAccount = null;
    assert.throws(()=>shelf.drafts(),/Profile changed/);
  } finally { env.sandbox.MTGAccount = null; }
});

const list = name => {
  const copy = M.deckWorkshop.copy(M.DECKS[name]);
  copy.name = name + ' test';
  return M.deckWorkshop.validate(copy);
};

test('drafts are owner-scoped and device saves reuse a checked guest deck without replacing the original', () => {
  env.complete();
  const guest = M.workshopStorage();
  const deck = M.DECKS['Abzan Armor'], original = JSON.stringify(deck);
  guest.writeDraft({deck:{name:'Incomplete',cards:[],commanders:[]}});
  assert.equal(guest.records().length,0);
  const v = list('Abzan Armor');
  const saved = guest.save(v);
  const pod = M.workshopPod([v]);
  assert.equal(pod[0].name,saved.name);
  M.releaseWorkshopDecks();
  assert.ok(M.DECKS[saved.name]?.custom);
  assert.equal(JSON.stringify(deck),original);
  env.sandbox.MTGAccount = { user:{id:'different'} };
  assert.throws(() => guest.save(v),/Profile/);
  const device = M.workshopStorage();
  assert.equal(device.draft(),null);
  const other = device.save(v);
  assert.equal(device.records().length,1);
  device.remove(other);
  assert.equal(device.records().length,0);
  env.sandbox.MTGAccount = null;
  assert.equal(guest.draft().deck.name,'Incomplete');
  assert.equal(guest.records().length,1);
});

test('four temporary decks stay out of My Library, survive a saved pod and support a new game', () => {
  env.complete();
  const names = ['Elven Council','Draconic Destruction','Animated Army','Klingon Fury'];
  const before = M.workshopStorage().records().length;
  const records = M.workshopPod(names.map(list));
  const setup = {deck:records[0].name,commanders:records[0].commanders,aiDecks:records.slice(1).map(r=>r.name),
    ai:3,botBracket:4,workshopRecords:records};
  assert.ok(M.savePod('Draft night',setup));
  assert.equal(M.workshopStorage().records().length,before);
  M.releaseWorkshopDecks();
  assert.ok(records.every(r=>!M.DECKS[r.name]));
  const saved = M.savedPods()[0].setup;
  const bad = structuredClone(saved);
  bad.workshopRecords[3].cards[1].n += 2;
  assert.throws(()=>M.reopenWorkshopPod(bad));
  assert.ok(records.every(r=>!M.DECKS[r.name]));
  const restored = M.reopenWorkshopPod(saved);
  assert.equal(restored.snapshot.botBracket,4);
  assert.equal(restored.records.length,4);
  const decks = M.selectAIDecks(restored.snapshot.deck,3,restored.snapshot.aiDecks,M.mulberry32(1));
  assert.deepEqual([...decks],Array.from(setup.aiDecks));
  const game = M.newGame({humanDeck:restored.snapshot.deck, humanCommanders:setup.commanders,
    aiDecks:decks,aiStyles:['balanced','aggressive','balanced'],seed:29,paced:false});
  assert.equal(game.players.length,4);
  assert.ok(game.players.every(p=>p.deck.custom && p.library.length + p.command.length + p.hand.length === 100));
  M.releaseWorkshopDecks();
});
