// Kiểm tra + sinh SQL seed cho nội dung giai đoạn 3b: ngữ pháp, Unit, chữ Hán theo cấp, bộ đề placement.
//
// Nội dung soạn tay trong scripts/seed/content/:
//   grammar-hsk{1..6}.json    điểm ngữ pháp + câu ví dụ
//   units-hsk{1..6}.json      Unit theo chủ đề (danh sách từ + mã ngữ pháp)
//   placement-hsk{1..6}.json  bộ đề placement cố định
// Chữ Hán theo cấp được suy ra từ từ vựng (không có file riêng).
//
// Cách chạy (từ thư mục gốc repo):
//   node scripts/seed/build-content.mjs --check            # chỉ kiểm tra, in lỗi + cảnh báo
//   node scripts/seed/build-content.mjs --check --level 3  # chỉ kiểm tra cấp 3
//   node scripts/seed/build-content.mjs                    # kiểm tra rồi ghi scripts/seed/out/content.sql
//   node scripts/seed/build-content.mjs --verbose          # in chi tiết từng cảnh báo vượt cấp
//
// Lỗi (error) chặn việc sinh SQL. Cảnh báo (warning) chỉ in ra: chủ yếu là từ có thể vượt cấp,
// do tách từ tự động (max-match) nên có thể báo nhầm. Muốn bỏ qua một từ hợp lệ, thêm vào "allow" của mục đó.
//
// Cần chạy build-words.mjs trước (dùng chung file cache complete.json) và seed bảng words trước content.sql.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(HERE, ".cache");
const CONTENT = path.join(HERE, "content");
const OUT = path.join(HERE, "out");
const LEVELS = [1, 2, 3, 4, 5, 6];

const args = process.argv.slice(2);
const CHECK_ONLY = args.includes("--check");
const VERBOSE = args.includes("--verbose");
const ONLY_LEVEL = args.includes("--level") ? Number(args[args.indexOf("--level") + 1]) : null;

// Tên riêng dùng trong câu ví dụ, coi như hợp lệ ở mọi cấp.
const NAMES = ["小明", "小红", "小王", "小李", "小张", "小刘", "小陈", "王老师", "李老师", "张老师", "大卫", "玛丽", "安娜", "王", "李", "张", "刘", "陈"];
const NUM_RE = /^[0-9０-９一二三四五六七八九十百千万零两亿.%点]+$/;
const HAN_RE = /\p{Script=Han}/u;
const PUNCT_RE = /[\s，。？！、；：“”‘’（）《》…—,.?!;:'"()·\-_]/u;

// ---------------------------------------------------------------- từ vựng
/** Cấp theo đại cương 11/2025 của mọi dạng trong mục gộp ("没（有）" → 没, 没有; "爸爸｜爸" → 爸爸, 爸). */
function syllabusForms() {
  const p = path.join(CACHE, "syllabus-2025.txt");
  const map = new Map();
  if (!fs.existsSync(p)) return map;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const [, lvRaw, wordRaw] = line.split("\t");
    if (!wordRaw) continue;
    const level = lvRaw.startsWith("7") ? 7 : Number(lvRaw[0]);
    for (const w of wordRaw.split("｜")) {
      for (const hz of [w.replace(/（[^）]*）|\d/g, ""), w.replace(/[（）\d]/g, "")]) {
        if (hz && !(map.get(hz) <= level)) map.set(hz, level);
      }
    }
  }
  return map;
}

function loadWords() {
  const p = path.join(CACHE, "complete.json");
  if (!fs.existsSync(p)) throw new Error("Thiếu scripts/seed/.cache/complete.json. Chạy `npm run seed:build` trước.");
  const data = JSON.parse(fs.readFileSync(p, "utf8"));
  const syl = syllabusForms();
  const dict = new Map(); // hanzi → cấp (1–6, 7 = cấp 7–9, 99 = ngoài đại cương)
  const words = []; // cấp 1–6
  for (const w of data) {
    const l = w.level.find((x) => x.startsWith("newest-"));
    // Như build-words.mjs: dạng còn lại của mục gộp ("没（有）" → 没) lấy cấp theo đại cương.
    const level = l ? Number(l.slice(7)) : (syl.get(w.simplified) ?? 99);
    if (!dict.has(w.simplified) || dict.get(w.simplified) > level) dict.set(w.simplified, level);
    if (level <= 6) words.push({ hanzi: w.simplified, level, freq: typeof w.frequency === "number" ? w.frequency : 1e9 });
  }
  words.sort((a, b) => a.level - b.level || a.freq - b.freq);
  return { dict, words };
}

