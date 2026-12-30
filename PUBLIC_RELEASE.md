# Commander Simulator public release

The public entry point is <https://www.mtgpod.xyz/>. The [README](README.md) introduces the product; [Deployment](docs/deployment.md) documents its server configuration; the [card catalog](docs/card-catalog.md) defines card coverage.

A release is ready to share after its source revision passes the applicable gates and the canonical deployed URL is verified. A successful CLI upload or a card count alone is insufficient.

## Practice release checks

Follow the [practice release runbook](docs/practice-release.md) for the separate account, room, score and search checks. Keep the account database on Neon. A temporary service outage must leave Solo, local saves, deck guides, videos and challenge cards usable. Leave optional public scores and counts paused until the existing plan can support them at no additional cost.

Regenerate the public site with `node scripts/build-field-guide.mjs` when content changes. Before publishing, run `node scripts/build-field-guide.mjs --check` and `node --test tests/field-pages.test.mjs`. Check all video pages against the final build. After publishing the approved revision, verify the canonical host before submitting the sitemap or sending invitations.

## Player handoff

Players need a current desktop, tablet, or mobile browser. An account is optional. Start with **Guides** for the playable opening hand. To build a table, choose **Play solo** or **Play multiplayer**, select a deck, build the pod and review the settings.

For a custom list, use [Import your deck](docs/deck-import.md). For opponent personalities, use [AI archetypes](docs/ai-archetypes.md) and [Custom AI skills](docs/custom-ai-skills.md). Tell Live hosts to keep the game tab open and invite only trusted players; this is a private table with a host-run engine.

Present the [current data and account limits](docs/data-and-accounts.md) honestly. Password recovery, email verification, account deletion UI, public matchmaking, host migration, and durable Live resume are not implemented.

## Source and automated gates

Use the existing `main`, GitHub remote, and production project unless deliberately changing release targets. Check `git status --short --branch` and fetch the remote before working. Preserve unrelated worktrees and uncommitted work.

```bash
npm ci
npm run check
npm test
npm run audit
npm run certify:strict
npm audit --omit=dev --audit-level=high
git diff --check
```

The full suite includes AI, rules, account, deck import, and multiplayer server coverage. Focused commands are useful during development:

```bash
npm run test:ai
npm run test:server
npm run benchmark:ai
```

For card imports, also verify batch provenance against the pinned SHA-256 source and regenerate/check the [exported catalog](docs/card-catalog.md). Certification report timestamps can change without a content change. Do not commit timestamp-only noise.

## Player guides and search

Run the page checks from the repository root. The browser checks use Playwright and Chromium. Set `PLAYWRIGHT_MODULE` if Playwright is installed outside the repository.

```bash
node --test tests/player-guides.test.mjs tests/public-release.test.mjs tests/lobby-styles.test.mjs
node scripts/build-web.mjs
node scripts/check-public-pages.mjs
node tests/browser/player-guides.mjs
node tests/browser/lobby-loading.mjs
```

The loading test uses `dist/web` and delays the table styles while it checks the early menu layout. The web build derives that short stylesheet with PostCSS. Set `WEB_BUILD=1` to run the guide checks against `dist/web`. They exercise the actual opening seven, all three land choices, both blocks, the example deck and the English caption tracks. Recheck the walkthroughs after changing the catalog, shuffle, AI setup or controls.

After deployment, run `node scripts/check-public-pages.mjs --live` and `node tests/browser/player-guides.mjs --live` against the canonical host. The latter uses clean guest sessions for the seven video lessons, first turns, combat positions and sample import. The live check reads HTTP responses only. Confirm a real 404 for a missing document, a distinct title and canonical URL for each guide, and the correct content types for the robots file, sitemap, video and captions. Keep guide announcements on hold if a fallback serves the homepage for these paths. Submit the verified sitemap through Search Console when the release passes.

## Browser acceptance

Run the existing browser scripts with Playwright available to Node. `PLAYWRIGHT_MODULE` can point to an installed `playwright/index.mjs` when it is not a project dependency.

```bash
node tests/browser/oracle-import-release.mjs --output output/playwright/release-import
node tests/browser/player-experience.mjs
node tests/browser/mobile-table-view.mjs
node tests/browser/phone-table.mjs
node tests/browser/commander-live-launch.mjs --output output/playwright/release-live
node tests/browser/commander-live-four-player.mjs --output output/playwright/release-live-four
node tests/browser/battlefield-combat.mjs
node tests/browser/table-motion.mjs
node tests/browser/board-wipe.mjs
node tests/browser/diplomacy-options.mjs
```

