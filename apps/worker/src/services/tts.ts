// Giai đoạn 10: audio TTS sinh sẵn và lưu ở R2. PLAN.md mục 3.
// Nguồn TTS (biến TTS_PROVIDER): "gemini" (mặc định, model TTS của Gemini API, dùng secret GEMINI_API_KEY) hoặc
// "workers-ai" (binding AI). Workers AI hiện không còn model tiếng Trung (MeloTTS ngừng 2026-11-20) nên chỉ để dành.
// Cron 01:00 VN sinh dần (tối đa TTS_PER_RUN file / đêm), ưu tiên nội dung sắp dùng. Trình duyệt phát file qua
// GET /api/audio?t=...; chưa có file thì dùng Web Speech như cũ.

export const DEFAULT_GEMINI_TTS_MODEL = "gemini-2.5-flash-preview-tts";
export const DEFAULT_GEMINI_TTS_VOICE = "Kore";
export const DEFAULT_TTS_PER_RUN = 100;
/** Văn bản dài hơn thì không sinh / không phục vụ (câu luyện tập đều ngắn). */
export const MAX_TTS_CHARS = 120;
/** Một văn bản lỗi tối đa ngần này lần (qua các đêm) thì thôi. */
export const MAX_TTS_ATTEMPTS = 3;

/** Bị giới hạn tần suất (HTTP 429): dừng lượt chạy, không tính là lỗi của văn bản. */
export class TtsRateLimited extends Error {}

export type TtsAudio = { bytes: Uint8Array; contentType: string };
export type TtsProvider = { readonly model: string; readonly concurrency: number; synthesize(text: string): Promise<TtsAudio> };

export function normalizeTtsText(t: string): string {
  return t.trim().replace(/\s+/g, " ");
}

/** Khoá R2 của một văn bản: tts/v1/<sha256 hex>. Định dạng file lưu ở httpMetadata.contentType. */
export async function audioKey(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizeTtsText(text)));
  const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `tts/v1/${hex}`;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Bọc PCM 16-bit little-endian thành file WAV. */
