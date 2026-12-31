# Deployment, multiplayer, and operations

This guide describes the repository implementation. The production entry is
<https://www.mtgpod.xyz/>. A successful local check or an old
deployment report does not establish that a newer revision is live.

## What runs where

| Component | Runtime | Persistent data |
| --- | --- | --- |
| Browser client (`index.html`, `src/`, `assets/`) | Static hosting; vanilla JavaScript | Guest preferences, imported deck library, and custom AI skills in browser storage |
| Solo rules and AI | Player's browser | Optional account checkpoint through `/api/account` |
| Private Live rooms | Host player's browser runs the rules | Room views and pending decisions in Redis. The host keeps the full game in memory. |
| Open tables | One server worker per game on Hostinger | Turn checkpoints in Redis |
| Live room service (`server/live-server.js`, `api/ws.js`) | Hostinger at `https://live.srv2181042.hstgr.cloud/api/ws` | Private Redis shared by rooms and open tables |
| Accounts (`server/account-server.js`, `api/account.js`) | Vercel proxies `/api/account` to Hostinger | Private PostgreSQL for accounts, sessions, saves and libraries |

```mermaid
flowchart LR
  Static["Vercel static client"] --> Solo["Solo browser: rules + local AI"]
  Static --> Host["Live host browser: rules + full game state"]
  Static --> Guests["Live guest browsers: private player views"]
  Host <-->|"WSS /api/ws"| Rooms["Hostinger room server"]
  Guests <-->|"WSS /api/ws"| Rooms
  Static --> Tables["Open table players"]
  Tables <-->|"WSS /api/ws"| Rooms
  Rooms <--> Workers["Server game workers"]
  Rooms <--> Redis[("Private Redis")]
  Solo -->|"optional HTTPS /api/account"| Proxy["Vercel"]
  Proxy -->|HTTPS| Accounts["Hostinger account service"]
  Accounts <--> Postgres[("Private PostgreSQL")]
```

All browsers can use the optional account API for libraries and favorites. The
Solo arrow also includes private Save & Continue; Live uses its room state.

The static client supports guest Solo without either backend. Accounts and
internet multiplayer need their respective server endpoints.

## Tables the server plays

A room server on an always-on host can play games itself instead of leaving them to a host's browser. Set `LIVE_MAX_TABLES` to the number of games it may play at once; without it nothing changes. Vercel functions stop after 300 seconds, so this needs `server/live-server.js` on a VPS or container (`npm run live`), and a page built with `COMMANDER_LIVE_ORIGIN` pointing at it.

- `server/table-host.js` lists public tables (`GET /api/ws?tables=1`), starts and stops games, and lets a bot cover a player who has been away for a minute.
- `server/table-worker.js` is one thread per game. It loads the same rules files as the page (about 350 MB of memory, up to 900 MB when a seat brings an imported deck).
- `server/table-game.js` decides who answers for a seat: its player, or a bot.
- The game is saved with the room at the start of every turn. After a crash or restart it continues from there; a second crash in the same turn ends the game with a message.
- Rooms, saves and the list use the configured Redis or PostgreSQL storage and expire like other rooms.

`npm run test:server` includes these tables with a real WebSocket server and engine.

## Local development

Use Node.js 22 or newer and Python 3 for the static server:

```bash
npm ci
npm run serve
```

Open <http://127.0.0.1:8000/>. This command serves guest Solo and the client assets.
Python does not execute `api/account.js` or `api/ws.js`, so it does not provide
accounts or Live room connections.

For the linked Vercel project, use the Vercel CLI's local development server to
serve static files and API routes together:

```bash
vercel dev --listen 3000
```

Use development storage. Local pages ignore the production Live origin and
need a local WebSocket endpoint. For account testing, run `npm run accounts`
against a development PostgreSQL database and proxy the page's `/api/account`
to `http://127.0.0.1:8788/api/account`. Set `ACCOUNT_ALLOWED_ORIGINS` to the
local page origin. The production proxy excludes localhost and preview URLs.

