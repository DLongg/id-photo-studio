import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  MAX_ORIGINAL_FILE_SIZE,
  MAX_THUMB_FILE_SIZE,
  PAYMENT_HOLD_DAYS,
  clientPhotoWarningSchema,
  confirmOrderSchema,
  createOrderFieldsSchema,
  normalizePhone,
  paymentReportSchema,
  type ClientPhotoWarning,
} from "@id-photo/shared";
import type { AppEnv } from "../env.js";
import { createDb } from "../db/client.js";
import {
  createOrderWithV1,
  ensureNotExpired,
  allocateNextOrderCode,
  findOrderByCode,
  getOrderBundleById,
  getOrderPhotoVersions,
  getShopSettings,
  isUniqueConstraintError,
  recordOrderConfirm,
  recordOrderResubmission,
  recordPaymentReport,
} from "../db/repository.js";
import type { OrderRow } from "../db/schema.js";
import { hasValidPaymentConfig, toOrderDetailDTO } from "../lib/dto.js";
import { conditionalRead } from "../lib/conditional-read.js";
import { AppError } from "../lib/errors.js";
import {
  generateId,
  generateTrackingToken,
} from "../lib/id.js";
import { dispatchNotification, type WaitUntilContext } from "../lib/notify.js";
import {
  deleteR2Keys,
  uploadVersionPhotosToR2,
  validateUploadedImage,
  type ValidatedImageFile,
} from "../lib/r2.js";

export const orderRoutes = new Hono<AppEnv>();

const MAX_MULTIPART_BYTES =
  MAX_ORIGINAL_FILE_SIZE + MAX_THUMB_FILE_SIZE + 512 * 1024;

const limitUpload = bodyLimit({
  maxSize: MAX_MULTIPART_BYTES,
  onError: () => {
    throw new AppError(413, "PAYLOAD_TOO_LARGE", "Tổng dung lượng dữ liệu tải lên vượt quá giới hạn cho phép.");
  },
});

const resubmitFieldsSchema = z.object({
  width: z.coerce.number().int().positive().max(20000),
  height: z.coerce.number().int().positive().max(20000),
  clientWarnings: z
    .array(clientPhotoWarningSchema)
    .max(10)
    .optional()
    .default([]),
});

function getExecutionCtx(c: Context<AppEnv>): WaitUntilContext | undefined {
  try {
    return c.executionCtx;
  } catch {
    return undefined;
  }
}

function isUploadedFile(value: unknown): value is File {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as File).arrayBuffer === "function" &&
    typeof (value as File).size === "number"
  );
}

function timingSafeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function authorizeCustomerOrder(c: Context<AppEnv>, order: OrderRow): void {
  const token =
    c.req.query("token")?.trim() ||
    c.req.header("X-Tracking-Token")?.trim() ||
    "";
  const phone =
    c.req.query("phone")?.trim() ||
    c.req.header("X-Customer-Phone")?.trim() ||
    "";

  if (token) {
    if (timingSafeStringEqual(token, order.trackingToken)) {
      return;
    }
    throw new AppError(
      403,
      "FORBIDDEN",
      "Liên kết tra cứu hoặc số điện thoại không khớp với đơn hàng."
    );
  }

  if (phone) {
    const normalized = normalizePhone(phone);
    if (normalized === order.customerPhone) {
      return;
    }
    throw new AppError(
      403,
      "FORBIDDEN",
      "Số điện thoại không khớp với đơn hàng này."
    );
  }

  throw new AppError(
    403,
    "FORBIDDEN",
    "Vui lòng cung cấp liên kết tra cứu hoặc số điện thoại để truy cập đơn hàng."
  );
}

function getFormString(formData: FormData, field: string): string | undefined {
  const value = formData.get(field);
  if (typeof value === "string") return value;
  return undefined;
}

