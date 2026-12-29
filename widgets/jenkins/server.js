import { callApi } from '../../server/call-api.js';
import { createCiWidget } from '../../server/ci-widget.js';

export default function create({ config, env }) {
  const { baseUrl, jobs } = config.jenkins;
  const basic = Buffer.from(`${env.JENKINS_USER}:${env.JENKINS_TOKEN}`).toString('base64');
  const headers = env.JENKINS_TOKEN ? { Authorization: `Basic ${basic}` } : {};
  // "folder/job" -> /job/folder/job/job
  const url = (job, action) =>
    `${baseUrl}${job.path.split('/').map((p) => `/job/${encodeURIComponent(p)}`).join('')}/${action}`;

  return createCiWidget({
    title: 'Jenkins Pipeline',
    jobs,
    adapter: {
      trigger(job, inputs) {
        const hasInputs = Object.keys(inputs).length > 0;
        return callApi('Jenkins', url(job, hasInputs ? 'buildWithParameters' : 'build'), {
          method: 'POST',
          headers,
          body: new URLSearchParams(inputs),
        });
      },
      async listRuns(job) {
        const tree = encodeURIComponent('builds[number,result,building,timestamp,url]{0,5}');
        const res = await callApi('Jenkins', url(job, `api/json?tree=${tree}`), { headers });
        const { builds = [] } = await res.json();
        return builds.map((b) => ({
          label: `#${b.number}`,
          status: b.building ? 'in_progress' : (b.result ?? 'unknown').toLowerCase(),
          url: b.url,
          startedAt: new Date(b.timestamp).toISOString(),
        }));
      },
    },
  });
}
