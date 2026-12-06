// Sinh SQL seed bảng `words` (từ vựng HSK 3.0 cấp 1–6, đại cương sửa đổi 11/2025).
//
// Nguồn (xem scripts/seed/README.md):
//   - complete-hsk-vocabulary (MIT): danh sách từ + cấp + các cách đọc + nghĩa EN (lấy từ CC-CEDICT)
//   - Đại cương từ vựng HSK 3.0 bản 11/2025 kèm pinyin (krmanik/HSK-3.0, CC BY-SA 4.0): chọn cách đọc chính
//   - CVDICT (CC BY-SA 4.0): nghĩa tiếng Việt
//   - hanviet-pinyin-wordlist (MIT): âm Hán Việt theo chữ phồn thể + pinyin
//
// Cách chạy (từ thư mục gốc repo):
//   node scripts/seed/build-words.mjs            # tải dữ liệu nếu chưa có, ghi scripts/seed/out/words.sql
//   node scripts/seed/build-words.mjs --report   # in thêm danh sách từ đổi / không khớp pinyin đại cương
//   npm run db:seed:local                        # nạp vào D1 local
//
// Chạy lại được nhiều lần: dùng UPSERT theo `hanzi`; nghĩa VI đã duyệt (vi_reviewed=1) được giữ nguyên.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(HERE, ".cache");
const OUT = path.join(HERE, "out");
const REPORT = process.argv.includes("--report");

const SOURCES = {
  hsk: {
    file: "complete.json",
    url: "https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json",
  },
  cvdict: {
    file: "CVDICT.u8",
    url: "https://raw.githubusercontent.com/ph0ngp/CVDICT/main/CVDICT.u8",
  },
  syllabus: {
    file: "syllabus-2025.txt",
    url: "https://raw.githubusercontent.com/krmanik/HSK-3.0/main/Scripts%20and%20data/%E6%96%B0%E7%89%88HSK%E8%80%83%E8%AF%95%E5%A4%A7%E7%BA%B2-%E8%AF%8D%E6%B1%87_cleaned.txt",
  },
  hanviet: {
    file: "hanviet.csv",
    url: "https://raw.githubusercontent.com/ph0ngp/hanviet-pinyin-wordlist/main/hanviet.csv",
  },
};

const MAX_LEVEL = 6;
const LEVEL_PREFIX = "newest-"; // đại cương 11/2025
const LEVEL_2021_PREFIX = "new-"; // chuẩn 2021
const BATCH = 100;
const HAN_RE = /\p{Script=Han}/u;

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

// ---------------------------------------------------------------- pinyin
// "nü3" / "nu:3" / "nv3" → "nv3"; bỏ phân biệt hoa thường (CEDICT viết hoa tên riêng).
const normPinyin = (s) => s.toLowerCase().replace(/u:|ü/g, "v").trim();

