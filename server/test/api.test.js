import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildApp } from '../src/app.js';
import { serverDir } from '../src/config.js';

const fixtures = path.join(import.meta.dirname, 'fixtures/content');
const base = '/api/v1';
const adminHeaders = { 'x-admin-token': 'fixture-admin' };
const bearer = (u) => ({ authorization: 'Bearer ' + u.token });
const jpg = Buffer.from('ffd8ffe0', 'hex');
const png = Buffer.from('89504e470d0a1a0a', 'hex');
const webp = Buffer.from('RIFF0000WEBP');
async function sandbox(t, options = {}) {
  const workspace = path.join(serverDir, 'var', 'tests');
  await mkdir(workspace, { recursive: true });
  const temp = await mkdtemp(path.join(workspace, 'run-'));
  const settings = {
    varDir: path.join(temp, 'var'),
    contentDir: path.join(temp, 'content'),
    webDist: path.join(temp, 'dist'),
    logger: false,
    publicBaseUrl: 'https://tour.example',
    adminToken: adminHeaders['x-admin-token'],
    tokenSecret: '',
    ...options,
  };
  await cp(fixtures, settings.contentDir, { recursive: true });
  let now = Date.UTC(2026, 1, 1);
  let app;
  async function start() {
    app = await buildApp({ ...settings, now: () => now });
  }
  t.after(async () => {
    await app?.close();
    await rm(temp, { recursive: true, force: true });
  });
  await start();
  return {
    get app() {
      return app;
    },
    settings,
    tick: (ms) => {
      now += ms;
    },
    restart: async () => {
      await app.close();
      await start();
    },
    send: (method, url, payload, headers) => app.inject({ method, url, payload, headers }),
  };
}
function expect(r, status, code) {
  assert.equal(r.statusCode, status, r.body.slice(0, 300));
  if (code) {
    assert.deepEqual(Object.keys(r.json()), ['error']);
    assert.deepEqual(Object.keys(r.json().error).sort(), ['code', 'message']);
    assert.equal(r.json().error.code, code);
  }
  return r;
}
async function user(h, data) {
  return expect(await h.send('POST', base + '/visitors', data), 201).json();
}
async function leave(h, u, key = 'CJC', ref = 'b') {
  return expect(
    await h.send('POST', base + '/stations/' + key + '/exit', { ref }, u ? bearer(u) : undefined),
    200,
  ).json();
}
const check = (h, u, data) => h.send('POST', base + '/checkins', data, bearer(u));
async function claim(h, u, stationKey = 'CJC') {
  const { visitToken } = await leave(h, u, stationKey);
  const data = { stationKey, spotId: stationKey + '-CK1', visitToken, position: { x: 6, y: 8 } };
  return { data, stamp: expect(await check(h, u, data), 201).json() };
}
const patch = (h, id, body) => h.send('PATCH', base + '/admin/products/' + id, body, adminHeaders);
const reload = (h) => h.send('POST', base + '/admin/reload-content', undefined, adminHeaders);
async function rewrite(dir, file, change) {
  const name = path.join(dir, file);
  const doc = JSON.parse(await readFile(name, 'utf8'));
  change(doc);
  await writeFile(name, JSON.stringify(doc));
}

test('health, line, station summary/detail and public product contract', async (t) => {
  const h = await sandbox(t);
  const health = expect(await h.send('GET', base + '/health'), 200);
  const { ok, version, time, contentVersion } = health.json();
  assert.equal(ok, true);
  assert.equal(version, '1.0.0');
  assert.match(contentVersion, /^[a-f\d]{64}$/);
  assert.equal(time, new Date(time).toISOString());
  assert.equal(health.headers['x-content-type-options'], 'nosniff');
  assert.equal(health.headers['x-frame-options'], 'SAMEORIGIN');
  assert.equal(health.headers['referrer-policy'], 'strict-origin-when-cross-origin');
  const line = (await h.send('GET', base + '/line')).json();
  assert.deepEqual(line, { ...JSON.parse(await readFile(path.join(fixtures, 'line.json'))), contentVersion });
  const { stations } = (await h.send('GET', base + '/stations')).json();
  assert.deepEqual(
    stations.map((s) => s.key),
    ['CJC', 'XMK'],
  );
  const s = (await h.send('GET', base + '/stations/CJC')).json();
  assert.deepEqual(stations[0], {
    key: s.key,
    name: s.name,
    level: s.level,
    platformType: s.platformType,
    transfers: s.transfers,
    intro: s.intro,
    sceneExitCount: 1,
    infoPointCount: 1,
    checkinSpotCount: 1,
    shopCount: 1,
  });
  assert.ok(s.exits.every((e) => !('spawn' in e)));
  const product = (await h.send('GET', base + '/products/CJC-P1')).json();
  assert.deepEqual(s.shops[0].products[0], { ...product, links: product.buy });
  assert.deepEqual(product.buy, { cn: true, global: false });
  assert.ok(!('links' in product));
  const listed = (await h.send('GET', base + '/shops?station=CJC')).json().shops;
  assert.deepEqual(
    listed.map((shop) => shop.id),
    s.shops.map((shop) => shop.id),
  );
  assert.deepEqual(listed[0].products[0], product);
  assert.equal((await h.send('GET', base + '/shops')).json().shops.length, 2);
  for (const url of ['/stations/XL', '/stations/ZZ', '/products/absent', '/unknown'])
    expect(await h.send('GET', base + url), 404, 'not_found');
  expect(await h.send('GET', base + '/shops?station=%2F'), 400, 'bad_request');
});

