import { h, labeled, poll, pollSpeed, requiredNote, runItem, STATUS } from '/web/dom.js';
import { createContinueOptions, refreshChain } from '/web/chain.js';
import { createBranchPicker } from '/web/branch-picker.js';
import { getTicket } from '/web/ticket.js';

export default async function render(el, api) {
  const targets = await api.get('targets');
  const target = h('select', { required: true },
    h('option', { value: '' }, 'Select'), ...targets.map((t) => h('option', { value: t }, t)));
  const button = h('button', { disabled: true }, 'Run GitHub Actions');
  const options = createContinueOptions({
    onChange() { button.textContent = options.count() ? 'Run steps 2 and 3' : 'Run GitHub Actions'; },
  });
  const hint = h('span', { role: 'status' });
  const message = h('p', { className: 'message', role: 'status' });
  const runs = h('ul', { className: 'runs' });
  const next = h('a', { className: 'next', href: '#jenkins', hidden: true }, 'Next: Jenkins Copy');

  let isActive = false;
  const loadRuns = async () => {
    const branch = picker.branch();
    const list = branch ? await api.get(`runs?branch=${encodeURIComponent(branch)}`) : [];
    if (branch !== picker.branch()) return; // the branch changed while waiting
    isActive = list.some((r) => r.active);
    const [last] = list;
    if (last) {
      const kind = last.active ? 'active' : last.status === 'success' ? 'success' : 'failure';
      api.setStatus(`${last.target} ${last.label}: ${STATUS[last.status] ?? last.status}`, kind);
    } else api.setStatus(picker.reason() || 'Ready to run');
    next.hidden = !list.some((r) => r.status === 'success');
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
  const updates = poll(loadRuns, () => pollSpeed(isActive), (err) => runs.replaceChildren(h('li', {}, err.message)));

  const form = h('form', {}, requiredNote(),
    h('div', { className: 'fields' }, picker.ticketField, labeled('Target', target, 'KmsOn builds with byd.yaml, KmsOff builds with OTA.yaml.')),
    picker.branchField, api.hasWidget('jenkins') ? options.el : '', h('div', { className: 'choices' }, button, hint));
  form.onsubmit = async (event) => {
    event.preventDefault();
    button.disabled = true;
    message.textContent = '';
    const request = { ticket: getTicket(), branch: picker.branch(), target: target.value, next: options.value() };
    options.showError();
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
      refreshChain();
      isActive = true; // GitHub lists the new run a few seconds later
      updates.now();
      setTimeout(updates.now, 5000);
    } catch (err) {
      message.textContent = err.message;
      options.showError(err.field);
    } finally {
      updateButton();
    }
  };

  el.append(form, message, h('h3', {}, 'Status'), runs, next);
  picker.start();
}
