// Đọc / ghi lộ trình học (learning_paths, user_progress). Dùng chung cho onboarding (giai đoạn 5)
// và hiệu chỉnh hằng tuần (giai đoạn 8). PLAN.md mục 6.
import { APP_TIMEZONE, type LearningPath, type SurveyAnswers } from "@cl/shared";
import { buildPath, quotaSourceOf, type DailyMinutes, type PathJson, type QuotaSource, type SkillKey, type UnitInfo } from "./path-builder";
import type { SkillLevels } from "./placement";

export function todayVN(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIMEZONE }).format(now);
}

export async function loadSurvey(db: D1Database, userId: number): Promise<SurveyAnswers | null> {
  const row = await db
    .prepare("SELECT answers_json FROM onboarding_surveys WHERE user_id = ?")
    .bind(userId)
    .first<{ answers_json: string }>();
  return row ? (JSON.parse(row.answers_json) as SurveyAnswers) : null;
}

export async function wordsPerLevel(db: D1Database): Promise<Record<number, number>> {
  const { results } = await db
    .prepare("SELECT hsk_level AS level, COUNT(*) AS n FROM words GROUP BY hsk_level")
    .all<{ level: number; n: number }>();
  const out: Record<number, number> = {};
  for (const r of results) out[r.level] = r.n;
  return out;
}

export async function loadUnits(db: D1Database): Promise<UnitInfo[]> {
  const [units, items] = await db.batch([
    db.prepare("SELECT id, code, level, order_no, title FROM units ORDER BY level, order_no"),
    db.prepare("SELECT unit_id, item_type, item_id FROM unit_items ORDER BY unit_id, order_no"),
  ]);
  const map = new Map<number, UnitInfo>();
  for (const u of units!.results as { id: number; code: string; level: number; order_no: number; title: string }[]) {
    map.set(u.id, { id: u.id, code: u.code, level: u.level, orderNo: u.order_no, title: u.title, wordIds: [], grammarCount: 0 });
  }
  for (const it of items!.results as { unit_id: number; item_type: string; item_id: number }[]) {
    const u = map.get(it.unit_id);
    if (!u) continue;
    if (it.item_type === "word") u.wordIds.push(it.item_id);
    else u.grammarCount++;
  }
  return [...map.values()];
}

export async function knownWordIds(db: D1Database, userId: number): Promise<Set<number>> {
  const { results } = await db
    .prepare(
      `SELECT item_id FROM user_items
       WHERE user_id = ? AND item_type = 'word' AND status IN ('known', 'probably_known', 'mastered')`,
    )
    .bind(userId)
    .all<{ item_id: number }>();
  return new Set(results.map((r) => r.item_id));
}

export type PathRow = {
  id: number;
  version: number;
  start_level: number;
  target_level: number;
  target_date: string | null;
  daily_new_quota: number;
  daily_minutes: number;
  path_json: string;
};

export async function latestPath(db: D1Database, userId: number): Promise<PathRow | null> {
  return db
    .prepare(
      `SELECT id, version, start_level, target_level, target_date, daily_new_quota, daily_minutes, path_json
       FROM learning_paths WHERE user_id = ? ORDER BY version DESC LIMIT 1`,
    )
    .bind(userId)
    .first<PathRow>();
}

export function toLearningPath(r: PathRow): LearningPath {
  const p = JSON.parse(r.path_json) as PathJson;
  return {
    id: r.id,
    version: r.version,
    startLevel: r.start_level,
    targetLevel: r.target_level,
    targetDate: r.target_date,
    dailyMinutes: r.daily_minutes,
    dailyNewQuota: r.daily_new_quota,
    units: p.units,
    skillWeights: p.skillWeights,
    quota: { ...p.quota, source: quotaSourceOf(p) },
    totalNewWords: p.totalNewWords,
    estFinishDate: p.estFinishDate,
  };
}

// ---------- Ghi lộ trình ----------

export type PathParams = {
  overallLevel: number;
  skillLevels: SkillLevels;
  weakSkill: SkillKey | null;
  targetLevel: number;
  targetDate: string | null;
  dailyMinutes: DailyMinutes;
  dailyNewQuota?: number | null;
  /** Nguồn của dailyNewQuota khi có: người dùng tự đặt (mặc định) hay hệ thống hiệu chỉnh. */
  quotaSource?: QuotaSource;
};

/** Dựng lộ trình và trả các câu lệnh ghi learning_paths (phiên bản kế tiếp), user_progress, users. */
export async function pathStatements(
  db: D1Database,
  userId: number,
  params: PathParams,
  known: Set<number>,
): Promise<D1PreparedStatement[]> {
  const [units, last] = await Promise.all([loadUnits(db), latestPath(db, userId)]);
  const built = buildPath({ ...params, units, knownWordIds: known, today: todayVN() });
  const version = (last?.version ?? 0) + 1;
  const firstUnit = built.path.units[0]?.unitId ?? null;
  return [
    db
      .prepare(
        `INSERT INTO learning_paths (user_id, start_level, target_level, target_date, daily_new_quota, daily_minutes, path_json, version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        userId,
        built.startLevel,
        built.targetLevel,
        params.targetDate,
        built.dailyNewQuota,
        params.dailyMinutes,
        JSON.stringify(built.path),
        version,
      ),
    db
      .prepare(
        `INSERT INTO user_progress (user_id, current_path_id, current_unit_id, placement_done, updated_at)
         VALUES (?, (SELECT id FROM learning_paths WHERE user_id = ? AND version = ?), ?, 1, unixepoch())
         ON CONFLICT (user_id) DO UPDATE SET
           current_path_id = excluded.current_path_id,
           current_unit_id = excluded.current_unit_id,
           placement_done = 1,
           updated_at = excluded.updated_at`,
      )
      .bind(userId, userId, version, firstUnit),
    db
      .prepare("UPDATE users SET daily_new_quota = ?, daily_minutes = ? WHERE id = ?")
      .bind(built.dailyNewQuota, params.dailyMinutes, userId),
  ];
}

/**
 * Tham số dựng lại lộ trình hiện tại (giữ mục tiêu, ngày thi, thời gian học) với số từ mới / ngày mới.
 * Dùng cho hiệu chỉnh hằng tuần (giai đoạn 8). null nếu chưa xong onboarding.
 */
export async function rebuildWithQuotaStatements(
  db: D1Database,
  userId: number,
  quota: number,
  source: QuotaSource,
): Promise<D1PreparedStatement[] | null> {
  const [res, survey, last] = await Promise.all([
    db
      .prepare("SELECT overall_level, skill_levels_json FROM placement_results WHERE user_id = ?")
      .bind(userId)
      .first<{ overall_level: number; skill_levels_json: string }>(),
    loadSurvey(db, userId),
    latestPath(db, userId),
  ]);
  if (!res || !survey || !last) return null;
  const params: PathParams = {
    overallLevel: res.overall_level,
    skillLevels: JSON.parse(res.skill_levels_json) as SkillLevels,
    weakSkill: survey.weakSkill,
    targetLevel: last.target_level,
    targetDate: last.target_date,
    dailyMinutes: last.daily_minutes as DailyMinutes,
    dailyNewQuota: quota,
    quotaSource: source,
  };
  return pathStatements(db, userId, params, await knownWordIds(db, userId));
}
