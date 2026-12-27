import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { loadStartupEngine } from './helpers/load-engine.mjs';

const sunday = Date.parse('2026-12-27T23:59:59.999Z');
const monday = sunday + 1;
const day = 86400000;
const casual = { deck: 'Token Triumph', mode: 'solo' };
const stats = { turns: 42, ownTurns: 12, life: 30, spells: 15, lands: 12, tokens: 5, creatures: 7, artifacts: 6, commander: 1 };
const plain = value => JSON.parse(JSON.stringify(value));
function profile(values = new Map()) {
  const box = {
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  };
  for (const file of ['player-tools', 'daily-decks', 'daily-pod', 'solo-ember', 'solo-journey', 'solo-stories']) {
    runInNewContext(readFileSync(new URL('../src/modules/' + file + '.js', import.meta.url), 'utf8'), box);
  }
  return { U: box.MTG, values, box };
}

test('all 18 authored pods deal playable openings with the real Commander decks, AI and checkpoint format', async () => {
  const { MTG: U } = loadStartupEngine();
  const { campaign, challenges } = U.soloJourney();
  assert.equal(campaign.length, 12);
  assert.equal(challenges.length, 6);
  assert.deepEqual(plain(campaign.filter(e => e.boss).map(e => e.chapter)), [1, 2, 3]);
  const entries = [...campaign, ...challenges];
  assert.equal(new Set(entries.map(e => e.id)).size, entries.length);
  assert.equal(new Set(entries.map(e => e.setup.seed)).size, entries.length);
  const roster = new Set();
  for (const entry of entries) {
    const setup = U.soloEncounterSetup(entry.id);
    assert.deepEqual(setup, entry.setup);
    assert.match(setup.seed, /^\d+$/);
    assert.ok(!U.dailyChallengeDate(setup));
    assert.equal(new Set([setup.deck, ...setup.aiDecks]).size, setup.ai + 1);
    const commanders = U.defaultCommanders(U.DECKS[setup.deck], U.DEFS);
    const game = U.newGame({ ...setup, seed: Number(setup.seed), humanDeck: setup.deck, humanCommanders: commanders,
      humanController: () => ({ decide: async () => false }), paced: false });
    const players = [...game.players].sort((a, b) => a.onlineSeat - b.onlineSeat);
    assert.deepEqual(players.slice(1).map(p => p.aiStyle), [...setup.aiStyles]);
    for (const style of setup.aiStyles) {
      assert.ok(U.AI_STYLES[style].signature);
      roster.add(style);
    }
    for (const player of game.players) U.shuffle(player.library, game.rnd);
    for (const player of game.players) {
      await game.openingHand(player);
      if (player === players[0]) break;
    }
    const lands = players[0].hand.filter(c => c.is('Land')).length;
    assert.ok(lands >= 2 && lands <= 5, entry.id + ' starting hand');
    const save = U.buildAccountSave(game, { ...setup, commanders }, [], entry.id);
    const resumed = U.validateAccountSave(plain(save)).setup;
    assert.equal(U.soloEncounterFor(resumed).id, entry.id);
    const result = U.recordSoloJourney(resumed, true, entry.id, stats, sunday);
    assert.equal(result.firstClear, true);
    assert.equal(result.firstMastery, !!entry.bonus);
  }
  for (const key of Object.keys(U.COMMAND_ZONE_CREW)) assert.ok(roster.has(key), key);
  assert.equal(U.soloJourney(sunday).campaign.filter(e => e.mastered).length, 12);
});

