import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";

// Giai đoạn 7: ngân hàng câu hỏi do AI sinh theo batch ban đêm. PLAN.md mục 4.3 và 11.
// payload_json theo schema Zod trong @cl/shared (reorderPayloadSchema / fillBlankPayloadSchema).

export const QUESTION_TYPES = ["reorder", "fill_blank"] as const;
export const QUESTION_SOURCES = ["ai", "manual"] as const;
/** ok = dùng được; reported = người học báo lỗi (loại khỏi bài mới); rejected = loại bỏ hẳn. */
export const QUALITY_FLAGS = ["ok", "reported", "rejected"] as const;

export const questionBank = sqliteTable(
  "question_bank",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    type: text("type", { enum: QUESTION_TYPES }).notNull(),
    payloadJson: text("payload_json").notNull(),
    // Từ / điểm ngữ pháp mà câu luyện. NULL với câu mẫu viết tay.
    targetItemType: text("target_item_type", { enum: ["word", "grammar"] }),
    targetItemId: integer("target_item_id"),
    level: integer("level").notNull(), // cấp HSK cao nhất của từ vựng trong câu (= cấp mục tiêu)
    // Khoá chống trùng: câu đã bỏ dấu câu (fill_blank thêm "|đáp án").
    textKey: text("text_key").notNull(),
    source: text("source", { enum: QUESTION_SOURCES }).notNull().default("ai"),
    model: text("model"),
    qualityFlag: text("quality_flag", { enum: QUALITY_FLAGS }).notNull().default("ok"),
    flagReason: text("flag_reason"),
    flaggedBy: integer("flagged_by"),
    flaggedAt: integer("flagged_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex("question_bank_type_text_uq").on(t.type, t.textKey),
    index("question_bank_type_level_idx").on(t.type, t.qualityFlag, t.level),
    index("question_bank_target_idx").on(t.targetItemType, t.targetItemId),
  ],
);
