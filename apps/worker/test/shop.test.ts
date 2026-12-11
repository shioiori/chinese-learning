import { env } from "cloudflare:test";
import { adminOrdersResponseSchema, attemptResponseSchema, buyResponseSchema, shopResponseSchema } from "@cl/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";

let seq = 0;

async function call(method: string, path: string, body?: unknown, cookie?: string) {
  const h: Record<string, string> = { "cf-connecting-ip": `10.31.0.${++seq % 250}` };
  if (body !== undefined) h["content-type"] = "application/json";
  if (cookie) h.cookie = cookie;
  return app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }, env);
}

async function register(): Promise<{ cookie: string; userId: number }> {
  seq += 1;
  const username = `shop${seq}`;
  const res = await call("POST", "/api/auth/register", {
    displayName: `Người ${seq}`,
    username,
    email: `${username}@example.com`,
    password: "matkhau123",
  });
  expect(res.status).toBe(201);
  const m = (res.headers.get("set-cookie") ?? "").match(/cl_session=([^;]*)/);
  const row = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(username).first<{ id: number }>();
  return { cookie: `cl_session=${m![1]}`, userId: row!.id };
}

const WORDS = [
  [9101, "爱", 1],
  [9102, "八", 2],
] as const;

beforeAll(async () => {
  await env.DB.batch(
    WORDS.map(([id, hanzi, freq]) =>
      env.DB.prepare(
        `INSERT OR IGNORE INTO words (id, hanzi, traditional, pinyin, pinyin_numbered, meaning_en, meaning_vi, hsk_level, frequency)
         VALUES (?, ?, ?, 'x', 'x', 'en', 'vi', 1, ?)`,
      ).bind(id, `${hanzi}${id}`, hanzi, freq),
    ),
  );
});

async function attempt(cookie: string, body: unknown) {
  const res = await call("POST", "/api/practice/attempts", body, cookie);
  expect(res.status).toBe(200);
  return attemptResponseSchema.parse(await res.json());
}

async function shop(cookie: string) {
  const res = await call("GET", "/api/shop", undefined, cookie);
  expect(res.status).toBe(200);
  return shopResponseSchema.parse(await res.json());
}

/** Cộng xu thẳng vào DB (như đã luyện tập nhiều lượt). */
async function grant(userId: number, coins: number) {
  await env.DB.prepare(
    "INSERT INTO attempts (user_id, exercise_type, item_type, item_id, correct, coins) VALUES (?, 'mcq', 'word', 9101, 1, ?)",
  )
    .bind(userId, coins)
    .run();
}

describe("xu khi luyện tập", () => {
  it("đúng +1, sai 0; flashcard Được +5 / Dễ +10, mỗi từ 1 lần / ngày", async () => {
    const u = await register();
    expect((await attempt(u.cookie, { type: "mcq", wordId: 9101, direction: "hanzi_to_meaning", chosenId: 9101 })).coins).toEqual({ earned: 1, balance: 1 });
    expect((await attempt(u.cookie, { type: "mcq", wordId: 9101, direction: "hanzi_to_meaning", chosenId: 9102 })).coins).toEqual({ earned: 0, balance: 1 });
    expect((await attempt(u.cookie, { type: "listening", wordId: 9102, chosenId: 9102 })).coins?.earned).toBe(1);
    expect((await attempt(u.cookie, { type: "flashcard", wordId: 9102, rating: 1 })).coins?.earned).toBe(0);
    expect((await attempt(u.cookie, { type: "flashcard", wordId: 9102, rating: 2 })).coins?.earned).toBe(0);
    expect((await attempt(u.cookie, { type: "flashcard", wordId: 9102, rating: 3 })).coins?.earned).toBe(5);
    // Cùng từ, cùng ngày: không được thêm.
    expect((await attempt(u.cookie, { type: "flashcard", wordId: 9102, rating: 4 })).coins?.earned).toBe(0);
    const r = await attempt(u.cookie, { type: "flashcard", wordId: 9101, rating: 4 });
    expect(r.coins).toEqual({ earned: 10, balance: 17 });
    const s = await shop(u.cookie);
    expect(s).toMatchObject({ balance: 17, earnedTotal: 17, earnedToday: 17 });
    expect(s.items.map((i) => [i.code, i.price])).toEqual([
      ["milk_tea", 3000],
      ["milk_tea_large", 5000],
      ["shopping", 10000],
    ]);
  });

  it("câu trả lời trong bài hằng ngày không cho xu", async () => {
    const u = await register();
    const sess = await env.DB.prepare(
      "INSERT INTO daily_sessions (user_id, date, status, plan_json) VALUES (?, '2026-01-01', 'in_progress', ?) RETURNING id",
    )
      .bind(u.userId, JSON.stringify({ items: [{ type: "mcq", id: 9101 }] }))
      .first<{ id: number }>();
    const r = await attempt(u.cookie, { type: "mcq", wordId: 9101, direction: "hanzi_to_meaning", chosenId: 9101, sessionId: sess!.id });
    expect(r.coins).toBeUndefined();
    expect((await shop(u.cookie)).balance).toBe(0);
  });
});

