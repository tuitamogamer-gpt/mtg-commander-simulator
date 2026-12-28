import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV94Combat(M, entry, op, role, h) {
  if (op.kind !== 'paper-creature-v94') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Soldevi Machinist': {
        const { g, a, perm, activate } = start();

        const s = perm(name),
          target = perm(positive ? 'Jayemdae Tome' : 'Grizzly Bears');
        g.emptyPool();
        await activate(s, r => r.manaAbility);
        assert.equal(total(a), 2);
        assert.equal(g.canPayMana(a, M.parseCost('{2}'), { card: target, isAbility: true }), positive);
        assert.ok(!g.canPayMana(a, M.parseCost('{2}'), { card: target, isAbility: false }));
        break;
      }
      case 'Soltari Guerrillas': {
        const { g, b, perm, zone, targets, settle, activate, life, creature } = start();

        const s = perm(name),
          foe = creature();
        targets(foe);
        await activate(s);
        await g.damageBatch([{ src: s, target: b, n: 3 }], { combat: positive });
        await settle();
        zone(foe, positive ? 'graveyard' : 'battlefield');
        assert.equal(b.life, life - 3 * !positive);
        break;
      }
      case 'Spectral Bears': {
        const { g, a, b, perm, attack } = start();

        const s = perm(name);
        if (!positive) perm('Vampire Nighthawk', b);
        s.tapped = true;
        await attack(s);
        await g.runBeginningPhase(a);
        assert.equal(s.tapped, positive);
        await g.runBeginningPhase(a);
        assert.ok(!s.tapped);
        break;
      }
      case 'Spined Sliver': {
        const { a, perm, dummy, fire, creature } = start();

        perm(name);
        const ally = perm(dummy('Scout', ['Creature'], { subtypes: [positive ? 'Sliver' : 'Bear'] }));
        ally.blockedBy = [creature(), creature()];
        await fire('becomesBlocked', { attacker: ally, player: a });
        assert.equal(ally.power, 2 + 2 * positive);
        assert.equal(ally.toughness, 3 + 2 * positive);
        break;
      }
      case 'Spiny Starfish': {
        const { perm, zone, fire, activate, kill, tokens } = start();

        const s = perm(name);
        await activate(s);
        if (positive) await kill(s);
        zone(s, 'battlefield');
        await fire('endStep');
        assert.equal(tokens('Starfish').length, +positive);
        break;
      }
      case 'Spire Serpent': {
        const { perm } = start();

        const s = perm(name),
          n = s.power;
        for (let i = 0; i < 2 + positive; i++) perm('Sol Ring');
        assert.equal(s.power, n + 2 * positive);
        assert.equal(!!s.cur.defenderCanAttack, positive);
        assert.ok(s.kw('defender'));
        break;
      }
      case 'The Fallen': {
        const { g, b, perm, fire, life } = start();

        const s = perm(name);
        await g.damagePlayer(positive ? s : perm(), b, 1);
        await g.damagePlayer(positive ? s : perm(), b, 1);
        await fire('upkeep');
        assert.equal(b.life, life - 2 - positive);
        break;
      }
      case 'The Wretched': {
        const { g, a, b, perm, fire, kill, creature } = start();

        const s = perm(name),
          first = creature(),
          second = creature();
        g.phase = 'combat';
        g.combat = { attackers: [s] };
        s.attacking = b;
        s.blockedBy = [first, second];
        s.wasBlocked = true;
        first.blocking = second.blocking = s.iid;
        if (!positive) {
          await g.move(second, 'hand');
          await g.putPermanentOntoBattlefield(second, b);
        }
        await fire('endCombat');
        assert.ok(first.ctrl === a);
        assert.equal(second.ctrl === a, positive);
        await kill(s);
        assert.ok(first.ctrl === b && second.ctrl === b);
        break;
      }
      case 'Time Elemental': {
        const { a, perm, zone, targets, fire, activate, attack, own, creature } = start();

        const s = perm(name),
          foe = creature();
        if (positive) await attack(s);
        else {
          targets(foe);
          await activate(s);
          zone(foe, 'hand');
        }
        await fire('endCombat');
        zone(s, positive ? 'graveyard' : 'battlefield');
        assert.equal(a.life, own - 5 * positive);
        break;
      }
      case "Varchild's War-Riders": {
        const { a, b, perm, zone, fire, yes, tokens } = start();

        const s = perm(name);
        yes(positive);
        await fire('upkeep');
        zone(s, positive ? 'battlefield' : 'graveyard');
        assert.equal(tokens('Survivor', b).length, +positive);
        if (positive) {
          await fire('upkeep');
          assert.equal(tokens('Survivor', b).length, 3);
          const n = s.power;
          s.blockedBy = tokens('Survivor', b);
          await fire('becomesBlocked', { attacker: s, player: a });
          assert.equal(s.power, n + 2);
        }
        break;
      }
      case 'Vesuvan Doppelganger': {
        const { b, perm, play, choices, fire, pick } = start();

        const model = perm(),
          angel = perm('Serra Angel', b);
        pick(model);
        const s = await play();
        assert.equal(s.name, model.name);
        assert.ok(s.colors.includes('U'));
        choices({ aim: [angel], may: positive });
        await fire('upkeep');
        assert.equal(s.kw('flying'), positive);
        assert.ok(s.colors.includes('U'));
        break;
      }
      case 'Viscerid Drone': {
        const { b, perm, zone, choices, activate } = start();

        const s = perm(name),
          land = perm(positive ? 'Snow-Covered Swamp' : 'Swamp'),
          other = perm(),
          foe = perm(positive ? 'Ornithopter' : 'Grizzly Bears', b);
        foe.regenShield = 1;
        choices({ cards: [other, land], aim: [foe] });
        await activate(s, r => r.idx === Number(positive));
        for (const c of [foe, land, other]) zone(c, 'graveyard');
        assert.ok(s.tapped);
        break;
      }
      case "Volrath's Shapeshifter": {
        const { g, put, play, zone, activate, pick } = start();

        put('Serra Angel', 'graveyard');
        const s = await play();
        const discard = put(positive ? 'Grizzly Bears' : 'Forest');
        assert.equal(s.power, 4);
        assert.ok(s.kw('flying'));
        pick(discard);
        await activate(s);
        zone(discard, 'graveyard');
        assert.ok(!s.kw('flying'));
        assert.equal(s.power, positive ? 2 : 0);
        await g.move(discard, 'hand');
        g.recalc();
        assert.ok(s.kw('flying'));
        break;
      }
      case 'Wall of Diffusion': {
        const { g, b, perm } = start();

        const s = perm(name),
          foe = perm(positive ? 'Dauthi Slayer' : 'Grizzly Bears', b);
        assert.ok(s.kw('defender') && g.canBlock(s, foe));
        assert.equal(g.canBlock(perm(), foe), !positive);
        assert.ok(!s.kw('shadow'));
        break;
      }
      case 'Wandering Mage': {
        const { g, a, perm, dummy, targets, choices, activate, own, creature, counter } = start();

        const s = perm(name),
          ally = perm(dummy('Scholar', ['Creature'], { subtypes: ['Wizard'] })),
          other = creature();
        targets(ally);
        await activate(s, r => r.idx === (positive ? 0 : 1));
        await g.damageBatch([{ src: other, target: ally, n: 2 }]);
        assert.equal(a.life, own - positive);
        assert.equal(ally.damage, +!positive);
        choices({ aim: [a], cards: [s] });
        await activate(s, r => r.idx === 2);
        assert.equal(counter(s, '-1/-1'), 1);
        await g.damagePlayer(other, a, 3);
        assert.equal(a.life, own - positive - 1);
        break;
      }
      case 'Wiitigo': {
        const { a, play, fire, creature, counter } = start();

        const s = await play();
        assert.equal(counter(s), 6);
        if (positive) await fire('blocks', { blocker: s, attacker: creature(), player: a });
        await fire('upkeep');
        assert.equal(counter(s), positive ? 7 : 5);
        await fire('upkeep');
        assert.equal(counter(s), positive ? 6 : 4);
        break;
      }
      case 'Wood Elemental': {
        const { perm, play, zone, choices } = start();

        const first = perm('Forest'),
          second = perm('Forest'),
          tapped = perm('Forest');
        tapped.tapped = true;
        choices({ cards: [positive ? [first, second] : [first]] });
        const s = await play();
        zone(first, 'graveyard');
        zone(second, positive ? 'graveyard' : 'battlefield');
        zone(tapped, 'battlefield');
        assert.equal(s.power, 1 + positive);
        assert.equal(s.toughness, 1 + positive);
        break;
      }
      case 'Wormwood Treefolk': {
        const { g, a, perm, activate, own } = start();

        const s = perm(name),
          kw = positive ? 'forestwalk' : 'swampwalk';
        await activate(s, r => r.idx === (positive ? 0 : 1));
        assert.ok(s.kw(kw));
        assert.equal(a.life, own - 2);
        await g.runCleanupPhaseV80(a);
        assert.ok(!s.kw(kw));
        break;
      }
      case 'Xenic Poltergeist': {
        const { a, b, perm, targets, fire, activate } = start();

        const s = perm(name),
          rock = perm('Jayemdae Tome', b);
        targets(rock);
        await activate(s);
        assert.ok(rock.is('Creature'));
        assert.equal(rock.power, 4);
        assert.equal(rock.toughness, 4);
        await fire('upkeep', { player: positive ? a : b });
        assert.equal(rock.is('Creature'), !positive);
        break;
      }
      case 'Ydwen Efreet': {
        const { g, a, perm, choices, fire, creature } = start();

        const s = perm(name),
          foe = creature();
        foe.attacking = a;
        foe.wasBlocked = true;
        foe.blockedBy = [s];
        s.blocking = foe.iid;
        g.phase = 'combat';
        g.combat = { attackers: [foe] };
        g.rnd = () => (positive ? 0 : 0.99);
        choices({ options: ['heads'] });
        await fire('blocks', { blocker: s, attacker: foe, player: a });
        assert.equal(foe.wasBlocked, positive);
        assert.equal(foe.blockedBy.includes(s), positive);
        assert.equal(g.canBlock(s, foe), positive);
        break;
      }
      case 'Zhalfirin Crusader': {
        const { g, b, perm, targets, activate, life, creature } = start();

        const s = perm(name),
          foe = creature();
        if (positive) {
          targets(b);
          await activate(s);
        }
        await g.damageBatch([{ src: foe, target: s, n: 1 }]);
        assert.equal(s.damage, +!positive);
        assert.equal(b.life, life - positive);
        break;
      }
      case 'Zodiac Dragon': {
        const { play, zone, kill, yes } = start();

        const s = await play();
        yes(positive);
        await kill(s);
        zone(s, positive ? 'hand' : 'graveyard');
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
