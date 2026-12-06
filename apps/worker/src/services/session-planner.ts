// Giai đoạn 6: sinh bài tập hằng ngày theo lộ trình. PLAN.md mục 7.
// planItems() là hàm thuần (dễ test); ensureTodaySession() nạp dữ liệu và ghi daily_sessions.
import { MAX_HSK_LEVEL, MAKEUP_FREE_DAYS_PER_WEEK, type ExerciseType, type PlanItemType } from "@cl/shared";
import type { PathJson } from "./path-builder";
import { pickFillBlankForWords, pickReorderIds } from "./question-bank";
import { reviewFocusWords } from "./review-units";
import { dueGrammar, ensureGrammarQuestions, newGrammarForToday, pickGrammarQuestions } from "./grammar";
import { ensureFullPath } from "./path-store";

/**
 * fill_blank: id = id từ (khoá tiến độ theo từ), qid = id câu trong question_bank. reorder: id = id câu.
 * grammar: id = id điểm ngữ pháp (thẻ giới thiệu điểm mới).
 * carry = câu làm bù cho những ngày bỏ bài (PLAN.md mục 7, "Làm bù").
 */
export type PlanItem = { type: PlanItemType; id: number; isNew: boolean; qid?: number; carry?: true };
export type PlanJson = { version: 1; items: PlanItem[] };

/** Số câu mỗi phút học (20 phút ≈ 40 câu). */
export const ITEMS_PER_MINUTE = 2;
export const REVIEW_SHARE = 0.6;
export const REORDER_SHARE = 0.1;
export const WEAK_SHARE = 0.15;
/** Unit ôn tập (giai đoạn 10): tối đa ngần này phần budget cho câu ôn các từ của Unit ôn tập. */
export const REVIEW_UNIT_SHARE = 0.2;
/** Thẻ nhận diện sắp ra trắc nghiệm mà từ có câu điền từ trong kho: tỉ lệ đổi sang điền từ. */
export const FILL_BLANK_SHARE = 0.5;
/** Số câu sắp xếp ứng viên lấy từ kho cho mỗi phiên. */
const REORDER_CANDIDATES = 30;
/** Cần ít nhất ngần này lượt trả lời trong 7 ngày mới coi accuracy là đáng tin để chọn kỹ năng yếu. */
export const MIN_ATTEMPTS_FOR_WEAK = 5;

export type PlanInput = {
  budget: number;
  newQuota: number;
  /** Thẻ đến hạn, quá hạn lâu nhất trước. */
  due: { wordId: number; skill: "recog" | "listen" }[];
  /** Từ mới theo thứ tự lộ trình (chưa có thẻ recog, chưa biết). */
  newWordIds: number[];
  /** Thẻ chưa đến hạn, sắp đến hạn nhất trước — nguồn bù cho kỹ năng yếu. */
  upcoming: { wordId: number; skill: "recog" | "listen" }[];
  /** Dạng bài có accuracy thấp nhất 7 ngày qua (null nếu chưa đủ dữ liệu). */
  weakType: "mcq" | "listening" | "reorder" | null;
  /** id câu sắp xếp trong question_bank, theo thứ tự ưu tiên. */
  sentenceIds: number[];
  /** Từ có câu điền từ trong kho: wordId → id câu. */
  fillBlank?: Map<number, number>;
  /** Từ của Unit ôn tập chưa ôn xong (giai đoạn 10): mỗi từ = 1 câu nhận diện + 1 câu nghe. */
  focusWordIds?: number[];
  /** Nợ làm bù cần xếp vào bài này (đã chia theo giới hạn mỗi ngày, xem makeupAllocation). */
  makeup?: { newWords: number; items: number };
  /** Thẻ ngữ pháp đến hạn → câu sắp xếp (id câu) của điểm đó, quá hạn lâu nhất trước. Tính vào phần ôn tập. */
  grammarDue?: number[];
  /** Nguồn ngẫu nhiên, truyền vào để test. */
  rand: () => number;
};

/**
 * Chia phần bù của một ngày: tối đa `cap` câu thêm (= 1 bài thường). Mỗi từ mới bù = 2 câu (flashcard + nghe).
 * Nợ vượt `cap` thì chia theo tỉ lệ giữa từ mới và câu ôn; phần còn lại dồn sang ngày sau.
 */
