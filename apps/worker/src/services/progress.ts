// Giai đoạn 8: số liệu Dashboard tiến độ. PLAN.md mục 8.
import { HSK_LEVELS, ACCURACY_TYPES, SKILL_KEYS, type ProgressResponse } from "@cl/shared";
import { recentCalibration, vnDayStart, weekdayOf } from "./calibration";
import { notifyIssue } from "./notify";
import { addDays, daysBetween, type PathJson } from "./path-builder";
import { currentSkillLevels, ensureFullPath, latestPath, todayVN } from "./path-store";
import { mockHistory } from "./assessment";
import type { SkillLevels } from "./placement";

export const HEATMAP_WEEKS = 20;
/** Từ vựng đạt cấp L khi đã biết ≥ 80% số từ cộng dồn của cấp 1..L. */
export const VOCAB_LEVEL_RATIO = 0.8;
/** Tốc độ thực tế tính trên 14 ngày gần nhất (cần ≥ 3 ngày dữ liệu). */
export const RATE_WINDOW_DAYS = 14;

/** Dạng bài đại diện cho từng kỹ năng (độ chính xác 30 ngày). Từ vựng tính chung với đọc. */
const SKILL_TYPES: Record<(typeof SKILL_KEYS)[number], string[]> = {
  vocab: ["mcq", "fill_blank"],
  listening: ["listening"],
  grammar: ["reorder"],
  reading: ["mcq", "fill_blank"],
};

/** Chuỗi ngày hoàn thành. Hôm nay chưa xong thì chưa tính là đứt chuỗi. */
export function computeStreak(completedDates: Set<string>, today: string): { current: number; longest: number; todayDone: boolean } {
  const todayDone = completedDates.has(today);
  let current = 0;
  for (let d = todayDone ? today : addDays(today, -1); completedDates.has(d); d = addDays(d, -1)) current++;
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of [...completedDates].sort()) {
    run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  return { current, longest, todayDone };
}

/** Cấp từ vựng hiện tại từ số từ đã biết theo cấp. */
export function vocabLevel(known: Record<number, number>, total: Record<number, number>): number {
  let level = 0;
  let k = 0;
  let t = 0;
  for (const l of HSK_LEVELS) {
    k += known[l] ?? 0;
    t += total[l] ?? 0;
    if (t > 0 && k / t >= VOCAB_LEVEL_RATIO) level = l;
    else break;
  }
  return level;
}

