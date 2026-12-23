import { describe, expect, it } from 'vitest';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_TRANSITIONS,
  BACKGROUND_COLOR_LABELS,
  DEFAULT_PHOTO_SPECS,
  DEFAULT_SHOP_SETTINGS,
  DISCLAIMER_TEXT,
  FACE_LOCK_SENTENCE,
  ISSUE_TAG_DEFINITIONS,
  MAX_ORIGINAL_FILE_SIZE,
  MAX_THUMB_FILE_SIZE,
  ORDER_STATUS_META,
  QUICK_CAPTURE_TIPS,
  STAFF_STATUS_TABS,
  UPLOAD_GENTLE_HINT,
  VIETQR_BANKS,
  assertTransition,
  buildPhotoPrompt,
  buildVietQrInfo,
  canTransition,
  clientPhotoWarningSchema,
  confirmOrderSchema,
  createOrderFieldsSchema,
  maskPhone,
  normalizePhone,
  paymentReportSchema,
  paymentWebhookSchema,
  photoSpecSchema,
  shopSettingsSchema,
  staffLoginSchema,
  staffPatchStatusSchema,
  staffReviewSchema,
} from '../index.js';
import type { IssueTagCode, OrderStatus } from '../index.js';

describe('constants', () => {
  it('contains exact required Vietnamese copy from product spec', () => {
    expect(FACE_LOCK_SENTENCE).toBe(
      'Giữ nguyên các nét mặt tự nhiên, tránh chỉnh sửa quá đà làm thay đổi khuôn mặt để ảnh dễ được duyệt hồ sơ.',
    );
    expect(UPLOAD_GENTLE_HINT).toBe(
      'Bạn có thể tự chỉnh ảnh theo ý muốn trước khi tải lên — tiệm sẽ kiểm tra giúp bạn về độ nét, ánh sáng, màu sắc, tỉ lệ và quy chuẩn khung hình để đảm bảo ảnh in ra chuẩn đẹp nhất.',
    );
    expect(DISCLAIMER_TEXT).toBe(
      'Tôi xác nhận file ảnh này do tôi tự cung cấp/chỉnh sửa và đồng ý in theo bản đã duyệt. Tiệm cam kết chất lượng in ấn, màu sắc, ánh sáng và quy chuẩn kích thước/bố cục; trường hợp ảnh chỉnh sửa khác người thật dẫn đến bị từ chối hồ sơ nằm ngoài phạm vi bảo đảm của tiệm.',
    );
    expect(QUICK_CAPTURE_TIPS).toHaveLength(4);
    expect(MAX_ORIGINAL_FILE_SIZE).toBe(20 * 1024 * 1024);
    expect(MAX_THUMB_FILE_SIZE).toBe(2 * 1024 * 1024);
    expect(ALLOWED_IMAGE_MIME_TYPES).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
    ]);
    expect(BACKGROUND_COLOR_LABELS).toEqual({
      WHITE: 'Trắng',
      BLUE: 'Xanh dương',
      ORIGINAL: 'Theo file gốc',
    });
  });

  it('defines all 8 issue tags and 5 default photo specs accurately', () => {
    expect(ISSUE_TAG_DEFINITIONS).toHaveLength(8);
    expect(DEFAULT_PHOTO_SPECS).toHaveLength(5);

    const byCode = Object.fromEntries(
      DEFAULT_PHOTO_SPECS.map((spec) => [spec.code, spec]),
    );
    expect(byCode['3X4']).toMatchObject({
      widthMm: 30,
      heightMm: 40,
      ratioWidth: 3,
      ratioHeight: 4,
      minShortEdgePx: 600,
      requiredBg: null,
      unitPrice: 25000,
      photosPerSheet: 8,
    });
    expect(byCode['PASSPORT_4X6']).toMatchObject({
      requiredBg: 'WHITE',
      minShortEdgePx: 800,
      unitPrice: 35000,
      photosPerSheet: 4,
    });
    expect(byCode['VISA_US_5X5']).toMatchObject({
      widthMm: 50,
      heightMm: 50,
      ratioWidth: 1,
      ratioHeight: 1,
      requiredBg: 'WHITE',
      unitPrice: 40000,
      photosPerSheet: 2,
    });
  });
});

