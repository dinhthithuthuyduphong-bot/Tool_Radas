import { h, poll, runItem, STATUS } from '/web/dom.js';
import { createBranchPicker } from '/web/branch-picker.js';

export default async function render(el, api) {
  const destination = h('input', { required: true, placeholder: '/mnt/share/ota', autocomplete: 'off' });
  const source = h('select', { required: true });
  const sourceInfo = h('p', { className: 'message' }, 'Nhập ticket để tìm output');
  const button = h('button', { disabled: true }, 'Chạy copy');
  const message = h('p', { className: 'message', role: 'status' });
  const builds = h('ul', { className: 'runs' });
  let myQueueId = null;

  const loadOutputs = async () => {
    const branch = picker.branch();
    if (!branch) {
      source.replaceChildren();
      button.disabled = true;
      sourceInfo.textContent = 'Nhập ticket để tìm output';
      return;
    }
    const query = new URLSearchParams({ ticket: picker.ticket(), branch });
    const { run, outputs } = await api.get(`outputs?${query}`);
    if (branch !== picker.branch()) return; // người dùng đã đổi branch trong lúc chờ
    const selected = source.value;
    source.replaceChildren(...outputs.map((o) => h('option', { value: o.url }, o.name)));
    if (outputs.some((o) => o.url === selected)) source.value = selected;
    button.disabled = !outputs.length;
    if (!run) sourceInfo.textContent = 'Commit mới nhất của branch chưa chạy GitHub Actions';
    else {
      sourceInfo.textContent = `GitHub Actions ${run.label} ${run.target}: ${STATUS[run.status] ?? run.status}`
        + (run.status === 'success' && !outputs.length ? ', không thấy link output trong log' : '');
    }
  };
  const loadBuilds = async () => {
    const list = await api.get('builds');
    const isMine = (b) => myQueueId !== null && b.queueId === myQueueId;
    const mine = list.find(isMine);
    if (mine) message.textContent = `Lần copy vừa gửi (${mine.label}): ${STATUS[mine.status] ?? mine.status}`;
    builds.replaceChildren(...(list.length
      ? list.slice(0, 5).map((b) => runItem(b, b.label))
      : [h('li', {}, 'Chưa có lần chạy nào')]));
  };
  const picker = createBranchPicker(api, () => outputUpdates.now());
  const outputUpdates = poll(loadOutputs, 5000, (err) => {
    source.replaceChildren();
    button.disabled = true;
    sourceInfo.textContent = err.message;
  });
  const buildUpdates = poll(loadBuilds, 5000, (err) => builds.replaceChildren(h('li', {}, err.message)));

  const form = h('form', {},
    h('div', { className: 'fields' }, picker.ticketField, h('label', {}, 'Path đích', destination)),
    picker.branchField, h('label', {}, 'Output', source), sourceInfo, button);
  form.onsubmit = async (event) => {
    event.preventDefault();
    button.disabled = true;
    message.textContent = '';
    myQueueId = null;
    try {
      const result = await api.post('trigger', {
        ticket: picker.ticket(), branch: picker.branch(), source: source.value, destination: destination.value,
      });
      myQueueId = result.queueId;
      message.textContent = 'Đã gửi yêu cầu copy, đang chờ Jenkins';
      buildUpdates.now();
    } catch (err) {
      message.textContent = err.message;
    } finally {
      button.disabled = !source.value;
    }
  };

  el.append(form, message, h('h3', {}, 'Trạng thái Jenkins'), builds);
  return () => {
    outputUpdates.stop();
    buildUpdates.stop();
  };
}
