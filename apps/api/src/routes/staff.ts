import { Hono } from "hono";
import {
  buildPhotoPrompt,
  canTransition,
  orderStatusSchema,
  shopSettingsSchema,
  staffLoginSchema,
  staffPatchStatusSchema,
  staffReviewSchema,
  staffTabKeySchema,
  type BackgroundColor,
  type OrderStatus,
  type PhotoSpec,
  type StaffOrdersListDTO,
  type StaffRole,
  type StaffTabKey,
  type StaffUserDTO,
} from "@id-photo/shared";
import type { AppEnv } from "../env.js";
import { createDb } from "../db/client.js";
import {
  ensureNotExpired,
  findOrderById,
  findStaffByUsername,
  getOrderBundleById,
  getShopSettings,
  listStaffOrders,
  recordPaymentConfirm,
  recordStaffReview,
  recordStatusChange,
  saveShopSettings,
} from "../db/repository.js";
import { signStaffJwt, verifyPassword } from "../lib/auth.js";
import { runMaintenanceCleanup } from "../lib/cleanup.js";
import { conditionalRead } from "../lib/conditional-read.js";
import {
  canDownloadOrderForPrint,
  findPhotoSpec,
  toOrderDetailDTO,
  toOrderSummaryDTO,
} from "../lib/dto.js";
import { AppError } from "../lib/errors.js";
import { getImageObject, mimeToExtension, type SupportedImageMime } from "../lib/r2.js";
import { requireAdminRole, requireStaffAuth } from "../middleware/auth.js";

export const staffRoutes = new Hono<AppEnv>();

// Public staff login endpoint
staffRoutes.post("/staff/auth/login", async (c) => {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "Dữ liệu đăng nhập phải là JSON hợp lệ.");
  }

  const parsed = staffLoginSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu."
    );
  }

  const db = createDb(c.env.DB);
  const staffRow = await findStaffByUsername(db, parsed.data.username);
  if (!staffRow) {
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      "Tên đăng nhập hoặc mật khẩu không chính xác."
    );
  }

  const valid = await verifyPassword(parsed.data.password, staffRow.passwordHash);
  if (!valid) {
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      "Tên đăng nhập hoặc mật khẩu không chính xác."
    );
  }

  const staff: StaffUserDTO = {
    id: staffRow.id,
    username: staffRow.username,
    displayName: staffRow.displayName,
    role: staffRow.role as StaffRole,
  };

  const token = await signStaffJwt(staff, c.env.JWT_SECRET);

  c.header("Cache-Control", "no-store");
  return c.json({ token, staff });
});

// Protected staff endpoints (exclude POST /staff/auth/login)
staffRoutes.use("/staff/*", async (c, next) => {
  if (c.req.method === "POST" && c.req.path.endsWith("/staff/auth/login")) {
    return next();
  }
  return requireStaffAuth(c, next);
});

staffRoutes.get("/staff/auth/me", (c) => {
  const staff = c.get("staff");
  c.header("Cache-Control", "no-store");
  return c.json<StaffUserDTO>({
    id: staff.id,
    username: staff.username,
    displayName: staff.displayName,
    role: staff.role,
  });
});