describe('state machine', () => {
  const allStatuses = Object.keys(ORDER_STATUS_META) as OrderStatus[];

  it('defines metadata and transition lists for all 11 statuses', () => {
    expect(allStatuses).toHaveLength(11);
    for (const status of allStatuses) {
      expect(ORDER_STATUS_META[status].status).toBe(status);
      expect(ORDER_STATUS_META[status].label.length).toBeGreaterThan(0);
      expect(Array.isArray(ALLOWED_TRANSITIONS[status])).toBe(true);
    }
  });

  it('allows all documented transitions and blocks invalid transitions', () => {
    expect(canTransition('PENDING_REVIEW', 'NEEDS_REVISION')).toBe(true);
    expect(canTransition('PENDING_REVIEW', 'APPROVED_WAITING_CONFIRM')).toBe(true);
    expect(canTransition('PENDING_REVIEW', 'CANCELLED')).toBe(true);
    expect(canTransition('PENDING_REVIEW', 'PRINTING')).toBe(false);

    expect(canTransition('NEEDS_REVISION', 'PENDING_REVIEW')).toBe(true);
    expect(canTransition('NEEDS_REVISION', 'EXPIRED')).toBe(true);
    expect(canTransition('NEEDS_REVISION', 'APPROVED_WAITING_CONFIRM')).toBe(false);

    expect(canTransition('APPROVED_WAITING_CONFIRM', 'AWAITING_PAYMENT')).toBe(true);
    expect(canTransition('APPROVED_WAITING_CONFIRM', 'RESERVED_AT_SHOP')).toBe(true);
    expect(canTransition('APPROVED_WAITING_CONFIRM', 'PRINTING')).toBe(false);

    expect(canTransition('AWAITING_PAYMENT', 'PAYMENT_REPORTED')).toBe(true);
    expect(canTransition('AWAITING_PAYMENT', 'PRINTING')).toBe(true);
    expect(canTransition('AWAITING_PAYMENT', 'COMPLETED')).toBe(false);

    expect(canTransition('PAYMENT_REPORTED', 'PRINTING')).toBe(true);
    expect(canTransition('PAYMENT_REPORTED', 'CANCELLED')).toBe(true);
    expect(canTransition('PAYMENT_REPORTED', 'EXPIRED')).toBe(false);

    expect(canTransition('RESERVED_AT_SHOP', 'PRINTING')).toBe(true);
    expect(canTransition('RESERVED_AT_SHOP', 'COMPLETED')).toBe(true);
    expect(canTransition('RESERVED_AT_SHOP', 'EXPIRED')).toBe(true);

    expect(canTransition('PRINTING', 'READY_FOR_PICKUP')).toBe(true);
    expect(canTransition('PRINTING', 'COMPLETED')).toBe(true);
    expect(canTransition('PRINTING', 'CANCELLED')).toBe(false);

    expect(canTransition('READY_FOR_PICKUP', 'COMPLETED')).toBe(true);
    expect(canTransition('READY_FOR_PICKUP', 'PRINTING')).toBe(false);

    for (const terminal of ['COMPLETED', 'CANCELLED', 'EXPIRED'] as const) {
      expect(ALLOWED_TRANSITIONS[terminal]).toEqual([]);
      expect(canTransition(terminal, 'PENDING_REVIEW')).toBe(false);
    }
  });

  it('assertTransition does not throw for valid transitions and throws for invalid ones', () => {
    expect(() =>
      assertTransition('PENDING_REVIEW', 'APPROVED_WAITING_CONFIRM'),
    ).not.toThrow();
    expect(() => assertTransition('PENDING_REVIEW', 'COMPLETED')).toThrow(
      /PENDING_REVIEW.*COMPLETED/,
    );
  });

  it('defines all 5 staff tabs with full status coverage in "all"', () => {
    expect(STAFF_STATUS_TABS.map((tab) => tab.key)).toEqual([
      'pending',
      'payment',
      'printing',
      'reserved',
      'all',
    ]);
    const allTab = STAFF_STATUS_TABS.find((tab) => tab.key === 'all');
    expect(allTab?.statuses).toHaveLength(11);
    for (const status of allStatuses) {
      expect(allTab?.statuses).toContain(status);
    }
  });
});

