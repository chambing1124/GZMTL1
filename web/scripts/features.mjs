// Acceptance checks for feedback items 5-7, 11 and 13 (dev server + backend must be running):
//   node scripts/features.mjs
import { chromium } from 'playwright-core';

const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.env.GZL1_URL || 'http://localhost:5173';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
let fails = 0;
const ok = (cond, msg) => {
  if (!cond) fails++;
  console.log((cond ? 'PASS ' : 'FAIL ') + msg);
};
const errors = [];
const open = async (query, vw = 1280, vh = 720) => {
  const page = await browser.newPage({ viewport: { width: vw, height: vh } });
  page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push('[console] ' + m.text()));
  await page.addInitScript(() => {
    const s = JSON.parse(localStorage.getItem('gzl1.settings') || '{}');
    localStorage.setItem('gzl1.settings', JSON.stringify({ ...s, quality: 'high', headBob: false }));
  });
  await page.goto(BASE + '/?lang=zh&' + query, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(900);
  return page;
};
const text = (page, sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel);
const teleport = (page, x, z, yaw = 0, pitch = -0.05) => page.evaluate(([x, z, yaw, pitch]) => window.gzl1.player.teleport(x, z, yaw, pitch), [x, z, yaw, pitch]);

// ---------------------------------------------------------------- item 5: global wayfinding
{
  const page = await open('scene=concourse&station=DSK&arrival=escalator');
  const g = await page.evaluate(() => ({ text: document.querySelector('.guide-text')?.textContent, goals: window.gzl1.current.guide.goals.length, arrows: window.gzl1.current.guide.marks?.count ?? 0 }));
  ok(!!g.text && g.goals >= 2 && g.arrows > 0, 'item 5 concourse guide: ' + JSON.stringify(g));
  await page.close();
}
{
  const page = await open('scene=city&station=DSK&exit=F');
  const g = await page.evaluate(() => ({ text: document.querySelector('.guide-text')?.textContent, goals: window.gzl1.current.guide.goals.length, arrows: window.gzl1.current.guide.marks?.count ?? 0 }));
  ok(!!g.text && g.goals >= 8 && g.arrows > 0, 'item 5 street guide: ' + JSON.stringify(g));
  await page.close();
}
{
  const page = await open('scene=platform&station=CJC&arrival=train');
  ok(!!(await text(page, '.guide-layer .guide-text')), 'item 5 platform guide shows a goal');
  await page.close();
}
{
  const page = await open('scene=ride&from=XL&to=CJC');
  ok(!!(await text(page, '.guide-layer .guide-text')), 'item 5 ride guide shows a goal');
  await page.close();
}

// ---------------------------------------------------------------- item 6: Tiyu Xilu B exit
{
  const page = await open('scene=city&station=TYXL&exit=B');
  const r = await page.evaluate(() => {
    const sc = window.gzl1.current;
    const p = window.gzl1.player.position;
    const near = (sc.tile.buildings || []).map((b) => {
      const cx = b.poly.reduce((a, q) => a + q[0], 0) / b.poly.length;
      const cy = b.poly.reduce((a, q) => a + q[1], 0) / b.poly.length;
      return Math.hypot(cx - p.x, cy + p.z);
    }).sort((a, b) => a - b)[0];
    const mall = sc.guide.goals.find((g) => g.id === 'shop-TYXL-S3');
    return { near, text: document.querySelector('.guide-text')?.textContent, hasMallGoal: !!mall, goals: sc.guide.goals.length, shops: sc.station.shops.length };
  });
  ok(r.near > 8 && r.hasMallGoal && r.shops >= 4, 'item 6 B exit: street opens ahead, malls and shops reachable: ' + JSON.stringify(r));
  await page.close();
}

