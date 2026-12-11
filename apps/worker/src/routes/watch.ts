// App Android theo dõi (PLAN.md mục 9.4): một tài khoản tạo "mã theo dõi" trong Cài đặt; app Android nhập
// tên đăng nhập / email + mã đó để đọc tình trạng bài hôm nay (chỉ đọc, không đăng nhập được bằng mã).
import {
  parseIdentifier,
  watchStatusRequestSchema,
  type WatchCodeCreated,
  type WatchCodeStatus,
  type WatchStatus,
} from "@cl/shared";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { sha256Hex } from "../lib/encoding";
import { apiError, parseBody } from "../lib/http";
import { WATCH_ACCOUNT_RULE, WATCH_IP_RULE, clientIp, hit, isLimited } from "../lib/rate-limit";
import { requireAuth, type AuthVars } from "../middleware/auth";
import { INACTIVE_ALERT_DAYS, missedDays, todayVN } from "../services/missed-days";
import { computeStreak } from "../services/progress";
import { ensureTodaySession, sessionProgress, type PlanJson } from "../services/session-planner";

export const watchRoutes = new Hono<AppEnv & { Variables: AuthVars }>();

/** Bảng chữ của mã: bỏ I, O, 0, 1 cho dễ đọc / gõ. Đúng 32 ký tự nên mỗi byte % 32 không lệch. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 12; // 60 bit

/** Mã dạng XXXX-XXXX-XXXX. */
export function newWatchCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % 32]!).join("");
  return chars.match(/.{4}/g)!.join("-");
}

/** Bỏ gạch / khoảng trắng, chữ hoa: người dùng gõ thế nào cũng khớp. */
export function normalizeWatchCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

const hashCode = (code: string) => sha256Hex(`watch:${normalizeWatchCode(code)}`);
const iso = (sec: number | null) => (sec === null ? null : new Date(sec * 1000).toISOString());

/** GET /api/watch/code — đã có mã theo dõi chưa. */
watchRoutes.get("/code", requireAuth, async (c) => {
  const row = await c.env.DB.prepare("SELECT watch_code_hash, watch_code_created_at FROM users WHERE id = ?")
    .bind(c.get("user").id)
    .first<{ watch_code_hash: string | null; watch_code_created_at: number | null }>();
  const body: WatchCodeStatus = {
    exists: !!row?.watch_code_hash,
    createdAt: row?.watch_code_hash ? iso(row.watch_code_created_at) : null,
  };
  return c.json(body);
});

/** POST /api/watch/code — tạo mã mới (mã cũ hết hiệu lực). Mã chỉ trả về một lần, server chỉ giữ hash. */
watchRoutes.post("/code", requireAuth, async (c) => {
  const code = newWatchCode();
  const now = Math.floor(Date.now() / 1000);
  await c.env.DB.prepare("UPDATE users SET watch_code_hash = ?, watch_code_created_at = ? WHERE id = ?")
    .bind(await hashCode(code), now, c.get("user").id)
    .run();
  const body: WatchCodeCreated = { code, createdAt: iso(now)! };
  return c.json(body);
});

/** POST /api/watch/code/revoke — thu hồi mã: app Android đang theo dõi sẽ không đọc được nữa. */
watchRoutes.post("/code/revoke", requireAuth, async (c) => {
  await c.env.DB.prepare("UPDATE users SET watch_code_hash = NULL, watch_code_created_at = NULL WHERE id = ?")
    .bind(c.get("user").id)
    .run();
  const body: WatchCodeStatus = { exists: false, createdAt: null };
  return c.json(body);
});

/** Tình trạng bài hôm nay của một người (dùng cho app theo dõi). */
export async function watchStatus(
  db: D1Database,
  u: { id: number; display_name: string; username: string },
  now = new Date(),
): Promise<WatchStatus> {
  const date = todayVN(now);
  const session = await ensureTodaySession(db, u.id, date, now);
  let today: WatchStatus["today"] = null;
  if (session) {
    const row = await db
      .prepare("SELECT plan_json, completed_at FROM daily_sessions WHERE id = ?")
      .bind(session.id)
      .first<{ plan_json: string; completed_at: number | null }>();
    const plan = JSON.parse(row!.plan_json) as PlanJson;
    const p = await sessionProgress(db, session.id, plan);
    const completed = p.total > 0 && p.done >= p.total;
    today = {
      completed,
      total: p.total,
      done: p.done,
      remaining: p.total - p.done,
      correct: p.correct,
      newWords: plan.items.filter((i) => i.type === "flashcard" && i.isNew).length,
      completedAt: completed ? iso(row!.completed_at) : null,
    };
  }
  const dates = await db
    .prepare("SELECT date FROM daily_sessions WHERE user_id = ? AND status = 'completed'")
    .bind(u.id)
    .all<{ date: string }>();
  const streak = computeStreak(new Set(dates.results.map((r) => r.date)), date).current;
  const { missed, idle } = await missedDays(db, u.id, date);
  return {
    displayName: u.display_name,
    username: u.username,
    date,
    today,
    streak,
    missed,
    idle,
    inactiveAlertDays: INACTIVE_ALERT_DAYS,
  };
}

/**
 * POST /api/watch/status — không cần đăng nhập: tên đăng nhập hoặc email + mã theo dõi.
 * Sai tài khoản hay sai mã đều trả cùng một lỗi (không lộ tài khoản nào tồn tại); chỉ lần sai bị đếm giới hạn.
 */
watchRoutes.post("/status", async (c) => {
  const p = await parseBody(c.req.raw, watchStatusRequestSchema);
  if (!p.ok) return c.json(p.body, p.status);
  const { account, code } = p.data;
  const id = parseIdentifier(account);
  const ip = clientIp(c.req.raw.headers);
  const acctKey = id ? `${id.kind}:${id.value}` : `raw:${account.toLowerCase()}`;
  const kv = c.env.KV;
  if ((await isLimited(kv, WATCH_IP_RULE, ip)) || (await isLimited(kv, WATCH_ACCOUNT_RULE, acctKey))) {
    return c.json(apiError("too_many_attempts", "Nhập sai quá nhiều lần. Thử lại sau 15 phút."), 429);
  }
  const u = id
    ? await c.env.DB.prepare(
        `SELECT id, display_name, username, watch_code_hash FROM users WHERE ${id.kind === "username" ? "username" : "email"} = ?`,
      )
        .bind(id.value)
        .first<{ id: number; display_name: string; username: string; watch_code_hash: string | null }>()
    : null;
  const hash = await hashCode(code);
  if (!u?.watch_code_hash || u.watch_code_hash !== hash) {
    await Promise.all([hit(kv, WATCH_IP_RULE, ip), hit(kv, WATCH_ACCOUNT_RULE, acctKey)]);
    return c.json(apiError("invalid_credentials", "Sai tên đăng nhập / email hoặc mã theo dõi"), 401);
  }
  return c.json(await watchStatus(c.env.DB, u));
});