test('campaign locks, attempts, first clears, optional mastery and best winning turns survive reload', () => {
  const { U, values } = profile();
  const [first, next] = U.soloJourney().campaign;
  assert.equal(first.locked, false);
  assert.equal(next.locked, true);
  assert.equal(U.soloEncounterSetup(next.id), null);
  assert.equal(U.soloEncounterSetup('invalid'), null);
  assert.equal(U.soloEncounterFor(next.setup), null);
  assert.equal(U.recordSoloJourney(next.setup, true, 'skipped', stats, monday).encounter, null);
  const pod = U.soloEncounterSetup(first.id);
  const record = (won, id, fields) => U.recordSoloJourney(pod, won, id, { ...stats, ...fields }, monday);
  const loss = record(false, 'loss', { turns: 8, life: -7 });
  assert.equal(loss.encounter.attempts, 1);
  assert.equal(loss.encounter.best, null);
  assert.equal(U.soloEncounterSetup(next.id), null);
  const win = record(true, 'clear', { creatures: 2 });
  assert.ok(win.firstClear && !win.firstMastery);
  assert.ok(U.soloEncounterSetup(next.id));
  const mastered = record(true, 'bonus', { turns: 48 });
  assert.ok(mastered.firstMastery && !mastered.firstClear);
  assert.equal(mastered.encounter.best, 42);
  const faster = record(true, 'faster', { turns: 29 });
  assert.ok(!faster.firstMastery && !faster.firstClear);
  assert.equal(faster.encounter.best, 29);
  const after = profile(values).U;
  const duplicate = after.recordSoloJourney(pod, true, 'faster', { ...stats, turns: 12 }, monday + day);
  assert.ok(duplicate.duplicate);
  assert.equal(duplicate.points, 0);
  assert.deepEqual(plain(after.soloJourney(monday)), plain(U.soloJourney(monday)));
  assert.equal(after.soloJourney(monday).campaign[0].attempts, 4);
});

test('legacy receipts become Classic records and difficulties share first clears and bonuses only once', () => {
  const old = ['old-game', Math.floor(sunday / day), true, false, 'first-light', 31, 16, 15, 9, 2, 9, 0, 1, 0];
  const { U, values } = profile(new Map([['mtgSoloJourney.v1', JSON.stringify([old])]]));
  const first = (level, api = U) => api.soloJourney(sunday, null, level).campaign[0];
  assert.equal(first('classic').best, 31);
  assert.equal(first('story').best, null);
  assert.equal(first('story').cleared, true);
  assert.equal(first('story').levelCleared, false);
  assert.ok(U.soloEncounterSetup('cloudbreak', 'veteran'));
  assert.equal(U.soloEncounterSetup('first-light', 'invalid'), null);
  const story = U.recordSoloJourney(first('story').setup, true, 'story', { ...stats, turns: 10 }, sunday);
  assert.ok(story.firstMastery && !story.firstClear);
  const veteran = U.recordSoloJourney(first('veteran').setup, true, 'veteran', stats, sunday);
  assert.ok(!veteran.firstMastery && !veteran.firstClear && !veteran.newBest);
  const faster = U.recordSoloJourney(first('veteran').setup, true, 'faster', { ...stats, turns: 24 }, sunday);
  assert.ok(faster.newBest);
  const reload = profile(values).U;
  assert.equal(first('classic', reload).best, 31);
  assert.equal(first('story', reload).best, 10);
  assert.equal(first('veteran', reload).best, 24);
  assert.equal(first('veteran', reload).last.turns, 24);
  assert.equal(first('veteran', reload).levelAttempts, 2);
  assert.equal(first('classic', reload).attempts, 4);
  assert.equal(first('classic', reload).mastered, true);
});

test('either route opens a boss and only a new victory can switch the active route', () => {
  const { U } = profile();
  const rows = () => U.soloJourney(sunday).ember;
  const play = (i, won, id) => U.recordSoloJourney(rows()[i].setup, won, id, stats, sunday);
  assert.deepEqual(plain(rows().filter(e => !e.locked).map(e => e.number)), [1]);
  play(0, true, 'opening');
  assert.deepEqual(plain(rows().filter(e => !e.locked).map(e => e.number)), [1,2,3]);
  assert.equal(U.soloEncounterSetup('ember-admiral','story'), null);
  play(2, true, 'right');
  assert.ok(rows()[1].optional && !rows()[1].locked && rows()[2].chosen);
  assert.equal(U.soloNextMission(rows()).number, 4);
  assert.match(U.soloMissionStory(rows(), rows()[3]), /flagship/);
  play(1, false, 'miss');
  assert.ok(play(1, true, 'right').duplicate);
  assert.ok(rows()[2].chosen);
  play(3, true, 'boss');
  assert.equal(U.soloNextMission(rows()).number, 5);
  play(1, true, 'left');
  assert.ok(!rows()[2].chosen && rows()[1].chosen && !rows()[4].locked);
  assert.match(U.soloMissionStory(rows(), rows()[3]), /boatwrights/);
  assert.equal(U.soloNextMission(U.soloJourney().campaign).number, 1);
});