export function makeupAllocation(cap: number, debtNew: number, debtItems: number): { newWords: number; items: number } {
  const wantNew = debtNew * 2;
  const total = wantNew + debtItems;
  if (total <= cap) return { newWords: debtNew, items: debtItems };
  const newWords = Math.min(debtNew, Math.floor((cap * wantNew) / total / 2));
  return { newWords, items: Math.min(debtItems, cap - newWords * 2) };
}

function shuffled<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function planItems(input: PlanInput): PlanItem[] {
  const { budget, rand } = input;
  const used = new Set<string>(); // `${type}-${id}` — mỗi dạng chỉ xuất hiện 1 lần cho mỗi từ / câu
  const out: PlanItem[] = [];
  const room = () => budget - out.length;
  const add = (type: ExerciseType, id: number, isNew: boolean, bucket: PlanItem[], qid?: number): boolean => {
    const key = `${type}-${id}`;
    if (used.has(key) || room() - bucket.length <= 0) return false;
    used.add(key);
    bucket.push(qid === undefined ? { type, id, isNew } : { type, id, isNew, qid });
    return true;
  };
  /** Câu trắc nghiệm cho thẻ nhận diện: từ có câu điền từ thì ~50% đổi sang điền từ (cùng ôn thẻ recog). */
  const addRecogChoice = (wordId: number, bucket: PlanItem[]): boolean => {
    const qid = input.fillBlank?.get(wordId);
    if (qid !== undefined && rand() < FILL_BLANK_SHARE) return add("fill_blank", wordId, false, bucket, qid);
    return add("mcq", wordId, false, bucket);
  };

  // 1. Ôn tập: tối đa 60% budget. Thẻ nhận diện luân phiên mcq (60%) / flashcard (40%); thẻ nghe → nghe.
  const reviewCap = Math.floor(budget * REVIEW_SHARE);
  const reviews: PlanItem[] = [];
  // Ngữ pháp đến hạn trước (ít thẻ hơn từ), tối đa một nửa phần ôn tập.
  for (const qid of input.grammarDue ?? []) {
    if (reviews.length >= Math.ceil(reviewCap / 2)) break;
    add("reorder", qid, false, reviews);
  }
  for (const d of input.due) {
    if (reviews.length >= reviewCap) break;
    const type: ExerciseType = d.skill === "listen" ? "listening" : rand() < 0.6 ? "mcq" : "flashcard";
    if (type === "mcq") addRecogChoice(d.wordId, reviews);
    else add(type, d.wordId, false, reviews);
  }
  out.push(...reviews);

  // 1b. Unit ôn tập: mỗi từ chưa ôn xong = trắc nghiệm / điền từ + nghe, tối đa 20% budget.
  const focus: PlanItem[] = [];
  const focusCap = Math.floor(budget * REVIEW_UNIT_SHARE);
  for (const id of input.focusWordIds ?? []) {
    if (focus.length + 2 > focusCap) break;
    addRecogChoice(id, focus);
    add("listening", id, false, focus);
  }
  out.push(...focus);

  // 2. Từ mới: mỗi từ = flashcard (làm quen) + nghe. Ôn tồn quá nhiều (vượt trần) thì giảm một nửa quota.
  const backlog = input.due.length > reviewCap;
  const quota = backlog ? Math.ceil(input.newQuota / 2) : input.newQuota;
  const newWords = input.newWordIds.slice(0, Math.min(quota, Math.floor(room() / 2)));
  const flashcards: PlanItem[] = [];
  const listens: PlanItem[] = [];
  for (const id of newWords) {
    add("flashcard", id, true, flashcards);
    add("listening", id, true, listens);
  }

  // 3. Sắp xếp câu: khoảng 10% budget, tối thiểu 2.
  const reorders: PlanItem[] = [];
  const reorderTarget = Math.max(2, Math.round(budget * REORDER_SHARE));
  const reserved = flashcards.length + listens.length;
  for (const id of input.sentenceIds) {
    if (reorders.length >= reorderTarget || reorders.length + reserved >= room()) break;
    add("reorder", id, false, reorders);
  }

  // 4. Kỹ năng yếu: thêm ~15% budget cho dạng bài yếu nhất, lấy từ thẻ chưa đến hạn.
  const weak: PlanItem[] = [];
  if (input.weakType) {
    const target = Math.round(budget * WEAK_SHARE);
    const taken = flashcards.length + listens.length + reorders.length;
    if (input.weakType === "reorder") {
      for (const id of input.sentenceIds) {
        if (weak.length >= target || taken + weak.length >= room()) break;
        add("reorder", id, false, weak);
      }
    } else {
      const skill = input.weakType === "listening" ? "listen" : "recog";
      for (const u of input.upcoming) {
        if (weak.length >= target || taken + weak.length >= room()) break;
        if (u.skill !== skill) continue;
        if (input.weakType === "mcq") addRecogChoice(u.wordId, weak);
        else add(input.weakType, u.wordId, false, weak);
      }
    }
  }

  // 5. Làm bù: thêm ngoài budget. Từ mới bù = các từ kế tiếp trong lộ trình; câu bù = thẻ đến hạn chưa xếp,
  //    rồi câu sắp xếp, rồi thẻ sắp đến hạn (ôn sớm). Không ôn một thẻ hai lần trong cùng bài.
  const carryCards: PlanItem[] = [];
  const carryRest: PlanItem[] = [];
  if (input.makeup && (input.makeup.newWords > 0 || input.makeup.items > 0)) {
    const take = (type: ExerciseType, id: number, isNew: boolean, bucket: PlanItem[], qid?: number): boolean => {
      const key = `${type}-${id}`;
      if (used.has(key)) return false;
      used.add(key);
      bucket.push(qid === undefined ? { type, id, isNew, carry: true } : { type, id, isNew, qid, carry: true });
      return true;
    };
    const recogUsed = (w: number) => used.has(`mcq-${w}`) || used.has(`flashcard-${w}`) || used.has(`fill_blank-${w}`);
    let newLeft = input.makeup.newWords;
    for (const id of input.newWordIds) {
      if (newLeft <= 0) break;
      if (used.has(`flashcard-${id}`)) continue;
      take("flashcard", id, true, carryCards);
      take("listening", id, true, carryRest);
      newLeft--;
    }
    let itemsLeft = input.makeup.items;
    const takeCard = (c: { wordId: number; skill: "recog" | "listen" }) => {
      if (c.skill === "listen") return take("listening", c.wordId, false, carryRest);
      if (recogUsed(c.wordId)) return false;
      const qid = input.fillBlank?.get(c.wordId);
      if (qid !== undefined && rand() < FILL_BLANK_SHARE) return take("fill_blank", c.wordId, false, carryRest, qid);
      return take(rand() < 0.6 ? "mcq" : "flashcard", c.wordId, false, carryRest);
    };
    for (const c of input.due) {
      if (itemsLeft <= 0) break;
      if (takeCard(c)) itemsLeft--;
    }
    for (const id of input.sentenceIds) {
      if (itemsLeft <= 0) break;
      if (take("reorder", id, false, carryRest)) itemsLeft--;
    }
    for (const c of input.upcoming) {
      if (itemsLeft <= 0) break;
      if (takeCard(c)) itemsLeft--;
    }
  }

  // Thứ tự: từ mới (flashcard) trước để làm quen, phần còn lại xáo trộn.
  return [
    ...flashcards,
    ...carryCards,
    ...shuffled([...reviews, ...focus, ...listens, ...reorders, ...weak, ...carryRest], rand),
  ];
}

