// Giả lập phần Jenkins Remote Access API mà tool dùng, cùng đường dẫn với API thật.
import http from 'node:http';
import { createRunStore, readBody } from './runs.js';

export function createMockJenkins() {
  const store = createRunStore();
  return http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const match = pathname.match(/^((?:\/job\/[^/]+)+)\/(build|buildWithParameters|api\/json)$/);
    const origin = `http://${req.headers.host}`;
    if (req.method === 'POST' && match && match[2] !== 'api/json') {
      store.add(match[1], Object.fromEntries(new URLSearchParams(await readBody(req))));
      return res.writeHead(201, { Location: `${origin}/queue/item/1/` }).end();
    }
    if (req.method === 'GET' && match?.[2] === 'api/json') {
      // Jenkins thật chưa tạo build khi còn trong hàng đợi.
      const builds = store.list(match[1]).filter((r) => r.state !== 'queued').map((r) => ({
        number: r.number,
        building: r.state === 'in_progress',
        result: r.state === 'completed' ? (r.passed ? 'SUCCESS' : 'FAILURE') : null,
        timestamp: r.startedAt,
        url: `${origin}/mock-run/${r.number}`,
      }));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ builds }));
    }
    if (pathname.startsWith('/mock-run/')) return res.end('Mock Jenkins build');
    res.writeHead(404).end();
  });
}
