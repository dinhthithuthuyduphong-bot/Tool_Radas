import { callApi } from '../../server/call-api.js';
import { createCiWidget } from '../../server/ci-widget.js';

export default function create({ config, env }) {
  const { baseUrl, jobs } = config.github;
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'internal-tool',
    ...(env.GITHUB_TOKEN && { Authorization: `Bearer ${env.GITHUB_TOKEN}` }),
  };
  const url = (job, action) =>
    `${baseUrl}/repos/${job.owner}/${job.repo}/actions/workflows/${job.workflow}/${action}`;

  return createCiWidget({
    title: 'GitHub Actions',
    jobs,
    adapter: {
      trigger: (job, inputs) =>
        callApi('GitHub', url(job, 'dispatches'), {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ ref: job.ref, inputs }),
        }),
      async listRuns(job) {
        const res = await callApi('GitHub', url(job, 'runs?per_page=5'), { headers });
        const { workflow_runs: runs } = await res.json();
        return runs.map((r) => ({
          label: `#${r.run_number}`,
          status: r.status === 'completed' ? r.conclusion : r.status,
          url: r.html_url,
          startedAt: r.created_at,
        }));
      },
    },
  });
}
