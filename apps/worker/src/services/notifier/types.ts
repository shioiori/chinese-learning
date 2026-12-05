// Giai đoạn 9: interface gửi thông báo, tách khỏi logic sự kiện (PLAN.md mục 9).
// NtfyNotifier (đẩy tới app ntfy trên điện thoại) là implementation chính; ConsoleNotifier (NOTIFIER=console) chỉ ghi log.

/** Nội dung tin: văn bản thuần (không HTML), bấm vào tin mở `click`, nút mở URL. */
export type NotifyMessage = {
  title: string;
  body: string;
  /** Tag ntfy: tên emoji (vd "books", "tada") hiện trước tiêu đề. */
  tags?: string[];
  click?: string;
  buttons?: { text: string; url: string }[];
};

export type SendResult =
  | { status: "sent" }
  | { status: "failed"; error: string }
  /** Người dùng chưa bật thông báo (chưa có topic): không gửi gì. */
  | { status: "disabled" };

export interface Notifier {
  readonly channel: "ntfy" | "console";
  /** Gửi tới topic ntfy của người dùng. */
  send(userId: number, message: NotifyMessage): Promise<SendResult>;
}

export async function userTopic(db: D1Database, userId: number): Promise<string | null> {
  const row = await db.prepare("SELECT ntfy_topic FROM users WHERE id = ?").bind(userId).first<{ ntfy_topic: string | null }>();
  return row?.ntfy_topic ?? null;
}
