# 01 · Đặc tả sản phẩm

[← Mục lục](README.md) · [Trạng thái đơn](03-state-machine.md) · [Thiết kế UI](07-ui-design.md)

## Định vị và phạm vi

**Khách tự chụp & tự cá nhân hóa ảnh – Tiệm kiểm duyệt kỹ thuật & in ấn chuẩn đẹp.** Web gợi ý cách chỉnh bằng prompt, không tự chỉnh khuôn mặt, không gửi ảnh sang công cụ AI. Thợ kiểm tra độ nét, ánh sáng, màu, nền, tỉ lệ và bố cục theo hồ sơ; kết quả duyệt không bảo đảm cơ quan tiếp nhận sẽ chấp nhận ảnh.

Web dành cho ảnh có sẵn hoặc do khách tự chỉnh; khách chịu trách nhiệm về phần chỉnh sửa khuôn mặt. Nếu không tiện tự chỉnh, khách có thể nhắn tiệm qua Zalo hoặc Facebook để được hỗ trợ và báo giá riêng.

- **In ngay – chỉ đến lấy (`PREPAY_PRINT_NOW`):** Khách xác nhận ảnh, chuyển khoản qua VietQR. Khách báo chuyển tiền không đồng nghĩa đã thanh toán; tiệm phải đối soát trước khi in.
- **Đến tiệm in & thanh toán (`PAY_AT_SHOP`):** Không chuyển khoản trước; giữ file trong `holdDays`, chỉ mở để in khi khách đến đọc mã. Hoàn tất sau khi giao ảnh và thu tiền.

## Quy cách và giá mẫu

| Mã | Kích thước rộng × cao (mm) | Tỉ lệ | `minShortEdgePx` | DPI tối thiểu cảnh báo | Nền bắt buộc | Giá/vỉ (VND) | Ảnh/vỉ |
| --- | --- | --- | ---: | ---: | --- | ---: | ---: |
| `3X4` | 30 × 40 | 3:4 | 600 | 150 | — | 25.000 | 8 |
| `4X6` | 40 × 60 | 2:3 | 700 | 150 | — | 30.000 | 4 |
| `2X3` | 20 × 30 | 2:3 | 500 | 150 | — | 20.000 | 12 |
| `PASSPORT_4X6` | 40 × 60 | 2:3 | 800 | 150 | `WHITE` | 35.000 | 4 |
| `VISA_US_5X5` | 50 × 50 | 1:1 | 800 | 150 | `WHITE` | 40.000 | 2 |

Nền: `WHITE` = Trắng, `BLUE` = Xanh dương, `ORIGINAL` = Theo file gốc. Với quy cách ép nền trắng, khóa lựa chọn trên Web và kiểm tra lại ở API. Số lượng tính theo vỉ; tổng = giá/vỉ × số vỉ. Giá trên màn hình là ước tính đến khi API xác nhận giá đơn.

## Nội dung bắt buộc

Hướng dẫn nhanh: **Đủ sáng đều** · **Nhìn thẳng chính diện** · **Lộ 2 tai và trán** · **Chọn phông nền trơn**.

Gợi ý ngay tại bước tải ảnh:

> Bạn có thể tự chỉnh ảnh theo ý muốn trước khi tải lên — tiệm sẽ kiểm tra giúp bạn về độ nét, ánh sáng, màu sắc, tỉ lệ và quy chuẩn khung hình để đảm bảo ảnh in ra chuẩn đẹp nhất.

Câu cuối của mọi prompt:

> Giữ nguyên đường nét khuôn mặt tự nhiên giống người thật, không làm biến dạng khuôn mặt.

Checkbox xác nhận bản in (mặc định bỏ trống; kiểm tra lại tại API):

> Tôi xác nhận file ảnh này do tôi tự cung cấp/chỉnh sửa và đồng ý in theo bản đã duyệt. Tiệm cam kết chất lượng in ấn, màu sắc, ánh sáng và quy chuẩn kích thước/bố cục; trường hợp ảnh chỉnh sửa khác người thật dẫn đến bị từ chối hồ sơ nằm ngoài phạm vi bảo đảm của tiệm.

Ghi `disclaimer_accepted_at` và ràng buộc việc xác nhận với `approved_version_id` đúng bản đang hiển thị.

## Tag và mẫu câu gợi ý

