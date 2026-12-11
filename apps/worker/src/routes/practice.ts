import { Hono } from "hono";
import { and, eq, sql } from "drizzle-orm";
import {
  attemptRequestSchema,
  practiceQuerySchema,
  reportQuestionRequestSchema,
  type AttemptResponse,
  type PracticeItem,
  type PracticeResponse,
  type PreviewEntry,
  type PathWordsResponse,
  type UpcomingResponse,
  type Word,
  pathWordsQuerySchema,
  upcomingQuerySchema,
  coinsForAttempt,
} from "@cl/shared";
import type { AppEnv } from "../app";
import { attempts, srsCards, userItems } from "../db/schema-learning";
import { getDb } from "../lib/db";
import { apiError, parseBody, validate } from "../lib/http";
import { requireAuth, type AuthVars } from "../middleware/auth";
import { WORD_COLS, choiceItem, shortMeaning, toWord, type WordDbRow } from "../services/exercise-builder";
import {
  fillBlankItem,
  getQuestion,
  getQuestions,
  isCorrectOrder,
  parseFillBlank,
  parseReorder,
  pickFillBlankAtLevel,
  pickReorderIds,
  reorderItem,
  reorderTokens,
  type QuestionRow,
} from "../services/question-bank";
import { KNOWN_STABILITY, knownDue, seededCard } from "../services/placement";
import { advanceSession, loadNewWords, loadPath, type SessionRow } from "../services/session-planner";
import { ensureFullPath, todayVN } from "../services/path-store";
import { vnDayStart } from "../services/calibration";
import type { PathJson } from "../services/path-builder";
import { coinBalance } from "../services/coins";
import { introduceGrammar, loadGrammarInfo, reviewGrammar } from "../services/grammar";
import { itemStatusFromCard, newCard, parseCard, review, serializeCard } from "../services/srs";

type Skill = "recog" | "listen";
const skillFor = (type: "flashcard" | "mcq" | "listening" | "fill_blank"): Skill => (type === "listening" ? "listen" : "recog");

const nowSec = (d: Date) => Math.floor(d.getTime() / 1000);

export { shortMeaning };

/** Danh sách xem trước cho câu trong kho: chỉ mục tiêu của câu (từ hoặc điểm ngữ pháp), bỏ trùng, giữ thứ tự. */
async function previewForQuestions(db: D1Database, userId: number, rows: QuestionRow[]): Promise<PreviewEntry[]> {
  const idsOf = (t: "word" | "grammar") => [
    ...new Set(rows.flatMap((r) => (r.target_item_type === t && r.target_item_id ? [r.target_item_id] : []))),
  ];
  const wordIds = idsOf("word");
  const grammarIds = idsOf("grammar");
  const ph = (n: number) => Array(n).fill("?").join(",");
  const words = new Map<number, PreviewEntry>();
  const grammar = new Map<number, PreviewEntry>();
  if (wordIds.length > 0) {
    const res = await db
      .prepare(
        `SELECT ${WORD_COLS}, NOT EXISTS (SELECT 1 FROM srs_cards c WHERE c.user_id = ? AND c.item_type = 'word'
           AND c.item_id = w.id AND c.skill = 'recog') AS is_new
         FROM words w WHERE w.id IN (${ph(wordIds.length)})`,
      )
      .bind(userId, ...wordIds)
      .all<WordDbRow & { is_new: number }>();
    for (const r of res.results) words.set(r.id, { kind: "word", word: toWord(r), isNew: r.is_new === 1 });
  }
  if (grammarIds.length > 0) {
    const res = await db
      .prepare(`SELECT id, title, structure FROM grammar_points WHERE id IN (${ph(grammarIds.length)})`)
      .bind(...grammarIds)
      .all<{ id: number; title: string; structure: string | null }>();
    for (const g of res.results) grammar.set(g.id, { kind: "grammar", id: g.id, title: g.title, structure: g.structure });
  }
  const out: PreviewEntry[] = [];
  const seen = new Set<PreviewEntry>();
  for (const r of rows) {
    if (!r.target_item_id) continue;
    const e = (r.target_item_type === "word" ? words : grammar).get(r.target_item_id);
    if (e && !seen.has(e)) {
      seen.add(e);
      out.push(e);
    }
  }
  return out;
}

