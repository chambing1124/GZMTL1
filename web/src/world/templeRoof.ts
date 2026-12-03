import * as THREE from 'three';

/**
 * Curved Chinese hip roof: concave front/back slopes, upturned eave corners and triangular hip ends.
 * Local origin is the ridge centre at y=0; eaves sit at y=-height, z=+/-depth/2, x=+/-width/2.
 * The caller places/rotates the Mesh; the material supplies the tile texture.
 */
export function curvedRoofGeometry(width: number, depth: number, height: number, upturn = 0.8, nx = 18, nz = 8): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const hw = width / 2, hd = depth / 2;
  const yAt = (t: number, x: number) => -height + height * Math.pow(t, 1.35) + upturn * Math.pow(Math.abs(x) / hw, 3) * (1 - t);
  for (const sgn of [-1, 1]) {
    const base = pos.length / 3;
    for (let j = 0; j <= nz; j++) {
      const t = j / nz;
      for (let i = 0; i <= nx; i++) {
        const u = i / nx;
        const x = -hw + width * u;
        const z = sgn * hd * (1 - t);
        pos.push(x, yAt(t, x), z);
        uv.push(u * 8, t * 3);
      }
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = base + j * (nx + 1) + i, b = a + 1, c = a + (nx + 1), d = c + 1;
      if (sgn > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  }
  // hip ends: triangle from ridge end to the two eave corners
  for (const sgn of [-1, 1]) {
    const base = pos.length / 3;
    const ex = sgn * hw;
    pos.push(ex, 0, 0, ex, -height + upturn, -hd, ex, -height + upturn, hd);
    uv.push(0, 1, 0, 0, 1, 0);
    if (sgn > 0) idx.push(base, base + 1, base + 2); else idx.push(base, base + 2, base + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A curved eave fascia: a ribbon along the front/back eave following the upturned corners. */
export function curvedEaveGeometry(width: number, depth: number, height: number, upturn: number, thickness = 0.18): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const hw = width / 2, hd = depth / 2, nx = 18;
  for (const sgn of [-1, 1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= nx; i++) {
      const x = -hw + width * (i / nx);
      const y = -height + upturn * Math.pow(Math.abs(x) / hw, 3);
      pos.push(x, y, sgn * hd, x, y + thickness, sgn * hd);
      uv.push(i / nx, 0, i / nx, 1);
    }
    for (let i = 0; i < nx; i++) {
      const a = base + i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
