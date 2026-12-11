// Đo nhận dạng giọng nói của Workers AI cho bài luyện nói (docs/luyen-noi.md), KHÔNG đụng tới dữ liệu học.
//
// 1. Thu âm bộ câu (scripts/speech-eval/cases.json) bằng giọng thật:
//      cd apps/worker && npx tsx scripts/speech-eval.ts record [--port 8790]
//    rồi mở http://localhost:8790 (cần micro). Mỗi câu lưu thành recordings/<id>.wav (16 kHz mono, giống app sau này).
//    Thư mục recordings/ và out/ nằm trong .gitignore: giọng thật là dữ liệu cá nhân, không commit.
//
// 2. Chạy đo:
//      npx tsx scripts/speech-eval.ts run [--variants turbo,nova3-zh] [--only c01,t01] [--dir <thư mục wav>]
//    Gọi Workers AI thật qua binding AI (tính vào hạn mức neuron của tài khoản wrangler đang đăng nhập),
//    từ điển (phồn → giản, pinyin) lấy từ D1 local đã seed. Kết quả: bảng trên màn hình + out/speech-eval-<giờ>.json.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import { buildSpeechDict, scoreSpeakSentence, type SpeakScore, type SpeechDictRow } from "../src/services/speech-score";

const HERE = join(dirname(fileURLToPath(import.meta.url)), "speech-eval");
const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const mode = process.argv[2];
const recDir = arg("dir") ?? join(HERE, "recordings");

type Case = { id: string; kind: "correct" | "tone" | "sound" | "missing" | "off"; expect: "pass" | "fail"; text: string; target: string; say: string };
const cases: Case[] = JSON.parse(readFileSync(join(HERE, "cases.json"), "utf8")).cases;

// ───────────────────────── Thu âm ─────────────────────────

async function record() {
  const port = Number(arg("port") ?? 8790);
  mkdirSync(recDir, { recursive: true });
  const ids = new Set(cases.map((c) => c.id));
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const m = url.pathname.match(/^\/(upload|audio)\/([a-z0-9]+)$/);
    if (url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(RECORDER_HTML.replace("__CASES__", JSON.stringify(cases.map((c) => ({ ...c, saved: existsSync(join(recDir, `${c.id}.wav`)) })))));
    } else if (m && ids.has(m[2]!)) {
      const file = join(recDir, `${m[2]}.wav`);
      if (m[1] === "upload" && req.method === "POST") {
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => {
          const buf = Buffer.concat(chunks);
          if (buf.length > 2_000_000 || buf.subarray(0, 4).toString() !== "RIFF") {
            res.writeHead(400).end("bad wav");
            return;
          }
          writeFileSync(file, buf);
          console.log(`Đã lưu ${m[2]}.wav (${Math.round(buf.length / 1024)} KB)`);
          res.writeHead(200).end("ok");
        });
      } else if (m[1] === "audio" && existsSync(file)) {
        res.writeHead(200, { "content-type": "audio/wav" });
        res.end(readFileSync(file));
      } else res.writeHead(404).end();
    } else res.writeHead(404).end();
  });
  server.listen(port, "127.0.0.1", () => console.log(`Mở http://localhost:${port} để thu âm. Lưu vào ${recDir}. Ctrl+C để dừng.`));
}

// ───────────────────────── Đo ─────────────────────────

type Ai = { run: (model: string, input: unknown) => Promise<unknown> };
// optIn: chỉ chạy khi nêu tên trong --variants.
type Variant = { name: string; model: string; input: (wav: Uint8Array) => unknown; optIn?: boolean };

const VARIANTS: Variant[] = [
  {
    name: "turbo",
    model: "@cf/openai/whisper-large-v3-turbo",
    input: (wav) => ({ audio: Buffer.from(wav).toString("base64"), language: "zh" }),
  },
  {
    // Gợi ý giản thể bằng initial_prompt (KHÔNG đưa câu mẫu vào: sẽ kéo kết quả về câu mẫu).
    name: "turbo-prompt",
    model: "@cf/openai/whisper-large-v3-turbo",
    input: (wav) => ({ audio: Buffer.from(wav).toString("base64"), language: "zh", initial_prompt: "以下是普通话的句子。" }),
  },
  { name: "whisper", model: "@cf/openai/whisper", input: (wav) => ({ audio: [...wav] }) },
  // Thử 2026-12-11: nova-3 trên Workers AI trả lỗi 8007 "No such model/language/tier combination" với zh và zh-CN
  // → chưa hỗ trợ tiếng Trung. Giữ lại để thử lại sau: --variants nova3-zh.
  {
    optIn: true,
    name: "nova3-zh",
    model: "@cf/deepgram/nova-3",
    input: (wav) => ({ audio: { body: new Blob([wav]).stream(), contentType: "audio/wav" }, language: "zh", punctuate: true }),
  },
  {
    optIn: true,
    name: "nova3-zh-CN",
    model: "@cf/deepgram/nova-3",
    input: (wav) => ({ audio: { body: new Blob([wav]).stream(), contentType: "audio/wav" }, language: "zh-CN", punctuate: true }),
  },
];

