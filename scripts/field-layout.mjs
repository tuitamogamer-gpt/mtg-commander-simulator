export const origin = 'https://www.mtgpod.xyz';
export const escape = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;');
export const json = value => JSON.stringify(value).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
export const percent = value => Number((value*100).toFixed(1)) + '%';
export const href = (url, label, cls = '') => '<a' + (cls ? ' class="'+cls+'"' : '') + ' href="' + escape(url) + '">' + escape(label) + '</a>';
export const action = (url, label) => href(url, label + ' →', 'action');
export const photo = (src, alt, cls='', eager=false) => src ?
  '<img class="'+cls+'" src="' + escape(src) + '" alt="' + escape(alt) + '" decoding="async" ' + (eager ? 'fetchpriority="high"' : 'loading="lazy"') + '>' : '';
export const brand = '<a class="brand" href="/" aria-label="MTG Pod home"><img src="/assets/menu/pod-mark.svg" alt="" width="34" height="38"><span>MTG <i>Pod</i></span></a>';
const menu = [['decks','Decks'], ['compare','Compare'], ['tools','Tools'], ['learn','Learn'], ['videos','Videos'], ['challenges','Challenges']];
export const previewFile = path => '/assets/field/pages/'+path.slice(1,-1).replaceAll('/','--')+'.jpg';
export function layout({ path, title, description, body, crumb, section, kind = 'WebPage', pageData = {}, extra = [],
    cover = previewFile(path), coverAlt = title+' · MTG Pod', script = '', data, wide = false }) {
  const url = origin + path;
  const group = menu.find(([id]) => path.startsWith('/'+id+'/'));
  const nav = [['/', 'MTG Pod']];
  if (group && path !== '/'+group[0]+'/') nav.push(['/'+group[0]+'/', group[1]]);
  nav.push([path, crumb || title]);
  const structured = { '@context':'https://schema.org', '@graph':[
    { '@type':kind, '@id':url+'#page', url, name:title, description, inLanguage:'en',
      isPartOf:{ '@type':'WebSite', name:'MTG Pod', url:origin+'/' }, breadcrumb:{'@id':url+'#trail'}, ...pageData },
    { '@type':'BreadcrumbList', '@id':url+'#trail', itemListElement:nav.map(([p, name],i) => ({
      '@type':'ListItem', position:i+1, name, item:origin+p,
    })) }, ...extra,
  ]};
  const name = escape(title + ' | MTG Pod'), summary = escape(description);
  return `<!doctype html>
<html lang="en" id="top">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#080f1b">
<title>${name}</title>
<meta name="description" content="${summary}">
<meta name="robots" content="index,follow,max-image-preview:large,max-video-preview:-1">
<link rel="canonical" href="${url}">
<meta property="og:type" content="${kind === 'Article' ? 'article' : 'website'}">
<meta property="og:site_name" content="MTG Pod">
<meta property="og:title" content="${name}">
<meta property="og:description" content="${summary}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${origin+cover}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escape(coverAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${name}">
<meta name="twitter:description" content="${summary}">
<meta name="twitter:image" content="${origin+cover}">
<link rel="icon" href="/assets/menu/pod-mark.svg">
<link rel="stylesheet" href="/src/field/field.css">
<script type="application/ld+json">${json(structured)}</script>
<script type="module" src="/src/field/shell.js"></script>
${script ? '<script type="module" src="/src/field/'+script+'.js"></script>' : ''}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="mast"><div class="wrap">${brand}
<nav aria-label="Explore">${menu.map(([id,label]) => '<a href="/'+id+'/"'+(group?.[0] === id ? ' aria-current="'+(path === '/'+id+'/' ? 'page' : 'true')+'"' : '')+'>'+label+'</a>').join('')}</nav>
${action('/?open=solo','Play solo')}</div></header>
<main id="main" tabindex="-1" class="wrap${wide ? ' full' : ''}">
<nav class="crumb" aria-label="Breadcrumb">${nav.slice(0,-1).map(([p,n]) => href(p,n)).join(' <span>/</span> ')} <span>/</span> <span aria-current="page">${escape(crumb || title)}</span></nav>
${body}
</main>
<footer class="sitefoot"><div class="wrap">${brand}<nav aria-label="More from MTG Pod">${[['/guides/','How to play'],['/learn/glossary/','Rules glossary'],['/news/','What’s new'],['/roadmap/','Roadmap'],['/press/','Press kit'],['/privacy/','Privacy'],['#top','Back to top ↑']].map(x => href(...x)).join('')}</nav>
<p>MTG Pod is an unofficial, free fan project. Commander Simulator is unofficial Fan Content permitted under the <a href="https://company.wizards.com/en/legal/fancontentpolicy">Wizards Fan Content Policy</a>. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC. Card data and images via Scryfall.</p></div></footer>
${data ? '<script type="application/json" id="page-data">'+json(data)+'</script>' : ''}
</body>
</html>
`;
}

export function lesson({tag, title, intro, html, aside, foot}) {
  return `<article class="reading"><header><div class="eyebrow">${escape(tag)}</div><h1>${escape(title)}</h1><p class="lead">${escape(intro)}</p></header>
  <div class="columns"><div class="article-copy">${html}</div><aside>${aside || ''}</aside></div>
  ${foot || ''}</article>`;
}
export const rule = (label, title) => `<header class="rule"><span class="eyebrow">${escape(label)}</span><h2>${escape(title)}</h2></header>`;
export const links = (rows, title='Keep exploring') => '<section class="more"><h2>'+escape(title)+'</h2>' + rows.map(([url,label]) => href(url,label+' →')).join('')+'</section>';
export const cardTile = (card, note='', eager=false) => {
  const inside = photo(card.image,'','',eager) + '<b>'+escape(card.name)+'</b>' + (note ? '<small>'+escape(note)+'</small>' : '');
  return card.image ? '<a class="card" data-zoom href="'+escape(card.image)+'">'+inside+'</a>' : '<span class="card">'+inside+'</span>';
};
export function curve(stats) {
  const max = Math.max(1,...stats.curve);
  return `<div class="chart" role="list" aria-label="Nonland cards by mana value">${stats.curve.map((n,i) =>
    '<div role="listitem" aria-label="Mana value '+(i===7?'7 or more':i)+', '+n+' cards"><b>'+n+'</b><i style="height:'+Math.round(n*100/max)+'%"></i><span>'+(i===7?'7+':i)+'</span></div>').join('')}</div>`;
}
export function pipLine(identity) {
  const names = {W:'White',U:'Blue',B:'Black',R:'Red',G:'Green',C:'Colorless'};
  return '<span class="pips" aria-label="'+[...identity].map(c=>names[c]).join(', ')+'">'+[...identity].map(c => '<span class="pip '+c+'" title="'+names[c]+'">'+c+'</span>').join('')+'</span>';
}
export function deckTile(d, eager=false) {
  return `<a class="deck-tile" href="${d.url}">
${photo(d.art,'','',eager)}<span class="deck-caption"><small>${escape(d.meta.style)}</small><b>${escape(d.name)}</b><span>${escape(d.leaders.join(' + '))}</span></span>
<span class="tile-end">${pipLine(d.list.identity)}<small>${escape(d.guide.complexity)}</small></span></a>`;
}
export const mini = (url,title,note,thumb='') => `<a class="mini" href="${escape(url)}">${photo(thumb,'')}<span><b>${escape(title)}</b><span>${escape(note)}</span></span><i aria-hidden="true">↗</i></a>`;
