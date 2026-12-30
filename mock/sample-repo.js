// The sample git repo: content from the sample-repo folder, with PRs for trying cherry-pick and revert.
// Also used by setup/github.js to fill a real GitHub repo.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../sample-repo', import.meta.url));
export const BASE_BRANCH = 'release/2026.12';

// Every way a PR can end up on the main branch. The base branch forks after the first PR.
// onBase: not merged, but its commits were cherry-picked onto the base branch.
const define = (name, value) => `#define ${name} ${value}\n`;
export const PULLS = [
  { number: 10, title: 'Raise CAN timeout', method: 'merge', commits: [
    ['Raise CAN timeout to 500', { 'src/can.h': define('CAN_TIMEOUT_MS', 500) }]] },
  { number: 12, title: 'Add diagnostics', method: 'merge', commits: [
    ['Add diagnostics', { 'src/diagnostic.h': define('DIAG_LEVEL', 1) }],
    ['Raise diagnostics level', { 'src/diagnostic.h': define('DIAG_LEVEL', 2) }]] },
  { number: 13, title: 'Add OTA retry', method: 'squash', commits: [
    ['wip retry', { 'src/ota.h': define('OTA_RETRY', 1) }],
    ['fix retry', { 'src/ota.h': define('OTA_RETRY', 3) }]] },
  // Conflicts with BASE_COMMIT.
  { number: 14, title: 'Change VOLTAGE_LIMIT', method: 'merge', commits: [
    ['Change VOLTAGE_LIMIT to 14', { 'src/voltage.h': define('VOLTAGE_LIMIT', 14) }]] },
  { number: 15, title: 'Add logging', method: 'rebase', commits: [
    ['Add logging', { 'src/log.h': define('LOG_LEVEL', 1) }],
    ['Raise log level', { 'src/log.h': define('LOG_LEVEL', 2) }]] },
  { number: 16, title: 'Add watchdog', method: 'open', commits: [
    ['Add watchdog', { 'src/watchdog.h': define('WATCHDOG_MS', 50) }],
    ['Raise watchdog time', { 'src/watchdog.h': define('WATCHDOG_MS', 80) }]] },
  // PR 18 builds on PR 17: cherry-picking only PR 18 conflicts.
  { number: 17, title: 'Raise timer period', method: 'merge', commits: [
    ['Raise timer period to 20', { 'src/timer.h': define('TIMER_MS', 20) }]] },
  { number: 18, title: 'Tune timer for s6hc', method: 'squash', commits: [
    ['Set timer to 30', { 'src/timer.h': define('TIMER_MS', 30) }]] },
  { number: 19, title: 'Raise brownout limit', method: 'open', onBase: true, commits: [
    ['Raise brownout limit to 9', { 'src/brownout.h': define('BROWNOUT_LIMIT', 9) }]] },
];
export const BASE_COMMIT = ['Lower VOLTAGE_LIMIT for the release', { 'src/voltage.h': define('VOLTAGE_LIMIT', 11) }];

// git in a working folder that holds a copy of the sample project.
export function createWork(work) {
  const identity = ['user.name=Sample Dev', 'user.email=dev@example.invalid', 'commit.gpgsign=false', 'core.autocrlf=false'];
  const git = (...args) => execFileSync('git', ['-C', work, ...identity.flatMap((c) => ['-c', c]), ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const commit = (message, files) => {
    for (const [file, content] of Object.entries(files)) writeFileSync(join(work, file), content);
    git('add', '-A');
    git('commit', '-qm', message);
  };
  mkdirSync(work, { recursive: true });
  git('init', '-q', '-b', 'main');
  cpSync(source, work, { recursive: true });
  commit('Import sample project', {});
  return { git, commit };
}

export function createSampleRepo(target) {
  const bare = resolve(target);
  if (existsSync(bare)) return;
  const temp = `${bare}.tmp`;
  const work = `${bare}.work`;
  for (const dir of [temp, work]) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dirname(bare), { recursive: true });

  const { git, commit } = createWork(work);
  const pulls = PULLS.map(({ number, title, method, commits, onBase }) => {
    const before = git('rev-parse', 'main');
    const branch = `pr-${number}`;
    git('switch', '-qc', branch, 'main');
    for (const args of commits) commit(...args);
    git('switch', '-q', 'main');
    if (method === 'merge') git('merge', '-q', '--no-ff', '-m', `Merge pull request #${number}: ${title}`, branch);
    if (method === 'rebase') git('cherry-pick', `main..${branch}`);
    if (method === 'squash') {
      git('merge', '-q', '--squash', branch);
      git('commit', '-qm', `${title} (#${number})`);
    }
    const merged = method !== 'open';
    const landed = git('rev-list', `${before}..main`).split('\n').filter(Boolean);
    if (number === PULLS[0].number) {
      git('switch', '-qc', BASE_BRANCH);
      commit(...BASE_COMMIT);
    }
    if (onBase) {
      git('switch', '-q', BASE_BRANCH);
      git('cherry-pick', '-x', `main..${branch}`);
    }
    git('switch', '-q', 'main');
    return {
      number, landed, title, merged, state: merged ? 'closed' : 'open', base: { ref: 'main' },
      merge_commit_sha: merged ? git('rev-parse', 'main') : null,
      shas: git('rev-list', '--reverse', '-n', String(commits.length), branch).split('\n'),
    };
  });

  git('init', '-q', '--bare', '-b', 'main', temp);
  git('push', '-q', temp, 'main', BASE_BRANCH, ...pulls.map((p) => `pr-${p.number}:refs/pull/${p.number}/head`));
  writeFileSync(join(temp, 'sample-pulls.json'), JSON.stringify(pulls));
  rmSync(work, { recursive: true, force: true });
  renameSync(temp, bare);
}

export const readPulls = (repoDir) => JSON.parse(readFileSync(join(repoDir, 'sample-pulls.json'), 'utf8'));

export function gitRead(repoDir, ...args) {
  return execFileSync('git', ['--git-dir', repoDir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
