// Web Push phía trình duyệt: xin quyền, đăng ký với dịch vụ push qua service worker (public/sw.js), đọc đăng ký hiện tại.
import type { PushSubscribeRequest } from "@cl/shared";

/** Lý do không bật được thông báo trên trình duyệt này. null = bật được. */
export type PushBlocker = "dev" | "unsupported" | "ios-install" | null;

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function pushBlocker(): PushBlocker {
  // Service worker chỉ đăng ký ở bản build (main.tsx), nên dev server Vite không nhận được push.
  if (!import.meta.env.PROD) return "dev";
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  // iPhone / iPad: Web Push chỉ có khi đã "Thêm vào màn hình chính" (iOS 16.4+).
  if (isIos() && !isStandalone()) return "ios-install";
  return supported ? null : "unsupported";
}

export function permission(): NotificationPermission | "unsupported" {
  return "Notification" in window ? Notification.permission : "unsupported";
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const s = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("Service worker chưa sẵn sàng, tải lại trang rồi thử lại")), 10_000),
  );
  return Promise.race([navigator.serviceWorker.ready, timeout]);
}

/** Endpoint của đăng ký push hiện có trên trình duyệt này (null nếu chưa có / không hỗ trợ). */
export async function currentEndpoint(): Promise<string | null> {
  if (pushBlocker()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription())?.endpoint ?? null;
}

/** Mô tả ngắn của thiết bị cho danh sách, vd "Chrome · Android". */
export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Chrome\//.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : "Trình duyệt";
  const os = /Android/.test(ua)
    ? "Android"
    : isIos()
      ? "iPhone / iPad"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return [browser, os].filter(Boolean).join(" · ");
}

/**
 * Xin quyền rồi đăng ký push với khoá công khai VAPID của server. Đăng ký cũ dùng khoá khác (server đổi khoá)
 * thì huỷ và đăng ký lại. Trả về dữ liệu gửi lên POST /api/notifications/subscribe.
 */
export async function subscribeThisDevice(publicKey: string): Promise<PushSubscribeRequest> {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") {
    throw new Error(
      perm === "denied"
        ? "Trình duyệt đang chặn thông báo của trang này. Mở cài đặt trang (biểu tượng ổ khoá cạnh địa chỉ) để cho phép, rồi thử lại."
        : "Bạn chưa cho phép thông báo.",
    );
  }
  const reg = await registration();
  const key = keyBytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error("Trình duyệt trả đăng ký không đầy đủ");
  return { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth }, label: deviceLabel() };
}

/** Huỷ đăng ký push trên trình duyệt này; trả endpoint đã huỷ để báo server (null nếu không có). */
export async function unsubscribeThisDevice(): Promise<string | null> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => undefined);
  return endpoint;
}
