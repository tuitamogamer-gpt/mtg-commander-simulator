import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

function tools() {
  const values = new Map();
  const sandbox = {
    localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) },
    MTG: { DECKS: { Alpha: {}, Beta: {}, Imported: { custom: true } }, mv: cost => Number(cost) || 0 },
  };
  vm.runInNewContext(readFileSync(new URL('../src/modules/player-tools.js', import.meta.url), 'utf8'), sandbox);
  return { U: sandbox.MTG, sandbox, values };
}
const plain = value => JSON.parse(JSON.stringify(value));

test('quick-play lands requires explicit opt-in and survives other hand settings', () => {
  const { U, values } = tools();
  for (const invalid of [undefined, null, 'true', 1, {}]) {
    values.set('mtgPlayerPreferences', JSON.stringify({ quickPlayLands: invalid }));
    assert.equal(U.playerPreferences().quickPlayLands, false);
  }
  assert.equal(U.savePlayerPreferences({ quickPlayLands: true }), true);
  U.savePlayerPreferences({ handSize: 'large' });
  assert.equal(U.playerPreferences().quickPlayLands, true);
  U.savePlayerPreferences({ quickPlayLands: false });
  assert.equal(U.playerPreferences().quickPlayLands, false);
  assert.equal(U.playerPreferences().handSize, 'large');
});

test('the battlefield shows whole cards unless the player chose artwork', () => {
  const { U, values } = tools();
  assert.equal(U.playerPreferences().boardCards, 'card');
  // Stored automatically by the version that drew artwork by default.
  values.set('mtgPlayerPreferences', JSON.stringify({ boardCards: 'art' }));
  assert.equal(U.playerPreferences().boardCards, 'card');
  assert.equal(U.savePlayerPreferences({ boardCards: 'artwork' }), true);
  U.savePlayerPreferences({ handSize: 'large' });
  assert.equal(U.playerPreferences().boardCards, 'artwork');
});

test('combat animation defaults on, remembers explicit off and survives unrelated display settings', () => {
  const { U, values, sandbox } = tools();
  assert.equal(U.playerPreferences().combatAnimationEnabled, true);
  assert.equal(U.combatAnimationPreference(), true);
  for (const invalid of ['false', 0, null]) {
    values.set('mtgPlayerPreferences', JSON.stringify({ combatAnimationEnabled: invalid }));
    assert.equal(U.combatAnimationPreference(), true, 'only a boolean false disables playback');
  }
  assert.equal(U.setCombatAnimationPreference(false), true);
  U.savePlayerPreferences({ handSize: 'large' });
  assert.equal(JSON.parse(values.get('mtgPlayerPreferences')).combatAnimationEnabled, false);
  vm.runInNewContext(readFileSync(new URL('../src/modules/player-tools.js', import.meta.url), 'utf8'), sandbox);
  assert.equal(U.combatAnimationPreference(), false, 'a fresh page restores the saved choice');
  assert.equal(U.setCombatAnimationPreference(true), true);
  assert.equal(U.combatAnimationPreference(), true);
  assert.equal(U.playerPreferences().handSize, 'large', 'the toggle preserves other preferences');
});

test('combat animation choice still applies to the current browser session when storage is blocked', () => {
  const { U, sandbox } = tools();
  sandbox.localStorage = { getItem() { throw Error('blocked'); }, setItem() { throw Error('quota'); } };
  assert.equal(U.combatAnimationPreference(), true);
  assert.equal(U.setCombatAnimationPreference(false), false);
  assert.equal(U.combatAnimationPreference(), false);
  assert.equal(U.setCombatAnimationPreference(true), false);
  assert.equal(U.combatAnimationPreference(), true);
});

test('card backs use only approved local art and retain a session choice when storage is blocked', () => {
  const { U, values, sandbox } = tools();
  assert.equal(U.cardBackURL(), './assets/cardbacks/briar.webp');
  values.set('mtgPlayerPreferences', JSON.stringify({ cardBack: 'https://untrusted.test/secret-name' }));
  assert.equal(U.playerPreferences().cardBack, 'obsidian');
  assert.equal(U.cardBackURL(), './assets/cardbacks/obsidian.webp');
  assert.equal(U.selectCardBack('astral'), true);
  U.savePlayerPreferences({ handSize: 'large' });
  assert.equal(U.playerPreferences().cardBack, 'astral');
  assert.equal(U.cardBackURL(), './assets/cardbacks/astral.webp');
  sandbox.localStorage = { getItem() { throw Error('blocked'); }, setItem() { throw Error('quota'); } };
  assert.equal(U.selectCardBack('ember'), false);
  assert.equal(U.cardBackURL(), './assets/cardbacks/ember.webp');
  U.selectCardBack('javascript:alert(1)');
  assert.equal(U.cardBackURL(), './assets/cardbacks/obsidian.webp');
  assert.equal(Object.isFrozen(U.CARD_BACKS), true);
  assert.ok(U.CARD_BACKS.every(back => Object.isFrozen(back)));
});

