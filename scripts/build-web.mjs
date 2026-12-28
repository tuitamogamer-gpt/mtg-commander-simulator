import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { readBatchModule } from './oracle-batch-file.mjs';
import { cp, mkdir, readFile, writeFile, rm, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, basename } from 'node:path';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const output = resolve('dist/web');
const bundle = resolve(output, 'bundle');
const read = path => readFile(path, 'utf8');
const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 16);

// Assemble a static site independently of the Node functions. Leave original
// client URLs available for a tab that was opened before the release.
await mkdir(output, { recursive: true });
if (await realpath(output) !== output) throw new Error('Expected a local dist/web directory');
await rm(output, { recursive: true });
await mkdir(bundle, { recursive: true });
await cp('src', resolve(output, 'src'), {recursive: true});
await cp('assets', resolve(output, 'assets'), {recursive: true});

// Only imported lists, Standard and a few card effects need the full set.
// Deliver data in parallel without changing the order of registration.
const full = await read('src/oracle-catalog-full.js');
const batches = Array.from(full.matchAll(/^import '\.\/(oracle-batches\/[^']+)';/gm), m => m[1]);
if (!batches.length) throw new Error('Missing Oracle batches');
const packs = [];
const groupSize = 12;
let compressedBytes = 0;
for (let i = 0; i < batches.length; i += groupSize) {
  const data = await Promise.all(batches.slice(i, i + groupSize).map(async path =>
    readBatchModule(await read('src/' + path), path)));
  const text = JSON.stringify(data);
  const path = 'cards-' + hash(text) + '.json';
  const gzip = gzipSync(text, {level:9});
  // Browsers without DecompressionStream use the plain JSON variant.
  await Promise.all([writeFile(resolve(bundle, path), text), writeFile(resolve(bundle, path + '.gz'), gzip)]);
  compressedBytes += gzip.length;
  packs.push({path, bytes:Buffer.byteLength(text), ids:data.map(b=>b.id), counts:data.map(b=>b.cards.length)});
}
const catalog = 'export const base = import.meta.url;\nexport const packs = ' + JSON.stringify(packs) + ';\n';
const fullFile = 'catalog-' + hash(catalog) + '.js';
await writeFile(resolve(bundle, fullFile), catalog);

// One shared module graph, with separate, on-demand data and rules chunks.
// Keep names and syntax intact: the engine uses function names in diagnostics.
const result = await build({
  entryPoints: ['src/public-entry.js'], bundle: true, format: 'esm',
  outdir: bundle, splitting: true, metafile: true, target: 'es2022', charset: 'utf8',
  minifyWhitespace: true, keepNames: true, treeShaking: false,
  entryNames: '[name]-[hash]', chunkNames: '[name]-[hash]',
  plugins: [{name: 'separate-catalog', setup(builder) {
    builder.onResolve({filter:/oracle-catalog-full\.js$/}, () => ({path: './' + fullFile, external: true}));
  }}],
});
const entry = name => {
  const pair = Object.entries(result.metafile.outputs).find(([, info]) => info.entryPoint === 'src/' + name);
  if (!pair) throw new Error('Missing ' + name);
  return './bundle/' + basename(pair[0]);
};
let html = (await read('index.html')).replace('./src/public-entry.js', entry('public-entry.js'));

// Start the rules download alongside data after the player chooses to play.
// modulepreload fetches and parses but never executes the module early.
html = html.replace('</head>', '<meta name="rules-chunk" content="' + entry('app-startup.js') + '">\n' +
  '<meta name="data-chunk" content="' + entry('data.js') + '">\n</head>');

// Respect the cascade and the runtime version check on the spotlight sheet.
const [head] = html.split('<noscript>', 1);
const links = [...head.matchAll(/<link rel="stylesheet" href="(\.\/src\/[^"?]+\.css)[^"]*"[^>]*>/g)];
const split = links.findIndex(link => link[1].endsWith('/frontend-overhaul.css'));
if (split < 1) throw new Error('Missing spotlight styles');
for (const group of [links.slice(0,split), links.slice(split+1)]) {
  const text = (await Promise.all(group.map(match => read(match[1])))).join('\n');
  const name = 'table-' + hash(text) + '.css';
  await writeFile(resolve(bundle, name), text);
  for (const [i, match] of group.entries()) {
    html = html.replace(match[0], i ? '' : '<link rel="stylesheet" href="./bundle/' + name + '">');
  }
}
await writeFile(resolve(output,'index.html'), html);
console.log('Web client ready:', entry('public-entry.js'), entry('app-startup.js'), packs.length, 'lazy catalog packs,', compressedBytes, 'compressed bytes');
