import { existsSync, readFileSync } from 'node:fs';

const read = (name) => JSON.parse(readFileSync(new URL(`../config/${name}`, import.meta.url), 'utf8'));

export const loadSampleConfig = () => read('config.sample.json');

// config.local.json (not committed) overrides each top-level key of config.sample.json.
export function loadConfig() {
  const hasLocal = existsSync(new URL('../config/config.local.json', import.meta.url));
  return { ...loadSampleConfig(), ...(hasLocal && read('config.local.json')) };
}
