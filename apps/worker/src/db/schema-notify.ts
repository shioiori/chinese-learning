import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, uniqueIndex } from "drizzle-orm/sqlite-core";
import { users } from "./schema";

// Giai đoạn 9: thông báo đẩy qua app ntfy trên điện thoại (đổi từ Telegram ngày 2026-12-05). PLAN.md mục 9.

export const NOTIFICATION_TYPES = ["reminder", "completed"] as const;
/** pending = đã giữ chỗ, đang gửi. */
export const NOTIFICATION_STATUSES = ["pending", "sent", "failed"] as const;

/** Mỗi loại tin tối đa 1 lần / người / ngày (ngày giờ VN): khoá unique chống gửi trùng khi cron chạy lại. */
export const notificationLog = sqliteTable(
  "notification_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: text("date").notNull(), // YYYY-MM-DD giờ VN
    type: text("type", { enum: NOTIFICATION_TYPES }).notNull(),
    channel: text("channel").notNull(), // ntfy | console
    status: text("status", { enum: NOTIFICATION_STATUSES }).notNull(),
    error: text("error"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    sentAt: integer("sent_at", { mode: "timestamp" }),
  },
  (t) => [uniqueIndex("notification_log_user_date_type_uq").on(t.userId, t.date, t.type)],
);
