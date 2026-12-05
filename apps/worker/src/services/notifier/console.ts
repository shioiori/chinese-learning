import { linkedChatId, type Notifier, type NotifyMessage, type SendResult } from "./types";

/** Dùng khi dev (NOTIFIER=console): không gửi gì, chỉ ghi log. Vẫn yêu cầu tài khoản đã liên kết như bản thật. */
export class ConsoleNotifier implements Notifier {
  readonly channel = "console" as const;
  constructor(private readonly db: D1Database) {}

  async send(userId: number, message: NotifyMessage): Promise<SendResult> {
    const chatId = await linkedChatId(this.db, userId);
    if (!chatId) return { status: "not_linked" };
    return this.reply(chatId, message);
  }

  async reply(chatId: string, message: NotifyMessage): Promise<SendResult> {
    const buttons = message.buttons?.map((b) => `[${b.text}](${b.url})`).join(" ") ?? "";
    console.log(`[notifier:console] → chat ${chatId}: ${message.html.replace(/\n/g, " ⏎ ")} ${buttons}`.trim());
    return { status: "sent" };
  }
}
