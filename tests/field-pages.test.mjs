import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { films } from '../scripts/field-videos.mjs';
import { episodes } from '../scripts/field-clips.mjs';
import { origin, percent, escape as e } from '../scripts/field-layout.mjs';
import { statsForBatch, exclusionReason } from '../src/field/analysis.js';
import { conditions as studyConditions, limitNote, verifyStudy } from '../scripts/field-study.mjs';
import { reportPath, lengths, resultsCSV } from '../scripts/field-report.mjs';

const root = new URL('../',import.meta.url);
const file = path => new URL(path.replace(/^\//,''),root);
const read = path => readFileSync(file(path),'utf8');
const paths = Array.from(read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g), ([,s])=>{
  const u=new URL(s);
  assert.equal(s, origin+u.pathname);
  return u.pathname;
});
const pages = new Map(paths.map(path=>[path,read(path+'index.html')]));
const attr = (source,re) => source.match(re)?.[1];
const graph = html=>JSON.parse(attr(html,/<script type="application\/ld\+json">([^<]+)<\/script>/))['@graph'];
const index = JSON.parse(read('assets/field/index.json'));

test('the site map is a connected collection of unique, English, indexable pages',()=>{
  assert.equal(pages.size,235);
  assert.equal(paths.length,pages.size);
  const titles=new Set(),descriptions=new Set(),covers=new Set(),outgoing=new Map(),checked=new Set();
  const local=p=>{
    if(!checked.has(p))assert.ok(existsSync(file(p)),p);
    checked.add(p);
  };
  for(const [path,html] of pages){
    const title=attr(html,/<title>([^<]+)<\/title>/);
    const desc=attr(html,/<meta name="description" content="([^"]+)"/);
    const cover=attr(html,/property="og:image" content="([^"]+)"/);
    for (const [seen,value] of [[titles,title],[descriptions,desc],[covers,cover]]){
      assert.ok(value && !seen.has(value),path+' duplicate '+value);
      seen.add(value);
    }
    assert.match(html,/<html[^>]* lang="en"/);
    assert.equal(html.match(/<h1\b/g)?.length,1,path);
    assert.match(html,/<meta name="robots" content="index,follow/);
    assert.equal(attr(html,/rel="canonical" href="([^"]+)"/),origin+path);
    assert.equal(attr(html,/property="og:url" content="([^"]+)"/),origin+path);
    assert.equal(attr(html,/name="twitter:image" content="([^"]+)"/),cover);
    const image=new URL(cover);
    assert.equal(image.origin,origin);
    local(image.pathname);
    const bytes=readFileSync(file(image.pathname));
    const sof=bytes.indexOf(Buffer.from([255,192]));
    assert.ok(sof>=0,cover);
    assert.deepEqual([bytes.readUInt16BE(sof+7),bytes.readUInt16BE(sof+5)],[1200,630],path);
    const structured=graph(html);
    assert.equal(structured[0].url,origin+path);
    for(const article of structured.filter(o=>o['@type']==='Article')) assert.equal(article.image,cover,path);
    if(path!=='/' && !path.startsWith('/guides/')){
      const trail=structured.find(o=>o['@type']==='BreadcrumbList').itemListElement;
      assert.equal(trail.at(-1).item,origin+path);
      assert.deepEqual(trail.map(t=>t.position),trail.map((t,i)=>i+1));
      assert.ok(trail.every(t=>pages.has(new URL(t.item).pathname)));
      assert.ok(html.includes('class="skip"') && html.includes('id="main"'));
    }
    const links=new Set();
    for(const [,tag,raw] of html.matchAll(/<(a|link|script|img|video|source|track)\b[^>]*?\s(?:href|src)="([^"]+)"/gi)){
      const url=new URL(raw.replaceAll('&#39;',"'").replaceAll('&amp;','&'),origin+path);
      if(url.origin!==origin)continue;
      const p=url.pathname;
      if(p.endsWith('/')){
        assert.ok(pages.has(p),path+' → '+p);
        if(tag==='a'){
          links.add(p);
          if(url.hash && url.hash!=='#top')assert.ok(pages.get(p).includes('id="'+decodeURIComponent(url.hash.slice(1))+'"'),path+' → '+p+url.hash);
        }
      }else local(decodeURIComponent(p));
    }
    outgoing.set(path,links);
  }
  const depth=new Map([['/',0]]), incoming=new Map();
  for(const [link,hops] of depth)for(const p of outgoing.get(link)){
    if(!depth.has(p))depth.set(p,hops+1);
    if(link!==p)incoming.set(p,(incoming.get(p)||0)+1);
  }
  for(const path of paths){
    assert.ok(depth.get(path)<=3, 'Reach '+path+' within three links from the home page');
    assert.ok(incoming.get(path)>=2, 'Provide two different paths into '+path);
  }
});

