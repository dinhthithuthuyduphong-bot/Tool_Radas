import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { applyEdits } from './edits.js';
import { createGit } from './git.js';

// Chạy toàn bộ luồng integration. Chỉ bước cuối cùng mới đẩy dữ liệu lên GitHub.
// pause(conflict) dừng chờ người dùng xử lý conflict, throw nếu người dùng hủy.
export async function runIntegration({ input, config, github, log, pause }) {
  const { repo, integration: options } = config;
  const workspaces = resolve(config.dataDir, 'workspaces');
  const dir = join(workspaces, repo.name);
  const git = createGit(dir, log);
  const { ticket, baseBranch, releaseBranch, tag } = input;

  log('step', `Chuẩn bị ${ticket}`);
  const cloneUrl = /:/.test(repo.cloneUrl) ? repo.cloneUrl : resolve(repo.cloneUrl);
  if (existsSync(dir)) {
    await git.run('remote', 'set-url', 'origin', cloneUrl);
    await git.run('fetch', '--prune', 'origin');
    await git.run('reset', '--hard');
    await git.run('clean', '-fd');
  } else {
    mkdirSync(workspaces, { recursive: true });
    await git.clone(cloneUrl, workspaces);
  }
  if (options.gitUser) {
    await git.run('config', 'user.name', options.gitUser.name);
    await git.run('config', 'user.email', options.gitUser.email);
  }
  const refs = [`refs/heads/${releaseBranch}`, `refs/tags/${tag}`];
  const existing = await git.run('ls-remote', 'origin', ...refs);
  if (existing.length) throw new Error(`Đã có trên GitHub: ${existing.map((l) => l.split('\t')[1]).join(', ')}`);

  const picks = await resolveLinks(git, github, input.cherryPick, 'cherry-pick');
  const reverts = await resolveLinks(git, github, input.revert, 'revert');

  log('step', `Tạo ${releaseBranch} từ commit mới nhất của ${baseBranch}`);
  await git.run('switch', '--no-track', '-C', releaseBranch, `refs/remotes/origin/${baseBranch}`);
  await git.run('log', '-1', '--oneline');

  for (const { link, shas } of picks) {
    log('step', `Cherry-pick ${link}`);
    for (const sha of shas) await applyCommit(git, dir, 'cherry-pick', sha, log, pause);
  }
  for (const { link, shas } of reverts) {
    log('step', `Revert ${link}`);
    for (const sha of shas) await applyCommit(git, dir, 'revert', sha, log, pause);
  }

  log('step', 'Sửa tag name, F195 và bsw_path');
  const tracked = (await git.read('ls-files', '-z')).join('\n').split('\0').filter(Boolean);
  const changed = applyEdits(dir, tracked, input, options, (text) => log('warning', text));
  await git.run('diff', '-U0', '--', ...changed);

  log('step', 'Commit, tạo tag và push');
  const message = `${ticket} SW INT trigger auto for ${tag}`;
  await git.run('add', '--', ...changed);
  await git.run('commit', '-m', message);
  await git.run('tag', '-f', '-a', tag, '-m', message);
  // --atomic: branch và tag cùng lên hoặc cùng không.
  await git.run('push', '--atomic', 'origin', ...refs);
  log('step', `Xong: ${repo.webUrl}/tree/${releaseBranch}`);
}

const parentsOf = async (git, sha) => (await git.read('show', '-s', '--format=%P', sha))[0].split(' ').filter(Boolean);

async function resolveLinks(git, github, links, action) {
  const result = [];
  for (const item of links) {
    const shas = item.sha ? [item.sha] : await resolvePull(git, github, item, action);
    for (const sha of shas) {
      if (!await git.check('cat-file', '-e', `${sha}^{commit}`)) await git.run('fetch', 'origin', sha);
    }
    // Revert phải đi ngược từ commit mới nhất.
    result.push({ link: item.link, shas: action === 'revert' ? shas.reverse() : shas });
  }
  return result;
}

// PR -> danh sách commit cần áp dụng, tùy PR được merge kiểu nào.
async function resolvePull(git, github, { pull: number, link }, action) {
  const pull = await github.getPull(number);
  if (!pull.merged) {
    if (action === 'revert') throw new Error(`Không revert được PR chưa merge: ${link}`);
    await git.run('fetch', 'origin', `refs/pull/${number}/head`);
    return (await github.getPullCommits(number)).filter((c) => c.parents.length === 1).map((c) => c.sha);
  }
  const sha = pull.merge_commit_sha;
  if (!await git.check('cat-file', '-e', `${sha}^{commit}`)) await git.run('fetch', 'origin', sha);
  if (pull.commits === 1 || (await parentsOf(git, sha)).length > 1) return [sha];

  // Còn lại là squash (1 commit) hoặc rebase (đủ số commit của PR, giữ nguyên tiêu đề).
  const titles = (await github.getPullCommits(number)).map((c) => c.commit.message.split('\n')[0]);
  const merged = (await git.read('log', '--format=%H %s', '-n', String(titles.length), sha)).reverse();
  const isRebase = merged.length === titles.length && merged.every((l, i) => l.slice(41) === titles[i]);
  return isRebase ? merged.map((l) => l.slice(0, 40)) : [sha];
}

async function applyCommit(git, dir, action, sha, log, pause) {
  const marker = action === 'revert' ? 'REVERT_HEAD' : 'CHERRY_PICK_HEAD';
  const head = async () => (await git.read('rev-parse', 'HEAD'))[0];
  const unmerged = () => git.read('-c', 'core.quotePath=false', 'diff', '--name-only', '--diff-filter=U');
  const inProgress = () => git.check('rev-parse', '-q', '--verify', marker);
  const hasMarkers = (file) => existsSync(join(dir, file)) && /^<{7} /m.test(readFileSync(join(dir, file), 'utf8'));

  const before = await head();
  const mainline = (await parentsOf(git, sha)).length > 1 ? ['-m', '1'] : [];
  const flag = action === 'revert' ? '--no-edit' : '-x';
  let code = await git.code(action, flag, ...mainline, sha);
  if (code === 0) return;

  const files = await unmerged();
  if (files.length) {
    await git.run('status', '--short');
    await git.run('diff');
    const withMarkers = files.filter(hasMarkers);
    for (;;) {
      await pause({ files, dir, action, sha });
      const open = await unmerged();
      const left = files.filter((f) => (withMarkers.includes(f) ? hasMarkers(f) : open.includes(f)));
      if (!left.length) break;
      log('error', `Chưa xử lý xong: ${left.join(', ')}. File không có dấu <<<<<<< cần tự chạy git add hoặc git rm.`);
    }
    if (!await inProgress()) {
      if (await head() === before) throw new Error(`${action} đã bị hủy trong thư mục làm việc`);
      return; // người dùng đã tự --continue
    }
    const open = await unmerged();
    if (open.length) await git.run('add', '--', ...open);
    code = await git.code(action, '--continue');
    if (code === 0) return;
  }

  // Commit rỗng: exit code 1 và không có thay đổi nào (lỗi khác là 128). Riêng revert rỗng không để lại REVERT_HEAD.
  const isClean = !(await unmerged()).length && await git.check('diff', '--quiet', 'HEAD');
  const pending = await inProgress();
  if (code !== 1 || !isClean || (!pending && action !== 'revert')) throw new Error(`git ${action} ${sha} thất bại`);
  log('step', `Bỏ qua ${sha.slice(0, 10)}: không tạo ra thay đổi nào so với branch hiện tại`);
  if (pending) await git.run(action, '--skip');
}
