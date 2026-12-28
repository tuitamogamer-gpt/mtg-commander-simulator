import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { lobbyRules, compactCSS } from '../scripts/lobby-styles.mjs';

test('first paint keeps menu, device and accessibility rules in source order', () => {
  const subset = lobbyRules('fixture.css', [
    ':root { --accent: gold; }',
    'body { margin: 0; }',
    '.battlefield { color: red; }',
    '@media (max-width: 460px) { .lobby-mode { min-height: 44px; } }',
    '@media (prefers-reduced-motion: reduce) { .mainmenu * { animation: none; } }',
    '#setup[data-app-view="home"] .guide-links { color: var(--accent); }',
    '@keyframes menu-rise { from { opacity: 0; } to { opacity: 1; } }',
    '@keyframes board-shake { from { opacity: 0; } }',
  ].join('\n'));
  assert.match(subset, /--accent: gold[\s\S]*body[\s\S]*@media \(max-width: 460px\)[\s\S]*\.lobby-mode/);
  assert.match(subset, /prefers-reduced-motion: reduce[\s\S]*\.mainmenu \*[\s\S]*\.guide-links/);
  assert.match(subset, /menu-rise[\s\S]*opacity: 1/);
  assert.doesNotMatch(subset, /battlefield|board-shake/);
});

test('critical lobby styles come from the live menu and stay smaller than the full table', async () => {
  const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
  const head = read('index.html').split('<noscript>')[0];
  const files = [...head.matchAll(/<link rel="stylesheet" href="(\.\/src\/[^"?]+\.css)/g)].map(m=>m[1]);
  const sheets = files.map(file=>read(file));
  const initial = await compactCSS(sheets.map((s,i)=>lobbyRules(files[i],s)).join('\n'));
  for (const selector of ['.mainmenu-navlinks','.lobby-scene','.lobby-modes','.mainmenu-hero','.guide-links','.solo-formats','.tt-invite',
    '.sr-only','.quickmatch','.combat-lab','.tt-picker','.table-compass','.formation-mode','prefers-reduced-motion']) {
    assert.ok(initial.includes(selector),selector);
  }
  assert.ok(gzipSync(initial).length < gzipSync(sheets.join('\n')).length/4);
});

test('smaller viewport artwork is present in the menu, guides and asset directory', () => {
  const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8');
  for (const path of ['index.html','src/modules/main.js','guides/guides.css']) {
    assert.match(read(path), /harbor-1280\.webp/);
    assert.match(read(path), /harbor\.webp/);
  }
  for (const [name,width] of [['harbor',1280],['duelist',768],['observatory',960]]) {
    const webp = id => readFileSync(new URL('../assets/menu/'+id+'.webp',import.meta.url));
    const variant = webp(name+'-'+width);
    assert.equal(variant.toString('ascii',8,12),'WEBP');
    assert.ok(variant.length < webp(name).length / 2);
  }
});
