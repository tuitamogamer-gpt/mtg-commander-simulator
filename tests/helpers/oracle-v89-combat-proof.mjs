import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV89Combat(M, entry, op, role, h) {
  if (op.kind !== 'creature-rule-v89') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Timber Wolves':
      case 'Kjeldoran Warrior':
      case 'Kjeldoran Skyknight':
      case 'Pikemen':
      case 'Noble Elephant':
      case 'Camel':
      case 'Icatian Skirmishers':
      case "Urza's Engine": {
        const { g, a, b, perm, dummy, play, choices, activate, attack, creature } = start();

        const s = await play(),
          ally = perm(),
          foe = creature();
        if (name === "Urza's Engine") {
          assert.ok(!s.kw('banding'));
          await activate(s, r => r.idx === 0);
        }
        assert.ok(s.kw('banding'));
        assert.ok(M.OracleBandingV89.groupLegal([s, ally]));
        assert.ok(!M.OracleBandingV89.groupLegal([s, ally, perm()]));
        if (name === 'Kjeldoran Skyknight') assert.ok(s.kw('flying') && s.kw('first strike'));
        if (name === 'Pikemen') assert.ok(s.kw('first strike'));
        if (name === 'Noble Elephant') assert.ok(s.kw('trample'));
        const attackers = [s, ally];
        s.attacking = b;
        ally.attacking = b;
        g.combat = { attackers };
        g.phase = 'combat';
        choices({ may: positive, cards: [ally] });
        await M.OracleBandingV89.declare(g, a, attackers);
        assert.equal(M.OracleBandingV89.groups(g, s).includes(ally), positive);
        if (name === 'Icatian Skirmishers') {
          await attack(s);
          assert.equal(ally.kw('first strike'), positive);
        }
        if (name === "Urza's Engine") {
          await activate(s, r => r.idx === 1);
          assert.equal(ally.kw('trample'), positive);
        }
        if (name === 'Camel') {
          const desert = perm(dummy('Dunes', ['Land'], { subtypes: ['Desert'] }), b);
          await g.damageBatch([{ src: desert, target: ally, n: 1 }]);
          assert.equal(ally.damage, +!positive);
        }
        s.blockedBy = [foe];
        M.OracleBandingV89.expandBlocks(g, attackers);
        assert.equal(ally.blockedBy.includes(foe), positive);
        break;
      }
      case 'Master of the Hunt': {
        const { perm, play, activate, tokens } = start();

        const s = await play();
        await activate(s);
        await activate(s);
        const pair = tokens('Wolf');
        assert.equal(pair.length, 2);
        assert.equal(M.OracleBandingV89.groupLegal([pair[0], positive ? pair[1] : perm()]), positive);
        break;
      }
      case 'Nalathni Dragon': {
        const { play, zone, fire, activate } = start();

        const s = await play(),
          power = s.power,
          n = positive ? 4 : 3;
        for (let i = 0; i < n; i++) await activate(s);
        assert.equal(s.power, power + n);
        await fire('endStep');
        zone(s, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Volunteer Reserves': {
        const { a, play, zone, fire, yes, counter } = start();

        const s = await play(),
          pool = total(a);
        yes(true);
        await fire('upkeep');
        assert.equal(counter(s, 'age'), 1);
        yes(positive);
        await fire('upkeep');
        zone(s, positive ? 'battlefield' : 'graveyard');
        assert.equal(total(a), pool - (positive ? 3 : 1));
        break;
      }
      case "Mishra's War Machine": {
        const { a, put, play, zone, choices, fire, own } = start();

        const s = await play(),
          card = put('Island');
        choices({ cards: [positive ? card : []] });
        await fire('upkeep');
        zone(card, positive ? 'graveyard' : 'hand');
        assert.equal(a.life, own - (positive ? 0 : 3));
        assert.equal(s.tapped, !positive);
        break;
      }
      case 'Battering Ram': {
        const { b, perm, play, zone, fire } = start();

        const s = await play(),
          foe = perm(positive ? 'Wall of Omens' : 'Grizzly Bears', b);
        assert.ok(!s.kw('banding'));
        await fire('beginCombat');
        assert.ok(s.kw('banding'));
        await fire('becomesBlockedByCreature', { attacker: s, blocker: foe });
        zone(foe, 'battlefield');
        await fire('endCombat');
        zone(foe, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case "Urza's Avenger":
      case 'Kjeldoran Knight':
      case 'Icatian Infantry':
      case 'Beast Walkers': {
        const { play, choices, activate } = start();

        const s = await play(),
          p = s.power,
          t = s.toughness;
        if (name === "Urza's Avenger") {
          const kw = positive ? 'first strike' : 'flying';
          choices({ options: [kw] });
          await activate(s);
          assert.ok(s.kw(kw));
          assert.equal(s.power, p - 1);
          assert.equal(s.toughness, t - 1);
        } else if (name === 'Beast Walkers') {
          if (positive) await activate(s);
          assert.equal(s.kw('banding'), positive);
        } else {
          await activate(s, r => r.idx === (positive ? 0 : 1));
          if (name === 'Kjeldoran Knight') {
            assert.equal(s.power, p + positive);
            assert.equal(s.toughness, t + 2 * !positive);
          } else {
            assert.equal(s.kw('first strike'), positive);
            assert.equal(s.kw('banding'), !positive);
          }
        }
        break;
      }
      case 'Wall of Caltrops':
      case 'Wall of Shadows': {
        const { g, perm, play, zone, fire, creature } = start();

        const s = await play(),
          foe = creature(),
          other = perm(positive ? 'Wall of Omens' : 'Grizzly Bears');
        if (name === 'Wall of Caltrops') {
          foe.blockedBy = [s, other];
          await fire('blocks', { attacker: foe, blocker: s });
          assert.equal(s.kw('banding'), positive);
        } else {
          if (positive) foe.blockedBy = [s];
          await g.damageBatch([{ src: foe, target: s, n: 1 }]);
          await g.checkSBA();
          zone(s, positive ? 'battlefield' : 'graveyard');
        }
        break;
      }
      case 'Dire Wolves': {
        const { g, perm, play } = start();

        const s = await play(),
          land = perm(positive ? 'Plains' : 'Forest');
        assert.equal(s.kw('banding'), positive);
        await g.move(land, 'hand');
        assert.ok(!s.kw('banding'));
        break;
      }
      case 'Turncoat Kunoichi': {
        const { g, a, b, perm, put, play, zone, choices, allowed, kill, creature } = start();

        const s = put(name),
          ally = perm(),
          foe = creature();
        choices({ aim: [foe], cards: [ally] });
        if (positive) {
          ally.attacking = b;
          g.phase = 'combat';
          g.step = 'blockers';
          g.combat = { attackers: [ally], blockersDeclared: true };
          await allowed(s, a, r => r.alt?.oracleSneakCost);
          zone(ally, 'hand');
          assert.ok(s.attacking === b && s.tapped);
        } else await play(s);
        zone(foe, 'exile');
        await kill(s);
        zone(foe, positive ? 'exile' : 'battlefield');
        break;
      }
      case 'Hollow Warrior':
      case 'Floodtide Serpent':
      case 'Leviathan': {
        const { g, a, b, perm, play, zone, choices, fire } = start();

        const s = await play(),
          leviathan = name === 'Leviathan',
          tap = name === 'Hollow Warrior';
        const card = perm(leviathan ? 'Island' : tap ? 'Grizzly Bears' : 'Glorious Anthem');
        if (leviathan) {
          assert.ok(s.tapped && s.cur.cantUntap);
          const second = perm('Island');
          const x = perm('Island'),
            y = perm('Island');
          choices({ may: true, cards: [[x, y]] });
          await fire('upkeep');
          assert.ok(!s.tapped);
          zone(x, 'graveyard');
          zone(y, 'graveyard');
          choices({ may: positive, cards: [[card, second]] });
        } else choices({ may: positive, cards: [card] });
        const attackers = [s];
        s.attacking = b;
        await M.OracleV83.payAttackCosts(g, a, attackers);
        assert.equal(attackers.includes(s), positive);
        if (tap) assert.equal(card.tapped, positive);
        else zone(card, !positive ? 'battlefield' : leviathan ? 'graveyard' : 'hand');
        break;
      }
      case 'Tapestry Warden': {
        const { b, perm, dummy, play, kill } = start();

        const ally = perm(dummy('Sentry')),
          foe = perm(dummy('Enemy sentry'), b),
          s = await play();
        if (!positive) await kill(s);
        assert.equal(!!ally.cur.assignByToughness, positive);
        assert.equal(!!ally.cur.stationByToughnessV89, positive);
        assert.ok(!foe.cur.assignByToughness);
        break;
      }
      case 'Kargan Intimidator': {
        const { g, play, choices, activate, creature } = start();

        const s = await play(),
          foe = creature();
        choices({ mode: positive ? 1 : 0, aim: [foe] });
        await activate(s);
        assert.equal(foe.hasSub('Coward'), positive);
        assert.equal(g.canBlock(foe, s), !positive);
        assert.equal(s.power, positive ? 3 : 4);
        choices({ mode: 2, aim: [s] });
        await activate(s);
        assert.ok(s.kw('trample'));
        break;
      }
      case 'Rampaging Raptor': {
        const { g, a, b, perm, dummy, play, targets, hit, activate, counter } = start();

        const s = await play(),
          p = s.power,
          walker = perm(dummy('Watcher', ['Planeswalker'], { loyalty: '5' }), positive ? b : a);
        g.addCounters(walker, 'loyalty', 5, false, walker.ctrl);
        await activate(s);
        assert.equal(s.power, p + 2);
        targets(walker);
        await hit(s);
        assert.equal(counter(walker, 'loyalty'), 5 - 2 * positive);
        break;
      }
      case 'Frenzied Saddlebrute': {
        const { g, b, perm, play, kill } = start();

        const s = await play(),
          ally = perm();
        ally.sick = true;
        if (!positive) await kill(s);
        assert.equal(g.canAttackTarget(ally, b), positive);
        assert.ok(ally.sick);
        break;
      }
      case 'Cunning Giant': {
        const { g, b, play, zone, choices, life, creature } = start();

        const s = await play(),
          foe = creature();
        s.attacking = b;
        choices({ options: [positive ? 'creature' : 'normal'], cards: [foe] });
        const rows = await M.OracleBandingV89.specialAttackAssignment(g, s, [], s.power);
        if (positive) {
          assert.equal(rows[0].n, s.power);
          await g.damageBatch(rows, { combat: true });
          await g.checkSBA();
          zone(foe, 'graveyard');
          assert.equal(b.life, life);
        } else assert.equal(rows, null);
        break;
      }
      case 'Goblin Psychopath': {
        const { g, a, b, play, choices, attack, life, own } = start();

        const s = await play();
        choices({ options: ['heads'] });
        g.rnd = () => (positive ? 0.9 : 0.1);
        await attack(s);
        const damage = () => g.damageBatch([{ src: s, target: b, n: 2 }], { combat: true });
        await damage();
        assert.equal(a.life, own - 2 * positive);
        assert.equal(b.life, life - 2 * !positive);
        await damage();
        assert.equal(b.life, life - 2 * !positive - 2);
        break;
      }
      case 'Goblin Vandal': {
        const { g, a, b, perm, play, zone, choices, fire } = start();

        const s = await play(),
          rock = perm('Sol Ring', b);
        s.attacking = b;
        choices({ aim: [rock], may: positive });
        await fire('blockersDeclared', { attackers: [s], player: a });
        zone(rock, positive ? 'graveyard' : 'battlefield');
        assert.equal(
          g.untilEffects.some(r => r.kind === 'oracleNoCombatAssignmentV19' && r.iid === s.iid),
          positive
        );
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
