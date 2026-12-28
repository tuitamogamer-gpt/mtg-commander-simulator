import assert from 'node:assert/strict';
import { scenario } from './oracle-scenario.mjs';

export async function operationProofV96Auras(M, entry, op, role, h) {
  if (op.kind !== 'paper-permanent-v96') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Animate Artifact': {
        const { perm, play, targets, kill } = start();

        const c = perm(positive ? 'Sol Ring' : 'Clockwork Beast');
        targets(c);
        const s = await play();
        assert.ok(c.is('Artifact') && c.is('Creature'));
        assert.equal(c.toughness, positive ? 1 : 4);
        await kill(s);
        assert.equal(c.is('Creature'), !positive);
        break;
      }
      case 'Cloak of Confusion':
      case "Farrel's Mantle": {
        const { g, a, b, perm, put, play, zone, targets, choices, fire, creature } = start();

        const c = perm(),
          foe = creature(),
          card = put('Forest', 'hand', b);
        targets(c);
        await play();
        c.attacking = b;
        g.combat = { attackers: [c] };
        g.phase = 'combat';
        c.wasBlocked = !positive;
        choices({ aim: [foe], may: true });
        await fire('blockersDeclared', { player: a, attackers: [c] });
        assert.equal(g.dmgAmount(c, 'normal'), positive ? 0 : 2);
        if (name === 'Cloak of Confusion') zone(card, positive ? 'graveyard' : 'hand');
        else zone(foe, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Dance of the Dead': {
        const { a, b, put, play, zone, targets, fire, kill, yes } = start();

        const c = put('Grizzly Bears', 'graveyard', b);
        targets(c);
        const s = await play();
        zone(c, 'battlefield');
        assert.ok(c.ctrl === a && c.tapped);
        assert.equal(c.power, 3);
        assert.equal(s.attachedTo, c.iid);
        yes(positive);
        await fire('upkeep');
        assert.equal(c.tapped, !positive);
        await kill(s);
        zone(c, 'graveyard');
        assert.ok(b.graveyard.includes(c));
        break;
      }
      case 'Errantry': {
        const { g, perm, play, targets, kill } = start();

        const c = perm(),
          other = perm();
        targets(c);
        const s = await play();
        assert.equal(c.power, 5);
        assert.equal(g.attackGroupLegal(positive ? [c] : [c, other]), positive);
        await kill(s);
        assert.equal(c.power, 2);
        assert.ok(g.attackGroupLegal([c, other]));
        break;
      }
      case 'Goblin Caves':
      case 'Goblin Shrine': {
        const { b, perm, dummy, play, targets } = start();

        const land = perm(positive ? 'Mountain' : 'Forest'),
          c = perm(dummy('Raider', ['Creature'], { subtypes: ['Goblin'] }), b);
        targets(land);
        await play();
        assert.equal(c.power, 2 + (positive && name === 'Goblin Shrine'));
        assert.equal(c.toughness, 3 + 2 * (positive && name === 'Goblin Caves'));
        break;
      }
      case 'Instill Energy': {
        const { g, b, put, play, targets, kill } = start();

        const c = await play(put('Grizzly Bears'));
        assert.ok(c.sick && !g.canAttackTarget(c, b));
        targets(c);
        const s = await play();
        assert.ok(g.canAttackTarget(c, b));
        if (!positive) {
          await kill(s);
          assert.ok(!g.canAttackTarget(c, b));
        }
        break;
      }
      case 'Kudzu': {
        const { g, perm, play, zone, targets, choices, settle } = start();

        const land = perm('Mountain'),
          other = perm('Plains');
        targets(land);
        const s = await play();
        choices({ cards: [positive ? other : []] });
        g.tap(land);
        await settle();
        zone(land, 'graveyard');
        zone(s, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.equal(s.attachedTo, other.iid);
        break;
      }
      case 'Paralyze': {
        const { perm, play, targets, fire, yes } = start();

        const c = perm();
        targets(c);
        await play();
        assert.ok(c.tapped && c.cur.cantUntap);
        yes(positive);
        await fire('upkeep');
        assert.equal(c.tapped, !positive);
        break;
      }
      case 'Serra Bestiary':
      case "Volrath's Curse": {
        const { g, perm, play, zone, targets, activate, kill, creature, pick, available } = start();

        const c = perm('Prodigal Sorcerer'),
          fee = perm('Forest'),
          foe = creature();
        assert.ok(available(c));
        targets(c);
        const s = await play();
        assert.ok(!g.canAttackAtAll(c) && !g.canBlock(c, foe) && !available(c));
        if (positive) {
          if (name === 'Serra Bestiary') await kill(s);
          else {
            pick(fee);
            await activate(s, r => !!r.paperCurseActionV96);
            zone(fee, 'graveyard');
          }
          assert.ok(g.canAttackAtAll(c) && g.canBlock(c, foe) && available(c));
        }
        break;
      }
      case 'Spectral Shield': {
        const { g, a, perm, put, play, targets, kill } = start();

        const c = perm(),
          card = put('Giant Growth'),
          spec = g.spellTargetSpecs(card, {}, a)[0];
        targets(c);
        const s = await play();
        assert.equal(c.toughness, 4);
        assert.ok(!g.legalTargets(spec, card, a).includes(c));
        if (!positive) {
          const mage = perm('Prodigal Sorcerer');
          assert.ok(g.legalTargets(mage.def.abilities[0].targets[0], mage, a).includes(c));
        }
        await kill(s);
        assert.ok(g.legalTargets(spec, card, a, { isSpell: true }).includes(c));
        break;
      }
      case 'Takklemaggot': {
        const { a, b, perm, play, zone, targets, choices, fire, kill, own, creature, counter } = start();

        const c = perm(),
          next = creature();
        targets(c);
        const s = await play();
        await fire('upkeep');
        assert.equal(counter(c, '-0/-1'), 1);
        choices({ cards: [positive ? next : []] });
        await kill(c);
        zone(s, 'battlefield');
        assert.equal(s.hasSub('Aura'), positive);
        if (positive) {
          assert.equal(s.attachedTo, next.iid);
          await fire('upkeep', { player: b });
          assert.equal(counter(next, '-0/-1'), 1);
        } else {
          await fire('upkeep');
          assert.equal(a.life, own - 1);
        }
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
