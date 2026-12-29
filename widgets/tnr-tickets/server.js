import { createJira } from '../../server/jira.js';

export default function create({ config, env }) {
  const jira = createJira({ config, env });
  return {
    title: 'TnR Tickets',
    routes: {
      'GET /list': async () => (await jira.search()).map(({ key, fields }) => ({
        id: key,
        title: fields.summary,
        description: fields.description ?? '',
        status: fields.status.name,
        priority: fields.priority?.name ?? 'none',
        assignee: fields.assignee?.displayName ?? null,
        updatedAt: fields.updated,
        url: jira.issueUrl(key),
      })),
    },
  };
}
