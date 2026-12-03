import { buildApp } from './app.js';
const app = await buildApp();
try {
  await app.listen({ port: app.settings.port, host: '0.0.0.0' });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close());
} catch (error) {
  app.log.error({ code: error.code }, 'Could not start service');
  await app.close();
  process.exitCode = 1;
}
