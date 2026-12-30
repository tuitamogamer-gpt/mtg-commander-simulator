# MTG Pod practice release

The web client, game and public guides ship together. The operator can keep Solo available with both account and room storage offline. Do not advertise an event, a public leaderboard or cross-device progress until that specific service works on the canonical host.

## Release boundaries

- Keep existing accounts, decks and personal saves on Neon. Do not change billing, delete branches, overwrite production records, or switch account stores to recover private rooms.
- The web build and API both check the same switch and the presence of the REST connection. A default build marks every entry page as paused, including deep links. Rebuild to change this state. The offline reader always disables these features.
- Keep public scores and anonymous counters off until the operator has verified an existing Redis allowance that cannot add cost. The new endpoints have no fallback that invents scores.
- Keep editorial notes and unapproved campaign drafts outside the web output. The public `press/` directory contains the creator ZIP, five English episodes, their posters and WebVTT files. The seven original videos remain under `guides/media/`.
- Deploy the exact approved Git revision once through the connected project. A local web build is not a deployment. Avoid a second deploy of a revision already building through Git.

## Check services independently

Use `node scripts/check-services.mjs --live` to make one short read-only pass. It sends no login cookie, creates no rooms, writes no events and prints no response bodies. Use `--local http://127.0.0.1:PORT` for a disposable test service.

| Probe | What a success establishes |
|---|---|
| `/` and `/sitemap.xml` | The canonical document and a list of clean URLs are available. |
| `/api/account?action=session&passive=1` | A fresh guest can boot. This can succeed without waking PostgreSQL. |
| `/api/account?action=session` | The account service can reach its storage, or reports the current capacity cooldown. |
| `/api/ws?tables=1` | The client can discover the supported room type. This check can succeed without room storage. |
| `/api/ws` | A fresh room-store health check. Verify the selected store and test an actual table separately. |
| `/api/ws?availability=1` | The response for the Live launch prompt. A negative response offers Solo and a retry. |
| `/api/community` | The optional daily and weekly board is available. A disabled board returns 503. |

If the site serves a previous release, check its revision before interpreting missing endpoints. An HTML verification tag says nothing about DNS verification or whether Google has indexed a page.

## No-cost recovery for account storage

