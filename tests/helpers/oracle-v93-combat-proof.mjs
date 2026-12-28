import assert from 'node:assert/strict';
import { scenario } from './oracle-scenario.mjs';

export async function operationProofV93Combat(M, entry, op, role, h) {
  if (op.kind !== 'paper-creature-v93') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Elder Land Wurm': {
        const { a, perm, fire, creature } = start();

        const s = perm(name),
          other = creature();
        assert.ok(s.kw('defender'));
        await fire('blocks', { attacker: other, blocker: positive ? s : perm(), player: a });
        assert.equal(s.kw('defender'), !positive);
        break;
      }
      case 'Erhnam Djinn': {
        const { g, a, b, perm, targets, fire, kill, creature } = start();

        const s = perm(name),
          other = creature(),
          wall = perm('Wall of Omens', b);
        targets(other);
        await fire('upkeep');
        assert.ok(other.kw('forestwalk') && !wall.kw('forestwalk'));
        await kill(s);
        await g.runUpkeepStepV90(positive ? a : b);
        assert.equal(other.kw('forestwalk'), !positive);
        break;
      }
      case 'Exalted Dragon': {
        const { g, a, b, perm, zone, choices } = start();

        const s = perm(name),
          land = perm('Island'),
          cards = [s];
        s.attacking = b;
        g.phase = 'combat';
        g.combat = { attackers: cards };
        assert.ok(!g.attackTargetIsFree(s, b));
        choices({ may: positive, cards: [land] });
        await M.OracleV83.payAttackCosts(g, a, cards);
        assert.equal(cards.includes(s), positive);
        zone(land, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case "Farrel's Zealot": {
        const { g, a, b, perm, zone, choices, settle, fire, attack, life, creature } = start();

        const s = perm(name),
          foe = creature();
        g.phase = 'combat';
        g.combat = { attackers: [s] };
        await attack(s);
        choices({ aim: [foe], may: positive });
        await fire('blockersDeclared', { player: a, attackers: [s] });
        zone(foe, positive ? 'graveyard' : 'battlefield');
        await g.combatDamage(a, 'normal');
        await settle();
        assert.equal(b.life, life - 2 * !positive);
        break;
      }
      case 'Firestorm Phoenix': {
        const { g, a, play, zone, offer, allowed, kill } = start();

        const s = await play();
        await kill(s);
        zone(s, 'hand');
        assert.ok(!offer(s) && g.revealedHandCardsV17(a).includes(s));
        if (positive) a.turnsStarted++;
        else {
          await g.move(s, 'exile');
          await g.move(s, 'hand');
        }
        assert.ok(!g.revealedHandCardsV17(a).includes(s));
        await allowed(s);
        zone(s, 'battlefield');
        break;
      }
      case 'Gargantuan Gorilla': {
        const { a, perm, zone, targets, choices, fire, activate, own, creature } = start();

        const s = perm(name),
          land = perm('Snow-Covered Forest'),
          foe = creature();
        choices({ cards: [positive ? land : []] });
        await fire('upkeep');
        zone(land, positive ? 'graveyard' : 'battlefield');
        zone(s, positive ? 'battlefield' : 'graveyard');
        assert.equal(a.life, own - 7 * !positive);
        if (positive) {
          assert.ok(s.kw('trample'));
          targets(foe);
          await activate(s);
          assert.equal(s.damage, 2);
          zone(foe, 'graveyard');
        }
        break;
      }
      case 'Gigapede': {
        const { put, zone, choices, fire } = start();

        const s = put(name, 'graveyard'),
          card = put('Forest');
        choices({ cards: [positive ? card : []] });
        await fire('upkeep');
        zone(card, positive ? 'graveyard' : 'hand');
        zone(s, positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Goblin Ski Patrol': {
        const { perm, zone, fire, activate, available } = start();

        const s = perm(name);
        perm(positive ? 'Snow-Covered Mountain' : 'Mountain');
        assert.equal(available(s), positive);
        if (positive) {
          await activate(s);
          assert.equal(s.power, 3);
          assert.ok(s.kw('flying') && !available(s));
        }
        await fire('endStep');
        zone(s, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Guardian Beast': {
        const { g, perm, zone, settle } = start();

        const s = perm(name),
          rock = perm('Sol Ring'),
          thopter = perm('Ornithopter');
        if (!positive) {
          g.tap(s);
          g.recalc();
        }
        assert.equal(rock.kw('indestructible'), positive);
        assert.ok(!thopter.kw('indestructible'));
        await g.destroyMany([rock, thopter]);
        await settle();
        zone(rock, positive ? 'battlefield' : 'graveyard');
        zone(thopter, 'graveyard');
        break;
      }
      case 'Heartwood Dryad': {
        const { g, b, perm } = start();

        const s = perm(name),
          foe = perm(positive ? 'Dauthi Slayer' : 'Grizzly Bears', b);
        assert.ok(g.canBlock(s, foe));
        assert.equal(g.canBlock(perm(), foe), !positive);
        assert.ok(!s.kw('shadow'));
        break;
      }
      case 'Johtull Wurm':
      case 'Jungle Wurm': {
        const { a, perm, fire, creature } = start();

        const s = perm(name),
          n = s.power,
          m = s.toughness;
        s.blockedBy = [creature()];
        if (positive) s.blockedBy.push(creature(), creature());
        await fire('becomesBlocked', { attacker: s, player: a });
        assert.equal(s.toughness, m - 2 * positive);
        assert.equal(s.power, n - (name === 'Johtull Wurm' ? 4 : 2) * positive);
        break;
      }
      case "Joven's Ferrets":
      case 'Kjeldoran Frostbeast':
      case 'Kjeldoran Home Guard': {
        const { a, perm, zone, fire, attack, creature, tokens, counter } = start();

        const s = perm(name),
          foe = creature(),
          t = s.toughness;
        if (positive) {
          await attack(s);
          await fire('becomesBlockedByCreature', { attacker: s, blocker: foe, player: a });
        }
        await fire('endCombat');
        if (name === 'Kjeldoran Home Guard') {
          assert.equal(counter(s, '-0/-1'), +positive);
          assert.equal(tokens('Deserter').length, +positive);
        } else if (name === 'Kjeldoran Frostbeast') zone(foe, positive ? 'graveyard' : 'battlefield');
        else {
          assert.equal(s.toughness, t + 2 * positive);
          assert.equal(foe.tapped, positive);
          assert.equal(!!foe.meta.noUntapOnce, positive);
        }
        break;
      }
      case 'Kjeldoran Elite Guard': {
        const { g, a, perm, zone, targets, settle, activate, available } = start();

        const s = perm(name),
          host = perm();
        assert.ok(!available(s));
        g.phase = 'combat';
        targets(host);
        await activate(s);
        assert.equal(host.power, 4);
        assert.equal(host.toughness, 4);
        if (!positive) await g.runCleanupPhaseV80(a);
        await g.move(host, 'hand');
        await settle();
        zone(s, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Krovikan Horror': {
        const { b, perm, put, play, zone, choices, fire, activate, yes, life } = start();

        const s = put(name, 'graveyard');
        put(positive ? 'Grizzly Bears' : 'Forest', 'graveyard');
        put('Llanowar Elves', 'graveyard');
        yes(true);
        await fire('endStep');
        zone(s, positive ? 'hand' : 'graveyard');
        if (positive) {
          await play(s);
          const ally = perm();
          choices({ aim: [b], cards: [ally] });
          await activate(s);
          zone(ally, 'graveyard');
          assert.equal(b.life, life - 1);
        }
        break;
      }
      case 'Krovikan Vampire': {
        const { g, a, b, perm, zone, settle, fire, kill, creature } = start();

        const s = perm(name),
          foe = creature();
        await g.damageBatch([{ src: s, target: foe, n: 2 }]);
        await settle();
        zone(foe, 'graveyard');
        await fire('endStep');
        zone(foe, 'battlefield');
        assert.ok(foe.ctrl === a);
        if (positive) await kill(s);
        else {
          M.OracleV8Control.gain(g, s, b);
          g.recalc();
          await settle();
        }
        zone(foe, 'graveyard');
        break;
      }
      case 'Lesser Werewolf': {
        const { g, perm, targets, activate, creature, available, counter } = start();

        const s = perm(name),
          foe = creature();
        s.blockedBy = [foe];
        foe.blocking = s.iid;
        g.phase = 'combat';
        g.step = positive ? 'blockers' : 'damage';
        assert.equal(available(s), positive);
        if (positive) {
          targets(foe);
          await activate(s);
          assert.equal(s.power, 1);
          assert.equal(counter(foe, '-0/-1'), 1);
        }
        break;
      }
      case "Lim-Dûl's Cohort": {
        const { a, perm, zone, fire, kill, creature } = start();

        const s = perm(name),
          foe = creature();
        foe.regenShield = 1;
        if (positive) await fire('blocks', { attacker: foe, blocker: s, player: a });
        await kill(foe);
        zone(foe, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Magmasaur': {
        const { a, b, perm, play, zone, fire, yes, life, own, creature, counter } = start();

        const s = await play(),
          ground = creature(),
          flyer = perm('Serra Angel');
        assert.equal(counter(s), 5);
        yes(positive);
        await fire('upkeep');
        zone(s, positive ? 'battlefield' : 'graveyard');
        zone(ground, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.equal(counter(s), 4);
        assert.equal(flyer.damage, 0);
        assert.equal(b.life, life - 5 * !positive);
        assert.equal(a.life, own - 5 * !positive);
        break;
      }
      case 'Magus of the Unseen': {
        const { g, a, b, perm, targets, settle, activate } = start();

        const s = perm(name),
          rock = perm('Sol Ring', b);
        rock.tapped = true;
        targets(rock);
        await activate(s);
        assert.ok(rock.ctrl === a && !rock.tapped && rock.kw('haste'));
        if (!positive) {
          await g.move(rock, 'hand');
          await g.putPermanentOntoBattlefield(rock, b);
        }
        await g.runCleanupPhaseV80(a);
        await settle();
        assert.ok(rock.ctrl === b);
        assert.equal(rock.tapped, positive);
        break;
      }
      case 'Marjhan': {
        const { g, a, perm, zone, targets, activate, kill, creature, pick } = start();

        const land = perm('Island'),
          s = perm(name),
          ally = perm(),
          foe = creature();
        assert.ok(s.cur.cantUntap);
        g.phase = 'upkeep';
        s.tapped = true;
        pick(ally);
        await activate(s, r => r.idx === 0);
        zone(ally, 'graveyard');
        assert.ok(!s.tapped);
        g.phase = 'combat';
        foe.attacking = a;
        targets(foe);
        await activate(s, r => r.idx === 1);
        assert.equal(foe.damage, 1);
        assert.equal(s.power, 7);
        if (!positive) perm('Island');
        await kill(land);
        zone(s, positive ? 'graveyard' : 'battlefield');
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
