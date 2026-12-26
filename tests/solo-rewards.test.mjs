import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const setup = { deck: 'Trial', ai: 3, seed: '14' };
const day = '2026-12-20';
const plain = item => JSON.parse(JSON.stringify(item));
function tools(values = new Map()) {
  const sandbox = {
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  };
  for (const file of ['player-tools', 'deck-sleeves', 'solo-rewards', 'daily-decks', 'daily-pod']) {
    runInNewContext(readFileSync(new URL(`../src/modules/${file}.js`, import.meta.url), 'utf8'), sandbox);
  }
  return { U: sandbox.MTG, sandbox, values };
}

test('only Solo matches count, and a match earns its rewards once across resumes', () => {
  const { U, values } = tools();
  for (const invalid of [null, { ...setup, mode: 'live' }, { ...setup, onlineBridge: {} },
    { ...setup, liveSession: {} }, { ...setup, diagnosticReplay: true }]) {
    assert.equal(U.recordSoloRewards(invalid, true, 'blocked'), null);
  }
  for (const bad of [null, '', ' ', ['id'], 123, 'x'.repeat(140)]) assert.equal(U.recordSoloRewards(setup, true, bad), null);
  assert.equal(values.size, 0);
  assert.deepEqual(plain(U.recordSoloRewards(setup, false, 'a').earned), []);
  assert.equal(U.recordSoloRewards(setup, true, 'a').wins, 0);
  assert.deepEqual(plain(U.recordSoloRewards(setup, true, 'b').earned), ['sunwheel']);
  const resumed = tools(values).U;
  assert.equal(resumed.recordSoloRewards(setup, true, 'b').duplicate, true);
  assert.deepEqual(plain(resumed.recordSoloRewards(setup, true, 'c').earned), []);
  assert.deepEqual(plain(resumed.recordSoloRewards(setup, true, 'd').earned), ['prism']);
  assert.equal(resumed.soloRewardProgress().wins, 3);
});

test('a Daily pod completion earns Aurora even on a loss, and a Daily victory counts as a Solo win', () => {
  const { U } = tools();
  const daily = U.dailyPod(day);
  const modified = { ...daily, aiDecks: daily.aiDecks.slice().reverse() };
  assert.equal(U.dailyChallengeDate(modified), undefined);
  assert.equal(U.recordSoloRewards(modified, false, 'regular').daily, 0);
  U.recordDailyResult(daily, false, 12);
  assert.deepEqual(plain(U.recordSoloRewards(daily, false, 'daily-1').earned), ['aurora']);
  assert.equal(U.recordSoloRewards(daily, false, 'daily-1').daily, 1);
  const won = tools().U.recordSoloRewards(daily, true, 'daily-2');
  assert.deepEqual(plain(won.earned), ['sunwheel', 'aurora']);
  assert.equal(won.daily, 1);
  assert.equal(won.wins, 1);
});

test('art stays locked until earned, then equips independently alongside all free designs', () => {
  const { U, values } = tools();
  const free = U.CARD_BACKS.filter(U.cosmeticAvailable);
  assert.equal(free.length, 6);
  assert.equal(U.PLAYMATS.filter(U.cosmeticAvailable).length, 8);
  for (const id of ['sunwheel', 'aurora', 'prism']) assert.equal(U.equipSoloReward(id, true), false);
  U.savePlayerPreferences({ cardBack: 'sunwheel', playmat: 'aurora', foil: 'prism' });
  assert.equal(U.selectedCardBack().id, 'obsidian');
  assert.equal(U.playerPreferences().playmat, 'felt');
  assert.equal(U.playerPreferences().foil, 'none');
  U.savePlayerPreferences({ cardBack: 'tide', playmat: 'briar', foil: 'none' });
  U.recordSoloRewards(U.dailyPod(day), true, 'solo-1');
  U.recordSoloRewards(setup, true, 'solo-2');
  U.recordSoloRewards(setup, true, 'solo-3');
  assert.equal(U.selectedCardBack().id, 'tide', 'unlock should never force a design');
  for (const id of ['sunwheel', 'aurora', 'prism']) assert.equal(U.equipSoloReward(id, true), true);
  assert.equal(U.CARD_BACKS.filter(U.cosmeticAvailable).length, 7);
  const loaded = tools(values).U;
  assert.equal(loaded.deckSleeveSpec({ commanderNames: ['Player'] }).frame.id, 'sunwheel');
  assert.equal(loaded.playerPreferences().playmat, 'aurora');
  assert.equal(loaded.playmatLimit('aurora'), 100);
  assert.equal(loaded.playerPreferences().foil, 'prism');
  assert.ok(existsSync(new URL('../' + loaded.cardBackURL(), import.meta.url)));
  assert.ok(existsSync(new URL('../assets/playmats/aurora.svg', import.meta.url)));
  loaded.equipSoloReward('prism', false);
  assert.equal(loaded.playerPreferences().foil, 'none');
  for (const preset of free) {
    loaded.selectCardBack(preset.id);
    assert.equal(loaded.selectedCardBack().id, preset.id);
    assert.equal(loaded.playerPreferences().playmat, 'aurora');
  }
});

