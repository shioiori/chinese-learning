// Giai đoạn 9: bật / tắt thông báo đẩy qua app ntfy, công tắc từng loại tin, gửi tin thử (PLAN.md mục 9).
import {
  enableNotificationsRequestSchema,
  notificationSettingsRequestSchema,
  type NotificationStatus,
} from "@cl/shared";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { bytesToBase64Url } from "../lib/encoding";
import { apiError, parseBody } from "../lib/http";
import { NOTIFY_TEST_RULE, hit, isLimited } from "../lib/rate-limit";
import { requireAuth, type AuthVars } from "../middleware/auth";
import { appUrl, notifierFromEnv, ntfyServer } from "../services/notifier";
import { notifyIssue, testMessage } from "../services/notify";

export const notificationRoutes = new Hono<AppEnv & { Variables: AuthVars }>();
notificationRoutes.use("*", requireAuth);

/** Topic bí mật: "hsk-" + 24 ký tự base64url (144 bit ngẫu nhiên), nằm trong giới hạn [-_A-Za-z0-9]{1,64} của ntfy. */
export function newTopic(): string {
  return `hsk-${bytesToBase64Url(crypto.getRandomValues(new Uint8Array(18)))}`;
}

/** Deep link app ntfy Android: ntfy://<host>/<topic> (server http thì thêm ?secure=false). */
export function appLink(server: string, topic: string): string {
  const u = new URL(server);
  const path = u.pathname.replace(/\/+$/, "");
  return `ntfy://${u.host}${path}/${topic}${u.protocol === "http:" ? "?secure=false" : ""}`;
}

async function status(env: Env, userId: number): Promise<NotificationStatus> {
  const u = await env.DB.prepare("SELECT ntfy_topic, notify_reminder, notify_completed FROM users WHERE id = ?")
    .bind(userId)
    .first<{ ntfy_topic: string | null; notify_reminder: number; notify_completed: number }>();
  const server = ntfyServer(env);
  const topic = u?.ntfy_topic ?? null;
  return {
    enabled: topic !== null,
    server,
    topic,
    subscribeUrl: topic ? `${server}/${topic}` : null,
    appLink: topic ? appLink(server, topic) : null,
    notifyReminder: !!u?.notify_reminder,
    notifyCompleted: !!u?.notify_completed,
    issue: topic ? await notifyIssue(env.DB, userId) : null,
  };
}

/** GET /api/notifications — trạng thái + topic + công tắc + sự cố gửi tin gần đây. */
notificationRoutes.get("/", async (c) => c.json(await status(c.env, c.get("user").id)));

/** POST /api/notifications/enable — tạo topic nếu chưa có; `rotate: true` thì đổi sang topic mới. */
notificationRoutes.post("/enable", async (c) => {
  const p = await parseBody(c.req.raw, enableNotificationsRequestSchema);
  if (!p.ok) return c.json(p.body, p.status);
  const user = c.get("user");
  const sql = p.data.rotate
    ? "UPDATE users SET ntfy_topic = ? WHERE id = ?"
    : "UPDATE users SET ntfy_topic = COALESCE(ntfy_topic, ?) WHERE id = ?";
  await c.env.DB.prepare(sql).bind(newTopic(), user.id).run();
  return c.json(await status(c.env, user.id));
});

/** POST /api/notifications/disable — xoá topic, không gửi tin nữa. */
notificationRoutes.post("/disable", async (c) => {
  const user = c.get("user");
  await c.env.DB.prepare("UPDATE users SET ntfy_topic = NULL WHERE id = ?").bind(user.id).run();
  return c.json(await status(c.env, user.id));
});

/** POST /api/notifications/test — gửi tin thử ngay (không ghi notification_log). */
notificationRoutes.post("/test", async (c) => {
  const user = c.get("user");
  const key = `user:${user.id}`;
  if (await isLimited(c.env.KV, NOTIFY_TEST_RULE, key)) {
    return c.json(apiError("too_many_attempts", "Gửi thử quá nhiều lần, thử lại sau ít phút"), 429);
  }
  await hit(c.env.KV, NOTIFY_TEST_RULE, key);
  const r = await notifierFromEnv(c.env).send(user.id, testMessage(appUrl(c.env)));
  if (r.status === "disabled") return c.json(apiError("conflict", "Chưa bật thông báo"), 409);
  if (r.status === "failed") return c.json(apiError("notify_failed", `Gửi thông báo không thành công (${r.error})`), 502);
  return c.json({ ok: true });
});

/** POST /api/notifications/settings — bật / tắt từng loại tin. */
notificationRoutes.post("/settings", async (c) => {
  const p = await parseBody(c.req.raw, notificationSettingsRequestSchema);
  if (!p.ok) return c.json(p.body, p.status);
  const user = c.get("user");
  const { notifyReminder, notifyCompleted } = p.data;
  await c.env.DB.prepare(
    `UPDATE users SET notify_reminder = COALESCE(?, notify_reminder), notify_completed = COALESCE(?, notify_completed)
     WHERE id = ?`,
  )
    .bind(
      notifyReminder === undefined ? null : notifyReminder ? 1 : 0,
      notifyCompleted === undefined ? null : notifyCompleted ? 1 : 0,
      user.id,
    )
    .run();
  return c.json(await status(c.env, user.id));
});
