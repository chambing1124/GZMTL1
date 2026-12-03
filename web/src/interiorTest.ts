import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CollisionWorld } from './core/Collision';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9aa3aa);
const camera = new THREE.PerspectiveCamera(62, innerWidth/innerHeight, 0.05, 300);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight); renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = false; document.body.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x554433, 1.8));
const inner = new THREE.PointLight(0xffd2a0, 45, 24, 2); inner.position.set(0, 4.2, -1.0); scene.add(inner);
const sun = new THREE.DirectionalLight(0xffdba8, 2.4); sun.position.set(18, 30, 22); sun.castShadow = true; scene.add(sun);
scene.add(new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color: 0x8f958f })).rotateX(-Math.PI/2));
const hud = document.getElementById('hud')!;
const world = new CollisionWorld(4);
const loader = new GLTFLoader();
const pos = new THREE.Vector3(0, 0, 8.8);
let inside = false, ready = false, bounds: THREE.Box3 | null = null;
const keys = new Set<string>();
addEventListener('keydown', e => keys.add(e.code));
addEventListener('keyup', e => keys.delete(e.code));

loader.load('/assets/export/landmarks/CJC_Hall_Interior_Module.glb', g => {
  const hall = g.scene;
  hall.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  scene.add(hall);
  const bb = new THREE.Box3().setFromObject(hall); bounds = bb;
  // wall envelope of the hall itself (the GLB also contains a ground/axis strip)
  const x0 = -12, x1 = 12, zb = -6, zf = 4;
  const door = 1.7;
  // front wall with a real door gap, back and sides closed
  world.addSegment(x0, zf, -door, zf); world.addSegment(door, zf, x1, zf);
  world.addSegment(x0, zb, -door, zb); world.addSegment(door, zb, x1, zb);
  world.addSegment(x0, zb, x0, zf); world.addSegment(x1, zb, x1, zf);
  pos.set(0, 0, 8.8);
  inside = false; ready = true;
  hud.textContent = 'W 前进 · 从庭院穿过门洞进入中进厅';
}, undefined, e => { hud.textContent = '加载失败: ' + e; });

function heightAt(x: number, z: number) {
  if (!bounds) return 0;
  if (x > -1.7 && x < 1.7 && z > 3.3 && z <= 4.6) return 0.5 * (4.6 - z) / 1.3; // threshold ramp
  if (x > -11.8 && x < 11.8 && z > -5.8 && z < 3.9) return 0.5;
  return 0;
}
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (ready) {
    let f = 0, s = 0;
    if (keys.has('KeyW')) f += 1; if (keys.has('KeyS')) f -= 1;
    if (keys.has('KeyA')) s -= 1; if (keys.has('KeyD')) s += 1;
    const yaw = 0; // forward = -Z
    const sp = 3.0;
    const nx = pos.x + (-Math.sin(yaw) * f + Math.cos(yaw) * s) * sp * dt;
    const nz = pos.z + (-Math.cos(yaw) * f - Math.sin(yaw) * s) * sp * dt;
    const cand = new THREE.Vector3(nx, pos.y, nz);
    world.resolve(cand, 0.32);
    pos.x = cand.x; pos.z = cand.z;
    pos.y = heightAt(pos.x, pos.z);
    inside = pos.z < 3.8 && pos.z > -5.8 && Math.abs(pos.x) < 11.8;
    hud.textContent = inside ? '已进入中进厅 · 室内地面 0.5m' : '庭院 · 走向门洞';
  }
  camera.position.set(pos.x, pos.y + 1.62, pos.z);
  camera.lookAt(inside ? -4.6 : 0, 1.65, -1.2);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
(window as any).__cjc = { scene, get pos(){ return pos.clone(); }, get inside(){ return inside; }, world, get bounds(){ return bounds; }, teleport(x:number,z:number){ pos.set(x,0,z); } };
