import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../env.js";
import { verifyStaffJwt } from "../lib/auth.js";
import { AppError } from "../lib/errors.js";

export const requireStaffAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const authHeader = c.req.header("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Vui lòng đăng nhập nhân viên để tiếp tục."
    );
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Phiên đăng nhập không hợp lệ."
    );
  }

  const session = await verifyStaffJwt(token, c.env.JWT_SECRET);
  if (!session) {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Phiên đăng nhập đã hết hạn hoặc không hợp lệ."
    );
  }

  c.set("staff", session);
  await next();
};

export const requireAdminRole: MiddlewareHandler<AppEnv> = async (c, next) => {
  const staff = c.get("staff");
  if (!staff || staff.role !== "admin") {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Chỉ quản trị viên mới có quyền thực hiện thao tác này."
    );
  }
  await next();
};
