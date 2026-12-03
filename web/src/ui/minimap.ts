import type { Station } from '../api/types';
import type { Tile } from '../world/city/tileTypes';

/**
 * Circular north-up minimap for street scenes. The tile (buildings, roads, parks) is rasterised once
 * at 1 px per metre; each frame a 2*R m window around the player is blitted with markers and a heading arrow.
 */
export class Minimap {
  readonly el: HTMLDivElement;
  private cv: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private base: HTMLCanvasElement;
  private half: number;
  private R = 85; // metres visible from the centre
  private last = 0;

  constructor(
    tile: Tile,
    private readonly station: Station,
    parent: HTMLElement,
  ) {
    this.half = tile.half;
    const S = Math.ceil(tile.half * 2);
    this.base = document.createElement('canvas');
    this.base.width = this.base.height = S;
    const b = this.base.getContext('2d')!;
    const X = (x: number) => x + tile.half;
    const Y = (y: number) => tile.half - y;
    b.fillStyle = '#2a2d30';
    b.fillRect(0, 0, S, S);
    for (const a of tile.areas) {
      const col = a.kind === 'water' ? '#3d5560' : ['park', 'wood', 'grass', 'pitch'].includes(a.kind) ? '#3e4a3c' : a.kind === 'heritage' ? '#4a4438' : null;
      if (!col || a.poly.length < 3) continue;
      b.fillStyle = col;
      b.beginPath();
      a.poly.forEach(([x, y], i) => (i ? b.lineTo(X(x), Y(y)) : b.moveTo(X(x), Y(y))));
      b.fill();
    }
    b.lineCap = 'round';
    b.lineJoin = 'round';
    for (const r of tile.roads) {
      const walk = ['footway', 'path', 'pedestrian', 'cycleway'].includes(r.hw);
      b.strokeStyle = walk ? '#5a5d60' : '#7c8084';
      b.lineWidth = Math.max(walk ? 1.5 : 3, r.w || 4);
      b.beginPath();
      r.pts.forEach(([x, y], i) => (i ? b.lineTo(X(x), Y(y)) : b.moveTo(X(x), Y(y))));
      b.stroke();
    }
    b.fillStyle = '#16181a';
    for (const bd of tile.buildings) {
      if (bd.poly.length < 3) continue;
      b.beginPath();
      bd.poly.forEach(([x, y], i) => (i ? b.lineTo(X(x), Y(y)) : b.moveTo(X(x), Y(y))));
      b.fill();
    }
    this.el = document.createElement('div');
    this.el.className = 'minimap';
    this.cv = document.createElement('canvas');
    this.cv.width = this.cv.height = 344;
    this.g = this.cv.getContext('2d')!;
    const n = document.createElement('div');
    n.className = 'n';
    n.textContent = 'N';
    this.el.append(this.cv, n);
    parent.appendChild(this.el);
  }

  /** px, py in tile coords (x east, y north); heading compass degrees. */
  update(px: number, py: number, heading: number, now: number) {
    if (now - this.last < 80) return;
    this.last = now;
    const g = this.g;
    const W = this.cv.width;
    const k = W / (this.R * 2);
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath();
    g.arc(W / 2, W / 2, W / 2, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#2a2d30';
    g.fillRect(0, 0, W, W);
    const sx = px + this.half - this.R, sy = this.half - py - this.R;
    g.imageSmoothingEnabled = true;
    g.drawImage(this.base, sx, sy, this.R * 2, this.R * 2, 0, 0, W, W);
    const P = (x: number, y: number): [number, number] => [(x - px + this.R) * k, (py - y + this.R) * k];
    const dot = (x: number, y: number, col: string, r = 7) => {
      const [u, v] = P(x, y);
      if (Math.hypot(u - W / 2, v - W / 2) > W / 2 - 6) return;
      g.fillStyle = col;
      g.beginPath();
      g.arc(u, v, r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.6)';
      g.lineWidth = 2;
      g.stroke();
    };
    for (const e of this.station.exits) if (e.osm) dot(e.osm[0], e.osm[1], e.scene ? '#f3d03e' : '#8a8c8e', e.scene ? 7 : 5);
    for (const i of this.station.infoPoints) dot(i.x, i.y, '#edeae3', 6);
    for (const s of this.station.shops) dot(s.x, s.y, '#d6be56', 6);
    for (const c of this.station.checkinSpots) dot(c.x, c.y, '#b5473a', 8);
    // player arrow
    g.translate(W / 2, W / 2);
    g.rotate((heading * Math.PI) / 180);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(0, -14);
    g.lineTo(9, 10);
    g.lineTo(0, 5);
    g.lineTo(-9, 10);
    g.closePath();
    g.fill();
    g.restore();
  }

  dispose() {
    this.el.remove();
  }
}
