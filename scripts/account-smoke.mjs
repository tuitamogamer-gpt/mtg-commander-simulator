// Checks the account service from the outside, the way the game's page uses
// it: a synthetic account is registered, read back with its session cookie,
// signed out and signed in again. The account's email ends in @example.invalid,
// which scripts/account-admin.mjs purge-synthetic removes on the server.
//
//   node scripts/account-smoke.mjs https://www.example.com --origin https://www.example.com
//
//   --origin <page origin>   sent as the browser would send it (default: the target)
import { randomBytes, randomUUID } from 'node:crypto';

const args = process.argv.slice(2);
const target = args.find(arg => !arg.startsWith('--'));
const flag = name => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : null; };
if (!target || !/^https?:\/\/[^/]+$/.test(target)) {
  console.error('Usage: node scripts/account-smoke.mjs https://www.example.com [--origin https://www.example.com]');
  process.exit(2);
}
const pageOrigin = flag('--origin') || target;
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

async function call(action, { body, cookie, origin = pageOrigin } = {}) {
  const response = await fetch(`${target}/api/account${body ? '' : `?action=${action}`}`, {
    method: body ? 'POST' : 'GET',
    headers: { Origin: origin, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify({ action, ...body }) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  let payload = null;
  try { payload = await response.json(); } catch { /* reported by the check that needs it */ }
  return { status: response.status, payload, headers: response.headers, setCookie: response.headers.get('set-cookie') || '' };
}

try {
  const signedOut = await call('session');
  check('a signed-out visitor gets an empty session', signedOut.status === 200 && signedOut.payload?.ok === true && signedOut.payload.user === null,
    `HTTP ${signedOut.status}`);
  check('answers are never cached', signedOut.headers.get('cache-control') === 'no-store');

  const email = `smoke-${randomUUID()}@example.invalid`;
  const password = randomBytes(18).toString('base64url');
  const registered = await call('register', { body: { email, password, displayName: 'Smoke check' } });
  check('a new account can be registered', registered.status === 201 && registered.payload?.ok === true,
    registered.payload?.error || `HTTP ${registered.status}`);
  const cookie = registered.setCookie.split(';')[0];
  const attributes = registered.setCookie.toLowerCase();
  check('the session cookie is HttpOnly and SameSite=Lax', attributes.includes('httponly') && attributes.includes('samesite=lax'));
  if (target.startsWith('https:')) check('the session cookie is Secure', attributes.includes('; secure'));
  check('the session cookie is not tied to another domain', !attributes.includes('domain='));

  const session = await call('session', { cookie });
  check('the cookie signs the account in', session.payload?.user?.displayName === 'Smoke check');
  check('the password and its hash never leave the server',
    !JSON.stringify(session.payload).includes(password) && !/passwordHash|passwordSalt/.test(JSON.stringify(session.payload)));

  const foreign = await call('favorites', { body: { names: [] }, cookie, origin: 'https://not-the-game.example' });
  check('a request from another site is refused', foreign.status === 403, `HTTP ${foreign.status}`);

  const out = await call('logout', { body: {}, cookie });
  check('signing out closes the session', out.status === 200 && (await call('session', { cookie })).payload?.user === null);

  const wrong = await call('login', { body: { email, password: `${password}x` } });
  check('a wrong password is refused', wrong.status === 401, `HTTP ${wrong.status}`);
  const again = await call('login', { body: { email, password } });
  check('the right password signs in again', again.status === 200 && again.payload?.user?.displayName === 'Smoke check');
  await call('logout', { body: {}, cookie: again.setCookie.split(';')[0] });
} catch (error) {
  check('account flow completes', false, error.cause?.code || error.message);
}

const failed = results.filter(ok => !ok).length;
console.log(failed ? `\n${failed} check(s) failed against ${target}.` : `\nAll ${results.length} checks passed against ${target}.`);
process.exit(failed ? 1 : 0);