/** Cấp của chữ Hán = cấp thấp nhất của từ chứa nó. */
function deriveHanzi(words) {
  const map = new Map();
  for (const w of words) {
    for (const ch of w.hanzi) {
      if (!HAN_RE.test(ch)) continue;
      const e = map.get(ch);
      if (!e) map.set(ch, { char: ch, level: w.level, firstWord: w.hanzi, count: 1 });
      else e.count++;
    }
  }
  return [...map.values()];
}

/** Tách từ max-match xuôi theo từ điển, trả về các token chữ Hán. */
function segment(text, dict) {
  const out = [];
  const chars = [...text];
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i];
    if (!HAN_RE.test(ch)) {
      i++;
      continue;
    }
    let len = Math.min(6, chars.length - i);
    for (; len > 1; len--) {
      const cand = chars.slice(i, i + len).join("");
      if (dict.has(cand) || NAMES.includes(cand)) break;
    }
    out.push(chars.slice(i, i + len).join(""));
    i += len;
  }
  return out;
}

// ---------------------------------------------------------------- báo lỗi
const errors = [];
const warnings = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

function makeLevelChecker(dict, hanziLevel) {
  return function checkLevel(where, text, maxLevel, allow = []) {
    if (!text) return;
    for (const tok of segment(text, dict)) {
      if (allow.includes(tok) || NAMES.includes(tok) || NUM_RE.test(tok)) continue;
      const lv = dict.get(tok);
      if (lv !== undefined && lv <= maxLevel) continue;
      // Chữ đơn không đứng riêng thành từ (vd 们 trong 他们 bị tách lẻ): chấp nhận nếu chữ thuộc cấp cho phép.
      if (lv === undefined && [...tok].length === 1 && (hanziLevel.get(tok) ?? 99) <= maxLevel) continue;
      warn(where, `"${tok}" ${lv === undefined ? "không có trong từ điển" : `cấp ${lv >= 7 ? "7–9+" : lv}`} (cho phép ≤ ${maxLevel}) trong "${text}"`);
    }
  };
}

function readJson(file) {
  const p = path.join(CONTENT, file);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch (e) {
    err(file, `JSON lỗi: ${e.message}`);
    return null;
  }
}

const nonEmpty = (v) => typeof v === "string" && v.trim().length > 0;
const hasHan = (s) => typeof s === "string" && HAN_RE.test(s);
const norm = (s) => s.replace(new RegExp(PUNCT_RE.source, "gu"), "");

// ---------------------------------------------------------------- ngữ pháp
function checkGrammar(level, doc, ctx) {
  const file = `grammar-hsk${level}.json`;
  if (doc.level !== level) err(file, `"level" phải là ${level}`);
  if (!Array.isArray(doc.points) || doc.points.length === 0) return err(file, `"points" rỗng`);
  doc.points.forEach((p, i) => {
    const where = `${file}#${p.code ?? i}`;
    if (!/^G[1-6]-\d{3}$/.test(p.code ?? "") || !p.code.startsWith(`G${level}-`)) err(where, `code phải dạng G${level}-001`);
    if (ctx.grammarCodes.has(p.code)) err(where, "trùng code");
    ctx.grammarCodes.set(p.code, level);
    for (const f of ["title", "structure", "explanation_vi"]) if (!nonEmpty(p[f])) err(where, `thiếu ${f}`);
    if (!Array.isArray(p.examples) || p.examples.length < 2 || p.examples.length > 3) err(where, "cần 2–3 câu ví dụ");
    (p.examples ?? []).forEach((ex, j) => {
      const w = `${where} ví dụ ${j + 1}`;
      if (!hasHan(ex.zh)) err(w, "thiếu zh");
      if (!nonEmpty(ex.pinyin) || HAN_RE.test(ex.pinyin)) err(w, "pinyin rỗng hoặc lẫn chữ Hán");
      if (!nonEmpty(ex.vi)) err(w, "thiếu vi");
      const key = norm(ex.zh ?? "");
      if (ctx.sentences.has(key)) err(w, `câu trùng với ${ctx.sentences.get(key)}`);
      ctx.sentences.set(key, w);
      ctx.checkLevel(w, ex.zh, level, p.allow);
    });
  });
}

