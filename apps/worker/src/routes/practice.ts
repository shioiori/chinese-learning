import { Hono } from "hono";
import { and, eq, sql } from "drizzle-orm";
import {
  attemptRequestSchema,
  practiceQuerySchema,
  reportQuestionRequestSchema,
  type AttemptResponse,
  type Option,
  type PracticeItem,
  type PracticeResponse,
  type Word,
} from "@cl/shared";
import type { AppEnv } from "../app";
import { attempts, srsCards, userItems } from "../db/schema-learning";
import { getDb } from "../lib/db";
import { apiError, parseBody, validate } from "../lib/http";
import { requireAuth, type AuthVars } from "../middleware/auth";
import { WORD_COLS, shortMeaning, shuffle, toWord, type WordDbRow } from "../services/exercise-builder";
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
} from "../services/question-bank";
import { advanceSession, type SessionRow } from "../services/session-planner";
import { itemStatusFromCard, newCard, parseCard, review, serializeCard } from "../services/srs";

type Skill = "recog" | "listen";
const skillFor = (type: "flashcard" | "mcq" | "listening" | "fill_blank"): Skill => (type === "listening" ? "listen" : "recog");

const nowSec = (d: Date) => Math.floor(d.getTime() / 1000);

export { shortMeaning };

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
    const items = ids.flatMap((id) => {
      const it = rows.get(id) && reorderItem(rows.get(id)!);
      return it ? [it] : [];
    });
    return c.json({ items } satisfies PracticeResponse);
  }
  if (type === "fill_blank") {
    const rows = await pickFillBlankAtLevel(c.env.DB, user.id, level, limit);
    const items = rows.flatMap((r) => {
      const it = fillBlankItem(r);
      return it ? [it] : [];
    });
    return c.json({ items } satisfies PracticeResponse);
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

  if (type === "flashcard") {
    const items: PracticeItem[] = rows.map(({ r, isNew }) => ({
      type: "flashcard",
      key: `flashcard-${r.id}`,
      isNew,
      word: toWord(r),
    }));
    return c.json({ items } satisfies PracticeResponse);
  }

  // mcq / listening: phương án nhiễu là từ ngẫu nhiên cùng cấp (một batch cho mọi câu).
  const distractorStmt = c.env.DB.prepare(
    `SELECT ${WORD_COLS} FROM words w WHERE w.hsk_level = ? AND w.id != ? ORDER BY random() LIMIT 8`,
  );
  const distractorResults =
    rows.length > 0 ? await c.env.DB.batch<WordDbRow>(rows.map(({ r }) => distractorStmt.bind(r.hsk_level, r.id))) : [];

  const items: PracticeItem[] = rows.map(({ r, isNew }, i) => {
    const word = toWord(r);
    const direction = Math.random() < 0.5 ? "hanzi_to_meaning" : "meaning_to_hanzi";
    const labelOf = (w: Word) => (type === "mcq" && direction === "hanzi_to_meaning" ? w.meaning : w.hanzi);
    const seen = new Set([labelOf(word)]);
    const options: Option[] = [{ id: word.id, label: labelOf(word) }];
    for (const d of distractorResults[i]?.results ?? []) {
      if (options.length >= 4) break;
      const dw = toWord(d);
      const label = labelOf(dw);
      if (seen.has(label)) continue;
      seen.add(label);
      options.push({ id: dw.id, label });
    }
    const shuffled = shuffle(options);
    if (type === "mcq") {
      return {
        type: "mcq",
        key: `mcq-${word.id}`,
        isNew,
        wordId: word.id,
        direction,
        prompt: direction === "hanzi_to_meaning" ? word.hanzi : word.meaning,
        options: shuffled,
      };
    }
    return { type: "listening", key: `listening-${word.id}`, isNew, wordId: word.id, tts: word.hanzi, options: shuffled };
  });
  return c.json({ items } satisfies PracticeResponse);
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
  /** Gọi sau khi đã ghi attempt: cập nhật trạng thái phiên (+ báo hoàn thành ở giai đoạn 9). */
  const afterAttempt = async () => {
    if (session) await advanceSession(c.env.DB, session, now);
  };

  if (body.type === "reorder") {
    const q = await getQuestion(c.env.DB, body.sentenceId);
    const s = q && parseReorder(q);
    if (!q || !s) return c.json(apiError("not_found", "Không có câu này"), 404);
    const correct = isCorrectOrder(s, body.tokens);
    // Đúng theo thứ tự khác thì hiển thị lại đúng câu người học đã xếp.
    const correctTokens = correct ? body.tokens : reorderTokens(s);
    await db.insert(attempts).values({
      userId: user.id,
      sessionId,
      questionId: q.id,
      exerciseType: "reorder",
      itemType: "question",
      itemId: q.id,
      correct,
      rating: null,
      answerJson: JSON.stringify({ tokens: body.tokens }),
      timeMs: body.timeMs ?? null,
      createdAt: now,
    });
    await afterAttempt();
    return c.json({ correct, correctTokens, translation: s.vi } satisfies AttemptResponse);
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
    createdAt: now,
  });

  await afterAttempt();
  const res: AttemptResponse = { correct, word, nextDueAt: card.due.toISOString() };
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
