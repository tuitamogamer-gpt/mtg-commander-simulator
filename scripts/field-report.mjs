import { exclusionReason } from '../src/field/analysis.js';
import { layout, origin, href, links, escape as e, percent, rule, previewFile } from './field-layout.mjs';
import { conditions, limitNote, tableLink, verifyStudy } from './field-study.mjs';

export const reportPath='/learn/commander-game-length/';
const files=[['benchmark.csv','text/csv'],['benchmark.json','application/json']];
const bins=[[1,20],[21,30],[31,40],[41,50],[51,60],[61,80],[81,199]];
const number=n=>Number(n.toFixed(1));
const ok=r=>!exclusionReason(r);

// Nearest-rank quartiles keep each cut point an actual game. Use the usual
// midpoint for the median when there is an even number of observations.
export function lengths(rows) {
  const turns=rows.filter(ok).map(r=>r.turns).sort((a,b)=>a-b);
  const n=turns.length, i=Math.floor(n/2);
  return {
    n, excluded:rows.length-n,
    median:n?(turns[i]+turns[n-1-i])/2:null,
    q1:n?turns[Math.ceil(n/4)-1]:null, q3:n?turns[Math.ceil(3*n/4)-1]:null,
    mean:n?number(turns.reduce((a,b)=>a+b,0)/n):null,
    bins:bins.map(([lo,hi])=>turns.filter(turn=>turn>=lo && turn<=hi).length)
  };
}

function csvCell(value) {
  if (value==null) return '';
  if (typeof value==='number')return String(value);
  if (/^\s*[-+=@]/.test(value))throw Error('Unexpected spreadsheet formula in game records');
  return '"'+value.replaceAll('"','""')+'"';
}
export function resultsCSV(pods) {
  const rows=['pod,seed,deck_1,deck_2,deck_3,deck_4,winner,table_turns,counted,exclusion'];
  for (const [i,pod] of pods.entries()) {
    for (const row of pod.results) rows.push([i+1,row.seed,...pod.decks,row.winner,row.turns,
      ok(row)?'yes':'no',exclusionReason(row)].map(csvCell).join(','));
  }
  return rows.join('\n')+'\n';
}

function rangeExample(pods,decks) {
  // Select one group deliberately. Do not describe an extreme as typical.
  const pairs=pods.map((group,i)=>{
    const results=group.results.filter(ok).sort((a,b)=>a.turns-b.turns || a.seed-b.seed);
    return {group,id:i+1,first:results[0],last:results.at(-1),spread:results.length>1?results.at(-1).turns-results[0].turns:-1};
  });
  const {id,group,first,last,spread}=pairs.sort((a,b)=>b.spread-a.spread || a.id-b.id)[0];
  if (spread<=0)return '';
  const game=(row,label)=>`<div><span class="eyebrow">${label}</span>
    <h3>${row.turns} table turns</h3><p>${href(tableLink(group,decks,row),'Try seed '+row.seed+' →')}</p></div>`;
  return `<section class="report-example">${rule('Two seeds / Pod '+id,'Same four decks, '+spread+' turns apart')}
    <p>${group.decks.map(name=>href(decks.find(d=>d.name===name).url+'#sample',name)).join(' · ')}</p>
    <p>We chose the lineup with the widest gap between its shortest and longest counted games. This is an extreme example. Changing the seed can change who starts, what each deck draws and the choices the bots face.</p>
    <div class="split">${game(first,'Shortest in this pod')}${game(last,'Longest in this pod')}</div>
    <p class="note">Both links open the settings first. Select Start simulation to run a game. The deck guides show the recorded winners.</p></section>`;
}

