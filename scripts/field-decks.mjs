import { escape as e, percent, href, action, photo, layout, rule, links, cardTile, curve, pipLine, deckTile, mini, origin } from './field-layout.mjs';
import { printingFix, variant } from '../src/field/swaps.js';
import { statsForBatch } from '../src/field/analysis.js';
import { benchTables } from '../src/field/bench-report.js';
import { tableLink } from './field-study.mjs';
import { pilotIntros } from './field-intros.mjs';

export const simpleNames = d => d.leaders.join(' + ');
export const choose = (decks, selected) => [...decks].sort((a,b) => a.name.localeCompare(b.name,'en')).map(d =>
  '<option value="'+d.slug+'"'+(d.slug===selected?' selected':'')+'>'+e(d.name)+'</option>').join('');
export const colors = {W:'White', U:'Blue', B:'Black', R:'Red', G:'Green', C:'Colorless'};
export const mission = ({ goal, opponent, kind }) => ({
  creatures:'End your turn with at least '+goal+' creatures under your control.',
  lands:'Finish with at least '+goal+' lands under your control.',
  commander:'Deal at least '+goal+' total commander damage to '+opponent+' with one commander, or eliminate that opponent.',
  life:'Finish with at least '+goal+' life.',
  eliminate:'Knock '+opponent+' out of the game this turn.',
  pressure:'Get '+opponent+' down to '+goal+' life or less.',
})[kind];
export function listText(d) {
  const qty = new Map();
  for (const c of d.list.library) qty.set(c.name, (qty.get(c.name)||0)+1);
  return 'Commander\n'+d.leaders.map(c=>'1 '+c).join('\n')+'\n\nDeck\n'+[...qty].map(([name,n]) => n+' '+name).join('\n');
}
const pickers = `<form role="search" class="filters" data-filters>
<label class="search">Find a deck<input type="search" id="find" autocomplete="off" placeholder="Deck, commander, set or strategy"></label>
<label>Color<select name="color"><option value="">Any color</option>${Object.entries(colors).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label>
<label>Experience<select name="level"><option value="">Any level</option><option>Approachable</option><option>Intermediate</option><option>Advanced</option></select></label>
<button type="reset" class="ghost">Reset</button></form>`;

