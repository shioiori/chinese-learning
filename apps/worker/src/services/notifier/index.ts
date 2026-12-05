import { ConsoleNotifier } from "./console";
import type { Notifier } from "./types";
import { loadVapid, WebPushApi, WebPushNotifier, type VapidKeys } from "./webpush";

export * from "./types";
export { ConsoleNotifier } from "./console";
export { WebPushApi, WebPushNotifier, loadVapid, type VapidKeys } from "./webpush";

type NotifyEnv = Env & { VAPID_PRIVATE_JWK?: string; APP_URL?: string };

/** URL gốc của web (cho nút / bấm vào tin). Để trống thì tin không có link. */
export function appUrl(env: Env): string | null {
  const v = String((env as NotifyEnv).APP_URL ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\//.test(v) ? v : null;
}

/**
 * Khoá VAPID từ secret VAPID_PRIVATE_JWK; chưa đặt thì null (không bật được thông báo).
 * Subject (để dịch vụ push liên hệ khi cần) = APP_URL; không có thì dùng URL mặc định của app.
 */
export function vapidFromEnv(env: Env): Promise<VapidKeys | null> {
  const e = env as NotifyEnv;
  return loadVapid(e.VAPID_PRIVATE_JWK, appUrl(env) ?? "https://chinese-learning.pna7702.workers.dev");
}

/** NOTIFIER=webpush (mặc định) → gửi thật qua Web Push nếu có khoá VAPID; console hoặc thiếu khoá → chỉ ghi log. */
export async function notifierFromEnv(env: Env): Promise<Notifier> {
  const mode = String((env as NotifyEnv).NOTIFIER ?? "webpush").toLowerCase();
  if (mode === "webpush") {
    const vapid = await vapidFromEnv(env);
    if (vapid) return new WebPushNotifier(env.DB, new WebPushApi(vapid));
    console.warn("[notify] thiếu VAPID_PRIVATE_JWK: chỉ ghi log, không gửi Web Push");
  }
  return new ConsoleNotifier(env.DB);
}
