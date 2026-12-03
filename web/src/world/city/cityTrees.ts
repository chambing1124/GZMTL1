import * as THREE from 'three';

/**
 * Street vegetation from the Blender district GLB (collections tree_close / tree_billboard).
 *
 * - tree_close: lobed low-poly street trees (3 variants, smooth shading, vertex pigment). Within
 *   NEAR metres of the camera they draw as meshes; further out the same instance becomes a card tree.
 * - tree_billboard: crossed alpha cards + a separate trunk cylinder, for parks, gardens and every
 *   mid/far tree. The cards yaw about their own vertical axis to face the camera (the shadow pass
 *   faces them to the sun, so they cast a full crown shadow).
 *
 * All trees are instanced: per frame this is at most 3 close meshes + 2 card meshes + 2 trunks,
 * however many trees the district has. LOD is re-sorted only after the camera moves RESORT metres.
 */
export const TREE_LOD = {
  /** close-mesh radius in metres (beyond it a street tree is drawn as a card) */
  near: 75,
  /** hysteresis so a tree on the boundary does not flicker */
  band: 6,
  /** camera travel before the near/far split is recomputed */
  resort: 3,
  /** card tree scale relative to a close tree at the same spot (close crown ~6.5 m tall, card ~7.35 m) */
  cardMatch: 0.9,
};

const BB_COMMON = /* glsl */ `
mat4 bbModel() {
#ifdef USE_INSTANCING
  return modelMatrix * instanceMatrix;
#else
  return modelMatrix;
#endif
}
// world position of a card vertex: local x -> camera-right, y -> up, z -> towards the camera
vec3 bbPlace(vec3 p, out vec3 fwd) {
  mat4 m = bbModel();
  vec3 o = m[3].xyz;
  vec3 s = vec3(length(m[0].xyz), length(m[1].xyz), length(m[2].xyz));
  vec3 d = cameraPosition - o; d.y = 0.0;
  float l = length(d);
  fwd = l > 1e-4 ? d / l : vec3(0.0, 0.0, 1.0);
  vec3 right = vec3(fwd.z, 0.0, -fwd.x);
  p *= s;
  return o + right * p.x + vec3(0.0, p.y, 0.0) + fwd * p.z;
}`;

const PLACE = /* glsl */ `
  vec3 bbFwd; vec3 bbPos = bbPlace(transformed, bbFwd);
  vec4 mvPosition = viewMatrix * vec4(bbPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;`;

/** Patch a standard (or depth) material so instanced quads yaw to the camera. */
export function asBillboard<M extends THREE.Material>(m: M, lit: boolean): M {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + BB_COMMON)
      .replace('#include <project_vertex>', PLACE)
      .replace(
        '#include <worldpos_vertex>',
        `#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
          vec4 worldPosition = vec4(bbPos, 1.0);
        #endif`,
      );
    if (lit)
      // a rounded crown normal from the card UV: lit from the top, wrapping round the sides
      sh.vertexShader = sh.vertexShader.replace(
        '#include <defaultnormal_vertex>',
        `vec3 nFwd; bbPlace(position, nFwd);
        vec3 nRight = vec3(nFwd.z, 0.0, -nFwd.x);
        vec3 bbN = normalize(nFwd * 0.75 + nRight * (uv.x / 0.9 - 0.5) * 1.2 + vec3(0.0, 0.45 + (uv.y - 0.4) * 0.9, 0.0));
        vec3 transformedNormal = normalize((viewMatrix * vec4(bbN, 0.0)).xyz);`,
      );
  };
  m.customProgramCacheKey = () => 'gzl1-billboard-' + (lit ? 'lit' : 'depth');
  return m;
}

interface Proto {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}
interface Placed {
  proto: Proto[];
  matrix: THREE.Matrix4;
  pos: THREE.Vector3;
  color: THREE.Color;
}

/** Collect every GPU instance under a layer root as (prototype primitives, world matrix). */
function harvest(root: THREE.Object3D | undefined) {
  const out = new Map<string, { proto: Proto[]; matrices: THREE.Matrix4[] }>();
  if (!root) return out;
  root.updateMatrixWorld(true);
  const m = new THREE.Matrix4();
  // a multi-primitive node arrives as a Group of InstancedMeshes; key the prototype by node
  const nodes = new Map<THREE.Object3D, THREE.InstancedMesh[]>();
  root.traverse((o) => {
    if (!(o as THREE.InstancedMesh).isInstancedMesh) return;
    const im = o as THREE.InstancedMesh;
    const node = im.parent && im.parent !== root && !(im.parent as THREE.InstancedMesh).isInstancedMesh && im.parent.children.every((c) => (c as THREE.InstancedMesh).isInstancedMesh) && im.parent.children.length > 1 ? im.parent : im;
    nodes.set(node, [...(nodes.get(node) ?? []), im]);
  });
  for (const [, meshes] of nodes) {
    const key = meshes.map((x) => x.geometry.uuid).join('+');
    let e = out.get(key);
    if (!e) out.set(key, (e = { proto: meshes.map((x) => ({ geometry: x.geometry, material: x.material as THREE.Material })), matrices: [] }));
    const first = meshes[0];
    for (let i = 0; i < first.count; i++) {
      first.getMatrixAt(i, m);
      e.matrices.push(first.matrixWorld.clone().multiply(m));
    }
    for (const x of meshes) x.removeFromParent();
  }
  return out;
}

