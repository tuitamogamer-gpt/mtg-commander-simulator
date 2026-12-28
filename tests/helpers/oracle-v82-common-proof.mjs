import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV82(M, entry, op, role, h) {
  if (op.kind !== 'creature-complete-v82') return null;
  for (const positive of [true, false]) {
    const {
      name,
      g,
      a,
      b,
      perm,
      put,
      dummy,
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
    const pick = (...cards) => drive(q => (q.type === 'chooseCards' ? force(q, ...cards) : q));
    const available = (source, p = a) => g.activatableList(p).some(r => r.card === source);
    const counter = (c, k = '+1/+1') => c.counters[k] || 0;
    const combat = (attackers, defender = b) => {
      g.turnPlayer = attackers[0]?.ctrl || a;
      g.phase = 'combat';
      g.step = 'attackers';
      g.combat = { attackers, defenders: new Map(), blockersDeclared: false };
      for (const c of attackers) c.attacking = defender;
    };
    const chooseX = n => drive(q => (q.type === 'chooseX' ? force(q, n) : q));
    const opponent = () => g.addPlayer('Third', { name: 'Third' }, b.controller, true);
    switch (name) {
      case 'Maddening Imp': {
        const src = perm(name),
          attacker = creature(),
          wall = perm(dummy('Keep', ['Creature'], { subtypes: ['Wall'] }), b);
        assert.ok(!available(src));
        g.turnPlayer = b;
        await activate(src);
        assert.ok(src.tapped && attacker.cur.mustAttack && !wall.cur.mustAttack);
        if (positive) attacker.meta._attackedTurn = g.turnNo;
        await fire('endStep', { player: b });
        zone(attacker, positive ? 'battlefield' : 'graveyard');
        zone(wall, 'battlefield');
        break;
      }
      case 'Magma Pummeler': {
        chooseX(4);
        const src = await play(),
          other = creature();
        assert.equal(counter(src), 4);
        targets(b);
        await g.damageBatch(
          positive
            ? [
                { src: other, target: src, n: 1 },
                { src: other, target: src, n: 2 },
              ]
            : [{ src: other, target: src, n: 7 }]
        );
        await settle();
        assert.equal(b.life, life - (positive ? 3 : 4));
        zone(src, positive ? 'battlefield' : 'graveyard');
        if (positive) {
          assert.equal(counter(src), 1);
          assert.equal(src.damage, 0);
        }
        break;
      }
      case 'Magnanimous Magistrate': {
        const src = await play(),
          victim = perm();
        assert.equal(counter(src, 'reprieve'), 5);
        yes(positive);
        await kill(victim);
        zone(victim, positive ? 'battlefield' : 'graveyard');
        assert.equal(counter(src, 'reprieve'), positive ? 3 : 5);
        break;
      }
      case 'Meandering Towershell': {
        const src = perm(name);
        combat([src]);
        await attack(src);
        zone(src, 'exile');
        if (!positive) {
          await g.move(src, 'hand');
          await g.move(src, 'exile');
        }
        combat([]);
        await fire('declareAttackersStepV82');
        zone(src, 'exile');
        a.turnsStarted++;
        g.turnNo++;
        await fire('declareAttackersStepV82');
        zone(src, positive ? 'battlefield' : 'exile');
        if (positive) assert.ok(src.tapped && src.attacking === b && g.combat.attackers.includes(src));
        break;
      }
      case 'Menacing Ogre': {
        chooseX(3);
        drive(q => (q.type === 'chooseX' ? force(q, positive ? 3 : 5) : q), b);
        const src = await play();
        assert.equal(a.life, positive ? own - 3 : own);
        assert.equal(b.life, life - (positive ? 3 : 5));
        assert.equal(counter(src), positive ? 2 : 0);
        break;
      }
      case 'Mercenaries': {
        const src = perm(name),
          other = perm();
        const bank = total(b);
        await activate(src, undefined, b);
        assert.equal(total(b), bank - 3);
        await g.damageBatch([{ src: positive ? src : other, target: b, n: 2 }]);
        assert.equal(b.life, positive ? life : life - 2);
        await g.damageBatch([{ src, target: b, n: 2 }]);
        assert.equal(b.life, life - 2);
        break;
      }
      case 'Mirror-Shield Hoplite': {
        perm(name);
        const target = perm();
        drive(q => (q.type === 'chooseTargets' ? force(q, target) : q.type === 'chooseOption' ? force(q, 'no') : q));
        await play(put('Consuming Aetherborn'));
        assert.equal(counter(target), 2);
        assert.ok(target.kw('lifelink'));
        if (positive) g.turnNo++;
        await play(put('Consuming Aetherborn'));
        assert.equal(counter(target), positive ? 4 : 3);
        break;
      }
      case 'Mossbridge Troll': {
        const src = perm(name),
          power = src.power;
        const team = Array.from({ length: positive ? 5 : 4 }, () => perm());
        assert.equal(available(src), positive);
        if (positive) {
          pick(...team);
          await activate(src);
          assert.equal(src.power, power + 20);
          assert.ok(team.every(c => c.tapped));
        }
        await kill(src);
        zone(src, 'battlefield');
        assert.ok(src.tapped);
        break;
      }
      case 'Obsidian Charmaw': {
        const land = perm(positive ? 'Wastes' : 'Forest', b),
          c = put(name);
        const cost = g.spellCost(a, c, {});
        assert.equal(cost.generic, positive ? 2 : 3);
        const bank = total(a);
        await play(c);
        assert.equal(bank - total(a), positive ? 4 : 5);
        zone(land, 'battlefield');
        break;
      }
      case 'Ochre Jelly': {
        chooseX(positive ? 5 : 1);
        const src = await play();
        assert.equal(counter(src), positive ? 5 : 1);
        await kill(src);
        assert.equal(g.creatures(a).length, 0);
        await fire('endStep');
        const copies = g.creatures(a).filter(c => c.isToken && c.name === name);
        assert.equal(copies.length, positive ? 1 : 0);
        if (positive) assert.equal(counter(copies[0]), 2);
        break;
      }
      case 'Oracle of Dust': {
        const src = perm(name),
          mine = put('Island', 'exile'),
          discard = put('Swamp'),
          gift = top('Forest');
        assert.ok(!available(src));
        const other = put(positive ? 'Grizzly Bears' : 'Plains', 'exile', b);
        drive(q => (q.type === 'chooseCards' ? force(q, q.from.includes(other) ? other : discard) : q));
        await activate(src);
        zone(mine, 'exile');
        zone(other, 'graveyard');
        zone(discard, 'graveyard');
        zone(gift, 'hand');
        break;
      }
      case 'Perplexing Chimera': {
        const src = perm(name),
          spell = put('Grizzly Bears', 'hand', b);
        g.turnPlayer = b;
        yes(positive);
        await play(spell, {}, b);
        assert.equal(spell.ctrl === a, positive);
        assert.equal(src.ctrl === b, positive);
        assert.ok(src.owner === a && spell.owner === b);
        break;
      }
      case 'Persistent Marshstalker': {
        const src = put(name, 'graveyard'),
          rat = perm(dummy('Rat', ['Creature'], { subtypes: ['Rat'] }));
        for (let i = 0; i < (positive ? 6 : 5); i++) put('Island', 'graveyard');
        combat([rat]);
        yes(true);
        const bank = total(a);
        await fire('attackersDeclared', { player: a, attackers: [rat] });
        zone(src, positive ? 'battlefield' : 'graveyard');
        assert.equal(bank - total(a), positive ? 3 : 0);
        if (positive) assert.ok(src.tapped && src.attacking === b && g.combat.attackers.includes(src));
        break;
      }
      case 'Portal Manipulator': {
        const third = opponent(),
          one = creature(),
          two = creature();
        combat([one, two], a);
        if (!positive) g.step = 'blockers';
        targets(third, one);
        await play();
        assert.equal(one.attacking === third, positive);
        assert.ok(two.attacking === a);
        break;
      }
      case 'Proud Wildbonder': {
        const src = perm(name),
          attacker = perm(dummy('Crusher', ['Creature'], { kws: ['trample'] }), positive ? a : b);
        assert.ok(src.cur.mayAssignUnblocked);
        assert.equal(!!attacker.cur.mayAssignUnblocked, positive);
        await kill(src);
        assert.ok(!attacker.cur.mayAssignUnblocked && attacker.kw('trample'));
        break;
      }
      case 'Pulmonic Sliver': {
        perm(name);
        const body = perm(dummy('Drone', ['Creature'], { subtypes: ['Sliver'] }));
        assert.ok(body.kw('flying'));
        yes(positive);
        await kill(body);
        zone(body, positive ? 'library' : 'graveyard');
        if (positive) assert.ok(a.library.at(-1) === body);
        break;
      }
      case 'Robber of the Rich': {
        const src = perm(name),
          gift = top('Grizzly Bears', b);
        put('Island', 'hand', b);
        if (!positive) put('Island');
        await attack(src);
        zone(gift, positive ? 'exile' : 'library');
        if (positive) {
          assert.ok(offer(gift));
          g.turnNo++;
          assert.ok(!offer(gift));
          await attack(src);
          await allowed(gift);
          zone(gift, 'battlefield');
          assert.ok(gift.ctrl === a);
        }
        break;
      }
      case 'Rohirrim Chargers': {
        const src = perm(name),
          host = positive ? src : perm(),
          equipment = top('Lightning Greaves'),
          land = top('Swamp');
        await M.OracleV8Exert.exert(g, a, host);
        await settle();
        zone(equipment, 'battlefield');
        assert.equal(equipment.attachedTo, host.iid);
        assert.ok(a.library[0] === land);
        break;
      }
      case 'Ruthless Technomancer': {
        const body = perm();
        pick(...(positive ? [body] : []));
        const src = await play(),
          gold = g.bf().filter(c => c.hasSub('Treasure'));
        assert.equal(gold.length, positive ? 2 : 0);
        zone(body, positive ? 'graveyard' : 'battlefield');
        if (positive) {
          drive(q =>
            q.type === 'chooseTargets'
              ? force(q, body)
              : q.type === 'chooseCards'
                ? force(q, ...gold)
                : q.type === 'chooseX'
                  ? force(q, 2)
                  : q
          );
          await activate(src);
          zone(body, 'battlefield');
          assert.ok(gold.every(t => t.zone !== 'battlefield'));
        } else assert.ok(!available(src));
        break;
      }
      case 'Rysorian Badger':
      case 'Stromgald Spy': {
        const src = perm(name),
          cards = [put('Grizzly Bears', 'graveyard', b), put('Serra Angel', 'graveyard', b)];
        const hand = put('Forest', 'hand', b);
        combat([src]);
        g.step = 'blockers';
        g.combat.blockersDeclared = true;
        drive(q =>
          q.type === 'chooseTargets'
            ? force(q, ...cards)
            : q.type === 'chooseOption'
              ? force(q, positive ? 'yes' : 'no')
              : q
        );
        await fire('blockersDeclared', { player: a, attackers: [src] });
        if (name === 'Rysorian Badger') {
          for (const c of cards) zone(c, positive ? 'exile' : 'graveyard');
          assert.equal(a.life, own + (positive ? 2 : 0));
        } else assert.equal(g.revealedHandCardsV17().includes(hand), positive);
        const n = src.power;
        await g.combatDamage(a, 'normal');
        await settle();
        assert.equal(b.life, positive ? life : life - n);
        await kill(src);
        assert.ok(!g.revealedHandCardsV17().includes(hand));
        break;
      }
      case 'Savior of Ollenbock': {
        const src = perm(name),
          ally = perm('Serra Angel'),
          target = positive ? creature() : put('Grizzly Bears', 'graveyard', b);
        combat([src, ally]);
        targets(target);
        await fire('attackersDeclared', { player: a, attackers: [src, ally] });
        assert.equal(counter(src), 1);
        zone(target, 'exile');
        await kill(src);
        zone(target, 'battlefield');
        assert.ok(target.ctrl === b);
        break;
      }
      case 'Simic Manipulator': {
        const src = perm(name),
          target = creature();
        g.addCounters(src, '+1/+1', positive ? 2 : 1, false, a);
        if (positive) {
          drive(q => (q.type === 'chooseX' ? force(q, 2) : q.type === 'chooseTargets' ? force(q, target) : q));
          await activate(src);
          assert.ok(src.tapped && target.ctrl === a);
          assert.equal(counter(src), 0);
        } else {
          const row = g.activatableList(a).find(r => r.card === src);
          if (row) {
            drive(q => {
              if (q.type === 'chooseTargets') assert.ok(!q.candidates.includes(target));
              return q;
            });
            await g.activateAbility(a, row);
            await settle();
          }
          assert.ok(target.ctrl === b);
        }
        break;
      }
      case 'Sphinx Ambassador': {
        const src = perm(name),
          selected = top('Grizzly Bears', b);
        drive(q => (q.type === 'chooseCards' ? force(q, selected) : q.type === 'chooseOption' ? force(q, 'yes') : q));
        drive(q => (q.aiHint?.kind === 'cardName' ? force(q, positive ? 'Island' : selected.name) : q), b);
        await hit(src);
        zone(selected, positive ? 'battlefield' : 'library');
        assert.equal(selected.ctrl === a, positive);
        assert.ok(selected.owner === b);
        break;
      }
      case 'Spinerock Tyrant': {
        perm(name);
        const target = perm(dummy('Colossus', ['Creature'], { toughness: 10 }), b);
        drive(q =>
          q.type === 'chooseTargets'
            ? force(q, target)
            : q.type === 'chooseOption'
              ? force(q, positive ? 'yes' : 'no')
              : q
        );
        await play(put('Lightning Bolt'));
        assert.equal(counter(target, '-1/-1'), positive ? 6 : 0);
        assert.equal(target.damage, positive ? 0 : 3);
        break;
      }
      case 'Suppressor Skyguard': {
        perm(name);
        const third = opponent(),
          one = creature(),
          two = creature();
        combat([one, two], a);
        if (!positive) two.attacking = third;
        await fire('attackersDeclared', { player: b, attackers: [one, two] });
        await g.damageBatch([{ src: one, target: a, n: 2 }], { combat: true });
        assert.equal(a.life, positive ? own : own - 2);
        await g.damageBatch([{ src: two, target: a, n: 1 }]);
        assert.equal(a.life, positive ? own - 1 : own - 3);
        break;
      }
      case 'Templar Knight': {
        const team = Array.from({ length: 5 }, () => perm(name)),
          prize = top('The One Ring');
        combat(positive ? team : team.slice(1));
        assert.equal(available(team[0]), positive);
        if (positive) {
          drive(q => (q.type === 'chooseCards' ? force(q, ...(q.from.includes(prize) ? [prize] : team)) : q));
          await activate(team[0]);
          assert.ok(team.every(c => c.tapped));
          zone(prize, 'battlefield');
        } else zone(prize, 'library');
        break;
      }
      case 'Tranquil Frillback': {
        const rock = perm('Sol Ring', b),
          grave = put('Island', 'graveyard', b);
        drive(q => {
          if (q.type === 'chooseX') return force(q, positive ? 3 : 0);
          if (q.type === 'chooseTargets') return force(q, q.candidates.includes(b) ? b : rock);
          if (q.type === 'chooseOption')
            return force(
              q,
              q.options.find(
                o => o.label.includes('Destroy') && o.label.includes('Exile') && o.label.includes('Gain')
              ).key
            );
          return q;
        });
        await play();
        zone(rock, positive ? 'exile' : 'battlefield');
        zone(grave, positive ? 'exile' : 'graveyard');
        assert.equal(a.life, own + (positive ? 4 : 0));
        break;
      }
      case 'Vengeful Pharaoh': {
        const src = put(name, 'graveyard'),
          attacker = creature();
        combat([attacker], a);
        targets(attacker);
        await g.damageBatch([{ src: attacker, target: a, n: 2 }], { combat: positive });
        await settle();
        zone(src, positive ? 'library' : 'graveyard');
        if (positive) assert.ok(a.library.at(-1) === src);
        zone(attacker, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Vizkopa Confessor': {
        const selected = put('Island', 'hand', b),
          other = put('Plains', 'hand', b);
        drive(q =>
          q.type === 'chooseX' ? force(q, positive ? 2 : 0) : q.type === 'chooseCards' ? force(q, selected) : q
        );
        await play();
        zone(selected, positive ? 'exile' : 'hand');
        zone(other, 'hand');
        assert.equal(a.life, positive ? own - 2 : own);
        break;
      }
      case 'Volatile Stormdrake': {
        const target = creature();
        yes(positive);
        const src = await play();
        assert.ok(src.ctrl === b);
        zone(target, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.ok(target.ctrl === a);
        assert.equal(M.OracleV8Energy.count(a), positive ? 2 : 4);
        break;
      }
      case 'Whispering Specter': {
        const src = perm(name);
        b.poison = 1;
        for (let i = 0; i < 4; i++) put('Island', 'hand', b);
        yes(positive);
        await hit(src, 1);
        zone(src, positive ? 'graveyard' : 'battlefield');
        assert.equal(b.poison, 2);
        assert.equal(b.hand.length, positive ? 2 : 4);
        break;
      }
      case "Ziatora's Envoy": {
        const src = perm(name),
          gift = top('Grizzly Bears'),
          bank = total(a);
        pick(gift);
        await hit(src, positive ? 2 : 1);
        zone(gift, positive ? 'battlefield' : 'hand');
        assert.equal(total(a), bank);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