test('invalid receipts are ignored and device storage failure preserves session choices', () => {
  const { U, sandbox } = tools(new Map([['mtgSoloRewards.v1', JSON.stringify([null, ['fake', -1], [12, 1], ['fake', 4], {}])]]));
  assert.equal(U.soloRewardProgress().wins, 0);
  sandbox.localStorage = { getItem() { throw Error('disabled'); }, setItem() { throw Error('quota'); } };
  const daily = U.dailyPod(day);
  assert.equal(U.recordSoloRewards(daily, true, 'offline-1').saved, false);
  U.recordSoloRewards(daily, true, 'offline-1');
  assert.equal(U.soloRewardProgress().wins, 1);
  U.recordSoloRewards(setup, true, 'offline-2');
  U.recordSoloRewards(setup, true, 'offline-3');
  for (const id of ['sunwheel', 'aurora', 'prism']) assert.equal(U.equipSoloReward(id, true), false);
  assert.equal(U.selectedCardBack().id, 'sunwheel');
  assert.equal(U.playerPreferences().playmat, 'aurora');
  assert.equal(U.playerPreferences().foil, 'prism');
});

test('unequipping restores each prior design and strength even after relaunching', () => {
  const { U, values } = tools();
  U.selectCardBack('tide');
  U.savePlayerPreferences({ playmat: 'grove', playmatStrength: 15 });
  U.recordSoloRewards(U.dailyPod(day), true, 'reward-1');
  for (const id of ['sunwheel', 'aurora']) {
    assert.equal(U.equipSoloReward(id, true), true);
    assert.equal(U.equipSoloReward(id, true), true, 'an accidental second call must not overwrite the original');
  }
  const next = tools(values).U;
  assert.equal(next.equipSoloReward('aurora', false), true);
  assert.equal(next.playerPreferences().playmat, 'grove');
  assert.equal(next.playerPreferences().playmatStrength, 15);
  assert.equal(next.selectedCardBack().id, 'sunwheel');
  next.equipSoloReward('sunwheel', false);
  assert.equal(next.selectedCardBack().id, 'tide');
  next.selectCardBack('astral');
  next.equipSoloReward('sunwheel', false);
  assert.equal(next.selectedCardBack().id, 'astral', 'turning off an inactive reward preserves the current choice');
});

test('invalid stored designs cannot load assets or override a running Live or replay table', () => {
  const { U, values } = tools();
  U.recordSoloRewards(U.dailyPod(day), true, 'solo-1');
  for (const ui of [{ liveSession: {} }, { game: { onlinePresentation: true } }, { diagnosticReplay: true }, { accountReplay: {} }]) {
    assert.equal(U.equipSoloReward('sunwheel', true, ui), false);
  }
  assert.equal(U.equipSoloReward('sunwheel', 'false'), false);
  assert.equal(U.selectedCardBack().id, 'briar');
  U.equipSoloReward('sunwheel', true);
  U.equipSoloReward('aurora', true);
  values.set('mtgSoloRewards.previous.v1', JSON.stringify({ sleeve: 'https://example.org/external', mat: '../x', strength: '50' }));
  U.equipSoloReward('sunwheel', false);
  U.equipSoloReward('aurora', false);
  assert.equal(U.selectedCardBack().id, 'briar');
  assert.equal(U.playerPreferences().playmat, 'briar');
  assert.equal(U.playerPreferences().playmatStrength, 90);
});

test('a session-only style can revert to the previous playmat when storage fills up', () => {
  const { U, sandbox } = tools();
  U.recordSoloRewards(U.dailyPod(day), true, 'daily');
  U.savePlayerPreferences({ playmat: 'felt', playmatStrength: 10 });
  sandbox.localStorage.setItem = () => { throw Error('quota'); };
  assert.equal(U.equipSoloReward('aurora', true), false);
  assert.equal(U.playerPreferences().playmat, 'aurora');
  assert.equal(U.equipSoloReward('aurora', false), false);
  assert.equal(U.playerPreferences().playmat, 'felt');
  assert.equal(U.playerPreferences().playmatStrength, 10);
});
