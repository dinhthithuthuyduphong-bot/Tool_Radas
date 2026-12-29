// Creates the sample git repo from the sample-repo folder, with PRs for trying cherry-pick and revert.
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
  pull(10, 'Raise CAN timeout', 'merge', [['Raise CAN timeout to 500', { 'src/can.h': '#define CAN_TIMEOUT_MS 500\n' }]]);

  // The base branch forks after PR 10 and changes VOLTAGE_LIMIT, so PR 14 conflicts.
  git('switch', '-qc', BASE_BRANCH);
  commit('Lower VOLTAGE_LIMIT for the release', { 'src/voltage.h': '#define VOLTAGE_LIMIT 11\n' });
  git('switch', '-q', 'main');

  pull(12, 'Add diagnostics', 'merge', [
    ['Add diagnostics', { 'src/diagnostic.h': '#define DIAG_LEVEL 1\n' }],
    ['Raise diagnostics level', { 'src/diagnostic.h': '#define DIAG_LEVEL 2\n' }],
  ]);
  pull(13, 'Add OTA retry', 'squash', [
    ['wip retry', { 'src/ota.h': '#define OTA_RETRY 1\n' }],
    ['fix retry', { 'src/ota.h': '#define OTA_RETRY 3\n' }],
  ]);
  pull(14, 'Change VOLTAGE_LIMIT', 'merge', [['Change VOLTAGE_LIMIT to 14', { 'src/voltage.h': '#define VOLTAGE_LIMIT 14\n' }]]);
  pull(15, 'Add logging', 'rebase', [
    ['Add logging', { 'src/log.h': '#define LOG_LEVEL 1\n' }],
    ['Raise log level', { 'src/log.h': '#define LOG_LEVEL 2\n' }],
  ]);
  pull(16, 'Unmerged PR', 'open', [['Add watchdog', { 'src/watchdog.h': '#define WATCHDOG_MS 50\n' }]]);

  // PR 18 builds on PR 17: cherry-picking only PR 18 conflicts.
  pull(17, 'Raise timer period', 'merge', [['Raise timer period to 20', { 'src/timer.h': '#define TIMER_MS 20\n' }]]);
  pull(18, 'Tune timer for s6hc', 'squash', [['Set timer to 30', { 'src/timer.h': '#define TIMER_MS 30\n' }]]);

  git('push', '-q', temp, 'main', BASE_BRANCH, ...pulls.map((p) => `pr-${p.number}:refs/pull/${p.number}/head`));
  writeFileSync(join(temp, 'sample-pulls.json'), JSON.stringify(pulls));
  rmSync(work, { recursive: true, force: true });
  renameSync(temp, bare);
}

export const readPulls = (repoDir) => JSON.parse(readFileSync(join(repoDir, 'sample-pulls.json'), 'utf8'));

export function gitRead(repoDir, ...args) {
  return execFileSync('git', ['--git-dir', repoDir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
