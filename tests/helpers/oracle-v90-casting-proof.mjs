import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV90Casting(M, entry, op, role, h) {
  if (op.kind !== 'legend-rule-v90') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'The Capitoline Triad': {
        const { a, perm, put, dummy, play, activate, pick, available } = start();

        const relic = dummy('Monument', ['Artifact'], { cost: '{10}' }),
          host = perm();
        const evidence = Array.from({ length: positive ? 3 : 2 }, () => put(relic, 'graveyard')),
          pool = total(a);
        const s = await play();
        assert.equal(total(a), pool - 10 + evidence.length);
        assert.equal(available(s), positive);
        if (positive) {
          pick(...evidence);
          await activate(s);
          assert.ok(evidence.every(c => c.zone === 'exile'));
          assert.equal(host.power, 9);
          assert.equal(host.toughness, 9);
        }
        break;
      }
      case 'Lutri, the Spellchaser': {
        const { g, a, put, announce, play, targets, settle } = start();

        const card = put(name),
          n = a.library.length,
          spell = await announce(put('Divination'));
        targets(spell);
        if (positive) await play(card);
        else {
          await g.putPermanentOntoBattlefield(card, a);
          await settle();
        }
        assert.equal(a.library.length, n - 2 - 2 * positive);
        break;
      }
      case 'Maralen, Fae Ascendant': {
        const { a, b, put, play, zone, targets, offer, allowed, top } = start();

        const spell = top('Sol Ring', b),
          other = top('Opt', b),
          n = b.library.length;
        targets(b, b);
        await play();
        zone(spell, 'exile');
        zone(other, 'exile');
        assert.ok(offer(spell));
        const pool = total(a);
        await allowed(spell);
        assert.equal(total(a), pool);
        assert.ok(!offer(other));
        await play(put(positive ? 'Llanowar Elves' : 'Grizzly Bears'));
        assert.equal(b.library.length, n - 2 - 2 * positive);
        break;
      }
      case 'Katara, Seeking Revenge': {
        const { put, play, zone, choices, top } = start();

        const card = top('Grizzly Bears');
        if (positive) put('Environmental Sciences', 'graveyard');
        choices({ cards: [card], may: positive });
        const s = await play();
        zone(card, positive ? 'hand' : 'graveyard');
        assert.equal(s.power, Number(s.def.power) + positive);
        break;
      }
      case 'The Fantastic Four': {
        const { a, b, perm, put, dummy, play, choices, life, tokens, counter } = start();

        const host = perm();
        choices({ mode: positive ? 0 : 1 });
        await play();
        assert.equal(tokens('Wall').length, +positive);
        assert.equal(b.life, life - 3 * !positive);
        const before = a.library.length;
        choices({ mode: positive ? 2 : 3, aim: [host] });
        await play(put(dummy('Four mana', ['Artifact'], { cost: '{4}' })));
        assert.equal(counter(host), 2 * positive);
        assert.equal(a.library.length, before - !positive);
        break;
      }
      case 'Varolz, the Scar-Striped': {
        const { perm, put, play, zone, targets, choices, activate, kill, counter } = start();

        const s = await play(),
          card = put('Grizzly Bears', 'graveyard'),
          ally = perm();
        if (positive) {
          targets(ally);
          await activate(card, r => r.gyAbility);
          zone(card, 'exile');
          assert.equal(counter(ally), 2);
        } else {
          choices({ cards: [ally] });
          await activate(s);
          zone(ally, 'graveyard');
          await kill(s);
          zone(s, 'battlefield');
          assert.ok(s.tapped);
        }
        break;
      }
      case 'Valgavoth, Terror Eater': {
        const { a, b, play, zone, offer, allowed, kill, own, creature } = start();

        await play();
        const c = creature(positive ? b : a);
        await kill(c);
        zone(c, positive ? 'exile' : 'graveyard');
        assert.equal(!!offer(c), positive);
        if (positive) {
          const pool = total(a);
          await allowed(c);
          assert.equal(total(a), pool);
          assert.equal(a.life, own - c.mv);
          zone(c, 'battlefield');
        }
        break;
      }
      case 'Tinybones, Bauble Burglar': {
        const { g, a, b, perm, put, play, zone, choices, allowed, activate, counter } = start();

        const s = perm(name),
          card = put(positive ? 'Grizzly Bears' : 'Island', 'hand', b);
        choices({ cards: [card] }, b);
        await activate(s);
        zone(card, 'exile');
        assert.equal(counter(card, 'stash'), 1);
        if (positive) await allowed(card);
        else {
          assert.ok(g.playableLands(a).some(x => (x.card || x) === card));
          await play(card);
        }
        zone(card, 'battlefield');
        assert.ok(card.ctrl === a);
        break;
      }
      case 'Lurrus of the Dream-Den':
      case 'Leonardo, Sewer Samurai':
      case 'Rivaz of the Claw': {
        const { put, play, zone, offer, allowed, kill, counter } = start();

        const leo = name.startsWith('Leonardo'),
          dragon = name.startsWith('Rivaz'),
          s = await play();
        const spell = dragon ? 'Shivan Dragon' : leo ? 'Llanowar Elves' : 'Grizzly Bears';
        const first = put(positive ? spell : 'Serra Angel', 'graveyard'),
          next = put(spell, 'graveyard');
        assert.equal(!!offer(first), positive);
        assert.ok(offer(next));
        if (positive) {
          await allowed(first);
          zone(first, 'battlefield');
          assert.equal(!!offer(next), leo);
          assert.equal(counter(first, 'finality'), +leo);
          await kill(first);
          zone(first, leo || dragon ? 'exile' : 'graveyard');
        } else {
          await kill(s);
          assert.ok(!offer(next));
        }
        break;
      }
      case 'Spider-Man 2099': {
        const { a, b, perm, put, play, targets, fire, offer, allowed, life } = start();

        const s = put(name);
        a.turnsStarted = 3;
        assert.ok(!offer(s));
        a.turnsStarted = 4;
        await play(s);
        if (positive) {
          perm('Lurrus of the Dream-Den');
          await allowed(put('Grizzly Bears', 'graveyard'));
        }
        targets(b);
        await fire('endStep');
        assert.equal(b.life, life - s.power * positive);
        break;
      }
      case 'Wan Shi Tong, All-Knowing': {
        const { g, b, play, zone, targets, choices, creature, tokens } = start();

        const foe = creature(),
          n = b.library.length;
        targets(foe);
        choices({ options: [positive ? 'second' : 'bottom'] }, b);
        await play();
        zone(foe, 'library');
        assert.ok(b.library[positive ? n - 1 : 0] === foe);
        const spirits = tokens('Spirit');
        assert.equal(spirits.length, 2);
        assert.ok(!g.canBlock(spirits[0], creature()));
        break;
      }
      case "Katara, Water Tribe's Hope": {
        const { g, b, play, choices, activate, tokens, available } = start();

        const s = await play(),
          token = tokens('Ally')[0];
        assert.equal(token.power, 1);
        if (positive) {
          choices({ x: 3 });
          await activate(s);
          assert.equal(token.power, 3);
          assert.equal(s.toughness, 3);
        } else {
          g.turnPlayer = b;
          assert.ok(!available(s));
        }
        break;
      }
      case 'Zethi, Arcane Blademaster': {
        const { a, put, play, zone, drive, force, choices, attack, counter } = start();

        const card = put('Opt', 'graveyard');
        choices({ x: +positive, aim: [positive ? card : []] });
        const s = await play();
        zone(card, positive ? 'exile' : 'graveyard');
        assert.equal(counter(card, 'kick'), +positive);
        const n = a.hand.length;
        drive(q =>
          q.type === 'chooseCards' && q.from.some(c => c.name === 'Opt')
            ? force(
                q,
                q.from.find(c => c.name === 'Opt')
              )
            : q
        );
        await attack(s);
        assert.equal(a.hand.length, n + positive);
        break;
      }
      case 'Gale, Waterdeep Prodigy': {
        const { a, put, play, zone, choices } = start();

        const s = await play(),
          card = put('Divination', 'graveyard'),
          n = a.hand.length;
        choices({ aim: [s, positive ? card : []], cards: [card] });
        await play(put('Giant Growth'));
        zone(card, positive ? 'exile' : 'graveyard');
        assert.equal(a.hand.length, n + 2 * positive);
        break;
      }
      case 'Kagha, Shadow Archdruid': {
        const { g, a, put, play, zone, offer, allowed, top, attack } = start();

        const s = await play(),
          old = put('Grizzly Bears', 'graveyard'),
          land = top('Island'),
          spell = top('Grizzly Bears');
        await attack(s);
        assert.ok(s.kw('deathtouch'));
        zone(land, 'graveyard');
        zone(spell, 'graveyard');
        assert.ok(!offer(old));
        const landAllowed = () => g.playableLands(a).some(x => (x.card || x) === land);
        assert.ok(landAllowed() && offer(spell));
        if (positive) await allowed(spell);
        else await play(land);
        assert.ok(!landAllowed() && !offer(spell));
        zone(positive ? spell : land, 'battlefield');
        break;
      }
      case 'Neyith of the Dire Hunt': {
        const { a, perm, play, choices, fire, creature } = start();

        await play();
        const ally = perm();
        const foe = creature();
        const n = a.library.length;
        choices({ aim: [ally], may: positive });
        await fire('beginCombat');
        assert.equal(ally.power, positive ? 4 : 2);
        assert.equal(!!ally.cur.mustBeBlocked, positive);
        await fire('becomesBlocked', { attacker: ally, blocker: foe, card: ally });
        assert.equal(a.library.length, n - 1);
        break;
      }
      case 'Vazi, Keen Negotiator': {
        const { g, a, b, play, targets, settle, activate, count } = start();

        const s = await play();
        if (positive) await g.makeTokens(M.TOKENS.treasure, a, { n: 2 });
        await settle();
        targets(b);
        await activate(s);
        assert.equal(count('Treasure', b), 2 * positive);
        break;
      }
      case 'Zevlor, Elturel Exile': {
        const { g, a, b, perm, put, play, choices, activate, life, own } = start();

        const third = g.addPlayer('Third', { name: 'Third' }, b.controller, true),
          s = perm(name),
          initialLife = third.life;
        if (positive) await activate(s);
        choices({ aim: [b], cards: [third] });
        await play(put('Lightning Bolt'));
        assert.equal(b.life, life - 3);
        assert.equal(third.life, initialLife - 3 * positive);
        assert.equal(a.life, own);
        break;
      }
      case 'Patron of the Akki':
      case 'Patron of the Moon': {
        const { a, perm, put, dummy, play, zone, choices, allowed, activate, attack } = start();

        const moon = name.endsWith('Moon'),
          c = put(name),
          ally = perm(),
          host = perm(dummy('Offering', ['Creature'], { cost: '{3}', subtypes: [moon ? 'Moonfolk' : 'Goblin'] }));
        const pool = total(a);
        if (positive) await allowed(c, a, r => r.alt?.v90Mode === 'offering');
        else await play(c);
        zone(host, positive ? 'graveyard' : 'battlefield');
        assert.equal(total(a), pool - c.mv + 3 * positive);
        if (moon) {
          const lands = [put('Forest'), put('Island')];
          choices({ cards: [lands] });
          await activate(c);
          assert.ok(lands.every(l => l.zone === 'battlefield' && l.tapped));
        } else {
          await attack(c);
          assert.equal(ally.power, 4);
        }
        break;
      }
      case 'Korvold, Gleeful Glutton': {
        const { g, a, perm, play, settle, hit, counter } = start();

        const ally = perm(),
          rock = perm('Sol Ring');
        if (positive) {
          await g.sacrificeMany(a, [ally, rock]);
          await settle();
        }
        const pool = total(a),
          s = await play(),
          n = a.hand.length;
        assert.equal(total(a), pool - s.mv + 2 * positive);
        await hit(s);
        assert.equal(counter(s), 2 * positive);
        assert.equal(a.hand.length, n + 2 * positive);
        break;
      }
      case 'Xanathar, Guild Kingpin': {
        const { a, b, put, play, zone, targets, fire, offer, allowed, top } = start();

        await play();
        const spell = top('Grizzly Bears', b);
        const response = put('Opt', 'hand', b);
        assert.ok(offer(response, b));
        targets(b);
        await fire('upkeep', { player: positive ? a : b });
        assert.equal(!!offer(response, b), !positive);
        assert.equal(!!offer(spell), positive);
        if (positive) {
          await allowed(spell);
          zone(spell, 'battlefield');
          assert.ok(spell.ctrl === a);
        }
        break;
      }
      case 'Etrata, Deadly Fugitive': {
        const { a, b, perm, dummy, play, zone, choices, hit, top, activate } = start();

        await play();
        const assassin = perm(dummy('Silent', ['Creature'], { subtypes: ['Assassin'] }));
        const card = top(positive ? 'Grizzly Bears' : 'Divination', b);
        await hit(assassin);
        zone(card, 'battlefield');
        assert.ok(card.faceDown && card.ctrl === a);
        const n = a.hand.length;
        choices({ cards: [card] });
        await activate(card);
        if (positive) {
          assert.ok(!card.faceDown && card.ctrl === a);
          assert.equal(card.name, 'Grizzly Bears');
        } else {
          zone(card, 'graveyard');
          assert.equal(a.hand.length, n + 2);
        }
        break;
      }
      case 'Captain America, First Avenger': {
        const { b, perm, play, targets, choices, fire, activate, life, available } = start();

        const s = await play(),
          gear = perm('Swiftfoot Boots');
        targets(positive ? gear : []);
        await fire('beginCombat');
        assert.equal(gear.attachedTo === s.iid, positive);
        assert.equal(available(s), positive);
        if (positive) {
          choices({ aim: [b], cards: [gear] });
          await activate(s);
          assert.equal(b.life, life - gear.mv);
          assert.ok(!gear.attachedTo);
        }
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
