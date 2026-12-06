// Giai đoạn 7: AI sinh ngân hàng câu hỏi (question_bank) theo batch ban đêm. PLAN.md mục 4.3.
//
// - Input: từ / điểm ngữ pháp mục tiêu (Unit sắp học, từ sắp đến hạn ôn) + từ người học đã biết (i+1).
// - Output LLM: JSON, validate bằng Zod (@cl/shared), rồi kiểm tra:
//   * mọi mảnh câu tách được thành từ trong bảng words có cấp ≤ cấp mục tiêu (khớp dài nhất từ trái sang),
//   * đáp án nằm trong các lựa chọn, phương án nhiễu là từ có thật trong bảng words,
//   * không trùng câu đã có (khoá unique (type, text_key)).
// - Chỉ chạy trong cron (runQuestionGen), không gọi LLM khi người dùng đang làm bài.
import {
  MAX_HSK_LEVEL,
  fillBlankPayloadSchema,
  genBatchSchema,
  genFillBlankItemSchema,
  genReorderItemSchema,
  isPunct,
  reorderPayloadSchema,
  stripPunct,
  type FillBlankPayload,
  type ReorderPayload,
} from "@cl/shared";
import { shortMeaning } from "./exercise-builder";
import type { LlmClient, ResponseSchema } from "./llm";
import type { PathJson } from "./path-builder";

// ───────────────────────── Tham số batch ─────────────────────────

/** Số lần gọi LLM tối đa mỗi đêm (tổng mọi người dùng). */
export const MAX_CALLS_PER_RUN = 3;
/** Giữ ít nhất ngần này câu sắp xếp AI chưa làm (cấp ≤ Unit sắp học) cho mỗi người. */
export const REORDER_STOCK = 30;
/** Số câu sắp xếp mỗi mục tiêu, số mục tiêu mỗi lần gọi (≈ 16–20 câu / lần gọi). */
export const REORDER_PER_TARGET = 2;
export const REORDER_TARGETS_PER_CALL = 10;
export const FILL_TARGETS_PER_CALL = 20;
/** Số Unit tính từ Unit hiện tại được coi là "sắp học". */
export const UPCOMING_UNITS = 3;
/** Câu điền từ cho từ có thẻ nhận diện đến hạn trong ngần này ngày. */
const DUE_SOON_DAYS = 7;
/** Số mảnh cần xếp (không tính dấu câu cuối) và độ dài tối đa một mảnh. */
const REORDER_MIN_PIECES = 3;
const REORDER_MAX_PIECES = 12;
const REORDER_MAX_PIECE_LEN = 6;
const END_PUNCT = new Set(["。", "？", "！"]);
const MID_PUNCT = new Set(["，", "、"]);

// ───────────────────────── Từ điển + tách từ ─────────────────────────

export type DictEntry = { id: number; level: number };
export type Dict = { words: Map<string, DictEntry>; maxLen: number };

export async function loadDict(db: D1Database): Promise<Dict> {
  const { results } = await db.prepare("SELECT id, hanzi, hsk_level FROM words").all<{ id: number; hanzi: string; hsk_level: number }>();
  return buildDict(results.map((r) => ({ id: r.id, hanzi: r.hanzi, level: r.hsk_level })));
}

export function buildDict(rows: { id: number; hanzi: string; level: number }[]): Dict {
  const words = new Map<string, DictEntry>();
  let maxLen = 1;
  for (const r of rows) {
    words.set(r.hanzi, { id: r.id, level: r.level });
    maxLen = Math.max(maxLen, [...r.hanzi].length);
  }
  return { words, maxLen };
}

/**
 * Tách một mảnh thành các từ có trong từ điển với cấp ≤ maxLevel (khớp dài nhất từ trái sang).
 * null nếu có phần không tách được (từ ngoài HSK, từ cấp cao hơn, chữ số / chữ Latin...).
 */
