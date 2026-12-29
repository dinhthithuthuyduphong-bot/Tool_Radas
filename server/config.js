import { existsSync, readFileSync } from 'node:fs';

const dir = new URL('../config/', import.meta.url);

// config.local.json (không commit) ghi đè từng khóa cấp một của config.sample.json.
export function loadConfig() {
  const read = (name) => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
  const local = existsSync(new URL('config.local.json', dir)) ? read('config.local.json') : {};
  return { ...read('config.sample.json'), ...local };
}
