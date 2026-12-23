# 04 · Schema D1 / Drizzle

[← Mục lục](README.md) · [Trạng thái](03-state-machine.md) · [API](05-api-spec.md)

```mermaid
erDiagram
    STAFF_USERS o|--o{ ORDERS : confirms_payment
    STAFF_USERS ||--o{ ORDER_REVIEWS : performs
    ORDERS ||--|{ ORDER_PHOTO_VERSIONS : contains
    ORDER_PHOTO_VERSIONS o|--o| ORDERS : approved_for
    ORDERS ||--o{ ORDER_REVIEWS : has
    ORDER_PHOTO_VERSIONS ||--o{ ORDER_REVIEWS : reviewed_in
    ORDERS ||--o{ ORDER_EVENTS : records
    SHOP_SETTINGS {
        string key PK
        string value_json
        string updated_at
    }
```

Quy ước: cột bắt buộc (`NOT NULL`) trừ khi ghi nullable; thời gian dùng `TEXT` ISO 8601 UTC với định dạng nhất quán; tiền là `INTEGER` VND, không dùng float. `TEXT` enum được giới hạn bằng `CHECK` hoặc kiểm tra ở tầng ghi khi ràng buộc liên quan nhiều bảng. ID nội bộ UUID; mã đơn `ID-YYYYMMDD-XXXX` có unique và retry khi trùng. Migration SQL là nguồn tái tạo schema D1; Drizzle ánh xạ camelCase mà giữ tên cột SQL snake_case.

| Bảng | Cột (kiểu, ràng buộc) |
| --- | --- |
| `staff_users` | `id TEXT PK`; `username TEXT UNIQUE` (chuẩn hóa); `password_hash TEXT`; `display_name TEXT`; `role TEXT` (`admin`, `photographer`); `created_at TEXT`. |
| `shop_settings` | `key TEXT PK`; `value_json TEXT` (JSON); `updated_at TEXT`. Một bản ghi cấu hình `shop` thay thế bằng một lần ghi, validate toàn bộ. |
| `orders` | `id TEXT PK`; `order_code TEXT UNIQUE`; `tracking_token TEXT UNIQUE`; `customer_phone TEXT` chuẩn hóa; `customer_name TEXT`, `customer_email TEXT`, `customer_note TEXT` nullable trong D1 để tương thích dữ liệu cũ; API bắt buộc họ tên với đơn mới; `photo_spec_code TEXT`; `background_color TEXT` enum; `quantity INTEGER` > 0; `unit_price INTEGER` ≥ 0; `total_price INTEGER` = `quantity × unit_price`; `status TEXT` mặc định `PENDING_REVIEW`; `revision_count INTEGER` mặc định 0; `max_revisions INTEGER` ≥ `revision_count`; `delivery_mode TEXT` enum nullable; `approved_version_id TEXT` nullable FK tới `order_photo_versions.id`; `disclaimer_accepted_at TEXT` nullable; `payment_confirmed_at TEXT`, `payment_confirmed_by TEXT` nullable (FK tới `staff_users.id`; xác nhận tự động có thể không có staff); `expires_at TEXT` nullable; `created_at TEXT`, `updated_at TEXT`. |
| `order_photo_versions` | `id TEXT PK`; `order_id TEXT` FK tới `orders.id`; `version_number INTEGER` ≥ 1; `original_r2_key TEXT`; `thumb_r2_key TEXT`; `width INTEGER`, `height INTEGER` > 0; `file_size INTEGER` > 0; `mime_type TEXT` (`image/jpeg`, `image/png`, `image/webp`); `client_warnings_json TEXT` mặc định `[]`; `created_at TEXT`. |
| `order_reviews` | `id TEXT PK`; `order_id TEXT` FK tới `orders.id`; `photo_version_id TEXT` FK tới `order_photo_versions.id`; `staff_id TEXT` FK tới `staff_users.id`; `decision TEXT` (`NEEDS_REVISION`, `APPROVED`); `issue_tags_json TEXT` mặc định `[]`; `comment TEXT`, `generated_prompt TEXT` nullable; `created_at TEXT`. |
| `order_events` | `id TEXT PK`; `order_id TEXT` FK tới `orders.id`; `actor_type TEXT` (`CUSTOMER`, `STAFF`, `SYSTEM`); `actor_id TEXT` nullable (đa kiểu, không FK chung; ID staff nếu actor là staff); `event_type TEXT`; `payload_json TEXT` mặc định `{}`; `created_at TEXT`. |

`approved_version_id` và `photo_version_id` của review phải thuộc đúng đơn. Bản duyệt được gắn trước ở review, sau đó xác minh và lưu cùng thời điểm khách chấp nhận disclaimer trong thao tác confirm. Ghi chuyển trạng thái, bản ảnh/review liên quan và event theo một đơn vị ghi D1; xử lý R2 độc lập như [kiến trúc](02-architecture.md). Không xóa audit khi Cron chỉ purge ảnh.

## Chỉ mục

| Chỉ mục | Truy vấn |
| --- | --- |
| `orders(status, updated_at)` | Dashboard theo tab, sắp xếp theo lần cập nhật. |
| `orders(customer_phone)` | Tìm theo SĐT chuẩn hóa. |
| `orders(expires_at)` | Quét hết hạn theo lô. |
| `order_photo_versions(order_id, version_number)` UNIQUE | Lấy bản mới nhất; không trùng phiên bản. |
| `order_reviews(order_id, created_at)` | Lịch sử review. |
| `order_events(order_id, created_at)` | Timeline; tra audit và purge theo đơn. |

## Hợp đồng JSON và seed

- `value_json`: đối tượng `ShopSettings` theo [đặc tả sản phẩm](01-product-spec.md), `photoSpecs` có `code`, `label`, `widthMm`, `heightMm`, `ratioWidth`, `ratioHeight`, `minShortEdgePx`, `requiredBg` (nullable), `unitPrice`, `photosPerSheet`. Mã spec duy nhất; chỉnh giá không đổi giá đơn đã tạo.
- `zaloUrl` và `facebookUrl` là link hỗ trợ trực tiếp cho khách. `facebookUrl` có thể để trống; bản ghi cũ thiếu trường này không cần migration.
- `client_warnings_json`: mảng `{ code, message }`, `code` thuộc `LOW_RESOLUTION`, `WRONG_ASPECT_RATIO`; đây là tín hiệu client, không thay kiểm tra file trên API. `issue_tags_json`: mảng mã hợp lệ từ bộ tám tag, không trùng.
- `payload_json`: đối tượng nhỏ theo `event_type`, ví dụ `ORDER_CREATED`/`PHOTO_RESUBMITTED` có `versionNumber`, `STATUS_CHANGED` có `from`, `to`, `R2_PURGED` có `objectsDeleted`. Không lưu SĐT, token, bí mật hay media URL trong audit.
- Seed local idempotent (`INSERT OR IGNORE`): `admin` / `admin123`, `thoanh` / `tho123`, và `DEFAULT_SHOP_SETTINGS` (giá/quota/hạn mẫu; thông tin liên hệ và ngân hàng minh họa). Không seed tài khoản mặc định trên production; cấu hình nhận tiền thật trước khi mở nhánh trả trước.
- Chỉ `repository` biết truy vấn D1. Giữ nghiệp vụ, DTO và API ngoài Drizzle để chuyển PostgreSQL sau này; khi chuyển phải kiểm tra lại batch, collation, kiểu thời gian và index.
