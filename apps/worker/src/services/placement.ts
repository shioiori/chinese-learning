import { MAX_HSK_LEVEL } from "@cl/shared";
import { State, createEmptyCard, type Card } from "ts-fsrs";
import { serializeCard } from "./srs";

// Giai đoạn 5, phần B: bài kiểm tra thích ứng. PLAN.md mục 5.2, 5.3.
// - Mỗi kỹ năng có "bậc thang" riêng, bắt đầu ở cấp tự đánh giá; đúng thì lên 1 cấp, sai thì xuống 1 cấp (1..cấp cao nhất).
// - 32 câu, xen kẽ: từ vựng 10, nghe 8, ngữ pháp 8, đọc 6.
// - Trình độ của kỹ năng = cấp cao nhất có tỉ lệ đúng ≥ 60%. Trình độ tổng = min(từ vựng, ngữ pháp).
// Trạng thái bậc thang không lưu riêng mà suy lại từ placement_attempts (nên tạm dừng / làm tiếp không mất gì).

export const SKILLS = ["vocab", "listening", "grammar", "reading"] as const;
export type PlacementSkill = (typeof SKILLS)[number];
export type SkillLevels = Record<PlacementSkill, number>;

export const QUOTAS: Record<PlacementSkill, number> = { vocab: 10, listening: 8, grammar: 8, reading: 6 };
export const TOTAL_QUESTIONS = SKILLS.reduce((s, k) => s + QUOTAS[k], 0);
export const PASS_RATE = 0.6;
export const MIN_LEVEL = 1;
export const MAX_LEVEL = MAX_HSK_LEVEL;

export type QuestionRow = {
  id: number;
  code: string;
  level: number;
  skill: PlacementSkill;
  type: "mcq" | "reorder";
  payload_json: string;
  difficulty: number;
};

/** Lượt đã trả lời, theo thứ tự trả lời. */
export type AnsweredRow = { question_id: number; level: number; skill: PlacementSkill; correct: number | boolean };

const clampLevel = (l: number) => Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, l));

/** Cấp hiện tại của bậc thang từng kỹ năng. */
export function currentLevels(startLevel: number, answered: AnsweredRow[]): SkillLevels {
  const start = clampLevel(startLevel);
  const lv: SkillLevels = { vocab: start, listening: start, grammar: start, reading: start };
  for (const a of answered) lv[a.skill] = clampLevel(a.level + (a.correct ? 1 : -1));
  return lv;
}

export function askedCounts(answered: AnsweredRow[]): Record<PlacementSkill, number> {
  const n = { vocab: 0, listening: 0, grammar: 0, reading: 0 };
  for (const a of answered) n[a.skill]++;
  return n;
}

/**
 * Kỹ năng hỏi tiếp theo: kỹ năng còn quota có tỉ lệ đã hỏi / quota thấp nhất (xen kẽ đều).
 * `exhausted` là các kỹ năng đã hết câu trong ngân hàng.
 */
export function nextSkill(answered: AnsweredRow[], exhausted: Set<PlacementSkill> = new Set()): PlacementSkill | null {
  const n = askedCounts(answered);
  let best: PlacementSkill | null = null;
  let bestRatio = Infinity;
  for (const s of SKILLS) {
    if (n[s] >= QUOTAS[s] || exhausted.has(s)) continue;
    const r = n[s] / QUOTAS[s];
    if (r < bestRatio) {
      best = s;
      bestRatio = r;
    }
  }
  return best;
}

/**
 * Chọn câu cho kỹ năng ở cấp mục tiêu. Hết câu ở cấp đó thì lấy cấp gần nhất còn câu (ưu tiên cấp thấp hơn khi bằng khoảng cách).
 * Trong một cấp: lần đầu hỏi ở cấp đó lấy độ khó 2 (giữa), sau đó lấy độ khó chưa hỏi nhiều nhất; còn lại chọn ngẫu nhiên.
 */
export function pickQuestion(
  pool: QuestionRow[],
  answeredIds: Set<number>,
  skill: PlacementSkill,
  targetLevel: number,
  rand: () => number = Math.random,
): QuestionRow | null {
  const free = pool.filter((q) => q.skill === skill && !answeredIds.has(q.id));
  if (free.length === 0) return null;
  const levels = [...new Set(free.map((q) => q.level))].sort(
    (a, b) => Math.abs(a - targetLevel) - Math.abs(b - targetLevel) || a - b,
  );
  const level = levels[0]!;
  const atLevel = free.filter((q) => q.level === level);
  const askedHere = pool.filter((q) => q.skill === skill && q.level === level && answeredIds.has(q.id));
  const askedByDiff = new Map<number, number>();
  for (const q of askedHere) askedByDiff.set(q.difficulty, (askedByDiff.get(q.difficulty) ?? 0) + 1);
  const score = (q: QuestionRow) =>
    (askedByDiff.get(q.difficulty) ?? 0) * 10 + (askedHere.length === 0 ? Math.abs(q.difficulty - 2) : 0);
  const min = Math.min(...atLevel.map(score));
  const best = atLevel.filter((q) => score(q) === min);
  return best[Math.floor(rand() * best.length)]!;
}

