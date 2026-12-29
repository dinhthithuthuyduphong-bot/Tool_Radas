import { h, poll, runItem, STATUS } from '/web/dom.js';
import { createBranchPicker } from '/web/branch-picker.js';
import { getTicket } from '/web/ticket.js';

export default async function render(el, api) {
  const destination = h('input', { required: true, placeholder: '/mnt/share/ota', autocomplete: 'off' });
  const source = h('select', { required: true });
  const sourceInfo = h('p', { className: 'message', role: 'status' });
  const button = h('button', { disabled: true }, 'Run copy');
  const message = h('p', { className: 'message', role: 'status' });
  const builds = h('ul', { className: 'runs' });
  // The copy started from this page: { queueId, status }.
  let mine = null;

  const clearOutputs = (reason) => {
    source.replaceChildren();
    button.disabled = true;
    sourceInfo.textContent = reason;
  };
  const loadOutputs = async () => {
    const branch = picker.branch();
    if (!branch) {
      clearOutputs(picker.reason());
      return;
    }
    const query = new URLSearchParams({ ticket: getTicket(), branch });
    const { run, outputs } = await api.get(`outputs?${query}`);
    if (branch !== picker.branch()) return; // the branch changed while waiting
    const selected = source.value;
    source.replaceChildren(...outputs.map((o) => h('option', { value: o.url }, o.name)));
    if (outputs.some((o) => o.url === selected)) source.value = selected;
    button.disabled = !outputs.length;
    if (!run) sourceInfo.textContent = 'GitHub Actions has not run on the latest commit of this branch';
    else {
      const noLink = run.status === 'success' && !outputs.length ? ', but its log has no output link' : '';
      sourceInfo.textContent = `GitHub Actions ${run.label} ${run.target}: ${STATUS[run.status] ?? run.status}${noLink}`;
    }
  };
  const loadBuilds = async () => {
    const list = await api.get('builds');
    const build = mine?.queueId && list.find((b) => b.queueId === mine.queueId);
    if (build) {
      mine.status = build.status;
      message.textContent = `Your copy (${build.label}): ${STATUS[build.status] ?? build.status}`;
    }
    builds.replaceChildren(...(list.length
      ? list.slice(0, 5).map((b) => runItem(b, b.label))
      : [h('li', {}, 'No builds yet')]));
  };
  const picker = createBranchPicker(api, () => {
    clearOutputs(picker.reason());
    outputUpdates.now();
  });
  const outputUpdates = poll(loadOutputs, 5000, (err) => clearOutputs(err.message));
  const buildUpdates = poll(loadBuilds, 5000, (err) => builds.replaceChildren(h('li', {}, err.message)));

  const form = h('form', {},
    h('div', { className: 'fields' }, picker.ticketField, h('label', {}, 'Destination path', destination)),
    picker.branchField, h('label', {}, 'Output', source), sourceInfo, button);
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (['queued', 'in_progress'].includes(mine?.status)
      && !confirm('Your previous copy has not finished. Start another one?')) return;
    button.disabled = true;
    message.textContent = '';
    try {
      const { queueId } = await api.post('trigger', {
        ticket: getTicket(), branch: picker.branch(), source: source.value, destination: destination.value,
      });
      // Without a queue number the build cannot be recognised, so do not track it.
      mine = queueId ? { queueId, status: 'queued' } : null;
      message.textContent = 'Copy requested, waiting for Jenkins';
      buildUpdates.now();
    } catch (err) {
      message.textContent = err.message;
    } finally {
      button.disabled = !source.value;
    }
  };

  el.append(form, message, h('h3', {}, 'Jenkins status'), builds);
  picker.start();
  return () => {
    outputUpdates.stop();
    buildUpdates.stop();
    picker.stop();
  };
}
