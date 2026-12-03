import { contentEditor } from './content-editor.js';
import { requireAdmin } from '../auth.js';
import { loadContent, productFor } from '../content.js';
import { transaction } from '../db.js';
import { fail, httpUrl, id, images, l10n, link, obj, price, status } from '../schema.js';
import { template } from '../views.js';
const page = template('admin');
const patchSchema = {
  ...obj({ links: obj({ cn: link, global: link }, []), price, name: l10n, desc: l10n, status, images }, []),
  minProperties: 1,
};
export function admin(app) {
  app.get('/admin', async (req, reply) => reply.type('text/html; charset=utf-8').send(page));
  app.register(
    async (api) => {
      api.addHook('onRequest', async (req, reply) => {
        reply.header('Cache-Control', 'no-store');
        requireAdmin(app, req);
      });
      contentEditor(api, app);
      api.get('/stats', async () => {
        const db = app.db;
        const counts = (sql) =>
          Object.fromEntries(
            db
              .prepare(sql)
              .all()
              .map((row) => [row.key, row.n]),
          );
        const clicks = Object.create(null);
        for (const { productId, channel, n } of db
          .prepare('SELECT productId,channel,count(*) AS n FROM clicks GROUP BY productId,channel')
          .all()) {
          (clicks[productId] ??= { cn: 0, global: 0 })[channel] = n;
        }
        return {
          visitors: db.prepare('SELECT count(*) AS n FROM visitors').get().n,
          clicks,
          orders: counts('SELECT shopId AS key,count(*) AS n FROM orders GROUP BY shopId'),
          checkins: counts('SELECT stationKey AS key,count(*) AS n FROM checkins GROUP BY stationKey'),
          events: counts('SELECT type AS key,count(*) AS n FROM events GROUP BY type'),
          since: db.prepare('SELECT appliedAt FROM schema_version WHERE version=1').get().appliedAt,
        };
      });
      api.get('/products', async () => ({
        products: [...app.content.products.keys()].map((id) => productFor(app, id, true)),
      }));
      api.patch('/products/:id', { schema: { params: obj({ id }), body: patchSchema } }, async (req) => {
        const { id } = req.params;
        if (!app.content.products.has(id)) fail(404, 'product not found');
        for (const url of Object.values(req.body.links ?? {}))
          if (url !== null && !httpUrl(url)) fail(400, 'invalid product URL');
        return transaction(app.db, () => {
          const row = app.db.prepare('SELECT patch FROM product_overrides WHERE productId=?').get(id);
          const old = row ? JSON.parse(row.patch) : {};
          const patch = { ...old, ...req.body, links: { ...old.links, ...req.body.links } };
          app.db
            .prepare(
              'INSERT INTO product_overrides VALUES(?,?) ON CONFLICT(productId) DO UPDATE SET patch=excluded.patch',
            )
            .run(id, JSON.stringify(patch));
          return productFor(app, id, true);
        });
      });
      api.post('/reload-content', async () => {
        try {
          app.content = loadContent(app.settings.contentDir);
        } catch (e) {
          app.log.warn('Content reload rejected: ' + e.message);
          fail(400, 'content validation failed');
        }
        for (const warning of app.content.warnings) app.log.warn(warning);
        return { ok: true, contentVersion: app.content.version };
      });
    },
    { prefix: '/api/v1/admin' },
  );
}
