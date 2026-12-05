// Giai đoạn 5: onboarding — khảo sát phần A, bài kiểm tra thích ứng phần B, kết quả, lộ trình. PLAN.md mục 5–6.
import { Hono } from "hono";
import {
  APP_TIMEZONE,
  pathAdjustRequestSchema,
  placementAnswerRequestSchema,
  surveyRequestSchema,
  type LearningPath,
  type OnboardingResult,
  type OnboardingStatus,
  type PlacementAnswerResponse,
  type PlacementNextResponse,
  type SurveyAnswers,
} from "@cl/shared";
import type { AppEnv } from "../app";
import { apiError, parseBody } from "../lib/http";
import { requireAuth, type AuthVars } from "../middleware/auth";
import { buildPath, type DailyMinutes, type PathJson, type SkillKey, type UnitInfo } from "../services/path-builder";
import {
  KNOWN_STABILITY,
  PROBABLY_STABILITY,
  TOTAL_QUESTIONS,
  currentLevels,
  estimateKnownWords,
  gradeQuestion,
  knownDue,
  nextSkill,
  pickQuestion,
  scoreSkills,
  seedStatements,
  seededCard,
  spreadDue,
  targetWordOf,
  toPublicQuestion,
  type AnsweredRow,
  type PlacementSkill,
  type QuestionRow,
  type SeedRow,
  type SkillLevels,
} from "../services/placement";

export const onboardingRoutes = new Hono<AppEnv & { Variables: AuthVars }>();
onboardingRoutes.use("*", requireAuth);

const LEVELS = [1, 2, 3, 4, 5] as const;
const ZERO_SKILLS: SkillLevels = { vocab: 0, listening: 0, grammar: 0, reading: 0 };

function todayVN(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIMEZONE }).format(now);
}

// ---------- Nạp dữ liệu ----------

async function loadSurvey(db: D1Database, userId: number): Promise<SurveyAnswers | null> {
  const row = await db
    .prepare("SELECT answers_json FROM onboarding_surveys WHERE user_id = ?")
    .bind(userId)
    .first<{ answers_json: string }>();
  return row ? (JSON.parse(row.answers_json) as SurveyAnswers) : null;
}

async function placementDone(db: D1Database, userId: number): Promise<boolean> {
  const row = await db
    .prepare("SELECT placement_done FROM user_progress WHERE user_id = ?")
    .bind(userId)
    .first<{ placement_done: number }>();
  return !!row?.placement_done;
}

async function loadAnswered(db: D1Database, userId: number): Promise<AnsweredRow[]> {
  const { results } = await db
    .prepare(
      `SELECT a.question_id, q.level, q.skill, a.correct
       FROM placement_attempts a JOIN placement_questions q ON q.id = a.question_id
       WHERE a.user_id = ? ORDER BY a.id`,
    )
    .bind(userId)
    .all<AnsweredRow>();
  return results;
}

async function loadPool(db: D1Database): Promise<QuestionRow[]> {
  const { results } = await db
    .prepare("SELECT id, code, level, skill, type, payload_json, difficulty FROM placement_questions")
    .all<QuestionRow>();
  return results;
}

/** Câu tiếp theo của bài kiểm tra; null = đã xong (đủ quota hoặc hết câu). */
function nextQuestion(pool: QuestionRow[], answered: AnsweredRow[], selfLevel: number): QuestionRow | null {
  const levels = currentLevels(selfLevel, answered);
  const answeredIds = new Set(answered.map((a) => a.question_id));
  const exhausted = new Set<PlacementSkill>();
  for (;;) {
    const skill = nextSkill(answered, exhausted);
    if (!skill) return null;
    const q = pickQuestion(pool, answeredIds, skill, levels[skill]);
    if (q) return q;
    exhausted.add(skill);
  }
}

/** Tổng số câu dự kiến: quota, trừ khi ngân hàng không đủ. */
function plannedTotal(pool: QuestionRow[]): number {
  return Math.min(TOTAL_QUESTIONS, pool.length);
}