export function segment(token: string, dict: Dict, maxLevel: number): string[] | null {
  const chars = [...token];
  const out: string[] = [];
  let i = 0;
  while (i < chars.length) {
    let matched = 0;
    for (let len = Math.min(dict.maxLen, chars.length - i); len >= 1; len--) {
      const e = dict.words.get(chars.slice(i, i + len).join(""));
      if (e && e.level <= maxLevel) {
        matched = len;
        break;
      }
    }
    if (matched === 0) return null;
    out.push(chars.slice(i, i + matched).join(""));
    i += matched;
  }
  return out;
}

/** Lý do vi phạm từ vựng (mảnh đầu tiên không tách được), hoặc null nếu mọi mảnh hợp lệ. */
export function checkVocab(tokens: string[], dict: Dict, maxLevel: number): string | null {
  for (const t of tokens) {
    if (isPunct(t)) continue;
    if (!segment(t, dict, maxLevel)) return t;
  }
  return null;
}

// ───────────────────────── Validate từng câu ─────────────────────────

export type NewQuestion =
  | { type: "reorder"; payload: ReorderPayload; targetItemType: "word" | "grammar"; targetItemId: number; level: number; textKey: string }
  | { type: "fill_blank"; payload: FillBlankPayload; targetItemType: "word"; targetItemId: number; level: number; textKey: string };

export type RejectReason =
  | "schema"
  | "target"
  | "punct"
  | "length"
  | "vocab"
  | "missing_target"
  | "blank"
  | "distractors";

export type Validated = { ok: true; q: NewQuestion } | { ok: false; reason: RejectReason; detail?: string };

export type ReorderTarget = {
  /** Mã gửi cho LLM: "G<id>" (ngữ pháp) hoặc "W<id>" (từ). */
  code: string;
  kind: "grammar" | "word";
  id: number;
  level: number;
  /** Dòng mô tả mục tiêu trong prompt. */
  describe: string;
  /** Với từ: chữ Hán phải xuất hiện trong câu. */
  hanzi?: string;
};

export type FillTarget = { wordId: number; hanzi: string; pinyin: string; meaning: string; level: number };

function cleanTokens(tokens: string[]): string[] {
  return tokens.map((t) => t.trim()).filter((t) => t.length > 0);
}

/** Dấu câu: không đứng đầu, không liền nhau; giữa câu chỉ "，" "、"; cuối câu (nếu có) là 。？！ */
function punctOk(tokens: string[]): boolean {
  if (tokens.length === 0 || isPunct(tokens[0]!)) return false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (!isPunct(t)) {
      // Mảnh chữ không được chứa dấu câu dính kèm.
      if ([...t].some((ch) => isPunct(ch))) return false;
      continue;
    }
    if (isPunct(tokens[i - 1]!)) return false;
    const last = i === tokens.length - 1;
    if (last ? !END_PUNCT.has(t) && !MID_PUNCT.has(t) : !MID_PUNCT.has(t)) return false;
    if (last && MID_PUNCT.has(t)) return false;
  }
  return true;
}

