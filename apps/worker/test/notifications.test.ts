import { env } from "cloudflare:test";
import { notificationStatusSchema, todayResponseSchema, type PracticeItem } from "@cl/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { bytesToBase64Url } from "../src/lib/encoding";
import { MAX_DEVICES } from "../src/routes/notifications";
import { loadVapid, type Notifier, type NotifyMessage, type SendResult } from "../src/services/notifier";
import { base64UrlToBytes, encryptPayload, toPayload, vapidJwt, WebPushApi, WebPushNotifier } from "../src/services/notifier/webpush";
import { completedMessage, missedDays, missedLine, reminderMessage, runEveningReminder, sendOnce, todayVN } from "../src/services/notify";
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

/** "Trình duyệt" giả: khoá ECDH P-256 + auth secret như PushSubscription thật, giữ khoá riêng để giải mã. */
async function fakeBrowser(endpoint = `https://push.example/send/${crypto.randomUUID()}`) {
  const keys = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const pub = new Uint8Array((await crypto.subtle.exportKey("raw", keys.publicKey)) as ArrayBuffer);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return {
    privateKey: keys.privateKey,
    sub: { endpoint, keys: { p256dh: bytesToBase64Url(pub), auth: bytesToBase64Url(auth) } },
  };
}

async function subscribe(cookie: string, body: unknown) {
  return call("POST", "/api/notifications/subscribe", body, cookie);
}

/** Bật thông báo qua API bằng một trình duyệt giả. */
async function enable(cookie: string) {
  const b = await fakeBrowser();
  const res = await subscribe(cookie, { ...b.sub, label: "Chrome · Android" });
  expect(res.status).toBe(200);
  return { browser: b, status: notificationStatusSchema.parse(await res.json()) };
}

/** Thêm thẳng một thiết bị vào DB (cho test sự kiện, không cần khoá thật). */
async function addDevice(userId: number) {
  await env.DB.prepare("INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, 'x', 'y')")
    .bind(userId, `https://push.example/${crypto.randomUUID()}`)
    .run();
}

/** Notifier giả: ghi lại tin đã gửi. */
class FakeNotifier implements Notifier {
  readonly channel = "webpush" as const;
  sent: { userId: number; message: NotifyMessage }[] = [];
  constructor(private result: SendResult = { status: "sent" }) {}
  async send(userId: number, message: NotifyMessage) {
    this.sent.push({ userId, message });
    return this.result;
  }
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, bytes * 8));
}

/** Giải mã như trình duyệt (RFC 8291 / 8188) để kiểm tra phía gửi. */
async function decrypt(body: Uint8Array, uaPrivate: CryptoKey, p256dh: string, auth: string): Promise<string> {
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset).getUint32(16);
  const idlen = body[20]!;
  const asPublic = body.slice(21, 21 + idlen);
  expect(rs).toBe(4096);
  expect(idlen).toBe(65);
  const asKey = await crypto.subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const params = { name: "ECDH", public: asKey } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits(params, uaPrivate, 256));
  const te = new TextEncoder();
  const uaPublic = base64UrlToBytes(p256dh);
  const info = new Uint8Array([...te.encode("WebPush: info\0"), ...uaPublic, ...asPublic]);
  const ikm = await hkdf(base64UrlToBytes(auth), ecdh, info, 32);
  const cek = await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, body.slice(21 + idlen)));
  expect(plain.at(-1)).toBe(2); // bản ghi cuối
  return new TextDecoder().decode(plain.slice(0, -1));
}

function fakeFetch(responses: (Response | Error)[]) {
  const calls: { url: string; headers: Record<string, string>; body: Uint8Array }[] = [];
  const fetcher = async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: init.body as Uint8Array });
    const r = responses.shift();
    if (!r) throw new Error("hết response giả");
    if (r instanceof Error) throw r;
    return r;
  };
  return { fetcher, calls };
}
const resp = (status: number, text = "", headers: Record<string, string> = {}) => new Response(text || null, { status, headers });