/**
 * Trình độ của một kỹ năng = cấp cao nhất có tỉ lệ đúng ≥ 60%.
 * Cần ít nhất 2 câu ở cấp đó; nếu không cấp nào đủ 2 câu thì xét cả cấp chỉ có 1 câu.
 * 0 = dưới HSK 1.
 */
export function skillLevel(answers: { level: number; correct: number | boolean }[]): number {
  const by = new Map<number, { n: number; ok: number }>();
  for (const a of answers) {
    const s = by.get(a.level) ?? { n: 0, ok: 0 };
    s.n++;
    if (a.correct) s.ok++;
    by.set(a.level, s);
  }
  const levels = [...by.keys()].sort((a, b) => b - a);
  for (const minN of [2, 1]) {
    for (const l of levels) {
      const s = by.get(l)!;
      if (s.n >= minN && s.ok / s.n >= PASS_RATE) return l;
    }
  }
  return 0;
}

export function scoreSkills(answered: AnsweredRow[]): { skills: SkillLevels; overall: number } {
  const skills = {} as SkillLevels;
  for (const s of SKILLS) skills[s] = skillLevel(answered.filter((a) => a.skill === s));
  return { skills, overall: Math.min(skills.vocab, skills.grammar) };
}

/**
 * Ước tính số từ đã biết ở từng cấp (trên số từ mới của cấp đó).
 * Cấp có câu từ vựng: dùng tỉ lệ đúng. Cấp không hỏi: dưới trình độ từ vựng ⇒ 90%, bằng ⇒ 70%, trên ⇒ 0.
 * Sau đó ép đơn điệu: tỉ lệ của một cấp không thấp hơn tỉ lệ của cấp cao hơn (biết từ khó thì biết từ dễ).
 */
export function estimateKnownWords(
  vocabAnswers: { level: number; correct: number | boolean }[],
  vocabLevel: number,
  newWordsPerLevel: Record<number, number>,
): Record<string, number> {
  const rates: Record<number, number> = {};
  for (let l = MIN_LEVEL; l <= MAX_LEVEL; l++) {
    const here = vocabAnswers.filter((a) => a.level === l);
    let rate: number;
    // Cấp trên trình độ từ vựng: không suy rộng từ vài câu đoán trúng.
    if (l > vocabLevel) rate = 0;
    else if (here.length > 0) rate = here.filter((a) => a.correct).length / here.length;
    else if (l < vocabLevel) rate = 0.9;
    else rate = 0.7;
    rates[l] = rate;
  }
  for (let l = MAX_LEVEL - 1; l >= MIN_LEVEL; l--) rates[l] = Math.max(rates[l]!, rates[l + 1]!);

  const out: Record<string, number> = {};
  for (let l = MIN_LEVEL; l <= MAX_LEVEL; l++) out[String(l)] = Math.round(rates[l]! * (newWordsPerLevel[l] ?? 0));
  return out;
}

// ---------- Đưa từ vào SRS sau khảo sát ----------

const DAY_MS = 86_400_000;

/** Thẻ ở trạng thái Review với độ ổn định cho trước, đến hạn vào `due`. */
export function seededCard(now: Date, stability: number, due: Date): Card {
  const scheduledDays = Math.max(1, Math.round((due.getTime() - now.getTime()) / DAY_MS));
  return {
    ...createEmptyCard(now),
    state: State.Review,
    stability,
    difficulty: 5,
    due,
    last_review: now,
    reps: 1,
    scheduled_days: scheduledDays,
  };
}

/** Từ trả lời đúng: biết chắc. Độ ổn định 30 ngày, đến hạn rải trong 25–40 ngày. */
export const KNOWN_STABILITY = 30;
/** Từ suy ra (probably_known): độ ổn định 10 ngày, kiểm tra lại sớm. */
export const PROBABLY_STABILITY = 10;

/**
 * Ngày đến hạn rải đều cho n thẻ probably_known: bắt đầu từ ngày 7, kéo dài ít nhất 14 ngày (tức 1–3 tuần),
 * nhưng không quá ~10 thẻ mỗi ngày — nhiều thẻ thì kéo dài cửa sổ để không dồn review.
 */
export function spreadDue(now: Date, i: number, n: number, rand: () => number = Math.random): Date {
  const windowDays = Math.max(14, Math.ceil(n / 10));
  const day = 7 + Math.floor(((i + rand()) / Math.max(1, n)) * windowDays);
  return new Date(now.getTime() + day * DAY_MS);
}

export function knownDue(now: Date, rand: () => number = Math.random): Date {
  return new Date(now.getTime() + (25 + Math.floor(rand() * 16)) * DAY_MS);
}

export type SeedRow = { wordId: number; status: "known" | "probably_known"; card: Card };

