import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV96Library(M, entry, op, role, h) {
  if (op.kind !== 'paper-permanent-v96') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case "Ashnod's Cylix": {
        const { a, perm, zone, choices, top, activate } = start();

        const s = perm(name),
          one = top('Forest'),
          two = top('Island'),
          three = top('Plains');
        choices({ aim: [a], cards: [positive ? one : three] });
        await activate(s);
        zone(two, 'exile');
        zone(positive ? three : one, 'exile');
        assert.ok(a.library.at(-1) === (positive ? one : three));
        break;
      }
      case 'Browse': {
        const { a, perm, zone, activate, pick } = start();

        const s = perm(name),
          cards = a.library.slice(-5),
          chosen = cards[positive ? 0 : 4];
        pick(chosen);
        await activate(s);
        for (const c of cards) zone(c, c === chosen ? 'hand' : 'exile');
        break;
      }
      case 'Cursed Rack': {
        const { g, a, b, play, kill } = start();

        const s = await play();
        assert.equal(g.maximumHandSize(b), 4);
        assert.equal(g.maximumHandSize(a), 7);
        if (!positive) {
          await kill(s);
          assert.equal(g.maximumHandSize(b), 7);
        }
        break;
      }
      case 'Elkin Bottle': {
        const { a, b, perm, zone, fire, offer, allowed, top, activate } = start();

        const s = perm(name),
          c = top('Grizzly Bears');
        await activate(s);
        zone(c, 'exile');
        assert.ok(offer(c));
        await fire('upkeep', { player: positive ? b : a });
        assert.equal(!!offer(c), positive);
        if (positive) {
          await allowed(c);
          zone(c, 'battlefield');
        }
        break;
      }
      case 'Grindstone': {
        const { b, perm, zone, targets, top, activate } = start();

        const s = perm(name);
        top('Plains', b);
        const next = top('Island', b);
        top('Grizzly Bears', b);
        top(positive ? 'Giant Growth' : 'Lightning Bolt', b);
        targets(b);
        await activate(s);
        assert.equal(b.graveyard.length, positive ? 4 : 2);
        zone(next, positive ? 'graveyard' : 'library');
        break;
      }
      case "Gustha's Scepter": {
        const { g, b, perm, put, zone, settle, activate, pick } = start();

        const s = perm(name),
          c = put('Island');
        pick(c);
        await activate(s, row => row.idx === 0);
        zone(c, 'exile');
        if (positive) {
          g.untap(s);
          await activate(s, row => row.idx === 1);
        } else {
          M.OracleV8Control.gain(g, s, b);
          g.recalc();
          await settle();
        }
        zone(c, positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Helm of Obedience': {
        const { a, b, perm, zone, choices, top, activate } = start();

        const s = perm(name),
          c = top('Grizzly Bears', b),
          first = top('Forest', b);
        choices({ aim: [b], x: positive ? 3 : 1 });
        await activate(s);
        zone(first, 'graveyard');
        zone(c, positive ? 'battlefield' : 'library');
        zone(s, positive ? 'graveyard' : 'battlefield');
        if (positive) assert.ok(c.ctrl === a && c.owner === b);
        break;
      }
      case 'Ice Cauldron': {
        const { g, a, perm, put, zone, choices, offer, allowed, activate, counter } = start();

        const s = perm(name),
          c = put('Sol Ring'),
          other = put('Darksteel Ingot');
        choices({ x: 2, cards: [positive ? c : []] });
        await activate(s);
        assert.equal(counter(s, 'charge'), 1);
        zone(c, positive ? 'exile' : 'hand');
        g.untap(s);
        for (const color of 'WUBRGC') a.pool[color] = 0;
        assert.ok(!offer(other));
        assert.equal(!!offer(c), positive);
        if (positive) {
          await allowed(c);
          zone(c, 'battlefield');
          assert.equal(counter(s, 'charge'), 0);
          assert.ok(!offer(other));
        }
        break;
      }
      case 'In the Eye of Chaos': {
        const { a, b, perm, put, play, zone, choices, life } = start();

        perm(name, b);
        const spell = put('Lightning Bolt'),
          before = total(a);
        choices({ may: positive, aim: [b] });
        await play(spell);
        zone(spell, 'graveyard');
        assert.equal(b.life, life - 3 * positive);
        assert.equal(before - total(a), 1 + positive);
        break;
      }
      case "Jester's Mask": {
        const { g, b, put, play, zone, choices, top, activate } = start();

        const s = await play(),
          old = put('Forest', 'hand', b),
          next = top('Plains', b);
        g.untap(s);
        choices({ aim: [b], cards: [positive ? next : old] });
        await activate(s);
        zone(s, 'graveyard');
        zone(old, positive ? 'library' : 'hand');
        zone(next, positive ? 'hand' : 'library');
        assert.equal(b.hand.length, 1);
        break;
      }
      case 'Lodestone Bauble': {
        const { g, a, b, perm, put, zone, choices, fire, activate } = start();

        const s = perm(name),
          c = put('Forest', 'graveyard'),
          old = a.library.at(-1);
        choices({ aim: [positive ? c : []], options: [String(a.idx)] });
        await activate(s);
        zone(s, 'graveyard');
        zone(c, positive ? 'library' : 'graveyard');
        assert.ok(a.library.at(-1) === (positive ? c : old));
        g.turnNo++;
        await fire('upkeep', { player: b });
        zone(positive ? c : old, 'hand');
        break;
      }
      case 'Mana Vortex': {
        const { b, perm, play, zone, choices, fire } = start();

        const land = perm('Forest'),
          other = perm('Island', b);
        choices({ cards: [positive ? land : []] });
        const s = await play();
        zone(land, positive ? 'graveyard' : 'battlefield');
        zone(s, positive ? 'battlefield' : 'graveyard');
        await fire('upkeep', { player: b });
        zone(other, positive ? 'graveyard' : 'battlefield');
        zone(s, 'graveyard');
        break;
      }
      case 'Manabond': {
        const { perm, put, zone, fire, yes } = start();

        perm(name);
        const lands = [put('Forest'), put('Island')],
          c = put('Grizzly Bears');
        yes(positive);
        await fire('endStep');
        for (const land of lands) zone(land, positive ? 'battlefield' : 'hand');
        zone(c, positive ? 'graveyard' : 'hand');
        break;
      }
      case 'Phyrexian Portal': {
        const { a, b, perm, zone, choices, activate } = start();

        const s = perm(name),
          pile = a.library.slice(-3),
          other = a.library.at(-7),
          chosen = positive ? other : pile[1];
        choices({ cards: [pile] }, b);
        choices({ aim: [b], options: [positive ? 'first' : 'second'], cards: [chosen] });
        await activate(s);
        zone(chosen, 'hand');
        assert.equal(a.exile.length, positive ? 3 : 7);
        zone(positive ? pile[0] : other, 'exile');
        break;
      }
      case "Ring of Ma'rûf": {
        const { g, a, b, perm, zone, top, activate, outside, pick } = start();

        const [card] = outside('Grizzly Bears'),
          s = perm(name),
          draw = top('Forest');
        pick(card);
        await activate(s);
        zone(s, 'exile');
        if (!positive) await g.draw(b, 1, s);
        await g.draw(a, 1, s);
        zone(card, 'hand');
        zone(draw, 'library');
        await g.draw(a, 1, s);
        zone(draw, 'hand');
        break;
      }
      case 'Soldevi Digger': {
        const { a, perm, put, zone, activate } = start();

        const s = perm(name),
          first = put('Island', 'graveyard'),
          last = put('Forest', 'graveyard');
        await activate(s);
        assert.ok(a.library[0] === last);
        zone(first, 'graveyard');
        if (positive) {
          await activate(s);
          assert.ok(a.library[0] === first && a.library[1] === last);
        }
        break;
      }
      case 'Thought Lash': {
        const { a, perm, zone, fire, yes } = start();

        const s = perm(name),
          n = a.library.length;
        yes(positive);
        await fire('upkeep');
        assert.equal(a.exile.length, positive ? 1 : n);
        assert.equal(a.library.length, positive ? n - 1 : 0);
        zone(s, positive ? 'battlefield' : 'graveyard');
        break;
      }
      case "Urza's Bauble": {
        const { g, b, perm, put, zone, targets, fire, top, activate } = start();

        const s = perm(name),
          draw = top('Island');
        if (positive) put('Plains', 'hand', b);
        targets(b);
        await activate(s);
        zone(s, 'graveyard');
        await fire('upkeep');
        zone(draw, 'library');
        g.turnNo++;
        await fire('upkeep', { player: b });
        zone(draw, 'hand');
        break;
      }
      case "Urza's Miter": {
        const { g, a, perm, zone, settle, top, kill, yes } = start();

        perm(name);
        const rock = perm('Sol Ring'),
          draw = top('Forest');
        yes();
        if (positive) await kill(rock);
        else await g.sacrifice(a, rock);
        await settle();
        zone(rock, 'graveyard');
        zone(draw, positive ? 'hand' : 'library');
        break;
      }
      case 'Whirling Catapult': {
        const { a, b, perm, zone, activate, life, own } = start();

        const s = perm(name),
          creature = perm(positive ? 'Serra Angel' : 'Craw Wurm', b),
          cards = a.library.slice(-2);
        await activate(s);
        for (const c of cards) zone(c, 'exile');
        assert.equal(creature.damage, +positive);
        assert.equal(a.life, own - 1);
        assert.equal(b.life, life - 1);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