/** Điểm ngữ pháp mới cần giới thiệu + câu sắp xếp luyện ngay (id câu). */
export type GrammarBlock = { grammarId: number; qids: number[] };

/**
 * Chèn thẻ giới thiệu điểm ngữ pháp mới, mỗi thẻ kèm ngay các câu sắp xếp của điểm đó, sau nhóm flashcard từ mới
 * ở đầu bài. Thêm ngoài budget (không giới hạn số điểm / ngày). Câu đã nằm chỗ khác trong bài thì chuyển về ngay
 * sau thẻ (không lặp câu).
 */
export function withGrammarBlocks(items: PlanItem[], blocks: GrammarBlock[]): PlanItem[] {
  if (blocks.length === 0) return items;
  const used = new Set(items.map(planKey));
  const moved = new Set<string>();
  const extra: PlanItem[] = [];
  for (const b of blocks) {
    const gk = `grammar-${b.grammarId}`;
    if (used.has(gk)) continue;
    used.add(gk);
    extra.push({ type: "grammar", id: b.grammarId, isNew: true });
    for (const q of b.qids) {
      const k = `reorder-${q}`;
      if (moved.has(k)) continue;
      if (used.has(k)) moved.add(k);
      used.add(k);
      moved.add(k);
      extra.push({ type: "reorder", id: q, isNew: false });
    }
  }
  const rest = items.filter((i) => !(i.type === "reorder" && moved.has(planKey(i))));
  let lead = 0;
  while (lead < rest.length && rest[lead]!.type === "flashcard" && rest[lead]!.isNew) lead++;
  return [...rest.slice(0, lead), ...extra, ...rest.slice(lead)];
}

