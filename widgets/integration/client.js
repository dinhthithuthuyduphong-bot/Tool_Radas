import { h, STATUS } from '/web/dom.js';

const LABELS = {
  baseBranch: 'Base branch', releaseBranch: 'Release branch', tag: 'Tag name',
  f195: 'F195', cherryPick: 'Cherry-pick', revert: 'Revert',
};

export default async function render(el, api) {
  const field = (name, label, props = {}) =>
    h('label', {}, label, h('input', { name, required: true, autocomplete: 'off', ...props }));
  const fill = h('button', { type: 'button', className: 'plain' }, 'Lấy thông tin từ ticket');
  const submit = h('button', {}, 'Chạy và push');
  const message = h('p', { className: 'message', role: 'status' });
  const ticketText = h('p', { className: 'description' });
  const ticketBox = h('details', { hidden: true, open: true }, h('summary', {}, 'Nội dung ticket'), ticketText);
  const optional = (name, label, placeholder) =>
    h('label', {}, label, h('textarea', { name, rows: 2, placeholder }));
  const form = h('form', {},
    h('div', { className: 'fields' }, field('ticket', 'Ticket', { placeholder: 'TNR-101' })),
    fill, message, ticketBox,
    h('div', { className: 'fields' },
      field('baseBranch', 'Base branch'), field('releaseBranch', 'Release branch'),
      field('tag', 'Tag name'), field('bswPath', 'Path BSW')),
    optional('f195', 'F195 (không bắt buộc)', 's6hc = 66 77 88; s7ev = 11 22 33'),
    optional('cherryPick', 'Cherry-pick link, cách nhau bởi ; (không bắt buộc)', ''),
    optional('revert', 'Revert link, cách nhau bởi ; (không bắt buộc)', ''),
    submit);

  const state = h('span', { className: 'status' }, 'Chưa chạy');
  const output = h('pre', { className: 'console', tabIndex: 0, ariaLabel: 'Console output' });
  const conflictText = h('p');
  const conflictBox = h('div', { className: 'conflict', hidden: true }, conflictText,
    h('button', { onclick: () => decide('continue') }, 'Đã sửa xong, chạy tiếp'), ' ',
    h('button', { className: 'plain', onclick: () => decide('cancel') }, 'Hủy'));

  let shown = { id: null, count: 0 };
  let timer;
  let stopped = false;

  const refresh = async () => {
    clearTimeout(timer);
    let run = null;
    try {
      run = await api.get(`run?from=${shown.count}`);
      if (run && run.id !== shown.id) {
        output.replaceChildren();
        shown = { id: run.id, count: 0 };
        run = await api.get('run?from=0');
      }
    } catch (err) {
      state.textContent = err.message;
    }
    if (run) {
      const atBottom = output.scrollHeight - output.scrollTop - output.clientHeight < 40;
      output.append(...run.lines.map(({ type, text }) =>
        h('span', { className: type }, `${type === 'command' ? '$ ' : ''}${text}\n`)));
      shown.count += run.lines.length;
      if (atBottom) output.scrollTop = output.scrollHeight;
      state.textContent = `${run.ticket}: ${STATUS[run.status] ?? run.status}`;
      state.className = `status ${run.status}`;
      submit.disabled = ['running', 'paused'].includes(run.status);
      conflictBox.hidden = !run.conflict;
      if (run.conflict) {
        const { action, sha, files, dir } = run.conflict;
        conflictText.textContent = `Conflict khi ${action} ${sha.slice(0, 10)}: ${files.join(', ')}. Sửa file trong ${dir} rồi bấm chạy tiếp.`;
      }
    }
    if (!stopped) timer = setTimeout(refresh, run?.status === 'running' ? 500 : 3000);
  };

  const attempt = async (action) => {
    message.textContent = '';
    try {
      await action();
    } catch (err) {
      message.textContent = err.message;
    }
  };
  const decide = (action) => attempt(async () => {
    await api.post(action, {});
    await refresh();
  });

  fill.onclick = () => attempt(async () => {
    const { fields, description } = await api.get(`ticket?ticket=${encodeURIComponent(form.elements.ticket.value)}`);
    for (const [name, value] of Object.entries(fields)) form.elements[name].value = value;
    ticketText.textContent = description || 'Ticket không có mô tả';
    ticketBox.hidden = false;
    const missing = Object.keys(LABELS).filter((name) => !fields[name]).map((name) => LABELS[name]);
    message.textContent = 'Đã điền từ ticket. Đối chiếu với nội dung ticket rồi điền Path BSW.'
      + (missing.length ? ` Không tìm thấy: ${missing.join(', ')}.` : '');
  });
  form.onsubmit = (event) => {
    event.preventDefault();
    attempt(async () => {
      await api.post('start', Object.fromEntries(new FormData(form)));
      await refresh();
    });
  };

  el.className = 'split';
  el.append(form, h('div', {}, h('h3', {}, 'Console output'), state, conflictBox, output));
  await refresh();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
