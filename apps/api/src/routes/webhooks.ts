import { Hono } from "hono";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";

export const webhookRoutes = new Hono<AppEnv>();

webhookRoutes.post("/webhooks/payment", () => {
  throw new AppError(
    501,
    "PAYMENT_WEBHOOK_DISABLED",
    "Tích hợp webhook thanh toán tự động chưa được bật ở phiên bản hiện tại."
  );
});
