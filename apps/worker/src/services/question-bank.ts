// Giai đoạn 7: đọc ngân hàng câu hỏi (question_bank) — chọn câu cho bài, dựng PracticeItem, chấm điểm.
// Sinh câu (gọi LLM) nằm ở question-gen.ts và chỉ chạy trong cron ban đêm.
import {
  FILL_BLANK_MARK,
  fillBlankPayloadSchema,
  isPunct,
  reorderPayloadSchema,
  stripPunct,
  type FillBlankPayload,
  type PracticeItem,
  type ReorderPayload,
} from "@cl/shared";

export type QuestionRow = {
  id: number;
  type: "reorder" | "fill_blank";
  payload_json: string;
  target_item_type: "word" | "grammar" | null;
  target_item_id: number | null;
  level: number;
  quality_flag: "ok" | "reported" | "rejected";
  source: "ai" | "manual";
};

export const Q_COLS = "id, type, payload_json, target_item_type, target_item_id, level, quality_flag, source";
const CHUNK = 50; // D1 giới hạn số tham số bind mỗi câu lệnh

export async function getQuestion(db: D1Database, id: number): Promise<QuestionRow | null> {
  return db.prepare(`SELECT ${Q_COLS} FROM question_bank WHERE id = ?`).bind(id).first<QuestionRow>();
}

export async function getQuestions(db: D1Database, ids: number[]): Promise<Map<number, QuestionRow>> {
  const out = new Map<number, QuestionRow>();
  const uniq = [...new Set(ids)];
  for (let i = 0; i < uniq.length; i += CHUNK) {
    const part = uniq.slice(i, i + CHUNK);
    const { results } = await db
      .prepare(`SELECT ${Q_COLS} FROM question_bank WHERE id IN (${part.map(() => "?").join(",")})`)
      .bind(...part)
      .all<QuestionRow>();
    for (const r of results) out.set(r.id, r);
  }
  return out;
}

export function parseReorder(row: QuestionRow): ReorderPayload | null {
  if (row.type !== "reorder") return null;
  const r = reorderPayloadSchema.safeParse(JSON.parse(row.payload_json));
  return r.success ? r.data : null;
}

export function parseFillBlank(row: QuestionRow): FillBlankPayload | null {
  if (row.type !== "fill_blank") return null;
  const r = fillBlankPayloadSchema.safeParse(JSON.parse(row.payload_json));
  return r.success ? r.data : null;
}

/** Mảnh cần xếp: bỏ dấu câu ở cuối (hiển thị cố định), giữ dấu phẩy giữa câu. */
export function reorderTokens(p: ReorderPayload): string[] {
  const t = [...p.tokens];
  if (t.length > 0 && isPunct(t[t.length - 1]!)) t.pop();
  return t;
}

/** Đáp án có khớp một trong các thứ tự đúng không (so sau khi bỏ dấu câu). */
export function isCorrectOrder(p: ReorderPayload, tokens: string[]): boolean {
  const answer = stripPunct(tokens.join(""));
  return answer === stripPunct(reorderTokens(p).join("")) || p.alts.some((a) => stripPunct(a) === answer);
}

function shuffle<T>(arr: T[], rand: () => number = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Xáo các mảnh câu, tránh ra đúng thứ tự gốc. */
export function shuffledTokens(correct: string[]): string[] {
  let tokens = shuffle(correct);
  for (let i = 0; i < 5 && correct.length > 1 && tokens.join("") === correct.join(""); i++) {
    tokens = shuffle(correct);
  }
  return tokens;
}

export function reorderItem(row: QuestionRow): PracticeItem | null {
  const p = parseReorder(row);
  if (!p) return null;
  return {
    type: "reorder",
    key: `reorder-${row.id}`,
    isNew: false,
    sentenceId: row.id,
    translation: p.vi,
    tokens: shuffledTokens(reorderTokens(p)),
  };
}

export function fillBlankItem(row: QuestionRow): PracticeItem | null {
  const p = parseFillBlank(row);
  if (!p) return null;
  const sentence = p.tokens.map((t, i) => (i === p.blankIndex ? FILL_BLANK_MARK : t)).join("");
  return {
    type: "fill_blank",
    key: `fill_blank-${row.id}`,
    isNew: false,
    questionId: row.id,
    sentence,
    options: shuffle(p.options.map((o) => ({ id: o.id, label: o.hanzi }))),
  };
}

/**
 * Câu sắp xếp cho người học, cấp ≤ `level`: câu chưa làm trước (AI trước câu mẫu, cấp cao trước),
 * rồi tới câu đã làm lâu nhất. Chỉ lấy câu quality_flag = 'ok'.
 */
export async function pickReorderIds(db: D1Database, userId: number, level: number, limit: number): Promise<number[]> {
  const { results } = await db
    .prepare(
      `SELECT q.id FROM question_bank q
       LEFT JOIN (SELECT question_id, MAX(created_at) AS last FROM attempts
                  WHERE user_id = ? AND question_id IS NOT NULL GROUP BY question_id) a ON a.question_id = q.id
       WHERE q.type = 'reorder' AND q.quality_flag = 'ok' AND q.level <= ?
       ORDER BY a.last IS NOT NULL, a.last, q.source = 'manual', q.level DESC, random()
       LIMIT ?`,
    )
    .bind(userId, level, limit)
    .all<{ id: number }>();
  return results.map((r) => r.id);
}

/** Câu điền từ cho từng từ (wordId → questionId): ưu tiên câu người học làm ít lần nhất. */
export async function pickFillBlankForWords(db: D1Database, userId: number, wordIds: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const uniq = [...new Set(wordIds)];
  for (let i = 0; i < uniq.length; i += CHUNK) {
    const part = uniq.slice(i, i + CHUNK);
    const { results } = await db
      .prepare(
        `SELECT q.id, q.target_item_id AS word_id FROM question_bank q
         LEFT JOIN (SELECT question_id, COUNT(*) AS n FROM attempts
                    WHERE user_id = ? AND question_id IS NOT NULL GROUP BY question_id) a ON a.question_id = q.id
         WHERE q.type = 'fill_blank' AND q.quality_flag = 'ok' AND q.target_item_type = 'word'
           AND q.target_item_id IN (${part.map(() => "?").join(",")})
         ORDER BY COALESCE(a.n, 0), random()`,
      )
      .bind(userId, ...part)
      .all<{ id: number; word_id: number }>();
    for (const r of results) if (!out.has(r.word_id)) out.set(r.word_id, r.id);
  }
  return out;
}

/** Trang /practice: câu điền từ có từ mục tiêu ở đúng `level`, câu làm ít lần nhất trước. */
export async function pickFillBlankAtLevel(db: D1Database, userId: number, level: number, limit: number): Promise<QuestionRow[]> {
  const { results } = await db
    .prepare(
      `SELECT ${Q_COLS.split(", ").map((c) => `q.${c}`).join(", ")} FROM question_bank q
       LEFT JOIN (SELECT question_id, COUNT(*) AS n FROM attempts
                  WHERE user_id = ? AND question_id IS NOT NULL GROUP BY question_id) a ON a.question_id = q.id
       WHERE q.type = 'fill_blank' AND q.quality_flag = 'ok' AND q.level = ?
       ORDER BY COALESCE(a.n, 0), random()
       LIMIT ?`,
    )
    .bind(userId, level, limit)
    .all<QuestionRow>();
  return results;
}
