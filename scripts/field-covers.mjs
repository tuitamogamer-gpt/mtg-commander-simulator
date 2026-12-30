// Capture the public-facing deck preview component with the project's own
// local type, commander portraits, list data and pod mark. No network assets.
import { mkdir } from 'node:fs/promises';
import { once } from 'node:events';
import express from 'express';
import { fieldGuideData } from './field-guide-data.mjs';
import { escape as e, brand } from './field-layout.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
import { previewData } from './field-previews.mjs';
const data = await fieldGuideData();
const { decks } = data;
const app = express();
app.use('/assets', express.static('assets'));
app.get('/', (req,res) => res.type('html').send('<!doctype html><html lang="en"><title>Deck preview</title><body></body></html>'));
const server = app.listen(0,'127.0.0.1');
await once(server,'listening');
const browser = await chromium.launch({headless:true});
await mkdir('assets/field/shares',{recursive:true});
await mkdir('assets/field/pages',{recursive:true});
try {
  const page = await browser.newPage({viewport:{width:1200,height:630}, deviceScaleFactor:1});
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.addStyleTag({content:`
    @font-face{font-family:Spectral;src:url(/assets/fonts/spectral-latin-600-normal.woff2);font-weight:600}
    @font-face{font-family:Manrope;src:url(/assets/fonts/manrope-latin-wght-normal.woff2);font-weight:200 800}
    *{box-sizing:border-box;margin:0} body{width:1200px;height:630px;background:#08121f;color:#fff6e9;font:600 25px/1.35 Manrope,sans-serif}
    main{display:grid;grid-template-rows:auto 1fr auto;width:100%;height:100%;position:relative;isolation:isolate;padding:47px 55px}
    .portrait{height:100%;width:65%;right:0;top:0;object-fit:cover;object-position:50% 38%;position:absolute;z-index:-3}
    main:before{content:'';position:absolute;inset:0;background:linear-gradient(90deg,#07101d 10%,#07101dfa 32%,#07101dcc 48%,#07101d1a 77%),linear-gradient(0deg,#050e19a0,transparent 45%);z-index:-2}
    main:after{content:'';border:1px solid #e9c98e61;position:absolute;inset:17px;z-index:-1}
    .brand{color:#fff3de;font:600 39px/1 Spectral;display:flex;align-items:center;gap:13px;text-decoration:none}
    i,small{color:#f2cc87;font-style:normal}small{font-size:19px;letter-spacing:3px;font-weight:800;text-transform:uppercase}
    section{align-self:center;max-width:680px;text-shadow:0 2px 14px #07101d}
    h1{font:600 83px/.99 Spectral;letter-spacing:-3px;margin:14px 0 16px;text-wrap:balance;overflow-wrap:anywhere}
    p{font-size:26px;max-width:665px;text-wrap:balance} footer{font-size:20px;display:flex;align-items:center;gap:22px;color:#eacb91}
    footer b{padding-right:22px;border-right:1px solid #8a7651}
  `});
  let rendered = 0;
  const cards = decks.map(d=>({
    slug:d.slug, art:d.art, heading:d.name, tag:'Commander deck guide', detail:d.leaders.join(' + '),
    footer:d.stats.lands+' lands · '+d.stats.avg.toFixed(2)+' avg. mana', file:'/assets/field/shares/'+d.slug+'.jpg',
  })).concat(previewData(data));
  const only = process.argv[2];
  for (const d of cards) {
    if (only && (only==='--pages' ? !d.path : d.slug!==only)) continue;
    const markup = `<main><img class="portrait" src="${d.art}">${brand}
      <section><small>${e(d.tag)}</small><h1>${e(d.heading)}</h1><p>${e(d.detail)}</p></section>
      <footer>${d.footer.split(' · ').map(s=>'<b>'+e(s)+'</b>').join('')}mtgpod.xyz</footer></main>`;
    await page.evaluate(async html => {
      document.body.innerHTML=html;
      await Promise.all([...document.images].map(img => img.decode()));
      await Promise.all([document.fonts.load('600 83px Spectral'),document.fonts.load('600 25px Manrope')]);
      await document.fonts.ready;
      const h=document.querySelector('h1');
      let n=83;
      while(document.querySelector('section').offsetHeight>370 && n>44) h.style.fontSize=(--n)+'px';
      if(document.querySelector('main').scrollHeight>630 || h.scrollWidth>h.clientWidth+1) throw Error('Title overflow '+h.textContent);
    },markup);
    await page.screenshot({path:d.file.slice(1),type:'jpeg',quality:85});
    rendered++;
  }
  console.log(rendered+' share previews at 1200 × 630');
} finally { await browser.close(); server.close(); }
