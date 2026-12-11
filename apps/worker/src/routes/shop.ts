// Cửa hàng (PLAN.md mục 17): người học xem số xu, mua voucher; admin xem đơn, đánh dấu đã trao / huỷ (hoàn xu).
import {
  buyRequestSchema,
  SHOP_ITEMS,
  type AdminOrdersResponse,
  type BuyResponse,
  type ShopResponse,
} from "@cl/shared";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { apiError, parseBody } from "../lib/http";
import { requireAdmin, requireAuth, type AuthVars } from "../middleware/auth";
import { vnDayStart } from "../services/calibration";
import { coinBalance, coinsEarned, ORDER_COLS, placeOrder, toOrder, type OrderRow } from "../services/coins";
import { todayVN } from "../services/path-store";

type Vars = AppEnv & { Variables: AuthVars };

export const shopRoutes = new Hono<Vars>();
shopRoutes.use("*", requireAuth);

async function userOrders(db: D1Database, userId: number) {
  const { results } = await db
    .prepare(`SELECT ${ORDER_COLS} FROM shop_orders o WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 200`)
    .bind(userId)
    .all<OrderRow>();
  return results.map(toOrder);
}

shopRoutes.get("/", async (c) => {
  const user = c.var.user;
  const now = new Date();
  const [balance, earned, orders] = await Promise.all([
    coinBalance(c.env.DB, user.id),
    coinsEarned(c.env.DB, user.id, new Date(vnDayStart(todayVN(now)) * 1000)),
    userOrders(c.env.DB, user.id),
  ]);
  const body: ShopResponse = {
    balance,
    earnedTotal: earned.total,
    earnedToday: earned.since,
    items: SHOP_ITEMS.map((i) => ({ ...i })),
    orders,
  };
  return c.json(body);
});

shopRoutes.post("/buy", async (c) => {
  if (c.var.user.role === "admin") return c.json(apiError("forbidden", "Tài khoản admin không mua hàng"), 403);
  const parsed = await parseBody(c.req.raw, buyRequestSchema);
  if (!parsed.ok) return c.json(parsed.body, parsed.status);
  const item = SHOP_ITEMS.find((i) => i.code === parsed.data.itemCode)!;
  const user = c.var.user;
  const now = new Date();
  const id = await placeOrder(c.env.DB, user.id, item, now);
  if (id === null) {
    const balance = await coinBalance(c.env.DB, user.id);
    return c.json(apiError("insufficient_coins", `Chưa đủ xu: cần ${item.price}, đang có ${balance}`), 409);
  }
  const row = await c.env.DB.prepare(`SELECT ${ORDER_COLS} FROM shop_orders o WHERE o.id = ?`).bind(id).first<OrderRow>();
  const body: BuyResponse = { order: toOrder(row!), balance: await coinBalance(c.env.DB, user.id) };

  return c.json(body);
});

/** Admin: mọi đơn (đơn chờ trao trước, rồi mới nhất). Gắn ở /api/admin/orders. */
export const adminOrderRoutes = new Hono<Vars>();
adminOrderRoutes.use("*", requireAuth, requireAdmin);

adminOrderRoutes.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT ${ORDER_COLS}, u.display_name, u.username, u.email
     FROM shop_orders o JOIN users u ON u.id = o.user_id
     ORDER BY CASE o.status WHEN 'pending' THEN 0 ELSE 1 END, o.id DESC LIMIT 300`,
  ).all<OrderRow & { display_name: string; username: string; email: string }>();
  const body: AdminOrdersResponse = {
    orders: results.map((r) => ({
      ...toOrder(r),
      user: { id: r.user_id, displayName: r.display_name, username: r.username, email: r.email },
    })),
  };
  return c.json(body);
});

/** Đổi trạng thái đơn đang chờ: delivered (đã trao) hoặc cancelled (huỷ, xu tự hoàn vì số dư không trừ đơn huỷ). */
for (const [path, status] of [
  ["deliver", "delivered"],
  ["cancel", "cancelled"],
] as const) {
  adminOrderRoutes.post(`/:id/${path}`, async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id) || id <= 0) return c.json(apiError("not_found", "Không có đơn này"), 404);
    const r = await c.env.DB.prepare(
      "UPDATE shop_orders SET status = ?, resolved_at = ?, resolved_by = ? WHERE id = ? AND status = 'pending'",
    )
      .bind(status, Math.floor(Date.now() / 1000), c.var.user.id, id)
      .run();
    if (!r.meta.changes) return c.json(apiError("conflict", "Đơn không còn ở trạng thái chờ trao"), 409);
    return c.json({ ok: true });
  });
}
