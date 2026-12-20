import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadEngine } from './helpers/load-engine.mjs';

function allEntries(MTG) {
  return MTG.ORACLE_BATCHES
    .flatMap(batch => batch.cards)
    .filter(entry => entry.semanticClass !== 'manual-deck-semantic');
}

function assertExecutableOperation(MTG, entry, definition, operation) {
  operation = MTG.normalizeOracleTimeLordEntry({...entry, implementation:[operation]}).implementation[0];
  if (operation.kind === 'double-faced-v8') {
    // The runtime definition is the front face, so the printed faces are
    // checked against their own compiled operations.
    const front = operation.faces.find(face => face.key === 'front') || operation.faces[0];
    for (const child of front.implementation || []) assertExecutableOperation(MTG, entry, definition, child);
    return;
  }
  const implementation = definition.oracleImplementation || [];
  // Hellhole Rats has a reviewed runtime repair for a frozen manifest that
  // mistakenly referred to the entering Rats instead of the discarded card.
  // Keep every other field exact; the real damage semantics are independently
  // exercised in hellhole-rats.test.mjs.
  if (entry.oracleId === '7491e0bf-8335-44e4-8e05-b9a737a0f2e7' &&
      operation.kind === 'generic-trigger' && operation.event === 'etb') {
    const repaired = implementation.find(candidate => candidate.kind === operation.kind && candidate.event === operation.event);
    assert.equal(repaired?.effects?.[0]?.captureDiscardedManaValue, true, 'capture the discarded card');
    assert.equal(repaired.effects[1].n.kind, 'discarded-card-mv', 'damage uses the discarded card mana value');
    assert.equal(operation.effects[1].n.kind, 'event-card-stat', 'preserve the frozen historical encoding');
    assert.equal(operation.effects[1].n.stat, 'mv');
    const originalDiscard = {...repaired.effects[0]};
    delete originalDiscard.captureDiscardedManaValue;
    const restored = {...repaired, effects: [originalDiscard, {...repaired.effects[1], n: operation.effects[1].n}]};
    assert.equal(JSON.stringify(restored), JSON.stringify(operation), 'only the reviewed discard reference changes');
    operation = repaired;
  }
  // Iron Man's frozen descriptor omits the printed action-limit group.
  // The runtime recovers that one line so declining does not consume a use.
  // Native paid human/AI proofs cover decline, acceptance and turn reset.
  if (entry.oracleId === 'fc6e170c-820c-48bb-95c7-ee79fba634de' &&
      operation.kind === 'generic-trigger' && operation.optional && operation.onceEachTurn && !operation.onceGroup) {
    const repaired = implementation.find(candidate => candidate.kind === operation.kind && candidate.event === operation.event);
    const lines = entry.raw.oracle.split('\n').filter(line => line.includes('Do this only once each turn.'));
    assert.equal(lines.length, 1);
    assert.equal(repaired?.onceGroup, lines[0], 'recover exactly the printed action-limit line');
    const restored = {...repaired}; delete restored.onceGroup;
    assert.equal(JSON.stringify(restored), JSON.stringify(operation), 'all other frozen Iron Man fields remain exact');
    operation = repaired;
  }
  assert.ok(implementation.some(candidate => JSON.stringify(candidate) === JSON.stringify(operation)),
    `${entry.raw.name}: catalog keeps the exact compiled operation`);
  assert.ok(definition.oracleContracts.includes(operation.contract),
    `${entry.raw.name}: catalog exposes ${operation.contract}`);

  if (operation.kind === 'spell-v4') {
    assert.equal(operation.parserVersion, 4, `${entry.raw.name}: closed spell parser version`);
    assert.equal(operation.contract, 'spell-v4-closed-ast', `${entry.raw.name}: closed spell contract`);
    assert.equal(definition.oracleSpellV4, true, `${entry.raw.name}: spell-v4 reached the runtime compiler`);
    assert.deepEqual(definition.oracleSpellV4Operation, operation,
      `${entry.raw.name}: runtime retains the exact validated spell-v4 AST`);
    assert.equal(typeof definition.resolve, 'function', `${entry.raw.name}: spell-v4 has an executable resolver`);
    assert.equal(Array.isArray(operation.operations), true, `${entry.raw.name}: spell-v4 operations array`);
    assert.equal(operation.operations.length, 1, `${entry.raw.name}: one closed top-level operation`);
    assert.ok(['sequence', 'modal'].includes(operation.operations[0].kind),
      `${entry.raw.name}: supported spell-v4 top-level operation`);
    assert.equal(new Set(operation.targets.map(target => target.id)).size, operation.targets.length,
      `${entry.raw.name}: unique spell-v4 target ids`);
    assert.equal(new Set(operation.effects.map(effect => effect.id)).size, operation.effects.length,
      `${entry.raw.name}: unique spell-v4 effect ids`);
    for (const effect of operation.effects) {
      assert.ok(MTG.ORACLE_SPELL_V4_RUNTIME.effectKinds.includes(effect.kind),
        `${entry.raw.name}: executable spell-v4 effect ${effect.kind}`);
    }
    for (const cost of operation.additionalCosts) {
      assert.ok(MTG.ORACLE_SPELL_V4_RUNTIME.costKinds.includes(cost.kind),
        `${entry.raw.name}: executable spell-v4 additional cost ${cost.kind}`);
    }
    assert.ok(definition.targets || definition.modes, `${entry.raw.name}: spell-v4 exposes targets or modes`);
    return;
  }

  if (operation.kind === 'generic-trigger') {
    assert.ok((definition.triggers || []).some(trigger => trigger.desc === 'Oracle effect'),
      `${entry.raw.name}: generic trigger compiled to an engine trigger`);
    assert.ok(operation.v4Body || (Array.isArray(operation.effects) && operation.effects.length) ||
      (operation.modalBody && operation.modalBody.modes.every(mode => mode.body.effects.length)),
      `${entry.raw.name}: generic trigger has executable effects`);
    assert.ok(Array.isArray(operation.targets), `${entry.raw.name}: generic trigger has a closed target list`);
    return;
  }
  // The frozen zero-cost hand descriptor is compiled by v65 into the
  // printed discard special action. Its priority, no-Stack behavior and
  // replacement handling are covered by oracle-v65-common-proof.mjs.
  if (operation.kind === 'generic-ability' && definition.oracleDiscardHandSpecialActionV65) {
    assert.deepEqual(JSON.parse(JSON.stringify(operation)), {
      kind: 'generic-ability', cost: {mana: '{0}'}, effects: [], targets: [],
      optional: false, from: 'hand', contract: 'generic-activated-effect',
    }, `${entry.raw.name}: exact frozen discard special-action descriptor`);
    assert.equal(definition.oracleDiscardHandSpecialActionV65, true);
    assert.equal(definition.handAbility?.oracleDiscardHandSpecialActionV65, true,
      `${entry.raw.name}: native discard special-action adapter`);
    assert.equal(definition.handAbility.cost, '{0}');
    assert.equal(definition.handAbility.label, 'Discard as a special action');
    return;
  }

  if (operation.kind === 'generic-ability') {
    assert.ok((operation.from==='hand'?[definition.handAbility]:operation.from==='graveyard'?[definition.gyAbility]:definition.abilities || []).some(ability => ability?.oracleCompiled),
      `${entry.raw.name}: generic ability compiled to an engine action`);
    assert.ok(operation.v4Body || (Array.isArray(operation.effects) && operation.effects.length) ||
      (operation.modalBody && operation.modalBody.modes.every(mode => mode.body.effects.length)),
      `${entry.raw.name}: generic ability has executable effects`);
    assert.ok(operation.cost && typeof operation.cost === 'object',
      `${entry.raw.name}: generic ability has an explicit cost object`);
    return;
  }
  if (operation.kind === 'generic-static') {
    assert.ok((definition.statics || []).length, `${entry.raw.name}: generic static compiled into the layer engine`);
    assert.ok(operation.scope, `${entry.raw.name}: generic static has a closed affected scope`);
    return;
  }
  if (operation.kind.startsWith('mechanic-')) {
    const adapterMechanics = new Set([
      'mechanic-affinity-artifacts', 'mechanic-afterlife', 'mechanic-battle-cry',
      'mechanic-bloodthirst', 'mechanic-bushido', 'mechanic-delve', 'mechanic-evolve',
      'mechanic-exalted', 'mechanic-extort', 'mechanic-flanking', 'mechanic-improvise',
      'mechanic-infect', 'mechanic-mentor', 'mechanic-myriad', 'mechanic-renown',
      'mechanic-riot', 'mechanic-toxic', 'mechanic-training', 'mechanic-typecycling',
      'mechanic-unleash',
    ]);
    if (adapterMechanics.has(operation.kind)) {
      assert.equal(MTG.applyOracleMechanic({}, operation), true,
        `${entry.raw.name}: ${operation.kind} is accepted by the real mechanic compiler`);
    }
  }
}