async function wordsPerLevel(db: D1Database): Promise<Record<number, number>> {
  const { results } = await db
    .prepare("SELECT hsk_level AS level, COUNT(*) AS n FROM words GROUP BY hsk_level")
    .all<{ level: number; n: number }>();
  const out: Record<number, number> = {};
  for (const r of results) out[r.level] = r.n;
  return out;
}

async function loadUnits(db: D1Database): Promise<UnitInfo[]> {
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

async function knownWordIds(db: D1Database, userId: number): Promise<Set<number>> {
  const { results } = await db
    .prepare(
      `SELECT item_id FROM user_items
       WHERE user_id = ? AND item_type = 'word' AND status IN ('known', 'probably_known', 'mastered')`,
    )
    .bind(userId)
    .all<{ item_id: number }>();
  return new Set(results.map((r) => r.item_id));
}

type PathRow = {
  id: number;
  version: number;
  start_level: number;
  target_level: number;
  target_date: string | null;
  daily_new_quota: number;
  daily_minutes: number;
  path_json: string;
};

async function latestPath(db: D1Database, userId: number): Promise<PathRow | null> {
  return db
    .prepare(
      `SELECT id, version, start_level, target_level, target_date, daily_new_quota, daily_minutes, path_json
       FROM learning_paths WHERE user_id = ? ORDER BY version DESC LIMIT 1`,
    )
    .bind(userId)
    .first<PathRow>();
}

function toLearningPath(r: PathRow): LearningPath {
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
    quota: p.quota,
    totalNewWords: p.totalNewWords,
    estFinishDate: p.estFinishDate,
  };
}

// ---------- Ghi lộ trình ----------

type PathParams = {
  overallLevel: number;
  skillLevels: SkillLevels;
  weakSkill: SkillKey | null;
  targetLevel: number;
  targetDate: string | null;
  dailyMinutes: DailyMinutes;
  dailyNewQuota?: number | null;
};

/** Dựng lộ trình và trả các câu lệnh ghi learning_paths (phiên bản kế tiếp), user_progress, users. */
async function pathStatements(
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

function surveyPathParams(s: SurveyAnswers, overallLevel: number, skillLevels: SkillLevels): PathParams {
  return {
    overallLevel,
    skillLevels,
    weakSkill: s.weakSkill,
    targetLevel: s.targetLevel,
    targetDate: s.examDate ?? null,
    dailyMinutes: s.dailyMinutes as DailyMinutes,
  };
}

// ---------- Routes ----------

onboardingRoutes.get("/status", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const [survey, done, path] = await Promise.all([
    loadSurvey(db, user.id),
    placementDone(db, user.id),
    latestPath(db, user.id),
  ]);
  const body: OnboardingStatus = { surveyDone: !!survey, placementDone: done, hasPath: !!path };
  return c.json(body);
});

