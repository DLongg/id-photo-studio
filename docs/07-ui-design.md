# 07 · Thiết kế giao diện và thư viện mockup

[← Mục lục](README.md) · [Đặc tả sản phẩm](01-product-spec.md) · [Trạng thái đơn](03-state-machine.md)

Bộ 11 mockup mobile là chuẩn tham chiếu **bố cục, thứ tự thông tin và vị trí thao tác**. Đây không phải ảnh chụp ứng dụng đã chạy. Khi mockup rút gọn nội dung, dùng nguyên văn câu bắt buộc trong đặc tả sản phẩm; khi quyết định cho phép thao tác, dùng trạng thái và quyền từ API.

## Ngôn ngữ thiết kế

| Thành phần | Quy ước triển khai theo mẫu |
| --- | --- |
| Bề mặt | Nền ấm `#FAF9F6`, thẻ trắng `#FFFFFF`, viền mảnh `#E5E7EB`, góc bo 12–16 px. |
| Thao tác chính | Studio Teal `#0D7A6F` / `#0F766E` cho nút và liên kết; Soft Mint `#EBF7F4` / `#E6F7F1` cho lựa chọn, gợi ý và kết quả đã duyệt. |
| Cần chú ý | Warm Amber: nền `#FFF7E6`, viền `#F59E0B`, chữ `#92400E`. Dùng cho tag lỗi, bước chờ tiền, hạn giữ; luôn có biểu tượng hoặc nhãn chữ đi kèm. |
| Chữ | Be Vietnam Pro, dự phòng system sans-serif. Tiêu đề trang lớn; mã đơn và số tiền đậm; thông số ảnh, ngày và chú thích ở cấp phụ. |
| Khách | Header logo + nút Tra cứu/Tạo đơn. Trên chi tiết đơn, thanh tiến độ **Gửi ảnh → Kiểm tra → In ảnh → Nhận ảnh** tóm tắt hành trình; banner bên dưới nói rõ trạng thái thực. Đặt tổng tiền trái, nút chính phải trong thanh dính đáy, không che nội dung cuối. |
| Thợ | Thanh dưới **Đơn hàng / Cài đặt**. Hàng chờ ưu tiên đơn cũ nhất; nút **Đơn tiếp** cho phép duyệt liên tiếp, mục tiêu 10–15 giây/đơn. |
| Responsive | Lấy mobile làm chuẩn. Từ 768 px, căn giữa nội dung khách rộng khoảng 560–680 px hoặc chia form tạo đơn thành hai cột. Ở quầy in, đặt ảnh bên trái, tag và thao tác bên phải. |

## Khách hàng · 6 màn hình

| Mẫu | Route · trạng thái | Khi triển khai |
| --- | --- | --- |
| K1 · Tạo đơn | `/` · chưa có đơn | Cho đổi ảnh, xem kích thước/dung lượng, chọn khổ, nền, số vỉ. Cập nhật tổng tiền và cảnh báo ngay; SĐT bắt buộc, tên/email tùy chọn. |
| K2 · Tra cứu | `/track` · chưa xác thực | Cần cả mã đơn và SĐT; có lối quay lại tạo đơn hoặc liên hệ tiệm. |
| K3 · Yêu cầu sửa | `/orders/:code` · `NEEDS_REVISION` | Nêu phiên bản, lượt còn lại, tag và lời thợ. Hộp prompt cho sao chép; bật gửi lại khi đã chọn ảnh mới và còn lượt. |
| K4 · Xác nhận in | `/orders/:code` · `APPROVED_WAITING_CONFIRM` | Hiện đúng bản duyệt và hai lựa chọn in. Checkbox miễn trừ mặc định bỏ trống; khóa **Tiếp tục** cho đến khi khách tích. |
| K5 · VietQR | `/orders/:code` · `AWAITING_PAYMENT` | Hiện số tiền, QR tải được, nút copy STK/nội dung CK. **Tôi đã chuyển khoản** chỉ báo thợ đối soát, không kích hoạt in. |
| K6 · Giữ tại tiệm | `/orders/:code` · `RESERVED_AT_SHOP` | Mã lớn, sao chép một chạm, hạn giữ, địa chỉ, giờ mở cửa và liên hệ. **Chỉ đường** mở Google Maps theo địa chỉ cấu hình. Chưa in khi khách chưa đến. |

<details><summary>K1 · Tạo đơn và chọn quy cách</summary>

![Form tạo đơn với ảnh xem trước, quy cách, liên hệ và tổng tiền](ui-mockups/customer/01-create-order.png)

</details>
<details><summary>K2 · Tra cứu bằng mã đơn và SĐT</summary>

![Form tra cứu đơn không cần đăng nhập](ui-mockups/customer/02-track-order.png)

