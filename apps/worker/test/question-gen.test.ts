import { env } from "cloudflare:test";
import { attemptResponseSchema, practiceResponseSchema } from "@cl/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { GeminiClient, llmFromEnv, type LlmClient, type LlmRequest } from "../src/services/llm";
import { getQuestion, parseFillBlank, parseReorder, pickReorderIds } from "../src/services/question-bank";
import {
  FILL_RESPONSE_SCHEMA,
  REORDER_RESPONSE_SCHEMA,
  buildDict,
  checkVocab,
  insertQuestions,
  runQuestionGen,
  segment,
  validateFillBlank,
  validateReorder,
  type FillTarget,
  type ReorderTarget,
} from "../src/services/question-gen";
import { planItems } from "../src/services/session-planner";

// ---------- Fixture ----------

const LEVEL1 = ["我", "你", "他", "喜欢", "喝", "茶", "明天", "去", "学校", "不", "是", "的", "朋友", "水", "吃", "饭", "很", "好", "书", "桌子"];
const LEVEL2 = ["已经", "比", "高", "咖啡"];
const UNIT_ID = 8900;
const GRAMMAR_ID = 8950;
const ids = new Map<string, number>();
const id = (h: string) => ids.get(h)!;

let seq = 0;
async function call(method: string, path: string, body?: unknown, cookie?: string) {
  const headers: Record<string, string> = { "cf-connecting-ip": `10.8.0.${++seq % 250}` };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  return app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
}

async function register(): Promise<{ cookie: string; userId: number }> {
  seq += 1;
  const username = `qgen${seq}`;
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

async function onboard(userId: number) {
  const path = {
    version: 1,
    units: [{ unitId: UNIT_ID, code: "Q-U1", level: 1, title: "Unit thử", kind: "main", newWords: LEVEL1.length, grammar: 1 }],
    skillWeights: { vocab: 1, listening: 1, grammar: 1, reading: 1 },
    quota: { required: null, used: 5, cap: 12, warning: null },
    totalNewWords: LEVEL1.length,
    estFinishDate: null,
  };
  await env.DB.batch([
    env.DB
      .prepare(
        `INSERT INTO learning_paths (user_id, start_level, target_level, daily_new_quota, daily_minutes, path_json, version)
         VALUES (?, 1, 3, 5, 10, ?, 1)`,
      )
      .bind(userId, JSON.stringify(path)),
    env.DB
      .prepare(
        `INSERT INTO user_progress (user_id, current_path_id, current_unit_id, placement_done)
         VALUES (?, (SELECT id FROM learning_paths WHERE user_id = ?), ?, 1)`,
      )
      .bind(userId, userId, UNIT_ID),
  ]);
}

beforeAll(async () => {
  const all = [...LEVEL1.map((h) => [h, 1] as const), ...LEVEL2.map((h) => [h, 2] as const)];
  await env.DB.batch(
    all.map(([h, level], i) =>
      env.DB
        .prepare(
          `INSERT OR IGNORE INTO words (id, hanzi, traditional, pinyin, pinyin_numbered, meaning_en, meaning_vi, hsk_level, frequency)
           VALUES (?, ?, ?, 'x', 'x1', 'en', ?, ?, ?)`,
        )
        .bind(8100 + i, h, h, `nghĩa ${h}`, level, i + 1),
    ),
  );
  const { results } = await env.DB.prepare(`SELECT id, hanzi FROM words`).all<{ id: number; hanzi: string }>();
  for (const r of results) ids.set(r.hanzi, r.id);
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO units (id, code, level, order_no, title, topic) VALUES (?, 'Q-U1', 1, 1, 'Unit thử', 'test')").bind(UNIT_ID),
    env.DB
      .prepare(
        `INSERT OR IGNORE INTO grammar_points (id, code, hsk_level, order_no, title, structure, explanation_vi)
         VALUES (?, 'GQ-1', 1, 1, 'Động từ 喜欢', 'S + 喜欢 + V + O', 'Diễn tả sở thích')`,
      )
      .bind(GRAMMAR_ID),
    env.DB.prepare("INSERT OR IGNORE INTO unit_items (unit_id, item_type, item_id, order_no) VALUES (?, 'grammar', ?, 0)").bind(UNIT_ID, GRAMMAR_ID),
    ...LEVEL1.map((h, i) =>
      env.DB.prepare("INSERT OR IGNORE INTO unit_items (unit_id, item_type, item_id, order_no) VALUES (?, 'word', ?, ?)").bind(UNIT_ID, id(h), i + 1),
    ),
  ]);
});

