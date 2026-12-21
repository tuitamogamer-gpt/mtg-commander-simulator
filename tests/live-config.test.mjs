// Where the page finds Commander Live (src/live-config.js, written by the build).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { liveOriginFromEnv, liveOriginOfConfig, renderLiveConfig, writeLiveConfig } from '../scripts/build-live-config.mjs';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const load = source => { const context = vm.createContext({}); vm.runInContext(source, context); return context.MTG; };

test('the checked-in config is exactly what the build writes for the origin it names', async () => {
  const tracked = await read('../src/live-config.js');
  const origin = liveOriginOfConfig(tracked);
  assert.equal(tracked, renderLiveConfig(origin));
  assert.equal(load(tracked).liveOrigin(), origin);
  assert.match(origin, /^(?:https:\/\/[a-z0-9.-]+)?$/, 'production rooms are on the page itself or on one HTTPS host');
});

test('a build leaves the checked-in setting alone unless the variable is given', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'mtg-live-config-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'live-config.js');
  await writeFile(file, renderLiveConfig('https://live.game.example'));
  assert.equal(await writeLiveConfig(file, { env: {} }), 'https://live.game.example');
  assert.equal(await readFile(file, 'utf8'), renderLiveConfig('https://live.game.example'));
  // An empty value is a decision too: rooms return to the page's own origin.
  assert.equal(await writeLiveConfig(file, { env: { COMMANDER_LIVE_ORIGIN: '' } }), '');
  assert.equal(await readFile(file, 'utf8'), renderLiveConfig(''));
  assert.equal(await writeLiveConfig(file, { env: { COMMANDER_LIVE_ORIGIN: 'https://other.game.example' } }), 'https://other.game.example');
  // A hand edit the page would ignore stops the build.
  await writeFile(file, renderLiveConfig('').replace('MTG.LIVE_ORIGIN = "";', 'MTG.LIVE_ORIGIN = "live.game.example";'));
  await assert.rejects(writeLiveConfig(file, { env: {} }), /COMMANDER_LIVE_ORIGIN|not in the form/);
  await writeFile(file, 'MTG.LIVE_ORIGIN = "https://live.game.example";\n');
  await assert.rejects(writeLiveConfig(file, { env: {} }), /not in the form/);
});

test('the build accepts one plain HTTPS origin and fails loudly on anything else', () => {
  assert.equal(liveOriginFromEnv({}), '');
  assert.equal(liveOriginFromEnv({ COMMANDER_LIVE_ORIGIN: '  ' }), '');
  assert.equal(liveOriginFromEnv({ COMMANDER_LIVE_ORIGIN: 'https://live.game.example/' }), 'https://live.game.example');
  assert.equal(liveOriginFromEnv({ COMMANDER_LIVE_ORIGIN: 'https://live.game.example:8443' }), 'https://live.game.example:8443');
  assert.equal(liveOriginFromEnv({ COMMANDER_LIVE_ORIGIN: 'http://127.0.0.1:8787' }), 'http://127.0.0.1:8787');
  for (const wrong of ['live.game.example', 'http://live.game.example', 'wss://live.game.example',
    'https://live.game.example/api/ws', 'https://user:secret@live.game.example', 'https://*.game.example']) {
    assert.throws(() => liveOriginFromEnv({ COMMANDER_LIVE_ORIGIN: wrong }), /COMMANDER_LIVE_ORIGIN/, wrong);
  }
});

test('the page ignores a config value that is not an origin', () => {
  assert.equal(load(renderLiveConfig('https://live.game.example')).liveOrigin(), 'https://live.game.example');
  for (const wrong of ['javascript:alert(1)', 'https://live.game.example/path', '//live.game.example', 'http://live.game.example']) {
    const MTG = load(renderLiveConfig(''));
    MTG.LIVE_ORIGIN = wrong;
    assert.equal(MTG.liveOrigin(), '', wrong);
  }
});

test('the room socket uses the origin supplied by the build', async () => {
  const [multiplayer, entry, pkg, index] = await Promise.all([
    read('../src/modules/multiplayer.js'), read('../src/public-entry.js'),
    read('../package.json'), read('../index.html'),
  ]);
  assert.match(entry, /^import '\.\/live-config\.js';/m, 'the page loads the setting before anything asks for it');
  assert.match(multiplayer, /const liveOrigin = MTG\.liveOrigin\?\.\(\) \|\| '';/);
  assert.match(multiplayer, /liveOrigin \? liveOrigin\.replace\(\/\^http\/, 'ws'\) : websocketOrigin/);
  assert.match(JSON.parse(pkg).scripts.build, /build-info\.mjs && node scripts\/build-live-config\.mjs/);
  // No policy on the page restricts where a socket may connect.
  assert.doesNotMatch(index, /Content-Security-Policy/i);
});

test('first arrival and returning home describe private rooms without probing storage', async () => {
  const [entry, main, landing] = await Promise.all([
    read('../src/public-entry.js'), read('../src/modules/main.js'), read('../src/modules/landing.js'),
  ]);
  for (const source of [entry, main, landing]) assert.doesNotMatch(source, /\/api\/ws\b/);
  const MTG = load(landing);
  MTG.DAILY_DECKS = [];
  MTG.CATALOG_SUMMARY = { decks: 1, importableCards: 100 };
  const markup = MTG.landingDetailsMarkup();
  assert.match(markup, /data-live-state="hosted"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(markup, /Private rooms · 2–4 players/);
  assert.doesNotMatch(markup, /Checking Live rooms|Live rooms online|Live rooms are currently unavailable/);
});
