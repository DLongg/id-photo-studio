# 02 · Kiến trúc

[← Mục lục](README.md) · [Dữ liệu](04-database-schema.md) · [API](05-api-spec.md)

```mermaid
flowchart LR
    C["Khách và thợ (trình duyệt)"] --> WEB["Web SPA / PWA (Cloudflare Pages)"]
    WEB -->|REST API v1| API["Hono (Cloudflare Workers)"]
    APP["App thợ tương lai (Expo)"] -.-> API
    SH["packages/shared"] -.-> WEB
    SH -.-> API
    SH -.-> APP
    API -->|Drizzle| DB[("D1 (SQLite)")]
    API -->|Gốc và thumbnail| R2[("R2 riêng tư")]
    API --> BOT["Thông báo Telegram (tùy chọn)"]
    CRON["Cloudflare Cron"] --> API
```

| Thành phần | Stack và trách nhiệm |
| --- | --- |
| Workspace | Node 22+, npm workspaces, TypeScript strict; npm lockfile tái lập được. |
| `apps/web` | Vite 6, React 19, Tailwind CSS v4; SPA CDN, tải module admin theo route, manifest/icon/service worker cho PWA. |
| `apps/api` | Hono + Zod trên Workers. Thực thi quyền, giá, state machine và chính sách lưu ảnh trên server. |
| `packages/shared` | Type, schema Zod, quy cách, trạng thái, nhãn, prompt, DTO; không phụ thuộc DOM, D1 hay R2 để Expo dùng lại. |
| `apps/staff-app` | Expo / React Native tương lai; dùng cùng REST API, không thuộc đợt đầu. |
| D1/R2 | Drizzle trên D1 giữ dữ liệu nghiệp vụ; R2 riêng tư giữ byte ảnh. |
| VietQR | `img.vietqr.io` tạo ảnh mã theo ngân hàng, STK, tổng tiền và mã đơn. Không phải bằng chứng đã nhận tiền. Không gửi SĐT hay ảnh khách sang VietQR. |

## Upload và truy cập ảnh

- Mỗi phiên bản nhận một `multipart/form-data` chứa ảnh gốc ≤20 MiB và thumbnail ≤2 MiB. Thumbnail do trình duyệt tạo; API kiểm tra kích thước, định dạng và chữ ký file. Giới hạn tổng body trước khi parse; nghiệm thu file sát ngưỡng trên runtime mục tiêu. Cache/CDN không lưu ảnh khách công khai.
- Quy ước key: `orders/{orderId}/v{N}/original.{ext}` và `orders/{orderId}/v{N}/thumb.{ext}`; dùng vùng staging hoặc key dành riêng theo lần upload để lần gửi đồng thời không ghi đè. D1 ghi đồng nhất đơn/phiên bản/sự kiện; R2 và D1 **không** có giao dịch chung. Chỉ công bố ảnh sau khi ghi metadata thành công; dọn object của lần thất bại và có đường retry dọn file mồ côi.
- `/api/v1/media` xác minh URL ký HMAC-SHA256 ngắn hạn, ràng buộc với key và hạn, rồi stream từ R2. URL ký là quyền truy cập; không ghi query vào log, dùng `Referrer-Policy: no-referrer` và không cache công khai. Không đưa JWT lên URL. Dashboard chỉ nhận thumbnail; chỉ tải original khi thợ yêu cầu zoom/tải.
- `/api/v1/staff/orders/:id/download`: Bearer JWT, kiểm tra quyền theo đơn/trạng thái; stream bản gốc với `Content-Disposition: attachment`. Quy tắc giữ file/tải để in nằm trong [trạng thái đơn](03-state-machine.md).

## Xác thực và riêng tư

- Seed local dùng Web Crypto PBKDF2-SHA256, 100.000 vòng và salt ngẫu nhiên 16 byte; lưu tham số theo từng hash. Trước production phải rà lại work factor theo hướng dẫn hiện hành và giới hạn CPU Workers; hỗ trợ nâng cấp hash. Không log mật khẩu hay hash.
- `hono/jwt` HS256, JWT nhân viên hết hạn sau 7 ngày theo cấu hình ban đầu. Kiểm tra chữ ký, hạn, danh tính và role; secrets qua Workers Secrets, không có giá trị dev mặc định ở production. Route cấu hình/maintenance thay đổi dữ liệu chỉ dành cho admin.
- Khách truy cập đơn bằng `tracking_token` ngẫu nhiên hoặc mã đơn + SĐT chuẩn hóa (`+84` về `0`). SĐT là mức bảo vệ tối thiểu: không gửi thông tin đơn nếu không khớp, hạn chế tần suất thử, tránh trả token khi tra bằng SĐT. Không log token/SĐT thô, giới hạn đăng nhập và upload; allowlist origin Web production và không ghi dữ liệu cá nhân vào cache service worker.

## Thông báo và dọn ảnh

`NotificationProvider.send(event)` mở rộng sang Email/Push. `ConsoleNotificationProvider` dành cho local; `TelegramNotificationProvider` bật khi có `TELEGRAM_BOT_TOKEN` và `TELEGRAM_CHAT_ID`. Thông báo đơn mới, bản sửa và khách báo tiền sau khi commit, chạy ngoài đường phản hồi bằng `waitUntil`; chỉ gửi mã đơn và loại sự kiện, lỗi không làm hỏng nghiệp vụ.

Cron `0 2 * * *` (02:00 UTC) xử lý theo lô: đánh hết hạn đúng trạng thái, xóa ảnh R2 của đơn hết hạn, purge ảnh của đơn hoàn tất/hủy sau `cleanupCompletedAfterDays`. Ghi `R2_PURGED` sau khi xóa thành công; retry an toàn nếu job dừng giữa chừng. Không tự hết hạn đơn đã báo/đã nhận tiền.

## Môi trường

Local: Vite `:5173` proxy `/api` tới `wrangler dev` `:8787`, D1/R2 giả lập, không cần tài khoản cloud. Production: Pages phục vụ SPA có fallback route; Workers API và bindings D1/R2 riêng theo môi trường, HTTPS, secrets riêng, có cấu hình origin/API base rõ ràng. Chạy thử staging với bindings thật trước khi mở nhận ảnh/thanh toán.