const dict = () =>
  buildDict([...LEVEL1.map((h) => ({ id: id(h), hanzi: h, level: 1 })), ...LEVEL2.map((h) => ({ id: id(h), hanzi: h, level: 2 }))]);

// ---------- Tách từ + kiểm tra từ vựng ----------

describe("segment / checkVocab", () => {
  it("khớp dài nhất, chỉ nhận từ có cấp ≤ cấp cho phép", () => {
    const d = dict();
    expect(segment("我喜欢喝茶", d, 1)).toEqual(["我", "喜欢", "喝", "茶"]);
    expect(segment("已经", d, 1)).toBeNull(); // cấp 2
    expect(segment("已经", d, 2)).toEqual(["已经"]);
    expect(segment("Tom", d, 5)).toBeNull();
    expect(segment("三", d, 5)).toBeNull(); // không có trong từ điển thử
    expect(checkVocab(["我", "已经", "喝", "茶", "。"], d, 1)).toBe("已经");
    expect(checkVocab(["我", "喝", "茶", "。"], d, 1)).toBeNull();
  });
});

// ---------- Validate từng câu ----------

describe("validateReorder", () => {
  const targets = () =>
    new Map<string, ReorderTarget>([
      [`G${GRAMMAR_ID}`, { code: `G${GRAMMAR_ID}`, kind: "grammar", id: GRAMMAR_ID, level: 1, describe: "" }],
      [`W${id("学校")}`, { code: `W${id("学校")}`, kind: "word", id: id("学校"), level: 1, describe: "", hanzi: "学校" }],
    ]);

  it("nhận câu hợp lệ, lọc thứ tự thay thế không cùng mảnh", () => {
    const v = validateReorder(
      { target: `W${id("学校")}`, tokens: ["我", "明天", "去", "学校", "。"], vi: "Mai tôi đi học.", alts: ["明天我去学校", "我去学校", "我明天去学校"] },
      targets(),
      dict(),
    );
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.q).toMatchObject({ type: "reorder", targetItemType: "word", level: 1, textKey: "我明天去学校" });
    expect(v.q.payload).toMatchObject({ alts: ["明天我去学校"] });
  });

  it("loại câu ngoài cấp, sai mục tiêu, dấu câu sai, quá ngắn, thiếu từ mục tiêu", () => {
    const cases: [unknown, string][] = [
      [{ target: `G${GRAMMAR_ID}`, tokens: ["我", "已经", "喝", "茶", "。"], vi: "x", alts: [] }, "vocab"],
      [{ target: "G1", tokens: ["我", "喜欢", "喝", "茶", "。"], vi: "x", alts: [] }, "target"],
      [{ target: `G${GRAMMAR_ID}`, tokens: ["我", "喜欢。", "喝", "茶"], vi: "x", alts: [] }, "punct"],
      [{ target: `G${GRAMMAR_ID}`, tokens: ["。", "我", "喜欢", "茶"], vi: "x", alts: [] }, "punct"],
      [{ target: `G${GRAMMAR_ID}`, tokens: ["我", "喜欢茶", "。"], vi: "x", alts: [] }, "length"], // < 3 mảnh cần xếp
      [{ target: `W${id("学校")}`, tokens: ["我", "喜欢", "喝", "茶", "。"], vi: "x", alts: [] }, "missing_target"],
      [{ target: `G${GRAMMAR_ID}`, tokens: ["我", "喜欢"], vi: "x" }, "schema"],
    ];
    for (const [raw, reason] of cases) {
      const v = validateReorder(raw, targets(), dict());
      expect(v.ok ? "ok" : v.reason, JSON.stringify(raw)).toBe(reason);
    }
  });
});