type Words = { word: string; confidence?: number }[];
function transcriptOf(out: unknown): { text: string; words?: Words } {
  const o = out as { text?: string; results?: { channels?: { alternatives?: { transcript?: string; words?: Words }[] }[] } };
  if (typeof o?.text === "string") return { text: o.text };
  const alt = o?.results?.channels?.[0]?.alternatives?.[0];
  if (alt) return { text: alt.transcript ?? "", words: alt.words };
  throw new Error(`không đọc được kết quả: ${JSON.stringify(out).slice(0, 200)}`);
}

type CaseResult = { ms: number; error?: string; text?: string; score?: SpeakScore; caught?: boolean; words?: Words };

async function run() {
  const only = arg("only")?.split(",");
  const names = arg("variants")?.split(",");
  const variants = names ? VARIANTS.filter((v) => names.includes(v.name)) : VARIANTS.filter((v) => !v.optIn);
  if (!variants.length) throw new Error(`Không có biến thể nào. Có: ${VARIANTS.map((v) => v.name).join(", ")}`);
  const files = existsSync(recDir) ? new Set(readdirSync(recDir)) : new Set<string>();
  const todo = cases.filter((c) => (!only || only.includes(c.id)) && files.has(`${c.id}.wav`));
  const skipped = cases.filter((c) => (!only || only.includes(c.id)) && !files.has(`${c.id}.wav`)).map((c) => c.id);
  if (skipped.length) console.log(`Chưa có bản thu, bỏ qua: ${skipped.join(", ")}`);
  if (!todo.length) {
    console.log(`Không có file .wav nào trong ${recDir}. Chạy "record" trước.`);
    return;
  }

  const { env, dispose } = await getPlatformProxy<{ AI: Ai; DB: D1Database }>({ configPath: "wrangler.jsonc" });
  try {
    const { results } = await env.DB.prepare("SELECT hanzi, traditional, pinyin_numbered FROM words").all<SpeechDictRow>();
    if (!results.length) throw new Error("Bảng words trống: seed D1 local trước (npm run db:seed:local).");
    const dict = buildSpeechDict(results);

    const out: Record<string, Record<string, CaseResult>> = {};
    for (const c of todo) {
      const wav = new Uint8Array(readFileSync(join(recDir, `${c.id}.wav`)));
      out[c.id] = {};
      for (const v of variants) {
        const t0 = Date.now();
        const r: CaseResult = { ms: 0 };
        try {
          const { text, words } = transcriptOf(await env.AI.run(v.model, v.input(wav)));
          r.text = text;
          r.words = words;
          r.score = scoreSpeakSentence(c.text, c.target, text, dict);
          // Lỗi cố ý (sai thanh / âm / thiếu / câu khác) coi là "bắt được" khi không ra pass.
          r.caught = c.expect === "pass" ? r.score.verdict === "pass" : r.score.verdict !== "pass";
        } catch (e) {
          r.error = e instanceof Error ? e.message : String(e);
        }
        r.ms = Date.now() - t0;
        out[c.id]![v.name] = r;
        const s = r.score;
        console.log(
          `${c.id} ${v.name.padEnd(12)} ${r.error ? `LỖI ${r.error.slice(0, 80)}` : `${s!.verdict.padEnd(4)} ${r.caught ? "✓" : "✗"}  "${s!.heard}"  khớp ${Math.round(s!.match * 100)}%`}  ${r.ms} ms`,
        );
      }
    }

    // Tóm tắt theo biến thể: đọc đúng có được pass không; từng loại lỗi có bị bắt không.
    console.log("\nTÓM TẮT (đúng = số câu bộ chấm ra kết quả mong muốn / số câu chạy được)");
    const kinds = ["correct", "tone", "sound", "missing", "off"] as const;
    const summary: Record<string, unknown> = {};
    for (const v of variants) {
      const row: Record<string, string> = {};
      for (const k of kinds) {
        const rs = todo.filter((c) => c.kind === k).map((c) => out[c.id]![v.name]!).filter((r) => !r.error);
        row[k] = rs.length ? `${rs.filter((r) => r.caught).length}/${rs.length}` : "-";
      }
      const all = todo.map((c) => out[c.id]![v.name]!);
      const ok = all.filter((r) => !r.error);
      row.errors = String(all.length - ok.length);
      row.avgMs = ok.length ? String(Math.round(ok.reduce((s, r) => s + r.ms, 0) / ok.length)) : "-";
      summary[v.name] = row;
    }
    console.table(summary);

    const outDir = join(HERE, "out");
    mkdirSync(outDir, { recursive: true });
    const file = join(outDir, `speech-eval-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), variants: variants.map((v) => v.name), summary, cases: todo, results: out }, null, 2));
    console.log(`Đã ghi ${file}`);
  } finally {
    await dispose();
  }
}

// ───────────────────────── Trang thu âm ─────────────────────────

const RECORDER_HTML = String.raw`<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8"><title>Thu âm đo nhận dạng giọng nói</title>
<style>
 body{font-family:system-ui,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;color:#222}
 .c{border:1px solid #ddd;border-radius:8px;padding:12px;margin:10px 0;display:flex;gap:12px;align-items:center}
 .c.saved{border-color:#3a3}.zh{font-size:24px}.say{color:#a33;font-size:14px}.meta{color:#888;font-size:12px}
 .grow{flex:1} button{font-size:15px;padding:8px 14px;min-width:84px} button.rec{background:#c33;color:#fff;border:0;border-radius:6px}
</style></head><body>
<h1>Thu âm bộ câu đo</h1>
<p>Bấm <b>Ghi</b>, đọc theo hướng dẫn màu đỏ, bấm <b>Dừng</b>. Bản thu được đổi sang WAV 16 kHz mono và lưu vào thư mục recordings/. Thu lại thì ghi đè. Nên thu ở chỗ yên tĩnh, giọng tự nhiên.</p>
<div id="list"></div>
<script>
const CASES = __CASES__;
let rec = null, chunks = [], current = null;
const list = document.getElementById('list');
for (const c of CASES) {
  const d = document.createElement('div');
  d.className = 'c' + (c.saved ? ' saved' : ''); d.id = 'case-' + c.id;
  d.innerHTML = '<div class="grow"><div class="meta">' + c.id + ' · ' + c.kind + ' · mục tiêu: ' + c.target + '</div><div class="zh">' + c.text + '</div><div class="say">' + c.say + '</div></div>'
    + '<button class="rec">Ghi</button><button class="play"' + (c.saved ? '' : ' disabled') + '>Nghe</button>';
  d.querySelector('.rec').onclick = (e) => toggle(c, e.target);
  d.querySelector('.play').onclick = () => new Audio('/audio/' + c.id + '?t=' + Date.now()).play();
  list.appendChild(d);
}
async function toggle(c, btn) {
  if (rec && current === c.id) { rec.stop(); return; }
  if (rec) return;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
  chunks = []; current = c.id; rec = new MediaRecorder(stream);
  rec.ondataavailable = (e) => chunks.push(e.data);
  rec.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    btn.textContent = 'Đang lưu…';
    const blob = new Blob(chunks, { type: rec.mimeType }); rec = null; current = null;
    const wav = await toWav16k(blob);
    const r = await fetch('/upload/' + c.id, { method: 'POST', body: wav });
    btn.textContent = 'Ghi';
    if (r.ok) { const d = document.getElementById('case-' + c.id); d.classList.add('saved'); d.querySelector('.play').disabled = false; }
    else alert('Lưu lỗi: ' + await r.text());
  };
  rec.start(); btn.textContent = 'Dừng';
}
// Giải mã bản ghi (webm/opus, mp4…) → resample 16 kHz mono → WAV PCM 16-bit.
async function toWav16k(blob) {
  const ctx = new AudioContext();
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer()); ctx.close();
  const rate = 16000, len = Math.ceil(buf.duration * rate);
  const off = new OfflineAudioContext(1, len, rate);
  const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); out.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, rate, true);
  out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); str(36, 'data'); out.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([out.buffer], { type: 'audio/wav' });
}
</script></body></html>`;

// Chạy sau khi mọi hằng số ở trên đã khởi tạo.
if (mode === "record") await record();
else if (mode === "run") await run();
else {
  console.log("Dùng: npx tsx scripts/speech-eval.ts record | run   (xem đầu file)");
  process.exit(1);
}
