import * as THREE from 'three';
import { swallow } from './log';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export type ProgressFn = (fraction: number) => void;

/**
 * 把以 '/' 开头的资源路径解析为「相对当前部署根」的路径。
 * GitHub Pages 部署在 /<repo>/ 子路径下时，绝对路径 '/models/x.glb' 会 404。
 */
const BASE_URL = ((import.meta as any).env?.BASE_URL as string | undefined) ?? '/';
export function assetUrl(url: string): string {
  if (!url || /^(https?:|data:|blob:)/.test(url) || !url.startsWith('/')) return url;
  const base = BASE_URL.replace(/\/$/, '');
  return base + '/' + url.replace(/^\/+/, '');
}

/** Cached loaders for GLB / textures / JSON with a shared loading manager. */
export class Assets {
  readonly manager = new THREE.LoadingManager();
  private gltfLoader: GLTFLoader;
  private texLoader: THREE.TextureLoader;
  private gltfCache = new Map<string, Promise<GLTF>>();
  private texCache = new Map<string, Promise<THREE.Texture>>();
  private jsonCache = new Map<string, Promise<unknown>>();
  anisotropy = 4;

  constructor() {
    this.gltfLoader = new GLTFLoader(this.manager);
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);
    this.texLoader = new THREE.TextureLoader(this.manager);
  }

  gltf(rawUrl: string, onProgress?: ProgressFn): Promise<GLTF> {
    const url = assetUrl(rawUrl);
    let p = this.gltfCache.get(url);
    if (!p) {
      p = new Promise<GLTF>((resolve, reject) =>
        this.gltfLoader.load(
          url,
          (g) => {
            // clones share these with the cache: disposeObject must leave them alone (see markShared)
            markShared(g.scene);
            resolve(g);
          },
          (e) => onProgress && e.total && onProgress(e.loaded / e.total),
          (err) => {
            this.gltfCache.delete(url);
            reject(err);
          },
        ),
      );
      this.gltfCache.set(url, p);
    }
    return p;
  }

  /** Probe whether a static asset exists (HEAD request), without caching failures. */
  async exists(url: string): Promise<boolean> {
    try {
      const r = await fetch(assetUrl(url), { method: 'HEAD' });
      const ct = r.headers.get('content-type') || '';
      return r.ok && !ct.includes('text/html');
    } catch (e) {
      swallow('assets.exists', e);
      return false;
    }
  }

  texture(
    url: string,
    opts: { srgb?: boolean; repeat?: [number, number]; wrap?: boolean; flipY?: boolean } = {},
  ): Promise<THREE.Texture> {
    const key = url + JSON.stringify(opts);
    url = assetUrl(url);
    let p = this.texCache.get(key);
    if (!p) {
      p = new Promise<THREE.Texture>((resolve, reject) =>
        this.texLoader.load(
          url,
          (tex) => {
            tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
            tex.anisotropy = this.anisotropy;
            if (opts.flipY !== undefined) tex.flipY = opts.flipY;
            if (opts.wrap !== false) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
            if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
            resolve(tex);
          },
          undefined,
          (err) => {
            this.texCache.delete(key);
            reject(err);
          },
        ),
      );
      this.texCache.set(key, p);
    }
    return p;
  }

  json<T>(rawUrl: string): Promise<T> {
    const url = assetUrl(rawUrl);
    let p = this.jsonCache.get(url) as Promise<T> | undefined;
    if (!p) {
      p = fetch(url).then((r) => {
        if (!r.ok) throw new Error(`${r.status} ${url}`);
        return r.json() as Promise<T>;
      });
      p.catch(() => this.jsonCache.delete(url));
      this.jsonCache.set(url, p);
    }
    return p;
  }
}

/**
 * Flag geometries, materials and textures of a cached asset as shared, so disposing one scene that uses a
 * clone does not free GPU resources another live (or prepared) scene is drawing with.
 */
export function markShared(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) (m.geometry.userData as any).shared = true;
    const mm = m.material as THREE.Material | THREE.Material[] | undefined;
    if (!mm) return;
    for (const x of Array.isArray(mm) ? mm : [mm]) {
      (x.userData as any).shared = true;
      for (const v of Object.values(x)) if (v instanceof THREE.Texture) (v.userData as any).shared = true;
    }
  });
}

/** Dispose all GPU resources under a root object (shared ones excepted, see markShared). */
export function disposeObject(root: THREE.Object3D) {
  const mats = new Set<THREE.Material>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry && !(m.geometry.userData as any).shared) m.geometry.dispose();
    const mm = m.material as THREE.Material | THREE.Material[] | undefined;
    if (mm) (Array.isArray(mm) ? mm : [mm]).forEach((x) => mats.add(x));
  });
  for (const m of mats) {
    if ((m.userData as any).shared) continue;
    for (const v of Object.values(m)) if (v instanceof THREE.Texture && !(v.userData as any).shared) v.dispose();
    m.dispose();
  }
}
