// Tạo repo git mẫu từ thư mục sample-repo, kèm các PR để thử cherry-pick và revert.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../sample-repo', import.meta.url));
export const BASE_BRANCH = 'release/2026.12';

export function createSampleRepo(target) {
  const bare = resolve(target);
  if (existsSync(bare)) return;
  const temp = `${bare}.tmp`;
  const work = `${bare}.work`;
  for (const dir of [temp, work]) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dirname(bare), { recursive: true });

  const identity = ['user.name=Sample Dev', 'user.email=dev@example.invalid', 'commit.gpgsign=false', 'core.autocrlf=false'];
  const run = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const git = (...args) => run('-C', work, ...identity.flatMap((c) => ['-c', c]), ...args);
  const commit = (message, files) => {
    for (const [file, content] of Object.entries(files)) writeFileSync(join(work, file), content);
    git('add', '-A');
    git('commit', '-qm', message);
  };
  const pulls = [];
  const pull = (number, title, method, commits) => {
    const before = git('rev-parse', 'main');
    git('switch', '-qc', `pr-${number}`, 'main');
    for (const [message, files] of commits) commit(message, files);
    git('switch', '-q', 'main');
    if (method === 'merge') git('merge', '-q', '--no-ff', '-m', `Merge pull request #${number}: ${title}`, `pr-${number}`);
    if (method === 'rebase') git('cherry-pick', `main..pr-${number}`);
    if (method === 'squash') {
      git('merge', '-q', '--squash', `pr-${number}`);
      git('commit', '-qm', `${title} (#${number})`);
    }
    pulls.push({
      number, landed: git('rev-list', `${before}..main`).split('\n').filter(Boolean),
      title, merged: method !== 'open',
      merge_commit_sha: method === 'open' ? null : git('rev-parse', 'main'),
      shas: git('rev-list', '--reverse', '-n', String(commits.length), `pr-${number}`).split('\n'),
    });
  };

  run('init', '-q', '--bare', '-b', 'main', temp);
  run('init', '-q', '-b', 'main', work);
  cpSync(source, work, { recursive: true });
  commit('Import sample project', {});
  pull(10, 'Tăng CAN timeout', 'merge', [['Tăng CAN timeout lên 500', { 'src/can.h': '#define CAN_TIMEOUT_MS 500\n' }]]);

  // Base branch tách ra sau PR 10 và đổi VOLTAGE_LIMIT, nên PR 14 sẽ conflict.
  git('switch', '-qc', BASE_BRANCH);
  commit('Hạ VOLTAGE_LIMIT cho bản release', { 'src/voltage.h': '#define VOLTAGE_LIMIT 11\n' });
  git('switch', '-q', 'main');

  pull(12, 'Thêm diagnostic', 'merge', [
    ['Thêm diagnostic', { 'src/diagnostic.h': '#define DIAG_LEVEL 1\n' }],
    ['Tăng mức diagnostic', { 'src/diagnostic.h': '#define DIAG_LEVEL 2\n' }],
  ]);
  pull(13, 'Thêm OTA retry', 'squash', [
    ['wip retry', { 'src/ota.h': '#define OTA_RETRY 1\n' }],
    ['sửa retry', { 'src/ota.h': '#define OTA_RETRY 3\n' }],
  ]);
  pull(14, 'Đổi VOLTAGE_LIMIT', 'merge', [['Đổi VOLTAGE_LIMIT thành 14', { 'src/voltage.h': '#define VOLTAGE_LIMIT 14\n' }]]);
  pull(15, 'Thêm log', 'rebase', [
    ['Thêm log', { 'src/log.h': '#define LOG_LEVEL 1\n' }],
    ['Tăng mức log', { 'src/log.h': '#define LOG_LEVEL 2\n' }],
  ]);
  pull(16, 'PR chưa merge', 'open', [['Thêm watchdog', { 'src/watchdog.h': '#define WATCHDOG_MS 50\n' }]]);

  // PR 18 dựa trên PR 17: chỉ cherry-pick PR 18 thì conflict.
  pull(17, 'Tăng chu kỳ timer', 'merge', [['Tăng chu kỳ timer lên 20', { 'src/timer.h': '#define TIMER_MS 20\n' }]]);
  pull(18, 'Chỉnh timer cho s6hc', 'squash', [['Chỉnh timer thành 30', { 'src/timer.h': '#define TIMER_MS 30\n' }]]);

  git('push', '-q', temp, 'main', BASE_BRANCH, ...pulls.map((p) => `pr-${p.number}:refs/pull/${p.number}/head`));
  writeFileSync(join(temp, 'sample-pulls.json'), JSON.stringify(pulls));
  rmSync(work, { recursive: true, force: true });
  renameSync(temp, bare);
}

export const readPulls = (repoDir) => JSON.parse(readFileSync(join(repoDir, 'sample-pulls.json'), 'utf8'));

export function gitRead(repoDir, ...args) {
  return execFileSync('git', ['--git-dir', repoDir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
