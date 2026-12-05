import { env } from "cloudflare:test";
import { notificationStatusSchema, todayResponseSchema, type PracticeItem } from "@cl/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { appLink, newTopic } from "../src/routes/notifications";
import { NtfyApi, NtfyNotifier, type Notifier, type NotifyMessage, type SendResult } from "../src/services/notifier";
import { completedMessage, reminderMessage, runEveningReminder, sendOnce, todayVN } from "../src/services/notify";
import { getQuestion, parseReorder, reorderTokens } from "../src/services/question-bank";

let seq = 0;

async function call(method: string, path: string, body?: unknown, cookie?: string) {
  const h: Record<string, string> = { "cf-connecting-ip": `10.9.0.${++seq % 250}` };
  if (body !== undefined) h["content-type"] = "application/json";
  if (cookie) h.cookie = cookie;
  return app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }, env);
}

async function register(): Promise<{ cookie: string; userId: number }> {
  seq += 1;
  const username = `nt${seq}`;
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

async function status(cookie: string) {
  const res = await call("GET", "/api/notifications", undefined, cookie);
  expect(res.status).toBe(200);
  return notificationStatusSchema.parse(await res.json());
}

async function enable(cookie: string, rotate?: boolean) {
  const res = await call("POST", "/api/notifications/enable", rotate === undefined ? {} : { rotate }, cookie);
  expect(res.status).toBe(200);
  return notificationStatusSchema.parse(await res.json());
}

/** Notifier giả: ghi lại tin đã gửi. */
class FakeNotifier implements Notifier {
  readonly channel = "ntfy" as const;
  sent: { userId: number; message: NotifyMessage }[] = [];
  constructor(private result: SendResult = { status: "sent" }) {}
  async send(userId: number, message: NotifyMessage) {
    this.sent.push({ userId, message });
    return this.result;
  }
}

// ---------- ntfy API: thử lại ----------

function fakeFetch(responses: (Response | Error)[]) {
  const calls: { url: string; headers: Record<string, string>; body: any }[] = [];
  const fetcher = async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    const r = responses.shift();
    if (!r) throw new Error("hết response giả");
    if (r instanceof Error) throw r;
    return r;
  };
  return { fetcher, calls };
}
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

describe("NtfyApi.publish", () => {
  const msg: NotifyMessage = {
    title: "Nhắc bài",
    body: "Còn 3 câu",
    tags: ["books"],
    click: "https://hoc.example/",
    buttons: [{ text: "Vào học", url: "https://hoc.example/" }],
  };

  it("publish JSON lên gốc server, có tag / click / nút view", async () => {
    const { fetcher, calls } = fakeFetch([json(200, { id: "x" })]);
    expect(await new NtfyApi("https://ntfy.example/", null, fetcher).publish("hsk-abc", msg)).toEqual({ status: "sent" });
    expect(calls[0]!.url).toBe("https://ntfy.example/");
    expect(calls[0]!.headers.authorization).toBeUndefined();
    expect(calls[0]!.body).toEqual({
      topic: "hsk-abc",
      title: "Nhắc bài",
      message: "Còn 3 câu",
      tags: ["books"],
      click: "https://hoc.example/",
      actions: [{ action: "view", label: "Vào học", url: "https://hoc.example/", clear: true }],
    });
  });

  it("có token thì gửi Bearer, lỗi không chứa token", async () => {
    const { fetcher, calls } = fakeFetch([json(403, { error: "forbidden" })]);
    const r = await new NtfyApi("https://ntfy.example", "TK_SECRET", fetcher).publish("t", msg);
    expect(calls[0]!.headers.authorization).toBe("Bearer TK_SECRET");
    expect(r).toEqual({ status: "failed", error: "HTTP 403: forbidden" });
    expect(calls.length).toBe(1);
  });

  it("429: chờ Retry-After rồi thử lại", async () => {
    const waits: number[] = [];
    const { fetcher, calls } = fakeFetch([json(429, { error: "limit" }, { "retry-after": "3" }), json(200, {})]);
    const r = await new NtfyApi("https://n", null, fetcher, async (ms) => void waits.push(ms)).publish("t", msg);
    expect(r.status).toBe("sent");
    expect(waits).toEqual([3000]);
    expect(calls.length).toBe(2);
  });

  it("lỗi mạng / 5xx: thử lại tối đa 2 lần", async () => {
    const ok = fakeFetch([new Error("down"), json(502, {}), json(200, {})]);
    expect((await new NtfyApi("https://n", null, ok.fetcher).publish("t", msg)).status).toBe("sent");
    const bad = fakeFetch([json(500, {}), json(500, {}), json(500, { error: "boom" })]);
    expect(await new NtfyApi("https://n", null, bad.fetcher).publish("t", msg)).toEqual({ status: "failed", error: "HTTP 500: boom" });
    expect(bad.calls.length).toBe(3);
  });

  it("NtfyNotifier: chưa bật thì không gửi", async () => {
    const { userId } = await register();
    const { fetcher, calls } = fakeFetch([json(200, {})]);
    const n = new NtfyNotifier(env.DB, new NtfyApi("https://n", null, fetcher));
    expect((await n.send(userId, msg)).status).toBe("disabled");
    await env.DB.prepare("UPDATE users SET ntfy_topic = 'hsk-x' WHERE id = ?").bind(userId).run();
    expect((await n.send(userId, msg)).status).toBe("sent");
    expect(calls.map((c) => c.body.topic)).toEqual(["hsk-x"]);
  });
});

