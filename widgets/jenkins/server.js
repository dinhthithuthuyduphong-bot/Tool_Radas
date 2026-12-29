import { callApi } from '../../server/call-api.js';
import { HttpError } from '../../server/errors.js';
import { createGithub, listTargetRuns } from '../../server/github.js';
import { createJira } from '../../server/jira.js';
import { findOutputLinks } from './output-links.js';
import { findTicketBranches, getTicketBranch } from '../../server/ticket-branches.js';

export default function create({ config, env }) {
  const { baseUrl, path, params } = config.jenkins;
  const github = createGithub({ config, env });
  const services = { github, jira: createJira({ config, env }), webUrl: config.repo.webUrl };
  const basic = Buffer.from(`${env.JENKINS_USER}:${env.JENKINS_TOKEN}`).toString('base64');
  const headers = env.JENKINS_TOKEN ? { Authorization: `Basic ${basic}` } : {};
  // "folder/job" -> /job/folder/job/job
  const jobUrl = baseUrl + path.split('/').map((p) => `/job/${encodeURIComponent(p)}`).join('');

  // The page polls, so remember the links found instead of downloading the logs again.
  const linkCache = new Map();
  const getLinks = async (run) => {
    const key = `${run.id}/${run.attempt}`;
    if (linkCache.has(key)) return linkCache.get(key);
    const links = findOutputLinks(await github.getLogs(run.id), config.outputLinkPattern);
    if (links.length) linkCache.set(key, links);
    return links;
  };

  // Output of the latest run, counting only runs on the branch's current commit.
  const findOutputs = async (ticket, branchName) => {
    const { name, sha } = await getTicketBranch(services, ticket, branchName);
    const [run] = await listTargetRuns(github, config.targets, { branch: name, head_sha: sha });
    return { run: run ?? null, outputs: run?.status === 'success' ? await getLinks(run) : [] };
  };

  return {
    title: '3. Jenkins Copy',
    routes: {
      'GET /branches': ({ query }) => findTicketBranches(services, query.get('ticket')),
      'GET /outputs': ({ query }) => findOutputs(query.get('ticket'), query.get('branch')),
      'POST /trigger': async ({ body }) => {
        const destination = String(body.destination ?? '').trim();
        if (!destination || /[\r\n]/.test(destination)) throw new HttpError(400, 'Enter a destination path');
        const { outputs } = await findOutputs(body.ticket, body.branch);
        const output = outputs.find((o) => o.url === body.source);
        if (!output) throw new HttpError(409, 'This output is no longer from the latest run. Select it again.');
        const res = await callApi('Jenkins', `${jobUrl}/buildWithParameters`, {
          method: 'POST',
          headers,
          body: new URLSearchParams({ [params.source]: output.url, [params.destination]: destination }),
        });
        // Jenkins returns the queue number, which identifies our own build.
        return { queueId: Number(res.headers.get('location')?.match(/\/queue\/item\/(\d+)/)?.[1]) || null };
      },
      'GET /builds': async () => {
        const tree = encodeURIComponent('builds[number,result,building,timestamp,url,queueId]{0,30}');
        const res = await callApi('Jenkins', `${jobUrl}/api/json?tree=${tree}`, { headers });
        const { builds = [] } = await res.json();
        return builds.map((b) => ({
          label: `#${b.number}`,
          queueId: b.queueId,
          status: b.building ? 'in_progress' : (b.result ?? 'unknown').toLowerCase(),
          url: b.url,
          startedAt: new Date(b.timestamp).toISOString(),
        }));
      },
    },
  };
}
