import { h, poll, runItem } from '/web/dom.js';
import { createBranchPicker } from '/web/branch-picker.js';

export default async function render(el, api) {
  const targets = await api.get('targets');
  const target = h('select', { required: true },
    h('option', { value: '' }, 'Chọn'), ...targets.map((t) => h('option', { value: t }, t)));
  const button = h('button', { disabled: true }, 'Chạy GitHub Actions');
  const message = h('p', { className: 'message', role: 'status' });
  const runs = h('ul', { className: 'runs' });

  const loadRuns = async () => {
    const branch = picker.branch();
    const list = branch ? await api.get(`runs?branch=${encodeURIComponent(branch)}`) : [];
    if (branch !== picker.branch()) return; // người dùng đã đổi branch trong lúc chờ
    runs.replaceChildren(...(list.length
      ? list.slice(0, 5).map((r) => runItem(r, `${r.label} ${r.target}`))
      : [h('li', {}, branch ? 'Branch này chưa chạy lần nào' : 'Nhập ticket để xem')]));
  };
  const picker = createBranchPicker(api, () => {
    button.disabled = !picker.branch();
    updates.now();
  });
  const updates = poll(loadRuns, 5000, (err) => runs.replaceChildren(h('li', {}, err.message)));

  const form = h('form', {},
    h('div', { className: 'fields' }, picker.ticketField, h('label', {}, 'Target', target)),
    picker.branchField, button);
  form.onsubmit = async (event) => {
    event.preventDefault();
    button.disabled = true;
    message.textContent = '';
    try {
      await api.post('trigger', { ticket: picker.ticket(), branch: picker.branch(), target: target.value });
      message.textContent = 'Đã gửi yêu cầu chạy';
      updates.now();
    } catch (err) {
      message.textContent = err.message;
    } finally {
      button.disabled = !picker.branch();
    }
  };

  el.append(form, message, h('h3', {}, 'Trạng thái'), runs);
  return updates.stop;
}