test('optional visitor body, profile validation, token storage and authentication', async (t) => {
  const h = await sandbox(t);
  const u = await user(h);
  assert.equal(u.lang, 'zh');
  assert.equal(u.nickname, '');
  assert.match(u.token, /^[\w-]{43}$/);
  assert.match(u.visitorId, /^v_[\da-f-]{36}$/);
  const stored = h.app.db.prepare('SELECT * FROM visitors').get();
  assert.equal(stored.tokenHash, createHash('sha256').update(u.token).digest('hex'));
  assert.ok(!Object.values(stored).includes(u.token));
  const data = expect(
    await h.send('PATCH', base + '/me', { nickname: '李\u0000明', lang: 'en' }, bearer(u)),
    200,
  ).json();
  assert.equal(data.nickname, '李明');
  assert.equal(data.checkinCount, 0);
  assert.equal(data.lang, 'en');
  assert.deepEqual((await h.send('GET', base + '/me', undefined, bearer(u))).json(), data);
  for (const [method, route, body] of [
    ['GET', '/me'],
    ['PATCH', '/me', {}],
    ['GET', '/passport'],
  ])
    expect(await h.send(method, base + route, body), 401, 'unauthorized');
  expect(
    await h.send('GET', base + '/me', undefined, { authorization: 'Bearer wrong' }),
    401,
    'unauthorized',
  );
  for (const body of [{ nickname: '名'.repeat(25) }, { lang: 'fr' }, { token: 'abc' }])
    expect(await h.send('POST', base + '/visitors', body), 400, 'bad_request');
  expect(await h.send('PATCH', base + '/me', { lang: 123 }, bearer(u)), 400, 'bad_request');
});

test('exit statuses, correct exit hints, anonymous entry and six-hour signed authorization', async (t) => {
  const h = await sandbox(t);
  const anonymous = await leave(h);
  assert.deepEqual(anonymous.spawn, { x: 3, y: 4, heading: 90 });
  assert.equal(anonymous.sceneId, 'CJC');
  assert.equal(anonymous.reason, 'scene');
  assert.equal(anonymous.ref, 'B');
  assert.ok(!('visitToken' in anonymous));
  for (const [ref, reason] of Object.entries({
    A: 'no_scene',
    C: 'under_construction',
    D: 'closed',
    E: 'planned',
  })) {
    const result = await leave(h, null, 'CJC', ref);
    assert.equal(result.open, false);
    assert.equal(result.reason, reason);
    assert.match(result.message.zh, /B 出口/);
    assert.match(result.message.en, /exit B/);
    assert.ok(!('spawn' in result || 'visitToken' in result));
  }
  const u = await user(h);
  const second = await user(h);
  const auth = await leave(h, u);
  assert.equal(Date.parse(auth.visitTokenExpiresAt) - Date.parse(u.createdAt), 21600000);
  const data = {
    stationKey: 'CJC',
    spotId: 'CJC-CK1',
    visitToken: auth.visitToken,
    position: { x: 3, y: 4 },
  };
  async function rejected(u, changes, reason) {
    const r = expect(await check(h, u, { ...data, ...changes }), 403, 'forbidden');
    assert.match(r.json().error.message, reason);
  }
  await rejected(second, {}, /visitor/);
  await rejected(u, { stationKey: 'XMK', spotId: 'XMK-CK1' }, /station/);
  const [payload, signature] = auth.visitToken.split('.');
  await rejected(
    u,
    { visitToken: payload + '.' + (signature[0] === 'A' ? 'B' : 'A') + signature.slice(1) },
    /signature/,
  );
  expect(await check(h, u, { ...data, position: { x: 6.01, y: 8 } }), 400, 'bad_request');
  expect(await check(h, u, { ...data, spotId: 'absent' }), 404, 'not_found');
  expect(await check(h, u, { ...data, stationKey: 'ZZ' }), 404, 'not_found');
  expect(await h.send('POST', base + '/checkins', data), 401, 'unauthorized');
  h.tick(21600000);
  await rejected(u, {}, /expired/);
  const url = base + '/stations/CJC/exit';
  expect(await h.send('POST', url, { ref: 'F' }), 404, 'not_found');
  expect(await h.send('POST', url, { ref: 'ABCD' }), 400, 'bad_request');
  expect(await h.send('POST', url, { ref: 'B' }, { authorization: 'Bearer bad' }), 401, 'unauthorized');
});

