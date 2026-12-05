// Đánh giá chất lượng câu do LLM sinh (giai đoạn 7) trên nhiều model Workers AI, KHÔNG ghi vào question_bank.
// Dùng đúng prompt + bộ kiểm tra của cron (question-gen.ts), từ điển lấy từ D1 local (đã seed).
//
//   cd apps/worker && npx tsx scripts/llm-eval.ts [--level 3] [--models @cf/a,@cf/b] [--out <file.json>]
//
// Gọi Workers AI thật qua binding AI (tính vào hạn mức neuron của tài khoản Cloudflare đang đăng nhập wrangler).
import { writeFileSync } from "node:fs";
import { genBatchSchema } from "@cl/shared";
import { getPlatformProxy } from "wrangler";
import { shortMeaning } from "../src/services/exercise-builder";
import { WorkersAiClient, type AiBinding, type Thinking } from "../src/services/llm";
import {
  FILL_RESPONSE_SCHEMA,
  REORDER_RESPONSE_SCHEMA,
  SYSTEM_PROMPT,
  fillPrompt,
  loadDict,
  reorderPrompt,
  validateFillBlank,
  validateReorder,
  type FillTarget,
  type ReorderTarget,
  type Validated,
} from "../src/services/question-gen";

// "model#low" = bật suy nghĩ mức thấp; mặc định tắt suy nghĩ. DeepSeek v4.1 / GLM 5.3 không có ở gói Workers Free.
const DEFAULT_MODELS = [
  "@cf/qwen/qwen3.8-27b",
  "@cf/qwen/qwen3.8-27b#low",
  "@cf/zai-org/glm-4.7-flash",
  "@cf/openai/gpt-oss-120b",
  "@cf/google/gemma-4-26b-a4b-it",
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
];

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const level = Number(arg("level") ?? 3);
const models = arg("models")?.split(",") ?? DEFAULT_MODELS;
const outFile = arg("out") ?? `llm-eval-hsk${level}.json`;
const CALL_TIMEOUT_MS = 180_000;

type ItemResult = { ok: boolean; reason?: string; detail?: string; raw: unknown };
type TaskResult = { ms: number; error?: string; returned: number; accepted: number; items: ItemResult[]; neurons?: number };

const { env, dispose } = await getPlatformProxy<Env & { AI: AiBinding }>({ configPath: "wrangler.jsonc" });
try {
  const db = env.DB;
  const dict = await loadDict(db);

  // Mục tiêu cố định, rải đều trong cấp: 5 điểm ngữ pháp (sắp xếp câu) + 10 từ (điền từ).
  const grammar = await db
    .prepare(
      `SELECT g.id, g.hsk_level, g.title, g.structure,
         (SELECT e.zh FROM examples e WHERE e.item_type = 'grammar' AND e.item_id = g.id ORDER BY e.order_no LIMIT 1) AS ex
       FROM grammar_points g WHERE g.hsk_level = ? ORDER BY g.order_no`,
    )
    .bind(level)
    .all<{ id: number; hsk_level: number; title: string; structure: string; ex: string | null }>();
  const pickEvery = <T>(xs: T[], n: number) => Array.from({ length: Math.min(n, xs.length) }, (_, i) => xs[Math.floor((i * xs.length) / n)]!);
  const reorderTargets: ReorderTarget[] = pickEvery(grammar.results, 5).map((g) => ({
    code: `G${g.id}`,
    kind: "grammar",
    id: g.id,
    level: g.hsk_level,
    describe: `grammar point "${g.title}" — structure: ${g.structure}${g.ex ? ` — example: ${g.ex}` : ""}`,
  }));
  const words = await db
    .prepare(
      `SELECT id, hanzi, pinyin, meaning_en, meaning_vi, hsk_level FROM words
       WHERE hsk_level = ? AND frequency IS NOT NULL ORDER BY frequency`,
    )
    .bind(level)
    .all<{ id: number; hanzi: string; pinyin: string; meaning_en: string; meaning_vi: string | null; hsk_level: number }>();
  const fillTargets: FillTarget[] = pickEvery(words.results, 10).map((w) => ({
    wordId: w.id,
    hanzi: w.hanzi,
    pinyin: w.pinyin,
    meaning: shortMeaning(w.meaning_vi, w.meaning_en),
    level: w.hsk_level,
  }));
  // Người học giả định: 250 từ tần suất cao nhất ở cấp ≤ cấp mục tiêu.
  const known = (
    await db
      .prepare("SELECT hanzi FROM words WHERE hsk_level <= ? AND frequency IS NOT NULL ORDER BY frequency LIMIT 250")
      .bind(level)
      .all<{ hanzi: string }>()
  ).results.map((r) => r.hanzi);

  const reorderMap = new Map(reorderTargets.map((t) => [t.code, t]));
  const fillMap = new Map(fillTargets.map((t) => [t.hanzi, t]));

  async function runTask(
    llm: WorkersAiClient,
    prompt: string,
    schema: Record<string, unknown>,
    validate: (raw: unknown) => Validated,
  ): Promise<TaskResult> {
    const t0 = Date.now();
    let raw: unknown;
    try {
      raw = await Promise.race([
        llm.generateJson({ system: SYSTEM_PROMPT, prompt, schema }),
        new Promise((_, reject) => setTimeout(() => reject(new Error(`quá ${CALL_TIMEOUT_MS / 1000}s`)), CALL_TIMEOUT_MS)),
      ]);
    } catch (err) {
      return { ms: Date.now() - t0, error: err instanceof Error ? err.message : String(err), returned: 0, accepted: 0, items: [] };
    }
    const ms = Date.now() - t0;
    const batch = genBatchSchema.safeParse(raw);
    if (!batch.success) return { ms, error: `schema: ${JSON.stringify(raw).slice(0, 200)}`, returned: 0, accepted: 0, items: [] };
    const items = batch.data.items.map((it): ItemResult => {
      const v = validate(it);
      return v.ok ? { ok: true, raw: it } : { ok: false, reason: v.reason, detail: v.detail, raw: it };
    });
    return { ms, returned: items.length, accepted: items.filter((i) => i.ok).length, items };
  }

  const results: Record<string, { reorder: TaskResult; fill: TaskResult }> = {};
  for (const model of models) {
    const [name, variant] = model.split("#");
    const llm = new WorkersAiClient(env.AI, name!, (variant as Thinking | undefined) ?? "off");
    process.stdout.write(`${model} … `);
    const reorder = await runTask(llm, reorderPrompt(level, reorderTargets, known, []), REORDER_RESPONSE_SCHEMA, (r) =>
      validateReorder(r, reorderMap, dict),
    );
    const fill = await runTask(llm, fillPrompt(level, fillTargets, known, []), FILL_RESPONSE_SCHEMA, (r) =>
      validateFillBlank(r, fillMap, dict),
    );
    results[model] = { reorder, fill };
    const fmt = (t: TaskResult) => (t.error ? `LỖI (${t.error.slice(0, 80)})` : `${t.accepted}/${t.returned} hợp lệ, ${(t.ms / 1000).toFixed(1)}s`);
    console.log(`sắp xếp ${fmt(reorder)} · điền từ ${fmt(fill)}`);
  }

  writeFileSync(outFile, JSON.stringify({ level, reorderTargets, fillTargets, results }, null, 2));
  console.log(`Đã ghi ${outFile}`);
} finally {
  await dispose();
}
