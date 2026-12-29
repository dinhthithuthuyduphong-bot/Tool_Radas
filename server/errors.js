// Lỗi có thông báo hiển thị được cho người dùng.
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