describe('buildPhotoPrompt', () => {
  const spec3x4 = DEFAULT_PHOTO_SPECS.find((s) => s.code === '3X4')!;
  const specPassport = DEFAULT_PHOTO_SPECS.find((s) => s.code === 'PASSPORT_4X6')!;

  it('always ends with FACE_LOCK_SENTENCE and includes spec & background', () => {
    const result = buildPhotoPrompt({
      spec: spec3x4,
      backgroundColor: 'BLUE',
    });
    expect(result.targetAspectRatio).toBe('3:4');
    expect(result.prompt).toContain('Ảnh 3×4');
    expect(result.prompt).toContain('30×40 mm');
    expect(result.prompt).toContain('3:4');
    expect(result.prompt).toContain('xanh dương');
    expect(result.prompt.split('\n\n')).toHaveLength(2);
    expect(result.prompt).not.toMatch(/giống người thật|biến dạng/iu);
    expect(result.prompt.endsWith(FACE_LOCK_SENTENCE)).toBe(true);
  });

  it('respects requiredBg over customer background selection and handles ORIGINAL', () => {
    const passportResult = buildPhotoPrompt({
      spec: specPassport,
      backgroundColor: 'BLUE',
    });
    expect(passportResult.targetAspectRatio).toBe('2:3');
    expect(passportResult.prompt).toContain('trắng');
    expect(passportResult.prompt).not.toContain('xanh dương');

    const originalResult = buildPhotoPrompt({
      spec: spec3x4,
      backgroundColor: 'ORIGINAL',
    });
    expect(originalResult.prompt).toContain('giữ nguyên màu nền theo ảnh gốc');
    expect(originalResult.prompt.endsWith(FACE_LOCK_SENTENCE)).toBe(true);
  });

  it('lists each unique issue as studio advice in table order, followed by the staff comment and face lock', () => {
    const reversedTags: IssueTagCode[] = [
      'OVER_EDITED',
      'UNSUITABLE_ATTIRE',
      'COVERED_EARS_FOREHEAD',
      'TILTED_POSE',
      'WRONG_ASPECT_RATIO',
      'UNEVEN_BACKGROUND',
      'BAD_LIGHTING',
      'LOW_RESOLUTION',
      'LOW_RESOLUTION',
    ];

    const result = buildPhotoPrompt({
      spec: spec3x4,
      backgroundColor: 'WHITE',
      issueTags: reversedTags,
      clientWarnings: [
        { code: 'LOW_RESOLUTION', message: 'Ảnh hơi nhỏ' },
        { code: 'WRONG_ASPECT_RATIO', message: 'Ảnh đang ngang' },
      ],
      staffComment: 'Chừa thêm khoảng trống trên đỉnh đầu',
    });

    const [opening, bulletList, note, faceLock] = result.prompt.split('\n\n');
    expect(opening).toContain('Bạn dùng nền trắng trơn, đều màu');
    expect(bulletList.split('\n')).toEqual(
      ISSUE_TAG_DEFINITIONS.map(({ promptSnippet }) => `- ${promptSnippet}`),
    );
    expect(note).toBe('Tiệm nhắn thêm: Chừa thêm khoảng trống trên đỉnh đầu.');
    expect(faceLock).toBe(FACE_LOCK_SENTENCE);
    expect(result.prompt).not.toMatch(/\b(?:AI|prompt|ChatGPT)\b|trí tuệ nhân tạo/iu);

    let previousIndex = -1;
    for (const def of ISSUE_TAG_DEFINITIONS) {
      const idx = result.prompt.indexOf(def.promptSnippet);
      expect(idx).toBeGreaterThan(previousIndex);
      // Must appear only once (deduplicated)
      expect(result.prompt.lastIndexOf(def.promptSnippet)).toBe(idx);
      previousIndex = idx;
    }

    const commentIndex = result.prompt.indexOf(
      'Chừa thêm khoảng trống trên đỉnh đầu.',
    );
    const lockIndex = result.prompt.indexOf(FACE_LOCK_SENTENCE);
    expect(commentIndex).toBeGreaterThan(previousIndex);
    expect(lockIndex).toBeGreaterThan(commentIndex);
    expect(result.prompt.endsWith(FACE_LOCK_SENTENCE)).toBe(true);
  });
});

