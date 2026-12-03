import { issueVisit, visitor } from '../auth.js';
import { stationFor } from '../content.js';
import { sceneExit } from '../content-validation.js';
import { key, ref, obj, fail } from '../schema.js';

const reasons = {
  no_scene: ['外部场景暂未开放', 'The street scene is unavailable'],
  closed: ['出口已关闭', 'This exit is closed'],
  under_construction: ['出口施工中', 'This exit is under construction'],
  planned: ['出口尚在规划中', 'This exit is planned'],
};
export function exit(app) {
  app.post(
    '/api/v1/stations/:key/exit',
    { schema: { params: obj({ key }), body: obj({ ref }) } },
    async (req) => {
      const user = visitor(app, req, false);
      const station = stationFor(app, req.params.key);
      const exit = station.exits.find((e) => e.ref === req.body.ref.toUpperCase());
      if (!exit) fail(404, 'exit not found');
      const { ref, leadsTo } = exit;
      if (sceneExit(exit))
        return {
          ref,
          leadsTo,
          open: true,
          reason: 'scene',
          spawn: exit.spawn,
          sceneId: station.tile,
          message: {
            zh: '从 ' + ref + ' 出口前往' + leadsTo.zh,
            en: 'Take exit ' + ref + ' for ' + leadsTo.en,
          },
          ...(user && issueVisit(app.settings, user.visitorId, station.key)),
        };
      const reason = exit.status === 'open' ? 'no_scene' : exit.status;
      const [zh, en] = reasons[reason];
      const correct = station.exits
        .filter(sceneExit)
        .map((e) => e.ref)
        .join(' / ');
      return {
        ref,
        leadsTo,
        open: false,
        reason,
        message: {
          zh: ref + ' 出口通往' + leadsTo.zh + '，' + zh + '，请选择 ' + correct + ' 出口。',
          en: 'Exit ' + ref + ' leads to ' + leadsTo.en + '. ' + en + '. Please use exit ' + correct + '.',
        },
      };
    },
  );
}
