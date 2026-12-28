import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV91Combat(M, entry, op, role, h) {
  if (op.kind !== 'legend-card-v91') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Shelob, Child of Ungoliant': {
        const { g, a, perm, zone, settle, activate, count, own, creature } = start();

        perm(name);
        const spider = perm('Giant Spider');
        const foe = creature();
        assert.ok(spider.kw('deathtouch') && spider.cur.wardCost);
        await g.damageBatch([{ src: positive ? spider : perm(), target: foe, n: 2 }]);
        await settle();
        zone(foe, 'graveyard');
        assert.equal(count('Food'), +positive);
        if (positive) {
          const food = g.bf().find(c => c.isToken && c.hasSub('Food'));
          assert.equal(food.name, foe.name);
          assert.ok(food.is('Artifact') && !food.is('Creature'));
          await activate(food);
          assert.equal(a.life, own + 3);
          assert.equal(count('Food'), 0);
        }
        break;
      }
      case 'Riku of Many Paths': {
        const { perm, put, play, drive, force, tokens, counter } = start();

        const s = perm(name);
        drive(q =>
          q.type === 'chooseOption' && q.options.some(o => o.label === 'Create a Bird')
            ? force(q, positive ? '4' : '2')
            : q
        );
        await play(put('Boros Charm'), { mode: 1 });
        assert.equal(tokens('Bird').length, +positive);
        assert.equal(counter(s), +!positive);
        assert.equal(s.kw('trample'), !positive);
        break;
      }
      case 'Polukranos, World Eater': {
        const { a, perm, zone, choices, activate, creature, counter } = start();

        const s = perm(name),
          foe = creature(),
          mana = total(a);
        choices({ x: 2, aim: [positive ? foe : []] });
        await activate(s);
        assert.equal(total(a), mana - 5);
        assert.equal(counter(s), 2);
        zone(foe, positive ? 'graveyard' : 'battlefield');
        assert.equal(s.damage, 2 * positive);
        await activate(s);
        assert.equal(counter(s), 2);
        break;
      }
      case "Victor, Valgavoth's Seneschal": {
        const { g, a, b, perm, put, dummy, play, zone, pick } = start();

        perm(name);
        const card = put('Grizzly Bears', 'hand', b);
        const ench = () => play(put(dummy('Omen', ['Enchantment'], { cost: '{W}' })));
        await ench();
        zone(card, 'hand');
        if (!positive) g.turnNo++;
        await ench();
        zone(card, positive ? 'graveyard' : 'hand');
        pick(card);
        await ench();
        zone(card, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.ok(card.ctrl === a);
        break;
      }
      case 'Rankle and Torbran': {
        const { g, a, b, perm, choices, hit, count, life } = start();

        const s = perm(name);
        choices({ mode: positive ? 5 : 0 });
        await hit(s);
        assert.equal(count('Treasure', a), +positive);
        assert.equal(count('Treasure', b), +positive);
        await g.damagePlayer(s, b, 1);
        assert.equal(b.life, life - 3 - 2 * positive);
        break;
      }
      case 'Roshan, Hidden Magister': {
        const { g, a, perm, put, activate, kill, own } = start();

        const s = perm(name),
          c = put('Grizzly Bears');
        assert.ok(c.hasSub('Assassin'));
        await g.manifestCard(a, c);
        assert.ok(c.hasSub('Assassin') && c.kw('menace'));
        if (!positive) await kill(s);
        const n = a.hand.length;
        await activate(c, r => r.turnFaceUp);
        assert.equal(a.hand.length, n + positive);
        assert.equal(a.life, own - positive);
        assert.ok(!c.kw('menace'));
        break;
      }
      case 'Najeela, the Blade-Blossom': {
        const { g, b, perm, activate, attack, yes, tokens, available } = start();

        const s = perm(name);
        assert.ok(!available(s));
        g.phase = 'combat';
        g.combat = { attackers: [s] };
        s.tapped = true;
        yes(positive);
        await attack(s);
        assert.equal(tokens('Warrior').length, +positive);
        if (positive) {
          const token = tokens('Warrior')[0];
          assert.ok(token.tapped && token.attacking === b);
        }
        await activate(s);
        assert.ok(!s.tapped && s.kw('trample') && s.kw('lifelink') && s.kw('haste'));
        assert.equal(g._additionalPhases[0].kind, 'combat');
        break;
      }
      case 'Uldaros Theorix': {
        const { g, a, put, play, zone, drive, force, settle } = start();

        const card = put('Divination', 'graveyard'),
          s = put(name),
          n = a.hand.length;
        drive(q =>
          q.type === 'chooseTargets' ? force(q, card) : q.type === 'chooseCards' ? force(q, q.from[0]) : q
        );
        if (positive) await play(s);
        else {
          await g.putPermanentOntoBattlefield(s, a);
          await settle();
        }
        zone(card, positive ? 'exile' : 'graveyard');
        assert.equal(a.hand.length, n - 1 + 2 * positive);
        break;
      }
      case 'Zareth San, the Trickster': {
        const { g, a, b, perm, put, dummy, zone, choices, hit, activate, pick } = start();

        const rogue = perm(dummy('Rogue', ['Creature'], { subtypes: ['Rogue'] })),
          s = put(name),
          card = put('Grizzly Bears', 'graveyard', b);
        g.phase = 'combat';
        g.step = 'blockers';
        g.combat = { attackers: [rogue], blockersDeclared: true };
        rogue.attacking = b;
        pick(rogue);
        await activate(s, r => r.handAbility);
        zone(rogue, 'hand');
        zone(s, 'battlefield');
        assert.ok(s.tapped && s.attacking === b);
        choices({ aim: [card], may: positive });
        await hit(s);
        zone(card, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.ok(card.ctrl === a);
        break;
      }
      case 'Shadow the Hedgehog': {
        const { a, perm, kill } = start();

        const s = perm(name),
          other = perm(positive ? 'Raging Goblin' : 'Grizzly Bears'),
          n = a.hand.length;
        await kill(other);
        assert.equal(a.hand.length, n + positive);
        await kill(s);
        assert.equal(a.hand.length, n + 1 + positive);
        break;
      }
      case 'Rasputin, the Oneiromancer': {
        const { a, b, play, activate, tokens, counter } = start();

        const s = await play();
        assert.equal(counter(s, 'dream'), 1);
        assert.equal(tokens('Goblin', b).length, 1);
        s.sick = false;
        const n = total(a);
        await activate(s, r => !!r.manaAbility === positive);
        assert.equal(counter(s, 'dream'), 0);
        assert.equal(tokens('Knight').length, +!positive);
        assert.equal(total(a), n + positive);
        break;
      }
      case 'Iroh, Grand Lotus': {
        const { g, a, b, perm, put, zone, offer, allowed } = start();

        perm(name);
        const card = put('Divination', 'graveyard');
        const n = a.hand.length;
        if (!positive) {
          g.turnPlayer = b;
          assert.ok(!offer(card));
          g.turnPlayer = a;
        }
        await allowed(card);
        zone(card, 'exile');
        assert.equal(a.hand.length, n + 2);
        break;
      }
      case 'Keruga, the Macrosage': {
        const { a, perm, play } = start();

        perm('Sol Ring');
        perm('Grizzly Bears');
        if (positive) {
          perm('Serra Angel');
          perm('Vampire Nighthawk');
        }
        const n = a.hand.length;
        await play();
        assert.equal(a.hand.length, n + 2 * positive);
        break;
      }
      case 'Pir, Imaginative Rascal': {
        const { g, a, perm, play, zone, choices, top, kill, counter } = start();

        const friend = top('Toothy, Imaginary Friend'),
          host = perm();
        choices({ aim: [a], may: positive, cards: [friend] });
        const s = await play();
        zone(friend, positive ? 'hand' : 'library');
        if (!positive) await kill(s);
        await g.putCountersV91(host, '+1/+1', 2, { by: a });
        assert.equal(counter(host), 2 + positive);
        break;
      }
      case 'Herigast, Erupting Nullkite': {
        const { a, perm, put, play, zone, allowed, yes } = start();

        const card = put('Forest'),
          ally = perm();
        yes(positive);
        await play();
        zone(card, positive ? 'exile' : 'hand');
        assert.equal(a.hand.length, positive ? 3 : 1);
        const spell = put('Serra Angel'),
          n = total(a);
        await allowed(spell, a, r => r.alt?.v91Material === ally.iid);
        zone(ally, 'graveyard');
        zone(spell, 'battlefield');
        assert.equal(total(a), n - 3);
        break;
      }
      case 'Ulamog, the Defiler': {
        const { g, a, b, put, play, zone, targets, settle, top, counter } = start();

        const high = top('Serra Angel', b),
          s = put(name),
          n = b.library.length;
        if (positive) {
          targets(b);
          await play(s);
        } else {
          put('Grizzly Bears', 'exile');
          await g.putPermanentOntoBattlefield(s, a);
          await settle();
        }
        zone(high, positive ? 'exile' : 'library');
        assert.equal(b.library.length, n - Math.ceil(n / 2) * positive);
        assert.equal(counter(s), Math.max(...g.players.flatMap(p => p.exile.map(c => c.mv))));
        break;
      }
      case 'Tyvar the Bellicose': {
        const { g, a, perm, fire, activate, counter } = start();

        perm(name);
        const elf = perm('Llanowar Elves');
        const bear = perm();
        await fire('attackersDeclared', { player: a, attackers: positive ? [elf, bear] : [bear] });
        assert.equal(elf.kw('deathtouch'), positive);
        assert.ok(!bear.kw('deathtouch'));
        await activate(elf, r => r.manaAbility);
        assert.equal(counter(elf), 1);
        g.untap(elf);
        await activate(elf, r => r.manaAbility);
        assert.equal(counter(elf), 1);
        break;
      }
      case 'Melira, the Living Cure': {
        const { g, a, b, perm, dummy, play, zone, targets, activate, kill } = start();

        const s = perm(name),
          host = perm(),
          infect = perm(dummy('Infect', ['Creature'], { kws: ['infect'] }), b);
        await g.damagePlayer(infect, a, 3);
        await g.damagePlayer(infect, a, 2);
        assert.equal(a.poison, 1);
        targets(host);
        await activate(s);
        zone(s, 'exile');
        if (!positive) {
          await g.move(host, 'hand');
          await play(host);
        }
        await kill(host);
        zone(host, positive ? 'battlefield' : 'graveyard');
        break;
      }
      case 'Yarus, Roar of the Old Gods': {
        const { g, a, b, perm, put, play, zone, fire, kill } = start();

        perm(name);
        const c = put('Grizzly Bears');
        if (positive) await g.manifestCard(a, c);
        else await play(c);
        assert.ok(c.kw('haste'));
        const n = a.hand.length;
        await fire('combatDamageGroupToPlayer', { cards: [c], player: b });
        assert.equal(a.hand.length, n + positive);
        await kill(c);
        zone(c, positive ? 'battlefield' : 'graveyard');
        assert.ok(!c.faceDown);
        break;
      }
      case 'Agrus Kos, Eternal Soldier': {
        const { perm, choices, activate, creature } = start();

        const s = perm(name),
          ally = perm(),
          other = creature(),
          mage = perm('Zirda, the Dawnwaker');
        choices({ aim: [s], may: positive });
        await activate(mage);
        assert.ok(s.cur.cantBlock);
        assert.equal(ally.cur.cantBlock, positive);
        assert.ok(!other.cur.cantBlock);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