export function validateReorder(raw: unknown, targets: Map<string, ReorderTarget>, dict: Dict): Validated {
  const r = genReorderItemSchema.safeParse(raw);
  if (!r.success) return { ok: false, reason: "schema" };
  const target = targets.get(r.data.target.trim());
  if (!target) return { ok: false, reason: "target", detail: r.data.target };
  const tokens = cleanTokens(r.data.tokens);
  if (!punctOk(tokens)) return { ok: false, reason: "punct", detail: tokens.join(" ") };
  const pieces = END_PUNCT.has(tokens[tokens.length - 1]!) ? tokens.slice(0, -1) : tokens;
  if (pieces.length < REORDER_MIN_PIECES || pieces.length > REORDER_MAX_PIECES || pieces.some((p) => [...p].length > REORDER_MAX_PIECE_LEN)) {
    return { ok: false, reason: "length", detail: tokens.join(" ") };
  }
  if (target.hanzi && !tokens.join("").includes(target.hanzi)) return { ok: false, reason: "missing_target", detail: target.hanzi };
  const bad = checkVocab(tokens, dict, target.level);
  if (bad) return { ok: false, reason: "vocab", detail: bad };

  // Thứ tự thay thế: chỉ giữ cái dùng đúng các mảnh của câu và khác câu chính.
  const sorted = (s: string) => [...stripPunct(s)].sort().join("");
  const main = stripPunct(tokens.join(""));
  const alts = [...new Set((r.data.alts ?? []).map((a) => stripPunct(a.trim())))].filter(
    (a) => a.length > 0 && a !== main && sorted(a) === sorted(main),
  );
  const payload = reorderPayloadSchema.safeParse({ tokens, vi: r.data.vi, alts });
  if (!payload.success) return { ok: false, reason: "schema" };
  return {
    ok: true,
    q: { type: "reorder", payload: payload.data, targetItemType: target.kind, targetItemId: target.id, level: target.level, textKey: main },
  };
}

export function validateFillBlank(raw: unknown, targets: Map<string, FillTarget>, dict: Dict): Validated {
  const r = genFillBlankItemSchema.safeParse(raw);
  if (!r.success) return { ok: false, reason: "schema" };
  const target = targets.get(r.data.target.trim());
  if (!target) return { ok: false, reason: "target", detail: r.data.target };
  const tokens = cleanTokens(r.data.tokens);
  if (!punctOk(tokens)) return { ok: false, reason: "punct", detail: tokens.join(" ") };
  const sentence = tokens.join("");
  const idx = tokens.flatMap((t, i) => (t === target.hanzi ? [i] : []));
  // Từ mục tiêu phải là đúng một mảnh và chỉ xuất hiện một lần trong câu.
  if (idx.length !== 1 || sentence.split(target.hanzi).length !== 2) return { ok: false, reason: "blank", detail: sentence };
  const bad = checkVocab(tokens, dict, target.level);
  if (bad) return { ok: false, reason: "vocab", detail: bad };

  const options = [{ id: target.wordId, hanzi: target.hanzi }];
  for (const d of r.data.distractors.map((x) => x.trim())) {
    if (options.length >= 4) break;
    const e = dict.words.get(d);
    if (!e || e.level > target.level || sentence.includes(d) || options.some((o) => o.hanzi === d)) continue;
    options.push({ id: e.id, hanzi: d });
  }
  if (options.length < 3) return { ok: false, reason: "distractors", detail: r.data.distractors.join(",") };

  const payload = fillBlankPayloadSchema.safeParse({ tokens, blankIndex: idx[0]!, vi: r.data.vi, answerId: target.wordId, options });
  if (!payload.success) return { ok: false, reason: "schema" };
  return {
    ok: true,
    q: {
      type: "fill_blank",
      payload: payload.data,
      targetItemType: "word",
      targetItemId: target.wordId,
      level: target.level,
      textKey: `${stripPunct(sentence)}|${target.hanzi}`,
    },
  };
}

// ───────────────────────── Prompt ─────────────────────────

export const SYSTEM_PROMPT = `You write practice sentences for Vietnamese adults learning Mandarin Chinese, following the HSK 3.0 standard (levels 1-${MAX_HSK_LEVEL}).
Rules:
- Simplified Chinese only. Natural, everyday, self-contained sentences. Do not copy dialogues, texts or exercises from any textbook.
- Use only vocabulary from HSK 3.0 at the given level or lower. Strongly prefer words the learner already knows (listed in the prompt), plus the target.
- No personal names, brand names or place names (except 中国, 北京). Refer to people with pronouns or common nouns (朋友, 老师, 妈妈...). No Arabic numerals or Latin letters: write numbers in Chinese characters.
- "tokens": the sentence split into words exactly as words appear in an HSK word list, e.g. ["我","喜欢","喝","茶","。"]. Concatenating the tokens must give the full sentence. Final punctuation (。？！) is its own token; a comma (，) between clauses is its own token.
- "vi": a natural Vietnamese translation of the sentence.
Return only JSON matching the response schema.`;

