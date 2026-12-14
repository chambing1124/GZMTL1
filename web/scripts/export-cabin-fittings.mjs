// Export one repeatable car's static trim. The game places it in each car before batching.
// node --experimental-strip-types web/scripts/export-cabin-fittings.mjs fittings-source.glb
// gltf-transform meshopt fittings-source.glb web/public/assets/export/kit/SM_Train_Fittings.glb --level medium --quantize-position 16
import { writeFile } from 'node:fs/promises';
import { Group } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { bakeStatic } from '../src/core/bake.ts';
import { addCabinFittings } from '../src/world/cabinFittings.ts';

globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(data => {
      this.result = data;
      this.onloadend?.();
    });
  }
};
const source = new Group();
addCabinFittings(source, [0]);
const { merged } = bakeStatic(source, () => false);
merged.name = 'SM_Train_CabinFittings';
const data = await new GLTFExporter().parseAsync(merged, { binary: true });
await writeFile(process.argv[2], new Uint8Array(data));
