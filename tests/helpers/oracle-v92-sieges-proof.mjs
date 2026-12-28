import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV92Sieges(M, entry, op, role, h) {
  if (op.kind !== 'siege-rules-v92') return null;
  for (const cast of [true, false]) {
    const { name, g, a, b, perm, play, put, zone, drive, force, settle } = scenario(M, entry, role, h);
    const siege = put(name);
    await play(siege, { xVal: 0 });
    assert.equal(siege.oracleFace, 'front');
    assert.ok(siege.protector === b);
    assert.ok(M.defendingPlayerV92(siege) === b);
    const defense = Number(entry.raw.defense);
    assert.ok(defense > 1);
    assert.equal(siege.counters.defense, defense);
    const src = perm();
    perm('Forest', b);
    await g.damageBatch([{ src, target: siege, n: defense - 1 }], { combat: true });
    await settle();
    zone(siege, 'battlefield');
    assert.equal(siege.counters.defense, 1);
    const mana = total(a);
    drive(q => (q.type === 'chooseCards' && q.from.includes(siege) ? force(q, ...(cast ? [siege] : [])) : q));
    await g.damageBatch([{ src, target: siege, n: 1 }], { combat: true });
    await g.flushTriggers();
    assert.ok(M.OracleV92Battles.pending(g, siege), name + ' pending defeat survives state-based actions');
    assert.equal(g.stack.filter(s => s.siegeDefeatV92?.iid === siege.iid).length, 1);
    await g.resolveTop();
    assert.equal(total(a), mana);
    if (cast) {
      zone(siege, 'stack');
      const so = g.stack.find(o => o.card === siege);
      assert.ok(so?.castOpts.free);
      assert.equal(so.castOpts.oracleFace, 'back');
      assert.equal(so.from, 'exile');
      await settle();
      assert.notEqual(siege.zone, 'stack');
      if (siege.zone === 'battlefield') assert.equal(siege.oracleFace, 'back');
    } else {
      await settle();
      zone(siege, 'exile');
      assert.equal(siege.oracleFace, 'front');
    }
  }
  return 2;
}
