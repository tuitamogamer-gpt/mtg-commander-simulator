import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadEngine } from './helpers/load-engine.mjs';

const MTG = loadEngine();
const wire = value => JSON.parse(JSON.stringify(value));

// The Solo table's own loop in miniature: record every decision, replay a
// truncated timeline, then stop at the first question without an answer.
// That is what a rewind does in main.js, minus the browser.
async function play({ save, history, stopAt, setup }) {
  const timeline = save ? save.decisions.slice() : [];
  const replay = save ? save.decisions.slice() : [];
  let cursor = save?.checkpointTimelineIndex || 0;
  const undo = MTG.createUndoHistory(history);
  let game;
  const stopped = new Promise((resolve, reject) => {
    game = MTG.newGame({
      ...setup, paced: true, maxTurns: 60,
      humanController: player => ({
        async decide(g, q) {
          while (replay[cursor]?.kind === 'side') cursor++;
          if (cursor < replay.length) {
            const result = MTG.restoreSaveDecision(q, player, replay[cursor]);
            undo.mark(cursor, MTG.undoLabel(g, q, result), g.turnNo);
            cursor++;
            return result;
          }
          if (stopAt(g, q, timeline)) {
            resolve({ game: g, question: q, timeline, undo, player });
            return new Promise(() => {});
          }
          const result = await driver(g, q, player);
          const row = wire({ kind: 'decision', ...MTG.recordSaveDecision(q, player, result) });
          undo.mark(timeline.length, MTG.undoLabel(g, q, result), g.turnNo);
          timeline.push(row);
          return result;
        },
      }),
    });
    game.speedFactor = 0;
    game.onTurnCheckpoint = () => {
      const state = MTG.captureGameState(game);
      if (state) undo.snapshot(cursor < replay.length ? cursor : timeline.length, wire(state), game.turnNo);
    };
    const run = save?.state
      ? (MTG.restoreGameState(game, save.state), MTG.resumeGame(game)) : game.start();
    run.then(() => reject(new Error('the game ended before the chosen decision')), reject);
  });
  return stopped;
}

// A plain human: lands first, then the first legal spell, attack with all.
async function driver(game, q, player) {
  if (q.type === 'main') {
    if (q.lands?.length) return { kind: 'land', card: q.lands[0] };
    if (q.casts?.length) { const e = q.casts[0]; return { kind: 'cast', card: e.card, alt: e.alt, from: e.from }; }
    return { kind: 'done' };
  }
  return new MTG.AIController(player).decide(game, q);
}

const setup = {
  humanDeck: 'Quandrix Unlimited', aiDecks: ['Elven Council'], aiStyles: ['balanced'],
  seed: 90210, difficulty: 'easy', humanName: 'You', diplomacyEnabled: false,
};

test('undo returns to the exact table before the chosen action and plays on from it', { timeout: 110000 }, async () => {
  const before = new Map();
  const live = await play({
    setup,
    stopAt: (g, q, timeline) => {
      if (q.type === 'main') before.set(timeline.length, MTG.gameStateFingerprint(g));
      return g.turnNo >= 5 && q.type === 'main';
    },
  });
  const marks = live.undo.marks;
  assert.ok(marks.some(row => row.label.startsWith('Play ')), 'land drops are undo points');
  assert.ok(marks.every(row => live.timeline[row.index]?.kind === 'decision'));
  assert.ok(live.undo.snapshots.length >= 2, 'turn snapshots are kept, not only the latest');

  const targets = marks.filter(row => before.has(row.index));
  for (const mark of [targets.at(-1), targets[Math.floor(targets.length / 2)], targets[0]]) {
    const plan = live.undo.plan(mark.index);
    const base = { decisions: live.timeline, setup: { manaMode: 'auto', prioMode: MTG.DEFAULT_PRIO_MODE }, summary: {} };
    const save = wire(MTG.buildRewindSave(base, plan, {}));
    assert.equal(save.decisions.length, mark.index);
    const back = await play({ setup, save, history: plan.history, stopAt: () => true });
    assert.equal(back.question.type, 'main', mark.label);
    assert.equal(MTG.gameStateFingerprint(back.game), before.get(mark.index), `the table before “${mark.label}”`);
    assert.deepEqual(wire(back.undo.marks), wire(marks.filter(row => row.index < mark.index)), 'earlier undo points survive');
  }
});

