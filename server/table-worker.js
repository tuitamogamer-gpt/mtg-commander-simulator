// A thread that plays exactly one table. A slow bot or a broken game cannot
// hold up the room server or another table.
import { parentPort, workerData } from 'node:worker_threads';
import { loadTableEngine } from './table-engine.js';
import { createTableGame } from './table-game.js';

let view = workerData.view, serial = 0;
const listeners = new Set(), waiting = new Map();
const client = {
  current: () => view,
  subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  dispatch(action) {
    const id = ++serial;
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      parentPort.postMessage({ type: 'dispatch', id, action });
    });
  },
};
parentPort.on('message', message => {
  if (message.type === 'view') {
    view = message.view;
    for (const listener of [...listeners]) {
      try { listener(view); } catch (error) { console.error('Table listener failed:', error); }
    }
  } else if (message.type === 'result') {
    const request = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) request?.reject(new Error(message.error)); else request?.resolve(view);
  }
});
setInterval(() => parentPort.postMessage({ type: 'beat' }), 10_000).unref();

try {
  const MTG = loadTableEngine();
  const table = await createTableGame(MTG, {
    client, save: workerData.save, paced: workerData.paced !== false, onCheckpoint: save => parentPort.postMessage({ type: 'checkpoint', save }),
  });
  parentPort.postMessage({ type: 'started' });
  await table.play();
  parentPort.postMessage({ type: 'done' });
} catch (error) {
  parentPort.postMessage({ type: 'failed', message: error.message, seat: error.seat ?? null, problem: error.constructor.name === 'TableProblem', stack: error.stack });
}