// ---------------------------------------------------------------- item 7: Chen Clan Academy interior
{
  const page = await open('scene=city&station=CJC&exit=E');
  const r = await page.evaluate(() => {
    const sc = window.gzl1.current;
    const ck = sc.station.checkinSpots.find((c) => c.id === 'CJC-CK1');
    const y = sc.floorAt(ck.x, -ck.y, 4);
    const lm = sc.station.landmarks.find((l) => l.kind === 'chen_hall');
    return { y: y === null ? null : +y.toFixed(2), d: +Math.hypot(ck.x - lm.x, ck.y - lm.y).toFixed(1), npcs: sc.npcs.map((n) => n.def.id), guide: sc.guide.goals.find((g) => g.id === 'checkin-' + ck.id)?.text?.() };
  });
  ok(r.y !== null && r.y > 0.5 && r.d < 8 && r.npcs.length >= 3, 'item 7 check-in is inside the hall and city NPCs exist: ' + JSON.stringify(r));
  // talk to the guide and open the cultural gifts
  const npc = await page.evaluate(() => {
    const n = window.gzl1.current.npcs.find((x) => x.def.id === 'CJC-CITY1');
    return n ? { x: n.position.x, z: n.position.z } : null;
  });
  if (npc) {
    await teleport(page, npc.x, npc.z + 2.0, 0, 0);
    await page.waitForTimeout(700);
    const f = await page.evaluate(() => { const x = window.gzl1.interactor.focused; if (x) window.gzl1.interactor.activate(); return x ? { id: x.id } : null; });
    await page.waitForTimeout(400);
    const d = await text(page, '.dialog-text');
    ok(f?.id === 'npc-CJC-CITY1' && /陈家祠/.test(d), 'item 7 guide dialogue opens with history: ' + (d || '').slice(0, 40));
    await page.evaluate(() => { const b = [...document.querySelectorAll('.dialog-opt')].find((x) => /文创/.test(x.textContent || '')); b?.click(); });
    await page.waitForTimeout(500);
    const products = await page.evaluate(() => [...document.querySelectorAll('.product-name')].map((x) => x.textContent));
    ok(products.length >= 3, 'item 7 cultural gift panel lists products: ' + JSON.stringify(products));
    await page.screenshot({ path: '../.tmp/features_chen_gifts.png' });
  } else ok(false, 'item 7 guide NPC missing');
  await page.close();
}

