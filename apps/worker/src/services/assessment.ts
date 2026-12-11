// Giai đoạn 10: kiểm tra cuối Unit, kiểm tra vượt (nhảy cóc), đề thi thử rút gọn. PLAN.md mục 6.2, 6.3.
// - Câu hỏi dựng từ dữ liệu có sẵn: từ của Unit / cấp, câu ví dụ ngữ pháp (bảng examples), câu trong question_bank.
// - Đề (kèm đáp án) lưu trong assessments.plan_json; client chỉ nhận câu hỏi. Mỗi câu chấm một lần.
// - Không ghi attempts, không đổi lịch FSRS: bài kiểm tra chỉ đo, không thay bài hằng ngày.
// Hàm dựng đề / chấm điểm / quyết định đổi cấp là hàm thuần (nhận `rand`) để test.
import {
  MAX_HSK_LEVEL,
  MOCK_DOWN_RATIO,
  MOCK_EVERY_UNITS,
  MOCK_UP_RATIO,
  SKIP_OFFER_RATIO,
  SKIP_PASS_RATIO,
  UNIT_PASS_RATIO,
  isPunct,
  stripPunct,
  type AssessmentAnswer,
  type AssessmentDetail,
  type AssessmentKind,
  type AssessmentQuestion,
  type AssessmentResult,
  type AssessmentsOverview,
  type MockTestSummary,
  type SkillChange,
  type SkillKey,
  assessmentCoins,
} from "@cl/shared";
import { WORD_COLS, toWord, type WordDbRow } from "./exercise-builder";
import type { PathJson, PathUnit } from "./path-builder";
import { currentSkillLevels, ensureFullPath, latestPath, rebuildCurrentPathStatements, todayVN } from "./path-store";
import { PROBABLY_STABILITY, seedStatements, seededCard, spreadDue, type SeedRow, type SkillLevels } from "./placement";
import { Q_COLS, parseFillBlank, parseReorder, reorderTokens, type QuestionRow } from "./question-bank";
import { loadDict, segment, type Dict } from "./question-gen";
import { activeReviewUnits, pickReviewWords } from "./review-units";

type Rand = () => number;
type Section = SkillKey;

/** Câu hỏi trong đề (server). options[].id: id từ (câu về từ) hoặc chỉ số (câu về nghĩa câu). */
export type PlanQuestion =
  | {
      section: Section;
      type: "mcq";
      level: number;
      prompt?: string;
      audio?: string;
      question: string;
      options: { id: number; label: string }[];
      answerId: number;
      explain: string;
      /** Từ được kiểm tra (để chọn từ cho Unit ôn tập khi làm sai). */
      wordId?: number;
    }
  | {
      section: Section;
      type: "reorder";
      level: number;
      /** Nghĩa tiếng Việt của câu. */
      question: string;
      /** Các mảnh đã xáo (thứ tự hiển thị cố định trong đề). */
      tokens: string[];
      answer: string[];
      alts: string[];
      explain: string;
    };

export type AssessmentPlan = { version: 1; questions: PlanQuestion[] };

/** Số câu mỗi phần. Kiểm tra Unit (và kiểm tra vượt) ~20 câu; đề thi thử ~22 câu. */
export const UNIT_MIX = { vocab: 8, listening: 5, grammar: 4, reading: 3 } as const;
export const MOCK_MIX = { listeningWords: 4, listeningSentences: 4, readingSentences: 4, readingFill: 4, grammar: 6 } as const;
/** Ít hơn ngần này câu thì không tạo đề (thiếu dữ liệu). */
export const MIN_QUESTIONS = 6;

// ───────────────────────── Tiện ích ─────────────────────────

export function shuffle<T>(arr: T[], rand: Rand): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function shuffledTokens(correct: string[], rand: Rand): string[] {
  let t = shuffle(correct, rand);
  for (let i = 0; i < 5 && correct.length > 1 && t.join("") === correct.join(""); i++) t = shuffle(correct, rand);
  return t;
}

const pct = (score: number, total: number) => (total > 0 ? score / total : 0);

// ───────────────────────── Dựng từng câu (hàm thuần) ─────────────────────────

export type ExampleRow = { id: number; zh: string; vi: string; grammar_id: number; level: number };

/** Chọn 3 phương án nhiễu khác nhãn từ `pool`. */
function distractors<T>(pool: T[], label: (x: T) => string, exclude: Set<string>, rand: Rand, n = 3): T[] {
  const out: T[] = [];
  const seen = new Set(exclude);
  for (const x of shuffle(pool, rand)) {
    if (out.length >= n) break;
    const l = label(x);
    if (!l || seen.has(l)) continue;
    seen.add(l);
    out.push(x);
  }
  return out;
}

function explainWord(w: WordDbRow): string {
  const word = toWord(w);
  return `${word.hanzi} (${word.pinyin}) — ${word.meaning}`;
}

/** Từ vựng: chữ Hán → nghĩa, hoặc nghĩa → chữ Hán. */
export function wordMcq(w: WordDbRow, pool: WordDbRow[], rand: Rand, section: Section = "vocab"): PlanQuestion | null {
  const word = toWord(w);
  const toMeaning = rand() < 0.5;
  const label = (x: WordDbRow) => (toMeaning ? toWord(x).meaning : x.hanzi);
  const ds = distractors(pool.filter((x) => x.id !== w.id), label, new Set([label(w)]), rand);
  if (ds.length < 2) return null;
  return {
    section,
    type: "mcq",
    level: w.hsk_level,
    prompt: toMeaning ? word.hanzi : word.meaning,
    question: toMeaning ? "Chọn nghĩa đúng của từ" : "Chọn chữ Hán đúng với nghĩa",
    options: shuffle([w, ...ds].map((x) => ({ id: x.id, label: label(x) })), rand),
    answerId: w.id,
    explain: explainWord(w),
    wordId: w.id,
  };
}

