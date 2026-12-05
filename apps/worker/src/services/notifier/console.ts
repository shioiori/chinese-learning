import { userTopic, type Notifier, type NotifyMessage, type SendResult } from "./types";

/** Dùng khi dev / test (NOTIFIER=console): không gửi gì, chỉ ghi log. Vẫn yêu cầu đã bật thông báo như bản thật. */
export class ConsoleNotifier implements Notifier {
  readonly channel = "console" as const;
  constructor(private readonly db: D1Database) {}

  async send(userId: number, message: NotifyMessage): Promise<SendResult> {
    const topic = await userTopic(this.db, userId);
    if (!topic) return { status: "disabled" };
    const buttons = message.buttons?.map((b) => `[${b.text}](${b.url})`).join(" ") ?? "";
    console.log(`[notifier:console] → ${topic}: ${message.title} — ${message.body.replace(/\n/g, " ⏎ ")} ${buttons}`.trim());
    return { status: "sent" };
  }
}