test('concurrent idempotency, station serials, passport milestones and persistent credentials', async (t) => {
  const h = await sandbox(t);
  const u = await user(h);
  const next = await user(h);
  const passport = async () =>
    expect(await h.send('GET', base + '/passport', undefined, bearer(u)), 200).json();
  assert.deepEqual((await passport()).badges, []);
  const auth = await leave(h, u);
  const data = {
    stationKey: 'CJC',
    spotId: 'CJC-CK1',
    visitToken: auth.visitToken,
    position: { x: 6, y: 8 },
  };
  const replies = await Promise.all(Array.from({ length: 5 }, () => check(h, u, data)));
  assert.deepEqual(replies.map((r) => r.statusCode).sort(), [200, 200, 200, 200, 201]);
  const first = replies.find((r) => r.statusCode === 201).json();
  assert.match(first.shareCode, /^[A-Za-z0-9]{10}$/);
  assert.equal(first.serial, 'L1-CJC-000001');
  for (const r of replies) assert.deepEqual(r.json(), { ...first, created: r.statusCode === 201 });
  assert.equal((await claim(h, next)).stamp.serial, 'L1-CJC-000002');
  await h.restart();
  assert.equal((await check(h, u, data)).json().id, first.id);
  h.tick(3000);
  const last = (await claim(h, u, 'XMK')).stamp;
  assert.equal(last.serial, 'L1-XMK-000001');
  const p = await passport();
  assert.deepEqual(p.progress, { visited: 2, total: 2, stations: { CJC: true, XMK: true } });
  assert.deepEqual(
    p.badges.map((b) => [b.id, b.earnedAt]),
    [
      ['first_stamp', first.createdAt],
      ['xiguan_walker', last.createdAt],
      ['line1_complete', last.createdAt],
    ],
  );
  assert.equal(p.stamps.length, 2);
  assert.ok(p.stamps.every((s) => !('created' in s)));
  assert.equal((await h.send('GET', base + '/me', undefined, bearer(u))).json().checkinCount, 2);
});

test('owner-only card upload, size boundary, magic bytes, overwrite, cache and old URL removal', async (t) => {
  const h = await sandbox(t);
  const u = await user(h);
  const other = await user(h);
  const { stamp } = await claim(h, u);
  const url = base + '/checkins/' + stamp.id + '/card';
  const upload = (type, bytes, who = u) =>
    h.send('PUT', url, bytes, { 'content-type': type, ...bearer(who) });
  expect(await h.send('PUT', url, png, { 'content-type': 'image/png' }), 401, 'unauthorized');
  expect(await upload('image/png', png, other), 403, 'forbidden');
  expect(await upload('image/svg+xml', png), 415, 'unsupported_media_type');
  expect(await upload('image/jpeg', png), 415, 'unsupported_media_type');
  expect(await upload('image/webp', Buffer.from('RIFF')), 415, 'unsupported_media_type');
  expect(await upload('image/png', Buffer.alloc(2097153)), 413, 'payload_too_large');
  expect(
    await h.send('PUT', url.replace(stamp.id, 'c_' + '0'.repeat(36)), jpg, {
      'content-type': 'image/jpeg',
      ...bearer(u),
    }),
    404,
    'not_found',
  );
  let previous;
  for (const [type, data, ext] of [
    ['image/png', Buffer.concat([png, Buffer.alloc(2097152 - png.length)]), 'png'],
    ['image/jpeg', jpg, 'jpg'],
    ['image/webp', webp, 'webp'],
  ]) {
    const { cardUrl } = expect(await upload(type, data), 200).json();
    assert.equal(cardUrl, '/cards/' + stamp.id + '.' + ext);
    const card = expect(await h.send('GET', cardUrl), 200);
    assert.deepEqual(card.rawPayload, data);
    assert.match(card.headers['cache-control'], /public, max-age=86400/);
    assert.equal(card.headers['content-type'], type);
    if (previous) expect(await h.send('GET', previous), 404, 'not_found');
    previous = cardUrl;
  }
  assert.equal(
    (await h.send('GET', base + '/passport', undefined, bearer(u))).json().stamps[0].cardUrl,
    previous,
  );
  expect(await h.send('GET', '/cards/secret'), 400, 'bad_request');
  expect(await h.send('GET', '/cards/%2e%2e%2fsecret'), 400, 'bad_request');
});

