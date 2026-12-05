import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { users } from "./schema";

// Giai đoạn 9: thông báo qua Telegram bot. PLAN.md mục 9.

/** Mã liên kết dùng một lần (deep link t.me/<bot>?start=<mã>). Chỉ lưu SHA-256 (hex) của mã, hết hạn sau 10 phút. */
export const telegramLinkCodes = sqliteTable(
  "telegram_link_codes",
  {
    codeHash: text("code_hash").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("telegram_link_codes_user_idx").on(t.userId)],
);

export const NOTIFICATION_TYPES = ["reminder", "completed"] as const;
/** pending = đã giữ chỗ, đang gửi; blocked = người dùng chặn bot (API 403), chat id đã bị xoá. */
export const NOTIFICATION_STATUSES = ["pending", "sent", "failed", "blocked"] as const;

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
    channel: text("channel").notNull(), // telegram | console
    status: text("status", { enum: NOTIFICATION_STATUSES }).notNull(),
    error: text("error"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    sentAt: integer("sent_at", { mode: "timestamp" }),
  },
  (t) => [uniqueIndex("notification_log_user_date_type_uq").on(t.userId, t.date, t.type)],
);
