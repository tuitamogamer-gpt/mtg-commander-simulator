import assert from 'node:assert/strict';
import { scenario } from './oracle-scenario.mjs';

export async function operationProofV97Combat(M, entry, op, role, h) {
  if (op.kind !== 'paper-spell-v97') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Blaze of Glory':
      case 'Disharmony':
      case 'Harsh Justice':
      case 'Panic':
      case 'Gorilla War Cry': {
        const { g, a, b, perm, put, play, zone, targets, settle, fire, offer, top, life, own, creature } = start();

        const spell = put(name),
          c = perm(),
          foe = creature(),
          draw = top('Island');
        assert.ok(!offer(spell));
        g.turnPlayer = b;
        g.phase = 'combat';
        g.step = 'attackers';
        foe.attacking = a;
        foe.tapped = true;
        g.combat = { attackers: [foe], blockersDeclared: !positive };
        if (!positive && name === 'Harsh Justice') g.step = 'blockers';
        assert.equal(!!offer(spell), positive);
        if (!positive) break;
        targets(name === 'Disharmony' ? foe : c);
        await play(spell);
        if (name === 'Blaze of Glory') {
          assert.equal(g.blockerCapacity(c), Infinity);
          assert.ok(c.cur.mustBlock);
        } else if (name === 'Disharmony') assert.ok(!foe.attacking && !foe.tapped && foe.ctrl === a);
        else if (name === 'Harsh Justice') {
          await g.damageBatch([{ src: foe, target: a, n: 2 }], { combat: true });
          await settle();
          assert.equal(a.life, own - 2);
          assert.equal(b.life, life - 2);
        } else {
          if (name === 'Panic') assert.ok(!g.canBlock(c, foe));
          else assert.ok(foe.kw('menace') && c.kw('menace'));
          zone(draw, 'library');
          g.turnNo++;
          await fire('upkeep');
          zone(draw, 'hand');
        }
        break;
      }
      case 'Blood Lust': {
        const { g, perm, play, targets } = start();

        const c = perm(positive ? 'Grizzly Bears' : 'Serra Angel'),
          power = c.power;
        if (!positive) g.addCounters(c, '+1/+1', 2);
        targets(c);
        await play();
        assert.equal(c.power, power + 4 + 2 * !positive);
        assert.equal(c.toughness, positive ? 1 : 2);
        break;
      }
      case 'Bounty of the Hunt':
      case 'Contagion': {
        const { perm, play, targets, fire, counter } = start();

        const hunt = name === 'Bounty of the Hunt',
          first = perm('Serra Angel'),
          second = perm('Craw Wurm'),
          n = hunt ? 3 : 2;
        targets(positive ? [first, second] : [first]);
        await play();
        const kind = hunt ? '+1/+1' : '-2/-1';
        assert.equal(counter(first, kind) + counter(second, kind), n);
        assert.equal(counter(second, kind) > 0, positive);
        await fire('cleanupStep');
        assert.equal(counter(first, kind) + counter(second, kind), hunt ? 0 : 2);
        break;
      }
      case 'Broken Visage': {
        const { g, a, b, perm, play, zone, targets, fire, count, tokens } = start();

        const c = perm(positive ? 'Craw Wurm' : 'Grizzly Bears', b),
          p = c.power,
          t = c.toughness;
        c.attacking = a;
        c.regenShield = 1;
        g.turnPlayer = b;
        g.phase = 'combat';
        g.combat = { attackers: [c] };
        targets(c);
        await play();
        zone(c, 'graveyard');
        const spirit = tokens('Spirit')[0];
        assert.equal(spirit.power, p);
        assert.equal(spirit.toughness, t);
        await fire('endStep', { player: b });
        assert.equal(count('Spirit'), 0);
        break;
      }
      case 'Energy Arc': {
        const { g, a, b, perm, play, targets, life, own } = start();

        const one = perm('Serra Angel'),
          two = perm('Serra Angel', b);
        g.tap(one);
        g.tap(two);
        targets(positive ? [one, two] : [one]);
        await play();
        assert.ok(!one.tapped);
        assert.equal(two.tapped, !positive);
        await g.damageBatch(
          [
            { src: one, target: b, n: 1 },
            { src: two, target: a, n: 1 },
            { src: two, target: one, n: 1 },
          ],
          { combat: true }
        );
        assert.equal(b.life, life);
        assert.equal(a.life, own - !positive);
        assert.equal(one.damage, 0);
        break;
      }
      case 'Eye for an Eye': {
        const { g, a, b, perm, play, drive, force, life, own, creature } = start();

        const foe = creature(),
          other = perm('Serra Angel', b);
        drive(q => (q.type === 'chooseOption' ? force(q, q.options.find(o => o.label === foe.name).key) : q));
        await play();
        await g.damageBatch([{ src: positive ? foe : other, target: a, n: 3 }]);
        assert.equal(a.life, own - 3);
        assert.equal(b.life, life - 3 * positive);
        await g.damageBatch([{ src: foe, target: a, n: 3 }]);
        assert.equal(a.life, own - 6);
        assert.equal(b.life, life - 3);
        break;
      }
      case 'Errand of Duty': {
        const { g, play, settle, count, creature, tokens } = start();

        const foe = creature();
        await play();
        const knight = tokens('Knight')[0];
        assert.ok(knight.kw('banding') && knight.colors.includes('W'));
        if (!positive) {
          await g.damageBatch([{ src: foe, target: knight, n: 1 }]);
          await settle();
          assert.equal(count('Knight'), 0);
        }
        break;
      }
      case 'Kor Chant': {
        const { g, b, perm, play, choices } = start();

        const one = perm(),
          two = perm('Serra Angel', b),
          foe = perm('Craw Wurm', b);
        choices({ aim: [one, two], options: ['0'] });
        await play();
        await g.damageBatch([{ src: positive ? foe : two, target: one, n: 1 }]);
        assert.equal(one.damage, +!positive);
        assert.equal(two.damage, +positive);
        break;
      }
      case 'Riding the Dilu Horse': {
        const { g, perm, play, targets } = start();

        const c = perm();
        targets(c);
        await play();
        assert.equal(c.power, 4);
        assert.equal(c.toughness, 4);
        assert.ok(c.kw('horsemanship'));
        if (!positive) {
          await g.move(c, 'hand');
          await play(c);
          assert.equal(c.power, 2);
          assert.ok(!c.kw('horsemanship'));
        }
        break;
      }
      case 'Sacred Boon':
      case 'Scars of the Veteran': {
        const { g, perm, play, targets, fire, creature, counter } = start();

        const c = perm('Serra Angel'),
          foe = creature(),
          limit = name === 'Sacred Boon' ? 3 : 7;
        targets(c);
        await play();
        await g.damageBatch([{ src: foe, target: c, n: limit + 1 }]);
        assert.equal(c.damage, 1);
        if (!positive) {
          await g.move(c, 'hand');
          await play(c);
        }
        await fire('endStep');
        assert.equal(counter(c, '+0/+1'), limit * positive);
        break;
      }
      case 'Spore Cloud':
      case 'Tangle': {
        const { g, a, b, perm, play, creature } = start();

        const attacker = perm(),
          blocker = creature();
        attacker.attacking = b;
        attacker.tapped = true;
        blocker.blocking = attacker.iid;
        attacker.blockedBy = [blocker];
        g.phase = 'combat';
        g.combat = { attackers: [attacker] };
        await play();
        assert.equal(blocker.tapped, name === 'Spore Cloud');
        await g.damageBatch([{ src: attacker, target: blocker, n: 1 }], { combat: positive });
        assert.equal(blocker.damage, +!positive);
        g.combat = null;
        await g.runBeginningPhase(a);
        assert.ok(attacker.tapped);
        await g.runBeginningPhase(a);
        assert.ok(!attacker.tapped);
        break;
      }
      case 'Telekinesis': {
        const { g, a, b, perm, play, targets, life } = start();

        const c = perm();
        targets(c);
        await play();
        assert.ok(c.tapped);
        await g.damageBatch([{ src: c, target: b, n: 1 }], { combat: positive });
        assert.equal(b.life, life - !positive);
        for (let i = 0; i < 3; i++) {
          await g.runBeginningPhase(a);
          assert.equal(c.tapped, i < 2);
        }
        break;
      }
      case 'Word of Undoing': {
        const { put, play, zone, targets, creature } = start();

        const c = creature();
        targets(c);
        const aura = await play(put(positive ? 'Pacifism' : 'Paralyze'));
        targets(c);
        await play();
        zone(c, 'hand');
        zone(aura, positive ? 'hand' : 'graveyard');
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