const STR = { type: "STRING" };
const STR_ARR = { type: "ARRAY", items: STR };

export const REORDER_RESPONSE_SCHEMA: ResponseSchema = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      minItems: 1,
      items: {
        type: "OBJECT",
        properties: { target: STR, tokens: STR_ARR, vi: STR, alts: STR_ARR },
        required: ["target", "tokens", "vi", "alts"],
        propertyOrdering: ["target", "tokens", "vi", "alts"],
      },
    },
  },
  required: ["items"],
};

export const FILL_RESPONSE_SCHEMA: ResponseSchema = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      minItems: 1,
      items: {
        type: "OBJECT",
        properties: { target: STR, tokens: STR_ARR, vi: STR, distractors: STR_ARR },
        required: ["target", "tokens", "vi", "distractors"],
        propertyOrdering: ["target", "tokens", "vi", "distractors"],
      },
    },
  },
  required: ["items"],
};

/** Độ dài câu (số từ, không tính dấu câu) gợi ý theo cấp. */
function lengthHint(level: number): string {
  return level <= 2 ? "3-7" : level === 3 ? "4-9" : "5-12";
}

function knownLine(known: string[]): string {
  return known.length > 0 ? `Learner already knows: ${known.join("、")}` : "Learner is a beginner: keep sentences very simple.";
}

export function reorderPrompt(level: number, targets: ReorderTarget[], known: string[], avoid: string[]): string {
  return [
    `HSK level: ${level} (use only HSK 3.0 words of level ${level} or lower).`,
    `Task: sentence-ordering exercises. For EACH target below write ${REORDER_PER_TARGET} different sentences that clearly practise the target. Length: ${lengthHint(level)} word tokens (not counting punctuation).`,
    `"target": copy the target code exactly (e.g. "G12" or "W345").`,
    `"alts": other word orders using exactly the same tokens that are ALSO fully grammatical and natural, joined without spaces and without final punctuation. Use [] when the order is unique.`,
    "Targets:",
    ...targets.map((t) => `- ${t.code}: ${t.describe}`),
    knownLine(known),
    ...(avoid.length > 0 ? [`Do not repeat these existing sentences: ${avoid.join(" / ")}`] : []),
  ].join("\n");
}

export function fillPrompt(level: number, targets: FillTarget[], known: string[], avoid: string[]): string {
  return [
    `HSK level: ${level} (use only HSK 3.0 words of level ${level} or lower).`,
    `Task: fill-in-the-blank exercises. For EACH target word below write 1 sentence (${lengthHint(level)} word tokens) in which the target word appears exactly once, as its own token, and the context makes it the only correct choice.`,
    `"target": the target word in Chinese characters exactly as given.`,
    `"distractors": 3 other HSK 3.0 words (level ${level} or lower), ideally the same part of speech as the target, that are clearly WRONG in this sentence (by grammar or meaning). They must not appear in the sentence. Check each one: if putting it in the blank still gives a correct, sensible sentence (e.g. another measure word or another object that also fits), replace it. Do not use the other target words as distractors.`,
    "Targets:",
    ...targets.map((t) => `- ${t.hanzi} (${t.pinyin}): ${t.meaning}`),
    knownLine(known),
    ...(avoid.length > 0 ? [`Do not repeat these existing sentences: ${avoid.join(" / ")}`] : []),
  ].join("\n");
}

// ───────────────────────── Gọi LLM + lưu ─────────────────────────

export type GenStats = {
  calls: number;
  returned: number;
  inserted: number;
  duplicates: number;
  rejected: Partial<Record<RejectReason, number>>;
  /** Vài ví dụ bị loại để debug prompt (tối đa 10). */
  samples: string[];
  errors: string[];
};

