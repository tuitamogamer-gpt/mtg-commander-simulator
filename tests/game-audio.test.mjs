import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadEngine } from './helpers/load-engine.mjs';

const sandbox = { globalThis: null }; sandbox.globalThis = sandbox;
vm.runInNewContext(readFileSync(new URL('../src/modules/game-audio.js', import.meta.url), 'utf8'), sandbox);
const U = sandbox.MTG;
const cues = (event, game) => Array.from(U.audioCuesForEvent(event, game), item => item.id);
const flush = () => new Promise(resolve => setTimeout(resolve, 100));

test('major counters shatter on contact, respecting speed and concealed spells', () => {
  const event = {type:'gameEffect', kind:'counterspell', audioFacts:{counteredSpellManaValue:6}};
  const glass = speedFactor => U.audioSequenceForEvent(event, {speedFactor});
  assert.equal(glass(1.5625).times[0], 634);
  assert.equal(glass(.9375).times[0], 486);
  assert.equal(glass(.390625), null);
  assert.equal(glass(0), null);
  assert.equal(U.audioSequenceForEvent({...event, card:{faceDown:true}}), null);
  assert.equal(U.audioSequenceForEvent({...event, stackObject:{castOpts:{faceDownCast:true}}}), null);
  for (const value of [5, null, '6', Infinity]) {
    assert.equal(U.audioSequenceForEvent({...event, audioFacts:{counteredSpellManaValue:value}}), null);
  }
});

function audioFixture({ asyncEnded = false } = {}) {
  const events = new Map(), downloads = [], sources = [], saved = new Map();
  const param = () => ({ value: 0, setTargetAtTime(value) { this.value = value; },
    setValueAtTime(value) { this.value = value; }, linearRampToValueAtTime(value) { this.value = value; }, cancelScheduledValues() {} });
  const node = () => ({ connect() {}, disconnect() {}, gain: param() });
  class Context {
    state = 'suspended'; currentTime = 0; destination = {};
    createGain() { return node(); }
    createDynamicsCompressor() { return { ...node(), ...Object.fromEntries(['threshold','knee','ratio','attack','release'].map(key => [key, param()])) }; }
    createBufferSource() {
      const source = { ...node(), playbackRate: param(), start(at, offset) { this.offset = offset; sources.push(this); }, stop() {
        if (asyncEnded) setTimeout(() => this.onended?.(), 0); else this.onended?.();
      } };
      return source;
    }
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
    async close() { this.state = 'closed'; }
    async decodeAudioData(data) { return { duration: 88, data }; }
  }
  const env = { AudioContext: Context, performance, setTimeout, clearTimeout,
    document: { hidden: false, addEventListener(type, fn) { events.set(type, fn); }, removeEventListener(type) { events.delete(type); } },
    localStorage: { getItem(key) { return saved.get(key); }, setItem(key, value) { saved.set(key, value); } },
    fetch: async url => { downloads.push(url); return { ok: true, arrayBuffer: async () => new ArrayBuffer(4) }; },
  };
  const audio = new U.GameAudio(env), game = {}; audio.attach(game);
  return { audio, game, env, sources, downloads, events, saved };
}

// Drain the fixture's serial prompt, batch and fade timers independently
// of the cooldown clock. Under load a real 100 ms sleep can finish before
// a 45 ms batch followed by a 30 ms fade has admitted its replacement.
function captureAudioTimers(env) {
  const timers = new Set();
  env.setTimeout = (callback, delay) => {
    const timer = { callback, delay };
    timers.add(timer);
    return timer;
  };
  env.clearTimeout = timer => timers.delete(timer);
  return async (budget = Infinity) => {
    for (const timer of timers) {
      timers.delete(timer);
      budget -= timer.delay;
      assert.ok(budget >= 0, 'audio timers fit the simulated playback window');
      timer.callback();
      await new Promise(resolve => setImmediate(resolve));
    }
  };
}

test('audio preferences validate corrupt storage and clamp independent levels', () => {
  const p = U.normalizeAudioPreferences({ track: '../secret', music: -5, effects: Infinity, muted: 'true' });
  assert.equal(p.track, 'council-at-dusk'); assert.equal(p.music, 0); assert.equal(p.effects, 38); assert.equal(p.muted, false);
  assert.equal(U.normalizeAudioPreferences({ music: 500 }).music, 100);
  assert.equal(U.normalizeAudioPreferences({}).narration, 0);
  assert.equal(U.normalizeAudioPreferences({ narration: 500 }).narration, 100);
  assert.equal(U.normalizeAudioPreferences({ narration: '35' }).narration, 0);
  assert.equal(U.normalizeAudioPreferences({}).narrator, 'sarah');
  assert.equal(U.normalizeAudioPreferences({ narrator: '../other' }).narrator, 'sarah');
  assert.equal(U.normalizeAudioPreferences({ narrator: 'ethan' }).narrator, 'ethan');
  for (const track of ['moonlit-grove', 'astral-library', 'ember-sanctum', 'council-at-dusk', 'aether-tides', 'emberwatch']) {
    assert.equal(U.normalizeAudioPreferences({ track }).track, track, 'Existing and new track selections survive upgrades');
  }
});

test('both narrators cover the same public cues and duel effects ship with the registered files', () => {
  const manifest = JSON.parse(readFileSync(new URL('../assets/audio/manifest.json', import.meta.url)));
  const primary = manifest.tracks.filter(row => row.kind === 'voice');
  const alternate = manifest.alternateVoices;
  const ids = Array.from(U.VOICE_CUES, row => row.id).sort();
  assert.equal(new Set(ids).size, 11);
  assert.ok(ids.includes('opening') && ids.includes('defend'));
  const verify = (entry, file) => {
    assert.equal(entry.file, 'assets/audio/' + file);
    const data = readFileSync(new URL('../' + entry.file, import.meta.url));
    assert.equal(data.length, entry.bytes);
    assert.equal(createHash('sha256').update(data).digest('hex'), entry.sha256);
  };
  for (const [rows, prefix] of [[primary, ''], [alternate, 'ethan-']]) {
    assert.deepEqual(rows.map(row => row.id).sort(), ids);
    for (const row of rows) verify(row, 'voice/' + prefix + row.id + '.mp3');
  }
  for (const id of ['guard', 'strike', 'deal']) {
    const file = U.SOUND_EFFECTS.find(row => row.id === id)?.file;
    assert.equal(file, 'sfx/' + id + '-v1.mp3');
    const entries = manifest.tracks.filter(row => row.kind === 'sfx' && row.id === id);
    assert.equal(entries.length, 1);
    verify(entries[0], file);
  }
});