describe('vietqr & phone helpers', () => {
  it('exposes common Vietnamese banks and builds valid VietQR info', () => {
    expect(VIETQR_BANKS.some((b) => b.code === 'MB')).toBe(true);
    expect(VIETQR_BANKS.some((b) => b.code === 'VCB')).toBe(true);

    const qr = buildVietQrInfo({
      bankCode: 'mb',
      accountNo: '0123 456 789',
      accountName: 'ID PHOTO STUDIO DEMO',
      amount: 50000,
      orderCode: 'ID-20261219-8F2A',
    });

    expect(qr.bankCode).toBe('MB');
    expect(qr.bankName).toBe('MB Bank');
    expect(qr.accountNo).toBe('0123456789');
    expect(qr.amount).toBe(50000);
    expect(qr.transferContent).toBe('IDPHOTO ID-20261219-8F2A');
    expect(qr.qrImageUrl).toContain(
      'https://img.vietqr.io/image/MB-0123456789-compact2.png?',
    );
    expect(qr.qrImageUrl).toContain('amount=50000');
    expect(qr.qrImageUrl).toContain('ID-20261219-8F2A');
  });

  it('normalizes and masks Vietnamese phone numbers accurately', () => {
    expect(normalizePhone('090 123 4567')).toBe('0901234567');
    expect(normalizePhone('+84 901.234.567')).toBe('0901234567');
    expect(normalizePhone('+840901234567')).toBe('0901234567');
    expect(normalizePhone('84901234567')).toBe('0901234567');
    expect(normalizePhone('(090)-123-4567')).toBe('0901234567');

    expect(maskPhone('0901234567')).toBe('090****567');
    expect(maskPhone('+84 901 234 567')).toBe('090****567');
    expect(maskPhone('1234')).toBe('**34');
    expect(maskPhone('12')).toBe('***');
  });
});

