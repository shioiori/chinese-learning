// Service worker PWA (giai đoạn 10). Viết tay, không cần plugin.
// - Giao diện: điều hướng thì lấy mạng trước, mất mạng thì trả index.html đã lưu (app vẫn mở được).
// - File build có hash (/assets/*), icon: lấy cache trước; không bao giờ lưu phản hồi HTML vào đây.
// - Audio TTS (/api/audio): lấy cache trước, giữ tối đa AUDIO_MAX file đã nghe.
// - API khác: luôn đi mạng, không cache (chấm bài nằm trên server).
// - Web Push (giai đoạn 9): hiện thông báo server gửi, bấm vào thì mở / chuyển tới trang tương ứng.
const VERSION = "v1";
const SHELL = `shell-${VERSION}`;
const ASSETS = `assets-${VERSION}`;
const AUDIO = `audio-${VERSION}`;
const AUDIO_MAX = 600;
const PRECACHE = ["/", "/manifest.webmanifest", "/favicon.svg", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, ASSETS, AUDIO].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Phản hồi là trang HTML (vd index.html trả thay cho file không có). */
function isHtml(res) {
  return (res.headers.get("content-type") || "").includes("text/html");
}

async function trimAudio() {
  const c = await caches.open(AUDIO);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - AUDIO_MAX; i++) await c.delete(keys[i]);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(SHELL).then((c) => c.put("/", res.clone()));
          return res;
        })
        .catch(() => caches.match("/").then((r) => r || Response.error())),
    );
    return;
  }

  if (url.pathname === "/api/audio") {
    event.respondWith(
      caches.open(AUDIO).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        // Chỉ lưu file thật (200, không phải phản hồi Range 206), chưa có audio (404) thì không lưu.
        if (res.status === 200) {
          await c.put(req, res.clone());
          trimAudio();
        }
        return res;
      }),
    );
    return;
  }

  if (url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(ASSETS).then(async (c) => {
        const hit = await c.match(req);
        // Bản đã lưu là HTML (lưu nhầm từ trước khi có kiểm tra bên dưới) thì bỏ, tải lại.
        if (hit && !isHtml(hit)) return hit;
        if (hit) await c.delete(req);
        const res = await fetch(req);
        // Ngay sau deploy, file mới có thể chưa tới mọi máy chủ: Worker trả index.html (200) thay cho file thiếu.
        // Không lưu bản đó, nếu không app sẽ trắng trang mãi tới khi xoá dữ liệu trang.
        if (res.ok && !isHtml(res)) c.put(req, res.clone());
        return res;
      }),
    );
  }
});

// ---------------------------------------------------------------- Web Push
// Nội dung (JSON, đã được trình duyệt giải mã): { title, body, url?, tag?, actions?: [{ action, title, url }] }.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const actions = Array.isArray(data.actions) ? data.actions.slice(0, 2) : [];
  event.waitUntil(
    self.registration.showNotification(data.title || "学汉语", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      tag: data.tag || undefined,
      renotify: !!data.tag,
      data: { title: data.title || "", body: data.body || "", url: data.url || "/", actions, at: Date.now() },
      actions: actions.map((a) => ({ action: a.action, title: a.title })),
    }),
  );
});

/** Chỉ mở trang trong chính app: URL khác origin (vd APP_URL production khi chạy local) thì giữ đường dẫn. */
function sameOriginUrl(raw) {
  try {
    const u = new URL(raw || "/", self.location.origin);
    return u.origin === self.location.origin ? u.href : new URL(u.pathname + u.search, self.location.origin).href;
  } catch {
    return new URL("/", self.location.origin).href;
  }
}

/** Trang /notice hiện lại nội dung tin (không cần đăng nhập). Nội dung nằm sau #, không gửi lên server. */
function noticeUrl(d) {
  const path = new URL(sameOriginUrl(d.url)).pathname;
  const payload = encodeURIComponent(JSON.stringify({ t: d.title, b: d.body, u: path, at: d.at }));
  return new URL(`/notice#${payload}`, self.location.origin).href;
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const d = event.notification.data || {};
  const act = (d.actions || []).find((a) => a.action === event.action);
  // Bấm nút (vd "Vào học ngay") thì vào thẳng trang đó; bấm vào thân tin thì mở trang nội dung thông báo.
  const target = act ? sameOriginUrl(act.url) : noticeUrl(d);
  event.waitUntil(
    (async () => {
      // Trang thông báo mở cửa sổ / tab riêng để không thay trang người học đang làm dở.
      if (!act) return self.clients.openWindow(target);
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of wins) {
        if (new URL(w.url).origin !== self.location.origin) continue;
        await w.focus();
        if (w.url !== target && "navigate" in w) await w.navigate(target).catch(() => undefined);
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});

// Trình duyệt tự làm mới đăng ký (hết hạn / đổi khoá): gửi đăng ký mới lên server (cookie phiên đi kèm vì cùng origin).
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const old = event.oldSubscription;
      const sub =
        event.newSubscription ||
        (old && old.options ? await self.registration.pushManager.subscribe(old.options).catch(() => null) : null);
      const post = (path, body) =>
        fetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (sub) {
        const j = sub.toJSON();
        await post("/api/notifications/subscribe", { endpoint: j.endpoint, keys: j.keys }).catch(() => undefined);
      }
      if (old && (!sub || old.endpoint !== sub.endpoint)) {
        await post("/api/notifications/unsubscribe", { endpoint: old.endpoint }).catch(() => undefined);
      }
    })(),
  );
});
