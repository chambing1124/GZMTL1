// Copies shared project data into web/public so the static build works without the backend.
// data/content -> public/content, data/tiles -> public/tiles, textures -> public/assets/textures
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = resolve(WEB, '..');
const jobs = [
  [join(ROOT, 'data', 'content'), join(WEB, 'public', 'content')],
  [join(ROOT, 'data', 'tiles'), join(WEB, 'public', 'tiles')],
  [join(ROOT, 'textures'), join(WEB, 'public', 'assets', 'textures')],
  [join(ROOT, 'assets', 'export'), join(WEB, 'public', 'assets', 'export')],
];
let n = 0;
for (const [src, dst] of jobs) {
  if (!existsSync(src)) { console.warn(`[sync] skip missing ${src}`); continue; }
  mkdirSync(dst, { recursive: true });
  cpSync(src, dst, {
    recursive: true,
    filter: (p) => {
      // unoptimised Blender exports (assets/export/raw) never ship to the web
      if (/[\\/]export[\\/]raw([\\/]|$)/.test(p)) return false;
      if (statSync(p).isDirectory()) return true;
      const ok = /\.(json|png|jpg|jpeg|webp|ktx2|glb)$/i.test(p);
      if (ok) n++;
      return ok;
    },
  });
}
console.log(`[sync] ${n} files synced`);