test('share landing escapes all contexts, switches language and serves a real default image', async (t) => {
  const h = await sandbox(t);
  const u = await user(h, { nickname: '<img src=x>"\'&', lang: 'en' });
  const { stamp } = await claim(h, u);
  await rewrite(h.settings.contentDir, 'stations/CJC.json', (s) => {
    s.name.en = 'Hall <script>"\'&';
  });
  expect(await reload(h), 200);
  const route = '/s/' + stamp.shareCode;
  const html = expect(await h.send('GET', route), 200).body;
  for (const text of [
    '<title>I checked in at Hall &lt;script&gt;&quot;&#39;&amp;',
    '&lt;img src=x&gt;&quot;&#39;&amp;',
    'og:title',
    'og:description',
    'og:image',
    'og:url',
    'summary_large_image',
    'https://tour.example/share-default.jpg',
    'https://tour.example/?station=CJC&amp;from=share',
    stamp.serial,
    stamp.shareUrl,
    'Start exploring',
  ])
    assert.ok(html.includes(text), text);
  assert.ok(!html.includes('<script>'));
  assert.ok((await h.send('GET', '/share-default.jpg')).rawPayload.subarray(0, 3).equals(jpg.subarray(0, 3)));
  const { cardUrl } = expect(
    await h.send('PUT', base + '/checkins/' + stamp.id + '/card', png, {
      ...bearer(u),
      'content-type': 'image/png',
    }),
    200,
  ).json();
  expect(await h.send('PATCH', base + '/me', { lang: 'zh' }, bearer(u)), 200);
  const zh = (await h.send('GET', route)).body;
  assert.ok(zh.includes('我在广州地铁1号线·陈家祠打卡'));
  assert.ok(zh.includes('https://tour.example' + cardUrl));
  for (const code of ['absent', '0000000000'])
    assert.match(expect(await h.send('GET', '/s/' + code), 404).headers['content-type'], /text\/html/);
});

test('purchase redirects preserve stored UTM and fragment, record attribution, handle unavailable channels', async (t) => {
  const h = await sandbox(t);
  const u = await user(h);
  const result = expect(
    await h.send('GET', '/go/CJC-P1?ch=cn&src=modal&v=' + u.visitorId + '&url=https://other.example/'),
    302,
  );
  const dest = new URL(result.headers.location);
  assert.equal(dest.origin, 'https://example.org');
  assert.equal(dest.hash, '#buy');
  assert.deepEqual(Object.fromEntries(dest.searchParams), {
    utm_source: 'shop',
    utm_medium: 'virtual_tour',
    utm_campaign: 'CJC',
    utm_content: 'CJC-P1',
  });
  const unavailable = expect(
    await h.send('GET', '/go/CJC-P1?ch=global&src=share', undefined, bearer(u)),
    200,
  );
  assert.match(unavailable.body, /Link coming soon/);
  assert.match(unavailable.body, /返回/);
  expect(await h.send('GET', '/go/CJC-P2'), 200);
  expect(await h.send('GET', '/go/ZZ'), 404, 'not_found');
  for (const query of ['ch=us', 'src=invalid', 'v=anything'])
    expect(await h.send('GET', '/go/CJC-P1?' + query), 400, 'bad_request');
  const clicks = h.app.db
    .prepare('SELECT productId,visitorId,channel,src FROM clicks ORDER BY rowid')
    .all()
    .map((row) => ({ ...row }));
  assert.deepEqual(clicks, [
    { productId: 'CJC-P1', visitorId: u.visitorId, channel: 'cn', src: 'modal' },
    { productId: 'CJC-P1', visitorId: u.visitorId, channel: 'global', src: 'share' },
    { productId: 'CJC-P2', visitorId: null, channel: 'cn', src: 'scene' },
  ]);
  expect(await patch(h, 'CJC-P1', { links: { cn: 'https://example.org/order?sku=11' } }), 200);
  assert.equal(
    new URL((await h.send('GET', '/go/CJC-P1')).headers.location).searchParams.get('utm_source'),
    'gzl1',
  );
});

