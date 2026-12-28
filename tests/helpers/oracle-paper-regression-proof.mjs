import assert from 'node:assert/strict';
import { scenario } from './oracle-scenario.mjs';

// Some later printings use combinations of the existing effect handlers.
// Exercise them through the rules engine, including failures and linked zones.
const effects = new Map([
  ['Drop of Honey', ['enchantment-effect-v59']],
  ['Knowledge Vault', ['permanent-linked-acquire-v25', 'resolution-cost', 'linked-return']],
  ["Legacy's Allure", ['gain-control']],
  ['Memory Jar', ['common-effects-v65']],
  ['Tracker', ['permanent-duel-v30']],
  ['Warrior en-Kor', ['damage-rule-v20']],
]);

export async function paperRegressionProof(M, entry, op, role, h) {
  if (!effects.get(entry.raw.name)?.includes(op.effects?.[0]?.action)) return null;
  for (const positive of [true, false]) {
    const { name, g, a, b, perm, play, zone, choices, targets, put, top, activate, kill, fire, settle } = scenario(
      M,
      entry,
      role,
      h
    );
    switch (name) {
      case 'Drop of Honey': {
        const one = perm(),
          two = perm('Grizzly Bears', b),
          big = perm('Serra Angel');
        await play();
        const chosen = positive ? one : two;
        chosen.regenShield = 1;
        choices({ cards: [chosen] });
        await fire('upkeep');
        zone(chosen, 'graveyard');
        zone(positive ? two : one, 'battlefield');
        zone(big, 'battlefield');
        break;
      }
      case 'Knowledge Vault': {
        const s = await play(),
          c = top('Forest'),
          held = put('Island');
        await activate(s, r => r.idx === 0);
        zone(c, 'exile');
        assert.ok(c.faceDown);
        if (positive) await activate(s, r => r.idx === 1);
        else await kill(s);
        zone(s, 'graveyard');
        zone(c, positive ? 'hand' : 'graveyard');
        zone(held, positive ? 'graveyard' : 'hand');
        break;
      }
      case "Legacy's Allure": {
        const s = await play(),
          c = perm('Grizzly Bears', b);
        choices({ may: true });
        await fire('upkeep');
        assert.equal(s.counters.treasure, 1);
        assert.ok(!g.activatableList(a).some(row => row.card === s));
        await fire('upkeep');
        assert.equal(s.counters.treasure, 2);
        targets(c);
        const ability = g.activatableList(a).find(row => row.card === s);
        assert.ok(ability && (await g.activateAbility(a, ability)));
        zone(s, 'graveyard');
        // A new incarnation does not give the pending ability new counters.
        await g.putPermanentOntoBattlefield(s, a, {});
        if (!positive) g.addCounters(c, '+1/+1', 1);
        await settle();
        assert.ok(c.ctrl === (positive ? a : b));
        break;
      }
      case 'Memory Jar': {
        const s = perm(name),
          one = put('Island'),
          two = put('Forest', 'hand', b);
        await activate(s);
        zone(s, 'graveyard');
        zone(one, 'exile');
        zone(two, 'exile');
        assert.equal(a.hand.length, 7);
        assert.equal(b.hand.length, 7);
        const temporary = [...a.hand, ...b.hand];
        assert.ok(one.faceDown && two.faceDown);
        if (!positive) {
          await g.move(two, 'hand');
          await g.move(two, 'exile');
        }
        await fire('endStep');
        for (const c of temporary) zone(c, 'graveyard');
        zone(one, 'hand');
        zone(two, positive ? 'hand' : 'exile');
        break;
      }
      case 'Tracker': {
        const s = perm(name),
          c = perm(positive ? 'Grizzly Bears' : 'Serra Angel', b);
        targets(c);
        await activate(s);
        zone(s, 'graveyard');
        zone(c, positive ? 'graveyard' : 'battlefield');
        if (!positive) assert.equal(c.damage, 2);
        break;
      }
      case 'Warrior en-Kor': {
        const s = perm(name),
          to = perm('Serra Angel'),
          foe = perm('Grizzly Bears', b);
        targets(to);
        await activate(s);
        if (!positive) {
          await g.move(to, 'hand');
          await play(to);
        }
        await g.damageBatch([{ src: foe, target: s, n: 1 }]);
        await settle();
        assert.equal(to.damage, +positive);
        assert.equal(s.damage, +!positive);
        break;
      }
    }
  }
  return 2;
}
