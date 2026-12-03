import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { cp,mkdir,mkdtemp,readFile,rm,writeFile } from 'node:fs/promises';
import { validateStations,checkTile } from '../validate-station.mjs';
test('tile bounds include their edges and building holes are walkable', () => {
  const tile = {half:10,buildings:[{ id:1,poly:[[-5,-5],[5,-5],[5,5],[-5,5]],holes:[[[-1,-1],[1,-1],[1,1],[-1,1]]] }]};
  const station = { exits:[{ref:'A',spawn:{x:3,y:2}}], infoPoints:[{id:'edge',x:-10,y:10}],checkinSpots:[{id:'hole',x:0,y:0}],shops:[{id:'far',x:0,y:11}] };
  assert.deepEqual(checkTile(station,tile),{errors:['far outside tile'],warnings:['exit A inside building 1']});
});
test('station exports exact validated bytes only and reuses server NPC and cross-reference checks', async t => {
  const dir = await mkdtemp(path.join(tmpdir(),'gzl1-station-')); t.after(()=>rm(dir,{recursive:true,force:true}));
  const contentDir = path.join(dir,'content'), tilesDir = path.join(dir,'tiles'), exportDir = path.join(dir,'export');
  await cp(path.resolve(import.meta.dirname,'../../server/test/fixtures/content'),contentDir,{recursive:true});
  await mkdir(tilesDir); await writeFile(path.join(tilesDir,'CJC.json'), JSON.stringify({half:10000,buildings:[]}));
  const options = {key:'CJC',contentDir,tilesDir,exportDir};
  assert.deepEqual((await validateStations(options)).exported,['CJC']);
  const file = path.join(contentDir,'stations/CJC.json'), output = path.join(exportDir,'CJC/station.json');
  const old = await readFile(file); assert.deepEqual(await readFile(output),old);
  const invalid = JSON.parse(old); invalid.exits[0].spawn.x = 10001; await writeFile(file,JSON.stringify(invalid));
  assert.match((await validateStations(options)).errors.join(),/outside tile/); assert.deepEqual(await readFile(output),old);
  await mkdir(path.join(contentDir,'npcs')); await writeFile(path.join(contentDir,'npcs/CJC.json'),'{"stationKey":"XMK","npcs":[]}');
  assert.equal((await validateStations(options)).ok,false);
});

test('batch validation warns on an undelivered station while checking and exporting complete neighbors', async t => {
  const dir = await mkdtemp(path.join(tmpdir(),'gzl1-partial-')); t.after(()=>rm(dir,{recursive:true,force:true}));
  const contentDir = path.join(dir,'content'), tilesDir = path.join(dir,'tiles'), exportDir = path.join(dir,'export');
  await cp(path.resolve(import.meta.dirname,'../../server/test/fixtures/content'),contentDir,{recursive:true});
  await rm(path.join(contentDir,'stations/XMK.json'));
  await mkdir(tilesDir); await writeFile(path.join(tilesDir,'CJC.json'),JSON.stringify({half:10000,buildings:[]}));
  const report = await validateStations({all:true,contentDir,tilesDir,exportDir});
  assert.deepEqual(report.errors,[]); assert.ok(report.warnings.includes("Missing stations/XMK.json")); assert.deepEqual(report.exported,['CJC']);
});
