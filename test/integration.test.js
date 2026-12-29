import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { applyResolution, describeFile, parseResolution } from '../widgets/integration/conflicts.js';
import { parseDescription } from '../widgets/integration/description.js';
import { createGit } from '../widgets/integration/git.js';
import { parseInput } from '../widgets/integration/input.js';
import { findOutputLinks } from '../widgets/jenkins/output-links.js';
import { startEnvironment } from './helpers.js';

let env;
before(async () => { env = await startEnvironment(); });
after(() => env.stop());

const branches = () => env.git('for-each-ref', '--format=%(refname:lstrip=2)', 'refs/heads', 'refs/tags').split('\n');

const FILE = 'src/voltage.h';
const choose = (choice, text) => ({ user: 'An', files: { [FILE]: { blocks: [{ choice, text }] } } });

test('conflict: hiện hai bản, hủy thì không push', async () => {
  const run = await env.integrate('TNR-102');
  assert.equal(run.status, 'paused');
  const [file] = run.prompt.files;
  assert.equal(file.path, FILE);
  assert.deepEqual(file.blocks.map(({ ours, theirs }) => ({ ours, theirs })),
    [{ ours: '#define VOLTAGE_LIMIT 11\n', theirs: '#define VOLTAGE_LIMIT 14\n' }]);
  assert.match(file.oursBy, /Hạ VOLTAGE_LIMIT/);
  assert.deepEqual(run.prompt.related, []);
  assert.equal((await env.post('/api/integration/start', {})).status, 409);

  assert.equal((await env.answer('cancel', { promptId: run.prompt.id })).status, 'cancelled');
  assert.deepEqual(branches(), ['main', 'release/2026.12']);
});