// ---------------------------------------------------------------- item 11: coins, restaurants, shops
{
  const page = await open('scene=shop&station=DSK&shop=DSK-S2');
  const before = await page.evaluate(() => ({ coins: JSON.parse(localStorage.getItem('gzl1.wallet.v1') || '{}').coins, npc: window.gzl1.current.npcs[0]?.def.role }));
  ok(before.coins >= 300, 'item 11 starting purse is at least 300: ' + JSON.stringify(before));
  await page.evaluate(() => window.gzl1.current.openMealMenu());
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const it = [...document.querySelectorAll('.menu-item')].find((x) => /白切鸡/.test(x.textContent || ''));
    it?.querySelectorAll('.qty button')[1]?.click();
  });
  await page.waitForTimeout(300);
  const sum = await text(page, '.order-total');
  await page.evaluate(() => { const b = [...document.querySelectorAll('.modal button')].find((x) => /下单/.test(x.textContent || '')); b?.click(); });
  await page.waitForTimeout(1000);
  const paid = await page.evaluate(() => ({ coins: JSON.parse(localStorage.getItem('gzl1.wallet.v1') || '{}').coins, pay: document.querySelector('.receipt-pay')?.textContent }));
  ok(paid.coins === before.coins - 68 && /68/.test(paid.pay || ''), 'item 11 order pays from the purse: ' + JSON.stringify({ before, sum, paid }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await teleport(page, -1.25, -3.3, Math.PI, 0);
  await page.waitForTimeout(700);
  await page.evaluate(() => window.gzl1.interactor.activate());
  await page.waitForTimeout(2200);
  const meal = await page.evaluate(() => ({ meal: window.gzl1.current.meal, seated: window.gzl1.player.seated, eye: window.gzl1.player.opts.eyeHeight }));
  ok(meal.meal === 'served' && meal.seated && meal.eye < 1.3, 'item 11 seated and served: ' + JSON.stringify(meal));
  await page.screenshot({ path: '../.tmp/features_meal.png' });
  await page.evaluate(() => window.gzl1.interactor.activate());
  await page.waitForTimeout(1800);
  await page.evaluate(() => window.gzl1.interactor.activate());
  await page.waitForTimeout(400);
  ok(await page.evaluate(() => !window.gzl1.player.seated && window.gzl1.player.opts.eyeHeight === 1.6), 'item 11 eat and stand up');
  // every explorable station has at least one restaurant and one shop
  const shops = await page.evaluate(async () => {
    const keys = ['XL', 'CJC', 'XMK', 'LSLY', 'DSK', 'TYXL'];
    const out = {};
    for (const k of keys) {
      const d = await (await fetch('/content/stations/' + k + '.json')).json();
      out[k] = { shop: d.shops.filter((s) => (s.kind || 'shop') === 'shop').length, rest: d.shops.filter((s) => s.kind === 'restaurant').length, mall: d.shops.filter((s) => s.kind === 'mall').length };
    }
    return out;
  });
  ok(Object.values(shops).every((s) => s.shop >= 1 && s.rest >= 1), 'item 11 every explorable station has a shop and a restaurant: ' + JSON.stringify(shops));
  await page.close();
}

// ---------------------------------------------------------------- item 13: Guangxiao Temple (Ximenkou)
{
  const page = await open('scene=shop&station=XMK&shop=XMK-S3');
  const r = await page.evaluate(() => ({ temple: window.gzl1.current.temple, w: window.gzl1.current.roomW, npcs: window.gzl1.current.npcs.length, guide: document.querySelector('.guide-text')?.textContent }));
  ok(r.temple && r.w >= 40 && r.npcs === 3, 'item 13 XMK Guangxiao Temple is walk-in: ' + JSON.stringify(r));
  await teleport(page, 0, -10, 0, 0.02);
  await page.waitForTimeout(700);
  await page.screenshot({ path: '../.tmp/features_temple.png' });
  await page.close();
}
{
  const page = await open('scene=city&station=XMK&exit=C');
  const r = await page.evaluate(() => ({ checkins: window.gzl1.current.station.checkinSpots.map((c) => c.id), goals: window.gzl1.current.guide.goals.map((g) => g.id) }));
  ok(r.checkins.includes('XMK-CK2') && r.goals.includes('checkin-XMK-CK2') && r.goals.includes('shop-XMK-S3'), 'item 13 XMK gate check-in and temple goal: ' + JSON.stringify(r));
  await page.close();
}

// ---------------------------------------------------------------- item 13: malls
for (const [id, npcs] of [['TYXL-S3', 3], ['TYXL-S4', 3]]) {
  const page = await open('scene=shop&station=TYXL&shop=' + id);
  const r = await page.evaluate(() => ({ mall: window.gzl1.current.mall, w: window.gzl1.current.roomW, npcs: window.gzl1.current.npcs.length, guide: document.querySelector('.guide-text')?.textContent }));
  ok(r.mall && r.w >= 25 && r.npcs === npcs, 'item 13 ' + id + ' is a walk-in mall: ' + JSON.stringify(r));
  await teleport(page, -6, -3.0, 0, 0);
  await page.waitForTimeout(600);
  const f = await page.evaluate(() => { const x = window.gzl1.interactor.focused; if (x) window.gzl1.interactor.activate(); return x ? x.id : null; });
  await page.waitForTimeout(400);
  const products = await page.evaluate(() => [...document.querySelectorAll('.product-name')].map((x) => x.textContent));
  ok(f === 'mall-directory' && products.length >= 3, 'item 13 ' + id + ' directory and gifts: ' + f + ' ' + JSON.stringify(products));
  await page.screenshot({ path: '../.tmp/features_' + id + '.png' });
  await page.close();
}
{
  const page = await open('scene=city&station=TYXL&exit=B');
  const r = await page.evaluate(() => ({
    checkins: window.gzl1.current.station.checkinSpots.map((c) => c.id),
    goals: window.gzl1.current.guide.goals.map((g) => g.id),
  }));
  ok(r.checkins.includes('TYXL-CK2') && r.checkins.includes('TYXL-CK3') && r.goals.includes('checkin-TYXL-CK2') && r.goals.includes('shop-TYXL-S4'), 'item 13 mall check-ins and guide goals: ' + JSON.stringify(r));
  await page.close();
}

console.log('checks done, failures', fails);
console.log(errors.length ? errors.join('\n') : 'no page errors');
await browser.close();
process.exit(fails ? 1 : 0);
