import * as THREE from 'three';

export interface HallBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface HallDressOptions {
  /** 站名（中文） */
  name: string;
  /** 站名（英文） */
  nameEn?: string;
  /** 地板标高（站厅地面 y） */
  floorY: number;
  /** 站厅范围（世界坐标） */
  hall: HallBox;
  /** 朝向：站厅沿 +x 伸出去时门在东侧（默认） */
  exitDir?: 1 | -1;
}

/** 画一块灯箱贴图：深底 + 高对比文字，用作 emissiveMap + map */
function panelTexture(title: string, sub: string, accent: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 128;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#0e1418'; g.fillRect(0, 0, 512, 128);
  g.fillStyle = accent; g.fillRect(0, 0, 14, 128);
  g.fillStyle = '#f2f6f7';
  g.font = 'bold 58px "Microsoft YaHei", "PingFang SC", sans-serif';
  g.textBaseline = 'middle';
  g.fillText(title, 36, 52);
  g.fillStyle = '#9fb3bb';
  g.font = '28px "Microsoft YaHei", sans-serif';
  g.fillText(sub, 36, 98);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * 站厅陈设：吊挂导视灯箱。
 * 只加发光/浅色几何，不增加光源（灯数固定，避免着色器重编译）。
 */
export function dressHall(parent: THREE.Object3D, o: HallDressOptions): THREE.Group {
  const g = new THREE.Group();
  g.name = 'hall_dressing';
  const w = o.hall.maxX - o.hall.minX;
  const cz = (o.hall.minZ + o.hall.maxZ) / 2;
  const ceilingY = o.floorY + 4.15;

  // 1) 吊挂导视灯箱：沿站厅纵深 3 块
  const signs: Array<[string, string, string]> = [
    ['出口 EXIT', (o.nameEn ?? 'EXIT') + ' · WAY OUT', '#2ea3ff'],
    [o.name, 'LINE 1 · 1号线', '#e8b53a'],
    ['乘车 / TO TRAINS', '站台在下一层 · PLATFORM BELOW', '#38c98a'],
  ];
  signs.forEach(([title, sub, accent], i) => {
    const tex = panelTexture(title, sub, accent);
    const mat = new THREE.MeshStandardMaterial({
      map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.15,
      roughness: 0.6, metalness: 0.05, color: 0xffffff,
    });
    const x = o.hall.minX + 10 + i * Math.min(26, Math.max(16, w / 4));
    for (const z of [cz - 4.55, cz + 4.55]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), mat);
      panel.position.set(x, ceilingY - 0.69, z);
      panel.rotation.y = -Math.PI / 2;
      g.add(panel);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.05, 0.12), new THREE.MeshStandardMaterial({ color: 0x22282c, roughness: 0.7, metalness: 0.4 }));
      frame.position.copy(panel.position); frame.rotation.copy(panel.rotation);
      frame.translateZ(-0.07);
      g.add(frame);
      const reverse = new THREE.Mesh(panel.geometry, mat);
      reverse.position.copy(frame.position);
      reverse.rotation.y = Math.PI / 2;
      reverse.translateZ(0.07);
      g.add(reverse);
      const rod = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.55, 0.04), new THREE.MeshStandardMaterial({ color: 0x5b6468, roughness: 0.8, metalness: 0.5 }));
      rod.position.set(x, ceilingY - 0.1, z);
      g.add(rod);
    }
  });

  parent.add(g);
  return g;
}
