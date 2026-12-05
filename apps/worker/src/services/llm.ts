// LLM client sau một interface để test không gọi API thật. Giai đoạn 7 dùng Gemini API (Google AI Studio).
// Chỉ gọi trong cron ban đêm (question-gen.ts), không bao giờ gọi khi người dùng đang làm bài.

/** Schema đầu ra theo định dạng OpenAPI-subset mà Gemini `responseSchema` nhận (type viết HOA). */
export type ResponseSchema = Record<string, unknown>;

export type LlmRequest = {
  system: string;
  prompt: string;
  schema: ResponseSchema;
  temperature?: number;
};

export interface LlmClient {
  readonly model: string;
  /** Trả về JSON đã parse (chưa validate — người gọi validate bằng Zod). */
  generateJson(req: LlmRequest): Promise<unknown>;
}

export class LlmError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "LlmError";
  }
}

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};

export class GeminiClient implements LlmClient {
  constructor(
    private readonly apiKey: string,
    readonly model: string = DEFAULT_GEMINI_MODEL,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly retryDelayMs = 2000,
  ) {}

  async generateJson(req: LlmRequest): Promise<unknown> {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [{ role: "user", parts: [{ text: req.prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: req.schema,
        temperature: req.temperature ?? 0.9,
      },
    });
    // 429 / 5xx: thử lại tối đa 2 lần. Lỗi khác ném ngay.
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetchFn(`${GEMINI_BASE}/${encodeURIComponent(this.model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
        body,
      });
      if (res.ok) return parseGemini((await res.json()) as GeminiResponse);
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= 2) {
        // Không đưa key vào thông báo lỗi; cắt ngắn nội dung trả về.
        const text = (await res.text()).slice(0, 300);
        throw new LlmError(`Gemini HTTP ${res.status}: ${text}`, res.status);
      }
      await new Promise((r) => setTimeout(r, this.retryDelayMs * (attempt + 1)));
    }
  }
}

function parseGemini(data: GeminiResponse): unknown {
  if (data.promptFeedback?.blockReason) throw new LlmError(`Gemini chặn prompt: ${data.promptFeedback.blockReason}`);
  const cand = data.candidates?.[0];
  const text = cand?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) throw new LlmError(`Gemini không trả nội dung (finishReason=${cand?.finishReason ?? "?"})`);
  try {
    return JSON.parse(text);
  } catch {
    throw new LlmError(`Gemini trả JSON hỏng (finishReason=${cand?.finishReason ?? "?"})`);
  }
}

/** Tạo client từ env. Chưa có GEMINI_API_KEY (secret) thì trả null — cron bỏ qua bước sinh câu. */
export function llmFromEnv(env: Env): LlmClient | null {
  const e = env as Env & { GEMINI_API_KEY?: string; GEMINI_MODEL?: string };
  if (!e.GEMINI_API_KEY) return null;
  return new GeminiClient(e.GEMINI_API_KEY, e.GEMINI_MODEL || DEFAULT_GEMINI_MODEL);
}
