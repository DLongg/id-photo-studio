# ID Photo Studio

> **Khách tự chụp & tự cá nhân hóa ảnh – Tiệm kiểm duyệt kỹ thuật & in ấn chuẩn đẹp.**

Ứng dụng web & PWA quản lý quy trình gửi ảnh thẻ trực tuyến cho tiệm ảnh: khách hàng gửi ảnh không cần tạo tài khoản, trình duyệt kiểm tra nhanh độ phân giải & tỉ lệ ngay trên máy (`0ms`), gợi ý chỉnh ảnh bằng prompt an toàn (luôn giữ nguyên đường nét khuôn mặt tự nhiên), thợ duyệt ảnh theo hàng đợi tối ưu 10–15 giây/đơn, hỗ trợ cả **In ngay – chuyển khoản VietQR** và **Đến tiệm in & thanh toán**.

---

## Kiến trúc tổng quan

Dự án sử dụng **npm workspaces** (Node 22+, TypeScript strict):

```text
id-photo-studio/
├── packages/
│   └── shared/          # @id-photo/shared: types, Zod schemas, state machine, prompt builder, VietQR
├── apps/
│   ├── api/             # @id-photo/api: Hono + Cloudflare Workers + Drizzle ORM (D1) + R2 + Cron
│   └── web/             # @id-photo/web: Vite 6 + React 19 + Tailwind CSS v4 + PWA
├── scripts/
│   └── e2e-verify.mjs   # Kiểm thử tự động end-to-end luồng API
└── docs/                # Đặc tả sản phẩm, kiến trúc, state machine, DB schema, API & 11 UI mockups
```

- **Tách quyền xem & in**: Ảnh lưu tại Cloudflare R2 riêng tư, truy cập qua URL ký HMAC-SHA256 ngắn hạn (`/api/v1/media`). Danh sách `/admin` chỉ tải ảnh thumbnail; bản gốc chỉ tải khi thợ bấm **Xem ảnh gốc** hoặc tải bản in qua `/api/v1/staff/orders/:id/download` (chỉ mở sau khi xác nhận tiền hoặc xác nhận khách đến tiệm).
- **Không tự chỉnh mặt / không gửi ảnh sang AI**: Web chỉ gợi ý prompt chỉnh ảnh cho khách tự sao chép; bước xác nhận in bắt buộc tích checkbox miễn trừ trách nhiệm gắn với `approvedVersionId`.

---

## Chạy nhanh tại máy (Local Quick Start)

Yêu cầu: **Node.js >= 22** và **npm**. Không cần tài khoản Cloudflare để chạy local (Wrangler giả lập D1 và R2 ngay trên máy).

```bash
# 1. Cài đặt dependencies toàn monorepo
npm install

# 2. Chạy migration D1 local
npm run db:migrate:local

# 3. Seed dữ liệu mẫu (tài khoản nhân viên, cấu hình tiệm & 7 đơn demo kèm ảnh mẫu vào R2 local)
npm run db:seed:demo

# 4. Chạy đồng thời API (http://127.0.0.1:8787) và Web (http://127.0.0.1:5173)
npm run dev
```

Mở trình duyệt tại:
- **Khách hàng**: `http://127.0.0.1:5173/` (tạo đơn), `http://127.0.0.1:5173/track` (tra cứu đơn)
- **Thợ ảnh / Quản trị (PWA)**: `http://127.0.0.1:5173/admin/login`

### Các lệnh kiểm tra chất lượng

```bash
npm run test        # Unit tests cho @id-photo/shared (Vitest)
npm run typecheck   # TypeScript strict check cho shared, api, web
npm run build       # Build shared + typecheck api + production build web
npm run e2e         # Chạy E2E verification (yêu cầu API đang chạy tại 127.0.0.1:8787)
```

---

## Tài khoản & dữ liệu Demo (Local)

Sau khi chạy `npm run db:seed:demo` (an toàn khi chạy lại nhiều lần — idempotent):

### Tài khoản nhân viên (`/admin/login`)

| Vai trò | Tên đăng nhập | Mật khẩu | Quyền hạn |
| --- | --- | --- | --- |
| Quản trị viên (`admin`) | `admin` | `admin123` | Duyệt ảnh, đối soát tiền, in/giao, chỉnh cấu hình & bảng giá |
| Thợ ảnh (`photographer`) | `thoanh` | `tho123` | Duyệt ảnh, đối soát tiền, in/giao (không sửa giá/VietQR) |

### 7 đơn hàng Demo

