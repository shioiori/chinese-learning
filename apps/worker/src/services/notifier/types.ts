// Interface gửi thông báo, tách khỏi logic sự kiện (PLAN.md mục 9).
// WebPushNotifier (Web Push tới trình duyệt / PWA trên điện thoại) là implementation chính;
// ConsoleNotifier (NOTIFIER=console) chỉ ghi log.

/** Nội dung tin: văn bản thuần (không HTML), bấm vào tin mở `click`, nút mở URL (tối đa 2 nút). */
export type NotifyMessage = {
  title: string;
  body: string;
  /** Loại tin (vd "reminder"): tin cùng tag thay thế nhau trên máy. */
  tag?: string;
  click?: string;
  buttons?: { text: string; url: string }[];
};

export type SendResult =
  | { status: "sent" }
  | { status: "failed"; error: string }
  /** Người dùng chưa bật thông báo trên thiết bị nào: không gửi gì. */
  | { status: "disabled" };

export interface Notifier {
  readonly channel: "webpush" | "console";
  /** Gửi tới mọi thiết bị đã bật thông báo của người dùng. */
  send(userId: number, message: NotifyMessage): Promise<SendResult>;
}

export async function subscriptionCount(db: D1Database, userId: number): Promise<number> {
  const row = await db.prepare("SELECT count(*) AS n FROM push_subscriptions WHERE user_id = ?").bind(userId).first<{ n: number }>();
  return row?.n ?? 0;
}