test('switching narrator persists independently and previews reuse only the selected voice buffer', async () => {
  const f = audioFixture();
  f.audio.configure({ narrator: 'ethan' });
  await f.audio.previewNarration('opening');
  assert.equal(f.audio.preferences.narration, 0);
  assert.equal(f.downloads.some(url => url.includes('/voice/')), false);
  const restored = new U.GameAudio(f.env);
  assert.equal(restored.preferences.narrator, 'ethan');
  restored.dispose();
  f.audio.configure({ narration: 35 });
  await f.audio.previewNarration('opening');
  const ethan = f.audio.narration.buffer;
  assert.equal(ethan, await f.audio.cache.get('voice/ethan-opening'));
  f.audio.configure({ narrator: 'sarah' });
  assert.equal(f.audio.status().activeNarration, 0, 'The previous narrator stops when the voice changes');
  await f.audio.previewNarration('opening');
  assert.notEqual(f.audio.narration.buffer, ethan);
  assert.equal(f.audio.narration.buffer, await f.audio.cache.get('voice/opening'));
  f.audio.configure({ narrator: 'ethan' });
  await f.audio.previewNarration('opening');
  assert.equal(f.audio.narration.buffer, ethan);
  await f.audio.previewNarration('defend');
  assert.equal(f.audio.narrationId, 'defend');
  assert.equal(f.audio.status().activeNarration, 1);
  assert.equal(f.audio.preferences.narration, 35);
  assert.deepEqual(f.downloads.filter(url => url.includes('/voice/')), [
    './assets/audio/voice/ethan-opening.mp3', './assets/audio/voice/opening.mp3', './assets/audio/voice/ethan-defend.mp3',
  ]);
  f.audio.dispose();
});

test('only a live opening hand or local block choice gets prompted, and redraws deal without repeating speech', async () => {
  const f = audioFixture();
  let now = 0;
  f.env.performance = { now: () => now };
  f.audio.configure({ narrator: 'ethan', narration: 35 });
  await f.audio.unlock();
  const runTimers = captureAudioTimers(f.env);
  const opening = { type: 'mulligan', free: true, mulls: 0 };
  const ids = () => Array.from(f.audio.history, cue => cue.id);
  f.audio.prompt(f.game, opening, () => false);
  f.audio.prompt(f.game, { type: 'blockers', chosenByAttacker: true }, () => true);
  f.game._simulation = true;
  f.audio.prompt(f.game, opening, () => true);
  delete f.game._simulation;
  await runTimers();
  assert.deepEqual(ids(), []);
  f.audio.prompt(f.game, opening, () => true);
  await runTimers();
  assert.deepEqual(ids().sort(), ['deal', 'opening']);
  assert.equal(f.audio.narration.buffer, await f.audio.cache.get('voice/ethan-opening'));
  f.audio.narration.stop();
  now = 6000;
  f.audio.prompt(f.game, { ...opening, free: false }, () => true);
  await runTimers();
  assert.deepEqual(ids().slice(2), ['deal']);
  f.audio.prompt(f.game, { type: 'blockers' }, () => true);
  await runTimers();
  assert.deepEqual(ids().slice(3), ['defend']);
  assert.equal(f.audio.narration.buffer, await f.audio.cache.get('voice/ethan-defend'));
  f.audio.dispose();
});

test('blocking and confirmed combat damage have distinct cues without reading card identities', () => {
  const hidden = { get def() { throw new Error('Hidden card read'); } };
  const block = blocks => cues({ type: 'combat', kind: 'blockersDeclared', blocks });
  assert.deepEqual(block([]), []);
  assert.deepEqual(block(undefined), []);
  assert.deepEqual(block([{ card: hidden, target: hidden }, { card: hidden, target: hidden }]), ['guard']);
  const hit = props => cues({ type: 'gameEffect', kind: 'damage', source: hidden,
    amount: 1, combat: true, combatIndex: 0, ...props });
  assert.deepEqual(hit({}), ['strike']);
  assert.deepEqual(hit({ amount: 9, combatIndex: 2 }), ['strike']);
  assert.deepEqual(hit({ amount: 10 }), ['heavy-impact']);
  for (const change of [{ amount: 0 }, { kind: 'damagePrevented' }, { combat: false },
    { combatIndex: undefined }, { combatIndex: null }, { combatIndex: '0' }, { combatIndex: NaN },
    { combatIndex: -1 }, { amount: Infinity }]) {
    assert.deepEqual(hit(change), []);
  }
});

test('attack, guard and hit use one short contact each and keep the effects level', async () => {
  const f = audioFixture();
  f.env.performance = { now: () => 0 };
  f.audio.configure({ effects: 21, music: 0 });
  await f.audio.unlock();
  const runTimers = captureAudioTimers(f.env);
  const hit = amount => ({ type: 'gameEffect', kind: 'damage', combat: true, combatIndex: 0, amount });
  for (const event of [{ type: 'combat', kind: 'attackersDeclared', count: 24 },
    { type: 'combat', kind: 'blockersDeclared', blocks: Array(24).fill({}) }, hit(1)]) {
    f.audio.handle(event, f.game);
    await runTimers(100);
  }
  assert.deepEqual(f.sources.map(source => source.audioCueId), ['combat', 'guard', 'strike']);
  assert.ok(f.sources.every(source => source.offset > 0 && source.offset < .1 && source.playbackRate.value > 1));
  assert.equal(f.audio.effectsBus.gain.value, .21);
  f.audio.handle(hit(15), f.game);
  await runTimers(100);
  assert.equal(f.sources.length, 3, 'Different damage tiers share a contact cooldown');
  f.audio.configure({ muted: true });
  assert.equal(f.audio.voices.size, 0);
  f.audio.dispose();
});

test('a combat batch uses its largest confirmed hit and a deeper accent only after life falls to zero', async () => {
  const f = audioFixture();
  let clock = 0;
  f.env.performance = { now: () => clock };
  f.audio.configure({ music: 0 });
  await f.audio.unlock();
  const runTimers = captureAudioTimers(f.env);
  const strike = (amount, targetPlayer, combatIndex = 0) => f.audio.handle({
    type: 'gameEffect', kind: 'damage', combat: true, combatIndex, amount,
    targetKind: targetPlayer ? 'player' : 'permanent', targetPlayer,
  }, f.game);
  const protectedPlayer = { life: 4 };
  strike(7, protectedPlayer);
  for (let i = 1; i < 30; i++) strike(1, protectedPlayer, i);
  protectedPlayer.life = 1;
  await runTimers(100);
  assert.equal(f.sources.length, 1);
  assert.equal(f.sources[0].audioCueId, 'strike');
  assert.ok(f.sources[0].playbackRate.value < 1, 'Trailing small hits cannot erase the seven-point impact');
  clock += 3000;
  strike(12);
  await runTimers(100);
  assert.equal(f.sources.at(-1).audioCueId, 'heavy-impact');
  clock += 3000;
  const M = loadEngine(), game = new M.Game({ seed: 9031, paced: false });
  const attacker = game.addPlayer('Attacker', {}, null, false);
  const target = game.addPlayer('Defender', {}, null, false);
  const other = game.addPlayer('Other', {}, null, false);
  target.life = 3;
  game.turnPlayer = attacker;
  const hits = [2, 1, 8].map((n, combatIndex) => {
    const src = new M.CardInst(M.DEFS['Grizzly Bears'], attacker);
    src.zone = 'battlefield'; game.battlefield.push(src);
    return { src, n, target: combatIndex === 2 ? other : target, opts: { combatIndex } };
  });
  game.recalc();
  f.audio.attach(game);
  game.onEvent = event => f.audio.handle(event, game);
  await game.damageBatch(hits, { combat: true, deferSBA: true });
  assert.equal(target.life, 0);
  assert.equal(other.life, 32);
  await runTimers(100);
  assert.deepEqual(f.sources.map(source => source.audioCueId), ['strike', 'heavy-impact', 'heavy-impact']);
  assert.ok(f.sources[2].playbackRate.value < f.sources[1].playbackRate.value);
  assert.equal(f.audio.history.length, 3, 'No separate follow-up sound');
  f.audio.dispose();
});

