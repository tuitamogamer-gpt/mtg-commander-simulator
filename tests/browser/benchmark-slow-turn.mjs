// The real worker and results are tested separately in field-tools and
// field-study. Here we hold a turn open without running an unbounded game.
import {once} from 'node:events';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {projectRoot,soloApp} from './helpers/solo-app.mjs';

const pw=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const server=soloApp(process.env.WEB_BUILD ? join(projectRoot,'dist/web') : projectRoot).listen(0,'127.0.0.1');
await once(server,'listening');
const browser=await pw[process.env.ENGINE||'chromium'].launch();
try {
  const page=await browser.newPage({viewport:{width:320,height:720},reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.clock.install();
  await page.addInitScript(()=>{
    window.workers=[];
    window.Worker=class {
      constructor(){window.workers.push(this);}
      postMessage(job){
        this.job=job;
        this.advance=(turn,i=job.startIndex)=>this.onmessage({data:{type:'progress',i,turn}});
        this.finish=row=>this.onmessage({data:{type:'game',row}});
        this.advance(1);
      }
      terminate(){this.closed=true;}
    };
  });
  await page.goto('http://127.0.0.1:'+server.address().port+'/tools/benchmark/?seed=453609&games=1');
  const $=s=>page.locator(s);
  const begin=async()=>{
    await $('#lab button[type=submit]').click();
    await $('#cancel').waitFor({state:'visible'});
    assert.match(await $('#lab-note').innerText(),/seed 453609 · turn 1/);
    assert.equal(await $('#slow-turn').isVisible(),false);
  };
  await begin();
  await page.clock.fastForward(46000);
  assert.ok(await $('#wait-longer').isVisible());
  assert.match(await $('#slow-note').innerText(),/453609/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  await page.evaluate(()=>workers[0].advance(2));
  assert.equal(await $('#slow-turn').isVisible(),false);
  await page.clock.fastForward(138000);
  assert.ok(await $('#cancel').isVisible(),'a new turn resets the idle cutoff');
  await page.clock.fastForward(45000);
  assert.match(await $('#lab-note').innerText(),/No update for three minutes at seed 453609/);
  assert.equal(await page.evaluate(()=>workers[0].closed),true);
  await begin();
  await page.clock.fastForward(46000);
  await $('#wait-longer').click();
  await page.evaluate(()=>{workers[0].onerror(); workers[1].advance(3);});
  await page.clock.fastForward(600000);
  assert.match(await $('#slow-note').innerText(),/Automatic stop is off/);
  assert.match(await $('#lab-note').innerText(),/turn 3/);
  assert.ok(await $('#cancel').isVisible());
  await $('#cancel').click();
  assert.match(await $('#lab-note').innerText(),/Stopped at seed 453609/);
  assert.ok(await $('#slow-turn').isHidden());
  assert.equal(await page.evaluate(()=>workers[1].closed),true);
  await begin();
  await page.clock.fastForward(185000);
  assert.ok(await $('#cancel').isHidden());
  assert.equal(await page.evaluate(()=>workers[2].closed),true);
  assert.equal(await $('#report').innerText(),'');
  assert.ok(await $('#retry-game').isVisible());
  assert.ok(await $('#skip-game').isHidden(),'a one-game run has no next game');
  await $('#games').selectOption('3');
  assert.equal(await $('#paused-run').isVisible(),false,'changing setup clears the continuation');
  await begin();
  await page.evaluate(()=>{
    workers[3].finish({seed:453609,winner:'First Flight',turns:40});
    workers[3].advance(16,1);
  });
  await page.clock.fastForward(181000);
  assert.equal(await $('#retry-game').innerText(),'Retry seed 453610');
  assert.equal(await $('#report .bench-games tbody tr').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  await $('#retry-game').click();
  await $('#cancel').waitFor({state:'visible'});
  assert.match(await $('#lab-note').innerText(),/Game 2 of 3 · seed 453610 · turn 1/);
  assert.equal(await page.evaluate(()=>workers[4].job.startIndex),1);
  assert.equal(await $('#report .bench-games tbody tr').count(),1);
  await $('#cancel').click();
  await $('#skip-game').click();
  await $('#cancel').waitFor({state:'visible'});
  assert.match(await $('#lab-note').innerText(),/Game 3 of 3 · seed 453611 · turn 1/);
  assert.equal(await page.evaluate(()=>workers[5].job.startIndex),2);
  await page.evaluate(()=>{
    workers[4].finish({seed:453610,winner:'First Flight',turns:30});
    workers[5].advance(10);
  });
  assert.equal(await $('#report .bench-games tbody tr').count(),2);
  assert.deepEqual(await $('#report .bench-games tbody tr:last-child>*').allTextContents(),['453610','—','—','Skipped']);
  await $('#cancel').click();
  assert.equal(await $('#skip-game').isVisible(),false,'no skip past the last game');
  await $('#retry-game').click();
  await $('#cancel').waitFor({state:'visible'});
  await page.evaluate(()=>{
    workers[6].finish({seed:453611,winner:'Grave Danger',turns:50});
    workers[6].onmessage({data:{type:'done'}});
  });
  assert.equal(await $('#report .bench-games tbody tr').count(),3);
  assert.equal(await $('#report .metrics strong').last().innerText(),'1');
  assert.match(await $('#lab-note').innerText(),/Finished 2 games. 1 skipped/);
  assert.equal(await $('#paused-run').isVisible(),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  await begin();
  await $('#cancel').click();
  await $('#seed').fill('50000');
  assert.equal(await $('#paused-run').isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('PASS • Retry from seed, skipped rows excluded, finished rows retained and form changes isolated.');
  console.log('PASS • Slow-turn notice, idle reset, timeout, one-run opt-in, cancellation and stale worker isolation.');
} finally {
  await browser.close();
  server.close();
}
