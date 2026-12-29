# Tool Radas (bản mẫu)

Trang web nội bộ gồm các widget. Repo chỉ chứa dữ liệu hư cấu: **không commit code, tên, URL hay token của công ty.**

## Chạy thử

Cần Node.js 20.6 trở lên, không phải cài thêm thư viện.

```
npm run dev    # tool + GitHub, Jenkins và TnR giả lập, mở http://127.0.0.1:3000
npm test
```

## Cấu trúc

```
config/             config mẫu
server/             server, giữ token và gọi API
web/                trang web và phần giao diện dùng chung
widgets/<id>/       mỗi widget một thư mục: server.js + client.js
mock/               GitHub, Jenkins và TnR giả lập
.github/workflows/  workflow mẫu
jenkins/            Jenkinsfile mẫu
```

## Thêm widget

1. `widgets/<id>/server.js`: export default hàm nhận `{ config, env }`, trả về `{ title, routes }`.
   Route có dạng `'GET /list': ({ query, body }) => dữ liệu`, được gọi qua `/api/<id>/list`.
2. `widgets/<id>/client.js`: export default hàm `render(el, api)`, có thể trả về hàm dọn dẹp.
3. Thêm `<id>` vào `widgets` trong config.

## Dùng với hệ thống thật

Tạo `config/config.local.json` (đã gitignore). Mỗi khóa cấp một ở đây thay toàn bộ khóa tương ứng trong config mẫu:

- `github.baseUrl`: `https://api.github.com`, hoặc `https://<host>/api/v3` với GitHub Enterprise Server.
- `jenkins.baseUrl`: địa chỉ Jenkins. `path` của job trong folder viết dạng `folder/job`.
- `tnr`: **API trong bản mẫu là giả định**, chưa đối chiếu với TnR thật. Khi có tài liệu API, sửa đường dẫn, xác thực và
  phần đổi tên trường trong `widgets/tnr-tickets/server.js`. Chưa có API thì bỏ `tnr-tickets` khỏi `widgets`.

Đặt token qua biến môi trường rồi chạy `npm start`:

- `GITHUB_TOKEN`: cần quyền Actions read/write trên repo liên quan.
- `JENKINS_USER`, `JENKINS_TOKEN`: API token của Jenkins, cần quyền Read và Build trên job.

## Giới hạn hiện tại

- **Chưa có đăng nhập.** Ai mở được trang đều chạy được job bằng token của server, nên mặc định chỉ nghe ở `127.0.0.1`. Cần thêm xác thực trước khi mở cho nhiều người.
- Tên người mượn máy do người dùng tự nhập.
- Danh sách máy lưu ở `data/machines.json` và nhập tay, tool chưa kiểm tra máy có đang bật hay không.