test('events filter unknown types, enforce batch and body limits, and aggregate with visits, stamps and clicks', async (t) => {
  const h = await sandbox(t);
  const u = await user(h);
  await claim(h, u);
  const url = base + '/events';
  const events = [
    { type: 'scene_enter', t: 1, stationKey: 'CJC', ref: 'B', id: 'CJC-I1' },
    { type: 'unknown', t: 2 },
  ];
  expect(await h.send('POST', url, { events }, bearer(u)), 204);
  expect(await h.send('POST', url, { events }), 204);
  expect(await h.send('POST', url, { events: Array(50).fill({ type: 'share', t: 0 }) }), 204);
  expect(await h.send('POST', url, { events: Array(51).fill(events[0]) }), 400, 'bad_request');
  expect(await h.send('POST', url, { events: [{ type: 'bad' }] }), 400, 'bad_request');
  expect(await h.send('POST', url, { events }, { authorization: 'invalid' }), 401, 'unauthorized');
  expect(
    await h.send('POST', url, { events: [{ type: 'x'.repeat(65536), t: 1 }] }),
    413,
    'payload_too_large',
  );
  expect(await h.send('POST', url, '{', { 'content-type': 'application/json' }), 400, 'bad_request');
  await h.send('GET', '/go/CJC-P1');
  await h.send('GET', '/go/CJC-P1?ch=global');
  const stats = expect(await h.send('GET', base + '/admin/stats', undefined, adminHeaders), 200).json();
  assert.deepEqual(stats, {
    visitors: 1,
    orders: {},
    checkins: { CJC: 1 },
    clicks: { 'CJC-P1': { cn: 1, global: 1 } },
    events: { scene_enter: 2, share: 50 },
    since: u.createdAt,
  });
  assert.equal(
    h.app.db.prepare('SELECT visitorId FROM events ORDER BY rowid LIMIT 1').get().visitorId,
    u.visitorId,
  );
});

test('administrator access including unset credential, editor page and all product overrides', async (t) => {
  const h = await sandbox(t);
  const list = base + '/admin/products';
  for (const [method, url, body] of [
    ['GET', list],
    ['GET', base + '/admin/stats'],
    ['PATCH', list + '/CJC-P1', { status: 'hidden' }],
    ['POST', base + '/admin/reload-content'],
  ]) {
    expect(await h.send(method, url, body, { 'x-admin-token': 'wrong' }), 403, 'forbidden');
  }
  const html = expect(await h.send('GET', '/admin'), 200).body;
  assert.ok(html.includes('sessionStorage'));
  assert.ok(html.includes('PATCH'));
  const all = expect(await h.send('GET', list, undefined, adminHeaders), 200).json().products;
  assert.equal(all.length, 3);
  assert.match(all[0].links.cn, /https:/);
  for (const changes of [
    { links: { cn: 'file:///etc/file' } },
    { links: { global: 'https://' } },
    { links: { cn: 'https://example.org/' + 'a'.repeat(2048) } },
    { status: 'broken' },
    { price: { amount: -1, currency: 'CNY' } },
    { tags: [] },
    {},
  ])
    expect(await patch(h, 'CJC-P1', changes), 400, 'bad_request');
  expect(await patch(h, 'absent', { status: 'hidden' }), 404, 'not_found');
  const changes = {
    links: { global: 'https://global.example/p' },
    price: { amount: 50, currency: 'USD' },
    name: { zh: '新名', en: 'New' },
    desc: { zh: '新说明', en: 'Revised' },
    images: ['/photo.jpg'],
    status: 'hidden',
  };
  const updated = expect(await patch(h, 'CJC-P1', changes), 200).json();
  assert.equal(updated.links.cn, all[0].links.cn);
  assert.deepEqual(updated.buy, { cn: true, global: true });
  for (const key of ['price', 'name', 'desc', 'images', 'status'])
    assert.deepEqual(updated[key], changes[key]);
  for (const url of [base + '/products/CJC-P1', '/go/CJC-P1'])
    expect(await h.send('GET', url), 404, 'not_found');
  for (const url of [base + '/shops', base + '/stations/CJC'])
    assert.ok(!(await h.send('GET', url)).body.includes('CJC-P1'));
  assert.ok(
    (await h.send('GET', list, undefined, adminHeaders)).json().products.some((p) => p.status === 'hidden'),
  );
  expect(await patch(h, 'CJC-P1', { status: 'live', links: { global: null } }), 200);
  await rewrite(h.settings.contentDir, 'commerce.json', (doc) => {
    doc.products[0].links.cn = null;
    doc.products[0].tags = ['new'];
  });
  const reloaded = expect(await reload(h), 200).json();
  assert.equal(reloaded.ok, true);
  assert.equal(reloaded.contentVersion, (await h.send('GET', base + '/health')).json().contentVersion);
  await h.restart();
  const current = expect(await h.send('GET', base + '/products/CJC-P1'), 200).json();
  assert.deepEqual(current.price, changes.price);
  assert.deepEqual(current.tags, ['new']);
  assert.deepEqual(current.buy, { cn: false, global: false });
  h.settings.adminToken = '';
  await h.restart();
  expect(await h.send('GET', list, undefined, adminHeaders), 403, 'forbidden');
});

