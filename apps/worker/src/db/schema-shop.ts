import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
const SHOP_ORDER_STATUSES = ["pending", "delivered", "cancelled"] as const; // = SHOP_ORDER_STATUSES ở @cl/shared
import { users } from "./schema";

// Cửa hàng (PLAN.md mục 17). Xu kiếm được lưu ở attempts.coins; số dư =
// tổng attempts.coins − tổng giá các đơn chưa huỷ (không có cột số dư riêng để không lệch).

/** Một lần mua. Lưu tên + giá lúc mua (đổi giá sau không ảnh hưởng). Admin đánh dấu đã trao / huỷ (huỷ = hoàn xu). */
export const shopOrders = sqliteTable(
  "shop_orders",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemCode: text("item_code").notNull(),
    itemName: text("item_name").notNull(),
    price: integer("price").notNull(),
    status: text("status", { enum: SHOP_ORDER_STATUSES }).notNull().default("pending"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
    resolvedBy: integer("resolved_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [index("shop_orders_user_idx").on(t.userId), index("shop_orders_status_idx").on(t.status)],
);
