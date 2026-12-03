import { randomBytes, randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const serverDir = path.resolve(import.meta.dirname, '..');
function persistedSecret(dir) {
  const target = path.join(dir, 'secret');
  try {
    return readFileSync(target, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const temp = path.join(dir, '.secret-' + randomUUID());
  writeFileSync(temp, randomBytes(32).toString('base64url'), { flag: 'wx', mode: 0o600 });
  try {
    linkSync(temp, target);
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  } finally {
    unlinkSync(temp);
  }
  return readFileSync(target, 'utf8');
}

/** Resolve relative content and frontend paths against server/, independent of cwd. */
export function config(opts = {}) {
  const env = process.env;
  const varDir = path.resolve(opts.varDir ?? path.join(serverDir, 'var'));
  mkdirSync(path.join(varDir, 'cards'), { recursive: true });
  const base = new URL(opts.publicBaseUrl ?? (env.PUBLIC_BASE_URL || 'http://localhost:5173'));
  if (
    !['https:', 'http:'].includes(base.protocol) ||
    base.search ||
    base.hash ||
    base.username ||
    base.password
  )
    throw Error('Invalid PUBLIC_BASE_URL');
  const secret = (opts.tokenSecret ?? env.TOKEN_SECRET) || persistedSecret(varDir);
  if (!secret.trim()) throw Error('Empty token secret');
  return {
    varDir,
    tokenSecret: secret,
    adminToken: opts.adminToken ?? env.ADMIN_TOKEN,
    publicBaseUrl: base.href.replace(/\/$/, ''),
    port: Number(opts.port ?? (env.PORT || 8787)),
    contentDir: path.resolve(serverDir, opts.contentDir ?? (env.CONTENT_DIR || '../data/content')),
    webDist: path.resolve(serverDir, opts.webDist ?? (env.WEB_DIST || '../web/dist')),
    corsOrigins: (opts.corsOrigins ?? (env.CORS_ORIGINS || 'http://localhost:5173'))
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    now: opts.now ?? Date.now,
  };
}
