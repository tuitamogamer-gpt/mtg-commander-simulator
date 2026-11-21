// The account service as a process of its own: an always-on host runs this
// file beside the room server. Vercel imports api/account.js directly and
// never reaches it. The same handler, limits and cookie rules apply.
//
//   PORT, HOST                 where to listen (8788 on every interface)
//   DATABASE_URL               PostgreSQL; or the parts below, with the
//   DATABASE_PASSWORD_FILE     password read from a file that stays on the host
//   DATABASE_HOST/USER/NAME    (postgres / commander / commander by default)
//   ACCOUNT_ALLOWED_ORIGINS    the game's page origins, comma separated
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createDatabasePool, databaseUrl } from './postgres.js';
import { PostgresAccountStore } from './postgres-account-store.js';
import { parseOrigins } from './origins.js';
import { migrateSchema } from '../scripts/migrate-postgres.mjs';

export async function accountDatabaseUrl(env = process.env) {
  if (databaseUrl(env)) return databaseUrl(env);
  if (!env.DATABASE_PASSWORD_FILE) return '';
  const password = (await readFile(env.DATABASE_PASSWORD_FILE, 'utf8')).trim();
  if (!password) throw new Error('The database password file is empty.');
  const part = encodeURIComponent;
  return `postgres://${part(env.DATABASE_USER || 'commander')}:${part(password)}@${env.DATABASE_HOST || 'postgres'}`
    + `:${Number(env.DATABASE_PORT) || 5432}/${part(env.DATABASE_NAME || 'commander')}`;
}

export function createAccountServer({ store, handler }) {
  return createServer(async (request, response) => {
    const path = String(request.url || '').split('?')[0];
    if (path === '/healthz') {
      // Healthy means the service answers and reaches its migrated database.
      let ok = true;
      try { await store.ping(); } catch { ok = false; }
      response.writeHead(ok ? 200 : 503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return response.end(JSON.stringify({ ok, service: 'commander-accounts', ...(ok ? { storage: store.kind } : {}) }));
    }
    if (path !== '/api/account') {
      response.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return response.end(JSON.stringify({ ok: false, error: 'Not found.' }));
    }
    return handler(request, response);
  });
}

export async function startAccountServer({ env = process.env, log = console, store, handler } = {}) {
  const allowedOrigins = parseOrigins(env.ACCOUNT_ALLOWED_ORIGINS, 'ACCOUNT_ALLOWED_ORIGINS');
  if (!store) {
    // Accounts are durable data: no database, no service. Never process memory.
    const url = await accountDatabaseUrl(env);
    if (!url) throw new Error('Account storage is not configured. Set DATABASE_URL (or DATABASE_PASSWORD_FILE).');
    const pool = createDatabasePool(url);
    // The schema file only creates what is missing, so every start may apply it.
    await migrateSchema(pool);
    store = new PostgresAccountStore(url, { pool });
  }
  await store.ping();
  if (!handler) {
    const { createAccountHandler } = await import('../api/account.js');
    handler = createAccountHandler({ store, allowedOrigins });
  }
  const server = createAccountServer({ store, handler });
  const port = env.PORT === undefined ? 8788 : Number(env.PORT);
  const host = env.HOST || '0.0.0.0';
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => { server.off('error', reject); resolve(); });
  });
  log.log(`Commander accounts are listening on ${host}:${server.address().port} (storage: ${store.kind}; `
    + `page origins: ${allowedOrigins.length ? allowedOrigins.join(', ') : 'this host only'}).`);
  let stopping = null;
  const stop = signal => stopping ||= (async () => {
    log.log(`${signal}: finishing open requests and stopping.`);
    await new Promise(resolve => {
      server.close(() => resolve());
      server.closeIdleConnections?.();
    });
    await store.close?.();
  })();
  return { server, port: server.address().port, stop };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const running = await startAccountServer();
    for (const signal of ['SIGTERM', 'SIGINT']) {
      process.once(signal, () => {
        running.stop(signal).then(() => process.exit(0), error => {
          console.error('Commander accounts did not stop cleanly:', error.message);
          process.exit(1);
        });
      });
    }
  } catch (error) {
    console.error('Commander accounts did not start:', error.code || error.message);
    process.exit(1);
  }
}