test('card back CSS URLs resolve against the document for hosted and packaged entry points', () => {
  const { U, sandbox } = tools();
  let css;
  sandbox.URL = URL;
  sandbox.document = { baseURI: 'https://example.test/game/index.html', documentElement: { style: { setProperty(key, value) { if (key === '--card-back-image') css = value; } } } };
  U.applyCardBack();
  assert.equal(css, 'url("https://example.test/game/assets/cardbacks/briar.webp")');
  sandbox.document.baseURI = 'file:///bundle/index.html';
  U.selectCardBack('ember');
  assert.equal(css, 'url("file:///bundle/assets/cardbacks/ember.webp")');
});

test('Turbo is opt in and persists through preference updates', () => {
  const { U } = tools();
  assert.equal(U.playerPreferences().speed, 'normal');
  U.savePlayerPreferences({ speed: 'turbo' });
  U.savePlayerPreferences({ handSize: 'large' });
  assert.equal(U.playerPreferences().speed, 'turbo');
});

test('corrupt or unavailable browser storage cannot prevent player tools from loading', () => {
  const { U, values, sandbox } = tools();
  values.set('mtgPlayerPreferences', '{bad json');
  assert.equal(U.playerPreferences().deckView, 'gallery');
  values.set('mtgPlayerPreferences', JSON.stringify({ handSort: 'script', speed: 'invalid-speed', contrast: 'true', arenaBackground: 'https://untrusted.test/image', arenaDim: '75' }));
  assert.equal(U.playerPreferences().handSort, 'draw');
  assert.equal(U.playerPreferences().speed, 'normal');
  assert.equal(U.playerPreferences().contrast, false);
  assert.equal(U.playerPreferences().arenaBackground, 'table');
  assert.equal(U.playerPreferences().arenaDim, 30);
  U.savePlayerPreferences({ arenaBackground: 'moonlit-grove', arenaDim: 100 });
  assert.equal(U.playerPreferences().arenaBackground, 'moonlit-grove');
  assert.equal(U.playerPreferences().arenaDim, 75);
  U.savePlayerPreferences({ arenaDim: -10 });
  assert.equal(U.playerPreferences().arenaDim, 0);
  sandbox.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } };
  assert.equal(U.playerPreferences().handSize, 'standard');
  assert.equal(U.savePlayerPreferences({ handSize: 'large' }), false);
});

test('decks open newest first; the automatic name order stored by older versions does not override it', () => {
  const { U, values } = tools();
  assert.equal(U.playerPreferences().deckOrder, 'newest');
  values.set('mtgPlayerPreferences', JSON.stringify({ deckSort: 'name', handSort: 'mana' }));
  assert.equal(U.playerPreferences().deckOrder, 'newest');
  U.savePlayerPreferences({ deckOrder: 'name' });
  assert.equal(U.playerPreferences().deckOrder, 'name');
  U.savePlayerPreferences({ handSort: 'type' });
  assert.equal(U.playerPreferences().deckOrder, 'name', 'an explicit choice survives other preference changes');
  U.savePlayerPreferences({ deckOrder: 'sideways' });
  assert.equal(U.playerPreferences().deckOrder, 'newest');
});

test('saved pods preserve seats and rules without storing a seed, game state, or another account library', () => {
  const { U, sandbox } = tools();
  const state = { deck: 'Alpha', commanders: ['Commander'], ai: 2, aiDecks: ['Beta', '', ''], aiStyles: ['balanced'], difficulty: 'hard', diplomacyEnabled: true, seed: '0', hand: ['Secret'], resumeSave: { private: true } };
  assert.equal(U.savePod('Weekly table', state), true);
  const saved = plain(U.savedPods()[0].setup);
  assert.equal(saved.ai, 2);
  assert.equal(saved.difficulty, 'hard');
  assert.equal(saved.diplomacyEnabled, true);
  assert.equal(saved.aiDecks[0], 'Beta');
  assert.equal('seed' in saved, false);
  assert.equal('hand' in saved, false);
  assert.equal('resumeSave' in saved, false);
  sandbox.MTGAccount = { user: { id: 'other-account' } };
  assert.equal(U.savedPods().length, 0);
  sandbox.MTGAccount = null;
  assert.equal(U.savedPods().length, 1);
  assert.equal(U.removePod('Weekly table'), true);
  assert.equal(U.savedPods().length, 0);
  const corrupt = U.podSnapshot({ ai: 2.8, aiDecks: 'Beta', aiStyles: [{ code: 'ignored' }], diplomacyEnabled: 'false' });
  assert.equal(corrupt.ai, 2);
  assert.deepEqual(plain(corrupt.aiDecks), ['', '', '']);
  assert.equal(corrupt.aiStyles[0], 'random');
  assert.equal(corrupt.diplomacyEnabled, false);
  for (let i = 0; i < 6; i++) assert.equal(U.savePod(`Pod ${i}`, state), true);
  assert.equal(U.savePod('Seventh pod', state), false);
  assert.equal(U.savedPods().length, 6);
  assert.equal(U.savedPods().some(pod => pod.name === 'Pod 0'), true, 'saving never silently removes an older pod');
  assert.equal(U.savePod('Pod 0', state), true, 'an existing pod can be updated at the limit');
});

