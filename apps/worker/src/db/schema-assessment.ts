import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, index, primaryKey } from "drizzle-orm/sqlite-core";
import { users } from "./schema";
import { units } from "./schema-content";

// Giai đoạn 10: kiểm tra cuối Unit, kiểm tra vượt (nhảy cóc), đề thi thử, Unit ôn tập, tự nâng / hạ cấp kỹ năng,
// audio TTS sinh sẵn (R2). PLAN.md mục 6.2, 6.3, 8, 3.

export const ASSESSMENT_KINDS = ["unit", "skip", "mock"] as const;
export const ASSESSMENT_STATUSES = ["in_progress", "completed", "abandoned"] as const;

/**
 * Một lần làm bài kiểm tra. plan_json: danh sách câu (kèm đáp án, chỉ server đọc).
 * sections_json: {vocab|listening|grammar|reading: {correct, total}}. outcome_json: kết quả xử lý sau khi chấm
 * (Unit ôn tập, đề xuất nhảy cóc, kỹ năng đổi cấp, chuỗi lần trượt của từng phần thi).
 */
export const assessments = sqliteTable(
  "assessments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ASSESSMENT_KINDS }).notNull(),
    unitId: integer("unit_id").references(() => units.id),
    level: integer("level").notNull(),
    status: text("status", { enum: ASSESSMENT_STATUSES }).notNull().default("in_progress"),
    planJson: text("plan_json").notNull(),
    total: integer("total").notNull(),
    score: integer("score"),
    sectionsJson: text("sections_json"),
    outcomeJson: text("outcome_json"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    completedAt: integer("completed_at", { mode: "timestamp" }),
    // Xu thưởng khi nộp bài (số câu × 2 × 10, PLAN.md mục 17); 0 khi chưa xong / bỏ / dữ liệu cũ.
    coins: integer("coins").notNull().default(0),
  },
  (t) => [index("assessments_user_kind_idx").on(t.userId, t.kind, t.status)],
);

/** Câu trả lời của một bài kiểm tra: mỗi câu chỉ chấm một lần. Không ghi attempts, không đổi lịch FSRS. */
export const assessmentAnswers = sqliteTable(
  "assessment_answers",
  {
    assessmentId: integer("assessment_id")
      .notNull()
      .references(() => assessments.id, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    correct: integer("correct", { mode: "boolean" }).notNull(),
    answerJson: text("answer_json"),
    timeMs: integer("time_ms"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [primaryKey({ columns: [t.assessmentId, t.idx] })],
);

/** active = đang ôn; passed = đã làm lại bài kiểm tra Unit và đạt; replaced = làm lại vẫn trượt, có Unit ôn tập mới thay. */
export const REVIEW_UNIT_STATUSES = ["active", "passed", "replaced"] as const;

/** Unit ôn tập: chèn sau Unit có bài kiểm tra dưới ngưỡng. word_ids_json: các từ cần ôn. */
export const reviewUnits = sqliteTable(
  "review_units",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    unitId: integer("unit_id")
      .notNull()
      .references(() => units.id),
    assessmentId: integer("assessment_id").references(() => assessments.id, { onDelete: "set null" }),
    wordIdsJson: text("word_ids_json").notNull(),
    status: text("status", { enum: REVIEW_UNIT_STATUSES }).notNull().default("active"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
  },
  (t) => [index("review_units_user_status_idx").on(t.userId, t.status)],
);

/** Lịch sử đổi cấp kỹ năng nghe / ngữ pháp / đọc theo đề thi thử. Cấp hiện tại = dòng mới nhất, chưa có thì cấp khảo sát. */
export const skillLevelChanges = sqliteTable(
  "skill_level_changes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    skill: text("skill", { enum: ["vocab", "listening", "grammar", "reading"] }).notNull(),
    oldLevel: integer("old_level").notNull(),
    newLevel: integer("new_level").notNull(),
    assessmentId: integer("assessment_id").references(() => assessments.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("skill_level_changes_user_idx").on(t.userId, t.skill, t.id)],
);

export const TTS_STATUSES = ["ok", "failed"] as const;

/** Audio TTS đã sinh (Workers AI MeloTTS) và lưu ở R2 theo r2_key. failed: thử lại tối đa vài lần qua các đêm. */
export const ttsAudio = sqliteTable("tts_audio", {
  text: text("text").primaryKey(),
  r2Key: text("r2_key").notNull(),
  status: text("status", { enum: TTS_STATUSES }).notNull(),
  model: text("model"),
  bytes: integer("bytes"),
  attempts: integer("attempts").notNull().default(1),
  error: text("error"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});
