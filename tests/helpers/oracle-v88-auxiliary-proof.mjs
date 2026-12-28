import assert from 'node:assert/strict';
import { scenario, stickerSetup, total } from './oracle-scenario.mjs';

export async function operationProofV88Auxiliary(M, entry, op, role, h) {
  const mechanic = {
    'Alter Reality': 'mechanic-flashback',
    Glamerdye: 'mechanic-retrace',
    'Whim of Volrath': 'mechanic-buyback',
  }[entry.raw.name];
  if (op.kind !== 'printed-card-v88' && op.kind !== mechanic) return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Burning Wish':
      case 'Glittering Wish':
      case 'Living Wish':
      case 'Cunning Wish':
      case 'Golden Wish':
      case 'Death Wish':
      case 'Legion Angel': {
        const { a, play, zone, outside, own, pick } = start();

        const prize = {
          'Burning Wish': 'Divination',
          'Glittering Wish': 'Terminate',
          'Living Wish': 'Grizzly Bears',
          'Cunning Wish': 'Opt',
          'Golden Wish': 'Sol Ring',
          'Death Wish': 'Island',
          'Legion Angel': 'Legion Angel',
        }[name];
        const [card] = outside(prize);
        pick(...(positive ? [card] : []));
        const s = await play();
        zone(card, positive ? 'hand' : 'outside-game');
        zone(s, name === 'Legion Angel' ? 'battlefield' : 'exile');
        assert.equal(a.life, name === 'Death Wish' ? Math.floor(own / 2) : own);
        break;
      }
      case 'Extrapolate the Impossible': {
        const { b, play, zone, choices, outside, pick } = start();

        const [x, y] = outside('Sol Ring', 'Grizzly Bears');
        pick(...(positive ? [x, y] : []));
        choices({ cards: [y] }, b);
        await play();
        zone(x, 'outside-game');
        zone(y, positive ? 'hand' : 'outside-game');
        break;
      }
      case 'Wish': {
        const { play, zone, offer, allowed, outside } = start();

        const [x, y] = outside('Grizzly Bears', 'Sol Ring');
        assert.ok(!offer(x));
        await play();
        assert.ok(offer(x) && offer(y));
        const card = positive ? x : y;
        await allowed(card);
        zone(card, 'battlefield');
        assert.ok(!offer(positive ? y : x));
        break;
      }
      case "Mastermind's Acquisition": {
        const { play, zone, choices, top, outside } = start();

        const [x] = outside('Grizzly Bears'),
          y = top('Sol Ring');
        choices({ options: [positive ? 'outside' : 'library'], cards: [positive ? x : y] });
        await play();
        zone(x, positive ? 'hand' : 'outside-game');
        assert.equal(y.zone === 'hand', !positive);
        break;
      }
      case 'Coax from the Blind Eternities': {
        const { put, play, zone, outside, pick } = start();

        const [x] = outside('Eldrazi Mimic'),
          y = put('Eldrazi Mimic', 'exile');
        pick(positive ? x : y);
        await play();
        zone(x, positive ? 'hand' : 'outside-game');
        zone(y, positive ? 'exile' : 'hand');
        break;
      }
      case 'Turtles Forever': {
        const { play, choices, top, outside } = start();

        const legends = [
          'Isamaru, Hound of Konda',
          'Yargle, Glutton of Urborg',
          'Ghalta, Primal Hunger',
          'Thalia, Guardian of Thraben',
        ];
        const selected = positive ? outside(...legends) : legends.map(n => top(n));
        choices({ options: [positive ? 'outside' : 'library'], cards: [selected] });
        await play();
        assert.equal(selected.filter(c => c.zone === 'hand').length, 2);
        assert.equal(selected.filter(c => c.zone === 'library').length, 2);
        break;
      }
      case 'Alter Reality':
      case 'Glamerdye':
      case 'Sleight of Mind':
      case 'Spectral Shift':
      case 'Artificial Evolution':
      case 'Magical Hack':
      case 'Trait Doctoring':
      case 'Whim of Volrath':
      case 'Mind Bend':
      case 'Crystal Spray': {
        const { g, a, perm, put, play, zone, choices, offer, allowed } = start();

        const kind = name === 'Artificial Evolution' ? 'creature' : name === 'Magical Hack' ? 'land' : 'color';
        const [from, to] =
          kind === 'creature'
            ? ['Goblin', positive ? 'Elf' : 'Angel']
            : kind === 'land'
              ? ['Island', positive ? 'Swamp' : 'Forest']
              : ['black', positive ? 'green' : 'red'];
        if (kind === 'land') {
          perm('Island');
          perm(to);
        }
        const host = perm(kind === 'land' ? 'Sea Serpent' : kind === 'creature' ? 'Goblin Matron' : 'White Knight');
        const original = host.def.oracle,
          alternate = op.kind === mechanic,
          grave = alternate && name !== 'Whim of Volrath';
        const land = put('Swamp'),
          spell = put(name, grave ? 'graveyard' : 'hand'),
          hand = a.hand.length;
        choices({
          aim: [host],
          options: [
            ...(['Mind Bend', 'Trait Doctoring', 'Whim of Volrath', 'Crystal Spray'].includes(name) ? [kind] : []),
            from,
            to,
          ],
          mode: name === 'Spectral Shift' ? 1 : undefined,
          may: alternate && positive,
        });
        if (grave) {
          if (!positive) await g.move(host, 'hand');
          if (!positive) {
            assert.ok(!offer(spell));
            break;
          }
          const before = total(a);
          await allowed(spell);
          assert.ok(total(a) < before);
          zone(spell, name === 'Alter Reality' ? 'exile' : 'graveyard');
          zone(land, name === 'Glamerdye' ? 'graveyard' : 'hand');
        } else {
          const before = total(a);
          await play(spell);
          if (alternate) {
            zone(spell, positive ? 'hand' : 'graveyard');
            assert.equal(total(a), before - (positive ? 3 : 1));
          }
        }
        assert.equal(host.def.oracle, original.replaceAll(new RegExp('\\b' + from + '\\b', 'g'), to));
        assert.ok(host.def.oracle.includes(to));
        if (name === 'Crystal Spray') assert.equal(a.hand.length, hand);
        await g.move(host, 'hand');
        assert.equal(host.def.oracle, original);
        break;
      }
      case '_____ Bird Gets the Worm':
      case 'Wizards of the _____':
      case '_____ _____ _____ Trespasser': {
        const { g, a, play, zone, choices, top, activate, own } = start();

        const key = stickerSetup(M, g, a),
          card = top('Sol Ring');
        choices({ options: [positive ? key('Minotaur') : 'none'], cards: [card] });
        const s = await play();
        assert.equal(s.meta.stickersV87?.length || 0, +positive);
        if (name.startsWith('Wizards')) zone(card, positive ? 'hand' : 'library');
        else if (name.includes('Bird')) assert.equal(a.life, own + 4 * positive);
        else {
          const before = s.power;
          await activate(s);
          assert.equal(s.power, before + positive);
        }
        break;
      }
      case 'Chicken Troupe':
      case 'Clandestine Chameleon':
      case 'Carnival Carnivore':
      case 'Glitterflitter':
      case 'Minotaur de Force':
      case 'Ticketomaton': {
        const { g, a, perm, play, choices } = start();

        const key = stickerSetup(M, g, a),
          host = perm(),
          clone = name === 'Clandestine Chameleon';
        if (clone) await g.getTicketsV87(a, 1);
        choices({ cards: [positive ? host : []], options: [key(clone ? 'Flying' : 'Minotaur')] });
        const s = await play();
        assert.equal(host.meta.stickersV87?.length || 0, +positive);
        assert.equal(a.counters.ticket, clone ? (positive ? 0 : 3) : 1);
        if (clone) {
          assert.equal(host.kw('flying'), positive);
          assert.equal(s.kw('flying'), positive);
        }
        break;
      }
      case 'Scampire': {
        const { g, a, put, play, zone, targets, choices, fire, activate, available } = start();

        const key = stickerSetup(M, g, a),
          host = put('Grizzly Bears', 'graveyard');
        choices({ cards: [positive ? host : []], options: [key('Ancestral')] });
        const s = await play();
        assert.equal(a.counters.ticket, 1);
        assert.equal(available(s), positive);
        if (positive) {
          targets(host);
          await activate(s);
          zone(host, 'battlefield');
          assert.ok(host.kw('haste'));
          await fire('endStep');
          zone(host, 'exile');
        }
        break;
      }
      case 'Proficient Pyrodancer':
      case 'Goblin Airbrusher':
      case 'Grabby Tabby':
      case 'Big Winner':
      case 'Robo-Piñata':
      case 'Unlawful Entry':
      case 'A Good Day to Pie': {
        const { g, a, perm, play, zone, targets, choices, settle, activate, kill, count, creature } = start();

        const key = stickerSetup(M, g, a),
          host = perm(),
          enemy = creature(),
          art = name === 'Unlawful Entry' || name === 'Proficient Pyrodancer';
        const sticker = key(art ? 'art' : 'Ancestral');
        if (name === 'Proficient Pyrodancer') {
          choices({ cards: [positive ? host : []], options: [sticker] });
          const s = await play();
          assert.equal(host.meta.stickersV87?.[0]?.kind === 'art', positive);
          if (positive) {
            targets(host);
            await activate(s);
            assert.equal(host.power, 4);
            assert.ok(host.kw('menace'));
          }
        } else if (name === 'Robo-Piñata') {
          const s = await play();
          choices({ mode: +positive, cards: [host], options: [sticker] });
          await kill(s);
          assert.equal(a.counters.ticket || 0, positive ? 0 : 2);
          assert.equal(host.meta.stickersV87?.length || 0, +positive);
        } else {
          if (art) targets(host);
          else if (name === 'A Good Day to Pie') targets([host, enemy]);
          const s = await play();
          if (art) assert.ok(host.kw('flying') && host.power === 3);
          if (name === 'A Good Day to Pie') assert.ok(host.tapped && enemy.tapped);
          choices({ options: [name === 'Goblin Airbrusher' && positive ? key('art') : sticker], may: positive });
          if (positive || name === 'Goblin Airbrusher') await g.placeStickerV87({ g, you: a, src: s }, host);
          await settle();
          if (name === 'Goblin Airbrusher') assert.equal(count('Treasure'), positive ? 2 : 1);
          else if (['Grabby Tabby', 'Big Winner'].includes(name))
            assert.equal(s.kw(name === 'Grabby Tabby' ? 'vigilance' : 'trample'), positive);
          else zone(s, positive ? 'hand' : 'graveyard');
        }
        break;
      }
      case 'Command Performance':
      case 'Step Right Up':
      case 'Coming Attraction':
      case 'Soul Swindler':
      case 'Rad Rascal':
      case 'Monitor Monitor':
      case 'Quick Fixer':
      case 'Draconian Gate-Bot':
      case 'Black Hole':
      case 'Down for Repairs': {
        const { g, a, b, perm, put, play, zone, targets, choices, settle, hit, yes, creature } = start();

        const attractions = ['Information Booth', 'Concession Stand'];
        const ride = () => g.bf().filter(c => c.hasSub('Attraction'));
        stickerSetup(M, g, a, positive ? attractions : ['Information Booth']);
        if (name === 'Black Hole') {
          const one = creature(),
            two = creature();
          const [s] = await g.openAttractionV87(a);
          await settle();
          if (positive) {
            await g.visitAttractionV87(s);
            await settle();
          }
          targets(one, positive ? [two] : []);
          await play();
          zone(one, 'graveyard');
          zone(two, positive ? 'graveyard' : 'battlefield');
        } else if (name === 'Down for Repairs') {
          g.initializeAuxiliaryV87(b, { attractions: ['Information Booth'] });
          const [s] = await g.openAttractionV87(b);
          await settle();
          const card = put('Sol Ring', 'hand', b);
          choices({ aim: [b, positive ? s : []], cards: [card] });
          await play();
          zone(card, 'graveyard');
          zone(s, positive ? 'command' : 'battlefield');
        } else if (name === 'Draconian Gate-Bot') {
          const [s] = await g.openAttractionV87(a);
          await settle();
          choices({ mode: positive ? 0 : 1, aim: [s] });
          await play();
          assert.equal(ride().length, positive ? 2 : 0);
        } else if (name === 'Command Performance') {
          choices({ options: ['0', positive ? '2' : '1'] });
          g.rnd = () => 0.99;
          await play();
          assert.equal(ride().length, 1);
          assert.equal(a.counters.ticket || 0, positive ? 2 : 0);
          assert.equal(a.turnState.attractionsVisitedV87 || 0, +!positive);
        } else {
          if (name === 'Coming Attraction') choices({ cards: [positive ? a.library.at(-1) : []], may: positive });
          const s = await play();
          if (name === 'Quick Fixer') await hit(positive ? s : perm());
          assert.equal(
            ride().length,
            name === 'Step Right Up' ? 1 + positive : name === 'Quick Fixer' ? +positive : 1
          );
          if (name === 'Coming Attraction') assert.equal(g.bf().filter(c => c.is('Land')).length, +positive);
          if (name === 'Soul Swindler') {
            if (positive) {
              await g.visitAttractionV87(ride()[0]);
              await settle();
            }
            assert.equal(s.kw('indestructible'), positive);
          }
          if (name === 'Monitor Monitor') {
            let next = 0;
            g.rnd = () => (next++ ? 0.99 : 0);
            yes(positive);
            const before = total(a),
              [die] = await g.rollDice(a, 6, 1);
            await settle();
            assert.equal(die, positive ? 6 : 1);
            assert.equal(total(a), before - positive);
          }
        }
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
