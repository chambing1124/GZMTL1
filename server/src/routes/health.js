export function health(app) {
  app.get('/api/v1/health', async () => ({
    ok: true,
    version: '1.0.0',
    time: new Date(app.settings.now()).toISOString(),
    contentVersion: app.content.version,
  }));
}