export function pcmToWav(pcm: Uint8Array, sampleRate: number, channels = 1): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const v = new DataView(out.buffer);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + pcm.length, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * channels * 2, true);
  v.setUint16(32, channels * 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

// ───────────────────────── Gemini TTS ─────────────────────────

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
/** Lời dẫn cho model (chỉ để chỉnh giọng, không bị đọc ra): đọc rõ bằng tiếng phổ thông. */
const GEMINI_TTS_STYLE = "Read aloud clearly in standard Mandarin Chinese (Putonghua), at a moderate pace:";

type GeminiTtsResponse = {
  candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[];
};

export class GeminiTts implements TtsProvider {
  /** Hạn mức miễn phí của model TTS thấp: gọi lần lượt. */
  readonly concurrency = 1;
  constructor(
    private readonly apiKey: string,
    readonly model: string = DEFAULT_GEMINI_TTS_MODEL,
    private readonly voice: string = DEFAULT_GEMINI_TTS_VOICE,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async synthesize(text: string): Promise<TtsAudio> {
    const res = await this.fetchFn(`${GEMINI_BASE}/${encodeURIComponent(this.model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${GEMINI_TTS_STYLE} ${text}` }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: this.voice } } },
        },
      }),
    });
    if (res.status === 429) throw new TtsRateLimited("Gemini TTS HTTP 429");
    if (!res.ok) throw new Error(`Gemini TTS HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as GeminiTtsResponse;
    const inline = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!inline?.data) throw new Error("Gemini TTS không trả audio");
    const rate = Number(/rate=(\d+)/.exec(inline.mimeType ?? "")?.[1] ?? 24000);
    return { bytes: pcmToWav(base64ToBytes(inline.data), rate), contentType: "audio/wav" };
  }
}

// ───────────────────────── Workers AI (để dành) ─────────────────────────

/** Binding AI tối thiểu (env.AI) để test dùng binding giả. */
export type TtsAi = { run(model: string, input: Record<string, unknown>): Promise<unknown> };

/** MeloTTS kiểu cũ trả {audio: base64 mp3}; model khác có thể trả thẳng bytes / stream. */
export async function audioBytes(out: unknown): Promise<Uint8Array> {
  if (out instanceof Uint8Array) return out;
  if (out instanceof ArrayBuffer) return new Uint8Array(out);
  if (out instanceof ReadableStream) return new Uint8Array(await new Response(out).arrayBuffer());
  const a = (out as { audio?: unknown } | null)?.audio;
  if (typeof a === "string" && a.length > 0) return base64ToBytes(a);
  throw new Error("Workers AI không trả audio");
}

export class WorkersAiTts implements TtsProvider {
  readonly concurrency = 4;
  constructor(
    private readonly ai: TtsAi,
    readonly model: string,
  ) {}
  async synthesize(text: string): Promise<TtsAudio> {
    return { bytes: await audioBytes(await this.ai.run(this.model, { prompt: text, lang: "zh" })), contentType: "audio/mpeg" };
  }
}

/** Nguồn TTS theo env. null = thiếu cấu hình (cron bỏ qua). */
export function ttsFromEnv(env: Env): TtsProvider | null {
  const e = env as Env & { TTS_PROVIDER?: string; TTS_MODEL?: string; TTS_VOICE?: string; GEMINI_API_KEY?: string; AI?: TtsAi };
  if ((e.TTS_PROVIDER ?? "gemini").toLowerCase() === "workers-ai") {
    return e.AI && e.TTS_MODEL ? new WorkersAiTts(e.AI, e.TTS_MODEL) : null;
  }
  if (!e.GEMINI_API_KEY) return null;
  return new GeminiTts(e.GEMINI_API_KEY, e.TTS_MODEL || DEFAULT_GEMINI_TTS_MODEL, e.TTS_VOICE || DEFAULT_GEMINI_TTS_VOICE);
}

// ───────────────────────── Chọn văn bản cần sinh ─────────────────────────

const pending = (col: string) =>
  `NOT EXISTS (SELECT 1 FROM tts_audio t WHERE t.text = ${col} AND (t.status = 'ok' OR t.attempts >= ${MAX_TTS_ATTEMPTS}))`;

/**
 * Văn bản chưa có audio, theo thứ tự ưu tiên:
 * 1. Từ / câu trong bài hằng ngày của hôm nay (mọi người dùng).
 * 2. Từ + câu ví dụ ngữ pháp của Unit hiện tại và 2 Unit kế tiếp trong lộ trình.
 * 3. Câu nghe của bộ đề khảo sát.
 * 4. Từ còn lại (cấp thấp, tần suất cao trước); 5. câu ví dụ ngữ pháp; 6. câu trong ngân hàng câu hỏi.
 */
export async function pickTexts(db: D1Database, today: string, limit: number): Promise<string[]> {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (texts: string[]) => {
    for (const raw of texts) {
      if (out.length >= limit) return;
      const t = normalizeTtsText(raw);
      if (!t || [...t].length > MAX_TTS_CHARS || seen.has(t)) continue;
      seen.add(t);
      out.push(t);
    }
  };
  const missing = async (texts: string[]) => {
    const uniq = [...new Set(texts.map(normalizeTtsText).filter(Boolean))];
    const have = new Set<string>();
    for (let i = 0; i < uniq.length; i += 80) {
      const part = uniq.slice(i, i + 80);
      const { results } = await db
        .prepare(
          `SELECT text FROM tts_audio WHERE text IN (${part.map(() => "?").join(",")})
             AND (status = 'ok' OR attempts >= ${MAX_TTS_ATTEMPTS})`,
        )
        .bind(...part)
        .all<{ text: string }>();
      for (const r of results) have.add(r.text);
    }
    return uniq.filter((t) => !have.has(t));
  };

  // 1. Bài hằng ngày hôm nay.
  const { results: sessions } = await db
    .prepare("SELECT plan_json FROM daily_sessions WHERE date = ?")
    .bind(today)
    .all<{ plan_json: string }>();
  const wordIds = new Set<number>();
  const qids = new Set<number>();
  for (const s of sessions) {
    for (const it of (JSON.parse(s.plan_json) as { items: { type: string; id: number; qid?: number }[] }).items) {
      if (it.type === "reorder") qids.add(it.id);
      else {
        wordIds.add(it.id);
        if (it.qid) qids.add(it.qid);
      }
    }
  }
  add(await missing(await wordTexts(db, [...wordIds])));
  add(await missing(await questionTexts(db, [...qids])));
  if (out.length >= limit) return out;

  // 2. Unit hiện tại + 2 Unit kế tiếp của mỗi người.
  const { results: paths } = await db
    .prepare(
      `SELECT p.path_json, up.current_unit_id FROM user_progress up JOIN learning_paths p ON p.id = up.current_path_id
       WHERE up.placement_done = 1`,
    )
    .all<{ path_json: string; current_unit_id: number | null }>();
  const unitIds = new Set<number>();
  for (const p of paths) {
    const units = (JSON.parse(p.path_json) as { units: { unitId: number }[] }).units;
    const i = Math.max(0, units.findIndex((u) => u.unitId === p.current_unit_id));
    for (const u of units.slice(i, i + 3)) unitIds.add(u.unitId);
  }
  if (unitIds.size > 0) {
    const ids = [...unitIds];
    const ph = ids.map(() => "?").join(",");
    const [w, e] = await db.batch<{ text: string }>([
      db.prepare(`SELECT w.hanzi AS text FROM unit_items ui JOIN words w ON w.id = ui.item_id WHERE ui.item_type = 'word' AND ui.unit_id IN (${ph}) AND ${pending("w.hanzi")}`).bind(...ids),
      db
        .prepare(
          `SELECT e.zh AS text FROM unit_items ui JOIN examples e ON e.item_type = 'grammar' AND e.item_id = ui.item_id
           WHERE ui.item_type = 'grammar' AND ui.unit_id IN (${ph}) AND ${pending("e.zh")}`,
        )
        .bind(...ids),
    ]);
    add(w!.results.map((r) => r.text));
    add(e!.results.map((r) => r.text));
  }
  if (out.length >= limit) return out;

  // 3. Câu nghe khảo sát.
  const { results: pq } = await db
    .prepare(
      `SELECT json_extract(payload_json, '$.audio_zh') AS text FROM placement_questions
       WHERE json_extract(payload_json, '$.audio_zh') IS NOT NULL AND ${pending("json_extract(payload_json, '$.audio_zh')")}
       ORDER BY level LIMIT ?`,
    )
    .bind(limit)
    .all<{ text: string }>();
  add(pq.map((r) => r.text));
  if (out.length >= limit) return out;

  // 4–6. Phần còn lại.
  const rest = limit - out.length;
  const [w, e, q] = await db.batch<{ text: string }>([
    db.prepare(`SELECT hanzi AS text FROM words w WHERE ${pending("w.hanzi")} ORDER BY hsk_level, frequency IS NULL, frequency LIMIT ?`).bind(rest),
    db
      .prepare(
        `SELECT e.zh AS text FROM examples e JOIN grammar_points g ON e.item_type = 'grammar' AND g.id = e.item_id
         WHERE ${pending("e.zh")} ORDER BY g.hsk_level, g.order_no LIMIT ?`,
      )
      .bind(rest),
    db
      .prepare(
        `SELECT full_text AS text FROM (
           SELECT (SELECT group_concat(value, '') FROM json_each(q.payload_json, '$.tokens')) AS full_text, q.level, q.id
           FROM question_bank q WHERE q.quality_flag = 'ok')
         WHERE full_text IS NOT NULL AND ${pending("full_text")} ORDER BY level, id LIMIT ?`,
      )
      .bind(rest),
  ]);
  add(w!.results.map((r) => r.text));
  add(e!.results.map((r) => r.text));
  add(q!.results.map((r) => r.text));
  return out;
}

async function wordTexts(db: D1Database, ids: number[]): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < ids.length; i += 80) {
    const part = ids.slice(i, i + 80);
    const { results } = await db
      .prepare(`SELECT hanzi FROM words WHERE id IN (${part.map(() => "?").join(",")})`)
      .bind(...part)
      .all<{ hanzi: string }>();
    out.push(...results.map((r) => r.hanzi));
  }
  return out;
}

/** Câu hoàn chỉnh của câu sắp xếp / điền từ (đúng thứ tự, kèm dấu câu). */
async function questionTexts(db: D1Database, ids: number[]): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < ids.length; i += 80) {
    const part = ids.slice(i, i + 80);
    const { results } = await db
      .prepare(`SELECT payload_json FROM question_bank WHERE id IN (${part.map(() => "?").join(",")})`)
      .bind(...part)
      .all<{ payload_json: string }>();
    for (const r of results) {
      const p = JSON.parse(r.payload_json) as { tokens?: string[] };
      if (p.tokens?.length) out.push(p.tokens.join(""));
    }
  }
  return out;
}

// ───────────────────────── Chạy batch ─────────────────────────

export type TtsSummary = { picked: number; ok: number; failed: number; bytes: number; errors: string[]; rateLimited: boolean };

export async function runTtsGen(
  db: D1Database,
  bucket: R2Bucket,
  tts: TtsProvider,
  opts: { limit?: number; today: string },
): Promise<TtsSummary> {
  const texts = await pickTexts(db, opts.today, opts.limit ?? DEFAULT_TTS_PER_RUN);
  const sum: TtsSummary = { picked: texts.length, ok: 0, failed: 0, bytes: 0, errors: [], rateLimited: false };
  const upsert = db.prepare(
    `INSERT INTO tts_audio (text, r2_key, status, model, bytes, attempts, error, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, unixepoch(), unixepoch())
     ON CONFLICT (text) DO UPDATE SET r2_key = excluded.r2_key, status = excluded.status, model = excluded.model,
       bytes = excluded.bytes, error = excluded.error, updated_at = excluded.updated_at,
       attempts = CASE WHEN excluded.status = 'ok' THEN tts_audio.attempts ELSE tts_audio.attempts + 1 END`,
  );
  let next = 0;
  let consecutiveFails = 0;
  const worker = async () => {
    while (next < texts.length && consecutiveFails < 10 && !sum.rateLimited) {
      const text = texts[next++]!;
      const key = await audioKey(text);
      try {
        const audio = await tts.synthesize(text);
        if (audio.bytes.length < 100) throw new Error(`Audio quá ngắn (${audio.bytes.length} byte)`);
        await bucket.put(key, audio.bytes, { httpMetadata: { contentType: audio.contentType } });
        await upsert.bind(text, key, "ok", tts.model, audio.bytes.length, null).run();
        sum.ok++;
        sum.bytes += audio.bytes.length;
        consecutiveFails = 0;
      } catch (err) {
        if (err instanceof TtsRateLimited) {
          // Hết hạn mức: dừng lượt này, đêm sau làm tiếp (không tính lỗi cho văn bản).
          sum.rateLimited = true;
          break;
        }
        const msg = (err instanceof Error ? err.message : String(err)).slice(0, 300);
        await upsert.bind(text, key, "failed", tts.model, null, msg).run();
        sum.failed++;
        consecutiveFails++;
        if (sum.errors.length < 5) sum.errors.push(`${text}: ${msg}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, tts.concurrency) }, worker));
  return sum;
}
