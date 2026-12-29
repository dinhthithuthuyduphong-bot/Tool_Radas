import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createMockGithub } from '../mock/github.js';
import { createMockJenkins } from '../mock/jenkins.js';
import { createMockTnr } from '../mock/tnr.js';
import { createApp } from '../server/app.js';

const sample = JSON.parse(readFileSync(new URL('../config/config.sample.json', import.meta.url)));
const dataDir = mkdtempSync(join(tmpdir(), 'radas-'));
const servers = [];
let base;
let config;

async function start(server) {
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

const post = (path, body) => fetch(base + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
const get = async (path) => (await fetch(base + path)).json();

before(async () => {
  config = {
    ...sample,
    dataDir,
    github: { ...sample.github, baseUrl: await start(createMockGithub()) },
    jenkins: { ...sample.jenkins, baseUrl: await start(createMockJenkins()) },
    tnr: { baseUrl: await start(createMockTnr()) },
  };
  base = await start(await createApp(config, {}));
});

after(() => {
  for (const server of servers) {
    server.close();
    server.closeAllConnections();
  }
  rmSync(dataDir, { recursive: true });
});

test('trigger GitHub workflow rồi thấy lần chạy', async () => {
  const res = await post('/api/github-actions/trigger', { job: 'build', inputs: { environment: 'staging' } });
  assert.equal(res.status, 200);
  const runs = await get('/api/github-actions/runs?job=build');
  assert.equal(runs[0].status, 'queued');
});

test('từ chối job và lựa chọn ngoài config', async () => {
  assert.equal((await post('/api/github-actions/trigger', { job: 'khac' })).status, 404);
  const res = await post('/api/jenkins/trigger', { job: 'deploy', inputs: { TARGET: 'production' } });
  assert.equal(res.status, 400);
});

test('gọi Jenkins đúng đường dẫn, tham số và xác thực', async () => {
  const calls = [];
  const jenkins = await start(http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    calls.push({ url: req.url, auth: req.headers.authorization, body });
    res.writeHead(201).end();
  }));
  const app = await start(await createApp(
    { ...config, widgets: ['jenkins'], jenkins: { ...config.jenkins, baseUrl: jenkins } },
    { JENKINS_USER: 'u', JENKINS_TOKEN: 't' },
  ));
  for (const job of ['deploy', 'nightly']) {
    await fetch(`${app}/api/jenkins/trigger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ job, inputs: { VERSION: '1.2', LA: 'x' } }),
    });
  }
  const auth = `Basic ${btoa('u:t')}`;
  assert.deepEqual(calls, [
    { url: '/job/sample-folder/job/deploy/buildWithParameters', auth, body: 'TARGET=dev&VERSION=1.2' },
    { url: '/job/nightly/build', auth, body: '' },
  ]);
});

test('mượn máy, không cho mượn trùng, dữ liệu còn sau khi khởi động lại', async () => {
  const [{ id }] = await get('/api/machines/list');
  assert.equal((await post('/api/machines/reserve', { id, user: 'An' })).status, 200);
  assert.equal((await post('/api/machines/reserve', { id, user: 'Bình' })).status, 409);
  assert.equal((await post('/api/machines/remove', { id })).status, 409);

  const again = await start(await createApp(config, {}));
  const [saved] = await (await fetch(`${again}/api/machines/list`)).json();
  assert.equal(saved.usedBy, 'An');

  const released = await (await post('/api/machines/release', { id })).json();
  assert.equal(released[0].usedBy, null);
});

test('đọc ticket TnR', async () => {
  const tickets = await get('/api/tnr-tickets/list');
  assert.equal(tickets.length, 5);
  assert.equal(tickets[0].id, 'TNR-105');
  assert.match(tickets[0].url, /^http:.*TNR-105$/);
});

test('chặn POST không phải JSON và file ngoài web', async () => {
  const res = await fetch(`${base}/api/machines/release`, { method: 'POST', body: '{}' });
  assert.equal(res.status, 415);
  for (const path of ['/config/config.sample.json', '/widgets/machines/server.js', '/web/..%2fpackage.json']) {
    assert.equal((await fetch(base + path)).status, 404);
  }
});
