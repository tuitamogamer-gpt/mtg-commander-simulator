import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { offlineGuideLinks } from '../scripts/build-ios-web.mjs';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const origin = 'https://www.mtgpod.xyz';
const guides = readdirSync(new URL('guides', root), {recursive:true})
  .filter(path => path.endsWith('index.html'))
  .map(path => '/guides/' + path.replaceAll('\\', '/').replace(/index\.html$/, ''));
const pages = ['/', ...guides];
const allPages = [...pages,...['decks','compare','videos','tools','learn','challenges','news','roadmap','press','privacy'].flatMap(dir =>
  readdirSync(new URL(dir,root), {recursive:true}).filter(path=>path.endsWith('index.html'))
  .map(path => '/'+dir+'/' + path.replaceAll('\\', '/').replace(/index\.html$/, '')))];
const html = path => read(path.slice(1) + 'index.html');
const { routes } = JSON.parse(read('vercel.json'));
const files = routes.findIndex(rule => rule.handle === 'filesystem');
// Header rules run before the account proxy and the filesystem check.
function responseHeaders(path) {
  const url = new URL(path, origin);
  const matching = routes.slice(0, files).filter(rule =>
    new RegExp(rule.src).test(url.pathname) &&
    (!rule.has || rule.has.every(h => h.type === 'query' && url.searchParams.has(h.key))));
  return Object.assign({}, ...matching.map(rule => rule.headers));
}
const find = (source, regexp) => {
  const value = source.match(regexp)?.[1];
  assert.ok(value, `Expected ${regexp}`);
  return value;
};
const meta = (source, key) => find(source, new RegExp(`<meta (?:property|name)="${key}" content="([^"]+)"`));

test('the public sitemap has exactly one clean URL per public entry and guide', () => {
  const locs = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
  assert.deepEqual(locs.sort(), allPages.map(path => origin + path).sort());
  assert.match(read('robots.txt'), /User-agent: \*[\s\S]+Allow: \/[\s\S]+Sitemap: https:\/\/www\.mtgpod\.xyz\/sitemap\.xml/);
  assert.match(meta(read('404.html'), 'robots'), /noindex/);
  for (const path of [...allPages, '/?open=solo', '/?utm_source=guide', '/robots.txt', '/sitemap.xml']) {
    assert.doesNotMatch(responseHeaders(path)['X-Robots-Tag'] || '', /noindex|none/i, path);
  }
  const room = responseHeaders('/?open=live&room=example');
  assert.equal(room['X-Robots-Tag'], 'noindex, nofollow');
  assert.equal(room['Referrer-Policy'], 'no-referrer');
  for (const path of ['/api/ws', '/api/account?action=session', '/api/community']) {
    assert.equal(responseHeaders(path)['X-Robots-Tag'], 'noindex, nofollow');
    assert.equal(responseHeaders(path)['Cache-Control'], 'no-store');
  }
});

test('Vercel serves existing files and functions before the static 404, ahead of framework fallbacks', () => {
  assert.ok(files > 0);
  for (const rule of routes.slice(0, files)) {
    if (rule.src === '^/api/account$' && rule.dest && !rule.continue) continue;
    assert.equal(rule.continue, true, rule.src);
    assert.ok(rule.headers && !rule.dest && !rule.status);
  }
  const fallback = routes[files + 1];
  assert.equal(fallback.status, 404);
  assert.equal(fallback.dest, '/404.html');
  assert.ok(!fallback.continue);
  assert.equal(fallback.headers['X-Robots-Tag'], 'noindex');
  assert.equal(fallback.headers['Cache-Control'], 'no-store');
  const missing = new RegExp(fallback.src);
  for (const path of ['/missing/', '/guides/unknown/', '/promotion/launch.html', '/bad.js', '/apiculture/']) {
    assert.match(path, missing);
  }
  for (const path of ['/api', '/api/account', '/api/ws', '/api/unknown']) {
    assert.doesNotMatch(path, missing);
  }
  for (const path of ['/bundle/app.js', '/assets/cards/example.jpg']) {
    assert.match(responseHeaders(path)['Cache-Control'], /max-age=31536000, immutable/);
  }
  assert.equal(responseHeaders('/404.html')['X-Robots-Tag'], 'noindex');
});