Check real user-facing behavior, including:

- Landing page, guide, deck selection, Pod, Review, and opening hand. Check that opening or revisiting the menu makes no `/api/ws` request. A first visit without a session cookie uses a passive session request that skips the PostgreSQL check.
- A pasted 100-card list, validation errors, My Library persistence after reload, and actual paid spell resolution.
- Human and local AI decisions through the stack, Proceed, and combat.
- Phone and desktop layouts, card artwork, and browser console/page errors.
- Two or more separate Live clients: create/join, private hands, imported guest deck delivery, ready/start, a guest decision, and guest reconnection.
- For shared-control changes, run four isolated Live clients and exercise payment, abilities, private choices, attacks and blocks from every seat. Keep the host active while reconnecting each guest.
- Optional account registration/login/logout, a private Solo save/continue, owner-bound imported lists, and favorites using a disposable local or staging account.

Keep the original host tab active. Verify automatic resume when everyone reconnects promptly within the 15-second window after the host sees a disconnect pause. For a longer pause, reconnect everyone and select **Resume live game**. Closing or refreshing the host tab loses the engine even if the room record survives.

This release changes Live reconnect identities from a legacy shared tab value to fresh per-room credentials. Start new rooms after the upgrade. Existing room records and credentials disclosed by an earlier build are not retroactively protected; the new client does not reuse the legacy identity.

## Publish and verify

Commit only the intended files and push `main`. Compare local HEAD, `origin/main`, and `git ls-remote origin refs/heads/main`. Deploy through the linked project's established release workflow; avoid duplicate deployments when Git integration already started the same revision.

Independently inspect the deployment to **READY**, confirm its revision metadata or compare the shipped changed source bytes, and verify the canonical URL:

```bash
curl --fail https://www.mtgpod.xyz/
curl --fail https://www.mtgpod.xyz/api/ws
curl --fail 'https://www.mtgpod.xyz/api/account?action=session'
```

The production Live check should report `ok: true`, `storage: "postgres"`, `minPlayers: 2`, and `maxPlayers: 4`. A signed-out account session should return `ok: true, user: null` with no-store caching. Omit `passive=1` to exercise storage. Also verify a real socket and browser flow.

Repeat the relevant browser flow against production, for example:

```bash
node tests/browser/oracle-import-release.mjs --url https://www.mtgpod.xyz --output output/playwright/production-import
node tests/browser/commander-live-launch.mjs --url https://www.mtgpod.xyz --output output/playwright/production-live
node tests/browser/commander-live-four-player.mjs --url https://www.mtgpod.xyz --min-live-seconds 330 --output output/playwright/production-live-four
```

For Live transport changes, the four-client production check must observe a natural host socket replacement, recover automatically and complete combat afterward.

Record the source revision, command results, production deployment ID/state, canonical HTTP checks, browser evidence, and any untested limits in a dated report. Inspect final `git status` and branch state before reporting completion.

## Hosting and account operations

Configure `DATABASE_URL` and `DATABASE_URL_UNPOOLED` for the same PostgreSQL database in each deployment environment. Follow the [Neon migration guide](docs/neon-migration.md) for schema and data changes. The [Redis alternative](docs/deployment.md#vercel-setup) needs native Redis for Live and REST credentials for accounts. Verify provider quotas, connection limits, log access, and backup/restore procedures for the intended audience. Keep secrets and private game records out of source control and public test output.

Before changing the domain, check WebSocket routing, HTTPS, redirects, canonical/share metadata, and origin-scoped cookies and browser storage. Signed-in users will need to authenticate on the new origin; guests should retain decklist/skill exports. A new domain does not require changing the frontend host.

Before advertising supported public accounts, the operator must establish a private contact route and a retention/deletion/recovery procedure. These operational choices are not created by committing documentation.

## Self-host archive

```bash
npm run package:public
```

This generates and integrity-checks `dist/commander-simulator-public.zip`. After extraction, `npm ci && npm run serve` starts guest Solo. Online features need the [server configuration](docs/deployment.md), dependencies, and persistent storage. The archive intentionally excludes credentials and local workspace output.

## Rollback

Record the last verified deployment and source revision before release. If the new production build fails, return the existing project's canonical alias to that verified deployment, verify HTTP and Live/account behavior again, and stop advertising the failed build. Avoid rewriting shared Git history; record any source correction as a new commit.

## Fan project notice

Commander Simulator is unofficial Fan Content permitted under the [Wizards Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy). Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
