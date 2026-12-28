import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV94Creatures(M, entry, op, role, h) {
  if (op.kind !== 'paper-creature-v94') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Mesa Pegasus':
      case 'Shield Bearer': {
        const { g, a, b, perm, play, choices } = start();

        const s = await play(),
          other = perm();
        assert.equal(s.kw('flying'), name === 'Mesa Pegasus');
        assert.ok(s.kw('banding'));
        const attackers = [s, other];
        s.attacking = other.attacking = b;
        g.combat = { attackers };
        g.phase = 'combat';
        choices({ may: positive, cards: [other] });
        await M.OracleBandingV89.declare(g, a, attackers);
        assert.equal(M.OracleBandingV89.groups(g, s).includes(other), positive);
        break;
      }
      case 'Minion of Leshrac': {
        const { a, b, perm, zone, targets, choices, fire, activate, own } = start();

        const s = perm(name),
          host = perm(),
          land = perm('Island', b);
        choices({ may: positive, cards: [host] });
        await fire('upkeep');
        zone(host, positive ? 'graveyard' : 'battlefield');
        assert.equal(s.tapped, !positive);
        assert.equal(a.life, own - 5 * !positive);
        if (positive) {
          targets(land);
          await activate(s);
          zone(land, 'graveyard');
        }
        break;
      }
      case 'Mistmoon Griffin': {
        const { put, play, zone, kill } = start();

        const first = put('Grizzly Bears', 'graveyard'),
          second = put(positive ? 'Serra Angel' : 'Forest', 'graveyard'),
          s = await play();
        await kill(s);
        zone(s, 'exile');
        zone(first, positive ? 'graveyard' : 'battlefield');
        zone(second, positive ? 'battlefield' : 'graveyard');
        break;
      }
      case 'Musician': {
        const { b, perm, zone, targets, fire, activate, yes, creature, counter } = start();

        const s = perm(name),
          foe = creature();
        targets(foe);
        await activate(s);
        assert.equal(counter(foe, 'music'), 1);
        const before = total(b);
        yes(positive, b);
        await fire('upkeep', { player: b });
        zone(foe, positive ? 'battlefield' : 'graveyard');
        assert.equal(total(b), before - positive);
        yes(positive);
        await fire('upkeep');
        zone(s, positive ? 'battlefield' : 'graveyard');
        break;
      }
      case 'Necrite': {
        const { a, b, perm, zone, choices, fire, creature } = start();

        const s = perm(name),
          foe = creature();
        foe.regenShield = 1;
        s.attacking = b;
        choices({ aim: [foe], may: positive });
        await fire('blockersDeclared', { player: a, attackers: [s] });
        zone(s, positive ? 'graveyard' : 'battlefield');
        zone(foe, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Nether Shadow': {
        const { put, zone, fire, yes } = start();

        const s = put(name, 'graveyard');
        for (const key of ['Grizzly Bears', 'Grizzly Bears', positive ? 'Serra Angel' : 'Forest'])
          put(key, 'graveyard');
        yes(true);
        await fire('upkeep');
        zone(s, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.ok(s.kw('haste'));
        break;
      }
      case 'Old Man of the Sea':
      case 'Preacher': {
        const { g, a, b, perm, targets, activate, kill, creature } = start();

        const s = perm(name),
          foe = creature();
        if (name === 'Old Man of the Sea') targets(foe);
        await activate(s);
        assert.ok(foe.ctrl === a && s.tapped);
        if (name === 'Old Man of the Sea' && positive) await g.putCountersV91(foe, '+1/+1', 1, { by: a });
        else if (positive) await kill(s);
        else g.untap(s);
        g.recalc();
        assert.ok(foe.ctrl === b);
        break;
      }
      case 'Orcish Conscripts': {
        const { g, a, perm, creature } = start();

        const s = perm(name),
          foe = creature(),
          group = [s, perm()];
        if (positive) group.push(perm());
        assert.equal(g.attackGroupLegal(group), positive);
        foe.attacking = a;
        assert.equal(
          g.blockDeclarationLegal(
            [foe],
            group.map(blocker => ({ blocker, attacker: foe }))
          ),
          positive
        );
        break;
      }
      case 'Orcish Farmer': {
        const { g, a, b, perm, targets, activate } = start();

        const s = perm(name),
          land = perm('Forest', b);
        targets(land);
        await activate(s);
        assert.ok(land.hasSub('Swamp') && !land.hasSub('Forest'));
        await g.runBeginningPhase(positive ? b : a);
        assert.equal(land.hasSub('Forest'), positive);
        break;
      }
      case 'Orcish Squatters': {
        const { g, a, b, perm, choices, settle, fire, kill, life } = start();

        const s = perm(name),
          land = perm('Forest', b);
        g.phase = 'combat';
        g.combat = { attackers: [s] };
        s.attacking = b;
        choices({ may: positive, aim: [land] });
        await fire('blockersDeclared', { player: a, attackers: [s] });
        assert.equal(land.ctrl === a, positive);
        await g.combatDamage(a, 'normal');
        await settle();
        assert.equal(b.life, life - s.power * !positive);
        await kill(s);
        assert.ok(land.ctrl === b);
        break;
      }
      case 'Personal Incarnation': {
        const { g, a, perm, activate, kill, own, creature } = start();

        const s = perm(name);
        if (positive) await activate(s);
        await g.damageBatch([{ src: creature(), target: s, n: 2 }]);
        assert.equal(s.damage, 2 - positive);
        assert.equal(a.life, own - positive);
        await kill(s);
        assert.equal(a.life, Math.floor((own - positive) / 2));
        break;
      }
      case 'Petra Sphinx': {
        const { a, perm, zone, choices, top, activate } = start();

        const s = perm(name),
          card = top('Grizzly Bears');
        choices({ aim: [a], options: [positive ? 'Grizzly Bears' : 'Divination'] });
        await activate(s);
        zone(card, positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Phantasmal Mount': {
        const { perm, zone, targets, activate, kill } = start();

        const s = perm(name),
          ally = perm();
        targets(ally);
        await activate(s);
        assert.equal(ally.power, 3);
        assert.ok(ally.kw('flying'));
        await kill(positive ? s : ally);
        zone(s, 'graveyard');
        zone(ally, 'graveyard');
        break;
      }
      case 'Predatory Nightstalker': {
        const { b, play, zone, choices, creature } = start();

        const foe = creature();
        choices({ aim: [b], may: positive });
        await play();
        zone(foe, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Rock Hydra': {
        const { g, play, choices, activate, creature, counter } = start();

        choices({ x: 4 });
        const s = await play();
        assert.equal(counter(s), 4);
        await g.damageBatch([{ src: creature(), target: s, n: positive ? 2 : 1 }]);
        assert.equal(counter(s), 3 - positive);
        assert.equal(s.damage, 0);
        g.phase = 'upkeep';
        await activate(s, r => r.idx === 1);
        assert.equal(counter(s), 4 - positive);
        break;
      }
      case 'Rogue Skycaptain': {
        const { a, perm, fire, yes, counter } = start();

        const s = perm(name),
          n = total(a);
        yes(positive);
        await fire('upkeep');
        assert.equal(counter(s, 'wage'), +positive);
        assert.equal(total(a), n - 2 * positive);
        assert.equal(s.ctrl === a, positive);
        break;
      }
      case 'Scarwood Bandits': {
        const { a, b, perm, targets, activate, kill, yes } = start();

        const s = perm(name),
          rock = perm('Sol Ring', b);
        targets(rock);
        yes(!positive, b);
        const n = total(b);
        await activate(s);
        assert.equal(rock.ctrl === a, positive);
        assert.equal(total(b), n - 2 * !positive);
        await kill(s);
        assert.ok(rock.ctrl === b);
        break;
      }
      case 'Seasinger': {
        const { g, a, b, perm, zone, targets, settle, activate, kill, creature } = start();

        const island = perm('Island'),
          s = perm(name),
          foe = creature();
        perm('Island', b);
        targets(foe);
        await activate(s);
        assert.ok(foe.ctrl === a);
        if (positive) await kill(island);
        else g.untap(s);
        g.recalc();
        await settle();
        assert.ok(foe.ctrl === b);
        zone(s, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Seraph': {
        const { g, a, perm, zone, settle, fire, kill, creature } = start();

        const s = perm(name),
          foe = creature();
        await g.damageBatch([{ src: s, target: foe, n: 2 }]);
        await settle();
        zone(foe, 'graveyard');
        if (!positive) await kill(s);
        await fire('endStep');
        zone(foe, positive ? 'battlefield' : 'graveyard');
        if (positive) {
          assert.ok(foe.ctrl === a);
          await kill(s);
          zone(foe, 'graveyard');
        }
        break;
      }
      case 'Serendib Djinn': {
        const { a, perm, play, zone, fire, own, pick } = start();

        const land = perm(positive ? 'Island' : 'Forest'),
          s = await play();
        pick(land);
        await fire('upkeep');
        zone(land, 'graveyard');
        zone(s, 'graveyard');
        assert.equal(a.life, own - 3 * positive);
        break;
      }
      case 'Shyft': {
        const { perm, choices, fire } = start();

        const s = perm(name);
        choices({ may: positive, options: ['RG'] });
        await fire('upkeep');
        assert.equal(s.colors.includes('G'), positive);
        assert.equal(s.colors.includes('R'), positive);
        assert.equal(s.colors.includes('U'), !positive);
        break;
      }
      case 'Silver Wyvern': {
        const { b, perm, put, announce, zone, choices, settle, activate, creature } = start();

        const s = perm(name),
          foe = creature();
        choices({ aim: [s] }, b);
        const so = await announce(put('Lightning Bolt', 'hand', b), {}, b);
        if (positive) {
          choices({ aim: [so], cards: [foe] });
          await activate(s);
        } else await settle();
        zone(s, positive ? 'battlefield' : 'graveyard');
        zone(foe, positive ? 'graveyard' : 'battlefield');
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
