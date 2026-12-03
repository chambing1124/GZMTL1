import Fastify, { LogController } from 'fastify';
import cors from '@fastify/cors';
import staticFiles from '@fastify/static';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { emptyContent, loadContent } from './content.js';
import { openDb } from './db.js';
import { rateLimit } from './ratelimit.js';
import { health } from './routes/health.js';
import { content } from './routes/content.js';
import { exit } from './routes/exit.js';
import { visitors } from './routes/visitors.js';
import { checkins } from './routes/checkins.js';
import { passport } from './routes/passport.js';
import { share } from './routes/share.js';
import { commerce } from './routes/commerce.js';
import { events } from './routes/events.js';
import { orders } from './routes/orders.js';
import { admin } from './routes/admin.js';

const codes = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  429: 'rate_limited',
  500: 'internal',
};
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
};
const notFound = { error: { code: 'not_found', message: 'resource not found' } };
/** Construct an isolated application. Tests may supply varDir, contentDir, webDist, now and secrets. */
export async function buildApp(opts = {}) {
  const settings = config(opts);
  const app = Fastify({
    bodyLimit: 65536,
    logger: opts.logger ?? true,
    logController: new LogController({ disableRequestLogging: true }),
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
    frameworkErrors: (err, req, reply) =>
      reply
        .headers(securityHeaders)
        .code(400)
        .send({ error: { code: 'bad_request', message: 'invalid request URL' } }),
  });
  app.decorate('settings', settings);
  const db = openDb(path.join(settings.varDir, 'gzl1.db'), new Date(settings.now()).toISOString());
  app.decorate('db', db);
  app.addHook('onClose', async () => db.close());
  try {
    app.decorate('content', emptyContent());
    try {
      app.content = loadContent(settings.contentDir);
      for (const warning of app.content.warnings) app.log.warn(warning);
    } catch (e) {
      app.log.warn('Content unavailable: ' + e.message);
    }
    app.addHook('onRequest', async (req, reply) => {
      reply.headers(securityHeaders);
    });
    rateLimit(app);
    app.setErrorHandler((err, req, reply) => {
      const status = err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500;
      const code = codes[status] ?? (status >= 500 ? 'internal' : 'bad_request');
      const message =
        status === 500
          ? 'internal server error'
          : err.validation
            ? 'invalid ' + err.validationContext
            : err.code?.startsWith('FST_')
              ? code.replaceAll('_', ' ')
              : err.message;
      if (status === 500) app.log.error({ errorType: err.name }, 'Request failed');
      return reply.code(status).send({ error: { code, message } });
    });
    app.addHook('onRequest', async (req, reply) => {
      if (
        req.method === 'OPTIONS' &&
        (!req.headers.origin || !req.headers['access-control-request-method'])
      ) {
        return reply.code(400).send({ error: { code: 'bad_request', message: 'invalid preflight request' } });
      }
    });
    app.register(cors, {
      origin: settings.corsOrigins,
      methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'OPTIONS'],
    });
    const web = existsSync(settings.webDist) && statSync(settings.webDist).isDirectory();
    app.register(staticFiles, {
      root: web ? settings.webDist : undefined,
      serve: web,
      index: ['index.html'],
      redirect: false,
      allowedPath: (name) => !/^\/(api|go|s|cards|admin)(\/|$)/i.test(name),
    });
    app.setNotFoundHandler((req, reply) => {
      const url = req.url.split('?')[0];
      if (
        web &&
        ['GET', 'HEAD'].includes(req.method) &&
        !/^\/(api|go|s|cards|admin)(\/|$)/i.test(url) &&
        existsSync(path.join(settings.webDist, 'index.html'))
      )
        return reply.sendFile('index.html');
      return reply.code(404).send(notFound);
    });
    for (const routes of [
      health,
      content,
      exit,
      visitors,
      checkins,
      passport,
      share,
      commerce,
      orders,
      events,
      admin,
    ])
      routes(app);
    await app.ready();
    return app;
  } catch (e) {
    await app.close();
    throw e;
  }
}
