import test from 'node:test';
import assert from 'node:assert/strict';
import {M, setup, card, play, settle} from './helpers/c21-fixtures.mjs';

test('the December unbans import in complete lists without bypassing commander or singleton rules', async () => {
  await M.ensureFullCatalog();
  for (const name of ['Griselbrand', 'Sylvan Primordial']) {
    const row = M.CARD_CATALOG[name];
    assert.equal(row.commanderLegality, 'legal');
    assert.equal(row.deckImportEligible, true);
    assert.equal(row.engineBatch, 'manual-commander-2026-12');
    assert.equal(M.SCRIPTS[name].oracleId, row.oracleId);
    assert.ok(M.SCRIPTS[name].oracleContracts.every(key => M.ORACLE_INTERACTION_CONTRACTS[key]));
  }
  for (const list of [
    '1 Griselbrand *CMDR*\n99 Swamp',
    '1 Meren of Clan Nel Toth *CMDR*\n1 Griselbrand\n1 Sylvan Primordial\n48 Forest\n49 Swamp',
  ]) {
    const result = M.importCommanderDeck(list);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.equal(result.warnings.some(warning => warning.code === 'commander-legality'), false);
  }
  assert.equal(M.importCommanderDeck('1 Sylvan Primordial *CMDR*\n99 Forest').ok, false);
  assert.equal(M.importCommanderDeck('1 Griselbrand *CMDR*\n1 Griselbrand\n98 Swamp').ok, false);
});

test('Griselbrand pays life on activation, draws on resolution and rejects a stale unaffordable activation', async () => {
  const f = setup(), {a, game} = f;
  const source = await play(f, 'Griselbrand');
  assert.ok(source.kw('flying') && source.kw('lifelink'));
  const action = () => game.activatableList(a).find(row => row.card === source);
  const initial = a.life;
  assert.equal(await game.activateAbility(a, action()), true);
  assert.equal(a.life, initial - 7);
  assert.equal(a.hand.length, 0);
  await settle(game);
  assert.equal(a.hand.length, 7);
  const stale = action();
  assert.ok(stale);
  a.life = 6;
  assert.equal(action(), undefined);
  assert.equal(await game.activateAbility(a, stale), false);
  assert.equal(a.life, 6);
  assert.equal(a.hand.length, 7);
});

test('Sylvan Primordial targets once per eligible opponent and searches by Forest subtype for actual destructions', async () => {
  const f = setup('human', 3), {a, others: [b, c, d]} = f;
  const own = card(f, 'Sol Ring');
  const first = card(f, 'Island', 'battlefield', b);
  const second = card(f, 'Sol Ring', 'battlefield', c);
  const protectedLand = card(f, 'Darksteel Citadel', 'battlefield', d);
  const spare = card(f, 'Plains', 'battlefield', b);
  const creature = card(f, 'Llanowar Elves', 'battlefield', b);
  const dual = card(f, 'Canopy Vista', 'library');
  const swamp = card(f, 'Swamp', 'library');
  let searches = 0;
  f.decide = (player, q) => {
    if (q.type === 'chooseTargets') {
      assert.equal(q.spec.distinctCtrl, true);
      assert.equal(q.min, 3);
      assert.equal(q.max, 3);
      assert.ok(!q.candidates.includes(own) && !q.candidates.includes(creature));
      return [first, second, protectedLand];
    }
    if (q.type === 'chooseCards' && q.search) {
      searches++;
      assert.ok(!q.from.includes(swamp) && q.from.includes(dual));
      assert.equal(q.min, 0);
      assert.equal(q.max, 2);
      return [dual, q.from.find(item => item.name === 'Forest')];
    }
  };
  const source = await play(f, 'Sylvan Primordial');
  assert.ok(source.kw('reach'));
  assert.equal(searches, 1);
  assert.equal(first.zone, 'graveyard');
  assert.equal(second.zone, 'graveyard');
  assert.equal(protectedLand.zone, 'battlefield');
  assert.equal(spare.zone, 'battlefield');
  assert.equal(dual.zone, 'battlefield');
  assert.equal(f.game.lands(a).filter(land => land.tapped).length, 2);
});

test('Sylvan Primordial handles an opponent with no legal target and a target leaving before resolution', async () => {
  const f = setup('human', 3), {game, a, others: [b, c, d]} = f;
  const leaving = card(f, 'Island', 'battlefield', b);
  const surviving = card(f, 'Mountain', 'battlefield', c);
  card(f, 'Llanowar Elves', 'battlefield', d);
  const source = card(f, 'Sylvan Primordial', 'hand');
  await game.move(source, 'battlefield', {ctrl: a});
  await game.flushTriggers();
  assert.equal(game.stack.length, 1);
  await game.move(leaving, 'hand');
  await settle(game);
  assert.equal(leaving.zone, 'hand');
  assert.equal(surviving.zone, 'graveyard');
  assert.equal(game.lands(a).length, 1);
});

test('AI resolves both December cards without fallback', async () => {
  const f = setup('ai'), {a, b, game} = f;
  const target = card(f, 'Sol Ring', 'battlefield', b);
  await play(f, 'Sylvan Primordial');
  assert.equal(target.zone, 'graveyard');
  assert.equal(game.lands(a).length, 1);
  const demon = await play(f, 'Griselbrand');
  const entry = game.activatableList(a).find(row => row.card === demon);
  assert.ok(entry.ability.aiScore(game, demon, a) > 0);
  assert.equal(await game.activateAbility(a, entry), true);
  await settle(game);
  assert.equal(a.hand.length, 7);
  assert.equal(entry.ability.aiScore(game, demon, a), 0);
});
