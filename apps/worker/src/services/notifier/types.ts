// Giai đoạn 9: interface gửi thông báo, tách khỏi logic sự kiện (PLAN.md mục 9.3).
// TelegramNotifier là implementation chính; ConsoleNotifier (NOTIFIER=console) chỉ ghi log khi dev.

/** Nội dung tin: HTML kiểu Telegram (chỉ <b>, <i>, <a>...; nội dung động phải escape) + nút mở URL. */
export type NotifyMessage = {
  html: string;
  buttons?: { text: string; url: string }[];
};

export type SendResult =
  | { status: "sent" }
  /** Người dùng chặn bot (Telegram trả 403): chat id đã bị xoá khỏi tài khoản. */
  | { status: "blocked"; error: string }
  | { status: "failed"; error: string }
  /** Tài khoản chưa liên kết Telegram: không gửi gì. */
  | { status: "not_linked" };

export interface Notifier {
  readonly channel: "telegram" | "console";
  /** Gửi tới tài khoản Telegram đã liên kết của người dùng. */
  send(userId: number, message: NotifyMessage): Promise<SendResult>;
  /** Trả lời thẳng vào một chat (dùng trong webhook, trước khi biết người dùng là ai). */
  reply(chatId: string, message: NotifyMessage): Promise<SendResult>;
}

/** Escape nội dung động trước khi chèn vào tin parse_mode HTML. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function linkedChatId(db: D1Database, userId: number): Promise<string | null> {
  const row = await db.prepare("SELECT telegram_chat_id FROM users WHERE id = ?").bind(userId).first<{ telegram_chat_id: string | null }>();
  return row?.telegram_chat_id ?? null;
}
