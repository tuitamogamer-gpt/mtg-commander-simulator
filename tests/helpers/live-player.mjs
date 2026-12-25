// A player at a Live table over a real WebSocket, for tests: it joins, sends
// actions, and answers questions with the plainest legal response.
import { WebSocket } from 'ws';
import { randomUUID } from 'node:crypto';

export function plainAnswer(decision) {
  const { legal, type } = decision;
  const tokens = legal.tokens || [], min = legal.min || 0;
  switch (legal.kind) {
    case 'ack': return true;
    case 'boolean': return type === 'mulligan' ? false : true;
    case 'number': return legal.values ? legal.values[0] : legal.min ?? 0;
    case 'token': return tokens.includes('pass') ? 'pass' : tokens.includes('done') ? 'done' : tokens[0];
    case 'tokens': return tokens.slice(0, min);
    case 'assignments': return (legal.required || []).map(left => ({ left, right: (legal.pairs || []).find(pair => pair.startsWith(`${left}|`))?.split('|')[1] ?? legal.right[0] }));
    case 'scry': return { top: tokens, bottom: [] };
    case 'mana': return { auto: true };
    default: throw new Error(`No plain answer for ${legal.kind}`);
  }
}

export function livePlayer(port, room, { create = false, players = 4, origin, playerId = `p-${randomUUID()}` } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/api/ws?room=${room}${create ? `&create=1&players=${players}` : ''}`, { origin });
  const watchers = new Set(), errors = [];
  let view = null, serial = 0, auto = false, answered = null;
  const requests = new Map();
  const player = {
    ws, playerId, errors,
    get view() { return view; },
    questions: [],
    async join(extra = {}) {
      if (ws.readyState !== WebSocket.OPEN) await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
      ws.send(JSON.stringify({ type: 'join', playerId, ...extra }));
      return player.until(next => next.you !== null);
    },
    act(action) {
      const requestId = `t-${++serial}`;
      return new Promise((resolve, reject) => { requests.set(requestId, { resolve, reject }); ws.send(JSON.stringify({ type: 'action', requestId, action })); });
    },
    // Answer every question from now on; `think` may keep one unanswered.
    play(think = () => true) { auto = think; consider(); return player; },
    until(test, ms = 30_000) {
      if (view && test(view)) return Promise.resolve(view);
      return new Promise((resolve, reject) => {
        const watcher = { test, resolve: value => { clearTimeout(timer); watchers.delete(watcher); resolve(value); }, reject: error => { clearTimeout(timer); watchers.delete(watcher); reject(error); } };
        const timer = setTimeout(() => watcher.reject(new Error(`Waited ${ms} ms at ${view?.phase}, turn ${view?.table?.turn}, question ${view?.pendingDecision?.type}; ${errors.at(-1) || 'no error'}`)), ms);
        watchers.add(watcher);
      });
    },
    close() { ws.close(); return new Promise(resolve => ws.once('close', resolve)); },
  };
  function consider() {
    const decision = view?.pendingDecision;
    if (!auto || !decision || answered === decision.id || !auto(decision)) return;
    answered = decision.id;
    player.questions.push(decision);
    player.act({ type: 'decisionResponse', decisionId: decision.id, response: plainAnswer(decision), manaMode: 'auto' }).catch(error => errors.push(error.message));
  }
  ws.on('message', data => {
    const message = JSON.parse(String(data));
    if (message.type === 'state') {
      view = message.view;
      for (const watcher of [...watchers]) if (watcher.test(view)) watcher.resolve(view);
      consider();
    } else if (message.type === 'actionAck') { requests.get(message.requestId)?.resolve(); requests.delete(message.requestId); }
    else if (message.type === 'error') {
      if (requests.has(message.requestId)) { requests.get(message.requestId).reject(new Error(message.error)); requests.delete(message.requestId); }
      else { errors.push(message.error); for (const watcher of [...watchers]) watcher.reject(new Error(message.error)); }
    }
  });
  ws.on('error', () => {});
  return player;
}
