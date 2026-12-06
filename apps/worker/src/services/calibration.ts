// Giai đoạn 8: hiệu chỉnh tốc độ (số từ mới / ngày) hằng tuần. PLAN.md mục 6.3.
// Chạy trong cron 00:00 VN của thứ Hai, trước khi sinh bài ngày mới.
// Quota do hệ thống tính (auto / calibrated) thì tự đổi; quota người dùng tự đặt thì chỉ đề xuất.
import type { Calibration } from "@cl/shared";
import { MIN_QUOTA, QUOTA_BY_MINUTES, addDays, quotaSourceOf, type DailyMinutes, type PathJson } from "./path-builder";
import { latestPath, rebuildWithQuotaStatements } from "./path-store";
import { ITEMS_PER_MINUTE, REVIEW_SHARE } from "./session-planner";

export const CALIBRATION_STEP = 2;
export const MIN_ACTIVE_DAYS = 3;
export const RAISE_ACCURACY = 0.9;
export const LOWER_ACCURACY = 0.75;
export const LOWER_COMPLETION = 0.5;
/** Thứ Hai: ngày chạy hiệu chỉnh (0 = Chủ nhật). */
export const CALIBRATION_WEEKDAY = 1;

export type CalibrationStats = {
  activeDays: number; // số ngày (giờ VN) có ít nhất 1 lượt trả lời trong 7 ngày qua
  answered: number; // lượt trả lời không tính flashcard (flashcard tự chấm)
  correct: number;
  sessions: number; // số phiên hằng ngày trong 7 ngày qua
  completed: number;
  overdue: number; // thẻ recog/listen quá hạn lúc chạy
  reviewBudget: number; // số câu ôn tối đa một ngày theo thời gian học
};

export type CalibrationDecision = {
  decision: Calibration["decision"];
  newQuota: number;
  reasons: string[];
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Hàm thuần: quyết định tăng / giảm / giữ số từ mới / ngày. */
export function decideCalibration(stats: CalibrationStats, current: number, cap: number): CalibrationDecision {
  if (stats.activeDays < MIN_ACTIVE_DAYS) {
    return {
      decision: "skip",
      newQuota: current,
      reasons: [`Tuần qua chỉ học ${stats.activeDays} ngày (cần ≥ ${MIN_ACTIVE_DAYS}) nên chưa đủ dữ liệu để hiệu chỉnh.`],
    };
  }
  const accuracy = stats.answered > 0 ? stats.correct / stats.answered : null;
  const completion = stats.sessions > 0 ? stats.completed / stats.sessions : null;

  const lower: string[] = [];
  if (accuracy !== null && accuracy < LOWER_ACCURACY) lower.push(`tỉ lệ đúng ${pct(accuracy)} (< ${pct(LOWER_ACCURACY)})`);
  if (stats.overdue > 2 * stats.reviewBudget)
    lower.push(`${stats.overdue} thẻ ôn quá hạn (> 2 ngày ôn = ${2 * stats.reviewBudget})`);
  if (completion !== null && completion < LOWER_COMPLETION)
    lower.push(`hoàn thành ${stats.completed}/${stats.sessions} bài (< ${pct(LOWER_COMPLETION)})`);

  const clamp = (n: number) => Math.min(cap, Math.max(MIN_QUOTA, n));
  if (lower.length > 0) {
    const newQuota = clamp(current - CALIBRATION_STEP);
    const why = `Tuần qua: ${lower.join("; ")}.`;
    if (newQuota === current) return { decision: "keep", newQuota, reasons: [why, `Đã ở mức tối thiểu ${MIN_QUOTA} từ/ngày.`] };
    return { decision: "decrease", newQuota, reasons: [why, `Giảm từ ${current} xuống ${newQuota} từ mới/ngày để kịp ôn.`] };
  }
  if (accuracy !== null && accuracy >= RAISE_ACCURACY && stats.overdue < stats.reviewBudget) {
    const newQuota = clamp(current + CALIBRATION_STEP);
    const why = `Tuần qua: tỉ lệ đúng ${pct(accuracy)}, chỉ ${stats.overdue} thẻ ôn quá hạn.`;
    if (newQuota === current) return { decision: "keep", newQuota, reasons: [why, `Đã ở mức tối đa ${cap} từ/ngày theo thời gian học.`] };
    return { decision: "increase", newQuota, reasons: [why, `Tăng từ ${current} lên ${newQuota} từ mới/ngày.`] };
  }
  const parts = [
    accuracy !== null ? `tỉ lệ đúng ${pct(accuracy)}` : null,
    `${stats.overdue} thẻ quá hạn`,
    completion !== null ? `hoàn thành ${stats.completed}/${stats.sessions} bài` : null,
  ].filter(Boolean);
  return { decision: "keep", newQuota: current, reasons: [`Tuần qua: ${parts.join(", ")}. Giữ nguyên tốc độ.`] };
}

/** Giây unix lúc 00:00 (giờ VN) của một ngày YYYY-MM-DD. */
export function vnDayStart(day: string): number {
  return Math.floor(Date.parse(`${day}T00:00:00+07:00`) / 1000);
}

/** Thứ trong tuần (0 = Chủ nhật) của ngày YYYY-MM-DD. */
export function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

export async function collectStats(
  db: D1Database,
  userId: number,
  today: string,
  now: Date,
  dailyMinutes: number,
): Promise<CalibrationStats> {
  const from = vnDayStart(addDays(today, -7));
  const to = vnDayStart(today);
  const fromDay = addDays(today, -7);
  const [att, ses, due] = await db.batch([
    db
      .prepare(
        `SELECT COUNT(DISTINCT date(created_at + 25200, 'unixepoch')) AS days,
                COALESCE(SUM(exercise_type NOT IN ('flashcard', 'grammar')), 0) AS answered,
                COALESCE(SUM(exercise_type NOT IN ('flashcard', 'grammar') AND correct = 1), 0) AS correct
         FROM attempts WHERE user_id = ? AND created_at >= ? AND created_at < ?`,
      )
      .bind(userId, from, to),
    db
      .prepare(
        `SELECT COUNT(*) AS sessions, COALESCE(SUM(status = 'completed'), 0) AS completed
         FROM daily_sessions WHERE user_id = ? AND date >= ? AND date < ?`,
      )
      .bind(userId, fromDay, today),
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM srs_cards WHERE user_id = ? AND skill IN ('recog', 'listen') AND due_at <= ?",
      )
      .bind(userId, Math.floor(now.getTime() / 1000)),
  ]);
  const a = att!.results[0] as { days: number; answered: number; correct: number };
  const s = ses!.results[0] as { sessions: number; completed: number };
  const d = due!.results[0] as { n: number };
  return {
    activeDays: a.days,
    answered: a.answered,
    correct: a.correct,
    sessions: s.sessions,
    completed: s.completed,
    overdue: d.n,
    reviewBudget: Math.floor(dailyMinutes * ITEMS_PER_MINUTE * REVIEW_SHARE),
  };
}