staffRoutes.get("/staff/orders", async (c) => {
  const rawGroup = c.req.query("group") || "all";
  const parsedGroup = staffTabKeySchema.safeParse(rawGroup);
  if (!parsedGroup.success) {
    throw new AppError(400, "INVALID_QUERY", "Nhóm tab không hợp lệ.");
  }

  const rawStatus = c.req.query("status");
  let statusFilter: OrderStatus | undefined;
  if (rawStatus && rawStatus.trim().length > 0) {
    const parsedStatus = orderStatusSchema.safeParse(rawStatus.trim());
    if (!parsedStatus.success) {
      throw new AppError(400, "INVALID_QUERY", "Trạng thái lọc không hợp lệ.");
    }
    statusFilter = parsedStatus.data;
  }

  const rawSort = c.req.query("sort");
  let sort: "oldest" | "newest" | undefined;
  if (rawSort === "oldest" || rawSort === "newest") {
    sort = rawSort;
  }

  const pageRaw = Number(c.req.query("page") ?? "1");
  const limitRaw = Number(c.req.query("limit") ?? "20");
  const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const limit =
    Number.isInteger(limitRaw) && limitRaw >= 1 ? Math.min(100, limitRaw) : 20;

  const db = createDb(c.env.DB);
  const notModified = await conditionalRead(c, db, ["staff-queue", c.req.url.split("?")[1] ?? ""]);
  if (notModified) return notModified;
  const [listResult, settings] = await Promise.all([
    listStaffOrders(db, {
      group: parsedGroup.data as StaffTabKey,
      status: statusFilter,
      q: c.req.query("q") ?? undefined,
      sort,
      page,
      limit,
    }),
    getShopSettings(db),
  ]);

  const items = await Promise.all(
    listResult.rows.map((row) =>
      toOrderSummaryDTO(row, settings, c.env.MEDIA_SIGN_SECRET)
    )
  );

  const response: StaffOrdersListDTO = {
    items,
    pagination: {
      page,
      limit,
      total: listResult.total,
    },
    counts: listResult.counts,
  };

  c.header("Cache-Control", "no-store");
  return c.json(response);
});

staffRoutes.get("/staff/orders/:id", async (c) => {
  const id = c.req.param("id");
  const db = createDb(c.env.DB);
  const notModified = await conditionalRead(c, db, ["staff-detail", id], id);
  if (notModified) return notModified;
  const [bundle, settings] = await Promise.all([
    getOrderBundleById(db, id),
    getShopSettings(db),
  ]);

  if (!bundle) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng này.");
  }

  const dto = await toOrderDetailDTO(
    bundle,
    settings,
    c.env.MEDIA_SIGN_SECRET,
    { audience: "staff" }
  );

  c.header("Cache-Control", "no-store");
  return c.json(dto);
});

staffRoutes.post("/staff/orders/:id/review", async (c) => {
  const id = c.req.param("id");
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "Nội dung kiểm duyệt phải là JSON hợp lệ.");
  }

  const parsed = staffReviewSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Dữ liệu kiểm duyệt không hợp lệ.",
      { issues: parsed.error.issues }
    );
  }

  const db = createDb(c.env.DB);
  const [bundle, settings] = await Promise.all([
    getOrderBundleById(db, id),
    getShopSettings(db),
  ]);

  if (!bundle) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng này.");
  }

  const { order, versions } = bundle;
  if (order.status !== "PENDING_REVIEW") {
    throw new AppError(
      409,
      "INVALID_TRANSITION",
      "Đơn hàng hiện không ở trạng thái chờ duyệt ảnh.",
      { status: order.status }
    );
  }

  const latestVersion = versions[versions.length - 1];
  if (!latestVersion || latestVersion.id !== parsed.data.photoVersionId) {
    throw new AppError(
      409,
      "STALE_PHOTO_VERSION",
      "Chỉ có thể duyệt đúng phiên bản ảnh mới nhất của đơn hàng.",
      { latestVersionId: latestVersion?.id ?? null }
    );
  }

  let generatedPrompt: string | null = null;
  if (parsed.data.decision === "NEEDS_REVISION") {
    const spec: PhotoSpec = findPhotoSpec(settings, order.photoSpecCode) ?? {
      code: order.photoSpecCode,
      label: order.photoSpecCode,
      widthMm: 30,
      heightMm: 40,
      ratioWidth: 3,
      ratioHeight: 4,
      minShortEdgePx: 600,
      requiredBg: null,
      unitPrice: order.unitPrice,
      photosPerSheet: 8,
    };

    const promptResult = buildPhotoPrompt({
      spec,
      backgroundColor: order.backgroundColor as BackgroundColor,
      issueTags: parsed.data.issueTags,
      staffComment: parsed.data.comment ?? null,
    });
    generatedPrompt = promptResult.prompt;
  }

  const staff = c.get("staff");
  const nowIso = new Date().toISOString();

  const ok = await recordStaffReview(db, {
    orderId: order.id,
    photoVersionId: latestVersion.id,
    versionNumber: latestVersion.versionNumber,
    staffId: staff.id,
    decision: parsed.data.decision,
    issueTags: parsed.data.issueTags,
    comment: parsed.data.comment ?? null,
    generatedPrompt,
    nowIso,
  });

  if (!ok) {
    throw new AppError(
      409,
      "STATE_CONFLICT",
      "Đơn hàng vừa được cập nhật bởi thao tác khác. Vui lòng tải lại."
    );
  }

  const updatedBundle = await getOrderBundleById(db, order.id);
  if (!updatedBundle) {
    throw new AppError(500, "INTERNAL_ERROR", "Không tải được đơn hàng sau khi duyệt.");
  }

  const dto = await toOrderDetailDTO(
    updatedBundle,
    settings,
    c.env.MEDIA_SIGN_SECRET,
    { audience: "staff" }
  );

  c.header("Cache-Control", "no-store");
  return c.json(dto);
});

