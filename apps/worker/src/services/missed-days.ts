// Đếm số ngày liền chưa xong bài hằng ngày, dùng cho app Android theo dõi (PLAN.md mục 9.4).
import { APP_TIMEZONE } from "@cl/shared";

export function todayVN(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIMEZONE }).format(now);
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

/** Từ ngày thứ ngần này liên tục không hoàn thành bài (gồm hôm nay), app theo dõi gửi thêm tin cảnh báo. */
export const INACTIVE_ALERT_DAYS = 7;
