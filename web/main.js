import { createChainBar, selectAllSteps } from '/web/chain.js';
import { h } from '/web/dom.js';
import { contactContent, guideContent, helpContent } from '/web/support.js';
import { createTicketInput } from '/web/ticket.js';
import { createWindow, startRouter } from '/web/windows.js';

async function request(path, options) {
  let res;
  try {
    res = await fetch(path, options);
  } catch {
    throw new Error('The tool is not responding. Check that it is still running.');
  }
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { field: data.field });
  return data;
}

const post = (path, body) => request(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

const home = document.querySelector('#home');
const enabled = new Set();
// Latest status of every widget: id -> { title, text, kind, detail }.
const statuses = new Map();

const showAttention = () => {
  const count = [...statuses.values()].filter((s) => s.kind === 'attention').length;
  document.title = count ? 'Action needed · Tool Radas' : 'Tool Radas';
};

function createCard({ id, title, description, step }) {
  const status = h('span', { className: 'card-status' }, 'Loading');
  const card = h('a', { className: 'card', href: `#${id}` },
    h('strong', {}, title), h('span', { className: 'card-text' }, description), status);
  const el = h('li', {}, step ? h('span', { className: 'marker', ariaHidden: 'true' }, String(step)) : '', card);
  return {
    el,
    setStatus(text, kind = '') {
      status.textContent = text;
      el.dataset.kind = kind;
    },
  };
}

// Widgets stay loaded while their window is closed, so runs and unfinished edits are kept.
async function mount(widget) {
  const { id, title } = widget;
  const card = createCard(widget);
  const window = createWindow(id, title);
  const showListeners = [];
  window.el.addEventListener('window:show', () => showListeners.forEach((listener) => listener()));

  const setStatus = (text, kind = '', detail = '') => {
    card.setStatus(text, kind);
    window.setStatus(text, kind);
    statuses.set(id, { title, text, kind, detail });
    showAttention();
  };
  const api = {
    get: (path) => request(`/api/${id}/${path}`),
    post: (path, body) => post(`/api/${id}/${path}`, body),
    hasWidget: (other) => enabled.has(other),
    // Targets for the automatic chain, or none when GitHub Actions is not enabled.
    getTargets: async () => (enabled.has('github-actions') ? request('/api/github-actions/targets') : []),
    // kind: '', 'active', 'success', 'failure' or 'attention'.
    setStatus,
    // Called whenever the widget's window opens.
    onShow: (listener) => showListeners.push(listener),
  };
  setStatus('Ready');

  import(`/widgets/${id}/client-help.js`).then((m) => window.setHelp(helpContent(m.default)), () => {});
  import(`/widgets/${id}/client.js`).then((m) => m.default(window.content, api)).catch((err) => {
    window.content.replaceChildren(h('p', { className: 'message bad' }, err.message));
    setStatus('Could not load', 'failure', err.message);
  });
  return card.el;
}

try {
  const [widgets, contact] = await Promise.all([request('/api/widgets'), request('/api/contact')]);
  widgets.forEach((w) => enabled.add(w.id));
  const steps = widgets.filter((w) => w.step).sort((a, b) => a.step - b.step);
  const tools = widgets.filter((w) => !w.step);
  const cards = async (list) => Promise.all(list.map(mount));

  const flow = h('ol', { className: 'flow' }, ...await cards(steps));
  const bar = createChainBar((path, body) => (body ? post(path, body) : request(path)), (automatic) => {
    steps.forEach(({ id }, i) => {
      const next = steps[i + 1];
      flow.children[i].dataset.link = next && automatic.includes(next.id) ? 'automatic' : '';
    });
  });
  // Opens step 1 with the whole chain selected. Nothing starts until the user submits the form.
  const runAll = () => {
    selectAllSteps();
    location.hash = 'integration';
  };
  home.append(
    h('div', { className: 'intro' },
      h('div', {}, h('h1', {}, 'SW integration'), h('p', {}, 'From Jira ticket to copied build. ',
        h('a', { href: '#help' }, 'New here? Read the guide'))),
      h('label', { className: 'current-ticket' }, 'Current ticket', createTicketInput())),
    h('div', { className: 'flow-head' },
      h('p', {}, 'Run the whole chain, or open any step on its own to run or retry only that one.'),
      steps.length === 3 ? h('button', { type: 'button', onclick: runAll }, 'Run all 3 steps') : ''),
    flow, bar);
  if (tools.length) home.append(h('h2', {}, 'Tools'), h('ul', { className: 'tools' }, ...await cards(tools)));

  createWindow('help', 'Help', { narrow: true }).content.append(guideContent(steps));
  const contactWindow = createWindow('contact', 'Contact', { narrow: true });
  contactWindow.el.addEventListener('window:show', () => {
    contactWindow.content.replaceChildren(contactContent(contact, statuses));
  });
  startRouter();
} catch (err) {
  home.replaceChildren(h('p', { className: 'message bad' }, err.message));
}