onboardingRoutes.post("/survey", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const r = await parseBody(c.req.raw, surveyRequestSchema);
  if (!r.ok) return c.json(r.body, r.status);
  if (await placementDone(db, user.id)) return c.json(apiError("conflict", "Đã hoàn thành khảo sát"), 409);

  const s = r.data;
  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO onboarding_surveys (user_id, answers_json, completed_at) VALUES (?, ?, unixepoch())
         ON CONFLICT (user_id) DO UPDATE SET answers_json = excluded.answers_json, completed_at = excluded.completed_at`,
      )
      .bind(user.id, JSON.stringify(s)),
  ];

  // "Chưa biết gì": bỏ qua phần B, bắt đầu từ HSK 1.
  if (s.selfLevel === 0) {
    const est = Object.fromEntries(LEVELS.map((l) => [String(l), 0]));
    stmts.push(
      db
        .prepare(
          `INSERT INTO placement_results (user_id, overall_level, skill_levels_json, est_known_words_json, completed_at)
           VALUES (?, 0, ?, ?, unixepoch())`,
        )
        .bind(user.id, JSON.stringify(ZERO_SKILLS), JSON.stringify(est)),
      ...(await pathStatements(db, user.id, surveyPathParams(s, 0, ZERO_SKILLS), new Set())),
    );
  }
  await db.batch(stmts);
  return c.json({ ok: true, skippedPlacement: s.selfLevel === 0 });
});

onboardingRoutes.get("/placement/next", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const survey = await loadSurvey(db, user.id);
  if (!survey) return c.json(apiError("conflict", "Chưa làm phần hỏi đáp"), 409);
  if (await placementDone(db, user.id)) return c.json(apiError("conflict", "Đã hoàn thành khảo sát"), 409);

  const [pool, answered] = await Promise.all([loadPool(db), loadAnswered(db, user.id)]);
  const q = nextQuestion(pool, answered, survey.selfLevel);
  const progress = { answered: answered.length, total: q ? plannedTotal(pool) : answered.length };
  const body: PlacementNextResponse = q
    ? { done: false, question: toPublicQuestion(q), progress }
    : { done: true, progress };
  return c.json(body);
});

onboardingRoutes.post("/placement/answer", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const r = await parseBody(c.req.raw, placementAnswerRequestSchema);
  if (!r.ok) return c.json(r.body, r.status);
  const survey = await loadSurvey(db, user.id);
  if (!survey) return c.json(apiError("conflict", "Chưa làm phần hỏi đáp"), 409);
  if (await placementDone(db, user.id)) return c.json(apiError("conflict", "Đã hoàn thành khảo sát"), 409);

  const q = await db
    .prepare("SELECT id, code, level, skill, type, payload_json, difficulty FROM placement_questions WHERE id = ?")
    .bind(r.data.questionId)
    .first<QuestionRow>();
  if (!q) return c.json(apiError("not_found", "Không tìm thấy câu hỏi"), 404);

  const answer =
    "chosenId" in r.data
      ? { chosenId: r.data.chosenId }
      : "tokens" in r.data
        ? { tokens: r.data.tokens }
        : { skipped: true as const };
  const g = gradeQuestion(q, answer);
  const ins = await db
    .prepare(
      `INSERT OR IGNORE INTO placement_attempts (user_id, question_id, correct, answer_json, time_ms)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(user.id, q.id, g.correct ? 1 : 0, JSON.stringify(answer), r.data.timeMs ?? null)
    .run();
  if (!ins.meta.changes) return c.json(apiError("conflict", "Câu này đã được trả lời"), 409);

  const [pool, answered] = await Promise.all([loadPool(db), loadAnswered(db, user.id)]);
  const more = nextQuestion(pool, answered, survey.selfLevel) !== null;
  const body: PlacementAnswerResponse = {
    ...g,
    progress: { answered: answered.length, total: more ? plannedTotal(pool) : answered.length },
  };
  return c.json(body);
});

