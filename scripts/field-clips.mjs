import { readFileSync } from 'node:fs';
import { escape as e, href } from './field-layout.mjs';
export const episodes = [
  ['commander-in-60','Commander in 60 Seconds','Can you lose at 19 life?', '/learn/glossary/#commander-damage','60 sec',true],
  ['keep-this-hand','Would You Keep This Hand?','Three lands. Two expensive spells.', '/?match=1.0.29603.28.29.30.31','25 sec',true],
  ['beat-this-board','Beat This Board','Can you find three damage?', '/?practice=turns&trial=Token+Triumph','27 sec',true],
  ['precon-of-the-week','Precon of the Week','Draconic Destruction · A fast start for a seven-mana commander','/decks/draconic-destruction/','48 sec',false],
  ['ai-vs-ai','AI vs AI','Twelve creatures to zero. Who wins?', '/learn/commander-simulator-with-ai-opponents/','64 sec',false],
].map(([slug,series,title,path,length,tall])=>({slug,series,title,path,length,tall,base:'/press/series/'+slug}));
export function transcript(slug) {
  const raw=readFileSync(new URL('../press/series/'+slug+'.vtt',import.meta.url),'utf8').trim().replaceAll('\r','');
  return raw.split(/\n\n+/).slice(1).map(chunk=>chunk.split('\n').slice(1).join(' ')).join(' ');
}
export function episodeGallery() {
  return `<section id="series"><h2>Five series to try</h2>
  <p>Use a question to open a discussion. Show the clip after everyone has picked a move. Each video includes English on-screen captions and synthetic narration. Download the matching WebVTT file for a separate text track.</p>
  ${episodes.map(m=>`<article class="press-clip" id="${m.slug}">
    <div><img src="${m.base}.jpg" loading="lazy" alt="" width="${m.tall?1080:1920}" height="${m.tall?1920:1080}"></div>
    <div><span class="eyebrow">${m.tall?'9 × 16':'16 × 9'} · ${m.length}</span>
    <h3>${e(m.series)}</h3><p>${e(m.title)}</p>
    <p class="clip-links">${href('/videos/'+m.slug+'/','Watch with captions')}<a href="${m.base}.mp4" download>Download</a><a href="${m.base}.vtt" download>Captions</a>${href(m.path,'Try it →')}</p></div>
    <details><summary>English transcript</summary><p>${e(transcript(m.slug))}</p></details>
  </article>`).join('\n')}</section>`;
}
