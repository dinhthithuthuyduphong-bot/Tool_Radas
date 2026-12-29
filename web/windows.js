import { h } from '/web/dom.js';

// Pop-up windows. The address decides which one is open (#integration), so links, reload and the
// browser's Back button all work.
const windows = new Map();
let current = null;

export function createWindow(id, title, { narrow = false } = {}) {
  const status = h('span', { className: 'window-status', role: 'status' });
  const helpButton = h('button', { type: 'button', className: 'plain', hidden: true, ariaExpanded: 'false' }, 'Help');
  const close = h('button', { type: 'button', className: 'plain close', ariaLabel: `Close ${title}` }, '×');
  const heading = h('h2', { id: `title-${id}` }, title);
  const help = h('aside', { hidden: true, ariaLabel: `${title} help` });
  const content = h('div', { className: 'content' });
  const el = h('dialog', { id: `widget-${id}`, className: narrow ? 'narrow' : '' },
    h('div', { className: 'window-head' }, heading, status, helpButton, close),
    h('div', { className: 'window-body' }, help, content));
  el.setAttribute('aria-labelledby', heading.id);

  helpButton.onclick = () => {
    help.hidden = !help.hidden;
    helpButton.ariaExpanded = String(!help.hidden);
    if (!help.hidden) help.scrollIntoView({ block: 'nearest' });
  };
  close.onclick = () => el.close();
  // A click on the dark area around the window. mousedown, so that selecting text and
  // releasing the mouse outside does not close it.
  el.onmousedown = (event) => { if (event.target === el) el.close(); };
  el.onclose = () => {
    if (current?.el !== el) return;
    const { returnTo } = current;
    current = null;
    location.hash = returnTo;
  };

  document.body.append(el);
  const window = {
    el, content, returnTo: '',
    setStatus(text, kind) {
      status.textContent = text;
      status.dataset.kind = kind;
    },
    setHelp(node) {
      help.replaceChildren(node);
      helpButton.hidden = false;
    },
  };
  windows.set(id, window);
  return window;
}

function route() {
  const next = windows.get(location.hash.slice(1)) ?? null;
  if (next === current) return;
  const previous = current;
  current = next;
  previous?.el.close();
  if (!next) return;
  // Help and contact go back to the window they were opened from.
  const isSupport = (w) => w === windows.get('help') || w === windows.get('contact');
  const from = [...windows].find(([, w]) => w === previous)?.[0] ?? '';
  next.returnTo = isSupport(next) && previous && !isSupport(previous) ? from : '';
  next.el.showModal();
  next.el.dispatchEvent(new Event('window:show'));
}

export function startRouter() {
  addEventListener('hashchange', route);
  route();
}