const TONED = {
  ā: "a1", á: "a2", ǎ: "a3", à: "a4", ē: "e1", é: "e2", ě: "e3", è: "e4", ī: "i1", í: "i2", ǐ: "i3", ì: "i4",
  ō: "o1", ó: "o2", ǒ: "o3", ò: "o4", ū: "u1", ú: "u2", ǔ: "u3", ù: "u4", ǖ: "v1", ǘ: "v2", ǚ: "v3", ǜ: "v4", ü: "v0",
  ń: "n2", ň: "n3", ǹ: "n4",
};
/** Thanh điệu (1–5) của một âm tiết pinyin có dấu. */
function toneOf(syl) {
  for (const ch of syl) {
    const t = TONED[ch];
    if (t && t[1] !== "0") return Number(t[1]);
  }
  return 5;
}
/** Chuỗi pinyin có dấu, bỏ khoảng trắng / dấu nháy, chữ thường. */
const squash = (s) => s.normalize("NFC").toLowerCase().replace(/[\s'’·-]/g, "");
const toneless = (s) => [...squash(s)].map((c) => (TONED[c] ? TONED[c][0] : c)).join("");

// ---------------------------------------------------------------- đại cương 11/2025
// Dòng: stt \t cấp ("1", "2（4）", "7-9") \t từ ("爸爸｜爸", "白（形）", "没（有）", "为1") \t pinyin \t từ loại
function parseSyllabus(text) {
  const map = new Map(); // hanzi → [{ level, core, pinyin, order }]
  text.split(/\r?\n/).forEach((line, order) => {
    const cols = line.split("\t");
    if (cols.length < 4) return;
    const [, lvRaw, wordRaw, pyRaw] = cols;
    const level = lvRaw.startsWith("7") ? 7 : Number(lvRaw[0]);
    const core = !lvRaw.includes("（");
    const py = pyRaw.split("/")[0];
    const words = wordRaw.split("｜");
    const pys = py.includes("｜") ? py.split("｜") : words.map(() => py);
    words.forEach((w, i) => {
      const p = pys[i] ?? pys[0];
      const variants = [[w.replace(/（[^）]*）|\d/g, ""), p.replace(/\([^)]*\)/g, "")]];
      // "没（有）" méi(yǒu): cũng tính dạng đầy đủ 没有 méiyǒu
      if (/（\p{Script=Han}+）/u.test(w) && p.includes("(")) variants.push([w.replace(/[（）\d]/g, ""), p.replace(/[()]/g, "")]);
      for (const [hz, pinyin] of variants) {
        if (!hz) continue;
        const arr = map.get(hz) ?? [];
        arr.push({ level, core, pinyin, order });
        map.set(hz, arr);
      }
    });
  });
  return map;
}

/**
 * Các cách đọc theo đại cương cho từ ở `level`: mục cùng cấp (ưu tiên cấp chính), không có thì cấp thấp nhất.
 * Trả về mọi mục đồng hạng (vd 系 cấp 5 có cả jì và xì) để bên gọi chọn.
 */
function syllabusPinyins(syl, hanzi, level) {
  const entries = syl.get(hanzi);
  if (!entries?.length) return [];
  const rank = (e) => [e.level === level ? 0 : 1, e.level, e.core ? 0 : 1];
  const cmp = (a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  };
  const sorted = [...entries].sort((a, b) => cmp(a, b) || a.order - b.order);
  return sorted.filter((e) => cmp(e, sorted[0]) === 0).map((e) => e.pinyin);
}

/**
 * So pinyin đại cương với các cách đọc trong dataset. Trả về form khớp nhất và pinyin đã chỉnh theo đại cương
 * (tách âm tiết theo form, thanh điệu theo đại cương), hoặc null nếu không form nào khớp phần chữ cái.
 */
function matchSyllabus(forms, sylPinyin, preferred = -1) {
  const target = [...squash(sylPinyin)];
  const targetBase = toneless(sylPinyin);
  let best = null;
  forms.forEach((f, i) => {
    const sylls = normPinyin(f.transcriptions.numeric).split(/\s+/);
    const bases = sylls.map((s) => s.replace(/[0-5]$/, ""));
    if (bases.join("") !== targetBase) return;
    // Tách pinyin đại cương theo độ dài từng âm tiết của form.
    let pos = 0;
    const marked = bases.map((b) => {
      const part = target.slice(pos, pos + b.length).join("");
      pos += b.length;
      return part;
    });
    const tones = marked.map(toneOf);
    const formTones = sylls.map((s) => (/[1-5]$/.test(s) ? Number(s.at(-1)) : 5));
    const same = tones.filter((t, k) => t === formTones[k]).length;
    const exact = same === sylls.length;
    const proper = /^[A-Z]/.test(f.transcriptions.numeric) ? 0 : 1;
    const score = (exact ? 100 : 0) + same * 10 + proper * 5 + (i === preferred ? 1 : 0);
    const text = marked.join(" ");
    if (!best || score > best.score)
      best = {
        index: i,
        score,
        exact,
        pinyin: proper ? text : text.charAt(0).toUpperCase() + text.slice(1), // tên riêng: viết hoa chữ đầu
        numeric: bases.map((b, k) => `${b.replace(/v/g, "ü")}${tones[k]}`).join(" "),
      };
  });
  return best;
}

// ---------------------------------------------------------------- CVDICT
function parseCvdict(text) {
  const map = new Map(); // simplified → [{ pinyin, meanings }]
  const re = /^(\S+) (\S+) \[([^\]]+)\] \/(.*)\/\s*$/;
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;
    const m = re.exec(line);
    if (!m) continue;
    const [, , simp, pinyin, defs] = m;
    const arr = map.get(simp) ?? [];
    // Pinyin viết hoa = mục tên riêng (địa danh, triều đại, tên hãng…), vd 和平 [He2 ping2] "Quận Heping".
    arr.push({ pinyin: normPinyin(pinyin), proper: /^[A-Z]/.test(pinyin), meanings: defs.split("/").filter(Boolean) });
    map.set(simp, arr);
  }
  return map;
}