test('voice cues describe only the local seat’s public turn and game result', () => {
  const local = { idx: 0 }, opponent = { idx: 1 }, solo = { human: () => local };
  assert.equal(U.audioVoiceForEvent({ type: 'turn', p: local }, solo), 'your-turn');
  assert.equal(U.audioVoiceForEvent({ type: 'turn', p: opponent }, solo), null);
  assert.equal(U.audioVoiceForEvent({ type: 'gameover', winner: local }, solo), 'victory');
  assert.equal(U.audioVoiceForEvent({ type: 'gameover', winner: opponent }, solo), 'defeat');
  assert.equal(U.audioVoiceForEvent({ type: 'gameover', winner: null }, solo), null);
  assert.equal(U.audioVoiceForEvent({ type: 'turn', p: local }, {}), null);
  const live = { viewer: opponent, human: () => local };
  assert.equal(U.audioVoiceForEvent({ type: 'turn', p: opponent }, live), 'your-turn');
  assert.equal(U.audioVoiceForEvent({ type: 'gameover', winner: opponent }, live), 'victory');
  assert.equal(U.audioVoiceForEvent({ type: 'gameover', winner: local }, live), 'defeat');
  local.lost = true;
  assert.equal(U.audioVoiceForEvent({ type: 'turn', p: local }, solo), null);
});

test('game-end effects reflect the local Solo or Live seat, while draws and observers stay neutral', () => {
  const local = { idx: 0 }, opponent = { idx: 1 }, solo = { human: () => local };
  assert.deepEqual(cues({ type: 'gameover', winner: local }, solo), ['victory']);
  assert.deepEqual(cues({ type: 'gameover', winner: opponent }, solo), ['defeat']);
  assert.deepEqual(cues({ type: 'gameover', winner: null }, solo), []);
  assert.deepEqual(cues({ type: 'gameover', winner: opponent }, {}), []);
  const live = { viewer: opponent, human: () => local };
  assert.deepEqual(cues({ type: 'gameover', winner: local }, live), ['defeat']);
  assert.deepEqual(cues({ type: 'gameover', winner: opponent }, live), ['victory']);
});

test('narration is opt-in, independent from effects, and master mute stops all channels', async () => {
  const f = audioFixture(), listener = {}; f.game.human = () => listener;
  await f.audio.unlock(); await flush();
  f.audio.handle({ type: 'turn', p: listener }, f.game); await flush();
  assert.equal(f.downloads.some(url => url.includes('/voice/')), false);
  assert.ok(f.downloads.some(url => url.endsWith('/sfx/combat-v3.mp3')), 'New effects use a fresh asset URL');
  f.audio.configure({ narration: 45, effects: 0 });
  f.audio.handle({ type: 'turn', p: listener }, f.game); await flush();
  assert.equal(f.audio.history.at(-1).channel, 'voice');
  assert.equal(f.audio.history.at(-1).id, 'your-turn');
  assert.equal(f.audio.narrationBus.gain.value, .45);
  assert.equal(f.audio.effectsBus.gain.value, 0);
  assert.ok(f.audio.musicBus.gain.value < f.audio.preferences.music / 100, 'Music ducks below the spoken line');
  assert.equal(JSON.parse(f.saved.get('mtgAudioPreferences')).narration, 45);
  f.audio.configure({ muted: true });
  assert.equal(f.audio.narration, null); assert.equal(f.audio.narrationBus.gain.value, 0);
  await f.audio.previewNarration('victory'); assert.equal(f.audio.history.length, 1);
  f.audio.dispose();
});

test('spoken lines never overlap, duplicate events are quiet, and music returns after the line', async () => {
  const f = audioFixture(), listener = {}; f.game.viewer = listener;
  f.audio.configure({ narration: 40, effects: 0 }); await f.audio.unlock();
  f.audio.handle({ type: 'turn', p: listener }, f.game); await flush();
  const turn = f.audio.narration;
  for (let i = 0; i < 10; i++) f.audio.handle({ type: 'turn', p: listener }, f.game);
  await flush(); assert.equal(f.audio.history.length, 1);
  f.audio.handle({ type: 'gameover', winner: listener }, f.game); await flush();
  assert.notEqual(f.audio.narration, turn);
  assert.equal(f.audio.status().activeNarration, 1);
  assert.deepEqual(Array.from(f.audio.history, cue => cue.id), ['your-turn', 'victory']);
  f.audio.narration.stop();
  assert.equal(f.audio.status().activeNarration, 0);
  assert.equal(f.audio.musicBus.gain.value, f.audio.preferences.music / 100);
  await f.audio.previewNarration('defeat'); await f.audio.previewNarration('defeat');
  assert.equal(f.audio.status().activeNarration, 1);
  assert.deepEqual(Array.from(f.audio.history.slice(-2), cue => cue.id), ['defeat', 'defeat']);
  f.audio.configure({ narration: 0 }); assert.equal(f.audio.status().activeNarration, 0);
  f.audio.dispose();
});

test('narration respects autoplay, replay, stale loads, tab visibility and game changes', async () => {
  const f = audioFixture(), listener = {}, pending = new Map(); f.game.viewer = listener;
  f.audio.configure({ narration: 40, effects: 0 });
  f.audio.handle({ type: 'turn', p: listener }, f.game); await flush();
  assert.equal(f.downloads.length, 0, 'No media loads before the first interaction');
  await f.audio.unlock(); await flush();
  f.audio.handle({ type: 'turn', p: listener }, f.game, { replay: true });
  f.audio.handle({ type: 'turn', p: listener }, {}); await flush();
  assert.equal(f.audio.history.length, 0);
  const fetch = f.env.fetch;
  f.env.fetch = url => url.includes('/voice/') ? new Promise(resolve => pending.set(url, resolve)) : fetch(url);
  f.audio.handle({ type: 'turn', p: listener }, f.game);
  f.audio.handle({ type: 'gameover', winner: listener }, f.game);
  const respond = id => pending.get('./assets/audio/voice/' + id + '.mp3')({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) });
  respond('victory'); await flush(); respond('your-turn'); await flush();
  assert.deepEqual(Array.from(f.audio.history, cue => cue.id), ['victory'], 'Late turn download cannot interrupt the result');
  f.env.document.hidden = true; f.events.get('visibilitychange')(); await flush();
  assert.equal(f.audio.narration, null); assert.equal(f.audio.context.state, 'suspended');
  f.env.document.hidden = false; f.events.get('visibilitychange')(); await flush();
  const loading = f.audio.previewNarration('defeat'); await flush();
  f.audio.attach({ viewer: listener }); respond('defeat'); await loading;
  assert.equal(f.audio.narration, null); assert.equal(f.audio.history.length, 1);
  f.audio.dispose();
});