test('illustrated playmats and sleeves start paired but persist independently', () => {
  const { U } = tools();
  assert.equal(U.playerPreferences().playmat, 'briar');
  assert.equal(U.playerPreferences().playmatStrength, 90);
  for (const id of ['briar', 'cinder', 'tide', 'harbor', 'sunspire']) {
    const mat = U.playmatPreset(id);
    assert.equal(mat.sleeve, id);
    U.savePlayerPreferences({ playmat: id, playmatStrength: 122 });
    assert.equal(U.playerPreferences().playmatStrength, 100);
    U.selectCardBack(mat.sleeve);
    assert.equal(U.cardBackURL(), `./assets/cardbacks/${id}.webp`);
    U.selectCardBack('ember');
    assert.equal(U.playerPreferences().playmat, id);
  }
  U.savePlayerPreferences({ playmat: 'felt', cardBack: 'obsidian', playmatStrength: 15 });
  U.savePlayerPreferences({ handSize: 'large' });
  assert.equal(U.playerPreferences().playmat, 'felt');
  assert.equal(U.playerPreferences().cardBack, 'obsidian');
  assert.equal(U.playerPreferences().playmatStrength, 15);
});

test('playmat preferences survive later setting changes and keep artwork strength within the readable range', () => {
  const { U, values } = tools();
  U.savePlayerPreferences({ playmat: 'grove', playmatStrength: 30 });
  U.savePlayerPreferences({ handSize: 'large' });
  assert.equal(U.playerPreferences().playmat, 'grove');
  assert.equal(U.playerPreferences().playmatStrength, 30);
  U.savePlayerPreferences({ playmatStrength: 100 });
  assert.equal(U.playerPreferences().playmatStrength, 35);
  U.savePlayerPreferences({ playmat: 'none', playmatStrength: -5 });
  assert.equal(U.playerPreferences().playmat, 'none');
  assert.equal(U.playerPreferences().playmatStrength, 0);
  values.set('mtgPlayerPreferences', JSON.stringify({ playmat: 'https://untrusted.test/image', playmatStrength: '99' }));
  assert.equal(U.playerPreferences().playmat, 'felt');
  assert.equal(U.playerPreferences().playmatStrength, 20);
});

test('recent decks are unique and never expose an imported list on the shared landing page', () => {
  const { U } = tools();
  U.rememberDeck('Alpha'); U.rememberDeck('Beta'); U.rememberDeck('Alpha'); U.rememberDeck('Imported');
  assert.deepEqual(plain(U.recentDecks()), ['Alpha', 'Beta']);
});

test('sorting a hand never changes engine order or card identities', () => {
  const { U } = tools();
  const cards = [
    { name: 'Z spell', mv: 4, def: { types: ['Instant'] } },
    { name: 'Basic land', mv: 0, def: { types: ['Land'] } },
    { name: 'A creature', mv: 2, def: { types: ['Creature'] } },
  ];
  const original = cards.slice();
  assert.deepEqual(U.sortHandForDisplay(cards, 'mana').map(card => card.name), ['Basic land', 'A creature', 'Z spell']);
  assert.deepEqual(U.sortHandForDisplay(cards, 'name').map(card => card.name), ['A creature', 'Basic land', 'Z spell']);
  assert.deepEqual(cards, original);
  assert.equal(U.sortHandForDisplay(cards, 'type')[2], cards[0]);
});