test('titles, descriptions, social previews and structured data identify the visible page', () => {
  const titles = new Set(), descriptions = new Set(), covers = new Set();
  for (const path of pages) {
    const source = html(path);
    assert.equal(source.match(/<h1\b/g)?.length, 1, path);
    assert.equal(source.match(/<link rel="canonical"/g)?.length, 1, path);
    const canonical = find(source, /<link rel="canonical" href="([^"]+)"/);
    assert.equal(canonical, origin + path);
    assert.equal(meta(source, 'og:url'), canonical);
    assert.match(meta(source, 'robots'), /^index,follow\b/);
    const title = find(source, /<title>(.+?)<\/title>/);
    const description = meta(source, 'description');
    assert.match(title, /MTG Pod/);
    assert.ok(description.length > 70 && description.length < 185);
    titles.add(title);
    descriptions.add(description);
    const cover = meta(source, 'og:image');
    covers.add(cover);
    assert.equal(new URL(cover).origin, origin);
    assert.equal(meta(source, 'og:image:width'), '1200');
    assert.equal(meta(source, 'og:image:height'), '630');
    assert.equal(meta(source, 'twitter:image'), cover);
    assert.equal(meta(source, 'twitter:card'), 'summary_large_image');
    for (const attr of ['title', 'description', 'image:alt']) assert.equal(meta(source, 'og:'+attr), meta(source, 'twitter:'+attr));
    const jpg = readFileSync(new URL(new URL(cover).pathname.slice(1), root));
    assert.equal(jpg.readUInt16BE(0), 0xffd8);
    const sof = jpg.indexOf(Buffer.from([0xff, 0xc0]));
    assert.ok(sof >= 0, 'Expected a baseline JPEG');
    assert.deepEqual([jpg.readUInt16BE(sof+7), jpg.readUInt16BE(sof+5)], [1200,630]);
    const data = JSON.parse(find(source, /<script type="application\/ld\+json">([^<]+)<\/script>/));
    assert.equal(data['@context'], 'https://schema.org');
    const graph = data['@graph'];
    assert.equal(graph[0].url, canonical);
    if (path === '/') {
      assert.deepEqual(graph.map(item => item['@type']), ['WebSite','WebApplication']);
      assert.equal(graph[1].isAccessibleForFree, true);
    } else {
      assert.equal(graph[0].image, cover);
      const crumbs = graph.find(item => item['@type'] === 'BreadcrumbList').itemListElement;
      assert.deepEqual(crumbs.map(item => item.position), crumbs.map((_,i) => i+1));
      assert.equal(crumbs.at(-1).item, canonical);
    }
  }
  for (const items of [titles,descriptions,covers]) assert.equal(items.size, pages.length);
});

test('guides are reachable from the static home and use existing destinations and assets', () => {
  for (const source of [html('/'), read('src/modules/main.js')]) assert.match(source, /href="\.\/guides\/">Guides</);
  for (const path of guides) {
    if (path !== '/guides/') assert.ok(html('/guides/').includes(`href="${path}"`), path);
    const source = html(path);
    assert.doesNotMatch(source, /(?:src|poster)="(?:https?:|\/\/)|[?&](?:room|utm_\w+)=|<script[^>]+src="\/src\//);
    assert.match(source, /unofficial, free fan project/);
    for (const [,raw] of source.matchAll(/\b(?:src|href|poster)="([^"]+)"/g)) {
      const ref = new URL(raw.replaceAll('&amp;', '&'), origin + path);
      if (ref.origin !== origin) {
        assert.equal(ref.protocol, 'https:');
        continue;
      }
      const file = ref.pathname;
      if (file.endsWith('/')) {
        assert.ok(allPages.includes(file), `${path} → ${file}`);
        if (ref.hash) assert.ok(html(file).includes(`id="${ref.hash.slice(1)}"`), `${path} → ${raw}`);
      } else {
        assert.ok(existsSync(new URL(file.slice(1), root)), `${path} → ${raw}`);
      }
    }
    for (const [tag] of source.matchAll(/<img\b[^>]*>/g)) {
      assert.match(tag, / alt="/);
      assert.match(tag, / width="\d+"/);
      assert.match(tag, / height="\d+"/);
    }
  }
});

test('walkthroughs have a matching transcript and timed English captions, without autoplay', () => {
  const normalize = value => value.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const [path, stem, anchor] of [
    ['/guides/', 'tour', 'transcript'],
    ['/guides/', 'which-land', 'which-land-transcript'],
    ['/guides/', 'one-block', 'one-block-transcript'],
    ['/guides/how-to-play/', 'first-turn', 'transcript'],
    ['/guides/how-to-play/', 'commander-basics', 'rules-transcript'],
    ['/guides/play-with-friends/', 'play-with-friends', 'transcript'],
    ['/guides/import-deck/', 'import-deck', 'transcript'],
  ]) {
    const source = html(path);
    const movie = source.match(/<video\b[\s\S]+?<\/video>/g)?.find(tag => tag.includes(`src="/guides/media/${stem}.mp4"`));
    assert.ok(movie, `${path} should contain ${stem}`);
    assert.ok(source.includes(`href="/videos/${stem}/"`), 'link to the timestamped video page');
    assert.ok(source.includes(`<template>${movie}</template>`), 'load only after a player chooses the lesson');
    assert.ok(source.includes(`class="play-film" href="/guides/media/${stem}.mp4"`), 'provide a script-free link');
    assert.match(movie, /controls playsinline preload="none"/);
    assert.doesNotMatch(movie, /autoplay/);
    assert.ok(movie.includes(`srclang="en" src="/guides/media/${stem}.vtt" default`));
    const transcript = find(source, new RegExp(String.raw`id="${anchor}"[^>]*>\s*<summary>[^<]*</summary>([\s\S]+?)</details>`));
    const cues = read(`guides/media/${stem}.vtt`).split(/\r?\n\r?\n/);
    assert.equal(cues.shift(), 'WEBVTT');
    const words = [];
    let previous = '';
    for (const cue of cues.filter(item => item.trim())) {
      const [times,...text] = cue.split(/\r?\n/);
      const [start,end] = times.split(' --> ');
      assert.ok(start >= previous && end > start, `${stem} ${times}`);
      previous = end;
      words.push(...text);
    }
    assert.equal(normalize(words.join(' ')), normalize(transcript.replace(/<[^>]+>/g,'')));
    const video = readFileSync(new URL(`guides/media/${stem}.mp4`, root));
    assert.ok(video.indexOf('moov') > 0 && video.indexOf('moov') < video.indexOf('mdat'), 'Web video should start without a full download');
  }
});