// ---------- Bật / tắt thông báo ----------

describe("API /api/notifications", () => {
  it("topic ngẫu nhiên hợp lệ; deep link app", () => {
    const t = newTopic();
    expect(t).toMatch(/^hsk-[A-Za-z0-9_-]{24}$/);
    expect(newTopic()).not.toBe(t);
    expect(appLink("https://ntfy.sh", "hsk-a")).toBe("ntfy://ntfy.sh/hsk-a");
    expect(appLink("http://192.168.1.5:8080", "hsk-a")).toBe("ntfy://192.168.1.5:8080/hsk-a?secure=false");
  });

  it("bật → có topic; bật lại giữ topic; rotate đổi topic; tắt xoá topic", async () => {
    const { cookie } = await register();
    expect((await call("GET", "/api/notifications")).status).toBe(401);
    const s0 = await status(cookie);
    expect(s0).toMatchObject({ enabled: false, server: "https://ntfy.sh", topic: null, notifyReminder: true, notifyCompleted: true });

    const s1 = await enable(cookie);
    expect(s1.enabled).toBe(true);
    expect(s1.topic).toMatch(/^hsk-/);
    expect(s1.subscribeUrl).toBe(`https://ntfy.sh/${s1.topic}`);
    expect(s1.appLink).toBe(`ntfy://ntfy.sh/${s1.topic}`);
    expect((await enable(cookie)).topic).toBe(s1.topic);
    const s2 = await enable(cookie, true);
    expect(s2.topic).not.toBe(s1.topic);

    const me = await (await call("GET", "/api/auth/me", undefined, cookie)).json<{ user: { notificationsEnabled: boolean } }>();
    expect(me.user.notificationsEnabled).toBe(true);

    const off = notificationStatusSchema.parse(await (await call("POST", "/api/notifications/disable", {}, cookie)).json());
    expect(off).toMatchObject({ enabled: false, topic: null });
  });

  it("gửi tin thử: chưa bật → 409; bật → 200 (console); giới hạn số lần", async () => {
    const { cookie } = await register();
    expect((await call("POST", "/api/notifications/test", {}, cookie)).status).toBe(409);
    await enable(cookie);
    for (let i = 0; i < 4; i++) expect((await call("POST", "/api/notifications/test", {}, cookie)).status).toBe(200);
    expect((await call("POST", "/api/notifications/test", {}, cookie)).status).toBe(429);
  });

  it("công tắc bật / tắt từng loại tin", async () => {
    const { cookie } = await register();
    const res = await call("POST", "/api/notifications/settings", { notifyReminder: false }, cookie);
    expect(notificationStatusSchema.parse(await res.json())).toMatchObject({ notifyReminder: false, notifyCompleted: true });
    expect((await call("POST", "/api/notifications/settings", {}, cookie)).status).toBe(400);
  });

  it("báo sự cố khi lần gửi gần nhất bị lỗi; gửi được sau đó thì hết", async () => {
    const { cookie, userId } = await register();
    await enable(cookie);
    expect((await status(cookie)).issue).toBeNull();
    await env.DB.prepare(
      "INSERT INTO notification_log (user_id, date, type, channel, status, error) VALUES (?, '2026-01-01', 'reminder', 'ntfy', 'failed', 'HTTP 500')",
    ).bind(userId).run();
    expect((await status(cookie)).issue).toMatchObject({ error: "HTTP 500" });
    await env.DB.prepare(
      "INSERT INTO notification_log (user_id, date, type, channel, status) VALUES (?, '2026-01-01', 'completed', 'ntfy', 'sent')",
    ).bind(userId).run();
    expect((await status(cookie)).issue).toBeNull();
  });
});

// ---------- Nhắc bài 20:00 + tin hoàn thành ----------

const WORDS = Array.from({ length: 8 }, (_, i) => [9700 + i, `月${i}`] as const);
const UNIT_ID = 9800;

