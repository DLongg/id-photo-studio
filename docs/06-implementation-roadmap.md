# 06 · Lộ trình và tiêu chí nghiệm thu

[← Mục lục](README.md) · [Kiến trúc](02-architecture.md) · [Hợp đồng API](05-api-spec.md)

Đây là lộ trình mục tiêu; chưa đánh dấu thực hiện các tính năng chỉ vì chúng đã có trong tài liệu.

## Thứ tự triển khai

| Giai đoạn | Bàn giao | Điều kiện chuyển tiếp |
| --- | --- | --- |
| 1. Root | npm workspaces, TS strict, lockfile, scripts chuẩn Windows. | Cài được bằng Node 22+, rà dependency/audit; không tự ép nâng bản breaking. |
| 2. Shared | Types, constants, Zod, state machine, prompt, VietQR, DTO. | Unit tests kiểm tra đủ nhánh, mapping tag và câu bắt buộc. |
| 3. API | Workers Hono, D1 migration và seed, R2, auth theo role, routes, Telegram, Cron. | Chạy local không cần tài khoản cloud; test bảo mật nghiệp vụ và cả hai nhánh in. |
| 4. Web | Các route khách, admin, xử lý ảnh local, PWA và cấu hình. | Kiểm thử giao diện desktop/mobile, hai nhánh in; dashboard không tải ảnh gốc. |
| 5. Tài liệu chạy và nghiệm thu | README gốc hướng dẫn local, deploy Cloudflare và vận hành; script E2E tái chạy được. | Các mục nghiệm thu dưới đây xanh; không gọi thanh toán/Telegram thật bằng seed. |

## Cây thư mục mục tiêu

```text
id-photo-studio/
├── README.md                       # hướng dẫn chạy và deploy
├── LICENSE
├── package.json
├── package-lock.json
├── tsconfig.base.json
├── .gitignore
├── docs/
│   ├── README.md
│   ├── 01-product-spec.md
│   ├── 02-architecture.md
│   ├── 03-state-machine.md
│   ├── 04-database-schema.md
│   ├── 05-api-spec.md
│   ├── 06-implementation-roadmap.md
│   ├── 07-ui-design.md
│   └── ui-mockups/
│       ├── customer/                # 6 màn hình khách
│       └── staff/                   # 5 màn hình thợ/quản trị
├── packages/shared/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/                         # types, constants, state machine, prompts, schemas, tests
├── apps/api/
│   ├── package.json
│   ├── tsconfig.json
│   ├── wrangler.toml
│   ├── drizzle.config.ts
│   ├── migrations/0000_initial.sql
│   ├── scripts/seed.mjs
│   └── src/                         # index, db, lib, middleware, routes
├── apps/web/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── index.html
│   ├── public/                      # manifest, icon, service worker
│   └── src/                         # main, css, lib, components, pages
└── scripts/e2e-verify.mjs
```

App thợ Expo chưa nằm trong lần xây dựng đầu.

## Kiểm thử tự động dự kiến

Từ repo root trên Node 22+:

```powershell
npm ci
npm run test
npm run typecheck
npm run build
npm run db:migrate:local
npm run db:seed:local
npm run db:seed:local
npm run dev
```

Sau khi API sẵn sàng, trong terminal khác:

```powershell
node scripts/e2e-verify.mjs
```

- [ ] **Unit:** chuyển trạng thái hợp lệ/không hợp lệ; mọi tag và câu khóa trong prompt; validate schema/giá/nền; URL VietQR có ngân hàng, giá và mã đơn.
- [ ] **Trả trước:** ảnh ngang → hiện cảnh báo/prompt trên Web → tạo v1 → staff yêu cầu sửa kèm tag/ghi chú → tra bằng token/SĐT → gửi v2 → staff duyệt đúng bản → chặn nếu thiếu disclaimer → xác nhận bản in, sinh VietQR → báo tiền chưa được in → thợ đối soát → tải gốc đúng byte và tên tệp → in xong → giao ảnh.
- [ ] **Tại tiệm:** khách chọn trả tại quầy → có mã và hạn giữ → staff tìm thấy trong tab → chặn tải để in trước khi ghi nhận đến → mở file, in, giao, thu tiền → hoàn tất. Kiểm tra cả đơn để quá hạn.
- [ ] **Kiểm tra lỗi và quyền:** sai SĐT/JWT/chữ ký ảnh, role thợ sửa cấu hình, vượt quota, xác nhận bản cũ, bỏ qua đối soát, thao tác đồng thời, ảnh sai loại/quá cỡ, upload ảnh hợp lệ sát 20 MiB.
- [ ] **Cấu hình và dọn file:** admin sửa config → public phản ánh → giá/quota đơn cũ giữ nguyên; seed lần hai không ghi đè. Tạo fixture hết hạn và quá hạn purge, kiểm tra ảnh biến mất, lịch sử còn, chạy cleanup lại không tạo sự kiện purge lặp. Đơn đã báo tiền không tự hết hạn.

## Xác minh trình duyệt và phát hành

- [ ] Mở desktop và mobile: `/`, `/track`, `/orders/:code`, `/admin/login`, `/admin`, `/admin/orders/:id`, `/admin/settings`.
- [ ] Kiểm tra bàn phím, focus, nhãn form, nút Copy và phản hồi tiếng Việt, disclaimer khóa nút đúng, trường hợp lỗi mạng và tải lại bằng link tra cứu. Kiểm tra PWA thêm lên màn hình chính trên thiết bị hỗ trợ.
- [ ] Trong Network, danh sách chỉ tải thumbnail; đối chiếu thao tác mở gốc có chủ ý. Không có lỗi console cản trở luồng chính. Dùng ảnh fixture, không dùng ảnh CCCD hay ảnh thật của khách.
- [ ] Trên staging: Pages SPA fallback, Worker secrets và origin, D1 migration/binding, R2 private, Cron, bản in mẫu và cấu hình VietQR được tiệm xác minh. Không chuyển tiền thật trong kiểm thử tự động; không bật webhook thật ở đợt đầu.
- [ ] README gốc ghi đúng cách chạy và giới hạn; bàn giao kết quả đã chạy, lỗi còn mở và điều kiện production chưa xác minh. Chỉ đánh dấu nghiệm thu mục đã kiểm tra.
