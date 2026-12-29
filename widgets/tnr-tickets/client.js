import { h, formatTime } from '/web/dom.js';

export default async function render(el, api) {
  let tickets = [];
  const search = h('input', { type: 'search', placeholder: 'Tìm ticket', ariaLabel: 'Tìm ticket' });
  const status = h('select', { ariaLabel: 'Trạng thái' });
  const message = h('p', { className: 'message', role: 'status' });
  const list = h('div', { className: 'tickets' });
  const reload = h('button', { className: 'plain' }, 'Tải lại');

  const show = () => {
    const keyword = search.value.trim().toLowerCase();
    const found = tickets.filter((t) =>
      (!status.value || t.status === status.value)
      && `${t.id} ${t.title} ${t.assignee ?? ''}`.toLowerCase().includes(keyword));
    message.textContent = `${found.length} / ${tickets.length} ticket`;
    list.replaceChildren(...found.map((t) => h('details', {},
      h('summary', {}, h('strong', {}, t.id), ` ${t.title}`,
        h('small', {}, `${t.status}, ưu tiên ${t.priority}, ${t.assignee ?? 'chưa giao'}`)),
      h('p', { className: 'description' }, t.description),
      h('p', {}, h('a', { href: t.url, target: '_blank', rel: 'noreferrer' }, 'Mở trên TnR'),
        ` cập nhật ${formatTime(t.updatedAt)}`))));
  };

  const load = async () => {
    reload.disabled = true;
    try {
      tickets = await api.get('list');
      const selected = status.value;
      const names = [...new Set(tickets.map((t) => t.status))];
      status.replaceChildren(h('option', { value: '' }, 'Mọi trạng thái'),
        ...names.map((name) => h('option', { value: name }, name)));
      if (names.includes(selected)) status.value = selected;
      show();
    } catch (err) {
      message.textContent = err.message;
    } finally {
      reload.disabled = false;
    }
  };

  search.oninput = show;
  status.onchange = show;
  reload.onclick = load;
  el.append(h('div', { className: 'fields' }, search, status, reload), message, list);
  await load();
}
