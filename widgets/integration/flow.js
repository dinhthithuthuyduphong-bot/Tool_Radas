import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { applyResolution, describeFile } from './conflicts.js';
import { applyEdits } from './edits.js';
import { createGit } from './git.js';
import { findRelated, parentsOf, resolveLink } from './links.js';

// Chạy toàn bộ luồng integration. Chỉ lệnh push cuối cùng mới thay đổi GitHub.
// ask(prompt) dừng chờ người dùng trả lời trên trang web, throw nếu người dùng hủy.
export async function runIntegration(context) {
  const { input, config, log, ask } = context;
  const { repo, integration: options } = config;
  const { ticket, baseBranch, releaseBranch, tag } = input;
  const workspace = await prepare(context);
  const { git, dir, baseRef } = workspace;
  const existing = await findExisting(git, input);
  if (existing.length) throw new Error(`Đã có trên GitHub: ${existing.join(', ')}. Hãy đổi tên hoặc xóa trên GitHub trước.`);

  // Tìm hết commit trước, để link sai thì dừng ngay.
  const items = [];
  for (const [action, link] of listLinks(input)) items.push(await resolveLink(git, context.github, link, action));

  log('step', `Tạo ${releaseBranch} từ commit mới nhất của ${baseBranch}`);
  await git.run('switch', '--no-track', '-C', releaseBranch, baseRef);
  await git.run('log', '-1', '--oneline');

  const resolved = [];
  for (const item of items) {
    log('step', `${item.action} ${item.link} (${item.title})`);
    for (const sha of item.shas) await applyWithHelp(context, workspace, item, sha, resolved);
  }

  log('step', 'Sửa tag name, F195 và bsw_path');
  const changed = await editFiles(context, workspace);
  await git.run('diff', '-U0', '--', ...changed);

  log('step', 'Commit và tạo tag');
  const message = `${ticket} SW INT trigger auto for ${tag}`;
  await git.run('add', '--', ...changed);
  await git.run('commit', '-m', message);
  await git.run('tag', '-f', '-a', tag, '-m', message);

  if (resolved.length) {
    log('step', 'Có conflict đã sửa, chờ xác nhận trước khi push');
    await git.run('diff', '--stat', baseRef, 'HEAD');
    const { user } = await ask({ type: 'review', items: resolved, releaseBranch, tag });
    log('output', `${user} đã xác nhận`);
  }
  log('step', 'Push branch và tag');
  // --atomic: branch và tag cùng lên hoặc cùng không.
  await git.run('push', '--atomic', 'origin', `refs/heads/${releaseBranch}`, `refs/tags/${tag}`);
  log('step', `Xong: ${repo.webUrl}/tree/${releaseBranch}`);
}

// Chạy thử, không commit lên branch nào và không push. Trả về báo cáo cho từng link.
export async function checkIntegration(context) {
  const { input, github, log } = context;
  const workspace = await prepare(context);
  const { git, baseRef } = workspace;
  const problems = (await findExisting(git, input)).map((name) => `${name} đã có trên GitHub`);
  await git.run('switch', '--detach', baseRef);

  const items = [];
  // Sau một link lỗi, các link phía sau chạy trên branch thiếu link đó nên kết quả chỉ là dự đoán.
  let uncertain = false;
  for (const [action, link] of listLinks(input)) {
    log('step', `Thử ${action} ${link.link}`);
    const result = { action, link: link.link, title: '', uncertain, related: [] };
    items.push(result);
    try {
      const item = await resolveLink(git, github, link, action);
      result.title = item.title;
      Object.assign(result, await tryItem(context, workspace, item));
    } catch (err) {
      log('error', err.message);
      Object.assign(result, { status: 'error', message: err.message });
    }
    if (['conflict', 'error'].includes(result.status)) uncertain = true;
  }

  log('step', 'Thử sửa tag name, F195 và bsw_path');
  try {
    await git.run('diff', '-U0', '--', ...await editFiles(context, workspace));
  } catch (err) {
    problems.push(err.message);
  }
  await git.run('reset', '--hard');
  log('step', 'Kiểm tra xong, không có gì được push');
  return { items, problems };
}

const listLinks = (input) => [
  ...input.cherryPick.map((link) => ['cherry-pick', link]),
  ...input.revert.map((link) => ['revert', link]),
];

async function prepare({ input, config, log }) {
  const { repo, integration: options } = config;
  const workspaces = resolve(config.dataDir, 'workspaces');
  const dir = join(workspaces, repo.name);
  const git = createGit(dir, log);

  log('step', `Chuẩn bị ${input.ticket}`);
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
  const settings = {
    ...(options.gitUser && { 'user.name': options.gitUser.name, 'user.email': options.gitUser.email }),
    // Tool đọc dấu conflict kiểu "merge", và không tự áp dụng cách sửa cũ.
    'merge.conflictStyle': 'merge',
    'rerere.enabled': 'false',
    'core.quotePath': 'false',
  };
  for (const [name, value] of Object.entries(settings)) await git.check('config', name, value);
  return { git, dir, baseRef: `refs/remotes/origin/${input.baseBranch}` };
}

