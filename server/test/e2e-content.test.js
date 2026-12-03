import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildApp } from '../src/app.js';
import { loadContent } from '../src/content.js';

test('real content: visitor rides Line 1, explores DSK, stamps a passport and orders two dishes', async t => {
  const varDir = await mkdtemp(path.join(tmpdir(), 'gzl1-dsk-'));
  let app;
  t.after(async () => {
    try { await app?.close(); } finally { await rm(varDir, { recursive: true, force: true }); }
  });
  app = await buildApp({ contentDir: '../data/content', varDir, logger: false });
  // Startup tolerates invalid content. Surface the underlying file/field diagnostic in CI.
  if (!app.content.line) loadContent(app.settings.contentDir);
  let headers = {};
  async function request(method, route, expected, payload) {
    const response = await app.inject({ method, url: '/api/v1' + route, headers, payload });
    assert.equal(response.statusCode, expected, `${method} ${route} ${JSON.stringify(payload?.ref ?? '')}: ${response.body}`);
    return response.json();
  }
  const visitor = await request('POST', '/visitors', 201, { lang: 'zh' });
  headers = { authorization: `Bearer ${visitor.token}` };
  const { stations } = await request('GET', '/line', 200);
  assert.equal(stations.length, 16, 'line.json station count');
  assert.equal(stations.filter(s => s.explorable).length, 6, 'line.json explorable station count');
  const station = await request('GET', '/stations/DSK', 200);
  assert.equal(station.key, 'DSK');
  const exit = (ref, status = 200) => request('POST', '/stations/DSK/exit', status, { ref });
  assert.equal((await exit('B', 404)).error.code, 'not_found');
  const closed = await exit('A');
  assert.equal(closed.open, false);
  assert.equal(closed.reason, 'closed');
  for (const ref of ['E', 'F']) assert.match(closed.message.zh, new RegExp(`\\b${ref}\\b`));
  const unavailable = await exit('C');
  assert.equal(unavailable.open, false);
  assert.equal(unavailable.reason, 'no_scene');
  const open = await exit('F');
  assert.equal(open.open, true);
  for (const field of ['x', 'y', 'heading']) assert.ok(Number.isFinite(open.spawn?.[field]), `DSK exit F spawn.${field}`);
  assert.ok(open.visitToken, 'DSK exit F visitToken');

  const spot = station.checkinSpots.find(s => s.id === 'DSK-CK1');
  assert.ok(spot, 'DSK missing checkin spot DSK-CK1');
  const checkin = (dx, status) => request('POST', '/checkins', status, {
    stationKey: station.key, spotId: spot.id, visitToken: open.visitToken, position: { x: spot.x + dx, y: spot.y },
  });
  const stamp = await checkin(0, 201);
  assert.equal(stamp.created, true);
  assert.match((await checkin(30, 400)).error.message, /radius/);
  const passport = await request('GET', '/passport', 200);
  assert.deepEqual(passport.stamps.map(s => [s.id, s.spotId]), [[stamp.id, spot.id]]);
  const { npcs } = await request('GET', '/stations/DSK/npcs', 200);
  for (const role of ['staff', 'waiter']) assert.ok(npcs.some(n => n.role === role), `DSK missing NPC role ${role}`);

  const restaurant = station.shops.find(s => s.id === 'DSK-S2');
  assert.equal(restaurant?.kind, 'restaurant', 'DSK-S2 restaurant');
  const dishes = restaurant.products.filter(p => p.kind === 'dish').slice(0, 2);
  assert.equal(dishes.length, 2, 'DSK-S2 needs two visible dishes');
  const items = dishes.map(p => ({ productId: p.id, qty: 1 }));
  const order = await request('POST', '/orders', 201, { shopId: restaurant.id, items });
  assert.equal(order.status, 'demo_placed');
  assert.deepEqual(order.items.map(i => i.productId), items.map(i => i.productId));
  const goods = station.shops.flatMap(s => s.products).find(p => p.kind === 'goods');
  assert.ok(goods, 'DSK needs a visible goods product for the mixed order');
  const mixed = await request('POST', '/orders', 400, { shopId: restaurant.id, items: [...items, { productId: goods.id, qty: 1 }] });
  assert.equal(mixed.error.code, 'bad_request');
});