/** Nghe từ: nghe rồi chọn chữ Hán. */
export function wordListening(w: WordDbRow, pool: WordDbRow[], rand: Rand): PlanQuestion | null {
  const ds = distractors(pool.filter((x) => x.id !== w.id), (x) => x.hanzi, new Set([w.hanzi]), rand);
  if (ds.length < 2) return null;
  return {
    section: "listening",
    type: "mcq",
    level: w.hsk_level,
    audio: w.hanzi,
    question: "Nghe và chọn từ đúng",
    options: shuffle([w, ...ds].map((x) => ({ id: x.id, label: x.hanzi })), rand),
    answerId: w.id,
    explain: explainWord(w),
    wordId: w.id,
  };
}

/** Câu ví dụ → chọn nghĩa tiếng Việt. listen = true: nghe câu thay vì đọc. Phương án: chỉ số 0..3. */
export function sentenceMeaning(ex: ExampleRow, viPool: string[], rand: Rand, listen: boolean): PlanQuestion | null {
  const ds = distractors(viPool, (x) => x, new Set([ex.vi]), rand);
  if (ds.length < 2) return null;
  const labels = shuffle([ex.vi, ...ds], rand);
  return {
    section: listen ? "listening" : "reading",
    type: "mcq",
    level: ex.level,
    ...(listen ? { audio: ex.zh } : { prompt: ex.zh }),
    question: listen ? "Nghe câu và chọn nghĩa đúng" : "Câu này nghĩa là gì?",
    options: labels.map((label, id) => ({ id, label })),
    answerId: labels.indexOf(ex.vi),
    explain: `${ex.zh} — ${ex.vi}`,
  };
}

/** Câu điền từ trong kho. */
export function fillBlankQuestion(row: QuestionRow, rand: Rand, section: Section = "reading"): PlanQuestion | null {
  const p = parseFillBlank(row);
  if (!p) return null;
  const sentence = p.tokens.map((t, i) => (i === p.blankIndex ? "＿＿" : t)).join("");
  return {
    section,
    type: "mcq",
    level: row.level,
    prompt: sentence,
    question: "Chọn từ đúng điền vào chỗ trống",
    options: shuffle(p.options.map((o) => ({ id: o.id, label: o.hanzi })), rand),
    answerId: p.answerId,
    explain: `${p.tokens.join("")} — ${p.vi}`,
    wordId: p.answerId,
  };
}

/** Câu sắp xếp trong kho. */
export function bankReorder(row: QuestionRow, rand: Rand): PlanQuestion | null {
  const p = parseReorder(row);
  if (!p) return null;
  const answer = reorderTokens(p);
  return {
    section: "grammar",
    type: "reorder",
    level: row.level,
    question: p.vi,
    tokens: shuffledTokens(answer, rand),
    answer,
    alts: p.alts,
    explain: `${p.tokens.join("")} — ${p.vi}`,
  };
}

/** Số mảnh tối đa / tối thiểu khi cắt câu ví dụ thành bài sắp xếp; mỗi mảnh ≤ 6 chữ. */
const MAX_CHUNKS = 7;
const MIN_CHUNKS = 3;
const MAX_CHUNK_CHARS = 6;

/**
 * Câu ví dụ → bài sắp xếp: tách từ theo từ điển HSK, gộp các mảnh liền kề ngắn nhất cho tới khi ≤ 7 mảnh.
 * Chỉ dùng câu đơn (không có dấu câu giữa câu); câu có từ ngoài từ điển (tên riêng, số...) thì bỏ.
 */
