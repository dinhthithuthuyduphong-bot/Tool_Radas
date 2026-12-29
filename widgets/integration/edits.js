import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

// Sửa file config và script. files là danh sách file git quản lý. Trả về các file đã sửa.
export function applyEdits(dir, files, { tag, f195, bswPath }, options, warn) {
  const configs = files.filter((f) =>
    f.split('/').slice(0, -1).includes(options.configDir) && /^bsw_config.*\.(sh|json)$/.test(basename(f)));
  const changed = new Set();
  const replace = (file, label, pattern, replacement) => {
    const count = replaceInFile(join(dir, file), pattern, replacement);
    if (count > 1) throw new Error(`${file}: có ${count} dòng ${label}, không biết sửa dòng nào`);
    if (count === 1) changed.add(file);
    return count === 1;
  };

  const tagged = configs.filter((file) => {
    const pattern = file.endsWith('.json')
      ? new RegExp(`("${options.tagField}"\\s*:\\s*)"[^"\\r\\n]*"`, 'g')
      : new RegExp(`^([ \\t]*(?:export[ \\t]+)?${options.tagField}=)("[^"\\r\\n]*"|[^\\s#]*)`, 'gm');
    const found = replace(file, options.tagField, pattern, `"${tag}"`);
    if (!found) warn(`Không sửa tag trong ${file}: không có trường ${options.tagField}`);
    return found;
  });
  if (!tagged.length) {
    throw new Error(`Không có file bsw_config* nào trong thư mục ${options.configDir} có trường ${options.tagField}`);
  }

  for (const { model, value } of f195) {
    const names = [`bsw_config_${model}.sh`, `bsw_config_${model}.json`];
    const pattern = /^([ \t]*[^#\r\n]*F195[^{\r\n]*)\{[^}\r\n]*\}/gm;
    const found = configs.filter((f) => names.includes(basename(f)) && replace(f, 'F195', pattern, value));
    if (found.length !== 1) {
      throw new Error(`Cần đúng 1 file ${names.join(' hoặc ')} có F195 dạng {..}, tìm thấy ${found.length}`);
    }
  }

  const scripts = files.filter((f) => basename(f) === options.otaScript);
  if (scripts.length !== 1) throw new Error(`Cần đúng 1 file ${options.otaScript}, tìm thấy ${scripts.length}`);
  const pathLine = /^([ \t]*(?:export[ \t]+)?bsw_path=)"[^"\r\n]*"/gm;
  if (!replace(scripts[0], 'bsw_path', pathLine, `"${bswPath}"`)) {
    throw new Error(`${scripts[0]}: không có dòng bsw_path=""`);
  }
  return [...changed];
}

// Chỉ ghi file khi có đúng 1 chỗ khớp. Trả về số chỗ khớp.
function replaceInFile(path, pattern, replacement) {
  const original = readFileSync(path);
  const content = original.toString('utf8');
  if (!Buffer.from(content).equals(original)) throw new Error(`${path} không phải UTF-8`);
  const count = content.match(pattern)?.length ?? 0;
  if (count === 1) writeFileSync(path, content.replace(pattern, (_, start) => start + replacement));
  return count;
}
