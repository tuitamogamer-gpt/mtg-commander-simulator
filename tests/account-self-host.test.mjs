// The account service on a host of its own (server/account-server.js): the
// page reaches it through its own origin's proxy, the database password stays
// on the server, and nothing is ever kept in process memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccountHandler, MemoryAccountStore } from '../api/account.js';
import { accountDatabaseUrl, startAccountServer } from '../server/account-server.js';
import { parseOrigins } from '../server/origins.js';

const PAGE = 'https://www.game.example';
const read = path => readFile(new URL(path, import.meta.url), 'utf8');

async function running(t, { allowedOrigins = [PAGE] } = {}) {
  const store = new MemoryAccountStore();
  const lines = [];
  const service = await startAccountServer({
    env: { PORT: '0', HOST: '127.0.0.1', ACCOUNT_ALLOWED_ORIGINS: allowedOrigins.join(',') },
    log: { log: line => lines.push(line) }, store,
    handler: createAccountHandler({ store, limiter: null, allowedOrigins }),
  });
  t.after(() => service.stop('test'));
  const base = `http://127.0.0.1:${service.port}`;
  const call = (action, { body, cookie, origin = PAGE, headers = {} } = {}) => fetch(`${base}/api/account${body ? '' : `?action=${action}`}`, {
    method: body ? 'POST' : 'GET',
    headers: { ...(origin ? { Origin: origin } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body ? JSON.stringify({ action, ...body }) : undefined,
  });
  return { base, call, lines, store, service };
}

test('the page on another host signs up, signs in and out through the account service', async t => {
  const { call, lines } = await running(t);
  assert.match(lines[0], /listening on 127\.0\.0\.1:\d+ \(storage: memory; page origins: https:\/\/www\.game\.example\)/);

  // As behind the HTTPS front: the proxy says the request arrived over HTTPS.
  const registered = await call('register', {
    body: { email: 'player@example.invalid', password: 'a-long-enough-password', displayName: 'Player' },
    headers: { 'X-Forwarded-Proto': 'https' },
  });
  assert.equal(registered.status, 201);
  const setCookie = registered.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/);
  assert.doesNotMatch(setCookie, /Domain=/i, 'the cookie belongs to whichever host the browser asked');
  const cookie = setCookie.split(';')[0];
  assert.equal((await (await call('session', { cookie })).json()).user.displayName, 'Player');
  assert.equal((await call('logout', { body: {}, cookie })).status, 200);
  assert.equal((await (await call('session', { cookie })).json()).user, null);
});

test('a page that is not listed is refused, on every method', async t => {
  const { call } = await running(t);
  for (const origin of ['https://another-site.example', 'http://www.game.example', 'https://www.game.example.evil.test']) {
    assert.equal((await call('session', { origin })).status, 403, origin);
    assert.equal((await call('login', { origin, body: { email: 'a@example.invalid', password: 'a-long-enough-password' } })).status, 403, origin);
  }
  // A forwarded host from the open internet does not make a stranger the page.
  assert.equal((await call('session', { origin: 'https://another-site.example', headers: { 'X-Forwarded-Host': 'www.game.example' } })).status, 403);
});

test('without a list only the service\'s own host is accepted, as on Vercel', async t => {
  const { base, call } = await running(t, { allowedOrigins: [] });
  assert.equal((await call('session', { origin: base })).status, 200);
  assert.equal((await call('session', { origin: PAGE })).status, 403);
  assert.throws(() => parseOrigins('www.game.example', 'ACCOUNT_ALLOWED_ORIGINS'), /ACCOUNT_ALLOWED_ORIGINS has an invalid origin/);
});

test('the service answers health and its one path, nothing else', async t => {
  const { base, store } = await running(t);
  const health = await fetch(`${base}/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, service: 'commander-accounts', storage: 'memory' });
  assert.equal(health.headers.get('cache-control'), 'no-store');
  for (const path of ['/', '/api/ws', '/api/accounts', '/.env']) assert.equal((await fetch(`${base}${path}`)).status, 404, path);
  store.ping = async () => { throw new Error('database is away'); };
  const down = await fetch(`${base}/healthz`);
  assert.equal(down.status, 503);
  assert.deepEqual(await down.json(), { ok: false, service: 'commander-accounts' });
});

test('the database address is given whole, or built from a password file that stays on the host', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'mtg-account-db-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'password');
  await writeFile(file, 'p@ss/word:1\n');
  assert.equal(await accountDatabaseUrl({ DATABASE_PASSWORD_FILE: file }), 'postgres://commander:p%40ss%2Fword%3A1@postgres:5432/commander');
  assert.equal(await accountDatabaseUrl({ DATABASE_PASSWORD_FILE: file, DATABASE_HOST: 'db.internal', DATABASE_PORT: '6432', DATABASE_USER: 'accounts', DATABASE_NAME: 'game' }),
    'postgres://accounts:p%40ss%2Fword%3A1@db.internal:6432/game');
  assert.equal(await accountDatabaseUrl({ DATABASE_URL: 'postgres://elsewhere/game', DATABASE_PASSWORD_FILE: file }), 'postgres://elsewhere/game');
  assert.equal(await accountDatabaseUrl({}), '');
  await writeFile(file, '\n');
  await assert.rejects(accountDatabaseUrl({ DATABASE_PASSWORD_FILE: file }), /password file is empty/);
  await assert.rejects(startAccountServer({ env: {}, log: { log() {} } }), /Account storage is not configured/);
});

test('the package keeps the account database private and its password off every file', async () => {
  const [remote, checkout, check, caddy] = await Promise.all([
    read('../deploy/hostinger/docker-compose.remote.yml'), read('../deploy/hostinger/docker-compose.yml'),
    read('../deploy/hostinger/docker-compose.check.yml'), read('../deploy/hostinger/Caddyfile')]);
  for (const [name, compose] of [['remote', remote], ['checkout', checkout]]) {
    const database = compose.slice(compose.indexOf('\n  postgres:'), compose.indexOf('\n  backup:'));
    assert.doesNotMatch(database, /^\s+ports:/m, `${name}: the database has no published port`);
    assert.match(database, /POSTGRES_PASSWORD_FILE: \/run\/commander\/postgres-password/, name);
    assert.match(database, /head -c 24 \/dev\/urandom/, `${name}: the password is made on the server`);
    assert.doesNotMatch(compose, /POSTGRES_PASSWORD:|DATABASE_URL: postgres/, `${name}: no password in the file`);
    assert.match(compose, /DATABASE_PASSWORD_FILE: \/run\/commander\/postgres-password/, name);
    assert.match(compose, /postgres-secret:\/run\/commander:ro/, `${name}: readers cannot change the password`);
    assert.match(compose, /ACCOUNT_ALLOWED_ORIGINS: \$\{LIVE_ALLOWED_ORIGINS\}/, name);
    assert.match(compose, /pg_dump -h postgres -U commander -d commander/, `${name}: the database is dumped`);
    assert.match(compose, /-mtime \+14 -delete/, name);
    assert.match(compose, /postgres-data:\/var\/lib\/postgresql\/data/, name);
  }
  assert.match(remote, /COMMANDER_ENTRY: server\/account-server\.js/);
  assert.match(checkout, /command: \["node", "server\/account-server\.js"\]/);
  assert.match(caddy, /@accounts path \/api\/account\n\s+handle @accounts \{\n\s+reverse_proxy accounts:8788/);
  // The check removes the synthetic account it registered, whatever the verdict.
  assert.match(check, /node scripts\/account-smoke\.mjs[^\n]*verdict=\$\$\?;\n\s+node scripts\/account-admin\.mjs purge-synthetic; exit \$\$verdict/);
  const admin = await read('../scripts/account-admin.mjs');
  assert.match(admin, /LIKE '%@example\.invalid'/, 'housekeeping only ever removes synthetic accounts');
  assert.match(await read('../scripts/account-smoke.mjs'), /@example\.invalid/);
});

test('Vercel proxies only the production account path before resolving functions', async () => {
  const [vercel, ignore, liveConfig] = await Promise.all([read('../vercel.json'), read('../.vercelignore'), read('../src/live-config.js')]);
  const { routes } = JSON.parse(vercel);
  const files = routes.findIndex(rule => rule.handle === 'filesystem');
  assert.ok(files > 0);
  const proxies = routes.slice(0, files).filter(rule => rule.dest);
  assert.equal(proxies.length, 1);
  const [proxy] = proxies;
  // The fixed destination must not override any query parameters or redirect the browser.
  assert.equal(proxy.dest, 'https://live.srv2181042.hstgr.cloud/api/account');
  assert.deepEqual(proxy.has, [{ type: 'host', value: { inc: ['www.mtgpod.xyz', 'mtgpod.xyz'] } }]);
  assert.ok(!proxy.status && !proxy.continue && !proxy.transforms && !proxy.methods);
  const matches = new RegExp(proxy.src);
  for (const path of ['/api/account', '/api/account?action=session&passive=1', '/api/account?action=decks&expectedOwnerId=abc']) {
    assert.match(new URL(path, PAGE).pathname, matches);
  }
  for (const path of ['/api/account/', '/api/account.js', '/api/accounts', '/api/ws', '/api/community', '/other/api/account']) {
    assert.doesNotMatch(path, matches);
  }
  // Do not leave a second, independently writable account function on Vercel.
  assert.match(ignore, /^api\/account\.js$/m);
  assert.doesNotMatch(ignore, /^api(?:\/(?:ws\.js)?)?$/m);
  assert.match(liveConfig, /^MTG\.LIVE_ORIGIN = "";$/m);
  assert.match(await read('../api/account.js'), /export default createAccountHandler\(\)/);
  assert.match(await read('../api/ws.js'), /export default server/);
});
