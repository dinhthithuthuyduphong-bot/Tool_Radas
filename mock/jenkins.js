// Mocks Jenkins running the copy-output pipeline: queue, stages and console log.
// A build fails when SOURCE_URL cannot be downloaded or DEST_PATH is not an absolute path.
// The mock downloads the link but writes nothing to the destination.
import { createMockServer, json, page, stateOf } from './http.js';

export function createMockJenkins({ queueMs = 2000, runMs = 8000 } = {}) {
  const builds = [];

  const execute = async ({ SOURCE_URL: source, DEST_PATH: dest }) => {
    const log = ['[Pipeline] stage (Validate)'];
    const finish = (result) => ({ result, log: [...log, `Finished: ${result}`].join('\n') });
    if (!source || !/^(\/|\\\\|[A-Za-z]:[\\/])/.test(dest ?? '')) {
      log.push('ERROR: SOURCE_URL is missing or DEST_PATH is not an absolute path');
      return finish('FAILURE');
    }
    log.push('[Pipeline] stage (Download)', `+ curl -o output.zip ${source}`);
    const ok = await fetch(source).then((r) => r.ok, () => false);
    if (!ok) {
      log.push('curl: download failed');
      return finish('FAILURE');
    }
    log.push('[Pipeline] stage (Copy)', `+ cp output.zip ${dest}/`, '[Pipeline] stage (Verify)', `+ cmp output.zip ${dest}/output.zip`);
    return finish('SUCCESS');
  };

  return createMockServer(async ({ req, res, url, origin, body }) => {
    const match = url.pathname.match(/^((?:\/job\/[^/]+)+)\/(buildWithParameters|api\/json|(\d+)\/)$/);
    if (!match) return false;
    const [, job, action, number] = match;
    const state = (b) => stateOf(b.startedAt, { queueMs, runMs });

    if (action === 'buildWithParameters' && req.method === 'POST') {
      const params = Object.fromEntries(new URLSearchParams(body));
      const queueId = 100 + builds.length;
      builds.unshift({ number: builds.length + 1, queueId, startedAt: Date.now(), params, ...await execute(params) });
      return res.writeHead(201, { Location: `${origin}/queue/item/${queueId}/` }).end();
    }
    if (action === 'api/json') {
      // Real Jenkins does not create a build while the item is still queued.
      return json(res, {
        builds: builds.filter((b) => state(b) !== 'queued').map((b) => ({
          number: b.number, queueId: b.queueId, timestamp: b.startedAt,
          building: state(b) === 'in_progress',
          result: state(b) === 'completed' ? b.result : null,
          url: `${origin}${job}/${b.number}/`,
        })),
      });
    }
    const build = builds.find((b) => b.number === Number(number));
    if (!build) return false;
    return page(res, `Build #${build.number} (mock)\n${JSON.stringify(build.params, null, 2)}\n\n${state(build) === 'completed' ? build.log : 'Running'}`);
  });
}
