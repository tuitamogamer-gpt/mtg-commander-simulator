// Where Commander Live rooms are served. Empty: this page's own origin
// (/api/ws). `npm run build` writes the address from COMMANDER_LIVE_ORIGIN.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
MTG.LIVE_ORIGIN = "https://srv2181042.hstgr.cloud";
// '' or an origin such as https://live.example.com; anything else is ignored.
// A page served from this machine (development, tests) keeps its rooms on this
// machine: it uses the setting only when the setting is local too.
MTG.liveOrigin = () => {
  const origin = /^https:\/\/[a-z0-9.-]+(?::\d+)?$|^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(MTG.LIVE_ORIGIN)
    ? MTG.LIVE_ORIGIN : '';
  const local = host => ['localhost', '127.0.0.1', '[::1]'].includes(host);
  if (origin && typeof location !== 'undefined' && local(location.hostname) && !local(new URL(origin).hostname)) return '';
  return origin;
};
