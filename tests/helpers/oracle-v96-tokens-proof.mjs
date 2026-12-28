import assert from 'node:assert/strict';
import { scenario } from './oracle-scenario.mjs';

export async function operationProofV96Tokens(M, entry, op, role, h) {
  if (
    op.kind !== 'paper-permanent-v96' &&
    !(op.kind === 'common-entry-v60' && entry.raw.name === "Volrath's Laboratory")
  )
    return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Dance of Many': {
        const { g, a, play, zone, targets, kill, creature, tokens } = start();

        const c = creature();
        targets(c);
        const s = await play(),
          copy = tokens('Bear')[0];
        assert.ok(copy && copy.ctrl === a);
        if (positive) await kill(s);
        else await kill(copy);
        zone(s, 'graveyard');
        assert.ok(!g.bf().includes(copy));
        zone(c, 'battlefield');
        break;
      }
      case 'Divine Intervention': {
        const { g, play, fire, kill, counter } = start();

        const s = await play();
        assert.equal(counter(s, 'intervention'), 2);
        await fire('upkeep');
        assert.equal(counter(s, 'intervention'), 1);
        assert.ok(!g.gameOver);
        if (!positive) await kill(s);
        await fire('upkeep');
        assert.equal(!!g.gameOver, positive);
        assert.equal(!!g.isDraw, positive);
        break;
      }
      case 'Dreams of the Dead': {
        const { g, a, perm, put, zone, targets, fire, activate, yes, counter } = start();

        const s = perm(name),
          c = put('Serra Angel', 'graveyard'),
          other = put('Grizzly Bears', 'graveyard');
        const spec = s.def.abilities[0].targets[0];
        assert.ok(!g.legalTargets(spec, s, a).includes(other));
        targets(c);
        await activate(s);
        zone(c, 'battlefield');
        yes(positive);
        await fire('upkeep');
        if (positive) {
          assert.equal(counter(c, 'age'), 1);
          await g.move(c, 'hand');
        }
        zone(c, 'exile');
        zone(other, 'graveyard');
        break;
      }
      case 'Gauntlets of Chaos': {
        const { a, b, perm, put, play, zone, targets, activate } = start();

        const s = perm(name),
          c = perm(positive ? 'Grizzly Bears' : 'Island'),
          d = perm(positive ? 'Serra Angel' : 'Forest', b);
        if (positive) {
          targets(c);
          await play(put('Pacifism'));
        }
        targets(c, d);
        await activate(s);
        zone(s, 'graveyard');
        assert.ok(c.ctrl === b && d.ctrl === a);
        assert.equal(c.attachments.length, 0);
        break;
      }
      case 'Obelisk of Undoing': {
        const { g, a, perm, zone, targets, activate, creature } = start();

        const s = perm(name),
          ownCard = perm(),
          foreign = creature();
        M.OracleV8Control.gain(g, foreign, a);
        g.recalc();
        const spec = s.def.abilities[0].targets[0];
        assert.ok(!g.legalTargets(spec, s, a).includes(foreign));
        targets(positive ? ownCard : s);
        await activate(s);
        zone(positive ? ownCard : s, 'hand');
        zone(foreign, 'battlefield');
        break;
      }
      case 'Saproling Burst': {
        const { play, activate, kill, count, tokens, counter } = start();

        const s = await play();
        assert.equal(counter(s, 'fade'), 7);
        await activate(s);
        const c = tokens('Saproling')[0];
        assert.equal(c.power, 6);
        await activate(s);
        assert.equal(c.power, 5);
        assert.equal(count('Saproling'), 2);
        if (!positive) await kill(s);
        assert.equal(count('Saproling'), positive ? 2 : 0);
        break;
      }
      case 'Spirit Mirror': {
        const { perm, targets, fire, activate, count, tokens } = start();

        const s = perm(name);
        await fire('upkeep');
        assert.equal(count('Reflection'), 1);
        const first = tokens('Reflection')[0];
        if (positive) {
          targets(first);
          await activate(s);
          assert.equal(count('Reflection'), 0);
        }
        await fire('upkeep');
        assert.equal(count('Reflection'), 1);
        assert.equal(tokens('Reflection')[0] === first, !positive);
        break;
      }
      case "Tawnos's Coffin": {
        const { g, b, perm, put, play, zone, targets, settle, activate, kill, creature, counter } = start();

        const s = perm(name),
          c = creature();
        g.addCounters(c, '+1/+1', 2);
        targets(c);
        const aura = await play(put('Pacifism'));
        targets(c);
        await activate(s);
        zone(c, 'exile');
        zone(aura, 'exile');
        if (positive) g.untap(s);
        else await kill(s);
        await settle();
        zone(c, 'battlefield');
        zone(aura, 'battlefield');
        assert.equal(counter(c), 2);
        assert.ok(c.tapped && c.ctrl === b);
        assert.equal(aura.attachedTo, c.iid);
        break;
      }
      case 'The Abyss': {
        const { a, b, perm, zone, choices, fire, creature } = start();

        perm(name);
        const p = positive ? a : b,
          c = creature(p),
          artifact = perm('Clockwork Beast', p),
          other = creature(positive ? b : a);
        c.regenShield = 1;
        choices({ aim: [c] }, p);
        await fire('upkeep', { player: p });
        zone(c, 'graveyard');
        zone(artifact, 'battlefield');
        zone(other, 'battlefield');
        break;
      }
      case 'Triassic Egg': {
        const { g, a, perm, put, zone, choices, activate, counter } = start();

        const s = perm(name),
          c = put('Grizzly Bears', positive ? 'hand' : 'graveyard');
        assert.ok(!g.activatableList(a).some(r => r.card === s && r.ability?.modes));
        for (let i = 0; i < 2; i++) {
          await activate(s, r => !r.ability?.modes);
          g.untap(s);
        }
        assert.equal(counter(s, 'hatchling'), 2);
        choices({ mode: positive ? 0 : 1, aim: positive ? [] : [c], cards: positive ? [c] : [] });
        await activate(s, r => !!r.ability?.modes);
        zone(c, 'battlefield');
        zone(s, 'graveyard');
        break;
      }
      case "Volrath's Laboratory": {
        const { play, choices, activate, tokens } = start();

        const type = positive ? 'Elf' : 'Goblin',
          color = positive ? 'G' : 'R';
        choices({ options: [color, type] });
        const s = await play();
        assert.equal(s.meta.replicatorV60.type, type);
        assert.equal(s.meta.replicatorV60.color, color);
        if (op.kind === 'common-entry-v60') break;
        await activate(s);
        const token = tokens(type)[0];
        assert.ok(token && token.colors.includes(color));
        assert.equal(token.power, 2);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
