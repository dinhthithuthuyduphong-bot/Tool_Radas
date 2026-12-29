// Giả lập phần GitHub REST API mà tool dùng, cùng đường dẫn với API thật.
import http from 'node:http';
import { createRunStore, readBody } from './runs.js';

export function createMockGithub() {
  const store = createRunStore();
  return http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const match = pathname.match(/^(\/repos\/[^/]+\/[^/]+\/actions\/workflows\/[^/]+)\/(dispatches|runs)$/);
    if (req.method === 'POST' && match?.[2] === 'dispatches') {
      const { ref, inputs } = JSON.parse(await readBody(req));
      if (!ref) return res.writeHead(422).end();
      store.add(match[1], inputs);
      return res.writeHead(204).end();
    }
    if (req.method === 'GET' && match?.[2] === 'runs') {
      const runs = store.list(match[1]).map((r) => ({
        run_number: r.number,
        status: r.state,
        conclusion: r.state === 'completed' ? (r.passed ? 'success' : 'failure') : null,
        html_url: `http://${req.headers.host}/mock-run/${r.number}`,
        created_at: new Date(r.startedAt).toISOString(),
      }));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ total_count: runs.length, workflow_runs: runs }));
    }
    if (pathname.startsWith('/mock-run/')) return res.end('Mock GitHub run');
    res.writeHead(404).end();
  });
}