async function parsePhotoMultipart(c: Context<AppEnv>): Promise<{
  formData: FormData;
  original: ValidatedImageFile;
  thumbnail: ValidatedImageFile | null;
  clientWarnings: unknown;
}> {
  const contentLengthHeader = c.req.header("Content-Length");
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_BYTES) {
      throw new AppError(
        413,
        "PAYLOAD_TOO_LARGE",
        "Tổng dung lượng dữ liệu tải lên vượt quá giới hạn cho phép."
      );
    }
  }

  let formData: FormData;
  try {
    formData = await c.req.formData();
  } catch {
    throw new AppError(
      400,
      "INVALID_MULTIPART",
      "Dữ liệu tải lên phải có định dạng multipart/form-data hợp lệ."
    );
  }

  const originalField: unknown = formData.get("original");
  if (!isUploadedFile(originalField)) {
    throw new AppError(
      400,
      "MISSING_ORIGINAL_PHOTO",
      "Vui lòng đính kèm tệp ảnh gốc (original)."
    );
  }

  const original = await validateUploadedImage(originalField, "original");

  const thumbField: unknown = formData.get("thumbnail");
  let thumbnail: ValidatedImageFile | null = null;
  if (isUploadedFile(thumbField) && thumbField.size > 0) {
    thumbnail = await validateUploadedImage(thumbField, "thumbnail");
  }

  const rawWarnings = getFormString(formData, "clientWarningsJson");
  let clientWarnings: unknown = [];
  if (rawWarnings && rawWarnings.trim().length > 0) {
    try {
      clientWarnings = JSON.parse(rawWarnings);
    } catch {
      throw new AppError(
        400,
        "INVALID_WARNINGS_JSON",
        "Danh sách cảnh báo ảnh không đúng định dạng JSON."
      );
    }
  }

  return { formData, original, thumbnail, clientWarnings };
}

