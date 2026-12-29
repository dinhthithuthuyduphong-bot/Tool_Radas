import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startEnvironment } from './helpers.js';

let env;
before(async () => { env = await startEnvironment(); });
after(() => env.stop());

test('a sample ticket goes through all 3 widgets', async () => {
  // Widget 1
  const run = await env.integrate('TNR-101');
  assert.equal(run.status, 'success', JSON.stringify(run.lines, null, 1));
  const branch = 'int/TNR-101';
  const show = (file) => env.git('show', `refs/heads/${branch}:${file}`);
  assert.equal(env.git('log', '-1', '--format=%s', branch), 'TNR-101 SW INT trigger auto for SAMPLE_BSW_1.0.0');
  assert.equal(env.git('rev-parse', 'SAMPLE_BSW_1.0.0^{commit}'), env.git('rev-parse', branch));
  assert.match(show('byd/config/bsw_config_s6hc.sh'), /TAG_NAME="SAMPLE_BSW_1.0.0"\nF195=\{66,77,88\}/);
  assert.deepEqual(JSON.parse(show('byd/config/bsw_config_s7ev.json')), { MODEL: 's7ev', TAG_NAME: 'SAMPLE_BSW_1.0.0', F195: '{11,22,33}' });
  assert.match(show('other/bsw_config_demo.sh'), /TAG_NAME="KEEP_ME"/);
  assert.match(show('byd/create_ota.sh'), /^bsw_path="\/srv\/bsw\/v1"$/m);
  assert.match(show('src/diagnostic.h'), /DIAG_LEVEL 2/); // PR 12
  assert.match(show('src/ota.h'), /OTA_RETRY 3/); // PR 13
  assert.match(show('src/can.h'), /CAN_TIMEOUT_MS 100/); // revert PR 10

  // Widget 3 has no output before GitHub Actions has run
  const query = `ticket=TNR-101&branch=${branch}`;
  assert.deepEqual(await env.get(`/api/jenkins/outputs?${query}`), { run: null, outputs: [] });

  // Widget 2
  assert.deepEqual((await env.get('/api/github-actions/branches?ticket=tnr-101')).map((b) => b.name), [branch]);
  assert.equal((await env.post('/api/github-actions/trigger', { ticket: 'TNR-101', branch: 'main', target: 'KmsOn' })).status, 400);
  assert.equal((await env.post('/api/github-actions/trigger', { ticket: 'TNR-101', branch, target: 'KmsOn' })).status, 200);
  const request = { ticket: 'TNR-101', branch, target: 'KmsOn' };
  assert.deepEqual((await env.post('/api/github-actions/trigger', request)).data, { alreadyRunning: true });
  const [action] = await env.waitFor(
    () => env.get(`/api/github-actions/runs?branch=${branch}`), ([r]) => r?.status === 'success');
  assert.equal(action.target, 'KmsOn');
  assert.equal((await env.get(`/api/github-actions/runs?branch=${branch}`)).length, 1);
  assert.deepEqual((await env.post('/api/github-actions/trigger', { ...request, force: true })).data, { ok: true });
  await env.waitFor(() => env.get(`/api/github-actions/runs?branch=${branch}`), (l) => l.length === 2 && l.every((x) => !x.active));

  // Widget 3
  const { outputs: [output] } = await env.get(`/api/jenkins/outputs?${query}`);
  assert.equal(output.name, 'ota_package_KmsOn.zip');
  assert.match(output.url, /\/azure-blob\/.*\.zip\?sig=mock$/);
  const copy = async (destination) => {
    const { data } = await env.post('/api/jenkins/trigger', { ticket: 'TNR-101', branch, source: output.url, destination });
    const find = async () => (await env.get('/api/jenkins/builds')).find((b) => b.queueId === data.queueId);
    return env.waitFor(find, (b) => b && b.status !== 'in_progress');
  };
  const passed = await copy('/mnt/share');
  assert.equal(passed.status, 'success');
  const buildPage = await (await fetch(passed.url)).text();
  assert.ok(buildPage.includes(`"SOURCE_URL": "${output.url}"`) && buildPage.includes('"DEST_PATH": "/mnt/share"'));
  assert.equal((await copy('not-absolute')).status, 'failure');
  const other = await env.post('/api/jenkins/trigger', { ticket: 'TNR-101', branch, source: 'http://x/', destination: '/a' });
  assert.equal(other.status, 409);

  // Running again stops because the branch and tag exist
  const again = await env.integrate('TNR-101');
  assert.equal(again.status, 'failure');
  assert.match(again.lines.at(-1).text, /Already on GitHub/);
});

test('a failed GitHub Actions run has no output to copy', async () => {
  await env.integrate('TNR-103', { bswPath: '/fail' });
  const branch = 'int/TNR-103';
  await env.post('/api/github-actions/trigger', { ticket: 'TNR-103', branch, target: 'KmsOff' });
  const load = () => env.get(`/api/jenkins/outputs?ticket=TNR-103&branch=${branch}`);
  const { run, outputs } = await env.waitFor(load, (o) => o.run?.status === 'failure');
  assert.equal(run.target, 'KmsOff');
  assert.deepEqual(outputs, []);
});
