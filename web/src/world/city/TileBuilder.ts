import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Assets } from '../../core/Assets';
import type { CollisionWorld } from '../../core/Collision';
import { DUSK, asCurtainWall, tuneEnv } from '../dusk';
import { prepareCityMaterial } from './cityMaterials';
import { CityTrees } from './cityTrees';
import type { Tile, XY } from './tileTypes';
import type { UrbanPlan, Outline } from './urbanTypes';
import { flatPolygon } from './urbanGeometry';
import { buildRegionalSkyline } from './regionalSkyline';



const TEX = '/assets/textures/surfaces/';

const STYLE_TEX: Record<string, string> = {
  old_res: 'T_Fac_OldRes',
  res_tile: 'T_Fac_ResTile',
  commercial: 'T_Fac_Commercial',
  glass: 'T_Fac_Glass',
  brick_red: 'T_Fac_BrickRed',
  lingnan: 'T_Fac_Lingnan',
  concrete: 'T_Fac_Concrete',
  canopy: 'T_Fac_Concrete',
};

/** Renders the street plan used by collision, pedestrian placement and the minimap. */
export class TileBuilder {
  constructor(
    private readonly assets: Assets,
    private readonly anisotropy: number,
  ) {}

  private async mat(tex: string | null, opts: { color?: number; rough?: number; metal?: number; side?: THREE.Side; roughTex?: string | null; envIntensity?: number } = {}) {
    const m = new THREE.MeshStandardMaterial({
      color: opts.color ?? 0xffffff,
      roughness: opts.rough ?? 0.9,
      metalness: opts.metal ?? 0,
      side: opts.side ?? THREE.FrontSide,
    });
    if (tex) {
      m.map = await this.assets.texture(TEX + tex + '.png');
      m.map.anisotropy = this.anisotropy;
      (m.map.userData as any).shared = true;
    }
    if (opts.roughTex) {
      try {
        m.roughnessMap = await this.assets.texture(TEX + opts.roughTex + '.png', { srgb: false });
        (m.roughnessMap.userData as any).shared = true;
      } catch {
        /* optional */
      }
    }
    if (opts.envIntensity !== undefined) tuneEnv(m, opts.envIntensity);
    return m;
  }

