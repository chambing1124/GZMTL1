import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const root = path.resolve(import.meta.dirname, '../..');
const serverDir = path.join(root, 'server');
const webDir = path.join(root, 'web');
const { values: { dev } } = parseArgs({ options: { dev: { type: 'boolean' } } });
function npm(cwd, args, quiet = false) {
  // cmd only interprets the fixed npm subcommands below. Paths go through cwd.
  const windows = process.platform === 'win32';
  const run = spawnSync(windows ? 'cmd.exe' : 'npm', windows ? ['/d', '/c', 'npm.cmd', ...args] : args,
    { cwd, stdio: quiet ? 'ignore' : 'inherit', windowsHide: true });
  if (run.error) throw run.error;
  if (!quiet && run.status !== 0) throw Error(`npm ${args.join(' ')} failed in ${cwd}`);
  return run.status === 0;
}
for (const name of ['server', 'web', 'pipeline']) {
  const cwd = path.join(root, name);
  if (!existsSync(path.join(cwd, 'node_modules/.package-lock.json')) || !npm(cwd, ['ls', '--depth=0', '--include=dev'], true)) {
    npm(cwd, ['ci', '--include=dev']);
  }
}
npm(webDir, ['run', dev ? 'sync' : 'build']);

const envFile = path.join(serverDir, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
process.env.NODE_ENV = dev ? 'development' : 'production';
const port = Number(process.env.PORT || 8787);
const backend = `http://localhost:${port}`;
const vitePort = Number(process.env.GZL1_VITE_PORT || 5173);
const frontend = dev ? `http://localhost:${vitePort}` : backend;
const adminToken = process.env.ADMIN_TOKEN || randomBytes(32).toString('base64url');
const { buildApp } = await import('../src/app.js');
const app = await buildApp({ adminToken, publicBaseUrl: process.env.PUBLIC_BASE_URL || frontend, webDist: '../web/dist' });
let vite;
try {
  await app.listen({ port, host: '0.0.0.0' });
  if (dev) {
    process.env.GZL1_BACKEND = backend;
    const require = createRequire(path.join(webDir, 'package.json'));
    const { createServer } = await import(pathToFileURL(require.resolve('vite')));
    vite = await createServer({ root: webDir, mode: 'development', server: { port: vitePort, strictPort: true } });
    await vite.listen();
  }
  if (!process.env.ADMIN_TOKEN) console.log(`ADMIN_TOKEN=${adminToken}`);
  console.log(`Open ${frontend}/\nAdmin ${backend}/admin`);
  // Both listeners live in this process, including when Git Bash closes the terminal.
  await new Promise(resolve => {
    process.once('SIGINT', resolve);
    process.once('SIGTERM', resolve);
  });
} finally {
  try { await vite?.close(); } finally { await app.close(); }
}