/** Số câu sắp xếp luyện ngay sau thẻ giới thiệu một điểm ngữ pháp mới. */
export const GRAMMAR_INTRO_REORDERS = 2;

// ───────────────────────── Nạp dữ liệu + lưu ─────────────────────────

type SkillRow = { item_id: number; skill: "recog" | "listen" };

export type SessionRow = {
  id: number;
  date: string;
  status: "pending" | "in_progress" | "completed";
  plan_json: string;
  score: number | null;
  started_at: number | null;
  completed_at: number | null;
  makeup_json?: string | null;
};

const SESSION_COLS = "id, date, status, plan_json, score, started_at, completed_at, makeup_json";

export function planKey(i: PlanItem): string {
  return `${i.type}-${i.id}`;
}

export async function loadPath(db: D1Database, userId: number) {
  return db
    .prepare(
      `SELECT p.path_json, p.daily_new_quota, p.daily_minutes, up.current_unit_id
       FROM user_progress up JOIN learning_paths p ON p.id = up.current_path_id
       WHERE up.user_id = ? AND up.placement_done = 1`,
    )
    .bind(userId)
    .first<{ path_json: string; daily_new_quota: number; daily_minutes: number; current_unit_id: number | null }>();
}

/** D1 giới hạn số tham số mỗi câu lệnh (100): truy vấn Unit theo lô. */
const UNIT_CHUNK = 90;

/**
 * Từ mới theo thứ tự các Unit trong lộ trình: chưa có thẻ recog và chưa ở trạng thái đã biết.
 * Lấy theo lô Unit (lộ trình tới HSK 6 có ~127 Unit, vượt giới hạn tham số của D1), dừng khi đủ `limit` từ.
 */
export async function loadNewWords(db: D1Database, userId: number, path: PathJson, limit: number) {
  const unitIds = path.units.map((u) => u.unitId);
  const out: { wordId: number; unitId: number }[] = [];
  if (unitIds.length === 0 || limit <= 0) return out;
  const rank = new Map(unitIds.map((id, i) => [id, i]));
  for (let i = 0; i < unitIds.length && out.length < limit; i += UNIT_CHUNK) {
    const part = unitIds.slice(i, i + UNIT_CHUNK);
    const { results } = await db
      .prepare(
        `SELECT ui.item_id AS word_id, ui.unit_id, ui.order_no
         FROM unit_items ui
         WHERE ui.item_type = 'word' AND ui.unit_id IN (${part.map(() => "?").join(",")})
           AND NOT EXISTS (SELECT 1 FROM srs_cards c WHERE c.user_id = ? AND c.item_type = 'word' AND c.item_id = ui.item_id AND c.skill = 'recog')
           AND NOT EXISTS (SELECT 1 FROM user_items x WHERE x.user_id = ? AND x.item_type = 'word' AND x.item_id = ui.item_id
                           AND x.status IN ('known', 'probably_known', 'mastered'))`,
      )
      .bind(...part, userId, userId)
      .all<{ word_id: number; unit_id: number; order_no: number | null }>();
    // Sắp theo thứ tự Unit trong lộ trình; trong Unit giữ thứ tự order_no (chưa có thì theo id).
    results.sort(
      (a, b) =>
        rank.get(a.unit_id)! - rank.get(b.unit_id)! || (a.order_no ?? 0) - (b.order_no ?? 0) || a.word_id - b.word_id,
    );
    for (const r of results) out.push({ wordId: r.word_id, unitId: r.unit_id });
  }
  return out.slice(0, limit);
}

