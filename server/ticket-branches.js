import { HttpError } from './errors.js';
import { parseTicketKey } from './jira.js';

// Ticket -> commit gắn với ticket trên Jira -> branch đang có commit đó ở đầu.
export async function findTicketBranches({ jira, github, webUrl }, ticket) {
  const key = parseTicketKey(ticket);
  const commits = (await jira.getLinkedCommits(key))
    .filter((c) => c.url.toLowerCase().startsWith(`${webUrl.toLowerCase()}/`))
    .sort((a, b) => Date.parse(b.authorTimestamp) - Date.parse(a.authorTimestamp))
    .slice(0, 10);
  if (!commits.length) throw new HttpError(404, `${key} chưa có commit nào gắn với repo`);

  const found = await Promise.all(commits.map((c) => github.getBranchesAtHead(c.id)));
  const branches = new Map(found.flat().map((b) => [b.name, { name: b.name, sha: b.commit.sha }]));
  if (!branches.size) {
    throw new HttpError(404, `Không có branch nào có commit mới nhất thuộc ${key}`);
  }
  return [...branches.values()];
}

export async function getTicketBranch(services, ticket, name) {
  const branch = (await findTicketBranches(services, ticket)).find((b) => b.name === name);
  if (!branch) throw new HttpError(400, 'Branch không thuộc ticket này');
  return branch;
}
