// Giai đoạn 9: thông báo đẩy qua Web Push (PLAN.md mục 9): đăng ký / huỷ thiết bị, công tắc từng loại tin, gửi tin thử.
import {
  notificationSettingsRequestSchema,
  pushSubscribeRequestSchema,
  pushUnsubscribeRequestSchema,
  type NotificationStatus,
} from "@cl/shared";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { apiError, parseBody } from "../lib/http";
import { NOTIFY_TEST_RULE, hit, isLimited } from "../lib/rate-limit";
import { requireAuth, type AuthVars } from "../middleware/auth";
import { appUrl, notifierFromEnv, vapidFromEnv } from "../services/notifier";
import { notifyIssue, testMessage } from "../services/notify";

export const notificationRoutes = new Hono<AppEnv & { Variables: AuthVars }>();
notificationRoutes.use("*", requireAuth);

/** Mỗi tài khoản giữ tối đa ngần này thiết bị; đăng ký mới hơn đẩy thiết bị cũ nhất ra. */
export const MAX_DEVICES = 10;

const iso = (sec: number | null) => (sec === null ? null : new Date(sec * 1000).toISOString());

async function status(env: Env, userId: number): Promise<NotificationStatus> {
  const u = await env.DB.prepare("SELECT notify_reminder, notify_completed FROM users WHERE id = ?")
    .bind(userId)
    .first<{ notify_reminder: number; notify_completed: number }>();
  const { results } = await env.DB.prepare(
    `SELECT id, endpoint, label, created_at, last_success_at, last_error, last_error_at
     FROM push_subscriptions WHERE user_id = ? ORDER BY id`,
  )
    .bind(userId)
    .all<{
      id: number;
      endpoint: string;
      label: string | null;
      created_at: number;
      last_success_at: number | null;
      last_error: string | null;
      last_error_at: number | null;
    }>();
  const vapid = await vapidFromEnv(env);
  return {
    enabled: results.length > 0,
    publicKey: vapid?.publicKey ?? null,
    devices: results.map((d) => ({
      id: d.id,
      endpoint: d.endpoint,
      label: d.label,
      createdAt: iso(d.created_at)!,
      lastSuccessAt: iso(d.last_success_at),
      // Lỗi cũ hơn lần gửi thành công gần nhất thì không cần báo.
      lastError: d.last_error && (d.last_success_at ?? 0) <= (d.last_error_at ?? 0) ? d.last_error : null,
    })),
    notifyReminder: !!u?.notify_reminder,
    notifyCompleted: !!u?.notify_completed,
    issue: results.length > 0 ? await notifyIssue(env.DB, userId) : null,
  };
}

/** GET /api/notifications — khoá công khai VAPID, thiết bị đã đăng ký, công tắc, sự cố gửi tin gần đây. */
notificationRoutes.get("/", async (c) => c.json(await status(c.env, c.get("user").id)));

/** POST /api/notifications/subscribe — lưu đăng ký Web Push của trình duyệt đang dùng (đăng ký lại thì cập nhật khoá). */
notificationRoutes.post("/subscribe", async (c) => {
  const p = await parseBody(c.req.raw, pushSubscribeRequestSchema);
  if (!p.ok) return c.json(p.body, p.status);
  if (!(await vapidFromEnv(c.env))) {
    return c.json(apiError("not_configured", "Server chưa cấu hình khoá VAPID, chưa bật được thông báo"), 503);
  }
  const user = c.get("user");
  const { endpoint, keys, label } = p.data;
  // Cùng endpoint (cùng trình duyệt) mà đổi tài khoản thì chuyển sang tài khoản đang đăng nhập.
  await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, label, created_at) VALUES (?, ?, ?, ?, ?, unixepoch())
     ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
       label = COALESCE(excluded.label, push_subscriptions.label), last_error = NULL, last_error_at = NULL`,
  )
    .bind(user.id, endpoint, keys.p256dh, keys.auth, label ?? null)
    .run();
  await c.env.DB.prepare(
    `DELETE FROM push_subscriptions WHERE user_id = ?1 AND id NOT IN
       (SELECT id FROM push_subscriptions WHERE user_id = ?1 ORDER BY id DESC LIMIT ?2)`,
  )
    .bind(user.id, MAX_DEVICES)
    .run();
  return c.json(await status(c.env, user.id));
});

/** POST /api/notifications/unsubscribe — gỡ thiết bị (theo endpoint của trình duyệt đang dùng, hoặc theo id). */
notificationRoutes.post("/unsubscribe", async (c) => {
  const p = await parseBody(c.req.raw, pushUnsubscribeRequestSchema);
  if (!p.ok) return c.json(p.body, p.status);
  const user = c.get("user");
  const { endpoint, id } = p.data;
  if (endpoint !== undefined) {
    await c.env.DB.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?").bind(user.id, endpoint).run();
  }
  if (id !== undefined) {
    await c.env.DB.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND id = ?").bind(user.id, id).run();
  }
  return c.json(await status(c.env, user.id));
});

/** POST /api/notifications/test — gửi tin thử ngay tới mọi thiết bị (không ghi notification_log). */
notificationRoutes.post("/test", async (c) => {
  const user = c.get("user");
  const key = `user:${user.id}`;
  if (await isLimited(c.env.KV, NOTIFY_TEST_RULE, key)) {
    return c.json(apiError("too_many_attempts", "Gửi thử quá nhiều lần, thử lại sau ít phút"), 429);
  }
  await hit(c.env.KV, NOTIFY_TEST_RULE, key);
  const notifier = await notifierFromEnv(c.env);
  const r = await notifier.send(user.id, testMessage(appUrl(c.env)));
  if (r.status === "disabled") return c.json(apiError("conflict", "Chưa bật thông báo trên thiết bị nào"), 409);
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
