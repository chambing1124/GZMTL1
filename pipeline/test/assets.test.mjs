import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { Document } from '@gltf-transform/core';
import { KHRLightsPunctual } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { io, instancing } from '../gltf.mjs';
import { optimize } from '../optimize.mjs';
import { limits, stationNodes, stationMaterials, validateAsset } from '../validate-asset.mjs';
const pipeline = path.resolve(import.meta.dirname,'..');
async function fixture(t) {
  const dir = await mkdtemp(path.join(tmpdir(),'gzl1-asset-'));
  t.after(() => rm(dir,{ recursive:true,force:true }));
  const doc = new Document(), scene = doc.createScene(), buffer = doc.createBuffer();
  const positions = doc.createAccessor().setBuffer(buffer).setType('VEC3').setArray(new Float32Array([0,0,0,1,0,0,0,1,0]));
  const primitive = doc.createPrimitive().setAttribute('POSITION',positions);
  const mesh = doc.createMesh().addPrimitive(primitive);
  const add = (name,x=0) => { const node = doc.createNode(name).setTranslation([x,0,0]).setMesh(mesh); scene.addChild(node); return node; };
  const input = path.join(dir,'source.glb'), output = path.join(dir,'out.glb');
  return { doc,scene,buffer,mesh,primitive,add,input,output };
}
test('shared static geometry batches while doors, anchors, collisions and interactive descendants keep their transforms', async t => {
  const {doc,add,input,output,mesh} = await fixture(t);
  const names = ['PSD_S_Door_2-1_L','DOOR_C1_N_1_R','SPAWN_A','ANCHOR_B','TRAIN_N','PED_1','NPC_A','COL_Wall'];
  names.forEach((name,i) => add(name,i));
  const train = doc.getRoot().listNodes().find(n => n.getName() === 'TRAIN_N');
  train.addChild(doc.createNode('SM_TrainPart').setMesh(mesh));
  add('SM_ColumnA',10); add('SM_ColumnB',20);
  await io.write(input,doc);
  const report = await optimize(input,output,{codec:'webp'});
  assert.equal(report.instances,2); assert.equal(report.batches,1);
  assert.equal(report.drawCalls,10); assert.equal(report.triangles,11);
  const root = (await io.read(output)).getRoot();
  names.forEach((name,i) => {
    const node = root.listNodes().find(n => n.getName() === name);
    assert.ok(node.getMesh()); assert.equal(node.getExtension(instancing),null); assert.deepEqual(node.getTranslation(),[i,0,0]);
  });
  assert.equal(root.listNodes().find(n=>n.getName()==='SM_TrainPart').getParentNode().getName(),'TRAIN_N');
  assert.equal((await optimize(input,output,{codec:'webp',noInstance:true})).batches,0);
});
test('KTX2 request with empty PATH writes real WebP, meshopt, and exactly one JSON stdout record', async t => {
  const {doc,add,primitive,input,output} = await fixture(t); add('SM_Panel');
  const png = await sharp({create:{width:12,height:8,channels:4,background:'red'}}).png().toBuffer();
  const texture = doc.createTexture('T_Panel').setImage(png).setMimeType('image/png');
  primitive.setMaterial(doc.createMaterial('M_Panel').setBaseColorTexture(texture));
  await io.write(input,doc);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'));
  const run = spawnSync(process.execPath,[path.join(pipeline,'optimize.mjs'),input,output,'--ktx2'],{env:{...env,PATH:''},encoding:'utf8'});
  assert.equal(run.status,0,run.stderr); assert.equal(run.stdout.trim().split(/\r?\n/).length,1);
  const report = JSON.parse(run.stdout);
  assert.deepEqual(report,JSON.parse(await readFile(output + '.report.json')));
  assert.deepEqual(report.textures[0].size,[16,8]); assert.equal(report.textureCodec,'webp'); assert.equal(report.fallback,true);
  assert.ok(report.extensions.includes('EXT_meshopt_compression'));
  const image = (await io.read(output)).getRoot().listTextures()[0].getImage();
  assert.equal((await sharp(image).metadata()).format,'webp');
});
test('all five triangle budgets count placed instances and fail beyond the limit', async t => {
  const {doc,add,buffer,primitive,input} = await fixture(t); add('SM_Triangles');
  for (const [kind,limit] of Object.entries(limits)) {
    const indices = doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(new Uint16Array((limit+1)*3));
    primitive.setIndices(indices); await io.write(input,doc);
    const result = await validateAsset(input,kind);
    assert.equal(result.stats.triangles,limit+1); assert.match(result.errors.join(),/triangle budget/); indices.dispose();
  }
});
test('validator checks texture dimensions, lights, mesh naming, +Y extent, platform bindings and CLI exit', async t => {
  const {doc,add,primitive,input,scene} = await fixture(t); add('bad name').setScale([1,20,1]);
  const light = doc.createExtension(KHRLightsPunctual).createLight(); scene.addChild(doc.createNode('Lamp').setExtension('KHR_lights_punctual',light));
  const png = await sharp({create:{width:4096,height:3,channels:3,background:'blue'}}).png().toBuffer();
  primitive.setMaterial(doc.createMaterial().setBaseColorTexture(doc.createTexture().setImage(png).setMimeType('image/png')));
  await io.write(input,doc);
  const run = spawnSync(process.execPath,[path.join(pipeline,'validate-asset.mjs'),input,'--kind','station','--station','CJC'],{encoding:'utf8'});
  assert.equal(run.status,1); const result = JSON.parse(run.stdout);
  assert.equal(result.ok,false); assert.match(result.warnings.join(),/height/);
  for (const pattern of [/invalid texture size/,/lights are forbidden/,/naming convention/,/missing node/,/missing material/,/missing PSD door/]) assert.match(result.errors.join(),pattern);
});
test('complete station bindings pass validation', async t => {
  const {doc,add,scene,input} = await fixture(t); add('Platform_Ground');
  for (const name of stationNodes) scene.addChild(doc.createNode(name));
  for (const name of stationMaterials) doc.createMaterial(name);
  for (const side of ['S','N']) for (const leaf of ['L','R']) add('PSD_' + side + '_Door_1-1_' + leaf);
  await io.write(input,doc); const result = await validateAsset(input,'station'); assert.deepEqual(result.errors,[]);
});

