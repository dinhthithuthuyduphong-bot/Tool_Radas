// Giả lập TnR. Đường dẫn và tên trường là giả định, chưa đối chiếu với API thật.
import http from 'node:http';

const TICKETS = [
  ['TNR-105', 'Trang giỏ sách tải chậm', 'Mới', 'Cao', null, 'Mở giỏ có hơn 50 cuốn sách mất khoảng 8 giây.'],
  ['TNR-104', 'Sai tổng tiền khi dùng mã giảm giá', 'Đang xử lý', 'Cao', 'An', 'Mã giảm giá bị trừ hai lần khi đổi số lượng.'],
  ['TNR-103', 'Thêm bộ lọc theo tác giả', 'Đang xử lý', 'Trung bình', 'Bình', 'Người dùng muốn lọc danh sách sách theo tác giả.'],
  ['TNR-102', 'Regression test lỗi trên test-01', 'Chờ kiểm tra', 'Trung bình', 'Chi', 'Bộ test smoke dừng giữa chừng trên máy test-01.'],
  ['TNR-101', 'Sửa lỗi chính tả ở trang chủ', 'Đã đóng', 'Thấp', 'An', 'Sửa chữ trong phần giới thiệu.'],
];

export function createMockTnr() {
  return http.createServer((req, res) => {
    const origin = `http://${req.headers.host}`;
    if (req.method === 'GET' && req.url === '/api/tickets') {
      const tickets = TICKETS.map(([key, summary, status, priority, assignee, description], i) => ({
        key, summary, status, priority, assignee, description,
        updated_at: new Date(Date.now() - (i + 1) * 5 * 3_600_000).toISOString(),
        url: `${origin}/tickets/${key}`,
      }));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ tickets }));
    }
    if (req.url.startsWith('/tickets/')) return res.end('Mock TnR ticket');
    res.writeHead(404).end();
  });
}
