// PORT=5199 [DSF=2] [VIEW="Fur colours"|"Fluffy fur"] [ZOOM=n] [CAMS="Front,Side,Top,¾"] [SEAMS=1] [OPEN=deg] node shots.cjs outDir "Ferret,Red fox" "Toony,Realistic" [jaw]
const { chromium } = require('playwright');
const fs = require('fs');
const D = process.argv[2]; fs.mkdirSync(D, { recursive: true });
const presets = (process.argv[3] || 'Ferret').split(',');
const styles = (process.argv[4] || 'Toony,Realistic').split(',');
const jaw = process.argv[5] === 'jaw';
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: +(process.env.DSF || 1) });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(60000);
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 5199) + '/');
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(2500);
  await page.locator('.view-menu-btn').click();
  await page.locator('.menu [role=menuitemradio], .menu button', { hasText: process.env.VIEW || 'Fur colours' }).first().click();
  await page.waitForTimeout(800);
  const zoom = process.env.ZOOM ? +process.env.ZOOM : 0;
  const tb = (n) => page.locator('.view-toolbar button', { hasText: new RegExp(`^${n}$`) }).first();
  for (const st of styles) for (const pr of presets) {
    await page.locator('.rail').getByRole('tab', { name: 'Start', exact: true }).click();
    await page.locator('.base-style button', { hasText: st }).click();
    await page.locator('.preset-card', { hasText: pr }).first().click(); await page.waitForTimeout(2500);
    if (jaw) {
      await page.locator('.rail').getByRole('tab', { name: 'Muzzle', exact: true }).click();
      const sub = page.locator('.subtabs').getByRole('tab', { name: /Mouth/ });
      if (await sub.count()) await sub.first().click();
      await page.getByText('Moving jaw', { exact: true }).first().click(); await page.waitForTimeout(2500);
      if (process.env.OPEN) { const r = page.locator('.view-overlay input[type=range], .jaw-chip input[type=range]').first(); const rr = (await r.count()) ? r : page.locator('input[type=range][max="35"]').last(); await rr.evaluate((el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }, process.env.OPEN); await page.waitForTimeout(1500) }
    }
    if (process.env.SEAMS) { const sb = page.locator('.view-toolbar button', { hasText: /^Seams$/ }).first(); if (!(await sb.getAttribute('class') || '').includes('active')) await sb.click(); await page.waitForTimeout(800) }
    for (const cam of (process.env.CAMS || 'Front,Side').split(',')) {
      await tb(cam).click(); await page.waitForTimeout(1200);
      if (zoom) { const b = await page.locator('canvas').first().boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); for (let k = 0; k < zoom; k++) { await page.mouse.wheel(0, -200); await page.waitForTimeout(80) } if (process.env.PAN) { const cx = b.x + b.width / 2, cy = b.y + b.height / 2; await page.mouse.move(cx, cy); await page.mouse.down({ button: 'right' }); await page.mouse.move(cx, cy - +process.env.PAN, { steps: 8 }); await page.mouse.up({ button: 'right' }) } await page.waitForTimeout(1200) }
      await page.screenshot({ path: `${D}/${st}_${pr.replace(/\W+/g, '')}_${cam}.png` });
    }
  }
  fs.writeFileSync(D + '/errors.txt', JSON.stringify(errors));
  await browser.close();
})().catch((e) => { fs.writeFileSync(D + '/errors.txt', 'FAIL ' + e.message); process.exit(1) });
