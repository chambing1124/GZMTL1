import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const displays = new WeakMap<THREE.Group, ReturnType<typeof build>>();

function build(car: THREE.Group) {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = 0.31;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const faces: THREE.PlaneGeometry[] = [];
  for (let i = -2; i <= 3; i++) for (const side of [-1, 1]) {
    for (const x of [-4.6, 0, 4.6]) {
      faces.push(new THREE.PlaneGeometry(1.55, 0.134).rotateY(side > 0 ? Math.PI : 0)
        .translate(i * 22.8 + x, 1.818, side * 1.16));
    }
    faces.push(new THREE.PlaneGeometry(1.32, 0.135).rotateY(-side * Math.PI / 2)
      .translate(i * 22.8 + side * 10.55, 1.972, 0));
  }
  const mesh = new THREE.Mesh(mergeGeometries(faces), new THREE.MeshBasicMaterial({map: tex, toneMapped: false}));
  mesh.name = 'Line1_LED';
  car.add(mesh);
  let last = '';
  return (message: string, dt: number) => {
    if (last !== message) {
      last = message;
      ctx.fillStyle = '#100e09';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = 'bold 46px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#ffbb46';
      const run = Math.min(1980, ctx.measureText(message).width);
      ctx.fillText(message, 20, 49, run);
      if (run < 1660) ctx.fillText('广州地铁  1 号线', run + 96, 49, 1910 - run);
      tex.needsUpdate = true;
      tex.offset.x = 0;
    }
    // UV motion only. No per-frame canvas redraw or texture upload.
    tex.offset.x = (tex.offset.x + dt * 0.061) % 1;
  };
}

export function trainLed(car: THREE.Group, message: string, dt: number) {
  let update = displays.get(car);
  if (!update) displays.set(car, update = build(car));
  update(message, dt);
}

export function ledText(dir: number, phase: 'next'|'approach'|'arrived', name: {zh:string; en:string}) {
  const label = { next:'下一站  Next', approach:'即将到达  Arriving', arrived:'本站  Now at' }[phase];
  return label + '  ' + name.zh + '  ' + name.en + '     •     1 号线   往 ' +
    (dir > 0 ? '广州东站  Guangzhou East Railway Station' : '西朗  Xilang');
}