export function deckHub(decks) {
  const sorted = [...decks].sort((a,b)=>a.name.localeCompare(b.name,'en'));
  return layout({ path:'/decks/', title:'180 Commander Precon Guides, Decklists & Opening Hands', crumb:'Deck guides',
    description:'Browse 180 Commander decks by color, strategy or experience. Check each mana curve, inspect the full list and play its exact opening hand in MTG Pod.',
    kind:'CollectionPage', body:`
<header class="intro"><span class="eyebrow">Commander / The collection</span><h1>Find your next <em>deck</em></h1>
<p class="lead">Pick a plan you like, see the opening seven and play the same hand against three AI opponents.</p>
<div class="actions">${action('/learn/best-commander-precons-for-beginners/','Help me choose')}${href('/compare/','Compare two decks →')}</div></header>
${pickers}
<div class="countline"><strong role="status" data-count>180 decks</strong><span>Sorted by deck name</span></div>
<ul class="tile-grid" data-deck-grid>${sorted.map((d,i) => `<li data-search="${e([d.name, simpleNames(d), d.meta.style, d.meta.set, d.guide.pace, d.guide.theme].join(' '))}" data-colors="${d.list.identity}" data-level="${e(d.guide.complexity)}">${deckTile(d,i<4)}</li>`).join('\n')}</ul>
<p data-empty hidden>No deck matches these filters. Try a shorter name or reset the filters.</p>` });
}
function roles(d) {
  const rows = [
    ['ramp','Ramp', 'Mana sources and land acceleration'],
    ['draw','Draw', 'Effects with explicit card draw'],
    ['answers','Answers', 'Potential interaction, including some conditional effects'],
  ];
  return rows.map(([id,label,explain]) => {
    const found = [...new Set(d.list.library.filter(c=>c.flags.includes(id)).map(c=>c.name))];
    return `<details><summary>${label} · ${d.stats.counts[id]}</summary><p>${explain}.</p><p>${e(found.join(' · ') || 'No matches in this scan.')}</p></details>`;
  }).join('');
}
function matches(d, sample, decks) {
  if (!sample) return '';
  const group = sample[d.replay-1];
  if (!group.decks.includes(d.name)) throw Error('Benchmark pod drift for '+d.name);
  const s = statsForBatch(group.results,d.name);
  const { html } = benchTables(group.results,group.decks,{
    escape:e, seedLink:row=>href(tableLink(group,decks,row),row.seed),
    deckLink:name=>name===d.name ? e(name) : href(decks.find(item=>item.name===name).url,name),
  });
  return `<section id="sample" class="text-block">
${rule('AI vs AI / Pod '+d.replay,'What happened in testing')}
<p>${s.n ? '<strong>'+s.wins+(s.wins===1?' win':' wins')+' in '+s.n+(s.n===1?' decisive game':' decisive games')+' ('+percent(s.rate)+').</strong> Average length was '+s.turns.toFixed(1)+' table turns.' : 'No decisive games in this sample.'}
Opponents were ${e(group.decks.filter(n=>n!==d.name).join(', '))}. ${s.excluded ? s.excluded+(s.excluded===1?' attempt excluded.':' attempts excluded.') : 'All '+group.results.length+' games counted.'}</p>
<p>${s.interval?'95% Wilson interval for this lineup · '+s.interval.map(percent).join(' to ')+'. ':''}Four balanced bots on Normal. The opponents stay the same and turn order varies. Seeds ${group.results[0].seed}–${group.results.at(-1).seed}.</p>
<details class="sample-results"><summary>See all 20 results</summary>
<p>Each seed opens one game in Deck Benchmark. Choose Start simulation to run it on your device.</p>
${html}</details>
<p class="note">This sample describes one matchup. Load the same settings or change one opponent for a new test. Running all 20 games may take a while.</p>
<div class="actions">${href(tableLink(group,decks),'Load these 20 games')}${href('/learn/commander-game-length/?deck='+d.slug,'See the turn distribution')}${href('/learn/commander-simulator-with-ai-opponents/#method','Method and results file')}</div></section>`;
}
export function deckGuide(d, { decks, pairs, cards, sample }) {
  const { name, guide:g, stats:s, meta:m, study, list, slug } = d;
  const correction = printingFix(list);
  const related = pairs.filter(pair => pair.a===d || pair.b===d);
  const neighbors = decks.filter(other => other !== d).map(other => ({
    other, score:Number(other.guide.route===g.route)*4 + Number(other.meta.set===m.set)*2 + Number(other.list.identity===list.identity)*3
      + Number(other.guide.complexity===g.complexity) - Math.abs(other.stats.avg-s.avg)/3,
  })).sort((a,b)=>b.score-a.score).slice(0,2).map(row=>row.other);
  const table = d.code.split('.').slice(4).map(i => decks[Number(i)].name);
  const intro = 'Pilot '+name+' with '+simpleNames(d)+'. ';
  const description = intro + (intro.length>76
    ? 'Study the mana curve and play the opening seven against AI.'
    : 'Check '+s.lands+' lands, key cards and mulligans. Play the opening hand against three AI opponents.');
  const title = name.length>42 ? name+' Guide' : name+' Precon Guide'+(name.length<=23?' – Strategy & Mulligans':'');
  const example = d.index===31 ? 'Lead with Mountain or Forest. Either can pay for Sol Ring, which can then pay for Arcane Signet. Cinder Glade enters tapped here.' : study.reasons[1];
  return layout({ path:d.url, title, crumb:name,
    description, kind:'WebPage', cover:'/assets/field/shares/'+slug+'.jpg', coverAlt:name+' · MTG Pod deck guide',
    pageData:{ about:{'@type':'Thing',name}, mainEntity:{'@id':origin+d.url+'#guide'} },
    extra:[{'@type':'Article','@id':origin+d.url+'#guide', headline:name+' Precon Guide', articleSection:'Commander deck guides',
      author:{'@type':'Organization',name:'MTG Pod',url:origin+'/'}, mainEntityOfPage:origin+d.url, description, image:origin+'/assets/field/shares/'+slug+'.jpg'}],
    body:`<article>
<header class="deck-hero"><div class="deck-copy"><div class="eyebrow">${e(m.set)} · ${e(g.complexity)}</div>
<h1>${e(name)}</h1><div class="leader">${pipLine(list.identity)} <b>${e(simpleNames(d))}</b></div>
<p class="lead">${e(pilotIntros[slug] || g.theme)}</p>
<div class="actions">${action(d.play,'Play this hand')}${href('/tools/?deck='+slug,'Open Deck Doctor','ghost')}</div>
<p class="note">Preview opens before play. Choose Play without saving to keep your autosave.</p></div>
<div class="hero-art">${photo(d.art,'','',true)}<span>${e(m.style)}</span></div></header>
<nav class="jump" aria-label="In this deck guide">${[['plan','Strategy'],['opening','Opening hand'],['curve','Mana curve'],['keys','Key cards'],['list','Full list'],...(sample?[['sample','20 test games']]:[]),['practice','Practice']].map(([hash,label])=>href('#'+hash,label)).join('')}</nav>
<section id="plan" class="text-block">${rule('Pilot guide','How to play '+name)}
<p class="lead">${e(g.plan)}</p>
<ol class="route">${d.route.map((step,i) => `<li><small>0${i+1} / ${e(step.label)}</small><h3>${e(step.title)}</h3><p>${e(step.text)}</p></li>`).join('')}</ol>
<p class="callout"><b>Watch for this</b> ${e(g.tip)}</p></section>
<section id="opening" class="text-block">${rule('Mulligan practice','Would you keep this hand?')}
<p>${e(g.mulligan)}</p>
<div class="hand seven">${d.hand.map(n=>cardTile(cards.get(n))).join('')}</div>
<details class="explain"><summary>Check the hand</summary><p><b>${e(study.advice)}.</b> ${e(study.reasons[0])} ${e(example)} ${e(d.index===31?'':study.reasons[2]||'')}</p>
<p class="note">The estimate uses front-face lands and fixed mana symbols. Check color restrictions and alternate costs separately.</p></details>
<p class="note">A selected example on Easy against ${e(table.join(', '))}. Changing a seat or shuffling the rivals can change this hand.</p>
<div class="actions">${action(d.play,'Try these seven')}${href('/tools/mulligan-trainer/?deck='+slug,'Practice another hand →')}</div></section>
<section id="curve" class="split text-block"><div>${rule('100 cards','Mana curve')}
<p>${s.lands} lands and ${s.spells} spells. Average mana value is ${s.avg.toFixed(2)} across nonlands, including the command zone.</p>
${curve(s)}<p class="note">Horizontal axis shows mana value. Seven and higher share the last column. X counts as zero.</p>
</div><div class="odds"><h3>Opening seven</h3><p>${s.size} cards after setting aside ${d.leaders.length===1?'the commander':'both commanders'}.</p>
${s.odds.map((p,i) => `<div><span>${['0–1 land','2–4 lands','5–7 lands'][i]}</span><b>${percent(p)}</b></div>`).join('')}
<p class="note">A random seven, before mulligans. Counts use front faces only.</p>${href('/tools/mana-base-calculator/?deck='+slug,'Change the land count →')}</div></section>
<section id="keys" class="split text-block"><div>${rule('Core strategy','Three key cards')}<div class="hand three">${d.keys.map(c=>cardTile(c)).join('')}</div></div>
<div><h3>What the list can do</h3><p class="note">Text-based signals outside the command zone. Some cards serve several roles. Read each effect before relying on it.</p>${roles(d)}</div></section>
<section id="list"><details class="full-list"><summary>Full decklist · 100 cards</summary>
${correction ? '<p class="callout"><b>Printing correction</b> '+e(correction.why)+' '+href('https://magic.wizards.com/en/news/feature/kamigawa-neon-dynasty-commander-decklists-2022-02-07','Read the Wizards note')+'</p>' : ''}
<div class="actions"><button type="button" class="ghost" data-copy-list>${correction?'Copy corrected decklist':'Copy decklist'}</button><span role="status"></span></div>
<pre>${e(correction ? variant(list,correction) : listText(d))}</pre>
${correction?'<details><summary>Original simulator list</summary><pre>'+e(listText(d))+'</pre></details>':''}</details></section>
${matches(d,sample,decks)}
<section class="split text-block" id="practice"><div>${rule('One turn / One objective','Turn '+d.trial.turn+' challenge')}
<p>${e(mission(d.trial))} Survive through the end of the turn. This practice board leaves your Solo save alone.</p>
${action(d.challenge,'Play the challenge')}</div>
<div><h3>Compare and practice</h3>
${related.map(p => mini(p.url, p.a.name+' vs '+p.b.name, p.question)).join('')}
${mini('/compare/?a='+slug+'&b='+neighbors[0].slug,'Compare lists','See the curve, opening odds and shared cards.')}
${mini('/tools/benchmark/?deck='+slug,'Run a benchmark','Choose three opponents and watch the bot results.')}</div></section>
${links(neighbors.map(n=>[n.url,n.name]).concat([['/decks/','All 180 decks']]),'Other decks to try')}</article>` });
}