describe("validateFillBlank", () => {
  const targets = () =>
    new Map<string, FillTarget>(
      ["学校", "朋友", "喝"].map((h) => [h, { wordId: id(h), hanzi: h, pinyin: "x", meaning: h, level: 1 }]),
    );

  it("đáp án nằm trong lựa chọn; nhiễu ngoài cấp / không có trong từ điển bị bỏ", () => {
    const v = validateFillBlank(
      { target: "学校", tokens: ["我", "明天", "去", "学校", "。"], vi: "Mai tôi đi học.", distractors: ["茶", "咖啡", "苹果", "水"] },
      targets(),
      dict(),
    );
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    const p = v.q.payload as { blankIndex: number; options: { id: number; hanzi: string }[]; answerId: number };
    expect(p.blankIndex).toBe(3);
    expect(p.answerId).toBe(id("学校"));
    expect(p.options.map((o) => o.hanzi)).toEqual(["学校", "茶", "水"]);
    expect(v.q.textKey).toBe("我明天去学校|学校");
  });

  it("loại khi từ mục tiêu xuất hiện 2 lần, thiếu nhiễu hợp lệ", () => {
    const twice = validateFillBlank(
      { target: "喝", tokens: ["我", "喝", "茶", "，", "你", "喝", "水", "。"], vi: "x", distractors: ["吃", "是", "去"] },
      targets(),
      dict(),
    );
    expect(twice.ok ? "ok" : twice.reason).toBe("blank");
    const noDistractor = validateFillBlank(
      { target: "朋友", tokens: ["他", "是", "我", "的", "朋友", "。"], vi: "x", distractors: ["高", "abc", "朋友"] },
      targets(),
      dict(),
    );
    expect(noDistractor.ok ? "ok" : noDistractor.reason).toBe("distractors");
  });
});

// ---------- Batch ban đêm với LLM giả ----------

class FakeLlm implements LlmClient {
  readonly model = "fake-llm";
  calls: LlmRequest[] = [];
  constructor(private readonly respond: (req: LlmRequest) => unknown) {}
  async generateJson(req: LlmRequest): Promise<unknown> {
    this.calls.push(req);
    return this.respond(req);
  }
}

const fakeResponder = (req: LlmRequest) => {
  if (req.schema === REORDER_RESPONSE_SCHEMA) {
    return {
      items: [
        { target: `G${GRAMMAR_ID}`, tokens: ["我", "喜欢", "喝", "茶", "。"], vi: "Tôi thích uống trà.", alts: [] },
        { target: `G${GRAMMAR_ID}`, tokens: ["我", "已经", "喝", "茶", "了", "。"], vi: "x", alts: [] }, // ngoài cấp
        { target: `W${id("学校")}`, tokens: ["我", "明天", "去", "学校", "。"], vi: "Mai tôi đi học.", alts: ["明天我去学校"] },
        { target: "W1", tokens: ["我", "喝", "水", "。"], vi: "x", alts: [] }, // sai mục tiêu
        { nonsense: true },
      ],
    };
  }
  if (req.schema === FILL_RESPONSE_SCHEMA) {
    return {
      items: [
        { target: "学校", tokens: ["我", "明天", "去", "学校", "。"], vi: "Mai tôi đi học.", distractors: ["茶", "水", "饭"] },
        { target: "朋友", tokens: ["他", "是", "我", "的", "朋友", "。"], vi: "x", distractors: ["高", "abc"] },
      ],
    };
  }
  throw new Error("schema lạ");
};

