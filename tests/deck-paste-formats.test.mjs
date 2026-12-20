import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine } from './helpers/load-engine.mjs';

const M = loadEngine();
const commander = "Yuriko, the Tiger's Shadow";
const check = lines => M.importCommanderDeck(lines.join('\n'));

test('counted and bracketed deck sections restore the mainboard and keep auxiliary groups separate', () => {
  const text = ['\ufeff// COMMANDER (1)', '1× ' + commander + ' (C18) 52 *F*', '',
    '[ARTIFACTS]', '• 1x[CMR:472] Sol Ring', '# Lands (98)', '98xIsland',
    '[Sideboard]', 'Artifacts (1)', '1 Arcane Signet', 'Maybeboard (1)', 'Creatures', '1 Not a real card',
    'Tokens (2)', '2 Token'].join('\r');
  const result = M.importCommanderDeck(text);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.deepEqual(Array.from(result.commanders), [commander]);
  assert.deepEqual(Array.from(result.parsed.cards, entry => entry.line), [2, 5, 7]);
  assert.deepEqual(Array.from(result.deck.auxiliaryV87.outsideGame), ['Arcane Signet']);
  assert.equal(result.summary.inputCards, 100);
  assert.ok(M.validateImportedDeckRecord(M.createImportedDeckRecord(result)).ok);
});

test('inline commanders, Archidekt tags, extra print metadata and ordinary card names coexist', () => {
  for (const first of ['CMDR: ' + commander, 'Commander: 1x ' + commander,
    '1 ' + commander + ' (C18) 52 [Commander{top}] *E*', '1 ' + commander + ' [Commander{top},Draw]',
    '1 ' + commander + ' [Draw, Commander{top}]']) {
    const result = check([first, '[Mainboard] (99)', '1 Sol Ring (C21:263) #Ramp', '98 Island',
      '1 Sol Ring [Maybeboard{noDeck}]', '1 Mountain [Future upgrades{noDeck}]']);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.deepEqual(Array.from(result.commanders), [commander]);
    assert.equal(result.parsed.ignored.length, 2);
  }
  const split = M.parseDeckText('1 Xantcha, Sleeper Agent\n1xXantcha, Sleeper Agent\n1 Wear // Tear\n1 +2 Mace');
  assert.deepEqual(Array.from(split.cards, row => row.name), ['Xantcha, Sleeper Agent', 'Xantcha, Sleeper Agent', 'Wear // Tear', '+2 Mace']);
});

test('lowercase imports reuse one catalog enumeration across all normalized lines', () => {
  const original = M.CARD_CATALOG;
  let scans = 0;
  M.CARD_CATALOG = new Proxy(original, { ownKeys(target) { scans++; return Reflect.ownKeys(target); } });
  try {
    const result = check(['Commander', commander.toLowerCase(), 'Main', '1 sol ring',
      '1 arcane signet', '1 brainstorm', '96 island']);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.equal(scans, 1);
  } finally {
    M.CARD_CATALOG = original;
  }
});

test('chosen colors remain intact beside commander and printing markers', () => {
  const result = check(['Commander: The Prismatic Piper [colors=R]', '1 Sakashima of a Thousand Faces *CMDR*',
    '1 Cryptic Spires [colors=U,R] (2X2) 332', '97 Mountain']);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.deepEqual(Array.from(result.summary.colorIdentity).sort(), ['R', 'U']);
  assert.deepEqual(Array.from(result.deck.auxiliaryV87.colors['Cryptic Spires']), ['U', 'R']);
});

test('a misspelling is a line-specific error and never becomes a substituted card', () => {
  for (const typo of ['Sol Rnig', 'Sol Rng', 'Sol Ringg', 'Sol Rung']) {
    const result = check(['Commander (1)', '1 ' + commander, 'Sideboard (1)', '1 Arcane Signet',
      '', '// Main deck', '98 Island', '1 ' + typo]);
    const error = result.errors.find(item => item.code === 'unknown-card');
    assert.equal(error?.line, 8);
    assert.match(error.message, /Line 8 .*Did you mean “Sol Ring”/);
    assert.equal(M.resolveDeckCardName(typo), null);
    assert.equal(result.ok, false);
    assert.equal(result.deck, null);
    assert.equal(result.summary.resolvedCards, 99);
  }
});

test('an invalid line or pasted URL cannot disappear beside a complete deck', () => {
  for (const row of ['0 Island', '-1 Island', '2.5 Island', '1x', 'https://moxfield.com/decks/example']) {
    const result = check(['[COMMANDER]', commander, '[MAINBOARD]', '99 Island', row]);
    assert.equal(result.summary.inputCards, 100);
    assert.equal(result.ok, false);
    assert.equal(result.errors[0].line, 5);
    assert.equal(result.errors[0].code, row.startsWith('https') ? 'deck-link' : 'invalid-card-line');
    assert.throws(() => M.createImportedDeckRecord(result), /valid/i);
  }
  for (const value of ['constructor', '__proto__', 'toString']) assert.equal(M.resolveDeckCardName(value), null);
});

test('singleton errors name the exact lines and a missing commander stays a manual choice', () => {
  const duplicate = check(['# Commander', commander, 'Deck (99)', '1 Ancient Tomb', '', '1 Balin’s Tomb', '97 Island']);
  assert.match(duplicate.errors.find(e => e.code === 'singleton')?.message, /lines 4, 6/);
  const missing = check(['1 ' + commander, '99 Island']);
  assert.equal(missing.ok, false);
  assert.match(missing.errors.find(e => e.code === 'missing-commander')?.message, /Yuriko, the Tiger's Shadow \*CMDR\*/);
  assert.equal(missing.commanders.length, 0);
});
