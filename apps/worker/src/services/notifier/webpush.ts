// Web Push (thay ntfy ngày 2026-12-05, PLAN.md mục 9): Worker gửi thẳng tới dịch vụ push của trình duyệt
// (FCM với Chrome / Android, Mozilla, Apple…). Chỉ dùng WebCrypto, không cần thư viện.
//   - Mã hoá nội dung: RFC 8291 (Message Encryption for Web Push) với "Content-Encoding: aes128gcm" (RFC 8188).
//   - Xác thực server: VAPID (RFC 8292), JWT ES256 ký bằng khoá riêng P-256 (secret VAPID_PRIVATE_JWK).
import { base64ToBytes, bytesToBase64Url } from "../../lib/encoding";
import type { Notifier, NotifyMessage, SendResult } from "./types";

export type Fetcher = (input: string, init: RequestInit) => Promise<Response>;
export type Sleeper = (ms: number) => Promise<void>;

/** Lỗi mạng / 5xx / 429: thử lại tối đa ngần này lần. */
export const MAX_RETRIES = 2;
/** 429 không có Retry-After thì chờ ngần này giây; Retry-After dài quá mức trần thì coi là lỗi. */
export const DEFAULT_RETRY_AFTER_SEC = 2;
export const MAX_RETRY_AFTER_SEC = 30;
/** Dịch vụ push giữ tin tối đa ngần này giây nếu máy đang tắt / mất mạng. */
export const PUSH_TTL_SEC = 12 * 3600;
/** Hạn của JWT VAPID (RFC 8292 cho tối đa 24 giờ). */
const JWT_TTL_SEC = 12 * 3600;
/** Kích thước bản ghi aes128gcm; nội dung tin ngắn nên luôn nằm gọn trong một bản ghi. */
const RECORD_SIZE = 4096;

const enc = new TextEncoder();

export function base64UrlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  return base64ToBytes(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

// ---------------------------------------------------------------- VAPID

/** Khoá VAPID: JWK P-256 có cả x, y, d. Khoá công khai (65 byte, base64url) gửi cho trình duyệt khi đăng ký. */
export type VapidKeys = { privateKey: CryptoKey; publicKey: string; subject: string };

/** Đọc secret VAPID_PRIVATE_JWK (chuỗi JSON). Sai định dạng thì trả null (không ghi khoá ra log). */
export async function loadVapid(jwkJson: string | undefined, subject: string): Promise<VapidKeys | null> {
  if (!jwkJson) return null;
  let jwk: JsonWebKey;
  try {
    jwk = JSON.parse(jwkJson) as JsonWebKey;
  } catch {
    console.error("[webpush] VAPID_PRIVATE_JWK không phải JSON hợp lệ");
    return null;
  }
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y || !jwk.d) {
    console.error("[webpush] VAPID_PRIVATE_JWK phải là khoá EC P-256 có x, y, d");
    return null;
  }
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, d: jwk.d },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const publicKey = bytesToBase64Url(concat(new Uint8Array([4]), base64UrlToBytes(jwk.x), base64UrlToBytes(jwk.y)));
  return { privateKey, publicKey, subject };
}

/** JWT ES256 cho header "Authorization: vapid t=…, k=…" (aud = origin của endpoint). */
export async function vapidJwt(vapid: VapidKeys, endpoint: string, now = new Date()): Promise<string> {
  const b64 = (o: unknown) => bytesToBase64Url(enc.encode(JSON.stringify(o)));
  const header = b64({ typ: "JWT", alg: "ES256" });
  const claims = b64({ aud: new URL(endpoint).origin, exp: Math.floor(now.getTime() / 1000) + JWT_TTL_SEC, sub: vapid.subject });
  const input = `${header}.${claims}`;
  // WebCrypto trả chữ ký dạng r‖s (64 byte), đúng định dạng JWS.
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, vapid.privateKey, enc.encode(input));
  return `${input}.${bytesToBase64Url(new Uint8Array(sig))}`;
}

// ---------------------------------------------------------------- mã hoá nội dung (RFC 8291)

export type PushTarget = { endpoint: string; p256dh: string; auth: string };

/**
 * Mã hoá `payload` cho một đăng ký: ECDH với khoá công khai của trình duyệt (p256dh), trộn với auth secret,
 * ra khoá AES-128-GCM + nonce. Kết quả = header (salt ‖ rs ‖ idlen ‖ khoá công khai tạm) ‖ bản mã.
 */
