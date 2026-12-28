import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV96Damage(M, entry, op, role, h) {
  if (op.kind !== 'paper-permanent-v96') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case "Al-abara's Carpet": {
        const { g, a, b, perm, activate, own } = start();

        const s = perm(name),
          c = perm(positive ? 'Craw Wurm' : 'Serra Angel', b);
        c.attacking = a;
        await activate(s);
        await g.damageBatch([{ src: c, target: a, n: 4 }], { combat: true });
        assert.equal(a.life, own - 4 * !positive);
        break;
      }
      case 'Celestial Sword': {
        const { g, perm, play, zone, targets, fire, activate } = start();

        const s = perm(name),
          c = perm();
        targets(c);
        await activate(s);
        assert.equal(c.power, 5);
        assert.equal(c.toughness, 5);
        if (!positive) {
          await g.move(c, 'hand');
          await play(c);
        }
        await fire('endStep');
        zone(c, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Cyclone': {
        const { a, b, perm, zone, fire, yes, life, own, creature, counter } = start();

        const s = perm(name),
          c = creature();
        yes(positive);
        await fire('upkeep');
        assert.equal(a.life, own - positive);
        assert.equal(b.life, life - positive);
        assert.equal(c.damage, +positive);
        zone(s, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.equal(counter(s, 'wind'), 1);
        break;
      }
      case 'Death Pits of Rath': {
        const { g, b, perm, zone, settle, kill } = start();

        const s = perm(name),
          one = perm('Serra Angel'),
          two = perm('Craw Wurm', b);
        one.regenShield = 1;
        if (!positive) await kill(s);
        await g.damageBatch([
          { src: one, target: two, n: 1 },
          { src: two, target: one, n: 1 },
        ]);
        await settle();
        for (const c of [one, two]) zone(c, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Energy Storm': {
        const { g, b, perm, put, play, targets, kill, life } = start();

        const s = perm(name);
        if (!positive) await kill(s);
        targets(b);
        await play(put('Lightning Bolt'));
        assert.equal(b.life, life - 3 * !positive);
        await g.damageBatch([{ src: perm(), target: b, n: 2 }]);
        assert.equal(b.life, life - 3 * !positive - 2);
        break;
      }
      case 'Forcefield': {
        const { g, a, perm, activate, own, creature, pick } = start();

        const s = perm(name),
          c = creature();
        c.attacking = a;
        pick(c);
        await activate(s);
        await g.damageBatch([{ src: c, target: a, n: 4 }], { combat: positive });
        assert.equal(a.life, own - (positive ? 1 : 4));
        await g.damageBatch([{ src: c, target: a, n: 4 }], { combat: true });
        assert.equal(a.life, own - 5);
        break;
      }
      case 'Jade Monolith':
      case 'Nova Pentacle': {
        const { g, a, b, perm, drive, force, activate, own, creature } = start();

        const s = perm(name),
          c = perm('Craw Wurm'),
          foe = creature(),
          second = creature(),
          nova = name === 'Nova Pentacle';
        const choose = q =>
          q.type === 'chooseTargets'
            ? force(q, c)
            : q.type === 'chooseOption' && q.options.some(o => o.card === foe)
              ? force(q, q.options.find(o => o.card === foe).key)
              : q;
        drive(choose);
        drive(choose, b);
        await activate(s);
        await g.damageBatch([{ src: positive ? foe : second, target: nova ? a : c, n: 2 }]);
        assert.equal(c.damage, nova === positive ? 2 : 0);
        assert.equal(a.life, own - (nova === positive ? 0 : 2));
        break;
      }
      case 'Pandemonium': {
        const { b, perm, put, play, choices, life } = start();

        perm(name, b);
        choices({ aim: [b], may: positive });
        await play(put('Grizzly Bears'));
        assert.equal(b.life, life - 2 * positive);
        break;
      }
      case 'Sarcomancy': {
        const { a, play, zone, fire, kill, own, tokens } = start();

        const s = await play(),
          zombie = tokens('Zombie')[0];
        assert.ok(zombie);
        if (positive) await kill(zombie);
        await fire('upkeep');
        assert.equal(a.life, own - positive);
        zone(s, 'battlefield');
        break;
      }
      case 'Serpent Generator': {
        const { g, b, perm, settle, activate, creature, tokens } = start();

        const s = perm(name);
        await activate(s);
        const snake = tokens('Snake')[0];
        assert.ok(snake.is('Artifact'));
        await g.damageBatch([{ src: snake, target: positive ? b : creature(), n: 1 }]);
        await settle();
        assert.equal(b.poison, +positive);
        break;
      }
      case 'Sword of the Ages': {
        const { g, b, perm, play, zone, choices, activate, life } = start();

        const s = await play(),
          c = perm(),
          d = perm('Serra Angel');
        g.untap(s);
        choices({ aim: [b], x: positive ? 2 : 1, cards: [positive ? [c, d] : [c]] });
        await activate(s);
        zone(s, 'exile');
        zone(c, 'exile');
        zone(d, positive ? 'exile' : 'battlefield');
        assert.equal(b.life, life - (positive ? 6 : 2));
        break;
      }
      case 'Voodoo Doll': {
        const { a, b, perm, zone, targets, fire, activate, life, own, counter } = start();

        const s = perm(name);
        await fire('upkeep');
        assert.equal(counter(s, 'pin'), 1);
        if (positive) {
          const before = total(a);
          targets(b);
          await activate(s);
          assert.equal(before - total(a), 2);
        }
        await fire('endStep');
        zone(s, positive ? 'battlefield' : 'graveyard');
        assert.equal(b.life, life - positive);
        assert.equal(a.life, own - !positive);
        break;
      }
      case 'Withering Wisps': {
        const { a, b, perm, activate, life, own, creature, available } = start();

        const s = perm(name),
          c = creature();
        perm(positive ? 'Snow-Covered Swamp' : 'Swamp');
        assert.equal(available(s), positive);
        if (positive) await activate(s);
        assert.equal(c.damage, +positive);
        assert.equal(a.life, own - positive);
        assert.equal(b.life, life - positive);
        assert.ok(!available(s));
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
