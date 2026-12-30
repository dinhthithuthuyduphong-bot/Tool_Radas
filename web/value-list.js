import { h } from '/web/dom.js';
import { linkName } from '/web/ticket-text.js';

const GITHUB_LINK = /^https?:\/\/[^\s;]+\/(pull|commit)\/\w+\S*$/;

// A list with one box per value. Enter opens the next box, and pasting several values fills several boxes.
// separator: what ends a value while typing or pasting. A finished PR or commit link is shown as "PR 2" until it is edited.
// value is everything joined with "; ". Changes are announced with a bubbling input event.
export function createValueList(label, { separator, placeholder }) {
  const split = (text) => text.split(separator).map((part) => part.trim()).filter(Boolean);
  const rows = h('div', { className: 'link-rows' });
  const el = h('div', { role: 'group', ariaLabel: label }, rows);
  const inputs = () => [...rows.querySelectorAll('input')];
  const announce = () => el.dispatchEvent(new Event('input', { bubbles: true }));
  const refresh = () => {
    if (!rows.children.length) rows.append(createRow());
    inputs().forEach((input, i, all) => {
      input.ariaLabel = `${label} ${i + 1}`;
      input.placeholder = i === 0 ? placeholder : '';
      const remove = input.parentElement.lastChild;
      remove.ariaLabel = `Remove ${label} ${i + 1}`;
      remove.hidden = all.length === 1 && !input.value;
    });
  };
  // Puts the links into this row and new rows after it, then moves to the last one.
  const spread = (row, links) => {
    row.firstChild.value = links[0] ?? '';
    row.show();
    let last = row;
    for (const link of links.slice(1)) {
      const next = createRow(link);
      last.after(next);
      last = next;
    }
    refresh();
    last.edit();
  };
  const removeRow = (row) => {
    const neighbour = row.previousSibling ?? row.nextSibling;
    row.remove();
    refresh();
    (neighbour ?? rows.firstChild).edit();
    announce();
  };

  function createRow(value = '') {
    const input = h('input', { value, autocomplete: 'off', spellcheck: false });
    const remove = h('button', { type: 'button', className: 'plain small' }, '×');
    const summary = h('div', { className: 'link-summary' });
    const row = h('div', { className: 'link-row' }, input, summary, remove);
    row.show = () => {
      const link = input.value.trim();
      const isLink = GITHUB_LINK.test(link);
      input.hidden = isLink;
      summary.hidden = !isLink;
      if (!isLink) return;
      const repo = link.split('/').slice(3, 5).join('/');
      summary.replaceChildren(h('a', { href: link, title: link, target: '_blank', rel: 'noreferrer' }, linkName(link)), h('small', {}, repo),
        h('button', { type: 'button', className: 'plain small', ariaLabel: `Edit ${linkName(link)}`, onclick: row.edit }, 'Edit'));
    };
    row.edit = () => {
      input.hidden = false;
      summary.hidden = true;
      input.focus();
    };
    input.onblur = row.show;
    remove.onclick = () => removeRow(row);
    input.oninput = () => {
      input.ariaInvalid = 'false';
      if (separator.test(input.value)) {
        const links = split(input.value);
        spread(row, links.length > 1 ? links : [...links, '']);
      } else refresh();
    };
    // A text box drops line breaks on paste, so read the clipboard text directly.
    input.onpaste = (event) => {
      const links = split(event.clipboardData.getData('text'));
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
        if (next && !next.firstChild.value) next.edit();
        else spread(row, [input.value.trim(), '']);
      } else if (event.key === 'Backspace' && !input.value && rows.children.length > 1) {
        event.preventDefault();
        removeRow(row);
      }
    };
    row.show();
    return row;
  }
  refresh();

  return {
    el,
    get value() { return inputs().map((i) => i.value.trim()).filter(Boolean).join('; '); },
    set value(text) {
      rows.replaceChildren(...split(text).map((link) => createRow(link)));
      refresh();
    },
    // Marks the box whose link is quoted in the message, or clears every mark.
    setError(message) {
      const wrong = message ? inputs().find((i) => i.value.trim() && message.includes(`"${i.value.trim()}"`)) ?? inputs()[0] : null;
      inputs().forEach((i) => { i.ariaInvalid = String(i === wrong); });
      wrong?.parentElement.edit();
    },
  };
}
