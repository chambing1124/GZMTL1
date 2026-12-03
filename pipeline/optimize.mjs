import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { PropertyType } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRTextureBasisu } from '@gltf-transform/extensions';
import { dedup, instance, weld, reorder, listTextureSlots, getTextureColorSpace, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { io, instancing, stats } from './gltf.mjs';

export const excluded = /^(PSD_._Door|DOOR_|SPAWN_|ANCHOR_|TRAIN_|PED_|NPC_|COL_)/;
async function instanceStatic(doc) {
  const protectedMeshes = new Map();
  for (const node of doc.getRoot().listNodes()) {
    if (!excluded.test(node.getName())) continue;
    node.traverse(child => {
      if (child.getMesh()) { protectedMeshes.set(child, child.getMesh()); child.setMesh(null); }
    });
  }
  try { await doc.transform(instance({ min: 2 })); }
  finally { for (const [node, mesh] of protectedMeshes) node.setMesh(mesh); }
  let index = 0;
  for (const node of doc.getRoot().listNodes()) {
    if (node.getExtension(instancing) && !node.getName()) node.setName('SM_Instance_' + ++index);
  }
}
function detectKtx() {
  return ['ktx', 'toktx'].find(tool => spawnSync(tool, ['--version'], { windowsHide: true }).status === 0);
}
async function encodeKtx(doc, tool) {
  const temp = await mkdtemp(path.join(tmpdir(), 'gzl1-ktx-'));
  try {
    for (const texture of doc.getRoot().listTextures()) {
      if (texture.getMimeType() === 'image/ktx2') continue;
      const normal = listTextureSlots(texture).some(slot => /normal/i.test(slot));
      const transfer = getTextureColorSpace(texture) || 'linear';
      const input = path.join(temp, 'source.png'), output = path.join(temp, 'encoded.ktx2');
      await sharp(texture.getImage()).ensureAlpha().png().toFile(input);
      const args = tool === 'ktx'
        ? ['create', '--format', transfer === 'srgb' ? 'R8G8B8A8_SRGB' : 'R8G8B8A8_UNORM', '--assign-tf', transfer,
          '--generate-mipmap', '--encode', normal ? 'uastc' : 'basis-lz', input, output]
        : ['--t2', '--genmipmap', '--assign_oetf', transfer, '--encode', normal ? 'uastc' : 'etc1s', output, input];
      const result = spawnSync(tool, args, { encoding: 'utf8', windowsHide: true });
      if (result.status !== 0) throw Error(result.error?.message || result.stderr || tool + ' failed');
      texture.setImage(new Uint8Array(await readFile(output))).setMimeType('image/ktx2').setURI('');
      await rm(output);
    }
    if (doc.getRoot().listTextures().length) doc.createExtension(KHRTextureBasisu).setRequired(true);
  } finally { await rm(temp, { recursive: true, force: true }); }
}
export async function optimize(input, output, { codec = 'ktx2', noInstance = false, platform = false, findKtx = detectKtx } = {}) {
  if (path.resolve(input) === path.resolve(output)) throw Error('input and output must differ');
  const doc = await io.read(input);
  const before = stats(doc);
  if (platform) {
    // The platform exporter names static scale figures Human_01, Human_02, etc.
    for (const node of doc.getRoot().listNodes()) {
      if (node.getMesh() && /^Human_\d+$/.test(node.getName())) node.setName('SM_' + node.getName());
    }
  }
  await doc.transform(dedup({ propertyTypes: [PropertyType.MATERIAL], keepUniqueNames: true }),
    dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.TEXTURE, PropertyType.SKIN] }));
  if (!noInstance) await instanceStatic(doc);
  // Preserve local coordinates and interaction pivots while compressing reordered geometry.
  await doc.transform(weld(), reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true);
  for (const texture of doc.getRoot().listTextures()) {
    if (texture.getMimeType() === 'image/ktx2') continue;
    const [width, height] = texture.getSize();
    const nearest = n => Math.min(2048, 2 ** Math.round(Math.log2(n)));
    if (width !== nearest(width) || height !== nearest(height)) {
      const pixels = await sharp(texture.getImage()).resize(nearest(width), nearest(height), { fit: 'fill' }).png().toBuffer();
      texture.setImage(pixels).setMimeType('image/png');
    }
  }
  const tool = codec === 'ktx2' && findKtx();
  const textureCodec = tool ? 'ktx2' : 'webp';
  if (tool) await encodeKtx(doc, tool);
  else await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp' }));
  if (doc.getRoot().listTextures().some(texture => texture.getMimeType() !== 'image/' + textureCodec))
    throw Error('cannot convert this source texture to ' + textureCodec + '; supply a raw GLB with raster source images');
  const bytes = await io.writeBinary(doc);
  const verified = await io.readBinary(bytes);
  const report = { inputBytes: (await stat(input)).size, outputBytes: bytes.length, textureCodec,
    fallback: codec === 'ktx2' && !tool, before, ...stats(verified) };
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, bytes);
  await writeFile(output + '.report.json', JSON.stringify(report, null, 2) + '\n');
  return report;
}
if (import.meta.main) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      ktx2: { type: 'boolean' }, webp: { type: 'boolean' }, 'no-instance': { type: 'boolean' } } });
    if (positionals.length !== 2 || (values.webp && values.ktx2)) throw Error('optimize.mjs <in.glb> <out.glb> [--ktx2|--webp] [--no-instance]');
    console.log(JSON.stringify(await optimize(...positionals, { codec: values.webp ? 'webp' : 'ktx2', noInstance: values['no-instance'] })));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
