// Check the lightweight practice path before any match is loaded.
// GAME_URL can point to a local build or a deployed client. Use a clean guest.
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless:true });
try {
  for (const [width,height] of [[320,568],[390,844],[844,390],[1440,900]]) {
    const page = await browser.newPage({ viewport:{width,height}, hasTouch:width<900, reducedMotion: width===320 ? 'reduce' : 'no-preference' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400 && /assets\/(cards|menu|audio)/.test(r.url())) errors.push(r.url()); });
    if (width === 320) await page.addInitScript(() => localStorage.setItem('mtgAudioPreferences', '{"muted":true}'));
    const url = new URL(process.env.GAME_URL || 'http://127.0.0.1:8249/');
    if (width === 390) url.searchParams.set('practice','combat');
    await page.goto(url.href,{ waitUntil:'domcontentloaded' });
    if (width !== 390) await page.locator('[data-combat-lab]').click();
    const lab = page.getByRole('dialog',{name:/Hold the line/});
    await lab.waitFor();
    const active = page.locator('dialog.combat-lab');
    const toggle = active.getByRole('button', {name:'Practice sounds'});
    if (width === 320) assert.equal(await toggle.count(), 0);
    else {
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    }
    for (const [i, index] of [0,1,1,0,1].entries()) {
      if (i === 0) {
        await active.locator('.lab-target').nth(1).click();
        await active.locator('.lab-result.loss').waitFor();
        await active.getByRole('button',{name:'Try again'}).click();
      }
      assert.ok(await active.evaluate(d=>d.scrollWidth <= d.clientWidth + 1), 'No horizontal overflow');
      await active.locator('.lab-target').nth(index).click();
      await active.locator('.lab-result.win').waitFor();
      if (width === 320) assert.equal(await active.locator('.duel-muse,.lab-flight').count(),0);
      await active.locator('.lab-next').click();
    }
    assert.match(await active.locator('h2').innerText(),/4 \/ 5/);
    await active.getByRole('button',{name:'Practice again'}).click();
    await page.keyboard.press('Escape');
    await active.waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>!!window._game),false);
    assert.deepEqual(errors,[]);
    console.log('PASS',width,'×',height,'practice, retry, scoring and exit without a match');
    await page.close();
  }
} finally { await browser.close(); }