test('all eight route combinations yield distinct, persistent epilogues and replay keeps the original', () => {
  const { U, values } = profile();
  let n = 0;
  const journal = () => U.soloJourney(sunday);
  const win = i => {
    const pod = U.soloEncounterSetup(journal().ember[i].id, n % 2 ? 'story' : 'classic');
    assert.ok(U.recordSoloJourney(pod, true, 'ember-' + n++, stats, sunday).cleared);
  };
  [0,1,3,4,5,7,8,9,11].forEach(win);
  const original = journal().lastEnding;
  assert.equal(U.soloNextMission(journal().ember).number, 3);
  for (let route = 0; route < 8; route++) {
    [1,5,9].forEach((i,k) => win(i + ((route >> (2-k)) & 1)));
    win(11);
    const j = journal();
    assert.equal(j.endings.length, route + 1);
    assert.deepEqual(plain(U.soloEnding(j.lastEnding).paths), plain(j.ember.filter(e => e.chosen).map(e => e.id)));
  }
  const all = journal().endings.map(U.soloEnding);
  assert.equal(new Set(all.map(e => e.title)).size, 8);
  assert.equal(new Set(all.map(e => e.passages.join(' '))).size, 8);
  assert.equal(U.soloEnding('ember-seawall/ember-seawall/ember-seals'), null);
  [1,5,9,11].forEach(win);
  assert.equal(journal().lastEnding, original);
  assert.equal(journal().endings.length, 8);
  assert.deepEqual(plain(profile(values).U.soloJourney(sunday)), plain(journal()));
});

test('the ending guide leads to unseen routes, including the last one after a detour', () => {
  const { U } = profile();
  let n = 0;
  const journal = () => U.soloJourney(sunday);
  const win = stage => U.recordSoloJourney(stage.setup, true, 'guide-' + n++, stats, sunday);
  assert.equal(U.soloEndingTrail(journal()).length, 0);
  for (let i = 0; i < 9; i++) win(U.soloNextMission(journal().ember));
  for (let count = 1; count < 8; count++) {
    assert.equal(journal().endings.length, count);
    const trail = U.soloEndingTrail(journal());
    assert.equal(trail.at(-1).id, 'ember-regent');
    for (const stage of trail) {
      assert.ok(!stage.locked && !stage.chosen);
      win(stage);
    }
    assert.equal(journal().endings.length, count + 1);
  }
  assert.equal(U.soloEndingTrail(journal()).length, 0);
});

test('challenge clears require both victory and the stated objective, even on replay', () => {
  const { U } = profile();
  const misses = [{ ownTurns: 13 }, { artifacts: 5 }, { lands: 11 }, { tokens: 4 }, { spells: 14 }, { life: 29 }];
  for (const [i, stage] of U.soloJourney().challenges.entries()) {
    assert.equal(stage.locked, false);
    const record = (won, id, fields) => U.recordSoloJourney(stage.setup, won, stage.id + id, { ...stats, ...fields }, sunday);
    assert.equal(record(false, 'loss').cleared, false);
    assert.equal(record(true, 'miss', misses[i]).encounter.best, null);
    const clear = record(true, 'win');
    assert.ok(clear.firstClear && clear.cleared);
    assert.equal(clear.encounter.best, stats.turns);
    const missedAgain = record(true, 'miss-again', { ...misses[i], turns: 33 });
    assert.equal(missedAgain.cleared, false);
    assert.equal(missedAgain.encounter.cleared, true);
    assert.equal(missedAgain.encounter.best, stats.turns);
    assert.equal(record(true, 'faster', { turns: 38 }).encounter.best, 38);
  }
});

