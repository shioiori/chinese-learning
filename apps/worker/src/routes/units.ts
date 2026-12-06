import { Hono } from "hono";
import type { LearnedStatus, UnitDetailResponse, UnitListResponse } from "@cl/shared";
import type { AppEnv } from "../app";
import { requireAuth, type AuthVars } from "../middleware/auth";
import { WORD_COLS, toWord, type WordDbRow } from "../services/exercise-builder";
import { loadGrammarInfo } from "../services/grammar";
import type { PathJson } from "../services/path-builder";
import { ensureFullPath, latestPath } from "../services/path-store";

export const unitRoutes = new Hono<AppEnv & { Variables: AuthVars }>();
unitRoutes.use("*", requireAuth);

/**
 * GET /api/units
 * Trang Lộ trình: mọi Unit của web theo cấp → thứ tự (như mục lục sách), kèm số từ / điểm ngữ pháp,
 * số đã học của người dùng, vị trí trong lộ trình hiện tại và Unit đang học. Chỉ đọc.
 */
unitRoutes.get("/", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  // Lộ trình cũ (dừng ở cấp đích) được dựng lại tới cấp cao nhất, để bài cấp trên không bị coi là "đã biết".
  await ensureFullPath(db, user.id);
  const [rows, progress, path] = await Promise.all([
    db
      .prepare(
        `SELECT u.id, u.code, u.level, u.order_no, u.title, u.topic,
           SUM(ui.item_type = 'word') AS words,
           SUM(ui.item_type = 'grammar') AS grammar,
           SUM(ui.item_type = 'word' AND (
             EXISTS (SELECT 1 FROM user_items x WHERE x.user_id = ?1 AND x.item_type = 'word'
                     AND x.item_id = ui.item_id AND x.status <> 'new')
             OR EXISTS (SELECT 1 FROM srs_cards sc WHERE sc.user_id = ?1 AND sc.item_type = 'word'
                        AND sc.item_id = ui.item_id AND sc.skill = 'recog'))) AS learned_words,
           SUM(ui.item_type = 'grammar' AND EXISTS (
             SELECT 1 FROM srs_cards sc WHERE sc.user_id = ?1 AND sc.item_type = 'grammar'
             AND sc.item_id = ui.item_id AND sc.skill = 'grammar')) AS learned_grammar
         FROM units u
         LEFT JOIN unit_items ui ON ui.unit_id = u.id
         GROUP BY u.id
         ORDER BY u.level, u.order_no`,
      )
      .bind(user.id)
      .all<{
        id: number;
        code: string;
        level: number;
        order_no: number;
        title: string;
        topic: string;
        words: number | null;
        grammar: number | null;
        learned_words: number | null;
        learned_grammar: number | null;
      }>(),
    db.prepare("SELECT current_unit_id FROM user_progress WHERE user_id = ?").bind(user.id).first<{ current_unit_id: number | null }>(),
    latestPath(db, user.id),
  ]);

  const pathUnits = path ? (JSON.parse(path.path_json) as PathJson).units : [];
  const inPath = new Map(pathUnits.map((u, i) => [u.unitId, { kind: u.kind, index: i + 1 }]));
  const units: UnitListResponse["units"] = rows.results.map((r) => {
    const p = inPath.get(r.id);
    return {
      id: r.id,
      code: r.code,
      level: r.level,
      orderNo: r.order_no,
      title: r.title,
      topic: r.topic,
      words: r.words ?? 0,
      grammar: r.grammar ?? 0,
      learnedWords: r.learned_words ?? 0,
      learnedGrammar: r.learned_grammar ?? 0,
      inPath: !!p,
      kind: p?.kind ?? null,
      pathIndex: p?.index ?? null,
    };
  });

  // Unit đang học: Unit bài hằng ngày đang lấy từ mới; chưa có thì Unit đầu tiên trong lộ trình còn từ chưa học.
  let currentUnitId = progress?.current_unit_id ?? null;
  if (currentUnitId == null || !inPath.has(currentUnitId)) {
    const byId = new Map(units.map((u) => [u.id, u]));
    currentUnitId =
      pathUnits.map((u) => byId.get(u.unitId)).find((u) => u && u.learnedWords < u.words)?.id ?? null;
  }
  return c.json({ units, currentUnitId } satisfies UnitListResponse);
});

/**
 * GET /api/units/:id
 * Chi tiết một bài: các từ (kèm trạng thái của người học) và các điểm ngữ pháp (cấu trúc, giải thích, ví dụ),
 * theo thứ tự trong Unit. Xem được mọi Unit, kể cả Unit không nằm trong lộ trình.
 */
unitRoutes.get("/:id{[0-9]+}", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const id = Number(c.req.param("id"));
  const unit = await db
    .prepare("SELECT id, code, level, title, topic FROM units WHERE id = ?")
    .bind(id)
    .first<{ id: number; code: string; level: number; title: string; topic: string }>();
  if (!unit) return c.json({ error: "Không tìm thấy bài." }, 404);

  const [words, grammar] = await db.batch([
    db
      .prepare(
        `SELECT ${WORD_COLS},
           CASE WHEN x.status IS NOT NULL AND x.status <> 'new' THEN x.status
                WHEN EXISTS (SELECT 1 FROM srs_cards sc WHERE sc.user_id = ?1 AND sc.item_type = 'word'
                             AND sc.item_id = w.id AND sc.skill = 'recog') THEN 'learning'
                ELSE 'new' END AS status
         FROM unit_items ui
         JOIN words w ON w.id = ui.item_id
         LEFT JOIN user_items x ON x.user_id = ?1 AND x.item_type = 'word' AND x.item_id = w.id
         WHERE ui.unit_id = ?2 AND ui.item_type = 'word'
         ORDER BY ui.order_no, w.id`,
      )
      .bind(user.id, id),
    db
      .prepare(
        `SELECT ui.item_id AS id,
           EXISTS (SELECT 1 FROM srs_cards sc WHERE sc.user_id = ?1 AND sc.item_type = 'grammar'
                   AND sc.item_id = ui.item_id AND sc.skill = 'grammar') AS learned
         FROM unit_items ui
         WHERE ui.unit_id = ?2 AND ui.item_type = 'grammar'
         ORDER BY ui.order_no, ui.item_id`,
      )
      .bind(user.id, id),
  ]);
  const gRows = grammar!.results as { id: number; learned: number }[];
  const info = await loadGrammarInfo(db, gRows.map((g) => g.id));

  return c.json({
    unit,
    words: (words!.results as (WordDbRow & { status: "new" | LearnedStatus })[]).map((r) => ({
      word: toWord(r),
      status: r.status,
    })),
    grammar: gRows.flatMap((g) => {
      const gi = info.get(g.id);
      return gi ? [{ grammar: gi, learned: !!g.learned }] : [];
    }),
  } satisfies UnitDetailResponse);
});
