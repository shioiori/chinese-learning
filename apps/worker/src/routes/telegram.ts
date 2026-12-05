// Giai đoạn 9: liên kết tài khoản với Telegram bot + công tắc thông báo (PLAN.md mục 9.2).
import {
  TELEGRAM_LINK_TTL_MIN,
  notificationSettingsRequestSchema,
  type TelegramLinkResponse,
  type TelegramStatus,
} from "@cl/shared";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { bytesToBase64Url, sha256Hex } from "../lib/encoding";
import { apiError, parseBody } from "../lib/http";
import { requireAuth, type AuthVars } from "../middleware/auth";
import { botUsername } from "../services/notifier";
import { telegramIssue } from "../services/notify";

export const telegramRoutes = new Hono<AppEnv & { Variables: AuthVars }>();
telegramRoutes.use("*", requireAuth);

async function status(env: Env, userId: number): Promise<TelegramStatus> {
  const u = await env.DB.prepare("SELECT telegram_chat_id, notify_reminder, notify_completed FROM users WHERE id = ?")
    .bind(userId)
    .first<{ telegram_chat_id: string | null; notify_reminder: number; notify_completed: number }>();
  const linked = u?.telegram_chat_id != null;
  const bot = botUsername(env);
  return {
    botConfigured: bot !== null,
    botUsername: bot,
    linked,
    notifyReminder: !!u?.notify_reminder,
    notifyCompleted: !!u?.notify_completed,
    issue: await telegramIssue(env.DB, userId, linked),
  };
}

/** GET /api/telegram — trạng thái liên kết + công tắc + sự cố gửi tin gần đây. */
telegramRoutes.get("/", async (c) => c.json(await status(c.env, c.get("user").id)));

/**
 * POST /api/telegram/link — sinh mã dùng một lần (lưu hash, hết hạn 10 phút) và trả deep link
 * https://t.me/<bot>?start=<mã>. Mã cũ chưa dùng của người này bị huỷ.
 */
telegramRoutes.post("/link", async (c) => {
  const bot = botUsername(c.env);
  if (!bot) return c.json(apiError("conflict", "Bot Telegram chưa được cấu hình (thiếu TELEGRAM_BOT_USERNAME)"), 409);
  const user = c.get("user");
  // 24 byte → 32 ký tự base64url, nằm trong giới hạn 64 ký tự [A-Za-z0-9_-] của tham số start.
  const code = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(24)));
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + TELEGRAM_LINK_TTL_MIN * 60;
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM telegram_link_codes WHERE user_id = ? AND (used_at IS NULL OR expires_at < ?)").bind(user.id, now),
    c.env.DB.prepare("INSERT INTO telegram_link_codes (code_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").bind(
      await sha256Hex(code),
      user.id,
      expiresAt,
      now,
    ),
  ]);
  const body: TelegramLinkResponse = {
    url: `https://t.me/${encodeURIComponent(bot)}?start=${code}`,
    expiresAt: new Date(expiresAt * 1000).toISOString(),
  };
  return c.json(body);
});

/** POST /api/telegram/unlink — ngắt kết nối, huỷ mã chưa dùng. */
telegramRoutes.post("/unlink", async (c) => {
  const user = c.get("user");
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET telegram_chat_id = NULL WHERE id = ?").bind(user.id),
    c.env.DB.prepare("DELETE FROM telegram_link_codes WHERE user_id = ? AND used_at IS NULL").bind(user.id),
  ]);
  return c.json(await status(c.env, user.id));
});

/** POST /api/telegram/settings — bật / tắt từng loại tin. */
telegramRoutes.post("/settings", async (c) => {
  const p = await parseBody(c.req.raw, notificationSettingsRequestSchema);
  if (!p.ok) return c.json(p.body, p.status);
  const user = c.get("user");
  const { notifyReminder, notifyCompleted } = p.data;
  await c.env.DB.prepare(
    `UPDATE users SET notify_reminder = COALESCE(?, notify_reminder), notify_completed = COALESCE(?, notify_completed)
     WHERE id = ?`,
  )
    .bind(
      notifyReminder === undefined ? null : notifyReminder ? 1 : 0,
      notifyCompleted === undefined ? null : notifyCompleted ? 1 : 0,
      user.id,
    )
    .run();
  return c.json(await status(c.env, user.id));
});
