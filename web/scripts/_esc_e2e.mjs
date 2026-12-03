import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.env.GZL1_URL || 'http://localhost:5175';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
await page.addInitScript(() => localStorage.setItem('gzl1.settings', JSON.stringify({ quality: 'medium', headBob: true })));
await page.goto(`${BASE}/?lang=zh&scene=platform&station=DSK&arrival=escalator`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
await page.evaluate(() => { window.__load = 0; setInterval(() => { if (document.querySelector('.loading.in')) window.__load++; }, 50); });
const st = () => page.evaluate(() => { const p = window.gzl1.player; return { scene: window.gzl1.current?.id, x: +p.position.x.toFixed(2), y: +p.position.y.toFixed(2), z: +p.position.z.toFixed(2), posture: p.posture, load: window.__load }; });
// 1: up the escalator from the platform
await page.evaluate(() => window.gzl1.player.teleport(-6.6, 1.45, -Math.PI / 2, 0));
await page.keyboard.down('KeyW');
await page.waitForTimeout(800);
await page.keyboard.up('KeyW');
for (let i = 0; i < 25; i++) {
  await page.waitForTimeout(1000);
  const s = await st();
  if (i % 3 === 0 || s.scene === 'concourse') console.log('up', i, JSON.stringify(s));
  if (s.scene === 'concourse' && s.x > 7.6) break;
}
await page.screenshot({ path: '../.tmp/conc/e1_top.png' });
// 2: down the escalator from the concourse
await page.evaluate(() => window.gzl1.player.teleport(8.6, -1.45, Math.PI / 2, -0.2));
await page.keyboard.down('KeyW');
await page.waitForTimeout(1000);
await page.keyboard.up('KeyW');
for (let i = 0; i < 25; i++) {
  await page.waitForTimeout(1000);
  const s = await st();
  if (i % 3 === 0 || s.scene === 'platform') console.log('down', i, JSON.stringify(s));
  if (s.scene === 'platform' && s.x < -7.2) break;
}
await page.screenshot({ path: '../.tmp/conc/e2_bottom.png' });
console.log('loading-overlay frames', await page.evaluate(() => window.__load));
console.log(errors.length ? 'ERRORS\n' + errors.join('\n') : 'no errors');
await browser.close();
