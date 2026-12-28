import assert from 'node:assert/strict';
import { scenario } from './oracle-scenario.mjs';

export async function operationProofV86(M, entry, op, role, h) {
  const meld = entry.implementation.find(o => o.kind === 'meld-identity-v86');
  if (!meld) return null;
  const dragon = entry.raw.name === 'Phyrexian Dragon Engine' && op.kind === 'generic-trigger';
  if (
    !dragon &&
    !['meld-identity-v86', 'complete-face-v86'].includes(op.kind) &&
    !(meld.isResult && ['characteristic-pt', 'generic-trigger', 'generic-ability'].includes(op.kind))
  )
    return null;
  for (const positive of [true, false]) {
    const { a, b, g, perm, put, offer, choices, targets, yes, zone, settle, activate, attack, fire, kill } = scenario(
      M,
      entry,
      role,
      h
    );
    if (dragon) {
      const card = put(entry.raw.name, positive ? 'graveyard' : 'hand'),
        old = put('Forest');
      yes(true);
      await g.putPermanentOntoBattlefield(card, a);
      await settle();
      zone(old, positive ? 'graveyard' : 'hand');
      assert.equal(a.hand.length, positive ? 3 : 1);
      continue;
    }
    const result = meld.result;
    const primary = {
      'Chittering Host': 'Graf Rats',
      'Hanweir, the Writhing Township': 'Hanweir Battlements',
      'Mishra, Lost to Phyrexia': 'Mishra, Claimed by Gix',
      'Ragnarok, Divine Deliverance': "Vanille, Cheerful l'Cie",
      'Titania, Gaea Incarnate': 'Titania, Voice of Gaea',
      'Urza, Planeswalker': 'Urza, Lord Protector',
    }[result];
    if (!primary) return null;
    const src = perm(primary),
      other = perm(
        meld.parts.find(n => n !== primary),
        positive ? a : b
      );
    const ally = perm(),
      enemy = perm('Grizzly Bears', b);
    const mate = put(result);
    assert.ok(!offer(mate));
    assert.equal(await g.castSpell(a, mate, { from: 'hand' }), false);
    await g.move(mate, 'library', { toBottom: true });
    const lands = [],
      own = a.life,
      life = b.life;
    const ability = mana => row => row.card === src && row.ability?.cost?.mana === mana;
    switch (result) {
      case 'Chittering Host':
        await fire('beginCombat');
        break;
      case 'Hanweir, the Writhing Township':
      case 'Urza, Planeswalker': {
        const trigger = ability(result.startsWith('Urza') ? '{7}' : '{3}{R}{R}');
        assert.equal(g.activatableList(a).some(trigger), positive);
        if (positive) await activate(src, trigger);
        break;
      }
      case 'Mishra, Lost to Phyrexia': {
        const attackers = positive ? [src, other] : [src];
        g.combat = { attackers };
        g.phase = 'combat';
        for (const c of attackers) c.attacking = b;
        choices({ mode: 19 });
        await fire('attackersDeclared', { player: a, attackers });
        assert.equal(a.life, own + (positive ? 2 : 1));
        assert.equal(b.life, life - (positive ? 2 : 1));
        break;
      }
      case 'Ragnarok, Divine Deliverance':
        yes(true);
        await fire('precombatMain', { player: a, ordinal: 1 });
        break;
      case 'Titania, Gaea Incarnate': {
        perm('Forest');
        for (let i = 0; i < 4; i++) lands.push(put('Forest', 'graveyard'));
        await fire('upkeep');
        break;
      }
    }
    if (!positive) {
      assert.ok(src.name === primary && other.ctrl === b);
      zone(other, 'battlefield');
      assert.ok(!g.bf().some(c => c.name === result));
      continue;
    }
    assert.equal(src.name, result);
    zone(other, 'merged');
    zone(src, 'battlefield');
    assert.equal(M.Mutate.components(src).length, 2);
    switch (result) {
      case 'Chittering Host':
        assert.ok(src.kw('haste') && ally.kw('menace') && ally.power === 3);
        break;
      case 'Hanweir, the Writhing Township': {
        g.phase = 'combat';
        g.combat = { attackers: [src] };
        await attack(src);
        assert.equal(g.creatures(a).filter(c => c.isToken && c.attacking === b && c.hasSub('Eldrazi')).length, 2);
        break;
      }
      case 'Mishra, Lost to Phyrexia': {
        assert.ok(src.attacking === b && src.tapped && ally.kw('menace') && ally.kw('trample'));
        assert.equal(enemy.power, 1);
        assert.equal(g.bf().filter(c => c.hasSub('Powerstone') && c.tapped).length, 2);
        break;
      }
      case 'Ragnarok, Divine Deliverance': {
        const grave = put('Grizzly Bears', 'graveyard');
        targets(enemy, grave);
        await kill(src);
        zone(enemy, 'graveyard');
        zone(grave, 'battlefield');
        break;
      }
      case 'Titania, Gaea Incarnate': {
        assert.ok(lands.every(c => c.tapped && c.zone === 'battlefield'));
        assert.equal(src.power, 5);
        assert.equal(src.toughness, 5);
        targets(lands[0]);
        await activate(src);
        assert.ok(lands[0].hasSub('Elemental') && lands[0].power === 4 && lands[0].kw('haste'));
        break;
      }
      case 'Urza, Planeswalker': {
        const use = n => activate(src, row => row.ability?.loyalty === n);
        assert.equal(src.counters.loyalty, 7);
        await use(2);
        assert.equal(a.life, own + 2);
        assert.equal(g.spellCost(a, put('Mind Stone')).generic, 0);
        const n = op.loyalty ?? 0,
          hand = a.hand.length;
        if (n === -10) g.addCounters(src, 'loyalty', 2, false, a);
        if (n === -3) targets(enemy);
        await use(n);
        assert.ok(!g.canActivateLoyalty(src));
        if (n === 0) assert.equal(g.creatures(a).filter(c => c.isToken && c.hasSub('Soldier')).length, 2);
        if (n === 1) assert.equal(a.hand.length, hand + 1);
        if (n === -3) zone(enemy, 'exile');
        if (n === -10) {
          zone(enemy, 'graveyard');
          zone(ally, 'graveyard');
          zone(src, 'battlefield');
        }
        break;
      }
    }
    if (src.zone === 'battlefield') await g.move(src, 'graveyard');
    await settle();
    zone(src, 'graveyard');
    zone(other, 'graveyard');
    assert.equal(src.name, primary);
  }
  return 2;
}
