import { parseArgs } from 'node:util';
import { getBounds, uninstance } from '@gltf-transform/functions';
import { io, stats } from './gltf.mjs';

export const limits = { station: 149999, street: 249999, train: 30000, npc: 2999, kit: 10000 };
export const meshName = /^(SM_|SK_|SPAWN_|ANCHOR_|TRAIN_|PED_|NPC_|COL_|DOOR_|Platform_|Column_|PSD_)/;
export const stationNodes = ['SPAWN_TrainDoor_S', 'ANCHOR_ExitBoard', 'ANCHOR_Escalator', 'ANCHOR_Board_S', 'ANCHOR_Board_N', 'TRAIN_S', 'TRAIN_N', 'NPC_Staff_01', 'COL_PSD_S', 'COL_PSD_N'];
export const stationMaterials = ['M_Sign_StationName', 'M_PSD_Header_A', 'M_PSD_Header_B', ...['AL','AR','BL','BR'].map(side => 'M_Sign_Dir_' + side), 'M_PIS', 'M_LineMap', 'M_Sign_Exit'];
export async function validateAsset(file, kind, station, ground = false) {
  const errors = [], warnings = [];
  let metrics = {};
  try {
    if (!Object.hasOwn(limits, kind)) throw Error('kind must be station, street, train, npc or kit');
    const doc = await io.read(file), root = doc.getRoot();
    metrics = stats(doc);
    if (station) metrics.station = station;
    if (metrics.triangles > limits[kind]) errors.push('triangle budget exceeded: ' + metrics.triangles + ' > ' + limits[kind]);
    for (const texture of metrics.textures) {
      if (!texture.size?.every(n => n > 0 && n <= 2048 && Number.isInteger(Math.log2(n)))) errors.push('invalid texture size: ' + texture.name + ' ' + texture.size);
    }
    if (metrics.extensions.includes('KHR_lights_punctual')) errors.push('KHR_lights_punctual lights are forbidden');
    const invalidNames = root.listNodes().filter(n => n.getMesh() && (!meshName.test(n.getName()) || !/^[ -~]+$/.test(n.getName()))).map(n => n.getName() || '(unnamed)');
    if (invalidNames.length) {
      const message = invalidNames.length + ' mesh node names outside naming convention: ' + invalidNames.slice(0, 5).join(', ');
      (kind === 'street' ? warnings : errors).push(message);
    }
    if (kind === 'station') {
      const names = new Set(root.listNodes().map(n => n.getName()));
      for (const name of stationNodes) if (!names.has(name)) errors.push('missing node ' + name);
      for (const side of ['S','N']) for (const leaf of ['L','R']) {
        const pattern = new RegExp('^PSD_' + side + '_Door_[0-9]+-[0-9]+_' + leaf + '$');
        if (![...names].some(n => pattern.test(n))) errors.push('missing PSD door leaf ' + side + '/' + leaf);
      }
      const materials = new Set(root.listMaterials().map(m => m.getName()));
      // The ground platform has half-height gates and canopy posts. It lacks
      // the full-height door headers, column nameplates and wall map panels.
      const undergroundOnly = ['M_PSD_Header_A', 'M_PSD_Header_B', 'M_Sign_StationName', 'M_LineMap'];
      for (const name of stationMaterials) {
        if (!materials.has(name)) {
          const diagnostics = ground && undergroundOnly.includes(name) ? warnings : errors;
          diagnostics.push('missing material ' + name);
        }
      }
    }
    // getBounds only handles regular nodes. Expand batches in the validation copy for world-space bounds.
    if (metrics.batches) await doc.transform(uninstance());
    const scenes = root.listScenes().map(getBounds).filter(b => b.min.every(Number.isFinite));
    if (!scenes.length) errors.push('no geometry in scene');
    else {
      const dimensions = [0,1,2].map(axis => Math.max(...scenes.map(b => b.max[axis])) - Math.min(...scenes.map(b => b.min[axis])));
      metrics.dimensions = dimensions;
      if (dimensions[1] > 10 * Math.max(dimensions[0], dimensions[2])) warnings.push('check +Y up: height exceeds ten times horizontal extent');
    }
  } catch (error) { errors.push(error.message); }
  return { ok: !errors.length, errors, warnings, stats: metrics };
}
if (import.meta.main) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { kind: { type: 'string' }, station: { type: 'string' }, ground: { type: 'boolean' } } });
    if (positionals.length !== 1) throw Error('expected one GLB filename');
    const result = await validateAsset(positionals[0], values.kind, values.station, values.ground);
    console.log(JSON.stringify(result));
    if (!result.ok) process.exitCode = 1;
  } catch (error) { console.log(JSON.stringify({ ok: false, errors: [error.message], warnings: [], stats: {} })); process.exitCode = 1; }
}