async function findExisting(git, { releaseBranch, tag }) {
  const lines = await git.run('ls-remote', 'origin', `refs/heads/${releaseBranch}`, `refs/tags/${tag}`);
  return lines.map((l) => l.split('\t')[1].replace(/^refs\/(heads|tags)\//, (_, type) => (type === 'heads' ? 'branch ' : 'tag ')));
}

async function editFiles({ input, config, log }, { git, dir }) {
  const tracked = (await git.read('ls-files', '-z')).join('\n').split('\0').filter(Boolean);
  return applyEdits(dir, tracked, input, config.integration, (text) => log('warning', text));
}

const markerOf = (action) => (action === 'revert' ? 'REVERT_HEAD' : 'CHERRY_PICK_HEAD');
const listUnmerged = (git) => git.read('diff', '--name-only', '--diff-filter=U');

// Trả về { status: 'applied' | 'empty' | 'conflict', files }. Throw nếu git lỗi vì lý do khác.
async function applyCommit(git, action, sha) {
  const mainline = (await parentsOf(git, sha)).length > 1 ? ['-m', '1'] : [];
  const code = await git.code(action, action === 'revert' ? '--no-edit' : '-x', ...mainline, sha);
  const files = await listUnmerged(git);
  if (files.length) return { status: 'conflict', files };
  return { status: await finishCommit(git, action, sha, code) };
}

async function finishCommit(git, action, sha, code) {
  if (code === 0) return 'applied';
  // Commit rỗng: exit code 1 và không có thay đổi nào (lỗi khác là 128). Riêng revert rỗng không để lại REVERT_HEAD.
  const isClean = !(await listUnmerged(git)).length && await git.check('diff', '--quiet', 'HEAD');
  const pending = await git.check('rev-parse', '-q', '--verify', markerOf(action));
  if (code !== 1 || !isClean || (!pending && action !== 'revert')) throw new Error(`git ${action} ${sha} thất bại`);
  if (pending) await git.run(action, '--skip');
  return 'empty';
}

// Gợi ý chỉ để tham khảo, nên lỗi khi tìm không được làm hỏng lần chạy.
async function suggest({ input, config, github, log }, { git, baseRef }, action, sha, files) {
  try {
    return await findRelated(git, github, {
      action, sha, files, baseRef,
      known: action === 'revert' ? input.revert : input.cherryPick,
      webUrl: config.repo.webUrl,
    });
  } catch (err) {
    log('warning', `Không tìm được PR liên quan: ${err.message}`);
    return [];
  }
}

async function tryItem(context, workspace, item) {
  const { git } = workspace;
  const [before] = await git.read('rev-parse', 'HEAD');
  const statuses = [];
  for (const sha of item.shas) {
    const { status, files } = await applyCommit(git, item.action, sha);
    if (status === 'conflict') {
      const related = await suggest(context, workspace, item.action, sha, files);
      await git.run('reset', '--hard', before);
      return { status, files, related };
    }
    statuses.push(status);
  }
  return { status: statuses.every((s) => s === 'empty') ? 'empty' : 'applied' };
}

async function applyWithHelp(context, workspace, item, sha, resolved) {
  const { log, ask } = context;
  const { git, dir } = workspace;
  const { action, link, title } = item;
  const { status, files } = await applyCommit(git, action, sha);
  const logEmpty = () => log('warning', `Bỏ qua ${sha.slice(0, 10)}: không tạo ra thay đổi nào so với branch hiện tại`);
  if (status === 'empty') logEmpty();
  if (status !== 'conflict') return;

  await git.run('status', '--short');
  await git.run('diff');
  const lastChange = async (ref, path) => (await git.read('log', '-1', '--format=%an: %s', ref, '--', path))[0] ?? '';
  const conflict = { type: 'conflict', action, link, title, sha, files: [] };
  for (const path of files) {
    conflict.files.push({
      ...await describeFile(git, dir, path),
      oursBy: await lastChange('HEAD', path),
      theirsBy: await lastChange(sha, path),
    });
  }
  conflict.related = await suggest(context, workspace, action, sha, files);
  const answer = await ask(conflict);

  log('step', `${answer.user} đã sửa conflict`);
  await applyResolution(git, dir, conflict, answer, log);
  const result = await finishCommit(git, action, sha, await git.code(action, '--continue'));
  if (result === 'empty') logEmpty();
  else {
    await git.run('commit', '--amend', '--no-edit', '--quiet',
      '--trailer', `Conflict-resolved-by: ${answer.user}`, '--trailer', `Conflict-files: ${files.join(', ')}`);
  }
  // Hai diff để so sánh khi xác nhận: thay đổi gốc và thay đổi sau khi sửa conflict.
  const range = action === 'revert' ? [sha, `${sha}^1`] : [`${sha}^1`, sha];
  resolved.push({
    action, link, title, files, user: answer.user,
    original: (await git.read('diff', ...range, '--', ...files)).join('\n'),
    result: result === 'empty' ? '' : (await git.read('diff', 'HEAD^1', 'HEAD', '--', ...files)).join('\n'),
  });
}
