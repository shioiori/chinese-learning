import { createMiddleware } from "hono/factory";
import type { UserRow } from "../db/schema";
import { getDb } from "../lib/db";
import { loadSession } from "../lib/session";
import type { AppEnv } from "../app";

export type AuthVars = { user: UserRow; sessionId: number };

/** Chặn request không có phiên hợp lệ (401). Đặt c.var.user / c.var.sessionId. */
export const requireAuth = createMiddleware<AppEnv & { Variables: AuthVars }>(async (c, next) => {
  const s = await loadSession(c, getDb(c.env.DB));
  if (!s) return c.json({ error: "unauthorized" }, 401);
  c.set("user", s.user);
  c.set("sessionId", s.sessionId);
  await next();
});

/**
 * Chống CSRF đơn giản: mọi request thay đổi dữ liệu dưới /api phải là JSON.
 * Form HTML từ trang khác không gửi được Content-Type application/json mà không qua CORS preflight.
 */
export const requireJsonForMutations = createMiddleware<AppEnv>(async (c, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    const ct = c.req.header("content-type") ?? "";
    if (!ct.toLowerCase().startsWith("application/json")) {
      return c.json({ error: "unsupported_media_type" }, 415);
    }
  }
  await next();
});

/** Chỉ tài khoản admin (dùng sau requireAuth). Người học nhận 403. */
export const requireAdmin = createMiddleware<AppEnv & { Variables: AuthVars }>(async (c, next) => {
  if (c.var.user.role !== "admin") return c.json({ error: "forbidden", message: "Chỉ dành cho admin" }, 403);
  await next();
});
