import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV95Upkeep(M, entry, op, role, h) {
  if (op.kind !== 'paper-permanent-v95') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Flowstone Sculpture': {
        const { perm, put, zone, choices, activate, counter } = start();

        const s = perm(name),
          fee = put('Forest');
        choices({ cards: [fee], options: [positive ? 'counter' : 'trample'] });
        await activate(s);
        zone(fee, 'graveyard');
        assert.equal(counter(s), +positive);
        assert.equal(s.kw('trample'), !positive);
        break;
      }
      case 'Gabriel Angelfire': {
        const { b, perm, choices, fire } = start();

        const s = perm(name),
          keyword = positive ? 'flying' : 'first strike';
        choices({ options: [keyword, 'trample'] });
        await fire('upkeep');
        assert.ok(s.kw(keyword));
        await fire('upkeep', { player: b });
        assert.ok(s.kw(keyword));
        await fire('upkeep');
        assert.ok(!s.kw(keyword) && s.kw('trample'));
        break;
      }
      case 'Guan Yu, Sainted Warrior': {
        const { play, zone, kill, yes } = start();

        const s = await play();
        assert.ok(s.kw('horsemanship'));
        yes(positive);
        await kill(s);
        zone(s, positive ? 'library' : 'graveyard');
        break;
      }
      case 'Halfdane': {
        const { g, a, b, perm, targets, settle, fire, kill, creature } = start();

        const s = perm(name),
          c = perm('Craw Wurm', b);
        targets(c);
        await fire('upkeep');
        assert.equal(s.power, 6);
        await kill(c);
        assert.equal(s.toughness, 4);
        if (positive) creature();
        await g.runUpkeepStepV90(a);
        await settle();
        assert.equal(s.power, positive ? 2 : 3);
        assert.equal(s.toughness, positive ? 2 : 3);
        break;
      }
      case 'Hazezon Tamar': {
        const { b, perm, play, fire, kill, count, tokens } = start();

        perm('Mountain');
        const s = await play();
        perm('Plains');
        if (!positive) await kill(s);
        await fire('upkeep', { player: b });
        assert.equal(count('Sand'), 0);
        await fire('upkeep');
        assert.equal(count('Sand'), 2);
        assert.ok(tokens('Sand').every(c => c.hasSub('Warrior') && c.colors.length === 3));
        if (positive) await kill(s);
        assert.equal(count('Sand'), positive ? 0 : 2);
        break;
      }
      case 'Nebuchadnezzar': {
        const { g, a, b, perm, put, zone, choices, activate, available } = start();

        const s = perm(name),
          c = put('Grizzly Bears', 'hand', b),
          land = put('Forest', 'hand', b);
        g.turnPlayer = b;
        assert.ok(!available(s));
        g.turnPlayer = a;
        choices({ x: 2, aim: [b], options: [positive ? 'Grizzly Bears' : 'Island'] });
        await activate(s);
        zone(c, positive ? 'graveyard' : 'hand');
        zone(land, 'hand');
        break;
      }
      case 'Phyrexian Devourer': {
        const { perm, zone, top, activate, counter } = start();

        const s = perm(name),
          fee = top(positive ? 'Grizzly Bears' : 'Craw Wurm');
        await activate(s);
        zone(fee, 'exile');
        zone(s, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.equal(counter(s), 2);
        break;
      }
      case 'Rasputin Dreamweaver': {
        const { g, a, put, play, targets, activate, creature, counter } = start();

        const s = await play();
        assert.equal(counter(s, 'dream'), 7);
        const before = total(a);
        if (positive) {
          await activate(s, row => row.manaAbility);
          assert.equal(total(a), before + 1);
        } else await activate(s);
        assert.equal(counter(s, 'dream'), 6);
        targets(s);
        await play(put('Giant Growth'));
        await g.damageBatch([{ src: creature(), target: s, n: 2 }]);
        assert.equal(s.damage, positive ? 2 : 1);
        await g.putCountersV91(s, 'dream', 5, { by: a });
        assert.equal(counter(s, 'dream'), 7);
        break;
      }
      case 'Rohgahh of Kher Keep': {
        const { a, b, perm, dummy, fire, yes, creature } = start();

        const s = perm(name),
          c = perm(dummy('Kobolds of Kher Keep')),
          foe = creature(),
          red = a.pool.R;
        yes(positive);
        await fire('upkeep');
        assert.equal(a.pool.R, red - 3 * positive);
        assert.ok(s.ctrl === (positive ? a : b) && c.ctrl === s.ctrl && foe.ctrl === b);
        assert.equal(s.tapped, !positive);
        assert.equal(c.tapped, !positive);
        assert.ok(!foe.tapped);
        break;
      }
      case 'Shapeshifter': {
        const { play, choices, fire } = start();

        choices({ options: ['2'] });
        const s = await play();
        assert.equal(s.power, 2);
        assert.equal(s.toughness, 5);
        choices({ may: positive, options: ['4'] });
        await fire('upkeep');
        assert.equal(s.power, positive ? 4 : 2);
        assert.equal(s.toughness, positive ? 3 : 5);
        break;
      }
      case 'Soldevi Golem': {
        const { g, perm, choices, fire, creature } = start();

        const s = perm(name),
          c = creature();
        g.tap(s);
        g.tap(c);
        choices({ aim: [c], may: positive });
        await fire('upkeep');
        assert.equal(c.tapped, !positive);
        assert.equal(s.tapped, !positive);
        break;
      }
      case 'Tetravus': {
        const { play, choices, fire, count, tokens, counter } = start();

        const s = await play();
        assert.equal(counter(s), 3);
        choices({ x: 2, cards: [[]] });
        await fire('upkeep');
        assert.equal(counter(s), 1);
        const [first, second] = tokens('Tetravite');
        assert.equal(count('Tetravite'), 2);
        assert.ok(first.kw('flying') && first.is('Artifact'));
        choices({ x: 0, cards: [positive ? [first, second] : []] });
        await fire('upkeep');
        assert.equal(count('Tetravite'), positive ? 0 : 2);
        assert.equal(counter(s), positive ? 3 : 1);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