staffRoutes.post("/staff/orders/:id/confirm-payment", async (c) => {
  const id = c.req.param("id");
  const db = createDb(c.env.DB);
  const order = await findOrderById(db, id);
  if (!order) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng này.");
  }

  if (
    order.status !== "AWAITING_PAYMENT" &&
    order.status !== "PAYMENT_REPORTED"
  ) {
    throw new AppError(
      409,
      "INVALID_TRANSITION",
      "Chỉ có thể xác nhận thanh toán cho đơn đang chờ chuyển khoản hoặc chờ đối soát.",
      { status: order.status }
    );
  }

  const staff = c.get("staff");
  const nowIso = new Date().toISOString();
  ensureNotExpired(order.expiresAt);
  const ok = await recordPaymentConfirm(
    db,
    order.id,
    order.status as OrderStatus,
    staff.id,
    order.totalPrice,
    nowIso
  );

  if (!ok) {
    throw new AppError(
      409,
      "STATE_CONFLICT",
      "Trạng thái đơn hàng đã thay đổi. Vui lòng tải lại."
    );
  }

  const [updatedBundle, settings] = await Promise.all([
    getOrderBundleById(db, order.id),
    getShopSettings(db),
  ]);
  if (!updatedBundle) {
    throw new AppError(500, "INTERNAL_ERROR", "Không tải được đơn hàng.");
  }

  const dto = await toOrderDetailDTO(
    updatedBundle,
    settings,
    c.env.MEDIA_SIGN_SECRET,
    { audience: "staff" }
  );

  c.header("Cache-Control", "no-store");
  return c.json(dto);
});

staffRoutes.patch("/staff/orders/:id/status", async (c) => {
  const id = c.req.param("id");
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "Dữ liệu cập nhật trạng thái phải là JSON hợp lệ.");
  }

  const parsed = staffPatchStatusSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Trạng thái cập nhật không hợp lệ.",
      { issues: parsed.error.issues }
    );
  }

  const db = createDb(c.env.DB);
  const order = await findOrderById(db, id);
  if (!order) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng này.");
  }

  const fromStatus = order.status as OrderStatus;
  const toStatus = parsed.data.status;

  if (!canTransition(fromStatus, toStatus)) {
    throw new AppError(
      409,
      "INVALID_TRANSITION",
      "Đơn này chưa thể chuyển sang trạng thái yêu cầu.",
      { from: fromStatus, to: toStatus }
    );
  }

  // Never allow bypassing payment confirmation via PATCH /status
  if (
    toStatus === "PRINTING" &&
    (fromStatus === "AWAITING_PAYMENT" || fromStatus === "PAYMENT_REPORTED")
  ) {
    throw new AppError(
      409,
      "PAYMENT_CONFIRMATION_REQUIRED",
      "Phải xác nhận đã nhận tiền qua thao tác đối soát trước khi chuyển sang Đang in.",
      { status: fromStatus }
    );
  }

  // Enforce hold expiry before starting print or completing a reserved-at-shop order
  if (
    fromStatus === "RESERVED_AT_SHOP" &&
    (toStatus === "PRINTING" || toStatus === "COMPLETED")
  ) {
    ensureNotExpired(order.expiresAt);
  }

  const staff = c.get("staff");
  const nowIso = new Date().toISOString();
  const ok = await recordStatusChange(
    db,
    order.id,
    fromStatus,
    toStatus,
    staff.id,
    nowIso,
    parsed.data.note
  );

  if (!ok) {
    throw new AppError(
      409,
      "STATE_CONFLICT",
      "Trạng thái đơn hàng đã thay đổi. Vui lòng tải lại."
    );
  }

  const [updatedBundle, settings] = await Promise.all([
    getOrderBundleById(db, order.id),
    getShopSettings(db),
  ]);
  if (!updatedBundle) {
    throw new AppError(500, "INTERNAL_ERROR", "Không tải được đơn hàng.");
  }

  const dto = await toOrderDetailDTO(
    updatedBundle,
    settings,
    c.env.MEDIA_SIGN_SECRET,
    { audience: "staff" }
  );

  c.header("Cache-Control", "no-store");
  return c.json(dto);
});