type CalibrationRow = {
  id: number;
  week_start: string;
  old_quota: number;
  new_quota: number;
  decision: Calibration["decision"];
  status: Calibration["status"];
  stats_json: string;
};

export function toCalibration(r: CalibrationRow): Calibration {
  const stats = JSON.parse(r.stats_json) as { reasons?: string[] };
  return {
    id: r.id,
    weekStart: r.week_start,
    oldQuota: r.old_quota,
    newQuota: r.new_quota,
    decision: r.decision,
    status: r.status,
    reasons: stats.reasons ?? [],
  };
}

const CALIBRATION_COLS = "id, week_start, old_quota, new_quota, decision, status, stats_json";

export async function getCalibration(db: D1Database, userId: number, id: number): Promise<Calibration | null> {
  const r = await db
    .prepare(`SELECT ${CALIBRATION_COLS} FROM path_calibrations WHERE id = ? AND user_id = ?`)
    .bind(id, userId)
    .first<CalibrationRow>();
  return r ? toCalibration(r) : null;
}

/** Lần hiệu chỉnh gần nhất trong 8 ngày qua (để Dashboard hiện thông báo / đề xuất). */
export async function recentCalibration(db: D1Database, userId: number, today: string): Promise<Calibration | null> {
  const r = await db
    .prepare(
      `SELECT ${CALIBRATION_COLS} FROM path_calibrations
       WHERE user_id = ? AND week_start >= ? ORDER BY week_start DESC LIMIT 1`,
    )
    .bind(userId, addDays(today, -7))
    .first<CalibrationRow>();
  return r ? toCalibration(r) : null;
}

/**
 * Hiệu chỉnh cho một người dùng trong tuần bắt đầu từ `today`. Idempotent: tuần đã có bản ghi thì bỏ qua.
 * Trả về bản ghi đã tạo, hoặc null nếu bỏ qua (chưa có lộ trình / đã chạy).
 */
