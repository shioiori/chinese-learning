// Giai đoạn 9: đăng ký webhook cho Telegram bot sau khi deploy (PLAN.md mục 9.1). Chạy một lần (hoặc khi đổi domain / secret).
//
//   npm run telegram:webhook -- https://<domain>
//
// Đọc TELEGRAM_BOT_TOKEN và TELEGRAM_WEBHOOK_SECRET từ biến môi trường; không có thì đọc apps/worker/.dev.vars.
// Hai giá trị này phải TRÙNG với secret đã `wrangler secret put` cho Worker. Script không in token ra màn hình.
// Thêm `--delete` để gỡ webhook.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

function devVars(): Record<string, string> {
  const p = fileURLToPath(new URL("../apps/worker/.dev.vars", import.meta.url));
  if (!existsSync(p)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]!] = m[2]!.replace(/^(["'])(.*)\1$/, "$2");
  }
  return out;
}

const vars = devVars();
const token = process.env.TELEGRAM_BOT_TOKEN || vars.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET || vars.TELEGRAM_WEBHOOK_SECRET;
const args = process.argv.slice(2);
const del = args.includes("--delete");
const base = args.find((a) => !a.startsWith("--"));

function fail(msg: string): never {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

if (!token) fail("Thiếu TELEGRAM_BOT_TOKEN (biến môi trường hoặc apps/worker/.dev.vars).");

async function call(method: string, body?: unknown): Promise<any> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: string; result?: unknown } | null;
  if (!res.ok || !data?.ok) fail(`${method}: HTTP ${res.status} ${data?.description ?? ""}`);
  return data.result;
}

const me = await call("getMe");
console.log(`Bot: @${me.username} (đặt TELEGRAM_BOT_USERNAME = "${me.username}" trong wrangler.jsonc)`);

if (del) {
  await call("deleteWebhook", { drop_pending_updates: true });
  console.log("✓ Đã gỡ webhook.");
} else {
  if (!secret) fail("Thiếu TELEGRAM_WEBHOOK_SECRET (biến môi trường hoặc apps/worker/.dev.vars).");
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(secret)) fail("TELEGRAM_WEBHOOK_SECRET chỉ được chứa A-Z a-z 0-9 _ - (1–256 ký tự).");
  if (!base || !/^https:\/\//.test(base)) fail("Cần URL https của web, vd: npm run telegram:webhook -- https://chinese-learning.<tên>.workers.dev");
  const url = `${base.replace(/\/+$/, "")}/webhook/telegram`;
  await call("setWebhook", { url, secret_token: secret, allowed_updates: ["message"], drop_pending_updates: true });
  console.log(`✓ Đã đặt webhook: ${url}`);
}

const info = await call("getWebhookInfo");
console.log(`Webhook hiện tại: ${info.url || "(không có)"} · update chờ: ${info.pending_update_count}`);
if (info.last_error_message) console.log(`Lỗi gần nhất từ Telegram: ${info.last_error_message}`);
