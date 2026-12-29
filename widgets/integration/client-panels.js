import { h } from '/web/dom.js';

const link = (href, text) => h('a', { href, target: '_blank', rel: 'noreferrer' }, text);
const code = (text) => h('pre', { className: 'code', tabIndex: 0 }, text || '(trống)');
const userField = () => {
  const input = h('input', { value: localStorage.getItem('user') ?? '', autocomplete: 'name' });
  input.onchange = () => localStorage.setItem('user', input.value.trim());
  return input;
};
const relatedHint = (action) => (action === 'revert'
  ? 'Thay đổi sau đó trên cùng file, có thể cần revert trước:'
  : 'Có trước trên cùng file nhưng release branch chưa có, có thể cần cherry-pick trước:');

// Kết quả của nút Kiểm tra. onAdd(action, link, before) thêm link gợi ý vào form.
export function reportPanel({ items, problems }, onAdd) {
  const LABEL = { applied: '✓ Áp dụng được', empty: '● Đã có sẵn, sẽ bỏ qua', conflict: '✗ Conflict', error: '✗ Lỗi' };
  const bad = items.filter((i) => ['conflict', 'error'].includes(i.status)).length + problems.length;
  return h('div', { className: 'panel' },
    h('h3', {}, bad ? `Kiểm tra: ${bad} vấn đề cần xem` : 'Kiểm tra: không có vấn đề, có thể chạy'),
    ...problems.map((p) => h('p', { className: 'bad' }, `✗ ${p}`)),
    items.length ? h('ul', { className: 'report' }, ...items.map((item) => h('li', {},
      h('strong', { className: ['conflict', 'error'].includes(item.status) ? 'bad' : '' }, LABEL[item.status]),
      ` ${item.action} `, link(item.link, item.title || item.link),
      item.uncertain ? h('small', {}, 'Dự đoán, vì link phía trước đang có vấn đề') : '',
      item.message ? h('small', {}, item.message) : '',
      item.files ? h('small', {}, `File: ${item.files.join(', ')}`) : '',
      ...(item.related.length ? [h('small', {}, relatedHint(item.action))] : []),
      ...item.related.map((r) => {
        const add = h('button', { type: 'button', className: 'plain small' }, 'Thêm vào danh sách');
        add.onclick = () => {
          onAdd(item.action, r.link, item.link);
          add.disabled = true;
          add.textContent = 'Đã thêm, hãy kiểm tra lại';
        };
        return h('div', { className: 'related' }, link(r.link, r.title), ` (${r.author}) `, add);
      })))) : h('p', {}, 'Không có link cherry-pick hay revert.'));
}

