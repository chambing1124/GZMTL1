import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
for (const [st, ex, x, z] of [['CJC','E',-128.7,-112.5],['TYXL','B',112,-39.8]]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => console.log('ERR', e.message));
  await page.goto('http://localhost:5173/?lang=zh&scene=city&station='+st+'&exit='+ex, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(900);
  await page.evaluate(([x,z]) => window.gzl1.player.teleport(x, z, 0, 0), [x, z]);
  await page.waitForTimeout(700);
  const f = await page.evaluate(() => { const it = window.gzl1.interactor.focused; if (it) window.gzl1.interactor.activate(); return it ? {id:it.id,label:it.label()} : null; });
  await page.waitForTimeout(1400);
  const toast = await page.evaluate(() => [...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
  console.log(st, JSON.stringify(f), 'toast:', toast);
  await page.close();
}
await browser.close();
