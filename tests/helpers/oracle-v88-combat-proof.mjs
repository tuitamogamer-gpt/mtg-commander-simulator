import assert from 'node:assert/strict';
import { scenario } from './oracle-scenario.mjs';

export async function operationProofV88Combat(M, entry, op, role, h) {
  if (op.kind !== 'printed-card-v88') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Benalish Infantry':
      case 'Kjeldoran Escort':
      case 'Wall of Shields':
      case 'Kjeldoran Phalanx':
      case 'Teremko Griffin':
      case 'War Elephant': {
        const { g, a, perm, play, creature } = start();

        const s = await play(),
          ally = perm(),
          other = perm(),
          attacker = creature();
        assert.ok(s.kw('banding'));
        assert.ok(M.OracleBandingV89.groupLegal([s, ally]));
        assert.ok(!M.OracleBandingV89.groupLegal([s, ally, other]));
        const kw = { 'Kjeldoran Phalanx': 'first strike', 'Teremko Griffin': 'flying', 'War Elephant': 'trample' }[
          name
        ];
        if (kw) assert.ok(s.kw(kw));
        attacker.attacking = a;
        const plan = await M.OracleBandingV89.damageAssignment(g, attacker, [positive ? s : other, ally], 2, {
          attacker: true,
        });
        if (positive)
          assert.equal(
            plan.reduce((n, r) => n + r.n, 0),
            2
          );
        else assert.equal(plan, null);
        break;
      }
      case 'Butcher Orgg': {
        const { g, b, perm, zone, choices, settle, life, creature } = start();

        const s = perm(name),
          foe = creature();
        s.attacking = b;
        choices({ x: positive ? 2 : 0 });
        const rows = await M.OracleBandingV89.specialAttackAssignment(g, s, [], s.power);
        await g.damageBatch(rows, { combat: true });
        await g.checkSBA();
        await settle();
        assert.equal(b.life, life - (positive ? 2 : 0));
        zone(foe, 'graveyard');
        break;
      }
      case 'Ekundu Cyclops':
      case 'Viashino Bey': {
        const { g, a, perm } = start();

        const s = perm(name),
          other = perm(),
          bey = name === 'Viashino Bey';
        const required = M.oracleAttackGroupRequirementsV88(g, a, positive ? [bey ? s : other] : [], [s, other]);
        assert.equal(required.includes(s), positive);
        assert.equal(required.includes(other), positive && bey);
        break;
      }
      case 'Shelkin Brownie': {
        const { perm, dummy, targets, activate } = start();

        const s = perm(name),
          one = perm(
            dummy('Band captain', ['Creature'], { kws: ['bands with other legendary creatures', 'banding'] })
          ),
          other = perm();
        assert.ok(one.kw('bands with other legendary creatures'));
        targets(positive ? one : other);
        await activate(s);
        assert.equal(one.kw('bands with other legendary creatures'), !positive);
        assert.ok(one.kw('banding'));
        break;
      }
      case 'Windshaper Planetar': {
        const { g, b, perm, dummy, play, drive, force } = start();

        const walker = perm(dummy('Test walker', ['Planeswalker'], { loyalty: '5' }), b);
        g.addCounters(walker, 'loyalty', 5, false, b);
        const attacker = perm();
        attacker.attacking = b;
        g.combat = { attackers: [attacker] };
        g.phase = 'combat';
        g.step = 'attackers';
        drive(q => {
          if (q.type === 'chooseOption') {
            const opt = q.options.find(o => o.label.includes(positive ? 'Test walker' : b.name));
            if (opt) return force(q, opt.key);
          }
          return q;
        });
        await play();
        assert.ok(attacker.attacking === (positive ? walker : b));
        break;
      }
      case 'Kjeldoran Guard': {
        const { g, b, perm, zone, targets, activate, kill, available } = start();

        const s = perm(name),
          host = perm();
        host.attacking = b;
        g.combat = { attackers: [host] };
        g.phase = 'combat';
        if (!positive) perm('Snow-Covered Island', b);
        assert.equal(available(s), positive);
        if (positive) {
          targets(host);
          await activate(s);
          assert.equal(host.power, 3);
          await kill(host);
          zone(s, 'graveyard');
        }
        break;
      }
      case 'Balduvian Warlord': {
        const { g, b, perm, choices, activate, creature } = start();

        const s = perm(name),
          first = perm(),
          second = perm(),
          blocker = creature();
        first.attacking = b;
        second.attacking = b;
        first.wasBlocked = true;
        first.blockedBy = [blocker];
        blocker.blocking = first.iid;
        g.combat = { attackers: [first, second] };
        g.phase = 'combat';
        g.step = 'blockers';
        choices({ aim: [blocker], cards: [positive ? second : first] });
        await activate(s);
        assert.equal(blocker.blocking, (positive ? second : first).iid);
        assert.equal(!!first.wasBlocked, !positive);
        assert.equal(!!second.wasBlocked, positive);
        break;
      }
      case 'Oracle en-Vec':
      case 'Nettling Imp': {
        const { g, b, perm, zone, targets, choices, fire, activate, creature } = start();

        const oracle = name === 'Oracle en-Vec',
          s = perm(name),
          host = creature(),
          other = creature();
        if (!oracle) g.turnPlayer = b;
        choices({ cards: [[host]] }, b);
        targets(oracle ? b : host);
        await activate(s);
        if (oracle) {
          g.turnPlayer = b;
          b.turnsStarted++;
          g.turnNo++;
        }
        g.recalc();
        assert.ok(host.cur.mustAttack);
        if (oracle) assert.ok(other.cur.cantAttack);
        if (positive) host.meta._attackedTurn = g.turnNo;
        await fire('endStep', { player: b });
        zone(host, positive ? 'battlefield' : 'graveyard');
        zone(other, 'battlefield');
        break;
      }
      case 'Knight of the Holy Nimbus': {
        const { b, play, zone, activate, kill } = start();

        const s = await play();
        if (positive) await activate(s, () => true, b);
        await kill(s);
        zone(s, positive ? 'graveyard' : 'battlefield');
        if (!positive) assert.ok(s.tapped);
        break;
      }
      case 'Kill-Suit Cultist': {
        const { g, b, perm, zone, targets, settle, activate, creature } = start();

        const s = perm(name),
          target = creature();
        assert.ok(s.cur.mustAttack);
        targets(target);
        await activate(s);
        zone(s, 'graveyard');
        await g.damageBatch([{ src: perm(), target: positive ? target : b, n: 1 }]);
        await g.checkSBA();
        await settle();
        zone(target, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Whippoorwill':
      case 'Ancient Adamantoise': {
        const { g, a, b, perm, zone, targets, activate, kill, count, own, creature } = start();

        const foe = creature(),
          turtle = perm('Ancient Adamantoise'),
          host = perm();
        if (name === 'Whippoorwill') {
          const s = perm(name);
          targets(positive ? host : foe);
          await activate(s);
          await g.damageBatch([{ src: foe, target: host, n: 1 }]);
          assert.equal(host.damage, +positive);
          assert.equal(turtle.damage, +!positive);
        } else {
          await g.damageBatch([{ src: foe, target: positive ? a : b, n: 3 }]);
          assert.equal(a.life, own);
          assert.equal(turtle.damage, positive ? 3 : 0);
          await kill(turtle);
          zone(turtle, 'exile');
          assert.equal(count('Treasure'), 10);
          assert.ok(
            g
              .bf()
              .filter(c => c.hasSub('Treasure'))
              .every(c => c.tapped)
          );
        }
        break;
      }
      case 'Ogre Enforcer': {
        const { g, perm, zone, settle, creature } = start();

        const s = perm(name),
          first = creature(),
          other = creature();
        await g.damageBatch([
          { src: first, target: s, n: 1 },
          { src: positive ? first : other, target: s, n: s.toughness - 1 },
        ]);
        await g.checkSBA();
        await settle();
        zone(s, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Incinerator of the Guilty':
      case 'Memory Vampire': {
        const { b, perm, put, zone, choices, hit, creature } = start();

        const s = perm(name),
          foe = creature(),
          evidence = put('Grizzly Bears', 'graveyard'),
          mill = name === 'Memory Vampire';
        const n = b.library.length;
        choices({ x: 2, aim: mill ? [positive ? [b] : []] : [], may: positive, cards: [evidence] });
        await hit(s);
        if (mill) assert.equal(b.library.length, n - 2 * positive);
        else {
          zone(evidence, positive ? 'exile' : 'graveyard');
          zone(foe, positive ? 'graveyard' : 'battlefield');
        }
        break;
      }
      case 'Beamsplitter Mage':
      case 'Ink-Treader Nephilim': {
        const { perm, put, play, choices, creature } = start();

        const s = perm(name),
          host = perm(),
          foe = creature(),
          initial = s.power;
        choices({ aim: [positive ? s : host], cards: [host] });
        await play(put('Giant Growth'));
        assert.equal(host.power, 5);
        assert.equal(s.power, initial + 3 * positive);
        assert.equal(foe.power, positive && name === 'Ink-Treader Nephilim' ? 5 : 2);
        break;
      }
      case 'Coalition Honor Guard': {
        const { b, perm, put, play, targets, kill } = start();

        const s = perm(name, b),
          other = perm();
        if (!positive) {
          await kill(s);
          targets(other);
        }
        await play(put('Giant Growth'));
        assert.equal(other.power, positive ? 2 : 5);
        if (positive) assert.equal(s.power, Number(s.def.power) + 3);
        break;
      }
      case 'Urborg Panther': {
        const { g, b, perm, zone, targets, choices, top, activate, creature } = start();

        const s = perm(name),
          foe = creature();
        if (positive) {
          const x = perm('Feral Shadow'),
            y = perm('Breathstealer'),
            z = top('Spirit of the Night');
          choices({ cards: [x, y, z] });
          await activate(s, r => !r.ability.targets?.length);
          zone(x, 'graveyard');
          zone(y, 'graveyard');
          zone(z, 'battlefield');
        } else {
          s.attacking = b;
          s.blockedBy = [foe];
          foe.blocking = s.iid;
          g.combat = { attackers: [s] };
          g.phase = 'combat';
          g.step = 'blockers';
          targets(foe);
          await activate(s, r => !!r.ability.targets?.length);
          zone(foe, 'graveyard');
        }
        zone(s, 'graveyard');
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