// ---------------------------------------------------------------- Unit
function checkUnits(level, doc, ctx, grammarDoc) {
  const file = `units-hsk${level}.json`;
  if (doc.level !== level) err(file, `"level" phải là ${level}`);
  if (!Array.isArray(doc.units) || doc.units.length === 0) return err(file, `"units" rỗng`);
  const levelWords = new Set(ctx.words.filter((w) => w.level === level).map((w) => w.hanzi));
  const seenWords = new Map();
  const seenGrammar = new Map();
  doc.units.forEach((u, i) => {
    const where = `${file}#${u.code ?? i}`;
    if (!/^U[1-6]-\d{2}$/.test(u.code ?? "") || !u.code.startsWith(`U${level}-`)) err(where, `code phải dạng U${level}-01`);
    if (ctx.unitCodes.has(u.code)) err(where, "trùng code");
    ctx.unitCodes.add(u.code);
    for (const f of ["title", "topic"]) if (!nonEmpty(u[f])) err(where, `thiếu ${f}`);
    if (!Array.isArray(u.words) || u.words.length === 0) err(where, "không có từ");
    for (const h of u.words ?? []) {
      if (!levelWords.has(h)) err(where, `"${h}" không phải từ mới của cấp ${level}`);
      if (seenWords.has(h)) err(where, `"${h}" đã nằm trong ${seenWords.get(h)}`);
      seenWords.set(h, u.code);
    }
    for (const g of u.grammar ?? []) {
      if (ctx.grammarCodes.get(g) !== level) err(where, `mã ngữ pháp "${g}" không thuộc cấp ${level}`);
      if (seenGrammar.has(g)) err(where, `"${g}" đã nằm trong ${seenGrammar.get(g)}`);
      seenGrammar.set(g, u.code);
    }
  });
  const missing = [...levelWords].filter((h) => !seenWords.has(h));
  if (missing.length) err(file, `${missing.length} từ cấp ${level} chưa được xếp vào Unit: ${missing.slice(0, 30).join(" ")}${missing.length > 30 ? " …" : ""}`);
  if (grammarDoc) {
    const gm = grammarDoc.points.map((p) => p.code).filter((c) => !seenGrammar.has(c));
    if (gm.length) err(file, `${gm.length} điểm ngữ pháp chưa được xếp vào Unit: ${gm.join(" ")}`);
  }
}

// ---------------------------------------------------------------- placement
const SKILL_LETTER = { vocab: "V", listening: "L", grammar: "G", reading: "R" };

