import { env } from "cloudflare:test";
import { pathWordsResponseSchema, todayResponseSchema, type PracticeItem } from "@cl/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { generateDaily } from "../src/cron";
import { getQuestion, parseReorder, reorderTokens } from "../src/services/question-bank";
import { itemState, planItems, planKey, type PlanInput } from "../src/services/session-planner";

let seq = 0;

async function call(method: string, path: string, body?: unknown, cookie?: string) {
  const headers: Record<string, string> = { "cf-connecting-ip": `10.7.0.${++seq % 250}` };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  return app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
}

async function register(): Promise<{ cookie: string; userId: number }> {
  seq += 1;
  const username = `day${seq}`;
  const res = await call("POST", "/api/auth/register", {
    displayName: "Học viên",
    username,
    email: `${username}@example.com`,
    password: "matkhau123",
  });
  expect(res.status).toBe(201);
  const m = (res.headers.get("set-cookie") ?? "").match(/cl_session=([^;]*)/);
  const row = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(username).first<{ id: number }>();
  return { cookie: `cl_session=${m![1]}`, userId: row!.id };
}

// ---------- Hàm thuần ----------

const ids = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);
const baseInput = (over: Partial<PlanInput> = {}): PlanInput => ({
  budget: 40,
  newQuota: 10,
  due: [],
  newWordIds: ids(1000, 30),
  upcoming: [],
  weakType: null,
  sentenceIds: ids(1, 14),
  rand: () => 0.5,
  ...over,
});

