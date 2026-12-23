import { Hono } from "hono";
import {
  BACKGROUND_COLOR_LABELS,
  DISCLAIMER_TEXT,
  FACE_LOCK_SENTENCE,
  ISSUE_TAG_DEFINITIONS,
  MAX_ORIGINAL_FILE_SIZE,
  QUICK_CAPTURE_TIPS,
  UPLOAD_GENTLE_HINT,
  VIETQR_BANKS,
  type PublicConfigDTO,
} from "@id-photo/shared";
import type { AppEnv } from "../env.js";
import { createDb } from "../db/client.js";
import { getShopSettings } from "../db/repository.js";
import { verifyMediaSignature } from "../lib/auth.js";
import { hasValidPaymentConfig } from "../lib/dto.js";
import { AppError } from "../lib/errors.js";
import { getImageObject } from "../lib/r2.js";

export const publicRoutes = new Hono<AppEnv>();

publicRoutes.get("/health", (c) => {
  return c.json({ ok: true });
});

publicRoutes.get("/public/config", async (c) => {
  const db = createDb(c.env.DB);
  const settings = await getShopSettings(db);

  const config: PublicConfigDTO = {
    shopName: settings.shopName,
    tagline: settings.tagline,
    address: settings.address,
    openHours: settings.openHours,
    phone: settings.phone,
    zaloUrl: settings.zaloUrl,
    facebookUrl: settings.facebookUrl,
    holdDays: settings.holdDays,
    maxRevisions: settings.maxRevisions,
    photoSpecs: settings.photoSpecs,
    issueTags: [...ISSUE_TAG_DEFINITIONS],
    backgroundColors: { ...BACKGROUND_COLOR_LABELS },
    banks: [...VIETQR_BANKS],
    quickCaptureTips: [...QUICK_CAPTURE_TIPS],
    uploadGentleHint: UPLOAD_GENTLE_HINT,
    disclaimerText: DISCLAIMER_TEXT,
    faceLockSentence: FACE_LOCK_SENTENCE,
    maxOriginalFileSize: MAX_ORIGINAL_FILE_SIZE,
    hasPaymentConfig: hasValidPaymentConfig(settings),
  };

  c.header("Cache-Control", "no-store");
  return c.json(config);
});

publicRoutes.get("/media", async (c) => {
  const key = c.req.query("key") ?? "";
  const exp = c.req.query("exp") ?? "";
  const sig = c.req.query("sig") ?? "";

  if (!key.startsWith("orders/") || key.includes("..")) {
    throw new AppError(403, "INVALID_MEDIA_SIGNATURE", "Liên kết ảnh không hợp lệ.");
  }

  const verification = await verifyMediaSignature(
    key,
    exp,
    sig,
    c.env.MEDIA_SIGN_SECRET
  );
  if (!verification.valid) {
    throw new AppError(
      403,
      verification.expired ? "MEDIA_SIGNATURE_EXPIRED" : "INVALID_MEDIA_SIGNATURE",
      verification.expired
        ? "Liên kết xem ảnh đã hết hạn. Vui lòng tải lại trang."
        : "Chữ ký liên kết ảnh không hợp lệ."
    );
  }

  const obj = await getImageObject(c.env.PHOTOS_BUCKET, key);
  if (!obj) {
    throw new AppError(
      404,
      "MEDIA_NOT_FOUND",
      "Ảnh không tồn tại hoặc đã được dọn dẹp theo chính sách lưu trữ."
    );
  }

  const maxAge = Math.max(1, Math.min(300, verification.remainingSeconds));
  const contentType = obj.httpMetadata?.contentType ?? "application/octet-stream";

  return new Response(obj.body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": `private, max-age=${maxAge}`,
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
