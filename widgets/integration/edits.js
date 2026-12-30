import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

// Edits the config files and the script. files: paths tracked by git. Returns the changed paths.
export function applyEdits(dir, files, { tag, f195, bswPath }, options, warn) {
  const configs = files.filter((f) =>
    f.split('/').slice(0, -1).includes(options.configDir) && /^bsw_config.*\.(sh|json)$/.test(basename(f)));
  const changed = new Set();
  const replace = (file, label, pattern, replacement) => {
    const count = replaceInFile(join(dir, file), pattern, replacement);
    if (count > 1) throw new Error(`${file}: found ${count} ${label} lines, cannot tell which one to change`);
    if (count === 1) changed.add(file);
    return count === 1;
  };

  const tagged = configs.filter((file) => {
    const pattern = file.endsWith('.json')
      ? new RegExp(`("${options.tagField}"\\s*:\\s*)"[^"\\r\\n]*"`, 'g')
      : new RegExp(`^([ \\t]*(?:export[ \\t]+)?${options.tagField}=)("[^"\\r\\n]*"|[^\\s#]*)`, 'gm');
    const found = replace(file, options.tagField, pattern, `"${tag}"`);
    if (!found) warn(`Tag not changed in ${file}: it has no ${options.tagField} field`);
    return found;
  });
  if (!tagged.length) {
    throw new Error(`No bsw_config* file in the ${options.configDir} folder has a ${options.tagField} field`);
  }

  // Tickets write models in capitals, file names do not have to.
  for (const { model, value } of f195) {
    const names = [`bsw_config_${model}.sh`, `bsw_config_${model}.json`];
    const pattern = /^([ \t]*[^#\r\n]*F195[^{\r\n]*)\{[^}\r\n]*\}/gm;
    const found = configs.filter((f) => names.some((name) => name.toLowerCase() === basename(f).toLowerCase()) && replace(f, 'F195', pattern, value));
    if (found.length !== 1) {
      throw new Error(`Expected exactly 1 ${names.join(' or ')} with F195 as {..}, found ${found.length}`);
    }
  }

  const scripts = files.filter((f) => basename(f) === options.otaScript);
  if (scripts.length !== 1) throw new Error(`Expected exactly 1 ${options.otaScript}, found ${scripts.length}`);
  const pathLine = /^([ \t]*(?:export[ \t]+)?bsw_path=)"[^"\r\n]*"/gm;
  if (!replace(scripts[0], 'bsw_path', pathLine, `"${bswPath}"`)) {
    throw new Error(`${scripts[0]}: no bsw_path="" line`);
  }
  return [...changed];
}

// Writes the file only when there is exactly 1 match. Returns the number of matches.
function replaceInFile(path, pattern, replacement) {
  const original = readFileSync(path);
  const content = original.toString('utf8');
  if (!Buffer.from(content).equals(original)) throw new Error(`${path} is not UTF-8`);
  const count = content.match(pattern)?.length ?? 0;
  if (count === 1) writeFileSync(path, content.replace(pattern, (_, start) => start + replacement));
  return count;
}
