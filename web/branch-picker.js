import { h } from '/web/dom.js';

// Ô nhập ticket và ô chọn branch tìm được từ ticket. onChange được gọi khi branch thay đổi.
export function createBranchPicker(api, onChange) {
  const ticket = h('input', { required: true, placeholder: 'TNR-101', autocomplete: 'off' });
  const branch = h('select', { disabled: true, onchange: () => onChange() });
  const info = h('small', { role: 'status' });
  let latest = 0;

  const setBranches = (names) => {
    branch.replaceChildren(...names.map((name) => h('option', { value: name }, name)));
    branch.disabled = !names.length;
    onChange();
  };
  const find = async () => {
    const request = ++latest;
    setBranches([]);
    info.textContent = '';
    if (!ticket.value.trim()) return;
    info.textContent = 'Đang tìm branch';
    try {
      const found = await api.get(`branches?ticket=${encodeURIComponent(ticket.value)}`);
      if (request !== latest) return;
      info.textContent = found.length > 1 ? 'Ticket có nhiều branch, hãy chọn đúng branch' : '';
      setBranches(found.map((b) => b.name));
    } catch (err) {
      if (request === latest) info.textContent = err.message;
    }
  };
  ticket.onchange = find;

  return {
    ticketField: h('label', {}, 'Ticket', ticket),
    branchField: h('div', { className: 'branch' }, h('label', {}, 'Branch của ticket', branch), info,
      h('button', { type: 'button', className: 'plain', onclick: find }, 'Tìm lại')),
    ticket: () => ticket.value,
    branch: () => branch.value,
  };
}
