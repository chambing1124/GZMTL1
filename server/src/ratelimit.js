import { digest } from './auth.js';
import { fail } from './schema.js';
const limits = { visitors: 10, checkins: 30, events: 60, card: 10, orders: 20, general: 300 };
/** Fixed one-minute windows starting at the first request in each IP/group bucket. */
export function rateLimit(app) {
  const buckets = new Map();
  let nextSweep = 0;
  app.addHook('onRequest', async (req, reply) => {
    const { now, tokenSecret } = app.settings;
    const time = now();
    if (time >= nextSweep) {
      for (const [key, bucket] of buckets) if (time >= bucket.end) buckets.delete(key);
      nextSweep = time + 60000;
    }
    const group = req.routeOptions.config.rateGroup ?? 'general';
    const key = group + ':' + digest(req.ip + tokenSecret).slice(0, 32);
    let bucket = buckets.get(key);
    if (!bucket || time >= bucket.end) {
      bucket = { end: time + 60000, count: 0 };
      buckets.set(key, bucket);
    }
    if (++bucket.count > limits[group]) {
      reply.header('Retry-After', Math.ceil((bucket.end - time) / 1000));
      fail(429, 'too many requests');
    }
  });
}