test('the next player’s turn cancels a pending or playing your-turn announcement', async () => {
  const f = audioFixture(), listener = {}, opponent = {};
  f.game.viewer = listener;
  f.audio.configure({ narration: 40, effects: 0 }); await f.audio.unlock();
  const fetch = f.env.fetch; let finish;
  f.env.fetch = url => url.includes('/voice/') ? new Promise(resolve => { finish = resolve; }) : fetch(url);
  f.audio.handle({ type: 'turn', p: listener }, f.game);
  f.audio.handle({ type: 'turn', p: opponent }, f.game);
  finish({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }); await flush();
  assert.equal(f.audio.history.length, 0, 'An obsolete turn cannot speak after its download completes');
  await f.audio.previewNarration('your-turn');
  assert.equal(f.audio.narrationId, 'your-turn', 'Preview remains available on another player’s turn');
  f.audio.handle({ type: 'turn', p: opponent }, f.game);
  assert.equal(f.audio.narration, null, 'An announcement still playing stops when the turn changes');
  f.audio.dispose();
});

test('major-play commentary shares an eighteen-second cooldown and never interrupts speech', async () => {
  const f = audioFixture(); let clock = 0;
  f.env.performance = { now: () => clock };
  f.audio.configure({ narration: 40, effects: 0 }); await f.audio.unlock();
  await f.audio.playNarration('massive-hit');
  assert.equal(f.audio.narrationId, 'massive-hit');
  clock = 1000; await f.audio.playNarration('board-wipe');
  assert.equal(f.audio.narrationId, 'massive-hit', 'Even a different major play cannot interrupt an active line');
  f.audio.narration.stop();
  clock = 17999; await f.audio.playNarration('army-built');
  assert.equal(f.audio.history.length, 1);
  clock = 18000; await f.audio.playNarration('board-wipe');
  assert.equal(f.audio.narrationId, 'board-wipe');
  assert.deepEqual(Array.from(f.audio.history, row => row.id), ['massive-hit', 'board-wipe']);
  clock = 37000; await f.audio.playNarration('huge-summon');
  assert.equal(f.audio.narrationId, 'board-wipe', 'The speech guard remains after the cooldown expires');
  f.audio.narration.stop();
  await f.audio.previewNarration('clutch-counter');
  assert.equal(f.audio.narrationId, 'clutch-counter', 'Explicit previews remain available during the automatic cooldown');
  f.audio.dispose();
});

test('results preempt commentary, and later turn or commentary events cannot interrupt the result', async () => {
  const f = audioFixture(), listener = {}; let clock = 0;
  f.env.performance = { now: () => clock }; f.game.viewer = listener;
  f.audio.configure({ narration: 40, effects: 0 }); await f.audio.unlock();
  await f.audio.playNarration('huge-summon');
  f.audio.handle({ type: 'gameover', winner: listener }, f.game); await flush();
  assert.equal(f.audio.narrationId, 'victory');
  clock = 20000; await f.audio.playNarration('comeback');
  f.audio.handle({ type: 'turn', p: listener }, f.game); await flush();
  assert.equal(f.audio.narrationId, 'victory');
  f.audio.narration.stop();
  await f.audio.playNarration('army-built');
  assert.equal(f.audio.history.length, 2, 'Game over also blocks comments after the result line ends');
  f.audio.attach({ viewer: listener });
  await f.audio.playNarration('army-built');
  assert.equal(f.audio.narrationId, 'army-built', 'A new match starts with a fresh commentary cooldown');
  f.audio.dispose();
});

test('keyword sounds rely on captured public facts and never inspect hidden card traits', () => {
  const hidden = { get def() { throw new Error('Hidden definition read'); }, get cur() { throw new Error('Hidden traits read'); },
    get kw() { throw new Error('Hidden keyword read'); } };
  for (const keyword of ['flying', 'vigilance', 'haste', 'menace', 'reach', 'first-strike', 'double-strike', 'trample', 'lifelink', 'deathtouch', 'infect', 'wither', 'proliferate']) {
    assert.deepEqual(cues({ type: 'gameEffect', kind: 'keywordResolved', source: hidden, audioFacts: { keywords: [keyword] } }), ['keyword-' + keyword]);
  }
  assert.deepEqual(cues({ type: 'gameEffect', kind: 'keywordResolved', source: hidden }), []);
  assert.deepEqual(cues({ type: 'gameEffect', kind: 'keywordResolved', audioFacts: { keywords: ['unknown', '../flying'] } }), []);
  assert.deepEqual(cues({ type: 'log', audioFacts: { keywords: ['flying'] } }), []);
  assert.deepEqual(cues({ type: 'combat', kind: 'attackersDeclared', count: 5,
    audioFacts: { keywords: ['vigilance', 'flying', 'double-strike'] } }), ['keyword-double-strike', 'combat']);
});

test('spoken play comments require actual outcome facts and meaningful thresholds', () => {
  const comment = audioFacts => U.audioCommentaryForEvent({ type: 'gameEffect', audioFacts });
  assert.equal(comment({ actualDamageToPlayer: 11 }), null);
  assert.equal(comment({ actualDamageToPlayer: 12 }), 'massive-hit');
  assert.equal(comment({ removedCount: 4 }), null);
  assert.equal(comment({ removedCount: 5 }), 'board-wipe');
  assert.equal(comment({ counteredSpellManaValue: 5 }), null);
  assert.equal(comment({ counteredSpellManaValue: 6 }), 'clutch-counter');
  assert.equal(comment({ power: 7, toughness: 9 }), null);
  assert.equal(comment({ power: 8, toughness: 1 }), 'huge-summon');
  assert.equal(comment({ power: 1, toughness: 10 }), 'huge-summon');
  assert.equal(comment({ creatureTokensCreated: 4 }), null);
  assert.equal(comment({ creatureTokensCreated: 5 }), 'army-built');
  assert.equal(comment({ lifeGained: 7, lifeBefore: 8, lifeAfter: 15 }), null);
  assert.equal(comment({ lifeGained: 8, lifeBefore: 11, lifeAfter: 19 }), null);
  assert.equal(comment({ lifeGained: 8, lifeBefore: 6, lifeAfter: 14 }), null);
  assert.equal(comment({ lifeGained: 8, lifeAfter: 18 }), null);
  assert.equal(comment({ lifeGained: 8, lifeBefore: 10, lifeAfter: 18 }), 'comeback');
  assert.equal(comment({ actualDamageToPlayer: Infinity, removedCount: '20', power: NaN }), null);
  assert.equal(U.audioCommentaryForEvent({ type: 'gameEffect', kind: 'boardWipe', count: 30 }), null, 'Candidate lists do not prove that a wipe succeeded');
  assert.equal(U.audioCommentaryForEvent({ type: 'gameEffect', kind: 'damagePrevented', amount: 30 }), null);
  assert.equal(U.audioCommentaryForEvent({ type: 'log', audioFacts: { removedCount: 30 } }), null);
});

