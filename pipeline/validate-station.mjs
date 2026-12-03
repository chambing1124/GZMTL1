import path from 'node:path';
import { readFile, mkdir, rename, writeFile, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { loadContent } from '../server/src/content.js';
const project = path.resolve(import.meta.dirname, '..');
function inside({ x, y }, polygon) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i], [bx, by] = polygon[j];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) hit = !hit;
  }
  return hit;
}
export function checkTile(station, tile) {
  const errors = [], warnings = [];
  if (!Number.isFinite(tile.half) || tile.half <= 0 || !Array.isArray(tile.buildings)) throw Error('invalid tile bounds or buildings');
  const points = [...station.exits.filter(e => e.spawn).map(e => ({ ...e.spawn, id: 'exit ' + e.ref })), ...station.infoPoints, ...station.checkinSpots, ...station.shops];
  for (const point of points) {
    if (Math.abs(point.x) > tile.half || Math.abs(point.y) > tile.half) errors.push(point.id + ' outside tile');
    const building = tile.buildings.find(b => inside(point, b.poly) && !b.holes?.some(h => inside(point, h)));
    if (building) warnings.push(point.id + ' inside building ' + building.id);
  }
  return { errors, warnings };
}
export async function validateStations({ key, all = false, contentDir = path.join(project,'data/content'), tilesDir = path.join(project,'data/tiles'), exportDir = path.join(project,'assets/export') }) {
  const errors = [], warnings = [], exported = [];
  try {
    if (Boolean(key) === all || (key && !/^[A-Z0-9_-]+$/.test(key))) throw Error('specify --key KEY or --all');
    const snapshot = loadContent(contentDir, { partial: true });
    warnings.push(...snapshot.warnings);
    if (key && !snapshot.stations.has(key)) throw Error('missing or incomplete stations/' + key + '.json');
    for (const station of snapshot.stations.values()) {
      if (key && station.key !== key) continue;
      if (!snapshot.npcs.has(station.key)) warnings.push('Missing optional npcs/' + station.key + '.json');
      try {
        const tile = JSON.parse(await readFile(path.join(tilesDir, station.key + '.json'), 'utf8'));
        const checked = checkTile(station, tile);
        warnings.push(...checked.warnings);
        if (checked.errors.length) { errors.push(...checked.errors); continue; }
        // Publish exactly the bytes that passed schema and reference validation.
        const bytes = await readFile(path.join(contentDir, 'stations', station.key + '.json'));
        if (JSON.stringify(JSON.parse(bytes.toString().replace(/^﻿/, ''))) !== JSON.stringify(station)) throw Error('station changed during validation');
        const dir = path.join(exportDir, station.key);
        await mkdir(dir, { recursive: true });
        const temp = path.join(dir, '.' + randomUUID() + '.tmp');
        try { await writeFile(temp, bytes); await rename(temp, path.join(dir, 'station.json')); }
        finally { await rm(temp, { force: true }); }
        exported.push(station.key);
      } catch (error) { (all && error.code === 'ENOENT' ? warnings : errors).push(station.key + ': ' + error.message); }
    }
  } catch (error) { (all && error.code === 'ENOENT' ? warnings : errors).push(error.message); }
  return { ok: !errors.length, errors, warnings, exported };
}
if (import.meta.main) {
  try {
    const { values } = parseArgs({ options: { all: { type: 'boolean' }, key: { type: 'string' } } });
    const result = await validateStations(values);
    console.log(JSON.stringify(result));
    if (!result.ok) process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
