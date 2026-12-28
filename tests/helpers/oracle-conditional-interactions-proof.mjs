import assert from 'node:assert/strict';
import { scenario } from './oracle-scenario.mjs';

export async function conditionalInteractionsProof(M, entry, op, role, h) {
  const byName = {
    'Nomads en-Kor': ['generic-ability'],
    'Spirit en-Kor': ['generic-ability'],
    'Shaman en-Kor': ['generic-ability'],
    'Eightfold Maze': ['casting-restriction-v8'],
    'Just Fate': ['casting-restriction-v8'],
    'Glacial Chasm': ['mechanic-upkeep-cost-v8', 'damage-prevention'],
    'Endangered Armodon': ['state-trigger-v8'],
    'Goblins of the Flarg': ['state-trigger-v8'],
    'Ghazbán Ogre': ['generic-trigger'],
    'Storm Elemental': ['generic-ability'],
    'Eater of the Dead': ['generic-ability'],
  };
  if (!byName[entry.raw.name]?.includes(op.kind)) return null;
  for (const positive of [true, false]) {
    const { name, g, a, b, perm, put, dummy, top, offer, play, targets, choices, yes, zone, fire, settle, activate } =
      scenario(M, entry, role, h);
    switch (name) {
      case 'Nomads en-Kor':
      case 'Spirit en-Kor':
      case 'Shaman en-Kor': {
        if (op.effects[0].n !== 1) return null;
        const src = perm(name),
          ally = perm(),
          enemy = perm('Grizzly Bears', b);
        targets(ally);
        await activate(src, r => r.ability?.cost.mana === '{0}');
        const n = positive ? 2 : 1;
        assert.equal(await g.damageAny(enemy, src, n, { deferSBA: true }), n);
        assert.equal(ally.damage, 1);
        assert.equal(src.damage, n - 1);
        if (!positive) {
          await g.damageAny(enemy, src, 1, { deferSBA: true });
          assert.equal(ally.damage, 1);
          assert.equal(src.damage, 1);
        }
        break;
      }
      case 'Eightfold Maze':
      case 'Just Fate': {
        const foe = perm('Grizzly Bears', b),
          spell = put(name);
        g.turnPlayer = b;
        foe.attacking = a;
        g.phase = 'combat';
        g.step = 'attackers';
        g.combat = { attackers: [foe], declaredAttackTargets: positive ? [a] : [] };
        assert.equal(!!offer(spell), positive);
        if (positive) {
          targets(foe);
          await play(spell);
          zone(foe, 'graveyard');
        } else assert.equal(await g.castSpell(a, spell), false);
        break;
      }
      case 'Glacial Chasm': {
        const land = perm('Forest'),
          foe = perm('Grizzly Bears', b),
          own = a.life;
        choices({ cards: [land] });
        const src = await play();
        zone(land, 'graveyard');
        await g.damageBatch([{ src: foe, target: a, n: 4 }]);
        assert.equal(a.life, own);
        yes(positive);
        await fire('upkeep');
        zone(src, positive ? 'battlefield' : 'graveyard');
        assert.equal(a.life, own - (positive ? 2 : 0));
        if (positive) {
          await fire('upkeep');
          assert.equal(a.life, own - 6);
        } else {
          await g.damageBatch([{ src: foe, target: a, n: 1 }]);
          assert.equal(a.life, own - 1);
        }
        break;
      }
      case 'Endangered Armodon':
      case 'Goblins of the Flarg': {
        const src = await play(),
          short = name === 'Endangered Armodon';
        const ally = put(dummy('Visitor', ['Creature'], { subtypes: short ? ['Elf'] : ['Dwarf'], toughness: 2 }));
        await g.putPermanentOntoBattlefield(ally, positive ? a : b);
        await g.flushTriggers();
        zone(src, 'battlefield');
        assert.equal(
          g.stack.some(o => o.srcCard === src && o.oracleStateTrigger),
          positive
        );
        await settle();
        zone(src, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Ghazbán Ogre': {
        const src = perm(name);
        if (positive) b.life++;
        await fire('upkeep');
        assert.ok(src.ctrl === (positive ? b : a));
        break;
      }
      case 'Eater of the Dead': {
        const src = perm(name),
          body = put('Grizzly Bears', 'graveyard', b);
        src.tapped = positive;
        targets(body);
        await activate(src);
        zone(body, positive ? 'exile' : 'graveyard');
        assert.ok(!src.tapped);
        break;
      }
      case 'Storm Elemental': {
        const src = perm(name),
          flyer = perm('Serra Angel', b),
          power = src.power;
        const land = top(positive ? 'Snow-Covered Forest' : 'Forest'),
          tap = op.targets.length > 0;
        if (tap) targets(flyer);
        await activate(src, r => !!r.ability?.targets?.length === tap);
        zone(land, 'exile');
        assert.equal(flyer.tapped, tap);
        assert.equal(src.power, power + Number(!tap && positive));
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
