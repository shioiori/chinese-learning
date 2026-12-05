import { env } from "cloudflare:test";
import { telegramLinkResponseSchema, telegramStatusSchema, todayResponseSchema, type PracticeItem } from "@cl/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { TelegramApi, TelegramNotifier, type Notifier, type NotifyMessage, type SendResult } from "../src/services/notifier";
import { completedMessage, runEveningReminder, sendOnce, todayVN } from "../src/services/notify";
import { getQuestion, parseReorder, reorderTokens } from "../src/services/question-bank";
import { parseStart } from "../src/routes/webhook-telegram";

const SECRET = "test-webhook-secret"; // khớp vitest.config.ts
let seq = 0;

async function call(method: string, path: string, body?: unknown, cookie?: string, headers: Record<string, string> = {}) {
  const h: Record<string, string> = { "cf-connecting-ip": `10.9.0.${++seq % 250}`, ...headers };
  if (body !== undefined) h["content-type"] = "application/json";
  if (cookie) h.cookie = cookie;
  return app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }, env);
}

async function register(): Promise<{ cookie: string; userId: number }> {
  seq += 1;
  const username = `tg${seq}`;
  const res = await call("POST", "/api/auth/register", {
    displayName: "Học <viên>",
    username,
    email: `${username}@example.com`,
    password: "matkhau123",
  });
  expect(res.status).toBe(201);
  const m = (res.headers.get("set-cookie") ?? "").match(/cl_session=([^;]*)/);
  const row = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(username).first<{ id: number }>();
  return { cookie: `cl_session=${m![1]}`, userId: row!.id };
}

const webhook = (text: string, chatId: number | string, secret: string | null = SECRET, type = "private") =>
  call(
    "POST",
    "/webhook/telegram",
    { update_id: 1, message: { message_id: 1, text, chat: { id: chatId, type } } },
    undefined,
    secret === null ? {} : { "x-telegram-bot-api-secret-token": secret },
  );

const chatOf = async (userId: number) =>
  (await env.DB.prepare("SELECT telegram_chat_id FROM users WHERE id = ?").bind(userId).first<{ telegram_chat_id: string | null }>())!
    .telegram_chat_id;

async function status(cookie: string) {
  const res = await call("GET", "/api/telegram", undefined, cookie);
  expect(res.status).toBe(200);
  return telegramStatusSchema.parse(await res.json());
}

async function linkCode(cookie: string): Promise<string> {
  const res = await call("POST", "/api/telegram/link", {}, cookie);
  expect(res.status).toBe(200);
  const { url } = telegramLinkResponseSchema.parse(await res.json());
  expect(url).toMatch(/^https:\/\/t\.me\/hsk_test_bot\?start=[A-Za-z0-9_-]{32}$/);
  return new URL(url).searchParams.get("start")!;
}

/** Notifier giả: ghi lại tin đã gửi. */
class FakeNotifier implements Notifier {
  readonly channel = "telegram" as const;
  sent: { userId: number; message: NotifyMessage }[] = [];
  constructor(private result: SendResult = { status: "sent" }) {}
  async send(userId: number, message: NotifyMessage) {
    this.sent.push({ userId, message });
    return this.result;
  }
  async reply() {
    return { status: "sent" } as const;
  }
}

// ---------- Telegram API: thử lại ----------