function namedFor(MTG, keyword) {
  const entry = allEntries(MTG).find(card => (card.implementedKeywords || []).some(value =>
    value === keyword || keyword === 'ward' && value.startsWith('ward ')));
  assert.ok(entry, `representative for ${keyword}`);
  return entry.raw.name;
}

function castingContract(entry) {
  if (entry.catalog.typeLine === 'Stickers') return 'generic-trigger-effect';
  if (entry.raw.types.includes('Land')) return 'land-play';
  if (entry.raw.types.some(type => type === 'Instant' || type === 'Sorcery')) return 'spell-casting';
  if (entry.raw.types.includes('Creature')) return 'creature-casting';
  if (entry.raw.types.some(type => type === 'Planeswalker' || type === 'Battle')) return 'permanent-casting';
  if (entry.raw.types.some(type => type === 'Artifact' || type === 'Enchantment')) return 'permanent-casting';
  return null;
}

function permanent(MTG, game, player, name) {
  const card = new MTG.CardInst(MTG.DEFS[name], player);
  card.ctrl = player;
  card.zone = 'battlefield';
  card.sick = false;
  game.battlefield.push(card);
  return card;
}

test('svaka generička Oracle batch karta mapira kompletan rules core na poznate interakcijske ugovore', () => {
  const MTG = loadEngine();
  const entries = allEntries(MTG);
  const batches = MTG.ORACLE_BATCHES.filter(batch => !['moxfield-sauron-dark-lord', 'manual-commander-staples', 'manual-commander-2026-12'].includes(batch.id));
  const state = JSON.parse(fs.readFileSync(new URL('../reports/oracle-import/state.json', import.meta.url), 'utf8'));
  assert.ok(state.batches.length >= 148, 'the existing catalog is preserved');
  assert.deepEqual(Array.from(batches, batch => batch.id), state.batches.map(batch => batch.id), 'every recorded batch is registered in order');
  const recordedCount = state.batches.reduce((total, batch, index) => {
    assert.ok(Number.isInteger(batch.count) && batch.count >= 1 && batch.count <= 500,
      `${batch.id}: recorded batch size is from 1 through 500`);
    assert.equal(batches[index].cards.length, batch.count, `${batch.id}: runtime matches the recorded count`);
    return total + batch.count;
  }, 0);
  assert.equal(state.batchSize, state.batches.at(-1).count, 'state batch size matches its latest batch');
  assert.equal(entries.length, recordedCount, 'all recorded generic cards have executable contracts');
  assert.equal(state.importedOracleIds.length, recordedCount, 'state IDs match the sum of batch counts');
  assert.equal(state.importedNames.length, recordedCount, 'state names match the sum of batch counts');
  const frozenRows = new Map(state.batches.flatMap(batch => {
    const report = JSON.parse(fs.readFileSync(new URL('../reports/oracle-import/batch-' + String(batch.sequence).padStart(4, '0') + '.json', import.meta.url), 'utf8'));
    assert.equal(report.cards.length, batch.count, `${batch.id}: report matches the recorded count`);
    return report.cards.map(entry => [entry.oracleId, entry]);
  }));
  for (const entry of entries) {
    assert.deepEqual(JSON.parse(JSON.stringify(entry)), frozenRows.get(entry.oracleId),
      `${entry.raw.name}: runtime registration preserves the complete frozen source row`);
    const catalog = MTG.CARD_CATALOG[entry.raw.name];
    const deck = { cards: [{ n: 1, name: entry.raw.name }] };
    const audit = MTG.auditImportedDeckInteractions(deck, MTG.DEFS);
    assert.equal(audit.ready, true, `${entry.raw.name}: ${JSON.stringify(audit.unsupported)}`);
    const base = castingContract(entry);
    assert.ok(base, `${entry.raw.name}: supported runtime type`);
    if (entry.catalog.typeLine === 'Stickers') {
      assert.equal(MTG.DEFS[entry.raw.name].stickerSheetV87,true,`${entry.raw.name}: native supplementary sheet definition`);
      assert.ok(MTG.OracleV87.sheets.has(entry.raw.name),`${entry.raw.name}: actual sheet registry`);
      assert.equal(typeof MTG.Game.prototype.placeStickerV87,'function','native ticket payment and sticker placement path');
    }
    assert.ok(audit.contracts.some(contract => contract.id === base), `${entry.raw.name}: ${base}`);
    for (const operation of entry.implementation || []) {
      assert.ok(MTG.ORACLE_INTERACTION_CONTRACTS[operation.contract], `${entry.raw.name}: known ${operation.contract}`);
      assert.ok(audit.contracts.some(contract => contract.id === operation.contract), `${entry.raw.name}: ${operation.contract}`);
      assertExecutableOperation(MTG, entry, MTG.DEFS[entry.raw.name], operation);
    }
    for (const keyword of entry.implementedKeywords || []) {
      const mechanic = keyword.startsWith('ward ') ? 'ward' : keyword;
      const contract = MTG.ORACLE_KEYWORD_CONTRACTS[mechanic];
      assert.ok(contract, `${entry.raw.name}: ${mechanic} contract`);
      assert.ok(audit.contracts.some(item => item.id === contract), `${entry.raw.name}: ${contract}`);
    }
    assert.equal(catalog.oracleText, entry.raw.oracle);
  }
});