async function onboard(userId: number) {
  const path = {
    version: 1,
    units: [{ unitId: UNIT_ID, code: "NT-U1", level: 1, title: "Unit thử", kind: "main", newWords: WORDS.length, grammar: 0 }],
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
           VALUES (?, ?, ?, 'yuè', 'yue4', 'moon', ?, 1, ?)`,
        )
        .bind(id, hanzi, hanzi, `trăng ${i}`, id),
    ),
    env.DB.prepare("INSERT OR IGNORE INTO units (id, code, level, order_no, title, topic) VALUES (?, 'NT-U1', 1, 1, 'Unit thử', 'test')").bind(UNIT_ID),
    ...WORDS.map(([id], i) =>
      env.DB.prepare("INSERT OR IGNORE INTO unit_items (unit_id, item_type, item_id, order_no) VALUES (?, 'word', ?, ?)").bind(UNIT_ID, id, i + 1),
    ),
  ]);
});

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

describe("sự kiện gửi tin", () => {
  it("nhắc bài: chỉ người đã bật thông báo + bật nhắc + chưa xong; chạy lại không gửi trùng", async () => {
    const a = await register();
    const off = await register();
    const disabled = await register();
    for (const u of [a, off, disabled]) await onboard(u.userId);
    await env.DB.prepare("UPDATE users SET ntfy_topic = 'hsk-' || id WHERE id IN (?, ?)").bind(a.userId, off.userId).run();
    await env.DB.prepare("UPDATE users SET notify_reminder = 0 WHERE id = ?").bind(off.userId).run();

    const n = new FakeNotifier();
    await runEveningReminder(env.DB, n, "https://hoc.example");
    const mine = n.sent.filter((s) => [a.userId, off.userId, disabled.userId].includes(s.userId));
    expect(mine.map((s) => s.userId)).toEqual([a.userId]);
    expect(mine[0]!.message.title).toBe("Nhắc bài hôm nay");
    expect(mine[0]!.message.body).toMatch(/^Hôm nay bạn còn \d+ câu chưa làm\.$/);
    expect(mine[0]!.message.click).toBe("https://hoc.example/");
    expect(mine[0]!.message.buttons).toEqual([{ text: "Vào học ngay", url: "https://hoc.example/" }]);

    const n2 = new FakeNotifier();
    await runEveningReminder(env.DB, n2, null);
    expect(n2.sent.some((s) => s.userId === a.userId)).toBe(false);
    const log = await env.DB.prepare("SELECT status, channel FROM notification_log WHERE user_id = ? AND type = 'reminder'")
      .bind(a.userId)
      .all<{ status: string; channel: string }>();
    expect(log.results).toEqual([{ status: "sent", channel: "ntfy" }]);
  });

  it("sendOnce: lỗi được ghi lại; chưa bật thì không giữ chỗ", async () => {
    const { userId } = await register();
    const date = todayVN(new Date());
    const msg = { title: "x", body: "y" };
    expect((await sendOnce(env.DB, new FakeNotifier({ status: "disabled" }), userId, date, "reminder", msg)).status).toBe("disabled");
    const fail = await sendOnce(env.DB, new FakeNotifier({ status: "failed", error: "HTTP 500" }), userId, date, "reminder", msg);
    expect(fail.status).toBe("failed");
    const row = await env.DB.prepare("SELECT status, error FROM notification_log WHERE user_id = ?").bind(userId).first();
    expect(row).toEqual({ status: "failed", error: "HTTP 500" });
    expect((await sendOnce(env.DB, new FakeNotifier(), userId, date, "reminder", msg)).status).toBe("duplicate");
  });

  it("làm xong bài hôm nay → ghi tin hoàn thành (NOTIFIER=console), không gửi trùng; đã xong thì không nhắc", async () => {
    const { cookie, userId } = await register();
    await onboard(userId);
    await enable(cookie);

    const t = todayResponseSchema.parse(await (await call("GET", "/api/today", undefined, cookie)).json());
    for (const item of t.items) {
      const res = await call("POST", "/api/practice/attempts", await answerFor(item, t.session.id), cookie);
      expect(res.status).toBe(200);
    }
    const log = await env.DB.prepare("SELECT type, status, channel FROM notification_log WHERE user_id = ?").bind(userId).all();
    expect(log.results).toEqual([{ type: "completed", status: "sent", channel: "console" }]);

    const n = new FakeNotifier();
    await runEveningReminder(env.DB, n, null);
    expect(n.sent.some((s) => s.userId === userId)).toBe(false);
  });

  it("nội dung tin", () => {
    expect(completedMessage({ correct: 32, total: 40, newWords: 8, streak: 12 }, "https://hoc.example")).toEqual({
      title: "Xong bài hôm nay!",
      body: "Đúng 32/40 · +8 từ mới · chuỗi 12 ngày 🔥",
      tags: ["tada"],
      click: "https://hoc.example/path",
    });
    expect(completedMessage({ correct: 5, total: 5, newWords: 0, streak: 0 }, null).body).toBe("Đúng 5/5");
    expect(reminderMessage({ remaining: 18, done: 22, total: 40 }, null)).toMatchObject({
      body: "Hôm nay bạn còn 18 câu chưa làm (đã qua 22/40).",
      click: undefined,
      buttons: undefined,
    });
  });
});
