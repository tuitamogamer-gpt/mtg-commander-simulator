// Regenerate the fixed 45-pod sample. One process per pod bounds memory and
// isolates stalled games. Restarting skips completed files in the scratch dir.
import { existsSync, mkdirSync, writeFileSync, readFileSync, renameSync } from 'node:fs';
import { fork } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { simulate } from '../src/field/benchmark.js';
const dir = process.env.FIELD_BENCH_DIR || 'output/field-benchmark';
const file = pod => join(dir, 'pod-' + pod + '.json');
const count = 20;
const seedOf = (pod, index) => 450000 + pod*100 + index;
const input = Number(process.argv[2]);
if (process.argv.length>3 || process.argv.length===3 && (!Number.isSafeInteger(input) || input<1 || input>45))
  throw Error('Usage: node scripts/field-benchmark.mjs [pod number 1–45]');
mkdirSync(dir, { recursive:true });
function save(path,data) {
  const tmp=path+'.'+process.pid+'.tmp';
  writeFileSync(tmp, data);
  renameSync(tmp,path);
}
if (input) {
  await import('../src/data.js');
  await import('../src/app-startup.js');
  const U = globalThis.MTG;
  U.initData(U.RAW_DATA);
  const decks = U.DAILY_DECKS.slice((input-1)*4, input*4).map(([name]) => name);
  const saved = existsSync(file(input)) ? JSON.parse(readFileSync(file(input))) : null;
  const results = saved?.results || [];
  if (saved && (JSON.stringify(saved.decks)!==JSON.stringify(decks) || !Array.isArray(saved.results) ||
      results.length>count || results.some((row,i)=>row.seed!==seedOf(input,i))))
    throw Error('Pod input differs from the saved experiment. Choose a new FIELD_BENCH_DIR.');
  while (results.length < count) {
    const seed = seedOf(input, results.length);
    let row;
    try {
      row = await simulate(U, decks, seed, {onTurn(turn) {
        process.send?.({id:input, seed, turn});
      }});
    }
    catch (err) { console.warn(input, seed, err.message); row = { seed, error:true }; }
    results.push(row);
    save(file(input), JSON.stringify({decks, results}));
    process.send?.({ id:input, count:results.length });
  }
} else {
  const q = Array.from({length:45}, (_,i) => i+1);
  const idleMinutes=Number(process.env.FIELD_IDLE_MINUTES || 360);
  if (!Number.isSafeInteger(idleMinutes) || idleMinutes<1 || idleMinutes>1440)
    throw Error('FIELD_IDLE_MINUTES must be a whole number of minutes between 1 and 1440.');
  async function run() {
    while (q.length) {
      const id = q.shift();
      if (existsSync(file(id)) && JSON.parse(readFileSync(file(id))).results.length === count) continue;
      for (let attempts=0; attempts<2; attempts++) {
        const child = fork(fileURLToPath(import.meta.url), [String(id)], {
          execArgv:['--max-old-space-size=1500'], windowsHide:true, silent:false,
        });
        // A token-heavy board can take over half an hour to play one turn.
        // Limit genuine stalls without imposing a deadline on the whole pod.
        let last;
        const timer = setTimeout(() => {
          console.warn('No progress for',idleMinutes,'minutes in pod',id,'at',last);
          child.kill();
        }, idleMinutes*60*1000);
        child.on('message', update => { last=update; timer.refresh(); });
        const [code] = await once(child,'exit');
        clearTimeout(timer);
        if (code === 0) break;
        if (attempts) console.warn('Pod',id,'needs review');
      }
      const complete = existsSync(file(id)) && JSON.parse(readFileSync(file(id))).results.length === count;
      console.log(new Date().toISOString(),'pod',id,complete?'done':'incomplete');
    }
  }
  const workers = Math.max(1, Math.min(4, Number(process.env.FIELD_WORKERS) || 3));
  await Promise.all(Array.from({length:workers}, run));
  const data = Array.from({length:45}, (_,i) => JSON.parse(readFileSync(file(i+1))));
  for (const [i,pod] of data.entries()) {
    if (pod.results.length !== count || pod.results.some((x,j) => x.seed !== seedOf(i+1,j))) throw Error('Incomplete pod ' + (i+1));
  }
  save(join(dir, 'sample.json'), JSON.stringify(data, null, 1)+'\n');
  console.log('Finished', data.length*count, 'games.');
}
