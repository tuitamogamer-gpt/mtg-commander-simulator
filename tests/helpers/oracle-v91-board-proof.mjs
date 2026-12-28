import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV91Board(M, entry, op, role, h) {
  if (op.kind !== 'legend-card-v91') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Keranos, God of Storms': {
        const { g, a, b, perm, zone, targets, settle, top, life } = start();

        const s = perm(name),
          card = top(positive ? 'Forest' : 'Grizzly Bears'),
          n = a.hand.length;
        assert.ok(!s.is('Creature'));
        targets(b);
        await g.draw(a, 1, s);
        await settle();
        zone(card, 'hand');
        assert.equal(a.hand.length, n + 1 + positive);
        assert.equal(b.life, life - 3 * !positive);
        top('Grizzly Bears');
        await g.draw(a, 1, s);
        await settle();
        assert.equal(b.life, life - 3 * !positive);
        break;
      }
      case 'Vaevictis Asmadi, the Dire': {
        const { b, perm, zone, targets, top, attack, creature } = start();

        const s = perm(name),
          ally = perm(),
          foe = creature(),
          one = top('Grizzly Bears'),
          two = top(positive ? 'Sol Ring' : 'Divination', b);
        targets([ally, foe]);
        await attack(s);
        zone(ally, 'graveyard');
        zone(foe, 'graveyard');
        zone(one, 'battlefield');
        zone(two, positive ? 'battlefield' : 'library');
        break;
      }
      case 'Inniaz, the Gale Force': {
        const { a, b, perm, choices, fire, activate, creature } = start();

        const s = perm(name),
          ally = perm('Serra Angel'),
          extra = perm('Serra Angel'),
          foe = creature(),
          ground = perm();
        s.attacking = b;
        ground.attacking = b;
        const n = s.power;
        await activate(s);
        assert.equal(s.power, n + 1);
        assert.equal(ground.power, 2);
        choices({ cards: [foe, ground] });
        await fire('attackersDeclared', { player: a, attackers: [s, ally, positive ? extra : ground] });
        assert.equal(ground.ctrl === b, positive);
        assert.equal(foe.ctrl === a, positive);
        break;
      }
      case 'Abby, Merciless Soldier': {
        const { b, put, play, tokens } = start();

        const s = await play(put(name), { free: !positive });
        assert.ok(s.ctrl === b);
        assert.equal(tokens('Fungus').length, 3 * positive);
        assert.equal(tokens('Zombie', b).length, 0);
        break;
      }
      case 'Hawkeye, Master Marksman': {
        const { g, a, b, perm, choices, fire, life, creature } = start();

        const s = perm(name),
          foe = creature(),
          n = total(a);
        choices({ aim: [foe, b], options: ['yes', 'yes', 'no'], mode: positive ? 3 : 1 });
        g.tap(s, { deferEvent: true });
        await fire('becameTapped', { card: s, player: a });
        assert.ok(foe.cur.cantBlock);
        assert.equal(b.life, life - 2 * positive);
        assert.equal(total(a), n - 2);
        break;
      }
      case 'Sokrates, Athenian Teacher': {
        const { g, a, b, perm, targets, settle, activate, life } = start();

        const s = perm(name),
          ally = perm();
        assert.ok(s.kw('hexproof'));
        targets(ally);
        await activate(s);
        assert.ok(!s.kw('hexproof'));
        const n = a.hand.length,
          m = b.hand.length;
        await g.damageBatch([{ src: ally, target: b, n: 5 }], { combat: positive });
        await settle();
        assert.equal(b.life, life - 5 * !positive);
        assert.equal(a.hand.length, n + 2 * positive);
        assert.equal(b.hand.length, m + 2 * positive);
        break;
      }
      case "Sekki, Seasons' Guide": {
        const { g, play, zone, settle, activate, creature, tokens, counter } = start();

        const s = await play(),
          n = positive ? 8 : 3;
        assert.equal(counter(s), 8);
        await g.damageBatch([{ src: creature(), target: s, n }]);
        await settle();
        assert.equal(tokens('Spirit').length, n);
        if (positive) {
          zone(s, 'graveyard');
          await activate(s, r => r.gyAbility);
          zone(s, 'battlefield');
          assert.equal(counter(s), 8);
          assert.equal(tokens('Spirit').length, 0);
        } else {
          assert.equal(counter(s), 5);
          assert.equal(s.damage, 0);
        }
        break;
      }
      case 'Lynde, Cheerful Tormentor': {
        const { a, b, perm, put, play, zone, targets, choices, fire, kill } = start();

        perm(name);
        targets(b);
        const curse = await play(put('Curse of Opulence'));
        await kill(curse);
        zone(curse, 'graveyard');
        await fire('endStep');
        zone(curse, 'battlefield');
        assert.ok(curse.meta.cursedPlayer === a);
        const n = a.hand.length;
        choices({ cards: [positive ? curse : []] });
        await fire('upkeep');
        assert.ok(curse.meta.cursedPlayer === (positive ? b : a));
        assert.equal(a.hand.length, n + 2 * positive);
        break;
      }
      case 'Patron of the Orochi': {
        const { a, b, perm, put, dummy, play, zone, allowed, activate, creature, available } = start();

        const snake = perm(dummy('Snake', ['Creature'], { cost: '{1}{G}', subtypes: ['Snake'] })),
          card = put(name),
          n = total(a);
        const s = positive ? await allowed(card, a, r => r.alt?.v91Kind === 'offering') : await play(card);
        zone(snake, positive ? 'graveyard' : 'battlefield');
        assert.equal(total(a), n - 8 + 2 * positive);
        const forest = perm('Forest', b),
          other = perm('Island'),
          bear = creature();
        forest.tapped = other.tapped = bear.tapped = true;
        s.sick = false;
        await activate(s);
        assert.ok(!forest.tapped && other.tapped && !bear.tapped && !s.tapped);
        assert.ok(!available(s));
        break;
      }
      case 'Henry Wu, InGen Geneticist': {
        const { a, perm, put, dummy, play, zone, choices, count } = start();

        perm(name);
        const prey = perm(positive ? 'Serra Angel' : 'Grizzly Bears');
        const n = a.hand.length;
        choices({ may: true, cards: [prey] });
        await play(put(dummy('Survivor', ['Creature'], { subtypes: ['Human'], cost: '{1}' })));
        zone(prey, 'graveyard');
        assert.equal(a.hand.length, n + 1);
        assert.equal(count('Treasure'), +positive);
        break;
      }
      case 'Chiss-Goria, Forge Tyrant': {
        const { a, perm, zone, offer, allowed, top, attack } = start();

        const s = perm(name),
          second = top('Sol Ring'),
          card = top('Jayemdae Tome'),
          n = a.library.length;
        if (positive) perm('Sol Ring');
        await attack(s);
        assert.equal(a.library.length, n - 5);
        zone(card, 'exile');
        zone(second, 'exile');
        const mana = total(a);
        await allowed(card);
        zone(card, 'battlefield');
        assert.equal(total(a), mana - 4 + positive);
        assert.ok(!offer(second));
        break;
      }
      case 'Maarika, Brutal Gladiator': {
        const { g, b, perm, zone, settle, creature } = start();

        const s = perm(name),
          foe = creature(),
          relic = perm('Sol Ring', b);
        assert.ok(s.kw('indestructible') && s.cur.mustBeBlocked);
        await g.damageBatch([{ src: s, target: foe, n: 2 + positive }]);
        await settle();
        zone(foe, 'graveyard');
        zone(relic, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Tannuk, Steadfast Second': {
        const { a, perm, put, zone, fire, allowed } = start();

        perm(name);
        const c = put(positive ? 'Jayemdae Tome' : 'Shivan Dragon');
        const mana = total(a);
        await allowed(c, a, r => r.alt?.v91Kind === 'warp');
        zone(c, 'battlefield');
        assert.equal(total(a), mana - 3);
        if (!positive) assert.ok(c.kw('haste'));
        await fire('endStep');
        zone(c, 'exile');
        break;
      }
      case 'Emrakul, the Exigent Doom': {
        const { perm, put, play, zone, targets, allowed, activate } = start();

        const land = perm('Forest'),
          card = put(name);
        if (positive) {
          targets(land);
          await activate(card, r => r.handAbility);
          zone(card, 'exile');
          assert.ok(land.cur.extraMana.some(m => m.produce?.[0]?.C === 2));
        }
        land.tapped = true;
        if (positive) await allowed(card);
        else await play(card);
        zone(card, 'battlefield');
        assert.ok(!land.tapped);
        assert.ok(!land.cur.extraMana.some(m => m.produce?.[0]?.C === 2));
        break;
      }
      case 'Dee Kay, Finder of the Lost': {
        const { g, a, b, put, play, zone, targets, choices, fire, life, own } = start();

        g.initializeAuxiliaryV87(a, { attractions: ['Information Booth'] });
        const s = await play();
        assert.ok(g.bf().some(c => c.hasSub('Attraction')));
        const card = put('Grizzly Bears', 'graveyard');
        await fire('diceRolled', { player: a, results: positive ? [2, 2] : [1, 3] });
        assert.equal(b.life, life - 2 * positive);
        assert.equal(a.life, own + 2 * positive);
        targets(card);
        await fire('diceRolled', { player: a, results: [6] });
        zone(card, 'hand');
        choices({ aim: [s], may: positive });
        await fire('diceRolled', { player: a, results: [4] });
        assert.equal(s.tapped, positive);
        break;
      }
      case 'Balthier and Fran': {
        const { g, perm, fire, activate, attack, yes, pick } = start();

        const s = perm(name),
          vehicle = perm("Smuggler's Copter");
        await fire('beginCombat');
        if (!positive) await fire('beginCombat');
        pick(s);
        await activate(vehicle, r => r.crew);
        assert.ok(vehicle.kw('vigilance') && vehicle.kw('reach'));
        assert.equal(vehicle.power, 4);
        yes(true);
        await attack(vehicle);
        assert.equal(g._additionalPhases.length, +positive);
        break;
      }
      case 'Gwenom, Remorseless': {
        const { a, perm, play, zone, offer, allowed, top, attack, own } = start();

        const s = perm(name),
          card = top(positive ? 'Grizzly Bears' : 'Forest'),
          mana = total(a);
        assert.ok(!offer(card));
        await attack(s);
        if (positive) await allowed(card, a, r => r.alt?.v91Kind === 'gwenom');
        else await play(card);
        assert.equal(a.life, own - 2 * positive);
        zone(card, 'battlefield');
        assert.equal(total(a), mana);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
