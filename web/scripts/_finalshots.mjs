import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.addInitScript(() => { const s = JSON.parse(localStorage.getItem('gzl1.settings')||'{}'); localStorage.setItem('gzl1.settings', JSON.stringify({...s, quality:'high', headBob:false})); });
const go = async (q) => { await page.goto('http://localhost:5173/?lang=zh&'+q, {waitUntil:'load'}); await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await page.waitForTimeout(1200); };
// CK3 / Teemall portal
await go('scene=city&station=TYXL&exit=B');
await page.evaluate(() => { window.gzl1.current.guide.select('checkin-TYXL-CK3'); window.gzl1.player.teleport(133, 37.5, -Math.PI/2, -0.02); });
await page.waitForTimeout(1200);
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/final_shots/12_teemall_ck3.png' });
// water from the north bank, angled down
await go('scene=city&station=TYXL&exit=B');
await page.evaluate(() => window.gzl1.player.teleport(-108, 1900, Math.PI, -0.4));
await page.waitForTimeout(1500);
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/final_shots/13_water.png' });
console.log('done');
await browser.close();
