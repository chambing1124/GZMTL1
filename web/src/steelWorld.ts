import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Input } from './core/Input';
import { CollisionWorld } from './core/Collision';
import { FPController } from './core/FPController';

const loading = document.getElementById('loading')!;
const start = document.getElementById('start')!;
const hint = document.getElementById('hint')!;
const panel = document.getElementById('panel')!;
const panelTitle = panel.querySelector('h2')!;
const panelBody = panel.querySelector('p')!;
const canvasHost = document.body;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
canvasHost.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb8c1c7);
scene.fog = new THREE.Fog(0xb8c1c7, 100, 260);

const camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, 0.08, 600);
scene.add(new THREE.HemisphereLight(0xe6eef5, 0x354238, 2.1));
scene.add(new THREE.AmbientLight(0xfff4e2, 1.15));
for (const [lx,ly,lz] of [[18,6,24],[10,5,15],[26,5,15]]) { const pl = new THREE.PointLight(0xffd2a0, 90, 24, 1.6); pl.position.set(lx,ly,lz); scene.add(pl); }
const sun = new THREE.DirectionalLight(0xfff1da, 2.6);
sun.position.set(70, 110, 50);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -80; sun.shadow.camera.right = 80;
sun.shadow.camera.top = 80; sun.shadow.camera.bottom = -80;
scene.add(sun);

const collision = new CollisionWorld(8);
const input = new Input(canvasHost);
const player = new FPController(camera, input, collision);
player.opts.walkSpeed = 3.6;
player.opts.runSpeed = 7.0;
player.opts.eyeHeight = 1.62;
player.opts.headBob = true;
player.heightAt = () => 0;
player.teleport(18, 35.0, 0, 0);
(window as any).__steelPlayer = player;

// ---- collision layout (glTF: Blender X -> X, Blender Y -> -Z) ----
// factory perimeter, with the south collapsed opening x=14..22
collision.addSegment(-2, 4, 38, 4);
collision.addSegment(38, 4, 38, 32);
collision.addSegment(-2, 4, -2, 32);
collision.addSegment(-2, 32, 10, 32);
collision.addSegment(22, 32, 38, 32);
// factory columns
for (const x of [3, 13, 23, 33]) for (const z of [9, 18, 27]) collision.addBox(x, z, 1.1, 1.1);
// factory machines
for (const [x, z, w, d] of [[8, 22, 5, 3], [16, 14, 4, 4], [26, 26, 4.5, 2.8], [30, 26, 5, 3], [28, 22, 6, 3.2]]) collision.addBox(x, z, w, d);
// blast furnace core and base
collision.addBox(0, -5, 18, 18);
// four stoves + chimney
for (const z of [12, -4, -20, -34]) collision.addBox(-42, z, 13.2, 13.2);
collision.addBox(-55, 12, 7, 7);
// concrete chimney
collision.addBox(44, -36, 7, 7);
// trestle columns / gantry feet
for (const x of [36.4, 55.6]) for (const z of [-28, -18, -8, 2, 12, 22, 30]) collision.addBox(x, z, 2.2, 2.2);
// pond (walk around it)
const pond: [number, number][] = [];
for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; pond.push([-14.4 + 14.5 * Math.cos(a), 28.7 + 8.3 * Math.sin(a)]); }
collision.addPolygon(pond, true);
// site bounds
collision.addPolygon([[-58, -44], [58, -44], [58, 44], [-58, 44]], true);

type Site = { title: string; body: string; x: number; z: number; r: number };
const sites: Site[] = [
  { title: '高炉主体', body: '18×18m 钢架塔，高约57m。两座斜桥把炉顶与地面连接起来；外圈平台和 X 撑保留炼铁厂的结构逻辑。', x: 0, z: -5, r: 13 },
  { title: '热风炉组', body: '四座直径12m 的热风炉共用一条架空热风总管，左侧锈蚀钢烟囱是这组设备最醒目的竖向标志。', x: -42, z: -10, r: 18 },
  { title: '铁路栈桥与龙门吊', body: '64m 长的双轨栈桥，桥面高9.5m；黄色 A 型龙门吊沿地面轨道行走，东侧封闭输送廊把物料送到转运站。', x: 46, z: 0, r: 20 },
  { title: '无顶混凝土厂房', body: '40×28m 的柱梁厂房，屋面板只剩西北角三块。南侧垮塌口可以进入，室内保留机座、料斗、管道和倒塌屋架。', x: 18, z: 18, r: 20 },
  { title: '混凝土烟囱', body: '高60m 的空心锥形烟囱，底部直径10.2m，顶部5.3m；内壁深色烟道，外壁留雨痕与施工缝。', x: 44, z: -36, r: 16 },
  { title: '水塘与荒草', body: '场地西南角保留一处水塘，混凝土压顶和芦苇围边；草甸、碎石场和破板记录了工业场地退场后的自然演替。', x: -12, z: 25, r: 12 },
];
let near: Site | null = null;
function nearest(): Site | null {
  let best: Site | null = null, bd = Infinity;
  for (const s of sites) { const d = Math.hypot(player.position.x - s.x, player.position.z - s.z); if (d < s.r && d < bd) { bd = d; best = s; } }
  return best;
}
function showPanel(s: Site) {
  panelTitle.textContent = s.title; panelBody.textContent = s.body; panel.style.display = 'block';
  window.clearTimeout((showPanel as any)._t); (showPanel as any)._t = window.setTimeout(() => panel.style.display = 'none', 9000);
}
input.on('interact', () => { if (near) showPanel(near); });

const loader = new GLTFLoader();
loader.load('/assets/export/landmarks/Steel.glb', (gltf) => {
  const model = gltf.scene;
  model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  scene.add(model);
  loading.style.display = 'none';
  start.style.display = 'flex';
  const started = () => { start.style.display = 'none'; input.requestLock(); };
  start.addEventListener('click', started, { once: true });
  const clock = new THREE.Clock();
  const tick = () => {
    const dt = Math.min(clock.getDelta(), 0.05);
    player.update(dt);
    near = nearest();
    if (near) { hint.textContent = 'E · 查看「' + near.title + '」'; hint.style.display = 'block'; }
    else { hint.style.display = 'none'; }
    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  };
  tick();
}, undefined, (err) => { loading.textContent = '加载失败：' + err; console.error(err); });

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