/** Dạng bài có accuracy thấp nhất trong 7 ngày qua (cần ≥ MIN_ATTEMPTS_FOR_WEAK lượt). */
async function loadWeakType(db: D1Database, userId: number, nowSec: number): Promise<PlanInput["weakType"]> {
  const { results } = await db
    .prepare(
      // Điền từ cũng ôn thẻ nhận diện nên gộp chung với trắc nghiệm.
      `SELECT CASE exercise_type WHEN 'fill_blank' THEN 'mcq' ELSE exercise_type END AS t, COUNT(*) AS n, SUM(correct) AS ok
       FROM attempts WHERE user_id = ? AND created_at >= ? AND exercise_type IN ('mcq', 'fill_blank', 'listening', 'reorder')
       GROUP BY t`,
    )
    .bind(userId, nowSec - 7 * 86_400)
    .all<{ t: "mcq" | "listening" | "reorder"; n: number; ok: number }>();
  let best: { t: "mcq" | "listening" | "reorder"; acc: number } | null = null;
  for (const r of results) {
    if (r.n < MIN_ATTEMPTS_FOR_WEAK) continue;
    const acc = r.ok / r.n;
    if (!best || acc < best.acc) best = { t: r.t, acc };
  }
  // Chỉ coi là yếu nếu thực sự chưa tốt; accuracy ≥ 90% thì khỏi dồn thêm.
  return best && best.acc < 0.9 ? best.t : null;
}

export async function generatePlan(
  db: D1Database,
  userId: number,
  now: Date,
  rand: () => number = Math.random,
  /** Ngày của phiên (giờ VN). Có thì tính nợ làm bù từ các phiên trước ngày này. */
  date?: string,
): Promise<{ plan: PlanJson; currentUnitId: number | null; makeup: MakeupState | null } | null> {
  const row = await loadPath(db, userId);
  if (!row) return null; // chưa xong onboarding
  const path = JSON.parse(row.path_json) as PathJson;
  const budget = row.daily_minutes * ITEMS_PER_MINUTE;
  const nowSec = Math.floor(now.getTime() / 1000);
  const reviewCap = Math.floor(budget * REVIEW_SHARE);

  const debt = date
    ? await makeupDebt(db, userId, date, { newWords: row.daily_new_quota, items: budget })
    : null;
  const alloc = debt ? makeupAllocation(budget, debt.debtNew, debt.debtItems) : { newWords: 0, items: 0 };
  // Có phần bù thì lấy dư thẻ / câu để còn chỗ chọn.
  const extra = alloc.items > 0 ? budget : 0;

  const [dueRes, upcomingRes, weakType, overall] = await Promise.all([
    // lấy dư 1 thẻ so với trần để biết có tồn đọng hay không
    db
      .prepare(
        `SELECT item_id, skill FROM srs_cards
         WHERE user_id = ? AND item_type = 'word' AND skill IN ('recog', 'listen') AND due_at <= ?
         ORDER BY due_at LIMIT ?`,
      )
      .bind(userId, nowSec, reviewCap + 1 + extra)
      .all<SkillRow>(),
    db
      .prepare(
        `SELECT item_id, skill FROM srs_cards
         WHERE user_id = ? AND item_type = 'word' AND skill IN ('recog', 'listen') AND due_at > ?
         ORDER BY due_at LIMIT ?`,
      )
      .bind(userId, nowSec, 40 + extra)
      .all<SkillRow>(),
    loadWeakType(db, userId, nowSec),
    db.prepare("SELECT overall_level FROM placement_results WHERE user_id = ?").bind(userId).first<{ overall_level: number }>(),
  ]);

  // Mỗi từ mới tốn 2 câu (flashcard + nghe); lấy dư để planner tự cắt.
  const newWords = await loadNewWords(
    db,
    userId,
    path,
    Math.min(row.daily_new_quota, Math.floor(budget / 2)) + alloc.newWords,
  );
  // Cấp câu sắp xếp: cấp của Unit đang học (theo từ mới đầu tiên), chưa có thì trình độ tổng.
  const unitId = newWords[0]?.unitId ?? row.current_unit_id;
  const unitLevel = path.units.find((u) => u.unitId === unitId)?.level;
  const level = Math.min(MAX_HSK_LEVEL, Math.max(1, unitLevel ?? overall?.overall_level ?? 1));
  const due = dueRes.results.map((r) => ({ wordId: r.item_id, skill: r.skill }));
  const upcoming = upcomingRes.results.map((r) => ({ wordId: r.item_id, skill: r.skill }));
  const recogWords = [...due, ...upcoming].filter((d) => d.skill === "recog").map((d) => d.wordId);
  const focusWordIds = await reviewFocusWords(db, userId);
  const dueGrammarIds = await dueGrammar(db, userId, nowSec, Math.ceil(reviewCap / 2));
  await ensureGrammarQuestions(db, dueGrammarIds);
  const dueGrammarQ = await pickGrammarQuestions(db, userId, dueGrammarIds, 1);
  const [sentenceIds, fillBlank] = await Promise.all([
    pickReorderIds(db, userId, level, REORDER_CANDIDATES + extra),
    pickFillBlankForWords(db, userId, [...recogWords, ...focusWordIds]),
  ]);

  const items = planItems({
    budget,
    newQuota: row.daily_new_quota,
    due,
    newWordIds: newWords.map((w) => w.wordId),
    upcoming,
    weakType,
    sentenceIds,
    fillBlank,
    focusWordIds,
    makeup: alloc,
    grammarDue: dueGrammarIds.flatMap((g) => dueGrammarQ.get(g) ?? []),
    rand,
  });

  // Ngữ pháp mới theo tiến độ Unit, tính theo các từ mới thật sự có trong bài hôm nay (kể cả phần bù).
  const plannedNew = new Set(items.filter((i) => i.type === "flashcard" && i.isNew).map((i) => i.id));
  const grammarIds = await newGrammarForToday(db, userId, path, newWords.filter((w) => plannedNew.has(w.wordId)));
  await ensureGrammarQuestions(db, grammarIds);
  const introQ = await pickGrammarQuestions(db, userId, grammarIds, GRAMMAR_INTRO_REORDERS);
  const planned = withGrammarBlocks(
    items,
    grammarIds.map((g) => ({ grammarId: g, qids: introQ.get(g) ?? [] })),
  );

  let makeup: MakeupState | null = null;
  if (debt) {
    const carriedNew = items.filter((i) => i.carry && i.isNew && i.type === "flashcard").length;
    const carriedItems = items.filter((i) => i.carry && !i.isNew).length;
    // Không đủ từ / câu để bù (vd hết lộ trình, chưa có thẻ nào) thì xoá phần nợ đó thay vì để treo mãi.
    makeup = {
      missedWeek: debt.missedWeek,
      debtNew: carriedNew < alloc.newWords ? 0 : debt.debtNew - carriedNew,
      debtItems: carriedItems < alloc.items ? 0 : debt.debtItems - carriedItems,
      carriedNew,
      carriedItems,
    };
  }
  // Unit hiện tại = Unit của từ mới đầu tiên; hết từ mới thì giữ nguyên.
  return { plan: { version: 1, items: planned }, currentUnitId: unitId, makeup };
}

