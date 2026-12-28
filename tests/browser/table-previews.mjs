// Reproduce the three public screenshots with real card instances and
// unmodified arena rendering. Pass --update to replace the shipped JPEGs.
import {copyFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import express from 'express';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../',import.meta.url));
const output = process.env.GAME_QA_OUTPUT || root+'output/table-previews';
const server = process.env.GAME_URL ? null : express()
  .get('/api/account', (_, res)=>res.json({user:null}))
  .get('/api/ws', (_, res)=>res.json({ok:true,tables:[]}))
  .use(express.static(process.env.GAME_BUILD ? root+'dist/web' : root)).listen(0,'127.0.0.1');
if (server) await once(server,'listening');
const base = process.env.GAME_URL || 'http://127.0.0.1:'+server.address().port;
await mkdir(output,{recursive:true});
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:1024},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400 && /\/assets\/cards\//.test(r.url()))errors.push(r.url());});
  await page.addInitScript(()=>localStorage.setItem('mtgOnboardingComplete','1'));

  await page.goto(base+'/?catalog=visitor');
  await page.locator('[data-menu-action="solo"]').first().click();
  await page.locator('.deckentry:visible').first().waitFor({timeout:90000});
  await page.evaluate(()=>{
    MTG.applyTableDesign('harbor','harbor',87);
    const root=document.querySelector('#game');
    root.replaceWith(root.cloneNode(false));
    document.querySelector('#setup').style.display='none';
    document.body.classList.add('game-active');
    const game=MTG.newGame({
      humanDeck:'Quick Draw',humanController:()=>({decide:async()=>[]}),
      aiDecks:['Temur Roar','Squirreled Away','Blood Rites'],
      aiStyles:['balanced','balanced','balanced'],aiRandomCommanders:false,
      seed:90526,paced:false,
    });
    game.players.sort((a,b)=>a.onlineSeat-b.onlineSeat);
    const [you]=game.players;
    const ui=new MTG.UI();
    ui.game=game; ui.me=you; ui.commandTableView='table';
    you.controller=ui.controllerFor(you);
    game.turnPlayer=you; game.turnNo=8; game.phase='main1'; game.step='main';
    window._game=game; window._ui=ui;
    const table=[
      {life:32, cards:['Archmage Emeritus','Goblin Electromancer','Storm-Kiln Artist','Young Pyromancer'],
        lands:['Island','Island','Island','Mountain','Mountain'], tapped:0, grave:5,
        hand:['Island','Chaos Warp','Ponder','Arcane Denial','Vandalblast','Opt','Mountain']},
      {life:27, cards:["Dragonlord's Servant",'Thunderbreak Regent','Atarka, World Render','Temur Ascendancy'],
        lands:['Forest','Island','Island','Forest','Mountain','Mountain','Mountain'], tapped:3, grave:3, hand:4},
      {life:35, cards:['Chatterfang, Squirrel General','Squirrel Sovereign','Toski, Bearer of Secrets','Chitterspitter'],
        lands:['Swamp','Swamp','Forest','Forest','Forest'], tapped:2, grave:3, hand:5},
      {life:39, cards:['Legion Lieutenant','Drana, Liberator of Malakir','Welcoming Vampire','Blood Artist'],
        lands:['Swamp','Swamp','Swamp','Plains','Plains','Plains'], tapped:3, grave:4, hand:3},
    ];
    for (const [i,player] of game.players.entries()) {
      const preset=table[i];
      player.idx=i; player.life=preset.life;
      const deal=(name,zone)=>{
        const index=name ? player.library.findIndex(card=>card.name===name) : 0;
        if (index<0) throw Error('Missing '+name+' in '+player.deckName);
        const [card]=player.library.splice(index,1);
        card.zone=zone;
        if (zone==='battlefield') {
          card.ctrl=player; card.sick=false;
          game.battlefield.push(card);
        } else player[zone].push(card);
        return card;
      };
      for (const name of preset.cards) deal(name,'battlefield');
      preset.lands.forEach((name,j)=>{deal(name,'battlefield').tapped=j<preset.tapped;});
      for (const name of (Array.isArray(preset.hand) ? preset.hand : Array(preset.hand))) deal(name,'hand');
      for (let j=0;j<preset.grave;j++) deal(null,'graveyard');
      const total=[player.command,player.library,player.hand,player.graveyard,game.battlefield.filter(c=>c.owner===player)]
        .reduce((sum,zone)=>sum+zone.length,0);
      if (total!==100) throw Error('Unexpected deck size for '+player.deckName);
    }
    game.recalc();
    ui.selectPlaymat('harbor',87);
    void you.controller.decide(game,{type:'main',player:you,phase:game.phase,casts:game.castableList(you),
      acts:[],lands:you.hand.filter(card=>card.is('Land'))});
  });
  const capture=async name=>{
    await page.mouse.move(0,0);
    await page.locator('.ct-decision-rail').waitFor();
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('#game img[src]')].filter(img=>img.offsetWidth)
        .map(async img=>{img.loading='eager';await img.decode();}));
      const mat=new Image();
      mat.src='./assets/playmats/harbor.webp';
      await mat.decode();
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    });
    assert.ok(await page.evaluate(()=>_ui.pending?.q.type==='main' && _ui.me.hand.length===7 &&
      document.documentElement.scrollWidth<=innerWidth && _ui.playmat==='harbor'));
    await page.screenshot({path:output+'/command-'+name+'-preview.jpg',quality:88,animations:'disabled'});
  };
  await capture('table');
  await page.getByRole('button',{name:'Focus',exact:true}).click();
  await page.locator('[data-focus-player="2"]').click();
  assert.equal(await page.locator('.opprow:visible').getAttribute('data-player-id'),'2');
  await capture('focus');
  await page.setViewportSize({width:390,height:844});
  await page.locator('#game.ct-phone').waitFor();
  await capture('mobile');
  assert.deepEqual(errors,[]);
  if (process.argv.includes('--update')) {
    for (const name of ['table','focus','mobile']) {
      const file='command-'+name+'-preview.jpg';
      await copyFile(output+'/'+file,root+'assets/menu/'+file);
    }
  }
  console.log('PASS three Command Table previews from the same unanswered turn, four complete printed decks');
} finally {
  await browser.close();
  server?.close();
}
