import { expandShop, explorable, npcFor, stationFor } from '../content.js';
import { sceneExit } from '../content-validation.js';
import { fail, key, obj } from '../schema.js';
export function content(app) {
  app.get('/api/v1/line', async () => {
    if (!app.content.line) fail(404, 'line not found');
    return { ...app.content.line, contentVersion: app.content.version };
  });
  app.get('/api/v1/stations', async () => ({
    stations: explorable(app.content).map(({ key }) => {
      const s = stationFor(app, key);
      const { name, level, platformType, transfers, intro } = s;
      return {
        key,
        name,
        level,
        platformType,
        transfers,
        intro,
        sceneExitCount: s.exits.filter(sceneExit).length,
        infoPointCount: s.infoPoints.length,
        checkinSpotCount: s.checkinSpots.length,
        shopCount: s.shops.length,
      };
    }),
  }));
  app.get('/api/v1/stations/:key/npcs', { schema: { params: obj({ key }) } }, async (req) => {
    if (!app.content.line?.stations.some(s => s.key === req.params.key)) fail(404, 'station not found');
    return npcFor(app, req.params.key);
  });
  app.get('/api/v1/stations/:key', { schema: { params: obj({ key }) } }, async (req) => {
    const s = stationFor(app, req.params.key);
    return {
      ...s,
      exits: s.exits.map(({ spawn, ...exit }) => exit),
      shops: s.shops.map((shop) => {
        const expanded = expandShop(app, shop);
        // Section 1 also names the channel flags "links" on station detail products.
        return { ...expanded, products: expanded.products.map((p) => ({ ...p, links: p.buy })) };
      }),
    };
  });
}