export class CityTrees {
  readonly group = new THREE.Group();
  private close: { placed: Placed[]; meshes: THREE.InstancedMesh[] }[] = [];
  private cards: THREE.InstancedMesh[] = [];
  private staticCards: Placed[] = [];
  private farStreet: Placed[] = [];
  private last = new THREE.Vector3(1e9, 0, 0);
  private isNear = new Map<Placed, boolean>();

  /** closeRoot / cardRoot: the GLB layer empties (their GPU instances are moved into this group). */
  constructor(closeRoot: THREE.Object3D | undefined, cardRoot: THREE.Object3D | undefined, private readonly card: Proto[] | null = null) {
    this.group.name = 'Trees (instanced, LOD)';
    const rng = (i: number) => ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
    let k = 0;
    const tint = (i: number) => new THREE.Color(1, 1, 1).multiplyScalar(0.88 + 0.22 * rng(i));
    const cardSets = harvest(cardRoot);
    const cardProto = [...cardSets.values()][0]?.proto ?? card;
    this.card = cardProto ?? null;
    for (const set of cardSets.values())
      for (const matrix of set.matrices) this.staticCards.push({ proto: set.proto, matrix, pos: new THREE.Vector3().setFromMatrixPosition(matrix), color: tint(k++) });
    for (const set of harvest(closeRoot).values()) {
      const placed = set.matrices.map((matrix) => ({ proto: set.proto, matrix, pos: new THREE.Vector3().setFromMatrixPosition(matrix), color: tint(k++) }));
      const meshes = set.proto.map((p) => {
        const mesh = new THREE.InstancedMesh(p.geometry, p.material, placed.length);
        mesh.name = 'tree_close ' + p.geometry.name;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false; // instances are re-packed around the camera every resort
        mesh.count = 0;
        this.group.add(mesh);
        return mesh;
      });
      this.close.push({ placed, meshes });
    }
    if (this.card) {
      const total = this.staticCards.length + this.close.reduce((n, c) => n + c.placed.length, 0);
      this.cards = this.card.map((p) => {
        const mesh = new THREE.InstancedMesh(p.geometry, p.material, Math.max(1, total));
        mesh.name = 'tree_billboard ' + p.geometry.name;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.count = 0;
        const mat = p.material as THREE.MeshStandardMaterial;
        if (mat.alphaTest > 0 || mat.map) {
          mesh.customDepthMaterial = asBillboard(new THREE.MeshDepthMaterial(), false);
        }
        this.group.add(mesh);
        return mesh;
      });
    }
  }

  /** card prototype (cards + trunk) for the regional tree field */
  get cardPrototype() {
    return this.card;
  }

  update(camera: THREE.Vector3, force = false) {
    if (!force && camera.distanceToSquared(this.last) < TREE_LOD.resort ** 2) return;
    this.last.copy(camera);
    const near2 = (TREE_LOD.near - TREE_LOD.band) ** 2, far2 = (TREE_LOD.near + TREE_LOD.band) ** 2;
    this.farStreet.length = 0;
    const scaled = new THREE.Matrix4(), s = new THREE.Matrix4().makeScale(TREE_LOD.cardMatch, TREE_LOD.cardMatch, TREE_LOD.cardMatch);
    for (const c of this.close) {
      let n = 0;
      for (const p of c.placed) {
        const d2 = p.pos.distanceToSquared(camera);
        const prev = this.isNear.get(p) ?? d2 < near2;
        const near = prev ? d2 < far2 : d2 < near2;
        this.isNear.set(p, near);
        if (near) {
          for (const mesh of c.meshes) {
            mesh.setMatrixAt(n, p.matrix);
            mesh.setColorAt(n, p.color);
          }
          n++;
        } else this.farStreet.push(p);
      }
      for (const mesh of c.meshes) {
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
    let n = 0;
    for (const p of this.staticCards) {
      for (const mesh of this.cards) {
        mesh.setMatrixAt(n, p.matrix);
        mesh.setColorAt(n, p.color);
      }
      n++;
    }
    for (const p of this.farStreet) {
      scaled.multiplyMatrices(p.matrix, s);
      for (const mesh of this.cards) {
        mesh.setMatrixAt(n, scaled);
        mesh.setColorAt(n, p.color);
      }
      n++;
    }
    for (const mesh of this.cards) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    for (const o of this.group.children) (o as THREE.InstancedMesh).dispose();
  }
}
