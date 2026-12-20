# 03 · Trạng thái đơn hàng

[← Mục lục](README.md) · [API](05-api-spec.md)

| Trạng thái | Nhãn hiển thị | Ý nghĩa | Tone |
| --- | --- | --- | --- |
| `PENDING_REVIEW` | Chờ duyệt | Có ảnh mới chờ kiểm tra | blue |
| `NEEDS_REVISION` | Cần sửa ảnh | Có nhận xét, chờ khách gửi lại | amber |
| `APPROVED_WAITING_CONFIRM` | Đã duyệt · Chờ xác nhận | Đã chốt bản kỹ thuật, chờ khách chọn cách in | emerald |
| `AWAITING_PAYMENT` | Chờ chuyển khoản | Đã chọn trả trước | amber |
| `PAYMENT_REPORTED` | Chờ đối soát | Khách báo đã chuyển tiền, chưa xác nhận | violet |
| `PRINTING` | Đang in | Đã đối soát hoặc khách đã tới tiệm | blue |
| `READY_FOR_PICKUP` | Sẵn sàng đến lấy | Đã in xong | emerald |
| `RESERVED_AT_SHOP` | Giữ file tại tiệm | Chưa in, giữ file đến hạn | violet |
| `COMPLETED` | Hoàn tất | Đã giao ảnh và thanh toán | emerald |
| `CANCELLED` | Đã hủy | Kết thúc do tiệm xử lý | slate |
| `EXPIRED` | Đã hết hạn | Quá hạn theo chính sách giữ file | rose |

```mermaid
stateDiagram-v2
    [*] --> PENDING_REVIEW
    PENDING_REVIEW --> NEEDS_REVISION
    PENDING_REVIEW --> APPROVED_WAITING_CONFIRM
    PENDING_REVIEW --> CANCELLED
    NEEDS_REVISION --> PENDING_REVIEW
    NEEDS_REVISION --> EXPIRED
    NEEDS_REVISION --> CANCELLED
    APPROVED_WAITING_CONFIRM --> AWAITING_PAYMENT
    APPROVED_WAITING_CONFIRM --> RESERVED_AT_SHOP
    APPROVED_WAITING_CONFIRM --> EXPIRED
    APPROVED_WAITING_CONFIRM --> CANCELLED
    AWAITING_PAYMENT --> PAYMENT_REPORTED
    AWAITING_PAYMENT --> PRINTING
    AWAITING_PAYMENT --> EXPIRED
    AWAITING_PAYMENT --> CANCELLED
    PAYMENT_REPORTED --> PRINTING
    PAYMENT_REPORTED --> CANCELLED
    RESERVED_AT_SHOP --> PRINTING
    RESERVED_AT_SHOP --> COMPLETED
    RESERVED_AT_SHOP --> EXPIRED
    RESERVED_AT_SHOP --> CANCELLED
    PRINTING --> READY_FOR_PICKUP
    PRINTING --> COMPLETED
    READY_FOR_PICKUP --> COMPLETED
    COMPLETED --> [*]
    EXPIRED --> [*]
    CANCELLED --> [*]
```

## Ma trận chuyển trạng thái

Trạng thái không có trong bảng không được phép chuyển; API phải kiểm tra cả đường chuyển **và** quyền/điều kiện của thao tác, không chỉ `canTransition`. Đọc trạng thái rồi cập nhật có điều kiện để thao tác đồng thời không ghi đè, không tạo log sai hoặc gửi thông báo hai lần.