test('card search reads only visible zones and excludes opponents face-down and foretold identities', () => {
  const { U } = tools();
  const viewer = { name: 'You', hand: [], command: [], graveyard: [], exile: [] };
  const opponent = { name: 'Opponent', command: [], graveyard: [], exile: [] };
  Object.defineProperty(opponent, 'hand', { get() { throw new Error('private hand read'); } });
  Object.defineProperty(opponent, 'library', { get() { throw new Error('private library read'); } });
  const card = (name, owner, zone, extra = {}) => ({ name, owner, ctrl: owner, zone, def: { types: ['Creature'] }, ...extra });
  viewer.hand.push(card('Own spell', viewer, 'hand'));
  opponent.graveyard.push(card('Public graveyard', opponent, 'graveyard'));
  opponent.exile.push(card('Secret foretold card', opponent, 'exile', { meta: { foretold: true } }));
  const faceDown = card('Secret creature', opponent, 'battlefield', { faceDown: true });
  const battlefield = card('Visible creature', opponent, 'battlefield');
  const game = { players: [viewer, opponent], bf: () => [faceDown, battlefield], stack: [{ card: battlefield }] };
  const result = U.searchableCards(game, viewer);
  assert.deepEqual(plain(result.map(item => item.card.name)), ['Own spell', 'Visible creature', 'Public graveyard']);
  assert.ok(!result.some(item => item.text.includes('secret')));
});

test('mana curve weights quantities, excludes lands and groups seven-plus mana cards', () => {
  const { U } = tools();
  U.DEFS = { Land: { types: ['Land'] }, Two: { types: ['Creature'], cost: '2' }, Eight: { types: ['Sorcery'], cost: '8' } };
  const result = U.deckManaCurve({ cards: [{ name: 'Land', n: 4 }, { name: 'Two', n: 2 }, { name: 'Eight', n: 1 }] });
  assert.equal(result.lands, 4);
  assert.equal(result.spells, 3);
  assert.equal(result.average, 4);
  assert.deepEqual(plain(result.bins), [0, 0, 2, 0, 0, 0, 0, 1]);
});

test('table studio applies one validated pair and preserves unrelated preferences',()=>{
  const {U,values}=tools();
  U.savePlayerPreferences({speed:'turbo',handSize:'large',quickPlayLands:true,playmat:'tide',cardBack:'ember'});
  const saved=values.get('mtgPlayerPreferences');
  for (const options of [['harbor','sunwheel'],['none','briar'],['harbor','https://bad.test'],['ember','tide']]) {
    assert.throws(()=>U.applyTableDesign(...options),/Unknown table design/);
    assert.equal(values.get('mtgPlayerPreferences'),saved);
    assert.equal(U.selectedCardBack().id,'ember');
  }
  let writes=0;
  const write=U.writePreference;
  U.writePreference=(...args)=>{writes++;return write(...args);};
  assert.equal(U.applyTableDesign('harbor','tide',58),true);
  assert.equal(writes,1);
  const prefs=U.playerPreferences();
  assert.equal(prefs.playmat,'harbor');
  assert.equal(prefs.cardBack,'tide');
  assert.equal(U.selectedCardBack().id,'tide');
  assert.equal(prefs.playmatStrength,60);
  assert.equal(prefs.handSize,'large');
  assert.equal(prefs.speed,'turbo');
  assert.equal(prefs.quickPlayLands,true);
});

test('table studio keeps both choices for the session when local storage is blocked',()=>{
  const {U,sandbox}=tools();
  sandbox.localStorage={getItem(){throw Error('blocked');},setItem(){throw Error('quota');}};
  assert.equal(U.applyTableDesign('briar','harbor',85),false);
  assert.equal(U.playerPreferences().playmat,'briar');
  assert.equal(U.playerPreferences().playmatStrength,85);
  assert.equal(U.playerPreferences().cardBack,'harbor');
  assert.equal(U.cardBackURL(),'./assets/cardbacks/harbor.webp');
});

test('search never dereferences a hidden identity, including private sources referenced by abilities on the stack', () => {
  const { U } = tools();
  const viewer = { name:'You', hand:[] }, rival = {name:'Rival', exile:[]};
  const secret = (zone, extra = {}) => ({
    zone, owner:rival, ctrl:rival, ...extra,
    get def() { throw Error('read hidden definition'); },
    get name() { throw Error('read hidden name'); },
    get mv() { throw Error('read hidden mana value'); },
  });
  const hidden = [secret('battlefield', {faceDown:true}), secret('battlefield', {hidden:true}),
    secret('battlefield', {presentation:{hidden:true}}), secret('battlefield', {phasedOut:true}), secret('unknown')];
  rival.exile.push(secret('exile', {meta:{faceDown:true}}), secret('exile', {meta:{foretold:true}}));
  const publicSpell = { name:'Spell', owner:rival, ctrl:rival, zone:'stack', def:{types:['Instant']} };
  const game = {players:[viewer,rival], bf:() => hidden, stack:[
    {card:secret('hand')}, {card:secret('library')}, {card:secret('unknown')},
    {card:secret('stack'), castOpts:{faceDownCast:'morph'}}, {card:publicSpell, ctrl:viewer},
  ]};
  const cards = U.searchableCards(game, viewer);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].seat, 0);
  assert.equal(cards[0].scope, 'stack');
  assert.equal(cards[0].card, publicSpell);
});