| Mã | Nhãn | `promptSnippet` |
| --- | --- | --- |
| `LOW_RESOLUTION` | Ảnh mờ / độ phân giải thấp | Ưu tiên dùng ảnh nguồn rõ nét hơn, tránh làm nét quá mức hoặc phóng to ảnh mờ. |
| `BAD_LIGHTING` | Thiếu sáng / ngược sáng / đổ bóng mặt | Cân bằng sáng đều trên khuôn mặt, giảm bóng gắt và giữ màu da tự nhiên. |
| `UNEVEN_BACKGROUND` | Nền không đều / lem viền tóc | Làm nền đều màu, giữ viền tóc tự nhiên và tránh lem nền. |
| `WRONG_ASPECT_RATIO` | Sai tỉ lệ / bố cục quá sát hoặc quá xa | Cắt khung đúng tỉ lệ đích, cân đối khoảng trống quanh đầu và vai. |
| `TILTED_POSE` | Nghiêng đầu / lệch vai | Ưu tiên chụp lại với đầu và vai cân đối, nhìn thẳng ống kính. |
| `COVERED_EARS_FOREHEAD` | Tóc che tai hoặc trán | Vén tóc để lộ tai và trán khi chụp lại. |
| `UNSUITABLE_ATTIRE` | Trang phục chưa phù hợp | Ưu tiên trang phục gọn gàng theo yêu cầu hồ sơ; chụp lại nếu cần. |
| `OVER_EDITED` | Chỉnh sửa quá mức | Giảm làm mịn, bộ lọc và các hiệu ứng làm thay đổi nét mặt. |

`buildPhotoPrompt` mở đầu bằng kích thước, tỉ lệ và màu nền; thêm mảnh câu theo thứ tự bảng, loại trùng; nếu có ghi chú thợ thì thêm sau các tag; luôn kết thúc bằng câu giữ đường nét. Bước tạo đơn dùng tag từ cảnh báo tự động; bước yêu cầu sửa dùng đúng tag thợ chọn cho bản hiện tại. Hiển thị tỉ lệ đích và nút sao chép một chạm với phản hồi **Đã sao chép**.

## Kiểm tra ảnh trên trình duyệt

- Bắt đầu ngay khi chọn tệp, không chờ mạng; “0ms” mô tả không có lượt gọi máy chủ, không phải SLA cho thời gian giải mã.
- Chấp nhận JPEG/PNG/WebP giải mã được, tối đa 20 MiB. Tệp sai loại, quá cỡ hoặc hỏng bị chặn; cảnh báo kỹ thuật không chặn gửi.
- Từ số pixel thực sau định hướng hiển thị, cảnh báo `LOW_RESOLUTION` nếu cạnh ngắn dưới ngưỡng hoặc `min(widthPx / (widthMm / 25.4), heightPx / (heightMm / 25.4)) < 150`. Cảnh báo `WRONG_ASPECT_RATIO` nếu sai lệch tương đối > 12% hoặc ảnh ngang cho quy cách dọc. Tính lại cảnh báo và prompt khi đổi quy cách/nền.
- Giữ nguyên byte ảnh gốc; tạo thumbnail cạnh dài tối đa 640 px, WebP chất lượng 0,8, JPEG nếu không hỗ trợ WebP, mục tiêu 50–150 KB.

## Trải nghiệm khách và thợ

| Trang | Tiêu chí |
| --- | --- |
| `/` | Hướng dẫn, chọn quy cách/nền/số vỉ, tổng tiền; ảnh xem trước, cảnh báo và prompt; Họ tên và SĐT bắt buộc; ghi chú liên hệ tùy chọn (tối đa 500 ký tự). Gửi thành công chuyển sang đơn và nhắc lưu mã. |
| `/track` | Tra theo mã + SĐT, không cần tài khoản. |
| `/orders/:code` | Link có token hoặc xác minh SĐT; timeline, số lượt sửa còn lại, lịch sử phiên bản. Khi cần sửa: tag, ghi chú, prompt và upload lại nếu còn lượt. Khi duyệt: hiện bản đã duyệt, tổng tiền, checkbox và hai lựa chọn. Nhánh trả trước có QR tải được, copy STK/nội dung và nút báo tiền; nhánh tại tiệm có mã lớn, hạn giữ, địa chỉ/giờ mở cửa. |
| `/admin/login` | Đăng nhập thợ/quản trị, phản hồi lỗi rõ ràng. |
| `/admin` | Năm tab, tìm nhanh theo mã/SĐT, phân trang; danh sách chỉ tải thumbnail. PWA thêm lên màn hình chính. |
| `/admin/orders/:id` | Mục tiêu duyệt 10–15 giây, thao tác một tay: phiên bản, kích thước pixel/tỉ lệ/dung lượng, phóng ảnh gốc theo yêu cầu, tám tag, ghi chú, duyệt hoặc yêu cầu sửa, xác nhận tiền, tải bản in và cập nhật giao ảnh. |
| `/admin/settings` | Quản trị sửa cấu hình; thợ không được thay đổi giá hay tài khoản nhận tiền. |

UI tiếng Việt, responsive, có trạng thái tải/lỗi/thành công; không dùng màu làm tín hiệu duy nhất.

## Cấu hình không cần sửa code

`shopName`, `tagline`, `address`, `openHours`, `phone`, `zaloUrl`, `facebookUrl`; `bankCode`, `bankName`, `bankAccountNo`, `bankAccountName`; `photoSpecs` gồm tên, kích thước, tỉ lệ, cạnh ngắn, nền bắt buộc, giá và ảnh/vỉ; `maxRevisions` (3), `holdDays` (5), `cleanupCompletedAfterDays` (14). Cấu hình mới không tính lại giá hay quota của đơn đã tạo.