export function exampleReorder(ex: ExampleRow, dict: Dict, rand: Rand): PlanQuestion | null {
  const chars = [...ex.zh.trim()];
  while (chars.length > 0 && isPunct(chars[chars.length - 1]!)) chars.pop();
  const core = chars.join("");
  if ([...core].some((ch) => isPunct(ch) || /[\s,.!?;:"'“”‘’()（）：；]/.test(ch))) return null;
  const words = segment(core, dict, MAX_HSK_LEVEL);
  if (!words) return null;
  const chunks = [...words];
  while (chunks.length > MAX_CHUNKS) {
    let best = 0;
    for (let i = 1; i < chunks.length - 1; i++) {
      if (chunks[i]!.length + chunks[i + 1]!.length < chunks[best]!.length + chunks[best + 1]!.length) best = i;
    }
    chunks.splice(best, 2, chunks[best]! + chunks[best + 1]!);
  }
  if (chunks.length < MIN_CHUNKS || chunks.some((c) => [...c].length > MAX_CHUNK_CHARS)) return null;
  return {
    section: "grammar",
    type: "reorder",
    level: ex.level,
    question: ex.vi,
    tokens: shuffledTokens(chunks, rand),
    answer: chunks,
    alts: [],
    explain: `${ex.zh} — ${ex.vi}`,
  };
}

// ───────────────────────── Dựng đề (hàm thuần) ─────────────────────────

export type UnitContent = {
  unit: { id: number; code: string; title: string; level: number };
  words: WordDbRow[];
  /** Câu ví dụ của các điểm ngữ pháp trong Unit. */
  examples: ExampleRow[];
};

export type Sources = {
  /** Từ cùng cấp để làm phương án nhiễu. */
  wordPool: WordDbRow[];
  /** Nghĩa tiếng Việt của câu ví dụ cùng cấp (phương án nhiễu). */
  viPool: string[];
  /** Câu ví dụ cùng cấp dự phòng khi Unit không đủ câu. */
  levelExamples: ExampleRow[];
  /** Câu sắp xếp trong kho, theo thứ tự ưu tiên. */
  reorders: QuestionRow[];
  /** Câu điền từ trong kho, theo thứ tự ưu tiên. */
  fills: QuestionRow[];
  dict: Dict;
};

/** Lấy tối đa n câu từ danh sách ứng viên (bỏ ứng viên dựng hỏng / trùng). */
function take<T>(cands: T[], n: number, build: (c: T) => PlanQuestion | null, seen: Set<string>): PlanQuestion[] {
  const out: PlanQuestion[] = [];
  for (const c of cands) {
    if (out.length >= n) break;
    const q = build(c);
    if (!q) continue;
    const key = `${q.type}|${q.type === "mcq" ? (q.prompt ?? q.audio) : q.answer.join("")}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(q);
  }
  return out;
}

/** Kiểm tra Unit / kiểm tra vượt: từ vựng 8, nghe 5, ngữ pháp (sắp xếp câu) 4, đọc 3. */
export function buildUnitTest(c: UnitContent, s: Sources, rand: Rand): PlanQuestion[] {
  const seen = new Set<string>();
  const pool = [...c.words, ...s.wordPool];
  const words = shuffle(c.words, rand);
  const vocab = take(words, UNIT_MIX.vocab, (w) => wordMcq(w, pool, rand), seen);
  const usedWords = new Set(vocab.map((q) => (q.type === "mcq" ? q.wordId : undefined)));
  // Nghe: ưu tiên từ chưa hỏi ở phần từ vựng.
  const listenOrder = [...words.filter((w) => !usedWords.has(w.id)), ...words.filter((w) => usedWords.has(w.id))];
  const listening = take(listenOrder, UNIT_MIX.listening, (w) => wordListening(w, pool, rand), seen);

  const unitEx = shuffle(c.examples, rand);
  const grammar = [
    ...take(s.reorders, UNIT_MIX.grammar, (r) => bankReorder(r, rand), seen),
  ];
  if (grammar.length < UNIT_MIX.grammar) {
    grammar.push(...take([...unitEx, ...shuffle(s.levelExamples, rand)], UNIT_MIX.grammar - grammar.length, (e) => exampleReorder(e, s.dict, rand), seen));
  }
  const viPool = [...c.examples.map((e) => e.vi), ...s.viPool];
  const reading = take(unitEx, UNIT_MIX.reading, (e) => sentenceMeaning(e, viPool, rand, false), seen);
  if (reading.length < UNIT_MIX.reading) {
    reading.push(...take(s.fills, UNIT_MIX.reading - reading.length, (r) => fillBlankQuestion(r, rand), seen));
  }
  if (reading.length < UNIT_MIX.reading) {
    reading.push(
      ...take(shuffle(s.levelExamples, rand), UNIT_MIX.reading - reading.length, (e) => sentenceMeaning(e, viPool, rand, false), seen),
    );
  }
  return [...vocab, ...listening, ...grammar, ...reading];
}

/** Đề thi thử rút gọn của một cấp: nghe 8 (từ + câu), đọc 8 (câu + điền từ), sắp xếp câu 6. */
export function buildMockTest(level: number, words: WordDbRow[], s: Sources, rand: Rand): PlanQuestion[] {
  const seen = new Set<string>();
  const pool = [...words, ...s.wordPool];
  const ex = shuffle(s.levelExamples, rand);
  const half = Math.ceil(ex.length / 2);
  const listenEx = ex.slice(0, half);
  const readEx = ex.slice(half);
  const listening = [
    ...take(shuffle(words, rand), MOCK_MIX.listeningWords, (w) => wordListening(w, pool, rand), seen),
    ...take(listenEx, MOCK_MIX.listeningSentences, (e) => sentenceMeaning(e, s.viPool, rand, true), seen),
  ];
  const reading = [
    ...take(readEx, MOCK_MIX.readingSentences, (e) => sentenceMeaning(e, s.viPool, rand, false), seen),
    ...take(s.fills, MOCK_MIX.readingFill, (r) => fillBlankQuestion(r, rand), seen),
  ];
  const readingTarget = MOCK_MIX.readingSentences + MOCK_MIX.readingFill;
  if (reading.length < readingTarget) {
    reading.push(...take(readEx, readingTarget - reading.length, (e) => sentenceMeaning(e, s.viPool, rand, false), seen));
  }
  const grammar = take(s.reorders, MOCK_MIX.grammar, (r) => bankReorder(r, rand), seen);
  if (grammar.length < MOCK_MIX.grammar) {
    grammar.push(...take(ex, MOCK_MIX.grammar - grammar.length, (e) => exampleReorder(e, s.dict, rand), seen));
  }
  void level;
  return [...listening, ...reading, ...grammar];
}

// ───────────────────────── Câu cho client + chấm điểm ─────────────────────────

export function toPublicQuestion(q: PlanQuestion, index: number): AssessmentQuestion {
  if (q.type === "reorder") {
    return { id: index, skill: q.section, type: "reorder", level: q.level, question: q.question, tokens: q.tokens };
  }
  return {
    id: index,
    skill: q.section,
    type: "mcq",
    level: q.level,
    ...(q.prompt ? { prompt: q.prompt } : {}),
    ...(q.audio ? { audio: q.audio } : {}),
    question: q.question,
    options: q.options,
  };
}

export type AnswerBody = { chosenId: number } | { tokens: string[] } | { skipped: true };

export function gradeQuestion(q: PlanQuestion, a: AnswerBody): AssessmentAnswer {
  const skipped = "skipped" in a;
  if (q.type === "reorder") {
    const tokens = "tokens" in a ? a.tokens : [];
    const joined = stripPunct(tokens.join(""));
    const correct = !skipped && (joined === stripPunct(q.answer.join("")) || q.alts.some((x) => stripPunct(x) === joined));
    return { correct, correctTokens: correct ? tokens : q.answer, explain: q.explain, ...(skipped ? { skipped } : { tokens }) };
  }
  const chosenId = "chosenId" in a ? a.chosenId : undefined;
  const correct = chosenId === q.answerId;
  return {
    correct,
    correctOptionId: q.answerId,
    explain: q.explain,
    ...(skipped ? { skipped } : chosenId !== undefined ? { chosenId } : {}),
  };
}

export type SectionScores = Partial<Record<Section, { correct: number; total: number }>>;

export function scoreSections(questions: PlanQuestion[], answers: Map<number, boolean>): { score: number; sections: SectionScores } {
  const sections: SectionScores = {};
  let score = 0;
  questions.forEach((q, i) => {
    const s = (sections[q.section] ??= { correct: 0, total: 0 });
    s.total++;
    if (answers.get(i)) {
      s.correct++;
      score++;
    }
  });
  return { score, sections };
}

/** Phần thi của đề thi thử → kỹ năng được nâng / hạ (từ vựng tính riêng theo số từ đã biết). */
export const MOCK_SKILLS = ["listening", "reading", "grammar"] as const;

/**
 * Đổi cấp kỹ năng theo một đề thi thử cấp `level`:
 * - phần đạt ≥ 80% và `level` cao hơn cấp hiện tại → nâng lên `level`;
 * - phần dưới 50% và `level` ≤ cấp hiện tại → tăng chuỗi trượt; chuỗi đạt 2 (hai đề liên tiếp) → hạ 1 cấp;
 * - còn lại: chuỗi trượt về 0. Đổi cấp xong chuỗi cũng về 0.
 */
export function decideSkillChanges(
  level: number,
  sections: SectionScores,
  current: SkillLevels,
  prevStreak: Partial<Record<Section, number>>,
): { changes: SkillChange[]; streak: Partial<Record<Section, number>> } {
  const changes: SkillChange[] = [];
  const streak: Partial<Record<Section, number>> = {};
  for (const skill of MOCK_SKILLS) {
    const sec = sections[skill];
    const prev = prevStreak[skill] ?? 0;
    if (!sec || sec.total === 0) {
      streak[skill] = prev;
      continue;
    }
    const p = sec.correct / sec.total;
    const cur = current[skill];
    if (p >= MOCK_UP_RATIO && level > cur) {
      changes.push({ skill, from: cur, to: level });
      streak[skill] = 0;
    } else if (p < MOCK_DOWN_RATIO && level <= cur) {
      const n = prev + 1;
      if (n >= 2 && cur > 0) {
        changes.push({ skill, from: cur, to: cur - 1 });
        streak[skill] = 0;
      } else {
        streak[skill] = n;
      }
    } else {
      streak[skill] = 0;
    }
  }
  return { changes, streak };
}

// ───────────────────────── Nạp dữ liệu ─────────────────────────

type UnitRef = { id: number; code: string; title: string; level: number };

async function unitRef(db: D1Database, unitId: number): Promise<UnitRef | null> {
  return db.prepare("SELECT id, code, title, level FROM units WHERE id = ?").bind(unitId).first<UnitRef>();
}

async function loadUnitContent(db: D1Database, unitId: number): Promise<UnitContent | null> {
  const unit = await unitRef(db, unitId);
  if (!unit) return null;
  const [words, examples] = await db.batch([
    db
      .prepare(
        `SELECT ${WORD_COLS} FROM unit_items ui JOIN words w ON w.id = ui.item_id
         WHERE ui.unit_id = ? AND ui.item_type = 'word' ORDER BY ui.order_no`,
      )
      .bind(unitId),
    db
      .prepare(
        `SELECT e.id, e.zh, e.vi, e.item_id AS grammar_id, g.hsk_level AS level
         FROM unit_items ui JOIN grammar_points g ON g.id = ui.item_id
         JOIN examples e ON e.item_type = 'grammar' AND e.item_id = g.id
         WHERE ui.unit_id = ? AND ui.item_type = 'grammar'`,
      )
      .bind(unitId),
  ]);
  return { unit, words: words!.results as WordDbRow[], examples: examples!.results as ExampleRow[] };
}

const ph = (n: number) => Array(n).fill("?").join(",");

async function loadSources(
  db: D1Database,
  level: number,
  opts: { grammarIds?: number[]; wordIds?: number[] },
): Promise<Sources> {
  const qcols = Q_COLS.split(", ").map((c) => `q.${c}`).join(", ");
  const grammarIds = opts.grammarIds ?? [];
  const wordIds = (opts.wordIds ?? []).slice(0, 90);
  const stmts: D1PreparedStatement[] = [
    db.prepare(`SELECT ${WORD_COLS} FROM words w WHERE w.hsk_level = ? ORDER BY random() LIMIT 80`).bind(level),
    db
      .prepare(
        `SELECT e.id, e.zh, e.vi, e.item_id AS grammar_id, g.hsk_level AS level
         FROM examples e JOIN grammar_points g ON e.item_type = 'grammar' AND g.id = e.item_id
         WHERE g.hsk_level = ? ORDER BY random() LIMIT 60`,
      )
      .bind(level),
  ];
  // Câu sắp xếp: mục tiêu là ngữ pháp của Unit, rồi từ của Unit, rồi câu bất kỳ đúng cấp (cấp cao trước).
  const reorderParts: string[] = [];
  const reorderBinds: unknown[] = [];
  if (grammarIds.length) {
    reorderParts.push(`(q.target_item_type = 'grammar' AND q.target_item_id IN (${ph(grammarIds.length)}))`);
    reorderBinds.push(...grammarIds);
  }
  if (wordIds.length) {
    reorderParts.push(`(q.target_item_type = 'word' AND q.target_item_id IN (${ph(wordIds.length)}))`);
    reorderBinds.push(...wordIds);
  }
  const targetScope = reorderParts.length ? reorderParts.join(" OR ") : "1 = 0";
  const unitScoped = grammarIds.length > 0 || wordIds.length > 0;
  stmts.push(
    db
      .prepare(
        `SELECT ${qcols} FROM question_bank q
         WHERE q.type = 'reorder' AND q.quality_flag = 'ok' AND (${targetScope} OR q.level = ?)
         ORDER BY (${targetScope}) DESC, q.source = 'manual', random() LIMIT 30`,
      )
      .bind(...reorderBinds, level, ...reorderBinds),
  );
  stmts.push(
    db
      .prepare(
        `SELECT ${qcols} FROM question_bank q
         WHERE q.type = 'fill_blank' AND q.quality_flag = 'ok' AND
           ${wordIds.length ? `q.target_item_type = 'word' AND q.target_item_id IN (${ph(wordIds.length)})` : "q.level = ?"}
         ORDER BY random() LIMIT 20`,
      )
      .bind(...(wordIds.length ? wordIds : [level])),
  );
  const [pool, ex, reorders, fills] = await db.batch(stmts);
  const levelExamples = ex!.results as ExampleRow[];
  // Kiểm tra Unit: chỉ lấy câu sắp xếp thuộc Unit hoặc cấp ≤ cấp Unit (câu cấp khác chỉ để bù).
  const reorderRows = (reorders!.results as QuestionRow[]).filter((r) => !unitScoped || r.level <= level);
  return {
    wordPool: pool!.results as WordDbRow[],
    viPool: levelExamples.map((e) => e.vi),
    levelExamples,
    reorders: reorderRows,
    fills: fills!.results as QuestionRow[],
    dict: await loadDict(db),
  };
}

// ───────────────────────── Trạng thái học của Unit ─────────────────────────

/** Số từ chưa học (chưa có thẻ nhận diện và chưa ở trạng thái đã biết) của từng Unit. Unit không có trong map = 0. */
export async function unlearnedCounts(db: D1Database, userId: number, unitIds: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  for (let i = 0; i < unitIds.length; i += 80) {
    const part = unitIds.slice(i, i + 80);
    const { results } = await db
      .prepare(
        `SELECT ui.unit_id, COUNT(*) AS n FROM unit_items ui
         WHERE ui.item_type = 'word' AND ui.unit_id IN (${ph(part.length)})
           AND NOT EXISTS (SELECT 1 FROM srs_cards c WHERE c.user_id = ? AND c.item_type = 'word' AND c.item_id = ui.item_id AND c.skill = 'recog')
           AND NOT EXISTS (SELECT 1 FROM user_items x WHERE x.user_id = ? AND x.item_type = 'word' AND x.item_id = ui.item_id
                           AND x.status IN ('known', 'probably_known', 'mastered'))
         GROUP BY ui.unit_id`,
      )
      .bind(...part, userId, userId)
      .all<{ unit_id: number; n: number }>();
    for (const r of results) out.set(r.unit_id, r.n);
  }
  return out;
}

// ───────────────────────── Tổng quan ─────────────────────────

export type AssessmentRow = {
  id: number;
  kind: AssessmentKind;
  unit_id: number | null;
  level: number;
  status: "in_progress" | "completed" | "abandoned";
  plan_json: string;
  total: number;
  score: number | null;
  sections_json: string | null;
  outcome_json: string | null;
  created_at: number;
  completed_at: number | null;
  coins: number;
};

const A_COLS = "id, kind, unit_id, level, status, plan_json, total, score, sections_json, outcome_json, created_at, completed_at, coins";

/** Kết quả xử lý sau khi chấm, lưu ở outcome_json. */
export type Outcome = {
  reviewUnit: { id: number; words: number } | null;
  skipOffer: UnitRef | null;
  skipOfferDismissed?: boolean;
  skipped: { words: number } | null;
  skillChanges: SkillChange[];
  /** Đề thi thử: chuỗi lần trượt (< 50% ở cấp ≤ cấp hiện tại) của từng phần, để hạ cấp sau 2 lần liên tiếp. */
  downStreak?: Partial<Record<Section, number>>;
};

const vnDate = (sec: number) => todayVN(new Date(sec * 1000));

function toMockSummary(r: AssessmentRow): MockTestSummary {
  const o = r.outcome_json ? (JSON.parse(r.outcome_json) as Outcome) : null;
  return {
    id: r.id,
    level: r.level,
    date: vnDate(r.completed_at ?? r.created_at),
    score: r.score ?? 0,
    total: r.total,
    sections: r.sections_json ? (JSON.parse(r.sections_json) as SectionScores) : {},
    skillChanges: o?.skillChanges ?? [],
  };
}

export async function mockHistory(db: D1Database, userId: number, limit = 12): Promise<MockTestSummary[]> {
  const { results } = await db
    .prepare(
      `SELECT ${A_COLS} FROM assessments WHERE user_id = ? AND kind = 'mock' AND status = 'completed'
       ORDER BY completed_at DESC, id DESC LIMIT ?`,
    )
    .bind(userId, limit)
    .all<AssessmentRow>();
  return results.map(toMockSummary);
}

type Available = AssessmentsOverview["available"][number];

export async function buildOverview(db: D1Database, userId: number): Promise<AssessmentsOverview | null> {
  await ensureFullPath(db, userId);
  const path = await latestPath(db, userId);
  if (!path) return null;
  const pathUnits = (JSON.parse(path.path_json) as PathJson).units;
  const { results: rows } = await db
    .prepare(`SELECT ${A_COLS} FROM assessments WHERE user_id = ? AND status != 'abandoned' ORDER BY id`)
    .bind(userId)
    .all<AssessmentRow>();
  const [reviews, unlearned] = await Promise.all([
    activeReviewUnits(db, userId),
    unlearnedCounts(db, userId, pathUnits.map((u) => u.unitId)),
  ]);

  const completed = rows.filter((r) => r.status === "completed");
  const inProgress = rows.filter((r) => r.status === "in_progress");
  const refs = new Map<number, UnitRef>(pathUnits.map((u) => [u.unitId, { id: u.unitId, code: u.code, title: u.title, level: u.level }]));
  const refOf = async (id: number) => refs.get(id) ?? (await unitRef(db, id));
  const reviewByUnit = new Map(reviews.map((r) => [r.unit_id, r]));

  const available: Available[] = [];
  const has = (kind: AssessmentKind, unitId: number | null) =>
    available.some((a) => a.kind === kind && (a.unit?.id ?? null) === unitId);

  // 1. Bài đang làm dở.
  for (const r of inProgress) {
    available.push({
      kind: r.kind,
      level: r.level,
      unit: r.unit_id ? await refOf(r.unit_id) : null,
      retake: r.kind === "unit" && completed.some((c) => c.kind === "unit" && c.unit_id === r.unit_id),
      assessmentId: r.id,
    });
  }
  // 2. Làm lại bài kiểm tra Unit sau khi đã ôn xong Unit ôn tập.
  for (const rv of reviews) {
    if (rv.cleared.size < rv.wordIds.length || has("unit", rv.unit_id)) continue;
    const ref = await refOf(rv.unit_id);
    if (ref) available.push({ kind: "unit", level: ref.level, unit: ref, retake: true, assessmentId: null });
  }
  // 3. Unit đầu tiên trong lộ trình đã học hết từ mà chưa kiểm tra.
  const testedUnits = new Set(completed.filter((r) => r.kind === "unit").map((r) => r.unit_id));
  const firstUntested = pathUnits.find(
    (u) => (unlearned.get(u.unitId) ?? 0) === 0 && !testedUnits.has(u.unitId) && !reviewByUnit.has(u.unitId),
  );
  if (firstUntested && !has("unit", firstUntested.unitId)) {
    available.push({ kind: "unit", level: firstUntested.level, unit: refs.get(firstUntested.unitId)!, retake: false, assessmentId: null });
  }
  // 4. Đề xuất kiểm tra vượt từ bài kiểm tra Unit gần nhất.
  const lastUnit = [...completed].reverse().find((r) => r.kind === "unit");
  const offer = lastUnit?.outcome_json ? (JSON.parse(lastUnit.outcome_json) as Outcome) : null;
  if (offer?.skipOffer && !offer.skipOfferDismissed && lastUnit) {
    const target = offer.skipOffer;
    const taken = completed.some((r) => r.kind === "skip" && r.unit_id === target.id && r.id > lastUnit.id);
    const stillInPath = pathUnits.some((u) => u.unitId === target.id) && (unlearned.get(target.id) ?? 0) > 0;
    if (!taken && stillInPath && !has("skip", target.id)) {
      available.push({ kind: "skip", level: target.level, unit: target, retake: false, assessmentId: null });
    }
  }
  // 5. Đề thi thử: đủ MOCK_EVERY_UNITS Unit đã kiểm tra kể từ đề gần nhất.
  const lastMock = [...completed].reverse().find((r) => r.kind === "mock");
  const sinceUnits = new Set(
    completed.filter((r) => r.kind === "unit" && (!lastMock || r.id > lastMock.id)).map((r) => r.unit_id),
  );
  const lastUnitLevel = lastUnit?.level ?? null;
  if (sinceUnits.size >= MOCK_EVERY_UNITS && lastUnitLevel && !has("mock", null)) {
    available.push({ kind: "mock", level: lastUnitLevel, unit: null, retake: false, assessmentId: null });
  }

  // Kết quả theo Unit: lần làm gần nhất (kiểm tra Unit hoặc kiểm tra vượt đạt).
  const unitStatus = new Map<number, AssessmentsOverview["units"][number]>();
  for (const r of completed) {
    if (!r.unit_id || r.kind === "mock") continue;
    const p = pct(r.score ?? 0, r.total);
    if (r.kind === "skip" && p < SKIP_PASS_RATIO) continue;
    unitStatus.set(r.unit_id, {
      unitId: r.unit_id,
      status: r.kind === "skip" ? "skipped" : reviewByUnit.has(r.unit_id) ? "review" : "passed",
      lastPct: Math.round(p * 100),
      date: vnDate(r.completed_at ?? r.created_at),
    });
  }

  const reviewUnits: AssessmentsOverview["reviewUnits"] = [];
  for (const rv of reviews) {
    const ref = await refOf(rv.unit_id);
    if (!ref) continue;
    reviewUnits.push({ id: rv.id, unit: ref, words: rv.wordIds.length, cleared: rv.cleared.size, afterUnitId: rv.unit_id });
  }

  return {
    available,
    reviewUnits,
    units: [...unitStatus.values()],
    unitsSinceMock: sinceUnits.size,
    mockHistory: completed
      .filter((r) => r.kind === "mock")
      .reverse()
      .slice(0, 12)
      .map(toMockSummary),
  };
}

// ───────────────────────── Bắt đầu / làm bài / nộp ─────────────────────────

export class AssessmentError extends Error {
  constructor(
    readonly code: "not_found" | "conflict",
    message: string,
  ) {
    super(message);
  }
}

/** Bắt đầu một bài đang mở (theo tổng quan); bài cùng loại + Unit đang làm dở thì trả lại bài đó. */
export async function startAssessment(
  db: D1Database,
  userId: number,
  kind: AssessmentKind,
  unitId: number | undefined,
  rand: Rand = Math.random,
): Promise<number> {
  const ov = await buildOverview(db, userId);
  if (!ov) throw new AssessmentError("conflict", "Hãy hoàn thành khảo sát trình độ trước");
  const entry = ov.available.find((a) => a.kind === kind && (kind === "mock" || a.unit?.id === unitId));
  if (!entry) throw new AssessmentError("conflict", "Bài kiểm tra này chưa mở");
  if (entry.assessmentId) return entry.assessmentId;

  let questions: PlanQuestion[];
  if (kind === "mock") {
    const sources = await loadSources(db, entry.level, {});
    questions = buildMockTest(entry.level, sources.wordPool, sources, rand);
  } else {
    const content = await loadUnitContent(db, entry.unit!.id);
    if (!content) throw new AssessmentError("not_found", "Không có Unit này");
    const grammarIds = [...new Set(content.examples.map((e) => e.grammar_id))];
    const sources = await loadSources(db, content.unit.level, { grammarIds, wordIds: content.words.map((w) => w.id) });
    questions = buildUnitTest(content, sources, rand);
  }
  if (questions.length < MIN_QUESTIONS) throw new AssessmentError("conflict", "Chưa đủ dữ liệu để tạo bài kiểm tra");

  const plan: AssessmentPlan = { version: 1, questions };
  const row = await db
    .prepare(
      `INSERT INTO assessments (user_id, kind, unit_id, level, status, plan_json, total)
       VALUES (?, ?, ?, ?, 'in_progress', ?, ?) RETURNING id`,
    )
    .bind(userId, kind, entry.unit?.id ?? null, entry.level, JSON.stringify(plan), questions.length)
    .first<{ id: number }>();
  return row!.id;
}

async function getRow(db: D1Database, userId: number, id: number): Promise<AssessmentRow> {
  const r = await db.prepare(`SELECT ${A_COLS} FROM assessments WHERE id = ? AND user_id = ?`).bind(id, userId).first<AssessmentRow>();
  if (!r) throw new AssessmentError("not_found", "Không có bài kiểm tra này");
  return r;
}

async function loadAnswers(db: D1Database, id: number): Promise<Map<number, AssessmentAnswer>> {
  const { results } = await db
    .prepare("SELECT idx, answer_json FROM assessment_answers WHERE assessment_id = ? ORDER BY idx")
    .bind(id)
    .all<{ idx: number; answer_json: string }>();
  return new Map(results.map((r) => [r.idx, JSON.parse(r.answer_json) as AssessmentAnswer]));
}

function outcomeToResult(r: AssessmentRow): AssessmentResult | null {
  if (r.status !== "completed" || !r.outcome_json) return null;
  const o = JSON.parse(r.outcome_json) as Outcome;
  return {
    score: r.score ?? 0,
    total: r.total,
    sections: r.sections_json ? (JSON.parse(r.sections_json) as SectionScores) : {},
    reviewUnit: o.reviewUnit,
    skipOffer: o.skipOfferDismissed ? null : o.skipOffer,
    skipped: o.skipped,
    skillChanges: o.skillChanges,
    coins: r.coins,
  };
}

export async function assessmentDetail(db: D1Database, userId: number, id: number): Promise<AssessmentDetail> {
  const r = await getRow(db, userId, id);
  const plan = JSON.parse(r.plan_json) as AssessmentPlan;
  const answers = await loadAnswers(db, id);
  return {
    id: r.id,
    kind: r.kind,
    level: r.level,
    unit: r.unit_id ? await unitRef(db, r.unit_id) : null,
    status: r.status,
    questions: plan.questions.map(toPublicQuestion),
    answers: Object.fromEntries([...answers].map(([k, v]) => [String(k), v])),
    result: outcomeToResult(r),
  };
}

/** Chấm một câu. Câu đã trả lời thì trả lại kết quả cũ (không chấm lại). */
export async function answerQuestion(
  db: D1Database,
  userId: number,
  id: number,
  index: number,
  body: AnswerBody,
  timeMs: number | null,
): Promise<{ answer: AssessmentAnswer; answered: number; total: number }> {
  const r = await getRow(db, userId, id);
  if (r.status !== "in_progress") throw new AssessmentError("conflict", "Bài kiểm tra đã kết thúc");
  const plan = JSON.parse(r.plan_json) as AssessmentPlan;
  const q = plan.questions[index];
  if (!q) throw new AssessmentError("not_found", "Không có câu này");
  const graded = gradeQuestion(q, body);
  await db
    .prepare(
      `INSERT INTO assessment_answers (assessment_id, idx, correct, answer_json, time_ms) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (assessment_id, idx) DO NOTHING`,
    )
    .bind(id, index, graded.correct ? 1 : 0, JSON.stringify(graded), timeMs)
    .run();
  const answers = await loadAnswers(db, id);
  return { answer: answers.get(index) ?? graded, answered: answers.size, total: plan.questions.length };
}

/** Unit kế tiếp (sau `unitId`) trong lộ trình còn từ chưa học — đích của đề xuất kiểm tra vượt. */
async function nextUnitToSkip(db: D1Database, userId: number, unitId: number): Promise<UnitRef | null> {
  const path = await latestPath(db, userId);
  if (!path) return null;
  const units = (JSON.parse(path.path_json) as PathJson).units;
  const i = units.findIndex((u) => u.unitId === unitId);
  const after: PathUnit[] = i >= 0 ? units.slice(i + 1) : units;
  const counts = await unlearnedCounts(db, userId, after.map((u) => u.unitId));
  const next = after.find((u) => (counts.get(u.unitId) ?? 0) > 0);
  return next ? { id: next.unitId, code: next.code, title: next.title, level: next.level } : null;
}

/** Nộp bài: chấm tổng, xử lý kết quả (Unit ôn tập / nhảy cóc / đổi cấp kỹ năng). Câu chưa trả lời tính là sai. */
export async function finishAssessment(db: D1Database, userId: number, id: number, now = new Date()): Promise<AssessmentResult> {
  const r = await getRow(db, userId, id);
  if (r.status === "completed") return outcomeToResult(r)!;
  if (r.status !== "in_progress") throw new AssessmentError("conflict", "Bài kiểm tra đã bị huỷ");
  const plan = JSON.parse(r.plan_json) as AssessmentPlan;
  const answers = await loadAnswers(db, id);
  const correctMap = new Map([...answers].map(([k, v]) => [k, v.correct]));
  const { score, sections } = scoreSections(plan.questions, correctMap);
  const p = pct(score, plan.questions.length);
  const nowSec = Math.floor(now.getTime() / 1000);
  const outcome: Outcome = { reviewUnit: null, skipOffer: null, skipped: null, skillChanges: [] };
  const stmts: D1PreparedStatement[] = [];

  if (r.kind === "unit" && r.unit_id) {
    const active = await db
      .prepare("SELECT id FROM review_units WHERE user_id = ? AND unit_id = ? AND status = 'active'")
      .bind(userId, r.unit_id)
      .all<{ id: number }>();
    if (p < UNIT_PASS_RATIO) {
      // Unit ôn tập: từ làm sai (+ bù từ yếu của Unit). Unit ôn tập cũ (nếu có) được thay.
      const wrong = plan.questions.flatMap((q, i) => (q.type === "mcq" && q.wordId && !correctMap.get(i) ? [q.wordId] : []));
      const { results: unitWords } = await db
        .prepare(
          `SELECT ui.item_id AS id, json_extract(c.fsrs_state_json, '$.stability') AS stability
           FROM unit_items ui LEFT JOIN srs_cards c ON c.user_id = ? AND c.item_type = 'word' AND c.item_id = ui.item_id AND c.skill = 'recog'
           WHERE ui.unit_id = ? AND ui.item_type = 'word'`,
        )
        .bind(userId, r.unit_id)
        .all<{ id: number; stability: number | null }>();
      const unitWordIds = new Set(unitWords.map((w) => w.id));
      const words = pickReviewWords(
        wrong.filter((w) => unitWordIds.has(w)),
        unitWords,
      );
      for (const a of active.results) {
        stmts.push(db.prepare("UPDATE review_units SET status = 'replaced', resolved_at = ? WHERE id = ?").bind(nowSec, a.id));
      }
      if (stmts.length > 0) await db.batch(stmts.splice(0));
      const ins = await db
        .prepare(
          `INSERT INTO review_units (user_id, unit_id, assessment_id, word_ids_json, status, created_at)
           VALUES (?, ?, ?, ?, 'active', ?) RETURNING id`,
        )
        .bind(userId, r.unit_id, id, JSON.stringify(words), nowSec)
        .first<{ id: number }>();
      outcome.reviewUnit = { id: ins!.id, words: words.length };
    } else {
      for (const a of active.results) {
        stmts.push(db.prepare("UPDATE review_units SET status = 'passed', resolved_at = ? WHERE id = ?").bind(nowSec, a.id));
      }
      if (p >= SKIP_OFFER_RATIO) outcome.skipOffer = await nextUnitToSkip(db, userId, r.unit_id);
    }
  } else if (r.kind === "skip" && r.unit_id && p >= SKIP_PASS_RATIO) {
    // Nhảy cóc: từ chưa học của Unit → probably_known (vào SRS ôn lại sớm), dựng lại lộ trình không còn Unit này.
    const { results: fresh } = await db
      .prepare(
        `SELECT ui.item_id AS id FROM unit_items ui
         WHERE ui.unit_id = ? AND ui.item_type = 'word'
           AND NOT EXISTS (SELECT 1 FROM srs_cards c WHERE c.user_id = ? AND c.item_type = 'word' AND c.item_id = ui.item_id AND c.skill = 'recog')
           AND NOT EXISTS (SELECT 1 FROM user_items x WHERE x.user_id = ? AND x.item_type = 'word' AND x.item_id = ui.item_id
                           AND x.status IN ('known', 'probably_known', 'mastered'))
         ORDER BY ui.order_no`,
      )
      .bind(r.unit_id, userId, userId)
      .all<{ id: number }>();
    const seed: SeedRow[] = fresh.map((w, i) => ({
      wordId: w.id,
      status: "probably_known",
      card: seededCard(now, PROBABLY_STABILITY, spreadDue(now, i, fresh.length)),
    }));
    stmts.push(...seedStatements(db, userId, seed, now));
    outcome.skipped = { words: seed.length };
  } else if (r.kind === "mock") {
    const prev = await db
      .prepare(
        `SELECT outcome_json FROM assessments WHERE user_id = ? AND kind = 'mock' AND status = 'completed' AND id != ?
         ORDER BY completed_at DESC, id DESC LIMIT 1`,
      )
      .bind(userId, id)
      .first<{ outcome_json: string | null }>();
    const prevStreak = prev?.outcome_json ? ((JSON.parse(prev.outcome_json) as Outcome).downStreak ?? {}) : {};
    const current = await currentSkillLevels(db, userId);
    const d = decideSkillChanges(r.level, sections, current, prevStreak);
    outcome.skillChanges = d.changes;
    outcome.downStreak = d.streak;
    for (const c of d.changes) {
      stmts.push(
        db
          .prepare("INSERT INTO skill_level_changes (user_id, skill, old_level, new_level, assessment_id, created_at) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(userId, c.skill, c.from, c.to, id, nowSec),
      );
    }
  }

  stmts.push(
    db
      .prepare(
        `UPDATE assessments SET status = 'completed', score = ?, sections_json = ?, outcome_json = ?, completed_at = ?, coins = ?
         WHERE id = ? AND status = 'in_progress'`,
      )
      // Xu thưởng (PLAN.md mục 17): chỉ khi nộp bài, mỗi bài một lần (điều kiện status = 'in_progress').
      .bind(score, JSON.stringify(sections), JSON.stringify(outcome), nowSec, assessmentCoins(plan.questions.length), id),
  );
  await db.batch(stmts);
  // Lộ trình dựng lại sau khi bài kiểm tra vượt đã ghi "completed" (skippedUnitIds đọc từ assessments).
  if (outcome.skipped) {
    const rebuild = await rebuildCurrentPathStatements(db, userId);
    if (rebuild) await db.batch(rebuild);
  }
  return outcomeToResult(await getRow(db, userId, id))!;
}

/** Bỏ qua đề xuất kiểm tra vượt (đề xuất chỉ đến từ bài kiểm tra Unit gần nhất). */
export async function dismissSkipOffer(db: D1Database, userId: number): Promise<void> {
  const r = await db
    .prepare(
      `SELECT id, outcome_json FROM assessments WHERE user_id = ? AND kind = 'unit' AND status = 'completed'
       ORDER BY id DESC LIMIT 1`,
    )
    .bind(userId)
    .first<{ id: number; outcome_json: string | null }>();
  const o = r?.outcome_json ? (JSON.parse(r.outcome_json) as Outcome) : null;
  if (!r || !o?.skipOffer) throw new AssessmentError("conflict", "Không có đề xuất nào");
  o.skipOfferDismissed = true;
  await db.prepare("UPDATE assessments SET outcome_json = ? WHERE id = ?").bind(JSON.stringify(o), r.id).run();
}

/** Bỏ dở một bài (không tính điểm). */
export async function abandonAssessment(db: D1Database, userId: number, id: number): Promise<void> {
  const r = await getRow(db, userId, id);
  if (r.status !== "in_progress") throw new AssessmentError("conflict", "Bài kiểm tra đã kết thúc");
  await db.prepare("UPDATE assessments SET status = 'abandoned' WHERE id = ?").bind(id).run();
}
