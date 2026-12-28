import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV97Casting(M, entry, op, role, h) {
  if (op.kind !== 'paper-spell-v97') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Death Spark': {
        const { b, put, play, zone, targets, fire, yes, life } = start();

        targets(b);
        const s = await play();
        assert.equal(b.life, life - 1);
        zone(s, 'graveyard');
        put(positive ? 'Grizzly Bears' : 'Island', 'graveyard');
        yes();
        await fire('upkeep');
        zone(s, positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Drain Power': {
        const { g, a, b, perm, play, targets } = start();

        const land = perm('Forest', b);
        if (!positive) g.tap(land);
        for (const k of 'WUBRGC') b.pool[k] = 0;
        b.pool.R = 2;
        const before = total(a);
        targets(b);
        await play();
        assert.ok(land.tapped);
        assert.equal(total(b), 0);
        assert.equal(total(a), before + positive);
        break;
      }
      case 'Eureka': {
        const { b, put, play, zone, choices } = start();

        const first = put('Forest'),
          last = put('Grizzly Bears'),
          other = put('Sol Ring', 'hand', b);
        choices({ cards: [first, positive ? last : []] });
        choices({ cards: [other] }, b);
        await play();
        zone(first, 'battlefield');
        zone(other, 'battlefield');
        zone(last, positive ? 'battlefield' : 'hand');
        break;
      }
      case 'Forgotten Lore': {
        const { a, b, put, play, zone, choices } = start();

        const one = put('Island', 'graveyard'),
          two = put('Forest', 'graveyard');
        choices({ aim: [b], options: positive ? ['yes', 'no'] : ['no'] });
        choices({ cards: [one, two] }, b);
        const before = total(a);
        await play();
        zone(positive ? two : one, 'hand');
        zone(positive ? one : two, 'graveyard');
        assert.equal(before - total(a), 1 + positive);
        break;
      }
      case 'Fork': {
        const { a, perm, put, announce, play, targets, choices } = start();

        const c = perm();
        targets(c);
        const so = await announce(put('Giant Growth'));
        choices({ aim: positive ? [so, c] : [so], may: positive });
        await play();
        assert.equal(c.power, 8);
        assert.equal(c.toughness, 8);
        assert.equal(a.graveyard.length, 2);
        break;
      }
      case 'Intuition': {
        const { b, play, zone, choices, top } = start();

        const cards = [top('Forest'), top('Island'), top('Grizzly Bears')],
          keep = cards[positive ? 0 : 2];
        choices({ aim: [b], cards: [cards] });
        choices({ cards: [keep] }, b);
        await play();
        for (const c of cards) zone(c, c === keep ? 'hand' : 'graveyard');
        break;
      }
      case "Kaervek's Torch": {
        const { b, put, announce, play, targets, choices, settle, life } = start();

        targets(b);
        const so = await announce(put(name), { xVal: 3 });
        if (!positive) {
          const before = total(b);
          choices({ aim: [so] }, b);
          await play(put('Counterspell', 'hand', b), {}, b);
          assert.equal(before - total(b), 4);
        } else await settle();
        assert.equal(b.life, life - 3 * positive);
        break;
      }
      case "Lat-Nam's Legacy": {
        const { g, a, b, put, play, zone, fire, pick } = start();

        const c = positive ? put('Forest') : null;
        if (c) pick(c);
        await play();
        if (c) zone(c, 'library');
        assert.equal(a.hand.length, 0);
        g.turnNo++;
        await fire('upkeep', { player: b });
        assert.equal(a.hand.length, 2 * positive);
        break;
      }
      case 'Lava Burst': {
        const { b, perm, put, play, targets, life } = start();

        const c = perm('Serra Angel');
        targets(c);
        await play(put('Sacred Boon'));
        targets(positive ? c : b);
        await play(put(name), { xVal: 2 });
        assert.equal(c.damage, 2 * positive);
        assert.equal(b.life, life - 2 * !positive);
        break;
      }
      case 'Meteor Shower': {
        const { b, perm, put, play, targets, life } = start();

        const c = perm('Serra Angel', b);
        targets(positive ? [b, c] : [b]);
        await play(put(name), { xVal: 2 });
        assert.equal(life - b.life + c.damage, 3);
        assert.equal(c.damage > 0, positive);
        break;
      }
      case 'Misinformation':
      case 'Stunted Growth': {
        const { a, b, decisions, put, play, zone, targets, choices } = start();

        const mis = name === 'Misinformation',
          from = mis ? 'graveyard' : 'hand';
        const cards = ['Forest', 'Island', 'Plains'].map(n => put(n, from, b)),
          order = positive ? cards : cards.slice().reverse();
        if (mis) choices({ aim: [cards], cards: [order] });
        else {
          targets(b);
          choices({ cards: [cards, order] }, b);
        }
        await play();
        for (const c of cards) zone(c, 'library');
        const sorted = decisions.find(d => d.q.prompt?.startsWith('Order cards on top'));
        assert.ok(sorted?.player === (mis ? a : b));
        assert.equal(sorted.result.length, 3);
        for (const [i, c] of sorted.result.entries()) assert.ok(b.library.at(-1 - i) === c);
        break;
      }
      case 'Necrologia': {
        const { g, a, put, play, choices, offer, own } = start();

        const s = put(name),
          x = positive ? 3 : 1;
        assert.ok(!offer(s));
        g.phase = 'end';
        g.step = 'endStep';
        choices({ x });
        await play(s, { xVal: x });
        assert.equal(a.hand.length, x);
        assert.equal(a.life, own - x);
        break;
      }
      case 'Power Sink': {
        const { a, b, perm, put, announce, play, targets, choices, yes, own } = start();

        const land = perm('Island', b);
        choices({ aim: [a] }, b);
        const so = await announce(put('Lightning Bolt', 'hand', b), {}, b);
        const before = total(b);
        targets(so);
        yes(positive, b);
        await play(put(name), { xVal: 3 });
        assert.equal(a.life, own - 3 * positive);
        assert.equal(total(b), positive ? before - 3 : 0);
        assert.equal(land.tapped, !positive);
        break;
      }
      case 'Psychic Purge': {
        const { g, a, b, put, play, zone, targets, choices, life } = start();

        const s = put(name);
        if (positive) {
          g.turnPlayer = b;
          choices({ aim: [a] }, b);
          await play(put('Mind Rot', 'hand', b), {}, b);
        } else {
          targets(b);
          await play(s);
        }
        zone(s, 'graveyard');
        assert.equal(b.life, life - (positive ? 5 : 1));
        break;
      }
      case 'Recall': {
        const { put, play, zone, choices } = start();

        const held = put('Island'),
          c = put('Forest', 'graveyard');
        choices({ cards: [held, positive ? c : held] });
        const s = await play(put(name), { xVal: 1 });
        zone(s, 'exile');
        zone(c, positive ? 'hand' : 'graveyard');
        zone(held, positive ? 'graveyard' : 'hand');
        break;
      }
      case 'Reset': {
        const { g, b, perm, put, play, offer } = start();

        const s = put(name),
          lands = [perm('Mountain'), perm('Forest')],
          other = perm('Island', b);
        for (const c of [...lands, other]) g.tap(c);
        assert.ok(!offer(s));
        g.turnPlayer = b;
        g.phase = positive ? 'draw' : 'upkeep';
        assert.equal(!!offer(s), positive);
        if (positive) await play(s);
        assert.ok(other.tapped && lands.every(c => c.tapped !== positive));
        break;
      }
      case 'Transmute Artifact': {
        const { a, perm, play, zone, choices, top } = start();

        const s = perm('Sol Ring'),
          card = top('Arcane Signet'),
          before = total(a);
        choices({ cards: [s, card], options: ['yes', positive ? 'yes' : 'no'] });
        await play();
        zone(s, 'graveyard');
        zone(card, positive ? 'battlefield' : 'graveyard');
        assert.equal(before - total(a), 2 + positive);
        break;
      }
      case 'Word of Command': {
        const { g, b, put, play, zone, choices } = start();

        const card = put('Sol Ring', 'hand', b);
        if (!positive) for (const k of 'WUBRGC') b.pool[k] = 0;
        const before = total(b);
        choices({ aim: [b], cards: [card] });
        await play();
        zone(card, positive ? 'battlefield' : 'hand');
        assert.equal(before - total(b), +positive);
        assert.ok(!g.v97Command && !g.c1516ActiveControl);
        break;
      }
      case "Yawgmoth's Will": {
        const { g, b, put, play, zone, offer, allowed, kill } = start();

        const c = put('Grizzly Bears', 'graveyard'),
          land = put('Forest', 'graveyard'),
          theirs = put('Island', 'hand', b);
        const s = await play();
        zone(s, 'exile');
        assert.ok(offer(c));
        if (positive) {
          await allowed(c);
          zone(c, 'battlefield');
          await kill(c);
          zone(c, 'exile');
        } else {
          await play(land);
          zone(land, 'battlefield');
        }
        await g.discard(b, [theirs]);
        zone(theirs, 'graveyard');
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