1. Inspect the current project’s usage, quota period and database status in the connected Neon account. The observed PostgreSQL error code was `53000`. Use the provider’s current [plan documentation](https://neon.com/docs/introduction/plans) and the actual project dashboard to identify the limiting resource. A storage cap can require different action from a monthly compute allowance. Do not promise a reset date without checking it.
2. Keep the existing pooled and direct database references intact. No upgrade, extra project, credit card, host migration or destructive cleanup is part of this release. Where the free allowance renews, wait for the dashboard to show availability. If a limit persists, review usage with the owner before changing any data.
3. During the outage, opening the homepage does not request the room store. A guest without a session cookie uses the passive path. An explicit PostgreSQL capacity error returns 503 and a short `Retry-After`. Each warm account handler backs off for a minute. Logout can still clear the local cookie. This conserves requests during an outage and does not extend the allowance.
4. After recovery, allow the one-minute handler cooldown to expire. Confirm both session probes. Test sign-in, one library list, a saved game, a reload and logout with a disposable user in an approved test environment. Confirm that returning owners retain their original data. Do not create test accounts on the public host without approval.

## Private rooms on a shared network

The [Local Live launcher](local-live.md) is an independent fallback for a group on the same trusted Wi-Fi. It runs a fresh in-memory room on the host computer with a temporary access code. Guests enter through a separate local address. It cannot take over an existing room. Use the hosted procedure below for a group playing across the internet.

## Standby storage for private Live rooms

The manual switch applies to room state only. `COMMANDER_LIVE_STORAGE=auto` selects PostgreSQL when configured. `postgres` pins that choice. `redis` selects the existing TCP Redis connection via `REDIS_URL`, `KV_URL` or `UPSTASH_REDIS_URL`. Pinning a missing store fails closed. An HTTP REST token is insufficient for Redis Pub/Sub. Never remove `DATABASE_URL` or `DATABASE_URL_UNPOOLED` to trigger a switch.

1. Check the existing service’s plan, hard spending limit, remaining commands, connections, traffic, entry size and ability to use Pub/Sub, Lua, expiration and atomic writes. See the [provider pricing and limits](https://upstash.com/pricing/redis). Do not switch if zero additional cost cannot be confirmed. A single game can produce many commands and state updates. A local test cannot prove a provider’s capacity.
2. Rehearse with a disposable Redis executable on loopback. Set `REDIS_SERVER_BIN` to a local binary and run `node tests/browser/redis-live.mjs`. It chooses its own port and password, uses memory for the test accounts, and stops its own server. The `--storage-only` mode checks two room clients, lease-protected writes, delivery, room expiry and the independent scoring keys. The full run adds four isolated game clients, private decisions and reconnects.
3. Arrange a quiet maintenance window. Stop new invitations, let hosts finish, and confirm no active room depends on the old store. Old room invitations and pending reconnects cannot move between stores. Do not mirror data or redirect an in-progress action to another store.
4. Only after the operator confirms the free allowance, use one deployment for the chosen setting. Keep all workers on one configuration. Check that `/api/ws` reports the expected storage. Create a new private room in the authorized environment. Test two devices and a reconnect, then four players, including a private decision. Confirm the account service still uses Neon.
5. To roll back, drain any Redis rooms first. Restore the previous setting in a single release and repeat the checks. Never reuse an old invitation after a switch. Private games run in the host tab. Room storage cannot recreate a closed host engine. Redis room entries expire 24 hours after their last state write.

If any step fails, leave the host on the existing configuration. Offer a guest Solo game, a one-turn trial or a shared starting deal. The home screen checks Live only on request. Availability probes are combined for up to 90 seconds, and Retry Live runs the full health check.

## Optional public scores and anonymous counts

The API requires `COMMUNITY_ENABLED=1` **and** working Redis REST credentials. `COMMUNITY_DISABLED=1` overrides the enable flag. The REST variables are `KV_REST_API_URL` and `KV_REST_API_TOKEN` or the matching `UPSTASH_REDIS_REST_` names. Set a dedicated `COMMUNITY_RATE_SECRET` for consistent minute limits across instances. Keep credentials in protected deployment settings. Never put them in a client file, document, report or URL.

- A user must explicitly allow anonymous counts. Global Privacy Control, Do Not Track, private room pages and temporary play suppress them. Browser-days, page views and events use different units. No account, source URL, room ID, decklist or per-user funnel is stored by the counters. A temporary keyed rate limit uses a network address for one minute.
- The leaderboard accepts voluntary, self-reported results from a saved Daily pod. A weekly device secret derives the alias. The best turn count wins the day. Weekly results sort by winning days, then total turns. Only the top 20 are shown. Equal scores share a rank. A player can remove the week’s entries using the same browser. A week’s keys expire 14 days after that Monday UTC.
- Keep scores and reporting independent of the account DB. The scores API cannot retrieve private counts. For a private report set the REST URL and a read-only `KV_REST_API_READ_ONLY_TOKEN` or `UPSTASH_REDIS_REST_READ_ONLY_TOKEN`. Run `node scripts/practice-report.mjs 7 --csv`. A missing read-only token fails closed. Do not publish the report. Optional counts expire 90 full UTC days after the event day.
- Check both the off and on states with a disposable test store before enabling production. When disabled, local results, same-hand links, PNG cards and local replay exports still work.

## Search and video

The canonical host is [www.mtgpod.xyz](https://www.mtgpod.xyz/). The apex should redirect to it. The clean sitemap contains the homepage, nine original guide pages and 225 new pages. Twelve dedicated watch pages carry a matching text track, clickable English transcript, VideoObject and video sitemap entry.

1. Rebuild the actual web client with `node scripts/build-web.mjs`. Run `node scripts/check-public-pages.mjs`. After deployment run the same check with `--live`, then `node tests/browser/player-guides.mjs --live` and `node tests/browser/field-videos.mjs --live`. The browser checks use separate guest sessions. The video checks seek, play to the end and verify the public downloads.
2. For a verified domain property use the existing owner. A domain property uses DNS proof. For an HTML tag on the exact URL-prefix property, the owner can supply the verification **token only** as `GOOGLE_SITE_VERIFICATION` to the web build. Confirm the production homepage contains the correct tag and retain the proof after verification. No ownership action is implied by a build.
3. In the verified property submit [the sitemap](https://www.mtgpod.xyz/sitemap.xml) once the public page check passes. Inspect the home, a deck, a comparison, a tool and one portrait and one landscape video. Verify the chosen canonical, rendered player, usable thumbnail, range requests and caption file. Record any exclusions without promising an indexing date.
4. Test the timestamp URL on a published video, for example `/videos/tour/?t=13`. It should cue a paused player at the chosen second, keep an unparameterized canonical and copy only that video’s path and time. Check the visible CC control with the keyboard and native player controls. The shorter clips support the same sharing behavior. Only videos at least 30 seconds long declare the search seek action.
5. Keep the watch-page upload timestamps aligned to first publication. When replacing media, regenerate metadata and recheck transcripts, timing and previews. Confirm a real HTTP 404 for absent guides, assets and unknown decks. Keep private-room URLs out of the index.

Use Google’s [dataset guidance](https://developers.google.com/search/docs/appearance/structured-data/dataset), [property verification](https://support.google.com/webmasters/answer/9008080?hl=en), [sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap), [video sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/video-sitemaps) and [video structured data](https://developers.google.com/search/docs/appearance/structured-data/video) as references. A passing local test does not establish a search result.

## Regenerate content deliberately

- Run `node scripts/build-field-guide.mjs --check` to check for stale generated pages. Run without `--check` to rebuild from the deck catalog, recorded deals, results and caption files. Check the diff for deleted or renamed deck slugs.
- `node scripts/field-covers.mjs` captures all new 1200 × 630 previews using Chromium and bundled fonts, artwork and copy. Use `--pages` for the non-deck pages only. Run the field guide build first. The scripts use `PLAYWRIGHT_MODULE` when Playwright is installed outside the repo.
- A full refresh of the public experiment is optional. Choose a fresh `FIELD_BENCH_DIR` outside the published tree for a changed engine. Run `node scripts/field-benchmark.mjs`. It resumes complete seeds in that directory. Pass the resulting `sample.json` path to `node scripts/field-study.mjs`, then rebuild. Review every exclusion. Never turn a failed game into a win or silently publish a partial sample.
- Production of the sample is CPU-intensive. On a busy desktop, individual turns in pods 35 and 36 took over 25 minutes. Set `FIELD_WORKERS=1` for lower memory use. The batch runner allows six hours without a turn update by default. To adjust it set `FIELD_IDLE_MINUTES` to 1–1440. To finish one interrupted pod without that timer, run `node scripts/field-benchmark.mjs 35` with the same output directory and then run the full command again to verify all pods.
- In the browser, Stop or three minutes without an update offers a retry from the interrupted seed. A retry keeps prior rows in the current tab. When another game follows, the player can skip a seed. Skipped rows appear in the downloaded JSON, are excluded from the rate and can bias a sample. The published experiment rejects skipped rows. Public links contain settings only. They cannot resume a run.
- Each pod uses 20 seeds and the same four lists. The sample describes a matchup and bot policy. The Wilson interval in the UI does not account for changing to different opponents or a human pilot.
