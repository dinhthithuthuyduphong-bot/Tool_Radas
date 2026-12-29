// Turns PR/commit links into the list of commits to apply.

export const parentsOf = async (git, sha) =>
  (await git.read('show', '-s', '--format=%P', sha))[0].split(' ').filter(Boolean);

const hasCommit = (git, sha) => git.check('cat-file', '-e', `${sha}^{commit}`);
const fetchCommit = async (git, sha) => {
  if (!await hasCommit(git, sha)) await git.run('fetch', 'origin', sha);
};

export async function resolveLink(git, github, item, action) {
  if (item.sha) {
    await fetchCommit(git, item.sha);
    return { ...item, action, title: (await git.read('show', '-s', '--format=%s', item.sha))[0], shas: [item.sha] };
  }
  const pull = await github.getPull(item.pull);
  const shas = await resolvePull(git, github, pull, action);
  // Reverts go backwards from the newest commit.
  return { ...item, action, title: pull.title, shas: action === 'revert' ? shas.reverse() : shas };
}

// The result depends on how the PR was merged.
async function resolvePull(git, github, pull, action) {
  const { number, merge_commit_sha: sha } = pull;
  if (!pull.merged) {
    if (action === 'revert') throw new Error(`PR ${number} cannot be reverted because it is not merged`);
    await git.run('fetch', 'origin', `refs/pull/${number}/head`);
    return (await github.getPullCommits(number)).filter((c) => c.parents.length === 1).map((c) => c.sha);
  }
  await fetchCommit(git, sha);
  if (pull.commits === 1 || (await parentsOf(git, sha)).length > 1) return [sha];

  // What remains is a squash (1 commit) or a rebase (every PR commit, same titles).
  const titles = (await github.getPullCommits(number)).map((c) => c.commit.message.split('\n')[0]);
  const merged = (await git.read('log', '--format=%H %s', '-n', String(titles.length), sha)).reverse();
  const isRebase = merged.length === titles.length && merged.every((l, i) => l.slice(41) === titles[i]);
  return isRebase ? merged.map((l) => l.slice(0, 40)) : [sha];
}

// Changes to the same files that may explain a conflict:
// - cherry-pick: made before this commit but missing on the release branch, may need cherry-picking first.
// - revert: made after this commit on the base branch, may need reverting first.
export async function findRelated(git, github, { action, sha, files, baseRef, known, webUrl }) {
  const range = action === 'revert'
    ? [`${sha}..${baseRef}`]
    : ['--cherry-pick', '--right-only', `HEAD...${sha}^1`];
  const lines = await git.read('log', '--no-merges', '--format=%H%x09%an%x09%s', '-n', '10', ...range, '--', ...files);
  if (action !== 'revert') lines.reverse();

  const related = new Map();
  for (const line of lines) {
    const [commit, author, subject] = line.split('\t');
    const pull = (await github.getCommitPulls(commit)).find((p) => p.merged_at);
    if (pull ? known.some((k) => k.pull === pull.number) : known.some((k) => k.sha && commit.startsWith(k.sha))) continue;
    const link = pull ? `${webUrl}/pull/${pull.number}` : `${webUrl}/commit/${commit}`;
    related.set(link, { link, author, title: pull ? `PR ${pull.number}: ${pull.title}` : subject });
  }
  return [...related.values()];
}