describe("planItems", () => {
  it("không vượt budget và không trùng câu", () => {
    const due = ids(1, 80).map((wordId) => ({ wordId, skill: (wordId % 2 ? "recog" : "listen") as "recog" | "listen" }));
    const items = planItems(baseInput({ due, weakType: "reorder" }));
    expect(items.length).toBeLessThanOrEqual(40);
    const keys = items.map(planKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("ôn tập tối đa 60% budget; tồn đọng thì giảm một nửa từ mới", () => {
    const due = ids(1, 80).map((wordId) => ({ wordId, skill: "recog" as const }));
    const items = planItems(baseInput({ due }));
    expect(items.filter((i) => !i.isNew && i.type !== "reorder").length).toBe(24);
    expect(items.filter((i) => i.type === "flashcard" && i.isNew).length).toBe(5);
  });

  it("không có thẻ đến hạn thì dùng đủ quota từ mới: mỗi từ = flashcard + nghe", () => {
    const items = planItems(baseInput());
    const fresh = items.filter((i) => i.isNew);
    expect(fresh.filter((i) => i.type === "flashcard")).toHaveLength(10);
    expect(fresh.filter((i) => i.type === "listening")).toHaveLength(10);
    // flashcard từ mới đứng trước để làm quen
    expect(items.slice(0, 10).every((i) => i.type === "flashcard" && i.isNew)).toBe(true);
    // luôn có ít nhất 2 câu sắp xếp
    expect(items.filter((i) => i.type === "reorder").length).toBeGreaterThanOrEqual(2);
  });

  it("thẻ nghe đến hạn → câu nghe; kỹ năng yếu được bù thêm", () => {
    const items = planItems(
      baseInput({
        due: [{ wordId: 5, skill: "listen" }],
        upcoming: ids(100, 20).map((wordId) => ({ wordId, skill: "listen" as const })),
        weakType: "listening",
        newQuota: 0,
      }),
    );
    expect(items.find((i) => i.id === 5)?.type).toBe("listening");
    expect(items.filter((i) => i.type === "listening" && i.id >= 100).length).toBe(6); // 15% của 40
  });
});

describe("itemState (luyện lại câu sai)", () => {
  it("đúng ngay lần đầu là qua", () => {
    expect(itemState([true])).toMatchObject({ firstCorrect: true, passed: true });
  });
  it("sai thì phải đúng 2 lần liên tiếp", () => {
    expect(itemState([false])).toMatchObject({ firstCorrect: false, passed: false, streak: 0 });
    expect(itemState([false, true])).toMatchObject({ passed: false, streak: 1 });
    expect(itemState([false, true, false, true])).toMatchObject({ passed: false, streak: 1 });
    expect(itemState([false, true, true])).toMatchObject({ firstCorrect: false, passed: true });
  });
  it("qua rồi thì giữ", () => {
    expect(itemState([true, false])!.passed).toBe(true);
    expect(itemState([])).toBeNull();
  });
});

// ---------- API ----------

const WORDS = ids(9500, 12).map((id, i) => [id, `日${i}`] as const);
const UNIT_ID = 9600;

async function onboard(userId: number, minutes = 10, quota = 5) {
  const path = {
    version: 1,
    units: [{ unitId: UNIT_ID, code: "D-U1", level: 1, title: "Unit thử", kind: "main", newWords: WORDS.length, grammar: 0 }],
    skillWeights: { vocab: 1, listening: 1, grammar: 1, reading: 1 },
    quota: { required: null, used: quota, cap: 12, warning: null },
    totalNewWords: WORDS.length,
    estFinishDate: null,
  };
  await env.DB.batch([
    env.DB
      .prepare(
        `INSERT INTO learning_paths (user_id, start_level, target_level, daily_new_quota, daily_minutes, path_json, version)
         VALUES (?, 1, 3, ?, ?, ?, 1)`,
      )
      .bind(userId, quota, minutes, JSON.stringify(path)),
    env.DB
      .prepare(
        `INSERT INTO user_progress (user_id, current_path_id, placement_done)
         VALUES (?, (SELECT id FROM learning_paths WHERE user_id = ?), 1)`,
      )
      .bind(userId, userId),
  ]);
}

beforeAll(async () => {
  await env.DB.batch([
    ...WORDS.map(([id, hanzi], i) =>
      env.DB
        .prepare(
          `INSERT OR IGNORE INTO words (id, hanzi, traditional, pinyin, pinyin_numbered, meaning_en, meaning_vi, hsk_level, frequency)
           VALUES (?, ?, ?, 'rì', 'ri4', 'day', ?, 1, ?)`,
        )
        .bind(id, hanzi, hanzi, `ngày ${i}`, id),
    ),
    env.DB
      .prepare("INSERT OR IGNORE INTO units (id, code, level, order_no, title, topic) VALUES (?, 'D-U1', 1, 1, 'Unit thử', 'test')")
      .bind(UNIT_ID),
    ...WORDS.map(([id], i) =>
      env.DB
        .prepare("INSERT OR IGNORE INTO unit_items (unit_id, item_type, item_id, order_no) VALUES (?, 'word', ?, ?)")
        .bind(UNIT_ID, id, i + 1),
    ),
  ]);
});

async function today(cookie: string) {
  const res = await call("GET", "/api/today", undefined, cookie);
  expect(res.status).toBe(200);
  return todayResponseSchema.parse(await res.json());
}

async function answerFor(item: PracticeItem, sessionId: number) {
  switch (item.type) {
    case "flashcard":
      return { type: "flashcard", wordId: item.word.id, rating: 3, sessionId };
    case "mcq":
      return { type: "mcq", wordId: item.wordId, direction: item.direction, chosenId: item.wordId, sessionId };
    case "listening":
      return { type: "listening", wordId: item.wordId, chosenId: item.wordId, sessionId };
    case "reorder": {
      const s = parseReorder((await getQuestion(env.DB, item.sentenceId))!)!;
      return { type: "reorder", sentenceId: item.sentenceId, tokens: reorderTokens(s), sessionId };
    }
    case "fill_blank": {
      const q = await getQuestion(env.DB, item.questionId);
      return { type: "fill_blank", questionId: item.questionId, chosenId: q!.target_item_id!, sessionId };
    }
  }
}

describe("GET /api/today", () => {
  it("yêu cầu đăng nhập và đã xong onboarding", async () => {
    expect((await call("GET", "/api/today")).status).toBe(401);
    const { cookie } = await register();
    expect((await call("GET", "/api/today", undefined, cookie)).status).toBe(409);
  });

  it("sinh phiên theo lộ trình, ổn định trong ngày, hoàn thành khi làm hết", async () => {
    const { cookie, userId } = await register();
    await onboard(userId);

    const first = await today(cookie);
    expect(first.session.status).toBe("pending");
    expect(first.session.newWords).toBe(5);
    expect(first.items.length).toBe(first.session.total);
    expect(first.items.length).toBeLessThanOrEqual(20); // 10 phút × 2
    const newWordIds = first.items.flatMap((i) => (i.type === "flashcard" ? [i.word.id] : []));
    expect(newWordIds).toEqual(WORDS.slice(0, 5).map(([id]) => id)); // đúng thứ tự Unit

    const again = await today(cookie);
    expect(again.session.id).toBe(first.session.id);
    expect(again.items.map((i) => i.key).sort()).toEqual(first.items.map((i) => i.key).sort());

    // Làm câu đầu → in_progress
    const sid = first.session.id;
    const r1 = await call("POST", "/api/practice/attempts", await answerFor(first.items[0]!, sid), cookie);
    expect(r1.status).toBe(200);
    const mid = await today(cookie);
    expect(mid.session.status).toBe("in_progress");
    expect(mid.session.done).toBe(1);
    expect(mid.items.length).toBe(first.items.length - 1);

    // Làm hết → completed, không còn câu
    for (const item of mid.items) {
      const r = await call("POST", "/api/practice/attempts", await answerFor(item, sid), cookie);
      expect(r.status).toBe(200);
    }
    const done = await today(cookie);
    expect(done.session.status).toBe("completed");
    expect(done.session.done).toBe(done.session.total);
    expect(done.items).toHaveLength(0);
    const row = await env.DB
      .prepare("SELECT score, completed_at FROM daily_sessions WHERE id = ?")
      .bind(sid)
      .first<{ score: number; completed_at: number }>();
    expect(row!.score).toBeGreaterThan(0);
    expect(row!.completed_at).toBeGreaterThan(0);
  });

  it("câu sai phải luyện lại đúng 2 lần liên tiếp mới xong bài", async () => {
    const { cookie, userId } = await register();
    await onboard(userId);
    const first = await today(cookie);
    const sid = first.session.id;
    const card = first.items.find((i) => i.type === "flashcard")!;
    expect(card.type).toBe("flashcard");
    if (card.type !== "flashcard") return;
    const rate = (rating: number) =>
      call("POST", "/api/practice/attempts", { type: "flashcard", wordId: card.word.id, rating, sessionId: sid }, cookie);

    expect((await rate(1)).status).toBe(200); // Quên = sai
    for (const item of first.items) {
      if (item.key === card.key) continue;
      expect((await call("POST", "/api/practice/attempts", await answerFor(item, sid), cookie)).status).toBe(200);
    }
    let s = await today(cookie);
    expect(s.session.status).toBe("in_progress");
    expect(s.session.done).toBe(s.session.total - 1);
    expect(s.session.correct).toBe(s.session.total - 1);
    expect(s.items.map((i) => i.key)).toEqual([card.key]);
    expect(s.retries).toEqual({ [card.key]: 2 });

    await rate(3);
    s = await today(cookie);
    expect(s.retries).toEqual({ [card.key]: 1 });
    await rate(1); // sai lại → đếm lại từ đầu
    s = await today(cookie);
    expect(s.retries).toEqual({ [card.key]: 2 });
    await rate(3);
    await rate(3);
    s = await today(cookie);
    expect(s.session.status).toBe("completed");
    expect(s.items).toHaveLength(0);
    expect(s.session.done).toBe(s.session.total);
    expect(s.session.correct).toBe(s.session.total - 1); // điểm vẫn tính theo lần đầu
  });

  it("phiên đã xong theo luật cũ mà còn câu sai thì mở lại", async () => {
    const { cookie, userId } = await register();
    await onboard(userId);
    const first = await today(cookie);
    const sid = first.session.id;
    const card = first.items.find((i) => i.type === "flashcard")!;
    if (card.type !== "flashcard") throw new Error("cần flashcard");
    await call("POST", "/api/practice/attempts", { type: "flashcard", wordId: card.word.id, rating: 1, sessionId: sid }, cookie);
    await env.DB.prepare("UPDATE daily_sessions SET status = 'completed', score = 0, completed_at = 1 WHERE id = ?").bind(sid).run();
    const s = await today(cookie);
    expect(s.session.status).toBe("in_progress");
    expect(s.retries[card.key]).toBe(2);
    const row = await env.DB.prepare("SELECT status, completed_at FROM daily_sessions WHERE id = ?").bind(sid).first();
    expect(row).toMatchObject({ status: "in_progress", completed_at: null });
  });

  it("không ghi attempt vào phiên của người khác", async () => {
    const a = await register();
    await onboard(a.userId);
    const sessionA = (await today(a.cookie)).session.id;
    const b = await register();
    const res = await call(
      "POST",
      "/api/practice/attempts",
      { type: "flashcard", wordId: 9500, rating: 3, sessionId: sessionA },
      b.cookie,
    );
    expect(res.status).toBe(404);
  });
});

describe("cron generate-daily", () => {
  it("sinh phiên cho người dùng đã onboard, chạy lại không tạo trùng", async () => {
    const { userId } = await register();
    await onboard(userId);
    const r1 = await generateDaily(env.DB);
    expect(r1.failed).toBe(0);
    await generateDaily(env.DB);
    const n = await env.DB
      .prepare("SELECT COUNT(*) AS n FROM daily_sessions WHERE user_id = ?")
      .bind(userId)
      .first<{ n: number }>();
    expect(n!.n).toBe(1);
  });
});

describe("GET /api/practice/path-words", () => {
  it("liệt kê từ mới theo thứ tự lộ trình; đánh dấu đã học thì từ rời danh sách", async () => {
    const { cookie, userId } = await register();
    const words = async (limit: number) => {
      const res = await call("GET", `/api/practice/path-words?limit=${limit}`, undefined, cookie);
      expect(res.status).toBe(200);
      return pathWordsResponseSchema.parse(await res.json());
    };
    // Chưa có lộ trình: rỗng.
    expect(await words(5)).toEqual({ total: 0, words: [] });

    await onboard(userId);
    const first = await words(3);
    expect(first.total).toBe(WORDS.length);
    expect(first.words.map((w) => w.word.id)).toEqual([WORDS[0]![0], WORDS[1]![0], WORDS[2]![0]]);
    expect(first.words[0]!.unit).toEqual({ id: UNIT_ID, title: "Unit thử", level: 1 });

    expect((await call("POST", `/api/practice/words/${WORDS[1]![0]}/known`, {}, cookie)).status).toBe(200);
    const after = await words(3);
    expect(after.total).toBe(WORDS.length - 1);
    expect(after.words.map((w) => w.word.id)).toEqual([WORDS[0]![0], WORDS[2]![0], WORDS[3]![0]]);
  });
});
