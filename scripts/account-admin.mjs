// Small housekeeping for the account database, run on the server beside the
// account service (it reads the same DATABASE_* settings). It prints counts
// only, never a name, an email or a hash.
//
//   node scripts/account-admin.mjs count             how many accounts exist
//   node scripts/account-admin.mjs purge-synthetic   remove the accounts that
//       scripts/account-smoke.mjs registers (email ending in @example.invalid)
import { createDatabasePool, transaction } from '../server/postgres.js';
import { accountDatabaseUrl } from '../server/account-server.js';

const SYNTHETIC = "identity->>'email' LIKE '%@example.invalid'";
const command = process.argv[2];
if (!['count', 'purge-synthetic'].includes(command)) {
  console.error('Usage: node scripts/account-admin.mjs count | purge-synthetic');
  process.exit(2);
}

const url = await accountDatabaseUrl();
if (!url) { console.error('Account storage is not configured.'); process.exit(1); }
const pool = createDatabasePool(url);
try {
  if (command === 'purge-synthetic') {
    const removed = await transaction(pool, async client => {
      for (const table of ['sessions', 'completed_matches', 'decks']) {
        await client.query(`DELETE FROM commander.${table} WHERE user_id IN (SELECT id FROM commander.accounts WHERE ${SYNTHETIC})`);
      }
      return (await client.query(`DELETE FROM commander.accounts WHERE ${SYNTHETIC}`)).rowCount;
    });
    console.log(`Removed ${removed} synthetic account(s).`);
  }
  const { rows } = await pool.query(`SELECT count(*) AS accounts, count(*) FILTER (WHERE ${SYNTHETIC}) AS synthetic FROM commander.accounts`);
  console.log(`Accounts: ${rows[0].accounts} (synthetic: ${rows[0].synthetic}).`);
} catch (error) {
  console.error('Account housekeeping failed:', error.code || error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
