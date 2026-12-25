// Loads the browser rules engine into this Node process, the way the page
// does: src/app-startup.js first, and the complete card collection only when a
// table needs it (an imported list, or a card effect that names any card).
import fs from 'node:fs';
import vm from 'node:vm';
import { readModuleList } from '../scripts/source-audit.mjs';

export function loadTableEngine() {
  const sandbox = { console, setTimeout, clearTimeout, URL, URLSearchParams, structuredClone, queueMicrotask };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const run = (code, filename) => new vm.Script(code, { filename }).runInContext(sandbox);
  run(readModuleList('app-startup.js'), 'src/app-startup.js');
  run(fs.readFileSync(new URL('../src/data.js', import.meta.url), 'utf8'), 'src/data.js');
  const MTG = sandbox.MTG;
  MTG.initData(MTG.RAW_DATA);
  MTG.loadFullOracleCatalog = async () => run(readModuleList('oracle-catalog-full.js'), 'src/oracle-catalog-full.js');
  return MTG;
}