describe("cửa hàng", () => {
  it("thiếu xu thì không mua được; đủ thì trừ xu, đơn chờ trao", async () => {
    const u = await register();
    await grant(u.userId, 2999);
    const no = await call("POST", "/api/shop/buy", { itemCode: "milk_tea" }, u.cookie);
    expect(no.status).toBe(409);
    expect((await call("POST", "/api/shop/buy", { itemCode: "free_car" }, u.cookie)).status).toBe(400);

    await grant(u.userId, 1);
    const ok = await call("POST", "/api/shop/buy", { itemCode: "milk_tea" }, u.cookie);
    expect(ok.status).toBe(200);
    const b = buyResponseSchema.parse(await ok.json());
    expect(b.balance).toBe(0);
    expect(b.order).toMatchObject({ itemCode: "milk_tea", itemName: "Voucher trà sữa", price: 3000, status: "pending" });
    const s = await shop(u.cookie);
    expect(s.balance).toBe(0);
    expect(s.earnedTotal).toBe(3000);
    expect(s.orders).toHaveLength(1);
  });

  it("bấm mua hai lần cùng lúc không làm âm xu", async () => {
    const u = await register();
    await grant(u.userId, 5000);
    const rs = await Promise.all([1, 2, 3].map(() => call("POST", "/api/shop/buy", { itemCode: "milk_tea" }, u.cookie)));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await shop(u.cookie)).balance).toBe(2000);
  });

  it("admin xem đơn, đánh dấu đã trao; huỷ thì hoàn xu", async () => {
    const admin = await register();
    await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?").bind(admin.userId).run();
    const u = await register();
    await grant(u.userId, 8000);
    const o1 = buyResponseSchema.parse(await (await call("POST", "/api/shop/buy", { itemCode: "milk_tea" }, u.cookie)).json()).order;
    const o2 = buyResponseSchema.parse(await (await call("POST", "/api/shop/buy", { itemCode: "milk_tea_large" }, u.cookie)).json()).order;
    expect((await shop(u.cookie)).balance).toBe(0);

    expect((await call("GET", "/api/admin/orders", undefined, u.cookie)).status).toBe(403);
    expect((await call("POST", `/api/admin/orders/${o1.id}/deliver`, {}, u.cookie)).status).toBe(403);
    const list = adminOrdersResponseSchema.parse(await (await call("GET", "/api/admin/orders", undefined, admin.cookie)).json());
    const mine = list.orders.filter((o) => o.user.id === u.userId);
    expect(mine.map((o) => o.id).sort()).toEqual([o1.id, o2.id].sort());

    expect((await call("POST", `/api/admin/orders/${o1.id}/deliver`, {}, admin.cookie)).status).toBe(200);
    expect((await call("POST", `/api/admin/orders/${o1.id}/cancel`, {}, admin.cookie)).status).toBe(409);
    expect((await call("POST", `/api/admin/orders/${o2.id}/cancel`, {}, admin.cookie)).status).toBe(200);

    const s = await shop(u.cookie);
    expect(s.balance).toBe(5000);
    expect(Object.fromEntries(s.orders.map((o) => [o.id, o.status]))).toEqual({ [o1.id]: "delivered", [o2.id]: "cancelled" });
    expect((await call("POST", "/api/shop/buy", { itemCode: "milk_tea" }, admin.cookie)).status).toBe(403);
  });
});

describe("xu khi nộp bài kiểm tra", () => {
  it("số câu × 5 xu, chỉ một lần, bỏ bài thì không có", async () => {
    const u = await register();
    const q = { section: "vocab", type: "mcq", level: 1, question: "?", options: [{ id: 1, label: "a" }], answerId: 1, explain: "" };
    const plan = (n: number) => JSON.stringify({ version: 1, questions: Array.from({ length: n }, () => q) });
    const mk = async (n: number) =>
      (await env.DB.prepare("INSERT INTO assessments (user_id, kind, unit_id, level, status, plan_json, total) VALUES (?, 'skip', NULL, 1, 'in_progress', ?, ?) RETURNING id")
        .bind(u.userId, plan(n), n)
        .first<{ id: number }>())!.id;

    const a = await mk(20);
    const r1 = await call("POST", `/api/assessments/${a}/finish`, {}, u.cookie);
    expect(r1.status).toBe(200);
    expect(((await r1.json()) as { coins: number }).coins).toBe(100);
    // Nộp lại không cộng thêm.
    await call("POST", `/api/assessments/${a}/finish`, {}, u.cookie);
    const s = await shop(u.cookie);
    expect(s).toMatchObject({ balance: 100, earnedTotal: 100, earnedToday: 100 });

    const b = await mk(10);
    expect((await call("POST", `/api/assessments/${b}/abandon`, {}, u.cookie)).status).toBe(200);
    expect((await shop(u.cookie)).balance).toBe(100);
  });
});