/** Khớp pinyin; `loose` cho phép âm tiết thanh nhẹ (5) khớp mọi thanh. */
function samePinyin(a, b, loose) {
  if (a === b) return true;
  if (!loose) return false;
  const x = a.split(" ");
  const y = b.split(" ");
  return (
    x.length === y.length &&
    x.every((s, i) => s === y[i] || (s.slice(0, -1) === y[i].slice(0, -1) && (s.endsWith("5") || y[i].endsWith("5"))))
  );
}

function lookupViRaw(cv, simp, numeric, loose = false) {
  const entries = cv.get(simp);
  if (!entries) return null;
  const key = normPinyin(numeric);
  const hit = entries.filter((e) => samePinyin(e.pinyin, key, loose));
  if (!hit.length) return null;
  // Có mục thường thì nghĩa thường đứng trước; của mục tên riêng chỉ giữ nghĩa ngắn (≤ 2 tiếng, không chữ Hán / số),
  // vd 网络 "Internet", 西 "phương Tây"; bỏ địa danh dài như 和平 "Quận Heping của thành phố…".
  const common = hit.filter((e) => !e.proper);
  if (!common.length) return hit.flatMap((e) => e.meanings);
  const shortProper = hit
    .filter((e) => e.proper)
    .flatMap((e) => e.meanings)
    .filter((m) => m.trim().split(/\s+/).length <= 2 && !HAN_RE.test(m) && !/\d/.test(m));
  return [...common.flatMap((e) => e.meanings), ...shortProper];
}

// Nghĩa phụ trong CVDICT: "họ [Jiao4]", "biến thể (cũ / er hoá) của 那里[na4 li3]", "xem 公[gong1]".
const SURNAME_RE = /^họ \[[A-Za-z:]+\d\]$/;
// Tham chiếu dạng "phồn|giản[pinyin]" hoặc "giản[pinyin]"; nhóm 1 = chữ đầu, nhóm 2 = giản thể (nếu có), nhóm 3 = pinyin.
const REF = String.raw`(\p{Script=Han}+)(?:\|(\p{Script=Han}+))?(?:\[([^\]]+)\])?`;
const POINTER_RE = new RegExp(String.raw`^(?:biến thể(?: cũ| sai| er hoá)? của|xem(?: cũng)?) ${REF}(?:\s*\(.*\))?$`, "u");
// "biến thể của 褲子|裤子, quần dài" → "quần dài"; "vừa mới (biến thể của 剛才|刚才[gang1 cai2])" → "vừa mới"
const POINTER_PREFIX_RE = new RegExp(String.raw`^biến thể(?: cũ| sai| er hoá)? của ${REF},\s*`, "u");
const POINTER_PAREN_RE = new RegExp(String.raw`\s*\(biến thể(?: cũ| sai| er hoá)? của ${REF}\)\s*`, "gu");

const VOWELS = { a: "āáǎà", e: "ēéěè", i: "īíǐì", o: "ōóǒò", u: "ūúǔù", ü: "ǖǘǚǜ" };
/** "lu:4" / "lv4" → "lǜ", "jian1" → "jiān"; thanh 5 / không số thì bỏ số. Giữ chữ hoa đầu (tên riêng). */
function markSyllable(syl) {
  const m = /^([A-Za-z:üÜ]+?)([1-5])?$/.exec(syl);
  if (!m) return syl;
  let base = m[1].replace(/u:|v/g, "ü").replace(/U:|V/g, "Ü");
  const tone = Number(m[2] ?? 5);
  if (tone === 5) return base;
  const lower = base.toLowerCase();
  // Quy tắc đặt dấu: a / e trước; "ou" đặt ở o; còn lại nguyên âm cuối.
  let idx = lower.search(/[ae]/);
  if (idx < 0) idx = lower.indexOf("ou");
  if (idx < 0) for (let i = lower.length - 1; i >= 0; i--) if ("iouü".includes(lower[i])) { idx = i; break; }
  if (idx < 0) return base;
  const v = lower[idx];
  let marked = VOWELS[v][tone - 1];
  if (base[idx] !== v) marked = marked.toUpperCase();
  return base.slice(0, idx) + marked + base.slice(idx + 1);
}
const markPinyin = (s) => s.trim().split(/\s+/).map(markSyllable).join(" ");

