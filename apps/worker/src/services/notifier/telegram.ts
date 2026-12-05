import { linkedChatId, type Notifier, type NotifyMessage, type SendResult } from "./types";

export type Fetcher = (input: string, init: RequestInit) => Promise<Response>;
export type Sleeper = (ms: number) => Promise<void>;

/** Lỗi mạng / 5xx: thử lại tối đa ngần này lần. */
export const MAX_RETRIES = 2;
/** 429: chờ đúng retry_after rồi thử lại, tối đa ngần này lần; retry_after quá dài thì coi là lỗi. */
export const MAX_RATE_LIMIT_RETRIES = 3;
export const MAX_RETRY_AFTER_SEC = 30;

const defaultFetch: Fetcher = (input, init) => fetch(input, init);
const defaultSleep: Sleeper = (ms) => new Promise((r) => setTimeout(r, ms));

type TgResponse = { ok: boolean; description?: string; error_code?: number; parameters?: { retry_after?: number } };

/** Client tối thiểu cho Telegram Bot API (chỉ sendMessage). Không bao giờ ghi token ra log hay lỗi. */
export class TelegramApi {
  constructor(
    private readonly token: string,
    private readonly fetcher: Fetcher = defaultFetch,
    private readonly sleep: Sleeper = defaultSleep,
  ) {}

  async sendMessage(chatId: string, message: NotifyMessage): Promise<SendResult> {
    const body: Record<string, unknown> = {
      chat_id: chatId,
      text: message.html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
    };
    if (message.buttons?.length) {
      body.reply_markup = { inline_keyboard: [message.buttons.map((b) => ({ text: b.text, url: b.url }))] };
    }
    let retries = 0;
    let rateLimited = 0;
    for (;;) {
      let res: Response;
      try {
        res = await this.fetcher(`https://api.telegram.org/bot${this.token}/sendMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
      } catch (err) {
        if (retries++ < MAX_RETRIES) continue;
        return { status: "failed", error: `Lỗi mạng: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) };
      }
      if (res.ok) return { status: "sent" };
      const data = (await res.json().catch(() => null)) as TgResponse | null;
      const desc = `HTTP ${res.status}${data?.description ? `: ${data.description}` : ""}`.slice(0, 300);
      if (res.status === 403) return { status: "blocked", error: desc };
      if (res.status === 429) {
        const wait = data?.parameters?.retry_after ?? 1;
        if (rateLimited++ < MAX_RATE_LIMIT_RETRIES && wait <= MAX_RETRY_AFTER_SEC) {
          await this.sleep(wait * 1000);
          continue;
        }
        return { status: "failed", error: desc };
      }
      if (res.status >= 500 && retries++ < MAX_RETRIES) continue;
      return { status: "failed", error: desc };
    }
  }
}

export class TelegramNotifier implements Notifier {
  readonly channel = "telegram" as const;
  constructor(
    private readonly db: D1Database,
    private readonly api: TelegramApi,
  ) {}

  async send(userId: number, message: NotifyMessage): Promise<SendResult> {
    const chatId = await linkedChatId(this.db, userId);
    if (!chatId) return { status: "not_linked" };
    const r = await this.api.sendMessage(chatId, message);
    if (r.status === "blocked") {
      // Người dùng chặn bot: tự ngắt liên kết (chỉ khi chat id chưa bị đổi trong lúc gửi).
      await this.db
        .prepare("UPDATE users SET telegram_chat_id = NULL WHERE id = ? AND telegram_chat_id = ?")
        .bind(userId, chatId)
        .run();
    }
    return r;
  }

  reply(chatId: string, message: NotifyMessage): Promise<SendResult> {
    return this.api.sendMessage(chatId, message);
  }
}
