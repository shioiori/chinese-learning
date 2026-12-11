// Xu và cửa hàng (PLAN.md mục 17).
// Xu kiếm được = tổng attempts.coins (lượt ở trang Luyện tập) + tổng assessments.coins (thưởng nộp bài kiểm tra);
// đã tiêu = tổng giá các đơn chưa huỷ.
// Không lưu số dư riêng nên không bao giờ lệch; mua hàng kiểm tra số dư ngay trong câu INSERT (nguyên tử).
import type { ShopOrder, ShopOrderStatus } from "@cl/shared";

const EARNED_SQL =
  "SELECT (SELECT COALESCE(SUM(coins), 0) FROM attempts WHERE user_id = ?1) + (SELECT COALESCE(SUM(coins), 0) FROM assessments WHERE user_id = ?1)";
const SPENT_SQL = "SELECT COALESCE(SUM(price), 0) FROM shop_orders WHERE user_id = ?1 AND status != 'cancelled'";
const BALANCE_SQL = `(${EARNED_SQL}) - (${SPENT_SQL})`;

export async function coinBalance(db: D1Database, userId: number): Promise<number> {
  const row = await db.prepare(`SELECT ${BALANCE_SQL} AS b`).bind(userId).first<{ b: number }>();
  return row?.b ?? 0;
}

/** Tổng xu đã nhận, và số xu nhận từ mốc `since` (vd đầu ngày giờ VN). */
export async function coinsEarned(db: D1Database, userId: number, since: Date): Promise<{ total: number; since: number }> {
  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(coins), 0) AS total, COALESCE(SUM(CASE WHEN at >= ?2 THEN coins ELSE 0 END), 0) AS since FROM (
         SELECT coins, created_at AS at FROM attempts WHERE user_id = ?1 AND coins > 0
         UNION ALL SELECT coins, completed_at AS at FROM assessments WHERE user_id = ?1 AND coins > 0)`,
    )
    .bind(userId, Math.floor(since.getTime() / 1000))
    .first<{ total: number; since: number }>();
  return { total: row?.total ?? 0, since: row?.since ?? 0 };
}

export interface OrderRow {
  id: number;
  user_id: number;
  item_code: string;
  item_name: string;
  price: number;
  status: ShopOrderStatus;
  created_at: number;
  resolved_at: number | null;
}

export const ORDER_COLS = "o.id, o.user_id, o.item_code, o.item_name, o.price, o.status, o.created_at, o.resolved_at";

export function toOrder(r: OrderRow): ShopOrder {
  return {
    id: r.id,
    itemCode: r.item_code,
    itemName: r.item_name,
    price: r.price,
    status: r.status,
    createdAt: new Date(r.created_at * 1000).toISOString(),
    resolvedAt: r.resolved_at ? new Date(r.resolved_at * 1000).toISOString() : null,
  };
}

/**
 * Mua một món: chỉ chèn đơn khi số dư ≥ giá (kiểm tra trong cùng câu lệnh nên bấm hai lần cùng lúc
 * cũng không âm xu). Trả id đơn, hoặc null nếu không đủ xu.
 */
export async function placeOrder(
  db: D1Database,
  userId: number,
  item: { code: string; name: string; price: number },
  now: Date,
): Promise<number | null> {
  const row = await db
    .prepare(
      `INSERT INTO shop_orders (user_id, item_code, item_name, price, status, created_at)
       SELECT ?1, ?2, ?3, ?4, 'pending', ?5 WHERE ${BALANCE_SQL} >= ?4
       RETURNING id`,
    )
    .bind(userId, item.code, item.name, item.price, Math.floor(now.getTime() / 1000))
    .first<{ id: number }>();
  return row?.id ?? null;
}
