import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, uniqueIndex } from "drizzle-orm/sqlite-core";
import { users } from "./schema";

// Giai đoạn 6: bài tập hằng ngày. PLAN.md mục 7 và 11.

export const DAILY_STATUSES = ["pending", "in_progress", "completed"] as const;

export const dailySessions = sqliteTable(
  "daily_sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: text("date").notNull(), // YYYY-MM-DD theo giờ VN
    status: text("status", { enum: DAILY_STATUSES }).notNull().default("pending"),
    planJson: text("plan_json").notNull(), // {version:1, items:[{type,id,isNew}]}
    score: integer("score"), // số câu đúng ngay lần đầu, ghi khi hoàn thành
    // Làm bù (PLAN.md mục 7): {missedBefore, debtNew, debtItems, carriedNew, carriedItems}. null = phiên sinh trước khi có làm bù.
    makeupJson: text("makeup_json"),
    startedAt: integer("started_at", { mode: "timestamp" }),
    completedAt: integer("completed_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [uniqueIndex("daily_sessions_user_date_uq").on(t.userId, t.date)],
);
