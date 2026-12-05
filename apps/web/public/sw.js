// Service worker PWA (giai đoạn 10). Viết tay, không cần plugin.
// - Giao diện: điều hướng thì lấy mạng trước, mất mạng thì trả index.html đã lưu (app vẫn mở được).
// - File build có hash (/assets/*), icon: lấy cache trước.
// - Audio TTS (/api/audio): lấy cache trước, giữ tối đa AUDIO_MAX file đã nghe.
// - API khác: luôn đi mạng, không cache (chấm bài nằm trên server).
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
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      }),
    );
  }
});