test('conflict: phải chọn đủ, sửa xong phải xác nhận mới push', async () => {
  const { prompt } = await env.integrate('TNR-102');
  const promptId = prompt.id;
  await assert.rejects(env.answer('resolve', { promptId, user: 'An', files: {} }), /Chưa xử lý đoạn 1/);
  await assert.rejects(env.answer('resolve', { promptId, ...choose('ours'), user: ' ' }), /tên của bạn/);
  await assert.rejects(env.answer('resolve', { promptId, ...choose('custom', '<<<<<<< x\n') }), /còn dấu conflict/);
  await assert.rejects(env.answer('resolve', { promptId: 99, ...choose('ours') }), /đã được xử lý/);

  const review = await env.answer('resolve', { promptId, ...choose('custom', '#define VOLTAGE_LIMIT 13 // đã hỏi Bình') });
  assert.equal(review.status, 'review', JSON.stringify(review.lines, null, 1));
  assert.match(review.prompt.items[0].original, /\+#define VOLTAGE_LIMIT 14/);
  assert.match(review.prompt.items[0].result, /\+#define VOLTAGE_LIMIT 13/);
  assert.ok(!branches().includes('int/TNR-102'));

  const run = await env.answer('confirm', { promptId: review.prompt.id, user: 'An' });
  assert.equal(run.status, 'success', JSON.stringify(run.lines, null, 1));
  assert.equal(env.git('show', `int/TNR-102:${FILE}`), '#define VOLTAGE_LIMIT 13 // đã hỏi Bình');
  assert.match(env.git('show', 'int/TNR-102:byd/config/bsw_config_s7ev.json'), /"F195": "\{44,55,66\}"/);
  assert.match(env.git('log', '-1', '--format=%B', 'int/TNR-102~1'), /Conflict-resolved-by: An\nConflict-files: src\/voltage\.h/);

  const [log] = await env.get('/api/integration/logs');
  assert.deepEqual([log.ticket, log.kind, log.status], ['TNR-102', 'run', 'success']);
  assert.match((await env.get(`/api/integration/log?name=${log.name}`)).text, /\$ git push/);
  assert.equal((await env.post('/api/integration/confirm', { promptId: review.prompt.id, user: 'An' })).status, 409);
  const bad = await fetch(`${env.base}/api/integration/log?name=..%2Fmachines.json`);
  assert.equal(bad.status, 404);
});

test('conflict: giữ bản release thì bỏ qua commit, vẫn phải xác nhận', async () => {
  const { prompt } = await env.integrate('TNR-102', { releaseBranch: 'int/keep', tag: 'KEEP' });
  const review = await env.answer('resolve', { promptId: prompt.id, ...choose('ours') });
  assert.equal(review.status, 'review', JSON.stringify(review.lines, null, 1));
  assert.equal(review.prompt.items[0].result, '');
  assert.equal((await env.answer('cancel', { promptId: review.prompt.id })).status, 'cancelled');
  assert.ok(!branches().includes('int/keep'));
});

test('Kiểm tra revert: gợi ý PR cần revert trước', async () => {
  // PR 17 đổi timer.h, PR 18 đổi tiếp: revert PR 17 sẽ conflict và gợi ý revert PR 18 trước.
  const changes = { releaseBranch: 'int/rev', tag: 'REV', revert: `${env.webUrl}/pull/17` };
  const { report } = await env.integrate('TNR-103', changes, 'check');
  assert.equal(report.items[0].status, 'conflict');
  assert.deepEqual(report.items[0].related.map((r) => r.link), [`${env.webUrl}/pull/18`]);
});

test('Kiểm tra: báo conflict, gợi ý PR còn thiếu, không push', async () => {
  const before = branches();
  const pull = (n) => `${env.webUrl}/pull/${n}`;
  const { status, report } = await env.integrate('TNR-105', {}, 'check');
  assert.equal(status, 'checked');
  assert.deepEqual(report.items.map((i) => i.status), ['applied', 'conflict']);
  assert.deepEqual(report.items[1].files, ['src/timer.h']);
  assert.deepEqual(report.items[1].related.map((r) => r.link), [pull(17)]);

  const fixed = await env.integrate('TNR-105', { cherryPick: [12, 17, 18].map(pull).join(';') }, 'check');
  assert.deepEqual(fixed.report.items.map((i) => i.status), ['applied', 'applied', 'applied']);
  assert.deepEqual(fixed.report.problems, []);

  const many = await env.integrate('TNR-105', {
    cherryPick: [18, 999, 12].map(pull).join(';'), f195: 'khong-co = 11 22', releaseBranch: 'main2', tag: 'T2',
  }, 'check');
  assert.deepEqual(many.report.items.map((i) => [i.status, i.uncertain]), [['conflict', false], ['error', true], ['applied', true]]);
  assert.match(many.report.problems[0], /khong-co/);
  assert.deepEqual(branches(), before);
});

test('ghi kết quả conflict: nhiều đoạn, CRLF, bảng mã khác UTF-8, file bị xóa một bên', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'radas-conflict-'));
  const git = createGit(dir, () => {});
  const write = (name, text) => writeFileSync(join(dir, name), text, 'latin1');
  const commit = async (message) => { await git.run('add', '-A'); await git.run('commit', '-qm', message); };
  try {
    await git.run('init', '-q', '-b', 'main');
    for (const [k, v] of [['user.name', 'T'], ['user.email', 't@example.invalid'], ['core.autocrlf', 'false']]) await git.run('config', k, v);
    const body = (a, b) => `${a}\r\n1\r\n2\r\n3\r\n4\r\n5\r\n${b}\r\n`;
    write('crlf.h', body('a', 'b')); write('sjis.h', '\x83\x65=0\n'); write('gone.h', 'x\n');
    await commit('base');
    await git.run('switch', '-qc', 'pr');
    write('crlf.h', body('a-pr', 'b-pr')); write('sjis.h', '\x83\x65=2\n'); write('gone.h', 'y\n');
    await commit('pr');
    await git.run('switch', '-q', 'main');
    write('crlf.h', body('a-rel', 'b-rel')); write('sjis.h', '\x83\x65=1\n'); rmSync(join(dir, 'gone.h'));
    await commit('release');
    assert.equal(await git.code('cherry-pick', 'pr'), 1);

    const paths = await git.read('diff', '--name-only', '--diff-filter=U');
    const files = await Promise.all(paths.map((p) => describeFile(git, dir, p)));
    const find = (p) => files.find((f) => f.path === p);
    assert.equal(find('crlf.h').blocks.length, 2);
    assert.equal(find('sjis.h').editable, false);
    assert.deepEqual(find('gone.h'), { path: 'gone.h', blocks: null, ours: false, theirs: true });

    const conflict = { files };
    const answer = (sjis) => ({ user: 'An', files: {
      'crlf.h': { blocks: [{ choice: 'custom', text: 'é\nmới' }, { choice: 'both' }] },
      'sjis.h': { blocks: [sjis] }, 'gone.h': { side: 'ours' },
    } });
    assert.throws(() => parseResolution(answer({ choice: 'custom', text: 'x' }), conflict), /UTF-8/);
    await applyResolution(git, dir, conflict, parseResolution(answer({ choice: 'theirs' }), conflict), () => {});
    assert.equal(readFileSync(join(dir, 'crlf.h'), 'utf8'), 'é\r\nmới\r\n1\r\n2\r\n3\r\n4\r\n5\r\nb-rel\r\nb-pr\r\n');
    assert.equal(readFileSync(join(dir, 'sjis.h'), 'latin1'), '\x83\x65=2\n');
    assert.ok(!existsSync(join(dir, 'gone.h')));
    assert.deepEqual(await git.read('diff', '--name-only', '--diff-filter=U'), []);
  } finally {
    rmSync(dir, { recursive: true });
  }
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
