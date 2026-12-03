import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { lineShape, stationShape, commerceShape, npcShape, validateRelations, validateNpcRelations } from './content-validation.js';
import { fail } from './schema.js';

/** Build and validate a whole snapshot before replacing the active one. */
export function loadContent(dir, { replacement, partial = false } = {}) {
  const hash = createHash('sha256');
  const warnings = [];
  function filenames(type) {
    let files;
    try { files = readdirSync(path.join(dir, type)); }
    catch (error) {
      if (error.code !== 'ENOENT' || (type !== 'npcs' && !partial && replacement?.type !== type)) throw error;
      files = [];
    }
    if (replacement?.type === type) files.push(replacement.key + '.json');
    return [...new Set(files.filter((f) => f.endsWith('.json')))].sort();
  }
  function read(file, shape) {
    const filename = path.join(dir, file);
    const proposed = replacement && file === replacement.type + '/' + replacement.key + '.json';
    const value = proposed ? replacement.value : JSON.parse(readFileSync(filename, 'utf8').replace(/^\uFEFF/, ''));
    const missing = partial && file.startsWith('stations/') ? [] : null;
    shape(value, file, missing);
    if (missing?.length) {
      warnings.push(...missing.map(message => 'Incomplete: ' + message));
      return null;
    }
    hash.update(JSON.stringify([file, proposed ? String(replacement.mtimeNs ?? 'draft') : String(statSync(filename, { bigint: true }).mtimeNs)]));
    return value;
  }
  const line = read('line.json', lineShape);
  const commerce = read('commerce.json', commerceShape);
  const stations = new Map();
  const npcs = new Map();
  const shopStations = new Map();
  for (const file of filenames('stations')) {
    if (!/^[A-Z0-9_-]+\.json$/.test(file)) throw Error('Invalid station filename ' + file);
    const station = read('stations/' + file, stationShape);
    if (!station) continue;
    if (file !== station.key + '.json') throw Error('Station key mismatch in ' + file);
    stations.set(station.key, station);
    for (const shop of station.shops) shopStations.set(shop.id, station.key);
  }
  for (const file of filenames('npcs')) {
    if (!/^[A-Z0-9_-]+\.json$/.test(file)) throw Error('Invalid NPC filename ' + file);
    const document = read('npcs/' + file, npcShape);
    const key = file.slice(0, -5);
    if (document.stationKey !== key) throw Error('NPC station key mismatch in ' + file);
    npcs.set(key, document);
  }
  const relation = validateRelations(line, stations, commerce.products, partial ? warnings : null);
  warnings.push(...validateNpcRelations(npcs, stations, relation.ids, relation.pendingStations));
  return {
    line,
    stations,
    npcs,
    shopStations,
    products: new Map(commerce.products.map((p) => [p.id, p])),
    warnings,
    version: hash.digest('hex'),
  };
}

export function emptyContent() {
  return {
    line: null,
    stations: new Map(),
    npcs: new Map(),
    shopStations: new Map(),
    products: new Map(),
    warnings: [],
    version: createHash('sha256').digest('hex'),
  };
}
export function explorable(content) {
  return content.line?.stations.filter((s) => s.explorable) ?? [];
}
export function stationFor(app, key) {
  const station = app.content.stations.get(key);
  if (!station || !explorable(app.content).some((s) => s.key === key)) fail(404, 'station not found');
  return station;
}
/** Only overridden fields are persisted, so editorial changes survive reloads. */
export function productFor(app, id, admin = false) {
  const base = app.content.products.get(id);
  if (!base) return null;
  const row = app.db.prepare('SELECT patch FROM product_overrides WHERE productId=?').get(id);
  const patch = row ? JSON.parse(row.patch) : {};
  const { links, ...product } = { ...base, ...patch, links: { ...base.links, ...patch.links } };
  if (!admin && product.status === 'hidden') return null;
  product.kind ??= 'goods';
  product.buy = { cn: Boolean(links.cn), global: Boolean(links.global) };
  if (admin) product.links = links;
  return product;
}
export function expandShop(app, shop) {
  return { ...shop, kind: shop.kind ?? 'shop', products: shop.products.map((id) => productFor(app, id)).filter(Boolean) };
}

export function npcFor(app, key) {
  return app.content.npcs.get(key) ?? { stationKey: key, npcs: [] };
}
