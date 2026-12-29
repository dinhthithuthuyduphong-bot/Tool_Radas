import { callApi } from './call-api.js';

export function createGithub({ config, env }) {
  const { owner, name } = config.repo;
  const base = `${config.github.baseUrl}/repos/${owner}/${name}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'internal-tool',
    ...(env.GITHUB_TOKEN && { Authorization: `Bearer ${env.GITHUB_TOKEN}` }),
  };
  const get = async (path) => (await callApi('GitHub', base + path, { headers })).json();

  return {
    getPull: (number) => get(`/pulls/${number}`),
    getPullCommits: (number) => get(`/pulls/${number}/commits?per_page=100`),
    // Các branch có commit này là commit mới nhất.
    getBranchesAtHead: (sha) => get(`/commits/${sha}/branches-where-head`),
    dispatch: (workflow, ref) =>
      callApi('GitHub', `${base}/actions/workflows/${workflow}/dispatches`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref }),
      }),
    async listRuns(workflow, filter) {
      const query = new URLSearchParams({ ...filter, per_page: 5 });
      const { workflow_runs: runs } = await get(`/actions/workflows/${workflow}/runs?${query}`);
      return runs.map((r) => ({
        id: r.id,
        label: `#${r.run_number}`,
        status: r.status === 'completed' ? r.conclusion : r.status,
        url: r.html_url,
        startedAt: r.created_at,
      }));
    },
    async listArtifacts(runId) {
      const { artifacts } = await get(`/actions/runs/${runId}/artifacts?per_page=100`);
      return artifacts.filter((a) => !a.expired);
    },
  };
}

// Các lần chạy của mọi target, mới nhất trước.
export async function listTargetRuns(github, targets, filter) {
  const lists = await Promise.all(Object.entries(targets).map(async ([target, workflow]) =>
    (await github.listRuns(workflow, filter)).map((run) => ({ ...run, target }))));
  return lists.flat().sort((a, b) => b.startedAt.localeCompare(a.startedAt) || b.id - a.id);
}