test('the full sample matches the engine fixture, including its commander', () => {
  const source = html('/guides/import-deck/');
  const sample = find(source, /id="deck-text">([^<]+)<\/pre>/).replaceAll('&amp;', '&');
  const lines = value => value.trim().split(/\r?\n/);
  assert.deepEqual(lines(sample), lines(read('tests/fixtures/oracle-v6-dwynen-deck.txt')));
  const count = lines(sample).reduce((n,line) => n + Number(line.match(/^(\d+)\s+/)?.[1] || 0), 0);
  assert.equal(count, 100);
  assert.ok(lines(sample).includes('39 Forest'));
});

test('release packaging includes the learning library and keeps marketing files separate', () => {
  for (const file of ['scripts/build-web.mjs','scripts/package-public.mjs']) {
    const source = read(file);
    for (const item of ['guides','sitemap.xml','robots.txt','404.html']) assert.ok(source.includes(`'${item}'`));
    assert.doesNotMatch(source, /'promotion'/);
  }
  assert.match(read('.vercelignore'), /^promotion\/\r?$/m);
  const example = '<a href="./guides/">Hub</a><a href="/guides/import-deck/#sample">Deck</a><a href="/?open=solo">Play</a>';
  assert.equal(offlineGuideLinks(example), '<a href="./guides/index.html">Hub</a><a href="/guides/import-deck/index.html#sample">Deck</a><a href="/?open=solo">Play</a>');
});

test('both printable guides are readable PDFs linked from a public lesson', () => {
  for (const name of ['handbook','player-sheet']) {
    const file = 'guides/print/'+name+'.pdf';
    assert.equal(responseHeaders('/'+file)['X-Robots-Tag'], 'noindex');
    const bytes = readFileSync(new URL(file, root));
    assert.equal(bytes.toString('ascii',0,5), '%PDF-');
    assert.ok(bytes.subarray(-24).toString('ascii').includes('%%EOF'));
    assert.ok(html('/guides/').includes('href="/'+file+'" download'));
  }
  assert.match(html('/guides/how-to-play/'), /href="\/guides\/print\/player-sheet\.pdf" download/);
});

test('the creator kit distributes the current first-turn sheet', () => {
  const sheet = readFileSync(new URL('guides/print/player-sheet.pdf', root));
  const kit = readFileSync(new URL('press/mtg-pod-creator-kit.zip', root));
  // The kit generator writes a local header, filename and raw DEFLATE data
  // for each entry. Inspect only this checked-in asset, without extracting it.
  const name = 'teaching/first-turn.pdf';
  const entry = kit.indexOf(name);
  const header = entry - 30;
  assert.ok(header >= 0, 'Missing first-turn sheet');
  assert.equal(kit.readUInt32LE(header), 0x04034b50);
  assert.equal(kit.readUInt16LE(header + 8), 8);
  assert.equal(kit.readUInt16LE(header + 26), name.length);
  const start = entry + name.length + kit.readUInt16LE(header + 28);
  const end = start + kit.readUInt32LE(header + 18);
  const archived = inflateRawSync(kit.subarray(start, end), {maxOutputLength: 4 * 1024 * 1024});
  assert.ok(archived.equals(sheet), 'Rebuild the creator kit with the latest player-sheet.pdf');
});