test('stvarne batch karte prolaze centralnu evasion, targeting, timing i combat-step matricu', () => {
  const MTG = loadEngine();
  const game = new MTG.Game({ seed: 300, paced: false, maxTurns: 5 });
  const a = game.addPlayer('A', { name: 'A' }, null, false);
  const b = game.addPlayer('B', { name: 'B' }, null, false);
  game.turnPlayer = a;
  game.phase = 'combat';

  const flyer = permanent(MTG, game, a, namedFor(MTG, 'flying'));
  const reach = permanent(MTG, game, b, namedFor(MTG, 'reach'));
  const ground = permanent(MTG, game, b, 'Elite Vanguard');
  const forestwalk = permanent(MTG, game, a, namedFor(MTG, 'forestwalk'));
  permanent(MTG, game, b, 'Forest');
  const defender = permanent(MTG, game, a, namedFor(MTG, 'defender'));
  const hexproof = permanent(MTG, game, b, namedFor(MTG, 'hexproof'));
  const shroud = permanent(MTG, game, a, namedFor(MTG, 'shroud'));
  const first = permanent(MTG, game, a, namedFor(MTG, 'first strike'));
  const double = permanent(MTG, game, a, namedFor(MTG, 'double strike'));
  const flash = permanent(MTG, game, a, namedFor(MTG, 'flash'));
  game.recalc();

  assert.equal(game.canBlock(ground, flyer), false);
  assert.equal(game.canBlock(reach, flyer), true);
  assert.equal(game.canBlock(ground, forestwalk), false);
  assert.equal(game.canAttackAtAll(defender), false);
  assert.equal(game.legalTargets({ what: 'creature' }, flyer, a).includes(hexproof), false);
  assert.equal(game.legalTargets({ what: 'creature' }, flyer, a).includes(shroud), false);
  assert.equal(game.legalTargets({ what: 'creature' }, shroud, a).includes(shroud), false);
  assert.ok(game.dmgAmount(first, 'first') > 0);
  assert.equal(game.dmgAmount(first, 'normal'), first.cur.power);
  first.meta._dealtFirstStrike = true;
  assert.equal(game.dmgAmount(first, 'normal'), 0);
  assert.ok(game.dmgAmount(double, 'first') > 0);
  double.meta._dealtFirstStrike = true;
  assert.ok(game.dmgAmount(double, 'normal') > 0);

  const flashCard = new MTG.CardInst(flash.def, a);
  flashCard.zone = 'hand';
  a.hand.push(flashCard);
  game.turnPlayer = b;
  game.phase = 'main1';
  assert.equal(game.canCastTiming(a, flashCard), true);
});

