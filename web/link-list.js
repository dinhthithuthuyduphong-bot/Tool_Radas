import { h } from '/web/dom.js';

const splitLinks = (text) => text.split(/[;\s]+/).filter(Boolean);

// A list with one box per link. Enter opens the next box, and pasting several links fills several boxes.
// value is the links joined with "; ". Changes are announced with a bubbling input event.
export function createLinkList(label) {
  const rows = h('div', { className: 'link-rows' });
  const el = h('div', { role: 'group', ariaLabel: label }, rows);
  const inputs = () => [...rows.querySelectorAll('input')];
  const announce = () => el.dispatchEvent(new Event('input', { bubbles: true }));
  const refresh = () => {
    if (!rows.children.length) rows.append(createRow());
    inputs().forEach((input, i, all) => {
      input.ariaLabel = `${label} ${i + 1}`;
      input.placeholder = i === 0 ? 'Paste a PR or commit link, then press Enter' : '';
      input.nextSibling.ariaLabel = `Remove ${label.toLowerCase()} ${i + 1}`;
      input.nextSibling.hidden = all.length === 1 && !input.value;
    });
  };
  // Puts the links into this row and new rows after it, then moves to the last one.
  const spread = (row, links) => {
    row.firstChild.value = links[0] ?? '';
    let last = row;
    for (const link of links.slice(1)) {
      const next = createRow(link);
      last.after(next);
      last = next;
    }
    refresh();
    last.firstChild.focus();
  };
  const removeRow = (row) => {
    const neighbour = row.previousSibling ?? row.nextSibling;
    row.remove();
    refresh();
    (neighbour ?? rows.firstChild).firstChild.focus();
    announce();
  };

  function createRow(value = '') {
    const input = h('input', { value, autocomplete: 'off', spellcheck: false });
    const remove = h('button', { type: 'button', className: 'plain small' }, '×');
    const row = h('div', { className: 'link-row' }, input, remove);
    remove.onclick = () => removeRow(row);
    input.oninput = () => {
      input.ariaInvalid = 'false';
      if (/[;\s]/.test(input.value)) {
        const links = splitLinks(input.value);
        spread(row, links.length > 1 ? links : [...links, '']);
      } else refresh();
    };
    // A text box drops line breaks on paste, so read the clipboard text directly.
    input.onpaste = (event) => {
      const links = splitLinks(event.clipboardData.getData('text'));
      if (links.length < 2) return;
      event.preventDefault();
      spread(row, input.value ? [input.value, ...links] : links);
      announce();
    };
    input.onkeydown = (event) => {
      if (event.isComposing) return;
      if (event.key === 'Enter') {
        event.preventDefault(); // do not submit the form
        if (!input.value.trim()) return;
        const next = row.nextSibling;
        if (next && !next.firstChild.value) next.firstChild.focus();
        else spread(row, [input.value.trim(), '']);
      } else if (event.key === 'Backspace' && !input.value && rows.children.length > 1) {
        event.preventDefault();
        removeRow(row);
      }
    };
    return row;
  }
  refresh();

  return {
    el,
    get value() { return inputs().map((i) => i.value.trim()).filter(Boolean).join('; '); },
    set value(text) {
      rows.replaceChildren(...splitLinks(text).map((link) => createRow(link)));
      refresh();
    },
    // Marks the box whose link is quoted in the message, or clears every mark.
    setError(message) {
      const wrong = message ? inputs().find((i) => i.value.trim() && message.includes(`"${i.value.trim()}"`)) : null;
      inputs().forEach((i) => { i.ariaInvalid = String(i === wrong); });
      if (message) (wrong ?? inputs()[0]).focus();
    },
  };
}
