import { h } from '/web/dom.js';

// Shows a Jira description: "Label: value" lines as a small table, links as "PR 2", and the usual Jira
// formatting (*bold*, {{code}}, [text|link], bullets). Everything else stays as written.
const LINK = String.raw`https?:\/\/[^\s|\];,<>"]*[^\s|\];,<>".)]`;
const INLINE = new RegExp(String.raw`\[([^\]|]+)\|(${LINK})\]|(${LINK})|\{\{(.+?)\}\}|(?<![\w*])\*(\S(?:[^*]*\S)?)\*(?![\w*])`, 'g');

// "PR 2" or "Commit 67fde4d" for a GitHub link, otherwise the address itself.
export const linkName = (url) => {
  const [, type, id] = url.match(/\/(pull|commit)\/(\w+)/) ?? [];
  if (!type) return url.replace(/^https?:\/\//, '');
  return type === 'pull' ? `PR ${id}` : `Commit ${id.slice(0, 7)}`;
};
const link = (url, text) => h('a', { href: url, title: url, target: '_blank', rel: 'noreferrer' }, text);

function inline(text) {
  const parts = [];
  let end = 0;
  for (const match of text.matchAll(INLINE)) {
    const [all, name, named, plain, code, bold] = match;
    parts.push(text.slice(end, match.index));
    if (named) parts.push(link(named, name));
    else if (plain) parts.push(link(plain, linkName(plain)));
    else parts.push(h(code ? 'code' : 'strong', {}, code ?? bold));
    end = match.index + all.length;
  }
  return [...parts, text.slice(end)];
}

// Several links become separate items. Other values may contain ";" themselves, so they stay together.
function value(text) {
  const items = text.split(/[;,]\s*/).filter(Boolean);
  if (items.length < 2 || !items.every((item) => /^https?:\/\/\S+$/.test(item))) return inline(text);
  return items.map((item) => h('span', { className: 'ticket-link' }, ...inline(item)));
}

// Shows form values the same way. entries: [label, value], where value may hold several items joined with ";".
export const valueTable = (entries) => h('div', { className: 'ticket-text' }, h('dl', {}, ...entries.flatMap(([label, text]) => [
  h('dt', {}, label),
  h('dd', {}, ...text.split(/;\s*/).filter(Boolean).map((item) => h('span', { className: 'ticket-link' },
    /^https?:\/\/\S+$/.test(item) ? link(item, linkName(item)) : item))),
])));

export function ticketText(description) {
  const el = h('div', { className: 'ticket-text' });
  let list = null; // the table or bullets being filled
  const add = (tag, ...nodes) => {
    if (list?.localName !== tag) el.append(list = h(tag));
    list.append(...nodes);
  };
  for (const line of description.replace(/\r|\{color(?::[^}]*)?\}/g, '').split('\n').map((l) => l.trim())) {
    const [, label, text] = line.match(/^\*?([\p{L}\d][\p{L}\d /_-]{0,28}?)\*?\s*:\*?\s+(\S.*)$/u) ?? [];
    const bullet = line.match(/^[*-]\s+(.+)$/)?.[1];
    if (label) add('dl', h('dt', {}, label), h('dd', {}, ...value(text)));
    else if (bullet) add('ul', h('li', {}, ...inline(bullet)));
    else {
      list = null;
      if (line) el.append(h('p', {}, ...inline(line)));
    }
  }
  if (!el.children.length) el.append(h('p', { className: 'muted' }, 'This ticket has no description'));
  return el;
}
