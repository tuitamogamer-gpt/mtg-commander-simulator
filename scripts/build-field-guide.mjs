// Build static, crawlable pages. Run with --check to detect stale pages, not
// to rewrite the source in CI. All URLs, examples and list data are local.
import { existsSync, readFileSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { fieldGuideData } from './field-guide-data.mjs';
import { deckHub, deckGuide, compareHub, comparePage, clientData } from './field-decks.mjs';
import { origin, escape as xml } from './field-layout.mjs';
import { filmPages, films } from './field-videos.mjs';
import { reportPage, resultsCSV } from './field-report.mjs';
import { conditions,limitNote,verifyStudy } from './field-study.mjs';
import { communityPages } from './field-community.mjs';
import { learnPages } from './field-learn.mjs';
import { toolPages } from './field-tools.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const check = process.argv.includes('--check');
const changed = [];
function emit(file, body) {
  const dest = join(root, file);
  const same = existsSync(dest) && readFileSync(dest,'utf8').replaceAll('\r\n','\n') === body;
  if (same) return;
  changed.push(file);
  if (!check) { mkdirSync(dirname(dest),{recursive:true}); writeFileSync(dest,body); }
}
const data = await fieldGuideData();
const saved = join(root,'scripts/field-sample.json');
data.sample = JSON.parse(readFileSync(saved));
const { decks,pairs } = data;
{
  const {sampleSize,n,excluded}=verifyStudy(data.sample,decks);
  emit('assets/field/benchmark.csv',resultsCSV(data.sample));
  emit('assets/field/benchmark.json',JSON.stringify({conditions,exclusions:limitNote,attempts:sampleSize,counted:n,excluded,pods:data.sample})+'\n');
}
const output = new Map();
function add(html) {
  const path = new URL(html.match(/rel="canonical" href="([^"]+)"/)[1]).pathname;
  assert.match(path,/^\/(?:[a-z0-9-]+\/)+$/);
  assert.ok(!output.has(path),path);
  assert.ok(!html.includes('undefined') && !html.includes('NaN'),path);
  // Optional watch and tool sections can leave indented empty lines.
  output.set(path,html.replace(/^[ \t]+$/gm,''));
}
add(deckHub(decks));
for (const d of decks) add(deckGuide(d,data));
add(compareHub(data));
filmPages(add);
toolPages(add,data);
learnPages(add,data);
add(reportPage(data.sample,decks));
communityPages(add,data);
for (const pair of pairs) add(comparePage(pair));
const {index,lists} = clientData(data);
emit('assets/field/index.json',JSON.stringify(index)+'\n');
emit('assets/field/lists.json',JSON.stringify(lists)+'\n');

const guides = readdirSync(join(root,'guides'),{recursive:true}).filter(p=>p.endsWith('index.html'))
  .map(p=>'/guides/'+p.replaceAll('\\','/').replace(/index\.html$/,'')).sort();
const pages = ['/', ...guides, ...output.keys()];
for (const [path,html] of output) emit(path.slice(1)+'index.html', html);
// Keep one URL per watch page. Position, transcript and game parameters
// are deliberately omitted from discovery. The original MP4 stays fetchable.
function videoMap(path) {
  const film = films.find(f=>f.path===path);
  if (!film) return '';
  const entries = {
    thumbnail_loc:origin+film.poster, title:film.title, description:film.description,
    content_loc:origin+film.source, duration:Math.round(film.duration),
  };
  return '\n    <video:video>\n'+Object.entries(entries).map(([key,value])=>
    '      <video:'+key+'>'+xml(value)+'</video:'+key+'>').join('\n')+'\n    </video:video>\n  ';
}
emit('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n'
  + pages.map(path=>'  <url><loc>'+origin+path+'</loc>'+videoMap(path)+'</url>').join('\n')+'\n</urlset>\n');
console.log(decks.length+' decks, '+pairs.length+' comparisons, '+pages.length+' sitemap entries. '+changed.length+' changes.');
if (check && changed.length) throw Error('Run node scripts/build-field-guide.mjs. Outdated: '+changed.slice(0,6).join(', '));
