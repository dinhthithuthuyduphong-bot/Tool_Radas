import { HttpError } from '../../server/errors.js';
import { createGithub } from '../../server/github.js';
import { createJira, parseTicketKey } from '../../server/jira.js';
import { runIntegration } from './flow.js';
import { parseDescription } from './description.js';
import { parseInput } from './input.js';

export default function create({ config, env }) {
  const github = createGithub({ config, env });
  const jira = createJira({ config, env });
  // Dùng chung một thư mục làm việc nên mỗi lúc chỉ có một lần chạy.
  let run = null;

  const start = (input) => {
    const current = { id: Date.now(), ticket: input.ticket, status: 'running', lines: [], conflict: null, decide: null };
    run = current;
    const log = (type, text) => current.lines.push({ type, text });
    const pause = (conflict) => new Promise((resolve, reject) => {
      Object.assign(current, { status: 'paused', conflict });
      current.decide = (action) => {
        Object.assign(current, { status: 'running', conflict: null, decide: null });
        if (action === 'continue') resolve();
        else reject(Object.assign(new Error('Đã hủy, chưa push gì lên GitHub'), { cancelled: true }));
      };
    });
    runIntegration({ input, config, github, log, pause }).then(
      () => { current.status = 'success'; },
      (err) => {
        log('error', err.message);
        current.status = err.cancelled ? 'cancelled' : 'failure';
      },
    );
  };
  const decide = (action) => {
    if (!run?.decide) throw new HttpError(409, 'Không có conflict nào đang chờ');
    run.decide(action);
    return { ok: true };
  };

  return {
    title: '1. Trigger Integration',
    routes: {
      'GET /ticket': async ({ query }) => {
        const issue = await jira.getIssue(parseTicketKey(query.get('ticket')));
        const description = issue.fields.description ?? '';
        return { fields: parseDescription(description), description };
      },
      // from: số dòng console mà trang web đã có.
      'GET /run': ({ query }) => run && {
        id: run.id,
        ticket: run.ticket,
        status: run.status,
        conflict: run.conflict,
        lines: run.lines.slice(Number(query.get('from')) || 0),
      },
      'POST /start': ({ body }) => {
        if (run && ['running', 'paused'].includes(run.status)) {
          throw new HttpError(409, `${run.ticket} đang chạy, chờ xong rồi thử lại`);
        }
        start(parseInput(body, config));
        return { ok: true };
      },
      'POST /continue': () => decide('continue'),
      'POST /cancel': () => decide('cancel'),
    },
  };
}
