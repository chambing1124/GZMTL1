import * as THREE from 'three';
import type { InteractKind } from '../core/Interactor';

const STYLE: Record<string, { bg: string; fg: string; glyph: string }> = {
  info: { bg: '#edeae3', fg: '#2a2826', glyph: 'i' },
  checkin: { bg: '#b5473a', fg: '#ffffff', glyph: '印' },
  shop: { bg: '#f3d03e', fg: '#1e1e1e', glyph: '店' },
  exit: { bg: '#f3d03e', fg: '#1e1e1e', glyph: '⇡' },
  board: { bg: '#f3d03e', fg: '#1e1e1e', glyph: '1' },
  door: { bg: '#2c2f32', fg: '#ecebe6', glyph: '↩' },
  product: { bg: '#edeae3', fg: '#2a2826', glyph: '◇' },
  talk: { bg: '#8fb07f', fg: '#111111', glyph: '…' },
  generic: { bg: '#2c2f32', fg: '#ecebe6', glyph: '•' },
};

const texCache = new Map<string, THREE.CanvasTexture>();

function iconTexture(kind: InteractKind): THREE.CanvasTexture {
  let t = texCache.get(kind);
  if (t) return t;
  const s = STYLE[kind] ?? STYLE.generic;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 10;
  g.fillStyle = s.bg;
  g.beginPath();
  g.arc(64, 60, 44, 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 5;
  g.stroke();
  // pointer
  g.fillStyle = s.bg;
  g.beginPath();
  g.moveTo(52, 100);
  g.lineTo(76, 100);
  g.lineTo(64, 120);
  g.closePath();
  g.fill();
  g.fillStyle = s.fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = kind === 'info' ? 'italic 700 54px Georgia, serif' : `700 46px 'PingFang SC','Microsoft YaHei',sans-serif`;
  g.fillText(s.glyph, 64, 62);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  (t.userData as any).shared = true;
  texCache.set(kind, t);
  return t;
}

/** Floating icon above a hotspot, readable at distance, bobbing gently; optional ground ring. */
export class Beacon extends THREE.Group {
  private sprite: THREE.Sprite;
  private ring: THREE.Mesh | null = null;
  private phase: number;
  private baseY: number;
  active = true;

  constructor(
    readonly kind: InteractKind,
    height = 2.4,
    ringRadius = 0,
  ) {
    super();
    const mat = new THREE.SpriteMaterial({ map: iconTexture(kind), depthTest: true, depthWrite: false, transparent: true, fog: false, toneMapped: false });
    this.sprite = new THREE.Sprite(mat);
    this.sprite.scale.set(0.62, 0.62, 1);
    this.sprite.position.y = height;
    this.sprite.renderOrder = 5;
    this.baseY = height;
    this.add(this.sprite);
    if (ringRadius > 0) {
      const col = STYLE[kind]?.bg ?? '#ffffff';
      const rm = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, depthWrite: false, fog: false, toneMapped: false });
      this.ring = new THREE.Mesh(new THREE.RingGeometry(ringRadius - 0.12, ringRadius, 64), rm);
      this.ring.rotation.x = -Math.PI / 2;
      this.ring.position.y = 0.06;
      this.add(this.ring);
    }
    this.phase = Math.random() * Math.PI * 2;
  }

  update(t: number, camPos: THREE.Vector3) {
    this.sprite.position.y = this.baseY + Math.sin(t * 1.6 + this.phase) * 0.06;
    // keep a minimum on-screen size at distance, shrink when very close
    const d = camPos.distanceTo(this.getWorldPosition(_v));
    const s = THREE.MathUtils.clamp(d * 0.05, 0.42, 1.4);
    this.sprite.scale.set(s, s, 1);
    (this.sprite.material as THREE.SpriteMaterial).opacity = this.active ? 1 : 0.35;
    if (this.ring) (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(t * 2.2 + this.phase) * 0.15;
  }

  override dispose() {
    (this.sprite.material as THREE.Material).dispose();
    if (this.ring) {
      this.ring.geometry.dispose();
      (this.ring.material as THREE.Material).dispose();
    }
  }
}
const _v = new THREE.Vector3();

/** Canvas texture with bilingual signage text (shop boards, labels). */
export function textBoard(lines: Array<{ text: string; size: number; color?: string; weight?: number; font?: string }>, w = 1024, h = 256, bg = '#2c2f32'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  let y = 0;
  const total = lines.reduce((a, l) => a + l.size * 1.25, 0);
  y = (h - total) / 2;
  for (const l of lines) {
    g.fillStyle = l.color ?? '#ecebe6';
    g.font = `${l.weight ?? 600} ${l.size}px ${l.font ?? `'PingFang SC','Microsoft YaHei','Noto Sans SC',sans-serif`}`;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    let size = l.size;
    while (g.measureText(l.text).width > w * 0.92 && size > 10) {
      size -= 2;
      g.font = `${l.weight ?? 600} ${size}px ${l.font ?? `'PingFang SC','Microsoft YaHei','Noto Sans SC',sans-serif`}`;
    }
    g.fillText(l.text, w / 2, y + (l.size - size) / 2);
    y += l.size * 1.25;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
