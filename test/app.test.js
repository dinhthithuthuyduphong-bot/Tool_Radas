import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { createGithub } from '../server/github.js';
import { startEnvironment } from './helpers.js';

let env;
before(async () => { env = await startEnvironment(); });
after(() => env.stop());

test('reserving a machine: no double booking, data survives a restart', async () => {
  const [{ id }] = await env.get('/api/machines/list');
  assert.equal((await env.post('/api/machines/reserve', { id, user: 'An' })).status, 200);
  assert.equal((await env.post('/api/machines/reserve', { id, user: 'Blake' })).status, 409);
  assert.equal((await env.post('/api/machines/remove', { id })).status, 409);

  const again = await env.startApp();
  const [saved] = await (await fetch(`${again}/api/machines/list`)).json();
  assert.equal(saved.usedBy, 'An');

  const released = await env.post('/api/machines/release', { id });
  assert.equal(released.data[0].usedBy, null);
});

test('reads tickets from Jira', async () => {
  const tickets = await env.get('/api/tnr-tickets/list');
  assert.deepEqual(tickets.map((t) => t.id), ['TNR-101', 'TNR-102', 'TNR-103', 'TNR-104', 'TNR-105', 'TNR-106', 'TNR-107']);
  assert.match(tickets[0].url, /\/browse\/TNR-101$/);
});

test('rejects non-JSON POSTs and files outside the web folder', async () => {
  const res = await fetch(`${env.base}/api/machines/release`, { method: 'POST', body: '{}' });
  assert.equal(res.status, 415);
  for (const path of ['/config/config.sample.json', '/widgets/machines/server.js', '/widgets/integration/conflicts.js', '/web/..%2fpackage.json']) {
    assert.equal((await fetch(env.base + path)).status, 404);
  }
});

test('only answers under known host names', async () => {
  const status = (host) => new Promise((resolve, reject) => {
    http.get(`${env.base}/api/widgets`, { headers: { host } }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  assert.equal(await status('localhost:3000'), 200);
  assert.equal(await status('evil.example'), 403);
});

test('GitHub answers are reused for a short time', async () => {
  let calls = 0;
  const server = http.createServer((req, res) => { calls++; res.end('{"workflow_runs":[]}'); });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const github = createGithub({
    config: { ...env.config, github: { baseUrl: `http://127.0.0.1:${server.address().port}`, cacheMs: 200 } }, env: {},
  });
  await Promise.all([github.listRuns('a.yaml', {}), github.listRuns('a.yaml', {})]);
  assert.equal(calls, 1);
  await new Promise((resolve) => { setTimeout(resolve, 250); });
  await github.listRuns('a.yaml', {});
  assert.equal(calls, 2);
  server.close();
  server.closeAllConnections();
});