describe("runQuestionGen", () => {
  it("bù kho theo nhu cầu, tôn trọng số lần gọi tối đa, validate trước khi lưu, không trùng", async () => {
    const { userId } = await register();
    await onboard(userId);
    await env.DB.prepare("INSERT INTO user_items (user_id, item_type, item_id, status) VALUES (?, 'word', ?, 'known')").bind(userId, id("茶")).run();

    const llm = new FakeLlm(fakeResponder);
    const r = await runQuestionGen(env.DB, llm, { maxCalls: 3 });
    expect(r.calls).toBe(3);
    expect(llm.calls).toHaveLength(3);
    // luân phiên: sắp xếp, điền từ, sắp xếp
    expect(llm.calls.map((c) => c.schema)).toEqual([REORDER_RESPONSE_SCHEMA, FILL_RESPONSE_SCHEMA, REORDER_RESPONSE_SCHEMA]);
    // prompt có mục tiêu ngữ pháp + từ đã biết (i+1), không lộ gì ngoài nội dung học
    expect(llm.calls[0]!.prompt).toContain(`G${GRAMMAR_ID}`);
    expect(llm.calls[0]!.prompt).toContain("Learner already knows: 茶");
    expect(llm.calls[1]!.prompt).toContain("- 学校");

    expect(r.inserted).toBe(3); // 2 câu sắp xếp + 1 câu điền từ
    // Lần gọi sắp xếp thứ 2 có bộ mục tiêu khác → các câu G / W学校 trả lại bị loại vì sai mục tiêu.
    expect(r.rejected).toEqual({ vocab: 1, target: 5, schema: 2, distractors: 1 });
    expect(r.duplicates).toBe(0);
    expect(r.errors).toEqual([]);

    const { results } = await env.DB
      .prepare("SELECT * FROM question_bank WHERE source = 'ai' ORDER BY id")
      .all<{ id: number; type: string; target_item_type: string; target_item_id: number; level: number; model: string }>();
    expect(results.map((q) => [q.type, q.target_item_type, q.target_item_id])).toEqual([
      ["reorder", "grammar", GRAMMAR_ID],
      ["reorder", "word", id("学校")],
      ["fill_blank", "word", id("学校")],
    ]);
    expect(results.every((q) => q.model === "fake-llm" && q.level === 1)).toBe(true);
    const fill = parseFillBlank((await getQuestion(env.DB, results[2]!.id))!)!;
    expect(fill.options.map((o) => o.hanzi).sort()).toEqual(["学校", "水", "茶", "饭"].sort());
    const re = parseReorder((await getQuestion(env.DB, results[1]!.id))!)!;
    expect(re.alts).toEqual(["明天我去学校"]);

    // Lần chạy sau: mục tiêu đã có câu thì không xin lại; câu trùng không được chèn.
    const llm2 = new FakeLlm(fakeResponder);
    const r2 = await runQuestionGen(env.DB, llm2, { maxCalls: 2 });
    expect(r2.calls).toBe(2);
    expect(llm2.calls[0]!.prompt).toContain(`G${GRAMMAR_ID}`); // ngữ pháp mới có 1/2 câu
    expect(llm2.calls[0]!.prompt).not.toContain(`W${id("学校")}`); // từ đã có câu sắp xếp
    expect(llm2.calls[1]!.prompt).not.toContain("- 学校 "); // từ đã có câu điền từ
    expect(r2.inserted).toBe(0);
    expect(r2.duplicates).toBe(1); // "我喜欢喝茶" đã có
  });

  it("lỗi LLM không làm hỏng batch; không có key thì không tạo client", async () => {
    const r = await runQuestionGen(
      env.DB,
      new FakeLlm(() => {
        throw new Error("Gemini HTTP 500");
      }),
      { maxCalls: 1 },
    );
    expect(r.calls).toBe(1);
    expect(r.errors).toEqual(["Gemini HTTP 500"]);
    expect(llmFromEnv({ ...env, LLM_PROVIDER: "gemini", GEMINI_API_KEY: "" } as Env)).toBeNull();
    expect(llmFromEnv({ ...env, LLM_PROVIDER: "gemini", GEMINI_API_KEY: "k" } as Env)?.model).toBe("gemini-2.5-flash");
  });
});

// ---------- Gemini client (fetch giả) ----------

