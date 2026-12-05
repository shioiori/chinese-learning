import {
  changePasswordRequestSchema,
  loginRequestSchema,
  parseIdentifier,
  registerRequestSchema,
  updateProfileRequestSchema,
  type AuthConfigResponse,
  type MeResponse,
  type PublicUser,
} from "@cl/shared";
import { and, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { sessions, users, type UserRow } from "../db/schema";
import { getDb } from "../lib/db";
import { apiError, parseBody } from "../lib/http";
import { burnPasswordCheck, hashPassword, verifyPassword } from "../lib/password";
import {
  LOGIN_ACCOUNT_RULE,
  LOGIN_IP_RULE,
  REGISTER_IP_RULE,
  clientIp,
  hit,
  isLimited,
  reset,
} from "../lib/rate-limit";
import { clearSessionCookie, createSession, loadSession } from "../lib/session";
import { requireAuth } from "../middleware/auth";
import { subscriptionCount } from "../services/notifier";

/** notificationsEnabled = có ít nhất một thiết bị đã bật Web Push. */
export async function toPublicUser(u: UserRow, d1: D1Database): Promise<PublicUser> {
  return {
    id: u.id,
    displayName: u.displayName,
    username: u.username,
    email: u.email,
    notificationsEnabled: (await subscriptionCount(d1, u.id)) > 0,
    createdAt: u.createdAt.toISOString(),
  };
}

export function signupAllowed(env: Env): boolean {
  return String(env.ALLOW_SIGNUP).toLowerCase() === "true";
}

export const authRoutes = new Hono<AppEnv>();

authRoutes.get("/config", (c) => {
  const body: AuthConfigResponse = { allowSignup: signupAllowed(c.env) };
  return c.json(body);
});

authRoutes.get("/me", async (c) => {
  const s = await loadSession(c, getDb(c.env.DB));
  const body: MeResponse = { user: s ? await toPublicUser(s.user, c.env.DB) : null };
  return c.json(body);
});

authRoutes.post("/register", async (c) => {
  if (!signupAllowed(c.env)) {
    return c.json(apiError("signup_disabled", "Đăng ký đang bị khoá"), 403);
  }
  const ip = clientIp(c.req.raw.headers);
  if (await isLimited(c.env.KV, REGISTER_IP_RULE, ip)) {
    return c.json(apiError("too_many_attempts", "Thử lại sau ít phút"), 429);
  }
  const parsed = await parseBody(c.req.raw, registerRequestSchema);
  if (!parsed.ok) return c.json(parsed.body, parsed.status);
  const { displayName, username, email, password } = parsed.data;

  await hit(c.env.KV, REGISTER_IP_RULE, ip);
  const db = getDb(c.env.DB);

  const byUsername = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).get();
  if (byUsername) {
    return c.json(apiError("username_taken", "Tên đăng nhập đã được dùng", { username: "Tên đăng nhập đã được dùng" }), 409);
  }
  const byEmail = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).get();
  if (byEmail) {
    return c.json(apiError("email_taken", "Email đã được dùng", { email: "Email đã được dùng" }), 409);
  }

  const { hash, salt } = await hashPassword(password);
  const user = await db
    .insert(users)
    .values({ username, email, displayName, passwordHash: hash, passwordSalt: salt })
    .returning()
    .get();

  await createSession(c, db, user.id);
  const body: MeResponse = { user: await toPublicUser(user, c.env.DB) };
  return c.json(body, 201);
});

authRoutes.post("/login", async (c) => {
  const ip = clientIp(c.req.raw.headers);
  const parsed = await parseBody(c.req.raw, loginRequestSchema);
  if (!parsed.ok) return c.json(parsed.body, parsed.status);
  const { identifier, password } = parsed.data;

  const id = parseIdentifier(identifier);
  // Khoá theo định danh đã chuẩn hoá (không phân biệt hoa thường).
  const acctKey = id ? `${id.kind}:${id.value}` : `raw:${identifier.toLowerCase()}`;
  const kv = c.env.KV;
  if ((await isLimited(kv, LOGIN_IP_RULE, ip)) || (await isLimited(kv, LOGIN_ACCOUNT_RULE, acctKey))) {
    return c.json(apiError("too_many_attempts", "Đăng nhập sai quá nhiều lần. Thử lại sau 15 phút."), 429);
  }

  const db = getDb(c.env.DB);
  const user = id
    ? await db
        .select()
        .from(users)
        .where(id.kind === "username" ? eq(users.username, id.value) : eq(users.email, id.value))
        .get()
    : undefined;

  let ok = false;
  if (user) ok = await verifyPassword(password, user.passwordHash, user.passwordSalt);
  else await burnPasswordCheck(password);

  if (!user || !ok) {
    await Promise.all([hit(kv, LOGIN_IP_RULE, ip), hit(kv, LOGIN_ACCOUNT_RULE, acctKey)]);
    return c.json(apiError("invalid_credentials", "Sai tên đăng nhập/email hoặc mật khẩu"), 401);
  }

  await reset(kv, LOGIN_ACCOUNT_RULE, acctKey);
  await createSession(c, db, user.id);
  const body: MeResponse = { user: await toPublicUser(user, c.env.DB) };
  return c.json(body);
});

