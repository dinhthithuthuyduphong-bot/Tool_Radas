import { HttpError } from '../../server/errors.js';
import { createGithub, listTargetRuns } from '../../server/github.js';
import { createJira } from '../../server/jira.js';
import { findTicketBranches, getTicketBranch } from '../../server/ticket-branches.js';

export default function create({ config, env }) {
  const github = createGithub({ config, env });
  const services = { github, jira: createJira({ config, env }), webUrl: config.repo.webUrl };

  // GitHub lists a new run a few seconds after the dispatch, so remember recent dispatches too.
  const dispatched = new Map();
  const isRunning = async (branch, target) => {
    const runs = (await listTargetRuns(github, { [target]: config.targets[target] }, { branch }));
    const sentAt = dispatched.get(`${branch} ${target}`) ?? 0;
    const isListed = runs.some((r) => Date.parse(r.startedAt) > sentAt - 5000);
    return runs.some((r) => r.active) || (Date.now() - sentAt < 30_000 && !isListed);
  };

  return {
    title: '2. GitHub Actions',
    routes: {
      'GET /targets': () => Object.keys(config.targets),
      'GET /branches': ({ query }) => findTicketBranches(services, query.get('ticket')),
      'GET /runs': ({ query }) => listTargetRuns(github, config.targets, { branch: query.get('branch') }),
      'POST /trigger': async ({ body }) => {
        if (!Object.hasOwn(config.targets, body.target)) throw new HttpError(400, 'Select a target');
        const branch = await getTicketBranch(services, body.ticket, body.branch);
        // force: the user has confirmed that they want a second run.
        if (!body.force && await isRunning(branch.name, body.target)) return { alreadyRunning: true };
        await github.dispatch(config.targets[body.target], branch.name);
        dispatched.set(`${branch.name} ${body.target}`, Date.now());
        return { ok: true };
      },
    },
  };
}
