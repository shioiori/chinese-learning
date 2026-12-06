// Ngữ pháp trong bài hằng ngày (PLAN.md mục 7, "Ngữ pháp trong bài hằng ngày"):
// điểm mới theo tiến độ Unit → thẻ giới thiệu + câu sắp xếp; thẻ ôn FSRS skill "grammar" cho từng điểm.
import { MAX_HSK_LEVEL, isPunct, stripPunct, type GrammarInfo, type ReorderPayload } from "@cl/shared";
import type { PathJson } from "./path-builder";
import { loadDict, segment, type Dict } from "./question-gen";
import { newCard, parseCard, review, serializeCard } from "./srs";

const CHUNK = 50; // D1 giới hạn số tham số bind mỗi câu lệnh

function chunks<T>(arr: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += CHUNK) out.push(arr.slice(i, i + CHUNK));
  return out;
}

const ph = (n: number) => Array.from({ length: n }, () => "?").join(",");

/** Điểm ngữ pháp + câu ví dụ, theo id. */
export async function loadGrammarInfo(db: D1Database, ids: number[]): Promise<Map<number, GrammarInfo>> {
  const out = new Map<number, GrammarInfo>();
  for (const part of chunks([...new Set(ids)])) {
    const [points, exs] = await db.batch([
      db
        .prepare(
          `SELECT id, code, hsk_level, title, structure, explanation_vi FROM grammar_points WHERE id IN (${ph(part.length)})`,
        )
        .bind(...part),
      db
        .prepare(
          `SELECT item_id, zh, pinyin, vi FROM examples WHERE item_type = 'grammar' AND item_id IN (${ph(part.length)})
           ORDER BY item_id, order_no, id`,
        )
        .bind(...part),
    ]);
    for (const r of points!.results as {
      id: number;
      code: string;
      hsk_level: number;
      title: string;
      structure: string;
      explanation_vi: string;
    }[]) {
      out.set(r.id, {
        id: r.id,
        code: r.code,
        level: r.hsk_level,
        title: r.title,
        structure: r.structure,
        explanationVi: r.explanation_vi,
        examples: [],
      });
    }
    for (const e of exs!.results as { item_id: number; zh: string; pinyin: string; vi: string }[]) {
      out.get(e.item_id)?.examples.push({ zh: e.zh, pinyin: e.pinyin, vi: e.vi });
    }
  }
  return out;
}

/** Unit chứa điểm ngữ pháp (mỗi điểm thuộc đúng 1 Unit). */
export async function loadGrammarUnits(db: D1Database, ids: number[]): Promise<Map<number, { code: string; title: string }>> {
  const out = new Map<number, { code: string; title: string }>();
  for (const part of chunks([...new Set(ids)])) {
    const { results } = await db
      .prepare(
        `SELECT ui.item_id, u.code, u.title FROM unit_items ui JOIN units u ON u.id = ui.unit_id
         WHERE ui.item_type = 'grammar' AND ui.item_id IN (${ph(part.length)})`,
      )
      .bind(...part)
      .all<{ item_id: number; code: string; title: string }>();
    for (const r of results) if (!out.has(r.item_id)) out.set(r.item_id, { code: r.code, title: r.title });
  }
  return out;
}

/**
 * Số điểm ngữ pháp của một Unit đã đến lượt học: theo tỉ lệ từ của Unit đã học (làm tròn lên).
 * Unit không có từ nào thì dạy hết ngay khi tới Unit đó.
 */
export function grammarQuota(grammarCount: number, wordsTotal: number, wordsLearned: number): number {
  if (grammarCount === 0) return 0;
  if (wordsTotal === 0) return grammarCount;
  return Math.min(grammarCount, Math.ceil((grammarCount * Math.min(wordsLearned, wordsTotal)) / wordsTotal));
}

