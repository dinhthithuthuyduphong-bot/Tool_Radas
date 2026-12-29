import { formatTime, h, STATUS } from '/web/dom.js';
import { conflictPanel, reportPanel, reviewPanel } from '/widgets/integration/client-panels.js';

const LABELS = {
  baseBranch: 'Base branch', releaseBranch: 'Release branch', tag: 'Tag name',
  f195: 'F195', cherryPick: 'Cherry-pick', revert: 'Revert',
};

export default async function render(el, api) {
  const field = (name, label, props = {}) =>
    h('label', {}, label, h('input', { name, required: true, autocomplete: 'off', ...props }));
  const fill = h('button', { type: 'button', className: 'plain' }, 'Lấy thông tin từ ticket');
  const check = h('button', { className: 'plain', value: 'check' }, 'Kiểm tra');
  const submit = h('button', { value: 'start' }, 'Chạy và push');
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
    h('div', { className: 'choices' }, check, submit));

  const state = h('span', { className: 'status' }, 'Chưa chạy');
  const output = h('pre', { className: 'console', tabIndex: 0, ariaLabel: 'Console output' });
  const panel = h('div');
  const logs = h('ul', { className: 'runs' });
  const logText = h('pre', { className: 'console', hidden: true, tabIndex: 0 });
  const history = h('details', {}, h('summary', {}, 'Log các lần chạy trước'), logs, logText);

  let panelKey = '';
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
      check.disabled = run.active;
      submit.disabled = run.active;
      showPanel(run);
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
  // Chỉ vẽ lại khi sang bước mới, để không mất phần người dùng đang sửa.
  const showPanel = ({ id, prompt, report }) => {
    const key = prompt ? `${id}/${prompt.id}` : report ? `${id}/report` : '';
    if (key === panelKey) return;
    panelKey = key;
    const send = (action) => async (body) => {
      await api.post(action, body);
      await refresh();
    };
    const cancel = () => send('cancel')({ promptId: prompt.id });
    if (!key) panel.replaceChildren();
    else if (report) panel.replaceChildren(reportPanel(report, addLink));
    else if (prompt.type === 'conflict') panel.replaceChildren(conflictPanel(prompt, { submit: send('resolve'), cancel }));
    else panel.replaceChildren(reviewPanel(prompt, { submit: send('confirm'), cancel }));
    if (key) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  // Đặt link gợi ý ngay trước link bị conflict.
  const addLink = (action, link, before) => {
    const input = form.elements[action === 'revert' ? 'revert' : 'cherryPick'];
    const links = input.value.split(/[;\n]/).map((l) => l.trim()).filter(Boolean);
    if (links.includes(link)) return;
    const index = links.indexOf(before);
    links.splice(index < 0 ? links.length : index, 0, link);
    input.value = links.join('; ');
  };
  const loadLogs = async () => {
    const list = await api.get('logs');
    logs.replaceChildren(...list.map((l) => h('li', {},
      h('button', { type: 'button', className: 'plain small', onclick: async () => {
        logText.textContent = (await api.get(`log?name=${encodeURIComponent(l.name)}`)).text;
        logText.hidden = false;
      } }, `${l.ticket} ${l.kind === 'check' ? 'kiểm tra' : 'chạy'}`),
      h('span', { className: `status ${l.status}` }, STATUS[l.status] ?? l.status),
      h('small', {}, formatTime(l.startedAt)))));
  };
  history.ontoggle = () => { if (history.open) loadLogs(); };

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
      await api.post(event.submitter?.value ?? 'check', Object.fromEntries(new FormData(form)));
      await refresh();
    });
  };

  el.append(
    h('div', { className: 'split' }, form, h('div', {}, h('h3', {}, 'Console output'), state, output, history)),
    panel);
  await refresh();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
