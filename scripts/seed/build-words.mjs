// Sinh SQL seed bảng `words` (từ vựng HSK 3.0 cấp 1–5, đại cương sửa đổi 11/2025).
//
// Nguồn (xem scripts/seed/README.md):
//   - complete-hsk-vocabulary (MIT): danh sách từ + cấp + pinyin + nghĩa EN (lấy từ CC-CEDICT)
//   - CVDICT (CC BY-SA 4.0): nghĩa tiếng Việt
//
// Cách chạy (từ thư mục gốc repo):
//   node scripts/seed/build-words.mjs            # tải dữ liệu nếu chưa có, ghi scripts/seed/out/words.sql
//   npm run db:seed:local                        # nạp vào D1 local
//
// Chạy lại được nhiều lần: dùng UPSERT theo `hanzi`; nghĩa VI đã duyệt (vi_reviewed=1) được giữ nguyên.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(HERE, ".cache");
const OUT = path.join(HERE, "out");

const SOURCES = {
  hsk: {
    file: "complete.json",
    url: "https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json",
  },
  cvdict: {
    file: "CVDICT.u8",
    url: "https://raw.githubusercontent.com/ph0ngp/CVDICT/main/CVDICT.u8",
  },
};

const MAX_LEVEL = 5;
const LEVEL_PREFIX = "newest-"; // đại cương 11/2025
const LEVEL_2021_PREFIX = "new-"; // chuẩn 2021
const BATCH = 100;

async function load(src) {
  fs.mkdirSync(CACHE, { recursive: true });
  const p = path.join(CACHE, src.file);
  if (!fs.existsSync(p)) {
    console.log(`Tải ${src.url}`);
    const res = await fetch(src.url);
    if (!res.ok) throw new Error(`Tải thất bại ${res.status}: ${src.url}`);
    fs.writeFileSync(p, Buffer.from(await res.arrayBuffer()));
  }
  return fs.readFileSync(p, "utf8");
}

// "nü3" / "nu:3" / "nv3" → "nv3"; bỏ phân biệt hoa thường (CEDICT viết hoa tên riêng).
const normPinyin = (s) => s.toLowerCase().replace(/u:|ü/g, "v").trim();

function parseCvdict(text) {
  const map = new Map(); // simplified → [{ pinyin, meanings }]
  const re = /^(\S+) (\S+) \[([^\]]+)\] \/(.*)\/\s*$/;
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;
    const m = re.exec(line);
    if (!m) continue;
    const [, , simp, pinyin, defs] = m;
    const arr = map.get(simp) ?? [];
    arr.push({ pinyin: normPinyin(pinyin), meanings: defs.split("/").filter(Boolean) });
    map.set(simp, arr);
  }
  return map;
}

function lookupVi(cv, simp, numeric) {
  const entries = cv.get(simp);
  if (!entries) return null;
  const key = normPinyin(numeric);
  const hit = entries.filter((e) => e.pinyin === key);
  if (hit.length) return hit.flatMap((e) => e.meanings).join("; ");
  return null;
}

const levelOf = (w, prefix) => {
  const l = w.level.find((x) => x.startsWith(prefix));
  return l ? Number(l.slice(prefix.length)) : null;
};

const isMinor = (m) => /^(surname |old variant of|variant of|see [^ ]+\[)/i.test(m);

// Chọn cách đọc chính: bỏ tên riêng (pinyin viết hoa) và nghĩa phụ (họ, biến thể); lấy form nhiều nghĩa nhất.
function pickPrimary(forms) {
  let best = 0;
  let bestScore = -1;
  forms.forEach((f, i) => {
    const proper = /^[A-Z]/.test(f.transcriptions.numeric);
    const score = (proper ? 0 : 1000) + f.meanings.filter((m) => !isMinor(m)).length;
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  });
  return best;
}

const sql = (v) =>
  v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`;

async function main() {
  const hsk = JSON.parse(await load(SOURCES.hsk));
  const cv = parseCvdict(await load(SOURCES.cvdict));

  const rows = [];
  const stats = { perLevel: {}, viMissing: 0, multiForm: 0 };

  for (const w of hsk) {
    const level = levelOf(w, LEVEL_PREFIX);
    if (!level || level > MAX_LEVEL) continue;

    const forms = w.forms.map((f) => ({
      traditional: f.traditional,
      pinyin: f.transcriptions.pinyin,
      pinyinNumbered: f.transcriptions.numeric,
      meaningEn: f.meanings.join("; "),
      meaningVi: lookupVi(cv, w.simplified, f.transcriptions.numeric),
    }));
    const pi = pickPrimary(w.forms);
    const primary = forms[pi];
    const alt = forms.filter((_, i) => i !== pi);
    if (alt.length) stats.multiForm++;

    // Không khớp pinyin: nếu CVDICT chỉ có đúng một cách đọc cho chữ này thì dùng tạm.
    let meaningVi = primary.meaningVi;
    if (!meaningVi) {
      const entries = cv.get(w.simplified) ?? [];
      const readings = new Set(entries.map((e) => e.pinyin));
      if (readings.size === 1) meaningVi = entries.flatMap((e) => e.meanings).join("; ");
    }
    if (!meaningVi) stats.viMissing++;

    stats.perLevel[level] = (stats.perLevel[level] ?? 0) + 1;
    rows.push([
      w.simplified,
      primary.traditional,
      primary.pinyin,
      primary.pinyinNumbered,
      primary.meaningEn,
      meaningVi,
      w.pos?.length ? w.pos.join(",") : null,
      level,
      levelOf(w, LEVEL_2021_PREFIX),
      typeof w.frequency === "number" ? w.frequency : null,
      alt.length ? JSON.stringify(alt) : null,
    ]);
  }

  const cols =
    "hanzi, traditional, pinyin, pinyin_numbered, meaning_en, meaning_vi, pos, hsk_level, hsk_level_2021, frequency, alt_forms_json";
  const upsert = `ON CONFLICT(hanzi) DO UPDATE SET
  traditional = excluded.traditional, pinyin = excluded.pinyin, pinyin_numbered = excluded.pinyin_numbered,
  meaning_en = excluded.meaning_en,
  meaning_vi = CASE WHEN words.vi_reviewed THEN words.meaning_vi ELSE excluded.meaning_vi END,
  pos = excluded.pos, hsk_level = excluded.hsk_level, hsk_level_2021 = excluded.hsk_level_2021,
  frequency = excluded.frequency, alt_forms_json = excluded.alt_forms_json;`;

  const parts = ["-- Sinh tự động bởi scripts/seed/build-words.mjs. Không sửa tay."];
  for (let i = 0; i < rows.length; i += BATCH) {
    const values = rows
      .slice(i, i + BATCH)
      .map((r) => `(${r.map(sql).join(", ")})`)
      .join(",\n");
    parts.push(`INSERT INTO words (${cols}) VALUES\n${values}\n${upsert}`);
  }

  fs.mkdirSync(OUT, { recursive: true });
  const outFile = path.join(OUT, "words.sql");
  fs.writeFileSync(outFile, parts.join("\n\n") + "\n");

  let cum = 0;
  console.log("Số từ mới theo cấp (cộng dồn):");
  for (const l of Object.keys(stats.perLevel).sort()) {
    cum += stats.perLevel[l];
    console.log(`  HSK ${l}: ${stats.perLevel[l]} (${cum})`);
  }
  console.log(`Tổng ${rows.length} từ; ${stats.multiForm} từ có nhiều cách đọc; ${stats.viMissing} từ thiếu nghĩa VI.`);
  console.log(`Đã ghi ${path.relative(process.cwd(), outFile)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