authRoutes.post("/logout", async (c) => {
  const db = getDb(c.env.DB);
  const s = await loadSession(c, db);
  if (s) await db.delete(sessions).where(eq(sessions.id, s.sessionId));
  clearSessionCookie(c);
  return c.json({ ok: true });
});

authRoutes.post("/change-password", requireAuth, async (c) => {
  const parsed = await parseBody(c.req.raw, changePasswordRequestSchema);
  if (!parsed.ok) return c.json(parsed.body, parsed.status);
  const { currentPassword, newPassword } = parsed.data;
  const user = c.var.user;

  // Dùng chung giới hạn theo tài khoản để không dò được mật khẩu qua endpoint này.
  const acctKey = `user:${user.id}`;
  if (await isLimited(c.env.KV, LOGIN_ACCOUNT_RULE, acctKey)) {
    return c.json(apiError("too_many_attempts", "Thử lại sau 15 phút"), 429);
  }
  if (!(await verifyPassword(currentPassword, user.passwordHash, user.passwordSalt))) {
    await hit(c.env.KV, LOGIN_ACCOUNT_RULE, acctKey);
    return c.json(
      apiError("invalid_credentials", "Mật khẩu hiện tại không đúng", {
        currentPassword: "Mật khẩu hiện tại không đúng",
      }),
      400,
    );
  }

  const db = getDb(c.env.DB);
  const { hash, salt } = await hashPassword(newPassword);
  await db.update(users).set({ passwordHash: hash, passwordSalt: salt }).where(eq(users.id, user.id));
  // Đăng xuất mọi thiết bị khác, giữ phiên hiện tại.
  await db.delete(sessions).where(and(eq(sessions.userId, user.id), ne(sessions.id, c.var.sessionId)));
  return c.json({ ok: true });
});

/** Sửa tên hiển thị / email. Đổi email cần mật khẩu hiện tại (email là tên đăng nhập thứ hai). */
authRoutes.post("/profile", requireAuth, async (c) => {
  const parsed = await parseBody(c.req.raw, updateProfileRequestSchema);
  if (!parsed.ok) return c.json(parsed.body, parsed.status);
  const { displayName, email, currentPassword } = parsed.data;
  const user = c.var.user;
  const db = getDb(c.env.DB);

  if (email !== user.email) {
    const acctKey = `user:${user.id}`;
    if (await isLimited(c.env.KV, LOGIN_ACCOUNT_RULE, acctKey)) {
      return c.json(apiError("too_many_attempts", "Thử lại sau 15 phút"), 429);
    }
    if (!currentPassword) {
      return c.json(
        apiError("password_required", "Nhập mật khẩu hiện tại để đổi email", {
          currentPassword: "Nhập mật khẩu hiện tại để đổi email",
        }),
        400,
      );
    }
    if (!(await verifyPassword(currentPassword, user.passwordHash, user.passwordSalt))) {
      await hit(c.env.KV, LOGIN_ACCOUNT_RULE, acctKey);
      return c.json(
        apiError("invalid_credentials", "Mật khẩu hiện tại không đúng", {
          currentPassword: "Mật khẩu hiện tại không đúng",
        }),
        400,
      );
    }
    const byEmail = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, email), ne(users.id, user.id)))
      .get();
    if (byEmail) {
      return c.json(apiError("email_taken", "Email đã được dùng", { email: "Email đã được dùng" }), 409);
    }
  }

  const updated = await db.update(users).set({ displayName, email }).where(eq(users.id, user.id)).returning().get();
  const body: MeResponse = { user: await toPublicUser(updated, c.env.DB) };
  return c.json(body);
});
