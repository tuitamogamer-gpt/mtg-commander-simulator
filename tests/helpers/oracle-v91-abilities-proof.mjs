import assert from 'node:assert/strict';
import { scenario, stickerSetup, total } from './oracle-scenario.mjs';

export async function operationProofV91Abilities(M, entry, op, role, h) {
  if (op.kind !== 'legend-card-v91') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'The Ruinous Wrecking Crew': {
        const { b, put, play, zone, choices, life, counter } = start();

        const discard = put('Forest');
        choices({ x: positive ? 2 : 1, mode: positive ? 3 : 2, aim: [b], cards: [discard] });
        const s = await play();
        assert.equal(counter(s), positive ? 2 : 1);
        assert.equal(b.life, life - 2);
        zone(discard, positive ? 'graveyard' : 'hand');
        break;
      }
      case 'Mimeoplasm, Revered One': {
        const { put, play, zone, targets, choices, activate, counter } = start();

        const angel = put('Serra Angel', 'graveyard'),
          bear = put('Grizzly Bears', 'graveyard');
        choices({ x: 2, cards: [positive ? [angel, bear] : [angel]] });
        const s = await play();
        zone(angel, 'exile');
        zone(bear, positive ? 'exile' : 'graveyard');
        assert.equal(counter(s), positive ? 6 : 3);
        targets(angel);
        await activate(s);
        assert.ok(s.kw('flying'));
        assert.equal(s.power, positive ? 6 : 3);
        if (positive) {
          targets(bear);
          await activate(s);
          assert.ok(s.hasSub('Bear') && !s.kw('flying'));
        }
        break;
      }
      case 'Firion, Wild Rose Warrior': {
        const { g, a, b, perm, put, play, zone, targets, fire, activate } = start();

        perm(name);
        const ally = perm();
        const equipment = await play(put('Bonesplitter'));
        const copy = g.bf().find(c => c.isToken && c.name === equipment.name);
        assert.ok(copy);
        const paid = total(a);
        targets(ally);
        await activate(positive ? copy : equipment, r => r.equip);
        assert.ok(ally.kw('haste'));
        assert.equal(total(a), paid - Number(!positive));
        await fire('upkeep', { player: b });
        assert.ok(!g.bf().includes(copy));
        zone(equipment, 'battlefield');
        assert.equal(ally.kw('haste'), !positive);
        break;
      }
      case 'Alania, Divergent Storm': {
        const { a, b, perm, put, play, choices } = start();

        perm(name);
        const n = a.hand.length;
        const m = b.hand.length;
        choices({ may: positive, aim: [b] });
        await play(put('Divination'));
        assert.equal(a.hand.length, n + 2 + 2 * positive);
        assert.equal(b.hand.length, m + positive);
        await play(put('Divination'));
        assert.equal(a.hand.length, n + 4 + 2 * positive);
        assert.equal(b.hand.length, m + positive);
        break;
      }
      case "Lae'zel, Vlaakith's Champion": {
        const { g, a, b, perm, play, creature, counter } = start();

        await play();
        const ally = perm();
        const foe = creature();
        const rock = perm('Sol Ring');
        await g.putCountersV91(ally, '+1/+1', 2, { by: positive ? a : b });
        assert.equal(counter(ally), 2 + positive);
        await g.putCountersV91(foe, '+1/+1', 2, { by: a });
        assert.equal(counter(foe), 2);
        await g.putCountersV91(rock, 'charge', 1, { by: a });
        assert.equal(counter(rock, 'charge'), 1);
        break;
      }
      case 'Garland, Royal Kidnapper': {
        const { g, a, b, play, targets, settle, kill, creature } = start();

        const foe = creature();
        targets(b, foe);
        const s = await play();
        assert.ok(g.monarch === b && foe.ctrl === a);
        assert.equal(foe.power, 4);
        assert.ok(!g.canSacrifice(foe));
        if (positive) await g.setMonarch(a);
        else await kill(s);
        g.recalc();
        await settle();
        assert.equal(foe.ctrl === b, positive);
        assert.equal(foe.power, 2);
        assert.ok(g.canSacrifice(foe));
        break;
      }
      case 'Raphael, Most Attitude': {
        const { perm, put, play, zone, offer, allowed, top, attack, yes } = start();

        const s = perm(name),
          card = top('Grizzly Bears');
        yes(positive);
        await play(put('Llanowar Elves'));
        zone(card, positive ? 'exile' : 'library');
        assert.ok(!offer(card));
        await attack(s);
        if (positive) {
          await allowed(card);
          zone(card, 'battlefield');
        } else assert.ok(!offer(card));
        break;
      }
      case 'Kang the Conqueror': {
        const { g, a, perm, play, activate, available, counter } = start();

        const s = positive ? await play() : perm(name),
          n = total(a);
        await activate(s);
        assert.equal(counter(s), 1);
        assert.equal(total(a), n - 8 + 4 * positive);
        assert.ok(!available(s));
        assert.ok(g.extraTurns[0].player === a && g.extraTurns[0].options.v91KangNoPower);
        break;
      }
      case 'Emrakul, the World Anew': {
        const { g, a, b, perm, put, play, zone, targets, settle, creature } = start();

        const foe = creature(),
          ally = perm(),
          card = put(name);
        targets(b);
        if (positive) await play(card);
        else {
          await g.putPermanentOntoBattlefield(card, a);
          await settle();
        }
        assert.equal(foe.ctrl === a, positive);
        await g.move(card, 'exile');
        await settle();
        zone(ally, 'graveyard');
        zone(foe, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Roxi, Publicist to the Stars': {
        const { g, a, perm, play, choices, kill } = start();

        const key = stickerSetup(M, g, a),
          host = perm();
        choices({ cards: [positive ? host : [], []], options: [key('art')] });
        const s = await play();
        assert.equal(s.power, +positive);
        await kill(host);
        assert.equal(s.power, +positive);
        await g.move(host, 'hand');
        g.recalc();
        assert.equal(s.power, 0);
        break;
      }
      case 'Patron of the Kitsune': {
        const { a, perm, put, dummy, zone, allowed, attack, yes, own, creature } = start();

        const fox = perm(dummy('Fox', ['Creature'], { cost: '{1}{W}', subtypes: ['Fox'] })),
          card = put(name),
          n = total(a);
        await allowed(card, a, r => r.alt?.v91Kind === 'offering');
        zone(fox, 'graveyard');
        assert.equal(total(a), n - card.mv + 2);
        yes(positive);
        await attack(creature(), a);
        assert.equal(a.life, own + positive);
        break;
      }
      case 'Yasharn, Implacable Earth': {
        const { g, perm, play, zone, choices, top, kill } = start();

        const forest = top('Forest'),
          plains = top('Plains'),
          host = perm(),
          land = perm('Mountain');
        choices({ cards: [forest, positive ? plains : []] });
        const s = await play();
        zone(forest, 'hand');
        zone(plains, positive ? 'hand' : 'library');
        assert.ok(g.canSacrificeCost(land) && !g.canSacrificeCost(host) && g.canSacrifice(host));
        await kill(s);
        assert.ok(g.canSacrificeCost(host));
        break;
      }
      case 'Obeka, Brute Chronologist': {
        const { g, perm, activate, yes } = start();

        const s = perm(name);
        yes(positive);
        await activate(s);
        assert.equal(!!M.OracleTurnEndV80.pending(g), positive);
        break;
      }
      case 'Hylda of the Icy Crown': {
        const { a, perm, put, play, choices, creature, tokens, counter } = start();

        const s = perm(name),
          foe = creature(),
          n = total(a);
        choices({ aim: [foe], may: true, mode: positive ? 0 : 1 });
        await play(put('Twiddle'));
        assert.ok(foe.tapped);
        assert.equal(total(a), n - 2);
        assert.equal(tokens('Elemental').length, +positive);
        assert.equal(counter(s), +!positive);
        break;
      }
      case 'Koh, the Face Stealer': {
        const { a, b, perm, play, zone, targets, activate, kill, yes, own, pick } = start();

        const elf = perm('Llanowar Elves', b);
        targets(positive ? elf : []);
        const s = await play();
        if (!positive) {
          yes(true);
          await kill(elf);
        }
        zone(elf, 'exile');
        pick(elf);
        await activate(s);
        assert.equal(a.life, own - 1);
        s.sick = false;
        const n = total(a);
        await activate(s, r => r.manaAbility);
        assert.equal(total(a), n + 1);
        break;
      }
      case 'Zidane, Tantalus Thief': {
        const { g, a, b, play, targets, settle, kill, count, creature } = start();

        const foe = creature();
        foe.tapped = true;
        targets(foe);
        const s = await play();
        assert.ok(foe.ctrl === a && !foe.tapped && foe.kw('haste') && foe.kw('lifelink'));
        if (!positive) await kill(s);
        await g.runCleanupPhaseV80(a);
        await settle();
        assert.ok(foe.ctrl === b);
        assert.equal(count('Treasure'), +positive);
        break;
      }
      case 'Sakashima of a Thousand Faces': {
        const { perm, play, zone, choices } = start();

        const source = perm('Najeela, the Blade-Blossom');
        choices({ cards: [positive ? source : []] });
        const s = await play();
        zone(s, 'battlefield');
        zone(source, 'battlefield');
        assert.equal(s.name, positive ? source.name : name);
        assert.equal(s.hasSub('Warrior'), positive);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