| Từ | Sang | Thao tác | Actor | Điều kiện · Tác động / sự kiện |
| --- | --- | --- | --- | --- |
| — | `PENDING_REVIEW` | Tạo đơn | Khách | Upload hợp lệ, snapshot giá/quota; v1; `ORDER_CREATED`. |
| `PENDING_REVIEW` | `NEEDS_REVISION` | Review | Thợ | Review đúng bản mới nhất, ≥1 tag hoặc ghi chú; lưu prompt; `REVISION_REQUESTED`. |
| `PENDING_REVIEW` | `APPROVED_WAITING_CONFIRM` | Review | Thợ | Review đúng bản mới nhất; lưu ID bản duyệt; `PHOTO_APPROVED`. |
| `NEEDS_REVISION` | `PENDING_REVIEW` | Gửi bản mới | Khách | Chưa hết hạn, còn quota; thêm v(N+1), tăng quota đã dùng và xóa hạn bước trước; `PHOTO_RESUBMITTED`. |
| `APPROVED_WAITING_CONFIRM` | `AWAITING_PAYMENT` | Confirm | Khách | Chấp nhận disclaimer đúng bản duyệt, cấu hình thanh toán hợp lệ; giữ 3 ngày, `ORDER_CONFIRMED`. |
| `APPROVED_WAITING_CONFIRM` | `RESERVED_AT_SHOP` | Confirm | Khách | Chấp nhận disclaimer đúng bản duyệt; giữ `holdDays`, `ORDER_CONFIRMED`. |
| `AWAITING_PAYMENT` | `PAYMENT_REPORTED` | Báo tiền | Khách | Chưa hết hạn; bỏ hạn tự dọn, chưa ghi đã nhận tiền; `PAYMENT_REPORTED`. |
| `AWAITING_PAYMENT`, `PAYMENT_REPORTED` | `PRINTING` | Xác nhận tiền | Thợ (đối soát) / hệ thống (tích hợp tương lai) | Đã nhận đúng tiền, đơn hợp lệ; ghi thời gian/người xác nhận, bỏ hạn; `PAYMENT_CONFIRMED`. |
| `RESERVED_AT_SHOP` | `PRINTING` | Khách tới quầy | Thợ | Khách đã tới, đơn chưa hết hạn; bỏ hạn; `STATUS_CHANGED`. |
| `RESERVED_AT_SHOP` | `COMPLETED` | Giao và thu tiền tại quầy | Thợ | Chưa hết hạn; đã in, giao ảnh và thu tiền; bỏ hạn; `STATUS_CHANGED`. |
| `PRINTING` | `READY_FOR_PICKUP` | In xong | Thợ | In xong, sẵn sàng giao; `STATUS_CHANGED`. |
| `PRINTING`, `READY_FOR_PICKUP` | `COMPLETED` | Giao ảnh | Thợ | Đã giao và thanh toán xong, gồm thu tại quầy nếu cần; `STATUS_CHANGED`. |
| `PENDING_REVIEW`, `NEEDS_REVISION`, `APPROVED_WAITING_CONFIRM`, `AWAITING_PAYMENT`, `PAYMENT_REPORTED`, `RESERVED_AT_SHOP` | `CANCELLED` | Hủy đơn | Thợ | Có xác nhận; nếu đã báo tiền, đối soát/xử lý hoàn tiền ngoài hệ thống trước; `STATUS_CHANGED`. |
| `NEEDS_REVISION`, `APPROVED_WAITING_CONFIRM`, `AWAITING_PAYMENT`, `RESERVED_AT_SHOP` | `EXPIRED` | Cleanup | Hệ thống | `expires_at` đã tới, cập nhật có điều kiện, `ORDER_EXPIRED`, dọn ảnh có retry. |

## Quota, hạn giữ và quyền in

- Tạo v1 không tính vào lượt sửa. Snapshot `max_revisions` (mặc định 3); chỉ bản gửi lại lưu thành công mới tăng `revision_count`. Hết lượt: hướng dẫn liên hệ tiệm.
- Hạn `AWAITING_PAYMENT` = 3 ngày, `RESERVED_AT_SHOP` = `holdDays` từ lúc xác nhận. `NEEDS_REVISION`, `APPROVED_WAITING_CONFIRM` chỉ tự hết hạn nếu nghiệp vụ đặt `expires_at`; không áp một TTL ngầm. Những trạng thái còn lại không tự hết hạn. Backend kiểm tra hạn ngay khi thao tác, không chờ Cron.
- Tách quyền **xem gốc để kiểm duyệt** với **tải để in**. Đơn trả trước phải có `payment_confirmed_at`; đơn tại tiệm chỉ mở tải để in khi nhân viên ghi nhận khách đến (`PRINTING`). Nếu dùng lối tắt hoàn tất từ `RESERVED_AT_SHOP`, đó là xác nhận đã xử lý trực tiếp tại quầy, không cấp quyền tải trước khi khách tới. `EXPIRED`/`CANCELLED` không cho tải để in.

## Tab thợ

| Mã tab | Nhãn | Trạng thái |
| --- | --- | --- |
| `pending` | Chờ duyệt | `PENDING_REVIEW` |
| `payment` | Chờ xác nhận tiền | `AWAITING_PAYMENT`, `PAYMENT_REPORTED` |
| `printing` | Đang in / Chờ lấy | `PRINTING`, `READY_FOR_PICKUP` |
| `reserved` | Đến tiệm in | `RESERVED_AT_SHOP` |
| `all` | Tất cả | Tất cả 11 trạng thái |
