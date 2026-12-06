import { Hono } from "hono";
import type { LearnedGrammarResponse, LearnedStatus, LearnedWordsResponse } from "@cl/shared";
import type { AppEnv } from "../app";
import { requireAuth, type AuthVars } from "../middleware/auth";
import { WORD_COLS, toWord, type WordDbRow } from "../services/exercise-builder";
import { loadGrammarInfo } from "../services/grammar";

export const wordRoutes = new Hono<AppEnv & { Variables: AuthVars }>();
wordRoutes.use("*", requireAuth);

/**
 * GET /api/words/learned
 * Sổ từ: mọi từ đã có trạng thái khác `new` trong `user_items` (kể cả `probably_known` suy ra từ khảo sát
 * và từ tự đánh dấu "đã học"), cộng từ đã có thẻ `recog` mà chưa có trạng thái (coi là `learning`).
 * Trả hết một lần (tối đa ~3500 từ), lọc theo cấp / Unit / tìm kiếm ở client. Chỉ đọc, không đổi FSRS.
 */
wordRoutes.get("/learned", async (c) => {
  const user = c.get("user");
  const { results } = await c.env.DB.prepare(
    `SELECT ${WORD_COLS}, COALESCE(NULLIF(ui.status, 'new'), 'learning') AS status, uit.unit_id
     FROM words w
     LEFT JOIN user_items ui ON ui.user_id = ?1 AND ui.item_type = 'word' AND ui.item_id = w.id
     LEFT JOIN unit_items uit ON uit.item_type = 'word' AND uit.item_id = w.id
     LEFT JOIN units u ON u.id = uit.unit_id
     WHERE (ui.status IS NOT NULL AND ui.status <> 'new')
        OR EXISTS (SELECT 1 FROM srs_cards c WHERE c.user_id = ?1 AND c.item_type = 'word'
                   AND c.item_id = w.id AND c.skill = 'recog')
     ORDER BY w.hsk_level, u.order_no IS NULL, u.order_no, uit.order_no, w.id`,
  )
    .bind(user.id)
    .all<WordDbRow & { status: LearnedStatus; unit_id: number | null }>();

  const unitIds = [...new Set(results.flatMap((r) => (r.unit_id == null ? [] : [r.unit_id])))];
  const units: (LearnedWordsResponse["units"][number] & { order_no: number })[] = [];
  // D1 giới hạn số tham số mỗi câu lệnh: lấy Unit theo lô.
  for (let i = 0; i < unitIds.length; i += 90) {
    const ids = unitIds.slice(i, i + 90);
    const res = await c.env.DB.prepare(
      `SELECT id, code, level, title, order_no FROM units WHERE id IN (${ids.map(() => "?").join(",")})`,
    )
      .bind(...ids)
      .all<{ id: number; code: string; level: number; title: string; order_no: number }>();
    units.push(...res.results);
  }
  units.sort((a, b) => a.level - b.level || a.order_no - b.order_no);

  return c.json({
    words: results.map((r) => ({ word: toWord(r), status: r.status, unitId: r.unit_id })),
    units: units.map(({ id, code, level, title }) => ({ id, code, level, title })),
  } satisfies LearnedWordsResponse);
});

/**
 * GET /api/words/grammar
 * Sổ tay: điểm ngữ pháp đã học = đã có thẻ ôn `grammar` (đã bấm "Đã hiểu" ở thẻ giới thiệu trong bài hằng ngày).
 * Sắp theo cấp → thứ tự Unit → thứ tự trong Unit. Chỉ đọc.
 */
wordRoutes.get("/grammar", async (c) => {
  const user = c.get("user");
  const { results } = await c.env.DB.prepare(
    `SELECT g.id, u.id AS unit_id, u.code, u.level, u.title
     FROM srs_cards sc
     JOIN grammar_points g ON g.id = sc.item_id
     LEFT JOIN unit_items uit ON uit.item_type = 'grammar' AND uit.item_id = g.id
     LEFT JOIN units u ON u.id = uit.unit_id
     WHERE sc.user_id = ? AND sc.item_type = 'grammar' AND sc.skill = 'grammar'
     ORDER BY g.hsk_level, u.order_no IS NULL, u.order_no, uit.order_no, g.order_no`,
  )
    .bind(user.id)
    .all<{ id: number; unit_id: number | null; code: string | null; level: number | null; title: string | null }>();
  const info = await loadGrammarInfo(c.env.DB, results.map((r) => r.id));
  const units = new Map<number, { id: number; code: string; level: number; title: string }>();
  for (const r of results) {
    if (r.unit_id != null && !units.has(r.unit_id)) units.set(r.unit_id, { id: r.unit_id, code: r.code!, level: r.level!, title: r.title! });
  }
  return c.json({
    points: results.flatMap((r) => {
      const g = info.get(r.id);
      return g ? [{ grammar: g, unitId: r.unit_id }] : [];
    }),
    units: [...units.values()],
  } satisfies LearnedGrammarResponse);
});
