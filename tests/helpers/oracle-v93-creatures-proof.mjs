import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV93Creatures(M, entry, op, role, h) {
  if (op.kind !== 'paper-creature-v93') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Benalish Hero':
      case 'Icatian Phalanx':
      case 'Kjeldoran Skycaptain':
      case 'Knights of Thorn': {
        const { g, a, b, perm, play, choices } = start();

        const s = await play(),
          ally = perm(),
          attackers = [s, ally];
        assert.ok(s.kw('banding') && M.OracleBandingV89.groupLegal(attackers));
        s.attacking = ally.attacking = b;
        g.phase = 'combat';
        g.combat = { attackers };
        choices({ may: positive, cards: [ally] });
        await M.OracleBandingV89.declare(g, a, attackers);
        assert.equal(M.OracleBandingV89.groups(g, s).includes(ally), positive);
        if (name === 'Knights of Thorn')
          assert.equal(g.isProtectedFrom(s, perm(positive ? 'Shivan Dragon' : 'Serra Angel', b)), positive);
        if (name === 'Kjeldoran Skycaptain') assert.ok(s.kw('first strike') && s.kw('flying'));
        break;
      }
      case 'Akron Legionnaire': {
        const { perm, play, kill, creature } = start();

        const s = await play(),
          ally = perm(positive ? 'Grizzly Bears' : 'Ornithopter'),
          foe = creature();
        assert.equal(ally.cur.cantAttack, positive);
        assert.ok(!s.cur.cantAttack && !foe.cur.cantAttack);
        await kill(s);
        assert.ok(!ally.cur.cantAttack);
        break;
      }
      case 'Angry Mob': {
        const { g, a, b, perm, play } = start();

        const s = await play();
        perm('Swamp');
        perm('Swamp', b);
        perm('Swamp', positive ? b : a);
        assert.equal(s.power, 3 + positive);
        assert.equal(s.toughness, s.power);
        g.turnPlayer = b;
        g.recalc();
        assert.equal(s.power, 2);
        break;
      }
      case 'Dauthi Warlord': {
        const { b, perm, play, kill } = start();

        const s = await play(),
          other = perm(positive ? 'Dauthi Slayer' : 'Grizzly Bears', b);
        assert.ok(s.kw('shadow'));
        assert.equal(s.power, 1 + positive);
        await kill(other);
        assert.equal(s.power, 1);
        break;
      }
      case 'Ashen Ghoul': {
        const { g, a, b, put, zone, activate, available } = start();

        put('Grizzly Bears', 'graveyard');
        const s = put(name, 'graveyard');
        g.phase = 'upkeep';
        for (const n of ['Grizzly Bears', 'Forest', 'Llanowar Elves']) put(n, 'graveyard');
        assert.ok(!available(s));
        put('Serra Angel', 'graveyard');
        g.turnPlayer = positive ? a : b;
        assert.equal(available(s), positive);
        if (positive) {
          await activate(s);
          zone(s, 'battlefield');
          assert.ok(s.kw('haste'));
        }
        break;
      }
      case 'Balduvian Hydra': {
        const { g, play, zone, choices, activate, creature, counter } = start();

        choices({ x: 3 });
        const s = await play();
        assert.equal(counter(s, '+1/+0'), 3);
        assert.equal(s.power, 3);
        if (positive) {
          await activate(s, r => r.idx === 0);
          assert.equal(counter(s, '+1/+0'), 2);
        }
        await g.damageBatch([{ src: creature(), target: s, n: 1 }]);
        zone(s, positive ? 'battlefield' : 'graveyard');
        if (positive) {
          assert.equal(s.damage, 0);
          g.phase = 'upkeep';
          await activate(s, r => r.idx === 1);
          assert.equal(counter(s, '+1/+0'), 3);
        }
        break;
      }
      case 'Banshee': {
        const { a, b, perm, choices, activate, life, own } = start();

        const s = perm(name),
          n = total(a);
        choices({ x: positive ? 5 : 4, aim: [b] });
        await activate(s);
        assert.equal(b.life, life - 2);
        assert.equal(a.life, own - 2 - positive);
        assert.equal(total(a), n - 4 - positive);
        break;
      }
      case 'Benthic Explorers': {
        const { a, b, perm, activate, pick, available } = start();

        const s = perm(name),
          land = perm(positive ? 'Forest' : 'Island', b),
          k = positive ? 'G' : 'U',
          n = a.pool[k];
        assert.ok(!available(s));
        land.tapped = true;
        pick(land);
        await activate(s, r => r.manaAbility);
        assert.ok(s.tapped && !land.tapped);
        assert.equal(a.pool[k], n + 1);
        break;
      }
      case 'Coffin Queen': {
        const { g, a, b, perm, put, zone, targets, settle, activate, kill } = start();

        const s = perm(name),
          card = put('Grizzly Bears', 'graveyard', b);
        targets(card);
        await activate(s);
        assert.ok(card.ctrl === a && s.tapped && s.cur.optionalUntap);
        zone(card, 'battlefield');
        if (positive) {
          g.untap(s);
          await settle();
        } else await kill(s);
        zone(card, 'exile');
        break;
      }
      case 'Cosmic Horror': {
        const { a, play, zone, fire, yes, own } = start();

        const s = await play(),
          n = total(a);
        yes(positive);
        await fire('upkeep');
        zone(s, positive ? 'battlefield' : 'graveyard');
        assert.equal(total(a), n - 6 * positive);
        assert.equal(a.life, own - 7 * !positive);
        break;
      }
      case 'Crashing Boars': {
        const { perm, attack, creature } = start();

        const s = perm(name),
          foe = creature();
        foe.tapped = !positive;
        await attack(s);
        assert.equal(M.OracleV8CombatRestrictions.requirements(foe, s), +positive);
        break;
      }
      case 'Deep Spawn': {
        const { a, perm, zone, fire, activate, yes } = start();

        const s = perm(name),
          n = a.library.length;
        yes(positive);
        await fire('upkeep');
        zone(s, positive ? 'battlefield' : 'graveyard');
        assert.equal(a.library.length, n - 2 * positive);
        if (positive) {
          await activate(s);
          assert.ok(s.tapped && s.kw('shroud') && s.meta.noUntapOnce);
        }
        break;
      }
      case 'Demonic Hordes': {
        const { b, perm, zone, targets, fire, activate, yes } = start();

        const s = perm(name),
          land = perm('Forest'),
          other = perm('Island', b);
        yes(positive);
        await fire('upkeep');
        zone(land, positive ? 'battlefield' : 'graveyard');
        assert.equal(s.tapped, !positive);
        if (positive) {
          targets(other);
          await activate(s);
          zone(other, 'graveyard');
        }
        break;
      }
      case 'Dracoplasm': {
        const { perm, play, zone, choices, activate } = start();

        const c = perm(),
          angel = perm('Serra Angel');
        choices({ cards: [positive ? [c, angel] : [c]] });
        const s = await play();
        zone(c, 'graveyard');
        zone(angel, positive ? 'graveyard' : 'battlefield');
        assert.equal(s.toughness, 2 + 4 * positive);
        await activate(s);
        assert.equal(s.power, 3 + 4 * positive);
        break;
      }
      case 'Dread Wight': {
        const { g, b, perm, fire, activate, creature, counter } = start();

        const s = perm(name),
          foe = creature();
        await fire('blocks', { attacker: s, blocker: foe, player: b });
        if (!positive) {
          await g.move(foe, 'hand');
          await g.putPermanentOntoBattlefield(foe, b);
        }
        await fire('endCombat');
        assert.equal(counter(foe, 'paralyzation'), +positive);
        assert.equal(foe.tapped, positive);
        if (positive) {
          assert.ok(foe.cur.cantUntap);
          await activate(foe, undefined, b);
          assert.ok(!foe.cur.cantUntap);
        }
        break;
      }
      case 'Dwarven Soldier': {
        const { a, b, perm, dummy, fire } = start();

        const s = perm(name),
          other = perm(dummy('Raider', ['Creature'], { subtypes: [positive ? 'Orc' : 'Elf'] }), b),
          n = s.toughness;
        await fire('blocks', { attacker: other, blocker: s, player: a });
        assert.equal(s.toughness, n + 2 * positive);
        break;
      }
      case 'Ebon Praetor': {
        const { g, perm, dummy, zone, fire, activate, pick, available, counter } = start();

        const s = perm(name),
          ally = perm(dummy('Offering', ['Creature'], { subtypes: [positive ? 'Thrull' : 'Rat'] }));
        g.phase = 'upkeep';
        await fire('upkeep');
        assert.equal(counter(s, '-2/-2'), 1);
        pick(ally);
        await activate(s);
        zone(ally, 'graveyard');
        assert.equal(counter(s, '-2/-2'), 0);
        assert.equal(counter(s, '+1/+0'), +positive);
        assert.ok(!available(s));
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