| Mã đơn | SĐT tra cứu | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| `ID-20261219-8F2A` | `0912345678` | `PENDING_REVIEW` | Đã gửi lại `v2` (có lịch sử `v1` + góp ý) |
| `ID-20261219-K9P4` | `0987654321` | `PENDING_REVIEW` | Đơn mới gửi `v1` |
| `ID-20261219-REV1` | `0909112233` | `NEEDS_REVISION` | Có tag lỗi, nhận xét thợ & prompt sửa nhanh |
| `ID-20261219-APR1` | `0938445566` | `APPROVED_WAITING_CONFIRM` | Đã duyệt, chờ chọn cách in & tích miễn trừ |
| `ID-20261219-PAY1` | `0977889900` | `PAYMENT_REPORTED` | Khách đã báo chuyển khoản, chờ thợ đối soát |
| `ID-20261219-SHP1` | `0918223344` | `RESERVED_AT_SHOP` | Giữ file tại tiệm (khóa tải in cho đến khi khách đến) |
| `ID-20261219-PRT1` | `0966554433` | `READY_FOR_PICKUP` | Đã in xong, chờ khách đến nhận |

> Bạn có thể truy cập nhanh từng đơn bằng `/track` (nhập Mã đơn + SĐT) hoặc trực tiếp `/orders/ID-20261219-REV1?phone=0909112233`.

---

## Cấu hình thông báo Telegram Bot (Tùy chọn)

Hệ thống tự dùng `ConsoleNotificationProvider` khi chạy local (log sự kiện ra terminal API). Để bật gửi thông báo đơn mới, ảnh gửi lại và khách báo chuyển khoản qua Telegram, thiết lập 2 secrets cho Worker:

```bash
cd apps/api
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
```

Token chỉ lưu tại biến môi trường của Worker, không bao giờ hiển thị trên UI và tin nhắn chỉ chứa mã đơn cùng loại sự kiện (không gửi SĐT hay ảnh khách).

---

## Triển khai lên Cloudflare (Production)

### 1. Tạo tài nguyên D1 & R2

```bash
cd apps/api
npx wrangler d1 create id-photo-studio-db
npx wrangler r2 bucket create id-photo-studio-photos
```

Cập nhật `database_id` vào `apps/api/wrangler.toml`, sau đó chạy migration lên D1 production:

```bash
npx wrangler d1 migrations apply id-photo-studio-db --remote
```

### 2. Thiết lập Secrets & Deploy API (Cloudflare Workers)

Không dùng secret mặc định của môi trường dev trên production:

```bash
cd apps/api
npx wrangler secret put JWT_SECRET
npx wrangler secret put MEDIA_SIGN_SECRET
npx wrangler secret put WEBHOOK_SECRET
# Tùy chọn: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
```

Cập nhật `CORS_ORIGIN` trong `apps/api/wrangler.toml` trỏ đúng domain Cloudflare Pages, sau đó deploy:

```bash
npm run build:shared
cd apps/api
npx wrangler deploy
```

Worker tự động chạy Cron `0 2 * * *` (02:00 UTC hằng ngày) để đánh dấu hết hạn các đơn quá hạn giữ file và dọn ảnh R2 của đơn hết hạn / đã hoàn tất quá `cleanupCompletedAfterDays`.

### 3. Deploy Web SPA / PWA (Cloudflare Pages)

- **Build command**: `npm run build:shared && npm --workspace @id-photo/web run build`
- **Build output directory**: `apps/web/dist`
- **Environment variable**: `VITE_API_BASE_URL=https://<your-worker-subdomain>.workers.dev` (nếu API chạy khác origin; nếu gắn route `/api/*` chung domain thì để trống).
- Đảm bảo bật SPA fallback (`index.html`) trên Pages và kiểm tra trước trên staging với tài khoản quản trị mới (không seed `admin123` trên production).

---

## Tài liệu chi tiết

Xem đầy đủ đặc tả và mockup tại thư mục [`docs/`](docs/README.md):
- [01 · Đặc tả sản phẩm](docs/01-product-spec.md)
- [02 · Kiến trúc hệ thống](docs/02-architecture.md)
- [03 · Trạng thái đơn hàng](docs/03-state-machine.md)
- [04 · Schema D1 / Drizzle](docs/04-database-schema.md)
- [05 · Hợp đồng REST API](docs/05-api-spec.md)
- [06 · Lộ trình triển khai](docs/06-implementation-roadmap.md)
- [07 · Thiết kế UI & 11 Mockups](docs/07-ui-design.md)
