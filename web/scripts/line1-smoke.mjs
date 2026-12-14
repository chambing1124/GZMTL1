// Run with Vite and the API started. Exercise the real loaded audio and the train transfer.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL || 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_PATH || undefined,
  channel: process.env.BROWSER_PATH ? undefined : 'msedge',
  args: ['--enable-gpu', '--autoplay-policy=no-user-gesture-required'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 675 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    window.played = [];
    HTMLMediaElement.prototype.play = function () {
      if (this.src.includes('/audio/line1/')) {
        this.addEventListener('playing', () => window.played.push(this.src.split('/').pop()), { once: true });
      }
      return play.call(this);
    };
  });
  await page.goto(base + '?scene=ride&from=CJC&to=XMK');
  await page.waitForFunction(() => window.__gzl1Ready && window.gzl1.current?.id === 'ride');
  await page.waitForFunction(() => window.gzl1.current?.prep?.state === 'ready', null, { timeout: 120000 });
  await page.waitForFunction(() => window.gzl1.current?.phase === 'run' && window.played.length);
  const original = await page.evaluate(() => {
    const c = window.gzl1.current;
    c.s = c.D - 510;
    c.v = 18;
    c.timeScale = 2;
    const led = c.carGroup.getObjectByName('Line1_LED');
    return { car: c.carGroup.uuid, led: led.uuid, offset: led.material.map.offset.x };
  });
  await page.waitForFunction(() => window.gzl1.current?.id === 'stationworld', null, { timeout: 60000 });
  const approach = await page.evaluate(() => {
    const service = window.gzl1.current.services.find(s => s.occupied);
    const led = service.car.getObjectByName('Line1_LED');
    return { car: service.car.uuid, led: led.uuid, offset: led.material.map.offset.x,
      remaining: -service.distance, aperture: service.aperture, phase: service.phase };
  });
  assert.equal(approach.car, original.car);
  assert.equal(approach.led, original.led);
  assert.notEqual(approach.offset, original.offset);
  assert.equal(approach.aperture, 0);
  assert.equal(approach.phase, 'arriving');
  assert.ok(approach.remaining > 0 && approach.remaining <= 150);
  await page.waitForFunction(() => window.gzl1.current.services.some(s => s.occupied && s.aperture > 0.94),
    null, { timeout: 60000 });
  const played = await page.evaluate(() => window.played);
  assert.deepEqual(played, ['XMK-next.wav', 'XMK-approach.wav', 'XMK-arrived.wav']);
  assert.deepEqual(errors, []);
  console.log({ original, approach, played });
} finally {
  await browser.close();
}
