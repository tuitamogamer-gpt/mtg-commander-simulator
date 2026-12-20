import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = vm.createContext({});
for (const file of ['daily-decks', 'quick-match']) {
  vm.runInContext(readFileSync(new URL(`../src/modules/${file}.js`, import.meta.url), 'utf8'), context);
}
const { DAILY_DECKS: decks, decodeQuickMatch: decode } = context.MTG;

test('public matchup codes keep the seed, versioned deck indices and explicit AI seats', () => {
  const original = decode('1.2.917231.0.3.1.4');
  assert.deepEqual(JSON.parse(JSON.stringify(original)), {
    deck: 'Abzan Armor', seed: '917231', difficulty: 'hard', ai: 3,
    aiDecks: ['Blame Game', 'Animated Army', 'Blight Curse'],
    aiStyles: ['balanced', 'aggressive', 'opportunist'],
    aiRandomCommanders: false, sumPartnerDamage: false, diplomacyEnabled: false,
  });
  original.aiDecks[0] = 'My own deck';
  original.aiStyles.pop();
  const again = decode('1.2.917231.0.3.1.4');
  assert.equal(again.aiDecks[0], 'Blame Game');
  assert.equal(again.aiStyles.length, 3);
});

test('two and three player links support both seed boundaries and the last public precon', () => {
  const duel = decode('1.0.1.0.' + (decks.length - 1));
  assert.equal(duel.ai, 1);
  assert.equal(duel.aiDecks[0], decks.at(-1)[0]);
  assert.equal(duel.difficulty, 'easy');
  assert.equal(duel.seed, '1');
  assert.deepEqual([...duel.aiStyles], ['balanced']);
  const trio = decode('1.1.99999999.3.2.1');
  assert.equal(trio.seed, '99999999');
  assert.equal(trio.difficulty, 'normal');
  assert.equal(trio.ai, 2);
  assert.equal(trio.aiDecks.length, 2);
  assert.deepEqual([...trio.aiStyles], ['balanced', 'aggressive']);
  assert.equal(new Set(decks.map(row => row[0])).size, decks.length);
});

test('invalid, ambiguous or non-public matchup payloads are rejected', () => {
  for (const bad of [
    null, undefined, 1, {}, ['1.1.9.0.1'], '', '2.1.9.0.1', '1.3.9.0.1',
    '1.1.0.0.1', '1.1.-1.0.1', '1.1.01.0.1', '1.1.100000000.0.1',
    '1.1.9.0', '1.1.9.0.1.2.3.4', '1.1.9.0.0', '1.1.9.0.1.2.1',
    '1.1.9.0.01', '1.1.9.0.-1', '1.1.9.0.' + decks.length,
    '1.1.9.0.My deck', ' 1.1.9.0.1', '1.1.9.0.1?user=private',
  ]) assert.equal(decode(bad), null, String(bad));
});