/**
 * Điểm ngữ pháp mới cần giới thiệu hôm nay (theo thứ tự lộ trình → thứ tự trong Unit). Không giới hạn số điểm / ngày.
 * Xét các Unit của lộ trình tới Unit xa nhất có từ mới hôm nay (hết từ mới thì mọi Unit). Từ đã học = có thẻ recog
 * hoặc trạng thái known / probably_known / mastered, cộng các từ mới của hôm nay.
 */
export async function newGrammarForToday(
  db: D1Database,
  userId: number,
  path: PathJson,
  todayNew: { wordId: number; unitId: number }[],
): Promise<number[]> {
  const order = path.units.map((u) => u.unitId);
  if (order.length === 0) return [];
  const lastIdx = todayNew.length > 0 ? Math.max(...todayNew.map((w) => order.indexOf(w.unitId))) : order.length - 1;
  const unitIds = order.slice(0, lastIdx + 1);
  const todayByUnit = new Map<number, number>();
  for (const w of todayNew) todayByUnit.set(w.unitId, (todayByUnit.get(w.unitId) ?? 0) + 1);

  const words = new Map<number, { total: number; learned: number }>();
  const grammar = new Map<number, { id: number; taught: boolean }[]>();
  for (const part of chunks(unitIds)) {
    const [w, g] = await db.batch([
      db
        .prepare(
          `SELECT ui.unit_id, COUNT(*) AS total,
                  SUM(CASE WHEN EXISTS (SELECT 1 FROM srs_cards c WHERE c.user_id = ? AND c.item_type = 'word'
                                          AND c.item_id = ui.item_id AND c.skill = 'recog')
                             OR EXISTS (SELECT 1 FROM user_items s WHERE s.user_id = ? AND s.item_type = 'word'
                                          AND s.item_id = ui.item_id AND s.status IN ('known', 'probably_known', 'mastered'))
                           THEN 1 ELSE 0 END) AS learned
           FROM unit_items ui WHERE ui.item_type = 'word' AND ui.unit_id IN (${ph(part.length)})
           GROUP BY ui.unit_id`,
        )
        .bind(userId, userId, ...part),
      db
        .prepare(
          `SELECT ui.unit_id, ui.item_id,
                  EXISTS (SELECT 1 FROM srs_cards c WHERE c.user_id = ? AND c.item_type = 'grammar'
                            AND c.item_id = ui.item_id AND c.skill = 'grammar') AS taught
           FROM unit_items ui WHERE ui.item_type = 'grammar' AND ui.unit_id IN (${ph(part.length)})
           ORDER BY ui.unit_id, ui.order_no`,
        )
        .bind(userId, ...part),
    ]);
    for (const r of w!.results as { unit_id: number; total: number; learned: number }[]) {
      words.set(r.unit_id, { total: r.total, learned: r.learned });
    }
    for (const r of g!.results as { unit_id: number; item_id: number; taught: number }[]) {
      const list = grammar.get(r.unit_id) ?? [];
      list.push({ id: r.item_id, taught: !!r.taught });
      grammar.set(r.unit_id, list);
    }
  }

  const out: number[] = [];
  for (const unitId of unitIds) {
    const list = grammar.get(unitId) ?? [];
    if (list.length === 0) continue;
    const w = words.get(unitId) ?? { total: 0, learned: 0 };
    const quota = grammarQuota(list.length, w.total, w.learned + (todayByUnit.get(unitId) ?? 0));
    let need = quota - list.filter((g) => g.taught).length;
    for (const g of list) {
      if (need <= 0) break;
      if (g.taught) continue;
      out.push(g.id);
      need--;
    }
  }
  return out;
}

/** Thẻ ngữ pháp đến hạn, quá hạn lâu nhất trước. */
export async function dueGrammar(db: D1Database, userId: number, nowSec: number, limit: number): Promise<number[]> {
  if (limit <= 0) return [];
  const { results } = await db
    .prepare(
      `SELECT item_id FROM srs_cards WHERE user_id = ? AND item_type = 'grammar' AND skill = 'grammar' AND due_at <= ?
       ORDER BY due_at LIMIT ?`,
    )
    .bind(userId, nowSec, limit)
    .all<{ item_id: number }>();
  return results.map((r) => r.item_id);
}

