import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV96Permanents(M, entry, op, role, h) {
  if (op.kind !== 'paper-permanent-v96') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Angelic Voices': {
        const { perm, play, kill } = start();

        const white = perm('Serra Angel'),
          s = await play();
        assert.equal(white.power, 5);
        const helper = perm(positive ? 'Clockwork Beast' : 'Grizzly Bears');
        assert.equal(white.power, positive ? 5 : 4);
        assert.equal(helper.toughness, positive ? 5 : 2);
        await kill(s);
        assert.equal(white.toughness, 4);
        break;
      }
      case 'Armageddon Clock': {
        const { g, a, b, perm, fire, activate, life, own, available, counter } = start();

        const s = perm(name);
        assert.ok(!available(s));
        g.phase = 'upkeep';
        await fire('upkeep');
        assert.equal(counter(s, 'doom'), 1);
        if (positive) await activate(s, undefined, b);
        await fire('drawStep');
        assert.equal(a.life, own - !positive);
        assert.equal(b.life, life - !positive);
        break;
      }
      case 'Call to Arms': {
        const { b, perm, play, zone, choices, settle, creature } = start();

        const white = perm('Serra Angel');
        creature();
        choices({ options: [positive ? 'G' : 'U', String(b.idx)] });
        const s = await play();
        zone(s, positive ? 'battlefield' : 'graveyard');
        assert.equal(white.power, 4 + positive);
        if (positive) {
          perm('Serra Angel', b);
          await settle();
          zone(s, 'graveyard');
          assert.equal(white.power, 4);
        }
        break;
      }
      case 'Coercive Portal': {
        const { b, perm, zone, choices, fire, top, creature } = start();

        const s = perm(name),
          land = perm('Forest'),
          draw = top('Plains'),
          c = creature();
        choices({ options: ['carnage'] });
        choices({ options: [positive ? 'carnage' : 'homage'] }, b);
        await fire('upkeep');
        for (const x of [s, c]) zone(x, positive ? 'graveyard' : 'battlefield');
        zone(draw, positive ? 'library' : 'hand');
        zone(land, 'battlefield');
        break;
      }
      case 'Cyclopean Tomb': {
        const { g, b, perm, targets, fire, activate, kill, available, counter } = start();

        const s = perm(name),
          c = perm('Forest', b);
        assert.ok(!available(s));
        g.phase = 'upkeep';
        targets(c);
        await activate(s);
        assert.ok(c.hasSub('Swamp') && !c.hasSub('Forest'));
        assert.equal(counter(c, 'mire'), 1);
        if (positive) await kill(s);
        else await g.move(s, 'exile');
        await fire('upkeep');
        assert.equal(c.hasSub('Swamp'), !positive);
        assert.equal(counter(c, 'mire'), +!positive);
        break;
      }
      case "Freyalise's Winds": {
        const { g, a, perm, settle, kill, counter } = start();

        const s = perm(name),
          c = perm('Forest');
        g.tap(c);
        await settle();
        assert.equal(counter(c, 'wind'), 1);
        if (!positive) await kill(s);
        await g.runBeginningPhase(a);
        assert.equal(c.tapped, positive);
        assert.equal(counter(c, 'wind'), +!positive);
        await g.runBeginningPhase(a);
        assert.ok(!c.tapped);
        break;
      }
      case 'Gauntlet of Might':
      case "Winter's Night": {
        const { g, a, perm, settle } = start();

        const winter = name !== 'Gauntlet of Might';
        perm(name);
        const land = perm(
          winter ? (positive ? 'Snow-Covered Mountain' : 'Mountain') : positive ? 'Mountain' : 'Forest'
        );
        const row = g.manaSources(a).find(r => r.card === land),
          before = total(a);
        assert.ok(row && (await g.activateManaSource(a, row, row.produce[0], null, [])));
        await settle();
        assert.equal(total(a), before + 1 + positive);
        await g.runBeginningPhase(a);
        assert.equal(land.tapped, winter && positive);
        break;
      }
      case 'Kormus Bell': {
        const { b, perm, play, kill } = start();

        const land = perm(positive ? 'Swamp' : 'Forest', b),
          s = await play();
        assert.ok(land.is('Land'));
        assert.equal(land.is('Creature'), positive);
        if (positive) {
          assert.equal(land.power, 1);
          assert.ok(land.colors.includes('B'));
        }
        await kill(s);
        assert.ok(!land.is('Creature'));
        break;
      }
      case "Lion's Eye Diamond": {
        const { g, a, b, perm, put, zone, activate } = start();

        const s = perm(name),
          c = put('Island'),
          before = total(a);
        g.priorityState = { holder: positive ? a : b };
        assert.equal(
          g.activatableList(a).some(row => row.card === s && row.manaAbility),
          positive
        );
        if (positive) {
          await activate(s, row => row.manaAbility);
          zone(c, 'graveyard');
          zone(s, 'graveyard');
          assert.equal(total(a), before + 3);
        } else zone(c, 'hand');
        break;
      }
      case 'Lurking Evil': {
        const { a, perm, activate } = start();

        const s = perm(name);
        if (!positive) a.life--;
        const before = a.life;
        await activate(s);
        assert.equal(a.life, Math.floor(before / 2));
        assert.ok(s.is('Creature') && s.hasSub('Horror') && s.kw('flying'));
        assert.equal(s.power, 4);
        assert.equal(s.toughness, 4);
        break;
      }
      case 'Mudslide': {
        const { g, perm, choices, fire } = start();

        perm(name);
        const c = perm(),
          angel = perm('Serra Angel');
        g.tap(c);
        g.tap(angel);
        choices({ cards: [positive ? c : []], may: true });
        await fire('upkeep');
        assert.equal(c.tapped, !positive);
        assert.ok(angel.tapped);
        break;
      }
      case 'Mystic Decree': {
        const { a, b, perm, dummy, play, kill } = start();

        const c = perm(dummy('Scout', ['Creature'], { kws: ['flying', 'islandwalk', 'trample'] }), positive ? a : b);
        const s = await play();
        assert.ok(!c.kw('flying') && !c.kw('islandwalk') && c.kw('trample'));
        await kill(s);
        assert.ok(c.kw('flying') && c.kw('islandwalk'));
        break;
      }
      case "Nature's Blessing": {
        const { perm, put, zone, choices, activate, kill, counter } = start();

        const s = perm(name),
          fee = put('Forest'),
          c = perm();
        choices({ aim: [c], cards: [fee], options: [positive ? 'counter' : 'trample'] });
        await activate(s);
        zone(fee, 'graveyard');
        await kill(s);
        assert.equal(counter(c), +positive);
        assert.equal(c.kw('trample'), !positive);
        break;
      }
      case "Nature's Wrath": {
        const { b, perm, put, play, zone } = start();

        perm(name, b);
        const island = await play(put(positive ? 'Island' : 'Plains'));
        zone(island, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Tornado': {
        const { g, a, perm, zone, targets, activate, own, creature, available, counter } = start();

        const s = perm(name),
          copy = perm(name),
          target = creature();
        g.addCounters(s, 'velocity', 1);
        targets(target);
        await activate(positive ? s : copy);
        zone(target, 'graveyard');
        assert.equal(a.life, own - 3 * positive);
        assert.equal(counter(s, 'velocity'), 1 + positive);
        assert.equal(counter(copy, 'velocity'), +!positive);
        assert.ok(!available(positive ? s : copy));
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
