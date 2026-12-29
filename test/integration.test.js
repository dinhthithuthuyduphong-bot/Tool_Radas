import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { parseDescription } from '../widgets/integration/description.js';
import { parseInput } from '../widgets/integration/input.js';
import { findOutputLinks } from '../widgets/jenkins/output-links.js';
import { startEnvironment } from './helpers.js';

let env;
before(async () => { env = await startEnvironment(); });
after(() => env.stop());

const branches = () => env.git('for-each-ref', '--format=%(refname:lstrip=2)', 'refs/heads', 'refs/tags').split('\n');

test('conflict: dừng lại, hủy thì không push', async () => {
  const run = await env.integrate('TNR-102');
  assert.equal(run.status, 'paused');
  assert.deepEqual(run.conflict.files, ['src/voltage.h']);
  assert.ok(run.lines.some((l) => l.text.includes('CONFLICT')));
  assert.equal((await env.post('/api/integration/start', {})).status, 409);

  await env.post('/api/integration/cancel', {});
  assert.equal((await env.settled()).status, 'cancelled');
  assert.deepEqual(branches(), ['main', 'release/2026.12']);
});

test('conflict: chỉ chạy tiếp khi đã sửa xong', async () => {
  const { conflict } = await env.integrate('TNR-102');
  await env.post('/api/integration/continue', {});
  assert.equal((await env.settled()).status, 'paused');

  writeFileSync(join(conflict.dir, 'src/voltage.h'), '#define VOLTAGE_LIMIT 13\n');
  await env.post('/api/integration/continue', {});
  const run = await env.settled();
  assert.equal(run.status, 'success', JSON.stringify(run.lines, null, 1));
  assert.match(env.git('show', 'int/TNR-102:src/voltage.h'), /LIMIT 13/);
  assert.match(env.git('show', 'int/TNR-102:byd/config/bsw_config_s7ev.json'), /"F195": "\{44,55,66\}"/);
});

test('PR rebase, PR chưa merge, link commit và commit đã có sẵn', async () => {
  const existing = env.git('rev-parse', 'refs/pull/10/head');
  const run = await env.integrate('TNR-103', {
    baseBranch: 'release/2026.12', releaseBranch: 'int/mixed', tag: 'MIXED',
    cherryPick: [`${env.webUrl}/pull/15`, `${env.webUrl}/pull/16/files`, `${env.webUrl}/commit/${existing}`].join(';'),
  });
  assert.equal(run.status, 'success', JSON.stringify(run.lines, null, 1));
  assert.match(env.git('show', 'int/mixed:src/log.h'), /LOG_LEVEL 2/);
  assert.match(env.git('show', 'int/mixed:src/watchdog.h'), /WATCHDOG_MS 50/);
  assert.ok(run.lines.some((l) => l.text.startsWith(`Bỏ qua ${existing.slice(0, 10)}`)));
});

test('revert PR rebase nhiều commit, và revert lần hai thì bỏ qua', async () => {
  const link = `${env.webUrl}/pull/15`;
  const run = await env.integrate('TNR-103', { releaseBranch: 'int/revert', tag: 'REVERT', revert: link });
  assert.equal(run.status, 'success', JSON.stringify(run.lines, null, 1));
  assert.ok(!env.git('ls-tree', '-r', '--name-only', 'int/revert').includes('src/log.h'));

  const pr10 = `${env.webUrl}/pull/10`;
  const twice = await env.integrate('TNR-103', { releaseBranch: 'int/twice', tag: 'TWICE', revert: `${pr10};${pr10}` });
  assert.equal(twice.status, 'success', JSON.stringify(twice.lines, null, 1));
});

test('F195 của model không có file thì báo lỗi và không push', async () => {
  const run = await env.integrate('TNR-103', { releaseBranch: 'int/x', tag: 'X', f195: 'khong-co = 11 22 33' });
  assert.equal(run.status, 'failure');
  assert.match(run.lines.at(-1).text, /bsw_config_khong-co\.json.*tìm thấy 0/);
  assert.ok(!branches().includes('int/x'));
});

test('kiểm tra dữ liệu nhập', () => {
  const valid = { ticket: 'TNR-1', baseBranch: 'main', releaseBranch: 'int/a', tag: 'T1', bswPath: '/a b' };
  const parse = (changes) => parseInput({ ...valid, ...changes }, env.config);
  assert.deepEqual(parse({ f195: 's6hc = 66 77 88' }).f195, [{ model: 's6hc', value: '{66,77,88}' }]);
  for (const bad of [
    { ticket: '1' }, { baseBranch: '--upload-pack=x' }, { releaseBranch: 'a..b' }, { tag: '' },
    { bswPath: '$(id)' }, { bswPath: '' }, { f195: 's6hc = zz' }, { cherryPick: 'https://example.com/a/b/pull/1' },
  ]) assert.throws(() => parse(bad), { status: 400 }, JSON.stringify(bad));
});

test('đọc mô tả ticket có định dạng của Jira', () => {
  const parsed = parseDescription('*Tag name:* V1\r\n*Cherry-pick:* [PR|https://h/o/r/pull/1]; https://h/o/r/pull/2');
  assert.equal(parsed.tag, 'V1');
  assert.equal(parsed.cherryPick, 'https://h/o/r/pull/1; https://h/o/r/pull/2');
});

test('ticket viết tự do', async () => {
  const { fields } = await env.get('/api/integration/ticket?ticket=TNR-104');
  assert.deepEqual(fields, {
    baseBranch: 'release/2026.12', releaseBranch: '', tag: 'SAMPLE_BSW_1.2.0', f195: 's7ev = 77 88 99',
    cherryPick: `${env.webUrl}/pull/12; ${env.webUrl}/pull/15`, revert: `${env.webUrl}/pull/10`,
  });
});

test('các cách viết F195 và link', () => {
  const f195 = (text) => parseDescription(text).f195;
  assert.equal(f195('F195: s6hc = 66 77 88; s7ev = 11 22 33'), 's6hc = 66 77 88; s7ev = 11 22 33');
  assert.equal(f195('F195:\n- s6hc: {66,77,88}\n- s7ev -> 0x11 0x22 0x33'), 's6hc = 66 77 88; s7ev = 0x11 0x22 0x33');
  assert.equal(f195('|s6hc|F195|66 77 88|'), 's6hc = 66 77 88');
  assert.equal(f195('F195 đổi thành 66 77 88'), '');
  assert.equal(f195('Họp lúc 10 30 với s6hc 11 22'), '');
  const { cherryPick } = parseDescription('Cherry-pick:\n\n- https://h/o/r/pull/1\n- https://h/o/r/commit/abc1234\n\nXem https://h/o/r/pull/9');
  assert.equal(cherryPick, 'https://h/o/r/pull/1; https://h/o/r/commit/abc1234');
});

test('tìm link Azure trong log', () => {
  const base = 'https://acc.blob.core.windows.net/ota';
  const log = [
    `echo "Output: ${base}/$FILE"`, `\x1b[32mOutput: ${base}/a/b.zip?sv=1&sig=x%2B\x1b[0m`,
    `lặp lại ${base}/a/b.zip?sv=1&sig=x%2B.`, `${base}/c.zip?sig=***`, 'https://example.com/d.zip',
  ].join('\n');
  assert.deepEqual(findOutputLinks(log, env.config.outputLinkPattern), [{ name: 'b.zip', url: `${base}/a/b.zip?sv=1&sig=x%2B` }]);
});
