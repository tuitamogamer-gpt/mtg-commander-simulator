import assert from 'node:assert/strict';
import { scenario } from './oracle-scenario.mjs';

export async function operationProofV95Combat(M, entry, op, role, h) {
  if (op.kind !== 'paper-permanent-v95') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Angus Mackenzie': {
        const { g, a, perm, activate, own, creature, available } = start();

        const s = perm(name),
          foe = creature();
        a.turnState.reachedCombatDamageDeadline = !positive;
        assert.equal(available(s), positive);
        if (positive) await activate(s);
        await g.damageBatch([{ src: foe, target: a, n: 2 }], { combat: true });
        await g.damageBatch([{ src: foe, target: a, n: 1 }], { combat: false });
        assert.equal(a.life, own - 1 - 2 * !positive);
        break;
      }
      case 'Autumn Willow': {
        const { g, a, b, put, play, targets, activate } = start();

        const s = await play(),
          spell = put('Giant Growth'),
          spec = g.spellTargetSpecs(spell, {}, a)[0];
        assert.ok(!g.legalTargets(spec, spell, a, { isSpell: true }).includes(s));
        targets(positive ? a : b);
        await activate(s);
        for (const p of [a, b])
          assert.equal(g.legalTargets(spec, spell, p, { isSpell: true }).includes(s), p === (positive ? a : b));
        if (positive) {
          const power = s.power;
          targets(s);
          await play(spell);
          assert.equal(s.power, power + 3);
        }
        break;
      }
      case 'Bartel Runeaxe':
      case 'Tetsuo Umezawa': {
        const { g, a, perm, put, zone, targets, activate, creature } = start();

        const s = perm(name),
          other = creature(),
          spell = put(positive ? 'Pacifism' : 'Giant Growth');
        const pool = g.legalTargets(g.spellTargetSpecs(spell, {}, a)[0], spell, a, { isSpell: true });
        assert.equal(pool.includes(s), !positive);
        assert.ok(pool.includes(other));
        if (name === 'Tetsuo Umezawa') {
          const spec = s.def.abilities[0].targets[0];
          assert.ok(!g.legalTargets(spec, s, a).includes(other));
          if (positive) g.tap(other);
          else other.blocking = s.iid;
          targets(other);
          await activate(s);
          zone(other, 'graveyard');
        }
        break;
      }
      case 'Bronze Horse': {
        const { g, perm, put, play, zone, targets, settle, creature } = start();

        const s = await play();
        if (positive) perm();
        targets(s);
        await play(put('Lightning Bolt'));
        assert.equal(s.damage, 3 * !positive);
        await g.damageBatch([{ src: creature(), target: s, n: 1 }]);
        await settle();
        zone(s, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.equal(s.damage, 1);
        break;
      }
      case 'Clockwork Avian':
      case 'Clockwork Beast':
      case 'Clockwork Steed':
      case 'Clockwork Swarm': {
        const { g, b, perm, dummy, play, choices, fire, activate, attack, creature, available, counter } = start();

        const s = await play(),
          cap = name === 'Clockwork Beast' ? 7 : 4;
        assert.equal(counter(s, '+1/+0'), cap);
        s.sick = false;
        assert.ok(!available(s));
        g.combat = { attackers: [s] };
        g.phase = 'combat';
        if (positive) await attack(s);
        else await fire('blocks', { blocker: s, card: s, attacker: creature() });
        await fire('endCombat');
        assert.equal(counter(s, '+1/+0'), cap - 1);
        g.combat = null;
        g.phase = 'upkeep';
        choices({ x: positive ? 1 : 0 });
        await activate(s);
        assert.equal(counter(s, '+1/+0'), cap - 1 + positive);
        if (name === 'Clockwork Steed' || name === 'Clockwork Swarm') {
          const blocker = perm(
            dummy('Guard', name === 'Clockwork Swarm' ? ['Creature'] : ['Artifact', 'Creature'], {
              subtypes: ['Wall'],
            }),
            b
          );
          assert.ok(!g.canBlock(blocker, s));
          assert.ok(g.canBlock(creature(), s));
        }
        break;
      }
      case 'Dong Zhou, the Tyrant': {
        const { a, b, perm, play, targets, life, own } = start();

        const foe = perm(positive ? 'Craw Wurm' : 'Grizzly Bears', b);
        targets(foe);
        await play();
        assert.equal(b.life, life - foe.power);
        assert.equal(a.life, own);
        break;
      }
      case 'Karn, Silver Golem': {
        const { perm, targets, fire, activate, creature } = start();

        const s = perm(name),
          rock = perm('Sol Ring'),
          foe = creature();
        targets(rock);
        await activate(s);
        assert.ok(rock.is('Creature') && rock.is('Artifact'));
        assert.equal(rock.power, 1);
        assert.equal(rock.toughness, 1);
        if (positive) await fire('blocks', { blocker: s, card: s, attacker: foe });
        else await fire('becomesBlocked', { attacker: s, blocker: foe });
        assert.equal(s.power, 0);
        assert.equal(s.toughness, 8);
        break;
      }
      case 'Reveka, Wizard Savant': {
        const { g, a, b, perm, targets, drive, activate, life } = start();

        const s = perm(name);
        targets(b);
        await activate(s);
        assert.equal(b.life, life - 2);
        if (!positive) {
          await g.move(s, 'hand');
          await g.putPermanentOntoBattlefield(s, a, { tapped: true });
        }
        assert.ok(s.tapped);
        drive(q => (q.type === 'priority' ? { ...q, actions: [] } : q));
        await g.runBeginningPhase(a);
        assert.equal(s.tapped, positive);
        await g.runBeginningPhase(a);
        assert.ok(!s.tapped);
        break;
      }
      case 'Scarecrow': {
        const { g, a, b, perm, activate, own } = start();

        const s = perm(name),
          foe = perm(positive ? 'Serra Angel' : 'Craw Wurm', b);
        await activate(s);
        await g.damageBatch([
          { src: foe, target: a, n: 2 },
          { src: foe, target: s, n: 1 },
        ]);
        assert.equal(a.life, own - 2 * !positive);
        assert.equal(s.damage, 1);
        break;
      }
      case 'Starke of Rath': {
        const { a, b, perm, zone, targets, activate, creature } = start();

        const s = perm(name),
          target = positive ? creature() : perm('Sol Ring');
        targets(target);
        await activate(s);
        zone(target, 'graveyard');
        assert.ok(s.ctrl === (positive ? b : a));
        break;
      }
      case 'Vhati il-Dal': {
        const { b, perm, choices, activate } = start();

        const s = perm(name),
          c = perm('Craw Wurm', b);
        choices({ aim: [c], options: [positive ? 'power' : 'toughness'] });
        await activate(s);
        assert.equal(c.power, positive ? 1 : 6);
        assert.equal(c.toughness, positive ? 4 : 1);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
