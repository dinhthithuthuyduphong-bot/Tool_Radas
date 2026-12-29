// Giả lập Jira với các ticket mẫu. Commit gắn với ticket được đọc từ repo git mẫu.
import { createMockServer, json, page } from './http.js';
import { BASE_BRANCH, gitRead } from './sample-repo.js';

const createTickets = (webUrl) => [
  {
    id: '10101', key: 'TNR-101', summary: 'SW Integration s6hc 1.0.0', status: 'Open', priority: 'High', assignee: 'An',
    description: `Yêu cầu integration cho s6hc.

Base branch: ${BASE_BRANCH}
Release branch: int/TNR-101
Tag name: SAMPLE_BSW_1.0.0
F195: s6hc = 66 77 88
Cherry-pick: ${webUrl}/pull/12; ${webUrl}/pull/13
Revert: ${webUrl}/pull/10`,
  },
  {
    id: '10102', key: 'TNR-102', summary: 'SW Integration có conflict khi cherry-pick', status: 'Open', priority: 'High', assignee: 'Bình',
    description: `Ticket mẫu để thử xử lý conflict: PR 14 sửa cùng dòng với base branch.

Base branch: ${BASE_BRANCH}
Release branch: int/TNR-102
Tag name: SAMPLE_BSW_1.0.1
F195: s7ev = 44 55 66
Cherry-pick: ${webUrl}/pull/14`,
  },
  {
    id: '10103', key: 'TNR-103', summary: 'SW Integration chỉ đổi tag', status: 'In Progress', priority: 'Medium', assignee: null,
    description: `Không có cherry-pick, revert hay F195.

Base branch: main
Release branch: int/TNR-103
Tag name: SAMPLE_BSW_1.1.0`,
  },
  {
    id: '10104', key: 'TNR-104', summary: 'SW Integration, ticket viết tự do', status: 'Open', priority: 'Medium', assignee: 'Chi',
    description: `Hi team, nhờ mọi người làm bản mới cho s7ev.

* Tag name là *SAMPLE_BSW_1.2.0*, base branch = {{${BASE_BRANCH}}}
* F195 của s7ev đổi thành 77 88 99
* Nhờ cherry pick [PR diagnostic|${webUrl}/pull/12] và ${webUrl}/pull/15, sau đó revert giúp ${webUrl}/pull/10.

Tham khảo thêm ${webUrl}/pull/14 (không cần lấy).`,
  },
  {
    id: '10105', key: 'TNR-105', summary: 'SW Integration thiếu PR liên quan', status: 'Open', priority: 'High', assignee: 'Bình',
    description: `Ticket mẫu để thử nút Kiểm tra: PR 18 dựa trên PR 17, nhưng ticket không nhắc tới PR 17.

Base branch: ${BASE_BRANCH}
Release branch: int/TNR-105
Tag name: SAMPLE_BSW_1.3.0
Cherry-pick: ${webUrl}/pull/12; ${webUrl}/pull/18`,
  },
];

export function createMockJira({ repoDir, webUrl }) {
  const tickets = createTickets(webUrl);
  const updated = new Date().toISOString();
  const toIssue = ({ id, key, summary, description, status, priority, assignee }) => ({
    id, key,
    fields: {
      summary, description, updated,
      status: { name: status },
      priority: { name: priority },
      assignee: assignee && { displayName: assignee },
    },
  });

  return createMockServer(({ res, url }) => {
    const path = url.pathname;
    if (path === '/rest/api/2/search') return json(res, { issues: tickets.map(toIssue) });
    const key = path.match(/^\/(?:rest\/api\/2\/issue|browse)\/([A-Z]+-\d+)$/)?.[1];
    const ticket = tickets.find((t) => t.key === key || (!key && t.id === url.searchParams.get('issueId')));
    if (!ticket) return false;
    if (path.startsWith('/browse/')) return page(res, `${ticket.key} (giả lập)\n${ticket.summary}\n\n${ticket.description}`);
    if (key) return json(res, toIssue(ticket));
    if (path !== '/rest/dev-status/1.0/issue/detail') return false;

    const log = gitRead(repoDir, 'log', '--branches', '--format=%H%x09%aI%x09%s', '--perl-regexp', `--grep=\\b${ticket.key}\\b`);
    const commits = log.split('\n').filter(Boolean).map((line) => {
      const [id, authorTimestamp, message] = line.split('\t');
      return { id, authorTimestamp, message, url: `${webUrl}/commit/${id}` };
    });
    return json(res, { errors: [], detail: [{ repositories: commits.length ? [{ name: 'sample-bsw', url: webUrl, commits }] : [] }] });
  });
}
