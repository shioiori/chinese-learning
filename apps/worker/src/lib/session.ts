import { and, eq, gt, lt } from "drizzle-orm";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { sessions, users, type UserRow } from "../db/schema";
import type { Db } from "./db";
import { bytesToBase64Url, sha256Hex } from "./encoding";

export const SESSION_COOKIE = "cl_session";
const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_TTL_MS = 30 * DAY_MS;
/** Còn dưới mức này thì gia hạn lại đủ 30 ngày (sliding). Không ghi DB mỗi request. */
const RENEW_THRESHOLD_MS = 15 * DAY_MS;

function newToken(): string {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

function writeCookie(c: Context, token: string, expiresAt: Date) {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(c: Context) {
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: true });
}

export async function createSession(c: Context, db: Db, userId: number): Promise<void> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(sessions).values({ userId, tokenHash: await sha256Hex(token), expiresAt });
  // Dọn phiên hết hạn của user này cho gọn bảng.
  await db.delete(sessions).where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, new Date())));
  writeCookie(c, token, expiresAt);
}

/** Đọc cookie → user (hoặc null). Tự gia hạn nếu phiên sắp hết. */
export async function loadSession(
  c: Context,
  db: Db,
): Promise<{ user: UserRow; sessionId: number } | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const row = await db
    .select({ user: users, sessionId: sessions.id, expiresAt: sessions.expiresAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .get();
  if (!row) {
    clearSessionCookie(c);
    return null;
  }
  if (row.expiresAt.getTime() - now.getTime() < RENEW_THRESHOLD_MS) {
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    await db.update(sessions).set({ expiresAt }).where(eq(sessions.id, row.sessionId));
    writeCookie(c, token, expiresAt);
  }
  return { user: row.user, sessionId: row.sessionId };
}

export async function destroySession(c: Context, db: Db, sessionId: number): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, sessionId));
  clearSessionCookie(c);
}
