import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CollisionWorld } from './core/Collision';

const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9aa3aa);
const camera = new THREE.PerspectiveCamera(64, innerWidth/innerHeight, 0.05, 400);
const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setSize(innerWidth, innerHeight); renderer.setPixelRatio(Math.min(devicePixelRatio,2)); document.body.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x554433, 1.6));
const sun = new THREE.DirectionalLight(0xffd9a0, 3.0); sun.position.set(18,30,20); scene.add(sun);
const hud = document.getElementById('hud')!;
const world = new CollisionWorld(4);
const pos = new THREE.Vector3(0,0,7); let yaw = 0, ready = false;
const keys = new Set<string>(); addEventListener('keydown',e=>keys.add(e.code)); addEventListener('keyup',e=>keys.delete(e.code));
const loader = new GLTFLoader();
const files = {
  hall: '/assets/export/landmarks/CJC_Hall_Interior_Module.glb',
  side: '/assets/export/landmarks/CJC_SideHall_Interior_Module.glb',
  gate: '/assets/export/landmarks/CJC_WallGate_Interior_Module.glb',
  ground: '/assets/export/landmarks/CJC_Ground_Module.glb',
  corr: '/assets/export/landmarks/CJC_Corridor_Module.glb',
};
async function load(url:string){ const g = await new Promise<any>((res,rej)=>loader.load(url,res,undefined,rej)); return g.scene; }
function place(sceneRoot: THREE.Object3D, x:number, z:number, rot=0, scale=1){
  const c = sceneRoot.clone(true); c.position.set(x,0,z); c.rotation.y = rot; c.scale.setScalar(scale); scene.add(c); return c;
}
function wall(x0:number,z0:number,x1:number,z1:number){ world.addSegment(x0,z0,x1,z1); }
function hallWalls(cx:number, zFront:number, zBack:number, half=12, door=1.7){
  wall(cx-half,zFront,cx-door,zFront); wall(cx+door,zFront,cx+half,zFront);
  wall(cx-half,zBack,cx-door,zBack); wall(cx+door,zBack,cx+half,zBack);
  wall(cx-half,zFront,cx-half,zBack); wall(cx+half,zFront,cx+half,zBack);
}
const floors: {x0:number,x1:number,z0:number,z1:number,h:number}[] = [];
(async()=>{
  const [hall,side,gate,ground,corr] = await Promise.all(Object.values(files).map(load));
  // gate
  place(gate,0,0,0,1); wall(-9,0,-1.4,0); wall(1.4,0,9,0);
  // gate wing rooms and wall return
  for(const sx of [-1,1]){ place(side,sx*12,-1,0,.6); wall(sx*9,0,sx*15,0); }
  // central halls
  const halls = [
    {cx:0,z0:-14,z1:-6},
    {cx:0,z0:-41,z1:-29},
    {cx:0,z0:-70,z1:-56},
  ];
  for(const h of halls){ place(hall,h.cx,(h.z0+h.z1)/2,0,1); hallWalls(h.cx,h.z1,h.z0); floors.push({x0:-11.8,x1:11.8,z0:h.z0+0.2,z1:h.z1-0.2,h:.5}); }
  // courtyards
  place(ground,0,-22,0,1); place(ground,0,-48,0,1);
  // side halls, facing inward
  for(const sx of [-1,1]) for(const z of [-20,-49]){ place(side,sx*20,z, sx>0?-Math.PI/2:Math.PI/2,1); }
  // corridors
  for(const sx of [-1,1]) for(const z of [-14,-35,-58]) place(corr,sx*15,z,Math.PI/2,1);
  // base ground
  const base = new THREE.Mesh(new THREE.PlaneGeometry(100,120), new THREE.MeshStandardMaterial({color:0x8d948b})); base.rotation.x=-Math.PI/2; base.position.set(0,0,-25); scene.add(base);
  ready = true; hud.textContent = 'W 前进：穿过门楼 → 前厅 → 一进院 → 中进 → 二进院 → 后进';
})().catch(e=>{hud.textContent='加载失败: '+e;});

function heightAt(x:number,z:number){ let h=0; for(const f of floors) if(x>f.x0&&x<f.x1&&z>f.z0&&z<f.z1) h=Math.max(h,f.h); return h; }
const clock = new THREE.Clock();
function frame(){
  const dt = Math.min(clock.getDelta(),0.05);
  if(ready){
    let f=0,s=0; if(keys.has('KeyW'))f+=1; if(keys.has('KeyS'))f-=1; if(keys.has('KeyA'))s-=1; if(keys.has('KeyD'))s+=1;
    const sp=4.5;
    const nx=pos.x+(-Math.sin(yaw)*f+Math.cos(yaw)*s)*sp*dt;
    const nz=pos.z+(-Math.cos(yaw)*f-Math.sin(yaw)*s)*sp*dt;
    const cand=new THREE.Vector3(nx,pos.y,nz); world.resolve(cand,.32); pos.x=cand.x; pos.z=cand.z; pos.y=heightAt(pos.x,pos.z);
    hud.textContent = pos.z<-56?'后进 · 已连通':pos.z<-29?'中进 · 已连通':pos.z<-6?'前厅 · 已进入':pos.z<0?'门楼 · 已通过':'庭院 · 走向门楼';
  }
  camera.position.set(pos.x,pos.y+1.65,pos.z); camera.lookAt(0,1.5,-25);
  renderer.render(scene,camera); requestAnimationFrame(frame);
}
frame();
(window as any).__cjc = { get pos(){return pos.clone();}, teleport(x:number,z:number){pos.set(x,0,z);} };