export const practiceRoutes = new Hono<AppEnv & { Variables: AuthVars }>();
practiceRoutes.use("*", requireAuth);

/**
 * GET /api/practice?type=&level=&limit=
 * Thẻ đến hạn của kỹ năng tương ứng trước (quá hạn lâu nhất trước), sau đó bù bằng từ mới của cấp.
 */
practiceRoutes.get("/", async (c) => {
  const q = validate(c.req.query(), practiceQuerySchema);
  if (!q.ok) return c.json(q.body, q.status);
  const { type, level, limit } = q.data;
  const user = c.get("user");

  // Sắp xếp câu / điền từ: lấy từ question_bank (câu chưa làm / làm ít lần trước, bỏ câu bị báo lỗi).
  if (type === "reorder") {
    const ids = await pickReorderIds(c.env.DB, user.id, level, limit);
    const rows = await getQuestions(c.env.DB, ids);
    const used: QuestionRow[] = [];
    const items = ids.flatMap((id) => {
      const row = rows.get(id);
      const it = row && reorderItem(row);
      if (!it) return [];
      used.push(row);
      return [it];
    });
    const preview = await previewForQuestions(c.env.DB, user.id, used);
    return c.json({ items, preview } satisfies PracticeResponse);
  }
  if (type === "fill_blank") {
    const rows = await pickFillBlankAtLevel(c.env.DB, user.id, level, limit);
    const used: QuestionRow[] = [];
    const items = rows.flatMap((r) => {
      const it = fillBlankItem(r);
      if (!it) return [];
      used.push(r);
      return [it];
    });
    const preview = await previewForQuestions(c.env.DB, user.id, used);
    return c.json({ items, preview } satisfies PracticeResponse);
  }

  const skill = skillFor(type);
  const now = nowSec(new Date());
  const due = await c.env.DB.prepare(
    `SELECT ${WORD_COLS} FROM srs_cards c JOIN words w ON w.id = c.item_id
     WHERE c.user_id = ? AND c.item_type = 'word' AND c.skill = ? AND c.due_at <= ? AND w.hsk_level = ?
     ORDER BY c.due_at LIMIT ?`,
  )
    .bind(user.id, skill, now, level, limit)
    .all<WordDbRow>();

  const rest = limit - due.results.length;
  const fresh =
    rest > 0
      ? (
          await c.env.DB.prepare(
            `SELECT ${WORD_COLS} FROM words w
             WHERE w.hsk_level = ? AND NOT EXISTS (
               SELECT 1 FROM srs_cards c
               WHERE c.user_id = ? AND c.item_type = 'word' AND c.item_id = w.id AND c.skill = ?)
             ORDER BY w.frequency IS NULL, w.frequency, w.id LIMIT ?`,
          )
            .bind(level, user.id, skill, rest)
            .all<WordDbRow>()
        ).results
      : [];

  const rows = [
    ...due.results.map((r) => ({ r, isNew: false })),
    ...fresh.map((r) => ({ r, isNew: true })),
  ];
  const preview: PreviewEntry[] = rows.map(({ r, isNew }) => ({ kind: "word", word: toWord(r), isNew }));

  if (type === "flashcard") {
    const items: PracticeItem[] = rows.map(({ r, isNew }) => ({
      type: "flashcard",
      key: `flashcard-${r.id}`,
      isNew,
      word: toWord(r),
    }));
    return c.json({ items, preview } satisfies PracticeResponse);
  }

  // mcq / listening: phương án nhiễu là từ ngẫu nhiên cùng cấp (một batch cho mọi câu).
  const distractorStmt = c.env.DB.prepare(
    `SELECT ${WORD_COLS} FROM words w WHERE w.hsk_level = ? AND w.id != ? ORDER BY random() LIMIT 8`,
  );
  const distractorResults =
    rows.length > 0 ? await c.env.DB.batch<WordDbRow>(rows.map(({ r }) => distractorStmt.bind(r.hsk_level, r.id))) : [];

  const items: PracticeItem[] = rows.map(({ r, isNew }, i) => choiceItem({ type, isNew }, r, distractorResults[i]?.results ?? []));
  return c.json({ items, preview } satisfies PracticeResponse);
});

