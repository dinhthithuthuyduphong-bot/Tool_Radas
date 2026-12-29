import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const hideSecrets = (text) => text.replace(/(\/\/)[^/\s@]+@/g, '$1***@');

// Việc cần làm khi lệnh thất bại.
const HINTS = {
  clone: 'Kiểm tra cloneUrl, mạng và quyền truy cập repo của máy chạy tool.',
  fetch: 'Kiểm tra mạng, quyền truy cập repo và commit/PR còn tồn tại.',
  'ls-remote': 'Kiểm tra mạng và quyền truy cập repo.',
  switch: 'Kiểm tra base branch có đúng tên trên GitHub không.',
  commit: 'Xem output của git ở console.',
  push: 'Kiểm tra quyền push và branch protection. GitHub chưa thay đổi gì.',
};
const failure = (command, code) => new Error(`git ${command} thất bại (exit code ${code}). ${HINTS[command] ?? ''}`.trim());

export function createGit(cwd, log) {
  // Không hỏi mật khẩu, không mở editor: thiếu quyền thì báo lỗi ngay thay vì treo.
  const env = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_EDITOR: 'true',
    GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? 'ssh -oBatchMode=yes',
    LC_ALL: 'C.UTF-8',
  };

  // Trả về { code, lines }. visible: đưa lệnh và output ra console.
  const exec = (args, visible, dir = cwd) => new Promise((resolve, reject) => {
    if (visible) log('command', hideSecrets(`git ${args.map(quote).join(' ')}`));
    const child = spawn('git', args, { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const lines = [];
    createInterface({ input: child.stdout }).on('line', (line) => {
      lines.push(line);
      if (visible) log('output', hideSecrets(line));
    });
    createInterface({ input: child.stderr }).on('line', (line) => {
      if (visible) log('output', hideSecrets(line));
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, lines }));
  });

  return {
    code: async (...args) => (await exec(args, true)).code,
    async run(...args) {
      const { code, lines } = await exec(args, true);
      if (code !== 0) throw failure(args[0], code);
      return lines;
    },
    async clone(url, parent) {
      const { code } = await exec(['clone', url, cwd], true, parent);
      if (code !== 0) throw failure('clone', code);
    },
    // Lệnh chỉ đọc, không cần hiện ra console.
    read: async (...args) => (await exec(args, false)).lines,
    check: async (...args) => (await exec(args, false)).code === 0,
  };
}

const quote = (arg) => (/^[\w@%+=:,.\/~^-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`);
