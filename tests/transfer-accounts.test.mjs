import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createDatabasePool } from '../server/postgres.js';
import { migrateSchema } from '../scripts/migrate-postgres.mjs';
import { transferAccounts } from '../scripts/transfer-accounts.mjs';
import { assertMaintenance, cutover } from '../scripts/cutover-accounts.mjs';

const cli = fileURLToPath(new URL('../scripts/transfer-accounts.mjs', import.meta.url));
const { TEST_TRANSFER_SOURCE_URL: sourceUrl, TEST_TRANSFER_TARGET_URL: targetUrl } = process.env;

test('an old quota error or an active account endpoint cannot authorize a cutover', async () => {
  const check = (status, marker, code = 'ACCOUNT_STORAGE_PAUSED') =>
    assertMaintenance('https://example.invalid', async () => Response.json({ code }, {
      status, headers: { 'X-Account-Maintenance': marker },
    }));
  await assert.rejects(check(503, ''), /not paused/);
  await assert.rejects(check(200, 'pending-import'), /not paused/);
  await assert.rejects(check(503, 'pending-import', 'other'), /not paused/);
  await check(503, 'pending-import');
});

test('transfer CLI requires maintenance confirmation and never prints its input', () => {
  const input = 'not-a-real-password';
  for (const flags of [[], ['--writes-paused']]) {
    const result = spawnSync(process.execPath, [cli, '--source-stdin', ...flags], { input, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, flags.length ? /ERR_INVALID_URL/ : /Pause account writes/);
    assert.ok(!result.stderr.includes(input));
    assert.equal(result.stdout, '');
  }
});

test('account transfer verifies a read-only snapshot against the complete target before committing', {
  skip: !(sourceUrl && targetUrl) && 'Set TEST_TRANSFER_SOURCE_URL and TEST_TRANSFER_TARGET_URL to separate empty local databases.',
}, async t => {
  for (const raw of [sourceUrl, targetUrl]) {
    const url = new URL(raw);
    assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) && !url.search,
      'Use disposable local test databases.');
  }
  const source = createDatabasePool(sourceUrl), target = createDatabasePool(targetUrl);
  t.after(() => Promise.all([source.end(), target.end()]));
  for (const pool of [source, target]) {
    assert.equal((await pool.query("SELECT to_regnamespace('commander') IS NULL AS empty")).rows[0].empty, true);
    await migrateSchema(pool);
  }
  await assert.rejects(transferAccounts(source, target), /Source has no accounts/);
  await source.query(`
    INSERT INTO commander.accounts(id, email_hash, identity, save)
      SELECT 'user-'||n, 'hash-'||n, '{"passwordHash":"fixture","name":"Željko"}',
        CASE n WHEN 1 THEN 'null'::jsonb WHEN 2 THEN '{"number":9007199254740993}'::jsonb
          WHEN 3 THEN jsonb_build_object('payload', repeat('x', 100000)) END
      FROM generate_series(1, 6) n;
    INSERT INTO commander.decks VALUES ('user-1', 'deck', 'name', '{"revision":2}');
    INSERT INTO commander.sessions VALUES ('token', 'user-1', '{}', '2031-01-01 16:45:00.123456+03');
    INSERT INTO commander.completed_matches VALUES ('user-1', 'match', 'infinity');
    INSERT INTO commander.rate_limits VALUES ('limiter', '{9007199254740993}', '2031-02-01');
    INSERT INTO commander.live_rooms VALUES ('private-room', '{}', '2031-02-01');
    INSERT INTO commander.imports(checksum, counts) VALUES ('prior-import', '{}');
  `);
  await target.query(`
    CREATE FUNCTION commander.change_deck() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN NEW.record := '{}'; RETURN NEW; END $$;
    CREATE TRIGGER change_deck BEFORE INSERT ON commander.decks
      FOR EACH ROW EXECUTE FUNCTION commander.change_deck()`);
  await assert.rejects(transferAccounts(source, target), /Verification failed for decks/);
  assert.equal((await target.query('SELECT 1 FROM commander.accounts')).rowCount, 0);
  await target.query('DROP TRIGGER change_deck ON commander.decks');

  const counts = await transferAccounts(source, target);
  assert.deepEqual(counts, { accounts: 6, decks: 1, completed_matches: 1, sessions: 1, rate_limits: 1 });
  for (const table of Object.keys(counts)) {
    const read = async pool => (await pool.query(`SELECT to_jsonb(t)::text AS value
      FROM commander.${table} t ORDER BY value`)).rows;
    assert.deepEqual(await read(target), await read(source));
  }
  assert.equal((await target.query('SELECT 1 FROM commander.live_rooms UNION ALL SELECT 1 FROM commander.imports')).rowCount, 0);
  await assert.rejects(transferAccounts(source, target), /Target is not empty/);

  // Both databases were verified empty before this test created all fixtures.
  const resetFixture = () => target.query(`TRUNCATE commander.accounts, commander.decks,
    commander.completed_matches, commander.sessions, commander.rate_limits`);
  await resetFixture();
  const paused = { check: async () => {}, before: async () => new Set() };
  await assert.rejects(cutover(source, target, {
    ...paused, archive: async () => { throw new Error('missing backup'); },
  }), /missing backup/);
  assert.equal((await target.query('SELECT 1 FROM commander.imports')).rowCount, 0);
  await resetFixture();
  let checks = 0;
  const activated = await cutover(source, target, {
    ...paused, check: async () => { checks++; },
    archive: async () => {
      assert.equal((await target.query('SELECT 1 FROM commander.imports')).rowCount, 0);
      const writer = await source.connect();
      try {
        await writer.query('BEGIN');
        await assert.rejects(writer.query('LOCK TABLE commander.accounts IN ROW EXCLUSIVE MODE NOWAIT'),
          { code: '55P03' });
      } finally {
        await writer.query('ROLLBACK');
        writer.release();
      }
    },
  });
  assert.equal(checks, 2);
  assert.deepEqual(activated, counts);
  assert.deepEqual((await target.query("SELECT counts FROM commander.imports WHERE checksum='accounts-v1-verified'")).rows,
    [{ counts }]);
  await source.query('UPDATE commander.accounts SET id=id WHERE false');
});