/**
 * GET /api/practice/upcoming?level=&limit=
 * Từ sắp học ở một cấp: từ có thẻ recog/listen đến hạn (quá hạn lâu nhất trước), rồi từ chưa có thẻ recog
 * (tần suất cao trước) — cùng cách chọn với lượt luyện. Dùng cho bước "đánh dấu từ đã học" trước khi chọn dạng bài.
 */
practiceRoutes.get("/upcoming", async (c) => {
  const q = validate(c.req.query(), upcomingQuerySchema);
  if (!q.ok) return c.json(q.body, q.status);
  const { level, limit } = q.data;
  const user = c.get("user");
  const now = nowSec(new Date());
  const due = await c.env.DB.prepare(
    `SELECT ${WORD_COLS} FROM words w JOIN (
       SELECT item_id, MIN(due_at) AS due FROM srs_cards
       WHERE user_id = ? AND item_type = 'word' AND skill IN ('recog', 'listen') AND due_at <= ?
       GROUP BY item_id) d ON d.item_id = w.id
     WHERE w.hsk_level = ? ORDER BY d.due LIMIT ?`,
  )
    .bind(user.id, now, level, limit)
    .all<WordDbRow>();
  const rest = limit - due.results.length;
  const fresh =
    rest > 0
      ? (
          await c.env.DB.prepare(
            `SELECT ${WORD_COLS} FROM words w
             WHERE w.hsk_level = ? AND NOT EXISTS (
               SELECT 1 FROM srs_cards c
               WHERE c.user_id = ? AND c.item_type = 'word' AND c.item_id = w.id AND c.skill = 'recog')
             ORDER BY w.frequency IS NULL, w.frequency, w.id LIMIT ?`,
          )
            .bind(level, user.id, rest)
            .all<WordDbRow>()
        ).results
      : [];
  return c.json({
    words: [
      ...due.results.map((r) => ({ word: toWord(r), isNew: false })),
      ...fresh.map((r) => ({ word: toWord(r), isNew: true })),
    ],
  } satisfies UpcomingResponse);
});

/**
 * GET /api/practice/path-words?limit=&level=&unit=
 * Từ mới còn phải học theo thứ tự lộ trình — đúng thứ tự bài hằng ngày lấy từ mới (loadNewWords),
 * nên đánh dấu "đã học" ở đây thì bài các ngày sau bỏ qua từ đó. Chưa xong onboarding thì danh sách rỗng.
 * Lọc được theo cấp HSK của Unit và theo Unit; `units` luôn là mọi Unit còn từ mới (để dựng bộ lọc).
 */
practiceRoutes.get("/path-words", async (c) => {
  const q = validate(c.req.query(), pathWordsQuerySchema);
  if (!q.ok) return c.json(q.body, q.status);
  const user = c.get("user");
  await ensureFullPath(c.env.DB, user.id);
  const row = await loadPath(c.env.DB, user.id);
  if (!row) return c.json({ total: 0, units: [], words: [] } satisfies PathWordsResponse);
  const path = JSON.parse(row.path_json) as PathJson;
  const all = await loadNewWords(c.env.DB, user.id, path, Number.MAX_SAFE_INTEGER);
  const units = new Map(path.units.map((u) => [u.unitId, u]));
  const counts = new Map<number, number>();
  for (const w of all) counts.set(w.unitId, (counts.get(w.unitId) ?? 0) + 1);
  const { level, unit: unitFilter } = q.data;
  const filtered = all.filter(
    (w) => (!level || units.get(w.unitId)?.level === level) && (!unitFilter || w.unitId === unitFilter),
  );
  const page = filtered.slice(0, q.data.limit);
  const words = new Map<number, Word>();
  // D1 giới hạn số tham số mỗi câu lệnh: lấy từ theo lô.
  for (let i = 0; i < page.length; i += 90) {
    const ids = page.slice(i, i + 90).map((w) => w.wordId);
    const { results } = await c.env.DB.prepare(
      `SELECT ${WORD_COLS} FROM words w WHERE w.id IN (${ids.map(() => "?").join(",")})`,
    )
      .bind(...ids)
      .all<WordDbRow>();
    for (const r of results) words.set(r.id, toWord(r));
  }
  return c.json({
    total: filtered.length,
    units: path.units.flatMap((u) => {
      const count = counts.get(u.unitId);
      return count ? [{ id: u.unitId, code: u.code, title: u.title, level: u.level, count }] : [];
    }),
    words: page.flatMap(({ wordId, unitId }) => {
      const word = words.get(wordId);
      const unit = units.get(unitId);
      return word && unit ? [{ word, unit: { id: unitId, title: unit.title, level: unit.level } }] : [];
    }),
  } satisfies PathWordsResponse);
});

