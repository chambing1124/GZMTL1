import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { fail } from './schema.js';

export const digest = (value) => createHash('sha256').update(value).digest('hex');
export function visitor(app, req, required = true) {
  const header = req.headers.authorization;
  if (!required && header === undefined) return null;
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(header ?? '');
  const row =
    match &&
    app.db
      .prepare('SELECT visitorId, nickname, lang, createdAt FROM visitors WHERE tokenHash=?')
      .get(digest(match[1]));
  if (!row) fail(401, 'invalid visitor token');
  return row;
}
export function requireAdmin(app, req) {
  const supplied = req.headers['x-admin-token'];
  const expected = app.settings.adminToken;
  if (
    !expected ||
    typeof supplied !== 'string' ||
    !timingSafeEqual(Buffer.from(digest(expected)), Buffer.from(digest(supplied)))
  )
    fail(403, 'admin access denied');
}
const sign = (secret, payload) => createHmac('sha256', secret).update(payload).digest('base64url');
export function issueVisit({ now, tokenSecret }, visitorId, key) {
  const e = Math.floor(now() / 1000) + 21600;
  const payload = Buffer.from(JSON.stringify({ v: visitorId, s: key, e })).toString('base64url');
  return {
    visitToken: payload + '.' + sign(tokenSecret, payload),
    visitTokenExpiresAt: new Date(e * 1000).toISOString(),
  };
}
export function verifyVisit({ now, tokenSecret }, token, visitorId, key) {
  const match = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match || !timingSafeEqual(Buffer.from(sign(tokenSecret, match[1])), Buffer.from(match[2])))
    fail(403, 'invalid visit token signature');
  let data;
  try {
    data = JSON.parse(Buffer.from(match[1], 'base64url').toString());
  } catch {
    fail(403, 'invalid visit token payload');
  }
  if (!Number.isSafeInteger(data?.e) || data.e <= Math.floor(now() / 1000)) fail(403, 'visit token expired');
  if (data.v !== visitorId) fail(403, 'visit token belongs to another visitor');
  if (data.s !== key) fail(403, 'visit token belongs to another station');
}
