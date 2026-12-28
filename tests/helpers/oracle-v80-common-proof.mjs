import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV80(M, entry, op, role, h) {
  const v80 = e => e.action === 'spell-effects-v80';
  const more =
    (op.kind === 'mechanic-devoid' && entry.raw.name === 'Processor Assault') ||
    (op.kind === 'mechanic-optional-cost-v14' &&
      ['Ruinous Waterbending', 'Spirit Water Revival'].includes(entry.raw.name));
  if (
    !more &&
    op.kind !== 'spell-rules-v80' &&
    !op.effects?.some(v80) &&
    !op.modes?.some(m => m.body?.effects?.some(v80))
  )
    return null;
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
    } = scenario(M, entry, role, h);
    for (const p of [a, b]) h.fund(p, 3);
    const src = put(name),
      own = a.life,
      life = b.life,
      bank = total(a);
    const large = (q = b) => perm(dummy('Durable', ['Creature'], { toughness: 14 }), q);
    const xTarget = (x, ...set) =>
      drive(q => (q.type === 'chooseX' ? force(q, x) : q.type === 'chooseTargets' ? force(q, ...set) : q));
    const opposingSpell = async () => {
      const spell = put('Lightning Bolt', 'hand', b);
      drive(q => (q.type === 'chooseTargets' ? force(q, a) : q), b);
      return announce(spell, {}, b);
    };
    const combat = async (player, attacker, guard) => {
      g.turnPlayer = player;
      g.phase = 'combat';
      g.step = guard ? 'blockers' : 'attackers';
      g.combat = { attackers: [attacker], blockersDeclared: !!guard };
      attacker.attacking = player === a ? b : a;
      attacker.meta._attackedTurn = g.turnNo;
      if (guard) {
        guard.blocking = attacker.iid;
        attacker.wasBlocked = true;
        attacker.blockedBy.push(guard);
        await fire('becomesBlockedByCreature', { attacker, blocker: guard, blockers: attacker.blockedBy });
      }
      g.recalc();
    };
    switch (name) {
      case "Alchemist's Gambit": {
        await allowed(src, a, row => !!row.alt?.oracleCleaveV10 === positive);
        zone(src, 'exile');
        assert.equal(g.extraTurns.length, 1);
        const turn = g.extraTurns[0];
        assert.ok(turn.player === a && turn.options.unpreventableV80);
        assert.equal(turn.options.lose, !positive);
        assert.equal(bank - total(a), positive ? 7 : 3);
        break;
      }
      case "Day's Undoing":
      case 'Time Stop':
      case 'Ultima':
      case 'Discontinuity':
      case 'Glorious End':
      case "Hurkyl's Final Meditation": {
        const creature = large(),
          rock = perm('Sol Ring'),
          land = perm('Island'),
          trash = put('Swamp', 'graveyard', b);
        const instant = src.is('Instant');
        if (instant && !positive) g.turnPlayer = b;
        const waiting = instant && positive ? await opposingSpell() : null;
        if (name === "Day's Undoing") put('Plains', positive ? 'hand' : 'graveyard');
        const so = await announce(src);
        if (name === 'Discontinuity') assert.equal(bank - total(a), positive ? 2 : 6);
        if (name === "Hurkyl's Final Meditation") assert.equal(bank - total(a), positive ? 7 : 10);
        await settle();
        assert.ok(M.OracleTurnEndV80.pending(g) && so.exiledByTurnEndV80);
        zone(src, 'exile');
        zone(land, 'battlefield');
        if (waiting) {
          zone(waiting.card, 'exile');
          assert.equal(a.life, own);
        }
        if (name === "Day's Undoing") {
          for (const p of [a, b]) {
            assert.equal(p.hand.length, 7);
            assert.equal(p.graveyard.length, 0);
          }
          assert.ok(['hand', 'library'].includes(trash.zone));
        }
        const destination =
          name === 'Ultima' ? 'graveyard' : name === "Hurkyl's Final Meditation" ? 'hand' : 'battlefield';
        zone(rock, destination);
        zone(creature, destination);
        if (name === 'Glorious End') {
          await g.runCleanupPhaseV80(g.turnPlayer);
          g.turnNo++;
          await fire('endStep', { player: b });
          assert.ok(!a.lost);
          await fire('endStep');
          assert.ok(a.lost);
        }
        break;
      }
      case 'Backdraft': {
        const target = large(a),
          spell = put('Lava Axe', 'hand', b);
        if (positive) {
          g.turnPlayer = b;
          drive(q => (q.type === 'chooseTargets' ? force(q, a) : q), b);
          await play(spell, {}, b);
          assert.equal(a.life, own - 5);
        }
        await play(src);
        zone(src, 'graveyard');
        assert.equal(b.life, positive ? life - 2 : life);
        assert.equal(target.damage, 0);
        break;
      }
      case 'Courageous Resolve': {
        const friend = perm(),
          foe = large(),
          draw = top('Island');
        a.life = positive ? 5 : 6;
        xTarget(0, ...(positive ? [friend] : []));
        await play(src);
        zone(draw, 'hand');
        await g.damageBatch([{ src: foe, target: friend, n: 1 }]);
        assert.equal(friend.damage, positive ? 0 : 1);
        assert.equal(g.canPayLife(a, 1), !positive);
        await g.loseLife(a, 1);
        assert.equal(a.life, 5);
        break;
      }
      case 'Explosive Singularity': {
        const helper = perm(),
          target = large();
        drive(q =>
          q.type === 'chooseTargets'
            ? force(q, positive ? target : b)
            : q.type === 'chooseCards'
              ? force(q, ...(positive ? [helper] : []))
              : q
        );
        await play(src);
        assert.equal(helper.tapped, positive);
        assert.equal(bank - total(a), positive ? 9 : 10);
        assert.equal(target.damage, positive ? 10 : 0);
        assert.equal(b.life, positive ? life : life - 10);
        break;
      }
      case 'Molten Exhale': {
        const dragon = perm(dummy('Drake', ['Creature'], { subtypes: ['Dragon'] })),
          target = large();
        if (positive) g.turnPlayer = b;
        targets(target);
        await allowed(src, a, row => !!row.alt?.oracleOptionalCostV14 === positive);
        assert.equal(target.damage, 4);
        zone(dragon, 'battlefield');
        break;
      }
      case 'Processor Assault': {
        const target = large(),
          mine = put('Island', 'exile');
        assert.equal(src.colors.length, 0);
        assert.ok(!offer(src));
        const other = put(positive ? 'Forest' : 'Grizzly Bears', 'exile', b);
        targets(target);
        assert.ok(offer(src));
        await announce(src);
        assert.equal(src.colors.length, 0);
        await settle();
        assert.equal(src.colors.length, 0);
        zone(other, 'graveyard');
        zone(mine, 'exile');
        assert.equal(target.damage, 5);
        break;
      }
      case 'Inside Information': {
        const stolen = top('Grizzly Bears', b),
          land = top('Forest', b);
        xTarget(2, b);
        await play(src);
        zone(stolen, 'exile');
        zone(land, 'exile');
        assert.ok(offer(stolen));
        assert.equal(bank - total(a), 4);
        if (positive) {
          await allowed(stolen);
          zone(stolen, 'battlefield');
          assert.ok(stolen.ctrl === a && stolen.owner === b);
          assert.equal(a.life, own - 2);
          assert.equal(bank - total(a), 4);
          await play(land);
          zone(land, 'battlefield');
        } else {
          g.turnNo++;
          assert.ok(!offer(stolen));
          assert.equal(a.life, own);
        }
        break;
      }
      case 'Spirit Water Revival':
      case 'Ruinous Waterbending': {
        const old = put('Plains', 'graveyard'),
          weak = perm(),
          other = large();
        await allowed(src, a, row => !!row.alt?.oracleOptionalCostV14 === positive);
        if (name === 'Spirit Water Revival') {
          zone(src, 'exile');
          assert.equal(a.hand.length, positive ? 7 : 2);
          assert.equal(old.zone !== 'graveyard', positive);
          assert.equal(
            a.emblems.some(e => e.oracleNoHandLimitV20),
            positive
          );
          assert.equal(bank - total(a), positive ? 9 : 3);
        } else {
          zone(weak, 'graveyard');
          assert.equal(other.toughness, 12);
          assert.equal(a.life, own + Number(positive));
          assert.equal(bank - total(a), positive ? 7 : 3);
        }
        break;
      }
      case "Waterbender's Restoration":
      case 'Foggy Swamp Visions':
      case 'Crashing Wave': {
        const fog = name === 'Foggy Swamp Visions',
          wave = name === 'Crashing Wave';
        const target = fog ? put('Grizzly Bears', 'graveyard', b) : perm('Grizzly Bears', wave ? b : a);
        const second = fog ? put('Grizzly Bears', 'graveyard') : perm('Grizzly Bears', wave ? b : a);
        const set = positive ? [target, second] : [target];
        drive(q =>
          q.type === 'chooseX'
            ? force(q, q.allocation ? 3 : set.length)
            : q.type === 'chooseTargets'
              ? force(q, ...set)
              : q.type === 'chooseCards'
                ? force(q, target)
                : q
        );
        await play(src);
        assert.equal(bank - total(a), M.mv(src.def.cost) + set.length);
        if (wave) {
          assert.ok(target.tapped);
          assert.equal(second.tapped, positive);
          assert.equal(target.counters.stun, 3);
          g.untap(target);
          assert.ok(target.tapped);
          assert.equal(target.counters.stun, 2);
        } else {
          for (const card of set) zone(card, 'exile');
          if (fog) {
            const tokens = g.creatures(a).filter(c => c.isToken && c.name === target.name);
            assert.equal(tokens.length, set.length);
            await fire('endStep', { player: b });
            assert.ok(tokens.every(c => c.zone === 'battlefield'));
            await fire('endStep');
            assert.ok(tokens.every(c => c.zone !== 'battlefield'));
          } else {
            if (positive) await g.move(second, 'hand');
            await fire('endStep', { player: b });
            zone(target, 'battlefield');
            zone(second, positive ? 'hand' : 'battlefield');
          }
        }
        break;
      }
      case 'False Orders':
      case 'Glyph of Delusion':
      case 'Glyph of Reincarnation': {
        const old = perm(),
          other = perm(),
          wall = perm(dummy('Bastion', ['Creature'], { subtypes: ['Wall'] }), b);
        if (name !== 'Glyph of Delusion') assert.ok(!offer(src));
        await combat(a, old, wall);
        if (name === 'False Orders') {
          other.attacking = b;
          g.combat.attackers.push(other);
          drive(q =>
            q.type === 'chooseTargets'
              ? force(q, wall)
              : q.type === 'chooseCards'
                ? force(q, ...(positive ? [other] : []))
                : q
          );
          await allowed(src);
          assert.ok(!old.wasBlocked && !old.blockedBy.length);
          assert.equal(other.blockedBy.includes(wall), positive);
          assert.equal(!!other.wasBlocked, positive);
        } else if (name === 'Glyph of Reincarnation') {
          const replacement = put('Grizzly Bears', 'graveyard');
          g.phase = 'main2';
          g.step = 'main';
          g.combat = null;
          drive(q =>
            q.type === 'chooseTargets'
              ? force(q, wall)
              : q.type === 'chooseCards'
                ? force(q, positive ? replacement : old)
                : q
          );
          await allowed(src);
          zone(old, positive ? 'graveyard' : 'battlefield');
          zone(replacement, positive ? 'battlefield' : 'graveyard');
          zone(other, 'battlefield');
          zone(wall, 'battlefield');
        } else {
          targets(wall, old);
          await announce(src);
          if (!positive) {
            await g.move(old, 'hand');
            await g.putPermanentOntoBattlefield(old, a);
          }
          await settle();
          assert.equal(old.counters.glyph || 0, positive ? old.power : 0);
          if (positive) {
            assert.ok(old.cur.cantUntap);
            await fire('upkeep');
            assert.equal(old.counters.glyph, 1);
            await fire('upkeep');
            assert.ok(!old.cur.cantUntap && !old.counters.glyph);
          }
        }
        break;
      }
      case "Duelist's Flame": {
        const attacker = perm(),
          blocker = large(),
          gift = top('Grizzly Bears');
        await combat(a, attacker, blocker);
        const x = positive ? 3 : 1;
        xTarget(x, attacker);
        await play(src);
        assert.equal(attacker.power, 2 + x);
        assert.ok(attacker.kw('trample'));
        drive(q =>
          q.type === 'chooseCards'
            ? force(q, ...(positive ? [gift] : []))
            : q.type === 'chooseOption'
              ? force(q, 'yes')
              : q
        );
        await hit(attacker, 2);
        zone(gift, positive ? 'battlefield' : 'library');
        if (!positive) assert.ok(a.library.slice(0, 2).includes(gift));
        break;
      }
      case "Gale's Redirection":
      case "Wyll's Reversal":
      case 'Redirect Lightning':
      case "Chef's Kiss": {
        const spell = await opposingSpell();
        if (name === "Wyll's Reversal" && positive) large(a);
        drive(q =>
          q.type === 'chooseTargets'
            ? force(q, q.candidates.includes(spell) ? spell : b)
            : q.type === 'chooseOption' && q.options.some(o => o.key === 'life')
              ? force(q, positive ? 'life' : 'mana')
              : q.type === 'chooseOption' && q.options.some(o => o.key === 'yes')
                ? force(q, 'yes')
                : q
        );
        await announce(src);
        const random = g.rnd;
        if (name !== "Chef's Kiss") g.rnd = () => (positive ? 0.99 : 0);
        try {
          await g.resolveTop();
        } finally {
          g.rnd = random;
        }
        if (name === "Gale's Redirection") {
          zone(spell.card, 'exile');
          const before = total(a);
          await allowed(spell.card);
          assert.equal(before - total(a), positive ? 0 : 1);
          zone(spell.card, 'graveyard');
          assert.equal(b.life, life - 3);
          break;
        }
        const copy = name === "Chef's Kiss" || (name === "Wyll's Reversal" && positive);
        assert.equal(g.stack.length, copy ? 2 : 1);
        if (name === "Chef's Kiss") assert.ok(g.stack.every(obj => obj.ctrl === a));
        if (name === 'Redirect Lightning') {
          assert.equal(a.life, own - (positive ? 5 : 0));
          assert.equal(bank - total(a), positive ? 1 : 3);
        }
        assert.ok(g.stack.every(obj => obj.targets.flat().includes(b)));
        await settle();
        assert.equal(b.life, life - (copy ? 6 : 3));
        zone(spell.card, 'graveyard');
        break;
      }
      case "Michelangelo's Technique": {
        const first = top('Grizzly Bears'),
          second = top('Serra Angel'),
          large = top(dummy('Titan', ['Creature'], { cost: '{7}' }));
        const third = top('Grizzly Bears');
        const sequence = positive ? [first, third] : [second];
        drive(q => {
          if (q.type !== 'chooseCards') return q;
          assert.ok(!q.from.includes(large));
          if (sequence[0] === third) assert.ok(!q.from.includes(second));
          return force(q, sequence.shift());
        });
        await play(src);
        zone(large, 'library');
        assert.ok(a.library.slice(0, 7).includes(large));
        zone(second, positive ? 'library' : 'battlefield');
        for (const card of [first, third]) zone(card, positive ? 'battlefield' : 'library');
        break;
      }
      case 'Say Its Name': {
        const gift = top('Grizzly Bears');
        top('Island');
        top('Swamp');
        drive(q => (q.type === 'chooseCards' ? force(q, ...(positive ? [gift] : [])) : q));
        await play(src);
        zone(gift, positive ? 'hand' : 'graveyard');
        zone(src, 'graveyard');
        const other = put(name, 'graveyard');
        assert.ok(!g.activatableList(a).some(row => row.card === src));
        const third = put(name, 'graveyard'),
          monster = put('Altanak, the Thrice-Called', positive ? 'hand' : 'graveyard');
        drive(q =>
          q.aiHint?.kind === 'oracleSearchScopes'
            ? force(q, q.options.find(o => o.label === monster.zone).key)
            : q.type === 'chooseCards' && q.from.includes(monster)
              ? force(q, monster)
              : q
        );
        await activate(src);
        for (const card of [src, other, third]) zone(card, 'exile');
        zone(monster, 'battlefield');
        break;
      }
      case 'Season of the Bold': {
        const cards = [top('Grizzly Bears'), top('Island')],
          target = large();
        drive(q => {
          if (q.type === 'chooseTargets') return force(q, target);
          if (q.type !== 'chooseOption' && q.type !== 'chooseMulti') return q;
          const mode = q.options.find(o =>
            o.label.includes(positive ? '1 exile pairs; 1 cast triggers' : '5 tapped Treasure')
          );
          assert.ok(mode, q.options.map(o => o.label).join(', '));
          return force(q, mode.key);
        });
        await play(src);
        const gold = g.bf().filter(c => c.hasSub('Treasure') && c.tapped);
        assert.equal(gold.length, positive ? 0 : 5);
        for (const c of cards) zone(c, positive ? 'exile' : 'library');
        if (positive) {
          await allowed(cards[0]);
          assert.equal(target.damage, 2);
          zone(cards[0], 'battlefield');
        }
        break;
      }
      case "Siren's Call": {
        const passed = large(),
          attacker = large(),
          wall = perm(dummy('Fort', ['Creature'], { subtypes: ['Wall'] }), b);
        assert.ok(!offer(src));
        g.turnPlayer = b;
        await allowed(src);
        assert.ok(g.untilEffects.some(e => e.kind === 'mustAttack' && e.who === b));
        const late = large();
        attacker.meta._attackedTurn = g.turnNo;
        if (!positive) await g.move(passed, 'hand');
        await fire('endStep', { player: b });
        zone(passed, positive ? 'graveyard' : 'hand');
        for (const c of [attacker, wall, late]) zone(c, 'battlefield');
        break;
      }
      case 'Soul Burn': {
        const target = perm('Grizzly Bears', b);
        for (const k of Object.keys(a.pool)) a.pool[k] = 0;
        a.pool[positive ? 'B' : 'R'] = 6;
        if (!positive) a.pool.B = 1;
        xTarget(3, positive ? target : b);
        await play(src);
        assert.equal(a.life, positive ? own + 2 : own);
        assert.equal(b.life, positive ? life : life - 3);
        zone(target, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case "Winter's Chill": {
        const target = large(),
          second = large();
        assert.ok(!offer(src));
        await combat(b, target);
        second.attacking = a;
        g.combat.attackers.push(second);
        perm('Snow-Covered Island');
        perm('Snow-Covered Island');
        xTarget(2, target, second);
        const pay = [positive ? '1' : '2', '0'];
        drive(q => (q.type === 'chooseOption' ? force(q, pay.shift()) : q), b);
        await allowed(src);
        await g.damageBatch([{ src: target, target: a, n: 2 }], { combat: true });
        assert.equal(a.life, positive ? own : own - 2);
        await fire('endCombat', { player: b });
        zone(target, 'battlefield');
        zone(second, 'graveyard');
        break;
      }
      case 'World at War': {
        const marched = perm(),
          other = perm();
        await g.emitMainPhase(a);
        await play(src);
        zone(src, 'exile');
        assert.ok(!g._additionalPhases?.length);
        marched.meta._attackedTurn = g.turnNo;
        g.tap(marched);
        g.tap(other);
        g.phase = 'main2';
        await g.emitMainPhase(a);
        assert.equal(g._additionalPhases.length, 2);
        const [combat] = g._additionalPhases;
        g._oracleCurrentAdditionalPhaseV80 = positive ? combat : null;
        await fire('beginCombat');
        assert.equal(marched.tapped, !positive);
        assert.ok(other.tapped);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
