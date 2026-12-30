import { build } from 'esbuild';
import { communityEnabled } from '../server/community-config.js';
import { gzipSync } from 'node:zlib';
import { readBatchModule } from './oracle-batch-file.mjs';
import { lobbyRules, compactCSS } from './lobby-styles.mjs';
import { cp, mkdir, readFile, readdir, writeFile, rm, realpath } from 'node:fs/promises';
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
const sections = ['guides','decks','compare','videos','tools','learn','challenges','news','roadmap','press','privacy'];
for (const path of [...sections, 'robots.txt', 'sitemap.xml', '404.html']) {
  await cp(path, resolve(output, path), {recursive: true});
}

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

// On-demand Deck Doctor / AI batch worker, in a separate JS realm. Share
// the same on-demand Oracle manifest without a second full catalog bundle.
await build({
  entryPoints: ['src/field/engine-worker.js'], bundle:true, format:'esm',
  outfile:resolve(output,'src/field/engine-worker.js'), target:'es2022', charset:'utf8',
  minifyWhitespace:true, keepNames:true, treeShaking:false,
  plugins:[{name:'worker-catalog',setup(builder) {
    builder.onResolve({ filter:/oracle-catalog-full\.js$/ }, () => ({ path:'../../bundle/'+fullFile,external:true }));
  }}],
});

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
const entryInfo = name => {
  const pair = Object.entries(result.metafile.outputs).find(([, info]) => info.entryPoint === 'src/' + name);
  if (!pair) throw new Error('Missing ' + name);
  return pair;
};
const entry = name => './bundle/' + basename(entryInfo(name)[0]);
let html = (await read('index.html')).replace('./src/public-entry.js', entry('public-entry.js'));

// Optional public URL-prefix property proof. Never include a service key
// or a credential file in the client build.
const proof = process.env.GOOGLE_SITE_VERIFICATION?.trim();
if (proof) {
  if (!/^[a-zA-Z0-9_-]{12,200}$/.test(proof))
    throw new Error('GOOGLE_SITE_VERIFICATION must contain only the verification token.');
  html = html.replace('</head>', '<meta name="google-site-verification" content="' + proof + '">\n</head>');
}

// Fetch only the shell's static imports in parallel with its entry module.
// Dynamic imports include the rules and game data. Keep those on demand.
const shell = new Set([entry('public-entry.js')]);
for (const asset of entryInfo('public-entry.js')[1].imports) {
  if (asset.kind === 'import-statement' && !asset.external) shell.add('./bundle/' + basename(asset.path));
}
const hints = [...shell].map(path => '<link rel="modulepreload" href="' + path + '">');
html = html.replace('<link rel="icon"', hints.join('\n') + '\n<link rel="icon"');

// Start the rules download alongside data after the player chooses to play.
// modulepreload fetches and parses but never executes the module early.
html = html.replace('</head>', '<meta name="rules-chunk" content="' + entry('app-startup.js') + '">\n' +
  '<meta name="data-chunk" content="' + entry('data.js') + '">\n</head>');

// Respect the cascade and the runtime version check on the spotlight sheet.
const [head] = html.split('<noscript>', 1);
const links = [...head.matchAll(/<link rel="stylesheet" href="(\.\/src\/[^"?]+\.css)[^"]*"[^>]*>/g)];
const split = links.findIndex(link => link[1].endsWith('/frontend-overhaul.css'));
if (split < 1) throw new Error('Missing spotlight styles');
const sheets = new Map(await Promise.all(links.map(async ([,file]) => [file, await read(file)])));
const initial = await compactCSS([...sheets].map(([file, css]) => lobbyRules(file, css)).join('\n'));
const initialName = 'lobby-' + hash(initial) + '.css';
await writeFile(resolve(bundle, initialName), initial);
html = html.replace(links[0][0], '<link rel="stylesheet" href="./bundle/' + initialName + '">\n' + links[0][0]);
for (const group of [links.slice(0,split), links.slice(split+1)]) {
  const text = await compactCSS(group.map(([,file]) => sheets.get(file)).join('\n'));
  const name = 'table-' + hash(text) + '.css';
  await writeFile(resolve(bundle, name), text);
  const tag = `<link rel="stylesheet" href="./bundle/${name}" media="print" onload="this.media='all'">`;
  for (const [i, match] of group.entries()) {
    html = html.replace(match[0], i ? '' : tag);
  }
}
// Paused services must not invite requests or create a browser alias.
// Apply the same switch to the home page, original guides and all new pages.
if (!communityEnabled(process.env)) {
  const mark = source => source.replace('</head>', '<meta name="mtg-community" content="paused">\n</head>');
  html = mark(html);
  for (const section of sections) {
    const dir = resolve(output,section);
    for (const file of await readdir(dir,{recursive:true,withFileTypes:true})) {
      if (file.isFile() && file.name === 'index.html') {
        const path = resolve(file.parentPath,file.name);
        await writeFile(path,mark(await read(path)));
      }
    }
  }
}
await writeFile(resolve(output,'index.html'), html);
console.log('Web client ready:', entry('public-entry.js'), entry('app-startup.js'), packs.length, 'lazy catalog packs,', compressedBytes, 'compressed bytes');