const vapid = () => loadVapid((env as unknown as { VAPID_PRIVATE_JWK: string }).VAPID_PRIVATE_JWK, "https://hoc.example");

// ---------- Web Push: mã hoá, VAPID, gửi ----------

describe("Web Push", () => {
  const msg: NotifyMessage = {
    title: "📚 Nhắc bài",
    body: "Còn 3 câu",
    tag: "reminder",
    click: "https://hoc.example/",
    buttons: [{ text: "Vào học", url: "https://hoc.example/" }],
  };

  it("mã hoá aes128gcm: trình duyệt giải mã ra đúng nội dung; mỗi lần một khoá tạm khác", async () => {
    const b = await fakeBrowser();
    const text = JSON.stringify({ title: "Xin chào 你好", body: "Tiếng Việt có dấu" });
    const c1 = await encryptPayload(b.sub.keys, new TextEncoder().encode(text));
    const c2 = await encryptPayload(b.sub.keys, new TextEncoder().encode(text));
    expect(await decrypt(c1, b.privateKey, b.sub.keys.p256dh, b.sub.keys.auth)).toBe(text);
    expect(bytesToBase64Url(c1.slice(21, 86))).not.toBe(bytesToBase64Url(c2.slice(21, 86)));
    await expect(encryptPayload({ p256dh: "AAAA", auth: b.sub.keys.auth }, new Uint8Array(1))).rejects.toThrow("p256dh");
  });

  it("khớp ví dụ mẫu RFC 8291 phụ lục A (cùng khoá tạm + salt → cùng bản mã)", async () => {
    const asPublic = base64UrlToBytes("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
    const jwk = {
      kty: "EC",
      crv: "P-256",
      d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
      x: bytesToBase64Url(asPublic.slice(1, 33)),
      y: bytesToBase64Url(asPublic.slice(33)),
    };
    const privateKey = await crypto.subtle.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const publicKey = await crypto.subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, true, []);
    const body = await encryptPayload(
      { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
      new TextEncoder().encode("When I grow up, I want to be a watermelon"),
      { ephemeral: { privateKey, publicKey }, salt: base64UrlToBytes("DGv6ra1nlYgDCS1FRnbzlw") },
    );
    expect(bytesToBase64Url(body)).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });

  it("JWT VAPID: ES256 hợp lệ với khoá công khai, aud = origin endpoint, có hạn", async () => {
    const v = (await vapid())!;
    expect(base64UrlToBytes(v.publicKey)).toHaveLength(65);
    const now = new Date("2026-12-05T12:00:00Z");
    const jwt = await vapidJwt(v, "https://fcm.googleapis.com/fcm/send/abc", now);
    const [h, c, s] = jwt.split(".");
    expect(JSON.parse(new TextDecoder().decode(base64UrlToBytes(h!)))).toEqual({ typ: "JWT", alg: "ES256" });
    const claims = JSON.parse(new TextDecoder().decode(base64UrlToBytes(c!)));
    expect(claims).toEqual({ aud: "https://fcm.googleapis.com", exp: now.getTime() / 1000 + 12 * 3600, sub: "https://hoc.example" });
    const pub = await crypto.subtle.importKey("raw", base64UrlToBytes(v.publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, base64UrlToBytes(s!), new TextEncoder().encode(`${h}.${c}`));
    expect(ok).toBe(true);
  });

  it("khoá VAPID sai định dạng → null", async () => {
    expect(await loadVapid(undefined, "x")).toBeNull();
    expect(await loadVapid("không phải json", "x")).toBeNull();
    expect(await loadVapid(JSON.stringify({ kty: "EC", crv: "P-256", x: "a" }), "x")).toBeNull();
  });

  it("gửi: header chuẩn, nội dung giải mã được; 201 → sent", async () => {
    const b = await fakeBrowser("https://fcm.googleapis.com/fcm/send/xyz");
    const v = (await vapid())!;
    const { fetcher, calls } = fakeFetch([resp(201)]);
    const r = await new WebPushApi(v, fetcher).send({ endpoint: b.sub.endpoint, ...b.sub.keys }, toPayload(msg), { topic: "reminder" });
    expect(r).toEqual({ status: "sent" });
    const h = calls[0]!.headers;
    expect(calls[0]!.url).toBe("https://fcm.googleapis.com/fcm/send/xyz");
    expect(h["content-encoding"]).toBe("aes128gcm");
    expect(h.ttl).toBe(String(12 * 3600));
    expect(h.urgency).toBe("high");
    expect(h.topic).toBe("reminder");
    expect(h.authorization).toMatch(new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${v.publicKey}$`));
    const payload = JSON.parse(await decrypt(calls[0]!.body, b.privateKey, b.sub.keys.p256dh, b.sub.keys.auth));
    expect(payload).toEqual({
      title: "📚 Nhắc bài",
      body: "Còn 3 câu",
      url: "https://hoc.example/",
      tag: "reminder",
      actions: [{ action: "open-0", title: "Vào học", url: "https://hoc.example/" }],
    });
  });

  it("404 / 410 → gone; 429 chờ Retry-After; mạng / 5xx thử lại tối đa 2 lần", async () => {
    const b = await fakeBrowser();
    const t = { endpoint: b.sub.endpoint, ...b.sub.keys };
    const v = (await vapid())!;
    const p = toPayload(msg);
    expect((await new WebPushApi(v, fakeFetch([resp(410, "expired")]).fetcher).send(t, p)).status).toBe("gone");

    const waits: number[] = [];
    const lim = fakeFetch([resp(429, "", { "retry-after": "3" }), resp(201)]);
    expect((await new WebPushApi(v, lim.fetcher, async (ms) => void waits.push(ms)).send(t, p)).status).toBe("sent");
    expect(waits).toEqual([3000]);

    const ok = fakeFetch([new Error("down"), resp(502), resp(201)]);
    expect((await new WebPushApi(v, ok.fetcher).send(t, p)).status).toBe("sent");
    const bad = fakeFetch([resp(500), resp(500), resp(500, "boom")]);
    expect(await new WebPushApi(v, bad.fetcher).send(t, p)).toEqual({ status: "failed", error: "HTTP 500: boom" });
    expect(bad.calls.length).toBe(3);
    const forbidden = fakeFetch([resp(403, "bad jwt")]);
    expect(await new WebPushApi(v, forbidden.fetcher).send(t, p)).toEqual({ status: "failed", error: "HTTP 403: bad jwt" });
    expect(forbidden.calls.length).toBe(1);
  });

  it("notifier: chưa có thiết bị → disabled; gửi mọi thiết bị, xoá thiết bị hết hạn, một máy nhận là sent", async () => {
    const { userId } = await register();
    const v = (await vapid())!;
    const b1 = await fakeBrowser("https://push.example/a");
    const b2 = await fakeBrowser("https://push.example/b");
    const { fetcher, calls } = fakeFetch([resp(410), resp(201)]);
    const n = new WebPushNotifier(env.DB, new WebPushApi(v, fetcher));
    expect((await n.send(userId, msg)).status).toBe("disabled");
    for (const b of [b1, b2]) {
      await env.DB.prepare("INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)")
        .bind(userId, b.sub.endpoint, b.sub.keys.p256dh, b.sub.keys.auth)
        .run();
    }
    expect((await n.send(userId, msg)).status).toBe("sent");
    expect(calls.map((c) => c.url)).toEqual(["https://push.example/a", "https://push.example/b"]);
    const left = await env.DB.prepare("SELECT endpoint, last_success_at IS NOT NULL AS ok FROM push_subscriptions WHERE user_id = ?")
      .bind(userId)
      .all();
    expect(left.results).toEqual([{ endpoint: "https://push.example/b", ok: 1 }]);

    const down = new WebPushNotifier(env.DB, new WebPushApi(v, fakeFetch([resp(403, "nope")]).fetcher));
    expect(await down.send(userId, msg)).toEqual({ status: "failed", error: "HTTP 403: nope" });
    const row = await env.DB.prepare("SELECT last_error FROM push_subscriptions WHERE user_id = ?").bind(userId).first();
    expect(row).toEqual({ last_error: "HTTP 403: nope" });
  });
});

// ---------- API thiết bị + công tắc ----------

describe("API /api/notifications", () => {
  it("đăng ký thiết bị → bật; đăng ký lại cùng endpoint không nhân đôi; huỷ theo endpoint / id", async () => {
    const { cookie } = await register();
    expect((await call("GET", "/api/notifications")).status).toBe(401);
    const s0 = await status(cookie);
    expect(s0).toMatchObject({ enabled: false, devices: [], notifyReminder: true, notifyCompleted: true, issue: null });
    expect(base64UrlToBytes(s0.publicKey!)).toHaveLength(65);

    const { browser, status: s1 } = await enable(cookie);
    expect(s1.enabled).toBe(true);
    expect(s1.devices).toMatchObject([{ endpoint: browser.sub.endpoint, label: "Chrome · Android", lastSuccessAt: null, lastError: null }]);
    // Trình duyệt đổi khoá (đăng ký lại): cập nhật, không thêm dòng.
    const again = await fakeBrowser(browser.sub.endpoint);
    const s2 = notificationStatusSchema.parse(await (await subscribe(cookie, again.sub)).json());
    expect(s2.devices).toHaveLength(1);
    const row = await env.DB.prepare("SELECT p256dh FROM push_subscriptions WHERE endpoint = ?").bind(browser.sub.endpoint).first();
    expect(row).toEqual({ p256dh: again.sub.keys.p256dh });

    const me = await (await call("GET", "/api/auth/me", undefined, cookie)).json<{ user: { notificationsEnabled: boolean } }>();
    expect(me.user.notificationsEnabled).toBe(true);

    const { status: s3 } = await enable(cookie);
    expect(s3.devices).toHaveLength(2);
    const byEndpoint = await call("POST", "/api/notifications/unsubscribe", { endpoint: browser.sub.endpoint }, cookie);
    expect(notificationStatusSchema.parse(await byEndpoint.json()).devices).toHaveLength(1);
    const byId = await call("POST", "/api/notifications/unsubscribe", { id: s3.devices.at(-1)!.id }, cookie);
    expect(notificationStatusSchema.parse(await byId.json())).toMatchObject({ enabled: false, devices: [] });
    expect((await call("POST", "/api/notifications/unsubscribe", {}, cookie)).status).toBe(400);
  });

  it("đăng ký sai định dạng → 400; cùng máy đổi tài khoản thì thiết bị chuyển sang tài khoản mới", async () => {
    const a = await register();
    const b = await register();
    const br = await fakeBrowser();
    expect((await subscribe(a.cookie, { ...br.sub, endpoint: "http://push.example/x" })).status).toBe(400);
    expect((await subscribe(a.cookie, { endpoint: br.sub.endpoint, keys: { p256dh: "abc", auth: "x" } })).status).toBe(400);
    expect((await subscribe(a.cookie, br.sub)).status).toBe(200);
    expect((await subscribe(b.cookie, br.sub)).status).toBe(200);
    expect((await status(a.cookie)).devices).toHaveLength(0);
    expect((await status(b.cookie)).devices).toHaveLength(1);
  });

  it(`giữ tối đa ${MAX_DEVICES} thiết bị, bỏ thiết bị cũ nhất`, async () => {
    const { cookie } = await register();
    let first = "";
    for (let i = 0; i <= MAX_DEVICES; i++) {
      const { browser } = await enable(cookie);
      if (i === 0) first = browser.sub.endpoint;
    }
    const s = await status(cookie);
    expect(s.devices).toHaveLength(MAX_DEVICES);
    expect(s.devices.some((d) => d.endpoint === first)).toBe(false);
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
      "INSERT INTO notification_log (user_id, date, type, channel, status, error) VALUES (?, '2026-01-01', 'reminder', 'webpush', 'failed', 'HTTP 500')",
    ).bind(userId).run();
    expect((await status(cookie)).issue).toMatchObject({ error: "HTTP 500" });
    await env.DB.prepare(
      "INSERT INTO notification_log (user_id, date, type, channel, status) VALUES (?, '2026-01-01', 'completed', 'webpush', 'sent')",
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
    await addDevice(a.userId);
    await addDevice(off.userId);
    await env.DB.prepare("UPDATE users SET notify_reminder = 0 WHERE id = ?").bind(off.userId).run();

    const n = new FakeNotifier();
    await runEveningReminder(env.DB, n, "https://hoc.example");
    const mine = n.sent.filter((s) => [a.userId, off.userId, disabled.userId].includes(s.userId));
    expect(mine.map((s) => s.userId)).toEqual([a.userId]);
    expect(mine[0]!.message.title).toBe("📚 Nhắc bài hôm nay");
    expect(mine[0]!.message.tag).toBe("reminder");
    expect(mine[0]!.message.body).toMatch(/^Hôm nay bạn còn \d+ câu chưa làm\.$/);
    expect(mine[0]!.message.click).toBe("https://hoc.example/");
    expect(mine[0]!.message.buttons).toEqual([{ text: "Vào học ngay", url: "https://hoc.example/" }]);

    const n2 = new FakeNotifier();
    await runEveningReminder(env.DB, n2, null);
    expect(n2.sent.some((s) => s.userId === a.userId)).toBe(false);
    const log = await env.DB.prepare("SELECT status, channel FROM notification_log WHERE user_id = ? AND type = 'reminder'")
      .bind(a.userId)
      .all<{ status: string; channel: string }>();
    expect(log.results).toEqual([{ status: "sent", channel: "webpush" }]);
  });

  it("liên tục 7 ngày (gồm hôm nay) chưa xong bài → thêm tin cảnh báo mỗi tối; 6 ngày thì chưa", async () => {
    const seven = await register();
    const six = await register();
    const today = todayVN(new Date());
    const day = (n: number) => {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - n);
      return d.toISOString().slice(0, 10);
    };
    for (const [u, days] of [[seven, 6], [six, 5]] as const) {
      await onboard(u.userId);
      await addDevice(u.userId);
      for (let n = days; n >= 1; n--) {
        await env.DB.prepare("INSERT INTO daily_sessions (user_id, date, status, plan_json) VALUES (?, ?, 'pending', '{\"items\":[]}')")
          .bind(u.userId, day(n))
          .run();
      }
    }
    const n = new FakeNotifier();
    const r = await runEveningReminder(env.DB, n, null);
    expect(r.inactive).toBeGreaterThanOrEqual(1);
    const alerts = n.sent.filter((s) => s.message.tag === "inactive");
    expect(alerts.map((s) => s.userId)).toEqual([seven.userId]);
    expect(alerts[0]!.message.title).toBe("⚠️ 7 ngày liền chưa xong bài");
    expect(alerts[0]!.message.body).toMatch(/^.+ đã liên tục 7 ngày không hoàn thành bài tập\. Bài hôm nay còn \d+ câu/);
    // Nhắc bài thường vẫn gửi cho cả hai.
    expect(n.sent.filter((s) => s.message.tag === "reminder" && [seven.userId, six.userId].includes(s.userId))).toHaveLength(2);

    const n2 = new FakeNotifier();
    await runEveningReminder(env.DB, n2, null);
    expect(n2.sent.some((s) => s.userId === seven.userId)).toBe(false); // mỗi ngày một lần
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
      title: "🎉 Xong bài hôm nay!",
      body: "Đúng 32/40 · +8 từ mới · chuỗi 12 ngày 🔥",
      tag: "completed",
      click: "https://hoc.example/progress",
    });
    expect(completedMessage({ correct: 5, total: 5, newWords: 0, streak: 0 }, null).body).toBe("Đúng 5/5");
    expect(reminderMessage({ remaining: 18, done: 22, total: 40 }, null)).toMatchObject({
      body: "Hôm nay bạn còn 18 câu chưa làm (đã qua 22/40).",
      click: undefined,
      buttons: undefined,
    });
    // Chỉ thêm dòng khi từ 2 ngày liền chưa xong bài (gồm hôm nay).
    expect(reminderMessage({ remaining: 40, done: 0, total: 40, missed: 1, idle: 1 }, null).body).toBe("Hôm nay bạn còn 40 câu chưa làm.");
    expect(reminderMessage({ remaining: 40, done: 0, total: 40, missed: 3, idle: 1 }, null).body).toBe(
      "Hôm nay bạn còn 40 câu chưa làm.\nBạn đã 3 ngày liền chưa xong bài, trong đó 1 ngày chưa học câu nào.",
    );
    expect(missedLine(2, 2)).toBe("Bạn đã 2 ngày liền chưa học câu nào.");
    expect(missedLine(4, 0)).toBe("Bạn đã 4 ngày liền chưa xong bài.");
    expect(missedLine(1, 1)).toBeNull();
  });

  it("đếm ngày chưa xong bài / chưa học câu nào, dừng ở ngày đã xong hoặc ngày bắt đầu học", async () => {
    const { userId } = await register();
    const today = "2026-11-20";
    const day = (n: number) => {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - n);
      return d.toISOString().slice(0, 10);
    };
    expect(await missedDays(env.DB, userId, today)).toEqual({ missed: 0, idle: 0 }); // chưa có bài nào
    // 6 ngày có bài: hôm-5 bắt đầu; hôm-4 xong; hôm-3..hôm nay chưa xong.
    for (let n = 5; n >= 0; n--) {
      await env.DB.prepare("INSERT INTO daily_sessions (user_id, date, status, plan_json) VALUES (?, ?, ?, '{\"items\":[]}')")
        .bind(userId, day(n), n === 4 ? "completed" : "pending")
        .run();
    }
    // hôm-2 làm dở vài câu (giờ VN 23:30 vẫn tính là ngày đó), hôm-1 làm bài kiểm tra; hôm-3 và hôm nay không làm gì.
    const at = (date: string, hhmm: string) => Math.floor(new Date(`${date}T${hhmm}:00+07:00`).getTime() / 1000);
    await env.DB.prepare(
      "INSERT INTO attempts (user_id, exercise_type, item_type, item_id, correct, created_at) VALUES (?, 'mcq', 'word', 1, 1, ?)",
    )
      .bind(userId, at(day(2), "23:30"))
      .run();
    const a = await env.DB.prepare("INSERT INTO assessments (user_id, kind, level, status, plan_json, total) VALUES (?, 'unit', 1, 'in_progress', '{}', 20) RETURNING id")
      .bind(userId)
      .first<{ id: number }>();
    await env.DB.prepare("INSERT INTO assessment_answers (assessment_id, idx, correct, created_at) VALUES (?, 0, 1, ?)")
      .bind(a!.id, at(day(1), "09:00"))
      .run();
    expect(await missedDays(env.DB, userId, today)).toEqual({ missed: 4, idle: 2 });

    // Chưa từng xong bài: đếm tới ngày bắt đầu học, không lùi quá.
    await env.DB.prepare("UPDATE daily_sessions SET status = 'pending' WHERE user_id = ?").bind(userId).run();
    expect(await missedDays(env.DB, userId, today)).toEqual({ missed: 6, idle: 4 });
  });
});