// "安於|安于[an1 yu2]" / "把[ba3]" / "宋朝|宋朝" → chữ giản thể, bỏ pinyin số.
const REF_ANY_RE = /(\p{Script=Han}+)(?:\|(\p{Script=Han}+))?\[[^\]]*\]|(\p{Script=Han}+)\|(\p{Script=Han}+)/gu;
// "[cha1]", "[wai4 mian5]" đứng riêng (ghi chú cách đọc) → pinyin có dấu.
const BARE_PINYIN_RE = /\[((?:[A-Za-z:ü]+[1-5]?\s*)+)\]/g;

/**
 * Bỏ ký hiệu kiểu CC-CEDICT còn sót trong nghĩa: "LT:個|个[ge4],隻|只[zhi1]" → "lượng từ: 个, 只",
 * "khác với 您[nin2]" → "khác với 您", "(cũng phát âm [wai4 mian5] …)" → "(cũng phát âm wài mian …)".
 */
function tidyRefs(m) {
  return m
    .replace(/(^|[\s(;])LT:\s*/g, "$1lượng từ: ")
    .replace(REF_ANY_RE, (_, a, b, c, d) => b ?? a ?? d ?? c)
    .replace(/(\p{Script=Han}),\s*(?=\p{Script=Han})/gu, "$1, ")
    .replace(BARE_PINYIN_RE, (_, py) => markPinyin(py));
}

/** Bỏ nghĩa "họ …", thay "biến thể của X" bằng nghĩa của X, bỏ chú thích "(biến thể của X)"; giữ nguyên nếu lọc xong không còn gì. */
function cleanVi(cv, meanings) {
  if (!meanings?.length) return null;
  const strip = (m) => tidyRefs(m.replace(POINTER_PREFIX_RE, "").replace(POINTER_PAREN_RE, " ").trim());
  const out = [];
  for (const m of meanings) {
    if (SURNAME_RE.test(m)) continue;
    const p = POINTER_RE.exec(m);
    const parts = p ? (p[3] ? (lookupViRaw(cv, p[2] ?? p[1], p[3]) ?? []) : []) : [m];
    for (const x of parts) {
      if (SURNAME_RE.test(x) || POINTER_RE.test(x)) continue;
      const rest = strip(x);
      if (rest) out.push(rest);
    }
  }
  const uniq = [...new Set(out)];
  return (uniq.length ? uniq : meanings.map(tidyRefs)).join("; ");
}

// ---------------------------------------------------------------- Hán Việt
function parseHanviet(text) {
  const map = new Map(); // chữ phồn thể → [{ pinyin ("*" = mọi cách đọc), readings }]
  const re = /^(.+?),("\[.*\]"|\[.*\]),(.+)$/u;
  for (const line of text.split(/\r?\n/).slice(1)) {
    const m = re.exec(line);
    if (!m) continue;
    const readings = [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]);
    if (!readings.length) continue;
    const arr = map.get(m[1]) ?? [];
    arr.push({ pinyin: m[3] === "*" ? "*" : normPinyin(m[3]), readings });
    map.set(m[1], arr);
  }
  return map;
}

/** Âm Hán Việt của một chữ theo pinyin: khớp đúng → dòng "*" → cùng âm khác thanh → cách đọc đầu tiên. */
function hanvietChar(hv, chars, syl) {
  const base = syl?.replace(/[0-5]$/, "");
  for (const ch of chars) {
    const rows = hv.get(ch);
    if (!rows) continue;
    const pick =
      (syl && rows.find((r) => r.pinyin === syl)) ??
      rows.find((r) => r.pinyin === "*") ??
      (base && rows.find((r) => r.pinyin !== "*" && r.pinyin.replace(/[0-5]$/, "") === base)) ??
      rows[0];
    return pick.readings[0];
  }
  return null;
}

/** Âm Hán Việt cả từ (chữ thường, cách nhau bởi dấu cách); null nếu có chữ Hán không tra được. */
function hanvietWord(hv, simp, trad, numeric) {
  const s = [...simp];
  const t = [...trad];
  let sylls = normPinyin(numeric).split(/\s+/);
  const hanCount = s.filter((c) => HAN_RE.test(c)).length;
  if (sylls.length !== hanCount) sylls = []; // vd "fa3r5": tra theo chữ, không theo pinyin
  const out = [];
  let k = 0;
  for (let i = 0; i < s.length; i++) {
    if (!HAN_RE.test(s[i])) {
      out.push(s[i]); // chữ Latin / số (vd 卡拉OK) giữ nguyên
      continue;
    }
    const r = hanvietChar(hv, [t[i] ?? s[i], s[i]], sylls[k++]);
    if (!r) return null;
    out.push(r.toLowerCase());
  }
  return out.join(" ");
}

