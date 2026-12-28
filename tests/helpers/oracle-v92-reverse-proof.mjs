import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV92Reverse(M, entry, op, role, h) {
  if (op.kind !== 'complete-face-v92' || entry.oracleFace !== 'back') return null;
  for (const positive of [true, false]) {
    const {
      name,
      g,
      a,
      b,
      perm,
      put,
      dummy,
      announce,
      play,
      zone,
      targets,
      drive,
      force,
      choices,
      settle,
      fire,
      offer,
      top,
      activate,
      attack,
      kill,
      yes,
    } = scenario(M, entry, role, h);

    const life = b.life;
    const creature = (p = b) => perm('Grizzly Bears', p);
    const tokens = (type, p = a) => g.creatures(p).filter(c => c.isToken && c.hasSub(type));
    const pick = (...cards) => drive(q => (q.type === 'chooseCards' ? force(q, ...cards) : q));

    const counter = (c, k = '+1/+1') => c.counters[k] || 0;
    const back = async () => {
      const s = await play(put(name), { free: true });
      zone(s, 'battlefield');
      assert.equal(s.oracleFace, 'back');
      assert.equal(s.name, op.name);
      return s;
    };
    switch (op.name) {
      case 'Awaken the Maelstrom': {
        const enemy = creature(),
          ally = perm(),
          artifact = put('Sol Ring'),
          n = a.hand.length;
        choices({ aim: [a, enemy], cards: [positive ? artifact : [], ally, ally] });
        const spell = await announce(put(name), { free: true });
        assert.equal(spell.castOpts.oracleFace, 'back');
        await settle();
        zone(enemy, 'graveyard');
        zone(artifact, positive ? 'battlefield' : 'hand');
        assert.equal(counter(ally), 3);
        assert.equal(tokens('Bear').length, 1);
        assert.equal(a.hand.length, n + 2 - positive);
        break;
      }
      case 'Invocation of the Founders': {
        await back();
        const n = a.hand.length;
        yes(positive);
        await play(put('Divination'));
        assert.equal(a.hand.length, n + 2 + 2 * positive);
        break;
      }
      case 'Ashen Reaper': {
        const s = await back(),
          ally = perm();
        if (positive) await kill(ally);
        else await g.move(ally, 'hand');
        await fire('endStep');
        assert.equal(counter(s), +positive);
        break;
      }
      case 'Marchesa, Resolute Monarch': {
        await back();
        await g.damageBatch([{ src: creature(), target: a, n: 2 }], { combat: !positive });
        const n = a.hand.length,
          before = a.life;
        await fire('upkeep');
        assert.equal(a.hand.length, n + positive);
        assert.equal(a.life, before - positive);
        break;
      }
      case 'Zilortha, Apex of Ikoria': {
        await back();
        const attacker = perm();
        const foe = creature();
        g.phase = 'combat';
        g.combat = { attackers: [attacker], blockersDeclared: true };
        attacker.attacking = b;
        attacker.blockedBy = [foe];
        attacker.wasBlocked = true;
        foe.blocking = attacker.iid;
        yes(positive);
        await g.combatDamage(a, 'normal');
        await settle();
        assert.equal(b.life, life - 2 * positive);
        zone(foe, positive ? 'battlefield' : 'graveyard');
        zone(attacker, 'graveyard');
        break;
      }
      case 'Deluge of the Dead': {
        const s = await back(),
          card = put(positive ? 'Grizzly Bears' : 'Forest', 'graveyard', b);
        assert.equal(tokens('Zombie').length, 2);
        targets(card);
        await activate(s);
        zone(card, 'exile');
        assert.equal(tokens('Zombie').length, 2 + positive);
        break;
      }
      case 'Primordial Plasm': {
        await back();
        const angel = perm('Serra Angel', positive ? a : b);
        targets(angel);
        await fire('beginCombat');
        assert.equal(angel.power, 6);
        assert.ok(!angel.kw('flying'));
        await g.runCleanupPhaseV80(a);
        assert.equal(angel.power, 4);
        assert.ok(angel.kw('flying'));
        break;
      }
      case 'Holy Frazzle-Cannon': {
        const s = await back(),
          host = perm(),
          other = perm(positive ? 'Grizzly Bears' : 'Serra Angel');
        targets(host);
        await activate(s, r => r.equip);
        assert.equal(s.attachedTo, host.iid);
        await attack(host);
        assert.equal(counter(host), 1);
        assert.equal(counter(other), +positive);
        break;
      }
      case 'Teferi Akosa of Zhalfir': {
        const s = await back(),
          knight = perm(dummy('Knight', ['Creature'], { subtypes: ['Knight'] })),
          n = knight.power;
        if (positive) {
          await activate(s, r => r.ability?.loyalty === -2);
          assert.equal(a.emblems.length, 1);
          assert.equal(knight.power, n + 1);
          assert.ok(knight.cur.wardCost || knight.cur.extraWards.length);
        } else {
          const rock = perm('Sol Ring', b);
          choices({ cards: [knight], aim: [rock] });
          await activate(s, r => r.ability?.loyalty === -3);
          assert.ok(knight.tapped);
          zone(rock, 'library');
        }
        break;
      }
      case 'Gargantuan Slabhorn': {
        await back();
        const card = perm('Invasion of Dominaria // Serra Faithkeeper', positive ? a : b);
        assert.ok(M.OracleV8Faces.setFace(card, 'back'));
        g.recalc();
        assert.equal(card.kw('trample'), positive);
        assert.equal(
          card.cur.extraWards.some(r => r.mana === '{2}'),
          positive
        );
        break;
      }
      case 'Guildpact Paragon': {
        await back();
        const card = top('Baleful Strix');
        pick(card);
        await play(put(dummy('Visitor', ['Creature'], { cost: positive ? '{G}{U}' : '{G}' })));
        zone(card, positive ? 'hand' : 'library');
        break;
      }
      case 'Disciples of the Inferno': {
        const s = await back();
        if (!positive) await kill(s);
        targets(b);
        await play(put('Lightning Bolt'));
        assert.equal(b.life, life - 3 - 2 * positive);
        await g.damagePlayer(perm(), b, 1);
        assert.equal(b.life, life - 4 - 2 * positive);
        break;
      }
      case 'Caetus, Sea Tyrant of Segovia': {
        await back();
        perm();
        perm();
        g.emptyPool();
        const card = put(positive ? 'Divination' : 'Grizzly Bears');
        assert.equal(!!offer(card), positive);
        if (positive) {
          const so = await announce(card, { alt: offer(card).alt || {} });
          assert.equal(so.convokedCards.length, 3);
          await settle();
        }
        break;
      }
      case 'Awakened Skyclave': {
        const s = await back();
        assert.ok(s.is('Land') && s.is('Creature'));
        const n = total(a);
        await activate(s, r => r.manaAbility);
        assert.equal(total(a), n + 1);
        await g.move(s, positive ? 'hand' : 'graveyard');
        assert.ok(s.is('Battle') && !s.is('Land'));
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
