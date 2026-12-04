import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

// Giai đoạn 1: chỉ một bảng metadata để kiểm chứng đường ống migration.
// Các bảng nghiệp vụ (users, words, srs_cards...) sẽ thêm ở các giai đoạn sau, theo PLAN.md mục 11.
export const appMeta = sqliteTable("app_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});
