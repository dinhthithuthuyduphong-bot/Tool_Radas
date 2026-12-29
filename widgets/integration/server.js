import { HttpError } from '../../server/errors.js';
import { createGithub } from '../../server/github.js';
import { createJira, parseTicketKey } from '../../server/jira.js';
import { parseResolution } from './conflicts.js';
import { parseDescription } from './description.js';
import { checkIntegration, runIntegration } from './flow.js';
import { FIELDS, parseInput } from './input.js';
import { createRunLogs } from './run-log.js';

const ACTIVE = ['running', 'paused', 'review'];

export default function create({ config, env }) {
  const github = createGithub({ config, env });
  const jira = createJira({ config, env });
  const logs = createRunLogs(config.dataDir);
  // All runs share one workspace, so only one can be active at a time.
  let run = null;

  const start = (kind, body) => {
    if (run && ACTIVE.includes(run.status)) throw new HttpError(409, `${run.ticket} is still running. Wait for it to finish, then try again.`);
    const input = parseInput(body, config);
    const current = {
      id: Date.now(), kind, ticket: input.ticket, status: 'running', lines: [], prompt: null, answer: null, report: null, error: null, branchUrl: null,
      // What the user submitted, so the page can tell when a report is out of date.
      form: Object.fromEntries(FIELDS.map((name) => [name, String(body[name] ?? '').trim()])),
    };
    const file = logs.start(input.ticket, kind);
    run = current;
    const log = (type, text) => {
      current.lines.push({ type, text });
      file.write(type === 'command' ? `$ ${text}` : text);
    };
    let prompts = 0;
    const ask = (prompt) => new Promise((resolve, reject) => {
      const close = () => Object.assign(current, { status: 'running', prompt: null, answer: null });
      current.prompt = { ...prompt, id: ++prompts };
      current.status = prompt.type === 'review' ? 'review' : 'paused';
      current.answer = {
        accept(value) { close(); resolve(value); },
        cancel() { close(); reject(Object.assign(new Error('Cancelled. Nothing was pushed to GitHub.'), { cancelled: true })); },
      };
    });
    const finish = (status) => {
      file.finish(status);
      current.status = status;
    };
    const context = { input, config, github, log, ask };
    const work = kind === 'check'
      ? checkIntegration(context).then((report) => { current.report = report; finish('checked'); })
      : runIntegration(context).then(() => {
        current.branchUrl = `${config.repo.webUrl}/tree/${input.releaseBranch}`;
        finish('success');
      });
    work.catch((err) => {
      log('error', err.message);
      current.error = err.message;
      finish(err.cancelled ? 'cancelled' : 'failure');
    });
    return { ok: true };
  };

  // promptId stops an outdated page from answering a different question.
  const getPrompt = (body, type) => {
    const { prompt } = run ?? {};
    if (!prompt || prompt.id !== body.promptId || (type && prompt.type !== type)) {
      throw new HttpError(409, 'This step was already handled. Check the latest status.');
    }
    return prompt;
  };

  return {
    title: '1. Trigger Integration',
    routes: {
      'GET /ticket': async ({ query }) => {
        const issue = await jira.getIssue(parseTicketKey(query.get('ticket')));
        const description = issue.fields.description ?? '';
        return { fields: parseDescription(description), description };
      },
      // from: number of console lines the page already has.
      'GET /run': ({ query }) => run && {
        id: run.id,
        kind: run.kind,
        ticket: run.ticket,
        status: run.status,
        active: ACTIVE.includes(run.status),
        prompt: run.prompt,
        report: run.report,
        form: run.form,
        error: run.error,
        branchUrl: run.branchUrl,
        lines: run.lines.slice(Number(query.get('from')) || 0),
      },
      'POST /check': ({ body }) => start('check', body),
      'POST /start': ({ body }) => start('run', body),
      'POST /resolve': ({ body }) => {
        const answer = parseResolution(body, getPrompt(body, 'conflict'));
        run.answer.accept(answer);
        return { ok: true };
      },
      'POST /confirm': ({ body }) => {
        getPrompt(body, 'review');
        const user = String(body.user ?? '').replace(/\s+/g, ' ').trim().slice(0, 100);
        if (!user) throw new HttpError(400, 'Enter your name');
        run.answer.accept({ user });
        return { ok: true };
      },
      'POST /cancel': ({ body }) => {
        getPrompt(body);
        run.answer.cancel();
        return { ok: true };
      },
      'GET /logs': () => logs.list(),
      'GET /log': ({ query }) => ({ text: logs.read(query.get('name')) }),
    },
  };
}
