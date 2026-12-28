import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import vm from 'node:vm';

const code = readFileSync(new URL('../src/modules/catalog-transfer.js', import.meta.url), 'utf8');
const batches = ['a', 'b', 'c', 'd', 'e'].map(id => [{
  id, cards: [{raw:{name:id + ' · Još jedna karta', oracle:'Text '.repeat(100)}, oracleId:'A' + id, semanticClass:'test'}]
}]);
const payloads = batches.map(rows => Buffer.from(JSON.stringify(rows)));
const manifest = {
  base:'https://example.invalid/game/bundle/catalog.js',
  packs:payloads.map((data, i) => ({path:i + '.json', bytes:data.length, ids:[batches[i][0].id], counts:[1]}))
};
function transfer({compressed=true} = {}) {
  const seen = [];
  const MTG = {registerOracleBatch:batch => seen.push(batch.id)};
  vm.runInNewContext(code, {MTG, performance, URL, AbortController, setTimeout, Blob, TextDecoder,
    DecompressionStream:compressed ? DecompressionStream : undefined});
  return {seen, ...MTG.CatalogTransfer};
}

test('compressed, HTTP-decoded and plain packs compile in manifest order after the last arrival', async () => {
  for (const compressed of [true, false]) {
    const {seen, download, compile} = transfer({compressed});
    let active = 0, peak = 0;
    const calls = [], arrivals = [], steps = [];
    const report = (...args) => steps.push(args.join(' '));
    const rows = await download(manifest, report, async url => {
      const i = Number(url.pathname.split('/').pop().split('.')[0]);
      assert.equal(url.href, new URL(i + '.json' + (compressed ? '.gz' : ''), manifest.base).href);
      calls.push(i);
      peak = Math.max(peak, ++active);
      if (!i) await new Promise(resolve => setTimeout(resolve, 15));
      arrivals.push(i);
      active--;
      return new Response(compressed && i % 2 ? gzipSync(payloads[i]) : payloads[i]);
    });
    assert.equal(peak <= 3, true);
    assert.deepEqual(calls, [0,1,2,3,4]);
    assert.notEqual(arrivals[0], 0);
    assert.deepEqual(seen, []);
    assert.equal(rows[2].cards[0].raw.name, batches[2][0].cards[0].raw.name);
    await compile(rows, report);
    assert.deepEqual(seen, ['a','b','c','d','e']);
    assert.deepEqual(steps.slice(0,6), [0,1,2,3,4,5].map(i=>'download '+i+' 5'));
    assert.equal(steps.at(-1), 'rules 5 5');
  }
});

test('a server missing the compressed representation can return the same plain file', async () => {
  const {download} = transfer();
  const urls = [];
  const rows = await download({...manifest, packs:manifest.packs.slice(0,1)}, () => {}, async url => {
    urls.push(url.pathname);
    return url.href.endsWith('.gz') ? new Response(null, {status:404}) : new Response(payloads[0]);
  });
  assert.equal(rows[0].id, 'a');
  assert.deepEqual(urls, ['/game/bundle/0.json.gz', '/game/bundle/0.json']);
});

test('an interrupted transfer aborts outstanding requests and never registers a partial set', async () => {
  for (const damaged of [null, Buffer.from(''), payloads[0].subarray(0, -2), gzipSync(payloads[1]),
    gzipSync(Buffer.from('x'.repeat(8000))), gzipSync(payloads[0]).subarray(0,-2),
    Buffer.from(payloads[0].toString().replace('semanticClass', 'missingClass_'))]) {
    const {download, seen, compile} = transfer();
    let aborted = 0;
    const request = (url, {signal}) => {
      if (url.pathname.includes('/0.')) return new Response(damaged, {status:damaged ? 200 : 503});
      return new Promise((resolve, reject) => signal.addEventListener('abort', () => {
        aborted++;
        reject(signal.reason);
      }, {once:true}));
    };
    await assert.rejects(download(manifest, () => {}, request), {catalogRetry:true});
    assert.equal(aborted, 2);
    assert.deepEqual(seen, []);
    const rows = await download(manifest, () => {}, url => new Response(payloads[Number(url.pathname.split('/').pop()[0])]));
    await compile(rows, () => {});
    assert.deepEqual(seen, ['a','b','c','d','e']);
  }
});
