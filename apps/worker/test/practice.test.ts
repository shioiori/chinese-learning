import { env } from "cloudflare:test";
import { attemptResponseSchema, practiceResponseSchema, upcomingResponseSchema, type PracticeItem } from "@cl/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { getQuestion, parseReorder, reorderTokens } from "../src/services/question-bank";

let seq = 0;

async function call(method: string, path: string, body?: unknown, cookie?: string) {
  const headers: Record<string, string> = { "cf-connecting-ip": `10.9.0.${++seq % 250}` };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  return app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
}

/** Tạo tài khoản mới, trả cookie phiên. */
async function login(): Promise<string> {
  seq += 1;
  const res = await call("POST", "/api/auth/register", {
    displayName: "Học viên",
    username: `prac${seq}`,
    email: `prac${seq}@example.com`,
    password: "matkhau123",
  });
  expect(res.status).toBe(201);
  const m = (res.headers.get("set-cookie") ?? "").match(/cl_session=([^;]*)/);
  return `cl_session=${m![1]}`;
}

// 6 từ HSK 1 (id 9001–9006) để có đủ phương án nhiễu.
const WORDS = [
  [9001, "爱", "ài", "to love", "yêu", 1],
  [9002, "八", "bā", "eight", "tám", 2],
  [9003, "爸爸", "bàba", "father", "bố", 3],
  [9004, "杯子", "bēizi", "cup", null, 4],
  [9005, "北京", "Běijīng", "Beijing", "Bắc Kinh", 5],
  [9006, "本", "běn", "measure word for books", "quyển", 6],
] as const;