test('undo points skip passes and inner choices, and settings survive a rewind', () => {
  const card = { name: 'Fire // Ice' };
  assert.equal(MTG.undoLabel({}, { type: 'priority' }, { kind: 'pass' }), null);
  assert.equal(MTG.undoLabel({}, { type: 'chooseTargets' }, [card]), null);
  assert.equal(MTG.undoLabel({}, { type: 'main' }, { kind: 'cast', card }), 'Cast Fire');
  assert.equal(MTG.undoLabel({ phase: 'main2' }, { type: 'main' }, { kind: 'done' }), 'End turn');
  assert.equal(MTG.undoLabel({}, { type: 'attackers' }, [1, 2]), 'Attack with 2 creatures');

  const history = MTG.createUndoHistory();
  history.snapshot(0, { randomState: 1 }, 0);
  history.snapshot(4, { randomState: 2 }, 1);
  history.snapshot(9, { randomState: 3 }, 2);
  history.snapshot(9, { oldFormat: true }, 3);
  assert.equal(history.snapshots.length, 3, 'a board without its random stream cannot be replayed from');
  assert.equal(history.plan(8).checkpointTimelineIndex, 4);
  assert.equal(history.plan(9).checkpointTimelineIndex, 9);

  const save = { setup: { manaMode: 'auto', prioMode: 'end' }, summary: { turn: 2 }, decisions: Array.from({ length: 12 }, () => ({ kind: 'decision' })) };
  const rewound = MTG.buildRewindSave(save, history.plan(8), { manaMode: 'manual', prioMode: 'end' });
  assert.equal(rewound.checkpointTimelineIndex, 4);
  assert.deepEqual(wire(rewound.decisions.at(-1)), { kind: 'side', action: { type: 'settings', manaMode: 'manual' } });
  assert.equal(rewound.decisions.length, 9);
  assert.equal(save.decisions.length, 12, 'the running table keeps its own timeline');
});

test('long games keep a bounded number of snapshots and always the newest', () => {
  const history = MTG.createUndoHistory();
  for (let turn = 0; turn < 200; turn++) history.snapshot(turn * 3, { randomState: turn }, turn);
  assert.ok(history.snapshots.length <= 48);
  assert.equal(history.snapshots.at(-1).turn, 199);
  assert.equal(history.snapshots[0].turn, 0);
});

test('Solo undo excludes Standard, recorded practice, Live and diagnostic replays', () => {
  for (const flags of [{standardMatch:{}}, {mode:'practice',practice:{}}, {onlineBridge:{}},
    {remoteHuman:{}}, {remoteHumans:[{}]}, {diagnosticReplay:true}]) {
    assert.equal(MTG.soloMoveHistory({mode:'solo', ...flags}), null);
  }
  for (const flags of [{}, {temporary:true}, {deviceSlot:{index:0}}]) {
    const history = MTG.soloMoveHistory({mode:'solo', ...flags});
    history.mark(0, 'Keep opening hand', 0);
    assert.equal(history.last().index, 0);
  }
  for (const list of ['app.js', 'app-startup.js'])
    assert.match(readFileSync(new URL(`../src/${list}`, import.meta.url), 'utf8'), /modules\/undo\.js/);
});

test('one redo restores a jump across turns including the original random stream', {timeout: 110000}, async () => {
  const live = await play({setup, stopAt: (g, q) => g.turnNo >= 7 && q.type === 'main'});
  const {undo, timeline} = live;
  const source = {
    matchId: 'source', setup: {manaMode: 'auto', prioMode: MTG.DEFAULT_PRIO_MODE},
    summary: {turn: live.game.turnNo}, decisions: timeline,
  };
  const boundary = undo.snapshots.at(-1);
  source.state = boundary.state;
  source.checkpointTimelineIndex = boundary.index;
  const first = undo.marks.find(e => e.label.startsWith('Play '));
  const jump = undo.rewind(first.index, source, {}, false);
  assert.equal(undo.next(), null);
  assert.equal(jump.save.decisions.length, first.index);
  const earlier = await play({setup, save: wire(jump.save), history: jump.history, stopAt: () => true});
  assert.ok(earlier.game.turnNo < live.game.turnNo);
  assert.ok(earlier.undo.next().count > 1);
  assert.equal(earlier.undo.redo('other-table', {}), null);
  const back = earlier.undo.redo('source', {});
  assert.equal(back.save.state, source.state, 'share the immutable snapshot');
  assert.deepEqual(wire(back.save.decisions), wire(timeline));
  const restored = await play({setup, save: wire(back.save), history: back.history, stopAt: () => true});
  assert.equal(restored.undo.next(), null);
  assert.deepEqual(wire(restored.undo.marks), wire(undo.marks));
  assert.equal(MTG.gameStateFingerprint(restored.game), MTG.gameStateFingerprint(live.game));
  assert.equal(restored.game.rnd.state, live.game.rnd.state);
  for (const key of ['library','hand']) {
    const names = game => wire(game.players.map(player => player[key].map(card => card.name)));
    assert.deepEqual(names(restored.game), names(live.game));
  }
});

