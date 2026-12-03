import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash01 } from '../../core/geo';
import { InstanceBatch } from './urbanGeometry';
import type { RegionalPlan } from './urbanTypes';

// A unit chamfered office floor, with distinct facade normals and UVs on each face.
function officeFloor() {
  const outline = new THREE.Shape();
  const corners = [[-.38,-.5],[.38,-.5],[.5,-.38],[.5,.38],[.38,.5],[-.38,.5],[-.5,.38],[-.5,-.38]];
  corners.forEach(([x,y],i) => i ? outline.lineTo(x,y) : outline.moveTo(x,y));
  outline.closePath();
  const geo = new THREE.ExtrudeGeometry(outline,{depth:1,bevelEnabled:false});
  geo.rotateX(-Math.PI/2); geo.translate(0,-.5,0);
  return geo;
}

/** Map the same window atlas in metres on differently scaled instances, never one window per tower. */
function regionalFacade(source: THREE.MeshStandardMaterial) {
  const m=source.clone(); m.vertexColors=false;
  m.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>',       '#include <uv_vertex>\n#ifdef USE_MAP\nvec3 dim=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));\nvec3 meter=position*dim;\nvMapUv=vec2(abs(normal.x)>abs(normal.z)?meter.z:meter.x,meter.y)/vec2(7.2,6.4);\n#endif');
  };
  return m;
}

const residential = [0xc3b6a8,0xb9beb7,0xc7c1b1,0xadb6b3];
const commercial = [0xa9c4cc,0x9babbb,0xb7c7c3,0x9cb0b3];

export function buildRegionalSkyline(plan: RegionalPlan, wall: THREE.MeshStandardMaterial, glass: THREE.MeshStandardMaterial, card: { geometry: THREE.BufferGeometry; material: THREE.Material }[] | null = null) {
  const group=new THREE.Group(); group.name='Regional skyline';
  const box=new THREE.BoxGeometry(), octagon=officeFloor();
  const masonry=regionalFacade(wall), curtain=regionalFacade(glass);
  const cap=new THREE.MeshStandardMaterial({color:0xa6a8a3,roughness:.83});
  const yaw=THREE.MathUtils.degToRad(plan.angle);
  // Cell-sized batches let Three cull whole neighbourhoods during street-level play.
  const cells=new Map<string,{homes:InstanceBatch; offices:InstanceBatch; caps:InstanceBatch}>();
  for (const [x,n,w,d,h,variant] of plan.buildings) {
    const key=Math.floor(x/640)+','+Math.floor(n/640);
    let cell=cells.get(key);
    if (!cell) { cell={homes:new InstanceBatch(),offices:new InstanceBatch(),caps:new InstanceBatch()}; cells.set(key,cell); }
    const office=h>68;
    const foot=Math.min(11,h*.24), top=h*(variant%2 ? .83 : .91);
    cell.homes.put(x,foot/2,n,w,foot,d,yaw,residential[variant]);
    const stack=office?cell.offices:cell.homes, tint=(office?commercial:residential)[variant];
    stack.put(x,(foot+top)/2,n,w*.88,top-foot,d*.84,yaw,tint);
    cell.caps.put(x,(top+h)/2,n,w*(office?.68:.48),h-top,d*(office?.72:.54),yaw,office?commercial[variant]:residential[variant]);
  }
  for (const [key,cell] of cells) {
    for (const [b,g,m,name] of [[cell.homes,box,masonry,'housing'],[cell.offices,octagon,curtain,'offices'],[cell.caps,box,cap,'crowns']] as const) {
      const mesh=b.mesh(g,m,name+' '+key,false);
      if (mesh.count) group.add(mesh); else mesh.dispose();
    }
  }
  if(card) {
    // background trees reuse the district's camera-facing card tree (cards + trunk), no shadows
    const field=new InstanceBatch();
    for(const [x,n,h] of plan.trees) { const s=h/7.35; field.put(x,0,n,s,s,s,0,[0xe2e8dc,0xffffff,0xd2dccb][Math.abs(x)%3]); }
    for(const p of card) { const mesh=field.mesh(p.geometry,p.material,'Regional trees',false); mesh.frustumCulled=false; group.add(mesh); }
  }
  // Continue the built horizon beyond the detailed area. Blocks recede into aerial haze.
  const outskirts=new InstanceBatch(), [x0,y0,x1,y1]=plan.bounds;
  for(let x=x0-2500;x<x1+2500;x+=114) for(let n=y0-2500;n<y1+2500;n+=116) {
    if(x>x0-40 && x<x1+40 && n>y0-40 && n<y1+40) continue;
    const seed=hash01(x,n), h=8+60*seed*seed;
    outskirts.put(x,h/2-.8,n,22+seed*21,h,29+seed*26,yaw,0xa4b1ab);
  }
  group.add(outskirts.mesh(box,new THREE.MeshStandardMaterial({roughness:1}),'Outer city silhouettes',false));
  group.position.y=-.48;
  return group;
}
