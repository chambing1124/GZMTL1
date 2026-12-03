import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const sleep = ms => new Promise(r=>setTimeout(r,ms));
for (const [st, ex, x, z] of [['XMK','C',35.5,47.0],['TYXL','B',136.0,37.5]]) {
  await page.goto('http://localhost:5173/?lang=zh&scene=city&station='+st+'&exit='+ex, { waitUntil:'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 120000 });
  await sleep(800);
  await page.evaluate(([x,z]) => window.gzl1.player.teleport(x, z, 0, 0), [x,z]);
  await sleep(700);
  const f = await page.evaluate(() => { const it = window.gzl1.interactor.focused; if (it) window.gzl1.interactor.activate(); return it ? {id:it.id,label:it.label()} : null; });
  await sleep(1400);
  const toast = await page.evaluate(() => [...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
  console.log(st, JSON.stringify(f), 'toast:', toast);
}
await browser.close();
