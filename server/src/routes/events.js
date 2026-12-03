import { visitor } from '../auth.js';
import { transaction } from '../db.js';
import { arr, obj, key, str, id, ref } from '../schema.js';
const types = new Set(
  'session_start ride_start arrive exit_attempt scene_enter info_open checkin share shop_open product_view buy_click lang_switch'.split(
    ' ',
  ),
);
export function events(app) {
  const event = obj(
    {
      type: str,
      stationKey: key,
      ref,
      id,
      t: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
    },
    ['type', 't'],
  );
  app.post(
    '/api/v1/events',
    { config: { rateGroup: 'events' }, schema: { body: obj({ events: { ...arr(event), maxItems: 50 } }) } },
    async (req, reply) => {
      const user = visitor(app, req, false);
      const now = new Date(app.settings.now()).toISOString();
      const insert = app.db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?,?)');
      transaction(app.db, () => {
        for (const e of req.body.events)
          if (types.has(e.type))
            insert.run(
              e.type,
              user?.visitorId ?? null,
              e.stationKey ?? null,
              e.ref ?? null,
              e.id ?? null,
              e.t,
              now,
            );
      });
      return reply.code(204).send();
    },
  );
}
