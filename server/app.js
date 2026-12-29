import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { HttpError } from './errors.js';

const root = new URL('../', import.meta.url);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css' };

export async function createApp(config, env = process.env) {
  const widgets = new Map();
  for (const id of config.widgets) {
    const { default: create } = await import(`../widgets/${id}/server.js`);
    widgets.set(id, create({ config, env }));
  }

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        sendJson(res, 200, await handleApi(widgets, req, url));
      } else {
        await sendStatic(widgets, req, res, url.pathname);
      }
    } catch (err) {
      if (!(err instanceof HttpError)) console.error(err);
      sendJson(res, err.status ?? 500, { error: err.status ? err.message : 'Lỗi máy chủ' });
    }
  });
}

async function handleApi(widgets, req, url) {
  if (req.method === 'GET' && url.pathname === '/api/widgets') {
    return [...widgets].map(([id, w]) => ({ id, title: w.title }));
  }
  const [, , id, ...rest] = url.pathname.split('/');
  const routes = widgets.get(id)?.routes ?? {};
  const key = `${req.method} /${rest.join('/')}`;
  if (!Object.hasOwn(routes, key)) throw new HttpError(404, 'Không tìm thấy');
  const body = req.method === 'POST' ? await readJson(req) : undefined;
  return routes[key]({ query: url.searchParams, body });
}

async function readJson(req) {
  // Bắt buộc JSON để trang web khác không gửi form chéo site vào tool được.
  if (!req.headers['content-type']?.startsWith('application/json')) {
    throw new HttpError(415, 'Cần Content-Type: application/json');
  }
  let raw = '';
  for await (const chunk of req.setEncoding('utf8')) {
    raw += chunk;
    if (raw.length > 100_000) throw new HttpError(413, 'Dữ liệu quá lớn');
  }
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'JSON không hợp lệ');
  }
  if (!body || typeof body !== 'object') throw new HttpError(400, 'JSON phải là object');
  return body;
}

async function sendStatic(widgets, req, res, path) {
  if (req.method !== 'GET') throw new HttpError(405, 'Không hỗ trợ');
  const widgetId = path.match(/^\/widgets\/([\w-]+)\/client\.js$/)?.[1];
  let file;
  if (path === '/') file = 'web/index.html';
  else if (widgets.has(widgetId)) file = `widgets/${widgetId}/client.js`;
  else if (/^\/web\/[\w-]+\.(js|css)$/.test(path)) file = path.slice(1);
  else throw new HttpError(404, 'Không tìm thấy');

  let content;
  try {
    content = await readFile(new URL(file, root));
  } catch {
    throw new HttpError(404, 'Không tìm thấy');
  }
  res.writeHead(200, { 'Content-Type': `${TYPES[file.split('.').pop()]}; charset=utf-8` });
  res.end(content);
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}
