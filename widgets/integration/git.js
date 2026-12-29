import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const hideSecrets = (text) => text.replace(/(\/\/)[^/\s@]+@/g, '$1***@');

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
      if (code !== 0) throw new Error(`git ${args[0]} thất bại (exit code ${code})`);
      return lines;
    },
    async clone(url, parent) {
      if ((await exec(['clone', url, cwd], true, parent)).code !== 0) throw new Error('git clone thất bại');
    },
    // Lệnh chỉ đọc, không cần hiện ra console.
    read: async (...args) => (await exec(args, false)).lines,
    check: async (...args) => (await exec(args, false)).code === 0,
  };
}

const quote = (arg) => (/^[\w@%+=:,.\/~^-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`);
