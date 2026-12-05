// Giai đoạn 9: các sự kiện gửi tin Telegram (PLAN.md mục 9.3).
// Nhắc bài lúc 20:00 VN nếu bài hôm nay chưa xong; tin tóm tắt ngay khi hoàn thành bài.
import { APP_TIMEZONE, type TelegramIssue } from "@cl/shared";
import type { NOTIFICATION_TYPES } from "../db/schema-notify";
import { escapeHtml, type Notifier, type NotifyMessage, type SendResult } from "./notifier";
import { computeStreak } from "./progress";
import { ensureTodaySession, sessionProgress, type PlanJson } from "./session-planner";

type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Sự cố cũ hơn ngần này ngày thì không báo trên Dashboard nữa. */
export const ISSUE_WINDOW_DAYS = 7;

const nowSec = (d: Date) => Math.floor(d.getTime() / 1000);

export function todayVN(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIMEZONE }).format(now);
}

/**
 * Gửi một tin tối đa 1 lần / (người, ngày, loại): giữ chỗ trong notification_log trước (khoá unique),
 * rồi mới gửi và ghi kết quả. Cron chạy lại hay nộp bài nhiều lần đều không gửi trùng.
 */
export async function sendOnce(
  db: D1Database,
  notifier: Notifier,
  userId: number,
  date: string,
  type: NotificationType,
  message: NotifyMessage,
  now = new Date(),
): Promise<SendResult | { status: "duplicate" }> {
  const claim = await db
    .prepare(
      `INSERT INTO notification_log (user_id, date, type, channel, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)
       ON CONFLICT (user_id, date, type) DO NOTHING`,
    )
    .bind(userId, date, type, notifier.channel, nowSec(now))
    .run();
  if (claim.meta.changes === 0) return { status: "duplicate" };

  let r: SendResult;
  try {
    r = await notifier.send(userId, message);
  } catch (err) {
    r = { status: "failed", error: String(err instanceof Error ? err.message : err).slice(0, 300) };
  }
  if (r.status === "not_linked") {
    // Ngắt kết nối giữa chừng: bỏ chỗ đã giữ, coi như chưa từng gửi.
    await db.prepare("DELETE FROM notification_log WHERE user_id = ? AND date = ? AND type = ?").bind(userId, date, type).run();
    return r;
  }
  await db
    .prepare("UPDATE notification_log SET status = ?, error = ?, sent_at = ? WHERE user_id = ? AND date = ? AND type = ?")
    .bind(r.status, "error" in r ? r.error : null, r.status === "sent" ? nowSec(now) : null, userId, date, type)
    .run();
  if (r.status !== "sent") console.warn(`[notify] ${type} cho user ${userId}: ${r.status} — ${"error" in r ? r.error : ""}`);
  return r;
}

type NotifyUser = { telegram_chat_id: string | null; notify_reminder: number; notify_completed: number };

async function notifyUser(db: D1Database, userId: number): Promise<NotifyUser | null> {
  return db
    .prepare("SELECT telegram_chat_id, notify_reminder, notify_completed FROM users WHERE id = ?")
    .bind(userId)
    .first<NotifyUser>();
}

export function completedMessage(
  s: { correct: number; total: number; newWords: number; streak: number },
  baseUrl: string | null,
): NotifyMessage {
  const parts = [`Đúng ${s.correct}/${s.total}`];
  if (s.newWords > 0) parts.push(`+${s.newWords} từ mới`);
  if (s.streak > 0) parts.push(`chuỗi ${s.streak} ngày 🔥`);
  return {
    html: `🎉 <b>Xong bài hôm nay!</b>\n${escapeHtml(parts.join(" · "))}`,
    buttons: baseUrl ? [{ text: "Xem tiến độ", url: `${baseUrl}/path` }] : undefined,
  };
}

export function reminderMessage(s: { remaining: number; done: number; total: number }, baseUrl: string | null): NotifyMessage {
  const progress = s.done > 0 ? ` (đã qua ${s.done}/${s.total})` : "";
  return {
    html: `📚 Hôm nay bạn còn <b>${s.remaining} câu</b> chưa làm${progress}.`,
    buttons: baseUrl ? [{ text: "Vào học ngay", url: `${baseUrl}/` }] : undefined,
  };
}