// ───────────────────────── Làm bù khi bỏ bài (PLAN.md mục 7) ─────────────────────────

/** Nợ tối đa = ngần này ngày bài (số từ mới / ngày và số câu / ngày). */
export const MAKEUP_MAX_DAYS = 7;

/** Lưu trong daily_sessions.makeup_json. debt* là nợ CÒN LẠI sau khi đã xếp phần bù vào phiên này. */
export type MakeupState = {
  /** Số ngày bỏ bài trong tuần (từ thứ Hai) trước ngày của phiên, lúc sinh phiên. */
  missedWeek: number;
  debtNew: number;
  debtItems: number;
  /** Phần bù đã xếp vào phiên này. */
  carriedNew: number;
  carriedItems: number;
};

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Thứ Hai của tuần chứa `date` (YYYY-MM-DD). */
export function mondayOf(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Chủ nhật
  return addDays(date, -((dow + 6) % 7));
}

/**
 * Đọc DB một lần, trả hàm đếm số ngày bỏ bài trong [start, end) với start ≥ `from`, end ≤ `to`.
 * Ngày bỏ bài = ngày không có phiên đã xong (kể cả ngày không có phiên). Không tính trước phiên đầu tiên.
 */
async function missedCounter(
  db: D1Database,
  userId: number,
  from: string,
  to: string,
): Promise<(start: string, end: string) => number> {
  const [first, done] = await Promise.all([
    db.prepare("SELECT MIN(date) AS d FROM daily_sessions WHERE user_id = ?").bind(userId).first<{ d: string | null }>(),
    db
      .prepare("SELECT date FROM daily_sessions WHERE user_id = ? AND date >= ? AND date < ? AND status = 'completed'")
      .bind(userId, from, to)
      .all<{ date: string }>(),
  ]);
  const firstDate = first?.d;
  const completed = new Set(done.results.map((r) => r.date));
  return (start, end) => {
    if (!firstDate) return 0;
    let n = 0;
    for (let d = start < firstDate ? firstDate : start; d < end; d = addDays(d, 1)) if (!completed.has(d)) n++;
    return n;
  };
}

