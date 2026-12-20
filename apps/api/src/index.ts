import { Hono } from "hono";
import { cors } from "hono/cors";
import type { ApiErrorDTO } from "@id-photo/shared";
import type { AppEnv, Env } from "./env.js";
import { createDb } from "./db/client.js";
import { runMaintenanceCleanup } from "./lib/cleanup.js";
import { AppError } from "./lib/errors.js";
import { orderRoutes } from "./routes/orders.js";
import { publicRoutes } from "./routes/public.js";
import { staffRoutes } from "./routes/staff.js";
import { webhookRoutes } from "./routes/webhooks.js";

const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  const configuredOrigin = c.env.CORS_ORIGIN?.trim() || "*";
  const allowedList =
    configuredOrigin === "*"
      ? "*"
      : configuredOrigin
          .split(",")
          .map((o) => o.trim())
          .filter(Boolean);

  const middleware = cors({
    origin: (origin) => {
      if (allowedList === "*") return "*";
      if (origin && allowedList.includes(origin)) return origin;
      return "";
    },
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "X-Tracking-Token", "X-Customer-Phone", "If-None-Match"],
    exposeHeaders: ["Content-Disposition", "ETag"],
    maxAge: 600,
  });

  return middleware(c, next);
});

app.route("/api/v1", publicRoutes);
app.route("/api/v1", orderRoutes);
app.route("/api/v1", staffRoutes);
app.route("/api/v1", webhookRoutes);

app.notFound((c) => {
  const body: ApiErrorDTO = {
    error: {
      code: "NOT_FOUND",
      message: "Không tìm thấy đường dẫn yêu cầu.",
    },
  };
  return c.json(body, 404);
});

app.onError((err, c) => {
  if (err instanceof AppError) {
    const body: ApiErrorDTO = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    };
    return c.json(body, err.status);
  }

  // Database failures can include bound values; do not log errors containing PII.
  console.error("[api] Unhandled request error", c.req.method, err.name);
  const body: ApiErrorDTO = {
    error: {
      code: "INTERNAL_ERROR",
      message: "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.",
    },
  };
  return c.json(body, 500);
});

export { app };

export default {
  fetch: app.fetch,
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext
  ): Promise<void> {
    const db = createDb(env.DB);
    ctx.waitUntil(
      runMaintenanceCleanup(db, env.PHOTOS_BUCKET)
        .then((res) => {
          console.log(
            `[cron:cleanup] expiredOrders=${res.expiredOrders} purgedOrders=${res.purgedOrders}`
          );
        })
        .catch((err) => {
          console.error(
            "[cron:cleanup] Failed:",
            err instanceof Error ? err.message : "unknown"
          );
        })
    );
  },
};
