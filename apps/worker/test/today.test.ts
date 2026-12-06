import { env } from "cloudflare:test";
import {
  learnedGrammarResponseSchema,
  pathWordsResponseSchema,
  todayResponseSchema,
  unitDetailResponseSchema,
  unitListResponseSchema,
  type PracticeItem,
} from "@cl/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { generateDaily } from "../src/cron";
import { getQuestion, parseReorder, reorderTokens } from "../src/services/question-bank";
import { todayVN } from "../src/routes/today";
import { exampleToReorder, grammarQuota } from "../src/services/grammar";
import { buildDict } from "../src/services/question-gen";
import {
  ensureTodaySession,
  itemState,
  loadNewWords,
  makeupAllocation,
  mondayOf,
  withGrammarBlocks,
  planItems,
  planKey,
  type MakeupState,
  type PlanInput,
} from "../src/services/session-planner";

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

describe("làm bù: hàm thuần", () => {
  it("phần bù thêm ngoài budget: từ mới kế tiếp + câu ôn, không trùng câu", () => {
    const due = ids(1, 40).map((wordId) => ({ wordId, skill: (wordId % 2 ? "recog" : "listen") as "recog" | "listen" }));
    const items = planItems(baseInput({ due, makeup: { newWords: 3, items: 6 } }));
    const keys = items.map(planKey);
    expect(new Set(keys).size).toBe(keys.length);
    const carry = items.filter((i) => i.carry);
    // Từ mới thường lấy 1000..1004 (tồn đọng → giảm nửa quota), từ bù là 3 từ kế tiếp.
    expect(carry.filter((i) => i.isNew && i.type === "flashcard").map((i) => i.id)).toEqual([1005, 1006, 1007]);
    expect(carry.filter((i) => i.isNew && i.type === "listening")).toHaveLength(3);
    expect(carry.filter((i) => !i.isNew)).toHaveLength(6);
    expect(items.length - carry.length).toBeLessThanOrEqual(40);
    // flashcard từ mới (thường rồi bù) vẫn đứng đầu
    expect(items.slice(0, 8).every((i) => i.type === "flashcard" && i.isNew)).toBe(true);
  });

  it("không có nợ thì không có câu bù", () => {
    expect(planItems(baseInput({ makeup: { newWords: 0, items: 0 } })).some((i) => i.carry)).toBe(false);
  });

  it("chia nợ theo trần một bài / ngày", () => {
    expect(makeupAllocation(40, 5, 10)).toEqual({ newWords: 5, items: 10 });
    expect(makeupAllocation(40, 20, 60)).toEqual({ newWords: 8, items: 24 });
    expect(makeupAllocation(40, 0, 100)).toEqual({ newWords: 0, items: 40 });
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

async function onboard(
  userId: number,
  minutes = 10,
  quota = 5,
  unit: { id: number; code: string; words: number; grammar: number } = { id: UNIT_ID, code: "D-U1", words: WORDS.length, grammar: 0 },
) {
  const path = {
    version: 1,
    units: [{ unitId: unit.id, code: unit.code, level: 1, title: "Unit thử", kind: "main", newWords: unit.words, grammar: unit.grammar }],
    skillWeights: { vocab: 1, listening: 1, grammar: 1, reading: 1 },
    quota: { required: null, used: quota, cap: 12, warning: null },
    totalNewWords: unit.words,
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

  it("thẻ từ có Unit; lựa chọn bài nghe kèm thông tin từ", async () => {
    const { cookie, userId } = await register();
    await onboard(userId);
    const t = await today(cookie);
    const card = t.items.find((i) => i.type === "flashcard");
    if (card?.type !== "flashcard") throw new Error("cần flashcard");
    expect(card.unit).toEqual({ code: "D-U1", title: "Unit thử" });
    const listen = t.items.find((i) => i.type === "listening");
    if (listen?.type !== "listening") throw new Error("cần câu nghe");
    for (const o of listen.options) {
      expect(o.word?.id).toBe(o.id);
      expect(o.word?.hanzi).toBe(o.label);
    }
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

describe("làm bù khi bỏ bài (1 ngày nghỉ / tuần)", () => {
  // Ngày cố định để không phụ thuộc hôm nay là thứ mấy. 2026-11-30 là thứ Hai.
  const state = async (userId: number, date: string) => {
    const r = await env.DB
      .prepare("SELECT plan_json, makeup_json FROM daily_sessions WHERE user_id = ? AND date = ?")
      .bind(userId, date)
      .first<{ plan_json: string; makeup_json: string }>();
    const plan = JSON.parse(r!.plan_json) as { items: { type: string; id: number; isNew: boolean; carry?: true }[] };
    const fresh = plan.items.filter((i) => i.type === "flashcard" && i.isNew).map((i) => i.id);
    return { ...(JSON.parse(r!.makeup_json) as MakeupState), fresh };
  };
  const gen = async (userId: number, dates: string[]) => {
    for (const d of dates) await ensureTodaySession(env.DB, userId, d);
  };
  const complete = (userId: number, date: string) =>
    env.DB.prepare("UPDATE daily_sessions SET status = 'completed' WHERE user_id = ? AND date = ?").bind(userId, date).run();

  it("mondayOf", () => {
    expect(mondayOf("2026-12-06")).toBe("2026-11-30");
    expect(mondayOf("2026-11-30")).toBe("2026-11-30");
    expect(mondayOf("2026-12-07")).toBe("2026-12-07");
  });

  it("bỏ 1 ngày trong tuần là ngày nghỉ: không bù", async () => {
    const { userId } = await register();
    await onboard(userId, 10, 3);
    await gen(userId, ["2026-12-01", "2026-12-02"]);
    // Thứ Hai 30/11 trước phiên đầu tiên nên không tính.
    expect(await state(userId, "2026-12-02")).toMatchObject({ missedWeek: 1, carriedNew: 0, carriedItems: 0, debtNew: 0, debtItems: 0 });
  });

  it("bỏ ngày thứ 2 trong tuần: chỉ phần chưa làm của ngày đó thành nợ, ngày nghỉ được miễn", async () => {
    const { userId } = await register();
    await onboard(userId, 10, 3);
    await gen(userId, ["2026-12-01", "2026-12-02", "2026-12-03"]);
    const s = await state(userId, "2026-12-03");
    expect(s).toMatchObject({ missedWeek: 2, carriedNew: 3, debtNew: 0 });
    // 3 từ thường + 3 từ bù kế tiếp trong lộ trình.
    expect(s.fresh).toEqual(WORDS.slice(0, 6).map(([id]) => id));
  });

  it("hai ngày bỏ không liền nhau trong cùng tuần vẫn bị dồn", async () => {
    const { userId } = await register();
    await onboard(userId, 10, 3);
    await gen(userId, ["2026-12-01", "2026-12-02"]);
    await complete(userId, "2026-12-02");
    await gen(userId, ["2026-12-03", "2026-12-04"]);
    expect(await state(userId, "2026-12-04")).toMatchObject({ missedWeek: 2, carriedNew: 3 });
  });

  it("sang tuần mới có lại ngày nghỉ; phần bù chưa làm vẫn được trả lại vào nợ", async () => {
    const { userId } = await register();
    await onboard(userId, 10, 3);
    await gen(userId, ["2026-12-04", "2026-12-05"]);
    await complete(userId, "2026-12-05");
    await gen(userId, ["2026-12-06", "2026-12-07"]);
    // CN 06/12 là ngày bỏ thứ 2 của tuần (sau T6 04/12) → bù vào thứ Hai; tuần mới chưa bỏ ngày nào.
    expect(await state(userId, "2026-12-07")).toMatchObject({ missedWeek: 0, carriedNew: 3 });
    await gen(userId, ["2026-12-08"]);
    // Thứ Hai 07/12 là ngày nghỉ của tuần mới: phần thường được miễn, nhưng 3 từ bù chưa làm thì quay lại nợ.
    const s = await state(userId, "2026-12-08");
    expect(s.missedWeek).toBe(1);
    expect(s.carriedNew + s.debtNew).toBe(3);
  });

  it("phiên sinh trước khi có tính năng (không có makeup_json) không tạo nợ", async () => {
    const { userId } = await register();
    await onboard(userId, 10, 3);
    await gen(userId, ["2026-12-01", "2026-12-02"]);
    await env.DB.prepare("UPDATE daily_sessions SET makeup_json = NULL WHERE user_id = ?").bind(userId).run();
    await gen(userId, ["2026-12-03"]);
    expect(await state(userId, "2026-12-03")).toMatchObject({ missedWeek: 2, carriedNew: 0, debtNew: 0 });
  });

  it("GET /api/today trả số ngày bỏ bài trong tuần", async () => {
    const { cookie, userId } = await register();
    await onboard(userId, 10, 3);
    const todayDate = todayVN(new Date());
    expect((await today(cookie)).missedThisWeek).toBe(0);

    const b = await register();
    await onboard(b.userId, 10, 3);
    const d = new Date(`${todayDate}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    await ensureTodaySession(env.DB, b.userId, d.toISOString().slice(0, 10));
    const t = await today(b.cookie);
    // Hôm qua bỏ bài; hôm nay là thứ Hai thì hôm qua thuộc tuần trước.
    expect(t.missedThisWeek).toBe(mondayOf(todayDate) === todayDate ? 0 : 1);
    expect(t.makeup).toBeNull();
  });
});

describe("ngữ pháp trong bài hằng ngày", () => {
  // Unit riêng: 6 từ 月0..月5, 2 điểm ngữ pháp, mỗi điểm 2 câu ví dụ cắt được thành câu sắp xếp.
  const G_UNIT = 9601;
  const G_WORDS = ids(9520, 6).map((id, i) => [id, `月${i}`] as const);
  const G_IDS = [9700, 9701];

  beforeAll(async () => {
    await env.DB.batch([
      ...G_WORDS.map(([id, hanzi], i) =>
        env.DB
          .prepare(
            `INSERT OR IGNORE INTO words (id, hanzi, traditional, pinyin, pinyin_numbered, meaning_en, meaning_vi, hsk_level, frequency)
             VALUES (?, ?, ?, 'yuè', 'yue4', 'moon', ?, 1, ?)`,
          )
          .bind(id, hanzi, hanzi, `trăng ${i}`, id),
      ),
      env.DB
        .prepare("INSERT OR IGNORE INTO units (id, code, level, order_no, title, topic) VALUES (?, 'G-U1', 1, 2, 'Unit ngữ pháp', 'test')")
        .bind(G_UNIT),
      ...G_WORDS.map(([id], i) =>
        env.DB.prepare("INSERT OR IGNORE INTO unit_items (unit_id, item_type, item_id, order_no) VALUES (?, 'word', ?, ?)").bind(G_UNIT, id, i + 1),
      ),
      ...G_IDS.flatMap((gid, i) => [
        env.DB
          .prepare(
            `INSERT OR IGNORE INTO grammar_points (id, code, hsk_level, order_no, category, title, structure, explanation_vi)
             VALUES (?, ?, 1, ?, 'test', ?, 'S + V', 'Giải thích thử')`,
          )
          .bind(gid, `GT-${i}`, i + 1, `Điểm thử ${i}`),
        env.DB.prepare("INSERT OR IGNORE INTO unit_items (unit_id, item_type, item_id, order_no) VALUES (?, 'grammar', ?, ?)").bind(G_UNIT, gid, i + 1),
        env.DB
          .prepare("INSERT OR IGNORE INTO examples (item_type, item_id, order_no, zh, pinyin, vi, source) VALUES ('grammar', ?, 1, ?, 'p', ?, 'manual')")
          .bind(gid, `月${i}月${i + 1}月${i + 2}。`, `Câu ${i}a`),
        env.DB
          .prepare("INSERT OR IGNORE INTO examples (item_type, item_id, order_no, zh, pinyin, vi, source) VALUES ('grammar', ?, 2, ?, 'p', ?, 'manual')")
          .bind(gid, `月${i + 3}月${i + 2}月${i + 1}。`, `Câu ${i}b`),
      ]),
    ]);
  });

  it("số điểm đến lượt theo tỉ lệ từ đã học", () => {
    expect(grammarQuota(4, 29, 0)).toBe(0);
    expect(grammarQuota(4, 29, 13)).toBe(2);
    expect(grammarQuota(4, 29, 29)).toBe(4);
    expect(grammarQuota(3, 0, 0)).toBe(3);
    expect(grammarQuota(0, 10, 5)).toBe(0);
  });

  it("chèn thẻ ngữ pháp + câu luyện ngay sau nhóm flashcard từ mới", () => {
    const items = withGrammarBlocks(
      [
        { type: "flashcard", id: 1, isNew: true },
        { type: "mcq", id: 2, isNew: false },
        { type: "reorder", id: 50, isNew: false },
      ],
      [{ grammarId: 7, qids: [50, 51] }],
    );
    // reorder-50 đã có ở chỗ khác trong bài: chuyển về ngay sau thẻ ngữ pháp, không lặp.
    expect(items.map((i) => `${i.type}-${i.id}`)).toEqual(["flashcard-1", "grammar-7", "reorder-50", "reorder-51", "mcq-2"]);
  });

  it("cắt câu ví dụ thành câu sắp xếp", () => {
    const dict = buildDict(G_WORDS.map(([id, hanzi]) => ({ id, hanzi, level: 1 })));
    expect(exampleToReorder("月0月1月2。", "Câu", dict, 1)).toEqual({ tokens: ["月0", "月1", "月2", "。"], vi: "Câu", alts: [] });
    // Dấu câu giữa câu thành mảnh riêng; ký tự lạ hoặc từ ngoài từ điển thì bỏ.
    expect(exampleToReorder("月0，月1月2！", "Câu", dict, 1)).toEqual({ tokens: ["月0", "，", "月1", "月2", "！"], vi: "Câu", alts: [] });
    expect(exampleToReorder("月0：月1月2。", "Câu", dict, 1)).toBeNull();
    expect(exampleToReorder("玛丽月1月2。", "Câu", dict, 1)).toBeNull();
  });

  it("giới thiệu điểm mới theo tiến độ Unit, câu sắp xếp chấm thẻ ngữ pháp", async () => {
    const { cookie, userId } = await register();
    // 3 từ mới / ngày trên 6 từ của Unit → 50% → 1 trong 2 điểm ngữ pháp.
    await onboard(userId, 10, 3, { id: G_UNIT, code: "G-U1", words: G_WORDS.length, grammar: G_IDS.length });
    const t = await today(cookie);
    const keys = t.items.map((i) => i.key);
    const gi = keys.indexOf(`grammar-${G_IDS[0]}`);
    expect(gi).toBeGreaterThan(0);
    expect(keys).not.toContain(`grammar-${G_IDS[1]}`);
    const card = t.items[gi]!;
    if (card.type !== "grammar") throw new Error("cần thẻ ngữ pháp");
    expect(card.grammar.examples).toHaveLength(2);
    expect(card.unit).toEqual({ code: "G-U1", title: "Unit ngữ pháp" });
    // Ngay sau thẻ là 2 câu sắp xếp cắt từ câu ví dụ của điểm đó.
    const next = t.items.slice(gi + 1, gi + 3);
    expect(next.map((i) => i.type)).toEqual(["reorder", "reorder"]);

    const sid = t.session.id;
    const intro = await call("POST", "/api/practice/attempts", { type: "grammar", grammarId: G_IDS[0], sessionId: sid }, cookie);
    expect(intro.status).toBe(200);
    const cardRow = () =>
      env.DB
        .prepare("SELECT due_at, last_review_at FROM srs_cards WHERE user_id = ? AND item_type = 'grammar' AND item_id = ?")
        .bind(userId, G_IDS[0])
        .first<{ due_at: number; last_review_at: number | null }>();
    expect((await cardRow())!.last_review_at).toBeNull();

    const q = next[0]!;
    if (q.type !== "reorder") throw new Error("cần câu sắp xếp");
    const row = await env.DB.prepare("SELECT payload_json FROM question_bank WHERE id = ?").bind(q.sentenceId).first<{ payload_json: string }>();
    const tokens = (JSON.parse(row!.payload_json) as { tokens: string[] }).tokens.filter((x) => x !== "。");
    const res = await call("POST", "/api/practice/attempts", { type: "reorder", sentenceId: q.sentenceId, tokens, sessionId: sid }, cookie);
    const body = (await res.json()) as { correct: boolean; grammar?: { id: number; title: string } };
    expect(body.correct).toBe(true);
    expect(body.grammar).toMatchObject({ id: G_IDS[0], title: "Điểm thử 0" });
    const after = (await cardRow())!;
    expect(after.last_review_at).not.toBeNull();
    expect(after.due_at).toBeGreaterThan(Math.floor(Date.now() / 1000));

    // Sổ tay: điểm đã giới thiệu hiện trong phần ngữ pháp đã học, kèm Unit.
    const nb = learnedGrammarResponseSchema.parse(await (await call("GET", "/api/words/grammar", undefined, cookie)).json());
    expect(nb.points.map((p) => p.grammar.id)).toEqual([G_IDS[0]]);
    expect(nb.points[0]!.unitId).toBe(G_UNIT);
    expect(nb.units).toEqual([{ id: G_UNIT, code: "G-U1", level: 1, title: "Unit ngữ pháp" }]);

    // Trang Lộ trình: mục lục có mọi Unit, kèm số đã học; Unit trong lộ trình là Unit đang học.
    const list = unitListResponseSchema.parse(await (await call("GET", "/api/units", undefined, cookie)).json());
    const gu = list.units.find((u) => u.id === G_UNIT)!;
    expect(gu).toMatchObject({ code: "G-U1", words: G_WORDS.length, grammar: G_IDS.length, learnedGrammar: 1, inPath: true, pathIndex: 1 });
    expect(list.units.some((u) => !u.inPath)).toBe(true);
    expect(list.currentUnitId).toBe(G_UNIT);
    // Chi tiết bài: từ theo thứ tự trong Unit kèm trạng thái, ngữ pháp kèm giải thích + ví dụ + đã học chưa.
    const detail = unitDetailResponseSchema.parse(await (await call("GET", `/api/units/${G_UNIT}`, undefined, cookie)).json());
    expect(detail.unit).toMatchObject({ id: G_UNIT, code: "G-U1" });
    expect(detail.words.map((w) => w.word.id)).toEqual(G_WORDS.map(([id]) => id));
    expect(detail.words.filter((w) => w.status !== "new").length).toBe(gu.learnedWords);
    expect(detail.grammar.map((g) => [g.grammar.id, g.learned])).toEqual([
      [G_IDS[0], true],
      [G_IDS[1], false],
    ]);
    expect(detail.grammar[0]!.grammar.examples).toHaveLength(2);
    expect((await call("GET", "/api/units/999999", undefined, cookie)).status).toBe(404);
  });
});

describe("loadNewWords", () => {
  it("lộ trình dài (> 100 Unit, vd tới HSK 6) không vượt giới hạn tham số D1, giữ thứ tự Unit", async () => {
    const { userId } = await register();
    // 120 Unit giả (không có từ) đứng trước Unit thật: Unit thật nằm ở lô thứ hai.
    const units = [...ids(800000, 120), UNIT_ID].map((unitId) => ({
      unitId,
      code: `X${unitId}`,
      level: 6,
      title: "x",
      kind: "main" as const,
      newWords: 0,
      grammar: 0,
    }));
    const path = { units } as unknown as Parameters<typeof loadNewWords>[2];
    const all = await loadNewWords(env.DB, userId, path, Number.MAX_SAFE_INTEGER);
    expect(all.map((w) => w.wordId)).toEqual(WORDS.map(([id]) => id));
    expect(all.every((w) => w.unitId === UNIT_ID)).toBe(true);
    expect(await loadNewWords(env.DB, userId, path, 3)).toHaveLength(3);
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
    const words = async (limit: number, filter = "") => {
      const res = await call("GET", `/api/practice/path-words?limit=${limit}${filter}`, undefined, cookie);
      expect(res.status).toBe(200);
      return pathWordsResponseSchema.parse(await res.json());
    };
    // Chưa có lộ trình: rỗng.
    expect(await words(5)).toEqual({ total: 0, units: [], words: [] });

    await onboard(userId);
    const first = await words(3);
    expect(first.total).toBe(WORDS.length);
    expect(first.words.map((w) => w.word.id)).toEqual([WORDS[0]![0], WORDS[1]![0], WORDS[2]![0]]);
    expect(first.words[0]!.unit).toEqual({ id: UNIT_ID, title: "Unit thử", level: 1 });
    expect(first.units).toEqual([{ id: UNIT_ID, code: "D-U1", title: "Unit thử", level: 1, count: WORDS.length }]);

    // Lọc theo cấp / Unit: không khớp thì rỗng nhưng `units` vẫn đủ để dựng bộ lọc.
    expect((await words(3, "&level=1")).total).toBe(WORDS.length);
    expect((await words(3, `&unit=${UNIT_ID}`)).words).toHaveLength(3);
    const none = await words(3, "&level=2");
    expect(none.total).toBe(0);
    expect(none.words).toEqual([]);
    expect(none.units).toHaveLength(1);
    expect((await words(3, `&unit=${UNIT_ID + 1}`)).total).toBe(0);

    expect((await call("POST", `/api/practice/words/${WORDS[1]![0]}/known`, {}, cookie)).status).toBe(200);
    const after = await words(3);
    expect(after.total).toBe(WORDS.length - 1);
    expect(after.words.map((w) => w.word.id)).toEqual([WORDS[0]![0], WORDS[2]![0], WORDS[3]![0]]);
  });
});
