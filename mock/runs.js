// Lưu các lần chạy giả: chờ 3 giây, chạy 7 giây, cứ lần thứ 4 thì thất bại.
export function createRunStore() {
  const runs = new Map();
  return {
    add(job, inputs) {
      const list = runs.get(job) ?? [];
      list.unshift({ number: list.length + 1, startedAt: Date.now(), inputs });
      runs.set(job, list);
    },
    list: (job) => (runs.get(job) ?? []).slice(0, 5).map((run) => {
      const age = Date.now() - run.startedAt;
      const state = age < 3000 ? 'queued' : age < 10_000 ? 'in_progress' : 'completed';
      return { ...run, state, passed: run.number % 4 !== 0 };
    }),
  };
}

export async function readBody(req) {
  let raw = '';
  for await (const chunk of req.setEncoding('utf8')) raw += chunk;
  return raw;
}
