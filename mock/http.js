import http from 'node:http';

export const json = (res, data, status = 200) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
};
export const page = (res, text) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
};

// handler({ req, res, url, origin, body }) trả về false nếu không có đường dẫn.
export function createMockServer(handler) {
  return http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req.setEncoding('utf8')) body += chunk;
    const origin = `http://${req.headers.host}`;
    try {
      if (await handler({ req, res, url: new URL(req.url, origin), origin, body }) === false) {
        json(res, { message: 'Not Found' }, 404);
      }
    } catch (err) {
      console.error(err);
      json(res, { message: 'Mock error' }, 500);
    }
  });
}

// Trạng thái theo thời gian đã trôi qua kể từ lúc bấm chạy.
export function stateOf(startedAt, { queueMs, runMs }) {
  const age = Date.now() - startedAt;
  if (age < queueMs) return 'queued';
  return age < queueMs + runMs ? 'in_progress' : 'completed';
}
