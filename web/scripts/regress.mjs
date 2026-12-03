// Regression checks for the 2026-11 review fixes, in headless Edge (dev server + backend must be running):
//   node scripts/regress.mjs
// Covers: platform kit revisit (cached GLTF), westbound arrival side, title -> picker -> Esc, one passport per
// double press, 360 px title layout, ride HUD vs PIS, ride subtitle after a language switch,
// Continue direction, memory card vs ride strip, train handovers (non-stop run, arrival, N, boarding, timetable).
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
const open = async (vw = 1280, vh = 720) => {
  const page = await browser.newPage({ viewport: { width: vw, height: vh } });
  page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
  return page;
};
const sceneIs = (page, id) =>
  page.waitForFunction((x) => window.gzl1?.current?.id === x && !window.gzl1.busy && !document.querySelector('.loading.in'), id, { timeout: 60000 });
const tris = (page) =>
  page.evaluate(() => {
    let n = 0;
    window.gzl1.current.scene.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const g = o.geometry;
      n += ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.count || 1);
    });
    return Math.round(n);
  });

// 1-2: platform revisits and arrival side
{
  const page = await open();
  await page.goto(`${BASE}/?lang=zh`, { waitUntil: 'load' });
  await page.waitForSelector('.title', { timeout: 30000 });
  await page.evaluate(() => window.gzl1.platform({ station: 'DSK', arrival: 'train', direction: 1 }));
  await sceneIs(page, 'platform');
  const t1 = await tris(page);
  const s1 = await page.evaluate(() => ({ train: window.gzl1.current.train?.position.z, eye: window.gzl1.player.position.z }));
  await page.evaluate(() => window.gzl1.platform({ station: 'CJC', arrival: 'train', direction: -1 }));
  await sceneIs(page, 'platform');
  const t2 = await tris(page);
  const s2 = await page.evaluate(() => ({ train: window.gzl1.current.train?.position.z, eye: window.gzl1.player.position.z }));
  await page.evaluate(() => window.gzl1.platform({ station: 'DSK', arrival: 'escalator', direction: 1 }));
  await sceneIs(page, 'platform');
  const t3 = await tris(page);
  ok(t1 > 20000 && t2 > t1 * 0.6 && t3 > t1 * 0.6, `underground kit keeps its geometry on revisits (tris ${t1} / ${t2} / ${t3})`);
  ok(s1.train > 0 && s1.eye > 0, `eastbound arrival: train and player on the S track side (z ${s1.train?.toFixed(1)}, ${s1.eye.toFixed(1)})`);
  ok(s2.train < 0 && s2.eye < 0, `westbound arrival: train and player on the N track side (z ${s2.train?.toFixed(1)}, ${s2.eye.toFixed(1)})`);
  await page.screenshot({ path: '../.tmp/regress_platform_revisit.png' });
  // the 'find the exit' hint must not follow the player into the next scene
  await page.close();
}

