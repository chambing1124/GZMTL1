import { visitor } from '../auth.js';
import { expandShop, explorable, productFor } from '../content.js';
import { choice, fail, httpUrl, id, key, obj, visitorId } from '../schema.js';
import { template } from '../views.js';
const unavailable = template('go-unavailable');
export function commerce(app) {
  app.get('/api/v1/shops', { schema: { querystring: obj({ station: key }, []) } }, async (req) => {
    const stations = explorable(app.content).filter((s) => !req.query.station || s.key === req.query.station);
    return {
      shops: stations.flatMap((s) =>
        app.content.stations.get(s.key).shops.map((shop) => expandShop(app, shop)),
      ),
    };
  });
  app.get('/api/v1/products/:id', { schema: { params: obj({ id }) } }, async (req) => {
    const product = productFor(app, req.params.id);
    if (!product) fail(404, 'product not found');
    return product;
  });
  app.get(
    '/go/:productId',
    {
      schema: {
        params: obj({ productId: id }),
        querystring: {
          ...obj({ ch: choice('cn', 'global'), src: choice('scene', 'modal', 'share'), v: visitorId }, []),
          additionalProperties: true,
        },
      },
    },
    async (req, reply) => {
      const { productId } = req.params;
      const product = productFor(app, productId, true);
      if (!product || product.status === 'hidden') fail(404, 'product not found');
      const { ch = 'cn', src = 'scene', v } = req.query;
      const user =
        visitor(app, req, false) ??
        (v && app.db.prepare('SELECT visitorId FROM visitors WHERE visitorId=?').get(v));
      const link = product.links[ch];
      if (link !== null && !httpUrl(link)) fail(400, 'invalid stored product URL');
      app.db
        .prepare('INSERT INTO clicks VALUES(?,?,?,?,?)')
        .run(productId, user?.visitorId ?? null, ch, src, new Date(app.settings.now()).toISOString());
      reply.header('Cache-Control', 'no-store');
      if (!link) return reply.type('text/html; charset=utf-8').send(unavailable);
      const target = new URL(link);
      const utm = {
        utm_source: 'gzl1',
        utm_medium: 'virtual_tour',
        utm_campaign: app.content.shopStations.get(product.shopId),
        utm_content: productId,
      };
      for (const [name, value] of Object.entries(utm))
        if (!target.searchParams.has(name)) target.searchParams.set(name, value);
      return reply.redirect(target.href, 302);
    },
  );
}
