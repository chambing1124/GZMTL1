import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const OUT = process.argv[2];
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const errors = [];
const mk = async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('gzl1.settings', JSON.stringify({ quality: 'high', headBob: true })));
  return page;
};
{
  const page = await mk();
  await page.goto('http://localhost:5173/?lang=zh&hud=0&scene=platform&station=DSK&arrival=escalator', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  await page.addStyleTag({ content: '.paused{display:none!important}' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.gzl1.player.teleport(-14, 0.4, -Math.PI / 2 + 0.15, -0.04));
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/c1_platform_people.png` });
  // near the staff NPC: talk pose + icon
  const npc = await page.evaluate(() => { const n = window.gzl1.current.npcs[0]; return n ? [n.position.x, n.position.z] : null; });
  if (npc) {
    await page.evaluate(([x, z]) => window.gzl1.player.teleport(x + 2.2, z + 0.3, Math.PI / 2 + 0.1, -0.05), npc);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/c2_staff.png` });
  }
  // look down: own hands, arms, legs
  await page.evaluate(() => window.gzl1.player.teleport(0, 1.0, 0, -1.0));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/c3_lookdown.png` });
  await page.evaluate(() => window.gzl1.player.teleport(0, 1.0, 0, -0.55));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/c4_lookdown_half.png` });
  // walking while looking down
  await page.evaluate(() => { window.gzl1.player.teleport(-30, 0.8, -Math.PI / 2, -0.85); window.gzl1.input.isTouch = false; });
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/c5_walk_lookdown.png` });
  await page.keyboard.up('KeyW');
  await page.close();
}
{
  const page = await mk();
  await page.goto('http://localhost:5173/?lang=zh&hud=0&scene=shop&station=DSK&shop=DSK-S2', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/c6_shop.png` });
  await page.close();
}
await browser.close();
console.log(errors.length ? 'ERRORS ' + errors.join(' | ') : 'no errors');
