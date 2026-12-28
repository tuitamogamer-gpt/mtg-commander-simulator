import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV95Lands(M, entry, op, role, h) {
  if (op.kind !== 'paper-permanent-v95') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Balduvian Trading Post':
      case 'Heart of Yavimaya':
      case 'Kjeldoran Outpost':
      case 'Lake of the Dead':
      case 'Soldevi Excavations': {
        const { g, a, b, perm, put, play, zone, choices } = start();

        const s = put(name),
          rule = s.def.entrySacrificeV95,
          land = perm(rule.type),
          other = perm(rule.type, b);
        land.tapped = rule.untapped ? !positive : true;
        choices({ cards: [positive ? land : []] });
        await play(s);
        zone(s, positive ? 'battlefield' : 'graveyard');
        zone(land, positive ? 'graveyard' : 'battlefield');
        zone(other, 'battlefield');
        assert.equal(g.lands(a).length, 1);
        break;
      }
      case 'City of Shadows': {
        const { g, a, b, play, zone, activate, creature, pick, counter } = start();

        const s = await play(),
          c = creature(positive ? a : b);
        assert.equal(
          g.activatableList(a).some(r => r.card === s && !r.manaAbility),
          positive
        );
        if (positive) {
          pick(c);
          await activate(s);
          zone(c, 'exile');
          g.untap(s);
          const before = total(a),
            row = g.manaSources(a).find(r => r.card === s);
          assert.ok(row && (await g.activateManaSource(a, row, row.produce[0], null, [])));
          assert.equal(total(a), before + 1);
        } else zone(c, 'battlefield');
        assert.equal(counter(s, 'storage'), Number(positive));
        break;
      }
      case 'City of Traitors': {
        const { g, a, perm, put, play, zone, settle } = start();

        const s = perm(name),
          land = put('Forest');
        if (positive) await play(land);
        else await g.putPermanentOntoBattlefield(land, a, {});
        await settle();
        zone(land, 'battlefield');
        zone(s, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Hammerheim':
      case 'Urborg': {
        const { g, b, perm, dummy, play, choices, activate } = start();

        const s = await play(),
          c = perm(dummy('Pathfinder', ['Creature'], { kws: ['swampwalk', 'forestwalk', 'first strike'] }), b);
        assert.ok(c.kw('swampwalk') && c.kw('first strike'));
        choices({ aim: [c], options: [positive ? 'swampwalk' : 'first strike'] });
        await activate(s);
        assert.equal(c.kw('swampwalk'), name === 'Urborg' && !positive);
        assert.equal(c.kw('forestwalk'), name === 'Urborg');
        assert.equal(c.kw('first strike'), name === 'Hammerheim' || positive);
        if (name === 'Hammerheim' && !positive) {
          await g.move(c, 'hand');
          await g.putPermanentOntoBattlefield(c, b, {});
          assert.ok(c.kw('swampwalk'));
        }
        break;
      }
      case 'Rainbow Vale': {
        const { g, a, b, play, fire } = start();

        const s = await play(),
          before = total(a),
          row = g.manaSources(a).find(r => r.card === s);
        assert.ok(row && (await g.activateManaSource(a, row, row.produce[0], null, [])));
        assert.equal(total(a), before + 1);
        assert.ok(s.ctrl === a);
        if (!positive) {
          await g.move(s, 'hand');
          await g.putPermanentOntoBattlefield(s, a, {});
        }
        await fire('endStep');
        assert.ok(s.ctrl === (positive ? b : a));
        break;
      }
      case "Sorrow's Path": {
        const { g, a, b, perm, play, targets, activate, own } = start();

        const s = await play(),
          x = perm('Serra Angel'),
          y = perm('Craw Wurm'),
          c = perm('Serra Angel', b),
          d = perm(positive ? 'Serra Angel' : 'Craw Wurm', b);
        x.attacking = y.attacking = b;
        x.blockedBy = [c];
        y.blockedBy = [d];
        c.blocking = x.iid;
        d.blocking = y.iid;
        g.combat = { attackers: [x, y] };
        g.phase = 'combat';
        targets(c, d);
        await activate(s);
        assert.equal(a.life, own - 2);
        assert.equal(x.damage, 2);
        assert.equal(y.damage, 2);
        assert.equal(c.damage, 0);
        assert.ok(x.blockedBy[0] === (positive ? d : c) && y.blockedBy[0] === (positive ? c : d));
        break;
      }
      case 'Thawing Glaciers': {
        const { g, a, play, zone, choices, fire, top, activate } = start();

        const s = await play(),
          land = top('Forest');
        assert.ok(s.tapped);
        g.untap(s);
        choices({ cards: [positive ? land : []] });
        await activate(s);
        zone(land, positive ? 'battlefield' : 'library');
        if (positive) assert.ok(land.tapped);
        if (!positive) {
          await g.move(s, 'hand');
          await g.putPermanentOntoBattlefield(s, a, {});
        }
        await fire('cleanupStep');
        zone(s, positive ? 'hand' : 'battlefield');
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
