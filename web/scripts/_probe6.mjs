import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const errors = [];
const mk = async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  await page.addInitScript(() => localStorage.setItem('gzl1.settings', JSON.stringify({ quality: 'medium', headBob: false })));
  return page;
};
const st = (page) => page.evaluate(() => {
  const c = window.gzl1.current;
  const o = { scene: c.id };
  if (c.id === 'ride') Object.assign(o, { phase: c.phase, s: +c.s.toFixed(1), D: +c.D.toFixed(1), v: +c.v.toFixed(2), dest: c.dest?.key, dir: c.dir });
  else Object.assign(o, { station: c.station?.key, tracks: c.tracks.map((t) => `${t.side}:${t.state} x=${t.x.toFixed(1)} eta=${Number.isFinite(t.eta) ? t.eta.toFixed(0) : '-'} aboard=${t.aboard} door=${t.doorOpen.toFixed(2)} ride=${t.ride?.state ?? '-'}`), pis: document.querySelector('.pis-platform')?.innerText.replace(/\n/g, ' | ') });
  const p = window.gzl1.player.position; o.player = [p.x, p.z].map((x) => +x.toFixed(2)); o.yaw = +window.gzl1.player.yaw.toFixed(2);
  return o;
});
{
  const page = await mk();
  await page.goto('http://localhost:5173/?lang=zh&scene=platform&station=DSK&arrival=escalator', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(1000);
  console.log('escalator', JSON.stringify(await st(page)));
  await page.evaluate(() => { window.gzl1.current.tracks.find((t) => t.side === 'S').eta = 34; });
  await page.waitForTimeout(12000);
  console.log('arriving', JSON.stringify(await st(page)));
  // look at the arriving train from the platform edge
  await page.evaluate(() => window.gzl1.player.teleport(-20, 4.6, Math.PI / 2 + 0.5, -0.05));
  await page.waitForTimeout(2500);
  await page.screenshot({ path: '../.tmp/i2310_d_train_arriving.png' });
  await page.waitForFunction(() => window.gzl1.current.tracks.find((t) => t.side === 'S').state === 'standing' && window.gzl1.current.tracks.find((t) => t.side === 'S').doorOpen > 0.9, null, { timeout: 60000 });
  console.log('standing', JSON.stringify(await st(page)));
  await page.screenshot({ path: '../.tmp/i2310_e_train_standing.png' });
  // board through a door gap
  await page.evaluate(() => { const tr = window.gzl1.current.tracks.find((t) => t.side === 'S'); const g = tr.gaps[14]; window.gzl1.player.teleport((g[0] + g[1]) / 2, tr.psdZ + 0.7, Math.PI, 0); });
  await page.waitForTimeout(800);
  console.log('boarded', JSON.stringify(await st(page)));
  await page.waitForFunction(() => window.gzl1.current.id === 'ride', null, { timeout: 60000 });
  await page.waitForTimeout(700);
  console.log('ride', JSON.stringify(await st(page)));
  await page.screenshot({ path: '../.tmp/i2310_f_ride_after_board.png' });
  await page.close();
}
{
  const page = await mk();
  await page.goto('http://localhost:5173/?lang=zh&scene=ride&from=DSK&to=LSLY', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(5000);
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => window.gzl1.current.id === 'platform', null, { timeout: 60000 });
  await page.waitForTimeout(600);
  console.log('westbound handoff', JSON.stringify(await st(page)));
  await page.waitForFunction(() => window.gzl1.current.tracks.some((t) => t.state === 'standing' && t.doorOpen > 0.9), null, { timeout: 60000 });
  console.log('westbound standing', JSON.stringify(await st(page)));
  await page.screenshot({ path: '../.tmp/i2310_g_westbound_doors.png' });
  await page.close();
}
console.log(errors.length ? 'ERRORS\n' + errors.join('\n') : 'no errors');
await browser.close();