test('invalid reload retains last valid snapshot; incomplete startup serves empty content and can recover', async (t) => {
  const h = await sandbox(t);
  const file = path.join(h.settings.contentDir, 'line.json');
  const original = await readFile(file);
  const previous = (await h.send('GET', base + '/health')).json().contentVersion;
  await writeFile(file, '{');
  expect(await reload(h), 400, 'bad_request');
  assert.equal((await h.send('GET', base + '/line')).json().contentVersion, previous);
  await rm(file);
  await h.restart();
  expect(await h.send('GET', base + '/health'), 200);
  for (const name of ['shops', 'stations'])
    assert.deepEqual((await h.send('GET', base + '/' + name)).json()[name], []);
  for (const route of ['/line', '/stations/CJC', '/products/CJC-P1'])
    expect(await h.send('GET', base + route), 404, 'not_found');
  await writeFile(file, original);
  expect(await reload(h), 200);
  expect(await h.send('GET', base + '/stations/CJC'), 200);
});

test('frontend static hosting, SPA deep link, reserved namespaces, CORS and malformed URL', async (t) => {
  const h = await sandbox(t);
  await mkdir(h.settings.webDist);
  await writeFile(path.join(h.settings.webDist, 'index.html'), '<main>Tour</main>');
  await writeFile(path.join(h.settings.webDist, 'asset.txt'), 'asset');
  await h.restart();
  for (const url of ['/', '/ride/CJC', '/missing.png', '/%E7%AB%99'])
    assert.equal(expect(await h.send('GET', url), 200).body, '<main>Tour</main>');
  assert.equal(expect(await h.send('GET', '/asset.txt'), 200).body, 'asset');
  for (const url of ['/api/missing', '/cards/extra/nested'])
    expect(await h.send('GET', url), 404, 'not_found');
  const preflight = expect(
    await h.send('OPTIONS', base + '/me', undefined, {
      origin: 'http://localhost:5173',
      'access-control-request-method': 'PATCH',
    }),
    204,
  );
  assert.equal(preflight.headers['access-control-allow-origin'], 'http://localhost:5173');
  assert.equal(
    (await h.send('GET', base + '/health', undefined, { origin: 'https://other.example' })).headers[
      'access-control-allow-origin'
    ],
    undefined,
  );
  expect(await h.send('GET', base + '/stations/%zz'), 400, 'bad_request');
});

test('all five rate groups have separate windows per IP, return 429 then reset after a minute', async (t) => {
  const h = await sandbox(t);
  const u = await user(h);
  const { stamp, data } = await claim(h, u);
  const calls = [
    ['POST', base + '/visitors', {}, {}, 10, 1],
    ['POST', base + '/checkins', data, bearer(u), 30, 1],
    ['POST', base + '/events', { events: [] }, {}, 60, 0],
    [
      'PUT',
      base + '/checkins/' + stamp.id + '/card',
      png,
      { 'content-type': 'image/png', ...bearer(u) },
      10,
      0,
    ],
    ['GET', base + '/health', undefined, {}, 300, 1],
  ];
  for (const [method, url, body, headers, limit, already] of calls) {
    for (let i = already; i < limit; i++) {
      const r = await h.send(method, url, body, headers);
      assert.ok(r.statusCode < 300, r.body);
    }
    const limited = expect(await h.send(method, url, body, headers), 429, 'rate_limited');
    assert.equal(limited.headers['retry-after'], '60');
    const other = await h.app.inject({ method, url, payload: body, headers, remoteAddress: '192.0.2.8' });
    assert.ok(other.statusCode < 300, other.body);
  }
  h.tick(60000);
  for (const [method, url, body, headers] of calls)
    assert.ok((await h.send(method, url, body, headers)).statusCode < 300);
});

