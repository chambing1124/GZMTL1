import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const hide = '.hud,.crosshair,.prompt,.paused,.toasts,.minimap,.guide-layer{display:none!important}';
async function shot(url, file, setup) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errs=[]; page.on('pageerror', e=>errs.push(e.message));
  await page.addInitScript(() => { const s=JSON.parse(localStorage.getItem('gzl1.settings')||'{}'); localStorage.setItem('gzl1.settings', JSON.stringify({...s, quality:'high', headBob:false})); });
  await page.goto(url, { waitUntil:'load' });
  await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
  await page.waitForTimeout(1800);
  if (setup) await page.evaluate(setup);
  await page.addStyleTag({ content: hide });
  await page.evaluate(() => { window.gzl1.current.scene.traverse((o) => { if (o.name === 'GuideArrows' || o.type === 'Sprite') o.visible = false; }); });
  await page.evaluate(() => { if(window.gzl1.body?.char) window.gzl1.body.char.visible=false; });
  await page.waitForTimeout(1200);
  await page.screenshot({ path:file });
  console.log(file, 'errors', errs.slice(0,3));
  await page.close();
}
await shot('http://localhost:5173/?lang=zh&scene=city&station=DSK&exit=F', 'C:/Users/18312/GZL1_Project/.dream-loop/current-street.png');
await shot('http://localhost:5173/?lang=zh&scene=shop&station=TYXL&shop=TYXL-S3', 'C:/Users/18312/GZL1_Project/.dream-loop/current-mall.png', () => {
  window.gzl1.player.teleport(-12.2, -2.2, 0, -0.02);
  window.gzl1.player.position.y = 4.7;
});
await browser.close();