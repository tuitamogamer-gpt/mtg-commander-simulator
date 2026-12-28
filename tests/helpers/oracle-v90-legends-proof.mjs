import assert from 'node:assert/strict';
import { scenario, stickerSetup, total } from './oracle-scenario.mjs';

export async function operationProofV90Legends(M, entry, op, role, h) {
  if (op.kind !== 'legend-rule-v90') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Ayesha Tanaka': {
        const { g, b, perm, targets, activate, yes } = start();

        const s = perm(name),
          artifact = perm('Jayemdae Tome', b);
        assert.ok(s.kw('banding') && M.OracleBandingV89.groupLegal([s, perm()]));
        const n = b.library.length,
          row = g.activatableList(b).find(r => r.card === artifact);
        assert.ok(row && (await g.activateAbility(b, row)));
        const so = g.stack.at(-1);
        targets(so);
        yes(!positive, b);
        await activate(s);
        assert.equal(b.library.length, n - !positive);
        break;
      }
      case 'The Celestial Toymaker': {
        const { b, play, zone, choices, fire, top, attack, life, pick } = start();

        const s = await play(),
          one = top('Island'),
          two = top('Grizzly Bears'),
          three = top('Forest');
        pick(one);
        choices({ options: [positive ? 'down' : 'up'] }, b);
        await attack(s);
        zone(one, positive ? 'hand' : 'exile');
        zone(two, positive ? 'exile' : 'hand');
        zone(three, two.zone);
        await fire('endStep');
        assert.equal(b.life, life - 2);
        break;
      }
      case 'Captain Rex Nebula': {
        const { g, b, perm, play, zone, targets, settle, fire, life } = start();

        await play();
        const vehicle = perm('Sol Ring');
        targets(vehicle, b);
        await fire('beginCombat');
        assert.ok(vehicle.is('Artifact') && vehicle.hasSub('Vehicle'));
        assert.equal(vehicle.cur.vnCrew, 2);
        g.rnd = () => (positive ? 0.02 : 0.99);
        await g.damageBatch([{ src: vehicle, target: b, n: 1 }]);
        await settle();
        zone(vehicle, positive ? 'graveyard' : 'battlefield');
        assert.equal(b.life, life - 1 - positive);
        break;
      }
      case 'Magar of the Magic Strings': {
        const { a, put, play, zone, targets, drive, force, hit, activate, kill } = start();

        const s = await play(),
          card = put('Divination', 'graveyard');
        targets(card);
        await activate(s);
        zone(card, 'battlefield');
        assert.ok(card.faceDown);
        assert.equal(card.power, 3);
        assert.equal(card.toughness, 3);
        const n = a.library.length;
        drive(q => (q.type === 'chooseCards' ? force(q, ...(positive ? [q.from[0]] : [])) : q));
        await hit(card);
        assert.equal(a.library.length, n - 2 * positive);
        await kill(card);
        zone(card, 'exile');
        break;
      }
      case 'Tom Bombadil': {
        const { g, a, perm, dummy, play, zone, fire, top } = start();

        const s = await play(),
          story = dummy('Story', ['Enchantment'], { subtypes: ['Saga'] }),
          first = perm(story),
          second = top(story);
        g.addCounters(first, 'lore', positive ? 4 : 3, false, a);
        g.recalc();
        assert.equal(s.kw('hexproof') && s.kw('indestructible'), positive);
        await fire('cwwSagaResolved', { player: a, card: first, final: positive });
        zone(second, positive ? 'battlefield' : 'library');
        break;
      }
      case 'Hama, the Bloodbender': {
        const { a, b, play, zone, choices, offer, allowed, top } = start();

        const card = top('Divination', b),
          n = b.library.length;
        choices({ aim: [b], cards: [positive ? card : []] });
        await play();
        assert.equal(b.library.length, n - 3);
        zone(card, positive ? 'exile' : 'graveyard');
        if (positive) {
          const alt = r => r.alt?.v90Mode === 'hama';
          assert.ok(offer(card, a, alt));
          await allowed(card, a, alt);
          zone(card, 'graveyard');
        } else assert.ok(!offer(card));
        break;
      }
      case 'Gandalf of the Secret Fire': {
        const { g, b, put, play, zone, targets, counter } = start();

        const s = await play();
        if (positive) g.turnPlayer = b;
        targets(s);
        const spell = await play(put('Giant Growth'));
        zone(spell, positive ? 'exile' : 'graveyard');
        assert.equal(counter(spell, 'time'), 3 * positive);
        assert.equal(s.power, Number(s.def.power) + 3);
        break;
      }
      case 'Eluge, the Shoreless Sea': {
        const { a, perm, put, play, targets, counter } = start();

        const island = perm('Island'),
          land = perm('Forest');
        targets(positive ? land : island);
        const s = await play();
        assert.equal(counter(land, 'flood'), +positive);
        assert.equal(land.hasSub('Island'), positive);
        assert.equal(s.power, 1 + positive);
        const pool = total(a);
        await play(put('Divination'));
        assert.equal(total(a), pool - 2);
        await play(put('Divination'));
        assert.equal(total(a), pool - 5);
        break;
      }
      case 'Azula, Cunning Usurper': {
        const { a, b, put, play, zone, targets, offer, allowed, kill, creature } = start();

        const foe = creature(),
          spell = put('Divination', 'graveyard', b);
        targets(b);
        const s = await play();
        zone(foe, 'exile');
        zone(spell, 'exile');
        if (!positive) await kill(s);
        assert.equal(!!offer(foe), positive);
        assert.equal(!!offer(spell), positive);
        if (positive) {
          await allowed(foe);
          assert.ok(foe.ctrl === a);
          zone(foe, 'battlefield');
        }
        break;
      }
      case 'Yorion, Sky Nomad': {
        const { g, perm, play, zone, choices, fire } = start();

        const ally = perm(),
          rock = perm('Sol Ring'),
          land = perm('Forest');
        choices({ cards: [positive ? [ally, rock] : []] });
        await play();
        zone(land, 'battlefield');
        zone(ally, positive ? 'exile' : 'battlefield');
        if (positive) await g.move(rock, 'hand');
        await fire('endStep');
        zone(ally, 'battlefield');
        zone(rock, positive ? 'hand' : 'battlefield');
        break;
      }
      case 'Bolg of the North': {
        const { perm, play, zone, choices, creature, tokens, counter } = start();

        const ally = perm('Serra Angel'),
          foe = creature();
        choices({ cards: [positive ? ally : []], aim: [foe] });
        await play();
        zone(ally, positive ? 'graveyard' : 'battlefield');
        zone(foe, positive ? 'graveyard' : 'battlefield');
        assert.equal(tokens('Army').length, +positive);
        if (positive) assert.equal(counter(tokens('Army')[0]), 2);
        break;
      }
      case 'The Fourteenth Doctor': {
        const { dummy, play, zone, choices, top } = start();

        const doc = top(dummy('Doctor test', ['Creature'], { subtypes: ['Doctor'] }));
        choices({ cards: [positive ? doc : []] });
        const s = await play();
        zone(doc, 'graveyard');
        assert.equal(s.name, positive ? doc.name : name);
        assert.equal(s.kw('haste'), positive);
        break;
      }
      case 'Codie, Vociferous Codex': {
        const { a, perm, put, play, zone, offer, allowed, top, activate, kill } = start();

        const s = perm(name),
          card = put('Grizzly Bears'),
          spell = top('Opt');
        assert.ok(!offer(card));
        const amount = total(a);
        await activate(s, r => r.manaAbility);
        assert.equal(total(a), amount + 1);
        await play(put('Divination'));
        zone(spell, 'exile');
        assert.ok(offer(spell));
        if (positive) {
          const pool = total(a);
          await allowed(spell);
          assert.equal(total(a), pool);
          zone(spell, 'graveyard');
        } else {
          await kill(s);
          assert.ok(offer(card));
        }
        break;
      }
      case 'Aang, Airbending Master': {
        const { a, b, play, zone, targets, fire, creature, tokens } = start();

        const c = creature(positive ? a : b);
        targets(c);
        await play();
        zone(c, 'exile');
        assert.equal(a.counters.experience || 0, +positive);
        await fire('upkeep');
        assert.equal(tokens('Ally').length, +positive);
        break;
      }
      case 'Ambassador Blorpityblorpboop': {
        const { g, a, perm, play, choices, fire } = start();

        const key = stickerSetup(M, g, a),
          ally = perm();
        choices({ cards: [ally], options: [key('1/4')], may: positive });
        const s = await play(),
          p = s.power;
        assert.equal(ally.toughness, 4);
        await fire('beginCombat');
        assert.equal(s.power, positive ? 1 : p);
        if (positive) assert.equal(s.toughness, 4);
        break;
      }
      case 'Vorinclex, Monstrous Raider': {
        const { g, a, b, play, kill, creature, counter } = start();

        const s = await play(),
          host = creature(positive ? a : b);
        await g.putCountersV91(host, '+1/+1', 3, { by: host.ctrl, effect: true });
        assert.equal(counter(host), positive ? 6 : 1);
        await kill(s);
        await g.putCountersV91(host, '+1/+1', 1, { by: host.ctrl, effect: true });
        assert.equal(counter(host), positive ? 7 : 2);
        break;
      }
      case 'Kaheera, the Orphanguard': {
        const { a, b, perm, dummy, play, kill } = start();

        const host = perm(dummy('Lion', ['Creature'], { subtypes: ['Cat'] }), positive ? a : b),
          other = perm(),
          s = await play();
        assert.equal(host.power, 2 + positive);
        assert.equal(host.kw('vigilance'), positive);
        assert.equal(other.power, 2);
        await kill(s);
        assert.equal(host.power, 2);
        break;
      }
      case 'Zurgo and Ojutai': {
        const { play, zone, drive, force, hit, top } = start();

        const s = await play(),
          draw = top('Grizzly Bears');
        assert.ok(s.kw('hexproof'));
        drive(q =>
          q.type !== 'chooseCards' || q.min > 1
            ? q
            : q.from.includes(draw)
              ? force(q, draw)
              : force(q, ...(positive ? [s] : []))
        );
        await hit(s);
        zone(draw, 'hand');
        zone(s, positive ? 'hand' : 'battlefield');
        break;
      }
      case "Mavinda, Students' Advocate": {
        const { a, b, put, play, zone, targets, allowed, activate, creature } = start();

        const s = await play(),
          spell = put('Giant Growth', 'graveyard'),
          host = creature(positive ? a : b);
        targets(spell, host);
        await activate(s);
        const pool = total(a);
        await allowed(spell);
        assert.equal(total(a), pool - (positive ? 1 : 9));
        zone(spell, 'exile');
        assert.equal(host.power, 5);
        break;
      }
      case 'Bumi, King of Three Trials': {
        const { perm, put, play, choices, counter } = start();

        const land = perm('Forest');
        if (positive) {
          put('Environmental Sciences', 'graveyard');
          put('Environmental Sciences', 'graveyard');
        }
        choices({ mode: positive ? 5 : 0, aim: [land] });
        const s = await play();
        assert.equal(counter(s), 3 * positive);
        assert.equal(land.is('Creature'), positive);
        assert.equal(counter(land), 3 * positive);
        break;
      }
      case 'Ezio Auditore da Firenze': {
        const { a, b, play, hit, yes } = start();

        const s = await play();
        b.life = positive ? 12 : 13;
        yes(true);
        const pool = total(a);
        await hit(s);
        assert.equal(b.lost, positive);
        assert.equal(total(a), pool - 5 * positive);
        break;
      }
      case 'Sanar, Innovative First-Year': {
        const { play, zone, drive, force, fire, offer, top } = start();

        await play();
        const red = top('Lightning Bolt'),
          blue = top('Divination');
        drive(q => (q.type === 'chooseCards' ? force(q, ...(positive ? [q.from[0]] : [])) : q));
        await fire('precombatMain');
        zone(red, positive ? 'exile' : 'library');
        zone(blue, red.zone);
        assert.equal(!!offer(red), positive);
        break;
      }
      case 'Noctis, Heir Apparent': {
        const { g, a, b, play, zone, fire, activate } = start();

        const s = await play();
        await activate(s);
        zone(s, 'exile');
        g.combat = { attackers: [] };
        g.phase = 'combat';
        await fire('declareAttackersStepV82', { player: positive ? a : b });
        zone(s, positive ? 'battlefield' : 'exile');
        if (positive) assert.ok(s.attacking === b && s.tapped && s.cur.unblockable);
        break;
      }
      case 'Dargo, the Shipwrecker': {
        const { a, perm, play, zone, choices } = start();

        const rock = perm('Sol Ring'),
          ally = perm(),
          pool = total(a);
        choices({ cards: [positive ? [rock, ally] : []] });
        await play();
        assert.equal(total(a), pool - (positive ? 3 : 7));
        zone(rock, positive ? 'graveyard' : 'battlefield');
        zone(ally, rock.zone);
        break;
      }
      case 'Mizzix, Replica Rider': {
        const { perm, put, play, zone, fire, allowed, yes, tokens } = start();

        await play();
        const c = put('Grizzly Bears', 'graveyard');
        perm('Lurrus of the Dream-Den');
        yes(positive);
        await allowed(c);
        zone(c, 'battlefield');
        assert.equal(tokens('Bear').length, +positive);
        if (positive) assert.ok(tokens('Bear')[0].kw('haste'));
        await fire('endStep');
        zone(c, 'battlefield');
        assert.equal(tokens('Bear').length, 0);
        break;
      }
      case 'Krang & Shredder': {
        const { a, b, perm, play, zone, fire, top, kill, pick } = start();

        const card = top('Grizzly Bears', b),
          land = top('Island', b),
          ally = perm();
        await play();
        zone(land, 'exile');
        zone(card, 'exile');
        if (positive) await kill(ally);
        pick(card);
        await fire('endStep');
        zone(card, positive ? 'battlefield' : 'exile');
        if (positive) assert.ok(card.ctrl === a);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