export const emptyStats = (): GenStats => ({ calls: 0, returned: 0, inserted: 0, duplicates: 0, rejected: {}, samples: [], errors: [] });

export function mergeStats(a: GenStats, b: GenStats): GenStats {
  const rejected = { ...a.rejected };
  for (const [k, v] of Object.entries(b.rejected)) rejected[k as RejectReason] = (rejected[k as RejectReason] ?? 0) + (v ?? 0);
  return {
    calls: a.calls + b.calls,
    returned: a.returned + b.returned,
    inserted: a.inserted + b.inserted,
    duplicates: a.duplicates + b.duplicates,
    rejected,
    samples: [...a.samples, ...b.samples].slice(0, 10),
    errors: [...a.errors, ...b.errors],
  };
}

/** Chèn câu hợp lệ; câu trùng (type, text_key) bị bỏ qua. Trả về số câu chèn được. */
export async function insertQuestions(db: D1Database, qs: NewQuestion[], model: string): Promise<number> {
  if (qs.length === 0) return 0;
  const stmt = db.prepare(
    `INSERT INTO question_bank (type, payload_json, target_item_type, target_item_id, level, text_key, source, model)
     VALUES (?, ?, ?, ?, ?, ?, 'ai', ?) ON CONFLICT (type, text_key) DO NOTHING`,
  );
  const res = await db.batch(
    qs.map((q) => stmt.bind(q.type, JSON.stringify(q.payload), q.targetItemType, q.targetItemId, q.level, q.textKey, model)),
  );
  return res.reduce((n, r) => n + (r.meta.changes ?? 0), 0);
}

async function runJob(
  db: D1Database,
  llm: LlmClient,
  prompt: string,
  schema: ResponseSchema,
  validate: (raw: unknown) => Validated,
): Promise<GenStats> {
  const stats = emptyStats();
  stats.calls = 1;
  let raw: unknown;
  try {
    raw = await llm.generateJson({ system: SYSTEM_PROMPT, prompt, schema });
  } catch (err) {
    stats.errors.push(err instanceof Error ? err.message : String(err));
    return stats;
  }
  const batch = genBatchSchema.safeParse(raw);
  if (!batch.success) {
    stats.rejected.schema = 1;
    return stats;
  }
  stats.returned = batch.data.items.length;
  const ok: NewQuestion[] = [];
  const keys = new Set<string>();
  for (const item of batch.data.items) {
    const v = validate(item);
    if (!v.ok) {
      stats.rejected[v.reason] = (stats.rejected[v.reason] ?? 0) + 1;
      if (stats.samples.length < 10) stats.samples.push(`${v.reason}: ${v.detail ?? ""}`);
      continue;
    }
    if (keys.has(`${v.q.type}|${v.q.textKey}`)) continue;
    keys.add(`${v.q.type}|${v.q.textKey}`);
    ok.push(v.q);
  }
  stats.inserted = await insertQuestions(db, ok, llm.model);
  stats.duplicates = batch.data.items.length - Object.values(stats.rejected).reduce((a, b) => a + (b ?? 0), 0) - stats.inserted;
  return stats;
}

export async function generateReorder(
  db: D1Database,
  llm: LlmClient,
  dict: Dict,
  level: number,
  targets: ReorderTarget[],
  known: string[],
  avoid: string[] = [],
): Promise<GenStats> {
  const map = new Map(targets.map((t) => [t.code, t]));
  return runJob(db, llm, reorderPrompt(level, targets, known, avoid), REORDER_RESPONSE_SCHEMA, (raw) => validateReorder(raw, map, dict));
}

export async function generateFillBlank(
  db: D1Database,
  llm: LlmClient,
  dict: Dict,
  level: number,
  targets: FillTarget[],
  known: string[],
  avoid: string[] = [],
): Promise<GenStats> {
  const map = new Map(targets.map((t) => [t.hanzi, t]));
  return runJob(db, llm, fillPrompt(level, targets, known, avoid), FILL_RESPONSE_SCHEMA, (raw) => validateFillBlank(raw, map, dict));
}

