// End-to-end UI smoke test in headless Edge (dev server + backend must be running):
//   node scripts/flow.mjs [outDir]
// Drives: title -> platform (DSK, arrived by train) -> staff dialogue -> exit board (wrong exit C, right exit F)
// -> fare gate tap -> street (minimap) -> check-in at the villa corner -> share card -> shop -> restaurant menu -> demo order.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const out = resolve(process.argv[2] || '../.tmp/flow');
mkdirSync(out, { recursive: true });
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const errors = [];
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push('[console] ' + m.text()));
page.on('response', (r) => r.status() >= 500 && errors.push(`[http ${r.status()}] ${r.url()}`));
const eventPosts = [];
page.on('response', (r) => /\/api\/v1\/events$/.test(r.url()) && eventPosts.push(r.status()));
let step = 0;
const shot = async (name) => {
  step++;
  const f = `${out}/${String(step).padStart(2, '0')}_${name}.png`;
  await page.screenshot({ path: f });
  console.log('shot', f);
};
const wait = (ms) => page.waitForTimeout(ms);
const sceneIs = (id) => page.waitForFunction((x) => window.gzl1?.current?.id === x && !document.querySelector('.loading.in'), id, { timeout: 60000 });
const ok = (cond, msg) => console.log((cond ? 'PASS ' : 'FAIL ') + msg);

await page.goto('http://localhost:5173/?lang=zh', { waitUntil: 'load' });
await page.waitForSelector('.title', { timeout: 30000 });
await wait(800);
await shot('title');

// jump to the 东山口 platform, arriving by train
await page.evaluate(() => window.gzl1.platform({ station: 'DSK', arrival: 'train', direction: 1 }));
await sceneIs('platform');
await wait(2500);
await shot('platform_arrival');

// station staff dialogue
const hasStaff = await page.evaluate(() => window.gzl1.interactor.all().some((i) => i.kind === 'talk'));
ok(hasStaff, 'platform has a talkable station staff NPC');
await page.evaluate(() => window.gzl1.interactor.all().find((i) => i.kind === 'talk')?.onActivate());
await wait(600);
await shot('staff_dialog');
const opts = await page.$$eval('.dialog-opt', (els) => els.map((e) => e.textContent));
ok(opts.length >= 3, `staff dialogue offers options: ${opts.join(' | ')}`);
await page.click('.dialog-opt'); // "which exit"
await wait(400);
await shot('staff_dialog_exit');
await page.click('.dialog-opt'); // "show me the exits" -> exit board
await wait(800);
ok(!!(await page.$('.exitboard')), 'exit board opened from the dialogue');
await shot('exit_board');

// wrong exit (C: no street scene) then right exit (F)
const btnC = await page.$('.eb-exit:has(.exit-badge:text-is("C"))');
await btnC?.click();
await wait(1200);
ok(!!(await page.$('.eb-result')), 'wrong exit shows the real-exit message');
await shot('exit_wrong');
const btnF = await page.$('.eb-exit:has(.exit-badge:text-is("F"))');
await btnF?.click();
await page.waitForSelector('.gate-panel', { timeout: 15000 });
await wait(500);
await shot('fare_gate');
await page.click('.gate-card');
await sceneIs('stationworld');
await wait(3000);
await shot('street_exit_F');
ok(true, 'street entered (station-world modular district)');

// walk (teleport) to the check-in spot and stamp
const spot = await page.evaluate(async () => {
  const st = await window.gzl1.api.station('DSK');
  return st.checkinSpots[0];
});
await page.evaluate((s) => window.gzl1.player.teleport(s.x + 1, -s.y, 0, 0), spot);
await wait(800);
await page.evaluate((s) => window.gzl1.checkin('DSK', s.id, { x: s.x + 1, y: s.y }), spot);
await page.waitForSelector('.share', { timeout: 20000 });
await wait(2500);
await shot('checkin_share_card');
const serial = await page.$eval('.share .serial', (e) => e.textContent).catch(() => '');
ok(/L1-DSK-/.test(serial || ''), `stamp serial issued: ${serial}`);
await page.keyboard.press('Escape');
await wait(400);

// passport
await page.evaluate(() => window.gzl1.openPassport());
await page.waitForSelector('.passport', { timeout: 15000 });
await wait(1200);
await shot('passport');
await page.keyboard.press('Escape');
await wait(300);

// shop and restaurant
await page.evaluate(() => window.gzl1.shop({ station: 'DSK', shopId: 'DSK-S1', exitRef: 'F' }));
await sceneIs('shop');
await wait(1500);
await shot('shop_interior');
await page.evaluate(() => window.gzl1.interactor.all().find((i) => i.kind === 'product')?.onActivate());
await wait(700);
await shot('product_detail');
ok(!!(await page.$('.pd-buy')), 'product detail has buy buttons');
await page.keyboard.press('Escape');
// leave the shop: back on the street outside its door, same exit layout
await page.evaluate(() => window.gzl1.interactor.all().find((i) => i.id === 'leave-shop')?.onActivate());
await sceneIs('city');
await wait(1200);
await shot('street_after_shop');
const back = await page.evaluate(() => ({ exit: window.gzl1.current?.params?.exitRef, spawn: window.gzl1.current?.params?.spawn }));
ok(back.exit === 'F' && !!back.spawn, `left the shop back onto the exit F street (spawn ${JSON.stringify(back.spawn)})`);
await page.evaluate(() => window.gzl1.shop({ station: 'DSK', shopId: 'DSK-S2', exitRef: 'F' }));
await sceneIs('shop');
await wait(1200);
await page.evaluate(() => window.gzl1.interactor.all().find((i) => i.kind === 'talk')?.onActivate());
await wait(500);
await shot('waiter_dialog');
await page.click('.dialog-opt'); // see the menu
await page.waitForSelector('.menu-list', { timeout: 10000 });
const plus = await page.$$('.menu-item .qty button:last-child');
if (plus[0]) await plus[0].click();
await wait(150);
const plus2 = await page.$$('.menu-item .qty button:last-child');
if (plus2[1]) await plus2[1].click();
await wait(300);
await shot('menu');
await page.click('.order-bar .btn.primary');
await page.waitForSelector('.receipt', { timeout: 15000 });
await wait(500);
await shot('order_receipt');
const orderNo = await page.$eval('.receipt .row span', (e) => e.textContent).catch(() => '');
ok(/GZL1-\d{8}-/.test(orderNo || ''), `demo order number: ${orderNo}`);

// ride: start a ride XL -> CJC and look at the car + PIS
await page.keyboard.press('Escape');
await page.evaluate(() => window.gzl1.ride({ from: 'XL', to: 'CJC' }));
await sceneIs('ride');
await wait(9000);
await shot('ride_ground_section');

await page.evaluate(() => window.gzl1.api?.flush());
await wait(1500);
ok(eventPosts.length > 0 && eventPosts.every((s) => s === 204 || s === 200), `analytics batches accepted: ${eventPosts.join(',')}`);
console.log(errors.length ? 'ERRORS:\n' + errors.slice(0, 30).join('\n') : 'no page errors');
await browser.close();