For a backend-only Live server, with environment variables already supplied to
the process:

```bash
node --input-type=module -e "import server from './api/ws.js'; server.listen(3001, '127.0.0.1');"
```

This serves Live health and WebSockets on port 3001; it does not serve the static
client or account API. `node api/ws.js` alone does not listen on a port because the
module exports its server for the hosting platform.

The focused integration suite starts real local WebSocket servers with in-memory
test stores and needs no database credentials:

```bash
npm run test:server
```

Memory stores are explicit test helpers. Missing production credentials do not
silently fall back to volatile memory.

## Vercel setup

Deploy the repository root with the lockfile dependencies and a Node.js version
satisfying `engines.node`. The checked-in `vercel.json` runs `npm run build:web`
to generate revision metadata from `VERCEL_GIT_COMMIT_SHA`, configure the Live
origin and bundle the static client in `dist/web`. Set
`COMMANDER_LIVE_ORIGIN=https://live.srv2181042.hstgr.cloud` for Production.
This sends discovery and WebSockets directly to Hostinger. The legacy Vercel
`/api/ws` function remains separate and has no automatic failover role.
The [account proxy](#production-accounts-on-hostinger) runs independently of
`COMMANDER_LIVE_ORIGIN`.

The checked-in `vercel.json` sets `api/ws.js` to `maxDuration: 300`, adds
`nosniff`, referrer and browser-permission headers, disables API caching, and
caches files under `assets/cards/` immutably for one year. Card image replacements
must use a new asset path rather than changing the contents of a cached URL.

The following settings apply to standalone handlers and the legacy Vercel
room function. Production account credentials stay on the VPS. Use separate
storage for development and previews.

| Feature | Preferred variables | Accepted aliases |
| --- | --- | --- |
| PostgreSQL for standalone handlers and the legacy Vercel room function | `DATABASE_URL` (pooled) | `POSTGRES_URL` |
| Direct PostgreSQL connection for LISTEN and migrations | `DATABASE_URL_UNPOOLED` | `POSTGRES_URL_NON_POOLING` |
| Optional Redis alternative for Live | `REDIS_URL` | `KV_URL` or `UPSTASH_REDIS_URL` |
| Optional Redis alternative for accounts | `KV_REST_API_URL` and `KV_REST_API_TOKEN` | `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` |

Both functions prefer PostgreSQL when configured. Use the pooled and direct
URLs for the same database. Apply the schema with `npm run db:migrate` before
first use. The [Neon migration](neon-migration.md) covers the earlier move to Neon.
Without PostgreSQL, Live uses native Redis with pub/sub and Lua. Accounts use
Redis REST with a write-capable token. Keep all credentials server-side.

Deploy to the existing project and check the resulting deployment state, canonical
alias, and source commit. `READY` and an HTTP 200 home page are necessary but do not
prove that account writes or WebSocket game actions work.

## Custom domains and self-hosting

A custom domain can point to the existing Vercel project. It does not require a
database migration or a different frontend host. Accounts use same-origin
`/api/account`. For a new domain, update the Vercel account route's host list
and `ACCOUNT_ALLOWED_ORIGINS`. For a separate Live host, add the exact page origin to
`LIVE_ALLOWED_ORIGINS`. With an empty Live origin, rooms use same-origin
`/api/ws`. The legacy Higgsfield domain adapter uses its platform-specific
`/ws/<room>` path.

When changing the canonical origin, players need to sign in again: session cookies
and browser storage belong to the old origin. Guest deck libraries and custom AI
skills do not migrate automatically; export them before switching. Existing room
invite links also retain their original origin.

A conventional Node.js host can run `api/ws.js` continuously. To serve the whole
application there, provide these three routes behind one HTTPS origin:

1. Static `index.html`, `src/`, and `assets/`.
2. `/api/ws`, including WebSocket upgrades, forwarded to the Live server.
3. `/api/account`, handled by the exported account handler.

The repository includes [launchers for both services](#commander-live-and-accounts-on-their-own-host).
Use a supervisor and a reverse proxy for a public Node deployment. Preserve the original Host and trusted
`X-Forwarded-Host` / `X-Forwarded-Proto` values, support upgrade headers, and use an
appropriate connection timeout. Origin checks compare the browser's origin with
the request host, and secure account cookies depend on HTTPS information reaching
the handler. Do not expose a general static directory containing `.env` files.

## Commander Live and accounts on their own host

The room service and the account service can each run as an always-on process
on another host while the client stays where it is. For rooms only the socket
moves: invite links, the page origin and seat identities are unchanged. For
accounts nothing moves in the browser: the page still calls its own
`/api/account`, and the page's host proxies that path to the service, so the
session cookie stays first-party.

- **Server.** `server/live-server.js` (`npm run live`) listens on `PORT`/`HOST`
  and runs the same `api/ws.js`. It refuses to start without room storage; rooms
  never fall back to process memory. On SIGTERM it closes every connection with
  code 1012, stores each seat as away, then closes its storage, so a deploy
  pauses rooms instead of leaving stale seats. Clients reconnect by themselves.
- **Who may connect.** A page on the server's own host is always accepted. A
  page on another origin must be listed in `LIVE_ALLOWED_ORIGINS` (exact origins,
  comma separated; an invalid entry stops the server). The health answer carries
  CORS headers for those origins only. `LIVE_MAX_CONNECTIONS` caps open
  connections. Both settings are unset on Vercel, where behavior is unchanged.
- **Liveness.** Every connection is pinged each 30 seconds; one that did not
  answer the previous ping is ended and its seat marked away. This applies on
  every host.
- **Client.** `src/live-config.js` holds the room server's origin; empty means
  the page's own origin. The checked-in file is the setting. `npm run build`
  overrides it only when `COMMANDER_LIVE_ORIGIN` is given (an empty value keeps
  rooms on the page's own origin), fails on anything but one plain HTTPS origin,
  and refuses a file it did not write.
- **Optional standalone package** in `deploy/hostinger/` includes both services,
  Redis, PostgreSQL, backups and Caddy. Production uses separate Traefik projects.
  `docker-compose.yml` builds the image from a checkout (Dockerfile,
  `env.example`, `update.sh`); `.dockerignore` sends only the server modules,
  the lockfile and the outside check to the build. `docker-compose.remote.yml`
  is for a Docker manager that only pulls images: the room server runs in the
  stock Node image and `bootstrap.sh` fetches its files from the repository at
  one full commit SHA (`LIVE_REVISION`), keeps them in a volume, and starts
  without the network afterwards. `docker-compose.check.yml` runs the outside
  check once from the server itself.
- **Check.** `npm run live:smoke -- <room server origin> --origin <page origin>`
  exercises health, CORS, two seats in one room, a refused foreign origin and a
  departure, from outside, without touching anything but one throwaway room.
- **Account service.** `server/account-server.js` (`npm run accounts`) runs the
  same `api/account.js` handler on PostgreSQL. It applies the schema at start,
  answers `/healthz` from the database, serves `/api/account` and nothing else,
  and refuses to start without storage. The database address is `DATABASE_URL`,
  or it is built from `DATABASE_HOST`/`USER`/`NAME` and a password read from
  `DATABASE_PASSWORD_FILE`; in the package that password is made on the server
  at first start and exists in no file, variable or document outside it.
- **Who may call it.** A page on the service's own host is always accepted. A
  page on another origin must be listed in `ACCOUNT_ALLOWED_ORIGINS` (the same
  rule as the room server, `server/origins.js`). The front proxy replaces any
  forwarded headers a client sends, so a forwarded host is never what makes a
  request the page's. Behind the page's proxy the login limiter sees the
  proxy's address, so its key is in effect the action and the email.
- **Account check.** `npm run accounts:smoke -- <origin>` signs a synthetic
  `@example.invalid` account up, in and out and checks the cookie's flags and a
  refused foreign origin. The test leaves a stored account.

### Production accounts on Hostinger

Deploy [docker-compose.accounts.yml](../deploy/hostinger/docker-compose.accounts.yml)
as `commander-accounts` with `ACCOUNT_REVISION` pinned to a full published commit
SHA. Traefik joins `commander-accounts_proxy` and sends HTTPS requests for
`live.srv2181042.hstgr.cloud/api/account` to `http://commander-accounts-web:8788`.
PostgreSQL 17 stays on the internal database network. Leave the room route,
Redis and the `commander-tables` project unchanged.

On `www.mtgpod.xyz` and `mtgpod.xyz`, `vercel.json` proxies the exact
`/api/account` path before the filesystem check. Preserve query parameters,
cookies and HTTPS forwarding. `.vercelignore` excludes the former account
function. The browser keeps the same first-party session cookie.

1. Pause writes on both sides, including older deployments. Keep the source
   intact. The VPS can pass `/healthz` while the import is pending. Only
   passive guest startup works then. Other account calls return HTTP 503
   with `X-Account-Maintenance: pending-import`.
2. Run [cutover-accounts.mjs](../scripts/cutover-accounts.mjs) with
   `--writes-paused` from a one-off process with access to the private database
   and read access to `/backups`. Set `DATABASE_PASSWORD_FILE` and
   `ACCOUNT_CUTOVER_UTC` (ISO UTC ending in `Z`). Pass the direct Neon URL via
   private standard input. Keep credentials out of commands and logs.
3. The script checks both routes for maintenance, locks source writes and
   [copies the data](../scripts/transfer-accounts.mjs) into an empty target.
   It checks schemas, counts and hashes for accounts, decks, completed matches,
   sessions and rate limits. It skips Live rooms. After a new verified backup
   and a second maintenance check it writes `accounts-v1-verified` to
   `commander.imports.checksum`. The VPS handler requires this marker and a
   nonempty accounts table. If activation fails, inspect the target before
   retrying. The copy step refuses to overwrite existing data.
4. Keep old writers disabled after the source lock expires. Check the
   production session endpoint and test sign-in, library access and sign-out.

The backup container checks each daily PostgreSQL archive with `pg_restore`
and prunes files older than 14 days. Keep a separate off-site copy and test
restores. For rollback, first stop account traffic. The service remembers
activation until restart. If the VPS accepted writes, reconcile and verify
them on the source before restoring the previous Vercel deployment. Allow
writes on only one database at a time.

### Live rooms and open tables behind an existing Traefik proxy

In Hostinger Docker Manager, use the raw URL of
[`docker-compose.traefik.yml`](../deploy/hostinger/docker-compose.traefik.yml)
at a published commit for the `commander-tables` project. Set `LIVE_REVISION`
to that full commit SHA. The project runs only the room server and private
Redis with a persistent volume. Use these production settings.

```dotenv
LIVE_DOMAIN=live.srv2181042.hstgr.cloud
LIVE_ALLOWED_ORIGINS=https://www.mtgpod.xyz,https://mtgpod.xyz
LIVE_MAX_TABLES=4
TRAEFIK_DOCKER_ENABLED=false
TRAEFIK_EXTERNAL_NETWORK=false
TRAEFIK_NETWORK=commander-tables_proxy
TRAEFIK_ENTRYPOINT=websecure
TRAEFIK_CERT_RESOLVER=letsencrypt
```

The initial deployment used game sources from `1045ed03` with the bootstrap
from `3173a795` mounted as a Compose config. For the next upgrade, use the
published Compose file and a matching revision including the bootstrap fix.
Keep the project name, networks and volumes unchanged.

Both Traefik switches default to `true` for Docker discovery on an existing
network. With the settings above, `commander-tables` creates the proxy network
and leaves its Docker router disabled. Attach Traefik to `commander-tables_proxy`
as an external network. In its file provider, route
``Host(`live.srv2181042.hstgr.cloud`) && Path(`/api/ws`)``
on `websecure` with the `letsencrypt` TLS resolver to
`http://commander-tables-live:8787`. Keep Redis on the private network.

Run the [production checks](#operational-checks-and-troubleshooting) before
switching the Vercel build. Existing rooms stay in their original storage.
For a manual return to same-origin rooms, first restore and test the separate
Vercel room service, then clear `COMMANDER_LIVE_ORIGIN` and redeploy. That
service cannot run open tables.

The [historical Hostinger runbook](hostinger-live.md) describes the former VPS setup.

## Commander Live behavior

The following host and reconnect rules apply to browser-hosted private rooms.
For open tables, see [Tables the server plays](#tables-the-server-plays).

The host chooses two, three, or four seats and shares the private room link.
Unoccupied seats can be assigned to humans or local bots; the host selects bot
decks. Every human selects a deck and marks the seat ready before the host starts.
Imported deck lists travel only to their owner and the host, which checks them
against its executable card catalog before building the game.

The host browser runs the full Commander engine, including hidden game state. The
server manages seats, room revisions, legal response contracts, presence, and
viewer-specific projections. Hosts and guests use the same Command Table and
gameplay controls: card actions, manual mana, HOLD, Stack responses, combat,
priority preferences and the full Last Resort toolbox. Each receives their own
private view and decision prompt. The host controls seats, game start and resume.
The host supplies those projections and legal choices, so Live is intended
for private, trusted tables; this is not an independently simulated tournament
server or an anti-cheat system.

Rooms use random invite codes. An anonymous seat gets a different random reconnect
identity for each room. It stays in the tab's `sessionStorage` and is not broadcast to other players. It is separate
from the optional account login. Only the current connection can act for or receive
private state for that seat; a replacement connection closes the old one. Failed
joins receive no subsequent room state.

The launch release replaces the legacy shared tab identity with versioned,
per-room identities. Start new rooms after upgrading: old room state and
previously disclosed identifiers are not retroactively secured, and the new
client deliberately does not reuse those old seat credentials.

Keep the original host tab open. A disconnect pauses play while clients reconnect.
For 15 seconds after that tab observes a disconnect pause, it can automatically
resume once every seat is connected. The host client waits half a second and
checks again before making one attempt. If the window expires or the attempt
fails, the host can select **Resume live game** once everyone is back.

Pending decisions wait through the pause. In-flight actions retain their request
identity. Per-seat receipts stored with accepted actions let clients recover a
lost acknowledgement without repeating the action. Reconnect handshakes retry
before sending gameplay. PostgreSQL serializes room writes with transaction-scoped
advisory locks. The Redis adapter renews a lease and checks its owner on
each write. Both stores expire room data 24 hours after the last write.

Refreshing or closing the host tab loses its in-memory engine. The stored room
projections are insufficient to reconstruct that game, and Live has no host
migration. Guest reconnects and a socket reconnect within the original host tab
are different from restoring a destroyed host page. Solo **Save & Continue** does
not save Live games.

## Accounts and retention

Accounts use email/password authentication with salted scrypt password hashes.
The browser receives an HttpOnly, SameSite=Lax session cookie, marked Secure on
HTTPS. Session identifiers are hashed in storage, expire after 30 days, and are
renewed on authenticated access. In Redis deployments, account keys use the
`commander-account:v1` prefix and Live keys use `commander-live`.

The account service retains one Solo save per user, up to 40 imported decks,
favorites, aggregate statistics, and the 10 most recent match summaries. The
completed-match ID set prevents duplicate counting. Results are submitted by the
client and are personal statistics, not independently verified competitive ranks.
The save format includes a private board checkpoint and decision history, with
deterministic reconstruction handled by the client.

User records, saves, imported decks, statistics, and completed-match IDs have no
automatic expiry. There is no email verification, password reset/change, account
deletion UI, or outbound account email service in this repository. Establish a
support and account-removal process before advertising those capabilities. A
Redis backup must include all account-prefix keys, not only user profiles.

| Implemented limit | Value |
| --- | --- |
| Login/registration limiter | 8 attempts per 10 minutes for each action + IP + email key |
| Raw account request body | 1,900,000 bytes when streamed by the handler |
| Solo save payload | 1,750,000 bytes |
| Saved imported deck payload | 64,000 bytes |
| Imported deck list sent through Live | 16,000 UTF-8 bytes |
| Live WebSocket payload | 2,100,000 bytes |
| Live messages | 600 per connection per minute |
| Host synchronized views | 2,000,000 serialized characters |

These are application limits, not a load-test result or a promise of concurrent
player capacity. Multiple rooms increase database traffic and active WebSocket
function usage.

## Operational checks and troubleshooting

Use each service's own origin. The initial passive account request can skip
storage for signed-out guests, so omit `passive=1` for these read-only checks.

```bash
curl --fail-with-body https://live.srv2181042.hstgr.cloud/api/ws
curl --fail-with-body 'https://live.srv2181042.hstgr.cloud/api/ws?tables=1'
curl --fail-with-body 'https://www.mtgpod.xyz/api/account?action=session'
```

Live health should return `ok: true`, `storage: "redis"`, `serverTables: true`,
`minPlayers: 2` and `maxPlayers: 4`. Discovery should report `max: 4` and the
current number of server games in `playing`.
Guest rooms work independently of account storage. After activation,
an unauthenticated account check should return `ok: true` with
`user: null`, `profile: null`, and `save: null`, plus `Cache-Control: no-store`.
`user: null` means signed out, not broken authentication.

Run both end-to-end checks with a free table slot. The first uses two seats in
a disposable room. The second starts an unlisted game against a bot, checks
the opening hand and mulligan, then sets its own life to zero and confirms
the game finishes. Both room records expire normally.

```bash
npm run live:smoke -- https://live.srv2181042.hstgr.cloud --origin https://www.mtgpod.xyz
npm run live:tables:smoke -- https://live.srv2181042.hstgr.cloud --origin https://www.mtgpod.xyz
```

After redeploying Vercel, confirm a fresh production page sends discovery
and the WebSocket upgrade to `live.srv2181042.hstgr.cloud`.

| Symptom | First check |
| --- | --- |
| Home page works, Live health fails | Check the Hostinger TLS route, room container and private Redis |
| Live health works, socket fails | Verify the deployed Live origin, page allowlist, Traefik path and WebSocket upgrade |
| Accounts unavailable | Check the explicit session request, database configuration and schema in the target environment |
| Friend cannot enter a preview | Use the generated invite including its deployment access parameter; do not publish private access tokens |
| Room is full or already started | Use the original player's tab to reconnect; a new tab may receive a new seat identity |
| Private room host page was closed/refreshed | Start a new room. Only server-run tables have turn checkpoints. |
| Imported deck is rejected by the host | Confirm both clients use the same release and current supported catalog; resolve conflicting deck names |
| Account changed while saving | Reload the profile/library, then retry under the intended account |

Monitor API errors, room disconnect/reconnect behavior, database latency/errors,
storage growth, connection usage, and platform spend. Use provider backups for
durable account data and verify that a restore includes sessions, save records,
deck names, and statistical indexes.
Avoid logging passwords, cookies, reconnect identities, private hands, and invite
access tokens.

Before a public release, use the checks in [PUBLIC_RELEASE.md](../PUBLIC_RELEASE.md)
and retain the exact source SHA with their results. Verify an actual two-client
Live game through a remote decision, disconnect/reconnect, and private-view checks;
also verify account registration/login/logout, Solo save/continue, and imported
deck synchronization on the deployed build. A health response checks service
availability, not those complete player flows.
