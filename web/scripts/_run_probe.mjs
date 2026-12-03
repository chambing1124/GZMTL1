import { spawn, execFileSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
const NODE = 'C:/Program Files/nodejs/node.exe';
const WEB = 'C:/Users/18312/GZL1_Project/web';
const probe = process.argv[2];
const up = async () => { try { const r = await fetch('http://localhost:5173/', { signal: AbortSignal.timeout(1500) }); return r.ok; } catch { return false; } };
let vite = null;
if (!(await up())) {
  vite = spawn(NODE, ['node_modules/vite/bin/vite.js', '--port', '5173', '--strictPort'], { cwd: WEB, stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 40; i++) { await wait(500); if (await up()) break; }
}
if (!(await up())) { console.error('vite failed to start'); process.exit(2); }
let code = 0;
try { execFileSync(NODE, [probe], { cwd: WEB, stdio: 'inherit', timeout: 240000 }); }
catch (e) { code = e.status ?? 1; }
finally { if (vite) { try { spawn('taskkill', ['/PID', String(vite.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} } }
process.exit(code);
