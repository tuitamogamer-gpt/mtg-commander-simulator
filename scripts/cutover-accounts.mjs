// One-time operator command. Both the public route and the local account
// service must already be in maintenance. Only aggregate counts leave here.
import { readdir } from 'node:fs/promises';
import { text } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { accountDatabaseUrl } from '../server/account-server.js';
import { createDatabasePool } from '../server/postgres.js';
import { transferAccounts } from './transfer-accounts.mjs';

export async function assertMaintenance(origin, request = fetch) {
  const r = await request(origin + '/api/account?action=session', {
    signal: AbortSignal.timeout(15000), redirect: 'error', cache: 'no-store',
  });
  if (r.status !== 503 || r.headers.get('x-account-maintenance') !== 'pending-import'
      || (await r.json()).code !== 'ACCOUNT_STORAGE_PAUSED')
    throw new Error('Account traffic is not paused.');
}

async function checkRoutes() {
  for (const origin of ['https://www.mtgpod.xyz', 'https://live.srv2181042.hstgr.cloud'])
    await assertMaintenance(origin);
}

async function awaitArchive(before) {
  // The backup service publishes an archive by atomic rename after reading it
  // back with pg_restore. A previous archive or a partial file cannot qualify.
  for (let i = 0; i < 60; ++i) {
    const files = await readdir('/backups');
    if (files.some(f => /^accounts-\d{8}-\d{6}\.dump$/.test(f) && !before.has(f))) return;
    await sleep(3000);
  }
  throw new Error('No new backup.');
}

export async function cutover(source, target, {
  check = checkRoutes, before = async () => new Set(await readdir('/backups')), archive = awaitArchive,
} = {}) {
  await check();
  const files = await before();
  // Block legacy writers, including session refreshes, until the verified
  // target is active. No source data or permissions are changed.
  const fence = await source.connect();
  let disconnected = false;
  const lost = () => { disconnected = true; };
  fence.on('error', lost);
  try {
    await fence.query(`BEGIN;
      SET LOCAL lock_timeout = '15s';
      SET LOCAL idle_in_transaction_session_timeout = '15min';
      LOCK TABLE commander.accounts, commander.decks, commander.completed_matches,
        commander.sessions, commander.rate_limits IN SHARE MODE`);
    const counts = await transferAccounts(source, target);
    await archive(files);
    await check();
    await fence.query('SELECT 1');
    if (disconnected) throw new Error('Lost source lock.');
    const verified = await target.query(`INSERT INTO commander.imports(checksum, counts)
      SELECT 'accounts-v1-verified', $1::jsonb
      WHERE (SELECT count(*) FROM commander.accounts) = $2 AND $2::bigint > 0`,
    [JSON.stringify(counts), counts.accounts]);
    if (verified.rowCount !== 1) throw new Error('Account count changed.');
    return counts;
  } finally {
    await fence.query('ROLLBACK').catch(lost);
    fence.removeListener('error', lost);
    fence.release(disconnected);
  }
}

async function main() {
  const { DATABASE_PASSWORD_FILE, ACCOUNT_CUTOVER_UTC } = process.env;
  const at = Date.parse(ACCOUNT_CUTOVER_UTC);
  if (!DATABASE_PASSWORD_FILE || !ACCOUNT_CUTOVER_UTC?.endsWith('Z') || !Number.isFinite(at)
      || at - Date.now() > 86400000 || !process.argv.includes('--writes-paused')) throw new Error();
  const url = new URL((await text(process.stdin)).trim());
  if (!/^postgres(ql)?:$/.test(url.protocol) || !url.hostname.endsWith('.neon.tech')
      || url.hostname.includes('-pooler.')) throw new Error();
  url.searchParams.set('sslmode', 'verify-full');
  const source = createDatabasePool(url.href);
  const target = createDatabasePool(await accountDatabaseUrl({ DATABASE_PASSWORD_FILE }));
  try {
    await checkRoutes();
    const empty = await target.query('SELECT 1 FROM commander.accounts LIMIT 1');
    if (empty.rowCount) throw new Error();
    await readdir('/backups');
    console.log('Account transfer armed for', new Date(at).toISOString());
    await sleep(Math.max(0, at - Date.now()));
    // Retry temporary quota/capacity rejections only before starting the copy.
    for (let i = 0; ; ++i) {
      try {
        await source.query('SELECT 1 FROM commander.accounts LIMIT 1');
        break;
      } catch (error) {
        if (i >= 14 || !['53000','53300','57P03','ECONNRESET','ETIMEDOUT'].includes(error.code)) throw error;
        console.log('Waiting for source availability.');
        await sleep(60000);
      }
    }
    const counts = await cutover(source, target);
    console.log(JSON.stringify({ verified: true, activated: true, counts }));
  } finally {
    await Promise.all([source.end(), target.end()]);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error('Cutover stopped.', /^[A-Z0-9_]{4,32}$/.test(error.code) ? error.code : 'Check maintenance, data and backup.');
    process.exitCode = 1;
  });
}
