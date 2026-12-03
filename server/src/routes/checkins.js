import { randomInt, randomUUID } from 'node:crypto';
import { existsSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { verifyVisit, visitor } from '../auth.js';
import { stationFor } from '../content.js';
import { transaction } from '../db.js';
import { checkinId, fail, id, key, num, obj, str } from '../schema.js';

const alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const newCode = () => Array.from({ length: 10 }, () => alphabet[randomInt(62)]).join('');
export function stamp(app, row) {
  const { id, serial, stationKey, spotId, createdAt, shareCode, cardUrl } = row;
  return {
    id,
    serial,
    stationKey,
    spotId,
    createdAt,
    shareCode,
    shareUrl: app.settings.publicBaseUrl + '/s/' + shareCode,
    cardUrl,
  };
}
function createCheckin(app, visitorId, stationKey, spotId) {
  const db = app.db;
  return transaction(db, () => {
    const existing = db
      .prepare('SELECT * FROM checkins WHERE visitorId=? AND spotId=?')
      .get(visitorId, spotId);
    if (existing) return { ...stamp(app, existing), created: false };
    const { lastSerial } = db
      .prepare(
        'INSERT INTO station_serials VALUES(?,1) ON CONFLICT(stationKey) DO UPDATE SET lastSerial=lastSerial+1 RETURNING lastSerial',
      )
      .get(stationKey);
    const serial = 'L1-' + stationKey + '-' + String(lastSerial).padStart(6, '0');
    let shareCode = newCode();
    const lookup = db.prepare('SELECT 1 FROM checkins WHERE shareCode=?');
    while (lookup.get(shareCode)) shareCode = newCode();
    const row = db
      .prepare(
        'INSERT INTO checkins(id,visitorId,stationKey,spotId,serial,createdAt,shareCode) VALUES(?,?,?,?,?,?,?) RETURNING *',
      )
      .get(
        'c_' + randomUUID(),
        visitorId,
        stationKey,
        spotId,
        serial,
        new Date(app.settings.now()).toISOString(),
        shareCode,
      );
    return { ...stamp(app, row), created: true };
  });
}
const formats = {
  'image/jpeg': { ext: 'jpg', matches: (b) => b.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) },
  'image/png': {
    ext: 'png',
    matches: (b) => b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
  },
  'image/webp': {
    ext: 'webp',
    matches: (b) =>
      b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
  },
};
function cardFormat(req) {
  return formats[req.headers['content-type']?.split(';')[0].trim().toLowerCase()];
}
export function checkins(app) {
  const dir = path.join(app.settings.varDir, 'cards');
  app.post(
    '/api/v1/checkins',
    {
      config: { rateGroup: 'checkins' },
      schema: {
        body: obj({ stationKey: key, spotId: id, visitToken: str, position: obj({ x: num, y: num }) }),
      },
    },
    async (req, reply) => {
      const user = visitor(app, req);
      const { stationKey, spotId, visitToken, position } = req.body;
      const spot = stationFor(app, stationKey).checkinSpots.find((s) => s.id === spotId);
      if (!spot) fail(404, 'checkin spot not found');
      verifyVisit(app.settings, visitToken, user.visitorId, stationKey);
      if (Math.hypot(position.x - spot.x, position.y - spot.y) > spot.radius)
        fail(400, 'position outside checkin radius');
      const result = createCheckin(app, user.visitorId, stationKey, spotId);
      return reply.code(result.created ? 201 : 200).send(result);
    },
  );
  app.register(async (uploads) => {
    uploads.addContentTypeParser(Object.keys(formats), { parseAs: 'buffer' }, (req, body, done) =>
      done(null, body),
    );
    uploads.put(
      '/api/v1/checkins/:id/card',
      {
        bodyLimit: 2 * 1024 * 1024,
        config: { rateGroup: 'card' },
        schema: { params: obj({ id: checkinId }), body: { type: 'object' } },
        onRequest: async (req) => {
          visitor(app, req);
          if (!Object.hasOwn(formats, req.headers['content-type']?.split(';')[0].trim().toLowerCase()))
            fail(415, 'unsupported card format');
        },
      },
      async (req) => {
        const user = visitor(app, req);
        const row = app.db.prepare('SELECT visitorId,cardUrl FROM checkins WHERE id=?').get(req.params.id);
        if (!row) fail(404, 'checkin not found');
        if (row.visitorId !== user.visitorId) fail(403, 'card belongs to another visitor');
        const format = cardFormat(req);
        if (!format.matches(req.body)) fail(415, 'card signature does not match content type');
        const name = req.params.id + '.' + format.ext;
        const cardUrl = '/cards/' + name;
        const temp = path.join(dir, randomUUID() + '.tmp');
        try {
          writeFileSync(temp, req.body, { flag: 'wx' });
          transaction(app.db, () => {
            app.db.prepare('UPDATE checkins SET cardUrl=? WHERE id=?').run(cardUrl, req.params.id);
            renameSync(temp, path.join(dir, name));
          });
        } finally {
          rmSync(temp, { force: true });
        }
        if (row.cardUrl && row.cardUrl !== cardUrl)
          rmSync(path.join(dir, path.basename(row.cardUrl)), { force: true });
        return { cardUrl };
      },
    );
  });
  app.get(
    '/cards/:file',
    { schema: { params: obj({ file: { ...str, pattern: '^c_[0-9a-f-]{36}\\.(jpg|png|webp)$' } }) } },
    async (req, reply) => {
      const name = req.params.file;
      const current = app.db.prepare('SELECT cardUrl FROM checkins WHERE id=?').get(name.split('.')[0]);
      if (current?.cardUrl !== '/cards/' + name || !existsSync(path.join(dir, name)))
        fail(404, 'card not found');
      return reply.sendFile(name, dir, { maxAge: 86400000 });
    },
  );
}
