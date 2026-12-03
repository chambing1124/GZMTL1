import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { loadContent } from '../src/content.js';
import { serverDir } from '../src/config.js';

const fixtures = path.join(import.meta.dirname, 'fixtures/content');
const cli = (dir) =>
  spawnSync(process.execPath, ['scripts/validate-content.mjs', '--dir', dir], {
    cwd: serverDir,
    encoding: 'utf8',
  });
test('content CLI validates fixtures, reports file errors and exits nonzero', async (t) => {
  const ok = cli(fixtures);
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /16 line stations, 2 station files, 3 products/);
  const workspace = path.join(serverDir, 'var/tests');
  await mkdir(workspace, { recursive: true });
  const dir = await mkdtemp(path.join(workspace, 'content-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const missing = cli(dir);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /line.json/);
  await cp(fixtures, dir, { recursive: true });
  await writeFile(path.join(dir, 'stations/CJC.json'), '{}');
  const malformed = cli(dir);
  assert.notEqual(malformed.status, 0);
  assert.match(malformed.stderr, /stations\/CJC.json.key/);
});

test('content validation checks ownership, global uniqueness, topology, scene exits and field types', async (t) => {
  const workspace = path.join(serverDir, 'var/tests');
  await mkdir(workspace, { recursive: true });
  const dir = await mkdtemp(path.join(workspace, 'invalid-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(fixtures, dir, { recursive: true });
  const changes = [
    ['line.json', (d) => d.stations.pop(), /16 stations/],
    ['line.json', (d) => (d.stations[0].name.zh = '其它'), /Expected line/],
    ['line.json', (d) => (d.stations[1].key = d.stations[0].key), /Duplicate/],
    ['line.json', (d) => (d.stations[1].order = 2), /order/],
    ['line.json', (d) => (d.stations[0].explorable = true), /Missing stations/],
    ['line.json', (d) => d.segments.pop(), /Missing adjacent/],
    ['line.json', (d) => (d.segments[0].to = 'TYXL'), /Nonadjacent/],
    ['line.json', (d) => d.segments.push(d.segments[0]), /Duplicate segment/],
    ['line.json', (d) => (d.memories[0].segment = 'arbitrary'), /memory segment/],
    ['line.json', (d) => (d.stations[0].xy = [1]), /xy/],
    ['stations/CJC.json', (d) => (d.key = 'XMK'), /key mismatch/],
    ['stations/CJC.json', (d) => (d.exits[0].scene = false), /open scene/],
    ['stations/CJC.json', (d) => delete d.exits[0].spawn, /needs spawn/],
    ['stations/CJC.json', (d) => (d.exits[1].ref = 'B'), /Duplicate/],
    ['stations/CJC.json', (d) => (d.exits[0].ref = '../'), /ref/],
    ['stations/CJC.json', (d) => (d.infoPoints[0].id = 'M01'), /Duplicate id/],
    ['stations/CJC.json', (d) => (d.checkinSpots[0].radius = -5), /radius/],
    ['stations/CJC.json', (d) => delete d.intro.en, /intro.en/],
    ['stations/CJC.json', (d) => d.shops[0].products.push('XMK-P1'), /product reference/],
    ['stations/CJC.json', (d) => d.shops[0].products.push('absent'), /product reference/],
    ['commerce.json', (d) => (d.products[0].shopId = 'absent'), /Unknown shop/],
    ['commerce.json', (d) => (d.products[0].id = 'CJC-S1'), /Duplicate id/],
    ['commerce.json', (d) => (d.products[0].links.cn = 'javascript:void(0)'), /links.cn/],
    ['commerce.json', (d) => (d.products[0].price.amount = '88'), /price.amount/],
  ];
  for (const [file, change, pattern] of changes) {
    const target = path.join(dir, file);
    const raw = await readFile(path.join(fixtures, file));
    const doc = JSON.parse(raw);
    change(doc);
    await writeFile(target, JSON.stringify(doc));
    assert.throws(() => loadContent(dir), pattern);
    await writeFile(target, raw);
  }
});
