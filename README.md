# Tool Radas (bản mẫu)

Trang web nội bộ gồm các widget cho luồng SW integration. Repo chỉ chứa dữ liệu hư cấu:
**không commit code, tên, URL, ticket hay token của công ty.**

## Chạy thử

Cần Node.js 20.6 trở lên và git, không phải cài thêm thư viện.

```
npm run dev    # tool + GitHub, Jenkins, Jira giả lập, mở http://127.0.0.1:3000
npm test
```

`npm run dev` luôn dùng config mẫu và không đọc token, nên không chạm vào hệ thống thật.
Muốn làm lại từ đầu thì tắt tool rồi xóa thư mục `data/`.

Ticket mẫu:

| Ticket | Để thử |
|---|---|
| TNR-101 | Luồng đầy đủ: cherry-pick 2 PR, revert 1 PR, đổi F195 |
| TNR-102 | Cherry-pick bị conflict |
| TNR-103 | Chỉ đổi tag, không cherry-pick hay revert |

Path BSW có chữ `fail` làm GitHub Actions giả lập thất bại. Path đích không phải đường dẫn tuyệt đối làm Jenkins giả lập thất bại.

## Luồng hoạt động

1. **Trigger Integration**: tạo release branch, cherry-pick, revert, sửa file, commit, rồi push branch và tag cùng lúc.
   Mọi lệnh git làm thay đổi repo đều hiện trong console. Lỗi trước bước push thì GitHub chưa thay đổi gì.
   Khi conflict, tool dừng lại: sửa file trong thư mục được báo rồi bấm chạy tiếp, hoặc hủy.
2. **GitHub Actions**: ticket → commit gắn với ticket trên Jira → branch. KmsOn chạy `byd.yaml`, KmsOff chạy `OTA.yaml`.
3. **Jenkins Copy**: ticket → branch → lần chạy mới nhất trên đúng commit hiện tại. Nếu pass thì lấy link artifact và
   gọi pipeline với link đó cùng path đích.

Nút "Lấy thông tin từ ticket" đọc các dòng sau trong mô tả ticket:

```
Target: KmsOn
Base branch: release/2026.12
Release branch: int/TNR-101
Tag name: SAMPLE_BSW_1.0.0
F195: s6hc = 66 77 88; s7ev = 11 22 33
Cherry-pick: <link>; <link>
Revert: <link>
```

## Cấu trúc

```
config/          config mẫu
server/          server, giữ token và gọi API
web/             trang web và phần giao diện dùng chung
widgets/<id>/    mỗi widget một thư mục: server.js + client.js
sample-repo/     nội dung repo BSW mẫu, gồm byd.yaml và OTA.yaml
jenkins/         Jenkinsfile mẫu
mock/            GitHub, Jenkins, Jira giả lập
```

Thêm widget: tạo `widgets/<id>/server.js` (export default hàm nhận `{ config, env }`, trả về `{ title, routes }`)
và `client.js` (export default `render(el, api)`, có thể trả về hàm dọn dẹp), rồi thêm `<id>` vào `widgets` trong config.

## Dùng với hệ thống thật

Tạo `config/config.local.json` (đã gitignore). Mỗi khóa cấp một ở đây thay toàn bộ khóa tương ứng trong config mẫu.

- `repo`: `webUrl` và `cloneUrl` thật. Git dùng quyền có sẵn của máy chạy tool (SSH key hoặc credential helper).
- `integration`: `tagVariable` là tên biến chứa tag trong `bsw_config*.sh`. Bỏ `gitUser` để dùng tên git của máy.
- `github.baseUrl`: `https://api.github.com`, hoặc `https://<host>/api/v3` với GitHub Enterprise Server.
- `jira`: `searchPath` là `/rest/api/2/search` với Jira Server/Data Center, `/rest/api/2/search/jql` với Jira Cloud.
  `devApplicationType` có thể khác khi dùng GitHub Enterprise.
- `jenkins`: `path` của job trong folder viết dạng `folder/job`. `params` là tên parameter của pipeline.

Token đặt qua biến môi trường rồi chạy `npm start`:

- `GITHUB_TOKEN`: quyền Actions read/write, Contents read và Pull requests read.
- `JENKINS_USER`, `JENKINS_TOKEN`: quyền Read và Build trên job.
- `JIRA_TOKEN`: personal access token. Jira Cloud cần thêm `JIRA_USER` là email.

GitHub chỉ cho chạy workflow bằng tay khi file workflow cũng có trên default branch.

## Giới hạn hiện tại

- **Chưa có đăng nhập.** Ai mở được trang đều push được code và chạy được job bằng quyền của server, nên mặc định
  chỉ nghe ở `127.0.0.1`. Cần thêm xác thực trước khi mở cho nhiều người.
- Việc tìm commit từ ticket dùng API nội bộ của Jira (`dev-status`), cần thử lại trên Jira thật.
- Console của lần chạy gần nhất chỉ giữ trong bộ nhớ, tắt tool là mất.
- Danh sách máy nhập tay, lưu ở `data/machines.json`.
