import { userTopic, type Notifier, type NotifyMessage, type SendResult } from "./types";

export type Fetcher = (input: string, init: RequestInit) => Promise<Response>;
export type Sleeper = (ms: number) => Promise<void>;

/** Lỗi mạng / 5xx / 429: thử lại tối đa ngần này lần. */
export const MAX_RETRIES = 2;
/** 429 không có Retry-After thì chờ ngần này giây; Retry-After dài quá mức trần thì coi là lỗi. */
export const DEFAULT_RETRY_AFTER_SEC = 2;
export const MAX_RETRY_AFTER_SEC = 30;

const defaultFetch: Fetcher = (input, init) => fetch(input, init);
const defaultSleep: Sleeper = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Client tối thiểu cho ntfy (https://docs.ntfy.sh/publish/): publish dạng JSON lên gốc server.
 * `token` (tuỳ chọn) cho server tự host hoặc topic đã đặt chỗ; không bao giờ ghi token ra log hay lỗi.
 */
export class NtfyApi {
  readonly server: string;
  constructor(
    server: string,
    private readonly token: string | null = null,
    private readonly fetcher: Fetcher = defaultFetch,
    private readonly sleep: Sleeper = defaultSleep,
  ) {
    this.server = server.replace(/\/+$/, "");
  }

  async publish(topic: string, message: NotifyMessage): Promise<SendResult> {
    const body: Record<string, unknown> = { topic, title: message.title, message: message.body };
    if (message.tags?.length) body.tags = message.tags;
    if (message.click) body.click = message.click;
    if (message.buttons?.length) {
      body.actions = message.buttons.map((b) => ({ action: "view", label: b.text, url: b.url, clear: true }));
    }
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.token) headers.authorization = `Bearer ${this.token}`;

    let retries = 0;
    for (;;) {
      let res: Response;
      try {
        res = await this.fetcher(`${this.server}/`, { method: "POST", headers, body: JSON.stringify(body) });
      } catch (err) {
        if (retries++ < MAX_RETRIES) continue;
        return { status: "failed", error: `Lỗi mạng: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) };
      }
      if (res.ok) return { status: "sent" };
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      const desc = `HTTP ${res.status}${data?.error ? `: ${data.error}` : ""}`.slice(0, 300);
      if (res.status === 429) {
        const wait = Number(res.headers.get("retry-after")) || DEFAULT_RETRY_AFTER_SEC;
        if (retries++ < MAX_RETRIES && wait <= MAX_RETRY_AFTER_SEC) {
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

export class NtfyNotifier implements Notifier {
  readonly channel = "ntfy" as const;
  constructor(
    private readonly db: D1Database,
    private readonly api: NtfyApi,
  ) {}

  async send(userId: number, message: NotifyMessage): Promise<SendResult> {
    const topic = await userTopic(this.db, userId);
    if (!topic) return { status: "disabled" };
    return this.api.publish(topic, message);
  }
}