staffRoutes.get("/staff/orders/:id/download", async (c) => {
  const id = c.req.param("id");
  const requestedVersionId = c.req.query("versionId")?.trim();

  const db = createDb(c.env.DB);
  const bundle = await getOrderBundleById(db, id);
  if (!bundle) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng này.");
  }

  const { order, versions, events } = bundle;
  const isPurged = events.some((e) => e.eventType === "R2_PURGED");

  if (isPurged) {
    throw new AppError(
      404,
      "MEDIA_PURGED",
      "File ảnh gốc của đơn hàng này đã được dọn dẹp khỏi hệ thống."
    );
  }

  if (!canDownloadOrderForPrint(order, isPurged)) {
    const message =
      order.deliveryMode === "PREPAY_PRINT_NOW"
        ? "Chỉ được tải ảnh gốc để in sau khi tiệm đã xác nhận nhận đủ tiền."
        : order.deliveryMode === "PAY_AT_SHOP"
          ? "Chỉ được tải ảnh gốc để in khi khách đã đến tiệm và đơn đã chuyển sang Đang in."
          : "Đơn hàng hiện chưa đủ điều kiện để tải ảnh gốc đem in.";
    throw new AppError(409, "PRINT_DOWNLOAD_LOCKED", message, {
      status: order.status,
      deliveryMode: order.deliveryMode,
    });
  }

  const targetVersionId = requestedVersionId || order.approvedVersionId;
  if (!targetVersionId || targetVersionId !== order.approvedVersionId) {
    throw new AppError(
      409,
      "VERSION_NOT_APPROVED",
      "Chỉ được phép tải đúng phiên bản ảnh đã được duyệt để in."
    );
  }

  const version = versions.find((v) => v.id === targetVersionId);
  if (!version) {
    throw new AppError(404, "VERSION_NOT_FOUND", "Không tìm thấy phiên bản ảnh đã duyệt.");
  }

  const obj = await getImageObject(c.env.PHOTOS_BUCKET, version.originalR2Key);
  if (!obj) {
    throw new AppError(
      404,
      "MEDIA_NOT_FOUND",
      "Không tìm thấy tệp ảnh gốc trong kho lưu trữ."
    );
  }

  const ext = mimeToExtension(version.mimeType as SupportedImageMime);
  const filename = `${order.orderCode}_v${version.versionNumber}_${order.photoSpecCode}.${ext}`;

  return new Response(obj.body, {
    status: 200,
    headers: {
      "Content-Type": version.mimeType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

// Admin-only routes
staffRoutes.get("/staff/settings", requireAdminRole, async (c) => {
  const db = createDb(c.env.DB);
  const settings = await getShopSettings(db);
  c.header("Cache-Control", "no-store");
  return c.json(settings);
});

staffRoutes.put("/staff/settings", requireAdminRole, async (c) => {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "Cấu hình tiệm phải là JSON hợp lệ.");
  }

  const parsed = shopSettingsSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Dữ liệu cấu hình tiệm không hợp lệ.",
      { issues: parsed.error.issues }
    );
  }

  const db = createDb(c.env.DB);
  const saved = await saveShopSettings(db, parsed.data);
  c.header("Cache-Control", "no-store");
  return c.json(saved);
});

staffRoutes.post("/staff/maintenance/cleanup", requireAdminRole, async (c) => {
  const db = createDb(c.env.DB);
  const result = await runMaintenanceCleanup(db, c.env.PHOTOS_BUCKET);
  c.header("Cache-Control", "no-store");
  return c.json(result);
});
