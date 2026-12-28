import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV91Legends(M, entry, op, role, h) {
  if (op.kind !== 'legend-card-v91') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Araumi of the Dead Tide': {
        const { g, a, perm, put, zone, choices, fire, activate, tokens } = start();

        const s = perm(name),
          card = put('Grizzly Bears', 'graveyard'),
          fuel = put('Island', 'graveyard');
        choices({ aim: [card], cards: [fuel] });
        await activate(s);
        zone(fuel, 'exile');
        zone(card, 'graveyard');
        if (!positive) g.turnNo++;
        assert.equal(
          g.activatableList(a).some(r => r.card === card && r.v91Encore),
          positive
        );
        if (positive) {
          await activate(card, r => r.v91Encore);
          zone(card, 'exile');
          assert.equal(tokens('Bear').length, 1);
          assert.ok(tokens('Bear')[0].kw('haste'));
          await fire('endStep');
          assert.equal(tokens('Bear').length, 0);
        }
        break;
      }
      case 'Myra the Magnificent': {
        const { g, a, perm, put, play, zone, drive, force, choices, settle, activate, counter } = start();

        g.initializeAuxiliaryV87(a, { attractions: ['Information Booth'] });
        const s = perm(name),
          card = await play(put('Divination')),
          ride = g.bf().find(c => c.hasSub('Attraction'));
        assert.ok(ride);
        choices({ x: 3, aim: [card], cards: [ride] });
        await activate(s);
        zone(card, 'exile');
        assert.equal(counter(ride, 'midway'), 1);
        drive(q =>
          q.type === 'chooseCards' && q.from[0]?.name === 'Divination'
            ? force(q, ...(positive ? [q.from[0]] : []))
            : q
        );
        const n = a.hand.length;
        await g.visitAttractionV87(ride);
        await settle();
        assert.equal(a.hand.length, n + 1 + 2 * positive);
        break;
      }
      case 'Nick Fury, Agent of S.H.I.E.L.D.': {
        const { play, zone, choices, top, activate, available, counter } = start();

        const s = await play(),
          equipment = top('Swiftfoot Boots');
        choices({ cards: [positive ? equipment : []] });
        await activate(s);
        assert.equal(counter(s), 2);
        zone(equipment, positive ? 'battlefield' : 'library');
        assert.ok(!available(s));
        break;
      }
      case 'Toph, Hardheaded Teacher': {
        const { perm, put, play, zone, targets, choices, counter } = start();

        const spell = put('Divination', 'graveyard'),
          card = put('Grizzly Bears'),
          land = perm('Forest');
        choices({ aim: [spell], cards: [positive ? card : []] });
        await play();
        zone(card, positive ? 'graveyard' : 'hand');
        zone(spell, positive ? 'hand' : 'graveyard');
        targets(land);
        await play(positive ? spell : card);
        assert.ok(land.is('Creature') && land.kw('haste'));
        assert.equal(counter(land), 1);
        break;
      }
      case 'Ria Ivor, Bane of Bladehold': {
        const { g, b, perm, play, targets, settle, fire, life, tokens } = start();

        await play();
        const ally = perm();
        targets(ally);
        await fire('beginCombat');
        const deal = () => g.damageBatch([{ src: ally, target: b, n: 3 }], { combat: positive });
        await deal();
        await settle();
        assert.equal(tokens('Mite').length, 3 * positive);
        assert.equal(b.life, life - 3 * !positive);
        await deal();
        await settle();
        assert.equal(tokens('Mite').length, 3 * positive);
        assert.equal(b.life, life - 6 + 3 * positive);
        break;
      }
      case 'Zirda, the Dawnwaker': {
        const { g, a, perm, targets, activate, kill, creature } = start();

        const s = perm(name),
          tome = perm('Jayemdae Tome'),
          foe = creature(),
          ally = perm();
        if (positive) {
          targets(foe);
          await activate(s);
          assert.ok(!g.canBlock(foe, ally));
        } else await kill(s);
        const n = total(a);
        await activate(tome);
        assert.equal(total(a), n - 4 + 2 * positive);
        break;
      }
      case 'Kotose, the Silent Spider': {
        const { a, b, put, play, zone, choices, offer, allowed, top, kill } = start();

        const first = put('Grizzly Bears', 'graveyard', b),
          second = top('Grizzly Bears', b),
          third = put('Grizzly Bears', 'hand', b);
        choices({ aim: [first], cards: [positive ? [second, third] : []] });
        const s = await play();
        zone(first, 'exile');
        zone(second, positive ? 'exile' : 'library');
        zone(third, positive ? 'exile' : 'hand');
        if (positive) {
          await allowed(first);
          assert.ok(first.ctrl === a);
          assert.ok(!offer(second));
        } else {
          await kill(s);
          assert.ok(!offer(first));
        }
        break;
      }
      case 'Jon Irenicus, Shattered One': {
        const { g, a, b, perm, play, targets, fire, attack, counter } = start();

        await play();
        const host = perm();
        const n = a.hand.length;
        targets(b, positive ? host : []);
        await fire('endStep');
        assert.equal(host.ctrl === b, positive);
        assert.equal(counter(host), 2 * positive);
        assert.equal(host.tapped, positive);
        assert.equal(g.canSacrifice(host), !positive);
        await attack(host, positive ? a : b);
        assert.equal(a.hand.length, n + positive);
        break;
      }
      case 'Alaundo the Seer': {
        const { g, perm, put, zone, choices, activate, pick, counter } = start();

        const s = perm(name),
          c = put('Llanowar Elves');
        pick(c);
        await activate(s);
        zone(c, 'exile');
        assert.equal(counter(c, 'time'), 1);
        const other = put('Grizzly Bears');
        g.untap(s);
        choices({ cards: [other, positive ? c : []] });
        await activate(s);
        zone(other, 'exile');
        assert.equal(counter(other, 'time'), 2);
        zone(c, positive ? 'battlefield' : 'exile');
        if (positive) assert.ok(c.kw('haste'));
        break;
      }
      case 'Saruman of Many Colors': {
        const { a, b, perm, put, play, zone, drive, force, top } = start();

        perm(name);
        const spell = top('Divination', b);
        const n = b.library.length;
        if (positive) await play(put('Sol Ring'));
        drive(q =>
          q.type === 'chooseTargets' ? force(q, spell) : q.type === 'chooseCards' ? force(q, q.from[0]) : q
        );
        const hand = a.hand.length;
        await play(put('Divination'));
        zone(spell, positive ? 'exile' : 'library');
        assert.equal(b.library.length, n - 2 * positive);
        assert.equal(a.hand.length, hand + 2 + 2 * positive);
        break;
      }
      case 'The Lady of Otaria': {
        const { g, a, perm, dummy, play, zone, fire, top, pick } = start();

        await play();
        const card = top(dummy('Smith', ['Creature'], { subtypes: ['Dwarf'] }));
        const land = perm('Island');
        if (positive) await g.sacrifice(a, land);
        else await g.move(land, 'hand');
        pick(card);
        await fire('endStep');
        zone(card, positive ? 'hand' : 'library');
        break;
      }
      case 'Baron Helmut Zemo': {
        const { perm, put, play, zone, top, pick, counter } = start();

        const s = perm(name),
          discard = top('Grizzly Bears');
        pick(discard);
        await play(put(positive ? 'Vampire Nighthawk' : 'Grizzly Bears'));
        zone(discard, positive ? 'graveyard' : 'library');
        assert.equal(counter(s), +positive);
        break;
      }
      case 'Omnath, Locus of All': {
        const { a, play, zone, fire, top, yes } = start();

        await play();
        const card = top(positive ? 'The Fantastic Four' : 'Grizzly Bears');
        const pool = total(a);
        yes(true);
        await fire('precombatMain', { player: a, ordinal: 1 });
        zone(card, 'hand');
        assert.equal(total(a), pool + 3 * positive);
        const next = top('Grizzly Bears');
        await fire('precombatMain', { player: a, ordinal: 2 });
        zone(next, 'library');
        break;
      }
      case 'Tazri, Stalwart Survivor': {
        const { a, perm, zone, top, activate } = start();

        const s = perm(name),
          c = top(positive ? 'Shivan Dragon' : 'Grizzly Bears'),
          n = a.library.length;
        await activate(s, r => !r.manaAbility);
        assert.equal(a.library.length, n - 5);
        zone(c, positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Obosh, the Preypiercer': {
        const { g, a, b, perm, play, life, own, creature } = start();

        await play();
        const source = perm(positive ? 'Llanowar Elves' : 'Grizzly Bears');
        await g.damagePlayer(source, b, 2);
        assert.equal(b.life, life - 2 - 2 * positive);
        await g.damagePlayer(creature(), a, 2);
        assert.equal(a.life, own - 2);
        break;
      }
      case 'Symbiote Spider-Man': {
        const { perm, play, zone, targets, hit, top, activate, kill, pick, counter } = start();

        const s = await play(),
          ally = perm(),
          card = top('Island'),
          extra = top('Forest');
        if (!positive) {
          await kill(s);
          targets(ally);
          await activate(s, r => r.gyAbility);
          assert.equal(counter(ally), 1);
        }
        pick(card);
        await hit(positive ? s : ally);
        zone(card, 'hand');
        zone(extra, 'graveyard');
        break;
      }
      case 'Gyruda, Doom of Depths': {
        const { a, b, play, zone, top, pick } = start();

        const even = top('Grizzly Bears', positive ? b : a),
          odd = top('Llanowar Elves'),
          n = b.library.length;
        pick(even);
        await play();
        zone(even, 'battlefield');
        assert.ok(even.ctrl === a);
        zone(odd, 'graveyard');
        assert.equal(b.library.length, n - 4);
        break;
      }
      case "Frodo, Sauron's Bane": {
        const { g, a, b, play, hit, activate } = start();

        const s = await play();
        await activate(s, r => r.idx === 0);
        assert.ok(s.hasSub('Scout') && s.kw('lifelink'));
        await activate(s, r => r.idx === 1);
        assert.ok(s.hasSub('Rogue'));
        for (let i = 0; i < (positive ? 4 : 1); i++) await M.E7.ringTempts(g, a);
        await hit(s);
        assert.equal(b.lost, positive);
        if (!positive) assert.equal(a.ringLevel, 2);
        break;
      }
      case 'Taigam, Master Opportunist': {
        const { a, perm, put, play, zone, counter } = start();

        perm(name);
        if (positive) await play(put('Grizzly Bears'));
        const n = a.hand.length,
          card = await play(put('Divination'));
        zone(card, positive ? 'exile' : 'graveyard');
        assert.equal(counter(card, 'time'), 4 * positive);
        assert.equal(a.hand.length, n + 2);
        break;
      }
      case 'The Necrobloom': {
        const { perm, put, play, tokens } = start();

        await play();
        if (positive)
          for (const land of ['Forest', 'Mountain', 'Island', 'Swamp', 'Wastes', 'Command Tower']) perm(land);
        await play(put('Plains'));
        assert.equal(tokens('Plant').length, +!positive);
        assert.equal(tokens('Zombie').length, +positive);
        break;
      }
      case 'Volo, Itinerant Scholar': {
        const { g, a, put, play, targets, activate } = start();

        const s = await play(),
          book = g.bf().find(c => c.name === "Volo's Journal");
        assert.ok(book?.kw('hexproof'));
        await play(put('Grizzly Bears'));
        await play(put(positive ? 'Serra Angel' : 'Grizzly Bears'));
        s.sick = false;
        targets(book);
        const n = a.library.length;
        await activate(s);
        assert.equal(a.library.length, n - 1 - positive);
        break;
      }
      case 'God-Eternal Kefnet': {
        const { g, a, play, zone, drive, force, settle, top, kill } = start();

        const s = await play(),
          card = top('Divination'),
          n = a.hand.length;
        drive(q =>
          q.type === 'chooseOption' && q.options.some(o => o.key === 'yes')
            ? force(q, positive ? 'yes' : 'no')
            : q.type === 'chooseCards'
              ? force(q, q.from[0])
              : q
        );
        await g.draw(a, 1, s);
        await settle();
        zone(card, 'hand');
        assert.equal(a.hand.length, n + 1 + 2 * positive);
        await kill(s);
        zone(s, positive ? 'library' : 'graveyard');
        if (positive) assert.ok(a.library.at(-3) === s);
        break;
      }
      case 'Evelyn, the Covetous': {
        const { b, play, zone, offer, allowed, top, counter } = start();

        const first = top('Grizzly Bears');
        const second = top('Grizzly Bears', b);
        await play();
        zone(first, 'exile');
        zone(second, 'exile');
        assert.equal(counter(second, 'collection'), 1);
        await allowed(positive ? first : second);
        assert.ok(!offer(positive ? second : first));
        break;
      }
      case 'Lara Croft, Tomb Raider': {
        const { a, b, put, play, zone, targets, fire, allowed, attack, count, counter } = start();

        const s = await play(),
          card = put('Mox Amber', 'graveyard', b);
        targets(positive ? card : []);
        a.turnState.attacked = true;
        await attack(s);
        zone(card, positive ? 'exile' : 'graveyard');
        assert.equal(counter(card, 'discovery'), +positive);
        if (positive) {
          await allowed(card);
          zone(card, 'battlefield');
          assert.ok(card.ctrl === a);
        }
        await fire('endCombat');
        assert.equal(count('Treasure'), 1);
        break;
      }
      case 'General Jarkeld': {
        const { g, b, perm, targets, activate, creature } = start();

        const s = perm(name),
          first = perm(),
          second = perm(positive ? 'Grizzly Bears' : 'Serra Angel'),
          x = creature(),
          y = perm('Serra Angel', b);
        first.attacking = b;
        second.attacking = b;
        first.wasBlocked = second.wasBlocked = true;
        first.blockedBy = [x];
        second.blockedBy = [y];
        x.blocking = first.iid;
        y.blocking = second.iid;
        g.phase = 'combat';
        g.step = 'blockers';
        g.combat = { attackers: [first, second], blockersDeclared: true };
        targets([first, second]);
        await activate(s);
        assert.equal(first.blockedBy.includes(y), positive);
        assert.equal(x.blocking, positive ? second.iid : first.iid);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