function addDaysIso(now: Date, days: number): string {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

orderRoutes.post("/orders", limitUpload, async (c) => {
  const { formData, original, thumbnail, clientWarnings } =
    await parsePhotoMultipart(c);

  const parsed = createOrderFieldsSchema.safeParse({
    customerPhone: getFormString(formData, "customerPhone"),
    customerName: getFormString(formData, "customerName"),
    customerNote: getFormString(formData, "customerNote"),
    customerEmail: getFormString(formData, "customerEmail"),
    photoSpecCode: getFormString(formData, "photoSpecCode"),
    backgroundColor: getFormString(formData, "backgroundColor"),
    quantity: getFormString(formData, "quantity"),
    width: getFormString(formData, "width"),
    height: getFormString(formData, "height"),
    clientWarnings,
  });

  if (!parsed.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Dữ liệu tạo đơn không hợp lệ.",
      { issues: parsed.error.issues }
    );
  }

  const input = parsed.data;
  const db = createDb(c.env.DB);
  const settings = await getShopSettings(db);

  const spec = settings.photoSpecs.find((s) => s.code === input.photoSpecCode);
  if (!spec) {
    throw new AppError(
      400,
      "INVALID_PHOTO_SPEC",
      `Quy cách ảnh "${input.photoSpecCode}" không tồn tại.`
    );
  }

  if (spec.requiredBg && input.backgroundColor !== spec.requiredBg) {
    throw new AppError(
      400,
      "INVALID_BACKGROUND_COLOR",
      `Quy cách "${spec.label}" bắt buộc phông nền màu ${spec.requiredBg === "WHITE" ? "Trắng" : spec.requiredBg}.`,
      { requiredBg: spec.requiredBg }
    );
  }

  const unitPrice = spec.unitPrice;
  const totalPrice = unitPrice * input.quantity;
  const maxRevisions = settings.maxRevisions;

  const orderId = generateId();
  const versionId = generateId();
  const trackingToken = generateTrackingToken();
  const now = new Date();
  const nowIso = now.toISOString();

  const { originalKey, thumbKey, uploadedKeys } = await uploadVersionPhotosToR2(
    c.env.PHOTOS_BUCKET,
    orderId,
    1,
    original,
    thumbnail
  );

  let createdOrderCode: string | null = null;
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidateCode = await allocateNextOrderCode(db, nowIso);
      try {
        await createOrderWithV1(db, {
          id: orderId,
          orderCode: candidateCode,
          trackingToken,
          customerPhone: input.customerPhone,
          customerName: input.customerName,
          customerNote: input.customerNote || null,
          customerEmail: input.customerEmail ?? null,
          photoSpecCode: spec.code,
          backgroundColor: input.backgroundColor,
          quantity: input.quantity,
          unitPrice,
          totalPrice,
          maxRevisions,
          version: {
            id: versionId,
            originalR2Key: originalKey,
            thumbR2Key: thumbKey,
            width: input.width,
            height: input.height,
            fileSize: original.size,
            mimeType: original.mimeType,
            clientWarnings: input.clientWarnings as ClientPhotoWarning[],
          },
          nowIso,
        });
        createdOrderCode = candidateCode;
        break;
      } catch (err) {
        if (isUniqueConstraintError(err) && attempt < 4) {
          continue;
        }
        throw err;
      }
    }
  } catch (err) {
    await deleteR2Keys(c.env.PHOTOS_BUCKET, uploadedKeys);
    throw err;
  }

  if (!createdOrderCode) {
    await deleteR2Keys(c.env.PHOTOS_BUCKET, uploadedKeys);
    throw new AppError(
      500,
      "ORDER_CODE_GENERATION_FAILED",
      "Không thể tạo mã đơn hàng. Vui lòng thử lại."
    );
  }

  dispatchNotification(getExecutionCtx(c), c.env, {
    type: "ORDER_CREATED",
    orderCode: createdOrderCode,
  });

  const bundle = await getOrderBundleById(db, orderId);
  if (!bundle) {
    throw new AppError(500, "INTERNAL_ERROR", "Không tải được đơn vừa tạo.");
  }

  const dto = await toOrderDetailDTO(
    bundle,
    settings,
    c.env.MEDIA_SIGN_SECRET,
    { audience: "customer", includeTrackingToken: true }
  );

  c.header("Cache-Control", "no-store");
  return c.json(dto, 201);
});

orderRoutes.get("/orders/:code", async (c) => {
  const code = c.req.param("code");
  const db = createDb(c.env.DB);
  const order = await findOrderByCode(db, code);
  if (!order) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng này.");
  }
  authorizeCustomerOrder(c, order);
  const notModified = await conditionalRead(c, db, ["customer-detail", order.id], order.id);
  if (notModified) return notModified;

  const [bundle, settings] = await Promise.all([getOrderBundleById(db, order.id), getShopSettings(db)]);
  if (!bundle) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng này.");
  }
  const dto = await toOrderDetailDTO(
    bundle,
    settings,
    c.env.MEDIA_SIGN_SECRET,
    { audience: "customer", includeTrackingToken: false }
  );

  c.header("Cache-Control", "no-store");
  return c.json(dto);
});

