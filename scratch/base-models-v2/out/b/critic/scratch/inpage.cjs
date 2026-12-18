// PORT=5202 node inpage.cjs "Bear" "Toony" '{"chinRecede":1}'  : builds head + regions inside the app page for the store's design with overrides
const { chromium } = require('playwright');
const [preset, style, over] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  const msgs = [];
  page.on('console', (m) => msgs.push(m.type() + ': ' + m.text().slice(0, 200)));
  page.on('pageerror', (e) => msgs.push('pageerror: ' + e.message.slice(0, 200)));
  page.setDefaultTimeout(60000);
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 5202) + '/');
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(2000);
  await page.locator('.rail').getByRole('tab', { name: 'Start', exact: true }).click();
  await page.locator('.base-style button', { hasText: style }).click();
  await page.locator('.preset-card', { hasText: preset }).first().click(); await page.waitForTimeout(2000);
  const res = await page.evaluate(async (overJson) => {
    const { useStore } = await import('/src/state/store.ts');
    const { designHead } = await import('/src/model/designHead.ts');
    const { buildRegions } = await import('/src/model/regions.ts');
    const st = useStore.getState();
    const d = structuredClone(st.design);
    const out = { keys: Object.keys(st).slice(0, 12), chin0: d.params.chinRecede, markings: d.markings.length };
    const over = JSON.parse(overJson);
    const list = Array.isArray(over) ? over : [over];
    out.results = [];
    for (const o of list) {
      const dd = structuredClone(d); Object.assign(dd.params, o);
      try { const m = designHead(dd); const r = buildRegions(m, dd); out.results.push(JSON.stringify(o) + ' ok ' + r.nose.length) } catch (e) { out.results.push(JSON.stringify(o) + ' THREW ' + String(e.message).slice(0, 90)) }
    }
    return out;
  }, over || '{}');
  console.log(JSON.stringify(res));
  console.log(msgs.filter((m) => !m.startsWith('debug') && !m.includes('vite')).slice(0, 8).join('\n'));
  await browser.close();
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1) });
