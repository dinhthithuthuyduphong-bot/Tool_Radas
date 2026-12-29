import { h, poll, runItem } from '/web/dom.js';
import { createBranchPicker } from '/web/branch-picker.js';
import { getTicket } from '/web/ticket.js';

export default async function render(el, api) {
  const targets = await api.get('targets');
  const target = h('select', { required: true },
    h('option', { value: '' }, 'Select'), ...targets.map((t) => h('option', { value: t }, t)));
  const button = h('button', { disabled: true }, 'Run GitHub Actions');
  const hint = h('span', { role: 'status' });
  const message = h('p', { className: 'message', role: 'status' });
  const runs = h('ul', { className: 'runs' });

  const loadRuns = async () => {
    const branch = picker.branch();
    const list = branch ? await api.get(`runs?branch=${encodeURIComponent(branch)}`) : [];
    if (branch !== picker.branch()) return; // the branch changed while waiting
    runs.replaceChildren(...(list.length
      ? list.slice(0, 5).map((r) => runItem(r, `${r.label} ${r.target}`))
      : [h('li', {}, picker.reason() || 'No runs on this branch yet')]));
  };
  const updateButton = () => {
    button.disabled = !picker.branch();
    hint.textContent = picker.reason();
  };
  const picker = createBranchPicker(api, () => {
    message.textContent = '';
    updateButton();
    updates.now();
  });
  const updates = poll(loadRuns, 5000, (err) => runs.replaceChildren(h('li', {}, err.message)));

  const form = h('form', {},
    h('div', { className: 'fields' }, picker.ticketField, h('label', {}, 'Target', target)),
    picker.branchField, h('div', { className: 'choices' }, button, hint));
  form.onsubmit = async (event) => {
    event.preventDefault();
    button.disabled = true;
    message.textContent = '';
    const request = { ticket: getTicket(), branch: picker.branch(), target: target.value };
    try {
      let result = await api.post('trigger', request);
      if (result.alreadyRunning) {
        if (!confirm(`${request.target} is already running on ${request.branch}. Start another run?`)) {
          message.textContent = 'Not started. A run is already in progress.';
          return;
        }
        result = await api.post('trigger', { ...request, force: true });
      }
      message.textContent = 'Run requested';
      updates.now();
    } catch (err) {
      message.textContent = err.message;
    } finally {
      updateButton();
    }
  };

  el.append(form, message, h('h3', {}, 'Status'), runs);
  picker.start();
  return () => {
    updates.stop();
    picker.stop();
  };
}
