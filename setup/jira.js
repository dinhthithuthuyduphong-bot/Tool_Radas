// Creates the sample tickets in a real Jira project, with links to the real PRs in the config's repo.
//   node setup/jira.js <PROJECT KEY>
// Uses config/config.local.json and .env. Tickets that already exist (same summary) are skipped.
import '../server/env.js';
import { loadConfig } from '../server/config.js';
import { PULLS } from '../mock/sample-repo.js';
import { createTickets } from '../mock/tickets.js';
import { createClient } from './api.js';

const [project] = process.argv.slice(2);
if (!/^[A-Z][A-Z0-9_]*$/.test(project ?? '')) throw new Error('Usage: node setup/jira.js <PROJECT KEY>');
const config = loadConfig();
const { GITHUB_TOKEN, JIRA_USER, JIRA_TOKEN } = process.env;
const { owner, name, webUrl } = config.repo;
const github = createClient(`${config.github.baseUrl}/repos/${owner}/${name}`, { Authorization: `Bearer ${GITHUB_TOKEN}` });
const jira = createClient(config.jira.baseUrl, {
  Authorization: JIRA_USER ? `Basic ${Buffer.from(`${JIRA_USER}:${JIRA_TOKEN}`).toString('base64')}` : `Bearer ${JIRA_TOKEN}`,
});

// Real PR numbers differ from the sample ones, so match by title.
const real = await github('/pulls?state=all&per_page=100');
const find = (number) => {
  const { title } = PULLS.find((p) => p.number === number);
  const pull = real.find((p) => p.title === title);
  if (!pull) throw new Error(`PR "${title}" is missing in ${owner}/${name}. Run setup/github.js first.`);
  return pull;
};
const tickets = createTickets({
  pr: (number) => `${webUrl}/pull/${find(number).number}`,
  commit: (number) => `${webUrl}/commit/${find(number).head.sha}`,
});
tickets.forEach((t) => t.describe('CHECK')); // stops here if a PR is missing, before anything is created

const query = new URLSearchParams({ jql: `project = "${project}"`, fields: 'summary', maxResults: 100 });
const existing = (await jira(`${config.jira.searchPath}?${query}`)).issues;
const { issueTypes } = await jira(`/rest/api/2/project/${project}`);
const type = issueTypes.find((t) => t.name === 'Task') ?? issueTypes.find((t) => !t.subtask);

for (const { summary, describe } of tickets) {
  const found = existing.find((i) => i.fields.summary === summary);
  if (found) {
    console.log(`${found.key}  already exists  ${summary}`);
    continue;
  }
  const { key } = await jira('/rest/api/2/issue', {
    method: 'POST', body: { fields: { project: { key: project }, issuetype: { id: type.id }, summary } },
  });
  // The description contains the ticket's own number, so it can only be written afterwards.
  await jira(`/rest/api/2/issue/${key}`, { method: 'PUT', body: { fields: { description: describe(key) } } });
  console.log(`${key}  created  ${summary}`);
}
