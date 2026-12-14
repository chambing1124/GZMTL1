import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args: ['--enable-gpu', '--use-angle=d3d11'] });
const base = process.env.BASE_URL || 'http://127.0.0.1:5187/';
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 560 } });
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  if (!process.env.STATIONS_ONLY) {
    const journey = new URLSearchParams({ scene: 'ride', from: process.env.FROM || 'CJC', to: process.env.TO || 'XMK' });
    await page.goto(base + '?' + journey);
    await page.waitForFunction(() => window.__gzl1Ready && window.gzl1.current?.id === 'ride');
    const uuid = await page.evaluate(() => { const c = window.gzl1.current; c.timeScale = 30; return c.carGroup.uuid; });
    await page.waitForFunction(() => window.gzl1.current?.id === 'stationworld', null, { timeout: 120000 });
    const arrival = await page.evaluate(() => { const c = window.gzl1.current, s = c.services.find(s => s.occupied); return { direction: s.dir, uuid: s.car.uuid, remaining: -s.distance, y: c.ctx.player.position.y, doors: s.doors.length }; });
    console.log({ arrival });
    assert.equal(arrival.uuid, uuid); assert.ok(Math.abs(arrival.remaining) < 0.03 && arrival.doors > 0);
    await page.waitForFunction(dir => window.gzl1.current.services.find(s => s.dir === dir).aperture > 0.95, arrival.direction, { timeout: 60000 });
    const move = async dir => page.evaluate(dir => {
      const app = window.gzl1, p = app.player;
      p.enabled = true; p.seated = false; p.yaw = 0; app.input.axes = () => ({ x: 0, y: dir, run: false });
    }, dir);
    await page.evaluate(dir => {
      const c = window.gzl1.current, s = c.services.find(s => s.dir === dir);
      c.ctx.player.teleport(s.car.position.x, s.z, 0);
      c.ctx.player.position.y = c.deckY;
    }, arrival.direction);
    await move(arrival.direction);
    await page.waitForFunction(dir => !window.gzl1.current.services.find(s => s.dir === dir).occupied, arrival.direction, { timeout: 10000 });
    await move(0);
    console.log('Walked out of original train');
    await move(-arrival.direction);
    await page.waitForFunction(dir => window.gzl1.current.services.find(s => s.dir === dir).occupied, arrival.direction, { timeout: 10000 });
    await move(0);
    await page.waitForFunction(() => window.gzl1.current?.id === 'ride', null, { timeout: 120000 });
    assert.equal(await page.evaluate(() => window.gzl1.current.carGroup.uuid), uuid);
    console.log('Boarded and departed in original train');
  }
  for (const key of (process.env.STATIONS || 'XL,CJC,XMK,LSLY,DSK,TYXL').split(',')) {
    await page.goto(base + '?scene=stationworld&start=street&station=' + key);
    await page.waitForFunction(() => window.__gzl1Ready && window.gzl1.current?.id === 'stationworld', null, { timeout: 120000 });
    const audit = await page.evaluate(() => {
      const c = window.gzl1.current, ids = c.ctx.interactor.list().map(i => i.id);
      const count = prefix => ids.filter(id => id.startsWith(prefix)).length;
      return { key: c.station, services: c.services.length, staff: count('npc-'), gates: count('gate-'), exits: count('exit-'), stores: count('stall-'), guide: count('landmark-guide') + count('lsly-guide'), clerks: count('mall-clerk-') };
    });
    const hall = await page.evaluate(async () => {
      const app = window.gzl1, c = app.current, p = app.player;
      const items = c.ctx.interactor.all();
      const gate = items.find(it => it.id === 'gate-4');
      const scene = c.scene.uuid;
      const moveTo = at => { p.teleport(at.x, at.z); p.position.y = at.y; p.syncView(); };
      const activate = it => {
        moveTo(it.position);
        app.interactor.update(app.engine.camera, p.position);
        if (app.interactor.focused?.id !== it.id) throw new Error('unexpected focus ' + app.interactor.focused?.id + ' for ' + it.id);
        app.interactor.activate();
      };
      const entry = items.find(it => it.id === 'metro-entrance-0');
      activate(entry);
      activate(items.find(it => it.id.startsWith('npc-')));
      if (!document.querySelector('.dialog-modal')) throw new Error('Station staff dialog missing');
      app.ui.closeAll();
      const x = gate.position.x, z = gate.position.z;
      const blocked = () => c.collision.crosses(x - 0.7, z, x + 0.7, z, 0.25, 0.45);
      const closed = blocked();
      activate(gate);
      c.concourse.updateEmbeddedGates(0.1);
      const opened = !blocked();
      const exit = items.find(it => it.id.startsWith('exit-'));
      activate(exit);
      const doorX = c.origin.x + 70;
      const outside = c.zone === 'street' && c.collision.crosses(doorX - 0.6, c.origin.z, doorX + 0.6, c.origin.z, 0.25, 0.45);
      activate(entry);
      const sameHall = c.scene.uuid === scene && c.zone === 'station' && p.position.distanceTo(exit.position) < 0.1;
      const down = items.find(it => it.id === 'escalator-down');
      activate(down);
      const heights = [];
      for (let i = 0; i < 32; i++) { c.update(0.1, i / 10); heights.push(p.position.y); }
      const up = items.find(it => it.id === 'escalator-up');
      activate(up);
      for (let i = 0; i < 32; i++) c.update(0.1, i / 10);
      const climb = p.position.y;
      activate(exit);
      for (const stall of items.filter(it => it.id.startsWith('stall-') && !it.id.endsWith('-history'))) {
        activate(stall);
        const deadline = performance.now() + 8000;
        while (!document.querySelector('.product-img img, .product-img svg')) {
          if (performance.now() > deadline) throw new Error('No illustrated products for ' + stall.id);
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        app.ui.closeAll();
      }
      const history = items.find(it => it.id.startsWith('stall-') && it.id.endsWith('-history'));
      activate(history);
      const img = document.querySelector('.paper-body img');
      if (img) await img.decode();
      const illustrated = Boolean(img?.naturalWidth);
      app.ui.closeAll();
      return { closed, opened, outside, sameHall, descent: Math.min(...heights), climb, illustrated };
    });
    console.log(audit, hall);
    assert.ok(hall.closed && hall.opened && hall.outside && hall.sameHall && hall.illustrated && hall.descent < -8.5 && Math.abs(hall.climb - 0.45) < 0.15);
    if (key === 'TYXL') {
      await page.evaluate(() => {
        const app = window.gzl1, clerk = app.interactor.all().find(it => it.id.startsWith('mall-clerk-'));
        app.player.teleport(clerk.position.x, clerk.position.z); app.player.position.y = clerk.position.y;
        clerk.onActivate();
      });
      await page.locator('.menu-item .qty button').last().click();
      await page.locator('.order-bar button').click();
      await page.locator('.receipt').waitFor();
      assert.match(await page.locator('.receipt').innerText(), /广彩|Canton enamel/);
      console.log('Mall receipt verified');
    }
    assert.ok(audit.services === 2 && audit.gates && audit.exits && audit.staff && audit.stores === 3 && (audit.clerks || audit.guide));
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
