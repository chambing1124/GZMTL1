import { randomUUID } from 'node:crypto';
import { visitor } from '../auth.js';
import { productFor } from '../content.js';
import { transaction } from '../db.js';
import { arr, fail, id, obj, str } from '../schema.js';

const body = obj({
  shopId: id,
  items: { ...arr(obj({ productId: id, qty: { type: 'integer', minimum: 1, maximum: 20 } })), minItems: 1, maxItems: 30 },
  note: { ...str, maxLength: 120 },
}, ['shopId', 'items']);
const message = { zh: '这是演示订单，不会真实下单或扣款。', en: 'This is a demo order. Nothing is charged or delivered.' };

// Add the decimal catalog amounts at a common scale before converting the total to JSON.
function totalPrice(items) {
  const currency = items[0].unitPrice.currency;
  const terms = items.map(({ unitPrice, qty }) => {
    if (unitPrice.currency !== currency) fail(400, 'order items must use one currency');
    const [mantissa, exponent = 0] = String(unitPrice.amount).split('e');
    const [whole, fraction = ''] = mantissa.split('.');
    return { digits: BigInt(whole + fraction) * BigInt(qty), scale: fraction.length - Number(exponent) };
  });
  const scale = Math.max(...terms.map(term => term.scale));
  const digits = terms.reduce((sum, term) => sum + term.digits * 10n ** BigInt(scale - term.scale), 0n);
  const amount = Number(String(digits) + 'e' + String(-scale));
  if (!Number.isFinite(amount)) fail(400, 'total is too large');
  return { amount, currency };
}

export function orders(app) {
  app.post('/api/v1/orders', { config: { rateGroup: 'orders' }, schema: { body } }, async (req, reply) => {
    const user = visitor(app, req, false);
    const { shopId, note } = req.body;
    const station = app.content.stations.get(app.content.shopStations.get(shopId));
    const shop = station?.shops.find(s => s.id === shopId);
    if (!shop) fail(404, 'shop not found');
    const order = transaction(app.db, () => {
      const items = req.body.items.map(({ productId, qty }) => {
        const product = productFor(app, productId);
        if (!product || product.shopId !== shopId || !shop.products.includes(productId)) fail(400, 'product unavailable in this shop');
        if (shop.kind === 'restaurant' && product.kind !== 'dish') fail(400, 'restaurant accepts dishes only');
        return { productId, name: product.name, qty, unitPrice: product.price };
      });
      const total = totalPrice(items);
      const createdAt = new Date(app.settings.now()).toISOString();
      const day = createdAt.slice(0, 10).replaceAll('-', '');
      const { lastSerial } = app.db.prepare(
        'INSERT INTO order_serials VALUES(?,1) ON CONFLICT(day) DO UPDATE SET lastSerial=lastSerial+1 RETURNING lastSerial'
      ).get(day);
      const id = 'o_' + randomUUID();
      const orderNo = 'GZL1-' + day + '-' + String(lastSerial).padStart(4, '0');
      const snapshot = { id, orderNo, shopId, items, total, status: 'demo_placed', createdAt, message };
      app.db.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?)').run(id, orderNo, user?.visitorId ?? null, shopId, note ?? null, JSON.stringify(snapshot));
      return snapshot;
    });
    return reply.code(201).send(order);
  });
  app.get('/api/v1/orders/:id', { schema: { params: obj({ id: str }) } }, async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    let user;
    try { user = visitor(app, req); } catch (error) {
      if (error.statusCode !== 401) throw error;
      fail(404, 'order not found');
    }
    const row = app.db.prepare('SELECT snapshot FROM orders WHERE id=? AND visitorId=?').get(req.params.id, user.visitorId);
    if (!row) fail(404, 'order not found');
    return JSON.parse(row.snapshot);
  });
}
