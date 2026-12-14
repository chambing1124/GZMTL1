import { districtTower } from '../world/districtFacade';
import * as THREE from 'three';
import { addStreetTrees, addParkedCars, addCrosswalk, addManholes, addLampPosts, addMovingCars, addTrafficLights, addStreetDressing } from '../world/streetProps';

/** 街道表面与远景轮廓楼：与具体站点无关的通用几何 */
export interface StreetHost {
  readonly collision: import('../core/Collision').CollisionWorld;
  readonly scene: THREE.Scene;
  readonly station: string;
  box(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, cast?: boolean): THREE.Mesh;
}

export interface StreetProfile {
  road: number;
  walk: number;
  setback: number;
  tree: number;
  canopy: number;
  lamp: number;
}

export interface StreetMaps {
  roadMap?: THREE.Texture;
  roadNormal?: THREE.Texture;
  roadRough?: THREE.Texture;
  walkMap?: THREE.Texture;
  walkNormal?: THREE.Texture;
  walkRough?: THREE.Texture;
}

/** 路面、人行道、道牙、斑马线（含 PBR 贴图） */
export function buildStreetSurface(host: StreetHost, ex: number, ez: number, pf: StreetProfile, maps: StreetMaps): void {
  const rw = pf.road, sw = pf.walk;
    const asphalt = new THREE.MeshStandardMaterial({ color: maps.roadMap ? 0xffffff : 0x3d4244, roughness: 0.92, metalness: 0, map: maps.roadMap ?? null, normalMap: maps.roadNormal ?? null, roughnessMap: maps.roadRough ?? null });
    // The continuous UV across the carriageway is independent of the repeated grain texture.
    asphalt.name = 'street-asphalt';
    asphalt.normalScale.setScalar(0.28);
    asphalt.onBeforeCompile = shader => {
      shader.vertexShader = 'varying vec2 roadUv;\n' + shader.vertexShader.replace(
        '#include <uv_vertex>', '#include <uv_vertex>\nroadUv = uv;');
      shader.uniforms.pavementLight={value:host.station==='TYXL'?1.51:host.station==='CJC'?1.38:host.station==='LSLY'?1.3:1.14};
      shader.fragmentShader = 'uniform float pavementLight; varying vec2 roadUv;\n' + shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        float track = abs(abs(roadUv.y - .5) - .24);
        float wear = 1.0 - smoothstep(.009, .036, abs(track - .052));
        float aggregate = roughnessFactor;
        float damp = smoothstep(.32, .88, .55*sin(roadUv.x * 156.0 + roadUv.y * 5.0)
          + .28*sin(roadUv.x * 437.0 - roadUv.y * 13.0) + .6*(1.0-aggregate));
        roughnessFactor = mix(.76 + .19 * roughnessFactor, .68 - .26 * damp, wear * (.48 + .48 * damp));
        diffuseColor.rgb = mix(diffuseColor.rgb * vec3(1.15,1.04,.92), vec3(.145,.132,.114), .27);
        diffuseColor.rgb *= pavementLight * (1.0 - wear * (.04 + .14 * damp));
        float edge = smoothstep(.24,.51,abs(roadUv.y-.5));
        float treeShade = .5+.5*sin(roadUv.x*258.+roadUv.y*5.+sin(roadUv.x*94.));
        diffuseColor.rgb *= 1.-edge*(.17+.17*treeShade);`);
    };
    const road = new THREE.Mesh(new THREE.PlaneGeometry(693, rw), asphalt);
    road.rotation.x = -Math.PI / 2;
    road.position.set(ex + 303.5, 0.22, ez);
    road.receiveShadow = true;
    host.scene.add(road);
    const paving = new THREE.MeshStandardMaterial({color:0xd2cdc6, roughness:.85, map:maps.walkMap ?? null, vertexColors:true});
    // Project both pavement strips in metres. Bake edge occlusion into the same batch.
    const walk = (length:number,x:number,z:number,width:number,top:number) => {
      const mesh=host.box(length,.16,width,x,top-.08,z,paving,false);
      const geo=new THREE.BoxGeometry(1,1,1,Math.ceil(length/2),1,6);
      mesh.geometry=geo;
      const {uv,position}=geo.attributes;
      const color=new THREE.BufferAttribute(new Float32Array(position.count*3),3);
      for(let i=0;i<position.count;i++){
        const u=x+position.getX(i)*length, v=z+position.getZ(i)*width;
        uv.setXY(i,u/3.5,v/3.5);
        const edge=2*Math.abs(position.getZ(i));
        const light=(.91+.07*Math.cos(.39*(u-ex)+.47*v))*(1-.29*edge**4);
        color.setXYZ(i,light,light,light);
      }
      geo.setAttribute('color',color);
      mesh.receiveShadow=true;
    };
    for (const side of [-1,1]) {
      walk(72,ex-6,ez+side*(rw/2+sw/2),sw,.32);
      walk(620,ex+340,ez+side*(rw/2+sw/2),sw,.32);
      walk(620,ex+340,ez+side*(rw/2+sw+3),6,.265);
      host.box(620, 0.22, 0.18, ex + 340, 0.34, ez + side * (rw / 2 + 0.08), new THREE.MeshStandardMaterial({ color: 0xd6cdb8, roughness: 0.8 }), false);
    }
    for (let i = 0; i < 8; i++) host.box(3.2, 0.02, 0.16, ex + 4 + i * 5, 0.23, ez, new THREE.MeshStandardMaterial({ color: 0xd8d3c4, roughness: 0.7 }), false);
    for (let i = 0; i < 70; i++) host.box(3.2, 0.02, 0.16, ex + 48 + i * 8, 0.23, ez, new THREE.MeshStandardMaterial({ color: 0xd8d3c4, roughness: 0.7 }), false);
}

/** 远景轮廓楼：沿街两侧每 46m 一栋剪影楼，共用立面贴图，按材质合批 */
export function buildSkyline(host: StreetHost, ex: number, ez: number): () => void {
    {
      const mat = new THREE.MeshStandardMaterial({ color: 0x89877f, roughness: .86 });
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const cols: Array<{ x: number; z: number; w: number; h: number; d: number }> = [];
      for (let x = ex - 300; x <= ex + 700; x += 46) {
        for (const side of [-1, 1]) {
          if (Math.abs(x - ex) < 70) continue;           // 站体与地标附近留给细节楼
          if (host.station === 'LSLY' && side === -1) continue;   // 烈士陵园：北侧整块让给园区
          const seed = ((x % 97) + 97) % 97;
          const h = 14 + (seed % 19);
          cols.push({ x: x + (seed % 9), z: ez + side * (52 + (seed % 14)), w: 16 + (seed % 8), h, d: 14 + (seed % 6) });
        }
      }
      const m4 = new THREE.Matrix4();
      const blocks=cols.map((c, i) => {
        const skin = host.station === 'TYXL' && i%3 ? 'office' : host.station === 'DSK' && i%2 ? 'brick' : 'housing';
        return districtTower(host.scene,skin,c.x,c.z,c.w,c.h,c.d,i);
      });
      // Landmark builders can hide towers or clear a rectangular plaza. Resolve
      // roofs and wall footprints together only after those edits are complete.
      return () => {
        const visible=cols.filter((_,i)=>blocks[i].visible && blocks[i].parent===host.scene);
        if(!visible.length)return;
        const crown = new THREE.InstancedMesh(geo, mat, visible.length);
        visible.forEach((c, i) => {
          host.collision.addBox(c.x,c.z,c.w,c.d,0,.12,c.h+.12);
          m4.makeScale(c.w * (i % 2 ? 0.52 : 0.72), 1.6 + i % 3, c.d * 0.6);
          m4.setPosition(c.x + 1, c.h + 0.75, c.z);
          crown.setMatrixAt(i, m4);
        });
        host.scene.add(crown);
      };
    }
}

/** 街道家具与交通设施：斑马线、信号灯、井盖、路灯、行道树、陈设、车辆 */
export interface StreetState {
  signals: Array<{ red: THREE.MeshStandardMaterial; green: THREE.MeshStandardMaterial; offset: number }>;
  crossings: number[];
  traffic: ReturnType<typeof addMovingCars>;
}

export function buildStreetFurniture(host: StreetHost, ex: number, ez: number, rw: number, sw: number, pf: StreetProfile, state: StreetState, foliage?: THREE.Texture): void {
    state.crossings = [ex + 14, ex + 78, ex + 146];
    state.crossings.forEach((cx, i) => {
      for(const side of [-1,1])host.collision.addDisc(cx,ez+side*(rw/2+1.4),.075,0,4);
      addCrosswalk(host.scene, cx, ez, rw);
      const sig = addTrafficLights(host.scene, cx, ez, rw); state.signals.push({ red: sig.red, green: sig.green, offset: i * 3.1 });
    });
    addManholes(host.scene, ex, ez);
    addLampPosts(host.scene, ex, ez, 8, rw / 2 + sw * 0.55, pf.lamp);
    const treePts: Array<[number, number]> = [];
    const lampXs = Array.from({ length: 8 }, (_, i) => ex + 6 + i * pf.lamp);
    for (let i = 0; i < 20; i++) for (const side of [-1, 1]) {
      const tx = ex + 10 + i * pf.tree; if (lampXs.some((lx) => Math.abs(lx - tx) < 2.2)) continue;
      treePts.push([tx, ez + side * (rw / 2 + sw * 0.68)]);
    }
    addStreetTrees(host.scene, treePts, 11 + host.station.length, Math.max(.91,pf.canopy), foliage);
    // 街道陈设（防撞柱/长椅/垃圾桶/公交站/盲道/路名牌），六站共用
    addStreetDressing(host.scene, ex, ez, rw, pf.walk, host.collision);
    // 寺院一侧（z 变小的一侧）是殿前台基，停车会压在台阶上"悬空"，XMK 只停路南
    const carSpots: Array<[number, number, number]> = [[ex + 30, ez - (rw / 2 - 2.3), Math.PI / 2], [ex + 44, ez + (rw / 2 - 2.3), -Math.PI / 2], [ex + 64, ez - (rw / 2 - 2.3), Math.PI / 2], [ex + 82, ez + (rw / 2 - 2.3), -Math.PI / 2], [ex + 112, ez - (rw / 2 - 2.3), Math.PI / 2], [ex + 130, ez + (rw / 2 - 2.3), -Math.PI / 2], [ex + 154, ez - (rw / 2 - 2.3), Math.PI / 2], [ex + 172, ez + (rw / 2 - 2.3), -Math.PI / 2]];
    const parked = host.station === 'XMK' ? carSpots.filter(p => p[1] > ez) : carSpots;
    for (const x of lampXs) host.collision.addDisc(x, ez + rw / 2 + sw * .55, .09, 0, 5);
    for (const [x, z] of treePts) host.collision.addDisc(x, z, .17, 0, 2.4);
    addParkedCars(host.scene, parked, host.collision);
    const shade = contactShade();
    const footprint = (x: number, y: number, z: number, width: number, depth: number) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), shade);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y, z);
      host.scene.add(mesh);
    };
    for (const [x, z] of treePts) footprint(x, 0.324, z, 2.7, 2.7);
    for (const [x, z] of parked) footprint(x, 0.224, z, 6.2, 2.9);
    state.traffic = addMovingCars(host.scene, ex, ez, rw, 11);
    for (const { g } of state.traffic) {
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 6.2), shade);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.005;
      g.add(shadow);
    }
}

function contactShade() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const falloff = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  falloff.addColorStop(0, '#fff');
  falloff.addColorStop(0.45, '#888');
  falloff.addColorStop(1, '#000');
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ color: 0x17202b, alphaMap: new THREE.CanvasTexture(canvas),
    transparent: true, opacity: 0.56, depthWrite: false });
}