export async function encryptPayload(
  target: Pick<PushTarget, "p256dh" | "auth">,
  payload: Uint8Array,
  /** Chỉ dùng trong test (đối chiếu ví dụ mẫu RFC 8291): cố định khoá tạm và salt. */
  fixed?: { ephemeral: CryptoKeyPair; salt: Uint8Array },
): Promise<Uint8Array> {
  const uaPublic = base64UrlToBytes(target.p256dh);
  const authSecret = base64UrlToBytes(target.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error("p256dh không hợp lệ");
  if (authSecret.length < 16) throw new Error("auth không hợp lệ");

  const ephemeral =
    fixed?.ephemeral ?? ((await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair);
  const asPublic = new Uint8Array((await crypto.subtle.exportKey("raw", ephemeral.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  // Runtime Workers nhận khoá ở thuộc tính `public` (chuẩn WebCrypto); kiểu workers-types đặt tên là `$public`.
  const ecdhParams = { name: "ECDH", public: uaKey } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(ecdhParams, ephemeral.privateKey, 256));

  const ikm = await hkdf(authSecret, ecdhSecret, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);

  // Bản ghi duy nhất (cũng là bản ghi cuối): nội dung ‖ 0x02, không đệm thêm.
  const plain = concat(payload, new Uint8Array([2]));
  if (plain.length + 16 > RECORD_SIZE) throw new Error("Nội dung thông báo quá dài");
  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, plain));

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

// ---------------------------------------------------------------- gửi

/** Nội dung JSON service worker (public/sw.js) nhận trong sự kiện "push". */
export type PushPayload = {
  title: string;
  body: string;
  /** Mở trang này khi bấm vào thông báo. */
  url?: string;
  /** Tin cùng tag thay thế nhau trên máy (vd hai lần nhắc bài). */
  tag?: string;
  actions?: { action: string; title: string; url: string }[];
};

export function toPayload(m: NotifyMessage): PushPayload {
  return {
    title: m.title,
    body: m.body,
    url: m.click,
    tag: m.tag,
    actions: m.buttons?.slice(0, 2).map((b, i) => ({ action: `open-${i}`, title: b.text, url: b.url })),
  };
}

/** Kết quả gửi tới một đăng ký. gone = dịch vụ push báo đăng ký đã hết hạn / bị huỷ (404, 410): nên xoá. */
export type PushSendResult = { status: "sent" } | { status: "gone"; error: string } | { status: "failed"; error: string };

export class WebPushApi {
  constructor(
    private readonly vapid: VapidKeys,
    private readonly fetcher: Fetcher = (input, init) => fetch(input, init),
    private readonly sleep: Sleeper = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  async send(target: PushTarget, payload: PushPayload, opts: { topic?: string } = {}): Promise<PushSendResult> {
    let body: Uint8Array;
    try {
      body = await encryptPayload(target, enc.encode(JSON.stringify(payload)));
    } catch (err) {
      return { status: "failed", error: `Mã hoá lỗi: ${err instanceof Error ? err.message : String(err)}` };
    }
    const headers: Record<string, string> = {
      "content-type": "application/octet-stream",
      "content-encoding": "aes128gcm",
      ttl: String(PUSH_TTL_SEC),
      // high: dịch vụ push (FCM) đánh thức máy để giao ngay. Với "normal", Android đang nghỉ (Doze) có thể giữ tin
      // tới lần máy thức sau (2026-12-06: tin hoàn thành không hiện trên điện thoại dù FCM đã nhận).
      // Mọi tin của app đều hiện thông báo thấy được nên dùng high không bị Android hạ ưu tiên.
      urgency: "high",
      authorization: `vapid t=${await vapidJwt(this.vapid, target.endpoint)}, k=${this.vapid.publicKey}`,
    };
    // Topic: tin chưa tới máy sẽ bị tin mới cùng topic thay thế (chỉ ký tự base64url, ≤ 32).
    if (opts.topic && /^[A-Za-z0-9_-]{1,32}$/.test(opts.topic)) headers.topic = opts.topic;

    let retries = 0;
    for (;;) {
      let res: Response;
      try {
        res = await this.fetcher(target.endpoint, { method: "POST", headers, body });
      } catch (err) {
        if (retries++ < MAX_RETRIES) continue;
        return { status: "failed", error: `Lỗi mạng: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) };
      }
      if (res.ok) return { status: "sent" };
      const text = (await res.text().catch(() => "")).trim();
      const desc = `HTTP ${res.status}${text ? `: ${text}` : ""}`.slice(0, 300);
      if (res.status === 404 || res.status === 410) return { status: "gone", error: desc };
      if (res.status === 429) {
        const wait = Number(res.headers.get("retry-after")) || DEFAULT_RETRY_AFTER_SEC;
        if (retries++ < MAX_RETRIES && wait <= MAX_RETRY_AFTER_SEC) {
          await this.sleep(wait * 1000);
          continue;
        }
        return { status: "failed", error: desc };
      }
      if (res.status >= 500 && retries++ < MAX_RETRIES) continue;
      return { status: "failed", error: desc };
    }
  }
}

type SubRow = { id: number; endpoint: string; p256dh: string; auth: string };

export async function userSubscriptions(db: D1Database, userId: number): Promise<SubRow[]> {
  const { results } = await db
    .prepare("SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ? ORDER BY id")
    .bind(userId)
    .all<SubRow>();
  return results;
}

/** Gửi tới mọi thiết bị đã đăng ký của người dùng. Một máy nhận được là "sent"; đăng ký hết hạn thì xoá. */
export class WebPushNotifier implements Notifier {
  readonly channel = "webpush" as const;
  constructor(
    private readonly db: D1Database,
    private readonly api: WebPushApi,
  ) {}

  async send(userId: number, message: NotifyMessage): Promise<SendResult> {
    const subs = await userSubscriptions(this.db, userId);
    if (subs.length === 0) return { status: "disabled" };
    const payload = toPayload(message);
    const now = Math.floor(Date.now() / 1000);
    const errors: string[] = [];
    let sent = 0;
    for (const s of subs) {
      const r = await this.api.send(s, payload, { topic: message.tag });
      if (r.status === "sent") {
        sent++;
        await this.db
          .prepare("UPDATE push_subscriptions SET last_success_at = ?, last_error = NULL, last_error_at = NULL WHERE id = ?")
          .bind(now, s.id)
          .run();
      } else if (r.status === "gone") {
        errors.push(`Thiết bị đã huỷ đăng ký (${r.error})`);
        await this.db.prepare("DELETE FROM push_subscriptions WHERE id = ?").bind(s.id).run();
      } else {
        errors.push(r.error);
        await this.db.prepare("UPDATE push_subscriptions SET last_error = ?, last_error_at = ? WHERE id = ?").bind(r.error, now, s.id).run();
      }
    }
    if (sent > 0) return { status: "sent" };
    return { status: "failed", error: errors.join(" · ").slice(0, 300) };
  }
}