/** Số ngày bỏ bài trong tuần chứa `date`, từ thứ Hai đến trước `date`. */
export async function missedThisWeek(db: D1Database, userId: number, date: string): Promise<number> {
  const monday = mondayOf(date);
  return (await missedCounter(db, userId, monday, date))(monday, date);
}

/** Phần chưa qua của một phiên: số từ mới (đếm theo từ) và số câu khác. carry = phần bù hay phần thường. */
export function unpaidPart(plan: PlanJson, passed: Set<string>, carry: boolean): { newWords: number; items: number } {
  // Thẻ giới thiệu ngữ pháp không thành nợ: điểm chưa giới thiệu tự được xếp lại vào bài sau.
  const left = plan.items.filter((i) => !!i.carry === carry && i.type !== "grammar" && !passed.has(planKey(i)));
  return {
    newWords: new Set(left.filter((i) => i.isNew).map((i) => i.id)).size,
    items: left.filter((i) => !i.isNew).length,
  };
}

type HistoryRow = { id: number; date: string; status: string; plan_json: string; makeup_json: string | null };

/**
 * Nợ làm bù trước khi xếp bài ngày `date`. Chỉ xét phiên gần nhất trước `date`: mỗi phiên là "phiên gần nhất"
 * ở đúng một lần sinh bài (phiên sinh theo thứ tự ngày), nên phần chưa làm của nó chỉ tính một lần.
 * - nợ còn lại của phiên đó;
 * - phiên đó chưa xong: phần bù chưa làm trả lại vào nợ; phần thường chưa làm thành nợ nếu ngày đó đã quá số ngày
 *   nghỉ của tuần (ngày bỏ thứ MAKEUP_FREE_DAYS_PER_WEEK + 1 trở đi, tuần từ thứ Hai). Ngày nghỉ được miễn;
 * - trần MAKEUP_MAX_DAYS ngày bài. Phiên sinh trước khi có làm bù (không có makeup_json) không tạo nợ.
 */
export async function makeupDebt(
  db: D1Database,
  userId: number,
  date: string,
  dayWorth: { newWords: number; items: number },
): Promise<{ missedWeek: number; debtNew: number; debtItems: number }> {
  const latest = await db
    .prepare(
      `SELECT id, date, status, plan_json, makeup_json FROM daily_sessions
       WHERE user_id = ? AND date < ? ORDER BY date DESC LIMIT 1`,
    )
    .bind(userId, date)
    .first<HistoryRow>();
  if (!latest) return { missedWeek: 0, debtNew: 0, debtItems: 0 };

  const missed = await missedCounter(db, userId, mondayOf(latest.date), date);
  const missedWeek = missed(mondayOf(date), date);
  const latestState = latest.makeup_json ? (JSON.parse(latest.makeup_json) as Partial<MakeupState>) : null;
  let debtNew = latestState?.debtNew ?? 0;
  let debtItems = latestState?.debtItems ?? 0;
  if (latest.status !== "completed" && latestState) {
    const plan = JSON.parse(latest.plan_json) as PlanJson;
    const p = await sessionProgress(db, latest.id, plan);
    const parts = [unpaidPart(plan, p.passedKeys, true)];
    // Trước ngày đó trong cùng tuần đã bỏ đủ số ngày nghỉ thì ngày đó không còn là ngày nghỉ.
    if (missed(mondayOf(latest.date), latest.date) >= MAKEUP_FREE_DAYS_PER_WEEK) parts.push(unpaidPart(plan, p.passedKeys, false));
    for (const u of parts) {
      debtNew += u.newWords;
      debtItems += u.items;
    }
  }
  return {
    missedWeek,
    debtNew: Math.min(debtNew, MAKEUP_MAX_DAYS * dayWorth.newWords),
    debtItems: Math.min(debtItems, MAKEUP_MAX_DAYS * dayWorth.items),
  };
}

