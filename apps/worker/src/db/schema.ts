import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";

// Bảng theo PLAN.md mục 11. Thêm dần theo từng giai đoạn.
// Thời gian lưu dạng integer (giây Unix) qua mode "timestamp" của Drizzle.

export const appMeta = sqliteTable("app_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

// ───────────── Giai đoạn 2: Auth ─────────────

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // Tên đăng nhập, lưu dạng chữ thường (PLAN.md mục 10). Đăng nhập bằng username hoặc email.
  username: text("username").notNull().unique(),
  // Bắt buộc, lưu dạng chữ thường.
  email: text("email").notNull().unique(),
  displayName: text("display_name").notNull(),
  // Định dạng: "pbkdf2-sha256$<vòng lặp>$<hash base64>" để sau này đổi tham số mà không phá dữ liệu cũ.
  passwordHash: text("password_hash").notNull(),
  passwordSalt: text("password_salt").notNull(),
  // Đặt ở giai đoạn 5 (onboarding / path builder).
  dailyNewQuota: integer("daily_new_quota"),
  dailyMinutes: integer("daily_minutes"),
  // Giai đoạn 9: công tắc từng loại thông báo (thiết bị nhận tin nằm ở bảng push_subscriptions).
  notifyReminder: integer("notify_reminder", { mode: "boolean" }).notNull().default(true),
  notifyCompleted: integer("notify_completed", { mode: "boolean" }).notNull().default(true),
  timezone: text("timezone").notNull().default("Asia/Ho_Chi_Minh"),
  // App Android theo dõi (PLAN.md mục 9.4): SHA-256 (hex) của mã theo dõi, null = chưa tạo / đã thu hồi.
  watchCodeHash: text("watch_code_hash"),
  watchCodeCreatedAt: integer("watch_code_created_at", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export const sessions = sqliteTable(
  "sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // SHA-256 (hex) của token trong cookie. Không lưu token gốc.
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);

export type UserRow = typeof users.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