test('mutations and altered rules cannot replace a fixed encounter, even with its seed', () => {
  const { U } = profile();
  const stage = U.soloJourney().challenges[1];
  const pod = U.soloEncounterSetup(stage.id);
  for (const fields of [
    { seed: '42' }, { seed: [pod.seed] }, { ai: 1 }, { deck: 'Other' }, { difficulty: 'easy' },
    { aiStyles: [...pod.aiStyles].reverse() },
    { aiDecks: [...pod.aiDecks].reverse() }, { aiStyles: [] }, { aiDecks: {} }, { aiRandomCommanders: true },
    { diplomacyEnabled: true }, { sumPartnerDamage: true }, { commanders: ['Other'] }, { aiCommanders: [['Other']] },
    { importedDecks: [{ name: pod.deck }] }, { aiCustomSkills: [{}] },
  ]) assert.equal(U.soloEncounterFor({ ...pod, ...fields }), null);
  const resumed = plain(pod);
  const before = plain(resumed);
  U.recordSoloJourney(resumed, true, 'act', Object.freeze({ ...stats }), monday);
  assert.deepEqual(resumed, before);
  stage.setup.aiDecks.length = 0;
  pod.aiStyles[0] = 'other';
  assert.deepEqual(plain(U.soloEncounterSetup(stage.id)), before);
});

test('UTC quests reset daily and Monday, cap progress, award once, and retain the longest play streak', () => {
  const { U } = profile();
  const initial = U.soloJourney(sunday);
  assert.equal(initial.daily.length, 3);
  assert.equal(initial.weekly.length, 2);
  const daily = U.dailyPod(initial.day);
  const ids = rows => rows.map(q => q.id).join(' ');
  const record = (id, now) => U.recordSoloJourney(daily, true, id, stats, now);
  for (let i = 0; i < 6; i++) {
    const before = U.soloJourney(sunday);
    const result = record('day-' + i, sunday);
    const after = U.soloJourney(sunday);
    const completed = [...before.daily, ...before.weekly].filter(q => !q.done &&
      [...after.daily, ...after.weekly].some(next => next.id === q.id && next.done));
    assert.deepEqual(plain(result.completed), completed.map(q => q.title));
    assert.equal(result.points, completed.reduce((sum, q) => sum + q.points, 10));
    assert.equal(after.renown, before.renown + result.points);
    assert.equal(after.streak, 1);
    assert.ok([...after.daily, ...after.weekly].every(q => q.current <= q.target));
  }
  const reset = U.soloJourney(monday);
  assert.equal(reset.day, '2026-12-28');
  assert.notEqual(ids(reset.daily), ids(initial.daily));
  assert.notEqual(ids(reset.weekly), ids(initial.weekly));
  assert.ok([...reset.daily, ...reset.weekly].every(q => !q.done && !q.current));
  record('second', monday);
  const tuesday = U.soloJourney(monday + day);
  assert.equal(tuesday.streak, 2);
  assert.deepEqual(tuesday.weekly, U.soloJourney(monday).weekly);
  assert.ok(tuesday.daily.every(q => !q.current));
  assert.equal(U.soloJourney(monday + 2 * day).streak, 0);
  record('fourth', monday + 2 * day);
  const next = U.soloJourney(monday + 2 * day);
  assert.equal(next.bestStreak, 2);
  assert.equal(next.streak, 1);
});

test('only authentic Daily pods advance that quest, casual Commander matches still earn renown', () => {
  const { U } = profile();
  let now = monday;
  for (let i = 0; i < 5 && !U.soloJourney(now).daily.some(q => q.id === 'daily'); i++) now += day;
  const today = () => U.soloJourney(now).daily.find(q => q.id === 'daily');
  const pod = U.dailyPod(U.soloJourney(now).day);
  assert.ok(U.recordSoloJourney(casual, false, 'casual', stats, now).points >= 5);
  U.recordSoloJourney({ ...pod, aiStyles: [] }, true, 'changed', stats, now);
  assert.equal(today().done, false);
  U.recordSoloJourney(pod, false, 'daily', stats, now);
  assert.ok(today().done);
  assert.equal(U.soloJourney(now).wins, 1);
});

