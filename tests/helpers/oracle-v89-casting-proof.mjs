import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV89Casting(M, entry, op, role, h) {
  if (op.kind !== 'creature-rule-v89') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Adarkar Unicorn': {
        const { g, a, perm, zone, fire, yes, counter } = start();

        const s = perm(name),
          reserves = perm('Volunteer Reserves');
        for (const k of Object.keys(a.pool)) a.pool[k] = 0;
        assert.ok(!g.canPayMana(a, M.parseCost('{1}'), null));
        yes(positive);
        if (positive) g.addCounters(reserves, 'age', 1, false, a);
        await fire('upkeep');
        zone(reserves, positive ? 'battlefield' : 'graveyard');
        assert.equal(s.tapped, positive);
        if (positive) assert.equal(counter(reserves, 'age'), 2);
        break;
      }
      case "Biomancer's Familiar": {
        const { a, perm, targets, activate, counter } = start();

        const s = perm(name),
          c = perm('Aeromunculus'),
          pool = total(a);
        await activate(c);
        assert.equal(total(a), pool - 2);
        assert.equal(counter(c), 1);
        if (positive) {
          targets(c);
          await activate(s);
        }
        await activate(c);
        assert.equal(counter(c), 1 + positive);
        await activate(c);
        assert.equal(counter(c), 1 + positive);
        break;
      }
      case 'Cemetery Illuminator': {
        const { put, play, zone, offer, allowed, top, pick } = start();

        const evidence = put(positive ? 'Serra Angel' : 'Island', 'graveyard'),
          next = top('Grizzly Bears'),
          card = top('Grizzly Bears');
        pick(evidence);
        await play();
        zone(evidence, 'exile');
        assert.equal(!!offer(card), positive);
        if (positive) {
          await allowed(card);
          zone(card, 'battlefield');
          assert.ok(!offer(next));
        }
        break;
      }
      case 'Conspiracy Unraveler': {
        const { a, put, play, zone, offer, allowed, pick } = start();

        await play();
        const card = put('Grizzly Bears');
        const evidence = put(positive ? 'Spawnsire of Ulamog' : 'Serra Angel', 'graveyard');
        const alt = r => r.alt?.starterPermission === 'evidence-v89';
        assert.equal(!!offer(card, a, alt), positive);
        const pool = total(a);
        if (positive) {
          pick(evidence);
          await allowed(card, a, alt);
        } else await play(card);
        zone(evidence, positive ? 'exile' : 'graveyard');
        assert.equal(total(a), pool - 2 * !positive);
        zone(card, 'battlefield');
        break;
      }
      case 'Crabomination': {
        const { a, b, perm, put, play, zone, choices, allowed, top } = start();

        const s = put(name),
          rock = perm('Sol Ring'),
          hand = put('Forest', 'hand', b),
          grave = put('Island', 'graveyard', b),
          card = top('Grizzly Bears', b);
        choices({ cards: positive ? [rock, card] : [[]], aim: [b] });
        if (positive) await allowed(s, a, r => r.alt?.oracleEmergeCost);
        else await play(s);
        zone(rock, positive ? 'graveyard' : 'battlefield');
        zone(hand, 'exile');
        zone(grave, 'exile');
        zone(card, positive ? 'battlefield' : 'exile');
        if (positive) assert.ok(card.ctrl === a);
        break;
      }
      case 'Dawnhand Dissident': {
        const { g, a, perm, put, zone, choices, offer, allowed, activate, counter } = start();

        const s = perm(name),
          host = perm('Serra Angel'),
          c = put('Grizzly Bears', 'graveyard');
        g.addCounters(host, '+1/+1', positive ? 5 : 4, false, a);
        choices({ aim: [c], cards: [host] });
        await activate(s, r => r.idx === 1);
        zone(c, 'exile');
        assert.equal(counter(host), positive ? 3 : 2);
        assert.equal(!!offer(c), positive);
        if (positive) {
          await allowed(c);
          zone(c, 'battlefield');
          assert.equal(counter(host), 0);
        }
        break;
      }
      case 'Demilich': {
        const { a, put, play, zone, drive, force, allowed, attack, pick } = start();

        const spent = Array.from({ length: 4 }, () => put('Divination', 'graveyard'));
        const s = put(name, positive ? 'graveyard' : 'hand');
        pick(...spent);
        if (positive) {
          await allowed(s);
          assert.ok(spent.every(c => c.zone === 'exile'));
        } else {
          await play(put('Divination'));
          const pool = total(a);
          await play(s);
          assert.equal(total(a), pool - 3);
        }
        const card = put('Divination', 'graveyard'),
          n = a.library.length;
        drive(q =>
          q.type === 'chooseTargets'
            ? force(q, ...(positive ? [card] : []))
            : q.type === 'chooseCards'
              ? force(q, q.from[0])
              : q
        );
        await attack(s);
        zone(card, positive ? 'exile' : 'graveyard');
        assert.equal(a.library.length, n - 2 * positive);
        break;
      }
      case "Detective's Phoenix": {
        const { a, perm, put, play, zone, choices, allowed } = start();

        const host = perm(),
          c = put(name, positive ? 'graveyard' : 'hand'),
          evidence = put('Colossal Dreadmaw', 'graveyard');
        choices({ aim: [host], cards: [evidence] });
        if (positive) await allowed(c, a, r => r.alt?.bestow);
        else await play(c);
        zone(evidence, positive ? 'exile' : 'graveyard');
        assert.equal(host.power, positive ? 4 : 2);
        assert.equal(host.kw('flying') && host.kw('haste'), positive);
        assert.equal(c.is('Creature'), !positive);
        break;
      }
      case "Dralnu's Pet": {
        const { put, play, zone, choices, counter } = start();

        const discard = put('Serra Angel');
        choices({ may: positive, cards: [discard] });
        const s = await play();
        zone(discard, positive ? 'graveyard' : 'hand');
        assert.equal(s.kw('flying'), positive);
        assert.equal(counter(s), 5 * positive);
        break;
      }
      case 'Draugr Necromancer': {
        const { a, b, play, zone, allowed, kill, creature, counter } = start();

        await play();
        const card = creature(positive ? b : a);
        await kill(card);
        zone(card, positive ? 'exile' : 'graveyard');
        assert.equal(counter(card, 'ice'), +positive);
        if (positive) {
          await allowed(card);
          zone(card, 'battlefield');
          assert.ok(card.ctrl === a);
        }
        break;
      }
      case 'Emblazoned Golem': {
        const { a, play, choices, counter } = start();

        const pool = total(a);
        choices({ may: positive, x: 3 });
        const s = await play();
        assert.equal(counter(s), 3 * positive);
        assert.equal(total(a), pool - 2 - 3 * positive);
        break;
      }
      case "Frankenstein's Monster": {
        const { put, play, zone, choices, counter } = start();

        const first = put('Grizzly Bears', 'graveyard'),
          second = positive ? put('Grizzly Bears', 'graveyard') : null;
        choices({ x: 2, cards: [[first, second]], options: ['+1/+1', '+2/+0'] });
        const s = await play();
        zone(s, positive ? 'battlefield' : 'graveyard');
        zone(first, positive ? 'exile' : 'graveyard');
        if (positive) {
          zone(second, 'exile');
          assert.equal(counter(s), 1);
          assert.equal(counter(s, '+2/+0'), 1);
          assert.equal(s.power, 3);
        }
        break;
      }
      case 'Goliath Daydreamer': {
        const { a, put, play, zone, choices, attack, counter } = start();

        const s = await play(),
          card = await play(put('Divination'));
        zone(card, 'exile');
        assert.equal(counter(card, 'dream'), 1);
        const n = a.library.length;
        choices({ cards: [positive ? card : []] });
        await attack(s);
        zone(card, positive ? 'graveyard' : 'exile');
        assert.equal(a.library.length, n - 2 * positive);
        break;
      }
      case 'Nethergoyf': {
        const { put, play, allowed, pick } = start();

        const cards = ['Grizzly Bears', 'Island', 'Sol Ring', 'Divination'].map(n => put(n, 'graveyard')),
          s = put(name, positive ? 'graveyard' : 'hand');
        if (positive) {
          pick(...cards);
          await allowed(s);
          assert.ok(cards.every(c => c.zone === 'exile'));
        } else await play(s);
        assert.equal(s.power, positive ? 0 : 4);
        assert.equal(s.toughness, s.power + 1);
        break;
      }
      case 'Ogre Battlecaster': {
        const { a, put, play, zone, targets, attack } = start();

        const s = await play(),
          p = s.power,
          card = put(positive ? 'Divination' : 'Grizzly Bears', 'graveyard'),
          pool = total(a);
        targets(card);
        await attack(s);
        zone(card, positive ? 'exile' : 'graveyard');
        assert.equal(total(a), pool - 5 * positive);
        assert.equal(s.power, p + 3 * positive);
        break;
      }
      case 'Opposition Agent': {
        const { g, a, b, put, play, zone, choices, allowed, top, kill } = start();

        const s = await play(),
          card = top('Grizzly Bears', b),
          tutor = put('Demonic Tutor', 'hand', b),
          original = b.controller,
          decide = original.decide;
        if (!positive) await kill(s);
        g.turnPlayer = b;
        choices({ cards: [card] }, positive ? a : b);
        await play(tutor, {}, b);
        assert.ok(b.controller === original && b.controller.decide === decide);
        zone(card, positive ? 'exile' : 'hand');
        g.turnPlayer = a;
        if (positive) {
          await kill(s);
          await allowed(card);
          zone(card, 'battlefield');
          assert.ok(card.ctrl === a);
        }
        break;
      }
      case 'Osteomancer Adept': {
        const { perm, put, dummy, zone, choices, offer, allowed, activate, kill, counter } = start();

        const s = perm(name),
          card = put('Grizzly Bears', 'graveyard'),
          food = perm(dummy('Meal', ['Artifact'], { subtypes: ['Food'] }));
        const fuel = Array.from({ length: 3 }, () => put('Island', 'graveyard'));
        assert.ok(!offer(card));
        await activate(s);
        choices({ options: [positive ? 'food' : 'grave'], cards: [positive ? food : fuel] });
        await allowed(card);
        zone(food, positive ? 'graveyard' : 'battlefield');
        assert.ok(fuel.every(c => c.zone === (positive ? 'graveyard' : 'exile')));
        assert.equal(counter(card, 'finality'), 1);
        await kill(card);
        zone(card, 'exile');
        break;
      }
      case 'Quilled Greatwurm': {
        const { g, a, b, perm, put, play, allowed, hit, counter } = start();

        const host = perm(),
          s = put(name, positive ? 'graveyard' : 'hand');
        if (positive) {
          g.addCounters(host, '+1/+1', 6, false, a);
          await allowed(s);
          assert.equal(counter(host), 0);
        } else {
          await play(s);
          g.turnPlayer = b;
        }
        await hit(host);
        assert.equal(counter(host), 2 * positive);
        break;
      }
      case 'Retriever Phoenix': {
        const { put, play, zone, choices, outside } = start();

        const other = put(name, 'graveyard'),
          [lesson] = outside('Environmental Sciences');
        choices({ options: [positive ? String(other.iid) : 'lesson'], cards: [lesson] });
        await play();
        zone(other, positive ? 'battlefield' : 'graveyard');
        zone(lesson, positive ? 'outside-game' : 'hand');
        break;
      }
      case 'Songcrafter Mage': {
        const { g, a, put, play, zone, targets, offer, allowed } = start();

        const c = put('Divination', 'graveyard');
        targets(c);
        await play();
        const n = a.library.length;
        if (!positive) g.turnNo++;
        assert.equal(!!offer(c, a, r => r.alt?.harmonize), positive);
        if (positive) {
          await allowed(c, a, r => r.alt?.harmonize);
          zone(c, 'exile');
          assert.equal(a.library.length, n - 2);
        }
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
