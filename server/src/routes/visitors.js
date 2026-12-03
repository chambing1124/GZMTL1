import { randomBytes, randomUUID } from 'node:crypto';
import { visitor, digest } from '../auth.js';
import { obj, str, choice } from '../schema.js';
const profile = obj({ nickname: { ...str, maxLength: 24 }, lang: choice('zh', 'en') }, []);
const clean = (s) => s.replace(/\p{Cc}/gu, '');
function withCount(app, user) {
  const { checkinCount } = app.db
    .prepare('SELECT count(*) AS checkinCount FROM checkins WHERE visitorId=?')
    .get(user.visitorId);
  return { ...user, checkinCount };
}
export function visitors(app) {
  app.post(
    '/api/v1/visitors',
    {
      config: { rateGroup: 'visitors' },
      schema: { body: profile },
      preValidation: async (req) => {
        if (req.body === undefined) req.body = {};
      },
    },
    async (req, reply) => {
      const token = randomBytes(32).toString('base64url');
      const user = {
        visitorId: 'v_' + randomUUID(),
        nickname: clean(req.body.nickname ?? ''),
        lang: req.body.lang ?? 'zh',
        createdAt: new Date(app.settings.now()).toISOString(),
      };
      app.db
        .prepare(
          'INSERT INTO visitors(visitorId, tokenHash, nickname, lang, createdAt) VALUES(?, ?, ?, ?, ?)',
        )
        .run(user.visitorId, digest(token), user.nickname, user.lang, user.createdAt);
      return reply.code(201).send({ ...user, token });
    },
  );
  app.get('/api/v1/me', async (req) => withCount(app, visitor(app, req)));
  app.patch('/api/v1/me', { schema: { body: profile } }, async (req) => {
    const user = visitor(app, req);
    const updated = app.db
      .prepare(
        'UPDATE visitors SET nickname=coalesce(?,nickname), lang=coalesce(?,lang) WHERE visitorId=? RETURNING visitorId,nickname,lang,createdAt',
      )
      .get(
        req.body.nickname === undefined ? null : clean(req.body.nickname),
        req.body.lang ?? null,
        user.visitorId,
      );
    return withCount(app, updated);
  });
}
