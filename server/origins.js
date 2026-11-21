// Which page origins a server on its own host accepts. The list holds exact
// origins, never patterns: a typo must stop the server instead of quietly
// opening or closing the door.
export function parseOrigins(value, setting = 'The origin list') {
  return String(value || '').split(',').map(item => item.trim()).filter(Boolean).map(item => {
    let url;
    try { url = new URL(item); } catch { throw new Error(`${setting} has an invalid origin: ${item}`); }
    if (!['https:', 'http:'].includes(url.protocol) || !/^[a-z0-9.-]+$/.test(url.hostname)
      || url.origin !== item.replace(/\/$/, '').toLowerCase()) {
      throw new Error(`${setting} needs plain origins such as https://www.example.com, not: ${item}`);
    }
    return url.origin;
  });
}

// A browser on the server's own host is always accepted; any other origin
// must be listed. A client with no Origin header is not a browser page.
export function originAllowed(origin, requestHost, allowedOrigins = []) {
  if (!origin) return true;
  let url;
  try { url = new URL(origin); } catch { return false; }
  return url.host === requestHost || allowedOrigins.includes(url.origin);
}