// 3-4: title -> Board -> Esc returns to the title; double P opens one passport
{
  const page = await open();
  await page.goto(`${BASE}/?lang=zh`, { waitUntil: 'load' });
  await page.waitForSelector('.title', { timeout: 30000 });
  await page.waitForTimeout(600);
  await page.click('.title-cta .btn.primary');
  await page.waitForSelector('.linemap', { timeout: 10000 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  ok(!!(await page.$('.title')) && !(await page.$('.linemap')), 'closing the destination picker returns to the title screen');
  await page.evaluate(() => window.gzl1.platform({ station: 'DSK', arrival: 'escalator', direction: 1 }));
  await sceneIs(page, 'platform');
  await page.keyboard.press('KeyP');
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(2500);
  ok((await page.$$('.passport')).length === 1, `double P opens one passport (${(await page.$$('.passport')).length})`);
  await page.close();
}

// 5: 360 px phone title layout
{
  const page = await open(360, 640);
  await page.goto(`${BASE}/?lang=en`, { waitUntil: 'load' });
  await page.waitForSelector('.title', { timeout: 30000 });
  await page.waitForTimeout(600);
  const m = await page.evaluate(() => {
    // .title-bg is scaled 1.04 on purpose (clipped); measure the content
    const right = (sel) => Math.max(...[...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect().right));
    return { main: right('.title-main'), lede: right('.title-lede'), strip: right('.title-strip'), maxBtn: right('.title-cta .btn') };
  });
  ok(Math.max(m.main, m.lede, m.strip, m.maxBtn) <= 361, `title content fits a 360 px screen (${JSON.stringify(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Math.round(v)])))})`);
  await page.screenshot({ path: '../.tmp/regress_title_360.png' });
  await page.close();
}

// 6-7: ride HUD vs PIS, subtitle after language switch
{
  const page = await open(360, 640);
  await page.goto(`${BASE}/?lang=zh&scene=ride&from=XL&to=CJC`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const pis = document.querySelector('.pis').getBoundingClientRect();
    const act = document.querySelector('.hud-actions')?.getBoundingClientRect();
    return { pisTop: pis.top, actBottom: act ? act.bottom : 0 };
  });
  ok(r.pisTop >= r.actBottom - 1, `ride PIS sits below the HUD buttons (pis top ${Math.round(r.pisTop)}, buttons bottom ${Math.round(r.actBottom)})`);
  await page.screenshot({ path: '../.tmp/regress_ride_360.png' });
  await page.evaluate(async () => {
    const { i18n } = await import('/src/core/i18n.ts');
    i18n.set ? i18n.set('en') : (i18n.lang = 'en');
  });
  await page.waitForTimeout(500);
  const sub = await page.evaluate(() => window.gzl1.ui?.location?.secondary);
  ok(!!sub && /^Towards /.test(sub.en) && /^开往/.test(sub.zh), `ride subtitle keeps both languages (${JSON.stringify(sub)})`);
  await page.close();
}

// 9-10: Continue keeps the westbound track; the memory card clears the raised ride strip at 1024 px
{
  const page = await open(1024, 768);
  await page.goto(`${BASE}/?lang=zh`, { waitUntil: 'load' });
  await page.evaluate(() => localStorage.setItem('gzl1.location', JSON.stringify({ scene: 'platform', station: 'CJC', direction: -1 })));
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.title', { timeout: 30000 });
  await page.waitForTimeout(600);
  await page.click('.title-cta .btn:not(.primary):not(.ghost)');
  await sceneIs(page, 'platform');
  const z = await page.evaluate(() => window.gzl1.current.train?.position.z);
  ok(z < 0, `Continue after a westbound arrival keeps the N track (train z ${z?.toFixed(1)})`);
  await page.goto(`${BASE}/?lang=zh&scene=ride&from=XL&to=CJC`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  await page.waitForTimeout(1000);
  const g = await page.evaluate(() => {
    const m = document.querySelector('.memory');
    m.style.transition = 'none';
    m.classList.add('in');
    const a = m.getBoundingClientRect(), b = document.querySelector('.ride-progress').getBoundingClientRect();
    return { memBottom: a.bottom, stripTop: b.top };
  });
  ok(g.memBottom <= g.stripTop + 1, `memory card sits above the ride strip at 1024 px (card bottom ${Math.round(g.memBottom)}, strip top ${Math.round(g.stripTop)})`);
  await page.close();
}

// 11-16: trains (feedback items 2, 3, 10). The loading overlay must never show during these handovers.
const watchLoading = (page) =>
  page.evaluate(() => {
    window.__loadSeen = 0;
    setInterval(() => {
      if (document.querySelector('.loading.in')) window.__loadSeen++;
    }, 50);
  });
const aboardTrack = (page) =>
  page.evaluate(() => {
    const t = window.gzl1.current?.tracks?.find((x) => x.aboard);
    return t ? { side: t.side, state: t.state, x: t.x, door: t.doorOpen, z: window.gzl1.player.position.z, top: t.stop.z } : null;
  });
{
  const page = await open();
  await page.goto(`${BASE}/?lang=zh&scene=ride&from=XL&to=CJC`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  await watchLoading(page);
  const run = await page.evaluate(() => ({ stops: window.gzl1.current.stops.length, dest: window.gzl1.current.dest.key }));
  // 11: N jumps the non-stop run; braking into CJC the platform scene takes over with the player aboard
  await page.waitForTimeout(4500);
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => window.gzl1.current?.id === 'platform', null, { timeout: 60000 });
  const a = await aboardTrack(page);
  ok(run.stops > 2 && run.dest === 'CJC' && a && a.state === 'arriving' && Math.abs(a.z - a.top) < 1.25,
    `ride runs non-stop (${run.stops - 2} stations passed) and hands the braking train to the CJC platform with the player aboard (${a?.side} ${a?.state}, ${a?.x.toFixed(0)} m out)`);
  await page.waitForFunction(() => window.gzl1.current?.tracks.some((t) => t.aboard && t.state === 'standing' && t.doorOpen > 0.9), null, { timeout: 40000 });
  const b = await aboardTrack(page);
  ok(Math.abs(b.x) < 0.05 && b.door > 0.9, `the train stops on the mark and its doors open onto the platform (x ${b.x.toFixed(2)}, doors ${b.door.toFixed(2)})`);
  // 12: N at the platform rides on to the next station (XMK), again without a loading screen
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => window.gzl1.current?.id === 'platform' && window.gzl1.current?.station?.key === 'XMK', null, { timeout: 90000 });
  const seen = await page.evaluate(() => window.__loadSeen);
  ok(seen === 0, `N on the platform: CJC -> ride -> XMK platform with no loading screen (overlay frames ${seen})`);
  await page.close();
}
{
  // 13-14: back down the escalator: next-train board, train drives in, the player boards and rides on
  const page = await open();
  await page.goto(`${BASE}/?lang=zh&scene=platform&station=DSK&arrival=escalator`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  await watchLoading(page);
  await page.waitForTimeout(1200);
  const pis = await page.evaluate(() => [...document.querySelectorAll('.pis-platform .eta')].map((e) => e.textContent));
  ok(pis.length === 2 && pis.every((x) => /^\d\d:\d\d$/.test(x || '')), `platform board counts down both directions (${pis.join(' / ')})`);
  await page.evaluate(() => {
    window.gzl1.current.tracks.find((t) => t.side === 'S').eta = 34;
  });
  await page.waitForTimeout(6000);
  const farX = await page.evaluate(() => window.gzl1.current?.tracks.find((t) => t.side === 'S').x);
  await page.waitForFunction(() => { const t = window.gzl1.current?.tracks.find((x) => x.side === 'S'); return !!t && t.state === 'standing' && t.doorOpen > 0.9; }, null, { timeout: 60000 });
  ok(farX < -100, `the train drives in from the tunnel (${farX.toFixed(0)} m out, then stops with doors open)`);
  await page.evaluate(() => {
    const tr = window.gzl1.current?.tracks.find((t) => t.side === 'S');
    const g = tr.gaps[14];
    window.gzl1.player.teleport((g[0] + g[1]) / 2, tr.psdZ + 0.7, Math.PI, 0);
  });
  await page.waitForFunction(() => window.gzl1.current?.id === 'ride', null, { timeout: 60000 });
  const r = await page.evaluate(() => ({ dest: window.gzl1.current.dest.key, s: window.gzl1.current.s, v: window.gzl1.current.v, seen: window.__loadSeen }));
  ok(r.dest === 'TYXL' && r.s > 100 && r.v > 15 && r.seen === 0, `boarding at DSK hands the departing train to the ride towards TYXL at speed (s ${r.s.toFixed(0)} m, v ${r.v.toFixed(1)}, overlay frames ${r.seen})`);
  await page.close();
}
{
  // 15-16: westbound arrival lands on the N train; stepping off lets it leave and the board shows the next one
  const page = await open();
  await page.goto(`${BASE}/?lang=zh&scene=ride&from=DSK&to=LSLY`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  await page.waitForTimeout(4500);
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => window.gzl1.current?.id === 'platform' && window.gzl1.current?.tracks.some((t) => t.aboard && t.state === 'standing' && t.doorOpen > 0.9), null, { timeout: 90000 });
  const w = await aboardTrack(page);
  ok(w.side === 'N' && w.z < -6.1 && w.z > -9.1, `westbound arrival: player inside the N-track train (z ${w.z.toFixed(2)})`);
  await page.evaluate(() => {
    const tr = window.gzl1.current?.tracks.find((t) => t.aboard);
    const px = window.gzl1.player.position.x;
    const g = tr.gaps.reduce((a, b) => (Math.abs((b[0] + b[1]) / 2 - px) < Math.abs((a[0] + a[1]) / 2 - px) ? b : a));
    window.gzl1.player.teleport((g[0] + g[1]) / 2, tr.psdZ - tr.d * 1.6, 0, 0);
  });
  await page.waitForFunction(() => window.gzl1.current?.tracks.find((t) => t.side === 'N').state === 'departing', null, { timeout: 30000 });
  await page.waitForFunction(() => window.gzl1.current?.tracks.find((t) => t.side === 'N').state === 'away', null, { timeout: 60000 });
  const left = await page.evaluate(() => ({ scene: window.gzl1.current?.id, eta: window.gzl1.current?.tracks.find((t) => t.side === 'N').eta }));
  ok(left.scene === 'platform' && left.eta > 60, `stepping off: the train leaves without the player and the next one is timetabled (${Math.round(left.eta)} s)`);
  await page.close();
}

// 17-20: review fixes. Handover keeps left/right (travel stays on the same side of the view); stepping back
// out of a boarded train or standing in the doorway at closing never carries the player off; at the 西塱
// terminus a westbound train comes in from the east.
{
  const page = await open();
  await page.goto(`${BASE}/?lang=zh&scene=ride&from=XL&to=CJC`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  await page.waitForTimeout(4500);
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => window.gzl1.current?.id === 'ride' && window.gzl1.current.D - window.gzl1.current.s < 200, null, { timeout: 60000 });
  const side = () =>
    page.evaluate(() => {
      const c = window.gzl1.current, y = window.gzl1.player.yaw;
      const right = [Math.cos(y), -Math.sin(y)];
      const travel = c.id === 'ride' ? 1 : c.tracks.find((t) => t.aboard).x > 0 ? -1 : 1; // arriving S train runs +X
      return Math.sign(right[0] * travel);
    });
  const before = await side();
  await page.waitForFunction(() => window.gzl1.current?.id === 'platform', null, { timeout: 60000 });
  const after = await side();
  ok(before !== 0 && before === after, `ride -> platform handover keeps the direction of travel on the same side of the view (${before} / ${after})`);
  await page.close();
}
{
  const page = await open();
  await page.goto(`${BASE}/?lang=zh&scene=platform&station=DSK&arrival=escalator`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  await page.evaluate(() => {
    window.gzl1.current.tracks.find((t) => t.side === 'S').eta = 34;
  });
  await page.waitForFunction(() => { const t = window.gzl1.current?.tracks.find((x) => x.side === 'S'); return !!t && t.state === 'standing' && t.doorOpen > 0.9; }, null, { timeout: 60000 });
  // board, then walk straight back out and wait at the PSD line
  await page.evaluate(() => {
    const tr = window.gzl1.current?.tracks.find((t) => t.side === 'S');
    const g = tr.gaps[14];
    window.gzl1.player.teleport((g[0] + g[1]) / 2, tr.psdZ + 0.7, Math.PI, 0);
  });
  await page.waitForTimeout(500);
  const boarded = await page.evaluate(() => window.gzl1.current?.tracks.find((t) => t.side === 'S').aboard);
  await page.evaluate(() => {
    const tr = window.gzl1.current?.tracks.find((t) => t.side === 'S');
    window.gzl1.player.teleport(window.gzl1.player.position.x, tr.psdZ - 0.4, 0, 0);
  });
  await page.waitForFunction(() => window.gzl1.current?.tracks.find((t) => t.side === 'S').state === 'departing', null, { timeout: 30000 });
  await page.waitForTimeout(4000);
  const st = await page.evaluate(() => ({ scene: window.gzl1.current?.id, aboard: window.gzl1.current?.tracks.find((t) => t.side === 'S').aboard, x: window.gzl1.player.position.x }));
  ok(boarded && st.scene === 'platform' && !st.aboard && Math.abs(st.x + 2.2) < 0.5, `boarding then stepping back out: the train leaves without the player (x ${st.x.toFixed(1)})`);
  // the next train on the other track: stand in its doorway (past the PSD, not in the car) as the doors close
  await page.evaluate(() => {
    window.gzl1.current.tracks.find((t) => t.side === 'N').eta = 34;
  });
  await page.waitForFunction(() => { const t = window.gzl1.current?.tracks.find((x) => x.side === 'N'); return !!t && t.state === 'standing' && t.doorOpen > 0.9; }, null, { timeout: 60000 });
  await page.evaluate(() => {
    const tr = window.gzl1.current?.tracks.find((t) => t.side === 'N');
    const g = tr.gaps[14];
    window.gzl1.player.teleport((g[0] + g[1]) / 2, tr.psdZ - 0.12, 0, 0); // N: past the PSD line is more negative z
    tr.t = 30; // dwell over
  });
  await page.waitForFunction(() => window.gzl1.current?.tracks.find((t) => t.side === 'N').state === 'departing', null, { timeout: 30000 });
  const d = await page.evaluate(() => ({ aboard: window.gzl1.current?.tracks.find((t) => t.side === 'N').aboard, z: window.gzl1.player.position.z }));
  ok(!d.aboard && d.z > -5.88, `standing in the doorway when the doors close: pushed back onto the platform, not carried off (z ${d.z.toFixed(2)})`);
  await page.close();
}
{
  const page = await open();
  await page.goto(`${BASE}/?lang=zh&scene=ride&from=CJC&to=XL`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  await page.waitForTimeout(4500);
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => window.gzl1.current?.id === 'platform', null, { timeout: 90000 });
  const a = await page.evaluate(() => { const t = window.gzl1.current?.tracks.find((x) => x.aboard); return { side: t.side, x: t.x, state: t.state, z: window.gzl1.player.position.z }; });
  ok(a.side === 'S' && a.state === 'arriving' && a.x > 50 && a.z > 6.1, `westbound into the 西塱 terminus: the train comes in from the east on its only track (x ${a.x.toFixed(0)}, player z ${a.z.toFixed(2)})`);
  await page.close();
}

// 21: boarding the westbound train at CJC (next stop: the 西塱 terminus, reached on its single reversed track):
// the handover into the ride keeps the direction of travel on the same side of the view
{
  const page = await open();
  await page.goto(`${BASE}/?lang=zh&scene=platform&station=CJC&arrival=escalator&direction=-1`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  await page.evaluate(() => {
    window.gzl1.current.tracks.find((t) => t.side === 'N').eta = 34;
  });
  await page.waitForFunction(() => { const t = window.gzl1.current?.tracks.find((x) => x.side === 'N'); return !!t && t.state === 'standing' && t.doorOpen > 0.9; }, null, { timeout: 60000 });
  await page.evaluate(() => {
    const tr = window.gzl1.current?.tracks.find((t) => t.side === 'N');
    const g = tr.gaps[14];
    window.gzl1.player.teleport((g[0] + g[1]) / 2, tr.psdZ - 0.7, 0.4, 0); // inside the N train, looking a little off-axis
  });
  const sideNow = () =>
    page.evaluate(() => {
      const c = window.gzl1.current, y = window.gzl1.player.yaw;
      const right = [Math.cos(y), -Math.sin(y)];
      const travel = c.id === 'ride' ? 1 : -1; // the N train runs -X
      return Math.sign(right[0] * travel);
    });
  await page.waitForFunction(() => window.gzl1.current?.tracks.find((t) => t.side === 'N').state === 'departing', null, { timeout: 30000 });
  const before = await sideNow();
  await page.waitForFunction(() => window.gzl1.current?.id === 'ride', null, { timeout: 60000 });
  const after = await sideNow();
  const dest = await page.evaluate(() => window.gzl1.current.dest.key);
  ok(dest === 'XL' && before !== 0 && before === after, `boarding westbound at CJC: the ride to the 西塱 terminus keeps the direction of travel on the same side (${before} / ${after})`);
  await page.close();
}

// 22-26: escalators and concourse (items 9, 12), the six-car train aisle (item 1)
{
  const page = await open();
  await page.goto(`${BASE}/?lang=zh&scene=platform&station=DSK&arrival=escalator`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  await watchLoading(page);
  await page.evaluate(() => window.gzl1.player.teleport(-6.6, 1.45, -Math.PI / 2, 0));
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(800);
  await page.keyboard.up('KeyW');
  const rode = await page.evaluate(() => new Promise((res) => setTimeout(() => res({ y: window.gzl1.player.position.y, posture: window.gzl1.player.posture }), 2500)));
  ok(rode.y > 0.3 && rode.posture === 'ride', `the up escalator carries the player (y ${rode.y.toFixed(2)} m, posture ${rode.posture})`);
  await page.waitForFunction(() => window.gzl1.current?.id === 'concourse' && window.gzl1.player.position.x > 7.3, null, { timeout: 40000 });
  const top = await page.evaluate(() => ({ y: window.gzl1.player.position.y, seen: window.__loadSeen, guide: document.querySelector('.guide-layer .guide')?.textContent || '' }));
  ok(Math.abs(top.y) < 0.05 && top.seen === 0, `riding up hands over to the concourse without a loading screen and steps off at the top (y ${top.y.toFixed(2)}, overlay frames ${top.seen})`);
  ok(/出站/.test(top.guide) && /E|F/.test(top.guide), `the concourse shows the way out to the street-scene exits (${top.guide.slice(0, 40)})`);
  await page.evaluate(() => window.gzl1.player.teleport(8.6, -1.45, Math.PI / 2, 0));
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1000);
  await page.keyboard.up('KeyW');
  await page.waitForFunction(() => window.gzl1.current?.id === 'platform' && window.gzl1.player.position.x < -6.9, null, { timeout: 40000 });
  const down = await page.evaluate(() => ({ y: window.gzl1.player.position.y, seen: window.__loadSeen, rows: document.querySelectorAll('.pis-platform .eta').length }));
  ok(down.y < 0.05 && down.seen === 0 && down.rows > 0, `the down escalator returns to the platform without a loading screen and the train board is up (rows ${down.rows})`);
  await page.close();
}
{
  // back from the street: into the concourse at the exit used
  const page = await open();
  await page.goto(`${BASE}/?lang=zh&scene=concourse&station=DSK&arrival=exit&exit=F`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  const inn = await page.evaluate(() => ({ x: window.gzl1.player.position.x, guide: document.querySelector('.guide-layer .guide')?.textContent || '' }));
  ok(inn.x > 24 && /站台|trains/.test(inn.guide), `coming in from exit F: unpaid side of the gates, guided down to the trains (x ${inn.x.toFixed(1)})`);
  await page.close();
}
{
  // the aisle of the six-car train is walkable from car to car
  const page = await open();
  await page.goto(`${BASE}/?lang=zh&scene=ride&from=XL&to=CJC`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  const reach = await page.evaluate(() => {
    const col = window.gzl1.current.carCollision, P = window.gzl1.player.position.constructor;
    // sweep the aisle centre line in 0.25 m steps, sidestepping within |z| <= 0.3 when blocked
    let x = 2, z = 0, maxX = x;
    for (let i = 0; i < 400 && x < 34; i++) {
      let moved = false;
      for (const dz of [0, 0.15, -0.15, 0.3, -0.3]) {
        const nx = x + 0.25, nz = Math.max(-0.3, Math.min(0.3, z + dz));
        if (col.crosses(x, z, nx, nz)) continue;
        const p = new P(nx, 0, nz);
        col.resolve(p, 0.3);
        if (Math.hypot(p.x - nx, p.z - nz) > 0.05) continue;
        x = nx; z = nz; moved = true; break;
      }
      if (!moved) break;
      maxX = Math.max(maxX, x);
    }
    return maxX;
  });
  ok(reach > 28, `the train aisle is passable into the next car (walked to x ${reach.toFixed(1)}, next car centre 23.2)`);
  await page.close();
}

// 27-33: escalator handover hysteresis, fare gates, Continue from the concourse, guidance (item 5)
const guideOf = (page) =>
  page.evaluate(() => {
    const g = document.querySelector('.guide-layer .guide');
    let arrows = 0;
    window.gzl1.current.scene.traverse((o) => {
      if (o.name === 'GuideArrows') arrows = o.count;
    });
    return { shown: !!g && g.style.display !== 'none', text: g?.querySelector('.guide-text')?.textContent || '', dist: g?.querySelector('.guide-dist')?.textContent || '', arrows };
  });
{
  // stopping on the stair's mid landing right after the handover up: no bounce back down
  const page = await open();
  await page.goto(`${BASE}/?lang=zh&scene=platform&station=DSK&arrival=escalator`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  await page.evaluate(() => window.gzl1.player.teleport(-3, 0, -Math.PI / 2, 0));
  await page.waitForTimeout(6000); // the concourse loads in the background meanwhile
  await page.evaluate(() => window.gzl1.player.teleport(1.3, 0, -Math.PI / 2, 0));
  await page.waitForFunction(() => window.gzl1.current?.id === 'concourse' && !window.gzl1.busy, null, { timeout: 30000 });
  await page.evaluate(() => window.gzl1.player.teleport(0.8, 0, -Math.PI / 2, 0));
  await page.waitForTimeout(9000);
  const still = await page.evaluate(() => ({ id: window.gzl1.current?.id, x: window.gzl1.player.position.x }));
  ok(still.id === 'concourse', `standing on the stair landing after the handover up stays in the concourse (scene ${still.id}, x ${still.x.toFixed(2)})`);

  // fare gates: shut until the card is tapped
  await page.evaluate(() => window.gzl1.player.teleport(22.6, -2.15, -Math.PI / 2, 0));
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW');
  const shut = await page.evaluate(() => window.gzl1.player.position.x);
  await page.evaluate(() => window.gzl1.current.tap(3)); // passage between z -3.2 and -1.1
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW');
  const through = await page.evaluate(() => window.gzl1.player.position.x);
  ok(shut < 23.75 && through > 24.6, `a fare gate stops the player until the card is tapped (x ${shut.toFixed(2)} before, ${through.toFixed(2)} after the tap)`);

  // the concourse guide: way out, with a distance and floor arrows that go around the gates
  await page.evaluate(() => window.gzl1.player.teleport(9.5, 1.45, -Math.PI / 2, 0));
  await page.waitForTimeout(900);
  const g = await guideOf(page);
  ok(g.shown && /出站/.test(g.text) && /\d+ m/.test(g.dist) && g.arrows > 3, `concourse guide: "${g.text.slice(0, 30)}" ${g.dist}, ${g.arrows} floor arrows`);
  await page.keyboard.press('KeyG');
  await page.waitForTimeout(500);
  const g2 = await guideOf(page);
  ok(g2.text !== g.text, `G switches the guide to the next goal ("${g2.text.slice(0, 30)}")`);

  // Continue after the concourse comes back to the concourse (not into a train)
  const loc = await page.evaluate(() => localStorage.getItem('gzl1.location'));
  await page.goto(`${BASE}/?lang=zh`, { waitUntil: 'load' });
  await page.evaluate((l) => localStorage.setItem('gzl1.location', l), loc);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.title', { timeout: 30000 });
  await page.waitForTimeout(600);
  await page.click('.title-cta .btn:not(.primary):not(.ghost)');
  await page.waitForFunction(() => window.gzl1?.current && !window.gzl1.busy && !document.querySelector('.loading.in'), null, { timeout: 60000 });
  const cont = await page.evaluate(() => window.gzl1.current?.id);
  ok(cont === 'concourse' && /concourse/.test(loc), `Continue after the concourse returns to the concourse (saved ${loc}, now ${cont})`);
  await page.close();
}
{
  // platform after arriving by train: the guide leads out of the car to the up escalator
  const page = await open();
  await page.goto(`${BASE}/?lang=zh&scene=platform&station=CJC&arrival=train`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const g = await guideOf(page);
  ok(g.shown && /出站/.test(g.text) && g.arrows >= 1, `platform guide after arriving: "${g.text.slice(0, 34)}" ${g.dist}, ${g.arrows} floor arrows`);
  await page.close();
}
{
  // street: the guide points at the check-in spot; at the spot it says press E
  const page = await open();
  await page.goto(`${BASE}/?lang=zh&scene=city&station=DSK`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  const g = await guideOf(page);
  const n = Number(g.dist.replace(/\D/g, ''));
  ok(g.shown && /打卡|已打卡/.test(g.text) && n > 20 && g.arrows > 3, `street guide: "${g.text.slice(0, 30)}" ${g.dist}, ${g.arrows} floor arrows`);
  const spot = await page.evaluate(() => {
    const c = window.gzl1.current?.station.checkinSpots[0];
    window.gzl1.player.teleport(c.x + 1, -c.y, 0, 0);
    return c.name.zh;
  });
  await page.waitForTimeout(900);
  const at = await guideOf(page);
  ok(/按 E|已打卡/.test(at.text) && at.arrows === 0, `at ${spot} the guide says what to press ("${at.text.slice(0, 30)}"), arrows cleared`);
  await page.close();
}

console.log(errors.length ? 'ERRORS:\n' + errors.slice(0, 20).join('\n') : 'no page errors');
await browser.close();
process.exit(fails ? 1 : 0);