test('invalid receipts, Live, Standard and diagnostics earn nothing; blocked storage preserves session progress', () => {
  const values = new Map([['mtgSoloJourney.v1', JSON.stringify([null, ['a'], { wins: 900 }, ['a', 0, 1, true, 'bad', ...Array(9).fill(1)]])]]);
  const { U, box } = profile(values);
  for (const fields of [{ mode: 'live' }, { format: 'standard' }, { standardMatch: {} }, { liveSession: {} },
    { onlineBridge: {} }, { diagnosticReplay: true }, { accountReplay: {} }, { remoteHumans: [{}] }, { deck: '' }]) {
    assert.equal(U.recordSoloJourney({ ...casual, ...fields }, true, 'bad', stats), null);
  }
  for (const id of ['', null, 2, 'bad match', ['x'], 'x'.repeat(129)]) assert.equal(U.recordSoloJourney(casual, true, id, stats), null);
  for (const field of [{ turns: -1 }, { spells: '4' }, { lands: 1.5 }, { commander: -1 }, { tokens: Infinity }]) {
    assert.equal(U.recordSoloJourney(casual, true, 'bad', { ...stats, ...field }), null);
  }
  assert.equal(U.soloJourney().played, 0);
  assert.equal(U.soloJourney().renown, 0);
  box.localStorage.setItem = () => { throw Error('quota'); };
  assert.equal(U.recordSoloJourney(casual, true, 'one', stats).saved, false);
  assert.equal(U.recordSoloJourney(casual, false, 'one', stats).duplicate, true);
  assert.equal(U.soloJourney().wins, 1);
  assert.equal(U.soloJourney().saved, false);
  box.localStorage.setItem = (key, value) => values.set(key, value);
  assert.equal(U.recordSoloJourney(casual, false, 'two', stats).saved, true);
  assert.equal(profile(values).U.soloJourney().played, 2);
});

test('a fully decorated profile plays exactly the same seeded match as a new player', async () => {
  async function play(decorated) {
    // Use a fresh engine for each deal so the card instance counters also start together.
    const { MTG: U, sandbox } = loadStartupEngine();
    const store = new Map();
    sandbox.localStorage = {
      getItem: key => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
    };
    if (decorated) {
      const j = U.soloJourney();
      for (const [i, entry] of [...j.campaign, ...j.ember, ...j.challenges].entries()) {
        U.recordSoloJourney(entry.setup, true, entry.id, stats, Date.now() - Math.max(2 - i, 0) * day);
        U.recordSoloRewards(entry.setup, true, entry.id);
      }
      U.recordSoloRewards(U.dailyPod(j.day), true, 'daily');
      assert.ok(U.soloInsignias().every(s => s.unlocked));
      assert.ok(U.equipSoloInsignia('star-warden'));
      for (const art of ['sunwheel', 'aurora', 'prism']) assert.ok(U.equipSoloReward(art, true));
    }
    const setup = U.soloEncounterSetup('first-light');
    const game = U.newGame({ ...setup, seed: Number(setup.seed), humanDeck: setup.deck,
      humanCommanders: U.defaultCommanders(U.DECKS[setup.deck], U.DEFS), paced: false, maxTurns: 200 });
    const frames = [];
    const snapshot = () => frames.push([game.rnd.state, U.gameStateFingerprint(game),
      game.players.map(p => p.library.map(c => c.iid).join(',')).join('/')]);
    game.onTurnCheckpoint = snapshot;
    await game.start();
    snapshot();
    assert.ok(game.gameOver && game.winner && frames.length > 1);
    return { setup: plain(setup), frames, winner: game.winner.deckName, turns: game.turnNo };
  }
  const baseline = await play(false);
  assert.deepEqual(await play(true), baseline);
});

test('pending journal numbers can change with the board and never credit a quest before the result', () => {
  const { U, values } = profile();
  const state = U.soloJourney(sunday);
  const preview = U.soloJourney(sunday, { ...stats, won: true, cleared: true, encounter: state.campaign[0] });
  assert.ok(preview.daily.some(q => q.pending > 0));
  assert.ok([...preview.daily, ...preview.weekly].every(q => q.current === 0 && !q.done));
  for (const q of [...preview.daily, ...preview.weekly]) {
    if (['leader', 'trial', 'triumph', 'survivor', 'victory'].includes(q.id)) assert.equal(q.pending, 0);
  }
  assert.equal(U.soloJourney(sunday, {}).daily[1].pending, 0);
  assert.equal(values.size, 0);
  assert.deepEqual(U.soloJourney(sunday), state);
  U.recordSoloJourney(state.campaign[0].setup, false, 'match', stats, sunday);
  const after = U.soloJourney(sunday);
  for (const period of ['daily','weekly'])
    assert.deepEqual(after[period].map(q => q.current), preview[period].map(q => q.pending));
});