test('automatic play comments stay opt-in and exclude replay and AI simulations', async () => {
  const f = audioFixture(); f.game.viewer = {};
  f.audio.configure({ effects: 0 }); await f.audio.unlock();
  const event = { type: 'gameEffect', kind: 'damage', audioFacts: { actualDamageToPlayer: 12 } };
  f.audio.handle(event, f.game); await flush();
  assert.equal(f.audio.history.length, 0);
  f.audio.configure({ narration: 40 });
  f.audio.handle(event, f.game, { replay: true });
  f.audio.handle(event, { _simulation: true });
  f.game._simulation = true; f.audio.handle(event, f.game); await flush();
  assert.equal(f.audio.history.length, 0);
  delete f.game._simulation; f.audio.handle(event, f.game); await flush();
  assert.equal(f.audio.narrationId, 'massive-hit');
  assert.equal(f.audio.history.at(-1).channel, 'voice');
  f.audio.dispose();
});

test('a pending major-play comment cannot play over the game result', async () => {
  const f = audioFixture(), pending = new Map(), listener = {}; f.game.viewer = listener;
  f.audio.configure({ narration: 40, effects: 0 }); await f.audio.unlock(); await flush();
  const fetch = f.env.fetch;
  f.env.fetch = url => url.includes('/voice/') ? new Promise(resolve => pending.set(url, resolve)) : fetch(url);
  const respond = id => pending.get('./assets/audio/voice/' + id + '.mp3')({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) });
  f.audio.handle({ type: 'gameEffect', audioFacts: { creatureTokensCreated: 5 } }, f.game);
  assert.equal(f.audio.narrationId, 'army-built');
  f.audio.handle({ type: 'gameover', winner: listener }, f.game);
  respond('army-built'); await flush(); assert.equal(f.audio.history.length, 0);
  respond('victory'); await flush();
  assert.deepEqual(Array.from(f.audio.history, row => row.id), ['victory']);
  assert.equal(f.audio.narrationId, 'victory');
  f.audio.dispose();
});
test('public actions produce distinct cues without inspecting hidden identities', () => {
  const effect = props => cues({ type: 'gameEffect', ...props });
  assert.deepEqual(cues({ type: 'cardPlayed', kind: 'land' }), []);
  assert.deepEqual(cues({ type: 'cardPlayed', kind: 'spell' }), []);
  assert.deepEqual(cues({ type: 'combat', kind: 'attackersDeclared', count: 10 }), ['combat']);
  assert.deepEqual(cues({ type: 'combat', kind: 'attackersDeclared', count: 0 }), []);
  assert.deepEqual(cues({ type: 'combat' }), []);
  assert.deepEqual(cues({ type: 'effectNotice', kind: 'spellCopy' }), ['spell-copy']);
  assert.deepEqual(cues({ type: 'dungeon', dungeon: 'Undercity', room: 'Secret Entrance' }), ['venture']);
  for (const type of ['Instant', 'Sorcery']) {
    assert.deepEqual(cues({ type: 'cardPlayed', kind: 'spell', spellTypes: [type] }), [type.toLowerCase()]);
  }
  assert.deepEqual(effect({ kind: 'damage', amount: 0 }), []);
  assert.deepEqual(effect({ kind: 'damage', amount: 9, combat: true }), []);
  assert.deepEqual(effect({ kind: 'damage', amount: 10, combat: true }), ['heavy-impact']);
  assert.deepEqual(effect({ kind: 'damage', amount: 5, source: { colors: ['R'] } }), []);
  const hidden = { faceDown: true, get colors() { throw new Error('Hidden identity read'); }, get cur() { throw new Error('Hidden identity read'); } };
  assert.deepEqual(cues({ type: 'cardPlayed', kind: 'spell', card: hidden, get spellTypes() { throw new Error('Hidden types read'); } }), []);
  assert.deepEqual(cues({ type: 'effectNotice', kind: 'spellCopy', card: hidden }), []);
  assert.deepEqual(cues({ type: 'effectNotice', kind: 'spellCopy', spell: { card: hidden } }), []);
  assert.deepEqual(effect({ kind: 'counterChange', card: Object.assign(Object.create(hidden), { zone: 'battlefield' }), amount: 2 }), ['counters']);
  assert.deepEqual(effect({ kind: 'counterChange', card: { zone: 'hand' }, amount: 2 }), []);
  assert.deepEqual(effect({ kind: 'counterChange', card: { zone: 'battlefield' }, amount: 0 }), []);
  assert.deepEqual(effect({ kind: 'playerCounter', player: { idx: 0 }, amount: 1 }), ['counters']);
  assert.deepEqual(effect({ kind: 'playerCounter', player: { idx: 0 }, amount: -1 }), []);
  assert.deepEqual(effect({ kind: 'proliferate', count: 2 }), ['counters']);
  assert.deepEqual(effect({ kind: 'proliferate', count: 0 }), []);
  assert.deepEqual(cues({ type: 'effectNotice', kind: 'counter', card: { zone: 'battlefield' }, n: 3 }), ['counters']);
  assert.deepEqual(effect({ kind: 'damage', amount: 5, source: hidden }), []);
  assert.deepEqual(effect({ kind: 'damage', amount: 10, source: hidden }), ['explosion']);
  assert.deepEqual(cues({ type: 'battlefieldArrival', kind: 'powerhouse', card: hidden }), []);
  assert.deepEqual(cues({ type: 'battlefieldArrival', card: {} }), []);
  for (const kind of ['commander', 'powerhouse']) assert.deepEqual(cues({ type: 'battlefieldArrival', kind, card: {} }), ['summon']);
  assert.deepEqual(effect({ kind: 'boardWipe', count: 2 }), []);
  assert.deepEqual(effect({ kind: 'boardWipe', count: 3 }), ['explosion']);
  assert.deepEqual(cues({ type: 'gameover' }), []);
  assert.deepEqual(effect({ kind: 'damagePrevented', amount: 15 }), []);
  assert.deepEqual(effect({ kind: 'counterspell' }), ['counterspell']);
  assert.deepEqual(effect({ kind: 'zoneMove', fromZone: 'battlefield', toZone: 'graveyard' }), []);
  assert.deepEqual(effect({ kind: 'zoneMove', fromZone: 'battlefield', toZone: 'exile' }), []);
});
test('browser interaction unlocks lazy audio, levels persist, mute stops voices and replay stays quiet', async () => {
  const f = audioFixture(); f.game.viewer = {}; assert.equal(f.downloads.length, 0);
  f.audio.handle({ type: 'gameover', winner: f.game.viewer }, f.game); await flush(); assert.equal(f.sources.length, 0);
  await f.audio.unlock(); await flush();
  assert.equal(f.audio.status().state, 'playing'); assert.equal(f.audio.musicVoices.size, 1);
  assert.equal(f.downloads.filter(url => url.includes('/music/')).length, 1);
  f.audio.handle({ type: 'gameover', winner: f.game.viewer }, f.game, { replay: true });
  f.audio.handle({ type: 'gameover', winner: f.game.viewer }, {});
  f.audio.handle({ type: 'cardPlayed' }, f.game); await flush(); assert.equal(f.audio.history.length, 0);
  f.audio.handle({ type: 'gameover', winner: f.game.viewer }, f.game); await flush(); assert.equal(f.audio.history.at(-1).id, 'victory');
  f.audio.configure({ music: 0, effects: 63 }); await flush();
  assert.equal(f.audio.effectsBus.gain.value, .63); assert.equal(f.audio.musicBus.gain.value, 0);
  f.audio.configure({ muted: true }); assert.equal(f.audio.voices.size, 0);
  f.audio.handle({ type: 'gameover', winner: f.game.viewer }, f.game); await flush(); assert.equal(f.audio.history.length, 1);
  assert.equal(JSON.parse(f.saved.get('mtgAudioPreferences')).muted, true);
  f.audio.dispose(); assert.equal(f.events.size, 0);
});
test('rapid track switches discard stale downloads and keep only the latest music buffer', async () => {
  const f = audioFixture(), requests = new Map();
  f.env.fetch = url => url.includes('/music/') ? new Promise(resolve => requests.set(url, resolve))
    : Promise.resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) });
  await f.audio.unlock();
  f.audio.configure({ track: 'astral-library' }); f.audio.configure({ track: 'ember-sanctum' });
  const respond = id => requests.get('./assets/audio/music/' + id + '.mp3')({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) });
  respond('ember-sanctum'); await flush(); respond('council-at-dusk'); respond('astral-library'); await flush();
  assert.equal(f.audio.musicId, 'ember-sanctum'); assert.equal(f.audio.musicVoices.size, 1);
  assert.equal([...f.audio.cache.keys()].filter(key => key.startsWith('music/')).length, 1);
  f.audio.dispose();
});
test('simultaneous explosion suppresses the damage/death pile-up and hidden tabs discard effects', async () => {
  const f = audioFixture(); await f.audio.unlock(); await flush();
  for (let n = 0; n < 30; n++) {
    f.audio.handle({ type: 'gameEffect', kind: 'damage', amount: 10, combat: true }, f.game);
    f.audio.handle({ type: 'gameEffect', kind: 'damage', amount: 1, combat: true, combatIndex: n }, f.game);
    f.audio.handle({ type: 'gameEffect', kind: 'zoneMove', fromZone: 'battlefield', toZone: 'graveyard' }, f.game);
  }
  f.audio.handle({ type: 'gameEffect', kind: 'boardWipe', count: 30 }, f.game); await flush();
  assert.deepEqual(Array.from(f.audio.history, item => item.id), ['explosion']);
  f.env.document.hidden = true; f.events.get('visibilitychange')(); await flush();
  assert.equal(f.audio.context.state, 'suspended'); assert.equal(f.audio.voices.size, 0);
  f.audio.handle({ type: 'gameover' }, f.game); await flush(); assert.equal(f.audio.history.length, 1);
  f.env.document.hidden = false; f.events.get('visibilitychange')(); await flush(); assert.equal(f.audio.context.state, 'running');
  f.audio.dispose();
});
test('failed assets and blocked storage do not interrupt the game; user can retry a track', async () => {
  const f = audioFixture(); f.env.fetch = async () => ({ ok: false });
  f.env.localStorage.setItem = () => { throw new Error('blocked'); };
  assert.equal(f.audio.configure({ music: 25 }), false);
  await f.audio.unlock(); await flush(); assert.equal(f.audio.state, 'error');
  f.env.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) });
  f.audio.configure({ track: 'moonlit-grove' }); await flush(); assert.equal(f.audio.state, 'playing');
  f.audio.dispose();
});
test('a major effect retires a quieter tail when the voice limit is full', async () => {
  const f = audioFixture(); await f.audio.unlock(); await flush();
  for (const id of ['instant', 'sorcery', 'spell-copy']) await f.audio.play({ id, priority: 1 });
  assert.equal(f.audio.voices.size, 3);
  await f.audio.play({ id: 'explosion', priority: 4 });
  assert.equal(f.audio.voices.size, 1, 'Major events clear the quieter tails from the mix');
  assert.equal(f.audio.history.at(-1).id, 'explosion');
  f.audio.dispose();
});