beforeAll(async () => {
  await env.DB.batch(
    WORDS.map(([id, hanzi, pinyin, en, vi, freq]) =>
      env.DB.prepare(
        `INSERT OR IGNORE INTO words (id, hanzi, traditional, pinyin, pinyin_numbered, meaning_en, meaning_vi, hsk_level, frequency)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      ).bind(id, hanzi, hanzi, pinyin, pinyin, en, vi, freq),
    ),
  );
});

async function practice(cookie: string, type: string, level = 1, limit = 10): Promise<PracticeItem[]> {
  const res = await call("GET", `/api/practice?type=${type}&level=${level}&limit=${limit}`, undefined, cookie);
  expect(res.status).toBe(200);
  return practiceResponseSchema.parse(await res.json()).items;
}

async function attempt(cookie: string, body: unknown) {
  const res = await call("POST", "/api/practice/attempts", body, cookie);
  if (!res.ok) return { res, data: undefined as never };
  return { res, data: attemptResponseSchema.parse(await res.json()) };
}

describe("practice", () => {
  it("yêu cầu đăng nhập", async () => {
    expect((await call("GET", "/api/practice?type=mcq&level=1")).status).toBe(401);
    expect((await call("POST", "/api/practice/attempts", { type: "flashcard", wordId: 9001, rating: 3 })).status).toBe(401);
  });

  it("validate query", async () => {
    const cookie = await login();
    const res = await call("GET", "/api/practice?type=viet&level=9", undefined, cookie);
    expect(res.status).toBe(400);
  });

  it("flashcard: từ mới theo tần suất, chấm xong thì không còn là từ mới", async () => {
    const cookie = await login();
    const items = await practice(cookie, "flashcard", 1, 3);
    expect(items.map((i) => i.type === "flashcard" && i.word.hanzi)).toEqual(["爱", "八", "爸爸"]);
    expect(items.every((i) => i.isNew)).toBe(true);

    const { res, data } = await attempt(cookie, { type: "flashcard", wordId: 9001, rating: 3, timeMs: 1200 });
    expect(res.status).toBe(200);
    expect(data.correct).toBe(true);
    expect(new Date(data.nextDueAt!).getTime()).toBeGreaterThan(Date.now());

    // Thẻ chưa đến hạn → 爱 không xuất hiện nữa, lượt sau bắt đầu từ 八.
    const next = await practice(cookie, "flashcard", 1, 3);
    expect(next.map((i) => i.type === "flashcard" && i.word.hanzi)).toEqual(["八", "爸爸", "杯子"]);

    const rows = await env.DB.prepare(
      `SELECT a.exercise_type, a.correct, a.rating, a.time_ms, a.srs_card_id, c.skill
       FROM attempts a JOIN srs_cards c ON c.id = a.srs_card_id
       WHERE a.item_id = 9001 ORDER BY a.id DESC LIMIT 1`,
    ).first<Record<string, unknown>>();
    expect(rows).toMatchObject({ exercise_type: "flashcard", correct: 1, rating: 3, time_ms: 1200, skill: "recog" });
  });

  it("flashcard 'Quên' (1) là sai, thẻ đến hạn sớm", async () => {
    const cookie = await login();
    const { data } = await attempt(cookie, { type: "flashcard", wordId: 9002, rating: 1 });
    expect(data.correct).toBe(false);
    expect(new Date(data.nextDueAt!).getTime() - Date.now()).toBeLessThan(15 * 60 * 1000);
  });

  it("mcq: 4 phương án không trùng, có đáp án đúng; chấm trên server", async () => {
    const cookie = await login();
    const items = await practice(cookie, "mcq", 1, 2);
    expect(items).toHaveLength(2);
    for (const it of items) {
      if (it.type !== "mcq") throw new Error("sai dạng");
      expect(it.options).toHaveLength(4);
      expect(new Set(it.options.map((o) => o.label)).size).toBe(4);
      expect(it.options.some((o) => o.id === it.wordId)).toBe(true);
    }
    const it0 = items[0]!;
    if (it0.type !== "mcq") throw new Error();
    const wrong = it0.options.find((o) => o.id !== it0.wordId)!;
    const r1 = await attempt(cookie, { type: "mcq", wordId: it0.wordId, direction: it0.direction, chosenId: wrong.id });
    expect(r1.data).toMatchObject({ correct: false, correctOptionId: it0.wordId });
    const r2 = await attempt(cookie, { type: "mcq", wordId: it0.wordId, direction: it0.direction, chosenId: it0.wordId });
    expect(r2.data).toMatchObject({ correct: true, correctOptionId: it0.wordId });
  });

  it("listening dùng thẻ kỹ năng 'listen' riêng với 'recog'", async () => {
    const cookie = await login();
    await attempt(cookie, { type: "mcq", wordId: 9003, direction: "hanzi_to_meaning", chosenId: 9003 });
    // Đã có thẻ recog cho 爸爸 nhưng với nghe vẫn là từ mới.
    const items = await practice(cookie, "listening", 1, 10);
    const ids = items.map((i) => (i.type === "listening" ? i.wordId : 0));
    expect(ids).toContain(9003);
    const li = items.find((i) => i.type === "listening" && i.wordId === 9003)!;
    if (li.type !== "listening") throw new Error();
    expect(li.tts).toBe("爸爸");
    expect(li.isNew).toBe(true);

    await attempt(cookie, { type: "listening", wordId: 9003, chosenId: 9003 });
    const skills = await env.DB.prepare(
      `SELECT DISTINCT c.skill FROM srs_cards c WHERE c.item_id = 9003 AND c.user_id = (
         SELECT user_id FROM attempts WHERE item_id = 9003 ORDER BY id DESC LIMIT 1) ORDER BY c.skill`,
    ).all<{ skill: string }>();
    expect(skills.results.map((r) => r.skill)).toEqual(["listen", "recog"]);
  });

  it("thẻ đến hạn được đưa lên trước từ mới", async () => {
    const cookie = await login();
    await attempt(cookie, { type: "flashcard", wordId: 9006, rating: 3 });
    // Ép thẻ 本 đến hạn.
    await env.DB.prepare(
      `UPDATE srs_cards SET due_at = 0 WHERE item_id = 9006 AND user_id = (
         SELECT user_id FROM attempts WHERE item_id = 9006 ORDER BY id DESC LIMIT 1)`,
    ).run();
    const items = await practice(cookie, "flashcard", 1, 2);
    expect(items[0]).toMatchObject({ type: "flashcard", isNew: false, word: { hanzi: "本" } });
    expect(items[1]).toMatchObject({ isNew: true, word: { hanzi: "爱" } });
  });

  it("user_items không bị hạ cấp khi trả lời sai", async () => {
    const cookie = await login();
    for (let i = 0; i < 4; i++) await attempt(cookie, { type: "flashcard", wordId: 9005, rating: 4 });
    const uid = await env.DB.prepare(`SELECT user_id FROM attempts WHERE item_id = 9005 ORDER BY id DESC LIMIT 1`).first<{
      user_id: number;
    }>();
    const before = await env.DB.prepare(`SELECT status FROM user_items WHERE user_id = ? AND item_id = 9005`)
      .bind(uid!.user_id)
      .first<{ status: string }>();
    await attempt(cookie, { type: "flashcard", wordId: 9005, rating: 1 });
    const after = await env.DB.prepare(`SELECT status FROM user_items WHERE user_id = ? AND item_id = 9005`)
      .bind(uid!.user_id)
      .first<{ status: string }>();
    expect(["known", "mastered"]).toContain(before!.status);
    expect(after!.status).toBe(before!.status);
  });

  it("từ không tồn tại → 404", async () => {
    const cookie = await login();
    const { res } = await attempt(cookie, { type: "flashcard", wordId: 123456789, rating: 3 });
    expect(res.status).toBe(404);
  });

  it("reorder: mảnh xáo trộn, chấm đúng/sai, không tạo thẻ SRS", async () => {
    const cookie = await login();
    const items = await practice(cookie, "reorder", 1, 3);
    expect(items).toHaveLength(3);
    const it0 = items[0]!;
    if (it0.type !== "reorder") throw new Error();
    const s = parseReorder((await getQuestion(env.DB, it0.sentenceId))!)!;
    const correct = reorderTokens(s);
    expect([...it0.tokens].sort()).toEqual([...correct].sort());

    const ok = await attempt(cookie, { type: "reorder", sentenceId: it0.sentenceId, tokens: correct });
    expect(ok.data).toMatchObject({ correct: true, correctTokens: correct });
    const bad = await attempt(cookie, { type: "reorder", sentenceId: it0.sentenceId, tokens: [...correct].reverse() });
    expect(bad.data).toMatchObject({ correct: false, correctTokens: correct });

    // Thứ tự khác vẫn đúng ngữ pháp (câu 6: 明天我们一起吃饭吧).
    const alt = await attempt(cookie, { type: "reorder", sentenceId: 6, tokens: ["明天", "我们", "一起", "吃饭", "吧"] });
    expect(alt.data).toMatchObject({ correct: true, correctTokens: ["明天", "我们", "一起", "吃饭", "吧"] });

    const nf = await attempt(cookie, { type: "reorder", sentenceId: 99999, tokens: ["我"] });
    expect(nf.res.status).toBe(404);
  });

  it("preview: danh sách từ của lượt, trùng với các câu", async () => {
    const cookie = await login();
    for (const type of ["flashcard", "mcq", "listening"]) {
      const res = await call("GET", `/api/practice?type=${type}&level=1&limit=3`, undefined, cookie);
      const data = practiceResponseSchema.parse(await res.json());
      expect(data.preview.map((e) => e.kind === "word" && e.word.hanzi)).toEqual(["爱", "八", "爸爸"]);
      expect(data.preview.every((e) => e.kind === "word" && e.isNew)).toBe(true);
    }
  });

  it("từ sắp học + đánh dấu đã học: từ bị thay bằng từ khác, thẻ recog/listen ổn định cao", async () => {
    const cookie = await login();
    const upcoming = async () => {
      const res = await call("GET", "/api/practice/upcoming?level=1&limit=3", undefined, cookie);
      expect(res.status).toBe(200);
      return upcomingResponseSchema.parse(await res.json()).words.map((w) => w.word.hanzi);
    };
    expect(await upcoming()).toEqual(["爱", "八", "爸爸"]);

    expect((await call("POST", "/api/practice/words/9002/known", {}, cookie)).status).toBe(200);
    expect(await upcoming()).toEqual(["爱", "爸爸", "杯子"]);

    // Không còn ra ở flashcard (thẻ recog) lẫn nghe (thẻ listen).
    const fc = await practice(cookie, "flashcard", 1, 3);
    expect(fc.map((i) => i.type === "flashcard" && i.word.hanzi)).toEqual(["爱", "爸爸", "杯子"]);
    const ls = await practice(cookie, "listening", 1, 6);
    expect(ls.some((i) => i.type === "listening" && i.wordId === 9002)).toBe(false);

    const cards = await env.DB.prepare(
      `SELECT c.skill, c.due_at, c.fsrs_state_json, u.status FROM srs_cards c
       JOIN user_items u ON u.user_id = c.user_id AND u.item_type = 'word' AND u.item_id = c.item_id
       WHERE c.item_id = 9002 ORDER BY c.id DESC LIMIT 2`,
    ).all<{ skill: string; due_at: number; fsrs_state_json: string; status: string }>();
    expect(cards.results.map((c) => c.skill).sort()).toEqual(["listen", "recog"]);
    for (const c of cards.results) {
      expect(c.status).toBe("known");
      expect(c.due_at - Date.now() / 1000).toBeGreaterThan(24 * 86400);
      expect(JSON.parse(c.fsrs_state_json).stability).toBe(30);
    }

    expect((await call("POST", "/api/practice/words/99999/known", {}, cookie)).status).toBe(404);
    expect((await call("POST", "/api/practice/words/9001/known", {})).status).toBe(401);
  });
});