describe('zod schemas', () => {
  it('requires a nonblank name and permits a trimmed note up to 500 characters', () => {
    const fields = { customerPhone: '0901234567', photoSpecCode: '3X4',
      backgroundColor: 'WHITE', quantity: '1', width: '600', height: '800' };
    expect(createOrderFieldsSchema.safeParse(fields).success).toBe(false);
    expect(createOrderFieldsSchema.safeParse({ ...fields, customerName: '   ' }).success).toBe(false);
    const named = { ...fields, customerName: 'Test Name' };
    expect(createOrderFieldsSchema.parse(named).customerNote).toBe('');
    expect(createOrderFieldsSchema.parse({ ...named, customerNote: '  Call after 6 pm  ' }).customerNote).toBe('Call after 6 pm');
    expect(createOrderFieldsSchema.safeParse({ ...named, customerNote: 'x'.repeat(500) }).success).toBe(true);
    expect(createOrderFieldsSchema.safeParse({ ...named, customerNote: 'x'.repeat(501) }).success).toBe(false);
  });

  it('validates createOrderFieldsSchema with phone normalization and coercion', () => {
    const parsed = createOrderFieldsSchema.parse({
      customerPhone: '+84 901 234 567',
      customerName: '  Nguyễn Văn A  ',
      customerEmail: '',
      photoSpecCode: '3X4',
      backgroundColor: 'WHITE',
      quantity: '2',
      width: '900',
      height: '1200',
    });

    expect(parsed.customerPhone).toBe('0901234567');
    expect(parsed.customerName).toBe('Nguyễn Văn A');
    expect(parsed.customerEmail).toBeUndefined();
    expect(parsed.quantity).toBe(2);
    expect(parsed.width).toBe(900);
    expect(parsed.height).toBe(1200);
    expect(parsed.clientWarnings).toEqual([]);

    expect(
      createOrderFieldsSchema.safeParse({
        customerPhone: '12345',
        customerName: 'Test Name',
        photoSpecCode: '3X4',
        backgroundColor: 'WHITE',
        quantity: 1,
        width: 900,
        height: 1200,
      }).success,
    ).toBe(false);
  });

  it('enforces disclaimerAccepted === true on confirmOrderSchema', () => {
    expect(
      confirmOrderSchema.safeParse({
        disclaimerAccepted: false,
        approvedVersionId: 'ver-1',
        deliveryMode: 'PREPAY_PRINT_NOW',
      }).success,
    ).toBe(false);

    expect(
      confirmOrderSchema.safeParse({
        disclaimerAccepted: true,
        approvedVersionId: 'ver-1',
        deliveryMode: 'PAY_AT_SHOP',
      }).success,
    ).toBe(true);
  });

  it('validates staffReviewSchema rules for NEEDS_REVISION vs APPROVED', () => {
    // NEEDS_REVISION without tags or comment must fail
    expect(
      staffReviewSchema.safeParse({
        photoVersionId: 'v1',
        decision: 'NEEDS_REVISION',
        issueTags: [],
      }).success,
    ).toBe(false);

    // NEEDS_REVISION with comment only succeeds
    expect(
      staffReviewSchema.safeParse({
        photoVersionId: 'v1',
        decision: 'NEEDS_REVISION',
        comment: 'Ảnh hơi tối phần má trái',
      }).success,
    ).toBe(true);

    // NEEDS_REVISION deduplicates tags
    const deduped = staffReviewSchema.parse({
      photoVersionId: 'v1',
      decision: 'NEEDS_REVISION',
      issueTags: ['BAD_LIGHTING', 'BAD_LIGHTING'],
    });
    expect(deduped.issueTags).toEqual(['BAD_LIGHTING']);

    // APPROVED with issueTags must fail
    expect(
      staffReviewSchema.safeParse({
        photoVersionId: 'v1',
        decision: 'APPROVED',
        issueTags: ['BAD_LIGHTING'],
      }).success,
    ).toBe(false);

    // APPROVED without issueTags succeeds
    expect(
      staffReviewSchema.safeParse({
        photoVersionId: 'v1',
        decision: 'APPROVED',
      }).success,
    ).toBe(true);
  });

  it('validates staffPatchStatusSchema, paymentReportSchema, staffLoginSchema, clientPhotoWarningSchema, photoSpecSchema, paymentWebhookSchema', () => {
    expect(staffPatchStatusSchema.safeParse({ status: 'READY_FOR_PICKUP' }).success).toBe(true);
    expect(staffPatchStatusSchema.safeParse({ status: 'PENDING_REVIEW' }).success).toBe(false);

    expect(paymentReportSchema.parse({})).toEqual({});
    expect(paymentReportSchema.parse(undefined)).toEqual({});

    expect(staffLoginSchema.safeParse({ username: 'admin', password: 'secret' }).success).toBe(true);
    expect(staffLoginSchema.safeParse({ username: '', password: 'secret' }).success).toBe(false);

    expect(
      clientPhotoWarningSchema.safeParse({
        code: 'LOW_RESOLUTION',
        message: 'Ảnh hơi nhỏ',
      }).success,
    ).toBe(true);
    expect(photoSpecSchema.safeParse(DEFAULT_PHOTO_SPECS[0]).success).toBe(true);

    expect(
      paymentWebhookSchema.safeParse({
        orderCode: 'ID-20261219-8F2A',
        amount: 25000,
        transactionId: 'tx-123',
      }).success,
    ).toBe(true);
  });

  it('supports optional Facebook and Messenger links in shop settings', () => {
    const { facebookUrl: sample, ...legacySettings } = DEFAULT_SHOP_SETTINGS;
    expect(sample).toBe('https://facebook.com/idphotostudio.demo');
    expect(shopSettingsSchema.parse(legacySettings).facebookUrl).toBe('');
    expect(shopSettingsSchema.parse({ ...legacySettings, facebookUrl: '  https://m.me/demo  ' }).facebookUrl).toBe('https://m.me/demo');
    expect(shopSettingsSchema.parse({ ...legacySettings, facebookUrl: '   ' }).facebookUrl).toBe('');
    for (const facebookUrl of ['https://', 'javascript:alert(1)', 'https://facebook.com/' + 'a'.repeat(300)]) {
      expect(shopSettingsSchema.safeParse({ ...legacySettings, facebookUrl }).success).toBe(false);
    }
  });

  it('validates shopSettingsSchema and rejects duplicate photoSpec codes', () => {
    expect(shopSettingsSchema.safeParse(DEFAULT_SHOP_SETTINGS).success).toBe(true);

    const dupSettings = {
      ...DEFAULT_SHOP_SETTINGS,
      photoSpecs: [DEFAULT_PHOTO_SPECS[0], DEFAULT_PHOTO_SPECS[0]],
    };
    expect(shopSettingsSchema.safeParse(dupSettings).success).toBe(false);
  });
});