function column(d, i) {
  return `<article class="side"><a href="${d.url}">${photo(d.art,d.name+' deck guide','',true)}</a>
    <div><span class="eyebrow">Seat ${i} · ${e(d.guide.complexity)}</span><h2>${href(d.url,d.name)}</h2>
    <b>${e(simpleNames(d))}</b><p>${e(d.guide.plan)}</p>
    <h3>Look for this opener</h3><p>${e(d.guide.mulligan)}</p>
    ${curve(d.stats)}<p class="note">Mana value of nonlands, including the command zone.</p>
    ${action(d.play,'Play this deck')}</div></article>`;
}
function table(left,right) {
  return `<div class="scroller"><table><caption>Deck construction and opening odds</caption><thead><tr><th scope="col">Metric</th><th scope="col">${e(left.name)}</th><th scope="col">${e(right.name)}</th></tr></thead>
    <tbody>${[['Colors',d=>pipLine(d.list.identity)],['Lands',d=>d.stats.lands],['Avg. spell value',d=>d.stats.avg.toFixed(2)],
    ['Early non-X spells',d=>d.stats.early],['2–4 lands in seven',d=>percent(d.stats.odds[1])],
    ['Ramp signals',d=>d.stats.counts.ramp],['Draw signals',d=>d.stats.counts.draw],['Answer signals',d=>d.stats.counts.answers]]
    .map(([k,f])=>'<tr><th scope="row">'+k+'</th><td>'+f(left)+'</td><td>'+f(right)+'</td></tr>').join('')}</tbody></table></div>`;
}
export function comparePage({a,b,question,task,url}) {
  const name = a.name+' vs '+b.name;
  const shared = [...new Set(a.list.library.filter(c=>c.mv!==null && b.list.library.includes(c)).map(c=>c.name))];
  const matchup = '/?match=1.1.' + (24300+a.index*180+b.index) + '.' + a.index + '.' + b.index;
  return layout({ path:url, title:name+(name.length<38?' – Precon Comparison':''), crumb:name, description:question+' Compare '+name+' by opening hand, strategy and mana curve. Try either deck.',
    body:`<header class="intro"><span class="eyebrow">Commander / Head to head</span><h1>${e(name)}</h1><p class="lead">${e(question)}</p>
    <div class="actions">${action(matchup,'Try this matchup')}${href('/compare/?a='+a.slug+'&b='+b.slug,'Change decks →')}</div></header>
    <div class="split sides">${column(a,1)}${column(b,2)}</div>
    ${table(a,b)}
    <p class="note">Early spells have a printed mana value of two or less, excluding X spells and commanders. Role counts use rules text, may overlap and can include conditional effects.</p>
    <section class="text-block"><h2>What carries over?</h2><p>${shared.length ? 'Both libraries run '+shared.length+' of the same nonland card names.' : 'The two libraries have no nonland names in common.'}</p>
    ${shared.length ? '<p>'+e(shared.join(' · '))+'</p>':''}
    <div class="callout"><b>Try this test</b> ${e(task)}</div></section>
    ${links([[a.url,a.name+' guide'],[b.url,b.name+' guide'],['/tools/benchmark/?deck='+a.slug+'&rival='+b.slug,'Test a four-player table']])}` });
}