function fakeFetch(responses: (Response | Error)[]) {
  const calls: { url: string; body: any }[] = [];
  const fetcher = async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    const r = responses.shift();
    if (!r) throw new Error("hết response giả");
    if (r instanceof Error) throw r;
    return r;
  };
  return { fetcher, calls };
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe("TelegramApi.sendMessage", () => {
  const msg: NotifyMessage = { html: "<b>Chào</b>", buttons: [{ text: "Vào học", url: "https://x.example/" }] };

  it("gửi HTML + nút inline", async () => {
    const { fetcher, calls } = fakeFetch([json(200, { ok: true })]);
    expect(await new TelegramApi("TOKEN", fetcher).sendMessage("42", msg)).toEqual({ status: "sent" });
    expect(calls[0]!.url).toBe("https://api.telegram.org/botTOKEN/sendMessage");
    expect(calls[0]!.body).toMatchObject({
      chat_id: "42",
      text: "<b>Chào</b>",
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: [[{ text: "Vào học", url: "https://x.example/" }]] },
    });
  });

  it("429: chờ đúng retry_after rồi thử lại", async () => {
    const waits: number[] = [];
    const { fetcher, calls } = fakeFetch([json(429, { ok: false, parameters: { retry_after: 3 } }), json(200, { ok: true })]);
    const r = await new TelegramApi("T", fetcher, async (ms) => void waits.push(ms)).sendMessage("1", msg);
    expect(r.status).toBe("sent");
    expect(waits).toEqual([3000]);
    expect(calls.length).toBe(2);
  });

  it("lỗi mạng / 5xx: thử lại tối đa 2 lần", async () => {
    const ok = fakeFetch([new Error("down"), json(502, {}), json(200, { ok: true })]);
    expect((await new TelegramApi("T", ok.fetcher).sendMessage("1", msg)).status).toBe("sent");
    const bad = fakeFetch([json(500, {}), json(500, {}), json(500, { ok: false, description: "Internal" })]);
    const r = await new TelegramApi("T", bad.fetcher).sendMessage("1", msg);
    expect(r).toEqual({ status: "failed", error: "HTTP 500: Internal" });
    expect(bad.calls.length).toBe(3);
  });

  it("403 (bị chặn) và 400: không thử lại, lỗi không chứa token", async () => {
    const blocked = fakeFetch([json(403, { ok: false, description: "Forbidden: bot was blocked by the user" })]);
    const r = await new TelegramApi("SECRET_TOKEN", blocked.fetcher).sendMessage("1", msg);
    expect(r.status).toBe("blocked");
    expect(JSON.stringify(r)).not.toContain("SECRET_TOKEN");
    const bad = fakeFetch([json(400, { ok: false, description: "Bad Request" })]);
    expect((await new TelegramApi("T", bad.fetcher).sendMessage("1", msg)).status).toBe("failed");
    expect(bad.calls.length).toBe(1);
  });

  it("TelegramNotifier: bị chặn thì tự ngắt liên kết", async () => {
    const { userId } = await register();
    await env.DB.prepare("UPDATE users SET telegram_chat_id = '777' WHERE id = ?").bind(userId).run();
    const { fetcher } = fakeFetch([json(403, { ok: false, description: "Forbidden" })]);
    const n = new TelegramNotifier(env.DB, new TelegramApi("T", fetcher));
    expect((await n.send(userId, msg)).status).toBe("blocked");
    expect(await chatOf(userId)).toBeNull();
    expect((await n.send(userId, msg)).status).toBe("not_linked");
  });
});

// ---------- Liên kết tài khoản ----------

