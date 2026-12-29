import { h, formatTime } from '/web/dom.js';

const STATUS = {
  success: 'Thành công', failure: 'Thất bại', cancelled: 'Đã hủy', aborted: 'Đã hủy',
  unstable: 'Không ổn định', queued: 'Đang chờ', in_progress: 'Đang chạy',
};

export async function renderCiWidget(el, api) {
  const jobs = await api.get('jobs');
  const message = h('p', { className: 'message', role: 'status' });
  const select = h('select', {}, ...jobs.map((j) => h('option', { value: j.id }, j.name)));
  const inputs = h('div', { className: 'fields' });
  const runs = h('ul', { className: 'runs' });
  const button = h('button', {}, 'Chạy');
  const form = h('form', {}, h('label', {}, 'Job', select), inputs, button);

  const showInputs = () => {
    const job = jobs.find((j) => j.id === select.value);
    inputs.replaceChildren(...(job?.inputs ?? []).map((input) => {
      const control = input.type === 'choice'
        ? h('select', { name: input.name }, ...input.options.map((o) => h('option', { value: o }, o)))
        : h('input', { name: input.name });
      control.value = input.default ?? '';
      return h('label', {}, input.name, control);
    }));
  };

  const loadRuns = async () => {
    const job = select.value;
    if (!job) return;
    try {
      const list = await api.get(`runs?job=${encodeURIComponent(job)}`);
      if (job !== select.value) return; // người dùng đã đổi job trong lúc chờ
      runs.replaceChildren(...(list.length ? list.map((r) => h('li', {},
        h('a', { href: r.url, target: '_blank', rel: 'noreferrer' }, r.label),
        h('span', { className: `status ${r.status}` }, STATUS[r.status] ?? r.status),
        h('small', {}, formatTime(r.startedAt)))) : [h('li', {}, 'Chưa có lần chạy nào')]));
    } catch (err) {
      if (job === select.value) runs.replaceChildren(h('li', {}, err.message));
    }
  };

  select.onchange = () => {
    message.textContent = '';
    runs.replaceChildren();
    showInputs();
    loadRuns();
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    button.disabled = true;
    message.textContent = '';
    try {
      await api.post('trigger', { job: select.value, inputs: Object.fromEntries(new FormData(form)) });
      message.textContent = 'Đã gửi yêu cầu chạy';
      await loadRuns();
    } catch (err) {
      message.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  };

  el.append(form, message, h('h3', {}, 'Lần chạy gần đây'), runs);
  showInputs();
  await loadRuns();
  const timer = setInterval(loadRuns, 5000);
  return () => clearInterval(timer);
}
