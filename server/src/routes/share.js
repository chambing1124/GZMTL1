import { fileURLToPath } from 'node:url';
import { render, template } from '../views.js';
import { obj, str } from '../schema.js';
const page = template('share');
const missing =
  '<!doctype html><html lang="zh"><meta charset="utf-8"><title>分享不存在 / Share not found</title><h1>分享不存在 / Share not found</h1></html>';
export function share(app) {
  app.get('/share-default.jpg', async (req, reply) =>
    reply.sendFile('share-default.jpg', fileURLToPath(new URL('../views/', import.meta.url))),
  );
  app.get(
    '/s/:shareCode',
    {
      attachValidation: true,
      schema: { params: obj({ shareCode: { ...str, pattern: '^[A-Za-z0-9]{10}$' } }) },
    },
    async (req, reply) => {
      const row =
        !req.validationError &&
        app.db
          .prepare(
            'SELECT c.*,v.lang,v.nickname FROM checkins c JOIN visitors v USING(visitorId) WHERE shareCode=?',
          )
          .get(req.params.shareCode);
      reply.type('text/html; charset=utf-8');
      if (!row) return reply.code(404).send(missing);
      const station = app.content.stations.get(row.stationKey)?.name[row.lang] ?? row.stationKey;
      const en = row.lang === 'en';
      const title = en
        ? 'I checked in at ' + station + ' on Guangzhou Metro Line 1'
        : '我在广州地铁1号线·' + station + '打卡';
      const description = [row.nickname, station, row.serial].filter(Boolean).join(' · ');
      const base = app.settings.publicBaseUrl;
      return render(page, {
        lang: row.lang,
        station,
        title,
        description,
        serial: row.serial,
        image: base + (row.cardUrl ?? '/share-default.jpg'),
        url: base + '/s/' + row.shareCode,
        explore: base + '/?station=' + encodeURIComponent(row.stationKey) + '&from=share',
        button: en ? 'Start exploring' : '进入漫游',
      });
    },
  );
}
