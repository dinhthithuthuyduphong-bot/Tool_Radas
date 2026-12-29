// Tạo phần tử DOM. Chuỗi luôn được chèn dạng text, không phải HTML.
export function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

export const formatTime = (iso) =>
  new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export const STATUS = {
  success: 'Pass', failure: 'Failed', cancelled: 'Đã hủy', aborted: 'Đã hủy', unstable: 'Không ổn định',
  timed_out: 'Quá thời gian', queued: 'Đang chờ', in_progress: 'Đang chạy', running: 'Đang chạy',
  paused: 'Đang chờ xử lý conflict', review: 'Chờ xác nhận trước khi push', checked: 'Đã kiểm tra xong',
  unfinished: 'Chưa xong',
};

export const runItem = (run, label) => h('li', {},
  h('a', { href: run.url, target: '_blank', rel: 'noreferrer' }, label),
  h('span', { className: `status ${run.status}` }, STATUS[run.status] ?? run.status),
  h('small', {}, formatTime(run.startedAt)));

// Gọi load ngay, rồi lặp lại sau mỗi khoảng interval.
export function poll(load, interval, onError) {
  const now = () => load().catch(onError);
  const timer = setInterval(now, interval);
  now();
  return { now, stop: () => clearInterval(timer) };
}
