# 05 · Hợp đồng REST API

[← Mục lục](README.md) · [Trạng thái](03-state-machine.md) · [Dữ liệu](04-database-schema.md)

## Quy ước

Tiền là số nguyên VND, thời gian ISO 8601 UTC, JSON dùng camelCase. Tất cả đường dẫn dưới đây có tiền tố `/api/v1`. Request JSON dùng `Content-Type: application/json` trừ upload; mọi ví dụ đều là dữ liệu giả. Staff gửi `Authorization: Bearer <jwt>` (trừ login). Đơn khách cần `?token=...` hoặc `?phone=...` (chuẩn hóa `+84` về `0`); không trả token trong kết quả tra cứu, không cache dữ liệu riêng tư. `:code` là mã đơn; `:id` là ID nội bộ chỉ cho staff.

```json
{"error":{"code":"INVALID_TRANSITION","message":"Đơn này chưa thể chuyển trạng thái.","details":{"status":"PENDING_REVIEW"}}}
```

| HTTP | Khi nào |
| --- | --- |
| `200` / `201` | Thành công / tạo đơn mới. |
| `400` | Dữ liệu không hợp lệ, thiếu disclaimer, sai nền bắt buộc, ảnh hỏng. |
| `401` | Staff JWT thiếu/sai/hết hạn, hoặc xác thực webhook không hợp lệ khi bật. |
| `403` | Không có quyền role, thông tin tra cứu sai hoặc chữ ký URL ảnh sai/hết hạn. |
| `404` | Không tìm thấy tài nguyên hoặc ảnh đã dọn; production không nên để khác biệt thông báo giúp dò mã đơn. |
| `409` | Xung đột trạng thái/bản đã duyệt thay đổi/hết quota/hết hạn thao tác. |
| `413` / `415` / `429` | Body quá lớn / định dạng không hỗ trợ / quá tần suất. |
| `500` | Lỗi ngoài dự kiến; không lộ stack trace hay dữ liệu nhạy cảm. |

## DTO dùng chung

`OrderDetail` chứa thông tin đơn, quy cách, số lượng/giá, `status`, `deliveryMode`, `revisionCount`, `maxRevisions`, `approvedVersionId`, `disclaimerAcceptedAt`, `expiresAt`, thời điểm tạo/cập nhật; `versions` (`id`, `versionNumber`, `width`, `height`, `fileSize`, `mimeType`, `clientWarnings`, `createdAt`, `thumbUrl`; `originalUrl` chỉ khi có quyền), `reviews` (`photoVersionId`, `decision`, `issueTags`, `comment`, `generatedPrompt`, `createdAt`) và `events` (`eventType`, `actorType`, `payload`, `createdAt`). DTO khách không chứa ID thợ hoặc dữ liệu nội bộ; thông tin lấy ảnh và `vietQr` có khi phù hợp. DTO staff có ID nội bộ và thông tin liên hệ để xử lý đơn. Cả hai DTO đơn hàng có `customerNote` (`null` nếu không có ghi chú). `OrderSummary` thêm `versionCount` và chỉ `thumbUrl`, không chứa `originalUrl`. Ví dụ sau rút gọn để làm rõ trường thay đổi.

## Public và media

| Endpoint | Request | Phản hồi thành công (ví dụ rút gọn) |
| --- | --- | --- |
| `GET /health` | Không auth | `200 {"ok":true}`. |
| `GET /public/config` | Không auth | `200 {"shopName":"ID Photo Studio","holdDays":5,"photoSpecs":[{"code":"3X4","unitPrice":25000}],"issueTags":[],"backgroundColors":{}}`; cả danh mục tag, nền, ngân hàng và hướng dẫn; không có secrets. |
| `GET /media` | Query `key`, `exp` (Unix giây), `sig` (HMAC ký key/hạn) | `200` stream ảnh, ví dụ `Content-Type: image/webp`; cache riêng tư không vượt hạn chữ ký. |

## Khách hàng

Upload dùng `multipart/form-data`: file `original` bắt buộc, `thumbnail` bản nhẹ (Web luôn gửi; có thể fallback ảnh gốc khi client không gửi được), `width`, `height` là số nguyên dương, `clientWarningsJson` là JSON mảng tùy chọn. API kiểm tra byte/kích thước/kiểu ảnh, không tin MIME khai báo. Khi dùng ảnh gốc làm fallback, không tự tải byte gốc trong dashboard: có thể hiện placeholder đến khi có thumbnail thật.

