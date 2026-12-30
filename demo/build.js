// Builds the static demo for GitHub Pages: the real pages and widgets, with simulated systems.
//   node demo/build.js <output folder> <base path, for example /Tool_Radas>
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [out, base = ''] = process.argv.slice(2);
if (!out || existsSync(out)) throw new Error('Usage: node demo/build.js <new output folder> <base path>');
const root = fileURLToPath(new URL('../', import.meta.url));
for (const path of ['web', 'widgets', 'demo', 'config/config.sample.json',
  ...['chain', 'errors', 'github', 'jira', 'call-api', 'ticket-branches'].map((name) => `server/${name}.js`)]) {
  cpSync(join(root, path), join(out, path), { recursive: true });
}

// The site lives in a subfolder, so absolute paths need the base path.
for (const file of readdirSync(out, { recursive: true }).filter((name) => /^(web|widgets)\b.*\.(js|html)$/.test(name))) {
  const text = readFileSync(join(out, file), 'utf8');
  writeFileSync(join(out, file), text.replace(/(['"`])\/(web|widgets)\//g, `$1${base}/$2/`));
}

const node = `${base}/demo/node.js`;
const imports = {
  'node:crypto': node, 'node:fs': node, 'node:path': node,
  [`${base}/server/store.js`]: `${base}/demo/store.js`,
  [`${base}/widgets/integration/flow.js`]: `${base}/demo/flow.js`,
  [`${base}/widgets/integration/run-log.js`]: `${base}/demo/run-log.js`,
};
const insert = (html, before, text) => {
  if (html.split(before).length !== 2) throw new Error(`web/index.html must contain ${before} once`);
  return html.replace(before, () => `${text}\n${before}`);
};
let html = readFileSync(join(out, 'web/index.html'), 'utf8');
html = insert(html, '</head>', `  <link rel="stylesheet" href="${base}/demo/demo.css">\n  <script type="importmap">${JSON.stringify({ imports })}</script>`);
html = insert(html, '  <header class="top">', '  <p class="demo-note">Demo with simulated GitHub, Jenkins and Jira. Nothing is pushed or started, and changes stay in this browser.</p>');
html = insert(html, `  <script type="module" src="${base}/web/main.js">`, `  <script type="module" src="${base}/demo/app.js"></script>`);
writeFileSync(join(out, 'index.html'), html);
writeFileSync(join(out, '.nojekyll'), '');
