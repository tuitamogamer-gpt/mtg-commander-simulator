import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV83(M, entry, op, role, h) {
  if (op.kind !== 'whole-permanent-v83') return null;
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
      settle,
      fire,
      offer,
      allowed,
      hit,
      top,
      activate,
      attack,
      kill,
      yes,
    } = scenario(M, entry, role, h);
    const life = b.life,
      own = a.life;
    const creature = (p = b) => perm('Grizzly Bears', p);
    const tokens = (type, p = a) => g.creatures(p).filter(c => c.isToken && c.hasSub(type));
    const pick = (...cards) => drive(q => (q.type === 'chooseCards' ? force(q, ...cards) : q));
    const available = (source, p = a) => g.activatableList(p).some(r => r.card === source);
    const counter = (c, k = '+1/+1') => c.counters[k] || 0;
    const clear = () => {
      for (const k of Object.keys(a.pool)) a.pool[k] = 0;
    };
    const roll = async n => {
      const rnd = g.rnd;
      g.rnd = () => (n - 0.5) / 20;
      try {
        const rows = await g.rollDice(a, 20, 1);
        await settle();
        return rows[0];
      } finally {
        g.rnd = rnd;
      }
    };
    switch (name) {
      case 'Advancing the Spirit': {
        const gift = top('Island');
        await play();
        zone(gift, 'hand');
        const hero = perm('Wonder Man, Hollywood Hero');
        const cost = c =>
          g.abilityManaCost(a, c, c.def.abilities[0].cost.mana, { ability: c.def.abilities[0] }).generic;
        const bank = total(a);
        assert.equal(cost(hero), 0);
        drive(q => (q.type === 'chooseOption' ? force(q, positive ? 'free' : 'printed') : q));
        await activate(hero);
        assert.equal(bank - total(a), positive ? 0 : 7);
        assert.equal(cost(hero), 5);
        break;
      }
      case 'Apple of Eden, Isu Relic': {
        const src = perm(name),
          one = put('Forest', 'hand', b),
          two = put('Grizzly Bears', 'hand', b),
          gift = top('Swamp', b);
        targets(b);
        await activate(src);
        assert.equal(a.life, own - 4);
        zone(src, 'graveyard');
        zone(one, 'exile');
        zone(two, 'exile');
        assert.ok(one.faceDown && two.faceDown);
        if (positive) await allowed(two);
        else await play(one);
        zone(gift, 'hand');
        await fire('endStep');
        zone(positive ? one : two, 'hand');
        zone(positive ? two : one, 'battlefield');
        break;
      }
      case "Arcum's Whistle": {
        const src = perm(name),
          victim = creature();
        g.turnPlayer = b;
        targets(victim);
        yes(positive, b);
        const bank = total(b);
        await activate(src);
        assert.ok(src.tapped);
        assert.equal(bank - total(b), positive ? 2 : 0);
        assert.equal(!!victim.cur.mustAttack, !positive);
        await fire('endStep', { player: b });
        zone(victim, positive ? 'battlefield' : 'graveyard');
        break;
      }
      case 'Bat Colony': {
        const friend = perm(),
          cave = dummy('Hollow', ['Land'], {
            subtypes: ['Cave'],
            mana: [{ cost: { tap: true }, produce: [{ C: 1 }] }],
          });
        if (positive) {
          clear();
          a.pool.W = 1;
          perm(cave);
          perm(cave);
        }
        await play();
        const bats = tokens('Bat');
        assert.equal(bats.length, positive ? 2 : 0);
        assert.ok(bats.every(c => c.kw('flying')));
        targets(friend);
        await play(put(cave));
        assert.equal(counter(friend), 1);
        break;
      }
      case 'Celestial Dawn':
      case 'Encroaching Mycosynth':
      case 'Mycosynth Lattice': {
        const mine = perm(),
          other = creature(),
          land = perm('Forest'),
          hand = put('Grizzly Bears'),
          spell = put('Lightning Bolt', 'hand', b);
        const src = perm(name),
          lattice = name === 'Mycosynth Lattice';
        if (name === 'Celestial Dawn') {
          assert.ok(land.hasSub('Plains') && !land.hasSub('Forest'));
          assert.deepEqual(Array.from(mine.colors), ['W']);
          assert.deepEqual(Array.from(hand.colors), ['W']);
          assert.deepEqual(Array.from(spell.colors), ['R']);
          clear();
          a.pool[positive ? 'W' : 'U'] = 2;
          assert.equal(g.canPayMana(a, M.parseCost('{B}{R}')), positive);
        } else {
          assert.ok(mine.is('Artifact') && hand.is('Artifact') === !lattice && !spell.is('Artifact'));
          assert.equal(land.is('Artifact'), lattice);
          assert.equal(other.is('Artifact'), lattice);
          if (lattice) {
            assert.equal(other.colors.length + spell.colors.length, 0);
            clear();
            a.pool.C = 2;
            assert.ok(g.canPayMana(a, M.parseCost('{U}{R}')));
          }
        }
        if (positive) await g.move(src, 'hand');
        else await kill(src);
        g.recalc();
        assert.ok(!mine.is('Artifact') && !hand.is('Artifact') && land.hasSub('Forest') && hand.colors.includes('G'));
        break;
      }
      case 'Chthonian Nightmare': {
        const src = await play(),
          sac = perm(),
          target = put(positive ? 'Grizzly Bears' : 'Serra Angel', 'graveyard');
        assert.equal(M.OracleV8Energy.count(a), 3);
        assert.equal(available(src), positive);
        if (positive) {
          targets(target);
          await activate(src);
          zone(sac, 'graveyard');
          zone(src, 'hand');
          zone(target, 'battlefield');
          assert.equal(M.OracleV8Energy.count(a), 1);
        }
        break;
      }
      case 'Defensive Formation': {
        perm(name);
        const attacker = perm(dummy('Battering Ram', ['Creature'], { power: 3, toughness: 10 }), b);
        const first = perm(),
          other = perm();
        attacker.attacking = a;
        attacker.blockedBy = [first, other];
        attacker.wasBlocked = true;
        for (const c of attacker.blockedBy) c.blocking = attacker.iid;
        g.turnPlayer = b;
        g.combat = { attackers: [attacker], blockersDeclared: true };
        drive(q => (q.type === 'chooseX' ? force(q, positive ? 3 : 0) : q));
        await g.combatDamage(b, 'normal');
        await settle();
        zone(first, positive ? 'graveyard' : 'battlefield');
        zone(other, positive ? 'battlefield' : 'graveyard');
        assert.equal((positive ? other : first).damage, 0);
        assert.equal(a.life, own);
        break;
      }
      case 'Duplicity': {
        const cards = a.library.slice(-5),
          mine = put('Forest'),
          src = await play();
        assert.ok(cards.every(c => c.faceDown && c.zone === 'exile'));
        yes(positive);
        await fire('upkeep');
        zone(mine, positive ? 'exile' : 'hand');
        assert.equal(a.hand.length, positive ? 5 : 1);
        await kill(src);
        zone(mine, positive ? 'graveyard' : 'hand');
        for (const c of cards) zone(c, positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Fabrication Foundry': {
        const src = perm(name),
          material = perm('Sol Ring'),
          target = put(positive ? 'Sol Ring' : 'Mind Stone', 'graveyard');
        const recycle = r => r.card === src && r.ability?.sorcery;
        assert.equal(g.activatableList(a).some(recycle), positive);
        if (positive) {
          drive(q =>
            q.type === 'chooseTargets' ? force(q, target) : q.type === 'chooseCards' ? force(q, material) : q
          );
          await activate(src, recycle);
          assert.ok(src.tapped);
          zone(material, 'exile');
          zone(target, 'battlefield');
        } else {
          clear();
          const artifact = put('Sol Ring'),
            creature = put('Savannah Lions');
          assert.ok(offer(artifact));
          assert.ok(!offer(creature));
        }
        break;
      }
      case 'Firebender Ascension': {
        const src = await play(),
          [soldier] = tokens('Soldier');
        assert.ok(soldier && soldier.power === 2);
        if (positive) g.addCounters(src, 'quest', 3, false, a);
        soldier.attacking = b;
        g.combat = { attackers: [soldier] };
        g.phase = 'combat';
        g.step = 'attackers';
        const bank = a.pool.R;
        yes(true);
        await attack(soldier);
        assert.equal(counter(src, 'quest'), positive ? 4 : 1);
        assert.equal(a.pool.R - bank, positive ? 2 : 1);
        break;
      }
      case 'Flooded Woodlands':
      case 'Reclamation': {
        perm(name, b);
        const victim = perm(name === 'Reclamation' ? 'Black Knight' : 'Grizzly Bears'),
          land = perm('Forest');
        victim.attacking = b;
        const attackers = [victim];
        yes(positive);
        assert.ok(!g.attackTargetIsFree(victim, b));
        await M.OracleV83.payAttackCosts(g, a, attackers);
        await settle();
        assert.equal(attackers.length, Number(positive));
        zone(land, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Gemstone Caverns': {
        g.startingPlayerIndex = positive ? 1 : 0;
        const src = put(name),
          other = put('Forest');
        yes(true);
        await M.CDK.openingPermanents(g);
        await settle();
        zone(src, positive ? 'battlefield' : 'hand');
        zone(other, positive ? 'exile' : 'hand');
        assert.equal(counter(src, 'luck'), Number(positive));
        if (positive) {
          clear();
          assert.ok(g.canPayMana(a, M.parseCost('{R}')));
        }
        break;
      }
      case 'Heat Wave': {
        perm(name);
        const attacker = perm(),
          guard = creature(),
          blue = perm('Merfolk of the Pearl Trident', b);
        attacker.attacking = b;
        assert.ok(!g.canBlock(blue, attacker) && g.canBlock(guard, attacker));
        attacker.blockedBy = [guard];
        guard.blocking = attacker.iid;
        yes(positive, b);
        await M.OracleV83.payBlockCosts(g, [attacker], b);
        assert.equal(!!guard.blocking, positive);
        assert.equal(b.life, life - Number(positive));
        break;
      }
      case 'Night Shift of the Living Dead': {
        perm(name);
        drive(q => (q.type === 'chooseOption' ? force(q, positive ? 'up' : 'no') : q));
        assert.equal(await roll(5), positive ? 6 : 5);
        assert.equal(a.life, own - Number(positive));
        assert.equal(tokens('Zombie').length, Number(positive));
        if (positive) {
          assert.equal(await roll(5), 5);
          assert.equal(a.life, own - 1);
        }
        break;
      }
      case 'Ninja Teen':
      case 'Rogue Class': {
        const ninja = name === 'Ninja Teen',
          src = perm(name),
          host = perm(),
          body = perm(),
          gift = top('Grizzly Bears', b);
        if (ninja) {
          await kill(body);
          assert.equal(b.life, life - 1);
        } else {
          await hit(host);
          zone(gift, 'exile');
          assert.ok(gift.faceDown && !offer(gift));
        }
        await activate(src);
        assert.ok(host.kw('menace'));
        assert.equal(host.power, ninja ? 3 : 2);
        if (positive) await activate(src);
        if (ninja) {
          host.attacking = b;
          g.phase = 'combat';
          g.step = 'blockers';
          g.combat = { attackers: [host], blockersDeclared: true };
          assert.equal(!!offer(body), positive);
          if (positive) {
            const row = offer(body);
            assert.equal(
              await g.castSpell(a, body, { from: row.from, alt: { ...row.alt, altCostStr: '{0}' } }),
              false
            );
            const bank = total(a);
            pick(host);
            await allowed(body);
            zone(host, 'hand');
            zone(body, 'battlefield');
            assert.equal(bank - total(a), 4);
            assert.equal(body.attacking, b);
            assert.ok(!body.def.altCosts?.some(cost => cost.oracleAlternativeId === 'v83-ninja-sneak'));
          }
        } else {
          assert.equal(!!offer(gift), positive);
          if (positive) {
            await allowed(gift);
            zone(gift, 'battlefield');
          }
        }
        break;
      }
      case 'Priority Boarding': {
        perm(name);
        const first = top('Grizzly Bears');
        yes(true);
        await roll(positive ? 3 : 2);
        zone(first, positive ? 'exile' : 'library');
        assert.equal(!!offer(first), positive);
        const other = top('Forest');
        await roll(20);
        zone(other, 'library');
        break;
      }
      case 'Psychic Battle': {
        perm(name);
        top('Serra Angel');
        top(positive ? 'Grizzly Bears' : 'Serra Angel', b);
        const bolt = put('Lightning Bolt', 'hand', b);
        drive(q => (q.type === 'chooseTargets' ? force(q, a) : q), b);
        drive(q => (q.type === 'chooseTargets' ? force(q, b) : q.type === 'chooseOption' ? force(q, 'yes') : q));
        await play(bolt, {}, b);
        assert.equal(a.life, positive ? own : own - 3);
        assert.equal(b.life, positive ? life - 3 : life);
        break;
      }
      case 'Season of the Witch': {
        const src = perm(name),
          idle = perm(),
          busy = perm();
        busy.meta._attackedTurn = idle.meta.v83CouldAttack = busy.meta.v83CouldAttack = g.turnNo;
        yes(positive);
        await fire('upkeep');
        zone(src, positive ? 'battlefield' : 'graveyard');
        assert.equal(a.life, positive ? own - 2 : own);
        await fire('endStep');
        zone(idle, positive ? 'graveyard' : 'battlefield');
        zone(busy, 'battlefield');
        break;
      }
      case "Serra's Hymn": {
        const src = perm(name),
          foe = creature();
        yes(true);
        await fire('upkeep');
        await fire('upkeep');
        assert.equal(counter(src, 'verse'), 2);
        targets(positive ? a : b);
        await activate(src);
        zone(src, 'graveyard');
        await g.damageBatch([{ src: foe, target: a, n: 3 }]);
        assert.equal(a.life, positive ? own - 1 : own - 3);
        break;
      }
      case 'Serum Powder': {
        for (const item of [
          'Island',
          'Island',
          'Forest',
          'Grizzly Bears',
          'Grizzly Bears',
          'Opt',
          'Opt',
          'Forest',
          'Island',
          'Island',
          'Grizzly Bears',
          'Opt',
          'Sol Ring',
        ])
          top(item);
        const src = top(name),
          rnd = g.rnd;
        g.rnd = () => 0.999999;
        yes(positive);
        try {
          await g.openingHand(a);
        } finally {
          g.rnd = rnd;
        }
        zone(src, positive ? 'exile' : 'hand');
        assert.equal(a.exile.length, positive ? 7 : 0);
        assert.equal(a.hand.length, 7);
        break;
      }
      case 'Snowfall': {
        perm(name);
        const island = perm(positive ? 'Snow-Covered Island' : 'Island');
        clear();
        drive(q => (q.type === 'chooseOption' ? force(q, positive ? '2' : '1') : q));
        assert.ok(await g.payMana(a, M.parseCost('{U}')));
        assert.ok(island.tapped);
        assert.equal(a.pool.U, positive ? 2 : 1);
        const cost = M.parseCost('{U}');
        assert.ok(!g.canPayMana(a, cost));
        g.v83CumulativePayment = true;
        assert.ok(g.canPayMana(a, cost));
        break;
      }
      case 'Sundial of the Infinite': {
        const src = perm(name);
        g.turnPlayer = b;
        assert.ok(!available(src));
        g.turnPlayer = a;
        const waiting = put('Grizzly Bears');
        if (positive) await announce(waiting);
        await activate(src);
        assert.ok(M.OracleTurnEndV80.pending(g) && src.tapped);
        zone(waiting, positive ? 'exile' : 'hand');
        break;
      }
      case 'The Book of Vile Darkness': {
        const src = perm(name),
          eye = perm('Eye of Vecna');
        await g.loseLife(a, positive ? 2 : 1);
        await fire('endStep');
        assert.equal(tokens('Zombie').length, Number(positive));
        assert.ok(!available(src));
        if (positive) {
          const hand = perm('Hand of Vecna');
          await activate(src);
          for (const c of [src, eye, hand]) zone(c, 'exile');
          assert.ok(tokens('God').some(t => t.name === 'Vecna' && t.power === 8 && t.kw('indestructible')));
        }
        break;
      }
      case "The Brothers' War": {
        const ally = perm(),
          other = creature(),
          src = await play();
        assert.equal(g.bf().filter(c => c.hasSub('Powerstone') && c.tapped).length, 2);
        targets([a, b]);
        await g.advanceSagas(a);
        await settle();
        assert.ok(ally.cur.mustAttack && other.cur.mustAttack);
        if (positive) perm('Sol Ring');
        targets(a, b);
        await g.advanceSagas(a);
        await settle();
        assert.equal(a.life, own - (positive ? 3 : 2));
        assert.equal(b.life, life - (positive ? 3 : 2));
        zone(src, 'graveyard');
        break;
      }
      case 'The Masamune': {
        const src = perm(name),
          host = perm();
        targets(host);
        await activate(src);
        assert.equal(src.attachedTo, host.iid);
        assert.ok(!host.kw('first strike'));
        if (positive) host.attacking = b;
        g.recalc();
        assert.equal(host.kw('first strike'), positive);
        assert.equal(!!host.cur.mustBeBlocked, positive);
        break;
      }
      case 'The Super Hero Civil War': {
        const victim = creature(),
          ally = perm();
        targets(positive ? [victim] : []);
        const src = await play();
        assert.equal(victim.ctrl === a, positive);
        await g.advanceSagas(a);
        await settle();
        assert.ok(ally.kw('vigilance'));
        assert.equal(ally.power, 3);
        await kill(src);
        assert.ok(victim.ctrl === b);
        break;
      }
      case 'The Tale of Tamiyo': {
        top('Forest');
        top('Grizzly Bears');
        const draw = top('Plains');
        top('Island');
        top(positive ? 'Swamp' : 'Sol Ring');
        await play();
        zone(draw, positive ? 'hand' : 'library');
        assert.equal(a.graveyard.length, positive ? 4 : 2);
        break;
      }
      case "Wizard's Spellbook": {
        const src = perm(name),
          spell = put('Lightning Bolt', 'graveyard', b);
        drive(q =>
          q.type === 'chooseTargets'
            ? force(q, q.candidates.includes(spell) ? spell : b)
            : q.type === 'chooseCards'
              ? force(q, q.from[0])
              : q
        );
        const bank = total(a),
          rnd = g.rnd;
        g.rnd = () => (positive ? 0.999 : 0);
        try {
          await activate(src);
        } finally {
          g.rnd = rnd;
        }
        zone(spell, 'exile');
        assert.equal(b.life, life - 3);
        assert.equal(bank - total(a), positive ? 0 : 1);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