// ---------------------------------------------------------------- chọn cách đọc chính
const levelOf = (w, prefix) => {
  const l = w.level.find((x) => x.startsWith(prefix));
  return l ? Number(l.slice(prefix.length)) : null;
};

const isMinor = (m) => /^(surname |old variant of|variant of|see [^ ]+\[)/i.test(m);

// Dự phòng khi không khớp đại cương: bỏ tên riêng (pinyin viết hoa) và nghĩa phụ; lấy form nhiều nghĩa nhất.
function pickHeuristic(forms) {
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

// Từ mà dataset không có cách đọc khớp pinyin đại cương (dataset viết liền âm tiết, er hoá, hoặc thiếu cách đọc).
// Pinyin theo đại cương; nghĩa lấy từ form ở chỉ số `form`.
const OVERRIDES = {
  电动车: { form: 0, pinyin: "diàn dòng chē", numeric: "dian4 dong4 che1" },
  没法儿: { form: 0, pinyin: "méi fǎ r", numeric: "mei2 fa3 r5" },
  嗯: { form: null, pinyin: "ǹg", numeric: "ng4" },
  血: { form: 0, pinyin: "xiě", numeric: "xie3" },
  // HSK 6: dataset ghi "xiǎotōur5" (dính số thanh), đại cương ghi xiǎotōur.
  小偷儿: { form: 0, pinyin: "xiǎo tōu r", numeric: "xiao3 tou1 r5" },
};

const sql = (v) =>
  v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`;

async function main() {
  const hsk = JSON.parse(await load(SOURCES.hsk));
  const cv = parseCvdict(await load(SOURCES.cvdict));
  const syl = parseSyllabus(await load(SOURCES.syllabus));
  const hv = parseHanviet(await load(SOURCES.hanviet));

  const rows = [];
  const stats = { perLevel: {}, viMissing: 0, multiForm: 0, sylExact: 0, sylTone: 0, sylOverride: 0, sylNone: 0, hvMissing: 0 };
  const report = { changed: [], toneFixed: [], noMatch: [], hvMissing: [] };

  const recovered = [];
  for (const w of hsk) {
    // Dataset chỉ gắn cấp 11/2025 cho một dạng của mục gộp trong đại cương ("没（有）" → 没有, "爸爸｜爸" → 爸爸):
    // dạng còn lại (没, 爸…) có trong đại cương thì lấy cấp thấp nhất theo đại cương.
    let level = levelOf(w, LEVEL_PREFIX);
    if (!level && syl.has(w.simplified)) {
      level = Math.min(...syl.get(w.simplified).map((e) => e.level));
      if (level <= MAX_LEVEL) recovered.push(`${w.simplified}(${level})`);
    }
    if (!level || level > MAX_LEVEL) continue;

    const forms = w.forms.map((f) => ({
      traditional: f.traditional,
      pinyin: f.transcriptions.pinyin,
      pinyinNumbered: f.transcriptions.numeric,
      meaningEn: f.meanings.join("; "),
      meaningVi: cleanVi(cv, lookupViRaw(cv, w.simplified, f.transcriptions.numeric)),
    }));

    // Cách đọc chính: theo pinyin đại cương 11/2025; không khớp thì dùng heuristic.
    // Nhiều mục đồng hạng: ưu tiên mục khớp đúng form mà heuristic chọn, rồi theo thứ tự trong đại cương.
    const heuristic = pickHeuristic(w.forms);
    const sps = syllabusPinyins(syl, w.simplified, level);
    const matches = sps.map((p) => matchSyllabus(w.forms, p, heuristic)).filter(Boolean);
    const match = matches.find((m) => m.exact && m.index === heuristic) ?? matches.find((m) => m.exact) ?? matches[0] ?? null;
    const sp = sps.join(" / ");
    const ov = OVERRIDES[w.simplified];
    const pi = match ? match.index : (ov?.form ?? heuristic);
    const primary = { ...forms[pi] };
    if (!match && ov) {
      stats.sylOverride++;
      primary.pinyin = ov.pinyin;
      primary.pinyinNumbered = ov.numeric;
    } else if (match) {
      if (match.exact) stats.sylExact++;
      else {
        stats.sylTone++;
        report.toneFixed.push(`${w.simplified}: ${primary.pinyin} → ${match.pinyin}`);
      }
      if (squash(forms[heuristic].pinyin) !== squash(match.pinyin)) report.changed.push(`${w.simplified}: ${forms[heuristic].pinyin} → ${match.pinyin}`);
      primary.pinyin = match.pinyin;
      primary.pinyinNumbered = match.numeric;
    } else {
      stats.sylNone++;
      report.noMatch.push(`${w.simplified}: ${primary.pinyin}${sp ? ` (đại cương: ${sp})` : " (không có trong đại cương)"}`);
    }
    const alt = forms.filter((_, i) => i !== pi);
    if (alt.length) stats.multiForm++;

    // Nghĩa VI: khớp đúng pinyin → khớp bỏ qua thanh nhẹ → nghĩa của form gốc → chữ chỉ có một cách đọc.
    let meaningVi =
      cleanVi(cv, lookupViRaw(cv, w.simplified, primary.pinyinNumbered)) ??
      cleanVi(cv, lookupViRaw(cv, w.simplified, primary.pinyinNumbered, true)) ??
      forms[pi].meaningVi;
    if (!meaningVi) {
      const entries = cv.get(w.simplified) ?? [];
      const readings = new Set(entries.map((e) => e.pinyin));
      if (readings.size === 1) meaningVi = cleanVi(cv, entries.flatMap((e) => e.meanings));
    }
    if (!meaningVi) stats.viMissing++;

    const hanviet = hanvietWord(hv, w.simplified, primary.traditional, primary.pinyinNumbered);
    if (!hanviet) {
      stats.hvMissing++;
      report.hvMissing.push(w.simplified);
    }

    stats.perLevel[level] = (stats.perLevel[level] ?? 0) + 1;
    rows.push([
      w.simplified,
      primary.traditional,
      primary.pinyin,
      primary.pinyinNumbered,
      primary.meaningEn,
      meaningVi,
      hanviet,
      w.pos?.length ? w.pos.join(",") : null,
      level,
      levelOf(w, LEVEL_2021_PREFIX),
      typeof w.frequency === "number" ? w.frequency : null,
      alt.length ? JSON.stringify(alt) : null,
    ]);
  }

  const cols =
    "hanzi, traditional, pinyin, pinyin_numbered, meaning_en, meaning_vi, hanviet, pos, hsk_level, hsk_level_2021, frequency, alt_forms_json";
  const upsert = `ON CONFLICT(hanzi) DO UPDATE SET
  traditional = excluded.traditional, pinyin = excluded.pinyin, pinyin_numbered = excluded.pinyin_numbered,
  meaning_en = excluded.meaning_en,
  meaning_vi = CASE WHEN words.vi_reviewed THEN words.meaning_vi ELSE excluded.meaning_vi END,
  hanviet = excluded.hanviet,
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
  if (recovered.length) console.log(`Lấy cấp theo đại cương cho ${recovered.length} dạng của mục gộp: ${recovered.join(" ")}`);
  console.log("Số từ mới theo cấp (cộng dồn):");
  for (const l of Object.keys(stats.perLevel).sort()) {
    cum += stats.perLevel[l];
    console.log(`  HSK ${l}: ${stats.perLevel[l]} (${cum})`);
  }
  console.log(
    `Tổng ${rows.length} từ; ${stats.multiForm} từ có nhiều cách đọc; ${stats.viMissing} từ thiếu nghĩa VI; ${stats.hvMissing} từ thiếu Hán Việt.`,
  );
  console.log(
    `Pinyin đại cương: ${stats.sylExact} khớp đúng, ${stats.sylTone} chỉnh thanh điệu theo đại cương, ${stats.sylOverride} sửa tay (OVERRIDES), ${stats.sylNone} không khớp (dùng heuristic).`,
  );
  if (REPORT) {
    const print = (title, list) => list.length && console.log(`\n${title} (${list.length}):\n  ${list.join("\n  ")}`);
    print("Đổi cách đọc chính so với heuristic", report.changed);
    print("Chỉnh thanh điệu theo đại cương", report.toneFixed);
    print("Không khớp đại cương", report.noMatch);
    print("Thiếu Hán Việt", report.hvMissing);
  }
  console.log(`Đã ghi ${path.relative(process.cwd(), outFile)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