describe("liên kết Telegram", () => {
  it("parseStart", () => {
    expect(parseStart("/start abc_D-1")).toBe("abc_D-1");
    expect(parseStart("/start@hsk_test_bot abc")).toBe("abc");
    expect(parseStart("/start")).toBe("");
    expect(parseStart("/help")).toBeNull();
    expect(parseStart("/start a b")).toBeNull();
  });

  it("deep link → /start <mã> → đã kết nối; mã dùng một lần", async () => {
    const { cookie, userId } = await register();
    expect((await call("GET", "/api/telegram")).status).toBe(401);
    const s0 = await status(cookie);
    expect(s0).toMatchObject({ botConfigured: true, botUsername: "hsk_test_bot", linked: false, notifyReminder: true, notifyCompleted: true });

    const code = await linkCode(cookie);
    // Sai / thiếu secret header: 401, không liên kết.
    expect((await webhook(`/start ${code}`, 1001, "sai")).status).toBe(401);
    expect((await webhook(`/start ${code}`, 1001, null)).status).toBe(401);
    // Nhóm chat: bỏ qua.
    expect((await webhook(`/start ${code}`, -5, SECRET, "group")).status).toBe(200);
    expect(await chatOf(userId)).toBeNull();

    expect((await webhook(`/start ${code}`, 1001)).status).toBe(200);
    expect(await chatOf(userId)).toBe("1001");
    expect((await status(cookie)).linked).toBe(true);
    const me = await (await call("GET", "/api/auth/me", undefined, cookie)).json<{ user: { telegramLinked: boolean } }>();
    expect(me.user.telegramLinked).toBe(true);

    // Dùng lại mã từ chat khác: không đổi gì.
    expect((await webhook(`/start ${code}`, 2002)).status).toBe(200);
    expect(await chatOf(userId)).toBe("1001");
    // /start không mã, lệnh khác: vẫn 200.
    expect((await webhook("/start", 2002)).status).toBe(200);
    expect((await webhook("xin chào", 2002)).status).toBe(200);

    const after = telegramStatusSchema.parse(await (await call("POST", "/api/telegram/unlink", {}, cookie)).json());
    expect(after.linked).toBe(false);
    expect(await chatOf(userId)).toBeNull();
  });

  it("mã hết hạn bị từ chối; tạo mã mới thì mã cũ mất hiệu lực; một chat chỉ gắn một tài khoản", async () => {
    const a = await register();
    const b = await register();
    const old = await linkCode(a.cookie);
    const fresh = await linkCode(a.cookie);
    await webhook(`/start ${old}`, 3003);
    expect(await chatOf(a.userId)).toBeNull();

    await env.DB.prepare("UPDATE telegram_link_codes SET expires_at = unixepoch() - 1 WHERE user_id = ?").bind(a.userId).run();
    await webhook(`/start ${fresh}`, 3003);
    expect(await chatOf(a.userId)).toBeNull();

    await webhook(`/start ${await linkCode(a.cookie)}`, 3003);
    expect(await chatOf(a.userId)).toBe("3003");
    await webhook(`/start ${await linkCode(b.cookie)}`, 3003);
    expect(await chatOf(b.userId)).toBe("3003");
    expect(await chatOf(a.userId)).toBeNull();
  });

  it("công tắc bật / tắt từng loại tin", async () => {
    const { cookie } = await register();
    const res = await call("POST", "/api/telegram/settings", { notifyReminder: false }, cookie);
    expect(telegramStatusSchema.parse(await res.json())).toMatchObject({ notifyReminder: false, notifyCompleted: true });
    expect((await call("POST", "/api/telegram/settings", {}, cookie)).status).toBe(400);
    expect((await status(cookie)).notifyReminder).toBe(false);
  });

  it("báo sự cố: lần gửi gần nhất lỗi, hoặc bị chặn mà chưa kết nối lại", async () => {
    const { cookie, userId } = await register();
    expect((await status(cookie)).issue).toBeNull();
    await env.DB.prepare(
      "INSERT INTO notification_log (user_id, date, type, channel, status, error) VALUES (?, '2026-01-01', 'reminder', 'telegram', 'blocked', 'HTTP 403')",
    ).bind(userId).run();
    expect((await status(cookie)).issue?.kind).toBe("blocked");
    await env.DB.prepare("UPDATE users SET telegram_chat_id = '9' WHERE id = ?").bind(userId).run();
    expect((await status(cookie)).issue).toBeNull();
    await env.DB.prepare(
      "INSERT INTO notification_log (user_id, date, type, channel, status, error) VALUES (?, '2026-01-01', 'completed', 'telegram', 'failed', 'HTTP 500')",
    ).bind(userId).run();
    expect((await status(cookie)).issue).toMatchObject({ kind: "failed", error: "HTTP 500" });
  });
});

// ---------- Nhắc bài 20:00 + tin hoàn thành ----------

const WORDS = Array.from({ length: 8 }, (_, i) => [9700 + i, `月${i}`] as const);
const UNIT_ID = 9800;

