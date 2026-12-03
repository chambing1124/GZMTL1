import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { loadContent } from '../content.js';
import { choice, fail, key, obj, str } from '../schema.js';

const params = obj({ type: choice('stations', 'npcs'), key });
const documentSchema = { params, body: { type: 'object', additionalProperties: true } };
const readJson = file => JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, ''));
export function contentEditor(api, app) {
  const dir = app.settings.contentDir;
  const history = path.join(dir, '.history');
  const documentPath = ({ type, key }) => path.join(dir, type, key + '.json');
  function list({ type, key }) {
    if (!existsSync(history)) return [];
    const prefix = type + '-' + key + '-';
    return readdirSync(history).filter(file => file.startsWith(prefix) &&
      /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z\.json$/.test(file.slice(prefix.length))).sort().reverse();
  }
  function publish(target, value, reply, preview = false) {
    const replacement = { ...target, value };
    function validate() {
      try { return loadContent(dir, { replacement }); }
      catch (error) {
        if (error.code && error.code !== 'ENOENT') throw error;
        reply.code(400).send({ error: { code: 'bad_request', message: 'content validation failed' }, errors: [error.message] });
        return null;
      }
    }
    const draft = validate();
    if (!draft) return reply;
    if (preview) return { ok: true, warnings: draft.warnings };
    const file = documentPath(target);
    mkdirSync(path.dirname(file), { recursive: true });
    const temp = path.join(path.dirname(file), '.' + randomUUID() + '.tmp');
    let backup;
    try {
      writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
      replacement.mtimeNs = statSync(temp, { bigint: true }).mtimeNs;
      const snapshot = validate();
      if (!snapshot) return reply;
      if (existsSync(file)) {
        mkdirSync(history, { recursive: true });
        const latest = list(target)[0];
        const previousTime = latest && Date.parse(latest.slice(-29, -5).replace(/T(\d\d)-(\d\d)-(\d\d)/, 'T$1:$2:$3'));
        let time = Math.max(app.settings.now(), (previousTime || 0) + 1);
        let candidate;
        do {
          const stamp = new Date(time++).toISOString().replaceAll(':', '-');
          candidate = path.join(history, target.type + '-' + target.key + '-' + stamp + '.json');
        } while (existsSync(candidate));
        writeFileSync(candidate, readFileSync(file), { flag: 'wx' });
        backup = candidate;
      }
      try { renameSync(temp, file); }
      catch (error) { if (backup) rmSync(backup); throw error; }
      app.content = snapshot;
    } finally { rmSync(temp, { force: true }); }
    for (const name of list(target).slice(20)) rmSync(path.join(history, name));
    return { ok: true, contentVersion: app.content.version, warnings: app.content.warnings };
  }
  api.get('/content', async () => ({ stations: readJson(path.join(dir, 'line.json')).stations.filter(s => s.explorable).map(s => s.key) }));
  api.get('/content/:type/:key', { schema: { params } }, async ({ params }) => {
    const file = documentPath(params);
    if (existsSync(file)) return readJson(file);
    if (params.type === 'npcs' && existsSync(documentPath({ ...params, type: 'stations' }))) return { stationKey: params.key, npcs: [] };
    fail(404, 'content file not found');
  });
  api.post('/content/:type/:key/validate', { schema: documentSchema }, async (req, reply) => publish(req.params, req.body, reply, true));
  api.put('/content/:type/:key', { schema: documentSchema }, async (req, reply) => publish(req.params, req.body, reply));
  api.get('/content/history/:type/:key', { schema: { params } }, async req => ({ files: list(req.params) }));
  api.post('/content/history/:type/:key/restore', { schema: { params, body: obj({ file: str }) } }, async (req, reply) => {
    if (!list(req.params).includes(req.body.file)) fail(404, 'backup not found');
    return publish(req.params, readJson(path.join(history, req.body.file)), reply);
  });
}
