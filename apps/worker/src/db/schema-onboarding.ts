import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { users } from "./schema";
import { placementQuestions, units } from "./schema-content";

// Giai đoạn 5: khảo sát trình độ + lộ trình cá nhân. PLAN.md mục 5, 6, 11.

/** Phần A: câu trả lời khảo sát (JSON theo onboardingSurveySchema ở packages/shared). Mỗi user 1 dòng. */
export const onboardingSurveys = sqliteTable(
  "onboarding_surveys",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    answersJson: text("answers_json").notNull(),
    completedAt: integer("completed_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [uniqueIndex("onboarding_surveys_user_uq").on(t.userId)],
);

/** Phần B: từng câu đã trả lời trong bài kiểm tra thích ứng. Một câu chỉ hỏi 1 lần / user. */
export const placementAttempts = sqliteTable(
  "placement_attempts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    questionId: integer("question_id")
      .notNull()
      .references(() => placementQuestions.id),
    correct: integer("correct", { mode: "boolean" }).notNull(),
    answerJson: text("answer_json"),
    timeMs: integer("time_ms"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex("placement_attempts_user_question_uq").on(t.userId, t.questionId),
    index("placement_attempts_user_idx").on(t.userId, t.id),
  ],
);

/** Kết quả khảo sát. skill_levels_json: {vocab, listening, grammar, reading} -> 0..5. */
export const placementResults = sqliteTable("placement_results", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  overallLevel: integer("overall_level").notNull(), // 0 = chưa biết gì
  skillLevelsJson: text("skill_levels_json").notNull(),
  estKnownWordsJson: text("est_known_words_json").notNull(), // {"1": 250, "2": 80, ...}
  completedAt: integer("completed_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

/** Lộ trình. Mỗi lần dựng lại thì thêm dòng mới với version tăng dần. */
export const learningPaths = sqliteTable(
  "learning_paths",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    startLevel: integer("start_level").notNull(),
    targetLevel: integer("target_level").notNull(),
    targetDate: text("target_date"), // YYYY-MM-DD (giờ VN) hoặc NULL
    dailyNewQuota: integer("daily_new_quota").notNull(),
    dailyMinutes: integer("daily_minutes").notNull(),
    pathJson: text("path_json").notNull(),
    version: integer("version").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [uniqueIndex("learning_paths_user_version_uq").on(t.userId, t.version)],
);

export const userProgress = sqliteTable("user_progress", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  currentPathId: integer("current_path_id").references(() => learningPaths.id, { onDelete: "set null" }),
  currentUnitId: integer("current_unit_id").references(() => units.id),
  placementDone: integer("placement_done", { mode: "boolean" }).notNull().default(false),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});
