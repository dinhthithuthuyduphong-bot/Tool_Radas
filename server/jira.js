import { callApi } from './call-api.js';
import { HttpError } from './errors.js';

export function createJira({ config, env }) {
  const { baseUrl, searchPath, jql, devApplicationType } = config.jira;
  // Jira Cloud: email + API token. Jira Server/Data Center: chỉ cần personal access token.
  const auth = env.JIRA_USER
    ? `Basic ${Buffer.from(`${env.JIRA_USER}:${env.JIRA_TOKEN}`).toString('base64')}`
    : `Bearer ${env.JIRA_TOKEN}`;
  const headers = { Accept: 'application/json', ...(env.JIRA_TOKEN && { Authorization: auth }) };
  const get = async (path) => (await callApi('Jira', baseUrl + path, { headers })).json();
  const fields = 'summary,description,status,priority,assignee,updated';

  return {
    issueUrl: (key) => `${baseUrl}/browse/${key}`,
    getIssue: (key) => get(`/rest/api/2/issue/${key}?fields=${fields}`),
    async search() {
      return (await get(`${searchPath}?${new URLSearchParams({ jql, fields, maxResults: 50 })}`)).issues;
    },
    // Commit hiện trong mục Development của ticket. Đây là API nội bộ của Jira, không có tài liệu
    // chính thức, nên cần thử lại trên Jira thật.
    async getLinkedCommits(key) {
      const { id } = await get(`/rest/api/2/issue/${key}?fields=summary`);
      const query = new URLSearchParams({
        issueId: id, applicationType: devApplicationType, dataType: 'repository',
      });
      const { detail = [] } = await get(`/rest/dev-status/1.0/issue/detail?${query}`);
      return detail.flatMap((d) => d.repositories ?? []).flatMap((r) => r.commits ?? []);
    },
  };
}

export function parseTicketKey(value) {
  const key = String(value ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) throw new HttpError(400, 'Mã ticket không hợp lệ, ví dụ đúng: TNR-101');
  return key;
}
