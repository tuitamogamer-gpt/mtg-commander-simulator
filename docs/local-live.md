# Local Live for a table night

Use this optional server when two to four people can join the same trusted private network. The host computer runs a fresh room. The host browser runs the match. No cloud account, external database or Redis instance is needed. A local room cannot continue a game from mtgpod.xyz.

## Before people arrive

Use a computer with the project, its Node dependencies and a current web build. From the project folder run `npm run build:web` if the build is missing or out of date. Use the default same-origin Live setting and keep optional community services paused. The launcher refuses a web build configured for a remote room service.

## Start a game

1. On Windows open [local-live.cmd](../scripts/local-live.cmd). On other systems run `node scripts/local-live.mjs --choose` in a terminal.
2. Select the address of your home Wi-Fi or wired network. **This computer only** is for testing in separate browsers on the host. Enter without a number cancels. The launcher never picks a network on your behalf.
3. Open the address printed in the terminal. Enter the eight-digit table code. This code works only while this copy of the server is running.
4. Choose **Play multiplayer**, pick a deck and the number of human seats, then create the private room. Expand **Scan to join** in the lobby so guests can use their phone camera, or send the room link. Give them the eight-digit code in person. The QR code is generated on the host device and contains only the room link. **This computer only** hides it because a phone cannot use that address. The link selects the room. The code admits the browser to the local server.
5. Each guest opens the link on the same network, enters the code and chooses a deck. Keep the host browser and terminal open. If the connection drops, keep the original host tab open. When everyone returns within 15 seconds, the host checks that all seats remain connected for half a second and resumes the game. After a longer pause the host selects **Resume live game**.
6. Finish the game before closing the server. Press **Ctrl+C** in the terminal to end the session. Closing it discards the rooms and invalidates the code. Local browser data can persist separately.

## Boundaries

Use this mode only on a private network you trust. Local HTTP traffic, including the table code, is unencrypted. Do not enter account passwords or share the link outside your group. Do not forward a router port or open this service to the public internet. Public hotspots and shared guest Wi-Fi are unsuitable. The launcher makes no changes to firewall rules, public DNS, hosting settings, account storage or billing.

Use guest mode. An existing browser profile on mtgpod.xyz has its own data, separate from the host’s local address. Account writes, the public board and anonymous counters are unavailable here. When a card has no local image, the game uses its name, mana cost and rules text where available. Inspect the card for the full description. Local Live blocks external image, font and media loads. Players on different networks should use the [hosted Live service](practice-release.md) when it is available.

## Troubleshooting

- If a guest cannot open the site, check that both devices are on the same private network and that the host chose that network’s address. Some guest networks isolate devices. Use a different trusted network if needed.
- If the terminal reports that the port is busy, choose another free port with `node scripts/local-live.mjs --lan=192.168.1.20 --port=8788`. Replace the example address with one shown by `node scripts/local-live.mjs --list`.
- If a mobile browser cannot copy a link, select the visible URL and copy it. A local private HTTP page can have fewer browser capabilities than HTTPS. The room client uses [getRandomValues](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/getRandomValues) to create a [version 4 UUID](https://www.rfc-editor.org/rfc/rfc9562.html#name-uuid-version-4) where [randomUUID](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/randomUUID) is unavailable.
- If a code stops working after a restart, use the new code and create a fresh room. Repeated incorrect entries are temporarily rate limited.

## Test without using Wi-Fi

Run `node --test tests/local-live.test.mjs tests/multiplayer-reconnect.test.mjs tests/offline-card-faces.test.mjs` for configuration and client checks. With a current web build and Playwright, `node tests/browser/local-live.mjs` starts an isolated loopback server, tests guest admission and a four-player match, checks for external requests, then stops the server. The short `--gate-only` mode checks admission, blocked writes, rate limits and shutdown. No LAN address is used in these tests.