// Sửa conflict. actions: { submit(body), cancel() }, submit throw khi server từ chối.
export function conflictPanel(prompt, actions) {
  const theirsName = prompt.action === 'revert' ? 'Bản sau khi revert' : 'Bản của PR/commit';
  const answers = {};
  const user = userField();
  const submit = h('button', { disabled: true }, 'Áp dụng và chạy tiếp');
  const progress = h('span', { role: 'status' });
  const message = h('p', { className: 'message', role: 'status' });
  const total = prompt.files.reduce((sum, f) => sum + (f.blocks?.length ?? 1), 0);

  const update = () => {
    const done = Object.values(answers).reduce((sum, a) => sum + (a.side ? 1 : a.blocks?.filter(Boolean).length ?? 0), 0);
    progress.textContent = `Đã xử lý ${done}/${total}`;
    submit.disabled = done < total;
  };
  // Nhóm nút chọn một. options: [[nhãn, giá trị]]
  const choices = (options, onPick) => {
    const buttons = options.map(([label, value]) => {
      const button = h('button', { type: 'button', className: 'plain', ariaPressed: 'false' }, label);
      button.onclick = () => { press(button); onPick(value); };
      return button;
    });
    const press = (active) => buttons.forEach((b) => { b.ariaPressed = String(b === active); });
    return { el: h('div', { className: 'choices' }, ...buttons), clear: () => press(null) };
  };

  const blockView = (file, block, i) => {
    const result = h('textarea', {
      rows: Math.min(12, Math.max(3, (block.ours + block.theirs).split('\n').length)),
      placeholder: 'Chọn một bản ở trên hoặc tự sửa ở đây', readOnly: !file.editable, spellcheck: false, className: 'code',
    });
    const texts = { ours: block.ours, theirs: block.theirs, both: block.ours + block.theirs };
    const { el, clear } = choices(
      [['Giữ bản release', 'ours'], [`Lấy ${theirsName.replace('Bản', 'bản')}`, 'theirs'], ['Lấy cả hai', 'both']],
      (choice) => {
        result.value = texts[choice];
        answers[file.path].blocks[i] = { choice };
        update();
      });
    result.oninput = () => {
      clear();
      answers[file.path].blocks[i] = { choice: 'custom', text: result.value };
      update();
    };
    return h('div', { className: 'block' },
      h('p', {}, `Đoạn ${i + 1}/${file.blocks.length}`),
      block.before ? h('pre', { className: 'context' }, block.before) : '',
      h('div', { className: 'sides' },
        h('div', {}, h('small', {}, 'Bản release hiện tại'), code(block.ours)),
        h('div', {}, h('small', {}, theirsName), code(block.theirs))),
      block.after ? h('pre', { className: 'context' }, block.after) : '',
      el, h('label', {}, file.editable ? 'Kết quả (sửa trực tiếp được)' : 'Kết quả (file không phải UTF-8 nên không sửa tay được)', result));
  };

  const fileView = (file) => {
    answers[file.path] = file.blocks ? { blocks: file.blocks.map(() => null) } : {};
    const about = h('small', {}, `Release sửa gần nhất: ${file.oursBy || 'không rõ'}. Bên kia: ${file.theirsBy || 'không rõ'}.`);
    if (file.blocks) return h('div', { className: 'file' }, h('h4', {}, file.path), about, ...file.blocks.map((b, i) => blockView(file, b, i)));
    const label = (exists, name) => (exists ? `Lấy ${name}` : `Xóa file (theo ${name})`);
    const { el } = choices([[label(file.ours, 'bản release'), 'ours'], [label(file.theirs, theirsName.replace('Bản', 'bản')), 'theirs']],
      (side) => { answers[file.path].side = side; update(); });
    return h('div', { className: 'file' }, h('h4', {}, file.path), about,
      h('p', {}, 'File nhị phân hoặc đã bị xóa ở một bên, nên chỉ chọn được nguyên file.'), el);
  };

  const copy = h('button', { type: 'button', className: 'plain' }, 'Copy nội dung để hỏi');
  copy.onclick = async () => {
    const text = [`Conflict khi ${prompt.action} ${prompt.link}: ${prompt.title}`,
      ...prompt.files.flatMap((f) => [`\n${f.path}`, `Release sửa gần nhất: ${f.oursBy}`, `Bên kia: ${f.theirsBy}`,
        ...(f.blocks ?? []).map((b, i) => `\nĐoạn ${i + 1}\n--- Bản release\n${b.ours}--- ${theirsName}\n${b.theirs}`)])].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      message.textContent = 'Đã copy. Tool vẫn giữ nguyên trạng thái chờ.';
    } catch {
      message.textContent = 'Trình duyệt không cho copy.';
    }
  };
  submit.onclick = () => act(submit, message, () =>
    actions.submit({ promptId: prompt.id, user: user.value, files: answers }), update);
  const cancel = h('button', { type: 'button', className: 'plain' }, 'Hủy lần chạy');
  cancel.onclick = () => act(cancel, message, actions.cancel);

  const panel = h('div', { className: 'panel alert' },
    h('h3', {}, `Conflict khi ${prompt.action}: `, link(prompt.link, prompt.title)),
    h('p', {}, 'Chưa có gì được push. Chọn kết quả cho từng đoạn bên dưới.'),
    ...(prompt.related.length ? [h('p', {}, relatedHint(prompt.action)),
      ...prompt.related.map((r) => h('div', { className: 'related' }, link(r.link, r.title), ` (${r.author})`)),
      h('small', {}, 'Nếu đúng là thiếu, hãy hủy, thêm link vào form rồi chạy lại.')] : []),
    ...prompt.files.map(fileView),
    h('label', { className: 'user' }, 'Tên của bạn (ghi vào commit)', user),
    h('div', { className: 'choices' }, submit, copy, cancel, progress), message);
  update();
  return panel;
}

// Xác nhận trước khi push, chỉ hiện khi có conflict đã sửa.
export function reviewPanel(prompt, actions) {
  const user = userField();
  const message = h('p', { className: 'message', role: 'status' });
  const confirm = h('button', {}, 'Xác nhận và push');
  confirm.onclick = () => act(confirm, message, () => actions.submit({ promptId: prompt.id, user: user.value }));
  const cancel = h('button', { type: 'button', className: 'plain' }, 'Hủy lần chạy');
  cancel.onclick = () => act(cancel, message, actions.cancel);
  return h('div', { className: 'panel alert' },
    h('h3', {}, 'Xem lại trước khi push'),
    h('p', {}, `Sau khi xác nhận, branch ${prompt.releaseBranch} và tag ${prompt.tag} sẽ lên GitHub.`),
    ...prompt.items.map((item) => h('div', { className: 'file' },
      h('h4', {}, `${item.action}: `, link(item.link, item.title)),
      h('small', {}, `${item.user} đã sửa ${item.files.join(', ')}`),
      h('div', { className: 'sides' },
        h('div', {}, h('small', {}, 'Thay đổi gốc'), code(item.original)),
        h('div', {}, h('small', {}, 'Thay đổi sau khi sửa conflict'),
          code(item.result || 'Không còn thay đổi nào, commit này bị bỏ qua'))))),
    h('label', { className: 'user' }, 'Tên của bạn', user),
    h('div', { className: 'choices' }, confirm, cancel), message);
}

async function act(button, message, action, restore = () => { button.disabled = false; }) {
  button.disabled = true;
  message.textContent = '';
  try {
    await action();
  } catch (err) {
    message.textContent = err.message;
    restore();
  }
}
