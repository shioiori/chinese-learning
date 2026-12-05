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

// ───────────────────────── Workers AI (Cloudflare) ─────────────────────────

/** Binding AI của Workers (env.AI). Khai báo tối thiểu để test dùng binding giả. */
export type AiBinding = { run(model: string, input: Record<string, unknown>): Promise<unknown> };

/** Chọn sau khi đánh giá 2026-12-05 (scripts/llm-eval.ts): câu tự nhiên nhất, ~15 giây, ~32 neuron / lần gọi. */
export const DEFAULT_WORKERS_AI_MODEL = "@cf/google/gemma-4-26b-a4b-it";

/** Mức suy nghĩ (reasoning) của model có bước suy nghĩ: off = tắt, low = ít. Model không có bước này thì bỏ qua. */
export type Thinking = "off" | "low";

/** Tham số điều khiển bước suy nghĩ theo họ model (gửi tham số lạ cho model không hỗ trợ có thể bị từ chối). */
export function thinkingParams(model: string, thinking: Thinking): Record<string, unknown> {
  if (/\/openai\/gpt-oss/.test(model)) return { reasoning: { effort: "low" } };
  if (/\/(qwen\/qwen3|zai-org\/glm|google\/gemma-4)/.test(model)) {
    return thinking === "off"
      ? { chat_template_kwargs: { enable_thinking: false } }
      : /qwen/.test(model)
        ? { reasoning_effort: "low" }
        : {};
  }
  return {};
}

/** Đổi schema kiểu Gemini (type viết HOA, propertyOrdering) sang JSON Schema chuẩn. */
export function toJsonSchema(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(toJsonSchema);
  if (!s || typeof s !== "object") return s;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s as Record<string, unknown>)) {
    if (k === "propertyOrdering") continue;
    if (k === "type" && typeof v === "string") out.type = v.toLowerCase();
    else out[k] = toJsonSchema(v);
  }
  if (out.type === "object" && out.properties && out.additionalProperties === undefined) out.additionalProperties = false;
  return out;
}

/** Lấy văn bản trả lời từ các dạng output của Workers AI (kiểu cũ `response`, kiểu OpenAI `choices`). */
function aiText(out: unknown): unknown {
  const o = out as {
    response?: unknown;
    choices?: { message?: { content?: unknown } }[];
    output_text?: unknown;
  } | null;
  if (o?.response !== undefined && o.response !== null) return o.response;
  const c = o?.choices?.[0]?.message?.content;
  if (c !== undefined && c !== null) return c;
  return o?.output_text ?? null;
}

/** Bỏ phần suy nghĩ <think>…</think> và rào ```json nếu model chèn vào. */
export function parseJsonText(v: unknown): unknown {
  if (v && typeof v === "object") return v;
  if (typeof v !== "string" || !v.trim()) throw new LlmError("Workers AI không trả nội dung");
  let t = v.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1]!.trim();
  try {
    return JSON.parse(t);
  } catch {
    const i = t.indexOf("{");
    const j = t.lastIndexOf("}");
    if (i >= 0 && j > i) {
      try {
        return JSON.parse(t.slice(i, j + 1));
      } catch {
        /* rơi xuống lỗi dưới */
      }
    }
    throw new LlmError(`Workers AI trả JSON hỏng: ${t.slice(0, 120)}`);
  }
}

/**
 * Workers AI qua binding env.AI (không cần API key, tính vào hạn mức neuron của tài khoản Cloudflare).
 * response_format: thử kiểu OpenAI ({name, schema, strict}) trước, model cũ không nhận thì dùng kiểu cũ (schema trực tiếp).
 */
export class WorkersAiClient implements LlmClient {
  private legacyFormat = false;
  constructor(
    private readonly ai: AiBinding,
    readonly model: string = DEFAULT_WORKERS_AI_MODEL,
    private readonly thinking: Thinking = "off",
    private readonly maxTokens = 6000,
  ) {}

  async generateJson(req: LlmRequest): Promise<unknown> {
    const schema = toJsonSchema(req.schema);
    const base = {
      messages: [
        { role: "system", content: req.system },
        { role: "user", content: req.prompt },
      ],
      temperature: req.temperature ?? 0.9,
      max_tokens: this.maxTokens,
      ...thinkingParams(this.model, this.thinking),
    };
    const fmt = (legacy: boolean) =>
      legacy
        ? { type: "json_schema", json_schema: schema }
        : { type: "json_schema", json_schema: { name: "exercises", schema, strict: true } };
    for (let attempt = 0; ; attempt++) {
      try {
        const out = await this.ai.run(this.model, { ...base, response_format: fmt(this.legacyFormat) });
        return parseJsonText(aiText(out));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        // Lỗi định dạng đầu vào ở lần đầu: đổi kiểu response_format rồi thử lại một lần.
        if (attempt === 0 && !this.legacyFormat && /response_format|json_schema|schema|input/i.test(msg) && !(err instanceof LlmError)) {
          this.legacyFormat = true;
          continue;
        }
        if (err instanceof LlmError || attempt >= 2) throw err instanceof LlmError ? err : new LlmError(`Workers AI: ${msg.slice(0, 300)}`);
      }
    }
  }
}

/**
 * Phần env mà llmFromEnv đọc. LLM_PROVIDER để kiểu string (không phải literal sinh từ wrangler.jsonc)
 * vì đổi nhà cung cấp bằng biến môi trường là cách dùng chủ định.
 */
export type LlmEnv = {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  LLM_PROVIDER?: string;
  WORKERS_AI_MODEL?: string;
  AI?: AiBinding;
};

/**
 * Tạo client từ env theo LLM_PROVIDER:
 * - "gemini": cần secret GEMINI_API_KEY (không có thì trả null — cron bỏ qua bước sinh câu).
 * - "workers-ai": dùng binding AI, model WORKERS_AI_MODEL.
 */
export function llmFromEnv(env: LlmEnv): LlmClient | null {
  const e = env;
  if (String(e.LLM_PROVIDER ?? "gemini").toLowerCase() === "workers-ai") {
    if (!e.AI) return null;
    return new WorkersAiClient(e.AI, e.WORKERS_AI_MODEL || DEFAULT_WORKERS_AI_MODEL);
  }
  if (!e.GEMINI_API_KEY) return null;
  return new GeminiClient(e.GEMINI_API_KEY, e.GEMINI_MODEL || DEFAULT_GEMINI_MODEL);
}