test('every precon has a distinct plan, matching opening, trial, comparison and local decklist',()=>{
  assert.equal(index.length,180);
  const unique=new Set(),hands=new Set(),codes=new Set(),openings=new Set();
  for(const [i,d] of index.entries()){
    assert.equal(d.id,i);
    const html=pages.get('/decks/'+d.slug+'/');
    assert.ok(html,d.name);
    const paragraphs=[...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)]
      .map(m=>m[1].replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim().toLowerCase()).filter(Boolean);
    const opening=attr(html,/<p class="lead">([^<]+)<\/p>/);
    assert.ok(opening && !openings.has(opening),d.name+' needs a unique introduction');
    openings.add(opening);
    assert.equal(new Set(paragraphs).size,paragraphs.length,d.name+' repeats a paragraph');
    assert.ok(html.includes(e(d.plan))&&html.includes(e(d.mulligan)),d.name);
    assert.equal(d.hand.length,7);
    assert.equal(d.stats.size+d.leaders.length,100);
    assert.equal(d.stats.curve.reduce((a,b)=>a+b,0)+d.stats.lands,100);
    assert.equal(graph(html).find(obj=>obj['@type']==='Article').headline,d.name+' Precon Guide');
    assert.ok(html.includes('href="/?match='+d.code+'"'));
    assert.ok(html.includes('href="/?practice=turns&amp;trial='+e(encodeURIComponent(d.name))+'"'));
    assert.ok(html.includes('/compare/?a='+d.slug+'&amp;b='));
    assert.ok(html.includes('class="full-list"'));
    const hand=attr(html,/class="hand seven">([\s\S]*?)<\/div>/);
    assert.deepEqual([...hand.matchAll(/<b>(.*?)<\/b>/g)].map(m=>m[1]),d.hand.map(e),d.name);
    unique.add(d.plan);
    hands.add(d.hand.join('|'));
    codes.add(d.code);
  }
  assert.deepEqual([unique.size,hands.size,codes.size],[180,180,180]);
  assert.equal(paths.filter(p=>/^\/compare\/.+/.test(p)).length,10);
});