test('build discovers raw files, skips missing example scripts and keeps the last good publication on validation failure', async t => {
  const {build} = await import('../build.mjs');
  const {mkdir,writeFile} = await import('node:fs/promises');
  const {doc,add,input} = await fixture(t); const project = path.dirname(input);
  const stage = path.join(project,'assets/export');
  await mkdir(path.join(stage,'raw'),{recursive:true}); await mkdir(path.join(project,'pipeline'));
  await writeFile(path.join(project,'pipeline/blender-jobs.json'),JSON.stringify({ jobs:[{ id:'example',script:'scripts/example.py',raw:'example.glb',output:'kit/example.glb',kind:'kit' }] }));
  const node = add('SM_Body'); const raw = path.join(stage,'raw/SM_Train_L1.glb'); await io.write(raw,doc);
  const rows = await build(project,[]); assert.deepEqual(rows.map(row => row.status),['skipped','ok']);
  const dest = path.join(stage,'kit/SM_Train_L1.glb'), before = await readFile(dest);
  node.setName('invalid'); await io.write(raw,doc);
  assert.equal((await build(project,['--only','train','--skip-blender']))[0].status,'failed'); assert.deepEqual(await readFile(dest),before);
});

test('publish collision bytes with the GLB, preserve the last kit on missing required collision, skip absent raw', async t => {
  const { build } = await import('../build.mjs');
  const { mkdir, writeFile, unlink } = await import('node:fs/promises');
  const { doc, add, input } = await fixture(t);
  const project = path.dirname(input);
  const raw = path.join(project, 'assets/export/raw');
  const kit = path.join(project, 'assets/export/kit');
  await mkdir(raw, { recursive: true });
  await mkdir(path.join(project, 'pipeline'));
  const job = { id: 'hall', raw: 'hall.glb', output: 'kit/hall.glb', kind: 'street', requireCollision: true };
  await writeFile(path.join(project, 'pipeline/blender-jobs.json'), JSON.stringify({ jobs: [job] }));
  const run = async () => (await build(project, ['--skip-blender']))[0];
  assert.equal((await run()).status, 'skipped');
  add('SM_Hall');
  await io.write(path.join(raw, job.raw), doc);
  const collision = Buffer.from('{ "boxes": [] }\r\n');
  await writeFile(path.join(raw, 'hall.collision.json'), collision);
  const first = await run();
  assert.equal(first.status, 'ok', first.detail);
  assert.deepEqual(await readFile(path.join(kit, 'hall.collision.json')), collision);
  const previous = await readFile(path.join(kit, 'hall.glb'));
  await unlink(path.join(raw, 'hall.collision.json'));
  add('SM_Extra', 4);
  await io.write(path.join(raw, job.raw), doc);
  assert.equal((await run()).status, 'failed');
  assert.deepEqual(await readFile(path.join(kit, 'hall.glb')), previous);
  assert.deepEqual(await readFile(path.join(kit, 'hall.collision.json')), collision);
});
