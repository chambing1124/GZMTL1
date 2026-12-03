import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getGLPrimitiveCount } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const logger = new Logger(Logger.Verbosity.WARN);
export const io = new NodeIO().setLogger(logger).registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
export const instancing = 'EXT_mesh_gpu_instancing';
export function stats(doc) {
  const root = doc.getRoot();
  let triangles = 0, drawCalls = 0, batches = 0, instances = 0;
  for (const node of root.listNodes()) {
    if (!node.getMesh()) continue;
    const batch = node.getExtension(instancing);
    const count = batch ? batch.listAttributes()[0].getCount() : 1;
    if (batch) { batches++; instances += count; }
    for (const primitive of node.getMesh().listPrimitives()) {
      drawCalls++;
      if (primitive.getMode() >= 4) triangles += count * getGLPrimitiveCount(primitive);
    }
  }
  const textures = root.listTextures().map(texture => ({ name: texture.getName(), size: texture.getSize(), mimeType: texture.getMimeType() }));
  return { triangles, drawCalls, batches, instances, nodes: root.listNodes().length, meshes: root.listMeshes().length,
    materials: root.listMaterials().length, textures, extensions: root.listExtensionsUsed().map(ext => ext.extensionName) };
}