</details>
<details><summary>K3 · Góp ý và gửi phiên bản mới</summary>

![Đơn cần sửa với tag lỗi, prompt và vùng tải ảnh mới](ui-mockups/customer/03-order-needs-revision.png)

</details>
<details><summary>K4 · Xác nhận bản duyệt và chọn cách in</summary>

![Hai phương thức in và checkbox xác nhận bản in](ui-mockups/customer/04-order-approved-confirm.png)

</details>
<details><summary>K5 · Chuyển khoản trước qua VietQR</summary>

![QR minh họa, thông tin chuyển khoản và nút báo đã chuyển](ui-mockups/customer/05-order-vietqr-payment.png)

</details>
<details><summary>K6 · Phiếu giữ file tại tiệm</summary>

![Mã đơn lớn, hạn giữ file và địa chỉ nhận ảnh](ui-mockups/customer/06-order-reserved-at-shop.png)

</details>

## Thợ / Quản trị · 5 màn hình

| Mẫu | Route · trạng thái | Khi triển khai |
| --- | --- | --- |
| T1 · Đăng nhập | `/admin/login` · chưa đăng nhập | Tên đăng nhập, mật khẩu có nút hiện/ẩn, lối về trang khách. |
| T2 · Hàng đợi | `/admin` · nhiều trạng thái, mẫu ở `PENDING_REVIEW` | 5 tab, tìm theo mã/SĐT, chỉ tải thumbnail. Che SĐT trên thẻ (`09•• ••• 128`); phân biệt **v1 · Mới gửi** và **v2 · Gửi lại ảnh**. |
| T3 · Duyệt ảnh | `/admin/orders/:id` · `PENDING_REVIEW` | Hiện phiên bản, kích thước, tỉ lệ, dung lượng; chỉ tải gốc khi bấm xem/phóng to. Tick ≥1 tag thì khóa **Duyệt đạt chuẩn**; có tag hoặc ghi chú mới bật **Yêu cầu sửa**. |
| T4 · Đối soát | `/admin/orders/:id` · `PAYMENT_REPORTED` | So mã và số tiền với giao dịch thực. Khóa tải bản in, ghi **Mở tải ảnh sau khi xác nhận tiền**. **Đã nhận tiền → Đang in** mở bước in; tiến độ: Xác nhận tiền → Đang in → Chờ lấy → Hoàn tất. |
| T5 · Cài đặt | `/admin/settings` · theo role | Cấu hình tiệm: thông tin, quy cách/bảng giá, VietQR, quy định đơn. Quản trị: thông báo, tài khoản nhân viên; bên dưới là tài khoản hiện tại và đăng xuất. Ẩn mục quản trị với thợ không đủ quyền. |

<details><summary>T1 · Đăng nhập nhân viên</summary>

![Màn hình đăng nhập thợ và quản trị](ui-mockups/staff/01-staff-login.png)

</details>
<details><summary>T2 · Danh sách đơn theo tab</summary>

![Hàng chờ duyệt có thumbnail, mã đơn và SĐT che một phần](ui-mockups/staff/02-staff-orders-list.png)

</details>
<details><summary>T3 · Duyệt phiên bản ảnh</summary>

![Phiên bản, thông số ảnh, tám tag lỗi và hai quyết định duyệt](ui-mockups/staff/03-staff-review-photo.png)

</details>
<details><summary>T4 · Xác nhận tiền trước khi mở tải in</summary>

![Đối soát sau khi khách báo chuyển khoản, nút tải in đang khóa](ui-mockups/staff/04-staff-confirm-payment.png)

</details>
<details><summary>T5 · Nhóm cài đặt tại tiệm</summary>

![Các nhóm cấu hình tiệm, quản trị và thông tin tài khoản](ui-mockups/staff/05-staff-settings.png)

</details>

## Dữ liệu minh họa và phạm vi

- Không lấy `30.000 đ`, `4 ảnh/vỉ`, QR mẫu, số tài khoản hay địa chỉ từ ảnh để đưa vào code. Đơn mới lấy quy cách và giá từ `shop_settings`; đơn đã tạo hiển thị giá đã chốt. Hạn giữ đọc từ `expiresAt` của đơn. Xem [schema và cấu hình](04-database-schema.md).
- Đợt đầu, mục tài khoản chỉ hiển thị thông tin hiện tại; tạo tài khoản qua seed/CLI. CRUD nhân viên chưa thuộc phạm vi. Cấu hình bí mật Telegram qua môi trường, không hiển thị token trong UI.
- Bộ ảnh minh họa các màn hình chính, không thay thế thiết kế cho trạng thái tải, lỗi, đơn rỗng, hết lượt, hết hạn hoặc desktop. Không nhúng các PNG tài liệu vào bundle Web/PWA.
