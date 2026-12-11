// Đếm số lần thử trong KV theo cửa sổ cố định (PLAN.md mục 10).
// KV nhất quán cuối cùng nên đếm chỉ gần đúng, đủ để chặn dò mật khẩu ở quy mô này.

export type RateLimitRule = { prefix: string; limit: number; windowSec: number };

/** Đăng nhập sai: theo IP và theo tài khoản, cửa sổ 15 phút. */
export const LOGIN_IP_RULE: RateLimitRule = { prefix: "rl:login:ip", limit: 20, windowSec: 15 * 60 };
export const LOGIN_ACCOUNT_RULE: RateLimitRule = { prefix: "rl:login:acct", limit: 5, windowSec: 15 * 60 };
/** Đăng ký: theo IP, cửa sổ 1 giờ. */
export const REGISTER_IP_RULE: RateLimitRule = { prefix: "rl:register:ip", limit: 10, windowSec: 60 * 60 };
/** Gửi tin thử (giai đoạn 9): theo tài khoản, cửa sổ 10 phút, tránh spam dịch vụ push. */
export const NOTIFY_TEST_RULE: RateLimitRule = { prefix: "rl:notify-test", limit: 5, windowSec: 10 * 60 };

/** App Android theo dõi: sai tài khoản / mã theo dõi, theo IP và theo tài khoản, cửa sổ 15 phút. Chỉ đếm lần sai. */
export const WATCH_IP_RULE: RateLimitRule = { prefix: "rl:watch:ip", limit: 30, windowSec: 15 * 60 };
export const WATCH_ACCOUNT_RULE: RateLimitRule = { prefix: "rl:watch:acct", limit: 10, windowSec: 15 * 60 };

type Entry ={ count: number; resetAt: number };

function key(rule: RateLimitRule, id: string) {
  return `${rule.prefix}:${id}`;
}

async function read(kv: KVNamespace, k: string): Promise<Entry | null> {
  const e = await kv.get<Entry>(k, "json");
  return e && e.resetAt > Date.now() ? e : null;
}

/** true nếu đã chạm giới hạn. */
export async function isLimited(kv: KVNamespace, rule: RateLimitRule, id: string): Promise<boolean> {
  const e = await read(kv, key(rule, id));
  return !!e && e.count >= rule.limit;
}

export async function hit(kv: KVNamespace, rule: RateLimitRule, id: string): Promise<void> {
  const k = key(rule, id);
  const now = Date.now();
  const e = (await read(kv, k)) ?? { count: 0, resetAt: now + rule.windowSec * 1000 };
  e.count += 1;
  // KV yêu cầu TTL ≥ 60 giây.
  const ttl = Math.max(60, Math.ceil((e.resetAt - now) / 1000));
  await kv.put(k, JSON.stringify(e), { expirationTtl: ttl });
}

export async function reset(kv: KVNamespace, rule: RateLimitRule, id: string): Promise<void> {
  await kv.delete(key(rule, id));
}

export function clientIp(headers: Headers): string {
  return headers.get("cf-connecting-ip") ?? "local";
}