export async function buildProgress(db: D1Database, userId: number, now = new Date()): Promise<ProgressResponse | null> {
  const today = todayVN(now);
  const nowSec = Math.floor(now.getTime() / 1000);
  await ensureFullPath(db, userId);
  const path = await latestPath(db, userId);
  if (!path) return null;
  const pathJson = JSON.parse(path.path_json) as PathJson;

  // Heatmap bắt đầu từ thứ Hai.
  const back = (weekdayOf(today) + 6) % 7;
  const heatStart = addDays(today, -(HEATMAP_WEEKS - 1) * 7 - back);
  const d7 = nowSec - 7 * 86400;
  const d30 = nowSec - 30 * 86400;
  const tomorrowEnd = vnDayStart(addDays(today, 2));

  const [sessions, activeDays, items, totals, acc, reviews, placement, progress, newCards] = await db.batch([
    db.prepare("SELECT date FROM daily_sessions WHERE user_id = ? AND status = 'completed'").bind(userId),
    db
      .prepare(
        `SELECT DISTINCT date(created_at + 25200, 'unixepoch') AS d FROM attempts
         WHERE user_id = ? AND created_at >= ?`,
      )
      .bind(userId, vnDayStart(heatStart)),
    db
      .prepare(
        `SELECT w.hsk_level AS level, ui.status, COUNT(*) AS n
         FROM user_items ui JOIN words w ON w.id = ui.item_id
         WHERE ui.user_id = ? AND ui.item_type = 'word' AND ui.status != 'new'
         GROUP BY w.hsk_level, ui.status`,
      )
      .bind(userId),
    db.prepare("SELECT hsk_level AS level, COUNT(*) AS n FROM words GROUP BY hsk_level"),
    db
      .prepare(
        `SELECT exercise_type AS type, created_at >= ? AS recent, COUNT(*) AS answered, SUM(correct) AS correct
         FROM attempts WHERE user_id = ? AND created_at >= ? AND exercise_type NOT IN ('flashcard', 'grammar')
         GROUP BY exercise_type, recent`,
      )
      .bind(d7, userId, d30),
    db
      .prepare(
        `SELECT COALESCE(SUM(due_at <= ?), 0) AS overdue, COALESCE(SUM(due_at < ?), 0) AS tomorrow
         FROM srs_cards WHERE user_id = ? AND skill IN ('recog', 'listen')`,
      )
      .bind(nowSec, tomorrowEnd, userId),
    db.prepare("SELECT skill_levels_json, completed_at FROM placement_results WHERE user_id = ?").bind(userId),
    db.prepare("SELECT current_unit_id FROM user_progress WHERE user_id = ?").bind(userId),
    // Từ mới thực sự học: thẻ recog tạo sau khảo sát (thẻ khảo sát gieo sẵn tạo cùng lúc với kết quả)
    // và đã có lượt trả lời (bỏ thẻ của từ người học tự đánh dấu "đã học" ở trang Luyện tập).
    db
      .prepare(
        `SELECT COUNT(*) AS n, MIN(created_at) AS first FROM srs_cards
         WHERE user_id = ? AND skill = 'recog' AND created_at >= ?
           AND created_at > COALESCE((SELECT completed_at FROM placement_results WHERE user_id = ?), 0) + 60
           AND EXISTS (SELECT 1 FROM attempts a WHERE a.srs_card_id = srs_cards.id)`,
      )
      .bind(userId, nowSec - RATE_WINDOW_DAYS * 86400, userId),
  ]);

  // Chuỗi + heatmap
  const completed = new Set((sessions!.results as { date: string }[]).map((r) => r.date));
  const active = new Set((activeDays!.results as { d: string }[]).map((r) => r.d));
  const heatmap: ProgressResponse["heatmap"] = [];
  for (let d = heatStart; d <= today; d = addDays(d, 1)) {
    heatmap.push({ date: d, status: completed.has(d) ? "completed" : active.has(d) ? "partial" : "none" });
  }

  // Tiến độ theo cấp
  const total: Record<number, number> = {};
  for (const r of totals!.results as { level: number; n: number }[]) total[r.level] = r.n;
  const per: Record<number, { learning: number; known: number; mastered: number }> = {};
  for (const l of HSK_LEVELS) per[l] = { learning: 0, known: 0, mastered: 0 };
  for (const r of items!.results as { level: number; status: string; n: number }[]) {
    const p = per[r.level];
    if (!p) continue;
    if (r.status === "mastered") p.mastered += r.n;
    else if (r.status === "known" || r.status === "probably_known") p.known += r.n;
    else p.learning += r.n;
  }
  const levels = HSK_LEVELS.map((l) => ({ level: l, total: total[l] ?? 0, ...per[l]! }));

  // Độ chính xác
  const accMap = new Map<string, { d7: { answered: number; correct: number }; d30: { answered: number; correct: number } }>();
  for (const t of ACCURACY_TYPES) accMap.set(t, { d7: { answered: 0, correct: 0 }, d30: { answered: 0, correct: 0 } });
  for (const r of acc!.results as { type: string; recent: number; answered: number; correct: number }[]) {
    const e = accMap.get(r.type);
    if (!e) continue;
    e.d30.answered += r.answered;
    e.d30.correct += r.correct ?? 0;
    if (r.recent) {
      e.d7.answered += r.answered;
      e.d7.correct += r.correct ?? 0;
    }
  }
  const accuracy = ACCURACY_TYPES.map((type) => ({ type, ...accMap.get(type)! }));

  // Trình độ theo kỹ năng
  const pl = placement!.results[0] as { skill_levels_json: string } | undefined;
  const placementLevels = pl ? (JSON.parse(pl.skill_levels_json) as SkillLevels) : { vocab: 0, listening: 0, grammar: 0, reading: 0 };
  // Nghe / ngữ pháp / đọc: cấp khảo sát, nâng / hạ theo đề thi thử (giai đoạn 10).
  const [nowLevels, mocks, changed] = await Promise.all([
    currentSkillLevels(db, userId, placementLevels),
    mockHistory(db, userId),
    db
      .prepare("SELECT DISTINCT skill FROM skill_level_changes WHERE user_id = ?")
      .bind(userId)
      .all<{ skill: string }>()
      .then((r) => new Set(r.results.map((x) => x.skill))),
  ]);
  const knownByLevel: Record<number, number> = {};
  for (const l of levels) knownByLevel[l.level] = l.known + l.mastered;
  const vocabNow = vocabLevel(knownByLevel, total);
  const skills = SKILL_KEYS.map((skill) => {
    const a = { answered: 0, correct: 0 };
    for (const t of SKILL_TYPES[skill]) {
      const e = accMap.get(t);
      if (e) {
        a.answered += e.d30.answered;
        a.correct += e.d30.correct;
      }
    }
    const placementLevel = placementLevels[skill] ?? 0;
    return {
      skill,
      placement: placementLevel,
      current: skill === "vocab" ? vocabNow : nowLevels[skill],
      recalculated: skill === "vocab" || changed.has(skill),
      accuracy30: a,
    };
  });

  // Tiến độ đến mục tiêu
  const targetLevel = path.target_level;
  let totalWords = 0;
  let learnedWords = 0;
  for (const l of levels) {
    if (l.level > targetLevel) continue;
    totalWords += l.total;
    learnedWords += l.learning + l.known + l.mastered;
  }
  const remaining = Math.max(0, totalWords - learnedWords);
  const nc = newCards!.results[0] as { n: number; first: number | null };
  const rateDays = nc.first ? Math.min(RATE_WINDOW_DAYS, Math.max(1, Math.ceil((nowSec - nc.first) / 86400))) : 0;
  const useActual = nc.n > 0 && rateDays >= 3;
  const ratePerDay = useActual ? Math.round((nc.n / rateDays) * 10) / 10 : path.daily_new_quota;
  const estDate = addDays(today, ratePerDay > 0 ? Math.ceil(remaining / ratePerDay) : 0);

  // Unit hiện tại
  const unitId = (progress!.results[0] as { current_unit_id: number | null } | undefined)?.current_unit_id ?? null;
  const idx = pathJson.units.findIndex((u) => u.unitId === unitId);
  const unit = idx >= 0 ? pathJson.units[idx]! : null;

  const rv = reviews!.results[0] as { overdue: number; tomorrow: number };

  return {
    today,
    streak: computeStreak(completed, today),
    heatmap,
    skills,
    levels,
    target: {
      level: targetLevel,
      totalWords,
      learnedWords,
      remaining,
      ratePerDay,
      rateSource: useActual ? "actual" : "quota",
      estDate,
      targetDate: path.target_date,
      diffDays: path.target_date ? daysBetween(path.target_date, estDate) : null,
    },
    currentUnit: unit
      ? { code: unit.code, title: unit.title, level: unit.level, index: idx + 1, total: pathJson.units.length }
      : null,
    accuracy,
    reviews: { overdue: rv.overdue, tomorrow: rv.tomorrow },
    calibration: await recentCalibration(db, userId, today),
    notifyIssue: await notifyIssue(db, userId, now),
    mockTests: mocks,
  };
}
