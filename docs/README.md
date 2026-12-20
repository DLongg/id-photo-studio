# Tài liệu chuẩn — ID Photo Studio

Khách tự chụp và tự cá nhân hóa ảnh; tiệm kiểm tra chất lượng kỹ thuật và in theo bản khách xác nhận. Tài liệu này áp dụng cho Web khách, PWA thợ, REST API và app thợ tương lai.

| Tài liệu | Dùng để tra cứu |
| --- | --- |
| [01 · Đặc tả sản phẩm](01-product-spec.md) | Nghiệp vụ, quy cách, nội dung UI, trải nghiệm khách và thợ |
| [02 · Kiến trúc](02-architecture.md) | Monorepo, Cloudflare, lưu trữ riêng tư, vận hành |
| [03 · Trạng thái đơn](03-state-machine.md) | Chuyển trạng thái, quyền thực hiện, hết hạn và sự kiện |
| [04 · Dữ liệu](04-database-schema.md) | Bảng D1, ràng buộc, chỉ mục, cấu hình và seed |
| [05 · Hợp đồng API](05-api-spec.md) | Endpoint, payload, xác thực và lỗi |
| [06 · Lộ trình](06-implementation-roadmap.md) | Thứ tự thực hiện và tiêu chí nghiệm thu |
| [07 · Thiết kế giao diện & Mockup UI](07-ui-design.md) | 11 màn hình mẫu theo luồng khách và thợ, route, trạng thái và quy tắc tương tác |

## Quy tắc duy trì

- Đây là **đặc tả mục tiêu**, không phải tuyên bố tính năng đã được triển khai. Dữ liệu và tài khoản mẫu chỉ dùng local.
- Mỗi chủ đề có một tài liệu làm chuẩn; tài liệu khác dẫn chiếu thay vì định nghĩa lại. Nếu phát hiện mâu thuẫn, sửa tài liệu và kiểm thử liên quan trước khi chốt thay đổi.
- Thay đổi hợp đồng, chuyển trạng thái hay schema phải cập nhật tài liệu tương ứng, `packages/shared`, migration (nếu cần) và bài kiểm thử trong cùng thay đổi. Thay đổi không tương thích cần kế hoạch phiên bản cho cả Web và app thợ.
- Không ghi bí mật, tài khoản thật hoặc dữ liệu khách vào tài liệu, ảnh chụp màn hình hay fixture.
