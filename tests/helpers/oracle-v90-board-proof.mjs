import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV90Board(M, entry, op, role, h) {
  if (op.kind !== 'legend-rule-v90') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Umori, the Collector': {
        const { a, put, play, choices } = start();

        choices({ options: [positive ? 'Creature' : 'Artifact'] });
        await play();
        const before = total(a);
        await play(put('Grizzly Bears'));
        assert.equal(total(a), before - 2 + positive);
        break;
      }
      case 'Dynaheir, Invoker Adept': {
        const { g, a, perm, play, activate } = start();

        const s = await play(),
          tome = perm('Jayemdae Tome'),
          elf = perm('Llanowar Elves');
        elf.sick = true;
        assert.ok(g.activatableList(a).some(r => r.card === elf && r.manaAbility));
        if (positive) await activate(s);
        const n = a.library.length;
        await activate(tome);
        assert.equal(a.library.length, n - 1 - positive);
        break;
      }
      case 'Leader, Super-Genius': {
        const { a, perm, play, zone, choices, fire, top, counter } = start();

        await play();
        const ally = perm();
        const card = top(positive ? 'Grizzly Bears' : 'Island');
        const n = a.library.length;
        choices({ aim: [ally], cards: [card] });
        await fire('beginCombat');
        zone(card, 'graveyard');
        assert.equal(a.library.length, n - 2);
        assert.equal(counter(ally), +positive);
        break;
      }
      case 'Rosheen, Roaring Prophet': {
        const { a, play, zone, choices, top, activate } = start();

        const card = top('Fireball'),
          n = a.library.length;
        choices({ cards: [positive ? card : []] });
        const s = await play();
        zone(card, positive ? 'hand' : 'graveyard');
        assert.equal(a.library.length, n - 6);
        if (positive) {
          s.sick = false;
          choices({ cards: [card] });
          const pool = total(a);
          await activate(s, r => r.manaAbility);
          assert.equal(total(a), pool + 2);
        }
        break;
      }
      case 'Casey & Raph, Hotheads': {
        const { a, b, play, zone, choices, allowed, top, count } = start();

        const card = top('Grizzly Bears');
        choices({ mode: positive ? 2 : 1, aim: positive ? [a, b] : [a] });
        await play();
        assert.equal(count('Treasure', positive ? b : a), 2);
        zone(card, positive ? 'exile' : 'library');
        if (positive) {
          const pool = total(a);
          await allowed(card);
          assert.equal(total(a), pool);
        }
        break;
      }
      case 'Satoru Umezawa': {
        const { g, a, b, perm, put, zone, choices, top, activate, kill } = start();

        const s = perm(name),
          ally = perm(),
          card = put('Serra Angel'),
          draw = top('Island');
        ally.attacking = b;
        ally.tapped = true;
        g.phase = 'combat';
        g.step = 'blockers';
        g.combat = { attackers: [ally], blockersDeclared: true };
        if (!positive) await kill(s);
        assert.equal(
          g.activatableList(a).some(r => r.card === card && r.v90Ninjutsu),
          positive
        );
        if (positive) {
          choices({ cards: [ally, draw] });
          await activate(card, r => r.v90Ninjutsu);
          zone(ally, 'hand');
          zone(draw, 'hand');
          zone(card, 'battlefield');
          assert.ok(card.attacking === b && card.tapped);
        }
        break;
      }
      case 'Emrakul, the Promised End': {
        const { g, a, b, put, play, targets, settle } = start();

        const s = put(name),
          pool = total(a);
        put('Island', 'graveyard');
        put('Grizzly Bears', 'graveyard');
        targets(b);
        if (positive) await play(s);
        else {
          await g.putPermanentOntoBattlefield(s, a);
          await settle();
        }
        assert.equal(total(a), pool - 11 * positive);
        assert.equal(g.c1516TurnControls?.length || 0, +positive);
        if (positive) {
          const ctl = g.c1516TurnControls[0];
          assert.equal(ctl.subject, b.idx);
          assert.equal(ctl.controller, a.idx);
          assert.ok(g.emrakulExtraTurnsV90[0].player === b);
        }
        break;
      }
      case "Tolsimir, Midnight's Light": {
        const { g, play, targets, attack, creature, tokens } = start();

        const s = await play(),
          wolf = tokens('Wolf')[0],
          foe = creature();
        assert.ok(wolf.power === 5 && wolf.kw('trample'));
        g.phase = 'combat';
        g.combat = { attackers: positive ? [wolf, s] : [wolf] };
        targets(foe);
        await attack(wolf);
        assert.equal(foe.cur.mustBlockSpecific?.attackerIid === wolf.iid, positive);
        break;
      }
      case "Thrasta, Tempest's Roar": {
        const { g, a, put, play } = start();

        if (positive) {
          await play(put('Sol Ring'));
          await play(put('Grizzly Bears'));
        }
        const pool = total(a),
          s = await play();
        assert.equal(total(a), pool - s.mv + 6 * positive);
        assert.ok(s.kw('hexproof') && s.cur.trampleOverWalkersV90);
        g.turnNo++;
        g.recalc();
        assert.ok(!s.kw('hexproof'));
        break;
      }
      case 'Ian Malcolm, Chaotician': {
        const { g, a, b, play, zone, settle, offer, allowed, top } = start();

        const s = await play(),
          card = top('Grizzly Bears', b);
        top('Island', b);
        top('Island', b);
        await g.draw(b, positive ? 2 : 1, s);
        await settle();
        zone(card, positive ? 'exile' : 'library');
        assert.equal(!!offer(card), positive);
        if (positive) {
          await allowed(card);
          zone(card, 'battlefield');
          assert.ok(card.ctrl === a);
        }
        break;
      }
      case 'Fblthp, Impossibly Lost': {
        const { g, a, perm, play, zone, hit } = start();

        const s = await play(),
          ally = perm();
        if (positive) {
          while (a.library.length > 2) await g.move(a.library.at(-1), 'graveyard');
        }
        const n = a.hand.length;
        await hit(ally);
        assert.equal(a.hand.length, n + 2);
        assert.equal(!!g.gameOver, positive);
        if (!positive) zone(s, 'library');
        else assert.ok(!a.lost);
        break;
      }
      case 'Orcus, Prince of Undeath': {
        const { a, put, play, zone, choices, own, creature } = start();

        const dead = put('Grizzly Bears', 'graveyard'),
          foe = creature();
        choices({ x: 2, mode: positive ? 1 : 0, aim: [dead] });
        await play();
        zone(dead, positive ? 'battlefield' : 'graveyard');
        zone(foe, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.ok(dead.kw('haste'));
        assert.equal(a.life, own - 2 * !positive);
        break;
      }
      case 'Grolnok, the Omnivore': {
        const { perm, dummy, play, zone, offer, allowed, top, attack, kill, counter } = start();

        const s = await play(),
          frog = perm(dummy('Frog test', ['Creature'], { subtypes: ['Frog'] })),
          spell = top('Grizzly Bears'),
          non = top('Divination');
        await attack(frog);
        zone(spell, 'exile');
        zone(non, 'graveyard');
        assert.equal(counter(spell, 'croak'), 1);
        if (!positive) await kill(s);
        assert.equal(!!offer(spell), positive);
        if (positive) {
          await allowed(spell);
          zone(spell, 'battlefield');
        }
        break;
      }
      case 'Hogaak, Arisen Necropolis': {
        const { a, perm, put, zone, drive, force, offer, allowed } = start();

        const c = put(name, positive ? 'graveyard' : 'hand'),
          pool = total(a);
        assert.ok(!offer(c));
        const green = [perm(), perm()],
          fuel = Array.from({ length: 5 }, () => put('Island', 'graveyard'));
        assert.ok(offer(c));
        drive(q =>
          q.type !== 'chooseCards'
            ? q
            : q.from.includes(fuel[0])
              ? force(q, ...fuel)
              : q.from.includes(green[0])
                ? force(q, ...green)
                : q
        );
        await allowed(c);
        zone(c, 'battlefield');
        assert.ok(green.every(c => c.tapped));
        assert.ok(fuel.every(c => c.zone === 'exile'));
        assert.equal(total(a), pool);
        break;
      }
      case 'Carnage, Crimson Chaos': {
        const { put, play, zone, targets, hit } = start();

        const dead = put('Grizzly Bears', 'graveyard');
        targets(dead);
        const s = await play();
        zone(dead, 'battlefield');
        assert.ok(dead.cur.mustAttack);
        await hit(positive ? dead : s);
        zone(dead, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Wonder Man, Hollywood Hero': {
        const { play, activate, available, counter } = start();

        const s = await play();
        await activate(s);
        assert.equal(counter(s), 2);
        if (positive) {
          await activate(s);
          assert.equal(counter(s), 4);
          assert.ok(!available(s));
        } else assert.ok(available(s));
        break;
      }
      case 'Falco Spara, Pactweaver': {
        const { g, play, zone, offer, allowed, top, pick, counter } = start();

        const s = await play(),
          card = top('Grizzly Bears');
        assert.equal(counter(s, 'shield'), 1);
        if (!positive) g.removeCounters(s, 'shield', 1);
        assert.equal(!!offer(card), positive);
        if (positive) {
          pick(s);
          await allowed(card);
          assert.equal(counter(s, 'shield'), 0);
          zone(card, 'battlefield');
        }
        break;
      }
      case 'Cloak and Dagger, Entwined': {
        const { b, put, play, zone, choices, kill, creature } = start();

        const card = put('Grizzly Bears', 'hand', b),
          foe = creature();
        choices({ aim: [b, foe], cards: [positive ? card : foe] });
        const s = await play();
        zone(card, positive ? 'exile' : 'hand');
        zone(foe, positive ? 'battlefield' : 'exile');
        await kill(s);
        zone(card, 'hand');
        zone(foe, 'battlefield');
        break;
      }
      case 'Mikey & Don, Party Planners': {
        const { play, zone, offer, allowed, top, counter } = start();

        await play();
        const card = top(positive ? 'Changeling Outcast' : 'Grizzly Bears');
        assert.equal(!!offer(card), positive);
        if (positive) {
          await allowed(card);
          zone(card, 'battlefield');
          assert.equal(counter(card), 1);
        }
        break;
      }
      case 'Ketramose, the New Dawn': {
        const { g, a, b, put, play, settle, own } = start();

        const s = await play(),
          card = put('Grizzly Bears', 'graveyard'),
          n = a.hand.length;
        assert.ok(s.cur.cantAttack && s.cur.cantBlock);
        for (let i = 0; i < 6; i++) put('Island', 'exile');
        if (!positive) g.turnPlayer = b;
        await g.move(card, 'exile');
        await settle();
        assert.equal(a.hand.length, n + positive);
        assert.equal(a.life, own - positive);
        assert.ok(!s.cur.cantAttack && !s.cur.cantBlock);
        break;
      }
      case 'Zabaz, the Glimmerwasp': {
        const { perm, play, zone, targets, activate, counter } = start();

        const s = await play(),
          rock = perm('Sol Ring');
        assert.equal(counter(s), 1);
        if (positive) {
          targets(rock);
          await activate(s, r => r.idx === 0);
          zone(rock, 'graveyard');
        } else {
          await activate(s, r => r.idx === 1);
          assert.ok(s.kw('flying'));
        }
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