test('eastern pair badge uses the second station arrival time even after repeat checkins', async (t) => {
  const h = await sandbox(t);
  for (const [source, target] of [
    ['CJC', 'LSLY'],
    ['XMK', 'DSK'],
  ]) {
    const original = JSON.parse(await readFile(path.join(fixtures, 'stations', source + '.json')));
    const copy = JSON.parse(JSON.stringify(original).replaceAll(source, target));
    copy.shops = [];
    await writeFile(path.join(h.settings.contentDir, 'stations', target + '.json'), JSON.stringify(copy));
  }
  await rewrite(h.settings.contentDir, 'line.json', (line) => {
    for (const s of line.stations) if (['LSLY', 'DSK'].includes(s.key)) s.explorable = true;
  });
  expect(await reload(h), 200);
  const u = await user(h);
  await claim(h, u, 'DSK');
  h.tick(5000);
  const second = await claim(h, u, 'LSLY');
  h.tick(1000);
  expect(await check(h, u, second.data), 200);
  const p = (await h.send('GET', base + '/passport', undefined, bearer(u))).json();
  assert.deepEqual(
    p.badges.map((b) => b.id),
    ['first_stamp', 'dongshan_dreamer'],
  );
  assert.equal(p.badges[1].earnedAt, second.stamp.createdAt);
  assert.equal(p.progress.total, 4);
  assert.equal(p.progress.visited, 2);
});

const cms = (h, method, route, value) => h.send(method, base + '/admin/content/' + route, value, adminHeaders);
function dialogue() {
  const name = { zh: '店员', en: 'Clerk' };
  return { stationKey: 'CJC', npcs: [{ id: 'CJC-N1', role: 'clerk', name, scene: 'shop', shopId: 'CJC-S1', x: 0, y: 0, heading: 10,
    dialog: { start: 'hello', nodes: { hello: { text: name, options: [{ label: name, next: 'hello', action: 'open_shop' }] }, other: { text: name, options: [] } } } }] };
}

test('NPC defaults, dialog graph, global IDs and full CMS preview/save validation', async t => {
  const h = await sandbox(t), route = 'npcs/CJC', publicUrl = base + '/stations/CJC/npcs';
  assert.deepEqual((await h.send('GET', publicUrl)).json(), { stationKey: 'CJC', npcs: [] });
  const source = dialogue();
  expect(await h.send('PUT', base + '/admin/content/' + route, source), 403);
  const preview = expect(await cms(h,'POST',route + '/validate',source),200).json();
  assert.match(preview.warnings[0], /unreachable/);
  await assert.rejects(readFile(path.join(h.settings.contentDir, route + '.json')), { code: 'ENOENT' });
  for (const mutate of [
    d => d.stationKey = 'XMK', d => d.npcs[0].role = 'passerby', d => d.npcs[0].shopId = 'XMK-S1',
    d => d.npcs[0].id = 'M01', d => d.npcs[0].dialog.start = 'missing',
    d => d.npcs[0].dialog.nodes.other.options.push({ label: source.npcs[0].name, next: 'missing', action: null }),
    d => d.npcs[0].dialog.nodes.hello.options[0].action = 'bad_action',
  ]) {
    const bad = structuredClone(source); mutate(bad);
    assert.ok(expect(await cms(h, 'PUT', route, bad),400).json().errors.length);
  }
  const save = expect(await cms(h, 'PUT', route, source),200).json();
  assert.deepEqual((await h.send('GET', publicUrl)).json(), source);
  await h.restart();
  assert.equal(h.app.content.version, save.contentVersion);
  assert.deepEqual((await h.send('GET', publicUrl)).json(), source);
  const passerby = structuredClone(source); passerby.npcs[0].role = 'passerby'; delete passerby.npcs[0].dialog;
  expect(await cms(h, 'PUT', route, passerby),200);
});

