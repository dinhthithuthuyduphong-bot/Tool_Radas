import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HttpError } from '../../server/errors.js';

const CONTEXT_LINES = 4;

// Nội dung được giữ ở dạng latin1 (1 ký tự = 1 byte) để không làm hỏng file dùng bảng mã khác UTF-8.
const toText = (raw) => Buffer.from(raw, 'latin1').toString('utf8');
const toRaw = (text) => Buffer.from(text, 'utf8').toString('latin1');

// Tách nội dung thành các phần: chuỗi (không conflict) hoặc { ours, theirs }. null nếu dấu conflict bị lỗi.
export function splitConflicts(content) {
  const parts = [''];
  let block = null;
  let side = null;
  for (const line of content.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    if (/^<{7} /.test(line)) {
      if (block) return null;
      block = { ours: '', theirs: '' };
      side = 'ours';
    } else if (block && side === 'ours' && /^={7}\r?\n$/.test(line)) {
      side = 'theirs';
    } else if (block && side === 'theirs' && /^>{7} /.test(line)) {
      parts.push(block, '');
      block = null;
    } else if (block) block[side] += line;
    else parts[parts.length - 1] += line;
  }
  return block ? null : parts;
}

// Mô tả conflict của một file cho trang web. File không có đoạn conflict (file nhị phân, một bên đã xóa)
// thì chỉ chọn được nguyên bản của một bên.
export async function describeFile(git, dir, path) {
  const stages = (await git.read('ls-files', '-u', '--', path)).map((l) => l.split(/\s/)[2]);
  const parts = readParts(dir, path);
  if (!parts || parts.length === 1) {
    return { path, blocks: null, ours: stages.includes('2'), theirs: stages.includes('3') };
  }
  const editable = toRaw(toText(parts.map((p) => p.ours ?? p).join(''))) === parts.map((p) => p.ours ?? p).join('')
    && toRaw(toText(parts.map((p) => p.theirs ?? '').join(''))) === parts.map((p) => p.theirs ?? '').join('');
  const lines = (raw) => toText(raw).match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const blocks = parts.flatMap((part, i) => (typeof part === 'string' ? [] : [{
    before: lines(parts[i - 1]).slice(-CONTEXT_LINES).join(''),
    ours: toText(part.ours),
    theirs: toText(part.theirs),
    after: lines(parts[i + 1]).slice(0, CONTEXT_LINES).join(''),
  }]));
  return { path, blocks, editable };
}

function readParts(dir, path) {
  const file = join(dir, path);
  return existsSync(file) ? splitConflicts(readFileSync(file, 'latin1')) : null;
}

// Kiểm tra lựa chọn từ trang web khớp với conflict đang chờ.
export function parseResolution(body, conflict) {
  const user = String(body.user ?? '').replace(/\s+/g, ' ').trim();
  if (!user || user.length > 100) throw new HttpError(400, 'Cần nhập tên của bạn');
  const files = conflict.files.map((file) => {
    const given = body.files?.[file.path];
    if (!file.blocks) {
      if (!['ours', 'theirs'].includes(given?.side)) throw new HttpError(400, `Chưa chọn bản cho ${file.path}`);
      return { path: file.path, side: given.side };
    }
    const choices = file.blocks.map((_, i) => {
      const { choice, text } = given?.blocks?.[i] ?? {};
      if (['ours', 'theirs', 'both'].includes(choice)) return { choice };
      if (choice !== 'custom' || typeof text !== 'string') {
        throw new HttpError(400, `Chưa xử lý đoạn ${i + 1} của ${file.path}`);
      }
      if (!file.editable) throw new HttpError(400, `${file.path} không phải UTF-8 nên không sửa tay được`);
      if (/^(<{7}|>{7}|={7}$)/m.test(text)) throw new HttpError(400, `${file.path} còn dấu conflict`);
      return { choice, text };
    });
    return { path: file.path, choices };
  });
  return { user, files };
}

// Ghi kết quả vào thư mục làm việc và đánh dấu đã xử lý.
export async function applyResolution(git, dir, conflict, { files }, log) {
  const names = { ours: 'giữ bản release', theirs: 'lấy bản kia', both: 'lấy cả hai', custom: 'sửa tay' };
  for (const { path, side, choices } of files) {
    if (side) {
      log('output', `${path}: ${names[side]}`);
      const exists = conflict.files.find((f) => f.path === path)[side];
      if (!exists) {
        await git.run('rm', '-f', '--', path);
        continue;
      }
      await git.run('checkout', `--${side}`, '--', path);
    } else {
      choices.forEach(({ choice }, i) => log('output', `${path}, đoạn ${i + 1}: ${names[choice]}`));
      let index = 0;
      const content = readParts(dir, path)
        .map((part) => (typeof part === 'string' ? part : resolveBlock(part, choices[index++]))).join('');
      writeFileSync(join(dir, path), content, 'latin1');
    }
    await git.run('add', '--', path);
  }
}

function resolveBlock({ ours, theirs }, { choice, text }) {
  if (choice === 'both') return ours + theirs;
  if (choice !== 'custom') return choice === 'ours' ? ours : theirs;
  if (!text) return '';
  // Ô nhập trên web chỉ dùng \n, nên trả lại kiểu xuống dòng của file.
  const newline = /\r\n/.test(ours + theirs) ? '\r\n' : '\n';
  return toRaw(text.replace(/\r\n/g, '\n').replace(/\n?$/, '\n').replaceAll('\n', newline));
}
