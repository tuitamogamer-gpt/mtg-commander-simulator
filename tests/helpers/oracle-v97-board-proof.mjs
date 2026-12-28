import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV97Board(M, entry, op, role, h) {
  if (op.kind !== 'paper-spell-v97') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Burning of Xinye': {
        const { g, a, b, perm, play, zone, targets, creature } = start();

        const n = positive ? 5 : 2;
        for (const p of [a, b]) for (let i = 0; i < n; i++) perm('Forest', p);
        const c = perm(),
          foe = creature();
        targets(b);
        await play();
        for (const p of [a, b]) assert.equal(g.lands(p).length, Math.max(0, n - 4));
        zone(c, 'graveyard');
        zone(foe, 'graveyard');
        break;
      }
      case 'Cannibalize':
      case 'Retribution': {
        const { b, play, zone, choices, creature, counter } = start();

        const one = creature(),
          two = creature(),
          chosen = positive ? one : two,
          other = positive ? two : one,
          exile = name === 'Cannibalize';
        choices({ aim: [one, two], cards: [chosen] });
        choices({ cards: [chosen] }, b);
        await play();
        zone(chosen, exile ? 'exile' : 'graveyard');
        assert.equal(counter(other, exile ? '+1/+1' : '-1/-1'), exile ? 2 : 1);
        break;
      }
      case 'Cataclysm': {
        const { perm, play, zone, choices, creature } = start();

        const one = perm(),
          two = perm(),
          artifact = perm('Sol Ring'),
          land = perm('Island'),
          their = creature();
        choices({ cards: [artifact, positive ? one : two, land] });
        await play();
        zone(positive ? two : one, 'graveyard');
        for (const c of [artifact, land, their, positive ? one : two]) zone(c, 'battlefield');
        break;
      }
      case 'Corpse Dance': {
        const { g, put, play, zone, fire } = start();

        const first = put('Grizzly Bears', 'graveyard'),
          last = put('Serra Angel', 'graveyard');
        put('Island', 'graveyard');
        await play();
        zone(last, 'battlefield');
        zone(first, 'graveyard');
        assert.ok(last.kw('haste'));
        if (!positive) {
          await g.move(last, 'hand');
          await play(last);
        }
        await fire('endStep');
        zone(last, positive ? 'exile' : 'battlefield');
        break;
      }
      case 'Crumble':
      case 'Detonate': {
        const { b, perm, put, play, zone, targets, life } = start();

        const c = perm(positive ? 'Sol Ring' : 'Arcane Signet', b),
          mv = c.mv;
        c.regenShield = 1;
        targets(c);
        await play(put(name), name === 'Crumble' ? {} : { xVal: mv });
        zone(c, 'graveyard');
        assert.equal(b.life, life + (name === 'Crumble' ? mv : -mv));
        break;
      }
      case 'Dwarven Catapult': {
        const { b, perm, put, play, targets } = start();

        const c = perm(),
          one = perm('Serra Angel', b),
          two = perm('Craw Wurm', b);
        targets(b);
        await play(put(name), { xVal: positive ? 5 : 1 });
        assert.equal(c.damage, 0);
        for (const foe of [one, two]) assert.equal(foe.damage, positive ? 2 : 0);
        break;
      }
      case 'Essence Filter': {
        const { b, perm, play, zone, choices } = start();

        const white = perm('Glorious Anthem', b),
          other = perm('Fervor');
        choices({ options: [positive ? 'all' : 'nonwhite'] });
        await play();
        zone(white, positive ? 'graveyard' : 'battlefield');
        zone(other, 'graveyard');
        break;
      }
      case 'Flame Wave': {
        const { a, b, perm, play, zone, targets, life, own, creature } = start();

        const c = creature(),
          other = perm();
        targets(positive ? b : a);
        await play();
        zone(c, positive ? 'graveyard' : 'battlefield');
        zone(other, positive ? 'battlefield' : 'graveyard');
        assert.equal(b.life, life - 4 * positive);
        assert.equal(a.life, own - 4 * !positive);
        break;
      }
      case 'Hellfire': {
        const { a, b, perm, play, zone, own, creature } = start();

        const c = perm(),
          foe = creature(),
          black = perm('Vampire Nighthawk', b);
        if (!positive) foe.regenShield = 1;
        await play();
        zone(c, 'graveyard');
        zone(foe, positive ? 'graveyard' : 'battlefield');
        zone(black, 'battlefield');
        assert.equal(a.life, own - 4 - positive);
        break;
      }
      case 'Juxtapose':
      case 'Legerdemain': {
        const { a, b, perm, play, targets } = start();

        const c = perm('Serra Angel'),
          foe = perm('Craw Wurm', b),
          d = perm(),
          rock = perm('Sol Ring'),
          other = perm('Arcane Signet', b);
        const both = name === 'Juxtapose';
        if (both) targets(positive ? b : a);
        else targets(...(positive ? [c, foe] : [rock, other]));
        await play();
        assert.ok(d.ctrl === a);
        assert.equal(c.ctrl === b, positive);
        assert.equal(foe.ctrl === a, positive);
        assert.equal(rock.ctrl === b, both ? positive : !positive);
        assert.equal(other.ctrl === a, both ? positive : !positive);
        break;
      }
      case 'Leeches': {
        const { b, play, targets, life } = start();

        b.poison = positive ? 4 : 0;
        targets(b);
        await play();
        assert.equal(b.poison, 0);
        assert.equal(b.life, life - 4 * positive);
        break;
      }
      case "Martyr's Cry": {
        const { a, b, perm, play, zone } = start();

        const one = perm('Serra Angel'),
          two = perm(positive ? 'Serra Angel' : 'Grizzly Bears', b);
        await play();
        zone(one, 'exile');
        zone(two, positive ? 'exile' : 'battlefield');
        assert.equal(a.hand.length, 1);
        assert.equal(b.hand.length, +positive);
        break;
      }
      case 'Mogg Infestation': {
        const { b, perm, play, zone, targets, count, creature } = start();

        const one = creature(),
          two = creature(),
          mine = perm();
        if (!positive) two.regenShield = 1;
        targets(b);
        await play();
        zone(mine, 'battlefield');
        zone(one, 'graveyard');
        zone(two, positive ? 'graveyard' : 'battlefield');
        assert.equal(count('Goblin', b), positive ? 4 : 2);
        break;
      }
      case 'Pox': {
        const { g, a, b, perm, put, play, life, own, creature } = start();

        const n = positive ? 4 : 3;
        for (const p of [a, b])
          for (let i = 0; i < n; i++) {
            perm('Plains', p);
            creature(p);
            put('Forest', 'hand', p);
          }
        await play();
        for (const p of [a, b]) {
          assert.equal(g.creatures(p).length, 2);
          assert.equal(g.lands(p).length, 2);
          assert.equal(p.hand.length, 2);
          const before = p === a ? own : life;
          assert.equal(p.life, before - Math.ceil(before / 3));
        }
        break;
      }
      case 'Primitive Justice': {
        const { a, b, perm, play, zone, choices, own } = start();

        const one = perm('Sol Ring', b),
          two = perm('Arcane Signet', b),
          three = perm('Sol Ring'),
          before = total(a);
        choices({ options: positive ? ['R', 'G', 'done'] : ['done'], aim: positive ? [one, [two], [three]] : [one] });
        await play();
        zone(one, 'graveyard');
        zone(two, positive ? 'graveyard' : 'battlefield');
        zone(three, positive ? 'graveyard' : 'battlefield');
        assert.equal(a.life, own + positive);
        assert.equal(before - total(a), 2 + 4 * positive);
        break;
      }
      case 'Rites of Initiation': {
        const { a, perm, put, play, choices, creature } = start();

        const c = perm(),
          foe = creature();
        put('Forest');
        put('Island');
        choices({ x: positive ? 2 : 0 });
        await play();
        assert.equal(a.hand.length, positive ? 0 : 2);
        assert.equal(c.power, positive ? 4 : 2);
        assert.equal(foe.power, 2);
        break;
      }
      case 'Soul Exchange': {
        const { perm, put, dummy, announce, zone, choices, settle, counter } = start();

        const c = put('Serra Angel', 'graveyard'),
          fee = perm(dummy('Offering', ['Creature'], { subtypes: [positive ? 'Thrull' : 'Elf'] }));
        choices({ aim: [c], cards: [fee] });
        await announce(put(name));
        zone(fee, 'exile');
        zone(c, 'graveyard');
        await settle();
        zone(c, 'battlefield');
        assert.equal(counter(c, '+2/+2'), +positive);
        break;
      }
      case "Tyrant's Choice": {
        const { a, b, play, zone, choices, life, own, creature } = start();

        const c = creature();
        choices({ options: ['death'] });
        choices({ options: [positive ? 'death' : 'torture'] }, b);
        await play();
        zone(c, positive ? 'graveyard' : 'battlefield');
        assert.equal(b.life, life - 4 * !positive);
        assert.equal(a.life, own);
        break;
      }
      case 'Winter Blast': {
        const { b, perm, put, play, targets } = start();

        const c = perm('Serra Angel', b),
          d = perm(),
          single = positive ? [c, d] : [d];
        targets(single);
        await play(put(name), { xVal: single.length });
        assert.equal(c.tapped, positive);
        assert.equal(c.damage, 2 * positive);
        assert.ok(d.tapped);
        assert.equal(d.damage, 0);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
