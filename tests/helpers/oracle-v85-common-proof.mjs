import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV85(M, entry, op, role, h) {
  if (op.kind !== 'legend-rule-v85') return null;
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
      choices,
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
    const combat = src => {
      src.attacking = b;
      g.combat = { attackers: [src] };
      g.step = 'attackers';
      g.phase = 'combat';
    };
    const treasure = () => g.bf().filter(c => c.ctrl === a && c.hasSub('Treasure')).length;
    const group = (card, player = b) => fire('combatDamageGroupToPlayer', { player, cards: [card] });
    const mount = async (src, rider) => {
      pick(rider);
      await activate(src, r => r.ability?.oracleSaddleV10);
      assert.ok(rider.tapped);
    };
    switch (name) {
      case "Altaïr Ibn-La'Ahad": {
        const src = perm(name),
          assassin = put(dummy('Witness', ['Creature'], { subtypes: ['Assassin'] }), 'graveyard');
        combat(src);
        targets(positive ? [assassin] : []);
        await attack(src);
        zone(assassin, positive ? 'exile' : 'graveyard');
        assert.equal(counter(assassin, 'memory'), Number(positive));
        const made = tokens('Assassin');
        assert.equal(made.length, Number(positive));
        if (positive) assert.ok(made[0].tapped && made[0].attacking === b);
        await fire('endCombat');
        assert.equal(tokens('Assassin').length, 0);
        break;
      }
      case 'Arni Metalbrow': {
        perm(name);
        const attacker = perm('Serra Angel'),
          ally = put('Grizzly Bears');
        combat(attacker);
        choices({ cards: [ally], may: positive });
        await attack(attacker);
        zone(ally, positive ? 'battlefield' : 'hand');
        if (positive) assert.ok(ally.tapped && ally.attacking === b);
        break;
      }
      case 'Asmoranomardicadaistinaculdacar': {
        const src = put(name),
          book = top('The Underworld Cookbook');
        assert.ok(!offer(src));
        await g.discard(a, [put('Island')]);
        choices({ may: positive, cards: [book] });
        await allowed(src);
        zone(book, positive ? 'hand' : 'library');
        const foe = creature();
        await g.makeTokens(M.TOKENS.food, a, { n: 2 });
        targets(foe);
        await activate(src);
        zone(foe, 'graveyard');
        assert.ok(!available(src));
        break;
      }
      case 'Azula, Ruthless Firebender': {
        const src = perm(name),
          card = put('Island'),
          n = src.power;
        await g.discard(b, [put('Forest', 'hand', b)]);
        combat(src);
        pick(...(positive ? [card] : []));
        await attack(src);
        zone(card, positive ? 'graveyard' : 'hand');
        const amount = positive ? 2 : 1;
        assert.equal(a.counters.experience, amount);
        await activate(src);
        assert.ok(src.kw('menace'));
        assert.equal(src.power, n + amount);
        break;
      }
      case 'Bill Ferny, Bree Swindler': {
        const src = perm(name),
          horse = perm(dummy('Racer', ['Creature'], { subtypes: ['Horse'] }));
        combat(src);
        choices({ mode: positive ? 1 : 0, aim: [b, horse] });
        await fire('becomesBlocked', { attacker: src, blockers: [creature()] });
        assert.equal(horse.ctrl === b, positive);
        assert.equal(!src.attacking, positive);
        assert.equal(treasure(), positive ? 3 : 1);
        break;
      }
      case 'Calamity, Galloping Inferno':
      case 'Fortune, Loyal Steed': {
        const src = perm(name),
          rider = perm('Serra Angel');
        if (positive) await mount(src, rider);
        const before = src.zoneVersion;
        combat(src);
        choices({ cards: [rider, rider] });
        await attack(src);
        if (name.startsWith('Calamity')) {
          const made = tokens('Angel');
          assert.equal(made.length, positive ? 2 : 0);
          assert.ok(made.every(c => c.tapped && c.attacking === b));
          await fire('endStep');
          assert.equal(tokens('Angel').length, 0);
        } else {
          await fire('endCombat');
          assert.equal(src.zoneVersion - before, positive ? 2 : 0);
          assert.equal(rider.zoneVersion, positive ? 2 : 0);
          zone(rider, 'battlefield');
          zone(src, 'battlefield');
        }
        break;
      }
      case 'Codie, Ravenous Codex': {
        const src = perm(name),
          ordinary = perm(),
          ally = perm('Abigale, Poet Laureate // Heroic Stanza', positive ? a : b);
        await activate(src);
        assert.ok(src.tapped && !ordinary.meta.prepared);
        assert.equal(!!ally.meta.prepared, positive);
        if (positive) {
          const spell = g.byIid(ally.meta.preparedCopy);
          zone(spell, 'exile');
          choices({ aim: [ordinary], may: false });
          const n = ordinary.power;
          await allowed(spell);
          assert.ok(ordinary.power > n);
        }
        break;
      }
      case 'Delina, Wild Mage': {
        const src = perm(name),
          ally = perm(),
          rnd = g.rnd;
        let rolls = 0;
        combat(src);
        choices({ aim: [ally], may: true });
        g.rnd = () => (positive && rolls++ === 0 ? 0.99 : 0);
        try {
          await attack(src);
        } finally {
          g.rnd = rnd;
        }
        const made = tokens('Bear');
        assert.equal(made.length, positive ? 2 : 1);
        assert.ok(made.every(c => c.tapped && c.attacking === b));
        await fire('endCombat');
        assert.equal(tokens('Bear').length, 0);
        break;
      }
      case 'Edward Kenway': {
        perm(name);
        const vehicle = perm(dummy('Ship', ['Artifact', 'Creature'], { subtypes: ['Vehicle'] }));
        vehicle.tapped = positive;
        await fire('endStep');
        assert.equal(treasure(), Number(positive));
        const card = top('Grizzly Bears', b);
        await hit(vehicle);
        zone(card, 'exile');
        assert.ok(card.faceDown);
        await allowed(card);
        zone(card, 'battlefield');
        assert.ok(card.ctrl === a);
        break;
      }
      case 'Eladamri, Korvecdal': {
        const src = perm(name),
          one = perm(),
          two = perm(),
          card = top(positive ? 'Grizzly Bears' : 'Island');
        assert.equal(!!offer(card), positive);
        choices({ cards: [[one, two], card] });
        await activate(src);
        assert.ok(src.tapped && one.tapped && two.tapped);
        zone(card, positive ? 'battlefield' : 'library');
        break;
      }
      case 'Gollum, Riddle Master': {
        choices({ options: [positive ? 'even' : 'odd'], mode: 0 });
        const src = await play();
        g.turnPlayer = b;
        await play(put('Grizzly Bears', 'hand', b), {}, b);
        assert.equal(counter(src), Number(positive));
        choices({ mode: 1 });
        await play(put('Grizzly Bears', 'hand', b), {}, b);
        assert.equal(b.life, positive ? life - 2 : life);
        assert.equal(a.life, positive ? own + 2 : own);
        break;
      }
      case 'Gollum, Scheming Guide': {
        const src = perm(name);
        top('Forest');
        top('Forest');
        combat(src);
        choices({ options: ['land'] });
        yes(positive, b);
        await attack(src);
        assert.equal(!src.attacking, positive);
        assert.equal(a.hand.length, Number(!positive));
        break;
      }
      case 'Karai, Future of the Foot': {
        const src = put(name),
          gift = put('Grizzly Bears', 'graveyard'),
          ally = perm();
        if (positive) {
          combat(ally);
          g.step = 'blockers';
          g.combat.blockersDeclared = true;
          pick(ally);
          await allowed(src, a, r => r.alt?.oracleSneakCost);
          zone(ally, 'hand');
          assert.ok(src.attacking === b && src.tapped);
        } else await play(src);
        targets(gift);
        await hit(src);
        zone(gift, positive ? 'battlefield' : 'hand');
        break;
      }
      case 'Kassandra, Eagle Bearer': {
        const spear = put('The Spear of Leonidas', 'graveyard');
        pick(spear);
        await play();
        zone(spear, 'battlefield');
        const ally = perm();
        if (positive) await g.attach(spear, ally);
        const n = a.hand.length;
        await hit(ally);
        assert.equal(a.hand.length, n + Number(positive));
        break;
      }
      case 'Kellan, Planar Trailblazer': {
        const src = perm(name),
          gift = top('Grizzly Bears');
        await activate(src, r => r.ability.cost.mana === '{1}{R}');
        assert.ok(src.hasSub('Detective'));
        if (positive) await activate(src, r => r.ability.cost.mana === '{2}{R}');
        assert.equal(src.kw('double strike'), positive);
        await hit(src);
        zone(gift, 'exile');
        assert.ok(offer(gift));
        break;
      }
      case 'Lazav, Familiar Stranger': {
        const src = perm(name),
          gift = put('Serra Angel', 'graveyard', b);
        choices({ cards: [gift], may: positive });
        await fire('crime');
        zone(gift, 'exile');
        assert.equal(counter(src), 1);
        assert.equal(src.kw('flying'), positive);
        await fire('crime');
        assert.equal(counter(src), 1);
        break;
      }
      case 'Merieke Ri Berit': {
        const src = perm(name),
          foe = creature();
        targets(foe);
        await activate(src);
        assert.ok(foe.ctrl === a && src.tapped);
        if (positive) await kill(src);
        else g.untap(src);
        await settle();
        zone(foe, 'graveyard');
        break;
      }
      case 'Neera, Wild Mage': {
        perm(name);
        const gift = top('Serra Angel'),
          land = top('Forest'),
          spell = put('Grizzly Bears');
        choices({ may: positive, cards: [gift] });
        await play(spell);
        zone(spell, positive ? 'library' : 'battlefield');
        zone(gift, positive ? 'battlefield' : 'library');
        if (positive) assert.ok(a.library[0] === land);
        break;
      }
      case 'Nemata, Primeval Warden': {
        const src = perm(name),
          victim = creature(positive ? b : a),
          n = src.power;
        await kill(victim);
        zone(victim, positive ? 'exile' : 'graveyard');
        assert.equal(tokens('Saproling').length, Number(positive));
        assert.equal(available(src), positive);
        if (positive) {
          await activate(src);
          assert.equal(src.power, n + 2);
        }
        break;
      }
      case 'Reno and Rude': {
        const src = perm(name),
          ally = perm(),
          gift = top('Grizzly Bears', b);
        pick(...(positive ? [ally] : []));
        await hit(src);
        zone(gift, 'exile');
        assert.equal(!!offer(gift), positive);
        zone(ally, positive ? 'graveyard' : 'battlefield');
        if (positive) await allowed(gift);
        break;
      }
      case 'Rev, Tithe Extractor': {
        perm(name);
        const ally = perm(),
          gift = top(positive ? 'Grizzly Bears' : 'Forest', b);
        combat(ally);
        targets(ally);
        await fire('attackersDeclared', { player: a, attackers: [ally] });
        assert.ok(ally.kw('deathtouch'));
        await group(ally);
        zone(gift, 'exile');
        assert.ok(gift.faceDown);
        g.phase = 'main2';
        assert.equal(treasure(), 1);
        assert.equal(!!offer(gift), positive);
        break;
      }
      case 'Sensational Spider-Man': {
        const src = perm(name),
          foe = creature();
        combat(src);
        choices({ aim: [foe], cards: [positive ? [foe] : []] });
        await attack(src);
        assert.ok(foe.tapped);
        assert.equal(counter(foe, 'stun'), Number(!positive));
        assert.equal(a.hand.length, Number(positive));
        break;
      }
      case 'Shark Shredder, Killer Clone': {
        const src = perm(name),
          card = put('Grizzly Bears', 'graveyard', b);
        combat(src);
        targets(positive ? [card] : []);
        await hit(src);
        zone(card, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.ok(card.ctrl === a && card.tapped && card.attacking === b);
        break;
      }
      case 'Sméagol, Helpful Guide': {
        perm(name);
        const land = top('Forest', b),
          miss = top('Sol Ring', b);
        if (positive) await kill(perm());
        targets(b);
        await fire('endStep');
        zone(land, positive ? 'battlefield' : 'library');
        zone(miss, positive ? 'graveyard' : 'library');
        if (positive) assert.ok(land.tapped && land.ctrl === a);
        break;
      }
      case 'The Gitrog, Ravenous Ride': {
        const src = perm(name),
          rider = perm();
        await mount(src, rider);
        const one = top('Forest'),
          two = top('Island');
        choices({ cards: [positive ? [rider] : [], [one, two]] });
        await hit(src);
        zone(rider, positive ? 'graveyard' : 'battlefield');
        for (const card of [one, two]) {
          zone(card, positive ? 'battlefield' : 'library');
          if (positive) assert.ok(card.tapped);
        }
        break;
      }
      case 'Torgaar, Famine Incarnate': {
        const ally = perm(),
          bank = total(a);
        choices({ cards: [positive ? [ally] : []], aim: [positive ? [b] : []] });
        await play();
        zone(ally, positive ? 'graveyard' : 'battlefield');
        assert.equal(bank - total(a), positive ? 6 : 8);
        assert.equal(b.life, positive ? 20 : life);
        break;
      }
      case 'Ultron, Artificial Malevolence': {
        perm(name);
        yes(positive);
        const ring = await play(put('Sol Ring')),
          robots = tokens('Robot');
        assert.equal(robots.length, Number(positive));
        zone(ring, 'battlefield');
        if (positive) assert.ok(robots[0].is('Artifact') && robots[0].power === 2 && robots[0].name === ring.name);
        break;
      }
      case 'Vaan, Street Thief': {
        perm(name);
        const ally = perm(dummy('Guide', ['Creature'], { subtypes: ['Scout'] })),
          card = top(positive ? 'Grizzly Bears' : 'Island', b);
        choices({ cards: [card], may: true });
        await group(ally);
        zone(card, positive ? 'battlefield' : 'exile');
        assert.equal(counter(ally), Number(positive));
        assert.equal(treasure(), Number(!positive));
        break;
      }
      case 'Vraska, the Silencer': {
        perm(name);
        const victim = creature();
        yes(positive);
        await kill(victim);
        zone(victim, positive ? 'battlefield' : 'graveyard');
        if (positive)
          assert.ok(victim.ctrl === a && victim.tapped && victim.hasSub('Treasure') && !victim.is('Creature'));
        break;
      }
      case 'Witch-king of Angmar': {
        const src = perm(name),
          foe = creature();
        g.turnPlayer = b;
        if (positive) {
          await g.damageBatch([{ src: foe, target: a, n: 1 }], { combat: true });
          await group(foe, a);
          zone(foe, 'graveyard');
        } else {
          const card = put('Island');
          pick(card);
          await activate(src);
          zone(card, 'graveyard');
          assert.ok(src.tapped && src.kw('indestructible'));
          await kill(src);
          zone(src, 'battlefield');
        }
        break;
      }
      case 'Wolverine, Best There Is': {
        const src = perm(name),
          foe = creature();
        await g.damageBatch([{ src, target: positive ? foe : b, n: 1 }]);
        await settle();
        if (positive) zone(foe, 'graveyard');
        else assert.equal(b.life, life - 2);
        await fire('endStep');
        assert.equal(counter(src), Number(positive));
        await activate(src);
        await kill(src);
        zone(src, 'battlefield');
        assert.ok(src.tapped);
        break;
      }
      case 'Wolverine, Fierce Fighter': {
        const foe = creature();
        targets(positive ? [foe] : []);
        const src = await play();
        zone(foe, positive ? 'graveyard' : 'battlefield');
        assert.equal(src.damage, positive ? 2 : 0);
        await g.damageBatch([{ src: creature(), target: src, n: 1 }]);
        assert.equal(src.damage, 1);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