function checkPlacement(level, doc, ctx) {
  const file = `placement-hsk${level}.json`;
  if (doc.level !== level) err(file, `"level" phải là ${level}`);
  if (!Array.isArray(doc.questions) || doc.questions.length === 0) return err(file, `"questions" rỗng`);
  const perSkill = {};
  doc.questions.forEach((q, i) => {
    const where = `${file}#${q.code ?? i}`;
    const letter = SKILL_LETTER[q.skill];
    if (!letter) return err(where, `skill không hợp lệ: ${q.skill}`);
    perSkill[q.skill] = (perSkill[q.skill] ?? 0) + 1;
    if (!new RegExp(`^P${level}-${letter}-\\d{2}$`).test(q.code ?? "")) err(where, `code phải dạng P${level}-${letter}-01`);
    if (ctx.placementCodes.has(q.code)) err(where, "trùng code");
    ctx.placementCodes.add(q.code);
    if (![1, 2, 3].includes(q.difficulty)) err(where, "difficulty phải là 1, 2 hoặc 3");
    if (q.grammar && ctx.grammarCodes.size && !ctx.grammarCodes.has(q.grammar)) err(where, `mã ngữ pháp "${q.grammar}" không tồn tại`);

    const texts = [q.prompt_zh, q.audio_zh, q.passage_zh, q.question_zh].filter(Boolean);
    if (q.type === "mcq") {
      if (!Array.isArray(q.options) || q.options.length < 3 || q.options.length > 4) err(where, "mcq cần 3–4 lựa chọn");
      else {
        if (new Set(q.options.map((o) => o.trim())).size !== q.options.length) err(where, "lựa chọn bị trùng");
        if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) err(where, "answer phải là chỉ số trong options");
        for (const o of q.options) if (hasHan(o)) texts.push(o);
      }
      if (!nonEmpty(q.question_vi) && !nonEmpty(q.question_zh)) err(where, "thiếu câu hỏi (question_vi hoặc question_zh)");
      if (q.skill === "listening" && !hasHan(q.audio_zh)) err(where, "bài nghe cần audio_zh");
      if (q.skill === "reading" && !hasHan(q.passage_zh)) err(where, "bài đọc cần passage_zh");
      if ((q.skill === "vocab" || q.skill === "grammar") && !hasHan(q.prompt_zh)) err(where, "cần prompt_zh");
      if (q.skill === "grammar" && q.prompt_zh && !q.prompt_zh.includes("___")) err(where, "câu điền ngữ pháp cần chỗ trống ___");
      if (q.skill === "vocab") {
        if (!q.target_word) err(where, "vocab cần target_word");
        else if (!ctx.words.some((w) => w.hanzi === q.target_word && w.level === level)) err(where, `target_word "${q.target_word}" không phải từ cấp ${level}`);
      }
    } else if (q.type === "reorder") {
      if (q.skill !== "grammar") err(where, "reorder chỉ dùng cho skill grammar");
      if (!Array.isArray(q.tokens) || q.tokens.length < 3 || q.tokens.length > 10) err(where, "reorder cần 3–10 mảnh");
      else {
        texts.push(q.tokens.join(""));
        if (PUNCT_RE.test(q.tokens[q.tokens.length - 1]) && q.tokens.at(-1).length === 1) err(where, "không để dấu câu cuối trong tokens");
        const sorted = (s) => [...s].sort().join("");
        for (const a of q.alts ?? []) if (sorted(a) !== sorted(q.tokens.join(""))) err(where, `alt "${a}" không dùng đúng các mảnh`);
      }
      if (!nonEmpty(q.vi)) err(where, "reorder cần vi (nghĩa câu)");
    } else err(where, `type không hợp lệ: ${q.type}`);

    for (const t of texts) {
      ctx.checkLevel(where, t, level, q.allow);
      const key = `${q.skill}:${norm(t)}`;
      if (t.length > 4 && ctx.placementTexts.has(key)) warn(where, `nội dung trùng với ${ctx.placementTexts.get(key)}`);
      ctx.placementTexts.set(key, where);
    }
  });
  return perSkill;
}

