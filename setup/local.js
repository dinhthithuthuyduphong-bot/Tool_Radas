// Asks for everything the tool needs to use real systems from this computer.
//   npm run setup
// Writes .env and config/config.local.json, which are never committed. Run it again to change an answer.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { parseEnv, styleText } from 'node:util';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const envFile = at('.env');
const configFile = at('config/config.local.json');
const env = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
const config = existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : {};

let isHidden = false;
const output = new Writable({ write(chunk, encoding, done) { if (!isHidden) process.stdout.write(chunk); done(); } });
const input = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
const lines = input[Symbol.asyncIterator]();

// current: kept when the answer is empty. secret: not shown while typing.
async function ask(label, { current = '', required = false, secret = false, pattern = /^\S+$/, example = '' }) {
  const name = required ? `${styleText('bold', label)} ${styleText('red', '*')}` : `${label} (optional)`;
  const known = current ? ` [${secret ? 'already set' : current}]` : example && ` (${example})`;
  for (;;) {
    process.stdout.write(`${name}${known}: `);
    isHidden = secret;
    const { value, done } = await lines.next();
    isHidden = false;
    if (secret) process.stdout.write('\n');
    if (done) {
      console.error('\nStopped. Nothing was saved.');
      process.exit(1);
    }
    const answer = value.trim() || current;
    if (!answer && !required) return '';
    if (pattern.test(answer)) return answer;
    console.log(answer ? '  This does not look right. Try again.' : '  This is required.');
  }
}

console.log(`${styleText('red', '*')} Required. Press Enter to keep the value in [ ].\n\nGitHub`);
const repo = await ask('Repo', { required: true, current: config.repo && `${config.repo.owner}/${config.repo.name}`, pattern: /^[\w.-]+\/[\w.-]+$/, example: 'owner/sample-bsw' });
env.GITHUB_TOKEN = await ask('Token', { required: true, secret: true, current: env.GITHUB_TOKEN });
console.log('\nJira');
const site = await ask('Site', { required: true, current: config.jira?.baseUrl, pattern: /^https:\/\/[\w.-]+\/?$/, example: 'https://your-name.atlassian.net' });
const project = await ask('Project key', { required: true, current: config.jira?.jql.match(/^project = (\w+)/)?.[1] ?? 'TNR', pattern: /^[A-Z][A-Z0-9_]*$/ });
env.JIRA_USER = await ask('Email of your Jira account', { required: true, current: env.JIRA_USER, pattern: /^\S+@\S+$/ });
env.JIRA_TOKEN = await ask('Token', { required: true, secret: true, current: env.JIRA_TOKEN });
input.close();

// The local Jenkins is created with these, so they can be random.
env.JENKINS_USER ||= 'tool';
env.JENKINS_PASSWORD ||= randomBytes(12).toString('hex');
env.JENKINS_TOKEN ||= `11${randomBytes(16).toString('hex')}`;

const webUrl = `https://github.com/${repo}`;
const [owner, name] = repo.split('/');
Object.assign(config, {
  repo: { owner, name, webUrl, cloneUrl: `${webUrl}.git` },
  github: { baseUrl: 'https://api.github.com' },
  jira: { baseUrl: site.replace(/\/$/, ''), searchPath: '/rest/api/2/search/jql', jql: `project = ${project} ORDER BY updated DESC`, devApplicationType: config.jira?.devApplicationType ?? 'GitHub' },
  jenkins: config.jenkins ?? { baseUrl: 'http://127.0.0.1:8080', path: 'sample-folder/copy-output', params: { source: 'SOURCE_URL', destination: 'DEST_PATH' } },
});
writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
writeFileSync(envFile, `${Object.entries(env).map(([key, value]) => `${key}=${value}`).join('\n')}\n`, { mode: 0o600 });
mkdirSync(at('data/share'), { recursive: true });

console.log(`
Saved. Next:
  npm run jenkins               starts Jenkins with its job (needs Docker). http://127.0.0.1:8080
                                user ${env.JENKINS_USER}, password: JENKINS_PASSWORD in .env
  ${`node setup/jira.js ${project}`.padEnd(28)} creates the sample tickets
  npm run check                 tests every connection without changing anything
  npm start                     starts the tool`);
