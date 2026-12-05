import { ConsoleNotifier } from "./console";
import { TelegramApi, TelegramNotifier } from "./telegram";
import type { Notifier } from "./types";

export * from "./types";
export { ConsoleNotifier } from "./console";
export { TelegramApi, TelegramNotifier } from "./telegram";

type TelegramEnv = Env & { TELEGRAM_BOT_TOKEN?: string; TELEGRAM_WEBHOOK_SECRET?: string };

/** NOTIFIER=telegram và có secret TELEGRAM_BOT_TOKEN → gửi thật; còn lại chỉ ghi log. */
export function notifierFromEnv(env: Env): Notifier {
  const e = env as TelegramEnv;
  if (String(e.NOTIFIER).toLowerCase() === "telegram") {
    if (e.TELEGRAM_BOT_TOKEN) return new TelegramNotifier(env.DB, new TelegramApi(e.TELEGRAM_BOT_TOKEN));
    console.warn("[notifier] NOTIFIER=telegram nhưng chưa có secret TELEGRAM_BOT_TOKEN, chỉ ghi log");
  }
  return new ConsoleNotifier(env.DB);
}

export function webhookSecret(env: Env): string | null {
  return (env as TelegramEnv).TELEGRAM_WEBHOOK_SECRET || null;
}

/** Tên bot (không có @) để dựng deep link. Rỗng = chưa cấu hình. */
export function botUsername(env: Env): string | null {
  const v = String((env as Env & { TELEGRAM_BOT_USERNAME?: string }).TELEGRAM_BOT_USERNAME ?? "").trim().replace(/^@/, "");
  return v || null;
}

/** URL gốc của web (cho nút trong tin). Telegram chỉ nhận nút URL https công khai, nên không phải https thì bỏ nút. */
export function appUrl(env: Env): string | null {
  const v = String((env as Env & { APP_URL?: string }).APP_URL ?? "").trim().replace(/\/+$/, "");
  return v.startsWith("https://") ? v : null;
}
