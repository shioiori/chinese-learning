import { env } from "cloudflare:test";
import { todayResponseSchema, watchCodeCreatedSchema, watchCodeStatusSchema, watchStatusSchema, type PracticeItem } from "@cl/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { newWatchCode, normalizeWatchCode } from "../src/routes/watch";
import { getQuestion, parseReorder, reorderTokens } from "../src/services/question-bank";

let seq = 0;

async function call(method: string, path: string, body?: unknown, cookie?: string, ip = `10.11.0.${++seq % 250}`) {
  const h: Record<string, string> = { "cf-connecting-ip": ip };
  if (body !== undefined) h["content-type"] = "application/json";
  if (cookie) h.cookie = cookie;
  return app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }, env);
}

async function register(): Promise<{ cookie: string; userId: number; username: string }> {
  seq += 1;
  const username = `wt${seq}`;
  const res = await call("POST", "/api/auth/register", {
    displayName: `Học viên ${seq}`,
    username,
    email: `${username}@example.com`,
    password: "matkhau123",
  });
  expect(res.status).toBe(201);
  const m = (res.headers.get("set-cookie") ?? "").match(/cl_session=([^;]*)/);
  const row = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(username).first<{ id: number }>();
  return { cookie: `cl_session=${m![1]}`, userId: row!.id, username };
}

const WORDS = Array.from({ length: 6 }, (_, i) => [9900 + i, `星${i}`] as const);
const UNIT_ID = 9950;

beforeAll(async () => {
  await env.DB.batch([
    ...WORDS.map(([id, hanzi], i) =>
      env.DB
        .prepare(
          `INSERT OR IGNORE INTO words (id, hanzi, traditional, pinyin, pinyin_numbered, meaning_en, meaning_vi, hsk_level, frequency)
           VALUES (?, ?, ?, 'xīng', 'xing1', 'star', ?, 1, ?)`,
        )
        .bind(id, hanzi, hanzi, `sao ${i}`, id),
    ),
    env.DB.prepare("INSERT OR IGNORE INTO units (id, code, level, order_no, title, topic) VALUES (?, 'WT-U1', 1, 1, 'Unit thử', 'test')").bind(UNIT_ID),
    ...WORDS.map(([id], i) =>
      env.DB.prepare("INSERT OR IGNORE INTO unit_items (unit_id, item_type, item_id, order_no) VALUES (?, 'word', ?, ?)").bind(UNIT_ID, id, i + 1),
    ),
  ]);
});

async function onboard(userId: number) {
  const path = {
    version: 1,
    units: [{ unitId: UNIT_ID, code: "WT-U1", level: 1, title: "Unit thử", kind: "main", newWords: WORDS.length, grammar: 0 }],
    skillWeights: { vocab: 1, listening: 1, grammar: 1, reading: 1 },
    quota: { required: null, used: 3, cap: 12, warning: null },
    totalNewWords: WORDS.length,
    estFinishDate: null,
  };
  await env.DB.batch([
    env.DB
      .prepare(
        `INSERT INTO learning_paths (user_id, start_level, target_level, daily_new_quota, daily_minutes, path_json, version)
         VALUES (?, 1, 3, 3, 10, ?, 1)`,
      )
      .bind(userId, JSON.stringify(path)),
    env.DB
      .prepare("INSERT INTO user_progress (user_id, current_path_id, placement_done) VALUES (?, (SELECT id FROM learning_paths WHERE user_id = ?), 1)")
      .bind(userId, userId),
  ]);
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
      const q = parseReorder((await getQuestion(env.DB, item.sentenceId))!)!;
      return { type: "reorder", sentenceId: item.sentenceId, tokens: reorderTokens(q), sessionId };
    }
    case "fill_blank": {
      const q = await getQuestion(env.DB, item.questionId);
      return { type: "fill_blank", questionId: item.questionId, chosenId: q!.target_item_id!, sessionId };
    }
    default:
      throw new Error(`Bài thử không có dạng ${item.type}`);
  }
}

async function createCode(cookie: string) {
  const res = await call("POST", "/api/watch/code", {}, cookie);
  expect(res.status).toBe(200);
  return watchCodeCreatedSchema.parse(await res.json()).code;
}

