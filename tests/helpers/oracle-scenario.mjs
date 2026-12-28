// Helpers for printed cards with imperative effects. All announcements,
// payments, zones, triggers and continuous effects use the normal engine.
// A fixture can constrain a decision to a legal branch of the actual prompt.
// Both the human adapter and the local bot still answer the question.
import assert from 'node:assert/strict';
import { castThroughSuspend } from './oracle-suspend-cast-proof.mjs';

export const total = p => Object.values(p.pool).reduce((n, x) => n + x, 0);

export function scenario(M, entry, role, h) {
  const name = entry.raw.name;
  const context = h.gameFor(M, undefined, { ai: role === 'ai' });
  const { game: g, a, b } = context;
  h.assertControllerRole(M, context, name + '/' + role);
  const decisions = [];
  const controls = new Map();
  for (const player of g.players) {
    h.fund(player, 80);
    h.fillLibrary(M, player, 20);
    const decide = player.controller.decide.bind(player.controller);
    player.controller.decide = async (game, q) => {
      const branch = controls.get(player)?.(q, player) ?? q;
      const result = await decide(game, branch);
      decisions.push({ player, q, result });
      return result;
    };
  }
  const drive = (fn, player = a) => controls.set(player, fn);
  const force = (q, ...items) => {
    if (q.type === 'chooseX') {
      const [n] = items;
      assert.ok(Number.isInteger(n) && q.min <= n && n <= q.max, name + ' X within the real range');
      return { ...q, min: n, max: n };
    }
    if (q.type === 'chooseOption' || q.type === 'chooseMulti') {
      const options = q.options.filter(o => items.includes(o.key));
      assert.equal(options.length, items.length, name + ' choice offered: ' + items);
      if (q.type === 'chooseOption') {
        assert.equal(items.length, 1);
        return { ...q, options };
      }
      assert.ok(items.length >= (q.min ?? 0) && items.length <= (q.max ?? q.options.length));
      return { ...q, options, min: items.length, max: items.length };
    }
    const key = q.type === 'chooseCards' ? 'from' : q.type === 'chooseTargets' ? 'candidates' : null;
    assert.ok(key, name + ' cannot constrain ' + q.type);
    assert.ok(
      items.every(c => q[key].includes(c)),
      name + ' ' + q.type + ' candidates offered: ' + items.map(c => c?.name)
    );
    assert.equal(new Set(items).size, items.length);
    assert.ok(
      items.length >= (q.min ?? 0) && items.length <= (q.max ?? q[key].length),
      name + ' legal count for ' + q.type
    );
    return { ...q, [key]: items, min: items.length, max: items.length };
  };
  // A target or card slot accepts one object or an array, including an
  // explicit empty choice. Unspecified decisions go to the normal controller.
  const choices = ({ aim = [], cards = [], options = [], mode, may, x } = {}, player = a) => {
    const queue = aim.slice(),
      picks = cards.slice(),
      keys = options.slice();
    drive(q => {
      if (q.type === 'chooseTargets' && queue.length) return force(q, ...[queue.shift()].flat());
      if (q.type === 'chooseCards' && picks.length) return force(q, ...[picks.shift()].flat());
      if (q.type === 'chooseX' && x !== undefined) return force(q, x);
      if (q.type === 'chooseOption') {
        if (keys.length && q.options.some(o => o.key === keys[0])) return force(q, keys.shift());
        if (mode !== undefined && q.aiHint?.kind === 'mode') return force(q, String(mode));
        if (may !== undefined && q.options.some(o => o.key === 'yes')) return force(q, may ? 'yes' : 'no');
      }
      return q;
    }, player);
  };
  const targets = (...ordered) => {
    const queue = ordered.slice();
    drive(q => (q.type === 'chooseTargets' && queue.length ? force(q, ...[queue.shift()].flat()) : q));
  };
  const put = (card, zone = 'hand', p = a) => h.zoneCard(M, p, card, zone);
  const perm = (card = 'Grizzly Bears', p = a) => h.permanent(M, g, p, card);
  const dummy = (label, types = ['Creature'], extras = {}) =>
    h.fixtureDefinition(label, types, {
      ...(types.includes('Creature') ? { power: '2', toughness: '3' } : {}),
      ...extras,
    });
  const settle = () => h.resolveAll(g);
  const announce = async (card, opts = {}, p = a) => {
    const before = total(p);
    if (!card.def.cost && card.def.suspend && !opts.free) return castThroughSuspend(M, g, p, card);
    assert.equal(await g.castSpell(p, card, { from: card.zone, ...opts }), true, name + ' paid cast of ' + card.name);
    const object = g.stack.find(s => s.kind === 'spell' && s.card === card);
    assert.ok(object, name + ' real spell on stack');
    assert.equal(card.zone, 'stack');
    if (!opts.free && !opts.alt && !opts.altCostStr && !card.def.altCosts?.length && M.mv(card.def.cost || '{0}') > 0)
      assert.ok(total(p) < before, name + ' mana spent');
    return object;
  };
  const play = async (card = put(name), opts = {}, p = a) => {
    if (card.is('Land') && !opts.oracleFace && !opts.alt) {
      assert.equal(await g.playLand(p, card), true, name + ' land play');
    } else await announce(card, opts, p);
    await settle();
    return card;
  };
  const action = (source, filter = row => !row.manaAbility, p = a) => {
    const row = g.activatableList(p).find(row => row.card === source && filter(row));
    assert.ok(row, name + ' ability offered on ' + source.name);
    return row;
  };
  const activate = async (source, filter, p = a) => {
    const row = action(source, filter, p);
    assert.equal(await g.activateAbility(p, row), true, name + ' legal activation of ' + source.name);
    await settle();
    return row;
  };
  const fire = async (event, data = { player: a }) => {
    await g.emit(event, data);
    await settle();
  };
  const kill = async c => {
    await g.destroyMany([c]);
    await settle();
  };
  const hit = async (card, n = 2, player = b) => {
    await g.damageBatch([{ src: card, target: player, n }], { combat: true });
    await fire('combatDamageToPlayer', { card, player, n });
  };
  const attack = async (card, defender = b) => {
    card.attacking = defender;
    await fire('attacks', { player: card.ctrl, card, defender });
  };
  const offer = (card, p = a, filter = () => true) => g.castableList(p).find(r => r.card === card && filter(r));
  const allowed = async (card, p = a, filter) => {
    const row = offer(card, p, filter);
    assert.ok(row, name + ' cast permission for ' + card.name + ' in ' + card.zone);
    return play(card, { from: row.from, alt: row.alt }, p);
  };
  const yes = (pick = true, p = a) =>
    drive(
      q => (q.type === 'chooseOption' && q.options.some(o => o.key === 'yes') ? force(q, pick ? 'yes' : 'no') : q),
      p
    );
  const top = (n, p = a) => put(n, 'library', p);
  const zone = (c, to) => assert.equal(c.zone, to, name + ' expected ' + c.name + ' in ' + to);
  const outside = (...outsideGame) => {
    g.initializeAuxiliaryV87(a, { outsideGame });
    return a.outsideGameV87.slice();
  };
  const count = (k, p = a) => g.bf().filter(x => x.ctrl === p && x.isToken && x.hasSub(k)).length;
  const life = b.life,
    own = a.life;
  const creature = (p = b) => perm('Grizzly Bears', p);
  const tokens = (type, p = a) => g.creatures(p).filter(c => c.isToken && c.hasSub(type));
  const pick = (...cards) => drive(q => (q.type === 'chooseCards' ? force(q, ...cards) : q));
  const available = (source, p = a) => g.activatableList(p).some(r => r.card === source);
  const counter = (c, k = '+1/+1') => c.counters[k] || 0;
  const loyalty = (src, n) => activate(src, r => r.ability?.loyalty === n);
  return {
    outside,
    count,
    life,
    own,
    creature,
    tokens,
    pick,
    available,
    counter,
    loyalty,
    M,
    entry,
    name,
    role,
    h,
    context,
    g,
    a,
    b,
    decisions,
    drive,
    force,
    choices,
    targets,
    put,
    perm,
    dummy,
    settle,
    announce,
    play,
    action,
    activate,
    fire,
    kill,
    zone,
    hit,
    attack,
    offer,
    allowed,
    yes,
    top,
  };
}

// Pick a normal ten-sheet game whose available set contains this fixture’s sheet.
export function stickerSetup(M, g, a, attractions = []) {
  const stickers = Array.from(M.OracleV87.sheets.keys()).slice(0, 10);
  for (let i = 0; i < 32; i++) {
    g.initializeAuxiliaryV87(a, { stickers, attractions });
    if (a.availableStickerSheetsV87.includes(stickers[0])) break;
  }
  const rows = g.stickersV87(a);
  return text => {
    const row = rows.find(r => r.text === text || (text === 'art' && r.kind === 'art'));
    assert.ok(row, 'offered sticker ' + text);
    return row.sheet + ':' + row.index;
  };
}