export function compareHub({pairs,decks}) {
  return layout({path:'/compare/', title:'Compare Commander Precons Side by Side', crumb:'Compare decks', kind:'CollectionPage',
    description:'Compare mana curves, shared cards, opening hands and game plans for any two of the 180 Commander precons in MTG Pod.',
    script:'compare',body:`<header class="intro"><span class="eyebrow">Deck library</span><h1>Compare two <em>decks</em></h1>
    <p class="lead">Start with a question about the first turns. Pick two decks, compare their numbers, then take a seat.</p></header>
    <form id="compare" class="filters"><label>First deck<select name="a">${choose(decks,decks[31].slug)}</select></label>
    <label>Second deck<select name="b">${choose(decks,decks[28].slug)}</select></label><button class="action">Compare →</button></form>
    <p role="status" id="compare-note"></p><div id="comparison"></div>
    <noscript>Open any of the comparisons below. Enable JavaScript to choose your own pair.</noscript>
    ${rule('Ten matchups','Questions to take to the table')}<div class="link-grid">${pairs.map(p=>mini(p.url, p.a.name+' vs '+p.b.name,p.question,p.a.art)).join('')}</div>` });
}

export function clientData({decks,cards}) {
  const index = decks.map(d => ({ id:d.index, slug:d.slug, name:d.name, leaders:d.leaders, identity:d.list.identity, art:d.art, code:d.code,
    plan:d.guide.plan, keys:d.keys.map(c=>c.name), mulligan:d.guide.mulligan, level:d.guide.complexity, trial:d.trial, hand:d.hand,
    stats: { avg:+d.stats.avg.toFixed(2), lands:d.stats.lands, early:d.stats.early, sources:d.stats.sourceCounts, counts:d.stats.counts, curve:d.stats.curve,
      opening:+(d.stats.odds[1]*100).toFixed(1), size:d.stats.size } }));
  const values = [...cards.values()], ids = new Map(values.map((card,i)=>[card,i]));
  const lists = decks.map(d=>({ slug:d.slug, leaders:d.leaders.map(c=>ids.get(cards.get(c))), library:d.list.library.map(c=>ids.get(c)) }));
  return {index, lists:{cards:values,lists}};
}