onboardingRoutes.post("/placement/finish", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const survey = await loadSurvey(db, user.id);
  if (!survey) return c.json(apiError("conflict", "Chưa làm phần hỏi đáp"), 409);
  if (await placementDone(db, user.id)) return c.json(apiError("conflict", "Đã hoàn thành khảo sát"), 409);

  const [pool, answered] = await Promise.all([loadPool(db), loadAnswered(db, user.id)]);
  if (nextQuestion(pool, answered, survey.selfLevel) !== null) {
    return c.json(apiError("conflict", "Chưa làm xong bài kiểm tra"), 409);
  }

  const { skills, overall } = scoreSkills(answered);
  const perLevel = await wordsPerLevel(db);
  const vocabAnswers = answered.filter((a) => a.skill === "vocab");
  const est = estimateKnownWords(vocabAnswers, skills.vocab, perLevel);

  // 1. Từ mục tiêu của câu từ vựng trả lời đúng ⇒ known.
  const byId = new Map(pool.map((q) => [q.id, q]));
  const hanziKnown = [
    ...new Set(
      vocabAnswers
        .filter((a) => a.correct)
        .map((a) => targetWordOf(byId.get(a.question_id)!))
        .filter((h): h is string => !!h),
    ),
  ];
  const knownRows = hanziKnown.length
    ? (
        await db
          .prepare(`SELECT id, hsk_level FROM words WHERE hanzi IN (${hanziKnown.map(() => "?").join(", ")})`)
          .bind(...hanziKnown)
          .all<{ id: number; hsk_level: number }>()
      ).results
    : [];
  const now = new Date();
  const seed: SeedRow[] = knownRows.map((w) => ({
    wordId: w.id,
    status: "known",
    card: seededCard(now, KNOWN_STABILITY, knownDue(now)),
  }));
  const known = new Set(knownRows.map((w) => w.id));

  // 2. Theo ước tính từng cấp: các từ tần suất cao nhất còn lại ⇒ probably_known.
  const probableQueries = LEVELS.map((l) => {
    const want = (est[String(l)] ?? 0) - knownRows.filter((w) => w.hsk_level === l).length;
    return want > 0
      ? db
          .prepare(
            `SELECT id FROM words WHERE hsk_level = ?
             ORDER BY frequency IS NULL, frequency, id LIMIT ?`,
          )
          .bind(l, want + known.size)
      : null;
  });
  const active = probableQueries.filter((q): q is D1PreparedStatement => q !== null);
  const probableResults = active.length ? await db.batch<{ id: number }>(active) : [];
  let ri = 0;
  for (const [i, l] of LEVELS.entries()) {
    if (!probableQueries[i]) continue;
    const want = (est[String(l)] ?? 0) - knownRows.filter((w) => w.hsk_level === l).length;
    const ids = probableResults[ri++]!.results.map((r) => r.id).filter((id) => !known.has(id)).slice(0, want);
    ids.forEach((id, k) => {
      seed.push({ wordId: id, status: "probably_known", card: seededCard(now, PROBABLY_STABILITY, spreadDue(now, k, ids.length)) });
    });
  }
  const knownForPath = new Set(seed.map((r) => r.wordId));

  await db.batch([
    ...seedStatements(db, user.id, seed, now),
    db
      .prepare(
        `INSERT INTO placement_results (user_id, overall_level, skill_levels_json, est_known_words_json, completed_at)
         VALUES (?, ?, ?, ?, unixepoch())`,
      )
      .bind(user.id, overall, JSON.stringify(skills), JSON.stringify(est)),
    ...(await pathStatements(db, user.id, surveyPathParams(survey, overall, skills), knownForPath)),
  ]);
  return c.json({ ok: true });
});

onboardingRoutes.get("/result", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const [res, path, survey, perLevel] = await Promise.all([
    db
      .prepare("SELECT overall_level, skill_levels_json, est_known_words_json FROM placement_results WHERE user_id = ?")
      .bind(user.id)
      .first<{ overall_level: number; skill_levels_json: string; est_known_words_json: string }>(),
    latestPath(db, user.id),
    loadSurvey(db, user.id),
    wordsPerLevel(db),
  ]);
  if (!res || !path) return c.json(apiError("not_found", "Chưa có kết quả khảo sát"), 404);
  const body: OnboardingResult = {
    overallLevel: res.overall_level,
    skillLevels: JSON.parse(res.skill_levels_json),
    estKnownWords: JSON.parse(res.est_known_words_json),
    wordsPerLevel: Object.fromEntries(LEVELS.map((l) => [String(l), perLevel[l] ?? 0])),
    skippedPlacement: survey?.selfLevel === 0,
    path: toLearningPath(path),
  };
  return c.json(body);
});

onboardingRoutes.post("/path", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const r = await parseBody(c.req.raw, pathAdjustRequestSchema);
  if (!r.ok) return c.json(r.body, r.status);
  const [res, survey] = await Promise.all([
    db
      .prepare("SELECT overall_level, skill_levels_json FROM placement_results WHERE user_id = ?")
      .bind(user.id)
      .first<{ overall_level: number; skill_levels_json: string }>(),
    loadSurvey(db, user.id),
  ]);
  if (!res || !survey) return c.json(apiError("conflict", "Chưa hoàn thành khảo sát"), 409);

  const params: PathParams = {
    overallLevel: res.overall_level,
    skillLevels: JSON.parse(res.skill_levels_json),
    weakSkill: survey.weakSkill,
    targetLevel: r.data.targetLevel,
    targetDate: r.data.targetDate,
    dailyMinutes: r.data.dailyMinutes as DailyMinutes,
    dailyNewQuota: r.data.dailyNewQuota ?? null,
  };
  await db.batch(await pathStatements(db, user.id, params, await knownWordIds(db, user.id)));
  const path = await latestPath(db, user.id);
  return c.json(toLearningPath(path!));
});
