import type {
  BackgroundColor,
  IssueTagDefinition,
  PhotoSpec,
  ShopSettings,
} from './types.js';

export const FACE_LOCK_SENTENCE =
  'Giữ nguyên đường nét khuôn mặt tự nhiên giống người thật, không làm biến dạng khuôn mặt.';

export const UPLOAD_GENTLE_HINT =
  'Bạn có thể tự chỉnh ảnh theo ý muốn trước khi tải lên — tiệm sẽ kiểm tra giúp bạn về độ nét, ánh sáng, màu sắc, tỉ lệ và quy chuẩn khung hình để đảm bảo ảnh in ra chuẩn đẹp nhất.';

export const DISCLAIMER_TEXT =
  'Tôi xác nhận file ảnh này do tôi tự cung cấp/chỉnh sửa và đồng ý in theo bản đã duyệt. Tiệm cam kết chất lượng in ấn, màu sắc, ánh sáng và quy chuẩn kích thước/bố cục; trường hợp ảnh chỉnh sửa khác người thật dẫn đến bị từ chối hồ sơ nằm ngoài phạm vi bảo đảm của tiệm.';

export const QUICK_CAPTURE_TIPS: readonly string[] = [
  'Đủ sáng đều',
  'Nhìn thẳng chính diện',
  'Lộ 2 tai và trán',
  'Chọn phông nền trơn',
];

export const MAX_ORIGINAL_FILE_SIZE = 20 * 1024 * 1024; // 20 MiB
export const MAX_THUMB_FILE_SIZE = 2 * 1024 * 1024; // 2 MiB
export const MIN_PRINT_DPI = 150;
export const MAX_ASPECT_RATIO_DEVIATION = 0.12;
export const PAYMENT_HOLD_DAYS = 3;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const BACKGROUND_COLOR_LABELS: Record<BackgroundColor, string> = {
  WHITE: 'Trắng',
  BLUE: 'Xanh dương',
  ORIGINAL: 'Theo file gốc',
};

export const ISSUE_TAG_DEFINITIONS: readonly IssueTagDefinition[] = [
  {
    code: 'LOW_RESOLUTION',
    label: 'Ảnh mờ / độ phân giải thấp',
    promptSnippet:
      'Ưu tiên dùng ảnh nguồn rõ nét hơn, tránh làm nét quá mức hoặc phóng to ảnh mờ.',
  },
  {
    code: 'BAD_LIGHTING',
    label: 'Thiếu sáng / ngược sáng / đổ bóng mặt',
    promptSnippet:
      'Cân bằng sáng đều trên khuôn mặt, giảm bóng gắt và giữ màu da tự nhiên.',
  },
  {
    code: 'UNEVEN_BACKGROUND',
    label: 'Nền không đều / lem viền tóc',
    promptSnippet:
      'Làm nền đều màu, giữ viền tóc tự nhiên và tránh lem nền.',
  },
  {
    code: 'WRONG_ASPECT_RATIO',
    label: 'Sai tỉ lệ / bố cục quá sát hoặc quá xa',
    promptSnippet:
      'Cắt khung đúng tỉ lệ đích, cân đối khoảng trống quanh đầu và vai.',
  },
  {
    code: 'TILTED_POSE',
    label: 'Nghiêng đầu / lệch vai',
    promptSnippet:
      'Ưu tiên chụp lại với đầu và vai cân đối, nhìn thẳng ống kính.',
  },
  {
    code: 'COVERED_EARS_FOREHEAD',
    label: 'Tóc che tai hoặc trán',
    promptSnippet: 'Vén tóc để lộ tai và trán khi chụp lại.',
  },
  {
    code: 'UNSUITABLE_ATTIRE',
    label: 'Trang phục chưa phù hợp',
    promptSnippet:
      'Ưu tiên trang phục gọn gàng theo yêu cầu hồ sơ; chụp lại nếu cần.',
  },
  {
    code: 'OVER_EDITED',
    label: 'Chỉnh sửa quá mức',
    promptSnippet:
      'Giảm làm mịn, bộ lọc và các hiệu ứng làm thay đổi nét mặt.',
  },
];

export const DEFAULT_PHOTO_SPECS: PhotoSpec[] = [
  {
    code: '3X4',
    label: 'Ảnh 3×4',
    widthMm: 30,
    heightMm: 40,
    ratioWidth: 3,
    ratioHeight: 4,
    minShortEdgePx: 600,
    requiredBg: null,
    unitPrice: 25000,
    photosPerSheet: 8,
  },
  {
    code: '4X6',
    label: 'Ảnh 4×6',
    widthMm: 40,
    heightMm: 60,
    ratioWidth: 2,
    ratioHeight: 3,
    minShortEdgePx: 700,
    requiredBg: null,
    unitPrice: 30000,
    photosPerSheet: 4,
  },
  {
    code: '2X3',
    label: 'Ảnh 2×3',
    widthMm: 20,
    heightMm: 30,
    ratioWidth: 2,
    ratioHeight: 3,
    minShortEdgePx: 500,
    requiredBg: null,
    unitPrice: 20000,
    photosPerSheet: 12,
  },
  {
    code: 'PASSPORT_4X6',
    label: 'Hộ chiếu 4×6',
    widthMm: 40,
    heightMm: 60,
    ratioWidth: 2,
    ratioHeight: 3,
    minShortEdgePx: 800,
    requiredBg: 'WHITE',
    unitPrice: 35000,
    photosPerSheet: 4,
  },
  {
    code: 'VISA_US_5X5',
    label: 'Visa Mỹ 5×5',
    widthMm: 50,
    heightMm: 50,
    ratioWidth: 1,
    ratioHeight: 1,
    minShortEdgePx: 800,
    requiredBg: 'WHITE',
    unitPrice: 40000,
    photosPerSheet: 2,
  },
];

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  shopName: 'ID Photo Studio',
  tagline: 'Khách tự chụp & cá nhân hóa ảnh – Tiệm duyệt chuẩn & in đẹp',
  address: '123 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
  openHours: '08:00 – 20:00 (Thứ 2 – Chủ nhật)',
  phone: '0901234567',
  zaloUrl: 'https://zalo.me/0901234567',
  bankCode: 'MB',
  bankName: 'MB Bank',
  bankAccountNo: '0123456789',
  bankAccountName: 'ID PHOTO STUDIO DEMO',
  maxRevisions: 3,
  holdDays: 5,
  cleanupCompletedAfterDays: 14,
  photoSpecs: DEFAULT_PHOTO_SPECS,
};