/** Gọi (trong waitUntil) ngay sau khi một phiên vừa chuyển sang completed. */
export async function notifyCompleted(
  db: D1Database,
  notifier: Notifier,
  baseUrl: string | null,
  userId: number,
  sessionId: number,
  now = new Date(),
): Promise<SendResult | { status: "duplicate" | "skipped" }> {
  const u = await notifyUser(db, userId);
  if (!u?.telegram_chat_id || !u.notify_completed) return { status: "skipped" };
  const session = await db
    .prepare("SELECT date, plan_json, score FROM daily_sessions WHERE id = ? AND user_id = ? AND status = 'completed'")
    .bind(sessionId, userId)
    .first<{ date: string; plan_json: string; score: number | null }>();
  if (!session) return { status: "skipped" };
  const plan = JSON.parse(session.plan_json) as PlanJson;
  const dates = await db
    .prepare("SELECT date FROM daily_sessions WHERE user_id = ? AND status = 'completed'")
    .bind(userId)
    .all<{ date: string }>();
  const streak = computeStreak(new Set(dates.results.map((r) => r.date)), session.date).current;
  const message = completedMessage(
    {
      correct: session.score ?? 0,
      total: plan.items.length,
      newWords: plan.items.filter((i) => i.type === "flashcard" && i.isNew).length,
      streak,
    },
    baseUrl,
  );
  return sendOnce(db, notifier, userId, session.date, "completed", message, now);
}

export type ReminderSummary = { candidates: number; sent: number; done: number; failed: number; skipped: number };

/** Cron 20:00 VN: nhắc người đã liên kết Telegram, bật nhắc bài, mà bài hôm nay còn câu chưa qua. */
export async function runEveningReminder(
  db: D1Database,
  notifier: Notifier,
  baseUrl: string | null,
  now = new Date(),
): Promise<ReminderSummary> {
  const { results } = await db
    .prepare(
      `SELECT u.id FROM users u JOIN user_progress p ON p.user_id = u.id
       WHERE u.telegram_chat_id IS NOT NULL AND u.notify_reminder = 1
         AND p.placement_done = 1 AND p.current_path_id IS NOT NULL`,
    )
    .all<{ id: number }>();
  const date = todayVN(now);
  const out: ReminderSummary = { candidates: results.length, sent: 0, done: 0, failed: 0, skipped: 0 };
  for (const { id } of results) {
    try {
      // Thường cron 00:00 đã sinh phiên; chưa có thì sinh luôn để biết còn bao nhiêu câu.
      const session = await ensureTodaySession(db, id, date, now);
      if (!session) {
        out.skipped++;
        continue;
      }
      const p = await sessionProgress(db, session.id, JSON.parse(session.plan_json) as PlanJson);
      if (p.total === 0 || p.done >= p.total) {
        out.done++;
        continue;
      }
      const r = await sendOnce(db, notifier, id, date, "reminder", reminderMessage({ remaining: p.total - p.done, done: p.done, total: p.total }, baseUrl), now);
      if (r.status === "sent") out.sent++;
      else if (r.status === "failed" || r.status === "blocked") out.failed++;
      else out.skipped++;
    } catch (err) {
      out.failed++;
      console.error(`[cron] evening-reminder lỗi với user ${id}`, err);
    }
  }
  return out;
}

/**
 * Sự cố gửi tin gần nhất cần báo: lần gửi gần nhất (7 ngày qua) bị lỗi, hoặc bị chặn mà người dùng chưa kết nối lại.
 * Gửi thành công sau đó thì hết báo.
 */
export async function telegramIssue(db: D1Database, userId: number, linked: boolean, now = new Date()): Promise<TelegramIssue | null> {
  const row = await db
    .prepare(
      `SELECT status, error, created_at FROM notification_log
       WHERE user_id = ? AND status != 'pending' AND created_at >= ? ORDER BY id DESC LIMIT 1`,
    )
    .bind(userId, nowSec(now) - ISSUE_WINDOW_DAYS * 86400)
    .first<{ status: string; error: string | null; created_at: number }>();
  if (!row) return null;
  const at = new Date(row.created_at * 1000).toISOString();
  if (row.status === "failed") return { kind: "failed", at, error: row.error };
  if (row.status === "blocked" && !linked) return { kind: "blocked", at, error: row.error };
  return null;
}