test('twelve video pages use the same transcript as their captions and provide playable next steps',()=>{
  assert.equal(films.length,12);
  assert.equal(episodes.length,5);
  const xml=read('sitemap.xml');
  assert.equal(xml.match(/<video:video>/g).length,films.length);
  for(const f of films) {
    const record=xml.split('<url>').find(chunk=>chunk.startsWith('<loc>'+origin+f.path+'</loc>'));
    for(const [key,value] of Object.entries({thumbnail_loc:origin+f.poster,title:f.title,description:f.description,
      content_loc:origin+f.source,duration:Math.round(f.duration)}))
      assert.ok(record?.includes('<video:'+key+'>'+e(value)+'</video:'+key+'>'),f.slug+' '+key);
    const html=pages.get(f.path), rows=graph(html), movie=rows.find(obj=>obj['@type']==='VideoObject');
    assert.equal(movie['@id'],rows[0].mainEntity['@id']);
    assert.equal(movie.url,origin+f.path);
    assert.deepEqual(movie.potentialAction,f.duration<30?undefined:{
      '@type':'SeekToAction', target:origin+f.path+'?t={seek_to_second_number}',
      'startOffset-input':'required name=seek_to_second_number'
    });
    assert.match(html,/<button id="share-moment"/);
    assert.equal(movie.contentUrl,origin+f.source);
    assert.equal(movie.thumbnailUrl[0],origin+f.poster);
    assert.ok(existsSync(file(f.poster)));
    assert.equal(movie.duration,'PT'+f.duration+'S');
    assert.equal(movie.transcript,f.cues.map(c=>c.text).join(' '));
    assert.ok(Number.isFinite(Date.parse(movie.uploadDate)));
    assert.equal(html.match(/<video\b/g)?.length,1);
    assert.ok(html.includes('src="'+f.track+'"'+(f.series?'':' default')+'>'));
    assert.equal(html.includes('Extra CC adds a separate English text track'),!!f.series);
    assert.ok(html.includes('href="'+e(f.url)+'"'));
    assert.equal(html.match(/<button data-seconds=/g).length,f.cues.length);
    for (const [i,cue] of f.cues.entries()){
      assert.ok(cue.start >= (f.cues[i-1]?.end||0)-0.001 && cue.end <= f.duration+0.05,f.slug);
      assert.ok(html.includes('<span>'+e(cue.text)+'</span>'));
    }
  }
});

test('all four seats in every published group can replay one seed or the complete fixed sample',()=>{
  const source=JSON.parse(read('scripts/field-sample.json'));
  const { conditions,exclusions,attempts,counted,excluded,pods }=JSON.parse(read('assets/field/benchmark.json'));
  assert.deepEqual(pods,source);
  assert.equal(conditions,studyConditions);
  assert.equal(exclusions,limitNote);
  assert.equal(pods.length,45);
  assert.equal(attempts,900);
  const seen=new Set(),all=[];
  const checkLink=(path,slugs,seed,games)=>{
    const u=new URL(path.replaceAll('&amp;','&'),origin);
    assert.equal(u.origin+u.pathname,origin+'/tools/benchmark/');
    assert.deepEqual([...u.searchParams.keys()],['deck','rival','second','third','games','seed']);
    assert.deepEqual([...u.searchParams.values()],[...slugs,String(games),String(seed)]);
  };
  for(const [i,pod] of pods.entries()){
    const decks=index.slice(i*4,(i+1)*4),slugs=decks.map(d=>d.slug);
    assert.deepEqual(pod.decks,decks.map(d=>d.name));
    assert.equal(pod.results.length,20);
    for(const [j,row] of pod.results.entries()){
      assert.equal(row.seed,450100+100*i+j);
      assert.ok(!seen.has(row.seed));
      seen.add(row.seed);
      all.push(row);
      assert.ok(row.error || row.winner===null || pod.decks.includes(row.winner));
    }
    let total=0;
    for(const d of decks){
      const sample=attr(pages.get('/decks/'+d.slug+'/'),/<section id="sample"[^>]*>([\s\S]*?)<\/section>/);
      assert.ok(sample,d.name);
      const stats=statsForBatch(pod.results,d.name);
      total+=stats.wins;
      assert.ok(sample.includes(stats.n?stats.wins+(stats.wins===1?' win':' wins')+' in '+stats.n+(stats.n===1?' decisive game':' decisive games'):'No decisive games'));
      if(stats.interval) assert.ok(sample.includes(stats.interval.map(percent).join(' to ')));
      const gameTable=attr(sample,/<table class="bench-games">([\s\S]*?)<\/table>/);
      const seatTable=attr(sample,/<table class="bench-seats">([\s\S]*?)<\/table>/);
      assert.equal(seatTable.match(/scope="row"/g)?.length,4);
      for(const seat of pod.decks)assert.ok(seatTable.includes(e(seat)));
      const links=Array.from(gameTable.matchAll(/<a href="([^"]+)">(\d+)<\/a><\/th><td>(.*?)<\/td><td>(.*?)<\/td><td>(.*?)<\/td>/g));
      assert.equal(links.length,20);
      for(const [j,[,path,label,winner,turns,status]] of links.entries()){
        const row=pod.results[j];
        checkLink(path,slugs,row.seed,1);
        assert.deepEqual([label,winner,turns,status],[String(row.seed),e(row.winner||'—'),String(row.turns||'—'),exclusionReason(row)||'Yes']);
      }
      checkLink(attr(sample,/<a href="([^"]+)">Load these 20 games<\/a>/),slugs,pod.results[0].seed,20);
      assert.ok(sample.includes('/learn/commander-simulator-with-ai-opponents/#method'));
    }
    assert.equal(total,statsForBatch(pod.results,pod.decks[0]).n);
  }
  const aggregate=statsForBatch(all,'');
  assert.deepEqual([seen.size,aggregate.n,aggregate.excluded],[attempts,counted,excluded]);
  const method=pages.get('/learn/commander-simulator-with-ai-opponents/');
  assert.ok(method.includes('id="method"') && method.includes('href="/assets/field/benchmark.json"'));
  assert.ok(method.includes(counted+' counted and '+excluded+' were excluded.'));
  const broken=structuredClone(pods);
  broken[0].results[1].seed=broken[0].results[0].seed;
  assert.throws(()=>verifyStudy(broken,index));
  const withExtra=structuredClone(pods);
  withExtra[1].results[1].extra='unapproved';
  assert.throws(()=>verifyStudy(withExtra,index));
});