// ---------------------------------------------------------------- SQL
const sql = (v) =>
  v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`;

function chunks(arr, n) {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

function buildSql({ grammar, units, placement, hanzi }) {
  const parts = ["-- Sinh tự động bởi scripts/seed/build-content.mjs. Không sửa tay.", "PRAGMA defer_foreign_keys = true;"];

  // Ngữ pháp: UPSERT theo code để giữ id (srs_cards tham chiếu item_id).
  const gRows = grammar.flatMap((d) =>
    d.points.map((p, i) => [p.code, d.level, i + 1, p.category ?? null, p.title, p.structure, p.explanation_vi]),
  );
  for (const c of chunks(gRows, 50))
    parts.push(
      `INSERT INTO grammar_points (code, hsk_level, order_no, category, title, structure, explanation_vi) VALUES\n${c
        .map((r) => `(${r.map(sql).join(", ")})`)
        .join(",\n")}\nON CONFLICT(code) DO UPDATE SET hsk_level = excluded.hsk_level, order_no = excluded.order_no,\n  category = excluded.category, title = excluded.title, structure = excluded.structure, explanation_vi = excluded.explanation_vi;`,
    );

  // Ví dụ ngữ pháp do AI soạn: xoá và chèn lại. Ví dụ source='manual' được giữ.
  parts.push(`DELETE FROM examples WHERE item_type = 'grammar' AND source = 'ai';`);
  const exRows = grammar.flatMap((d) => d.points.flatMap((p) => p.examples.map((ex, j) => ({ code: p.code, j, ...ex }))));
  for (const c of chunks(exRows, 50))
    parts.push(
      `INSERT OR IGNORE INTO examples (item_type, item_id, order_no, zh, pinyin, vi, source) VALUES\n${c
        .map((e) => `('grammar', (SELECT id FROM grammar_points WHERE code = ${sql(e.code)}), ${e.j}, ${sql(e.zh)}, ${sql(e.pinyin)}, ${sql(e.vi)}, 'ai')`)
        .join(",\n")};`,
    );

  // Unit: UPSERT theo code, dựng lại toàn bộ unit_items.
  const uRows = units.flatMap((d) => d.units.map((u, i) => [u.code, d.level, i + 1, u.title, u.topic]));
  for (const c of chunks(uRows, 50))
    parts.push(
      `INSERT INTO units (code, level, order_no, title, topic) VALUES\n${c.map((r) => `(${r.map(sql).join(", ")})`).join(",\n")}\nON CONFLICT(code) DO UPDATE SET level = excluded.level, order_no = excluded.order_no, title = excluded.title, topic = excluded.topic;`,
    );
  if (units.length) {
    const levels = units.map((d) => d.level).join(", ");
    const codes = uRows.map((r) => sql(r[0])).join(", ");
    // Bài bị bỏ: gỡ "bài hiện tại" trỏ tới nó trước (khoá ngoại; lộ trình dựng lại sẽ đặt lại).
    // Bài kiểm tra / Unit ôn tập trỏ tới bài bị bỏ thì phải xử lý bằng migration trước khi nạp (xem 0016_resplit_units.sql).
    const gone = `SELECT id FROM units WHERE level IN (${levels}) AND code NOT IN (${codes})`;
    parts.push(`UPDATE user_progress SET current_unit_id = NULL WHERE current_unit_id IN (${gone});`);
    parts.push(`DELETE FROM units WHERE level IN (${levels}) AND code NOT IN (${codes});`);
    parts.push(`DELETE FROM unit_items WHERE unit_id IN (SELECT id FROM units WHERE level IN (${levels}));`);
  }
  const uiRows = units.flatMap((d) =>
    d.units.flatMap((u) => [
      ...(u.grammar ?? []).map((g, i) => `((SELECT id FROM units WHERE code = ${sql(u.code)}), 'grammar', (SELECT id FROM grammar_points WHERE code = ${sql(g)}), ${i + 1})`),
      ...u.words.map((h, i) => `((SELECT id FROM units WHERE code = ${sql(u.code)}), 'word', (SELECT id FROM words WHERE hanzi = ${sql(h)}), ${i + 1})`),
    ]),
  );
  for (const c of chunks(uiRows, 100)) parts.push(`INSERT INTO unit_items (unit_id, item_type, item_id, order_no) VALUES\n${c.join(",\n")};`);
  // Nội dung bài có thể đã đổi: bỏ fullTo ở lộ trình mới nhất của mỗi người để ensureFullPath dựng lại
  // (giữ mục tiêu, ngày thi, thời gian học, cách tính số từ mới / ngày) trước lần sinh bài kế tiếp.
  if (units.length)
    parts.push(
      `UPDATE learning_paths SET path_json = json_remove(path_json, '$.fullTo')\nWHERE id IN (SELECT id FROM learning_paths p WHERE version = (SELECT MAX(version) FROM learning_paths q WHERE q.user_id = p.user_id));`,
    );

  // Chữ Hán: dữ liệu suy ra, dựng lại toàn bộ.
  parts.push(`DELETE FROM hanzi;`);
  for (const c of chunks(hanzi, 200))
    parts.push(`INSERT INTO hanzi (char, hsk_level, first_word, word_count) VALUES\n${c.map((h) => `(${sql(h.char)}, ${h.level}, ${sql(h.firstWord)}, ${h.count})`).join(",\n")};`);

  // Placement: UPSERT theo code.
  const pRows = placement.flatMap((d) =>
    d.questions.map((q) => {
      const { code, skill, type, difficulty, ...payload } = q;
      return [code, d.level, skill, type, JSON.stringify(payload), difficulty];
    }),
  );
  for (const c of chunks(pRows, 50))
    parts.push(
      `INSERT INTO placement_questions (code, level, skill, type, payload_json, difficulty) VALUES\n${c.map((r) => `(${r.map(sql).join(", ")})`).join(",\n")}\nON CONFLICT(code) DO UPDATE SET level = excluded.level, skill = excluded.skill, type = excluded.type,\n  payload_json = excluded.payload_json, difficulty = excluded.difficulty;`,
    );

  return parts.join("\n\n") + "\n";
}

// ---------------------------------------------------------------- main
function main() {
  const { dict, words } = loadWords();
  const hanzi = deriveHanzi(words);
  const hanziLevel = new Map(hanzi.map((h) => [h.char, h.level]));
  const ctx = {
    words,
    checkLevel: makeLevelChecker(dict, hanziLevel),
    grammarCodes: new Map(),
    unitCodes: new Set(),
    placementCodes: new Set(),
    sentences: new Map(),
    placementTexts: new Map(),
  };

  const levels = ONLY_LEVEL ? [ONLY_LEVEL] : LEVELS;
  const grammar = [];
  const units = [];
  const placement = [];
  const summary = [];

  // Ngữ pháp mọi cấp được đọc trước để kiểm tra tham chiếu chéo.
  const grammarByLevel = new Map();
  for (const l of LEVELS) {
    const g = readJson(`grammar-hsk${l}.json`);
    if (!g) continue;
    grammarByLevel.set(l, g);
    const before = errors.length;
    if (levels.includes(l)) checkGrammar(l, g, ctx);
    else for (const p of g.points ?? []) ctx.grammarCodes.set(p.code, l);
    if (errors.length === before) grammar.push(g);
  }
  for (const l of levels) {
    const u = readJson(`units-hsk${l}.json`);
    if (u) {
      checkUnits(l, u, ctx, grammarByLevel.get(l));
      units.push(u);
    }
    const p = readJson(`placement-hsk${l}.json`);
    let perSkill = {};
    if (p) {
      perSkill = checkPlacement(l, p, ctx) ?? {};
      placement.push(p);
    }
    const g = grammarByLevel.get(l);
    summary.push(
      `  HSK ${l}: ngữ pháp ${g?.points?.length ?? "—"}, ví dụ ${g?.points?.reduce((s, x) => s + (x.examples?.length ?? 0), 0) ?? "—"}, Unit ${u?.units?.length ?? "—"}, placement ${p?.questions?.length ?? "—"} ${p ? JSON.stringify(perSkill) : ""}, chữ Hán ${hanzi.filter((h) => h.level === l).length}`,
    );
  }

  console.log("Nội dung 3b:");
  console.log(summary.join("\n"));

  if (warnings.length) {
    console.log(`\n${warnings.length} cảnh báo (có thể vượt cấp — kiểm tra lại, hoặc thêm vào "allow"):`);
    for (const w of VERBOSE ? warnings : warnings.slice(0, 40)) console.log("  ⚠ " + w);
    if (!VERBOSE && warnings.length > 40) console.log(`  … thêm ${warnings.length - 40} cảnh báo (dùng --verbose)`);
  }
  if (errors.length) {
    console.log(`\n${errors.length} lỗi:`);
    for (const e of errors) console.log("  ✖ " + e);
    process.exit(1);
  }
  console.log("\nKhông có lỗi.");
  if (CHECK_ONLY) return;
  if (ONLY_LEVEL) {
    console.log("Bỏ qua ghi SQL vì đang dùng --level (cần đủ mọi cấp).");
    return;
  }
  fs.mkdirSync(OUT, { recursive: true });
  const outFile = path.join(OUT, "content.sql");
  fs.writeFileSync(outFile, buildSql({ grammar, units, placement, hanzi }));
  console.log(`Đã ghi ${path.relative(process.cwd(), outFile)}`);
}

main();