export function reportPage(pods,decks) {
  const {sampleSize}=verifyStudy(pods,decks);
  const total=lengths(pods.flatMap(g=>g.results));
  if (!total.n)throw Error('Game length needs at least one counted game.');
  const rows=pods.map((g,i)=>({...lengths(g.results),id:i+1,decks:g.decks,url:tableLink(g,decks)}));
  const title='How Long Is a Commander Game Against AI?';
  const description=`The median was ${total.median} table turns across ${total.n} decisive games. Explore ${sampleSize} seeded Commander simulations, filter by deck and download every result.`;
  const url=origin+reportPath;
  const dataset={
    '@type':'Dataset','@id':url+'#data',url,name:'MTG Pod four-player Commander simulations',
    description:`${sampleSize} attempts in 45 groups of four decks. Each group plays 20 seeds. ${conditions} ${limitNote} All attempted games are included in the download.`,
    creator:{'@type':'Organization',name:'MTG Pod',url:origin+'/'},
    image:origin+previewFile(reportPath),
    measurementTechnique:conditions,
    variableMeasured:['Winner','Table turns','Exclusion reason'],
    distribution:files.map(([file,encodingFormat])=>({'@type':'DataDownload',encodingFormat,contentUrl:origin+'/assets/field/'+file})),
  };
  const peak=total.bins.indexOf(Math.max(...total.bins));
  const options=[...decks].sort((a,b)=>a.name.localeCompare(b.name,'en')).map(d=>
    `<option value="${d.slug}" data-pod="${d.replay}">${e(d.name)}</option>`).join('');
  const chart=total.bins.map((n,i)=>`<li><span>${bins[i].join('–')}</span>
    <span class="length-track" aria-hidden="true"><i style="width:${percent(n/total.n)}"></i></span>
    <span class="bin-count">${n}</span><span class="bin-share">${percent(n/total.n)}</span></li>`).join('');
  return layout({path:reportPath,title,description,crumb:'Game length',script:'report',
    pageData:{mainEntity:{'@id':dataset['@id']}},extra:[dataset],data:{total,rows},
    body:`<article class="length-report"><header class="intro">
      <span class="eyebrow">MTG Pod research / ${sampleSize} simulations</span><h1>How long is a Commander game <em>against AI?</em></h1>
      <p class="lead">The median was <strong>${total.median} table turns</strong> across ${total.n} counted games. The middle half ran from ${total.q1} to ${total.q3} turns. One table turn belongs to one player.</p>
      <p>Four bots play without waiting for a human. The turn counts describe the pace of these games. They cannot tell you how many minutes to set aside for your playgroup.</p></header>
      <section class="length-card" aria-labelledby="distribution">
        <div class="length-head"><h2 id="distribution">Game length by lineup</h2>
        <label for="choose-group">Find a deck’s group<select id="choose-group"><option value="">All 45 pods</option>${options}</select></label></div>
        <p id="group-label" role="status">All 45 pods · ${total.n} games counted · ${total.excluded} excluded</p>
        <div class="length-metrics"><div>Median<b data-stat="median">${total.median}</b></div><div>Middle 50%<b data-stat="middle">${total.q1}–${total.q3}</b></div><div>Mean<b data-stat="mean">${total.mean}</b></div></div>
        <div class="length-key"><span>Turns</span><span>Share of counted games</span><span>Games</span><span>%</span></div>
        <ul id="lengths">${chart}</ul>
        <p id="lineup"></p><div id="group-actions" class="actions" hidden><a class="action" id="go-sample">See the 20 results →</a><a id="go-batch">Load this lineup</a>
        <button id="share-group">Copy group link</button><button id="reset-group">Show all</button></div>
        <div class="actions"><button id="save-chart">Save chart (PNG)</button><a href="#data">Get the data ↓</a></div>
        <p role="status" id="report-message"></p>
      </section>
      <section><h2>What to watch for</h2>
      <p>Across all groups, the most common interval in the chart was ${bins[peak].join('–')} turns. It held ${total.bins[peak]} games, or ${percent(total.bins[peak]/total.n)} of the counted results. The bands have different widths. The numbers show how many games fell inside each band.</p>
      <p>To test a change to your deck, keep the opponents and starting seed fixed. Compare when you cast your commander, when you had an answer ready and who won. Finishing sooner can also mean losing sooner.</p></section>
      ${rangeExample(pods,decks)}
      <section id="data"><h2>Download the game records</h2>
      <p>Each row includes the four lists in setup order, the game seed, the outcome and the turn count when available. The CSV marks exclusions. The JSON keeps the original groups and engine flags.</p>
      <div class="actions">${files.map(([file,format])=>'<a download href="/assets/field/'+file+'">Download '+format.split('/')[1].toUpperCase()+' ↓</a>').join('')}</div>
      <h3>How we counted</h3><p>We split 180 decks into 45 fixed lineups in catalog order. Each ran for 20 seeds. ${conditions} ${limitNote} We excluded ${total.excluded} of ${sampleSize} attempts.</p>
      <p>The median uses the middle value, or the average of the two middle values. The quartiles use the nearest rank. The results describe this set of opponents, decklists and engine behavior. Decks in different groups faced different opponents.</p>
      <p>${href('/learn/commander-simulator-with-ai-opponents/#method','See the seed formula and reproduction steps →')}</p></section>
      ${links([['/tools/benchmark/','Run your own test'],['/decks/','Browse every precon'],['/videos/ai-vs-ai/','Watch a match']])}
    </article>`});
}