describe("GeminiClient", () => {
  const ok = (obj: unknown) =>
    new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] }, finishReason: "STOP" }] }), {
      status: 200,
    });

  it("gửi key qua header, yêu cầu JSON theo schema, parse kết quả", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const client = new GeminiClient("secret-key", "gemini-2.5-flash", (async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return ok({ items: [] });
    }) as typeof fetch);
    const out = await client.generateJson({ system: "sys", prompt: "p", schema: REORDER_RESPONSE_SCHEMA });
    expect(out).toEqual({ items: [] });
    expect(seen[0]!.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
    expect(seen[0]!.url).not.toContain("secret-key");
    expect((seen[0]!.init.headers as Record<string, string>)["x-goog-api-key"]).toBe("secret-key");
    const body = JSON.parse(seen[0]!.init.body as string);
    expect(body.generationConfig).toMatchObject({ responseMimeType: "application/json", responseSchema: REORDER_RESPONSE_SCHEMA });
    expect(body.systemInstruction.parts[0].text).toBe("sys");
  });

  it("thử lại khi 5xx, ném lỗi khi 4xx (không lộ key)", async () => {
    let n = 0;
    const flaky = new GeminiClient("k", "m", (async () => (++n < 2 ? new Response("busy", { status: 503 }) : ok({ items: [1] }))) as typeof fetch, 1);
    expect(await flaky.generateJson({ system: "", prompt: "", schema: {} })).toEqual({ items: [1] });
    expect(n).toBe(2);

    const bad = new GeminiClient("secret-key", "m", (async () => new Response("bad request", { status: 400 })) as typeof fetch, 1);
    await expect(bad.generateJson({ system: "", prompt: "", schema: {} })).rejects.toThrow(/HTTP 400/);
    await bad.generateJson({ system: "", prompt: "", schema: {} }).catch((e: Error) => expect(e.message).not.toContain("secret-key"));
  });
});

// ---------- Dùng câu trong kho: planner, /practice, báo lỗi ----------

/** Bảo đảm kho có câu AI (không phụ thuộc thứ tự chạy test). Trùng thì bỏ qua. */
async function ensureAiQuestions() {
  const llm = new FakeLlm(fakeResponder);
  const reorderTargets = new Map<string, ReorderTarget>([
    [`G${GRAMMAR_ID}`, { code: `G${GRAMMAR_ID}`, kind: "grammar", id: GRAMMAR_ID, level: 1, describe: "" }],
    [`W${id("学校")}`, { code: `W${id("学校")}`, kind: "word", id: id("学校"), level: 1, describe: "", hanzi: "学校" }],
  ]);
  const fillTargets = new Map<string, FillTarget>([["学校", { wordId: id("学校"), hanzi: "学校", pinyin: "x", meaning: "", level: 1 }]]);
  const qs = [
    ...((await llm.generateJson({ system: "", prompt: "", schema: REORDER_RESPONSE_SCHEMA })) as { items: unknown[] }).items.map((x) =>
      validateReorder(x, reorderTargets, dict()),
    ),
    ...((await llm.generateJson({ system: "", prompt: "", schema: FILL_RESPONSE_SCHEMA })) as { items: unknown[] }).items.map((x) =>
      validateFillBlank(x, fillTargets, dict()),
    ),
  ].flatMap((v) => (v.ok ? [v.q] : []));
  await insertQuestions(env.DB, qs, llm.model);
}