test('bursts keep at most three effects and reserve space for the major event’s attack', async () => {
  const f = audioFixture({ asyncEnded: true }); await f.audio.unlock(); await flush();
  for (const id of ['instant', 'sorcery', 'spell-copy', 'counters']) {
    await f.audio.play({ id, priority: 1 });
    assert.ok(f.audio.voices.size <= 3);
  }
  await f.audio.play({ id: 'explosion', priority: 4 });
  const length = f.audio.history.length;
  await Promise.all(['instant', 'sorcery', 'spell-copy'].map(id => f.audio.play({ id, priority: 2 })));
  assert.equal(f.audio.history.length, length, 'Quiet follow-up ticks cannot cover the major impact');
  assert.equal(f.audio.voices.size, 1);
  await new Promise(resolve => setTimeout(resolve, 190));
  await f.audio.play({ id: 'sorcery', priority: 1 });
  assert.equal(f.audio.history.at(-1).id, 'sorcery', 'Normal sounds resume after the short protection window');
  f.audio.dispose();
});

test('a delayed minor download cannot obscure a newer major event', async () => {
  const f = audioFixture(), pending = new Map();
  f.audio.configure({ effects: 0 }); await f.audio.unlock(); await flush();
  f.audio.configure({ effects: 38 });
  const fetch = f.env.fetch;
  f.env.fetch = url => url.includes('/sfx/') ? new Promise(resolve => pending.set(url, resolve)) : fetch(url);
  const minor = f.audio.play({ id: 'spell-copy', priority: 2 });
  const major = f.audio.play({ id: 'explosion', priority: 4 });
  const respond = id => pending.get('./assets/audio/sfx/' + id + '-v3.mp3')({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) });
  respond('explosion'); await major;
  await new Promise(resolve => setTimeout(resolve, 190));
  respond('spell-copy'); await minor;
  assert.deepEqual(Array.from(f.audio.history, cue => cue.id), ['explosion']);
  f.audio.dispose();
});