test('the length report, CSV and JSON keep the same game records and cut points',()=>{
  assert.deepEqual(lengths([5,10,20,25].map(turns=>({turns,winner:'example'}))),{
    n:4,excluded:0,median:15,q1:5,q3:20,mean:15,bins:[3,1,0,0,0,0,0]
  });
  assert.deepEqual(lengths([{turns:200, winner:'A'},{turns:54,winner:null},{error:true}]),{
    n:0,excluded:3,median:null,q1:null,q3:null,mean:null,bins:[0,0,0,0,0,0,0]
  });
  const report=pages.get(reportPath), structured=graph(report);
  const dataset=structured.find(row=>row['@type']==='Dataset');
  assert.equal(dataset['@id'],structured[0].mainEntity['@id']);
  assert.equal(dataset.url,origin+reportPath);
  assert.equal(dataset.description.length>50,true);
  assert.deepEqual(dataset.distribution.map(file=>file.encodingFormat),['text/csv','application/json']);
  for(const f of dataset.distribution)assert.ok(report.includes('href="'+new URL(f.contentUrl).pathname+'"'));
  const {total, rows}=JSON.parse(attr(report,/<script type="application\/json" id="page-data">([^<]+)<\/script>/));
  const {pods}=JSON.parse(read('assets/field/benchmark.json'));
  const records=pods.flatMap(g=>g.results);
  assert.deepEqual(total,lengths(records));
  assert.equal(total.bins.reduce((n,x)=>n+x),total.n);
  assert.equal(rows.length,45);
  for (const [i,item] of rows.entries()){
    const {id,decks,url,...details}=item;
    assert.equal(id,i+1);
    assert.deepEqual(decks,pods[i].decks);
    assert.deepEqual(details,lengths(pods[i].results));
    assert.equal(new URL(url,origin).searchParams.get('seed'),String(450100+100*i));
  }
  const csv=read('assets/field/benchmark.csv').replaceAll('\r','');
  assert.equal(csv,resultsCSV(pods));
  const lines=csv.trim().split('\n');
  assert.equal(lines.length,901);
  assert.equal(lines[0],'pod,seed,deck_1,deck_2,deck_3,deck_4,winner,table_turns,counted,exclusion');
  assert.equal(lines.filter(line=>line.endsWith(',"yes",')).length,total.n);
  for(const [i,row] of records.entries())assert.ok(lines[i+1].startsWith((Math.floor(i/20)+1)+','+row.seed+','));
  assert.equal(report.match(/data-pod="/g).length,180);
  assert.equal(report.match(/class="length-track"/g).length,7);
  for(const d of index)assert.ok(pages.get('/decks/'+d.slug+'/').includes('href="'+reportPath+'?deck='+d.slug+'"'));
});
