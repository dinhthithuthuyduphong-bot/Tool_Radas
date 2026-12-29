import { h, formatTime } from '/web/dom.js';

export default async function render(el, api) {
  const message = h('p', { className: 'message', role: 'status' });
  const user = h('input', { placeholder: 'Tên của bạn', value: localStorage.getItem('user') ?? '' });
  user.onchange = () => localStorage.setItem('user', user.value.trim());
  const note = h('input', { placeholder: 'Mục đích' });
  const rows = h('tbody');

  const act = async (action, body) => {
    message.textContent = '';
    try {
      show(await api.post(action, body));
      return true;
    } catch (err) {
      message.textContent = err.message;
      show(await api.get('list'));
      return false;
    }
  };

  const show = (machines) => rows.replaceChildren(...machines.map((m) => {
    const buttons = m.usedBy
      ? [h('button', {
          onclick: () => confirm(`Trả máy ${m.name} (${m.usedBy} đang dùng)?`) && act('release', { id: m.id }),
        }, 'Trả máy')]
      : [
          h('button', { onclick: () => act('reserve', { id: m.id, user: user.value, note: note.value }) }, 'Mượn'),
          h('button', {
            className: 'plain',
            onclick: () => confirm(`Xóa ${m.name} khỏi danh sách?`) && act('remove', { id: m.id }),
          }, 'Xóa'),
        ];
    return h('tr', {},
      h('td', {}, h('strong', {}, m.name), h('small', {}, `${m.type}, ${m.address}`)),
      h('td', {}, m.usedBy ?? 'Trống',
        m.usedBy ? h('small', {}, [m.note, `từ ${formatTime(m.since)}`].filter(Boolean).join(', ')) : ''),
      h('td', { className: 'actions' }, ...buttons));
  }));

  const field = (name, label) => h('input', { name, placeholder: label, required: true });
  const form = h('form', { className: 'fields' },
    field('name', 'Tên máy'), field('address', 'Địa chỉ'), field('type', 'Loại'), h('button', {}, 'Thêm'));
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (await act('add', Object.fromEntries(new FormData(form)))) form.reset();
  };

  el.append(
    h('div', { className: 'fields' }, user, note),
    message,
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Máy'), h('th', {}, 'Người dùng'), h('th'))), rows),
    h('details', {}, h('summary', {}, 'Thêm máy'), form),
  );
  show(await api.get('list'));
}
