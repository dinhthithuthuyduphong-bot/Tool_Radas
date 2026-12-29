import { h } from '/web/dom.js';

async function request(path, options) {
  const res = await fetch(path, options);
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { field: data.field });
  return data;
}

const createApi = (id) => ({
  get: (path) => request(`/api/${id}/${path}`),
  post: (path, body) => request(`/api/${id}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }),
});

const picker = document.querySelector('#picker');
const board = document.querySelector('#board');
const hidden = new Set(JSON.parse(localStorage.getItem('hiddenWidgets') ?? '[]'));

async function mount(section, id) {
  const content = h('div');
  section.append(content);
  try {
    const { default: render } = await import(`/widgets/${id}/client.js`);
    return await render(content, createApi(id));
  } catch (err) {
    content.replaceChildren(h('p', { className: 'message' }, err.message));
  }
}

for (const { id, title } of await request('/api/widgets')) {
  const section = h('section', { id: `widget-${id}` });
  const checkbox = h('input', { type: 'checkbox', checked: !hidden.has(id) });
  let mounted;

  const update = () => {
    section.hidden = !checkbox.checked;
    if (checkbox.checked) {
      section.replaceChildren(h('h2', {}, title));
      mounted = mount(section, id);
    } else {
      mounted?.then((cleanup) => cleanup?.());
    }
  };
  checkbox.onchange = () => {
    if (checkbox.checked) hidden.delete(id);
    else hidden.add(id);
    localStorage.setItem('hiddenWidgets', JSON.stringify([...hidden]));
    update();
  };

  picker.append(h('label', {}, checkbox, title));
  board.append(section);
  update();
}