async function onboard(userId: number) {
  const path = {
    version: 1,
    units: [{ unitId: UNIT_ID, code: "TG-U1", level: 1, title: "Unit thử", kind: "main", newWords: WORDS.length, grammar: 0 }],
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
    env.DB.prepare("INSERT OR IGNORE INTO units (id, code, level, order_no, title, topic) VALUES (?, 'TG-U1', 1, 1, 'Unit thử', 'test')").bind(UNIT_ID),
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
  it("nhắc bài: chỉ người đã liên kết + bật nhắc + chưa xong; chạy lại không gửi trùng", async () => {
    const a = await register();
    const off = await register();
    const unlinked = await register();
    for (const u of [a, off, unlinked]) await onboard(u.userId);
    await env.DB.prepare("UPDATE users SET telegram_chat_id = '5' || id WHERE id IN (?, ?)").bind(a.userId, off.userId).run();
    await env.DB.prepare("UPDATE users SET notify_reminder = 0 WHERE id = ?").bind(off.userId).run();

    const n = new FakeNotifier();
    const r1 = await runEveningReminder(env.DB, n, "https://hoc.example");
    const mine = n.sent.filter((s) => [a.userId, off.userId, unlinked.userId].includes(s.userId));
    expect(mine.map((s) => s.userId)).toEqual([a.userId]);
    expect(mine[0]!.message.html).toMatch(/^📚 Hôm nay bạn còn <b>\d+ câu<\/b> chưa làm\.$/);
    expect(mine[0]!.message.buttons).toEqual([{ text: "Vào học ngay", url: "https://hoc.example/" }]);
    expect(r1.sent).toBeGreaterThanOrEqual(1);

    const n2 = new FakeNotifier();
    await runEveningReminder(env.DB, n2, null);
    expect(n2.sent.some((s) => s.userId === a.userId)).toBe(false);
    const log = await env.DB.prepare("SELECT status, channel FROM notification_log WHERE user_id = ? AND type = 'reminder'")
      .bind(a.userId)
      .all<{ status: string; channel: string }>();
    expect(log.results).toEqual([{ status: "sent", channel: "telegram" }]);
  });

  it("sendOnce: lỗi được ghi lại; chưa liên kết thì không giữ chỗ", async () => {
    const { userId } = await register();
    const date = todayVN(new Date());
    const nl = await sendOnce(env.DB, new FakeNotifier({ status: "not_linked" }), userId, date, "reminder", { html: "x" });
    expect(nl.status).toBe("not_linked");
    const fail = await sendOnce(env.DB, new FakeNotifier({ status: "failed", error: "HTTP 500" }), userId, date, "reminder", { html: "x" });
    expect(fail.status).toBe("failed");
    const row = await env.DB.prepare("SELECT status, error FROM notification_log WHERE user_id = ?").bind(userId).first();
    expect(row).toEqual({ status: "failed", error: "HTTP 500" });
    expect((await sendOnce(env.DB, new FakeNotifier(), userId, date, "reminder", { html: "x" })).status).toBe("duplicate");
  });

  it("làm xong bài hôm nay → ghi tin hoàn thành (NOTIFIER=console), không gửi trùng; đã xong thì không nhắc", async () => {
    const { cookie, userId } = await register();
    await onboard(userId);
    await env.DB.prepare("UPDATE users SET telegram_chat_id = '6006' WHERE id = ?").bind(userId).run();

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

  it("nội dung tin hoàn thành", () => {
    const m = completedMessage({ correct: 32, total: 40, newWords: 8, streak: 12 }, "https://hoc.example");
    expect(m.html).toBe("🎉 <b>Xong bài hôm nay!</b>\nĐúng 32/40 · +8 từ mới · chuỗi 12 ngày 🔥");
    expect(m.buttons).toEqual([{ text: "Xem tiến độ", url: "https://hoc.example/path" }]);
    expect(completedMessage({ correct: 5, total: 5, newWords: 0, streak: 0 }, null)).toEqual({
      html: "🎉 <b>Xong bài hôm nay!</b>\nĐúng 5/5",
      buttons: undefined,
    });
  });
});
