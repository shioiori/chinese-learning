import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { LlmError, WorkersAiClient, llmFromEnv, parseJsonText, toJsonSchema, type AiBinding } from "../src/services/llm";
import { REORDER_RESPONSE_SCHEMA } from "../src/services/question-gen";

const req = { system: "sys", prompt: "p", schema: REORDER_RESPONSE_SCHEMA };

/** Binding AI giả: ghi lại input, trả lần lượt các kết quả (Error = ném lỗi). */
function fakeAi(outputs: unknown[]) {
  const calls: { model: string; input: Record<string, any> }[] = [];
  const ai: AiBinding = {
    async run(model, input) {
      calls.push({ model, input });
      const o = outputs.shift();
      if (o instanceof Error) throw o;
      return o;
    },
  };
  return { ai, calls };
}

describe("toJsonSchema", () => {
  it("đổi type sang chữ thường, bỏ propertyOrdering, khoá thuộc tính lạ", () => {
    expect(toJsonSchema(REORDER_RESPONSE_SCHEMA)).toEqual({
      type: "object",
      properties: {
        items: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            properties: {
              target: { type: "string" },
              tokens: { type: "array", items: { type: "string" } },
              vi: { type: "string" },
              alts: { type: "array", items: { type: "string" } },
            },
            required: ["target", "tokens", "vi", "alts"],
            additionalProperties: false,
          },
        },
      },
      required: ["items"],
      additionalProperties: false,
    });
  });
});

describe("parseJsonText", () => {
  it("nhận object, chuỗi JSON, rào ```json, phần <think>, chữ thừa quanh JSON", () => {
    expect(parseJsonText({ items: [] })).toEqual({ items: [] });
    expect(parseJsonText('{"items":[1]}')).toEqual({ items: [1] });
    expect(parseJsonText('<think>hmm {"x":1}</think>\n```json\n{"items":[2]}\n```')).toEqual({ items: [2] });
    expect(parseJsonText('Đây: {"items":[3]} xong')).toEqual({ items: [3] });
    expect(() => parseJsonText("")).toThrow(LlmError);
    expect(() => parseJsonText("không phải json")).toThrow(LlmError);
  });
});

describe("WorkersAiClient", () => {
  it("gửi messages + response_format kiểu OpenAI; đọc output kiểu choices", async () => {
    const { ai, calls } = fakeAi([{ choices: [{ message: { content: '{"items":[1]}' } }] }]);
    const c = new WorkersAiClient(ai, "@cf/test/model");
    expect(await c.generateJson(req)).toEqual({ items: [1] });
    expect(calls[0]!.model).toBe("@cf/test/model");
    expect(calls[0]!.input.messages).toEqual([
      { role: "system", content: "sys" },
      { role: "user", content: "p" },
    ]);
    expect(calls[0]!.input.response_format.json_schema).toMatchObject({ name: "exercises", strict: true });
  });

  it("model cũ từ chối response_format kiểu mới thì dùng kiểu cũ (schema trực tiếp), đọc output `response`", async () => {
    const { ai, calls } = fakeAi([new Error("AiError: Invalid input: response_format.json_schema"), { response: { items: [2] } }]);
    const c = new WorkersAiClient(ai, "@cf/meta/old");
    expect(await c.generateJson(req)).toEqual({ items: [2] });
    expect(calls[1]!.input.response_format.json_schema).toMatchObject({ type: "object" });
  });

  it("lỗi mạng: thử lại tối đa 2 lần rồi ném LlmError", async () => {
    const ok = fakeAi([new Error("network down"), new Error("network down"), { response: '{"items":[]}' }]);
    expect(await new WorkersAiClient(ok.ai, "m").generateJson(req)).toEqual({ items: [] });
    const bad = fakeAi([new Error("boom"), new Error("boom"), new Error("boom")]);
    await expect(new WorkersAiClient(bad.ai, "m").generateJson(req)).rejects.toThrow(LlmError);
    expect(bad.calls.length).toBe(3);
  });

  it("llmFromEnv chọn provider theo LLM_PROVIDER", () => {
    const ai = fakeAi([]).ai;
    expect(llmFromEnv({ ...env, LLM_PROVIDER: "workers-ai", AI: ai } as unknown as Env)?.model).toBe("@cf/google/gemma-4-26b-a4b-it");
    expect(
      llmFromEnv({ ...env, LLM_PROVIDER: "workers-ai", WORKERS_AI_MODEL: "@cf/x/y", AI: ai } as unknown as Env)?.model,
    ).toBe("@cf/x/y");
    expect(llmFromEnv({ ...env, LLM_PROVIDER: "workers-ai", AI: undefined } as unknown as Env)).toBeNull();
    expect(llmFromEnv({ ...env, LLM_PROVIDER: "gemini", GEMINI_API_KEY: "k" } as unknown as Env)?.model).toBe("gemini-2.5-flash");
  });
});
