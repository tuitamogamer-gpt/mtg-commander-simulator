import { readFileSync } from 'node:fs';
import { episodes } from './field-clips.mjs';
import { origin, escape as e, href, action, photo, layout, links } from './field-layout.mjs';

// Timestamp of the first public deployment of the captioned guide films.
const uploaded = '2026-12-28T20:18:26Z';
const opener = '/?match=1.0.1509.31.28.29.32';
const clips = [
  ['tour',41.8,'Play Commander Online With AI Opponents','Take a seat, meet three AI opponents and see how to test a Commander deck before game night.','commander-vs-ai','/?open=solo','Choose a deck'],
  ['commander-basics',127.3,'Commander Rules for Your First Game','Follow two Dragon attacks to see how commander damage, life totals and casting from the command zone work.','how-to-play','/learn/glossary/','Look up a rule'],
  ['first-turn',79.3,'Your First Commander Turn in MTG Pod','Play a basic land, cast Sol Ring and use it to pay for Arcane Signet. Try the exact seven-card hand from this walkthrough.','how-to-play',opener,'Open the same hand'],
  ['import-deck',51.8,'Import a Commander Deck in Under a Minute','Check a 100-card list, fix a missing card and find your saved deck in My Library.','import-deck','/?open=library','Open My Library'],
  ['play-with-friends',65.4,'How to Set Up a Private Commander Table','See the host and guest steps for a private Live room, from selecting a deck to sharing the invite.','play-with-friends','/?open=live','Check Live'],
  ['which-land',18.6,'Which Land Costs You Two Spells?','Forest, Mountain or Cinder Glade? Pick your first land and check how it changes what you can cast.','how-to-play',opener,'Test the opener',true],
  ['one-block',23,'Seven Life, One Blocker','A 6/6 with trample and a 5/3 are attacking. Make your block before the answer appears, then try Combat Lab.','combat','/?practice=combat','Open Combat Lab',true],
];
const time = t => Math.floor(t/60)+':'+String(Math.floor(t)%60).padStart(2,'0');
const number = stamp => stamp.split(':').reduce((n,x)=>60*n+Number(x),0);
function captions(stem,folder = '/guides/media/') {
  const raw = readFileSync(new URL('..'+folder+stem+'.vtt',import.meta.url),'utf8').replaceAll('\r','').trim();
  return raw.split(/\n\n+/).slice(1).map(cue => {
    const [range,...words] = cue.split('\n');
    const [start,end] = range.split(' --> ').map(number);
    if (!Number.isFinite(start) || !(end>start)) throw Error('Bad captions for '+stem);
    return { start, end, text:words.join(' ') };
  });
}
export const films = clips.map(([slug,duration,title,description,guide,url,label,tall]) => ({
  slug, duration, title, description, guide, url, label, tall,
  path:'/videos/'+slug+'/',
  poster:'/guides/images/'+slug+'-poster.jpg', source:'/guides/media/'+slug+'.mp4',
  track:'/guides/media/'+slug+'.vtt', cues:captions(slug),
}));
// Added to the local press library on this date. Check the release date
// against the first public upload when publishing the five episodes.
const episodeDate = '2026-12-29T19:20:27Z';
const stories = {
  'commander-in-60':[60,'How Can You Lose at 19 Life in Commander?', 'Two hits from the same commander tell a different story from the life counter. Track both hits and learn what counts as commander damage.', 'how-to-play', 'Check the rule'],
  'keep-this-hand':[24.8,'First Flight Mulligan — Would You Keep This Hand?', 'Weigh two expensive cards against a pair of blue and white plays. Pick your line, then try this exact First Flight hand against three opponents.', 'practice','Try this hand'],
  'beat-this-board':[27,'Beat This Board — Find Three Damage With Token Triumph', 'Spot a line through a four-player board on turn ten. Start the Token Triumph trial, choose your attack and check the result in the simulator.', 'combat','Play this turn'],
  'precon-of-the-week':[48.4,'Draconic Destruction — How to Get Atarka Into Play', 'Map a route from a single basic land to a seven-mana commander. Try the same opening with the Draconic Destruction precon.', 'how-to-play','Get the deck'],
  'ai-vs-ai':[64.3,'AI vs AI — Can Dragons Beat a Board of Twelve?', 'Follow a four-deck Commander match from the first big hit to the last attack. Reproduce the game in Deck Benchmark with seed 1509.', 'commander-vs-ai','Reproduce this match'],
};
for (const {slug,path,base,series,tall} of episodes) {
  const [duration,title,description,guide,label] = stories[slug];
  films.push({slug, series, duration, title, description, guide, url:path, label, tall,
    path:'/videos/'+slug+'/',
    poster:base+'.jpg', source:base+'.mp4', track:base+'.vtt', cues:captions(slug,'/press/series/'),
  });
}
const tile = f => `<a class="film" href="${f.path}">${photo(f.poster,'')}<small>${time(Math.ceil(f.duration))} · English CC</small><b>${e(f.title)}</b><p>${e(f.description)}</p></a>`;
export function filmPages(add) {
  add(layout({path:'/videos/', title:'Commander Videos and MTG Pod Tutorials', crumb:'Videos', kind:'CollectionPage',
    description:'Watch 12 English Commander videos with captions and interactive transcripts. Play an opening, pick a blocker, import a deck or reproduce an AI match.',
    body:`<header class="intro"><span class="eyebrow">Watch and play</span><h1>Learn from a <em>real turn</em></h1><p class="lead">Twelve short videos with English captions, a transcript and a next move you can try.</p></header>
    <h2>Player guides</h2><div class="films">${films.filter(f=>!f.series).map(tile).join('')}</div>
    <h2>Decisions at the table</h2><div class="films">${films.filter(f=>f.series).map(tile).join('')}</div>`}));
  for (const f of films) {
    const transcript = f.cues.map(c=>c.text).join(' ');
    const id = origin+f.path+'#lesson';
    const potentialAction = f.duration < 30 ? undefined : {
      '@type':'SeekToAction', target:origin+f.path+'?t={seek_to_second_number}',
      'startOffset-input':'required name=seek_to_second_number',
    };
    add(layout({path:f.path,title:f.title,description:f.description,coverAlt:'MTG Pod · '+f.title,
      pageData:{mainEntity:{'@id':id}},
      extra:[{'@type':'VideoObject','@id':id, name:f.title, description:f.description, contentUrl:origin+f.source, url:origin+f.path,
        thumbnailUrl:[origin+f.poster], uploadDate:f.series?episodeDate:uploaded, duration:'PT'+f.duration+'S', inLanguage:'en', isAccessibleForFree:true,
        publisher:{'@type':'Organization', name:'MTG Pod', url:origin+'/'}, transcript,potentialAction}],
      body:`<article class="watch"><header><span class="eyebrow">${e(f.series||'Video')} / ${time(Math.ceil(f.duration))} / English CC</span><h1>${e(f.title)}</h1></header>
      <video id="lesson" class="${f.tall?'portrait':'landscape'}" width="${f.tall?(f.series?1080:720):(f.series?1920:1280)}" height="${f.tall?(f.series?1920:1280):(f.series?1080:720)}" controls playsinline preload="metadata" poster="${f.poster}" src="${f.source}" aria-label="${e(f.title)}">
      <track kind="captions" label="English" srclang="en" src="${f.track}"${f.series?'':' default'}>
      ${href(f.source,'Download this video')}</video>
      <div><p class="lead">${e(f.description)}</p>
      ${f.series?'<p class="note">This episode has on-screen captions. Extra CC adds a separate English text track.</p>':''}
      ${f.slug==='play-with-friends'?'<p class="note">Live is in beta. If the server is unavailable, you can still practice against AI.</p>':''}
      <div class="actions">${action(f.url,f.label)}<button id="share-moment" hidden type="button">Copy link at <span>0:00</span></button>${href('/guides/'+f.guide+'/','Read the guide →')}</div>
      <p role="status" class="note" id="playback"></p>
      <div class="media-links"><button type="button" aria-label="${f.series?'Additional English captions':'English captions'}" aria-pressed="${!f.series}" id="video-cc" hidden>${f.series?'Extra CC':'CC'} <span>${f.series?'off':'on'}</span></button>${href(f.source,'Open MP4')}${href(f.track,'English captions (VTT)')}${href('#transcript','Read transcript')}</div></div>
      <section class="text-block" id="transcript"><h2>Transcript</h2><p>Choose a timestamp to play from that point.</p>
      <ol class="transcript">${f.cues.map(c=>`<li><button data-seconds="${c.start}" aria-label="Play at ${time(c.start)}">${time(c.start)}</button><span>${e(c.text)}</span></li>`).join('\n')}</ol>
      ${links([['/videos/','All 12 videos'],['/guides/','Player guides'],['/challenges/','Try a practice board']])}</section></article>`}));
  }
}
