// Giai đoạn 9: các sự kiện gửi thông báo đẩy (Web Push, PLAN.md mục 9).
// Nhắc bài lúc 20:00 VN nếu bài hôm nay chưa xong; tin tóm tắt ngay khi hoàn thành bài.
import { APP_TIMEZONE, type NotifyIssue } from "@cl/shared";
import type { NOTIFICATION_TYPES } from "../db/schema-notify";
import type { Notifier, NotifyMessage, SendResult } from "./notifier";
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
  if (r.status === "disabled") {
    // Tắt thông báo giữa chừng: bỏ chỗ đã giữ, coi như chưa từng gửi.
    await db.prepare("DELETE FROM notification_log WHERE user_id = ? AND date = ? AND type = ?").bind(userId, date, type).run();
    return r;
  }
  await db
    .prepare("UPDATE notification_log SET status = ?, error = ?, sent_at = ? WHERE user_id = ? AND date = ? AND type = ?")
    .bind(r.status, r.status === "failed" ? r.error : null, r.status === "sent" ? nowSec(now) : null, userId, date, type)
    .run();
  if (r.status === "failed") console.warn(`[notify] ${type} cho user ${userId}: ${r.error}`);
  return r;
}

type NotifyUser = { devices: number; notify_reminder: number; notify_completed: number };

async function notifyUser(db: D1Database, userId: number): Promise<NotifyUser | null> {
  return db
    .prepare(
      `SELECT (SELECT count(*) FROM push_subscriptions s WHERE s.user_id = u.id) AS devices, notify_reminder, notify_completed
       FROM users u WHERE id = ?`,
    )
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
    title: "🎉 Xong bài hôm nay!",
    body: parts.join(" · "),
    tag: "completed",
    click: baseUrl ? `${baseUrl}/progress` : undefined,
  };
}

/** Đếm ngược tối đa ngần này ngày khi tìm chuỗi ngày chưa xong bài. */
export const MISSED_LOOKBACK_DAYS = 60;

/** Lùi `n` ngày từ ngày dạng YYYY-MM-DD (lịch thuần, không phụ thuộc múi giờ). */
function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Chuỗi ngày liền nhau tính tới hôm nay (gồm hôm nay) mà bài hằng ngày chưa hoàn thành.
 * `idle` = trong các ngày đó, số ngày không trả lời câu nào (cả bài hằng ngày, trang Luyện tập lẫn bài kiểm tra).
 * Chỉ tính từ ngày có bài hằng ngày đầu tiên (trước đó người dùng chưa bắt đầu học).
 */
export async function missedDays(db: D1Database, userId: number, today: string): Promise<{ missed: number; idle: number }> {
  const since = addDays(today, -(MISSED_LOOKBACK_DAYS - 1));
  const first = await db
    .prepare("SELECT min(date) AS d FROM daily_sessions WHERE user_id = ?")
    .bind(userId)
    .first<{ d: string | null }>();
  if (!first?.d) return { missed: 0, idle: 0 };
  const sinceSec = Math.floor(new Date(`${since}T00:00:00+07:00`).getTime() / 1000);
  const [done, active] = await db.batch<{ d: string }>([
    db
      .prepare("SELECT date AS d FROM daily_sessions WHERE user_id = ? AND status = 'completed' AND date >= ?")
      .bind(userId, since),
    // Ngày theo giờ VN (UTC+7, không có giờ mùa hè).
    db
      .prepare(
        `SELECT DISTINCT date(created_at, 'unixepoch', '+7 hours') AS d FROM attempts WHERE user_id = ?1 AND created_at >= ?2
         UNION
         SELECT DISTINCT date(aa.created_at, 'unixepoch', '+7 hours') FROM assessment_answers aa
           JOIN assessments a ON a.id = aa.assessment_id WHERE a.user_id = ?1 AND aa.created_at >= ?2`,
      )
      .bind(userId, sinceSec),
  ]);
  const completed = new Set(done!.results.map((r) => r.d));
  const studied = new Set(active!.results.map((r) => r.d));
  let missed = 0;
  let idle = 0;
  for (let i = 0; i < MISSED_LOOKBACK_DAYS; i++) {
    const day = addDays(today, -i);
    if (day < first.d || completed.has(day)) break;
    missed++;
    if (!studied.has(day)) idle++;
  }
  return { missed, idle };
}

/** Câu thêm vào tin nhắc khi đã từ 2 ngày liền (gồm hôm nay) chưa xong bài; null nếu chưa tới mức đó. */
export function missedLine(missed: number, idle: number): string | null {
  if (missed < 2) return null;
  if (idle >= missed) return `Bạn đã ${missed} ngày liền chưa học câu nào.`;
  if (idle === 0) return `Bạn đã ${missed} ngày liền chưa xong bài.`;
  return `Bạn đã ${missed} ngày liền chưa xong bài, trong đó ${idle} ngày chưa học câu nào.`;
}