| Endpoint | Request / điều kiện | Phản hồi thành công (ví dụ rút gọn) |
| --- | --- | --- |
| `POST /orders` | Upload + `customerPhone`, `photoSpecCode`, `backgroundColor`, `quantity` (số vỉ nguyên dương); `customerName` bắt buộc (tối đa 120 ký tự); `customerNote` tùy chọn (tối đa 500 ký tự). Form web không thu email; API vẫn chấp nhận `customerEmail` tùy chọn từ client cũ. Giá tính từ config API. | `201 {"orderCode":"ID-20261219-8F2A","trackingToken":"<private>","status":"PENDING_REVIEW","totalPrice":25000,"versions":[{"versionNumber":1}]}`. Token chỉ cấp lúc tạo. |
| `GET /orders/:code` | Token hoặc SĐT theo quy ước. | `200 OrderDetail`, ví dụ `{"orderCode":"ID-20261219-8F2A","status":"NEEDS_REVISION","revisionCount":0,"maxRevisions":3,"reviews":[{"issueTags":["WRONG_ASPECT_RATIO"],"generatedPrompt":"…"}]}`. |
| `POST /orders/:code/photos` | Auth khách + upload mới; chỉ `NEEDS_REVISION`, còn lượt và chưa hết hạn. | `200 OrderDetail`, `{"status":"PENDING_REVIEW","revisionCount":1,"versions":[{"versionNumber":1},{"versionNumber":2}]}`. |
| `POST /orders/:code/confirm` | Auth khách + `{"disclaimerAccepted":true,"approvedVersionId":"<version-id>","deliveryMode":"PREPAY_PRINT_NOW"}`; mode còn lại là `PAY_AT_SHOP`. ID phải trùng bản đã duyệt. | `200 OrderDetail`, `{"status":"AWAITING_PAYMENT","vietQr":{"bankCode":"MB","accountNo":"<demo>","amount":25000,"orderCode":"ID-20261219-8F2A","qrImageUrl":"https://img.vietqr.io/image/…"}}` hoặc `{"status":"RESERVED_AT_SHOP","expiresAt":"2026-12-24T13:45:00Z"}`. `vietQr` có thêm tên ngân hàng/chủ tài khoản. |
| `POST /orders/:code/payment-report` | Auth khách, body `{}`; chỉ khi đang chờ chuyển khoản, chưa hết hạn. | `200 OrderDetail`, `{"status":"PAYMENT_REPORTED","paymentConfirmedAt":null}`. |

## Staff / Admin

| Endpoint | Request / điều kiện | Phản hồi thành công (ví dụ rút gọn) |
| --- | --- | --- |
| `POST /staff/auth/login` | `{"username":"admin","password":"<local-password>"}`; không JWT. | `200 {"token":"<jwt>","staff":{"id":"<id>","displayName":"Quản trị viên","role":"admin"}}`. |
| `GET /staff/auth/me` | JWT. | `200 {"id":"<id>","displayName":"Quản trị viên","role":"admin"}`. |
| `GET /staff/orders` | JWT; `group`, `status`, `q` (mã hoặc SĐT), `page` (từ 1), `limit` (mặc định 20, tối đa 100). `status` thu hẹp group nếu cùng dùng. | `200 {"items":[{"orderCode":"ID-20261219-8F2A","thumbUrl":"<signed-url>","versionCount":1}],"pagination":{"page":1,"limit":20,"total":1},"counts":{"pending":1,"payment":0,"printing":0,"reserved":0,"all":1}}`; counts toàn hàng đợi theo tab. |
| `GET /staff/orders/:id` | JWT. | `200 OrderDetail`, ví dụ `{"id":"<id>","status":"PENDING_REVIEW","versions":[{"id":"<v1>","width":1000,"height":500,"fileSize":18500}]}`. |
| `POST /staff/orders/:id/review` | JWT; `{"photoVersionId":"<v1>","decision":"NEEDS_REVISION","issueTags":["WRONG_ASPECT_RATIO"],"comment":"Khung đang ngang"}`; quyết định còn lại `APPROVED`. | `200 OrderDetail`, ví dụ `{"status":"NEEDS_REVISION","reviews":[{"decision":"NEEDS_REVISION","generatedPrompt":"…"}]}`. |
| `POST /staff/orders/:id/confirm-payment` | JWT; `{}`; chỉ dùng khi đã đối soát tiền thật và đúng đơn. | `200 OrderDetail`, `{"status":"PRINTING","paymentConfirmedAt":"2026-12-19T13:45:00Z"}`. |
| `PATCH /staff/orders/:id/status` | JWT; `{"status":"READY_FOR_PICKUP"}`; chỉ `PRINTING`, `READY_FOR_PICKUP`, `COMPLETED`, `CANCELLED` theo ma trận. Không dùng để bỏ qua xác nhận tiền. | `200 OrderDetail`, ví dụ `{"status":"READY_FOR_PICKUP"}`. |
| `GET /staff/orders/:id/download` | JWT; query `versionId` tùy chọn, phải đúng bản được phép in; mặc định bản đã duyệt. | `200` binary, `Content-Disposition: attachment; filename="ID-20261219-8F2A_v2_3X4.png"`. |
| `GET /staff/settings` | JWT admin. | `200 ShopSettings`, ví dụ `{"shopName":"ID Photo Studio","maxRevisions":3,"holdDays":5}` (rút gọn). |
| `PUT /staff/settings` | JWT admin; toàn bộ `ShopSettings`, không phải patch; validate các mục trong đặc tả sản phẩm, schema dữ liệu. | `200 ShopSettings` đã lưu. |
| `POST /staff/maintenance/cleanup` | JWT admin; `{}`; dùng cho vận hành/kiểm thử. | `200 {"expiredOrders":0,"purgedOrders":0}`. |

## Webhook thanh toán (khung tích hợp)

`POST /webhooks/payment`: chưa bật xử lý thật ở đợt đầu. Payload chuẩn hóa nội bộ ví dụ `{"orderCode":"ID-20261219-8F2A","amount":25000,"transactionId":"<provider-tx-id>"}`, `X-Webhook-Secret` chỉ dành cho scaffold/test, không thay thế cơ chế xác thực nhà cung cấp. Khi chưa bật: `501` với error code `PAYMENT_WEBHOOK_DISABLED`. Trước khi bật SePay/PayOS: thêm adapter xác thực theo tài liệu nhà cung cấp, đối chiếu số tiền/mã đơn, chống phát lại theo ID giao dịch và ghi nhận đối soát trước khi chuyển sang `PRINTING`. Phản hồi chuẩn hóa khi triển khai: `200 {"accepted":true}` cho sự kiện đã xử lý hoặc gửi lại hợp lệ.