  async build(tile:Tile, plan:UrbanPlan, collision:CollisionWorld, progress?:(f:number)=>void) {
    const root=new THREE.Group(); root.name='City '+tile.key;
    const add=(geo:THREE.BufferGeometry|null,mat:THREE.Material,name:string,shadows={cast:true,receive:true})=>{
      if(!geo) return;
      const m=new THREE.Mesh(geo,mat); m.name=name; m.castShadow=shadows.cast; m.receiveShadow=shadows.receive; root.add(m);
    };
    const surface=(shapes:Outline[],y:number,repeat:number,mat:THREE.Material,name:string)=>{
      const geos=shapes.map(a=>flatPolygon(a.poly,a.holes,y,repeat)).filter((g):g is THREE.BufferGeometry=>!!g);
      if(geos.length) add(mergeGeometries(geos)!,mat,name,{cast:false,receive:true});
    };
    const [asphalt,paving,asset]=await Promise.all([
      this.mat('T_Road_Asphalt',{color:0xd6d9d9,rough:.95,envIntensity:.19}),
      this.mat('T_Ground_Plaza',{color:0xd9d2c4,rough:.87,envIntensity:.24}),
      this.assets.gltf('/assets/export/city/'+tile.key+'.glb')
    ]);
    const district=asset.scene.clone(true);
    district.name='Blender_'+tile.key;
    // Material clones are scene-local so changing one scene's reflection probe cannot affect other visits.
    // Each finish comes from its "<class>_<name>" material name (cityMaterials.ts); the scene applies the lighting profile.
    const finishes=new Map<THREE.Material,THREE.Material>();
    district.traverse(o=>{
      if(!(o instanceof THREE.Mesh)) return;
      const finish=(original:THREE.MeshStandardMaterial)=>{
        const cached=finishes.get(original); if(cached)return cached;
        const m=original.clone();delete m.userData.shared;
        prepareCityMaterial(m);
        if(m.map) m.map.anisotropy=this.anisotropy;
        finishes.set(original,m);return m;
      };
      o.material=Array.isArray(o.material)?o.material.map(finish):finish(o.material);
      o.receiveShadow=true; o.castShadow=!/Pavement|Asphalt|Markings|Gardens|^Water$/.test(o.name);
    });
    root.add(district);
    // vegetation: GPU instances move into one LOD-managed group (close meshes near, camera-facing cards far)
    const trees=new CityTrees(district.getObjectByName(tile.key+'_tree_close'),district.getObjectByName(tile.key+'_tree_billboard'));
    root.add(trees.group);
    const propCull:THREE.Mesh[]=[];
    district.traverse(o=>{ if((o as THREE.InstancedMesh).isInstancedMesh){ const instance=o as THREE.InstancedMesh;instance.computeBoundingSphere();propCull.push(instance);} });
    district.updateMatrixWorld(true);
    const propBounds=propCull.map(o=>({object:o,bounds:(o as THREE.InstancedMesh).boundingSphere!.clone().applyMatrix4(o.matrixWorld)}));
    root.userData.updateProps=(camera:THREE.Vector3)=>{for(const {object,bounds} of propBounds)object.visible=bounds.distanceToPoint(camera)<240;trees.update(camera);};
    trees.update(new THREE.Vector3(0,0,0),true);
    const [x0,n0,x1,n1]=plan.region.bounds;
    const hinterland=new THREE.PlaneGeometry(x1-x0+5200,n1-n0+5200).rotateX(-Math.PI/2).translate((x0+x1)/2,-.5,-(n0+n1)/2);
    add(hinterland,new THREE.MeshStandardMaterial({color:0x92897b,roughness:.95}),'Regional land',{cast:false,receive:false});
    surface(plan.region.roads,-.22,9,asphalt,'Regional streets');
    const river=tuneEnv(new THREE.MeshStandardMaterial({color:0x477d80,roughness:.35,metalness:.12}),.55);
    surface(plan.region.water,-.05,9,river,'Regional waterways');
    const regionalGreen=tuneEnv(new THREE.MeshStandardMaterial({color:0x688464,roughness:.94}),.18);
    surface(plan.region.park,-.12,9,regionalGreen,'Courtyards and river parks');
    surface(plan.region.promenade,-.08,6,paving,'Regional quays');
    surface(plan.region.bridges,4.6,8,asphalt,'Regional bridge decks');
    for(const a of tile.areas) if(a.kind==='water') collision.addPolygon(a.poly.map(([x,n])=>[x,-n]));
    progress?.(.65);
    const facade:Record<string,THREE.MeshStandardMaterial>={};
    await Promise.all(Object.entries(STYLE_TEX).filter(([s])=>s==='glass'||s==='res_tile').map(async ([style,texture])=>{
      const material=await this.mat(texture,{rough:DUSK.rough.concrete,roughTex:texture+'_Rough',envIntensity:DUSK.env.concrete});
      if(style==='glass') asCurtainWall(material);
      material.name='Facade · '+style; material.vertexColors=true; facade[style]=material;
      // regional massings follow the scene profile too; their dusk values are the authored ones
      Object.assign(material.userData,{cityClass:style==='glass'?'glass':'concrete',regional:true,dayGain:style==='glass'?1.7:1.18});
    }));
    for(const lot of plan.buildings) for(const ring of [lot.poly,...lot.holes]) collision.addPolygon(ring.map(([x,n]):XY=>[x,-n]));
    root.add(buildRegionalSkyline(plan.region,facade.res_tile,facade.glass,trees.cardPrototype)); progress?.(1);
    return root;
  }
}
