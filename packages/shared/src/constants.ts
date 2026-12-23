import type {
  BackgroundColor,
  IssueTagDefinition,
  PhotoSpec,
  ShopSettings,
} from './types.js';

export const FACE_LOCK_SENTENCE =
  'Giữ nguyên các nét mặt tự nhiên, tránh chỉnh sửa quá đà làm thay đổi khuôn mặt để ảnh dễ được duyệt hồ sơ.';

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
      'Bạn nên gửi ảnh gốc rõ nét hơn. Tránh phóng to ảnh mờ hoặc tăng độ nét quá tay.',
  },
  {
    code: 'BAD_LIGHTING',
    label: 'Thiếu sáng / ngược sáng / đổ bóng mặt',
    promptSnippet:
      'Nếu chụp lại, bạn nên chọn chỗ có ánh sáng chiếu đều lên mặt. Nếu chỉ chỉnh sáng, hãy giữ màu da tự nhiên và tránh để bóng quá đậm.',
  },
  {
    code: 'UNEVEN_BACKGROUND',
    label: 'Nền không đều / lem viền tóc',
    promptSnippet:
      'Nếu nền bị loang màu hoặc lem vào tóc, bạn có thể chụp lại trước nền trơn. Nếu chỉnh nền, nhớ giữ viền tóc tự nhiên.',
  },
  {
    code: 'WRONG_ASPECT_RATIO',
    label: 'Sai tỉ lệ / bố cục quá sát hoặc quá xa',
    promptSnippet:
      'Bạn căn lại khung theo tỉ lệ trên, chừa khoảng trống vừa phải quanh đầu và hai vai.',
  },
  {
    code: 'TILTED_POSE',
    label: 'Nghiêng đầu / lệch vai',
    promptSnippet:
      'Bạn nên chụp lại, giữ đầu thẳng, hai vai ngang và nhìn vào ống kính.',
  },
  {
    code: 'COVERED_EARS_FOREHEAD',
    label: 'Tóc che tai hoặc trán',
    promptSnippet: 'Khi chụp lại, bạn vén tóc để thấy rõ hai tai và trán nhé.',
  },
  {
    code: 'UNSUITABLE_ATTIRE',
    label: 'Trang phục chưa phù hợp',
    promptSnippet:
      'Bạn nên mặc áo gọn gàng và kiểm tra yêu cầu của nơi nhận hồ sơ trước khi chụp lại.',
  },
  {
    code: 'OVER_EDITED',
    label: 'Chỉnh sửa quá mức',
    promptSnippet:
      'Bạn nên giảm làm mịn da và bỏ các bộ lọc làm thay đổi đường nét khuôn mặt.',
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
  facebookUrl: 'https://facebook.com/idphotostudio.demo',
  bankCode: 'MB',
  bankName: 'MB Bank',
  bankAccountNo: '0123456789',
  bankAccountName: 'ID PHOTO STUDIO DEMO',
  maxRevisions: 3,
  holdDays: 5,
  cleanupCompletedAfterDays: 14,
  photoSpecs: DEFAULT_PHOTO_SPECS,
};
