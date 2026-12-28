// Read-only smoke test of the built site or the public www host.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import express from 'express';

const canonical = 'https://www.mtgpod.xyz';
const root = fileURLToPath(new URL('../dist/web/', import.meta.url));
const param = process.argv[2];
const live = param === '--live';
if (param && !live) throw new Error('Usage: node scripts/check-public-pages.mjs [--live]');
const origin = live ? canonical : await startLocal();
const failures = [];

async function startLocal() {
  const app = express().use(express.static(root)).use((req, res) => res.status(404).sendFile(root+'404.html'));
  const server = app.listen(0,'127.0.0.1');
  server.keepAliveTimeout = 500;
  await once(server,'listening');
  server.unref();
  return `http://127.0.0.1:${server.address().port}`;
}
async function get(path, status, mediaType, headers = {}) {
  const response = await fetch(origin + path, { redirect:'manual', headers, signal:AbortSignal.timeout(18000) });
  try {
    assert.equal(response.status, status, `${path} returned ${response.status}, expected ${status}`);
    const type = response.headers.get('content-type') || '';
    assert.match(type, mediaType, `${path} returned ${type}`);
    if (status === 200 && !path.includes('room=')) assert.doesNotMatch(response.headers.get('x-robots-tag') || '', /\b(noindex|none)\b/i);
    return response;
  } catch (error) {
    await response.body?.cancel();
    throw error;
  }
}
async function check(label, fn) {
  try {
    await fn();
    console.log('PASS', label);
  } catch(error) {
    failures.push(label);
    console.error('FAIL',label,error.message.slice(0,250));
  }
}
console.log(live ? 'Production · read-only checks' : 'Built web client · local static server with a simulated 404 handler');
const source = await readFile(new URL('../sitemap.xml', import.meta.url),'utf8');
const urls = xml => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(match=>match[1]);
const paths = urls(source).map(link => new URL(link).pathname);
const moviePaths = html => [...html.matchAll(/<video\b[^>]+src="(\/guides\/media\/[\w-]+)\.mp4"/g)].map(match => match[1]);

await check('robots.txt',async () => {
  const text = await (await get('/robots.txt',200,/^text\/plain/i)).text();
  assert.ok(text.includes(`Sitemap: ${canonical}/sitemap.xml`));
  assert.doesNotMatch(text,/Disallow:\s*\/\s*$/im);
});
await check('sitemap.xml',async () => {
  const text = await (await get('/sitemap.xml',200,/^(?:application|text)\/xml/i)).text();
  assert.deepEqual(urls(text).sort(),urls(source).sort());
});
for (const [file, mime] of [['guides.css', /^text\/css/i], ['guides.js', /^(?:application|text)\/javascript/i]]) {
  await check(file, async () => {
    const response = await get('/guides/'+file,200,mime);
    assert.ok((await response.text()).trim().length, 'Empty guide resource');
  });
}
for (const path of paths) {
  await check(path, async () => {
    const text = await (await get(path,200,/^text\/html/i)).text();
    assert.ok(text.includes(`rel="canonical" href="${canonical}${path}"`),'Wrong or missing canonical link');
    assert.ok(text.includes(`property="og:url" content="${canonical}${path}"`),'Wrong social URL');
    assert.match(text,/<meta name="robots" content="index,follow/);
    const data = JSON.parse(text.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1] || 'null');
    assert.equal(data?.['@graph']?.[0]?.url, canonical+path,'Expected the page’s structured data');
    const cover = new URL(text.match(/property="og:image" content="([^"]+)"/)?.[1]);
    assert.equal(cover.origin, canonical);
    const img = await get(cover.pathname,200,/^image\/jpeg/i);
    const bytes = Buffer.from(await img.arrayBuffer());
    const sof = bytes.indexOf(Buffer.from([255,192]));
    assert.ok(sof >= 0,'Expected a baseline JPEG');
    assert.equal(bytes.readUInt16BE(sof+5),630);
    assert.equal(bytes.readUInt16BE(sof+7),1200);
    if (!path.startsWith('/guides/')) return;
    assert.match(text, /href="\/guides\/guides\.css"/);
    assert.match(text, /src="\/guides\/guides\.js"/);
    // A stale HTML page can still have the right metadata but omit an entire lesson.
    const expected = await readFile(new URL('..'+path+'index.html',import.meta.url),'utf8');
    const movies = moviePaths(text);
    assert.deepEqual(movies, moviePaths(expected), 'Different video list from this release');
    for(const file of movies) {
      const poster = file.replace('/media/','/images/')+'-poster.jpg';
      assert.ok(text.includes(`poster="${poster}"`), 'Missing video poster link');
      assert.ok(text.includes(`src="${file}.vtt"`), 'Missing caption link');
      const preview = await get(poster,200,/^image\/jpeg/i);
      assert.equal(Buffer.from(await preview.arrayBuffer()).readUInt16BE(0),0xffd8);
      const media = await get(file+'.mp4',206,/^video\/mp4/i,{Range:'bytes=0-127'});
      assert.equal(Buffer.from(await media.arrayBuffer()).toString('ascii',4,8),'ftyp');
      const captions = await get(file+'.vtt',200,/^text\/vtt/i);
      assert.match(await captions.text(),/^WEBVTT/);
    }
  });
}
for (const file of ['handbook','player-sheet']) {
  await check(file+'.pdf', async () => {
    const pdf = await get('/guides/print/'+file+'.pdf',206,/^application\/pdf/i,{Range:'bytes=0-127'});
    assert.equal(Buffer.from(await pdf.arrayBuffer()).toString('ascii',0,5),'%PDF-');
    if (live) assert.match(pdf.headers.get('x-robots-tag') || '',/\bnoindex\b/);
  });
}
for (const path of ['/missing-mtg-pod-guide-probe/', '/guides/missing-lesson/', '/missing-mtg-pod-asset.js', '/promotion/launch.html']) {
  await check('404 ' + path, async () => {
    const response = await get(path,404,/^text\/html/i);
    const text = await response.text();
    assert.match(text,/<meta name="robots" content="noindex/);
    assert.match(text,/<h1>Page not found<\/h1>/);
    if (live) assert.match(response.headers.get('x-robots-tag') || '', /\bnoindex\b/i);
  });
}
if (live) {
  await check('room preview headers', async () => {
    // Static document only. No browser, socket connection or room is opened.
    const response = await get('/?room=guide-header-check',200,/^text\/html/i);
    await response.body?.cancel();
    assert.match(response.headers.get('x-robots-tag') || '',/\bnoindex\b/);
    assert.equal(response.headers.get('referrer-policy'),'no-referrer');
  });
}
if(failures.length){
  console.error(`${failures.length} check(s) failed. Hold guide announcements until the affected paths are fixed.`);
  process.exitCode = 1;
} else {
  console.log(`${paths.length} public pages verified.`+(live?'':' Repeat with --live after deployment.'));
}
