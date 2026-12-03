// Compress Blender's already-instanced district exports, preserving layer and landmark names.
import { optimize } from './optimize.mjs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root=fileURLToPath(new URL('../assets/export/',import.meta.url));
const keys=process.argv.length>2?process.argv.slice(2):['XL','CJC','XMK','LSLY','DSK','TYXL'];
for(const key of keys){
  const result=await optimize(join(root,'raw','city',key+'.glb'),join(root,'city',key+'.glb'),{codec:'webp',noInstance:true});
  if(!result.batches || !result.extensions.includes('EXT_meshopt_compression')) throw Error('Incomplete export '+key);
  console.log(key,result.outputBytes+' bytes',result.instances+' prop instances');
}
