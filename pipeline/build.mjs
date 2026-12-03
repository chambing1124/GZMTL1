import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { optimize } from './optimize.mjs';
import { validateAsset } from './validate-asset.mjs';
import { validateStations } from './validate-station.mjs';
const project = path.resolve(import.meta.dirname, '..');
function defaultJob(raw) {
  const stem = path.basename(raw, '.glb');
  if (/^(SM_)?Train(?:_|$)/i.test(stem)) return { id: 'train', raw, kind: 'train', output: 'kit/' + raw };
  if (/^SK_/.test(stem)) return { id: stem, raw, kind: 'npc', output: 'kit/' + raw };
  if (/^[A-Z0-9]+$/.test(stem)) return { id: stem === 'XL' ? 'xl' : stem, raw, kind: 'station', station: stem, output: stem + '/' + raw };
  return { id: stem, raw, kind: 'kit', output: 'kit/' + raw };
}
async function publish(files, stage) {
  const backups = [], published = [];
  try {
    for (const [source, dest] of files) {
      await mkdir(path.dirname(dest), { recursive: true });
      if (existsSync(dest)) {
        const backup = path.join(stage, 'previous-' + backups.length);
        await rename(dest, backup);
        backups.push([backup, dest]);
      }
      await rename(source, dest);
      published.push(dest);
    }
  } catch (error) {
    for (const dest of published.reverse()) await rm(dest);
    for (const [backup, dest] of backups.reverse()) await rename(backup, dest);
    throw error;
  }
}
export async function build(projectRoot = project, args = process.argv.slice(2)) {
  const base = path.join(projectRoot, 'assets/export');
  const { values } = parseArgs({ args, options: { only: { type: 'string' }, 'skip-blender': { type: 'boolean' } } });
  const config = JSON.parse(await readFile(path.join(projectRoot,'pipeline/blender-jobs.json'), 'utf8'));
  const jobs = new Map(config.jobs.map(job => [job.id, job]));
  const rawDir = path.join(base, 'raw');
  for (const raw of existsSync(rawDir) ? await readdir(rawDir) : []) {
    if (!raw.endsWith('.glb') || config.jobs.some(job => job.raw === raw || job.inputs?.includes(raw))) continue;
    const job = defaultJob(raw);
    if (jobs.has(job.id)) throw Error('duplicate raw job ' + job.id + ': add a unique ID in blender-jobs.json');
    jobs.set(job.id, job);
  }
  const ids = values.only ? [...new Set(values.only.split(','))] : [...jobs.keys()];
  const rows = [];
  for (const id of ids) {
    const row = { id, status: 'ok', detail: '' };
    rows.push(row);
    try {
      if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw Error('invalid job ID');
      const job = jobs.get(id) || [...jobs.values()].find(entry => entry.station === id);
      if (!job) throw Error('unknown job or missing raw asset: ' + id);
      const input = path.join(base, 'raw', job.raw), output = path.join(base, job.output);
      const collision = input.replace(/\.glb$/, '.collision.json');
      let skipped = false;
      if (!values['skip-blender'] && job.script) {
        const script = path.join(projectRoot, job.script);
        if (existsSync(script)) {
          const run = spawnSync(process.env.BLENDER_BIN || config.blender, ['--background','--factory-startup','--python-exit-code','1','--python',script,'--',...(job.args ?? [])], { cwd: projectRoot, stdio: 'inherit', windowsHide: true });
          if (run.status !== 0) throw Error(run.error?.message || 'Blender exit ' + run.status);
          if (job.collisionSource) await copyFile(path.join(projectRoot, job.collisionSource), collision);
        } else { console.warn('Missing example script ' + job.script); skipped = true; }
      }
      if (!existsSync(input)) {
        if (skipped || values['skip-blender']) { row.status = 'skipped'; row.detail = 'no raw GLB: ' + job.raw; continue; }
        throw Error('missing raw asset ' + job.raw);
      }
      await mkdir(base, { recursive: true });
      const stage = await mkdtemp(path.join(base, '.build-'));
      try {
        const staged = path.join(stage, 'asset.glb');
        const report = await optimize(input, staged, { platform: job.kind === 'station' });
        const check = await validateAsset(staged, job.kind, job.station, job.ground);
        for (const warning of check.warnings) console.warn(id + ': ' + warning);
        if (!check.ok) throw Error(check.errors.join('; '));
        if (job.station) {
          const content = await validateStations({ key: job.station, exportDir: stage, contentDir: path.join(projectRoot,'data/content'), tilesDir: path.join(projectRoot,'data/tiles') });
          for (const warning of content.warnings) console.warn(warning);
          if (!content.ok) throw Error(content.errors.join('; '));
        }
        const files = [[staged, output], [staged + '.report.json', output + '.report.json']];
        if (job.collisionSource || job.requireCollision || existsSync(collision)) {
          const stagedCollision = path.join(stage, 'asset.collision.json');
          await copyFile(collision, stagedCollision);
          files.push([stagedCollision, output.replace(/\.glb$/, '.collision.json')]);
        }
        if (job.station) files.push([path.join(stage,job.station,'station.json'), path.join(path.dirname(output),'station.json')]);
        await publish(files, stage);
        row.detail = job.output + ' (' + report.outputBytes + ' bytes)';
      } finally { await rm(stage, { recursive: true, force: true }); }
    } catch (error) { row.status = 'failed'; row.detail = error.message; }
  }
  return rows;
}
if (import.meta.main) {
  try {
    const rows = await build();
    console.table(rows);
    if (rows.some(row => row.status === 'failed')) process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
