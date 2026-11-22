// Writes src/live-config.js: where the game's page finds Commander Live.
// The checked-in file is the setting. A build with COMMANDER_LIVE_ORIGIN set
// overrides it for that deployment: an origin (https://live.example.com) moves
// room connections there, and an empty value keeps them on the page's own
// origin (/api/ws). Without the variable the checked-in file is left as it is.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function liveOriginFromEnv(env = process.env) {
  const value = String(env.COMMANDER_LIVE_ORIGIN || '').trim();
  if (!value) return '';
  let url;
  try { url = new URL(value); } catch { throw new Error(`COMMANDER_LIVE_ORIGIN is not an address: ${value}`); }
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  // A page on HTTPS can only open a secure socket; plain HTTP is for a local rehearsal.
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Error('COMMANDER_LIVE_ORIGIN must start with https://');
  }
  if (!/^[a-z0-9.-]+$/.test(url.hostname) || url.origin !== value.replace(/\/$/, '').toLowerCase()) {
    throw new Error(`COMMANDER_LIVE_ORIGIN must be a plain origin such as https://live.example.com, not: ${value}`);
  }
  return url.origin;
}

export function renderLiveConfig(origin = '') {
  return `// Where Commander Live rooms are served. Empty: this page's own origin
// (/api/ws). \`npm run build\` writes the address from COMMANDER_LIVE_ORIGIN.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
MTG.LIVE_ORIGIN = ${JSON.stringify(origin)};
// '' or an origin such as https://live.example.com; anything else is ignored.
// A page served from this machine (development, tests) keeps its rooms on this
// machine: it uses the setting only when the setting is local too.
MTG.liveOrigin = () => {
  const origin = /^https:\\/\\/[a-z0-9.-]+(?::\\d+)?$|^http:\\/\\/(?:localhost|127\\.0\\.0\\.1)(?::\\d+)?$/.test(MTG.LIVE_ORIGIN)
    ? MTG.LIVE_ORIGIN : '';
  const local = host => ['localhost', '127.0.0.1', '[::1]'].includes(host);
  if (origin && typeof location !== 'undefined' && local(location.hostname) && !local(new URL(origin).hostname)) return '';
  return origin;
};
`;
}

// The origin a config file holds; a file that is not exactly what this script
// renders is refused, so a hand edit cannot ship something the page ignores.
export function liveOriginOfConfig(source) {
  const match = /^MTG\.LIVE_ORIGIN = ("(?:[^"\\]|\\.)*");$/m.exec(source);
  const origin = match ? JSON.parse(match[1]) : null;
  if (origin === null || renderLiveConfig(origin) !== source) throw new Error('src/live-config.js is not in the form this build writes.');
  return liveOriginFromEnv({ COMMANDER_LIVE_ORIGIN: origin });
}

export async function writeLiveConfig(destination = join(repository, 'src/live-config.js'), { env = process.env } = {}) {
  if (env.COMMANDER_LIVE_ORIGIN === undefined) return liveOriginOfConfig(await readFile(destination, 'utf8'));
  const origin = liveOriginFromEnv(env);
  await writeFile(destination, renderLiveConfig(origin));
  return origin;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const origin = await writeLiveConfig();
  console.log(`Commander Live: ${origin || "this page's own origin"}`);
}