test('CMS retains twenty revisions, rejects invalid edits/restores and atomically restores a selected version', async t => {
  const h = await sandbox(t), route = 'stations/CJC', history = 'history/' + route;
  const file = path.join(h.settings.contentDir, route + '.json');
  const originalBytes = await readFile(file, 'utf8');
  const original = expect(await cms(h, 'GET', route),200).json();
  const changed = structuredClone(original); changed.shops[0].products.push('missing');
  expect(await cms(h,'PUT',route,changed),400);
  assert.equal(await readFile(file, 'utf8'),originalBytes);
  assert.deepEqual((await cms(h,'GET',history)).json().files, []);
  for (let i = 0; i < 22; i++) expect(await cms(h,'PUT',route,{ ...original, revision: i }),200);
  const files = (await cms(h,'GET',history)).json().files;
  assert.equal(files.length,20);
  assert.equal(JSON.parse(await readFile(path.join(h.settings.contentDir,'.history',files[0]))).revision,20);
  expect(await cms(h,'POST',history + '/restore',{ file: '../stations/XMK.json' }),404);
  const restored = expect(await cms(h,'POST',history + '/restore',{ file: files[1] }),200).json();
  assert.equal((await cms(h,'GET',route)).json().revision,19);
  assert.equal((await h.send('GET',base + '/stations/CJC')).json().revision,19);
  await writeFile(path.join(h.settings.contentDir,'.history',files[1]),JSON.stringify(changed));
  expect(await cms(h,'POST',history + '/restore',{ file: files[1] }),400);
  assert.equal(h.app.content.version, restored.contentVersion);
});

test('demo orders enforce ownership, restaurant menu, item limits, currency and immutable price snapshots', async t => {
  const h = await sandbox(t), buyer = await user(h), other = await user(h);
  const url = base + '/orders';
  const order = { shopId: 'CJC-S1', items: [{ productId: 'CJC-P1', qty: 3 }], note: 'demo' };
  const send = (payload, visitor) => h.send('POST',url,payload,visitor && bearer(visitor));
  for (const bad of [ { ...order, items: [] }, { ...order, items: Array(31).fill(order.items[0]) },
    ...[0,21,1.5].map(qty => ({ ...order, items: [{ productId:'CJC-P1', qty }] })),
    { ...order, note: 'x'.repeat(121) }, { ...order, items: [{ productId:'XMK-P1', qty:1 }] } ]) expect(await send(bad),400);
  await rewrite(h.settings.contentDir, 'stations/CJC.json', s => s.shops[0].kind = 'restaurant');
  await rewrite(h.settings.contentDir, 'commerce.json', c => { c.products[1].kind = 'dish'; c.products[1].price.amount = 0.1; });
  expect(await reload(h),200);
  expect(await send(order),400);
  order.items[0].productId = 'CJC-P2';
  const saved = expect(await send(order,buyer),201).json();
  assert.equal(saved.orderNo,'GZL1-20260201-0001'); assert.deepEqual(saved.total,{ amount:0.3,currency:'CNY' });
  assert.equal(saved.status,'demo_placed'); assert.equal(saved.items[0].unitPrice.amount,0.1);
  const anonymous = expect(await send(order),201).json();
  expect(await h.send('GET',url + '/' + anonymous.id,undefined,bearer(buyer)),404);
  for (const headers of [undefined, bearer(other), { authorization:'Bearer invalid' }]) expect(await h.send('GET',url + '/' + saved.id,undefined,headers),404);
  await patch(h,'CJC-P2',{ status:'hidden' }); expect(await send(order),400);
  await h.restart();
  assert.deepEqual(expect(await h.send('GET',url + '/' + saved.id,undefined,bearer(buyer)),200).json(),saved);
  await patch(h,'CJC-P2',{ status:'live', price:{ amount:10,currency:'USD' } });
  await rewrite(h.settings.contentDir,'stations/CJC.json',s => delete s.shops[0].kind); expect(await reload(h),200);
  expect(await send({ ...order, items:[...order.items,{ productId:'CJC-P1',qty:1 }] }),400);
  h.tick(86400000);
  assert.equal(expect(await send(order),201).json().orderNo,'GZL1-20260202-0001');
  assert.deepEqual((await h.send('GET',base + '/admin/stats',undefined,adminHeaders)).json().orders,{ 'CJC-S1':3 });
});

test('orders share a dedicated 20/minute quota and distinct daily serials across concurrent requests', async t => {
  const h = await sandbox(t);
  const place = () => h.send('POST',base + '/orders',{ shopId:'CJC-S1',items:[{ productId:'CJC-P1',qty:20 }] });
  const orders = await Promise.all(Array.from({length:20},place));
  assert.equal(new Set(orders.map(o => expect(o,201).json().orderNo)).size,20);
  expect(await place(),429); h.tick(60000); expect(await place(),201);
});
