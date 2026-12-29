import { HttpError } from '../../server/errors.js';
import { createGithub, listTargetRuns } from '../../server/github.js';
import { createJira } from '../../server/jira.js';
import { findTicketBranches, getTicketBranch } from '../../server/ticket-branches.js';

export default function create({ config, env }) {
  const github = createGithub({ config, env });
  const services = { github, jira: createJira({ config, env }), webUrl: config.repo.webUrl };

  return {
    title: '2. GitHub Actions',
    routes: {
      'GET /targets': () => Object.keys(config.targets),
      'GET /branches': ({ query }) => findTicketBranches(services, query.get('ticket')),
      'GET /runs': ({ query }) => listTargetRuns(github, config.targets, { branch: query.get('branch') }),
      'POST /trigger': async ({ body }) => {
        if (!Object.hasOwn(config.targets, body.target)) throw new HttpError(400, 'Chưa chọn target');
        const branch = await getTicketBranch(services, body.ticket, body.branch);
        await github.dispatch(config.targets[body.target], branch.name);
        return { ok: true };
      },
    },
  };
}
