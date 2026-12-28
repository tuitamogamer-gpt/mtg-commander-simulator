import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV89Permanents(M, entry, op, role, h) {
  if (op.kind !== 'creature-rule-v89') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Prairie Dog': {
        const { perm, put, play, fire, activate, counter } = start();

        const s = perm(name);
        assert.ok(s.kw('lifelink'));
        if (!positive) await play(put('Grizzly Bears'));
        await activate(s);
        await fire('endStep');
        assert.equal(counter(s), 2 * positive);
        break;
      }
      case 'Disciple of Caelus Nin': {
        const { g, b, perm, play, choices, kill, creature } = start();

        const ally = perm(),
          foe = creature();
        choices({ cards: [positive ? ally : []] });
        choices({ cards: [[]] }, b);
        const s = await play();
        assert.ok(!s.phasedOut);
        assert.equal(!!ally.phasedOut, !positive);
        assert.ok(foe.phasedOut);
        g.phaseInFor(b);
        assert.ok(foe.phasedOut);
        await kill(s);
        g.phaseInFor(b);
        assert.ok(!foe.phasedOut);
        break;
      }
      case 'Chaos Lord': {
        const { a, b, perm, play, targets, fire } = start();

        const s = await play();
        if (positive) perm();
        targets(b);
        await fire('upkeep');
        assert.equal(s.ctrl.idx, (positive ? b : a).idx);
        break;
      }
      case 'Escaped Shapeshifter': {
        const { a, b, perm, play, kill } = start();

        const s = await play(),
          angel = perm('Serra Angel', positive ? b : a);
        assert.equal(s.kw('flying'), positive);
        assert.ok(!s.kw('vigilance'));
        await kill(angel);
        assert.ok(!s.kw('flying'));
        break;
      }
      case 'Clergy of the Holy Nimbus': {
        const { b, play, zone, activate, kill } = start();

        const s = await play();
        if (positive) await activate(s, r => r.ability.oracleAnyPlayer, b);
        await kill(s);
        zone(s, positive ? 'graveyard' : 'battlefield');
        if (!positive) assert.ok(s.tapped);
        break;
      }
      case 'Thick-Skinned Goblin': {
        const { g, a, b, perm, put, play, zone, choices, fire, activate, own, creature } = start();

        const s = await play();
        await activate(s);
        assert.ok(g.isProtectedFrom(s, perm('Goblin Guide', b)));
        assert.ok(!g.isProtectedFrom(s, creature()));
        choices({ x: 0, aim: [creature()] });
        const debtor = await play(put('Volcano Hellion')),
          pool = total(a);
        choices({ options: [positive ? 'free' : 'yes'] });
        await fire('upkeep');
        zone(debtor, 'battlefield');
        assert.equal(total(a), pool - (positive ? 0 : own));
        break;
      }
      case 'Exquisite Archangel': {
        const { g, a, b, play, zone } = start();

        const s = await play();
        a.life = 1;
        if (positive) await g.playerLoses(a, 'loss from an effect');
        else await g.playerLoses(b, 'loss from an effect');
        assert.ok(!a.lost);
        assert.equal(a.life, positive ? (a.startingLife ?? 40) : 1);
        zone(s, positive ? 'exile' : 'battlefield');
        break;
      }
      case 'Mistcaller': {
        const { g, a, put, play, zone, activate } = start();

        const s = await play(),
          c = put('Grizzly Bears');
        await activate(s);
        zone(s, 'graveyard');
        if (positive) await g.putPermanentOntoBattlefield(c, a);
        else await play(c);
        zone(c, positive ? 'exile' : 'battlefield');
        break;
      }
      case 'Essence of the Wild': {
        const { put, play, kill } = start();

        const s = await play(),
          card = put('Grizzly Bears');
        if (!positive) await kill(s);
        await play(card);
        assert.equal(card.name, positive ? name : 'Grizzly Bears');
        assert.equal(card.power, positive ? 6 : 2);
        break;
      }
      case 'Rootpath Purifier': {
        const { g, perm, put, play, top, kill } = start();

        const s = await play(),
          land = perm('Command Tower'),
          lib = top('Command Tower'),
          hand = put('Command Tower');
        if (!positive) await kill(s);
        assert.equal(land.cur.super.includes('Basic'), positive);
        assert.equal(lib.is('Basic'), positive);
        assert.equal(g.snapshot(lib).super.includes('Basic'), positive);
        assert.ok(!hand.is('Basic'));
        break;
      }
      case 'Standard Bearer': {
        const { b, perm, put, play, targets, kill } = start();

        const s = perm(name, b),
          other = perm();
        if (!positive) {
          await kill(s);
          targets(other);
        }
        await play(put('Giant Growth'));
        assert.equal(other.power, positive ? 2 : 5);
        if (positive) assert.equal(s.power, 4);
        break;
      }
      case 'Panglacial Wurm': {
        const { a, zone, choices, fire, top } = start();

        const s = top(name),
          pool = total(a);
        choices({ cards: [positive ? s : []] });
        await fire('searchedLibrary');
        zone(s, positive ? 'battlefield' : 'library');
        assert.equal(total(a), pool - 7 * positive);
        break;
      }
      case 'Guile': {
        const { g, a, b, put, announce, play, zone, choices, settle, kill, creature } = start();

        const s = await play();
        assert.equal(s.cur.minBlockers, 3);
        const c = put('Giant Growth', 'hand', b),
          ally = creature();
        choices({ aim: [ally] }, b);
        const so = await announce(c, {}, b);
        choices({ cards: [positive ? c : []], aim: [s] });
        await g.counterStackObject(so, { controller: a, source: s });
        await settle();
        zone(c, positive ? 'graveyard' : 'exile');
        assert.equal(s.power, positive ? 9 : 6);
        await kill(s);
        zone(s, 'library');
        break;
      }
      case 'Spawnsire of Ulamog': {
        const { play, zone, choices, activate, attack, outside, creature, tokens } = start();

        const [card] = outside('Eldrazi Mimic'),
          s = await play(),
          foe = creature();
        await attack(s);
        zone(foe, 'graveyard');
        await activate(s, r => r.idx === 0);
        assert.equal(tokens('Spawn').length, 2);
        choices({ cards: [positive ? card : [], card] });
        await activate(s, r => r.idx === 1);
        zone(card, positive ? 'battlefield' : 'outside-game');
        break;
      }
      case 'Balduvian Shaman': {
        const { perm, zone, choices, fire, activate, yes, counter } = start();

        const s = perm(name),
          host = perm('Glorious Anthem');
        choices({ aim: [host], options: ['white', 'blue'] });
        await activate(s);
        assert.equal(host.meta.c1719TextChanges[0].to, 'blue');
        yes(positive);
        await fire('upkeep');
        zone(host, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.equal(counter(host, 'age'), 1);
        break;
      }
      case 'Mirage Phalanx': {
        const { g, a, perm, play, choices, fire } = start();

        const ally = perm();
        choices({ may: positive, cards: [positive ? ally : []] });
        const s = await play();
        assert.equal(M.OracleV8Soulbond.partner(g, s) === ally, positive);
        await fire('beginCombat');
        const made = g.creatures(a).filter(c => c.isToken);
        assert.equal(made.length, 2 * positive);
        assert.ok(made.every(c => c.kw('haste') && !M.OracleV8Soulbond.partner(g, c)));
        await fire('endCombat');
        assert.ok(made.every(c => c.zone !== 'battlefield'));
        break;
      }
      case 'Herald of Leshrac': {
        const { a, b, perm, play, zone, choices, fire, kill } = start();

        const s = await play(),
          land = perm('Island', b),
          power = s.power;
        choices({ may: positive, cards: [land] });
        await fire('upkeep');
        zone(s, positive ? 'battlefield' : 'graveyard');
        if (positive) {
          assert.ok(land.ctrl === a);
          assert.equal(s.power, power + 1);
          await kill(s);
        }
        assert.ok(land.ctrl === b);
        break;
      }
      case 'Rottenmouth Viper': {
        const { b, put, play, zone, choices, attack, life, counter } = start();

        const card = put('Grizzly Bears', 'hand', b);
        choices({ options: [positive ? 'discard' : 'life', 'life', 'life'], cards: [card] }, b);
        const s = await play();
        zone(card, positive ? 'graveyard' : 'hand');
        assert.equal(counter(s, 'blight'), 1);
        await attack(s);
        assert.equal(counter(s, 'blight'), 2);
        assert.equal(b.life, life - (positive ? 8 : 12));
        break;
      }
      case 'Giant Oyster': {
        const { g, perm, targets, settle, fire, activate, kill, creature, counter } = start();

        const s = perm(name),
          foe = creature();
        g.tap(foe);
        targets(foe);
        await activate(s);
        assert.ok(s.tapped && s.cur.optionalUntap);
        await fire('drawStep');
        assert.equal(counter(foe, '-1/-1'), 1);
        if (positive) {
          g.untap(s);
          await settle();
        } else await kill(s);
        assert.equal(counter(foe, '-1/-1'), 0);
        await fire('drawStep');
        assert.equal(counter(foe, '-1/-1'), 0);
        break;
      }
      case 'Elemental Expressionist': {
        const { perm, put, play, zone, targets, kill, tokens } = start();

        const s = perm(name),
          ally = perm();
        targets(positive ? ally : s);
        await play(put('Divination'));
        await kill(ally);
        zone(ally, positive ? 'exile' : 'graveyard');
        assert.equal(tokens('Elemental').length, +positive);
        break;
      }
      case 'Twilight Diviner': {
        const { g, a, put, play, settle, tokens } = start();

        const first = put('Grizzly Bears', positive ? 'graveyard' : 'hand'),
          second = put('Grizzly Bears', 'graveyard');
        await play();
        await g.putPermanentOntoBattlefield(first, a);
        await settle();
        assert.equal(tokens('Bear').length, +positive);
        await g.putPermanentOntoBattlefield(second, a);
        await settle();
        assert.equal(tokens('Bear').length, 1);
        break;
      }
      case 'Pygmy Hippo': {
        const { a, b, perm, fire, yes } = start();

        const s = perm(name),
          land = perm('Island', b);
        for (const k in b.pool) b.pool[k] = 0;
        const initialMana = a.pool.C;
        yes(positive);
        s.attacking = b;
        await fire('blockersDeclared', { attackers: [s], player: a });
        assert.equal(land.tapped, positive);
        assert.equal(total(b), 0);
        assert.equal(a.pool.C, initialMana);
        await fire('postcombatMain');
        assert.equal(a.pool.C, initialMana + positive);
        break;
      }
      case 'Volcano Hellion': {
        const { a, play, zone, choices, fire, yes, own, creature } = start();

        const foe = creature();
        choices({ aim: [foe], x: positive ? 4 : 0 });
        const s = await play();
        assert.equal(a.life, own - 4 * positive);
        zone(foe, positive ? 'graveyard' : 'battlefield');
        const pool = total(a);
        yes(positive);
        await fire('upkeep');
        zone(s, positive ? 'battlefield' : 'graveyard');
        assert.equal(total(a), pool - (positive ? own - 4 : 0));
        break;
      }
      case 'Mardu Siegebreaker': {
        const { g, b, perm, play, zone, targets, fire, attack, kill, tokens } = start();

        const ally = perm();
        targets(positive ? ally : []);
        const s = await play();
        zone(ally, positive ? 'exile' : 'battlefield');
        g.combat = { attackers: [s] };
        g.phase = 'combat';
        await attack(s);
        assert.equal(tokens('Bear').length, +positive);
        assert.ok(tokens('Bear').every(c => c.tapped && c.attacking === b));
        await fire('endStep');
        assert.equal(tokens('Bear').length, 0);
        await kill(s);
        zone(ally, 'battlefield');
        break;
      }
      case 'Norritt': {
        const { g, a, perm, zone, targets, fire, activate } = start();

        const s = perm(name),
          host = perm('Merfolk of the Pearl Trident');
        g.tap(host);
        if (positive) {
          targets(host);
          await activate(s, r => r.idx === 0);
          assert.ok(!host.tapped);
        } else {
          g.controlAtTurnStartV89 = new Map([
            [host, { controller: a, version: host.zoneVersion, epoch: host.meta.oracleControlEpoch || 0 }],
          ]);
          targets(host);
          await activate(s, r => r.idx === 1);
          await fire('endStep');
          zone(host, 'graveyard');
        }
        break;
      }
      case 'Infernal Denizen': {
        const { g, a, b, perm, zone, targets, choices, fire, activate, kill, creature } = start();

        const s = perm(name),
          foe = creature(),
          swamp = perm('Swamp'),
          ally = perm();
        if (positive) {
          perm('Swamp');
          targets(foe);
          await activate(s);
          assert.ok(foe.ctrl === a);
          g.untap(s);
        } else choices({ cards: [ally] }, b);
        await fire('upkeep');
        zone(swamp, 'graveyard');
        assert.equal(s.tapped, !positive);
        assert.equal(ally.ctrl === a, positive);
        await kill(s);
        assert.ok(foe.ctrl === b && ally.ctrl === a);
        break;
      }
      case 'Swooping Pteranodon': {
        const { g, a, b, perm, play, zone, targets, settle, fire, creature } = start();

        const land = perm('Island'),
          foe = creature();
        g.tap(foe);
        targets(foe, land);
        await play();
        assert.ok(foe.ctrl === a && foe.kw('haste') && foe.kw('flying') && !foe.tapped);
        if (!positive) {
          await g.move(foe, 'hand');
          await g.putPermanentOntoBattlefield(foe, b);
          await settle();
        }
        await fire('endStep');
        zone(foe, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Precursor Golem': {
        const { perm, put, play, targets, tokens } = start();

        const ally = perm(),
          s = await play(),
          copies = tokens('Golem');
        assert.equal(copies.length, 2);
        targets(positive ? s : ally);
        await play(put('Giant Growth'));
        assert.equal(s.power, 3 + 3 * positive);
        assert.ok(copies.every(c => c.power === 3 + 3 * positive));
        assert.equal(ally.power, 2 + 3 * !positive);
        break;
      }
      case 'Bronzehide Lion': {
        const { perm, play, zone, activate, kill, pick } = start();

        const s = await play(),
          ally = perm();
        if (positive) {
          await activate(s);
          await kill(s);
          zone(s, 'battlefield');
          assert.ok(s.kw('indestructible'));
        } else {
          pick(ally);
          await kill(s);
          zone(s, 'battlefield');
          assert.ok(s.is('Enchantment') && !s.is('Creature'));
          assert.equal(s.attachedTo, ally.iid);
          await activate(s);
          assert.ok(ally.kw('indestructible'));
        }
        break;
      }
      case 'Sabertooth Cobra':
      case 'Glass Asp':
      case 'Nafs Asp': {
        const { b, play, fire, hit, activate, life } = start();

        const s = await play(),
          cobra = name === 'Sabertooth Cobra',
          pool = total(b);
        await hit(s);
        assert.equal(b.counters.poison || 0, +cobra);
        if (positive) {
          await activate(s, r => !!r.v89Debt, b);
          assert.equal(total(b), pool - (name === 'Nafs Asp' ? 1 : 2));
        }
        await fire(cobra ? 'upkeep' : 'drawStep', { player: b });
        assert.equal(b.counters.poison || 0, cobra ? (positive ? 1 : 2) : 0);
        assert.equal(b.life, life - 2 - (positive || cobra ? 0 : name === 'Glass Asp' ? 2 : 1));
        break;
      }
      case 'Elvish Refueler': {
        const { g, a, play, activate, available, counter } = start();

        const s = await play();
        await activate(s);
        assert.equal(counter(s), 1);
        assert.ok(!available(s));
        g.turnNo++;
        a.turnState.exhaustActivatedV89 = !positive;
        assert.equal(available(s), positive);
        if (positive) {
          await activate(s);
          assert.equal(counter(s), 2);
        }
        break;
      }
      case 'Gilded Drake': {
        const { a, b, play, zone, targets, creature } = start();

        const foe = creature();
        targets(positive ? foe : []);
        const s = await play();
        zone(s, positive ? 'battlefield' : 'graveyard');
        assert.equal(foe.ctrl === a, positive);
        if (positive) assert.ok(s.ctrl === b);
        break;
      }
      case 'Dutiful Knowledge Seeker': {
        const { a, b, put, play, zone, targets, activate, counter } = start();

        const s = await play(),
          card = put('Island', 'graveyard', positive ? a : b);
        targets(card);
        await activate(s);
        zone(card, 'library');
        assert.ok(card.owner.library[0] === card);
        assert.equal(counter(s), 1);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
