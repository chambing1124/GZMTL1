import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
const dir = "C:\\Users\\18312\\GZL1_Project";
const log = dir + '\\.tmp_push.log';
appendFileSync(log, '\n--- loop start ' + new Date().toISOString() + ' ---\n');
let ok = false;
for (let i = 1; i <= 20 && !ok; i++) {
  const t0 = Date.now();
  const r = spawnSync('git', ['-c', 'http.version=HTTP/1.1', '-c', 'http.postBuffer=104857600',
    'push', '-f', '-u', 'origin', 'main', '--progress'], {
    cwd: dir, encoding: 'utf8', timeout: 90000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'auto' },
  });
  const txt = ((r.stdout ?? '') + (r.stderr ?? '')).replace(/\s+/g, ' ').slice(-160);
  appendFileSync(log, 'attempt ' + i + ' code=' + r.status + ' ' + (Date.now()-t0) + 'ms :: ' + txt + '\n');
  if (r.status === 0) { ok = true; appendFileSync(log, 'PUSH_OK\n'); }
  else await new Promise(res => setTimeout(res, 3000));
}
appendFileSync(log, ok ? 'DONE: success\n' : 'DONE: failed after retries\n');