test('stvarne batch karte kompoziciono rješavaju lifelink, wither, deathtouch i indestructible', async () => {
  const MTG = loadEngine();
  const game = new MTG.Game({ seed: 301, paced: false, maxTurns: 5 });
  const a = game.addPlayer('A', { name: 'A' }, null, false);
  const b = game.addPlayer('B', { name: 'B' }, null, false);
  const lifelink = permanent(MTG, game, a, namedFor(MTG, 'lifelink'));
  const wither = permanent(MTG, game, a, namedFor(MTG, 'wither'));
  const deathtouch = permanent(MTG, game, a, namedFor(MTG, 'deathtouch'));
  const indestructible = permanent(MTG, game, b, namedFor(MTG, 'indestructible'));
  const victim = permanent(MTG, game, b, 'Elite Vanguard');
  const victim2 = permanent(MTG, game, b, 'Aegis Turtle');
  game.recalc();

  a.life = 30;
  await game.damagePlayer(lifelink, b, 2);
  assert.equal(a.life, 32);
  await game.damageCreature(wither, victim2, 2);
  assert.equal(victim2.counters['-1/-1'], 2);
  await game.damageCreature(deathtouch, victim, 1);
  assert.equal(victim.zone, 'graveyard');
  await game.destroy(indestructible);
  assert.equal(indestructible.zone, 'battlefield');
});