// ───────────────────────── Nhu cầu của từng người dùng ─────────────────────────

type WordNeedRow = {
  id: number;
  hanzi: string;
  pinyin: string;
  meaning_en: string;
  meaning_vi: string | null;
  hsk_level: number;
  n_fill: number;
  n_reorder: number;
};

export type Needs = { reorder: ReorderTarget[]; fill: FillTarget[]; known: string[] };

const toFillTarget = (w: WordNeedRow): FillTarget => ({
  wordId: w.id,
  hanzi: w.hanzi,
  pinyin: w.pinyin,
  meaning: shortMeaning(w.meaning_vi, w.meaning_en),
  level: w.hsk_level,
});

const WORD_NEED_COLS = `w.id, w.hanzi, w.pinyin, w.meaning_en, w.meaning_vi, w.hsk_level,
  (SELECT COUNT(*) FROM question_bank q WHERE q.type = 'fill_blank' AND q.quality_flag = 'ok' AND q.target_item_type = 'word' AND q.target_item_id = w.id) AS n_fill,
  (SELECT COUNT(*) FROM question_bank q WHERE q.type = 'reorder' AND q.quality_flag = 'ok' AND q.target_item_type = 'word' AND q.target_item_id = w.id) AS n_reorder`;

/**
 * Mục tiêu cần sinh cho một người: Unit hiện tại + (UPCOMING_UNITS - 1) Unit kế tiếp trong lộ trình.
 * - Sắp xếp câu: chỉ khi kho câu AI chưa làm (cấp ≤ cấp Unit sắp học) < REORDER_STOCK. Ưu tiên điểm ngữ pháp
 *   còn < 2 câu, sau đó tới từ của Unit chưa có câu nào.
 * - Điền từ: từ có thẻ nhận diện sắp đến hạn + từ của Unit sắp học, chưa có câu điền từ nào.
 */