export function reminderMessage(
  s: { remaining: number; done: number; total: number; missed?: number; idle?: number },
  baseUrl: string | null,
): NotifyMessage {
  const progress = s.done > 0 ? ` (đã qua ${s.done}/${s.total})` : "";
  const missed = missedLine(s.missed ?? 0, s.idle ?? 0);
  return {
    title: "📚 Nhắc bài hôm nay",
    body: `Hôm nay bạn còn ${s.remaining} câu chưa làm${progress}.${missed ? `\n${missed}` : ""}`,
    tag: "reminder",
    click: baseUrl ? `${baseUrl}/` : undefined,
    buttons: baseUrl ? [{ text: "Vào học ngay", url: `${baseUrl}/` }] : undefined,
  };
}

/** Từ ngày thứ ngần này liên tục không hoàn thành bài (gồm hôm nay), mỗi tối gửi thêm tin cảnh báo. */
export const INACTIVE_ALERT_DAYS = 7;

export function inactiveMessage(s: { name: string; missed: number; remaining: number }, baseUrl: string | null): NotifyMessage {
  return {
    title: `⚠️ ${s.missed} ngày liền chưa xong bài`,
    body: `${s.name} đã liên tục ${s.missed} ngày không hoàn thành bài tập. Bài hôm nay còn ${s.remaining} câu, gồm cả phần làm bù.`,
    tag: "inactive",
    click: baseUrl ? `${baseUrl}/` : undefined,
    buttons: baseUrl ? [{ text: "Vào học ngay", url: `${baseUrl}/` }] : undefined,
  };
}

/** Tin thử từ trang Cài đặt, để kiểm tra thiết bị đã nhận được. */
export function testMessage(baseUrl: string | null): NotifyMessage {
  return {
    title: "✅ Thông báo đã hoạt động",
    body: "Bạn sẽ nhận nhắc bài lúc 20:00 (nếu bài hôm nay chưa xong) và kết quả khi làm xong bài.",
    tag: "test",
    click: baseUrl ? `${baseUrl}/settings` : undefined,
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
  if (!u?.devices || !u.notify_completed) return { status: "skipped" };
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

/** inactive = số tin cảnh báo ≥ 7 ngày đã gửi (tính riêng, ngoài `sent`). */
export type ReminderSummary = { candidates: number; sent: number; done: number; failed: number; skipped: number; inactive: number };

/** Cron 20:00 VN: nhắc người đã bật thông báo (có thiết bị đăng ký Web Push) + bật nhắc bài, mà bài hôm nay còn câu chưa qua. */
export async function runEveningReminder(
  db: D1Database,
  notifier: Notifier,
  baseUrl: string | null,
  now = new Date(),
): Promise<ReminderSummary> {
  const { results } = await db
    .prepare(
      `SELECT u.id FROM users u JOIN user_progress p ON p.user_id = u.id
       WHERE EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = u.id) AND u.notify_reminder = 1
         AND p.placement_done = 1 AND p.current_path_id IS NOT NULL`,
    )
    .all<{ id: number }>();
  const date = todayVN(now);
  const out: ReminderSummary = { candidates: results.length, sent: 0, done: 0, failed: 0, skipped: 0, inactive: 0 };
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
      const { missed, idle } = await missedDays(db, id, date);
      const message = reminderMessage({ remaining: p.total - p.done, done: p.done, total: p.total, missed, idle }, baseUrl);
      const r = await sendOnce(db, notifier, id, date, "reminder", message, now);
      if (r.status === "sent") out.sent++;
      else if (r.status === "failed") out.failed++;
      else out.skipped++;
      // Liên tục ≥ 7 ngày (gồm hôm nay) chưa xong bài: thêm một tin cảnh báo riêng, mỗi tối một lần.
      if (missed >= INACTIVE_ALERT_DAYS) {
        const u = await db.prepare("SELECT display_name FROM users WHERE id = ?").bind(id).first<{ display_name: string }>();
        const alert = inactiveMessage({ name: u?.display_name ?? "Bạn", missed, remaining: p.total - p.done }, baseUrl);
        const a = await sendOnce(db, notifier, id, date, "inactive", alert, now);
        if (a.status === "sent") out.inactive++;
        else if (a.status === "failed") out.failed++;
      }
    } catch (err) {
      out.failed++;
      console.error(`[cron] evening-reminder lỗi với user ${id}`, err);
    }
  }
  return out;
}

/** Sự cố gửi tin cần báo: lần gửi gần nhất (7 ngày qua) bị lỗi. Gửi thành công sau đó thì hết báo. */
export async function notifyIssue(db: D1Database, userId: number, now = new Date()): Promise<NotifyIssue | null> {
  const row = await db
    .prepare(
      `SELECT status, error, created_at FROM notification_log
       WHERE user_id = ? AND status != 'pending' AND created_at >= ? ORDER BY id DESC LIMIT 1`,
    )
    .bind(userId, nowSec(now) - ISSUE_WINDOW_DAYS * 86400)
    .first<{ status: string; error: string | null; created_at: number }>();
  if (!row || row.status !== "failed") return null;
  return { at: new Date(row.created_at * 1000).toISOString(), error: row.error };
}
