// Fills an EMPTY GitHub repo with the sample base SW, real PRs and real merges.
//   GITHUB_TOKEN=... node setup/github.js <owner>/<repo>
// The token needs Contents, Pull requests and Workflows (read and write). Git uses the access already set up on this machine.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASE_BRANCH, BASE_COMMIT, PULLS, createWork } from '../mock/sample-repo.js';
import { createClient } from './api.js';

const [repo] = process.argv.slice(2);
if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) throw new Error('Usage: node setup/github.js <owner>/<repo>');
const api = createClient(`https://api.github.com/repos/${repo}`, { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` });
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Never touch a repo that already has content.
if ((await api('/branches')).length) throw new Error(`${repo} is not empty. Nothing was changed.`);

const work = mkdtempSync(join(tmpdir(), 'sample-bsw-'));
const { git, commit } = createWork(work);
git('remote', 'add', 'origin', `https://github.com/${repo}.git`);
git('push', '-q', 'origin', 'main');

const merge = async (number, method) => {
  // GitHub needs a moment to work out whether a new PR can be merged.
  for (let attempt = 1; ; attempt++) {
    try {
      await api(`/pulls/${number}/merge`, { method: 'PUT', body: { merge_method: method } });
      return;
    } catch (err) {
      if (attempt === 10 || ![405, 409].includes(err.status)) throw err;
      await wait(2000);
    }
  }
};

for (const { title, method, commits, onBase } of PULLS) {
  const branch = `feature/${title.toLowerCase().replaceAll(' ', '-')}`;
  git('switch', '-qc', branch, 'main');
  for (const args of commits) commit(...args);
  git('push', '-q', 'origin', branch);
  const body = `Sample PR. Merge method: ${method === 'open' ? 'not merged, keep it open' : method}.`;
  const { number, html_url: url } = await api('/pulls', { method: 'POST', body: { title, head: branch, base: 'main', body } });
  if (method !== 'open') await merge(number, method);
  git('switch', '-q', 'main');
  git('pull', '-q', '--ff-only', 'origin', 'main');
  if (title === PULLS[0].title) {
    git('switch', '-qc', BASE_BRANCH);
    commit(...BASE_COMMIT);
    git('push', '-q', 'origin', BASE_BRANCH);
  }
  if (onBase) {
    git('switch', '-q', BASE_BRANCH);
    git('cherry-pick', '-x', `main..${branch}`);
    git('push', '-q', 'origin', BASE_BRANCH);
  }
  console.log(`${url}  ${method.padEnd(6)}  ${title}`);
}
rmSync(work, { recursive: true, force: true });