export async function computeNeeds(
  db: D1Database,
  userId: number,
  path: PathJson,
  currentUnitId: number | null,
  now: Date,
): Promise<Needs> {
  const nowSec = Math.floor(now.getTime() / 1000);
  const idx = Math.max(0, path.units.findIndex((u) => u.unitId === currentUnitId));
  const upcoming = path.units.slice(idx, idx + UPCOMING_UNITS);
  const unitIds = upcoming.map((u) => u.unitId);
  const rank = new Map(unitIds.map((id, i) => [id, i]));
  const maxLevel = Math.max(1, ...upcoming.map((u) => u.level));
  const ph = unitIds.map(() => "?").join(",");

  const [grammarRes, unitWordsRes, dueRes, stockRow, knownRes] = await Promise.all([
    unitIds.length === 0
      ? Promise.resolve({ results: [] as { id: number; unit_id: number; hsk_level: number; title: string; structure: string; ex: string | null; n: number }[] })
      : db
          .prepare(
            `SELECT g.id, ui.unit_id, g.hsk_level, g.title, g.structure,
               (SELECT e.zh FROM examples e WHERE e.item_type = 'grammar' AND e.item_id = g.id ORDER BY e.order_no LIMIT 1) AS ex,
               (SELECT COUNT(*) FROM question_bank q WHERE q.type = 'reorder' AND q.quality_flag = 'ok'
                  AND q.target_item_type = 'grammar' AND q.target_item_id = g.id) AS n
             FROM unit_items ui JOIN grammar_points g ON g.id = ui.item_id
             WHERE ui.item_type = 'grammar' AND ui.unit_id IN (${ph})
             ORDER BY ui.order_no`,
          )
          .bind(...unitIds)
          .all<{ id: number; unit_id: number; hsk_level: number; title: string; structure: string; ex: string | null; n: number }>(),
    unitIds.length === 0
      ? Promise.resolve({ results: [] as (WordNeedRow & { unit_id: number })[] })
      : db
          .prepare(
            `SELECT ${WORD_NEED_COLS}, ui.unit_id FROM unit_items ui JOIN words w ON w.id = ui.item_id
             WHERE ui.item_type = 'word' AND ui.unit_id IN (${ph}) ORDER BY ui.order_no`,
          )
          .bind(...unitIds)
          .all<WordNeedRow & { unit_id: number }>(),
    db
      .prepare(
        `SELECT ${WORD_NEED_COLS} FROM srs_cards c JOIN words w ON w.id = c.item_id
         WHERE c.user_id = ? AND c.item_type = 'word' AND c.skill = 'recog' AND c.due_at <= ?
         ORDER BY c.due_at LIMIT 60`,
      )
      .bind(userId, nowSec + DUE_SOON_DAYS * 86_400)
      .all<WordNeedRow>(),
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM question_bank q
         WHERE q.type = 'reorder' AND q.quality_flag = 'ok' AND q.source = 'ai' AND q.level <= ?
           AND NOT EXISTS (SELECT 1 FROM attempts a WHERE a.user_id = ? AND a.question_id = q.id)`,
      )
      .bind(maxLevel, userId)
      .first<{ n: number }>(),
    // Từ đã biết / đang học (i+1): tần suất cao trước.
    db
      .prepare(
        `SELECT w.hanzi, w.hsk_level FROM words w
         WHERE w.id IN (SELECT item_id FROM user_items WHERE user_id = ? AND item_type = 'word' AND status != 'new')
            OR w.id IN (SELECT item_id FROM srs_cards WHERE user_id = ? AND item_type = 'word')
         ORDER BY w.frequency IS NULL, w.frequency LIMIT 400`,
      )
      .bind(userId, userId)
      .all<{ hanzi: string; hsk_level: number }>(),
  ]);

  const unitWords = [...unitWordsRes.results].sort((a, b) => rank.get(a.unit_id)! - rank.get(b.unit_id)!);
  const grammar = [...grammarRes.results].sort((a, b) => rank.get(a.unit_id)! - rank.get(b.unit_id)!);

  // Sắp xếp câu
  const reorder: ReorderTarget[] = [];
  const stock = stockRow?.n ?? 0;
  if (stock < REORDER_STOCK) {
    const wanted = Math.ceil((REORDER_STOCK - stock) / REORDER_PER_TARGET);
    for (const g of grammar.filter((x) => x.n < REORDER_PER_TARGET).sort((a, b) => a.n - b.n)) {
      if (reorder.length >= wanted) break;
      reorder.push({
        code: `G${g.id}`,
        kind: "grammar",
        id: g.id,
        level: g.hsk_level,
        describe: `grammar point "${g.title}" — structure: ${g.structure}${g.ex ? ` — example: ${g.ex}` : ""}`,
      });
    }
    for (const w of unitWords) {
      if (reorder.length >= wanted) break;
      if (w.n_reorder > 0) continue;
      reorder.push({
        code: `W${w.id}`,
        kind: "word",
        id: w.id,
        level: w.hsk_level,
        hanzi: w.hanzi,
        describe: `word ${w.hanzi} (${w.pinyin}): ${shortMeaning(w.meaning_vi, w.meaning_en)}`,
      });
    }
  }

  // Điền từ
  const fill: FillTarget[] = [];
  const seen = new Set<number>();
  for (const w of [...dueRes.results, ...unitWords]) {
    if (w.n_fill > 0 || seen.has(w.id)) continue;
    seen.add(w.id);
    fill.push(toFillTarget(w));
  }

  return { reorder, fill, known: knownRes.results.map((r) => r.hanzi) };
}

/** Chia mục tiêu thành từng lần gọi: cùng cấp, tối đa `size` mục tiêu. */
function chunkByLevel<T extends { level: number }>(items: T[], size: number): { level: number; items: T[] }[] {
  const byLevel = new Map<number, T[]>();
  for (const t of items) byLevel.set(t.level, [...(byLevel.get(t.level) ?? []), t]);
  const out: { level: number; items: T[] }[] = [];
  for (const [level, list] of [...byLevel.entries()].sort((a, b) => a[0] - b[0])) {
    for (let i = 0; i < list.length; i += size) out.push({ level, items: list.slice(i, i + size) });
  }
  return out;
}

/** Câu đã có trong kho cho các mục tiêu này (để LLM tránh lặp). */
async function existingSentences(db: D1Database, type: "reorder" | "fill_blank", targets: { kind: string; id: number }[]): Promise<string[]> {
  if (targets.length === 0) return [];
  const conds = targets.map(() => "(target_item_type = ? AND target_item_id = ?)").join(" OR ");
  const { results } = await db
    .prepare(`SELECT payload_json FROM question_bank WHERE type = ? AND (${conds}) LIMIT 20`)
    .bind(type, ...targets.flatMap((t) => [t.kind, t.id]))
    .all<{ payload_json: string }>();
  return results.map((r) => (JSON.parse(r.payload_json) as { tokens: string[] }).tokens.join(""));
}

export type RunSummary = GenStats & { users: number };

/**
 * Batch ban đêm: bù kho câu hỏi cho mọi người đã xong onboarding, tối đa `maxCalls` lần gọi LLM.
 * Lần gọi luân phiên sắp xếp câu / điền từ. Lỗi một lần gọi không chặn các lần sau.
 */
export async function runQuestionGen(
  db: D1Database,
  llm: LlmClient,
  opts: { maxCalls?: number; now?: Date } = {},
): Promise<RunSummary> {
  const maxCalls = opts.maxCalls ?? MAX_CALLS_PER_RUN;
  const now = opts.now ?? new Date();
  const { results: users } = await db
    .prepare(
      `SELECT up.user_id, up.current_unit_id, p.path_json
       FROM user_progress up JOIN learning_paths p ON p.id = up.current_path_id
       WHERE up.placement_done = 1`,
    )
    .all<{ user_id: number; current_unit_id: number | null; path_json: string }>();

  let total: GenStats = emptyStats();
  if (users.length === 0 || maxCalls <= 0) return { ...total, users: users.length };
  const dict = await loadDict(db);

  for (const u of users) {
    if (total.calls >= maxCalls) break;
    const needs = await computeNeeds(db, u.user_id, JSON.parse(u.path_json) as PathJson, u.current_unit_id, now);
    const knownAt = (level: number) =>
      needs.known.filter((h) => (dict.words.get(h)?.level ?? 99) <= level).slice(0, 250);

    const reorderJobs = chunkByLevel(needs.reorder, REORDER_TARGETS_PER_CALL);
    const fillJobs = chunkByLevel(needs.fill, FILL_TARGETS_PER_CALL);
    // Luân phiên: sắp xếp, điền từ, sắp xếp, ...
    const jobs: (() => Promise<GenStats>)[] = [];
    for (let i = 0; i < Math.max(reorderJobs.length, fillJobs.length); i++) {
      const r = reorderJobs[i];
      const f = fillJobs[i];
      if (r) {
        jobs.push(async () =>
          generateReorder(db, llm, dict, r.level, r.items, knownAt(r.level), await existingSentences(db, "reorder", r.items)),
        );
      }
      if (f) {
        jobs.push(async () =>
          generateFillBlank(
            db,
            llm,
            dict,
            f.level,
            f.items,
            knownAt(f.level),
            await existingSentences(db, "fill_blank", f.items.map((t) => ({ kind: "word", id: t.wordId }))),
          ),
        );
      }
    }
    for (const job of jobs) {
      if (total.calls >= maxCalls) break;
      total = mergeStats(total, await job());
    }
  }
  return { ...total, users: users.length };
}
