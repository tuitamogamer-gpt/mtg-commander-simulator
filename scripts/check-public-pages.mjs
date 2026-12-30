// Read-only smoke test of the built site or the public www host.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { episodes } from './field-clips.mjs';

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
const moviePaths = html => [...html.matchAll(/<video\b[^>]+src="(\/(?:guides\/media|press\/series)\/[\w-]+)\.mp4"/g)].map(match => match[1]);

await check('robots.txt',async () => {
  const text = await (await get('/robots.txt',200,/^text\/plain/i)).text();
  assert.ok(text.includes(`Sitemap: ${canonical}/sitemap.xml`));
  assert.doesNotMatch(text,/Disallow:\s*\/\s*$/im);
});
await check('sitemap.xml',async () => {
  const text = await (await get('/sitemap.xml',200,/^(?:application|text)\/xml/i)).text();
  assert.deepEqual(urls(text).sort(),urls(source).sort());
  const films=xml=>Array.from(xml.matchAll(/<video:video>[\s\S]*?<\/video:video>/g),m=>m[0].replaceAll('\r',''));
  assert.deepEqual(films(text),films(source));
  assert.equal(films(text).length,12);
});
for (const [file, mime] of [['guides.css', /^text\/css/i], ['guides.js', /^(?:application|text)\/javascript/i]]) {
  await check(file, async () => {
    const response = await get('/guides/'+file,200,mime);
    assert.ok((await response.text()).trim().length, 'Empty guide resource');
  });
}
const checkedClips = new Set();
const sourceFile = path => new URL('..'+path, import.meta.url);
const pageMeta = html => [
  html.match(/<title>([^<]+)<\/title>/)?.[1],
  ...[...html.matchAll(/<meta (?:property="og:[^"]+"|name="(?:description|twitter:[^"]+)") content="[^"]*"/g)].map(m=>m[0]).sort(),
];
const structured = text => JSON.parse(text.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1] || 'null');
async function verifyClip(file, poster) {
  if (checkedClips.has(file)) return;
  const preview = await get(poster,200,/^image\/jpeg/i);
  assert.ok(Buffer.from(await preview.arrayBuffer()).equals(await readFile(sourceFile(poster))), 'Wrong poster for '+file);
  const mp4=await readFile(sourceFile(file+'.mp4'));
  assert.equal(mp4.toString('ascii',4,8),'ftyp');
  // Check both initial playback and a seek into the middle without pulling
  // whole videos over the production connection.
  for (const start of [0,Math.floor(mp4.length/2)]) {
    const end=start+127;
    const media = await get(file+'.mp4',206,/^video\/mp4/i,{Range:'bytes='+start+'-'+end});
    const bytes=Buffer.from(await media.arrayBuffer());
    assert.equal(media.headers.get('content-range'),'bytes '+start+'-'+end+'/'+mp4.length);
    assert.ok(bytes.equals(mp4.subarray(start,end+1)), 'Different video bytes for '+file);
  }
  const captions = (await (await get(file+'.vtt',200,/^text\/vtt/i)).text()).replaceAll('\r','');
  assert.match(captions,/^WEBVTT/);
  assert.equal(captions,(await readFile(sourceFile(file+'.vtt'),'utf8')).replaceAll('\r',''));
  checkedClips.add(file);
}
for (const path of paths) {
  await check(path, async () => {
    const text = await (await get(path,200,/^text\/html/i)).text();
    assert.ok(text.includes(`rel="canonical" href="${canonical}${path}"`),'Wrong or missing canonical link');
    assert.ok(text.includes(`property="og:url" content="${canonical}${path}"`),'Wrong social URL');
    assert.match(text,/<meta name="robots" content="index,follow/);
    const expected = await readFile(sourceFile(path+'index.html'),'utf8');
    assert.match(text,/<html\b[^>]* lang="en"/);
    assert.equal(text.match(/<h1\b/g)?.length,1,'Expected a single main heading');
    assert.equal(text.match(/rel="canonical"/g)?.length,1,'Expected a single canonical URL');
    assert.deepEqual(pageMeta(text),pageMeta(expected),'Stale title, description or social preview');
    const data = structured(text);
    assert.deepEqual(data,structured(expected),'Structured data differs from this release');
    assert.equal(data?.['@graph']?.[0]?.url, canonical+path,'Expected the page’s structured data');
    const cover = new URL(text.match(/property="og:image" content="([^"]+)"/)?.[1]);
    assert.equal(cover.origin, canonical);
    const img = await get(cover.pathname,200,/^image\/jpeg/i);
    const bytes = Buffer.from(await img.arrayBuffer());
    const sof = bytes.indexOf(Buffer.from([255,192]));
    assert.ok(sof >= 0,'Expected a baseline JPEG');
    assert.equal(bytes.readUInt16BE(sof+5),630);
    assert.equal(bytes.readUInt16BE(sof+7),1200);
    if (path==='/press/') {
      for (const { base } of episodes) {
        for (const ext of ['.mp4','.vtt','.jpg']) assert.ok(text.includes(base+ext), base+ext);
      }
      assert.ok(text.includes('href="/press/mtg-pod-creator-kit.zip"'));
    }
    if (path.startsWith('/guides/')) {
      assert.match(text, /href="\/guides\/guides\.css"/);
      assert.match(text, /src="\/guides\/guides\.js"/);
    } else if (path.startsWith('/videos/')) {
      if (path!=='/videos/') {
        const video = data['@graph'].find(row=>row['@type']==='VideoObject');
        assert.equal(video?.url, canonical+path);
        assert.equal(video?.contentUrl, canonical+moviePaths(text)[0]+'.mp4');
        assert.ok(video?.transcript?.length>60 && text.includes('id="transcript"'));
      }
    } else return;
    // A stale HTML page can still have the right metadata but omit an entire lesson.
    const movies = moviePaths(text);
    assert.deepEqual(movies, moviePaths(expected), 'Different video list from this release');
    for(const file of movies) {
      const poster = file.startsWith('/press/') ? file+'.jpg' : file.replace('/media/','/images/')+'-poster.jpg';
      assert.ok(text.includes(`poster="${poster}"`), 'Missing video poster link');
      assert.ok(text.includes(`src="${file}.vtt"`), 'Missing caption link');
      await verifyClip(file,poster);
    }
  });
}
await check('12 unique MP4s, posters, byte ranges and caption tracks', () => assert.equal(checkedClips.size,12));
await check('creator kit',async () => {
  const kit=await get('/press/mtg-pod-creator-kit.zip',206,/^application\/(?:zip|x-zip-compressed|octet-stream)/i,{Range:'bytes=0-127'});
  assert.equal(Buffer.from(await kit.arrayBuffer()).readUInt32LE(0),0x04034b50);
});
const modules=(await readdir(new URL('../src/field/',import.meta.url))).filter(name=>/\.(?:js|css)$/.test(name)).map(name=>'/src/field/'+name);
for (const file of [...modules,'/guides/community-model.js','/guides/usage.js','/assets/field/index.json','/assets/field/lists.json']) {
  await check(file,async () => {
    const type=file.endsWith('.json')?/^application\/json/i:file.endsWith('.css')?/^text\/css/i:/^(?:text|application)\/javascript/i;
    const asset=await get(file,200,type);
    if(file.endsWith('.json')) assert.ok((await asset.json())!==null);
    else assert.ok((await asset.text()).trim().length>0);
  });
}
if (paths.includes('/learn/commander-game-length/')) {
  await check('Commander game data', async () => {
    const paths = ['/assets/field/benchmark.csv','/assets/field/benchmark.json'];
    const csv = (await (await get(paths[0],200,/^text\/csv/i)).text()).replaceAll('\r','');
    const json = await (await get(paths[1],200,/^application\/json/i)).json();
    assert.equal(csv.trimEnd().split('\n').length,901);
    assert.equal(json.attempts,900);
    assert.equal(json.counted+json.excluded,900);
    assert.equal(json.pods.length,45);
    assert.equal(csv,(await readFile(new URL('..'+paths[0],import.meta.url),'utf8')).replaceAll('\r',''));
    assert.deepEqual(json,JSON.parse(await readFile(new URL('..'+paths[1],import.meta.url),'utf8')));
    const client=await get('/src/field/report.js',200,/^(?:text|application)\/javascript/i);
    assert.ok((await client.text()).includes('#choose-group'));
  });
}
for (const file of ['handbook','player-sheet']) {
  await check(file+'.pdf', async () => {
    const pdf = await get('/guides/print/'+file+'.pdf',206,/^application\/pdf/i,{Range:'bytes=0-127'});
    assert.equal(Buffer.from(await pdf.arrayBuffer()).toString('ascii',0,5),'%PDF-');
    if (live) assert.match(pdf.headers.get('x-robots-tag') || '',/\bnoindex\b/);
  });
}
for (const path of ['/missing-mtg-pod-guide-probe/', '/guides/missing-lesson/', '/decks/missing-deck/', '/videos/missing-video/', '/missing-mtg-pod-asset.js', '/promotion/launch.html']) {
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
