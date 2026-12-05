import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, uniqueIndex } from "drizzle-orm/sqlite-core";
import { users } from "./schema";
import { learningPaths } from "./schema-onboarding";

// Giai đoạn 8: hiệu chỉnh tốc độ hằng tuần. PLAN.md mục 6.3.

export const CALIBRATION_DECISIONS = ["increase", "decrease", "keep", "skip"] as const;
export const CALIBRATION_STATUSES = ["applied", "proposed", "accepted", "dismissed", "none"] as const;

/** Mỗi tuần (thứ Hai, giờ VN) một dòng / user. stats_json: số liệu 7 ngày đã xét + lý do. */
export const pathCalibrations = sqliteTable(
  "path_calibrations",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    weekStart: text("week_start").notNull(), // YYYY-MM-DD (thứ Hai chạy hiệu chỉnh)
    oldQuota: integer("old_quota").notNull(),
    newQuota: integer("new_quota").notNull(),
    decision: text("decision", { enum: CALIBRATION_DECISIONS }).notNull(),
    status: text("status", { enum: CALIBRATION_STATUSES }).notNull(),
    statsJson: text("stats_json").notNull(),
    pathId: integer("path_id").references(() => learningPaths.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
  },
  (t) => [uniqueIndex("path_calibrations_user_week_uq").on(t.userId, t.weekStart)],
);
