import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, index, uniqueIndex, primaryKey } from "drizzle-orm/sqlite-core";
import { users } from "./schema";

// Giai đoạn 4: SRS (FSRS), trạng thái từng mục học, lịch sử trả lời. PLAN.md mục 7 và 11.

/** Loại mục học. Giai đoạn 4 chỉ có "word"; "grammar" thêm khi có dữ liệu ngữ pháp. */
export const ITEM_TYPES = ["word", "grammar"] as const;
/** Kỹ năng của một thẻ SRS: nhận diện chữ, nghe, nhớ lại (pinyin/chữ), ngữ pháp. */
export const SRS_SKILLS = ["recog", "listen", "recall", "grammar"] as const;

export const srsCards = sqliteTable(
  "srs_cards",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemType: text("item_type", { enum: ITEM_TYPES }).notNull(),
    itemId: integer("item_id").notNull(),
    skill: text("skill", { enum: SRS_SKILLS }).notNull(),
    // Trạng thái thẻ ts-fsrs (Card) dạng JSON, ngày lưu ISO.
    fsrsStateJson: text("fsrs_state_json").notNull(),
    dueAt: integer("due_at", { mode: "timestamp" }).notNull(),
    lastReviewAt: integer("last_review_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex("srs_cards_user_item_skill_uq").on(t.userId, t.itemType, t.itemId, t.skill),
    index("srs_cards_user_skill_due_idx").on(t.userId, t.skill, t.dueAt),
  ],
);

/** probably_known: suy ra từ khảo sát (giai đoạn 5), cần kiểm tra lại nhanh trong vài tuần đầu. */
export const USER_ITEM_STATUSES = ["new", "learning", "probably_known", "known", "mastered"] as const;

export const userItems = sqliteTable(
  "user_items",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemType: text("item_type", { enum: ITEM_TYPES }).notNull(),
    itemId: integer("item_id").notNull(),
    status: text("status", { enum: USER_ITEM_STATUSES }).notNull().default("new"),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemType, t.itemId] })],
);

/** "grammar" = đã đọc thẻ giới thiệu điểm ngữ pháp mới (item_type "grammar"). */
export const EXERCISE_TYPES = ["flashcard", "mcq", "listening", "reorder", "fill_blank", "grammar"] as const;

export const attempts = sqliteTable(
  "attempts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // session_id: giai đoạn 6 (daily_sessions); question_id: giai đoạn 7 (question_bank).
    sessionId: integer("session_id"),
    questionId: integer("question_id"),
    srsCardId: integer("srs_card_id").references(() => srsCards.id, { onDelete: "set null" }),
    exerciseType: text("exercise_type", { enum: EXERCISE_TYPES }).notNull(),
    itemType: text("item_type").notNull(), // "word" | "question" (câu trong question_bank); dữ liệu cũ có "sample_sentence"
    itemId: integer("item_id").notNull(),
    correct: integer("correct", { mode: "boolean" }).notNull(),
    rating: integer("rating"), // FSRS grade 1–4 đã áp dụng; NULL nếu không cập nhật SRS
    answerJson: text("answer_json"),
    timeMs: integer("time_ms"),
    // Xu nhận được từ lượt này (chỉ ở trang Luyện tập, PLAN.md mục 17); 0 với bài hằng ngày / dữ liệu cũ.
    coins: integer("coins").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("attempts_user_created_idx").on(t.userId, t.createdAt),
    index("attempts_user_question_idx").on(t.userId, t.questionId),
  ],
);

export type SrsCardRow = typeof srsCards.$inferSelect;
