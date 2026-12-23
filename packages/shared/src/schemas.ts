import { z } from 'zod';
import { normalizePhone } from './vietqr.js';

export const orderStatusSchema = z.enum([
  'PENDING_REVIEW',
  'NEEDS_REVISION',
  'APPROVED_WAITING_CONFIRM',
  'AWAITING_PAYMENT',
  'PAYMENT_REPORTED',
  'PRINTING',
  'READY_FOR_PICKUP',
  'RESERVED_AT_SHOP',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
]);

export const deliveryModeSchema = z.enum(['PREPAY_PRINT_NOW', 'PAY_AT_SHOP']);

export const backgroundColorSchema = z.enum(['WHITE', 'BLUE', 'ORIGINAL']);

export const issueTagCodeSchema = z.enum([
  'LOW_RESOLUTION',
  'BAD_LIGHTING',
  'UNEVEN_BACKGROUND',
  'WRONG_ASPECT_RATIO',
  'TILTED_POSE',
  'COVERED_EARS_FOREHEAD',
  'UNSUITABLE_ATTIRE',
  'OVER_EDITED',
]);

export const reviewDecisionSchema = z.enum(['NEEDS_REVISION', 'APPROVED']);

export const staffRoleSchema = z.enum(['admin', 'photographer']);

export const staffTabKeySchema = z.enum([
  'pending',
  'payment',
  'printing',
  'reserved',
  'all',
]);

export const photoSpecSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'Mã quy cách không được để trống')
    .max(32)
    .regex(/^[A-Z0-9_]+$/, 'Mã quy cách chỉ gồm chữ in hoa, số và dấu gạch dưới'),
  label: z.string().trim().min(1, 'Tên quy cách không được để trống').max(80),
  widthMm: z.number().positive().max(500),
  heightMm: z.number().positive().max(500),
  ratioWidth: z.number().positive().max(100),
  ratioHeight: z.number().positive().max(100),
  minShortEdgePx: z.number().int().min(100).max(10000),
  requiredBg: backgroundColorSchema.nullable(),
  unitPrice: z.number().int().min(0).max(10_000_000),
  photosPerSheet: z.number().int().min(1).max(100),
});

export const clientPhotoWarningSchema = z.object({
  code: z.enum(['LOW_RESOLUTION', 'WRONG_ASPECT_RATIO']),
  message: z.string().trim().min(1).max(300),
});

export const createOrderFieldsSchema = z.object({
  customerPhone: z
    .string()
    .trim()
    .transform(normalizePhone)
    .refine((value) => /^0\d{8,10}$/.test(value), {
      message: 'Số điện thoại không hợp lệ (cần 9–11 chữ số, bắt đầu bằng 0 hoặc +84).',
    }),
  customerName: z.string().trim().min(1, 'Vui lòng nhập họ tên.').max(120),
  customerNote: z.string().trim().max(500).optional().default(''),
  customerEmail: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined))
    .refine(
      (value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
      'Email không hợp lệ.',
    ),
  photoSpecCode: z.string().trim().min(1, 'Vui lòng chọn quy cách ảnh').max(32),
  backgroundColor: backgroundColorSchema,
  quantity: z.coerce
    .number()
    .int('Số vỉ phải là số nguyên')
    .min(1, 'Số vỉ tối thiểu là 1')
    .max(50, 'Số vỉ tối đa là 50'),
  width: z.coerce.number().int().positive().max(20000),
  height: z.coerce.number().int().positive().max(20000),
  clientWarnings: z.array(clientPhotoWarningSchema).max(10).optional().default([]),
});

export const confirmOrderSchema = z.object({
  disclaimerAccepted: z.literal(true, {
    errorMap: () => ({
      message: 'Bạn cần đồng ý xác nhận điều khoản bản in trước khi tiếp tục.',
    }),
  }),
  approvedVersionId: z
    .string()
    .trim()
    .min(1, 'Thiếu mã phiên bản ảnh đã duyệt.'),
  deliveryMode: deliveryModeSchema,
});

export const paymentReportSchema = z
  .object({
    note: z.string().trim().max(200).optional(),
  })
  .optional()
  .default({});

export const staffLoginSchema = z.object({
  username: z.string().trim().min(1, 'Vui lòng nhập tên đăng nhập').max(64),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(128),
});

export const staffReviewSchema = z
  .object({
    photoVersionId: z.string().trim().min(1, 'Thiếu mã phiên bản ảnh'),
    decision: reviewDecisionSchema,
    issueTags: z
      .array(issueTagCodeSchema)
      .max(8)
      .optional()
      .default([])
      .transform((tags) => Array.from(new Set(tags))),
    comment: z
      .string()
      .trim()
      .max(500)
      .optional()
      .transform((value) => (value && value.length > 0 ? value : undefined)),
  })
  .superRefine((data, ctx) => {
    if (
      data.decision === 'NEEDS_REVISION' &&
      data.issueTags.length === 0 &&
      !data.comment
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['issueTags'],
        message: 'Cần chọn ít nhất 1 lỗi hoặc nhập ghi chú khi yêu cầu sửa ảnh.',
      });
    }
    if (data.decision === 'APPROVED' && data.issueTags.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['issueTags'],
        message: 'Không thể duyệt đạt chuẩn khi vẫn còn chọn tag lỗi kỹ thuật.',
      });
    }
  });

export const staffPatchStatusSchema = z.object({
  status: z.enum(['PRINTING', 'READY_FOR_PICKUP', 'COMPLETED', 'CANCELLED']),
  note: z.string().trim().max(300).optional(),
});

export const shopSettingsSchema = z
  .object({
    shopName: z.string().trim().min(1, 'Tên tiệm không được để trống').max(120),
    tagline: z.string().trim().max(200),
    address: z.string().trim().min(1, 'Địa chỉ không được để trống').max(300),
    openHours: z.string().trim().min(1, 'Giờ mở cửa không được để trống').max(120),
    phone: z.string().trim().min(8, 'Số điện thoại tiệm không hợp lệ').max(20),
    zaloUrl: z
      .string()
      .trim()
      .max(300)
      .refine(
        (value) => value === '' || /^https?:\/\//i.test(value),
        'Liên kết Zalo phải bắt đầu bằng http:// hoặc https://',
      ),
    facebookUrl: z.string().trim().max(300).refine((value) => {
      if (!value) return true;
      try {
        const url = new URL(value);
        return url.protocol === 'https:' || url.protocol === 'http:';
      } catch {
        return false;
      }
    }, 'Link Facebook phải là URL http:// hoặc https:// hợp lệ.').default(''),
    bankCode: z.string().trim().max(20),
    bankName: z.string().trim().max(100),
    bankAccountNo: z.string().trim().max(40),
    bankAccountName: z.string().trim().max(100),
    maxRevisions: z.number().int().min(1).max(10),
    holdDays: z.number().int().min(1).max(30),
    cleanupCompletedAfterDays: z.number().int().min(1).max(90),
    photoSpecs: z
      .array(photoSpecSchema)
      .min(1, 'Phải có ít nhất 1 quy cách ảnh')
      .max(30),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.photoSpecs.forEach((spec, index) => {
      const key = spec.code.toUpperCase();
      if (seen.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['photoSpecs', index, 'code'],
          message: `Mã quy cách "${spec.code}" bị trùng.`,
        });
      }
      seen.add(key);
    });
  });

export const paymentWebhookSchema = z.object({
  orderCode: z.string().trim().min(1).max(40),
  amount: z.number().int().positive(),
  transactionId: z.string().trim().min(1).max(128),
  provider: z.string().trim().max(64).optional(),
  paidAt: z.string().datetime().optional(),
});