test('an older major download cannot rewind protection from a newer major event', async () => {
  const f = audioFixture(), pending = new Map(); let clock = 0;
  f.env.performance = { now: () => clock };
  f.audio.configure({ effects: 0 }); await f.audio.unlock(); await flush(); f.audio.configure({ effects: 38 });
  const fetch = f.env.fetch;
  f.env.fetch = url => url.includes('/sfx/') ? new Promise(resolve => pending.set(url, resolve)) : fetch(url);
  const respond = id => pending.get('./assets/audio/sfx/' + id + '-v3.mp3')({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) });
  const olderMajor = f.audio.play({ id: 'explosion', priority: 4 });
  clock = 190; const minor = f.audio.play({ id: 'instant', priority: 2 });
  clock = 191; const newerMajor = f.audio.play({ id: 'summon', priority: 3 });
  respond('summon'); await newerMajor;
  clock = 192; respond('explosion'); await olderMajor;
  clock = 400; respond('instant'); await minor;
  assert.deepEqual(Array.from(f.audio.history, cue => cue.id), ['summon', 'explosion']);
  f.audio.dispose();
});

test('effect previews are exclusive even before native onended callbacks arrive', async () => {
  const f = audioFixture({ asyncEnded: true }); await f.audio.unlock(); await flush();
  for (const id of ['victory', 'defeat', 'explosion']) await f.audio.play({ id, priority: 5 });
  assert.equal(f.audio.voices.size, 3);
  await f.audio.preview('instant');
  assert.equal(f.audio.history.at(-1).id, 'instant');
  assert.equal(f.audio.voices.size, 1);
  await f.audio.preview('sorcery');
  assert.equal(f.audio.history.at(-1).id, 'sorcery');
  assert.equal(f.audio.voices.size, 1);
  f.audio.configure({ muted: true });
  assert.equal(f.audio.voices.size, 0);
  f.audio.dispose();
});

test('mute, hiding and game changes discard delayed effect playback and stale errors', async () => {
  for (const action of ['mute', 'hidden', 'game']) {
    const f = audioFixture(); f.audio.configure({ effects: 0 }); await f.audio.unlock(); await flush();
    f.audio.configure({ effects: 38 }); let respond;
    f.env.fetch = () => new Promise(resolve => { respond = resolve; });
    const playing = f.audio.play({ id: 'sorcery', priority: 1 });
    if (action === 'mute') f.audio.configure({ muted: true });
    if (action === 'hidden') { f.env.document.hidden = true; f.events.get('visibilitychange')(); }
    if (action === 'game') f.audio.attach({});
    respond({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }); await playing;
    assert.equal(f.audio.history.length, 0, action);
    assert.equal(f.audio.voices.size, 0, action);
    f.audio.dispose();
  }
  const f = audioFixture(); f.audio.configure({ effects: 0 }); await f.audio.unlock(); await flush();
  f.audio.configure({ effects: 38 }); let fail;
  f.env.fetch = () => new Promise((_resolve, reject) => { fail = reject; });
  const playing = f.audio.play({ id: 'sorcery', priority: 1 });
  f.audio.configure({ muted: true }); fail(new Error('late network failure')); await playing;
  assert.equal(f.audio.error, ''); f.audio.dispose();
});

test('counter batches coalesce, counterspells take priority and previews can be repeated', async () => {
  const f = audioFixture(); await f.audio.unlock(); await flush();
  for (let n = 0; n < 20; n++) f.audio.handle({ type: 'gameEffect', kind: 'counterChange', card: { zone: 'battlefield' }, amount: 1 }, f.game);
  await flush();
  assert.deepEqual(Array.from(f.audio.history, item => item.id), ['counters']);
  f.audio.handle({ type: 'gameEffect', kind: 'proliferate', count: 20 }, f.game);
  await flush(); assert.equal(f.audio.history.length, 1);
  f.audio.handle({ type: 'cardPlayed', kind: 'spell', spellTypes: ['Instant'] }, f.game);
  f.audio.handle({ type: 'gameEffect', kind: 'counterspell' }, f.game);
  await flush(); assert.equal(f.audio.history.at(-1).id, 'counterspell');
  await f.audio.preview('venture'); await f.audio.preview('venture');
  assert.deepEqual(Array.from(f.audio.history.slice(-2), item => item.id), ['venture', 'venture']);
  await f.audio.preview('../unknown'); assert.equal(f.audio.history.length, 4);
  f.audio.configure({ muted: true }); await f.audio.preview('combat');
  assert.equal(f.audio.history.length, 4);
  f.audio.dispose();
});

test('paid instants, Adventures, successful counters, dungeon rooms and proliferate emit usable cues', async () => {
  const M = loadEngine(), events = [];
  const game = new M.Game({ seed: 9078, paced: false, onEvent: event => events.push(event) });
  let opponent;
  const controller = { decide: async (_g, q) => q.type === 'priority' ? { kind: 'pass' }
    : q.type === 'chooseOption' ? q.options[0].key
      : q.type === 'chooseTargets' ? (q.spec?.what === 'proliferate' ? q.candidates : [opponent]) : [] };
  const player = game.addPlayer('Caster', { name: 'Quick Draw' }, controller, false);
  opponent = game.addPlayer('Opponent', { name: 'Elven Council' }, controller, false);
  game.turnPlayer = player; game.turnNo = 5; game.phase = 'main1'; game.step = 'main';
  // Keep paid spells on the Stack so this fixture can counter them explicitly.
  game.priorityRound = async () => {};
  const put = (name, zone = 'hand') => {
    const card = new M.CardInst(M.DEFS[name], player); card.zone = zone;
    (zone === 'battlefield' ? game.battlefield : player[zone]).push(card); return card;
  };
  const opt = put('Opt');
  assert.equal(await game.castSpell(player, opt, { from: 'hand' }), false);
  assert.equal(events.some(event => cues(event).includes('instant')), false);
  player.pool.U = 1;
  assert.equal(await game.castSpell(player, opt, { from: 'hand' }), true);
  assert.ok(events.some(event => event.type === 'cardPlayed' && cues(event).includes('instant')));
  const spell = game.stack.at(-1); events.length = 0;
  assert.equal(await game.counterStackObject(spell), true);
  assert.ok(events.some(event => cues(event).includes('counterspell')));
  events.length = 0;
  assert.equal(await game.counterStackObject(spell), false);
  assert.equal(events.some(event => cues(event).includes('counterspell')), false);
  const divination = put('Divination'); player.pool.U = 3; events.length = 0;
  assert.equal(await game.castSpell(player, divination, { from: 'hand' }), true);
  assert.ok(events.some(event => event.type === 'cardPlayed' && cues(event).includes('sorcery')));
  events.length = 0;
  const giant = put('Bonecrusher Giant'); player.pool.R = 2;
  assert.equal(await game.castSpell(player, giant, { from: 'hand', alt: { adventure: true, ...giant.def.adventure } }), true);
  const adventure = events.find(event => event.type === 'cardPlayed');
  assert.equal(giant.def.types.includes('Creature'), true);
  assert.deepEqual(Array.from(adventure.spellTypes), ['Instant']);
  assert.deepEqual(cues(adventure), ['instant']);
  events.length = 0;
  await game.copySpell(game.stack.at(-1), player);
  assert.ok(events.some(event => cues(event).includes('spell-copy')), 'Native spell-copy notification uses its own cue');
  events.length = 0;
  await game.venture(player);
  assert.ok(events.some(event => cues(event).includes('venture')));
  const permanent = put('Colossal Dreadmaw', 'battlefield'); game.recalc();
  events.length = 0; game.addCounters(permanent, '+1/+1', 1);
  assert.ok(events.some(event => cues(event).includes('counters')));
  events.length = 0; await M.E.proliferate(game, player);
  assert.equal(permanent.counters['+1/+1'], 2);
  assert.ok(events.some(event => event.kind === 'proliferate' && cues(event).includes('counters')));
});