/**
 * POST /api/practice/words/:id/known — người học đánh dấu "từ đã học".
 * Như từ trả lời đúng trong khảo sát: thẻ recog + listen độ ổn định 30 ngày, đến hạn sau 25–40 ngày
 * (ghi đè thẻ có sẵn), user_items = known (không hạ mastered). Không ghi attempts.
 */
practiceRoutes.post("/words/:id/known", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json(apiError("not_found", "Không có từ này"), 404);
  const exists = await c.env.DB.prepare("SELECT 1 FROM words WHERE id = ?").bind(id).first();
  if (!exists) return c.json(apiError("not_found", "Không có từ này"), 404);
  const user = c.get("user");
  const now = new Date();
  const ts = nowSec(now);
  const card = seededCard(now, KNOWN_STABILITY, knownDue(now));
  const cardStmt = c.env.DB.prepare(
    `INSERT INTO srs_cards (user_id, item_type, item_id, skill, fsrs_state_json, due_at, last_review_at, created_at)
     VALUES (?, 'word', ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, item_type, item_id, skill) DO UPDATE SET
       fsrs_state_json = excluded.fsrs_state_json, due_at = excluded.due_at, last_review_at = excluded.last_review_at`,
  );
  await c.env.DB.batch([
    ...(["recog", "listen"] as const).map((skill) =>
      cardStmt.bind(user.id, id, skill, serializeCard(card), nowSec(card.due), ts, ts),
    ),
    c.env.DB.prepare(
      `INSERT INTO user_items (user_id, item_type, item_id, status, updated_at) VALUES (?, 'word', ?, 'known', ?)
       ON CONFLICT (user_id, item_type, item_id) DO UPDATE SET
         status = CASE WHEN user_items.status = 'mastered' THEN 'mastered' ELSE 'known' END,
         updated_at = excluded.updated_at`,
    ).bind(user.id, id, ts),
  ]);
  return c.json({ ok: true });
});

/**
 * POST /api/practice/attempts
 * Chấm trên server, cập nhật thẻ FSRS + user_items, ghi attempts.
 */