describe("mã theo dõi", () => {
  it("dạng XXXX-XXXX-XXXX, không có I O 0 1; gõ thường / bỏ gạch vẫn khớp", () => {
    const code = newWatchCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(normalizeWatchCode(` ${code.toLowerCase().replaceAll("-", " ")} `)).toBe(code.replaceAll("-", ""));
  });

  it("cần đăng nhập; tạo / tạo lại / thu hồi; server chỉ giữ hash", async () => {
    expect((await call("GET", "/api/watch/code")).status).toBe(401);
    expect((await call("POST", "/api/watch/code", {})).status).toBe(401);
    const { cookie, userId } = await register();
    const s0 = watchCodeStatusSchema.parse(await (await call("GET", "/api/watch/code", undefined, cookie)).json());
    expect(s0).toEqual({ exists: false, createdAt: null });

    const code = await createCode(cookie);
    const s1 = watchCodeStatusSchema.parse(await (await call("GET", "/api/watch/code", undefined, cookie)).json());
    expect(s1.exists).toBe(true);
    const row = await env.DB.prepare("SELECT watch_code_hash FROM users WHERE id = ?").bind(userId).first<{ watch_code_hash: string }>();
    expect(row!.watch_code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.watch_code_hash).not.toContain(code);

    const revoked = await call("POST", "/api/watch/code/revoke", {}, cookie);
    expect(watchCodeStatusSchema.parse(await revoked.json())).toEqual({ exists: false, createdAt: null });
  });
});

describe("POST /api/watch/status", () => {
  it("sai tài khoản / sai mã / chưa có mã / mã cũ đều 401 cùng lỗi; không cần cookie", async () => {
    const { cookie, username } = await register();
    expect((await call("POST", "/api/watch/status", { account: username, code: "AAAA-AAAA-AAAA" })).status).toBe(401);
    const old = await createCode(cookie);
    const code = await createCode(cookie); // tạo lại: mã cũ hết hiệu lực
    const bad = await call("POST", "/api/watch/status", { account: username, code: old });
    expect(bad.status).toBe(401);
    expect(await bad.json()).toMatchObject({ error: "invalid_credentials" });
    const nobody = await call("POST", "/api/watch/status", { account: "khongco", code });
    expect(await nobody.json()).toMatchObject({ error: "invalid_credentials" });
    expect((await call("POST", "/api/watch/status", { account: `${username}@example.com`, code })).status).toBe(200);
    expect((await call("POST", "/api/watch/status", { account: username.toUpperCase(), code: code.toLowerCase() })).status).toBe(200);
  });

  it("sai quá 10 lần / tài khoản thì khoá 15 phút, kể cả mã đúng", async () => {
    const { cookie, username } = await register();
    const code = await createCode(cookie);
    for (let i = 0; i < 10; i++) {
      expect((await call("POST", "/api/watch/status", { account: username, code: "BBBB-BBBB-BBBB" })).status).toBe(401);
    }
    expect((await call("POST", "/api/watch/status", { account: username, code })).status).toBe(429);
  });

  it("chưa xong onboarding: today = null", async () => {
    const { cookie, username } = await register();
    const code = await createCode(cookie);
    const s = watchStatusSchema.parse(await (await call("POST", "/api/watch/status", { account: username, code })).json());
    expect(s).toMatchObject({ username, today: null, streak: 0, missed: 0, inactiveAlertDays: 7 });
    expect(s.displayName).toMatch(/^Học viên/);
  });

  it("theo dõi tiến độ bài hôm nay tới khi hoàn thành", async () => {
    const { cookie, userId, username } = await register();
    await onboard(userId);
    const code = await createCode(cookie);
    const read = async () =>
      watchStatusSchema.parse(await (await call("POST", "/api/watch/status", { account: username, code })).json());

    const before = await read();
    expect(before.today).toMatchObject({ completed: false, done: 0, completedAt: null });
    expect(before.today!.remaining).toBe(before.today!.total);
    expect(before.today!.total).toBeGreaterThan(0);
    expect(before.missed).toBe(1); // hôm nay chưa xong

    const t = todayResponseSchema.parse(await (await call("GET", "/api/today", undefined, cookie)).json());
    for (const item of t.items) {
      expect((await call("POST", "/api/practice/attempts", await answerFor(item, t.session.id), cookie)).status).toBe(200);
    }
    const after = await read();
    expect(after.today).toMatchObject({ completed: true, remaining: 0, correct: after.today!.total });
    expect(after.today!.newWords).toBeGreaterThan(0);
    expect(after.today!.completedAt).not.toBeNull();
    expect(after).toMatchObject({ streak: 1, missed: 0 });
  });
});