const MAX_CHUNKS = 7;
const MIN_CHUNKS = 3;
const MAX_CHUNK_CHARS = 6;

/**
 * Câu ví dụ → payload câu sắp xếp: tách từ theo từ điển, dấu câu giữa câu (，、。！？) thành mảnh riêng, gộp các từ
 * liền kề ngắn nhất (không gộp qua dấu câu) cho tới ≤ 7 mảnh chữ. null nếu có ký tự khác (ngoặc, dấu hai chấm…)
 * hoặc từ ngoài từ điển (tên riêng, số…).
 */
export function exampleToReorder(zh: string, vi: string, dict: Dict, level: number): ReorderPayload | null {
  const chars = [...zh.trim()];
  let tail = "";
  while (chars.length > 0 && isPunct(chars[chars.length - 1]!)) tail = chars.pop()! + tail;
  if (chars.some((ch) => !isPunct(ch) && /[\s,.!?;:"'“”‘’()（）：；《》]/.test(ch))) return null;
  // Tách theo dấu câu giữa câu.
  const parts: string[] = [];
  let buf = "";
  for (const ch of chars) {
    if (isPunct(ch)) {
      if (!buf) return null;
      const words = segment(buf, dict, MAX_HSK_LEVEL);
      if (!words) return null;
      parts.push(...words, ch);
      buf = "";
    } else buf += ch;
  }
  if (!buf) return null;
  const last = segment(buf, dict, MAX_HSK_LEVEL);
  if (!last) return null;
  parts.push(...last);

  const wordCount = () => parts.filter((t) => !isPunct(t)).length;
  while (wordCount() > MAX_CHUNKS) {
    let best = -1;
    for (let i = 0; i < parts.length - 1; i++) {
      if (isPunct(parts[i]!) || isPunct(parts[i + 1]!)) continue;
      if (best < 0 || parts[i]!.length + parts[i + 1]!.length < parts[best]!.length + parts[best + 1]!.length) best = i;
    }
    if (best < 0) return null;
    parts.splice(best, 2, parts[best]! + parts[best + 1]!);
  }
  if (wordCount() < MIN_CHUNKS || parts.some((c) => [...c].length > MAX_CHUNK_CHARS)) return null;
  const end = [...tail].filter((ch) => isPunct(ch)).slice(0, 1);
  return { tokens: [...parts, ...end], vi: vi.trim(), alts: [] };
}

/**
 * Điểm ngữ pháp chưa có câu sắp xếp nào dùng được trong kho thì cắt câu ví dụ của điểm đó thành câu sắp xếp
 * (lưu vào question_bank, source 'manual', model 'example') để chấm và theo dõi như câu thường.
 */
export async function ensureGrammarQuestions(db: D1Database, grammarIds: number[]): Promise<void> {
  const ids = [...new Set(grammarIds)];
  if (ids.length === 0) return;
  const have = new Set<number>();
  for (const part of chunks(ids)) {
    const { results } = await db
      .prepare(
        `SELECT DISTINCT target_item_id AS id FROM question_bank
         WHERE type = 'reorder' AND quality_flag = 'ok' AND target_item_type = 'grammar' AND target_item_id IN (${ph(part.length)})`,
      )
      .bind(...part)
      .all<{ id: number }>();
    for (const r of results) have.add(r.id);
  }
  const missing = ids.filter((id) => !have.has(id));
  if (missing.length === 0) return;
  const info = await loadGrammarInfo(db, missing);
  const dict = await loadDict(db);
  const stmt = db.prepare(
    `INSERT INTO question_bank (type, payload_json, target_item_type, target_item_id, level, text_key, source, model)
     VALUES ('reorder', ?, 'grammar', ?, ?, ?, 'manual', 'example') ON CONFLICT (type, text_key) DO NOTHING`,
  );
  const rows: D1PreparedStatement[] = [];
  for (const g of info.values()) {
    for (const ex of g.examples) {
      const p = exampleToReorder(ex.zh, ex.vi, dict, g.level);
      if (p) rows.push(stmt.bind(JSON.stringify(p), g.id, g.level, stripPunct(p.tokens.join(""))));
    }
  }
  for (let i = 0; i < rows.length; i += CHUNK) await db.batch(rows.slice(i, i + CHUNK));
}

/** Câu sắp xếp cho từng điểm ngữ pháp: câu người học làm ít lần nhất trước. grammarId → id câu (tối đa `per`). */
export async function pickGrammarQuestions(
  db: D1Database,
  userId: number,
  grammarIds: number[],
  per: number,
): Promise<Map<number, number[]>> {
  const out = new Map<number, number[]>();
  for (const part of chunks([...new Set(grammarIds)])) {
    const { results } = await db
      .prepare(
        `SELECT q.id, q.target_item_id AS gid FROM question_bank q
         LEFT JOIN (SELECT question_id, COUNT(*) AS n FROM attempts
                    WHERE user_id = ? AND question_id IS NOT NULL GROUP BY question_id) a ON a.question_id = q.id
         WHERE q.type = 'reorder' AND q.quality_flag = 'ok' AND q.target_item_type = 'grammar'
           AND q.target_item_id IN (${ph(part.length)})
         ORDER BY COALESCE(a.n, 0), q.source = 'manual', random()`,
      )
      .bind(userId, ...part)
      .all<{ id: number; gid: number }>();
    for (const r of results) {
      const list = out.get(r.gid) ?? [];
      if (list.length < per) list.push(r.id);
      out.set(r.gid, list);
    }
  }
  return out;
}

/** Đã đọc thẻ giới thiệu: tạo thẻ ôn (chưa ôn lần nào, đến hạn ngay) nếu chưa có. Trả về id thẻ. */
export async function introduceGrammar(db: D1Database, userId: number, grammarId: number, now: Date): Promise<number> {
  const card = newCard(now);
  await db.batch([
    db
      .prepare(
        `INSERT INTO srs_cards (user_id, item_type, item_id, skill, fsrs_state_json, due_at)
         VALUES (?, 'grammar', ?, 'grammar', ?, ?) ON CONFLICT (user_id, item_type, item_id, skill) DO NOTHING`,
      )
      .bind(userId, grammarId, serializeCard(card), Math.floor(card.due.getTime() / 1000)),
    db
      .prepare(
        `INSERT INTO user_items (user_id, item_type, item_id, status, updated_at) VALUES (?, 'grammar', ?, 'learning', unixepoch())
         ON CONFLICT (user_id, item_type, item_id) DO NOTHING`,
      )
      .bind(userId, grammarId),
  ]);
  const row = await db
    .prepare("SELECT id FROM srs_cards WHERE user_id = ? AND item_type = 'grammar' AND item_id = ? AND skill = 'grammar'")
    .bind(userId, grammarId)
    .first<{ id: number }>();
  return row!.id;
}

/** Chấm thẻ ngữ pháp sau câu sắp xếp có mục tiêu là điểm đó. Chưa giới thiệu (chưa có thẻ) thì không tạo. */
export async function reviewGrammar(
  db: D1Database,
  userId: number,
  grammarId: number,
  rating: 1 | 3,
  now: Date,
): Promise<{ cardId: number; due: Date } | null> {
  const row = await db
    .prepare(
      "SELECT id, fsrs_state_json FROM srs_cards WHERE user_id = ? AND item_type = 'grammar' AND item_id = ? AND skill = 'grammar'",
    )
    .bind(userId, grammarId)
    .first<{ id: number; fsrs_state_json: string }>();
  if (!row) return null;
  const card = review(parseCard(row.fsrs_state_json), rating, now);
  await db
    .prepare("UPDATE srs_cards SET fsrs_state_json = ?, due_at = ?, last_review_at = ? WHERE id = ?")
    .bind(serializeCard(card), Math.floor(card.due.getTime() / 1000), Math.floor(now.getTime() / 1000), row.id)
    .run();
  return { cardId: row.id, due: card.due };
}
