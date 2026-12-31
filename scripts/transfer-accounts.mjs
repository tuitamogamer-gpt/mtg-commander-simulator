// Run once with writes paused on both sides. Keep the source intact until the
// account endpoint is verified. Never put connection strings in CLI arguments.
import { createHash } from 'node:crypto';
import { text } from 'node:stream/consumers';
import { pathToFileURL } from 'node:url';
import { accountDatabaseUrl } from '../server/account-server.js';
import { createDatabasePool } from '../server/postgres.js';

// Only these tables and ordering expressions enter SQL. Order by primary key
// bytes so different host locales cannot change the order used for validation.
const tables = {
  accounts: ['id'],
  decks: ['user_id', 'id'],
  completed_matches: ['user_id', 'match_id'],
  sessions: ['token_hash'],
  rate_limits: ['key'],
};

class TransferError extends Error {}

async function inTransaction(pool, begin, work) {
  const client = await pool.connect();
  function onError() {} // A disconnected client fails its next query or commit.
  client.on('error', onError);
  try {
    await client.query(`${begin};
      SET LOCAL timezone = 'UTC';
      SET LOCAL datestyle = 'ISO, YMD';
      SET LOCAL row_security = off;
      SET LOCAL statement_timeout = '2min';
      SET LOCAL idle_in_transaction_session_timeout = '2min'`);
    const result = await work(client);
    const committed = await client.query('COMMIT');
    if (committed.command !== 'COMMIT') throw new TransferError('Transaction did not commit.');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.removeListener('error', onError);
    client.release();
  }
}

async function scan(client, table, destination) {
  const order = tables[table].map(key => `"${key}" COLLATE "C"`).join(', ');
  const batch = table === 'accounts' ? 4 : 64; // Solo saves can approach 1.75 MB each.
  const digest = createHash('sha256');
  let count = 0;
  await client.query(`DECLARE records NO SCROLL CURSOR FOR SELECT * FROM commander.${table} ORDER BY ${order}`);
  for (;;) {
    // Preserve SQL NULL vs JSON null, JSON numbers, bigint arrays and timestamp
    // microseconds by forwarding PostgreSQL text without JS value conversions.
    const { rows } = await client.query({
      text: `FETCH FORWARD ${batch} FROM records`,
      rowMode: 'array',
      types: { getTypeParser: () => value => value },
    });
    if (!rows.length) break;
    for (const row of rows) digest.update(JSON.stringify(row)).update('\n');
    count += rows.length;
    if (destination) {
      let i = 0;
      const values = rows.map(row => '(' + row.map(() => '$' + ++i).join(',') + ')').join(',');
      await destination.query(`INSERT INTO commander.${table} VALUES ${values}`, rows.flat());
    }
    if (rows.length < batch) break;
  }
  await client.query('CLOSE records');
  return { count, hash: digest.digest('hex') };
}

export async function transferAccounts(sourcePool, targetPool) {
  if (sourcePool === targetPool) throw new TransferError('Use separate source and target databases.');
  return inTransaction(targetPool, 'BEGIN', async target => {
    const all = [...Object.keys(tables), 'live_rooms', 'imports'].map(name => 'commander.' + name);
    await target.query(`LOCK TABLE ${all.join(', ')} IN EXCLUSIVE MODE NOWAIT`);
    const occupied = all.map(table => `EXISTS (SELECT 1 FROM ${table})`).join(' OR ');
    if ((await target.query(`SELECT ${occupied} AS occupied`)).rows[0].occupied)
      throw new TransferError('Target is not empty. No records were overwritten.');

    const expected = {};
    await inTransaction(sourcePool, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', async source => {
      for (const table of Object.keys(tables)) {
        // The positional insert requires matching column names, order and types.
        const schema = async client => {
          const { fields } = await client.query(`SELECT * FROM commander.${table} LIMIT 0`);
          return JSON.stringify(fields.map(field => [field.name, field.dataTypeID, field.dataTypeModifier]));
        };
        if (await schema(source) !== await schema(target))
          throw new TransferError(`Schema mismatch for ${table}.`);
        expected[table] = await scan(source, table, target);
        if (table === 'accounts' && !expected.accounts.count)
          throw new TransferError('Source has no accounts. Refusing an empty transfer.');
      }
    });

    const counts = {};
    for (const [table, { count, hash }] of Object.entries(expected)) {
      const actual = await scan(target, table);
      if (count !== actual.count || hash !== actual.hash)
        throw new TransferError(`Verification failed for ${table}.`);
      counts[table] = count;
    }
    return counts;
  });
}

async function main() {
  const flags = process.argv.slice(2);
  if (!flags.includes('--writes-paused') || flags.some(flag => !['--writes-paused', '--source-stdin'].includes(flag)))
    throw new TransferError('Pause account writes first, then run with --writes-paused.');
  const { NEON_SOURCE_URL, TRANSFER_TARGET_URL, DATABASE_PASSWORD_FILE,
    DATABASE_HOST, DATABASE_PORT, DATABASE_USER, DATABASE_NAME } = process.env;
  const sourceUrl = flags.includes('--source-stdin') ? (await text(process.stdin)).trim() : NEON_SOURCE_URL;
  if (!sourceUrl) throw new TransferError('Missing source URL.');
  const source = new URL(sourceUrl);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(source.hostname))
    source.searchParams.set('sslmode', 'verify-full');
  // Ignore generic DATABASE_URL / POSTGRES_URL inherited from another service.
  const target = TRANSFER_TARGET_URL || await accountDatabaseUrl({
    DATABASE_PASSWORD_FILE, DATABASE_HOST, DATABASE_PORT, DATABASE_USER, DATABASE_NAME,
  });
  if (!target) throw new TransferError('Missing TRANSFER_TARGET_URL or DATABASE_PASSWORD_FILE.');
  const sourcePool = createDatabasePool(source.href);
  const targetPool = createDatabasePool(target);
  try {
    const counts = await transferAccounts(sourcePool, targetPool);
    console.log(JSON.stringify({ verified: true, counts }));
  } finally {
    await Promise.all([sourcePool.end(), targetPool.end()]);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    // A PostgreSQL error may include a player record, credential or connection string.
    console.error('Account transfer failed.', error instanceof TransferError ? error.message
      : /^[A-Z0-9_]{4,32}$/.test(error.code) ? error.code : 'Connection or database error.');
    process.exitCode = 1;
  });
}
