// PORT=5202 [DSF=1] [ZOOM=n] [VIEW="Fur colours"] node slider.cjs outDir "Bear" "Toony" "Muzzle" "Chin recede=1;Lip puff=1" "Front,¾" [tag]
// Sets sliders by label in the given rail tab (tries every sub-tab), screenshots, records page errors and console errors.
const { chromium } = require('playwright');
const fs = require('fs');
const [D, preset, style, railTab, setsArg, camsArg, tag] = process.argv.slice(2);
fs.mkdirSync(D, { recursive: true });
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: +(process.env.DSF || 1) });
  const log = { pageErrors: [], consoleErrors: [], set: [] };
  page.on('pageerror', (e) => log.pageErrors.push(e.message.slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') log.consoleErrors.push(m.text().slice(0, 300)) });
  page.setDefaultTimeout(60000);
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 5202) + '/');
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(2500);
  await page.locator('.view-menu-btn').click();
  await page.locator('.menu [role=menuitemradio], .menu button', { hasText: process.env.VIEW || 'Fur colours' }).first().click();
  await page.waitForTimeout(800);
  await page.locator('.rail').getByRole('tab', { name: 'Start', exact: true }).click();
  await page.locator('.base-style button', { hasText: style }).click();
  await page.locator('.preset-card', { hasText: preset }).first().click(); await page.waitForTimeout(2500);
  await page.locator('.rail').getByRole('tab', { name: railTab, exact: true }).click(); await page.waitForTimeout(400);
  const wanted = (setsArg || '').split(';').filter(Boolean).map((s) => { const i = s.lastIndexOf('='); return [s.slice(0, i), s.slice(i + 1)] });
  const subs = page.locator('.subtabs [role=tab]');
  const nSub = await subs.count();
  for (const [label, value] of wanted) {
    let done = false;
    for (let k = 0; k < Math.max(1, nSub) && !done; k++) {
      if (nSub) { await subs.nth(k).click(); await page.waitForTimeout(250) }
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true }));
      await page.waitForTimeout(150);
      const row = page.locator('label.slider', { has: page.locator('.slider-label', { hasText: new RegExp('^' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) }).first();
      if (await row.count()) {
        const r = row.locator('input[type=range]').first();
        await r.evaluate((el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }, value);
        await page.waitForTimeout(1800);
        log.set.push(label + '=' + (await r.inputValue()) + ' shown ' + (await row.locator('.slider-value').innerText()));
        done = true;
      }
    }
    if (!done) log.set.push(label + ' NOT FOUND');
  }
  await page.waitForTimeout(1500);
  const zoom = process.env.ZOOM ? +process.env.ZOOM : 0;
  const tb = (n) => page.locator('.view-toolbar button', { hasText: new RegExp(`^${n}$`) }).first();
  for (const cam of (camsArg || 'Front').split(',')) {
    await tb(cam).click(); await page.waitForTimeout(1200);
    if (zoom) { const b = await page.locator('canvas').first().boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); for (let k = 0; k < zoom; k++) { await page.mouse.wheel(0, -200); await page.waitForTimeout(120) } await page.waitForTimeout(600) }
    await page.screenshot({ path: `${D}/${tag || preset}_${cam}.png` });
  }
  log.bodyText = (await page.locator('body').innerText()).slice(0, 200).replace(/\n/g, ' | ');
  fs.writeFileSync(`${D}/${tag || preset}_log.json`, JSON.stringify(log, null, 1));
  await browser.close();
})().catch((e) => { fs.writeFileSync(`${D}/${tag || preset}_log.json`, 'FAIL ' + e.message); process.exit(1) });