test('redo keeps current settings, remembers a held priority and carries no future in the save', () => {
  const history = MTG.createUndoHistory();
  history.mark(1, 'Cast a spell', 1);
  const save = {
    matchId:'one', setup:{manaMode:'auto', prioMode:'end'}, summary:{turn:1},
    decisions:[{kind:'decision'}, {kind:'decision', shape:{type:'priority'}}],
  };
  assert.equal(history.rewind(0, save, {}), null);
  const step = history.rewind(1, save, {}, true);
  assert.equal(step.priority, true);
  assert.equal(JSON.stringify(step.save).includes('future'), false);
  const after = MTG.createUndoHistory(step.history);
  const redo = after.redo('one', {manaMode:'manual', prioMode:'combat'});
  assert.equal(redo.priority,true);
  assert.deepEqual(wire(redo.save.decisions.at(-1)), {kind:'side',action:{type:'settings',manaMode:'manual',prioMode:'combat'}});
  assert.equal(redo.save.decisions.length,3);
  assert.equal(save.decisions.length,2);
  assert.equal(after.next().label,'Cast a spell');
  after.branch();
  assert.equal(after.next(), null);
  assert.equal(after.redo('one', {}), null);
});

test('repeated take backs have a bounded future with no recursive history or game references', () => {
  let moves = MTG.createUndoHistory();
  const count = 30;
  for (let i=0;i<count;i++) moves.mark(i,'Play '+i,i);
  let save = {
    matchId:'solo', setup:{manaMode:'auto',prioMode:'end'}, summary:{turn:count},
    decisions:Array.from({length:count},()=>({kind:'decision'})),
  };
  for (let i=count-1;i>=0;i--) {
    const step=moves.rewind(i,save,{});
    assert.ok(step.history.future.length<=12);
    assert.ok(step.history.future.every(row=>!row.future && !row.game && !row.history));
    moves=MTG.createUndoHistory(step.history);
    save=step.save;
  }
  for (let i=0;i<12;i++) {
    assert.equal(moves.next().label,'Play '+i);
    const step=moves.redo('solo',{});
    assert.equal(step.save.decisions.length,i+1);
    moves=MTG.createUndoHistory(step.history);
  }
  assert.equal(moves.redo('solo',{}),null);
});

test('a legacy board needs both the random stream and a decision offset before marks are safe', () => {
  const h = MTG.createUndoHistory(null, true);
  h.snapshot(undefined, {randomState:10}, 1);
  h.snapshot(-1, {randomState:10}, 1);
  h.snapshot(3, {}, 2);
  h.mark(4, 'Stale position', 2);
  assert.equal(h.last(), null);
  assert.equal(h.snapshots.length, 0);
  h.snapshot(7, {randomState:22}, 3);
  h.mark(7, 'Play land', 3);
  assert.equal(h.last().index, 7);
  assert.equal(h.plan(7).state.randomState, 22);
});

test('a shortened replay drops navigation to decisions and snapshots that were never reached', () => {
  const h = MTG.createUndoHistory({future:[{label:'Lost',turn:3,count:1}]});
  for (const i of [0, 4, 7, 8]) {
    h.snapshot(i, {randomState:i}, i);
    h.mark(i, 'Play land', i);
  }
  h.stopReplay(4);
  assert.equal(h.next(), null);
  assert.equal(h.last().index, 0);
  assert.equal(h.snapshots.at(-1).index, 4);
  h.mark(4, 'New decision', 4);
  assert.equal(h.last().label, 'New decision');
});
