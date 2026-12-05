// Giai đoạn 10: phát audio TTS sinh sẵn (R2). Chưa có file thì 404 để trình duyệt dùng Web Speech.
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { apiError } from "../lib/http";
import { requireAuth, type AuthVars } from "../middleware/auth";
import { MAX_TTS_CHARS, audioKey, normalizeTtsText } from "../services/tts";

export const audioRoutes = new Hono<AppEnv & { Variables: AuthVars }>();
audioRoutes.use("*", requireAuth);

/** GET /api/audio?t=<văn bản tiếng Trung> → audio/mpeg. */
audioRoutes.get("/", async (c) => {
  const text = normalizeTtsText(c.req.query("t") ?? "");
  const bucket = (c.env as Env & { AUDIO?: R2Bucket }).AUDIO;
  const miss = () => {
    c.header("cache-control", "no-store");
    return c.json(apiError("not_found", "Chưa có audio"), 404);
  };
  if (!text || [...text].length > MAX_TTS_CHARS || !bucket) return miss();
  const obj = await bucket.get(await audioKey(text));
  if (!obj) return miss();
  return new Response(obj.body, {
    headers: {
      "content-type": obj.httpMetadata?.contentType ?? "audio/mpeg",
      "content-length": String(obj.size),
      // Khoá theo nội dung (hash văn bản) nên cache lâu được; service worker cũng giữ bản đã nghe.
      "cache-control": "private, max-age=2592000, immutable",
      etag: obj.httpEtag,
    },
  });
});