test('Live forwards action cues to both seats once and keeps face-down spells silent', () => {
  const M = loadEngine(), heard = [[], []], spoken = [[], []];
  const game = new M.Game({ seed: 9079, paced: false });
  const host = game.addPlayer('Host', { name: 'Host deck' }, null, false);
  const guest = game.addPlayer('Guest', { name: 'Guest deck' }, null, false);
  host.onlineSeat = 0; guest.onlineSeat = 1; game.turnPlayer = host;
  class UI {
    render() {} resolvePending() {} resolvePendingEntry() {} skipReactWindow() {} queueRender() {} showBanner() {}
  }
  const live = { ...M, UI, audio: { attach() {}, unlock() {},
    handle(event, view) {
      heard[view.viewer.onlineSeat].push(...cues(event, view));
      const voice = U.audioVoiceForEvent(event, view);
      if (voice) spoken[view.viewer.onlineSeat].push(voice);
    } } };
  const env = { MTG: live, window: {}, location: { href: 'http://localhost/' },
    document: { querySelector: () => ({ style: {} }), body: { classList: { add() {} } } } };
  vm.runInNewContext(readFileSync(new URL('../src/modules/multiplayer-arena.js', import.meta.url), 'utf8'), env);
  const session = (seat, authority) => live.createOnlineArena({ authority, ui: new UI(),
    client: { current: () => ({ you: seat }), subscribe: () => () => {} } });
  const local = session(0, game), remote = session(1, null);
  const snapshot = () => JSON.parse(JSON.stringify(M.onlineGameViewFor(game, guest)));
  local.updateLocal(); remote.updateSnapshot(snapshot());
  game.onEvent = event => local.publishEvent(event);
  game.note('combat', { kind: 'attackersDeclared', count: 2 });
  game.note('dungeon', { player: host, dungeon: 'Undercity', room: 'Secret Entrance' });
  const spell = new M.CardInst(M.DEFS.Opt, host); spell.zone = 'graveyard'; host.graveyard.push(spell);
  game.note('cardPlayed', { kind: 'spell', player: host, card: spell, spellTypes: ['Instant'] });
  const hidden = new M.CardInst(M.DEFS.Opt, host); hidden.zone = 'exile'; hidden.faceDown = true; host.exile.push(hidden);
  game.note('cardPlayed', { kind: 'spell', player: host, card: hidden, spellTypes: [] });
  remote.updateSnapshot(snapshot());
  assert.deepEqual(heard, [['combat', 'venture', 'instant'], ['combat', 'venture', 'instant']]);
  assert.equal(remote.game.byIid(hidden.iid).name, 'Hidden card');
  local.updateLocal(); remote.updateSnapshot(snapshot());
  remote.eventCursor = null; remote.updateSnapshot(snapshot());
  assert.deepEqual(heard, [['combat', 'venture', 'instant'], ['combat', 'venture', 'instant']]);
  game.note('turn', { p: host });
  game.note('gameover', { winner: guest });
  remote.updateSnapshot(snapshot());
  assert.deepEqual(spoken, [['your-turn', 'defeat'], ['victory']]);
  assert.deepEqual(heard.map(events => events.at(-1)), ['defeat', 'victory']);
  local.updateLocal(); remote.updateSnapshot(snapshot());
  remote.eventCursor = null; remote.updateSnapshot(snapshot());
  assert.deepEqual(spoken, [['your-turn', 'defeat'], ['victory']], 'Reconnect never repeats old spoken cues');
});

test('paid human and local-AI actions keep routine plays and prevented damage silent', async () => {
  const M = loadEngine();
  for (const ai of [false, true]) {
    const events = [];
    const game = new M.Game({ seed: 9077, paced: false, onEvent: event => events.push(event) });
    const pass = { decide: async (_g, q) => q.type === 'priority' ? { kind: 'pass' } : q.type === 'chooseOption' ? q.options[0].key : [] };
    const player = game.addPlayer('Caster', { name: 'Elven Council' }, pass, ai);
    const opponent = game.addPlayer('Opponent', { name: 'Quick Draw' }, pass, false);
    if (ai) player.controller = new M.AIController(player, { difficulty: 'hard' });
    game.turnPlayer = player; game.turnNo = 5; game.phase = 'main1'; game.step = 'main';
    const card = new M.CardInst(M.DEFS['Colossal Dreadmaw'], player); card.zone = 'hand'; player.hand.push(card);
    assert.equal(await game.castSpell(player, card, { from: 'hand' }), false);
    assert.equal(events.filter(event => event.type === 'cardPlayed').length, 0);
    player.pool.G = 6;
    if (ai) await game.mainPhase(player);
    else { assert.equal(await game.castSpell(player, card, { from: 'hand' }), true); await game.priorityRound(player); }
    assert.equal(card.zone, 'battlefield'); assert.equal(player.pool.G, 0);
    assert.equal(events.filter(event => event.type === 'cardPlayed' && event.kind === 'spell').length, 1);
    assert.ok(events.some(event => event.type === 'battlefieldArrival'));
    const land = new M.CardInst(M.DEFS.Forest, player); land.zone = 'hand'; player.hand.push(land);
    assert.equal(await game.playLand(player, land), true);
    assert.equal(events.filter(event => event.type === 'cardPlayed' && event.kind === 'land').length, 1);
    assert.ok(events.filter(event => event.type === 'cardPlayed').every(event => cues(event).length === 0));
    events.length = 0;
    await game.damageAny(card, opponent, 6, { combat: true });
    assert.equal(opponent.life, 34);
    assert.deepEqual(events.flatMap(event => cues(event)), ['strike']);
    events.length = 0;
    game.untilEffects.push({ kind: 'preventAllCombat' });
    await game.damageAny(card, opponent, 6, { combat: true });
    assert.equal(opponent.life, 34);
    assert.ok(events.every(event => cues(event).length === 0));
    events.length = 0;
    game.untilEffects = game.untilEffects.filter(effect => effect.kind !== 'preventAllCombat');
    await game.damageAny(card, opponent, 10, { combat: true });
    assert.equal(opponent.life, 24);
    assert.ok(events.some(event => cues(event).includes('heavy-impact')));
  }
});