orderRoutes.post("/orders/:code/photos", limitUpload, async (c) => {
  const code = c.req.param("code");
  const db = createDb(c.env.DB);
  const order = await findOrderByCode(db, code);
  if (!order) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng này.");
  }

  authorizeCustomerOrder(c, order);

  if (order.status !== "NEEDS_REVISION") {
    throw new AppError(
      409,
      "INVALID_TRANSITION",
      "Đơn hàng hiện không ở trạng thái yêu cầu gửi lại ảnh.",
      { status: order.status }
    );
  }

  ensureNotExpired(order.expiresAt);

  if (order.revisionCount >= order.maxRevisions) {
    throw new AppError(
      409,
      "REVISION_LIMIT_EXCEEDED",
      "Đơn hàng đã hết lượt gửi sửa ảnh. Vui lòng liên hệ trực tiếp với tiệm để được hỗ trợ.",
      { revisionCount: order.revisionCount, maxRevisions: order.maxRevisions }
    );
  }

  const { formData, original, thumbnail, clientWarnings } =
    await parsePhotoMultipart(c);

  const parsed = resubmitFieldsSchema.safeParse({
    width: getFormString(formData, "width"),
    height: getFormString(formData, "height"),
    clientWarnings,
  });

  if (!parsed.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Thông tin ảnh gửi lại không hợp lệ.",
      { issues: parsed.error.issues }
    );
  }

  const existingVersions = await getOrderPhotoVersions(db, order.id);
  const latestVersionNumber =
    existingVersions[existingVersions.length - 1]?.versionNumber ?? 0;
  const nextVersionNumber = latestVersionNumber + 1;
  const versionId = generateId();
  const nowIso = new Date().toISOString();

  const { originalKey, thumbKey, uploadedKeys } = await uploadVersionPhotosToR2(
    c.env.PHOTOS_BUCKET,
    order.id,
    nextVersionNumber,
    original,
    thumbnail,
    versionId
  );

  try {
    const updated = await recordOrderResubmission(db, {
      orderId: order.id,
      expectedRevisionCount: order.revisionCount,
      versionId,
      nextVersionNumber,
      originalR2Key: originalKey,
      thumbR2Key: thumbKey,
      width: parsed.data.width,
      height: parsed.data.height,
      fileSize: original.size,
      mimeType: original.mimeType,
      clientWarnings: parsed.data.clientWarnings as ClientPhotoWarning[],
      nowIso,
    });

    if (!updated) {
      await deleteR2Keys(c.env.PHOTOS_BUCKET, uploadedKeys);
      throw new AppError(
        409,
        "STATE_CONFLICT",
        "Trạng thái đơn hàng đã thay đổi. Vui lòng tải lại trang."
      );
    }
  } catch (err) {
    if (!(err instanceof AppError)) {
      await deleteR2Keys(c.env.PHOTOS_BUCKET, uploadedKeys);
    }
    throw err;
  }

  dispatchNotification(getExecutionCtx(c), c.env, {
    type: "PHOTO_RESUBMITTED",
    orderCode: order.orderCode,
    versionNumber: nextVersionNumber,
  });

  const [bundle, settings] = await Promise.all([
    getOrderBundleById(db, order.id),
    getShopSettings(db),
  ]);
  if (!bundle) {
    throw new AppError(500, "INTERNAL_ERROR", "Không tải được đơn hàng.");
  }

  const dto = await toOrderDetailDTO(
    bundle,
    settings,
    c.env.MEDIA_SIGN_SECRET,
    { audience: "customer", includeTrackingToken: false }
  );

  c.header("Cache-Control", "no-store");
  return c.json(dto);
});

