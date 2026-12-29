import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

// Sửa các file .sh. files là danh sách file git quản lý. Trả về các file đã sửa.
export function applyEdits(dir, files, { tag, f195, bswPath }, options) {
  const inConfigDir = files.filter((f) => f.split('/').slice(0, -1).includes(options.configDir));
  const configs = inConfigDir.filter((f) => /^bsw_config.*\.sh$/.test(basename(f)));
  if (!configs.length) throw new Error(`Không thấy file bsw_config*.sh nào trong thư mục ${options.configDir}`);

  const tagLine = new RegExp(`^([ \\t]*(?:export[ \\t]+)?${options.tagVariable}=)("[^"\\r\\n]*"|[^\\s#]*)`, 'gm');
  for (const file of configs) replaceOne(dir, file, options.tagVariable, tagLine, (_, start) => `${start}"${tag}"`);

  for (const { model, value } of f195) {
    const file = only(configs, `bsw_config_${model}.sh`);
    replaceOne(dir, file, 'F195', /^([ \t]*[^#\r\n]*F195[^{\r\n]*)\{[^}\r\n]*\}/gm, (_, start) => start + value);
  }

  const script = only(files, options.otaScript);
  replaceOne(dir, script, 'bsw_path', /^([ \t]*(?:export[ \t]+)?bsw_path=)"[^"\r\n]*"/gm,
    (_, start) => `${start}"${bswPath}"`);
  return [...configs, script];
}

function only(files, name) {
  const found = files.filter((f) => basename(f) === name);
  if (found.length !== 1) throw new Error(`Cần đúng 1 file ${name}, tìm thấy ${found.length}`);
  return found[0];
}

function replaceOne(dir, file, label, pattern, replacer) {
  const path = join(dir, file);
  const original = readFileSync(path);
  const content = original.toString('utf8');
  if (!Buffer.from(content).equals(original)) throw new Error(`${file} không phải UTF-8`);
  const count = content.match(pattern)?.length ?? 0;
  if (count !== 1) throw new Error(`${file}: cần đúng 1 dòng ${label}, tìm thấy ${count}`);
  writeFileSync(path, content.replace(pattern, replacer));
}
