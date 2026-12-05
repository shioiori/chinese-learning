// Giai đoạn 9: nhận update từ Telegram bot (PLAN.md mục 9.2).
// Chỉ xử lý `/start <mã>` trong chat riêng để liên kết tài khoản; bot không nhận lệnh nào khác.
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { sha256Hex, timingSafeEqual } from "../lib/encoding";
import { escapeHtml, notifierFromEnv, webhookSecret, type NotifyMessage } from "../services/notifier";

export const webhookTelegramRoutes = new Hono<AppEnv>();

const GUIDE: NotifyMessage = {
  html:
    "Chào bạn! Bot này gửi nhắc bài và kết quả học tiếng Trung.\n" +
    "Để kết nối, vào web học → <b>Cài đặt</b> → <b>Kết nối Telegram</b>, rồi bấm link được tạo (link dùng một lần, hết hạn sau 10 phút).",
};

type TgUpdate = {
  message?: {
    text?: string;
    chat?: { id?: number | string; type?: string };
  };
};

/** `/start`, `/start <mã>`, `/start@TenBot <mã>`. Trả về mã (có thể rỗng) hoặc null nếu không phải /start. */
export function parseStart(text: string): string | null {
  const m = text.trim().match(/^\/start(?:@\w+)?(?:\s+(\S+))?$/);
  return m ? (m[1] ?? "") : null;
}

webhookTelegramRoutes.post("/", async (c) => {
  const secret = webhookSecret(c.env);
  const got = c.req.header("x-telegram-bot-api-secret-token") ?? "";
  const enc = new TextEncoder();
  if (!secret || !timingSafeEqual(enc.encode(got), enc.encode(secret))) {
    if (!secret) console.warn("[webhook-telegram] chưa đặt secret TELEGRAM_WEBHOOK_SECRET, từ chối mọi update");
    return c.json({ error: "unauthorized" }, 401);
  }

  const update = (await c.req.json().catch(() => null)) as TgUpdate | null;
  const msg = update?.message;
  const chatId = msg?.chat?.id;
  // Luôn trả 200 cho update không xử lý, để Telegram không gửi lại.
  if (!msg || chatId === undefined || msg.chat?.type !== "private" || typeof msg.text !== "string") return c.json({ ok: true });
  const code = parseStart(msg.text);
  if (code === null) return c.json({ ok: true });

  const notifier = notifierFromEnv(c.env);
  const chat = String(chatId);
  if (!code) {
    await notifier.reply(chat, GUIDE);
    return c.json({ ok: true });
  }

  const db = c.env.DB;
  const now = Math.floor(Date.now() / 1000);
  const hash = await sha256Hex(code);
  // Đánh dấu đã dùng có điều kiện: hai update trùng mã thì chỉ một cái thắng.
  const claimed = await db
    .prepare(
      `UPDATE telegram_link_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?
       RETURNING user_id`,
    )
    .bind(now, hash, now)
    .first<{ user_id: number }>();
  if (!claimed) {
    await notifier.reply(chat, { html: `❌ Link kết nối không hợp lệ hoặc đã hết hạn.\n\n${GUIDE.html}` });
    return c.json({ ok: true });
  }

  // Một chat chỉ gắn với một tài khoản: gỡ khỏi tài khoản khác (nếu có) rồi gắn vào tài khoản này.
  await db.batch([
    db.prepare("UPDATE users SET telegram_chat_id = NULL WHERE telegram_chat_id = ? AND id != ?").bind(chat, claimed.user_id),
    db.prepare("UPDATE users SET telegram_chat_id = ? WHERE id = ?").bind(chat, claimed.user_id),
  ]);
  const user = await db.prepare("SELECT display_name FROM users WHERE id = ?").bind(claimed.user_id).first<{ display_name: string }>();
  await notifier.reply(chat, {
    html:
      `✅ Đã kết nối với tài khoản <b>${escapeHtml(user?.display_name ?? "")}</b>.\n` +
      "Bot sẽ nhắc lúc 20:00 nếu bài hôm nay chưa xong, và gửi kết quả khi bạn làm xong bài. Bật / tắt từng loại tin trong Cài đặt.",
  });
  return c.json({ ok: true });
});
