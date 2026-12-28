import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV92Fronts(M, entry, op, role, h) {
  if (op.kind !== 'complete-face-v92' || entry.oracleFace !== 'front') return null;
  for (const positive of [true, false]) {
    const {
      name,
      g,
      a,
      b,
      decisions,
      perm,
      put,
      dummy,
      play,
      zone,
      targets,
      drive,
      force,
      choices,
      offer,
      allowed,
      top,
    } = scenario(M, entry, role, h);
    const outside = (...outsideGame) => {
      g.initializeAuxiliaryV87(a, { outsideGame });
      return a.outsideGameV87.slice();
    };
    const count = (k, p = a) => g.bf().filter(x => x.ctrl === p && x.isToken && x.hasSub(k)).length;
    const life = b.life,
      own = a.life;
    const creature = (p = b) => perm('Grizzly Bears', p);
    const tokens = (type, p = a) => g.creatures(p).filter(c => c.isToken && c.hasSub(type));
    const pick = (...cards) => drive(q => (q.type === 'chooseCards' ? force(q, ...cards) : q));

    const counter = (c, k = '+1/+1') => c.counters[k] || 0;
    switch (op.name) {
      case 'Invasion of Azgol': {
        const host = positive ? creature() : perm(),
          p = positive ? b : a;
        targets(p);
        await play();
        zone(host, 'graveyard');
        assert.equal(p.life, (positive ? life : own) - 1);
        break;
      }
      case 'Invasion of Ixalan': {
        const card = top('Grizzly Bears'),
          other = top('Divination');
        choices({ cards: [positive ? card : []] });
        await play();
        zone(card, positive ? 'hand' : 'library');
        assert.ok(a.library.slice(0, 5).includes(other));
        break;
      }
      case 'Invasion of Ikoria': {
        const card = put('Grizzly Bears', positive ? 'graveyard' : 'library');
        choices({ cards: [card], x: 2 });
        const n = total(a);
        await play();
        assert.equal(total(a), n - 4);
        zone(card, 'battlefield');
        break;
      }
      case 'Invasion of Karsus': {
        const ally = perm(),
          foe = perm(positive ? 'Serra Angel' : 'Grizzly Bears', b);
        await play();
        zone(ally, 'graveyard');
        zone(foe, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.equal(foe.damage, 3);
        break;
      }
      case 'Invasion of Muraganda': {
        const ally = perm(),
          foe = creature();
        targets(ally, positive ? foe : []);
        await play();
        assert.equal(counter(ally), 1);
        assert.equal(ally.damage, 2 * positive);
        zone(foe, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Invasion of Pyrulea': {
        for (let i = 0; i < 6; i++) top(positive ? 'Forest' : 'Divination');
        const n = a.hand.length;
        await play();
        assert.ok(decisions.some(r => r.q.type === 'scry'));
        assert.equal(a.hand.length, n + positive);
        break;
      }
      case 'Invasion of Eldraine': {
        const n = positive ? 3 : 1;
        for (let i = 0; i < n; i++) put('Island', 'hand', b);
        targets(b);
        await play();
        assert.equal(b.graveyard.length, Math.min(n, 2));
        assert.equal(b.hand.length, n - Math.min(n, 2));
        break;
      }
      case 'Invasion of Kamigawa': {
        const c = positive ? creature() : perm('Sol Ring', b);
        targets(c);
        await play();
        assert.ok(c.tapped);
        assert.equal(counter(c, 'stun'), 1);
        break;
      }
      case 'Invasion of New Phyrexia': {
        const n = positive ? 3 : 0;
        choices({ x: n });
        await play();
        assert.equal(tokens('Knight').length, n);
        assert.ok(tokens('Knight').every(c => c.kw('vigilance') && c.power === 2));
        break;
      }
      case 'Invasion of Zendikar': {
        const land = top('Island'),
          forest = top('Forest');
        choices({ cards: [positive ? [land, forest] : []] });
        await play();
        for (const c of [land, forest]) {
          zone(c, positive ? 'battlefield' : 'library');
          if (positive) assert.ok(c.tapped);
        }
        break;
      }
      case 'Invasion of Regatha': {
        const c = creature();
        targets(b, positive ? c : []);
        await play();
        assert.equal(b.life, life - 4);
        assert.equal(c.damage, +positive);
        break;
      }
      case 'Invasion of New Capenna': {
        const host = perm(),
          foe = creature();
        choices({ cards: [positive ? host : []], aim: [foe] });
        await play();
        zone(host, positive ? 'graveyard' : 'battlefield');
        zone(foe, positive ? 'exile' : 'battlefield');
        break;
      }
      case 'Invasion of Tarkir': {
        const dragon = put('Shivan Dragon');
        choices({ cards: [positive ? dragon : []], aim: [b] });
        await play();
        zone(dragon, 'hand');
        assert.equal(b.life, life - 2 - positive);
        break;
      }
      case 'Invasion of Kaldheim': {
        const c = put('Grizzly Bears');
        if (positive) put('Sol Ring');
        const n = a.hand.length;
        await play();
        assert.equal(a.hand.length, n);
        zone(c, 'exile');
        await allowed(c);
        zone(c, 'battlefield');
        break;
      }
      case 'Invasion of Fiora': {
        const legend = perm('Najeela, the Blade-Blossom'),
          foe = creature();
        choices({ options: [positive ? 'legendary' : 'nonlegendary'] });
        await play();
        zone(legend, positive ? 'graveyard' : 'battlefield');
        zone(foe, positive ? 'battlefield' : 'graveyard');
        break;
      }
      case 'Invasion of Vryn': {
        const before = put('Forest'),
          after = top('Grizzly Bears'),
          n = a.library.length;
        pick(positive ? before : after);
        await play();
        assert.equal(a.library.length, n - 3);
        assert.equal(a.hand.length, 3);
        zone(before, positive ? 'graveyard' : 'hand');
        zone(after, positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Invasion of Ravnica': {
        const c = perm(positive ? 'Sol Ring' : 'Grizzly Bears', b),
          guard = perm('Baleful Strix', b);
        targets(c);
        await play();
        zone(c, 'exile');
        zone(guard, 'battlefield');
        assert.ok(!decisions.some(d => d.q.type === 'chooseTargets' && d.q.candidates.includes(guard)));
        break;
      }
      case 'Invasion of Segovia': {
        const p = positive ? a : b;
        g.turnPlayer = p;
        await play(put(name, 'hand', p), {}, p);
        assert.equal(tokens('Kraken', p).length, 2);
        assert.ok(tokens('Kraken', p).every(c => c.kw('trample') && c.power === 1));
        break;
      }
      case 'Invasion of Tolvada': {
        const card = put(positive ? 'Grizzly Bears' : 'Sol Ring', 'graveyard');
        targets(card);
        await play();
        zone(card, 'battlefield');
        break;
      }
      case 'Invasion of Gobakhan': {
        const card = put('Grizzly Bears', 'hand', b),
          land = put('Island', 'hand', b);
        choices({ aim: [b], cards: [positive ? card : []] });
        await play();
        zone(land, 'hand');
        zone(card, positive ? 'exile' : 'hand');
        g.turnPlayer = b;
        const n = total(b);
        await allowed(card, b);
        zone(card, 'battlefield');
        assert.equal(total(b), n - 2 - 2 * positive);
        break;
      }
      case 'Invasion of Xerex': {
        const host = creature();
        targets(positive ? host : []);
        await play();
        zone(host, positive ? 'hand' : 'battlefield');
        break;
      }
      case 'Invasion of Alara': {
        const bear = top('Grizzly Bears'),
          rock = top('Sol Ring'),
          land = top('Forest'),
          n = a.library.length;
        choices({ cards: [positive ? rock : [], bear] });
        const before = total(a);
        await play();
        assert.equal(total(a), before - 5);
        zone(bear, 'hand');
        zone(rock, positive ? 'battlefield' : 'library');
        assert.ok(a.library.slice(0, 2).includes(land));
        assert.equal(a.library.length, n - 1 - positive);
        break;
      }
      case 'Invasion of Arcavios': {
        const card = positive ? outside('Divination')[0] : put('Divination', 'graveyard');
        pick(card);
        await play();
        zone(card, 'hand');
        if (positive) {
          assert.ok(a.outsideGameV87 === a['outside-game']);
          assert.ok(!a.outsideGameV87.includes(card));
        }
        break;
      }
      case 'Invasion of Innistrad': {
        const c = perm(dummy('Guardian', ['Creature'], { power: '4', toughness: positive ? '13' : '14' }), b);
        const card = put(name);
        g.turnPlayer = b;
        assert.ok(offer(card));
        targets(c);
        await play(card);
        zone(c, positive ? 'graveyard' : 'battlefield');
        if (!positive) {
          assert.equal(c.toughness, 1);
          await g.runCleanupPhaseV80(b);
          assert.equal(c.toughness, 14);
        }
        break;
      }
      case 'Invasion of Moag': {
        const first = perm(),
          second = perm('Serra Angel', positive ? a : b);
        await play();
        assert.equal(counter(first), 1);
        assert.equal(counter(second), +positive);
        break;
      }
      case 'Invasion of Shandalar': {
        const cards = ['Grizzly Bears', 'Forest', 'Sol Ring'].map(n => put(n, 'graveyard'));
        targets(positive ? cards : []);
        await play();
        for (const card of cards) zone(card, positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Invasion of Theros': {
        const card = top(positive ? 'Curse of Opulence' : 'Keranos, God of Storms');
        pick(card);
        await play();
        zone(card, 'hand');
        break;
      }
      case 'Invasion of Kaladesh':
      case 'Invasion of Belenon': {
        const p = positive ? a : b;
        g.turnPlayer = p;
        await play(put(name, 'hand', p), {}, p);
        const thopter = op.name === 'Invasion of Kaladesh',
          made = tokens(thopter ? 'Thopter' : 'Knight', p);
        assert.equal(made.length, 1);
        assert.ok(made[0].kw(thopter ? 'flying' : 'vigilance'));
        assert.equal(made[0].power, thopter ? 1 : 2);
        break;
      }
      case 'Invasion of Lorwyn': {
        const other = creature(),
          elf = perm('Llanowar Elves', b);
        perm('Forest');
        if (positive) perm('Island');
        await play();
        zone(other, positive ? 'graveyard' : 'battlefield');
        zone(elf, 'battlefield');
        break;
      }
      case 'Invasion of Dominaria': {
        const p = positive ? a : b,
          n = p.life,
          drawn = top('Grizzly Bears', p);
        g.turnPlayer = p;
        await play(put(name, 'hand', p), {}, p);
        assert.equal(p.life, n + 4);
        zone(drawn, 'hand');
        break;
      }
      case 'Invasion of Mercadia':
      case 'Invasion of Ergamon': {
        const card = put('Grizzly Bears'),
          n = a.library.length,
          treasure = op.name === 'Invasion of Ergamon';
        choices({ cards: [positive ? card : []] });
        await play();
        zone(card, positive ? 'graveyard' : 'hand');
        assert.equal(count('Treasure'), +treasure);
        assert.equal(a.library.length, n - (treasure ? 1 : 2) * positive);
        break;
      }
      case 'Invasion of Ulgrotha': {
        const c = creature();
        targets(positive ? c : b);
        await play();
        assert.equal(a.life, own + 3);
        zone(c, positive ? 'graveyard' : 'battlefield');
        assert.equal(b.life, life - 3 * !positive);
        break;
      }
      case 'Invasion of Amonkhet': {
        const card = put('Grizzly Bears', 'hand', b),
          n = a.library.length,
          m = b.library.length;
        if (!positive) await g.move(card, 'library');
        await play();
        assert.equal(a.library.length, n - 4);
        assert.equal(b.library.length, m - 3 + !positive);
        assert.equal(b.graveyard.length, 3 + positive);
        assert.equal(a.graveyard.length, 3);
        assert.equal(a.hand.length, 1);
        break;
      }
      case 'Invasion of Kylem': {
        const c = perm(),
          other = perm();
        targets(positive ? [c, other] : []);
        await play();
        for (const card of [c, other]) {
          assert.equal(card.power, 2 + 2 * positive);
          assert.equal(card.kw('vigilance'), positive);
          assert.equal(card.kw('haste'), positive);
        }
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