export async function calibrateUser(db: D1Database, userId: number, today: string, now = new Date()): Promise<Calibration | null> {
  const exists = await db
    .prepare("SELECT 1 FROM path_calibrations WHERE user_id = ? AND week_start = ?")
    .bind(userId, today)
    .first();
  if (exists) return null;
  const path = await latestPath(db, userId);
  if (!path) return null;

  const pathJson = JSON.parse(path.path_json) as PathJson;
  const cap = QUOTA_BY_MINUTES[path.daily_minutes as DailyMinutes]?.cap ?? pathJson.quota.cap;
  const stats = await collectStats(db, userId, today, now, path.daily_minutes);
  const d = decideCalibration(stats, path.daily_new_quota, cap);
  const changed = d.newQuota !== path.daily_new_quota;
  const userSet = quotaSourceOf(pathJson) === "user";
  const status: Calibration["status"] = !changed ? "none" : userSet ? "proposed" : "applied";
  const reasons =
    status === "proposed"
      ? [...d.reasons, "Bạn đang tự đặt số từ mới/ngày nên hệ thống chỉ đề xuất, chưa đổi."]
      : d.reasons;

  const insert = db
    .prepare(
      `INSERT INTO path_calibrations (user_id, week_start, old_quota, new_quota, decision, status, stats_json, path_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ${status === "applied" ? "(SELECT id FROM learning_paths WHERE user_id = ? ORDER BY version DESC LIMIT 1)" : "NULL"})
       ON CONFLICT (user_id, week_start) DO NOTHING`,
    )
    .bind(
      ...[userId, today, path.daily_new_quota, d.newQuota, d.decision, status, JSON.stringify({ ...stats, reasons })],
      ...(status === "applied" ? [userId] : []),
    );

  if (status === "applied") {
    const stmts = await rebuildWithQuotaStatements(db, userId, d.newQuota, "calibrated");
    if (!stmts) return null;
    await db.batch([...stmts, insert]);
  } else {
    await insert.run();
  }
  const row = await db
    .prepare(`SELECT ${CALIBRATION_COLS} FROM path_calibrations WHERE user_id = ? AND week_start = ?`)
    .bind(userId, today)
    .first<CalibrationRow>();
  return row ? toCalibration(row) : null;
}

/** Chạy hiệu chỉnh cho mọi người đã xong onboarding. Lỗi của một người không chặn người khác. */
export async function runWeeklyCalibration(
  db: D1Database,
  today: string,
  now = new Date(),
): Promise<{ applied: number; proposed: number; unchanged: number; failed: number }> {
  const { results } = await db
    .prepare("SELECT user_id FROM user_progress WHERE placement_done = 1 AND current_path_id IS NOT NULL")
    .all<{ user_id: number }>();
  const out = { applied: 0, proposed: 0, unchanged: 0, failed: 0 };
  for (const u of results) {
    try {
      const c = await calibrateUser(db, u.user_id, today, now);
      if (c?.status === "applied") out.applied++;
      else if (c?.status === "proposed") out.proposed++;
      else out.unchanged++;
    } catch (err) {
      out.failed++;
      console.error(`[cron] calibration lỗi với user ${u.user_id}`, err);
    }
  }
  return out;
}

/** Người dùng chấp nhận / bỏ qua đề xuất. Chấp nhận thì dựng lại lộ trình (quota vẫn coi là người dùng đặt). */
export async function resolveProposal(
  db: D1Database,
  userId: number,
  id: number,
  accept: boolean,
): Promise<Calibration | null> {
  const c = await getCalibration(db, userId, id);
  if (!c || c.status !== "proposed") return null;
  const mark = db
    .prepare(
      `UPDATE path_calibrations SET status = ?, resolved_at = unixepoch(),
         path_id = ${accept ? "(SELECT id FROM learning_paths WHERE user_id = ? ORDER BY version DESC LIMIT 1)" : "path_id"}
       WHERE id = ? AND status = 'proposed'`,
    )
    .bind(...(accept ? ["accepted", userId, id] : ["dismissed", id]));
  if (accept) {
    const stmts = await rebuildWithQuotaStatements(db, userId, c.newQuota, "user");
    if (!stmts) return null;
    await db.batch([...stmts, mark]);
  } else {
    await mark.run();
  }
  return getCalibration(db, userId, id);
}