describe("planner + practice dùng question_bank", () => {
  it("thẻ nhận diện ra trắc nghiệm → đổi sang điền từ khi kho có câu", () => {
    const items = planItems({
      budget: 20,
      newQuota: 0,
      due: [
        { wordId: 5, skill: "recog" },
        { wordId: 6, skill: "recog" },
      ],
      newWordIds: [],
      upcoming: [],
      weakType: null,
      sentenceIds: [],
      fillBlank: new Map([[5, 77]]),
      rand: () => 0.1,
    });
    expect(items).toContainEqual({ type: "fill_blank", id: 5, isNew: false, qid: 77 });
    expect(items).toContainEqual({ type: "mcq", id: 6, isNew: false });
  });

  it("/practice điền từ: chấm đúng/sai, ôn thẻ recog, ghi question_id", async () => {
    await ensureAiQuestions();
    const { cookie, userId } = await register();
    const res = await call("GET", "/api/practice?type=fill_blank&level=1&limit=5", undefined, cookie);
    expect(res.status).toBe(200);
    const items = practiceResponseSchema.parse(await res.json()).items;
    const item = items.find((i) => i.type === "fill_blank");
    if (!item || item.type !== "fill_blank") throw new Error("không có câu điền từ");
    expect(item.sentence).toContain("＿＿");
    expect(item.options.map((o) => o.label)).toContain("学校");

    const wrong = await call("POST", "/api/practice/attempts", { type: "fill_blank", questionId: item.questionId, chosenId: id("茶") }, cookie);
    expect(attemptResponseSchema.parse(await wrong.json())).toMatchObject({ correct: false, correctOptionId: id("学校") });
    const right = await call("POST", "/api/practice/attempts", { type: "fill_blank", questionId: item.questionId, chosenId: id("学校") }, cookie);
    const data = attemptResponseSchema.parse(await right.json());
    expect(data).toMatchObject({ correct: true, translation: "Mai tôi đi học.", correctTokens: ["我", "明天", "去", "学校", "。"] });
    expect(data.nextDueAt).toBeTruthy();

    const card = await env.DB
      .prepare("SELECT skill FROM srs_cards WHERE user_id = ? AND item_type = 'word' AND item_id = ?")
      .bind(userId, id("学校"))
      .first<{ skill: string }>();
    expect(card?.skill).toBe("recog");
    const att = await env.DB
      .prepare("SELECT exercise_type, item_id, question_id FROM attempts WHERE user_id = ? ORDER BY id")
      .bind(userId)
      .all();
    expect(att.results).toEqual([
      { exercise_type: "fill_blank", item_id: id("学校"), question_id: item.questionId },
      { exercise_type: "fill_blank", item_id: id("学校"), question_id: item.questionId },
    ]);

    const nf = await call("POST", "/api/practice/attempts", { type: "fill_blank", questionId: 1, chosenId: 1 }, cookie); // id 1 là câu sắp xếp
    expect(nf.status).toBe(404);
  });

  it("báo lỗi câu → quality_flag = reported, không được chọn nữa", async () => {
    await ensureAiQuestions();
    const { cookie, userId } = await register();
    // Câu AI chưa làm được ưu tiên trước câu mẫu.
    const [firstId] = await pickReorderIds(env.DB, userId, 1, 1);
    const aiReorder = await env.DB
      .prepare("SELECT id FROM question_bank WHERE id = ? AND source = 'ai' AND quality_flag = 'ok'")
      .bind(firstId!)
      .first<{ id: number }>();
    expect(aiReorder).toBeTruthy();

    const r = await call("POST", `/api/practice/questions/${aiReorder!.id}/report`, { reason: "Câu không tự nhiên" }, cookie);
    expect(r.status).toBe(200);
    const row = await env.DB
      .prepare("SELECT quality_flag, flag_reason, flagged_by FROM question_bank WHERE id = ?")
      .bind(aiReorder!.id)
      .first();
    expect(row).toEqual({ quality_flag: "reported", flag_reason: "Câu không tự nhiên", flagged_by: userId });
    expect(await pickReorderIds(env.DB, userId, 5, 100)).not.toContain(aiReorder!.id);

    expect((await call("POST", "/api/practice/questions/999999/report", {}, cookie)).status).toBe(404);
    expect((await call("POST", `/api/practice/questions/${aiReorder!.id}/report`, {})).status).toBe(401);
  });

  it("câu mẫu viết tay (id 1–14) nằm trong kho làm dự phòng", async () => {
    const { userId } = await register();
    const ids14 = await pickReorderIds(env.DB, userId, 2, 100);
    for (let i = 1; i <= 14; i++) expect(ids14).toContain(i);
  });
});
