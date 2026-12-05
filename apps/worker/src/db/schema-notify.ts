import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, uniqueIndex, index } from "drizzle-orm/sqlite-core";
import { users } from "./schema";

// Giai đoạn 9: thông báo đẩy qua Web Push (đổi từ Telegram → ntfy → Web Push ngày 2026-12-05). PLAN.md mục 9.

/**
 * Mỗi trình duyệt / PWA đã bật thông báo là một đăng ký (endpoint của dịch vụ push + khoá mã hoá).
 * Một người có thể có nhiều thiết bị; endpoint là duy nhất (đăng nhập tài khoản khác trên cùng máy thì chuyển chủ).
 */
export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(), // khoá công khai ECDH P-256 của trình duyệt, base64url
    auth: text("auth").notNull(), // auth secret 16 byte, base64url
    label: text("label"), // mô tả thiết bị, vd "Chrome · Android"
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    lastSuccessAt: integer("last_success_at", { mode: "timestamp" }),
    lastError: text("last_error"),
    lastErrorAt: integer("last_error_at", { mode: "timestamp" }),
  },
  (t) => [uniqueIndex("push_subscriptions_endpoint_uq").on(t.endpoint), index("push_subscriptions_user_idx").on(t.userId)],
);

/** inactive = cảnh báo đã liên tục ≥ 7 ngày không hoàn thành bài (gửi kèm tin nhắc 20:00). */
export const NOTIFICATION_TYPES = ["reminder", "completed", "inactive"] as const;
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
    channel: text("channel").notNull(), // webpush | console (bản cũ: ntfy)
    status: text("status", { enum: NOTIFICATION_STATUSES }).notNull(),
    error: text("error"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    sentAt: integer("sent_at", { mode: "timestamp" }),
  },
  (t) => [uniqueIndex("notification_log_user_date_type_uq").on(t.userId, t.date, t.type)],
);