/** Lấy phiên của ngày `date` (giờ VN); chưa có thì sinh. null = chưa xong onboarding. */
export async function ensureTodaySession(
  db: D1Database,
  userId: number,
  date: string,
  now = new Date(),
): Promise<SessionRow | null> {
  const get = () =>
    db.prepare(`SELECT ${SESSION_COLS} FROM daily_sessions WHERE user_id = ? AND date = ?`).bind(userId, date).first<SessionRow>();
  const existing = await get();
  if (existing) return existing;

  await ensureFullPath(db, userId);
  const gen = await generatePlan(db, userId, now, Math.random, date);
  if (!gen) return null;
  // ON CONFLICT: nếu cron và người dùng cùng sinh thì chỉ một bản được giữ. Nợ làm bù nằm trong chính dòng này
  // nên bản bị bỏ cũng không làm lệch nợ.
  await db.batch([
    db
      .prepare(
        `INSERT INTO daily_sessions (user_id, date, status, plan_json, makeup_json) VALUES (?, ?, 'pending', ?, ?)
         ON CONFLICT (user_id, date) DO NOTHING`,
      )
      .bind(userId, date, JSON.stringify(gen.plan), gen.makeup ? JSON.stringify(gen.makeup) : null),
    db
      .prepare("UPDATE user_progress SET current_unit_id = ?, updated_at = unixepoch() WHERE user_id = ?")
      .bind(gen.currentUnitId, userId),
  ]);
  return get();
}

/** Câu đã trả lời sai phải đúng ngần này lần liên tiếp mới tính là qua. */
export const RETRY_STREAK = 2;

export type SessionProgress = {
  total: number;
  /** Số câu đã qua. */
  done: number;
  /** Số câu đúng ngay lần đầu. */
  correct: number;
  passedKeys: Set<string>;
  /** Câu đã làm nhưng chưa qua: key → số lần đúng liên tiếp còn cần. */
  retries: Map<string, number>;
};

type ItemState = { firstCorrect: boolean; hadWrong: boolean; streak: number; passed: boolean };

/** Một câu qua khi đúng ngay lần đầu, hoặc (đã từng sai) đúng RETRY_STREAK lần liên tiếp sau lần sai cuối. Qua rồi thì giữ. */
export function itemState(results: boolean[]): ItemState | null {
  if (results.length === 0) return null;
  const s: ItemState = { firstCorrect: results[0]!, hadWrong: false, streak: 0, passed: false };
  for (const ok of results) {
    if (s.passed) break;
    if (!ok) {
      s.hadWrong = true;
      s.streak = 0;
    } else if (!s.hadWrong) {
      s.passed = true;
    } else if (++s.streak >= RETRY_STREAK) {
      s.passed = true;
    }
  }
  return s;
}

/** Tiến độ phiên theo các attempt gắn session_id. Phiên xong khi mọi câu đã qua (câu sai phải luyện lại). */
export async function sessionProgress(db: D1Database, sessionId: number, plan: PlanJson): Promise<SessionProgress> {
  const { results } = await db
    .prepare("SELECT exercise_type, item_id, correct FROM attempts WHERE session_id = ? ORDER BY id")
    .bind(sessionId)
    .all<{ exercise_type: string; item_id: number; correct: number }>();
  const byKey = new Map<string, boolean[]>();
  for (const r of results) {
    const key = `${r.exercise_type}-${r.item_id}`;
    const list = byKey.get(key) ?? [];
    list.push(!!r.correct);
    byKey.set(key, list);
  }
  const planKeys = plan.items.map(planKey);
  const passedKeys = new Set<string>();
  const retries = new Map<string, number>();
  let correct = 0;
  for (const k of planKeys) {
    const s = itemState(byKey.get(k) ?? []);
    if (!s) continue;
    if (s.firstCorrect) correct++;
    if (s.passed) passedKeys.add(k);
    else retries.set(k, RETRY_STREAK - s.streak);
  }
  return { total: planKeys.length, done: passedKeys.size, correct, passedKeys, retries };
}

/** Gọi sau mỗi lượt trả lời có session: cập nhật in_progress / completed. Trả về true nếu vừa hoàn thành. */
export async function advanceSession(db: D1Database, session: SessionRow, now: Date): Promise<boolean> {
  if (session.status === "completed") return false;
  const plan = JSON.parse(session.plan_json) as PlanJson;
  const p = await sessionProgress(db, session.id, plan);
  const sec = Math.floor(now.getTime() / 1000);
  if (p.total > 0 && p.done >= p.total) {
    await db
      .prepare("UPDATE daily_sessions SET status = 'completed', score = ?, completed_at = ?, started_at = COALESCE(started_at, ?) WHERE id = ?")
      .bind(p.correct, sec, sec, session.id)
      .run();
    return true;
  }
  if (session.status === "pending") {
    await db.prepare("UPDATE daily_sessions SET status = 'in_progress', started_at = ? WHERE id = ?").bind(sec, session.id).run();
  }
  return false;
}
