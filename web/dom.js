// Creates a DOM element. Strings are always inserted as text, never as HTML.
export function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

export const formatTime = (iso) =>
  new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export const STATUS = {
  success: 'Passed', failure: 'Failed', cancelled: 'Cancelled', aborted: 'Cancelled', unstable: 'Unstable',
  timed_out: 'Timed out', queued: 'Queued', in_progress: 'Running', running: 'Running',
  paused: 'Waiting for you to resolve a conflict', review: 'Waiting for your confirmation',
  checked: 'Check finished', unfinished: 'Unfinished',
};

export const runItem = (run, label) => h('li', {},
  h('a', { href: run.url, target: '_blank', rel: 'noreferrer' }, label),
  h('span', { className: `status ${run.status}` }, STATUS[run.status] ?? run.status),
  h('small', {}, formatTime(run.startedAt)));

// Calls load now, then again after every interval.
export function poll(load, interval, onError) {
  const now = () => load().catch(onError);
  const timer = setInterval(now, interval);
  now();
  return { now, stop: () => clearInterval(timer) };
}
