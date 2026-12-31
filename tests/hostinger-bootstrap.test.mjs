import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('the Hostinger bootstrap fetches nested table helpers and retries interrupted downloads', async t => {
  const shell = process.platform === 'win32' ? join(process.env.ProgramFiles, 'Git/bin/sh.exe') : 'sh';
  const home = await mkdtemp(join(tmpdir(), 'commander-bootstrap-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const app = join(home, 'app', 'test');
  await mkdir(join(app, 'server'), { recursive: true });
  await writeFile(join(app, 'server/live-server.js'), '');
  await writeFile(join(app, '.ready'), ''); // The base server is already installed.
  await copyFile(new URL('../deploy/hostinger/bootstrap.sh', import.meta.url), join(home, 'bootstrap.sh'));
  await copyFile(new URL('../scripts/source-audit.mjs', import.meta.url), join(home, 'source-audit.mjs'));
  // Stand in for the raw repository, including the command-table → battlefield → mobile chain.
  await writeFile(join(home, 'wget'), `#!/bin/sh
set -eu
case "$4" in
  */scripts/source-audit.mjs) cp "$HOME/source-audit.mjs" "$3" ;;
  */app-startup.js) echo "import './modules/command-table.js';" > "$3" ;;
  */command-table.js)
    [ "$INTERRUPT" = yes ] || exit 1 # The retry must reuse the completed file.
    echo "import { combat } from './battlefield.js';" > "$3" ;;
  */battlefield.js) echo "import { mobile } from './mobile.js';" > "$3" ;;
  */mobile.js)
    echo 'incomplete' > "$3"
    [ "$INTERRUPT" = no ] || exit 1
    echo 'export const mobile = true;' > "$3" ;;
  *) : > "$3" ;;
esac
`, { mode: 0o755 });
  const run = interrupt => spawnSync(shell, ['-c', 'export HOME="$PWD" PATH="$PWD:$PATH"; sh bootstrap.sh'], {
    cwd: home, encoding: 'utf8', timeout: 30_000,
    env: { ...process.env, LIVE_REVISION: 'test', LIVE_MAX_TABLES: '1', COMMANDER_ENTRY: 'server/live-server.js', INTERRUPT: interrupt },
  });
  const first = run('yes');
  assert.ifError(first.error);
  assert.equal(first.status, 1, first.stderr);
  await assert.rejects(readFile(join(app, '.tables')), { code: 'ENOENT' });
  const retry = run('no');
  assert.equal(retry.status, 0, retry.stderr);
  assert.equal(await readFile(join(app, 'src/modules/mobile.js'), 'utf8'), 'export const mobile = true;\n');
  await readFile(join(app, '.tables'));
});
