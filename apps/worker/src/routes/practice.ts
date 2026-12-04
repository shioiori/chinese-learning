import { Hono } from "hono";
import { and, eq, sql } from "drizzle-orm";
import {
  attemptRequestSchema,
  practiceQuerySchema,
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
import { findSentence, isCorrectOrder, reorderTokens, sentencesForLevel } from "../services/sample-sentences";
import { itemStatusFromCard, newCard, parseCard, review, serializeCard } from "../services/srs";

type WordDbRow = {
  id: number;
  hanzi: string;
  pinyin: string;
  meaning_en: string;
  meaning_vi: string | null;
  hsk_level: number;
};

const WORD_COLS = "w.id, w.hanzi, w.pinyin, w.meaning_en, w.meaning_vi, w.hsk_level";

/** Nghĩa ngắn để hiển thị: nghĩa đầu tiên, ưu tiên tiếng Việt. */
export function shortMeaning(vi: string | null, en: string): string {
  const src = vi?.trim() ? vi : en;
  const first = src.split(";")[0]!.trim();
  return first.length > 60 ? `${first.slice(0, 57)}…` : first;
}

function toWord(r: WordDbRow): Word {
  return {
    id: r.id,
    hanzi: r.hanzi,
    pinyin: r.pinyin,
    meaning: shortMeaning(r.meaning_vi, r.meaning_en),
    meaningEn: r.meaning_en,
    meaningVi: r.meaning_vi,
    hskLevel: r.hsk_level,
  };
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

type Skill = "recog" | "listen";
const skillFor = (type: "flashcard" | "mcq" | "listening"): Skill => (type === "listening" ? "listen" : "recog");

const nowSec = (d: Date) => Math.floor(d.getTime() / 1000);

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

  if (type === "reorder") {
    const items: PracticeItem[] = shuffle(sentencesForLevel(level))
      .slice(0, limit)
      .map((s) => {
        const correct = reorderTokens(s);
        let tokens = shuffle(correct);
        // Tránh xáo ra đúng thứ tự ban đầu.
        for (let i = 0; i < 5 && correct.length > 1 && tokens.join("") === correct.join(""); i++) {
          tokens = shuffle(correct);
        }
        return { type: "reorder", key: `reorder-${s.id}`, isNew: false, sentenceId: s.id, translation: s.vi, tokens };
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

  if (body.type === "reorder") {
    const s = findSentence(body.sentenceId);
    if (!s) return c.json(apiError("not_found", "Không có câu này"), 404);
    const correct = isCorrectOrder(s, body.tokens);
    // Đúng theo thứ tự khác thì hiển thị lại đúng câu người học đã xếp.
    const correctTokens = correct ? body.tokens : reorderTokens(s);
    await db.insert(attempts).values({
      userId: user.id,
      exerciseType: "reorder",
      itemType: "sample_sentence",
      itemId: s.id,
      correct,
      rating: null,
      answerJson: JSON.stringify({ tokens: body.tokens }),
      timeMs: body.timeMs ?? null,
      createdAt: now,
    });
    return c.json({ correct, correctTokens } satisfies AttemptResponse);
  }

  const row = await c.env.DB.prepare(`SELECT ${WORD_COLS} FROM words w WHERE w.id = ?`)
    .bind(body.wordId)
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
    srsCardId: saved.id,
    exerciseType: body.type,
    itemType: "word",
    itemId: word.id,
    correct,
    rating,
    answerJson: JSON.stringify(body.type === "flashcard" ? { rating } : { chosenId: body.chosenId }),
    timeMs: body.timeMs ?? null,
    createdAt: now,
  });

  const res: AttemptResponse = { correct, word, nextDueAt: card.due.toISOString() };
  if (body.type !== "flashcard") res.correctOptionId = word.id;
  return c.json(res);
});
