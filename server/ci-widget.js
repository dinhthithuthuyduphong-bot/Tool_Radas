import { HttpError } from './errors.js';

// Phần chung của các widget "chọn job rồi bấm chạy".
// Adapter: trigger(job, inputs) và listRuns(job) -> [{ label, status, url, startedAt }]
export function createCiWidget({ title, jobs, adapter }) {
  const findJob = (id) => {
    const job = jobs.find((j) => j.id === id);
    if (!job) throw new HttpError(404, 'Job không có trong config');
    return job;
  };

  return {
    title,
    routes: {
      'GET /jobs': () => jobs.map(({ id, name, inputs = [] }) => ({ id, name, inputs })),
      'GET /runs': ({ query }) => adapter.listRuns(findJob(query.get('job'))),
      'POST /trigger': async ({ body }) => {
        const job = findJob(body.job);
        await adapter.trigger(job, pickInputs(job, body.inputs ?? {}));
        return { ok: true };
      },
    },
  };
}

// Chỉ chuyển tiếp tham số đã khai báo trong config.
function pickInputs(job, given) {
  const result = {};
  for (const input of job.inputs ?? []) {
    const value = String(given[input.name] ?? input.default ?? '');
    if (input.type === 'choice' && !input.options.includes(value)) {
      throw new HttpError(400, `Giá trị không hợp lệ cho ${input.name}`);
    }
    result[input.name] = value;
  }
  return result;
}
