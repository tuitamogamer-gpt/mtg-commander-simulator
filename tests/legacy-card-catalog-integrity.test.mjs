import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';
import { extractRawData } from '../scripts/source-audit.mjs';
import { loadEngine } from './helpers/load-engine.mjs';

const LEGACY_CARD_COUNT = 1626;
const LEGACY_NAME_DIGEST = 'c8c58dd03e41d3e8caf1b8d57a4fd36591dabe910bc8a59450f4e430aa7100f5';

function sortedUnique(values) {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right, 'en'));
}

function intersection(left, right) {
  const rightSet = right instanceof Set ? right : new Set(right);
  return sortedUnique([...left].filter(value => rightSet.has(value)));
}

test('the complete pinned legacy card set remains represented exactly once in the runtime catalog', () => {
  const legacyRaw = extractRawData(fs.readFileSync(new URL('../src/data.js', import.meta.url), 'utf8'));
  const MTG = loadEngine();
  const starterNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-starter-2026-09-06/intake.json',import.meta.url),'utf8')).newNames;
  assert.equal(starterNames.length,61);
  const c21Names=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-c21-2026-09-06/intake.json',import.meta.url),'utf8')).newNames;
  assert.equal(c21Names.length,80);
  assert.deepEqual(intersection(c21Names,starterNames),[]);
  const c14Names=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-c14-2026-09-06/intake.json',import.meta.url),'utf8')).newNames;
  assert.equal(c14Names.length,65);
  assert.deepEqual(intersection(c14Names,[...starterNames,...c21Names]),[]);
  const c1516Names=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-c15-c16-2026-09-08/intake.json',import.meta.url),'utf8')).newNames;
  assert.equal(c1516Names.length,142);
  assert.deepEqual(intersection(c1516Names,[...starterNames,...c21Names,...c14Names]),[]);
  const c1719Names=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-c17-c19-2026-09-08/intake.json',import.meta.url),'utf8')).newNames;
  assert.equal(c1719Names.length,170);
  assert.deepEqual(intersection(c1719Names,[...starterNames,...c21Names,...c14Names,...c1516Names]),[]);
  const c1920Names=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-c19-c20-znc-2026-09-08/intake.json',import.meta.url),'utf8')).newNames;
  assert.equal(c1920Names.length,149);
  assert.deepEqual(intersection(c1920Names,[...starterNames,...c21Names,...c14Names,...c1516Names,...c1719Names]),[]);
  const zncKhcNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-znc-cmr-khc-2026-09-08/intake.json',import.meta.url),'utf8')).newNames;
  assert.equal(zncKhcNames.length,42);
  assert.deepEqual(intersection(zncKhcNames,[...starterNames,...c21Names,...c14Names,...c1516Names,...c1719Names,...c1920Names]),[]);
  const afcMicNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-afc-mic-2026-09-09/intake.json',import.meta.url),'utf8')).newNames;
  assert.equal(afcMicNames.length,92);
  assert.deepEqual(intersection(afcMicNames,[...starterNames,...c21Names,...c14Names,...c1516Names,...c1719Names,...c1920Names,...zncKhcNames]),[]);
  const vocNccNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-voc-ncc-2026-09-09/intake.json',import.meta.url),'utf8')).newNames;
  assert.equal(vocNccNames.length,165);
  assert.deepEqual(intersection(vocNccNames,[...starterNames,...c21Names,...c14Names,...c1516Names,...c1719Names,...c1920Names,...zncKhcNames,...afcMicNames]),[]);
  const clbDmc40kNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-clb-dmc-40k-2026-09-09/intake.json',import.meta.url))).newNames;
  assert.equal(clbDmc40kNames.length,188);
  assert.deepEqual(intersection(clbDmc40kNames,[...starterNames,...c21Names,...c14Names,...c1516Names,...c1719Names,...c1920Names,...zncKhcNames,...afcMicNames,...vocNccNames]),[]);
  const bomNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-brc-onc-moc-sld-2026-09-09/intake.json',import.meta.url))).newNames;
  assert.equal(bomNames.length,139);
  assert.deepEqual(intersection(bomNames,[...starterNames,...c21Names,...c14Names,...c1516Names,...c1719Names,...c1920Names,...zncKhcNames,...afcMicNames,...vocNccNames,...clbDmc40kNames]),[]);
  const ltcCmmNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-ltc-cmm-2026-09-10/intake.json',import.meta.url))).newNames;
  assert.equal(ltcCmmNames.length,76);
  assert.deepEqual(intersection(ltcCmmNames,[...starterNames,...c21Names,...c14Names,...c1516Names,...c1719Names,...c1920Names,...zncKhcNames,...afcMicNames,...vocNccNames,...clbDmc40kNames,...bomNames]),[]);
  const cwwNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-cmm-woc-who-2026-09-10/intake.json',import.meta.url))).newNames;
  assert.equal(cwwNames.length,109);
  assert.deepEqual(intersection(cwwNames,[...starterNames,...c21Names,...c14Names,...c1516Names,...c1719Names,...c1920Names,...zncKhcNames,...afcMicNames,...vocNccNames,...clbDmc40kNames,...bomNames,...ltcCmmNames]),[]);
  const wlmNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-who-lcc-sld-mkc-2026-09-12/intake.json',import.meta.url))).newNames;
  assert.equal(wlmNames.length,209);
  assert.deepEqual(intersection(wlmNames,[...starterNames,...c21Names,...c14Names,...c1516Names,...c1719Names,...c1920Names,...zncKhcNames,...afcMicNames,...vocNccNames,...clbDmc40kNames,...bomNames,...ltcCmmNames,...cwwNames]),[]);
  const pomNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-pip-otc-m3c-2026-09-12/intake.json',import.meta.url))).newNames;
  assert.equal(pomNames.length,214);
  assert.deepEqual(intersection(pomNames,[...starterNames,...c21Names,...c14Names,...c1516Names,...c1719Names,...c1920Names,...zncKhcNames,...afcMicNames,...vocNccNames,...clbDmc40kNames,...bomNames,...ltcCmmNames,...cwwNames,...wlmNames]),[]);
  const bdfNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-blc-dsc-sld-drc-fic-2026-09-12/intake.json',import.meta.url))).newNames;
  assert.equal(bdfNames.length,156);
  assert.deepEqual(intersection(bdfNames,[...starterNames,...c21Names,...c14Names,...c1516Names,...c1719Names,...c1920Names,...zncKhcNames,...afcMicNames,...vocNccNames,...clbDmc40kNames,...bomNames,...ltcCmmNames,...cwwNames,...wlmNames,...pomNames]),[]);
  const socNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-soc-2026-09-18/intake.json',import.meta.url))).newNames;
  assert.equal(socNames.length,48);
  assert.deepEqual(intersection(socNames,[...starterNames,...c21Names,...c14Names,...c1516Names,...c1719Names,...c1920Names,...zncKhcNames,...afcMicNames,...vocNccNames,...clbDmc40kNames,...bomNames,...ltcCmmNames,...cwwNames,...wlmNames,...pomNames,...bdfNames]),[]);
  const cslNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-cmd-sld-2026-09-19/intake.json',import.meta.url))).newNames;
  assert.equal(cslNames.length,79);
  assert.deepEqual(intersection(cslNames,socNames),[]);
  const c13Names=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-c13-td0-sld-2026-09-19/intake.json',import.meta.url))).newNames;
  assert.equal(c13Names.length,81);
  assert.deepEqual(intersection(c13Names,[...cslNames,...socNames]),[]);
  const frcNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-frc-2026-09-24/intake.json',import.meta.url))).newNames;
  assert.equal(frcNames.length,26);
  assert.deepEqual(intersection(frcNames,[...c13Names,...cslNames,...socNames]),[]);
  const fdcNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-fdc-2026-09-26/intake.json',import.meta.url))).newNames;
  assert.equal(fdcNames.length,17);
  assert.deepEqual(intersection(fdcNames,[...frcNames,...c13Names,...cslNames,...socNames]),[]);
  const trcNames=JSON.parse(fs.readFileSync(new URL('../reports/decks/precon-trc-2026-10-29/intake.json',import.meta.url))).newNames;
  assert.equal(trcNames.length,137);
  assert.deepEqual(intersection(trcNames,[...fdcNames,...frcNames,...c13Names,...cslNames,...socNames]),[]);
  const legacyNames = Object.keys(legacyRaw.cards || {}).filter(name=>!starterNames.includes(name)&&!c21Names.includes(name)&&!c14Names.includes(name)&&!c1516Names.includes(name)&&!c1719Names.includes(name)&&!c1920Names.includes(name)&&!zncKhcNames.includes(name)&&!afcMicNames.includes(name)&&!vocNccNames.includes(name)&&!clbDmc40kNames.includes(name)&&!bomNames.includes(name)&&!ltcCmmNames.includes(name)&&!cwwNames.includes(name)&&!wlmNames.includes(name)&&!pomNames.includes(name)&&!bdfNames.includes(name)&&!socNames.includes(name)&&!cslNames.includes(name)&&!c13Names.includes(name)&&!frcNames.includes(name)&&!fdcNames.includes(name)&&!trcNames.includes(name));
  const legacyNameSet = new Set(legacyNames);
  const digest = createHash('sha256').update([...legacyNames].sort().join('\n')).digest('hex');

  assert.equal(legacyNames.length, LEGACY_CARD_COUNT, 'pinned legacy raw-card count');
  assert.equal(legacyNameSet.size, LEGACY_CARD_COUNT, 'legacy raw names are unique');
  assert.equal(digest, LEGACY_NAME_DIGEST, 'pinned legacy card-name identity');

  for (const name of [...legacyNames,...starterNames,...c21Names,...c14Names,...c1516Names,...c1719Names,...c1920Names,...zncKhcNames,...afcMicNames,...vocNccNames,...clbDmc40kNames,...bomNames,...ltcCmmNames,...cwwNames,...wlmNames,...pomNames,...bdfNames,...socNames,...cslNames,...c13Names,...frcNames,...fdcNames,...trcNames]) {
    const raw = legacyRaw.cards[name];
    const catalog = MTG.CARD_CATALOG[name];
    assert.ok(catalog, `${name}: present in MTG.CARD_CATALOG`);
    assert.ok(MTG.DEFS[name], `${name}: present in MTG.DEFS`);
    assert.equal(raw.name, name, `${name}: raw key and embedded name match`);
    assert.equal(catalog.name, name, `${name}: catalog preserves canonical name`);
    assert.equal(catalog.engineStatus, 'certified-legacy', `${name}: legacy engine status`);
    assert.equal(catalog.engineBatch, null, `${name}: not reclassified into an Oracle batch`);
    assert.equal(catalog.oracleText, raw.oracle || '', `${name}: legacy Oracle text parity`);
  }

  const batches = Array.from(MTG.ORACLE_BATCHES || []);
  const genericNames = batches
    .filter(batch => /^oracle-\d{4}$/.test(batch.id))
    .flatMap(batch => Array.from(batch.cards || [], entry => entry.raw.name));
  const sauronBatches = batches.filter(batch => batch.id === 'moxfield-sauron-dark-lord');
  assert.equal(sauronBatches.length, 1, 'one Sauron reservation batch');
  const sauronNames = Array.from(sauronBatches[0].cards || [], entry => entry.raw.name);

  assert.equal(new Set(genericNames).size, genericNames.length, 'generic Oracle names are unique');
  assert.equal(new Set(sauronNames).size, sauronNames.length, 'Sauron reservation names are unique');
  assert.deepEqual(intersection(legacyNames, genericNames), [], 'legacy and generic Oracle names are disjoint');
  assert.deepEqual(intersection(legacyNames, sauronNames), [], 'legacy and Sauron names are disjoint');
  assert.deepEqual(intersection(starterNames,[...legacyNames,...genericNames,...sauronNames]),[], 'Starter additions reuse all existing names without duplication');
  assert.deepEqual(intersection(genericNames, sauronNames), [], 'generic Oracle and Sauron names are disjoint');
  const staplesBatches = batches.filter(batch => batch.id === 'manual-commander-staples');
  assert.equal(staplesBatches.length, 1, 'one manual Commander staples batch');
  const staplesNames = Array.from(staplesBatches[0].cards || [], entry => entry.raw.name);
  assert.equal(staplesNames.length, 7, 'seven manual Commander staples');
  assert.deepEqual(intersection(staplesNames, [...legacyNames, ...genericNames, ...sauronNames, ...fdcNames, ...frcNames]), [], 'manual staples are new runtime names');

  assert.deepEqual(intersection(c14Names,[...legacyNames,...genericNames,...sauronNames]),[], 'C14 additions are disjoint from all existing catalog definitions');

  assert.deepEqual(intersection(c1516Names,[...legacyNames,...genericNames,...sauronNames]),[], 'C15/C16 additions reuse every existing name');

  assert.deepEqual(intersection(c1719Names,[...legacyNames,...genericNames,...sauronNames]),[], 'C17-C19 additions reuse every existing name');
  assert.deepEqual(intersection(zncKhcNames,[...legacyNames,...genericNames,...sauronNames]),[], 'ZNC/CMR/KHC additions reuse every existing name');
  assert.deepEqual(intersection(afcMicNames,[...legacyNames,...genericNames,...sauronNames]),[], 'AFC/MIC additions reuse every existing name');
  assert.deepEqual(intersection(cwwNames,[...legacyNames,...genericNames,...sauronNames]),[], 'CMM/WOC/WHO additions preserve the pinned legacy and Oracle partitions');
  const runtimeNames = Object.keys(MTG.RAW_DATA.cards || {});
  const catalogNames = Object.keys(MTG.CARD_CATALOG || {});
  const expectedRuntimeUnion = [...legacyNames, ...starterNames, ...c21Names, ...c14Names, ...c1516Names, ...c1719Names, ...c1920Names, ...zncKhcNames, ...afcMicNames, ...vocNccNames, ...clbDmc40kNames, ...bomNames, ...ltcCmmNames, ...cwwNames, ...wlmNames, ...pomNames, ...bdfNames, ...socNames, ...cslNames, ...c13Names, ...frcNames, ...fdcNames, ...trcNames, ...genericNames, ...sauronNames, ...staplesNames, 'Griselbrand', 'Sylvan Primordial'];
  assert.deepEqual(sortedUnique(runtimeNames), sortedUnique(expectedRuntimeUnion),
    'runtime raw cards are exactly legacy plus Starter, C21, C14, C15/C16, C17-C19 C19-C20/ZNC ZNC/CMR/KHC and AFC/MIC additions plus generic Oracle plus Sauron plus the manual staples and December unbans');
  assert.deepEqual(sortedUnique(catalogNames), sortedUnique(runtimeNames),
    'MTG.CARD_CATALOG is the exact runtime raw-card set');

  console.log(`LEGACY_CARD_CATALOG_INTEGRITY legacy=${legacyNames.length} ` +
    `generic=${genericNames.length} sauron=${sauronNames.length} runtime=${runtimeNames.length} sha256=${digest}`);
});