/** Câu lệnh (đã bind) ghi thẻ SRS + user_items. Không ghi đè thẻ có sẵn, không hạ known/mastered. */
export function seedStatements(db: D1Database, userId: number, rows: SeedRow[], now: Date): D1PreparedStatement[] {
  const nowSec = Math.floor(now.getTime() / 1000);
  const stmts: D1PreparedStatement[] = [];
  const CHUNK = 12; // 7 tham số / dòng, D1 giới hạn 100 tham số / câu lệnh
  for (let i = 0; i < rows.length; i += CHUNK) {
    const part = rows.slice(i, i + CHUNK);
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO srs_cards (user_id, item_type, item_id, skill, fsrs_state_json, due_at, last_review_at, created_at)
           VALUES ${part.map(() => "(?, 'word', ?, 'recog', ?, ?, ?, ?)").join(", ")}`,
        )
        .bind(
          ...part.flatMap((r) => [
            userId,
            r.wordId,
            serializeCard(r.card),
            Math.floor(r.card.due.getTime() / 1000),
            nowSec,
            nowSec,
          ]),
        ),
    );
    stmts.push(
      db
        .prepare(
          `INSERT INTO user_items (user_id, item_type, item_id, status, updated_at)
           VALUES ${part.map(() => "(?, 'word', ?, ?, ?)").join(", ")}
           ON CONFLICT (user_id, item_type, item_id) DO UPDATE SET
             status = CASE
               WHEN user_items.status IN ('known', 'mastered') THEN user_items.status
               ELSE excluded.status END,
             updated_at = excluded.updated_at`,
        )
        .bind(...part.flatMap((r) => [userId, r.wordId, r.status, nowSec])),
    );
  }
  return stmts;
}

// ---------- Câu hỏi gửi cho client (không có đáp án) ----------

export type PublicPlacementQuestion =
  | {
      id: number;
      skill: PlacementSkill;
      type: "mcq";
      level: number;
      prompt?: string; // câu chứa từ / đoạn đọc (tiếng Trung)
      audio?: string; // câu cho TTS (nghe) — client không hiển thị
      question: string; // câu hỏi tiếng Việt
      options: { id: number; label: string }[];
    }
  | { id: number; skill: PlacementSkill; type: "reorder"; level: number; question: string; tokens: string[] };

type McqPayload = {
  prompt_zh?: string;
  passage_zh?: string;
  audio_zh?: string;
  question_vi: string;
  options: string[];
  answer: number;
  target_word?: string;
};
type ReorderPayload = { tokens: string[]; alts?: string[]; vi: string };

function shuffle<T>(arr: T[], rand: () => number = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function toPublicQuestion(q: QuestionRow, rand: () => number = Math.random): PublicPlacementQuestion {
  if (q.type === "reorder") {
    const p = JSON.parse(q.payload_json) as ReorderPayload;
    let tokens = shuffle(p.tokens, rand);
    for (let i = 0; i < 5 && p.tokens.length > 1 && tokens.join("") === p.tokens.join(""); i++) {
      tokens = shuffle(p.tokens, rand);
    }
    return {
      id: q.id,
      skill: q.skill,
      type: "reorder",
      level: q.level,
      question: `Sắp xếp thành câu đúng: “${p.vi}”`,
      tokens,
    };
  }
  const p = JSON.parse(q.payload_json) as McqPayload;
  return {
    id: q.id,
    skill: q.skill,
    type: "mcq",
    level: q.level,
    ...(p.prompt_zh || p.passage_zh ? { prompt: p.prompt_zh ?? p.passage_zh } : {}),
    ...(p.audio_zh ? { audio: p.audio_zh } : {}),
    question: p.question_vi,
    // id = chỉ số gốc của phương án; client nhận thứ tự đã xáo.
    options: shuffle(
      p.options.map((label, id) => ({ id, label })),
      rand,
    ),
  };
}

/** Chấm một câu. answer: chỉ số phương án (mcq) hoặc dãy token (reorder). */
export function gradeQuestion(
  q: QuestionRow,
  answer: { chosenId: number } | { tokens: string[] } | { skipped: true },
): { correct: boolean; correctOptionId?: number; correctTokens?: string[] } {
  if (q.type === "reorder") {
    const p = JSON.parse(q.payload_json) as ReorderPayload;
    const tokens = "tokens" in answer ? answer.tokens : [];
    const joined = tokens.join("");
    const correct = joined === p.tokens.join("") || (p.alts ?? []).includes(joined);
    return { correct, correctTokens: correct ? tokens : p.tokens };
  }
  const p = JSON.parse(q.payload_json) as McqPayload;
  const correct = "chosenId" in answer && answer.chosenId === p.answer;
  return { correct, correctOptionId: p.answer };
}

/** Từ mục tiêu của câu từ vựng (để đánh dấu known khi trả lời đúng). */
export function targetWordOf(q: QuestionRow): string | null {
  if (q.skill !== "vocab" || q.type !== "mcq") return null;
  return (JSON.parse(q.payload_json) as McqPayload).target_word ?? null;
}
