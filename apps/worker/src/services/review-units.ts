// Giai đoạn 10: Unit ôn tập — chèn sau Unit có bài kiểm tra dưới ngưỡng (PLAN.md mục 6.3).
// Trong khi Unit ôn tập còn mở, bài hằng ngày thêm câu ôn cho các từ của nó (session-planner.ts).
// Một từ "ôn xong" khi đã có lượt đúng ở dạng nhận diện (trắc nghiệm / điền từ) VÀ lượt đúng ở dạng nghe,
// tính từ lúc tạo Unit ôn tập. Ôn xong mọi từ thì mở lại bài kiểm tra Unit; làm lại đạt thì Unit ôn tập đóng.

export type ReviewUnitRow = {
  id: number;
  unit_id: number;
  assessment_id: number | null;
  word_ids_json: string;
  status: "active" | "passed" | "replaced";
  created_at: number;
};

export type ReviewUnitState = ReviewUnitRow & { wordIds: number[]; cleared: Set<number> };

/** Số từ tối đa của một Unit ôn tập; ít hơn ngưỡng dưới thì bù bằng từ khác của Unit. */
export const REVIEW_MAX_WORDS = 15;
export const REVIEW_MIN_WORDS = 6;

export async function activeReviewUnits(db: D1Database, userId: number): Promise<ReviewUnitState[]> {
  const { results } = await db
    .prepare(
      `SELECT id, unit_id, assessment_id, word_ids_json, status, created_at FROM review_units
       WHERE user_id = ? AND status = 'active' ORDER BY id`,
    )
    .bind(userId)
    .all<ReviewUnitRow>();
  const out: ReviewUnitState[] = [];
  for (const r of results) {
    const wordIds = JSON.parse(r.word_ids_json) as number[];
    out.push({ ...r, wordIds, cleared: await clearedWords(db, userId, wordIds, r.created_at) });
  }
  return out;
}

/** Từ đã ôn xong kể từ `sinceSec`: có lượt đúng nhận diện (mcq / điền từ) và lượt đúng nghe. */
export async function clearedWords(db: D1Database, userId: number, wordIds: number[], sinceSec: number): Promise<Set<number>> {
  if (wordIds.length === 0) return new Set();
  const { results } = await db
    .prepare(
      `SELECT item_id, SUM(exercise_type IN ('mcq', 'fill_blank')) AS r, SUM(exercise_type = 'listening') AS l
       FROM attempts
       WHERE user_id = ? AND item_type = 'word' AND correct = 1 AND created_at >= ?
         AND item_id IN (${wordIds.map(() => "?").join(",")})
       GROUP BY item_id`,
    )
    .bind(userId, sinceSec, ...wordIds)
    .all<{ item_id: number; r: number; l: number }>();
  return new Set(results.filter((x) => x.r > 0 && x.l > 0).map((x) => x.item_id));
}

/** Từ của các Unit ôn tập đang mở mà chưa ôn xong — bài hằng ngày ưu tiên đưa vào. */
export async function reviewFocusWords(db: D1Database, userId: number): Promise<number[]> {
  const units = await activeReviewUnits(db, userId);
  const out: number[] = [];
  for (const u of units) for (const id of u.wordIds) if (!u.cleared.has(id) && !out.includes(id)) out.push(id);
  return out;
}

/**
 * Chọn từ cho Unit ôn tập: các từ làm sai trước; ít hơn REVIEW_MIN_WORDS thì bù bằng từ khác của Unit
 * có độ ổn định FSRS (thẻ nhận diện) thấp nhất. Tối đa REVIEW_MAX_WORDS.
 */
export function pickReviewWords(wrong: number[], unitWords: { id: number; stability: number | null }[]): number[] {
  const out = [...new Set(wrong)].slice(0, REVIEW_MAX_WORDS);
  if (out.length >= REVIEW_MIN_WORDS) return out;
  const rest = unitWords
    .filter((w) => !out.includes(w.id))
    .sort((a, b) => (a.stability ?? 0) - (b.stability ?? 0) || a.id - b.id);
  for (const w of rest) {
    if (out.length >= REVIEW_MIN_WORDS) break;
    out.push(w.id);
  }
  return out;
}
