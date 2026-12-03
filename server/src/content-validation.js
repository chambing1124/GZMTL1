import { httpUrl } from './schema.js';

// Shape checks report the path inside the offending file. Extra editorial fields are preserved.
const check = (predicate, expected) => (value, path) => {
  if (!predicate(value)) throw Object.assign(Error(path + ' must be ' + expected), { missing: value === undefined });
};
const object = (value, path) =>
  check((v) => v !== null && typeof v === 'object' && !Array.isArray(v), 'an object')(value, path);
const fields = (spec) => (value, path, missing) => {
  object(value, path);
  for (const [name, validate] of Object.entries(spec)) {
    try { validate(value[name], path + '.' + name, missing); }
    catch (error) {
      if (!missing || !error.missing) throw error;
      missing.push(error.message);
    }
  }
};
const list = (item) => (value, path, missing) => {
  check(Array.isArray, 'an array')(value, path);
  value.forEach((entry, i) => item(entry, path + '[' + i + ']', missing));
};
const optional = (rule) => (v, p) => {
  if (v != null) rule(v, p);
};
const whenDefined = (rule) => (v, p) => { if (v !== undefined) rule(v, p); };
const nullable = (rule) => (v, p) => {
  if (v !== null) rule(v, p);
};
const string = check((v) => typeof v === 'string', 'a string');
const pattern = (exp) => check((v) => typeof v === 'string' && exp.test(v), String(exp));
const one = (...values) => check((v) => values.includes(v), values.join(' | '));
const bool = check((v) => typeof v === 'boolean', 'true or false');
const number = check(Number.isFinite, 'a finite number');
const positive = check((v) => Number.isFinite(v) && v > 0, 'positive');
const xy = check((v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite), '[x, y]');
const key = pattern(/^[A-Z0-9_-]+$/);
const id = pattern(/^[A-Za-z0-9_-]+$/);
const l10n = fields({ zh: string, en: string });
const level = one('underground', 'ground', 'elevated');
const colour = pattern(/^#[0-9A-Fa-f]{6}$/);
const url = check(httpUrl, 'an absolute HTTP(S) URL');
const link = nullable(
  check((v) => httpUrl(v) && v.length <= 2048, 'an HTTP(S) URL of at most 2048 characters'),
);
const place = { id, name: l10n, x: number, y: number };
const spawn = fields({ x: number, y: number, heading: number });
const action = nullable(one('open_exit_board', 'open_line_map', 'open_shop', 'open_menu', 'open_passport', 'close'));
const dialogNode = fields({
  text: l10n,
  options: list(fields({ label: l10n, next: nullable(string), action })),
});
export const lineShape = fields({
  id: one('L1'),
  name: l10n,
  colour,
  opened: pattern(/^\d{4}-\d{2}-\d{2}$/),
  stations: list(
    fields({
      key,
      name: l10n,
      order: check(Number.isSafeInteger, 'an integer'),
      explorable: bool,
      level,
      transfers: list(string),
      xy,
    }),
  ),
  segments: list(
    fields({
      from: key,
      to: key,
      km: positive,
      runSec: positive,
      surface: one('ground', 'tunnel', 'portal'),
    }),
  ),
  memories: list(fields({ id, year: string, title: l10n, body: l10n, segment: string })),
});
export const stationShape = fields({
  key,
  name: l10n,
  level,
  platformType: one('island', 'side'),
  transfers: list(string),
  intro: l10n,
  story: fields({ title: l10n, body: l10n }),
  tile: key,
  exits: list(
    fields({
      ref: pattern(/^[A-Z0-9]{1,3}$/),
      status: one('open', 'closed', 'under_construction', 'planned'),
      leadsTo: l10n,
      scene: bool,
      spawn: optional(spawn),
      osm: nullable(xy),
    }),
  ),
  infoPoints: list(fields({ id, title: l10n, body: l10n, era: string, x: number, y: number, anchor: l10n })),
  checkinSpots: list(fields({ ...place, radius: positive, stamp: fields({ motif: l10n, colour }) })),
  landmarks: list(fields({ ...place, built: string, kind: string, visual: string })),
  shops: list(
    fields({
      ...place,
      category: l10n,
      heading: number,
      facade: one('brick', 'lingnan', 'arcade', 'modern'),
      realAddress: l10n,
      source: url,
      products: list(id),
      kind: whenDefined(one('shop', 'restaurant', 'mall', 'temple')),
    }),
  ),
  sources: list(url),
});
export const commerceShape = fields({
  disclosure: l10n,
  currencyRates: (v, p) => {
    object(v, p);
    for (const [code, rate] of Object.entries(v)) {
      pattern(/^[A-Z]{3}$/)(code, p);
      positive(rate, p + '.' + code);
    }
  },
  products: list(
    fields({
      id,
      shopId: id,
      name: l10n,
      desc: l10n,
      price: fields({
        amount: check((v) => Number.isFinite(v) && v >= 0, 'a nonnegative amount'),
        currency: pattern(/^[A-Z]{3}$/),
      }),
      images: list(string),
      tags: list(string),
      status: one('live', 'placeholder', 'hidden'),
      links: fields({ cn: link, global: link }),
      kind: whenDefined(one('goods', 'dish')),
    }),
  ),
});


export const npcShape = fields({
  stationKey: key,
  npcs: list(
    fields({
      id,
      role: one('staff', 'clerk', 'waiter', 'owner', 'chef', 'guide', 'tourist', 'passerby'),
      name: l10n,
      scene: one('platform', 'concourse', 'city', 'shop'),
      shopId: nullable(id),
      x: number,
      y: number,
      heading: number,
      dialog: optional(
        fields({
          start: string,
          nodes: (value, path) => {
            object(value, path);
            for (const [nodeId, node] of Object.entries(value)) dialogNode(node, path + '.' + nodeId);
          },
        }),
      ),
    }),
  ),
});

export function validateNpcRelations(npcs, stations, ids = new Set(), pendingStations = new Set()) {
  const warnings = [];
  for (const [key, document] of npcs) {
    if (document.stationKey !== key) throw Error(`npcs/${key}.json stationKey mismatch`);
    if (!stations.has(key) && !pendingStations.has(key)) throw Error('Unknown NPC station ' + key);
    if (pendingStations.has(key)) warnings.push('NPC shop references pending stations/' + key + '.json');
    for (const npc of document.npcs) {
      unique(ids, npc.id, 'id');
      const station = stations.get(key);
      if (station && npc.shopId !== null && !station.shops.some((shop) => shop.id === npc.shopId))
        throw Error('Unknown shop ' + npc.shopId + ' on ' + npc.id);
      if (npc.role === 'passerby') {
        if (npc.dialog !== undefined) throw Error(npc.id + ' passerby cannot have dialog');
        continue;
      }
      if (!npc.dialog) throw Error(npc.id + ' needs dialog');
      const { start, nodes } = npc.dialog;
      if (!Object.hasOwn(nodes, start)) throw Error(npc.id + ' dialog start not found ' + start);
      for (const [nodeId, node] of Object.entries(nodes)) {
        for (const { next } of node.options)
          if (next !== null && !Object.hasOwn(nodes, next)) throw Error(npc.id + '.' + nodeId + ' references missing node ' + next);
      }
      const reachable = new Set([start]);
      const queue = [start];
      while (queue.length) {
        const node = nodes[queue.pop()];
        for (const option of node.options) {
          if (option.next !== null && !reachable.has(option.next)) {
            reachable.add(option.next);
            queue.push(option.next);
          }
        }
      }
      for (const nodeId of Object.keys(nodes)) if (!reachable.has(nodeId)) warnings.push(`${npc.id} dialog node ${nodeId} is unreachable`);
    }
  }
  return warnings;
}

export const sceneExit = (e) => e.scene && e.status === 'open';
function unique(set, key, label) {
  if (set.has(key)) throw Error('Duplicate ' + label + ' ' + key);
  set.add(key);
}
export function validateRelations(line, stations, products, missingWarnings = null) {
  const ids = new Set([line.id]);
  const keys = new Set();
  const pendingStations = new Set();
  const sorted = [...line.stations].sort((a, b) => a.order - b.order);
  if (sorted.length !== 16) throw Error('line.stations must contain all 16 stations');
  if (!/^西[塱朗]站?$/.test(sorted[0].name.zh) || !/^广州东站?$/.test(sorted.at(-1).name.zh))
    throw Error('Expected line from 西塱 to 广州东站');
  const edges = new Set();
  sorted.forEach((s, i) => {
    unique(keys, s.key, 'station key');
    if (s.explorable && !stations.has(s.key)) {
      const message = 'Missing stations/' + s.key + '.json';
      if (!missingWarnings) throw Error(message);
      missingWarnings.push(message);
      pendingStations.add(s.key);
    }
    if (i) {
      if (s.order !== sorted[i - 1].order + 1) throw Error('Station order must be consecutive');
      edges.add(sorted[i - 1].key + '-' + s.key);
    }
  });
  const segments = new Set();
  for (const s of line.segments) {
    const segment = s.from + '-' + s.to;
    if (!edges.has(segment)) throw Error('Nonadjacent or reversed segment ' + segment);
    unique(segments, segment, 'segment');
  }
  if (segments.size !== edges.size) throw Error('Missing adjacent segment');
  for (const m of line.memories) {
    unique(ids, m.id, 'id');
    if (!segments.has(m.segment)) throw Error('Unknown memory segment ' + m.segment);
  }
  const owners = new Map();
  for (const s of stations.values()) {
    if (!keys.has(s.key)) throw Error('Unknown station ' + s.key);
    const refs = new Set();
    if (!s.exits.some(sceneExit)) throw Error(s.key + ' needs an open scene exit');
    for (const e of s.exits) {
      unique(refs, e.ref, s.key + ' exit');
      if (sceneExit(e) && !e.spawn) throw Error(s.key + ' exit ' + e.ref + ' needs spawn');
    }
    for (const item of [...s.infoPoints, ...s.checkinSpots, ...s.landmarks, ...s.shops])
      unique(ids, item.id, 'id');
    for (const shop of s.shops) owners.set(shop.id, shop);
  }
  const byId = new Map();
  for (const p of products) {
    unique(ids, p.id, 'id');
    if (!owners.has(p.shopId)) {
      const pending = [...pendingStations].some(key => p.shopId.startsWith(key + '-'));
      if (!pending) throw Error('Unknown shop ' + p.shopId + ' on ' + p.id);
      missingWarnings.push(p.id + ' shop reference pending missing station ' + p.shopId);
    }
    byId.set(p.id, p);
  }
  for (const shop of owners.values())
    for (const id of shop.products) {
      if (byId.get(id)?.shopId !== shop.id) throw Error(shop.id + ' has invalid product reference ' + id);
    }
  return { ids, pendingStations };
}