practiceRoutes.post("/attempts", async (c) => {
  const p = await parseBody(c.req.raw, attemptRequestSchema);
  if (!p.ok) return c.json(p.body, p.status);
  const body = p.data;
  const user = c.get("user");
  const db = getDb(c.env.DB);
  const now = new Date();

  // Câu trả lời thuộc một phiên hằng ngày: phiên phải của chính người dùng.
  let session: SessionRow | null = null;
  if (body.sessionId !== undefined) {
    session = await c.env.DB.prepare(
      "SELECT id, date, status, plan_json, score, started_at, completed_at FROM daily_sessions WHERE id = ? AND user_id = ?",
    )
      .bind(body.sessionId, user.id)
      .first<SessionRow>();
    if (!session) return c.json(apiError("not_found", "Không có phiên học này"), 404);
  }
  const sessionId = session?.id ?? null;
  /** Gọi sau khi đã ghi attempt: cập nhật trạng thái phiên. */
  const afterAttempt = async () => {
    if (!session) return;
    await advanceSession(c.env.DB, session, now);
  };
  /** Xu chỉ có ở trang Luyện tập (không thuộc phiên hằng ngày), PLAN.md mục 17. */
  const coinsFor = (correct: boolean, rating?: number | null) =>
    session ? 0 : coinsForAttempt(body.type, correct, rating);
  const coinsInfo = async (earned: number) =>
    session ? undefined : { earned, balance: await coinBalance(c.env.DB, user.id) };

  // Thẻ giới thiệu điểm ngữ pháp mới: đã đọc → tạo thẻ ôn `grammar` (câu sắp xếp ngay sau sẽ chấm thẻ này).
  if (body.type === "grammar") {
    const info = (await loadGrammarInfo(c.env.DB, [body.grammarId])).get(body.grammarId);
    if (!info) return c.json(apiError("not_found", "Không có điểm ngữ pháp này"), 404);
    const cardId = await introduceGrammar(c.env.DB, user.id, info.id, now);
    await db.insert(attempts).values({
      userId: user.id,
      sessionId,
      srsCardId: cardId,
      exerciseType: "grammar",
      itemType: "grammar",
      itemId: info.id,
      correct: true,
      rating: null,
      answerJson: null,
      timeMs: body.timeMs ?? null,
      createdAt: now,
    });
    await afterAttempt();
    return c.json({ correct: true, grammar: info } satisfies AttemptResponse);
  }

  if (body.type === "reorder") {
    const q = await getQuestion(c.env.DB, body.sentenceId);
    const s = q && parseReorder(q);
    if (!q || !s) return c.json(apiError("not_found", "Không có câu này"), 404);
    const correct = isCorrectOrder(s, body.tokens);
    // Đúng theo thứ tự khác thì hiển thị lại đúng câu người học đã xếp.
    const correctTokens = correct ? body.tokens : reorderTokens(s);
    // Câu có mục tiêu là điểm ngữ pháp: chấm thẻ ngữ pháp (nếu đã giới thiệu) và trả điểm đó để hiện sau đáp án.
    const grammarId = q.target_item_type === "grammar" ? q.target_item_id : null;
    const graded = grammarId !== null ? await reviewGrammar(c.env.DB, user.id, grammarId, correct ? 3 : 1, now) : null;
    const grammar = grammarId !== null ? (await loadGrammarInfo(c.env.DB, [grammarId])).get(grammarId) : undefined;
    await db.insert(attempts).values({
      userId: user.id,
      sessionId,
      questionId: q.id,
      srsCardId: graded?.cardId ?? null,
      exerciseType: "reorder",
      itemType: "question",
      itemId: q.id,
      correct,
      rating: graded ? (correct ? 3 : 1) : null,
      answerJson: JSON.stringify({ tokens: body.tokens }),
      timeMs: body.timeMs ?? null,
      coins: coinsFor(correct),
      createdAt: now,
    });
    await afterAttempt();
    const res: AttemptResponse = { correct, correctTokens, translation: s.vi };
    if (grammar) res.grammar = grammar;
    const coinsRes = await coinsInfo(coinsFor(correct));
    if (coinsRes) res.coins = coinsRes;
    return c.json(res);
  }

  // Điền từ: câu trong kho, đáp án là từ mục tiêu → chấm như trắc nghiệm, ôn thẻ recog của từ đó.
  let fill: { questionId: number; tokens: string[]; vi: string } | null = null;
  let wordId: number;
  if (body.type === "fill_blank") {
    const q = await getQuestion(c.env.DB, body.questionId);
    const p = q && parseFillBlank(q);
    if (!q || !p) return c.json(apiError("not_found", "Không có câu này"), 404);
    fill = { questionId: q.id, tokens: p.tokens, vi: p.vi };
    wordId = p.answerId;
  } else {
    wordId = body.wordId;
  }

  const row = await c.env.DB.prepare(`SELECT ${WORD_COLS} FROM words w WHERE w.id = ?`)
    .bind(wordId)
    .first<WordDbRow>();
  if (!row) return c.json(apiError("not_found", "Không có từ này"), 404);
  const word = toWord(row);

  let correct: boolean;
  let rating: 1 | 2 | 3 | 4;
  if (body.type === "flashcard") {
    rating = body.rating;
    correct = rating > 1;
  } else {
    correct = body.chosenId === word.id;
    rating = correct ? 3 : 1;
  }

  const skill = skillFor(body.type);
  const existing = await db
    .select()
    .from(srsCards)
    .where(
      and(
        eq(srsCards.userId, user.id),
        eq(srsCards.itemType, "word"),
        eq(srsCards.itemId, word.id),
        eq(srsCards.skill, skill),
      ),
    )
    .get();

  const card = review(existing ? parseCard(existing.fsrsStateJson) : newCard(now), rating, now);
  const values = { fsrsStateJson: serializeCard(card), dueAt: card.due, lastReviewAt: now };
  const saved = await db
    .insert(srsCards)
    .values({ userId: user.id, itemType: "word", itemId: word.id, skill, ...values })
    .onConflictDoUpdate({
      target: [srsCards.userId, srsCards.itemType, srsCards.itemId, srsCards.skill],
      set: values,
    })
    .returning({ id: srsCards.id })
    .get();

  // user_items: giữ mức cao nhất từng đạt (known/mastered) — kỹ năng yếu được theo dõi riêng qua srs_cards.
  const status = itemStatusFromCard(card);
  await db
    .insert(userItems)
    .values({ userId: user.id, itemType: "word", itemId: word.id, status, updatedAt: now })
    .onConflictDoUpdate({
      target: [userItems.userId, userItems.itemType, userItems.itemId],
      set: {
        status: sql`CASE
          WHEN ${userItems.status} = 'mastered' OR excluded.status = 'mastered' THEN 'mastered'
          WHEN ${userItems.status} = 'known' OR excluded.status = 'known' THEN 'known'
          ELSE excluded.status END`,
        updatedAt: now,
      },
    });

  // Flashcard: mỗi từ chỉ được xu 1 lần / ngày (giờ VN), PLAN.md mục 17.
  let coins = coinsFor(correct, rating);
  if (coins > 0 && body.type === "flashcard") {
    const already = await c.env.DB.prepare(
      `SELECT 1 FROM attempts WHERE user_id = ? AND exercise_type = 'flashcard' AND item_type = 'word' AND item_id = ?
         AND coins > 0 AND created_at >= ? LIMIT 1`,
    )
      .bind(user.id, word.id, vnDayStart(todayVN(now)))
      .first();
    if (already) coins = 0;
  }

  await db.insert(attempts).values({
    userId: user.id,
    sessionId,
    srsCardId: saved.id,
    questionId: fill?.questionId ?? null,
    exerciseType: body.type,
    itemType: "word",
    itemId: word.id,
    correct,
    rating,
    answerJson: JSON.stringify(body.type === "flashcard" ? { rating } : { chosenId: body.chosenId }),
    timeMs: body.timeMs ?? null,
    coins,
    createdAt: now,
  });

  await afterAttempt();
  const res: AttemptResponse = { correct, word, nextDueAt: card.due.toISOString() };
  const coinsRes = await coinsInfo(coins);
  if (coinsRes) res.coins = coinsRes;
  if (body.type !== "flashcard") res.correctOptionId = word.id;
  if (fill) {
    res.correctTokens = fill.tokens;
    res.translation = fill.vi;
  }
  return c.json(res);
});

/**
 * POST /api/practice/questions/:id/report — người học báo câu sai / khó hiểu.
 * Câu bị đánh dấu quality_flag = 'reported' và không được chọn cho bài mới (phiên đã lên kế hoạch vẫn giữ).
 */
practiceRoutes.post("/questions/:id/report", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json(apiError("not_found", "Không có câu này"), 404);
  const p = await parseBody(c.req.raw, reportQuestionRequestSchema);
  if (!p.ok) return c.json(p.body, p.status);
  const user = c.get("user");
  const res = await c.env.DB.prepare(
    `UPDATE question_bank SET quality_flag = 'reported', flag_reason = ?, flagged_by = ?, flagged_at = unixepoch()
     WHERE id = ? AND quality_flag = 'ok'`,
  )
    .bind(p.data.reason ?? null, user.id, id)
    .run();
  if (res.meta.changes === 0) {
    const exists = await c.env.DB.prepare("SELECT 1 FROM question_bank WHERE id = ?").bind(id).first();
    if (!exists) return c.json(apiError("not_found", "Không có câu này"), 404);
  }
  return c.json({ ok: true });
});
