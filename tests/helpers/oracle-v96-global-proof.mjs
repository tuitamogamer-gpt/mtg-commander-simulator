import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV96Global(M, entry, op, role, h) {
  if (op.kind !== 'paper-permanent-v96') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Aether Storm': {
        const { a, b, put, play, zone, offer, activate } = start();

        const s = await play(),
          c = put('Grizzly Bears'),
          p = positive ? a : b;
        assert.ok(!offer(c));
        assert.ok(offer(put('Sol Ring')));
        const hp = p.life;
        await activate(s, undefined, p);
        zone(s, 'graveyard');
        assert.equal(p.life, hp - 4);
        assert.ok(offer(c));
        break;
      }
      case 'Aluren':
      case 'Dream Halls': {
        const { g, a, b, perm, put, zone, offer, allowed, pick } = start();

        perm(name, b);
        const dream = name === 'Dream Halls',
          c = put(dream || positive ? 'Grizzly Bears' : 'Craw Wurm');
        const fee = put(positive ? 'Giant Growth' : 'Lightning Bolt'),
          alt = r => r.alt?.v96GlobalCast?.mode === (dream ? 'dream' : 'aluren');
        if (!dream) g.turnPlayer = b;
        assert.equal(!!offer(c, a, alt), positive);
        if (positive) {
          const before = total(a);
          if (dream) pick(fee);
          await allowed(c, a, alt);
          zone(c, 'battlefield');
          assert.equal(total(a), before);
          zone(fee, dream ? 'graveyard' : 'hand');
        } else zone(fee, 'hand');
        break;
      }
      case 'Chains of Mephistopheles': {
        const { g, a, b, perm, put, zone, top, pick } = start();

        const s = perm(name, b),
          from = top('Forest');
        if (positive) g.phase = 'draw';
        await g.draw(a, 1, s);
        zone(from, positive ? 'hand' : 'graveyard');
        const discard = positive ? from : put('Island'),
          next = top('Grizzly Bears');
        pick(discard);
        await g.draw(a, 1, s);
        zone(next, 'hand');
        zone(discard, 'graveyard');
        assert.equal(a.hand.length, 1);
        break;
      }
      case 'City in a Bottle': {
        const { b, perm, put, play, zone, offer, kill, creature } = start();

        const c = perm('Erhnam Djinn', b),
          normal = creature();
        c.isToken = !positive;
        const s = await play();
        zone(normal, 'battlefield');
        zone(c, positive ? 'graveyard' : 'battlefield');
        const spell = put('Erhnam Djinn');
        assert.ok(!offer(spell));
        await kill(s);
        assert.ok(offer(spell));
        break;
      }
      case 'Island Sanctuary': {
        const { g, a, b, perm, zone, top, yes, creature } = start();

        const s = perm(name),
          card = top('Forest'),
          attacker = creature(),
          angel = perm('Serra Angel', b);
        g.phase = 'draw';
        yes(positive);
        await g.draw(a, 1, s);
        zone(card, positive ? 'library' : 'hand');
        assert.equal(g.canAttackTarget(attacker, a), !positive);
        assert.ok(g.canAttackTarget(angel, a));
        break;
      }
      case 'Humility': {
        const { a, b, perm, play, kill } = start();

        const c = perm('Serra Angel', positive ? a : b),
          s = await play();
        assert.equal(c.power, 1);
        assert.equal(c.toughness, 1);
        assert.ok(!c.kw('flying') && !c.kw('vigilance'));
        await kill(s);
        assert.equal(c.power, 4);
        assert.ok(c.kw('flying'));
        break;
      }
      case "Titania's Song": {
        const { g, a, b, perm, play, kill } = start();

        const rock = perm('Sol Ring', positive ? a : b),
          s = await play();
        assert.ok(rock.is('Artifact') && rock.is('Creature'));
        assert.equal(rock.power, 1);
        assert.ok(!g.manaSources(rock.ctrl).some(r => r.card === rock));
        await kill(s);
        assert.ok(rock.is('Creature') && rock.cur.abilitiesDisabled);
        const late = perm('Arcane Signet');
        assert.equal(late.power, 2);
        break;
      }
      case 'Lich': {
        const { g, a, perm, play, zone, settle, kill, creature, pick } = start();

        const c = perm('Forest'),
          s = await play();
        assert.equal(a.life, 0);
        assert.ok(!a.lost);
        await g.gainLife(a, 2, s);
        assert.equal(a.life, 0);
        assert.equal(a.hand.length, 2);
        pick(c);
        await g.damageBatch([{ src: creature(), target: a, n: 1 }]);
        await settle();
        zone(c, 'graveyard');
        assert.ok(!a.lost);
        if (!positive) {
          await kill(s);
          assert.ok(a.lost);
        }
        break;
      }
      case 'Land Equilibrium': {
        const { g, a, b, perm, put, play, zone, pick } = start();

        perm(name, b);
        perm('Plains', b);
        const old = positive ? perm('Forest') : null;
        if (old) pick(old);
        const land = await play(put('Island'));
        zone(land, 'battlefield');
        assert.equal(g.lands(a).length, 1);
        if (old) zone(old, 'graveyard');
        break;
      }
      case 'Mox Diamond': {
        const { put, play, zone, choices } = start();

        const land = put('Forest');
        choices({ may: positive, cards: [land] });
        const s = await play();
        zone(land, positive ? 'graveyard' : 'hand');
        zone(s, positive ? 'battlefield' : 'graveyard');
        break;
      }
      case 'Infernal Darkness':
      case 'Naked Singularity':
      case 'Ritual of Subdual': {
        const { g, a, perm, zone, fire, kill, yes, own, counter } = start();

        const s = perm(name),
          land = perm('Plains');
        if (!positive) await kill(s);
        const color = positive
          ? { 'Infernal Darkness': 'B', 'Ritual of Subdual': 'C', 'Naked Singularity': 'R' }[name]
          : 'W';
        const before = a.pool[color],
          row = g.manaSources(a).find(r => r.card === land);
        assert.ok(row && (await g.activateManaSource(a, row, row.produce[0], null, [])));
        assert.equal(a.pool[color], before + 1);
        if (positive && name === 'Infernal Darkness') {
          yes();
          await fire('upkeep');
          assert.equal(a.life, own - 1);
          assert.equal(counter(s, 'age'), 1);
          yes(false);
          await fire('upkeep');
          zone(s, 'graveyard');
        }
        break;
      }
      case 'Gloom': {
        const { g, a, perm, dummy, activate, kill } = start();

        const s = perm(name),
          c = perm(
            dummy('Altar', ['Enchantment'], {
              cost: positive ? '{W}' : '{R}',
              abilities: [{ cost: { mana: '{1}' }, run: async () => {} }],
            })
          );
        const before = total(a);
        await activate(c);
        assert.equal(before - total(a), positive ? 4 : 1);
        await kill(s);
        assert.equal(g.abilityManaCost(a, c, '{1}').generic, 1);
        break;
      }
      case 'Power Artifact': {
        const { a, perm, dummy, play, targets, activate } = start();

        const fee = positive ? '{5}' : '{2}',
          c = perm(dummy('Engine', ['Artifact'], { abilities: [{ cost: { mana: fee }, run: async () => {} }] }));
        targets(c);
        const s = await play();
        assert.equal(s.attachedTo, c.iid);
        const before = total(a);
        await activate(c);
        assert.equal(before - total(a), positive ? 3 : 1);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