orderRoutes.post("/orders/:code/confirm", async (c) => {
  const code = c.req.param("code");
  const db = createDb(c.env.DB);
  const order = await findOrderByCode(db, code);
  if (!order) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng này.");
  }

  authorizeCustomerOrder(c, order);

  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "Nội dung yêu cầu không phải JSON hợp lệ.");
  }

  const parsed = confirmOrderSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Dữ liệu xác nhận bản in không hợp lệ.",
      { issues: parsed.error.issues }
    );
  }

  if (order.status !== "APPROVED_WAITING_CONFIRM") {
    throw new AppError(
      409,
      "INVALID_TRANSITION",
      "Đơn hàng hiện chưa ở trạng thái chờ khách xác nhận bản in.",
      { status: order.status }
    );
  }

  ensureNotExpired(order.expiresAt);

  if (!order.approvedVersionId || order.approvedVersionId !== parsed.data.approvedVersionId) {
    throw new AppError(
      409,
      "APPROVED_VERSION_MISMATCH",
      "Phiên bản ảnh xác nhận không khớp với bản đã duyệt hiện tại. Vui lòng tải lại trang."
    );
  }

  const settings = await getShopSettings(db);
  const now = new Date();
  const nowIso = now.toISOString();

  let nextStatus: "AWAITING_PAYMENT" | "RESERVED_AT_SHOP";
  let expiresAt: string;

  if (parsed.data.deliveryMode === "PREPAY_PRINT_NOW") {
    if (!hasValidPaymentConfig(settings)) {
      throw new AppError(
        400,
        "PAYMENT_NOT_CONFIGURED",
        "Tiệm chưa cấu hình thông tin tài khoản nhận chuyển khoản."
      );
    }
    nextStatus = "AWAITING_PAYMENT";
    expiresAt = addDaysIso(now, PAYMENT_HOLD_DAYS);
  } else {
    nextStatus = "RESERVED_AT_SHOP";
    expiresAt = addDaysIso(now, settings.holdDays);
  }

  const ok = await recordOrderConfirm(db, {
    orderId: order.id,
    approvedVersionId: parsed.data.approvedVersionId,
    deliveryMode: parsed.data.deliveryMode,
    nextStatus,
    expiresAt,
    nowIso,
  });

  if (!ok) {
    throw new AppError(
      409,
      "STATE_CONFLICT",
      "Trạng thái đơn hàng đã thay đổi. Vui lòng tải lại trang."
    );
  }

  const bundle = await getOrderBundleById(db, order.id);
  if (!bundle) {
    throw new AppError(500, "INTERNAL_ERROR", "Không tải được đơn hàng.");
  }

  const dto = await toOrderDetailDTO(
    bundle,
    settings,
    c.env.MEDIA_SIGN_SECRET,
    { audience: "customer", includeTrackingToken: false }
  );

  c.header("Cache-Control", "no-store");
  return c.json(dto);
});

orderRoutes.post("/orders/:code/payment-report", async (c) => {
  const code = c.req.param("code");
  const db = createDb(c.env.DB);
  const order = await findOrderByCode(db, code);
  if (!order) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng này.");
  }

  authorizeCustomerOrder(c, order);

  let rawBody: unknown = {};
  const contentType = c.req.header("Content-Type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const text = await c.req.text();
      rawBody = text.trim() ? JSON.parse(text) : {};
    } catch {
      throw new AppError(400, "INVALID_JSON", "Nội dung JSON không hợp lệ.");
    }
  }

  const parsed = paymentReportSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Dữ liệu báo thanh toán không hợp lệ."
    );
  }

  if (order.status !== "AWAITING_PAYMENT") {
    throw new AppError(
      409,
      "INVALID_TRANSITION",
      "Đơn hàng hiện không ở trạng thái chờ chuyển khoản.",
      { status: order.status }
    );
  }

  ensureNotExpired(order.expiresAt);

  const nowIso = new Date().toISOString();
  const ok = await recordPaymentReport(db, order.id, nowIso, parsed.data?.note);
  if (!ok) {
    throw new AppError(
      409,
      "STATE_CONFLICT",
      "Trạng thái đơn hàng đã thay đổi. Vui lòng tải lại trang."
    );
  }

  dispatchNotification(getExecutionCtx(c), c.env, {
    type: "PAYMENT_REPORTED",
    orderCode: order.orderCode,
  });

  const [bundle, settings] = await Promise.all([
    getOrderBundleById(db, order.id),
    getShopSettings(db),
  ]);
  if (!bundle) {
    throw new AppError(500, "INTERNAL_ERROR", "Không tải được đơn hàng.");
  }

  const dto = await toOrderDetailDTO(
    bundle,
    settings,
    c.env.MEDIA_SIGN_SECRET,
    { audience: "customer", includeTrackingToken: false }
  );

  c.header("Cache-Control", "no-store");
  return c.json(dto);
});
