// Giả lập Jenkins chạy pipeline copy-output: hàng đợi, các stage và console log.
// Build thất bại khi không tải được SOURCE_URL hoặc DEST_PATH không phải đường dẫn tuyệt đối.
// Mock có tải thử link nhưng không ghi file nào ra path đích.
import { createMockServer, json, page, stateOf } from './http.js';

export function createMockJenkins({ queueMs = 2000, runMs = 8000 } = {}) {
  const builds = [];

  const execute = async ({ SOURCE_URL: source, DEST_PATH: dest }) => {
    const log = ['[Pipeline] stage (Validate)'];
    const finish = (result) => ({ result, log: [...log, `Finished: ${result}`].join('\n') });
    if (!source || !/^(\/|\\\\|[A-Za-z]:[\\/])/.test(dest ?? '')) {
      log.push('ERROR: thiếu SOURCE_URL hoặc DEST_PATH không phải đường dẫn tuyệt đối');
      return finish('FAILURE');
    }
    log.push('[Pipeline] stage (Download)', `+ curl -o output.zip ${source}`);
    const ok = await fetch(source).then((r) => r.ok, () => false);
    if (!ok) {
      log.push('curl: không tải được file');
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
      // Jenkins thật chưa tạo build khi còn trong hàng đợi.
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
    return page(res, `Build #${build.number} (giả lập)\n${JSON.stringify(build.params, null, 2)}\n\n${state(build) === 'completed' ? build.log : 'Đang chạy'}`);
  });
}
